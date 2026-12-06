package dev.vexstudio.loader.runtime;

import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandMap;
import org.bukkit.command.CommandSender;
import org.bukkit.command.PluginCommand;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Registers script commands. Commands listed in plugin.yml (the exported jar) already exist as PluginCommands:
 * we attach an executor. Anything else is registered dynamically in the command map and removed on reload.
 */
public final class CommandRegistrar {
    public interface Handler {
        void run(CommandSender sender, String label, String[] args);
    }

    private final JavaPlugin plugin;
    private final List<PluginCommand> attached = new ArrayList<>();
    private final List<Command> dynamic = new ArrayList<>();

    public CommandRegistrar(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    public void register(String rawName, Handler handler) {
        String name = rawName.trim().toLowerCase(Locale.ROOT).replaceAll("^/+", "");
        if (name.isEmpty() || "vex".equals(name)) throw new IllegalArgumentException("Invalid command name: " + rawName);
        PluginCommand existing = plugin.getCommand(name);
        if (existing != null) {
            existing.setExecutor((sender, cmd, label, args) -> {
                handler.run(sender, label, args);
                return true;
            });
            attached.add(existing);
            return;
        }
        Command cmd = new Command(name) {
            @Override
            public boolean execute(CommandSender sender, String label, String[] args) {
                handler.run(sender, label, args);
                return true;
            }
        };
        cmd.setDescription("Vex script command");
        CommandMap map = Bukkit.getCommandMap();
        map.register(plugin.getName().toLowerCase(Locale.ROOT), cmd);
        dynamic.add(cmd);
    }

    public List<String> names() {
        List<String> out = new ArrayList<>();
        for (PluginCommand c : attached) out.add(c.getName());
        for (Command c : dynamic) out.add(c.getName());
        return out;
    }

    public void unregisterAll() {
        for (PluginCommand c : attached) {
            c.setExecutor((sender, cmd, label, args) -> {
                sender.sendMessage("This command is not available right now (scripts are reloading).");
                return true;
            });
        }
        attached.clear();
        CommandMap map = Bukkit.getCommandMap();
        Map<String, Command> known = map.getKnownCommands();
        String prefix = plugin.getName().toLowerCase(Locale.ROOT) + ":";
        for (Command c : dynamic) {
            c.unregister(map);
            known.remove(c.getName(), c);
            known.remove(prefix + c.getName(), c);
            for (String alias : c.getAliases()) {
                known.remove(alias, c);
                known.remove(prefix + alias, c);
            }
        }
        dynamic.clear();
    }

    /** Pushes the new command tree to clients (tab completion). */
    public void refreshClients() {
        for (Player p : Bukkit.getOnlinePlayers()) p.updateCommands();
    }
}
