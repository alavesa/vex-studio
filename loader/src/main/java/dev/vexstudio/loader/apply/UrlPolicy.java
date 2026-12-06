package dev.vexstudio.loader.apply;

import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;

/** Decides which download URLs are acceptable (allowlist, scheme, private address ranges). Pure, testable. */
public final class UrlPolicy {
    private final List<String> allowedHosts;
    private final boolean allowPrivate;
    private final boolean allowHttp;
    private final Function<String, InetAddress[]> resolver;

    public UrlPolicy(List<String> allowedHosts, boolean allowPrivate, boolean allowHttp) {
        this(allowedHosts, allowPrivate, allowHttp, UrlPolicy::resolveAll);
    }

    public UrlPolicy(List<String> allowedHosts, boolean allowPrivate, boolean allowHttp, Function<String, InetAddress[]> resolver) {
        this.allowedHosts = allowedHosts.stream().map(h -> h.trim().toLowerCase(Locale.ROOT)).filter(h -> !h.isEmpty()).toList();
        this.allowPrivate = allowPrivate;
        this.allowHttp = allowHttp;
        this.resolver = resolver;
    }

    public static final class Rejected extends Exception {
        public Rejected(String message) {
            super(message);
        }
    }

    /** Throws with an actionable message when the URL must not be fetched. */
    public void check(URI uri) throws Rejected {
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("https") && !(allowHttp && scheme.equals("http"))) {
            throw new Rejected("Only https:// URLs are allowed" + (allowHttp ? " (or http://)" : "; set allow-http: true in config.yml to permit http"));
        }
        String host = uri.getHost();
        if (host == null || host.isEmpty()) throw new Rejected("URL has no host");
        host = host.toLowerCase(Locale.ROOT);
        if (uri.getUserInfo() != null) throw new Rejected("URLs with user:password@ are not allowed");
        if (!hostAllowed(host)) {
            throw new Rejected("Host \"" + host + "\" is not in allowed-hosts (config.yml). Allowed: " + allowedHosts);
        }
        if (!allowPrivate) {
            InetAddress[] addrs;
            try {
                addrs = resolver.apply(host);
            } catch (RuntimeException e) {
                throw new Rejected("Could not resolve host \"" + host + "\": " + e.getMessage());
            }
            if (addrs == null || addrs.length == 0) throw new Rejected("Could not resolve host \"" + host + "\"");
            for (InetAddress a : addrs) {
                if (isPrivate(a)) {
                    throw new Rejected("Host \"" + host + "\" resolves to a private/local address (" + a.getHostAddress() + "). Set allow-private-hosts: true to permit this.");
                }
            }
        }
    }

    public boolean hostAllowed(String host) {
        for (String allowed : allowedHosts) {
            if (allowed.equals("*")) return true;
            if (host.equals(allowed) || host.endsWith("." + allowed)) return true;
        }
        return false;
    }

    public static boolean isPrivate(InetAddress a) {
        if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress()) return true;
        byte[] b = a.getAddress();
        if (a instanceof Inet4Address && b.length == 4) {
            int first = b[0] & 0xff, second = b[1] & 0xff;
            if (first == 100 && second >= 64 && second <= 127) return true; // CGNAT 100.64/10
            if (first == 0) return true;
        } else if (b.length == 16) {
            if ((b[0] & 0xfe) == 0xfc) return true; // fc00::/7 unique local
        }
        return false;
    }

    private static InetAddress[] resolveAll(String host) {
        try {
            return InetAddress.getAllByName(host);
        } catch (UnknownHostException e) {
            throw new IllegalStateException(e.getMessage(), e);
        }
    }
}
