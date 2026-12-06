package dev.vexstudio.loader.runtime.proxy;

import org.bukkit.Bukkit;
import org.bukkit.Location;
import org.bukkit.World;

/** Immutable location: {x, y, z, world, add(dx,dy,dz), distance(other)}. */
public final class LocationProxy extends ProxyBase {
    private final Location location;

    public LocationProxy(Location location) {
        this.location = location.clone();
        prop("x", location::getX);
        prop("y", location::getY);
        prop("z", location::getZ);
        prop("world", () -> location.getWorld() == null ? "" : location.getWorld().getName());
        fn("add", args -> new LocationProxy(this.location.clone().add(Conv.num(args, 0, 0), Conv.num(args, 1, 0), Conv.num(args, 2, 0))));
        fn("distance", args -> {
            LocationProxy other = Conv.proxy(args, 0, LocationProxy.class, "location");
            Location a = this.location, b = other.location;
            if (a.getWorld() == null || b.getWorld() == null || !a.getWorld().equals(b.getWorld())) return Double.POSITIVE_INFINITY;
            return a.distance(b);
        });
    }

    public static LocationProxy of(String world, double x, double y, double z) {
        World w = Bukkit.getWorld(world);
        if (w == null) {
            w = Bukkit.getWorlds().isEmpty() ? null : Bukkit.getWorlds().get(0);
        }
        return new LocationProxy(new Location(w, x, y, z));
    }

    public Location location() {
        return location.clone();
    }

    @Override
    public String toString() {
        return "location(" + (location.getWorld() == null ? "?" : location.getWorld().getName()) + " " + location.getX() + ", " + location.getY() + ", " + location.getZ() + ")";
    }
}
