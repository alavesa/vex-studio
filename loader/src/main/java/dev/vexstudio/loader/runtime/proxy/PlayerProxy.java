package dev.vexstudio.loader.runtime.proxy;

import dev.vexstudio.loader.runtime.McIds;
import dev.vexstudio.loader.text.Text;
import net.kyori.adventure.title.Title;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.Material;
import org.bukkit.Sound;
import org.bukkit.attribute.Attribute;
import org.bukkit.attribute.AttributeInstance;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.PlayerInventory;
import org.bukkit.potion.PotionEffect;
import org.bukkit.potion.PotionEffectType;

import java.util.Locale;
import java.util.Optional;

/** The {@code VexPlayer} surface: entity + sender + player-only members. */
public final class PlayerProxy extends EntityProxy {
    private final Player player;

    public PlayerProxy(Player player) {
        super(player);
        this.player = player;
        prop("name", player::getName);
        constant("isPlayer", true);
        prop("world", () -> player.getWorld().getName());
        prop("health", player::getHealth);
        prop("maxHealth", () -> {
            AttributeInstance a = player.getAttribute(Attribute.MAX_HEALTH);
            return a == null ? 20.0 : a.getValue();
        });
        prop("food", () -> (double) player.getFoodLevel());
        prop("level", () -> (double) player.getLevel());
        prop("gameMode", () -> player.getGameMode().name());
        prop("isOp", player::isOp);
        prop("isSneaking", player::isSneaking);
        prop("isSprinting", player::isSprinting);
        prop("isFlying", player::isFlying);
        prop("isOnGround", player::isOnGround);
        prop("isInWater", player::isInWater);
        prop("isOnline", player::isOnline);
        prop("uuid", () -> player.getUniqueId().toString());
        prop("mainHand", () -> new ItemProxy(player.getInventory().getItemInMainHand()));
        prop("offHand", () -> new ItemProxy(player.getInventory().getItemInOffHand()));
        prop("helmet", () -> new ItemProxy(player.getInventory().getHelmet()));
        prop("chestplate", () -> new ItemProxy(player.getInventory().getChestplate()));
        prop("leggings", () -> new ItemProxy(player.getInventory().getLeggings()));
        prop("boots", () -> new ItemProxy(player.getInventory().getBoots()));

        fn("sendMessage", args -> {
            player.sendMessage(Text.component(Conv.str(args, 0)));
            return null;
        });
        fn("hasPermission", args -> player.hasPermission(Conv.str(args, 0)));
        fn("sendActionBar", args -> {
            player.sendActionBar(Text.component(Conv.str(args, 0)));
            return null;
        });
        fn("sendTitle", args -> {
            player.showTitle(Title.title(Text.component(Conv.str(args, 0)), Text.component(Conv.str(args, 1))));
            return null;
        });
        fn("give", args -> {
            ItemProxy item = Conv.proxy(args, 0, ItemProxy.class, "item");
            ItemStack stack = item.stack();
            if (stack.getType().isAir()) return null;
            var left = player.getInventory().addItem(stack);
            left.values().forEach(rest -> player.getWorld().dropItem(player.getLocation(), rest));
            return null;
        });
        fn("hasItem", args -> {
            Optional<Material> mat = McIds.material(Conv.str(args, 0));
            int amount = Conv.integer(args, 1, 1);
            return mat.isPresent() && count(player.getInventory(), mat.get()) >= amount;
        });
        fn("removeItem", args -> {
            Optional<Material> mat = McIds.material(Conv.str(args, 0));
            if (mat.isEmpty()) return false;
            return remove(player.getInventory(), mat.get(), Conv.integer(args, 1, 1));
        });
        fn("clearInventory", args -> {
            player.getInventory().clear();
            return null;
        });
        fn("playSound", args -> {
            Optional<Sound> sound = McIds.sound(Conv.str(args, 0));
            float vol = (float) Conv.num(args, 1, 1);
            float pitch = (float) Conv.num(args, 2, 1);
            if (sound.isPresent()) player.playSound(player.getLocation(), sound.get(), vol, pitch);
            else throw new IllegalArgumentException("Unknown sound: " + Conv.str(args, 0));
            return null;
        });
        fn("addEffect", args -> {
            Optional<PotionEffectType> type = McIds.effect(Conv.str(args, 0));
            if (type.isEmpty()) throw new IllegalArgumentException("Unknown potion effect: " + Conv.str(args, 0));
            int ticks = (int) Math.round(Conv.num(args, 1, 10) * 20);
            int amplifier = Math.max(0, Conv.integer(args, 2, 1) - 1);
            player.addPotionEffect(new PotionEffect(type.get(), ticks, amplifier));
            return null;
        });
        fn("clearEffects", args -> {
            for (PotionEffect e : player.getActivePotionEffects()) player.removePotionEffect(e.getType());
            return null;
        });
        fn("setHealth", args -> {
            AttributeInstance a = player.getAttribute(Attribute.MAX_HEALTH);
            double max = a == null ? 20.0 : a.getValue();
            player.setHealth(Math.max(0, Math.min(max, Conv.num(args, 0, max))));
            return null;
        });
        fn("setFood", args -> {
            player.setFoodLevel((int) Math.max(0, Math.min(20, Conv.num(args, 0, 20))));
            return null;
        });
        fn("setLevel", args -> {
            player.setLevel((int) Math.max(0, Conv.num(args, 0, 0)));
            return null;
        });
        fn("setGameMode", args -> {
            try {
                player.setGameMode(GameMode.valueOf(Conv.str(args, 0).trim().toUpperCase(Locale.ROOT)));
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("Unknown game mode: " + Conv.str(args, 0));
            }
            return null;
        });
        fn("kick", args -> {
            player.kick(Text.component(Conv.str(args, 0)));
            return null;
        });
        fn("runCommand", args -> {
            String cmd = Conv.str(args, 0).trim();
            if (cmd.startsWith("/")) cmd = cmd.substring(1);
            return Bukkit.dispatchCommand(player, cmd);
        });
    }

    public Player player() {
        return player;
    }

    private static int count(PlayerInventory inv, Material mat) {
        int n = 0;
        for (ItemStack s : inv.getContents()) if (s != null && s.getType() == mat) n += s.getAmount();
        return n;
    }

    private static boolean remove(PlayerInventory inv, Material mat, int amount) {
        if (count(inv, mat) < amount) return false;
        int left = amount;
        ItemStack[] contents = inv.getContents();
        for (int i = 0; i < contents.length && left > 0; i++) {
            ItemStack s = contents[i];
            if (s == null || s.getType() != mat) continue;
            int take = Math.min(left, s.getAmount());
            left -= take;
            if (take == s.getAmount()) inv.setItem(i, null);
            else {
                s.setAmount(s.getAmount() - take);
                inv.setItem(i, s);
            }
        }
        return true;
    }

    @Override
    public String toString() {
        return "player(" + player.getName() + ")";
    }
}
