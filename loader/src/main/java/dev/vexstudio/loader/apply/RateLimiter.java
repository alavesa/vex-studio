package dev.vexstudio.loader.apply;

import java.util.HashMap;
import java.util.Map;

/** One apply/diff fetch per sender per N seconds. */
public final class RateLimiter {
    private final long intervalMs;
    private final Map<String, Long> last = new HashMap<>();

    public RateLimiter(int seconds) {
        this.intervalMs = seconds * 1000L;
    }

    /** Returns 0 when allowed (and records the call), otherwise the seconds to wait. */
    public synchronized long tryAcquire(String key) {
        long now = System.currentTimeMillis();
        Long prev = last.get(key);
        if (prev != null && now - prev < intervalMs) return (intervalMs - (now - prev) + 999) / 1000;
        last.put(key, now);
        return 0;
    }
}
