package dev.vexstudio.loader.apply;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** vex-manifest.json (see src/model/bundle.ts). Keeps the raw JSON tree for canonical signing. */
public final class Manifest {
    public record FileEntry(String sha256, long size) {}

    public final JsonObject raw;
    public final int format;
    public final String projectId;
    public final String projectName;
    public final int version;
    public final String createdAt;
    public final String minecraftVersion;
    public final String apiVersion;
    public final String pluginName;
    public final String pluginVersion;
    public final List<String> commands = new ArrayList<>();
    public final Map<String, FileEntry> files = new LinkedHashMap<>();
    public final String packPath;
    public final String packSha1;
    public final String packUrl;
    public final boolean delta;
    public final int baseVersion;
    public final List<String> removed = new ArrayList<>();
    public final String signaturePublicKey;
    public final String signatureValue;

    private Manifest(JsonObject o) {
        this.raw = o;
        this.format = integer(o, "format", 1);
        this.projectId = str(o, "projectId", "");
        this.projectName = str(o, "projectName", "");
        this.version = integer(o, "version", 0);
        this.createdAt = str(o, "createdAt", "");
        this.minecraftVersion = str(o, "minecraftVersion", "");
        this.apiVersion = str(o, "apiVersion", "");
        JsonObject plugin = obj(o, "plugin");
        this.pluginName = str(plugin, "name", "");
        this.pluginVersion = str(plugin, "version", "");
        if (plugin.has("commands") && plugin.get("commands").isJsonArray()) {
            for (JsonElement c : plugin.getAsJsonArray("commands")) if (c.isJsonPrimitive()) commands.add(c.getAsString());
        }
        JsonObject files = obj(o, "files");
        for (Map.Entry<String, JsonElement> e : files.entrySet()) {
            if (!e.getValue().isJsonObject()) continue;
            JsonObject f = e.getValue().getAsJsonObject();
            this.files.put(e.getKey(), new FileEntry(str(f, "sha256", "").toLowerCase(), longValue(f, "size", -1)));
        }
        JsonObject pack = o.has("pack") && o.get("pack").isJsonObject() ? o.getAsJsonObject("pack") : null;
        this.packPath = pack == null ? null : str(pack, "path", "pack/pack.zip");
        this.packSha1 = pack == null ? null : str(pack, "sha1", "").toLowerCase();
        this.packUrl = pack == null ? null : str(pack, "url", null);
        JsonObject delta = o.has("delta") && o.get("delta").isJsonObject() ? o.getAsJsonObject("delta") : null;
        this.delta = delta != null;
        this.baseVersion = delta == null ? -1 : integer(delta, "baseVersion", -1);
        if (delta != null && delta.has("removed") && delta.get("removed").isJsonArray()) {
            for (JsonElement r : delta.getAsJsonArray("removed")) if (r.isJsonPrimitive()) removed.add(r.getAsString());
        }
        JsonObject sig = o.has("signature") && o.get("signature").isJsonObject() ? o.getAsJsonObject("signature") : null;
        this.signaturePublicKey = sig == null ? null : str(sig, "publicKey", null);
        this.signatureValue = sig == null ? null : str(sig, "value", null);
    }

    public static Manifest parse(String json) {
        JsonElement el = JsonParser.parseString(json);
        if (!el.isJsonObject()) throw new IllegalArgumentException("vex-manifest.json is not an object");
        Manifest m = new Manifest(el.getAsJsonObject());
        if (m.format != 1) throw new IllegalArgumentException("Unsupported manifest format " + m.format + " (this loader understands format 1)");
        if (m.projectId.isEmpty()) throw new IllegalArgumentException("Manifest has no projectId");
        return m;
    }

    /** The manifest JSON without its signature field, canonicalized (sorted keys, JSON.stringify escaping). */
    public String canonicalUnsigned() {
        JsonObject copy = raw.deepCopy();
        copy.remove("signature");
        return CanonicalJson.serialize(copy);
    }

    public boolean isSigned() {
        return signatureValue != null && !signatureValue.isEmpty();
    }

    private static JsonObject obj(JsonObject o, String key) {
        JsonElement e = o.get(key);
        return e != null && e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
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

    private static long longValue(JsonObject o, String key, long def) {
        JsonElement e = o.get(key);
        try {
            return e != null && e.isJsonPrimitive() ? e.getAsLong() : def;
        } catch (RuntimeException ex) {
            return def;
        }
    }
}
