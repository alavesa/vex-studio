package dev.vexstudio.loader.gui;

import dev.vexstudio.loader.runtime.GuiBridge;
import dev.vexstudio.loader.runtime.Items;
import dev.vexstudio.loader.runtime.proxy.EventProxy;
import dev.vexstudio.loader.runtime.proxy.ItemProxy;
import dev.vexstudio.loader.runtime.proxy.PlayerProxy;
import dev.vexstudio.loader.text.Text;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.ClickType;
import org.bukkit.event.inventory.InventoryClickEvent;
import org.bukkit.event.inventory.InventoryCloseEvent;
import org.bukkit.event.inventory.InventoryDragEvent;
import org.bukkit.event.inventory.InventoryType;
import org.bukkit.inventory.Inventory;
import org.bukkit.inventory.InventoryHolder;
import org.bukkit.inventory.InventoryView;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.view.AnvilView;
import org.bukkit.plugin.java.JavaPlugin;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.logging.Level;
import java.util.stream.Stream;

/**
 * Menu templates (from gui/*.json) and per-player menu sessions. All methods run on the main thread.
 */
public final class MenuManager implements GuiBridge, Listener {
    /** Marks our inventories. */
    public static final class Holder implements InventoryHolder {
        final Session session;

        Holder(Session session) {
            this.session = session;
        }

        @Override
        public Inventory getInventory() {
            return session.inventory;
        }
    }

    /** One open menu for one player. */
    public final class Session {
        final UUID player;
        final MenuTemplate template;
        Inventory inventory;
        int page = 1;
        final Map<Integer, ItemStack> overrides = new HashMap<>();
        final Set<Integer> toggled = new HashSet<>();
        boolean closingProgrammatically;

        Session(Player p, MenuTemplate t) {
            this.player = p.getUniqueId();
            this.template = t;
        }
    }

    private final JavaPlugin plugin;
    private final Map<String, MenuTemplate> templates = new LinkedHashMap<>();
    /** Script-side overrides of template slots (vex.gui.setSlot). */
    private final Map<String, Map<Integer, ItemStack>> templateOverrides = new HashMap<>();
    private final Map<UUID, Session> sessions = new HashMap<>();
    private Sink sink;

    public MenuManager(JavaPlugin plugin) {
        this.plugin = plugin;
        Bukkit.getPluginManager().registerEvents(this, plugin);
    }

    /* ------------------------------------------------------------ templates */

    public void loadFrom(Path guiDir) throws IOException {
        templates.clear();
        templateOverrides.clear();
        if (!Files.isDirectory(guiDir)) return;
        try (Stream<Path> files = Files.list(guiDir)) {
            for (Path p : files.filter(f -> f.getFileName().toString().endsWith(".json")).sorted().toList()) {
                try {
                    MenuTemplate t = MenuJson.parse(Files.readString(p, StandardCharsets.UTF_8));
                    templates.put(t.name, t);
                } catch (RuntimeException e) {
                    throw new IOException("Invalid menu file " + p.getFileName() + ": " + e.getMessage(), e);
                }
            }
        }
    }

    public Map<String, MenuTemplate> templates() {
        return Map.copyOf(templates);
    }

    @Override
    public void setSink(Sink sink) {
        this.sink = sink;
    }

    /* ------------------------------------------------------------ GuiBridge */

    @Override
    public void open(String menuName, Player player) {
        MenuTemplate t = templates.get(menuName);
        if (t == null) {
            // Case-insensitive fallback helps when the block says "shop" and the menu is "Shop".
            for (MenuTemplate c : templates.values()) if (c.name.equalsIgnoreCase(menuName)) t = c;
        }
        if (t == null) throw new IllegalArgumentException("No menu named \"" + menuName + "\". Known menus: " + templates.keySet());
        Session existing = sessions.get(player.getUniqueId());
        if (existing != null) {
            existing.closingProgrammatically = true;
            player.closeInventory();
            sessions.remove(player.getUniqueId());
        }
        Session s = new Session(player, t);
        Holder holder = new Holder(s);
        var title = Text.component(t.title);
        s.inventory = switch (t.type) {
            case CHEST -> Bukkit.createInventory(holder, t.rows * 9, title);
            case HOPPER -> Bukkit.createInventory(holder, InventoryType.HOPPER, title);
            case DISPENSER -> Bukkit.createInventory(holder, InventoryType.DISPENSER, title);
            case DROPPER -> Bukkit.createInventory(holder, InventoryType.DROPPER, title);
            case ANVIL -> Bukkit.createInventory(holder, InventoryType.ANVIL, title);
        };
        render(s, player);
        sessions.put(player.getUniqueId(), s);
        player.openInventory(s.inventory);
    }

    @Override
    public void close(Player player) {
        Session s = sessions.get(player.getUniqueId());
        if (s == null) return;
        s.closingProgrammatically = true;
        player.closeInventory();
    }

    @Override
    public void setSlot(String menu, int slot, ItemStack item) {
        MenuTemplate t = templates.get(menu);
        if (t == null) throw new IllegalArgumentException("No menu named \"" + menu + "\"");
        templateOverrides.computeIfAbsent(menu, k -> new HashMap<>()).put(slot, item);
        for (Session s : sessions.values()) {
            if (s.template == t) {
                Player p = Bukkit.getPlayer(s.player);
                if (p != null) render(s, p);
            }
        }
    }

    @Override
    public void setSlotFor(Player player, int slot, ItemStack item) {
        Session s = sessions.get(player.getUniqueId());
        if (s == null) return;
        s.overrides.put(slot, item);
        if (slot >= 0 && slot < s.inventory.getSize()) s.inventory.setItem(slot, item);
    }

    @Override
    public void setTitleFor(Player player, String title) {
        Session s = sessions.get(player.getUniqueId());
        if (s == null) return;
        InventoryView view = player.getOpenInventory();
        if (view.getTopInventory() == s.inventory) view.setTitle(Text.legacy(title));
    }

    @Override
    public boolean isOpen(Player player, String menu) {
        Session s = sessions.get(player.getUniqueId());
        return s != null && s.template.name.equalsIgnoreCase(menu);
    }

    @Override
    public void closeAll(String reason) {
        for (Session s : List.copyOf(sessions.values())) {
            Player p = Bukkit.getPlayer(s.player);
            if (p != null) {
                s.closingProgrammatically = true;
                p.closeInventory();
                if (reason != null && !reason.isEmpty()) p.sendMessage(Text.component("&7" + reason));
            }
        }
        sessions.clear();
    }

    public int openCount() {
        return sessions.size();
    }

    /* ------------------------------------------------------------ rendering */

    private void render(Session s, Player viewer) {
        Inventory inv = s.inventory;
        Map<Integer, ItemStack> tplOverrides = templateOverrides.getOrDefault(s.template.name, Map.of());
        for (int i = 0; i < inv.getSize(); i++) {
            ItemStack stack = null;
            if (s.overrides.containsKey(i)) stack = s.overrides.get(i);
            else if (tplOverrides.containsKey(i)) stack = tplOverrides.get(i);
            else {
                MenuTemplate.Slot slot = s.template.slots.get(i);
                if (slot != null) {
                    Items.Def def = s.toggled.contains(i) && slot.altItem != null ? slot.altItem : slot.item;
                    try {
                        String var = def.dynamicVariable != null && sink != null ? sink.variable(def.dynamicVariable) : null;
                        stack = Items.build(def, viewer, var);
                    } catch (RuntimeException e) {
                        plugin.getLogger().log(Level.WARNING, "Menu " + s.template.name + " slot " + i + ": " + e.getMessage());
                        stack = new ItemStack(Material.BARRIER);
                    }
                }
            }
            inv.setItem(i, stack);
        }
    }

    /* ------------------------------------------------------------ events */

    @EventHandler(priority = EventPriority.HIGH)
    public void onClick(InventoryClickEvent e) {
        if (!(e.getView().getTopInventory().getHolder() instanceof Holder holder)) return;
        Session s = holder.session;
        if (!(e.getWhoClicked() instanceof Player player)) return;
        Inventory clicked = e.getClickedInventory();
        boolean inMenu = clicked != null && clicked.equals(s.inventory);
        // Moving items into the menu from the player's inventory is never allowed.
        if (!inMenu) {
            if (e.getClick().isShiftClick() || e.getClick() == ClickType.DOUBLE_CLICK || e.getAction().name().contains("COLLECT")) e.setCancelled(true);
            return;
        }
        int slotIndex = e.getSlot();
        MenuTemplate.Slot slot = s.template.slots.get(slotIndex);
        boolean locked = slot == null || slot.behavior.locked;
        if (locked) e.setCancelled(true);
        if (s.template.type == MenuTemplate.Type.ANVIL) e.setCancelled(true);

        String text = null;
        if (s.template.type == MenuTemplate.Type.ANVIL && e.getView() instanceof AnvilView av) {
            text = av.getRenameText();
            if (slotIndex != 2) {
                return; // Only the result slot "submits" the text.
            }
        }

        MenuTemplate.Action action = slot == null ? MenuTemplate.Action.of("event") : slot.behavior.forClick(e.getClick());
        ItemStack current = e.getCurrentItem();
        EventProxy ev = new EventProxy(e)
                .with("player", new PlayerProxy(player))
                .with("menu", s.template.name)
                .with("slot", (double) slotIndex)
                .with("item", current == null ? null : new ItemProxy(current))
                .with("clickType", e.getClick().name())
                .with("page", (double) s.page)
                .with("text", text == null ? "" : text);
        execute(action, s, player, ev);
    }

    private void execute(MenuTemplate.Action action, Session s, Player player, EventProxy ev) {
        switch (action.type == null ? "event" : action.type.toLowerCase(Locale.ROOT)) {
            case "none" -> { }
            case "event" -> {
                if (sink != null) sink.click(s.template.name, ev);
            }
            case "command" -> {
                if (action.command == null || action.command.isBlank()) return;
                String cmd = action.command.replace("{player}", player.getName()).replace("{page}", String.valueOf(s.page)).trim();
                if (cmd.startsWith("/")) cmd = cmd.substring(1);
                Bukkit.dispatchCommand(action.asConsole ? Bukkit.getConsoleSender() : player, cmd);
                if (sink != null) sink.click(s.template.name, ev);
            }
            case "close" -> {
                if (sink != null) sink.click(s.template.name, ev);
                close(player);
            }
            case "open" -> {
                if (sink != null) sink.click(s.template.name, ev);
                if (action.menu != null && !action.menu.isBlank()) {
                    final String target = action.menu;
                    Bukkit.getScheduler().runTask(plugin, () -> {
                        try {
                            open(target, player);
                        } catch (RuntimeException ex) {
                            player.sendMessage(Text.component("&c" + ex.getMessage()));
                        }
                    });
                }
            }
            case "page" -> {
                int pages = s.template.pages;
                if ("prev".equalsIgnoreCase(action.direction)) s.page = s.page <= 1 ? pages : s.page - 1;
                else s.page = s.page >= pages ? 1 : s.page + 1;
                s.overrides.clear();
                render(s, player);
                if (sink != null) sink.click(s.template.name, ev);
            }
            case "toggle" -> {
                int slotIndex = (int) Math.round(((Number) ev.getMember("slot")).doubleValue());
                if (!s.toggled.remove(slotIndex)) s.toggled.add(slotIndex);
                render(s, player);
                if (sink != null) sink.click(s.template.name, ev);
            }
            default -> {
                if (sink != null) sink.click(s.template.name, ev);
            }
        }
    }

    @EventHandler(priority = EventPriority.HIGH)
    public void onDrag(InventoryDragEvent e) {
        if (!(e.getView().getTopInventory().getHolder() instanceof Holder holder)) return;
        int size = holder.session.inventory.getSize();
        for (int raw : e.getRawSlots()) {
            if (raw < size) {
                MenuTemplate.Slot slot = holder.session.template.slots.get(raw);
                if (slot == null || slot.behavior.locked) {
                    e.setCancelled(true);
                    return;
                }
            }
        }
    }

    @EventHandler
    public void onClose(InventoryCloseEvent e) {
        if (!(e.getView().getTopInventory().getHolder() instanceof Holder holder)) return;
        Session s = holder.session;
        if (!(e.getPlayer() instanceof Player player)) return;
        if (sessions.get(player.getUniqueId()) == s) sessions.remove(player.getUniqueId());
        if (sink != null) {
            sink.close(s.template.name, new EventProxy(null)
                    .with("player", new PlayerProxy(player))
                    .with("menu", s.template.name)
                    .with("page", (double) s.page)
                    .with("programmatic", s.closingProgrammatically));
        }
    }
}
