package dev.vexstudio.loader.command;

import dev.vexstudio.loader.VexLoaderPlugin;
import dev.vexstudio.loader.apply.ApplyPipeline;
import dev.vexstudio.loader.apply.BundleFetcher;
import dev.vexstudio.loader.apply.ChunkAssembler;
import dev.vexstudio.loader.apply.RateLimiter;
import dev.vexstudio.loader.config.LoaderConfig;
import dev.vexstudio.loader.pack.PackDelivery;
import dev.vexstudio.loader.project.ProjectStore;
import dev.vexstudio.loader.text.Text;
import org.bukkit.Bukkit;
import org.bukkit.command.BlockCommandSender;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletionException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * /vex apply|diff|status|rollback|reload|pack|confirm|chunk
 */
public final class VexCommand implements TabExecutor, TabCompleter {
    public static final String PERMISSION = "vex.admin";
    private static final Pattern CHUNK_INDEX = Pattern.compile("(\\d+)/(\\d+)");

    private record Pending(ApplyPipeline.Plan plan, long expiresAt) {}

    private final VexLoaderPlugin plugin;
    private final Map<String, Pending> pending = new HashMap<>();
    private final RateLimiter rateLimiter;

    public VexCommand(VexLoaderPlugin plugin) {
        this.plugin = plugin;
        this.rateLimiter = new RateLimiter(plugin.config().rateLimitSeconds);
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!sender.hasPermission(PERMISSION)) {
            msg(sender, "&cYou need the " + PERMISSION + " permission.");
            return true;
        }
        if (sender instanceof BlockCommandSender && !plugin.config().commandBlocks) {
            msg(sender, "&cCommand blocks may not run /vex (set command-blocks: true in config.yml to allow it).");
            return true;
        }
        if (args.length == 0) {
            help(sender);
            return true;
        }
        String sub = args[0].toLowerCase(Locale.ROOT);
        try {
            switch (sub) {
                case "status" -> status(sender);
                case "apply" -> fetchThen(sender, args, false);
                case "diff" -> fetchThen(sender, args, true);
                case "confirm" -> confirm(sender);
                case "rollback" -> rollback(sender, args);
                case "reload" -> reload(sender);
                case "pack" -> pack(sender, args);
                case "chunk" -> chunk(sender, args);
                case "backups" -> backups(sender);
                default -> help(sender);
            }
        } catch (RuntimeException e) {
            msg(sender, "&cError: " + e.getMessage());
            plugin.getLogger().warning("/vex " + sub + " failed: " + e);
        }
        return true;
    }

    private void help(CommandSender s) {
        msg(s, "&6Vex loader &7(" + plugin.getName() + " v" + plugin.getPluginMeta().getVersion() + ")");
        msg(s, "&e/vex status &7– installed version, hash, last apply");
        msg(s, "&e/vex apply <https://…|file:<name>.zip|chunks> [sha256:<hash>] &7– fetch, verify and apply a bundle");
        msg(s, "&e/vex diff <source> [sha256:<hash>] &7– dry run: show what would change");
        msg(s, "&e/vex confirm &7– apply the bundle previewed by the last apply (when require-confirm is on)");
        msg(s, "&e/vex rollback [n] &7– restore the n-th latest backup (default 1); &e/vex backups &7lists them");
        msg(s, "&e/vex reload &7– reload scripts and menus from disk");
        msg(s, "&e/vex pack [player|all] &7– (re)send the resource pack");
        msg(s, "&e/vex chunk <i>/<n> <data> &7– upload an inline bundle piece, then &e/vex apply chunks");
    }

    /* ------------------------------------------------------------ status */

    private void status(CommandSender s) {
        ProjectStore store = plugin.store();
        Optional<ProjectStore.Applied> applied = store.applied();
        var manifest = store.currentManifest();
        msg(s, "&6" + plugin.getName() + " &7— Vex loader " + plugin.getPluginMeta().getVersion());
        msg(s, "&7Project: &f" + manifest.map(m -> m.projectName + " &7(" + m.projectId + ")").orElse("&8none installed"));
        msg(s, "&7Version: &fv" + applied.map(ProjectStore.Applied::version).orElse(manifest.map(m -> m.version).orElse(0)));
        msg(s, "&7Bundle sha256: &f" + applied.map(ProjectStore.Applied::bundleSha256).filter(x -> !x.isEmpty()).orElse("&8(installed from jar)"));
        msg(s, "&7Last applied: &f" + applied.map(a -> a.appliedAt() + " by " + a.by()).orElse("&8never"));
        var rt = plugin.runtime();
        if (rt != null) {
            msg(s, "&7Scripts: &f" + rt.loadedScripts() + " &7handlers: &f" + rt.handlerCount() + " &7tasks: &f" + rt.taskCount()
                    + " &7commands: &f" + rt.commandNames() + " &7script errors: &f" + rt.errorCount());
        } else {
            msg(s, "&cScripts are not loaded (last error: " + plugin.lastLoadError() + ")");
        }
        msg(s, "&7Menus: &f" + plugin.menus().templates().keySet() + " &7open now: &f" + plugin.menus().openCount());
        Optional<PackDelivery.Target> pack = plugin.packDelivery().target();
        msg(s, "&7Resource pack: &f" + pack.map(t -> t.url() + " &7sha1 &f" + t.sha1()).orElse("&8none"));
        msg(s, "&7Data folder: &f" + store.root());
    }

    /* ------------------------------------------------------------ apply / diff */

    private void fetchThen(CommandSender s, String[] args, boolean dryRun) {
        if (args.length < 2) {
            msg(s, "&cUsage: /vex " + args[0] + " <https://…|file:<name>.zip|chunks> [sha256:<hash>]");
            return;
        }
        String source = args[1];
        String hash = null;
        for (int i = 2; i < args.length; i++) {
            if (args[i].toLowerCase(Locale.ROOT).startsWith("sha256:")) hash = args[i].substring(7);
        }
        LoaderConfig cfg = plugin.config();
        BundleFetcher.Kind kind = BundleFetcher.kindOf(source);
        boolean hashRequired = cfg.requireHash && kind == BundleFetcher.Kind.URL;
        long wait = rateLimiter.tryAcquire(key(s));
        if (wait > 0) {
            msg(s, "&cPlease wait " + wait + " s before the next apply/diff.");
            return;
        }
        msg(s, "&7Fetching bundle from &f" + describe(source) + "&7…");
        final String finalHash = hash;
        plugin.fetcher().fetch(source, key(s)).whenComplete((bytes, err) -> Bukkit.getScheduler().runTask(plugin, () -> {
            if (err != null) {
                Throwable cause = err instanceof CompletionException && err.getCause() != null ? err.getCause() : err;
                msg(s, "&cCould not fetch the bundle: " + cause.getMessage());
                return;
            }
            // Verification is CPU work on a small zip; run it async, then apply on the main thread.
            plugin.executor().execute(() -> {
                ApplyPipeline.Plan plan;
                try {
                    plan = plugin.pipeline().plan(bytes, finalHash, hashRequired, describe(source));
                } catch (Exception e) {
                    msg(s, "&cRejected: " + e.getMessage());
                    plugin.audit().record(key(s), dryRun ? "diff-rejected" : "apply-rejected", describe(source) + ": " + e.getMessage());
                    return;
                }
                Bukkit.getScheduler().runTask(plugin, () -> {
                    for (String line : plan.summaryLines()) msg(s, "&7" + line);
                    if (dryRun) {
                        msg(s, "&aDry run only — nothing was applied.");
                        return;
                    }
                    if (cfg.requireConfirm) {
                        pending.put(key(s), new Pending(plan, System.currentTimeMillis() + cfg.confirmTimeoutSeconds * 1000L));
                        msg(s, "&eRun &f/vex confirm &ewithin " + cfg.confirmTimeoutSeconds + " s to apply v" + plan.manifest.version + ".");
                        return;
                    }
                    doApply(s, plan);
                });
            });
        }));
    }

    private void confirm(CommandSender s) {
        Pending p = pending.remove(key(s));
        if (p == null || p.expiresAt() < System.currentTimeMillis()) {
            msg(s, "&cNothing to confirm (or it expired). Run /vex apply <source> first.");
            return;
        }
        doApply(s, p.plan());
    }

    private void doApply(CommandSender s, ApplyPipeline.Plan plan) {
        try {
            ApplyPipeline.Result r = plugin.pipeline().apply(plan, key(s));
            msg(s, "&aApplied v" + r.version() + ": " + r.changes().size() + " file(s) changed" + (r.packSha1() != null ? ", pack sha1 " + r.packSha1() : "") + ".");
            for (var c : r.changes()) msg(s, "&7  " + c.kind() + "  " + c.path());
            for (String w : r.warnings()) msg(s, "&e  Warning: " + w);
            if (r.packSha1() != null) {
                int sent = plugin.sendPackToAll();
                msg(s, "&7Resource pack sent to " + sent + " online player(s).");
            }
            if (!(s instanceof ConsoleCommandSender)) plugin.getLogger().info("Applied v" + r.version() + " (" + r.changes().size() + " files) for " + s.getName());
        } catch (ApplyPipeline.ApplyException e) {
            msg(s, "&c" + e.getMessage());
            plugin.getLogger().warning("Apply failed: " + e.getMessage());
        }
    }

    /* ------------------------------------------------------------ rollback / reload / pack / chunk */

    private void rollback(CommandSender s, String[] args) {
        int n = 1;
        if (args.length > 1) {
            try {
                n = Integer.parseInt(args[1]);
            } catch (NumberFormatException e) {
                msg(s, "&cUsage: /vex rollback [n]");
                return;
            }
        }
        try {
            String restored = plugin.pipeline().rollback(n, key(s));
            msg(s, "&aRestored backup " + restored + " and reloaded.");
        } catch (ApplyPipeline.ApplyException e) {
            msg(s, "&c" + e.getMessage());
        }
    }

    private void backups(CommandSender s) {
        try {
            List<Path> list = plugin.store().listBackups();
            if (list.isEmpty()) msg(s, "&7No backups yet.");
            else for (String line : plugin.pipeline().describeBackups(list).split("\n")) msg(s, "&7" + line);
        } catch (Exception e) {
            msg(s, "&c" + e.getMessage());
        }
    }

    private void reload(CommandSender s) {
        try {
            plugin.reloadRuntime();
            msg(s, "&aReloaded scripts (" + plugin.runtime().loadedScripts() + ") and menus (" + plugin.menus().templates().keySet() + ").");
        } catch (Exception e) {
            msg(s, "&cReload failed: " + e.getMessage());
        }
    }

    private void pack(CommandSender s, String[] args) {
        if (plugin.packDelivery().target().isEmpty()) {
            msg(s, "&cNo resource pack to send (project has none, or no pack.url / pack.server configured).");
            return;
        }
        if (args.length > 1 && !args[1].equalsIgnoreCase("all")) {
            Player p = Bukkit.getPlayerExact(args[1]);
            if (p == null) {
                msg(s, "&cPlayer " + args[1] + " is not online.");
                return;
            }
            plugin.packDelivery().send(p);
            msg(s, "&aPack sent to " + p.getName() + ".");
            return;
        }
        if (args.length == 1 && s instanceof Player p) {
            plugin.packDelivery().send(p);
            msg(s, "&aPack sent to you.");
            return;
        }
        msg(s, "&aPack sent to " + plugin.sendPackToAll() + " player(s).");
    }

    private void chunk(CommandSender s, String[] args) {
        if (args.length < 3) {
            msg(s, "&cUsage: /vex chunk <i>/<n> <base64url-data>");
            return;
        }
        Matcher m = CHUNK_INDEX.matcher(args[1]);
        if (!m.matches()) {
            msg(s, "&cChunk index must look like 2/5");
            return;
        }
        try {
            ChunkAssembler asm = plugin.chunks();
            String status = asm.add(key(s), Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), args[2]);
            msg(s, "&7" + status + (asm.received(key(s)) == Integer.parseInt(m.group(2)) ? " &a— all received, run /vex apply chunks" : ""));
        } catch (IllegalArgumentException e) {
            msg(s, "&c" + e.getMessage());
        }
    }

    /* ------------------------------------------------------------ helpers */

    static String key(CommandSender s) {
        return s instanceof Player p ? p.getName() : "console";
    }

    private static String describe(String source) {
        if (source.length() > 120) return source.substring(0, 117) + "…";
        return source;
    }

    private static void msg(CommandSender s, String text) {
        s.sendMessage(Text.component(text));
    }

    @Override
    public List<String> onTabComplete(CommandSender sender, Command command, String alias, String[] args) {
        if (!sender.hasPermission(PERMISSION)) return List.of();
        List<String> out = new ArrayList<>();
        if (args.length == 1) {
            for (String s : List.of("apply", "diff", "status", "confirm", "rollback", "backups", "reload", "pack", "chunk")) {
                if (s.startsWith(args[0].toLowerCase(Locale.ROOT))) out.add(s);
            }
        } else if (args.length == 2 && (args[0].equalsIgnoreCase("apply") || args[0].equalsIgnoreCase("diff"))) {
            out.add("chunks");
            out.add("file:");
            out.add("https://");
        } else if (args.length == 2 && args[0].equalsIgnoreCase("pack")) {
            out.add("all");
            for (Player p : Bukkit.getOnlinePlayers()) out.add(p.getName());
        }
        return out;
    }
}
