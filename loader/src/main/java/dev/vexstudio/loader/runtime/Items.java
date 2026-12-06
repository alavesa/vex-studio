package dev.vexstudio.loader.runtime;

import dev.vexstudio.loader.text.Text;
import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.SkullMeta;

import java.util.ArrayList;
import java.util.List;

/** Builds item stacks from the editor's item description (shared by scripts and menus). */
public final class Items {
    private Items() {}

    /** Mutable description mirroring {@code SlotItem} in the editor. */
    public static final class Def {
        public String material = "STONE";
        public int amount = 1;
        public String name;
        public List<String> lore;
        public boolean glow;
        public Integer customModelData;
        public boolean hideTooltip;
        /** "playerHead" | "variable" | null */
        public String dynamicSource;
        public String dynamicPlayer;
        public String dynamicVariable;

        public Def copy() {
            Def d = new Def();
            d.material = material;
            d.amount = amount;
            d.name = name;
            d.lore = lore == null ? null : new ArrayList<>(lore);
            d.glow = glow;
            d.customModelData = customModelData;
            d.hideTooltip = hideTooltip;
            d.dynamicSource = dynamicSource;
            d.dynamicPlayer = dynamicPlayer;
            d.dynamicVariable = dynamicVariable;
            return d;
        }
    }

    public static ItemStack basic(String material, int amount) {
        Material mat = McIds.material(material).orElseThrow(() -> new IllegalArgumentException("Unknown item or block type: " + material));
        return new ItemStack(mat, Math.max(1, Math.min(mat.getMaxStackSize() == 0 ? 64 : 99, amount)));
    }

    /**
     * Builds the stack for a viewer. {@code variableValue} substitutes {value} in name/lore for dynamic variable items.
     */
    public static ItemStack build(Def def, Player viewer, String variableValue) {
        ItemStack stack;
        String name = def.name;
        List<String> lore = def.lore;
        if ("playerHead".equals(def.dynamicSource)) {
            stack = new ItemStack(Material.PLAYER_HEAD, Math.max(1, def.amount));
            if (stack.getItemMeta() instanceof SkullMeta skull) {
                if (def.dynamicPlayer != null && !def.dynamicPlayer.isBlank() && !"{player}".equals(def.dynamicPlayer)) {
                    skull.setOwningPlayer(Bukkit.getOfflinePlayer(def.dynamicPlayer));
                } else if (viewer != null) {
                    skull.setOwningPlayer(viewer);
                }
                stack.setItemMeta(skull);
            }
        } else {
            stack = basic(def.material, def.amount);
        }
        if ("variable".equals(def.dynamicSource)) {
            String v = variableValue == null ? "" : variableValue;
            if (name != null) name = name.replace("{value}", v);
            if (lore != null) {
                List<String> l = new ArrayList<>();
                for (String line : lore) l.add(line.replace("{value}", v));
                lore = l;
            }
        }
        if (viewer != null) {
            if (name != null) name = name.replace("{player}", viewer.getName());
        }
        ItemMeta meta = stack.getItemMeta();
        if (meta != null) {
            if (name != null) meta.displayName(noItalic(Text.component(name)));
            if (lore != null) {
                List<Component> l = new ArrayList<>();
                for (String line : lore) l.add(noItalic(Text.component(line)));
                meta.lore(l);
            }
            if (def.glow) meta.setEnchantmentGlintOverride(true);
            if (def.customModelData != null) meta.setCustomModelData(def.customModelData);
            if (def.hideTooltip) meta.setHideTooltip(true);
            stack.setItemMeta(meta);
        }
        return stack;
    }

    /** Applies {name, lore, glow, customModelData, hideTooltip} to a copy of a stack (scripts' {@code vex.itemWith}). */
    public static ItemStack with(ItemStack base, String name, List<String> lore, Boolean glow, Integer customModelData, Boolean hideTooltip) {
        ItemStack stack = base.clone();
        ItemMeta meta = stack.getItemMeta();
        if (meta == null) return stack;
        if (name != null) meta.displayName(noItalic(Text.component(name)));
        if (lore != null) {
            List<Component> l = new ArrayList<>();
            for (String line : lore) l.add(noItalic(Text.component(line)));
            meta.lore(l);
        }
        if (glow != null) meta.setEnchantmentGlintOverride(glow);
        if (customModelData != null) meta.setCustomModelData(customModelData);
        if (hideTooltip != null) meta.setHideTooltip(hideTooltip);
        stack.setItemMeta(meta);
        return stack;
    }

    /** Minecraft italicises custom names by default; designers rarely want that. */
    private static Component noItalic(Component c) {
        return c.decoration(net.kyori.adventure.text.format.TextDecoration.ITALIC, c.decoration(net.kyori.adventure.text.format.TextDecoration.ITALIC) == net.kyori.adventure.text.format.TextDecoration.State.TRUE
                ? net.kyori.adventure.text.format.TextDecoration.State.TRUE
                : net.kyori.adventure.text.format.TextDecoration.State.FALSE);
    }
}
