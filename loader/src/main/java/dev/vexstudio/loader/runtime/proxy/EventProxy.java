package dev.vexstudio.loader.runtime.proxy;

import org.bukkit.event.Cancellable;

import java.util.function.Supplier;

/**
 * The {@code event} object handed to handlers. Context members (player, block, message, sender, args, menu,
 * slot, item, clickType, text, page) are set per event; {@code cancel()} works until the handler first awaits.
 */
public final class EventProxy extends ProxyBase {
    private boolean cancelled;
    private final Cancellable cancellable;

    public EventProxy(Cancellable cancellable) {
        this.cancellable = cancellable;
        fn("cancel", args -> {
            cancelled = true;
            if (cancellable != null) cancellable.setCancelled(true);
            return null;
        });
        prop("isCancelled", () -> cancellable != null ? cancellable.isCancelled() : cancelled);
    }

    public EventProxy with(String name, Object value) {
        constant(name, Conv.toGuest(value));
        return this;
    }

    public EventProxy withLazy(String name, Supplier<Object> value) {
        prop(name, value);
        return this;
    }

    public boolean cancelled() {
        return cancellable != null ? cancellable.isCancelled() : cancelled;
    }

    @Override
    public String toString() {
        return "event";
    }
}
