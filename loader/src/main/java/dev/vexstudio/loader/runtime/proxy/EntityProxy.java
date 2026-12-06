package dev.vexstudio.loader.runtime.proxy;

import dev.vexstudio.loader.text.Text;
import org.bukkit.entity.Damageable;
import org.bukkit.entity.Entity;

/** Base for entities. Players extend this with the Player/Sender surface. */
public class EntityProxy extends ProxyBase {
    protected final Entity entity;

    public EntityProxy(Entity entity) {
        this.entity = entity;
        prop("type", () -> entity.getType().name());
        prop("location", () -> new LocationProxy(entity.getLocation()));
        prop("name", () -> entity.customName() == null ? null : Text.ampersand(entity.customName()));
        prop("isValid", entity::isValid);
        fn("setName", args -> {
            entity.customName(Text.component(Conv.str(args, 0)));
            entity.setCustomNameVisible(true);
            return null;
        });
        fn("remove", args -> {
            entity.remove();
            return null;
        });
        fn("damage", args -> {
            if (entity instanceof Damageable d) d.damage(Conv.num(args, 0, 1) * 2.0);
            return null;
        });
        fn("teleport", args -> entity.teleport(Conv.proxy(args, 0, LocationProxy.class, "location").location()));
    }

    public Entity entity() {
        return entity;
    }

    @Override
    public String toString() {
        return "entity(" + entity.getType().name() + ")";
    }
}
