package dev.vexstudio.loader.runtime.proxy;

import org.graalvm.polyglot.Value;
import org.graalvm.polyglot.proxy.ProxyArray;
import org.graalvm.polyglot.proxy.ProxyExecutable;
import org.graalvm.polyglot.proxy.ProxyObject;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Supplier;

/**
 * Base for every object scripts can touch. Scripts never see Java objects: host access is disabled and every
 * value crossing the boundary is a polyglot proxy, a primitive or {@code null}. Members are read-only.
 */
public abstract class ProxyBase implements ProxyObject {
    /** Host function callable from JavaScript. */
    @FunctionalInterface
    public interface Fn {
        Object call(Value[] args);
    }

    private final Map<String, Object> members = new LinkedHashMap<>();

    /** Dynamic property re-evaluated on every read (e.g. {@code player.health}). */
    protected final void prop(String name, Supplier<Object> supplier) {
        members.put(name, supplier);
    }

    /** Constant property. */
    protected final void constant(String name, Object value) {
        members.put(name, value);
    }

    /** Method. */
    protected final void fn(String name, Fn fn) {
        members.put(name, (ProxyExecutable) fn::call);
    }

    @Override
    public Object getMember(String key) {
        Object v = members.get(key);
        if (v instanceof Supplier<?> s) return Conv.toGuest(s.get());
        return v;
    }

    @Override
    public Object getMemberKeys() {
        return ProxyArray.fromList(List.copyOf(members.keySet()));
    }

    @Override
    public boolean hasMember(String key) {
        return members.containsKey(key);
    }

    @Override
    public void putMember(String key, Value value) {
        throw new UnsupportedOperationException("Vex objects are read-only; use their methods");
    }

    @Override
    public boolean removeMember(String key) {
        throw new UnsupportedOperationException("Vex objects are read-only");
    }

    /** Shown by {@code String(obj)} in scripts. */
    @Override
    public String toString() {
        return getClass().getSimpleName();
    }
}
