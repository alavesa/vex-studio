package dev.vexstudio.loader.runtime;

import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

/** What scripts can do with menus ({@code vex.gui.*}); implemented by the menu manager. */
public interface GuiBridge {
    void open(String menu, Player player);

    void close(Player player);

    void setSlot(String menu, int slot, ItemStack item);

    void setSlotFor(Player player, int slot, ItemStack item);

    void setTitleFor(Player player, String title);

    boolean isOpen(Player player, String menu);

    /** Close every open menu, e.g. before a reload. */
    void closeAll(String reason);

    /** Script-side hooks the menu manager calls. */
    interface Sink {
        /** Returns true when a handler cancelled the event. */
        void click(String menu, dev.vexstudio.loader.runtime.proxy.EventProxy event);

        void close(String menu, dev.vexstudio.loader.runtime.proxy.EventProxy event);

        /** Value of a top-level script variable, for dynamic menu items. */
        String variable(String name);
    }

    void setSink(Sink sink);
}
