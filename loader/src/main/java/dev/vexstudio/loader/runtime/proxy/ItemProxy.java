package dev.vexstudio.loader.runtime.proxy;

import dev.vexstudio.loader.text.Text;
import org.bukkit.Material;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;

/** Immutable item snapshot: {type, amount, name}. Mutations go through {@code vex.itemWith}. */
public final class ItemProxy extends ProxyBase {
    private final ItemStack stack;

    public ItemProxy(ItemStack stack) {
        this.stack = stack == null ? new ItemStack(Material.AIR) : stack.clone();
        prop("type", () -> this.stack.getType().name());
        prop("amount", () -> (double) this.stack.getAmount());
        prop("name", () -> {
            ItemMeta meta = this.stack.getItemMeta();
            if (meta == null || !meta.hasDisplayName()) return null;
            return Text.ampersand(meta.displayName());
        });
        prop("isEmpty", () -> this.stack.getType().isAir() || this.stack.getAmount() <= 0);
    }

    public ItemStack stack() {
        return stack.clone();
    }

    @Override
    public String toString() {
        return "item(" + stack.getType().name() + " x" + stack.getAmount() + ")";
    }
}
