package dev.vexstudio.loader;

import dev.vexstudio.loader.apply.ApplyPipeline;
import dev.vexstudio.loader.apply.AuditLog;
import dev.vexstudio.loader.apply.BundleFetcher;
import dev.vexstudio.loader.apply.ChunkAssembler;
import dev.vexstudio.loader.apply.UrlPolicy;
import dev.vexstudio.loader.command.VexCommand;
import dev.vexstudio.loader.config.LoaderConfig;
import dev.vexstudio.loader.gui.MenuManager;
import dev.vexstudio.loader.pack.PackDelivery;
import dev.vexstudio.loader.pack.PackServer;
import dev.vexstudio.loader.project.ProjectStore;
import dev.vexstudio.loader.runtime.ScriptRuntime;
import org.bukkit.Bukkit;
import org.bukkit.command.PluginCommand;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.logging.Level;

/**
 * Entry point. Exported jars carry the project under scripts/, gui/, pack/ and vex-manifest.json; on first start
 * those are copied into plugins/&lt;Name&gt;/current/ and run from there. Later updates arrive through /vex apply.
 */
public class VexLoaderPlugin extends JavaPlugin implements Listener {
    private LoaderConfig config;
    private ProjectStore store;
    private MenuManager menus;
    private ScriptRuntime runtime;
    private String lastLoadError = "";
    private PackServer packServer;
    private PackDelivery packDelivery;
    private AuditLog audit;
    private ApplyPipeline pipeline;
    private BundleFetcher fetcher;
    private ChunkAssembler chunks;
    private ExecutorService executor;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        config = new LoaderConfig(getConfig());
        executor = Executors.newCachedThreadPool(r -> {
            Thread t = new Thread(r, getName() + "-vex-io");
            t.setDaemon(true);
            return t;
        });
        store = new ProjectStore(getDataFolder().toPath());
        audit = new AuditLog(getDataFolder().toPath().resolve("audit.log"), getLogger());
        try {
            store.ensureDirs();
            if (!store.isInstalled()) {
                int n = store.installFromJar(getFile().toPath());
                getLogger().info("Installed " + n + " project file(s) from the jar into " + store.current());
            }
        } catch (IOException e) {
            getLogger().log(Level.SEVERE, "Could not prepare the data folder", e);
        }

        menus = new MenuManager(this);
        packServer = new PackServer(config.packServerBind, config.packServerPort, config.packServerPublicUrl, () -> store.packFile(), getLogger());
        packDelivery = new PackDelivery(config, store, packServer, getLogger());
        if (config.packServerEnabled) {
            try {
                packServer.start(executor);
            } catch (IOException e) {
                getLogger().warning("Resource pack server could not start on " + config.packServerBind + ":" + config.packServerPort + ": " + e.getMessage());
            }
        }

        UrlPolicy policy = new UrlPolicy(config.allowedHosts, config.allowPrivateHosts, config.allowHttp);
        chunks = new ChunkAssembler(config.maxBundleBytes);
        fetcher = new BundleFetcher(config, policy, store.inbox(), chunks, executor);
        pipeline = new ApplyPipeline(store, config, this::reloadRuntime, audit, getLogger(), Bukkit::getMinecraftVersion);

        PluginCommand cmd = getCommand("vex");
        if (cmd != null) {
            VexCommand vex = new VexCommand(this);
            cmd.setExecutor(vex);
            cmd.setTabCompleter(vex);
        } else {
            getLogger().warning("plugin.yml does not declare the 'vex' command; /vex will be unavailable.");
        }
        Bukkit.getPluginManager().registerEvents(this, this);

        // Truffle wants a writable resource cache; point it into our data folder and keep the attach warning quiet.
        java.nio.file.Path cache = getDataFolder().toPath().resolve("cache");
        try {
            java.nio.file.Files.createDirectories(cache);
            if (System.getProperty("polyglot.engine.userResourceCache") == null) System.setProperty("polyglot.engine.userResourceCache", cache.toAbsolutePath().toString());
        } catch (IOException ignored) {
        }
        if (System.getProperty("polyglotimpl.AttachLibraryFailureAction") == null) System.setProperty("polyglotimpl.AttachLibraryFailureAction", "ignore");
        getLogger().info("GraalJS runs in interpreter mode on a stock JDK (fine for plugin scripts; a GraalVM JDK enables the JIT).");
        try {
            reloadRuntime();
        } catch (Exception e) {
            getLogger().log(Level.SEVERE, "Scripts failed to load: " + e.getMessage());
        }
    }

    @Override
    public void onDisable() {
        if (runtime != null) {
            runtime.close();
            runtime = null;
        }
        if (menus != null) menus.closeAll("");
        if (packServer != null) packServer.stop();
        if (executor != null) {
            executor.shutdownNow();
            try {
                executor.awaitTermination(2, TimeUnit.SECONDS);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
        }
    }

    /**
     * Tears down the running scripts and loads current/ again. Throws when the new content is broken so the apply
     * pipeline can roll back; the caller must then call this again with the restored files.
     */
    public synchronized void reloadRuntime() throws Exception {
        if (runtime != null) {
            runtime.close();
            runtime = null;
        }
        menus.closeAll("Menus were reloaded, please open them again.");
        packDelivery.resetWarnings();
        try {
            menus.loadFrom(store.guiDir());
            ScriptRuntime rt = new ScriptRuntime(this, menus, packDelivery::send);
            try {
                rt.load(store.scriptsDir());
            } catch (Exception e) {
                rt.close();
                throw e;
            }
            runtime = rt;
            lastLoadError = "";
            getLogger().info("Loaded scripts " + rt.loadedScripts() + " with " + rt.handlerCount() + " handler(s), " + menus.templates().size() + " menu(s).");
        } catch (Exception e) {
            lastLoadError = e.getMessage() == null ? e.toString() : e.getMessage();
            throw e;
        }
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent e) {
        Player p = e.getPlayer();
        Bukkit.getScheduler().runTaskLater(this, () -> {
            if (p.isOnline()) packDelivery.send(p);
        }, 20L);
    }

    public int sendPackToAll() {
        int n = 0;
        for (Player p : Bukkit.getOnlinePlayers()) if (packDelivery.send(p)) n++;
        return n;
    }

    /* ---- accessors for the command ---- */

    public LoaderConfig config() {
        return config;
    }

    public ProjectStore store() {
        return store;
    }

    public MenuManager menus() {
        return menus;
    }

    public ScriptRuntime runtime() {
        return runtime;
    }

    public String lastLoadError() {
        return lastLoadError;
    }

    public PackDelivery packDelivery() {
        return packDelivery;
    }

    public AuditLog audit() {
        return audit;
    }

    public ApplyPipeline pipeline() {
        return pipeline;
    }

    public BundleFetcher fetcher() {
        return fetcher;
    }

    public ChunkAssembler chunks() {
        return chunks;
    }

    public ExecutorService executor() {
        return executor;
    }
}
