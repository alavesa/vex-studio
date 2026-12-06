package dev.vexstudio.loader.runtime;

import dev.vexstudio.loader.runtime.proxy.BlockProxy;
import dev.vexstudio.loader.runtime.proxy.Conv;
import dev.vexstudio.loader.runtime.proxy.EntityProxy;
import dev.vexstudio.loader.runtime.proxy.ItemProxy;
import dev.vexstudio.loader.runtime.proxy.LocationProxy;
import dev.vexstudio.loader.runtime.proxy.PlayerProxy;
import dev.vexstudio.loader.runtime.proxy.ProxyBase;
import dev.vexstudio.loader.runtime.proxy.WorldProxy;
import dev.vexstudio.loader.text.Text;
import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.Material;
import org.bukkit.Particle;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.entity.EntityType;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.graalvm.polyglot.Value;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/** The {@code vex} global. Mirrors {@code src/runtime/vex-api.d.ts}. */
final class VexApi extends ProxyBase {
    private static final int MAX_FILL = 32_768;

    VexApi(ScriptRuntime rt) {
        /* ---- registration ---- */
        fn("on", args -> {
            rt.on(Conv.str(args, 0), callable(args, 1));
            return null;
        });
        fn("command", args -> {
            rt.command(Conv.str(args, 0), callable(args, 1));
            return null;
        });
        fn("every", args -> {
            rt.every(Math.round(Conv.num(args, 0, 20)), callable(args, 1));
            return null;
        });
        fn("later", args -> {
            rt.later(Math.round(Conv.num(args, 0, 0) * 20), callable(args, 1));
            return null;
        });
        fn("wait", args -> rt.waitTicks(Math.round(Conv.num(args, 0, 0) * 20)));
        fn("waitTicks", args -> rt.waitTicks(Math.round(Conv.num(args, 0, 0))));
        fn("attempt", args -> rt.attempt(callable(args, 0), callable(args, 1)));

        /* ---- messaging ---- */
        fn("log", args -> {
            rt.plugin().getLogger().info(Text.strip(Conv.str(args, 0)));
            return null;
        });
        fn("broadcast", args -> {
            Bukkit.broadcast(Text.component(Conv.str(args, 0)));
            return null;
        });
        fn("runCommand", args -> {
            String cmd = Conv.str(args, 0).trim();
            if (cmd.startsWith("/")) cmd = cmd.substring(1);
            return Bukkit.dispatchCommand(Bukkit.getConsoleSender(), cmd);
        });
        fn("stripColors", args -> Text.strip(Conv.str(args, 0)));

        /* ---- players ---- */
        fn("player", args -> {
            Player p = Bukkit.getPlayerExact(Conv.str(args, 0));
            return p == null ? null : new PlayerProxy(p);
        });
        fn("onlinePlayers", args -> {
            List<Object> out = new ArrayList<>();
            for (Player p : Bukkit.getOnlinePlayers()) out.add(new PlayerProxy(p));
            return Conv.toGuest(out);
        });
        fn("isOnline", args -> {
            PlayerProxy p = Conv.proxyOrNull(args, 0, PlayerProxy.class);
            return p != null && p.player().isOnline();
        });
        fn("playerHead", args -> {
            PlayerProxy p = Conv.proxy(args, 0, PlayerProxy.class, "player");
            Items.Def def = new Items.Def();
            def.dynamicSource = "playerHead";
            def.name = "&f" + p.player().getName();
            return new ItemProxy(Items.build(def, p.player(), null));
        });
        fn("sendPack", args -> {
            PlayerProxy p = Conv.proxy(args, 0, PlayerProxy.class, "player");
            rt.sendPack(p.player());
            return null;
        });

        /* ---- world ---- */
        fn("loc", args -> LocationProxy.of(Conv.str(args, 0), Conv.num(args, 1, 0), Conv.num(args, 2, 0), Conv.num(args, 3, 0)));
        fn("world", args -> new WorldProxy(world(Conv.str(args, 0))));
        fn("setBlock", args -> {
            Location loc = Conv.proxy(args, 0, LocationProxy.class, "location").location();
            Material mat = material(Conv.str(args, 1));
            loc.getBlock().setType(mat);
            return null;
        });
        fn("blockAt", args -> new BlockProxy(Conv.proxy(args, 0, LocationProxy.class, "location").location().getBlock()));
        fn("fill", args -> {
            Location a = Conv.proxy(args, 0, LocationProxy.class, "location").location();
            Location b = Conv.proxy(args, 1, LocationProxy.class, "location").location();
            Material mat = material(Conv.str(args, 2));
            World w = a.getWorld();
            if (w == null) return 0;
            int x1 = Math.min(a.getBlockX(), b.getBlockX()), x2 = Math.max(a.getBlockX(), b.getBlockX());
            int y1 = Math.min(a.getBlockY(), b.getBlockY()), y2 = Math.max(a.getBlockY(), b.getBlockY());
            int z1 = Math.min(a.getBlockZ(), b.getBlockZ()), z2 = Math.max(a.getBlockZ(), b.getBlockZ());
            long volume = (long) (x2 - x1 + 1) * (y2 - y1 + 1) * (z2 - z1 + 1);
            if (volume > MAX_FILL) throw new IllegalArgumentException("fill: region has " + volume + " blocks; the limit is " + MAX_FILL);
            int n = 0;
            for (int x = x1; x <= x2; x++)
                for (int y = y1; y <= y2; y++)
                    for (int z = z1; z <= z2; z++) {
                        Block block = w.getBlockAt(x, y, z);
                        if (block.getType() != mat) {
                            block.setType(mat);
                            n++;
                        }
                    }
            return n;
        });
        fn("strikeLightning", args -> {
            Location loc = Conv.proxy(args, 0, LocationProxy.class, "location").location();
            boolean effectOnly = Conv.bool(args, 1, false);
            World w = loc.getWorld();
            if (w != null) {
                if (effectOnly) w.strikeLightningEffect(loc);
                else w.strikeLightning(loc);
            }
            return null;
        });
        fn("explode", args -> {
            Location loc = Conv.proxy(args, 0, LocationProxy.class, "location").location();
            float power = (float) Math.max(0, Math.min(16, Conv.num(args, 1, 4)));
            boolean breakBlocks = Conv.bool(args, 2, true);
            World w = loc.getWorld();
            return w != null && w.createExplosion(loc, power, false, breakBlocks);
        });
        fn("particles", args -> {
            Optional<Particle> particle = McIds.particle(Conv.str(args, 0));
            if (particle.isEmpty()) throw new IllegalArgumentException("Unknown particle: " + Conv.str(args, 0));
            Location loc = Conv.proxy(args, 1, LocationProxy.class, "location").location();
            int count = Math.max(1, Math.min(1000, Conv.integer(args, 2, 10)));
            World w = loc.getWorld();
            if (w != null) w.spawnParticle(particle.get(), loc, count, 0.3, 0.3, 0.3, 0.0);
            return null;
        });
        fn("spawn", args -> {
            Optional<EntityType> type = McIds.entityType(Conv.str(args, 0));
            if (type.isEmpty()) throw new IllegalArgumentException("Unknown entity type: " + Conv.str(args, 0));
            Location loc = Conv.proxy(args, 1, LocationProxy.class, "location").location();
            World w = loc.getWorld();
            if (w == null) return null;
            Entity e = w.spawnEntity(loc, type.get());
            return wrap(e);
        });
        fn("entitiesNear", args -> {
            Location loc = Conv.proxy(args, 0, LocationProxy.class, "location").location();
            double r = Math.max(0, Math.min(128, Conv.num(args, 1, 5)));
            World w = loc.getWorld();
            List<Object> out = new ArrayList<>();
            if (w != null) for (Entity e : w.getNearbyEntities(loc, r, r, r)) out.add(wrap(e));
            return Conv.toGuest(out);
        });
        fn("dropItem", args -> {
            Location loc = Conv.proxy(args, 0, LocationProxy.class, "location").location();
            ItemProxy item = Conv.proxy(args, 1, ItemProxy.class, "item");
            World w = loc.getWorld();
            if (w != null) w.dropItem(loc, item.stack());
            return null;
        });

        /* ---- items ---- */
        fn("item", args -> new ItemProxy(Items.basic(Conv.str(args, 0), Conv.integer(args, 1, 1))));
        fn("itemWith", args -> {
            ItemProxy base = Conv.proxy(args, 0, ItemProxy.class, "item");
            Value props = Conv.arg(args, 1);
            String name = null;
            List<String> lore = null;
            Boolean glow = null;
            Integer cmd = null;
            Boolean hide = null;
            if (props != null && props.hasMembers()) {
                if (props.hasMember("name")) name = Conv.str(props.getMember("name"));
                if (props.hasMember("lore")) lore = Conv.strings(props.getMember("lore"));
                if (props.hasMember("glow")) glow = props.getMember("glow").asBoolean();
                if (props.hasMember("customModelData")) cmd = (int) Conv.num(props.getMember("customModelData"), 0);
                if (props.hasMember("hideTooltip")) hide = props.getMember("hideTooltip").asBoolean();
            }
            return new ItemProxy(Items.with(base.stack(), name, lore, glow, cmd, hide));
        });
        fn("id", args -> McIds.normalize(Conv.str(args, 0)));

        /* ---- gui ---- */
        constant("gui", new GuiApi(rt));

        /* ---- pure helpers implemented in vex-bootstrap.js ---- */
        Value pure = rt.pure();
        for (String key : pure.getMemberKeys()) constant(key, pure.getMember(key));
    }

    private static Value callable(Value[] args, int i) {
        Value v = Conv.arg(args, i);
        if (v == null || !v.canExecute()) throw new IllegalArgumentException("Expected a function as argument " + (i + 1));
        return v;
    }

    static Material material(String raw) {
        return McIds.material(raw).orElseThrow(() -> new IllegalArgumentException("Unknown block or item type: " + raw));
    }

    static World world(String name) {
        World w = Bukkit.getWorld(name);
        if (w == null) {
            if (Bukkit.getWorlds().isEmpty()) throw new IllegalStateException("No worlds loaded");
            w = Bukkit.getWorlds().get(0);
        }
        return w;
    }

    static ProxyBase wrap(Entity e) {
        return e instanceof Player p ? new PlayerProxy(p) : new EntityProxy(e);
    }

    @Override
    public String toString() {
        return "vex";
    }

    /** {@code vex.gui.*} */
    private static final class GuiApi extends ProxyBase {
        GuiApi(ScriptRuntime rt) {
            fn("open", args -> {
                rt.gui().open(Conv.str(args, 0), Conv.proxy(args, 1, PlayerProxy.class, "player").player());
                return null;
            });
            fn("close", args -> {
                rt.gui().close(Conv.proxy(args, 0, PlayerProxy.class, "player").player());
                return null;
            });
            fn("setSlot", args -> {
                rt.gui().setSlot(Conv.str(args, 0), Conv.integer(args, 1, 0), stackOrAir(args, 2));
                return null;
            });
            fn("setSlotFor", args -> {
                rt.gui().setSlotFor(Conv.proxy(args, 0, PlayerProxy.class, "player").player(), Conv.integer(args, 1, 0), stackOrAir(args, 2));
                return null;
            });
            fn("setTitleFor", args -> {
                rt.gui().setTitleFor(Conv.proxy(args, 0, PlayerProxy.class, "player").player(), Conv.str(args, 1));
                return null;
            });
            fn("isOpen", args -> rt.gui().isOpen(Conv.proxy(args, 0, PlayerProxy.class, "player").player(), Conv.str(args, 1)));
            fn("onClick", args -> {
                rt.onGuiClick(Conv.str(args, 0), callable(args, 1));
                return null;
            });
            fn("onClose", args -> {
                rt.onGuiClose(Conv.str(args, 0), callable(args, 1));
                return null;
            });
        }

        private static ItemStack stackOrAir(Value[] args, int i) {
            ItemProxy p = Conv.proxyOrNull(args, i, ItemProxy.class);
            return p == null ? new ItemStack(Material.AIR) : p.stack();
        }

        @Override
        public String toString() {
            return "vex.gui";
        }
    }
}
