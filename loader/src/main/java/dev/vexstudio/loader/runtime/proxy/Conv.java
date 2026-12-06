package dev.vexstudio.loader.runtime.proxy;

import org.graalvm.polyglot.Value;
import org.graalvm.polyglot.proxy.Proxy;
import org.graalvm.polyglot.proxy.ProxyArray;

import java.util.ArrayList;
import java.util.List;

/** Conversions between guest values and host values at the proxy boundary. */
public final class Conv {
    private Conv() {}

    /** Host → guest: primitives and proxies pass through; collections become proxy arrays; anything else becomes a string. */
    public static Object toGuest(Object o) {
        if (o == null || o instanceof Proxy || o instanceof String || o instanceof Boolean || o instanceof Number || o instanceof Character) {
            return o;
        }
        if (o instanceof List<?> list) {
            List<Object> out = new ArrayList<>(list.size());
            for (Object e : list) out.add(toGuest(e));
            return ProxyArray.fromList(out);
        }
        if (o instanceof Object[] arr) {
            List<Object> out = new ArrayList<>(arr.length);
            for (Object e : arr) out.add(toGuest(e));
            return ProxyArray.fromList(out);
        }
        return String.valueOf(o);
    }

    public static String str(Value[] args, int i) {
        if (i >= args.length) return "";
        return str(args[i]);
    }

    public static String str(Value v) {
        if (v == null || v.isNull()) return "";
        if (v.isString()) return v.asString();
        if (v.isNumber()) {
            double d = v.asDouble();
            if (d == Math.rint(d) && !Double.isInfinite(d) && Math.abs(d) < 1e15) return String.valueOf((long) d);
            return String.valueOf(d);
        }
        if (v.isBoolean()) return String.valueOf(v.asBoolean());
        if (v.isProxyObject()) return String.valueOf((Object) v.asProxyObject());
        return v.toString();
    }

    public static double num(Value[] args, int i, double fallback) {
        if (i >= args.length) return fallback;
        return num(args[i], fallback);
    }

    public static double num(Value v, double fallback) {
        if (v == null || v.isNull()) return fallback;
        if (v.isNumber()) return v.asDouble();
        if (v.isBoolean()) return v.asBoolean() ? 1 : 0;
        if (v.isString()) {
            try {
                return Double.parseDouble(v.asString().trim());
            } catch (NumberFormatException e) {
                return fallback;
            }
        }
        return fallback;
    }

    public static int integer(Value[] args, int i, int fallback) {
        double d = num(args, i, fallback);
        return (int) Math.round(d);
    }

    public static boolean bool(Value[] args, int i, boolean fallback) {
        if (i >= args.length) return fallback;
        Value v = args[i];
        if (v == null || v.isNull()) return fallback;
        if (v.isBoolean()) return v.asBoolean();
        if (v.isNumber()) return v.asDouble() != 0;
        if (v.isString()) return !v.asString().isEmpty();
        return true;
    }

    /** Expects a proxy of the given class; throws a script-visible error otherwise. */
    public static <T> T proxy(Value[] args, int i, Class<T> type, String what) {
        if (i >= args.length || args[i] == null || args[i].isNull()) {
            throw new IllegalArgumentException("Expected a " + what + " but got nothing");
        }
        Value v = args[i];
        if (v.isProxyObject()) {
            Object p = v.asProxyObject();
            if (type.isInstance(p)) return type.cast(p);
        }
        throw new IllegalArgumentException("Expected a " + what + " but got " + describe(v));
    }

    public static <T> T proxyOrNull(Value[] args, int i, Class<T> type) {
        if (i >= args.length || args[i] == null || args[i].isNull()) return null;
        Value v = args[i];
        if (v.isProxyObject()) {
            Object p = v.asProxyObject();
            if (type.isInstance(p)) return type.cast(p);
        }
        return null;
    }

    public static Value arg(Value[] args, int i) {
        return i < args.length ? args[i] : null;
    }

    /** Guest string array / single string → list of strings. */
    public static List<String> strings(Value v) {
        List<String> out = new ArrayList<>();
        if (v == null || v.isNull()) return out;
        if (v.hasArrayElements()) {
            for (long i = 0; i < v.getArraySize(); i++) out.add(str(v.getArrayElement(i)));
        } else {
            out.add(str(v));
        }
        return out;
    }

    public static String describe(Value v) {
        if (v == null || v.isNull()) return "nothing";
        if (v.isString()) return "the text \"" + v.asString() + "\"";
        if (v.isNumber()) return "the number " + str(v);
        if (v.isBoolean()) return "the boolean " + v.asBoolean();
        if (v.isProxyObject()) return String.valueOf((Object) v.asProxyObject());
        return v.toString();
    }
}
