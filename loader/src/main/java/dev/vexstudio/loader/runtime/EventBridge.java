package dev.vexstudio.loader.runtime;

import dev.vexstudio.loader.runtime.proxy.BlockProxy;
import dev.vexstudio.loader.runtime.proxy.EventProxy;
import dev.vexstudio.loader.runtime.proxy.ItemProxy;
import dev.vexstudio.loader.runtime.proxy.PlayerProxy;
import dev.vexstudio.loader.runtime.proxy.EntityProxy;
import dev.vexstudio.loader.text.Text;
import io.papermc.paper.event.player.AsyncChatEvent;
import org.bukkit.Bukkit;
import org.bukkit.entity.Player;
import org.bukkit.event.Event;
import org.bukkit.event.EventPriority;
import org.bukkit.event.HandlerList;
import org.bukkit.event.Listener;
import org.bukkit.event.block.Action;
import org.bukkit.event.block.BlockBreakEvent;
import org.bukkit.event.block.BlockPlaceEvent;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.event.entity.PlayerDeathEvent;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.EquipmentSlot;
import org.bukkit.plugin.java.JavaPlugin;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.function.BiConsumer;
import java.util.logging.Level;

/**
 * Bukkit listeners for the script-visible events. Listeners are registered lazily when a script subscribes and
 * all removed on {@link #unregisterAll()}. Every dispatch happens on the main thread.
 */
public final class EventBridge {
    public static final Set<String> EVENTS = Set.of(
            "playerJoin", "playerQuit", "blockBreak", "blockPlace", "blockInteract", "playerChat",
            "playerDeath", "entityDeath", "serverStart");

    private final JavaPlugin plugin;
    private final BiConsumer<String, EventProxy> dispatcher;
    private final Listener listener = new Listener() {};
    private final Set<String> registered = new HashSet<>();

    public EventBridge(JavaPlugin plugin, BiConsumer<String, EventProxy> dispatcher) {
        this.plugin = plugin;
        this.dispatcher = dispatcher;
    }

    public void ensure(String event) {
        if (!EVENTS.contains(event)) throw new IllegalArgumentException("Unknown event \"" + event + "\". Known: " + EVENTS);
        if (!registered.add(event)) return;
        switch (event) {
            case "playerJoin" -> on(PlayerJoinEvent.class, e -> dispatch("playerJoin", new EventProxy(null).with("player", new PlayerProxy(e.getPlayer()))));
            case "playerQuit" -> on(PlayerQuitEvent.class, e -> dispatch("playerQuit", new EventProxy(null).with("player", new PlayerProxy(e.getPlayer()))));
            case "blockBreak" -> on(BlockBreakEvent.class, e -> dispatch("blockBreak", new EventProxy(e)
                    .with("player", new PlayerProxy(e.getPlayer())).with("block", new BlockProxy(e.getBlock()))));
            case "blockPlace" -> on(BlockPlaceEvent.class, e -> dispatch("blockPlace", new EventProxy(e)
                    .with("player", new PlayerProxy(e.getPlayer())).with("block", new BlockProxy(e.getBlockPlaced()))));
            case "blockInteract" -> on(PlayerInteractEvent.class, e -> {
                if (e.getAction() != Action.RIGHT_CLICK_BLOCK || e.getHand() != EquipmentSlot.HAND || e.getClickedBlock() == null) return;
                dispatch("blockInteract", new EventProxy(e)
                        .with("player", new PlayerProxy(e.getPlayer()))
                        .with("block", new BlockProxy(e.getClickedBlock()))
                        .with("item", new ItemProxy(e.getItem())));
            });
            case "playerChat" -> on(AsyncChatEvent.class, e -> {
                EventProxy proxy = new EventProxy(e)
                        .with("player", new PlayerProxy(e.getPlayer()))
                        .with("message", Text.plain(e.message()));
                if (Bukkit.isPrimaryThread()) {
                    dispatch("playerChat", proxy);
                } else {
                    // Chat arrives on a netty thread; scripts only run on the main thread. Wait (briefly) so cancel() works.
                    try {
                        Bukkit.getScheduler().callSyncMethod(plugin, () -> {
                            dispatch("playerChat", proxy);
                            return null;
                        }).get(5, TimeUnit.SECONDS);
                    } catch (Exception ex) {
                        plugin.getLogger().log(Level.WARNING, "playerChat handler did not finish in time: " + ex);
                    }
                }
            });
            case "playerDeath" -> on(PlayerDeathEvent.class, e -> {
                Player killer = e.getEntity().getKiller();
                dispatch("playerDeath", new EventProxy(null)
                        .with("player", new PlayerProxy(e.getEntity()))
                        .with("killer", killer == null ? null : new PlayerProxy(killer)));
            });
            case "entityDeath" -> on(EntityDeathEvent.class, e -> {
                if (e instanceof PlayerDeathEvent) return;
                Player killer = e.getEntity().getKiller();
                dispatch("entityDeath", new EventProxy(null)
                        .with("entity", new EntityProxy(e.getEntity()))
                        .with("killer", killer == null ? null : new PlayerProxy(killer)));
            });
            case "serverStart" -> { /* fired by the runtime after load */ }
            default -> throw new IllegalStateException(event);
        }
    }

    private <T extends Event> void on(Class<T> type, java.util.function.Consumer<T> body) {
        Bukkit.getPluginManager().registerEvent(type, listener, EventPriority.NORMAL, (l, raw) -> {
            if (type.isInstance(raw)) body.accept(type.cast(raw));
        }, plugin, false);
    }

    private void dispatch(String name, EventProxy proxy) {
        dispatcher.accept(name, proxy);
    }

    public void unregisterAll() {
        HandlerList.unregisterAll(listener);
        registered.clear();
    }

    public Map<String, Integer> stats() {
        return Map.of("listeners", registered.size());
    }
}
