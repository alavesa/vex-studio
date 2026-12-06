package dev.vexstudio.loader.runtime.proxy;

import org.bukkit.World;

import java.util.Locale;

public final class WorldProxy extends ProxyBase {
    public WorldProxy(World world) {
        constant("name", world.getName());
        prop("time", () -> (double) world.getTime());
        fn("setTime", args -> {
            world.setTime((long) Conv.num(args, 0, 0));
            return null;
        });
        fn("setWeather", args -> {
            String w = Conv.str(args, 0).toUpperCase(Locale.ROOT);
            switch (w) {
                case "RAIN" -> {
                    world.setStorm(true);
                    world.setThundering(false);
                }
                case "THUNDER" -> {
                    world.setStorm(true);
                    world.setThundering(true);
                }
                default -> {
                    world.setStorm(false);
                    world.setThundering(false);
                }
            }
            return null;
        });
    }

    @Override
    public String toString() {
        return "world";
    }
}
