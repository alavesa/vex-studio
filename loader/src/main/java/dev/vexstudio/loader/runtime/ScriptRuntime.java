package dev.vexstudio.loader.runtime;

import dev.vexstudio.loader.runtime.proxy.Conv;
import dev.vexstudio.loader.runtime.proxy.EventProxy;
import dev.vexstudio.loader.runtime.proxy.PlayerProxy;
import dev.vexstudio.loader.runtime.proxy.SenderProxy;
import org.bukkit.Bukkit;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;
import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.Engine;
import org.graalvm.polyglot.HostAccess;
import org.graalvm.polyglot.PolyglotAccess;
import org.graalvm.polyglot.PolyglotException;
import org.graalvm.polyglot.Source;
import org.graalvm.polyglot.Value;
import org.graalvm.polyglot.io.IOAccess;
import org.graalvm.polyglot.proxy.ProxyArray;
import org.graalvm.polyglot.proxy.ProxyExecutable;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.logging.Level;
import java.util.logging.Logger;
import java.util.stream.Stream;

/**
 * One GraalJS context running the project's scripts.
 *
 * <h2>Threading model</h2>
 * The context is only ever entered from the server main thread: Bukkit events, scheduler tasks and commands all
 * run there, and the chat event (netty thread) is bridged with {@code callSyncMethod}. GraalJS drains the promise
 * job queue whenever a host→guest call returns to the top level, so a handler's {@code await vex.wait(n)} simply
 * parks until the scheduler task resolves the promise on the main thread, at which point the continuation runs.
 * Nothing ever blocks the main thread.
 *
 * <h2>Sandbox</h2>
 * Host access is {@link HostAccess#NONE}: scripts only see polyglot proxies ({@code vex}, players, items…),
 * primitives and plain JS. No {@code Java.type}, no IO, no threads, no native access.
 */
public final class ScriptRuntime implements AutoCloseable, GuiBridge.Sink {
    private final JavaPlugin plugin;
    private final Logger log;
    private final GuiBridge gui;
    private final Consumer<Player> packSender;

    private Context context;
    private Value runFn;
    private Value makeWaitFn;
    private Value attemptFn;
    private Value getVarFn;
    private Value pure;

    private final Map<String, List<Value>> handlers = new LinkedHashMap<>();
    private final Map<String, List<Value>> guiClick = new LinkedHashMap<>();
    private final Map<String, List<Value>> guiClose = new LinkedHashMap<>();
    private final List<BukkitTask> tasks = new ArrayList<>();
    private final EventBridge events;
    private final CommandRegistrar commands;
    private final List<String> loadedScripts = new ArrayList<>();
    private int errorCount;
    private boolean closed;

    public ScriptRuntime(JavaPlugin plugin, GuiBridge gui, Consumer<Player> packSender) {
        this.plugin = plugin;
        this.log = plugin.getLogger();
        this.gui = gui;
        this.packSender = packSender;
        this.events = new EventBridge(plugin, this::dispatch);
        this.commands = new CommandRegistrar(plugin);
    }

    /** Loads every {@code *.js} in the directory (sorted). Throws when a script fails to evaluate. */
    public void load(Path scriptsDir) throws IOException {
        context = Context.newBuilder("js")
                .engine(Engine.newBuilder("js").option("engine.WarnInterpreterOnly", "false").build())
                .allowHostAccess(HostAccess.NONE)
                .allowHostClassLookup(c -> false)
                .allowIO(IOAccess.NONE)
                .allowCreateThread(false)
                .allowNativeAccess(false)
                .allowCreateProcess(false)
                .allowPolyglotAccess(PolyglotAccess.NONE)
                .allowExperimentalOptions(true)
                .option("js.ecmascript-version", "2023")
                .option("js.java-package-globals", "false")
                .option("js.polyglot-builtin", "false")
                .option("js.load", "false")
                .option("js.print", "false")
                .option("js.console", "true")
                .out(new LogStream(log, Level.INFO, "[script] "))
                .err(new LogStream(log, Level.WARNING, "[script] "))
                .build();
        Value bindings = context.getBindings("js");
        bindings.putMember("__vexError", (ProxyExecutable) args -> {
            scriptError("handler", Conv.str(args, 0));
            return null;
        });
        bindings.putMember("__vexWait", (ProxyExecutable) args -> {
            long ticks = Math.max(0, Math.round(Conv.num(args, 0, 0)));
            Value resolve = args[1];
            schedule(Bukkit.getScheduler().runTaskLater(plugin, () -> {
                if (closed) return;
                try {
                    resolve.executeVoid();
                } catch (PolyglotException e) {
                    scriptError("wait", e.getMessage());
                }
            }, ticks));
            return null;
        });
        String bootstrap;
        try (InputStream in = plugin.getResource("vex-bootstrap.js")) {
            if (in == null) throw new IOException("vex-bootstrap.js missing from jar");
            bootstrap = new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
        Value internal = context.eval(Source.newBuilder("js", bootstrap, "vex-bootstrap.js").buildLiteral());
        runFn = internal.getMember("run");
        makeWaitFn = internal.getMember("makeWait");
        attemptFn = internal.getMember("attempt");
        getVarFn = internal.getMember("getVar");
        pure = internal.getMember("pure");

        VexApi api = new VexApi(this);
        bindings.putMember("vex", api);
        gui.setSink(this);

        List<Path> files = new ArrayList<>();
        if (Files.isDirectory(scriptsDir)) {
            try (Stream<Path> s = Files.list(scriptsDir)) {
                s.filter(p -> p.getFileName().toString().endsWith(".js")).sorted().forEach(files::add);
            }
        }
        for (Path file : files) {
            String code = Files.readString(file, StandardCharsets.UTF_8);
            try {
                context.eval(Source.newBuilder("js", code, file.getFileName().toString()).buildLiteral());
                loadedScripts.add(file.getFileName().toString());
            } catch (PolyglotException e) {
                throw new ScriptLoadException(file.getFileName() + ": " + e.getMessage(), e);
            }
        }
        commands.refreshClients();
        dispatch("serverStart", new EventProxy(null));
    }

    public static final class ScriptLoadException extends IOException {
        public ScriptLoadException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    /* ---------------------------------------------------------------- registration (called from VexApi) */

    void on(String event, Value handler) {
        events.ensure(event);
        handlers.computeIfAbsent(event, k -> new ArrayList<>()).add(handler);
    }

    void command(String name, Value handler) {
        commands.register(name, (sender, label, args) -> {
            Player player = sender instanceof Player p ? p : null;
            EventProxy ev = new EventProxy(null)
                    .with("sender", player != null ? new PlayerProxy(player) : new SenderProxy(sender))
                    .with("player", player != null ? new PlayerProxy(player) : null)
                    .with("args", ProxyArray.fromArray((Object[]) args))
                    .with("label", label);
            run(handler, ev, "command /" + name);
        });
    }

    void every(long ticks, Value handler) {
        long period = Math.max(1, ticks);
        schedule(Bukkit.getScheduler().runTaskTimer(plugin, () -> run(handler, null, "every " + period + " ticks"), period, period));
    }

    void later(long ticks, Value handler) {
        schedule(Bukkit.getScheduler().runTaskLater(plugin, () -> run(handler, null, "later"), Math.max(0, ticks)));
    }

    Value waitTicks(long ticks) {
        return makeWaitFn.execute(ticks);
    }

    Value attempt(Value body, Value onError) {
        return attemptFn.execute(body, onError);
    }

    Value pure() {
        return pure;
    }

    void onGuiClick(String menu, Value handler) {
        guiClick.computeIfAbsent(menu, k -> new ArrayList<>()).add(handler);
    }

    void onGuiClose(String menu, Value handler) {
        guiClose.computeIfAbsent(menu, k -> new ArrayList<>()).add(handler);
    }

    GuiBridge gui() {
        return gui;
    }

    JavaPlugin plugin() {
        return plugin;
    }

    void sendPack(Player player) {
        packSender.accept(player);
    }

    /* ---------------------------------------------------------------- dispatch */

    private void dispatch(String event, EventProxy proxy) {
        List<Value> list = handlers.get(event);
        if (list == null) return;
        for (Value h : List.copyOf(list)) run(h, proxy, "event " + event);
    }

    private void run(Value handler, Object event, String what) {
        if (closed) return;
        if (!Bukkit.isPrimaryThread()) {
            Bukkit.getScheduler().runTask(plugin, () -> run(handler, event, what));
            return;
        }
        try {
            runFn.execute(handler, event);
        } catch (PolyglotException e) {
            scriptError(what, e.getMessage());
        }
    }

    @Override
    public void click(String menu, EventProxy event) {
        List<Value> list = guiClick.get(menu);
        if (list == null) return;
        for (Value h : List.copyOf(list)) run(h, event, "menu click " + menu);
    }

    @Override
    public void close(String menu, EventProxy event) {
        List<Value> list = guiClose.get(menu);
        if (list == null) return;
        for (Value h : List.copyOf(list)) run(h, event, "menu close " + menu);
    }

    @Override
    public String variable(String name) {
        if (closed || getVarFn == null) return "";
        try {
            Value v = getVarFn.execute(name);
            if (v == null || v.isNull()) return "";
            return Conv.str(v);
        } catch (PolyglotException e) {
            return "";
        }
    }

    private void scriptError(String where, String message) {
        errorCount++;
        log.warning("Script error (" + where + "): " + message);
    }

    private void schedule(BukkitTask task) {
        tasks.add(task);
    }

    /* ---------------------------------------------------------------- status */

    public List<String> loadedScripts() {
        return List.copyOf(loadedScripts);
    }

    public List<String> commandNames() {
        return commands.names();
    }

    public int handlerCount() {
        return handlers.values().stream().mapToInt(List::size).sum() + guiClick.values().stream().mapToInt(List::size).sum();
    }

    public int taskCount() {
        return tasks.size();
    }

    public int errorCount() {
        return errorCount;
    }

    /* ---------------------------------------------------------------- teardown */

    @Override
    public void close() {
        if (closed) return;
        closed = true;
        for (BukkitTask t : tasks) {
            try {
                t.cancel();
            } catch (RuntimeException ignored) {
            }
        }
        tasks.clear();
        events.unregisterAll();
        commands.unregisterAll();
        commands.refreshClients();
        gui.setSink(null);
        handlers.clear();
        guiClick.clear();
        guiClose.clear();
        if (context != null) {
            try {
                context.close(true);
            } catch (RuntimeException e) {
                log.log(Level.FINE, "Context close: " + e);
            }
            context = null;
        }
    }

    /** Routes script stdout/stderr lines to the plugin logger. */
    private static final class LogStream extends OutputStream {
        private final Logger log;
        private final Level level;
        private final String prefix;
        private final StringBuilder buf = new StringBuilder();

        LogStream(Logger log, Level level, String prefix) {
            this.log = log;
            this.level = level;
            this.prefix = prefix;
        }

        @Override
        public void write(int b) {
            if (b == '\n') {
                log.log(level, prefix + buf);
                buf.setLength(0);
            } else if (b != '\r') {
                buf.append((char) b);
            }
        }

        @Override
        public void write(byte[] b, int off, int len) {
            String s = new String(b, off, len, StandardCharsets.UTF_8);
            for (char c : s.toCharArray()) write(c);
        }
    }
}
