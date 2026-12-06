package dev.vexstudio.loader.gui;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.vexstudio.loader.runtime.Items;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Parses the editor's ExportedMenu JSON (see src/model/gui.ts). Lenient: missing fields take defaults. */
public final class MenuJson {
    private MenuJson() {}

    public static MenuTemplate parse(String json) {
        JsonObject o = JsonParser.parseString(json).getAsJsonObject();
        String name = str(o, "name", "menu");
        MenuTemplate t = new MenuTemplate(name, MenuTemplate.parseType(str(o, "type", "chest")), integer(o, "rows", 3), str(o, "title", name), integer(o, "pages", 1));
        JsonElement slots = o.get("slots");
        if (slots != null && slots.isJsonObject()) {
            for (Map.Entry<String, JsonElement> e : slots.getAsJsonObject().entrySet()) {
                int index;
                try {
                    index = Integer.parseInt(e.getKey());
                } catch (NumberFormatException ex) {
                    continue;
                }
                if (index < 0 || index >= t.size()) continue;
                if (!e.getValue().isJsonObject()) continue;
                JsonObject so = e.getValue().getAsJsonObject();
                MenuTemplate.Slot slot = new MenuTemplate.Slot();
                slot.item = item(so.get("item"));
                slot.altItem = so.has("altItem") ? item(so.get("altItem")) : null;
                slot.behavior = behavior(so.get("behavior"));
                slot.role = str(so, "role", null);
                if (slot.item != null) t.slots.put(index, slot);
            }
        }
        return t;
    }

    static Items.Def item(JsonElement el) {
        if (el == null || !el.isJsonObject()) return null;
        JsonObject o = el.getAsJsonObject();
        Items.Def d = new Items.Def();
        d.material = str(o, "material", "STONE");
        d.amount = integer(o, "amount", 1);
        d.name = str(o, "name", null);
        if (o.has("lore")) {
            JsonElement lore = o.get("lore");
            List<String> lines = new ArrayList<>();
            if (lore.isJsonArray()) for (JsonElement l : lore.getAsJsonArray()) lines.add(l.isJsonPrimitive() ? l.getAsString() : "");
            else if (lore.isJsonPrimitive()) lines.add(lore.getAsString());
            d.lore = lines;
        }
        d.glow = bool(o, "glow", false);
        if (o.has("customModelData") && o.get("customModelData").isJsonPrimitive()) d.customModelData = o.get("customModelData").getAsInt();
        d.hideTooltip = bool(o, "hideTooltip", false);
        JsonElement dyn = o.get("dynamic");
        if (dyn != null && dyn.isJsonObject()) {
            JsonObject dd = dyn.getAsJsonObject();
            d.dynamicSource = str(dd, "source", null);
            d.dynamicPlayer = str(dd, "player", null);
            d.dynamicVariable = str(dd, "variable", null);
        }
        return d;
    }

    static MenuTemplate.Behavior behavior(JsonElement el) {
        MenuTemplate.Behavior b = new MenuTemplate.Behavior();
        if (el == null || !el.isJsonObject()) return b;
        JsonObject o = el.getAsJsonObject();
        b.locked = bool(o, "locked", true);
        b.left = action(o.get("left"));
        b.right = action(o.get("right"));
        b.shiftLeft = action(o.get("shiftLeft"));
        b.shiftRight = action(o.get("shiftRight"));
        return b;
    }

    static MenuTemplate.Action action(JsonElement el) {
        MenuTemplate.Action a = new MenuTemplate.Action();
        if (el == null || !el.isJsonObject()) return a;
        JsonObject o = el.getAsJsonObject();
        a.type = str(o, "type", "event");
        a.command = str(o, "command", null);
        a.asConsole = bool(o, "asConsole", false);
        a.menu = str(o, "menu", null);
        a.direction = str(o, "direction", "next");
        return a;
    }

    private static String str(JsonObject o, String key, String def) {
        JsonElement e = o.get(key);
        return e != null && e.isJsonPrimitive() ? e.getAsString() : def;
    }

    private static int integer(JsonObject o, String key, int def) {
        JsonElement e = o.get(key);
        try {
            return e != null && e.isJsonPrimitive() ? e.getAsInt() : def;
        } catch (RuntimeException ex) {
            return def;
        }
    }

    private static boolean bool(JsonObject o, String key, boolean def) {
        JsonElement e = o.get(key);
        return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() ? e.getAsBoolean() : def;
    }

    static JsonArray array(JsonObject o, String key) {
        JsonElement e = o.get(key);
        return e != null && e.isJsonArray() ? e.getAsJsonArray() : new JsonArray();
    }
}
