package dev.vexstudio.loader.runtime;

import org.bukkit.Keyed;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.Particle;
import org.bukkit.Registry;
import org.bukkit.Sound;
import org.bukkit.entity.EntityType;
import org.bukkit.potion.PotionEffectType;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Resolves Minecraft identifiers the way the editor stores them (Bukkit enum form, e.g. {@code DIAMOND_SWORD},
 * {@code ENTITY_PLAYER_LEVELUP}) against the live registries. Lookups are case-insensitive and also accept
 * namespaced keys ({@code minecraft:diamond_sword}, {@code entity.player.levelup}).
 */
public final class McIds {
    private McIds() {}

    private static final Map<Registry<?>, Map<String, Keyed>> CACHE = new HashMap<>();

    /** Normalizes any spelling to the enum-ish form: {@code minecraft:entity.player.levelup} → {@code ENTITY_PLAYER_LEVELUP}. */
    public static String normalize(Object raw) {
        if (raw == null) return "";
        String s = String.valueOf(raw).trim();
        if (s.regionMatches(true, 0, "minecraft:", 0, 10)) s = s.substring(10);
        return s.replaceAll("[\\s.\\-:]+", "_").toUpperCase(Locale.ROOT);
    }

    public static Optional<Material> material(Object raw) {
        String n = normalize(raw);
        if (n.isEmpty()) return Optional.empty();
        Material m = Material.matchMaterial(n);
        return Optional.ofNullable(m);
    }

    public static Optional<EntityType> entityType(Object raw) {
        return lookup(Registry.ENTITY_TYPE, raw);
    }

    public static Optional<Sound> sound(Object raw) {
        return lookup(Registry.SOUNDS, raw);
    }

    public static Optional<PotionEffectType> effect(Object raw) {
        return lookup(Registry.EFFECT, raw);
    }

    public static Optional<Particle> particle(Object raw) {
        return lookup(Registry.PARTICLE_TYPE, raw);
    }

    @SuppressWarnings("unchecked")
    private static <T extends Keyed> Optional<T> lookup(Registry<T> registry, Object raw) {
        String n = normalize(raw);
        if (n.isEmpty()) return Optional.empty();
        Map<String, Keyed> index;
        synchronized (CACHE) {
            index = CACHE.computeIfAbsent(registry, r -> {
                Map<String, Keyed> map = new HashMap<>();
                r.stream().forEach(k -> map.put(normalize(k.getKey().getKey()), k));
                return map;
            });
        }
        Keyed hit = index.get(n);
        if (hit == null) {
            // Last resort: direct key lookup.
            NamespacedKey key = NamespacedKey.fromString(n.toLowerCase(Locale.ROOT).replace('_', '.'));
            if (key != null) hit = registry.get(key);
        }
        return Optional.ofNullable((T) hit);
    }

    /** Clears the lookup cache (tests). */
    public static void reset() {
        synchronized (CACHE) {
            CACHE.clear();
        }
    }
}
