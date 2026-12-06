package dev.vexstudio.loader.apply;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Reproduces the editor's {@code canonicalJson()}: {@code JSON.stringify} of the value with object keys sorted,
 * no whitespace. Numbers keep the literal text they were parsed from (Gson's lazily parsed numbers), so a manifest
 * written by JavaScript round-trips byte for byte.
 */
public final class CanonicalJson {
    private CanonicalJson() {}

    public static String serialize(JsonElement el) {
        StringBuilder sb = new StringBuilder();
        write(el, sb);
        return sb.toString();
    }

    private static void write(JsonElement el, StringBuilder sb) {
        if (el == null || el.isJsonNull()) {
            sb.append("null");
        } else if (el.isJsonPrimitive()) {
            JsonPrimitive p = el.getAsJsonPrimitive();
            if (p.isBoolean()) sb.append(p.getAsBoolean());
            else if (p.isNumber()) sb.append(number(p));
            else string(p.getAsString(), sb);
        } else if (el.isJsonArray()) {
            JsonArray a = el.getAsJsonArray();
            sb.append('[');
            for (int i = 0; i < a.size(); i++) {
                if (i > 0) sb.append(',');
                write(a.get(i), sb);
            }
            sb.append(']');
        } else {
            JsonObject o = el.getAsJsonObject();
            List<String> keys = new ArrayList<>(o.keySet());
            Collections.sort(keys);
            sb.append('{');
            boolean first = true;
            for (String k : keys) {
                if (!first) sb.append(',');
                first = false;
                string(k, sb);
                sb.append(':');
                write(o.get(k), sb);
            }
            sb.append('}');
        }
    }

    private static String number(JsonPrimitive p) {
        String text = p.getAsNumber().toString();
        // Gson may hand us "20.0" for a double; JS prints "20".
        if (text.endsWith(".0")) text = text.substring(0, text.length() - 2);
        return text;
    }

    /** JSON.stringify string escaping. */
    static void string(String s, StringBuilder sb) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20 || (Character.isSurrogate(c) && !validSurrogate(s, i))) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        sb.append('"');
    }

    private static boolean validSurrogate(String s, int i) {
        char c = s.charAt(i);
        if (Character.isHighSurrogate(c)) return i + 1 < s.length() && Character.isLowSurrogate(s.charAt(i + 1));
        return i > 0 && Character.isHighSurrogate(s.charAt(i - 1));
    }
}
