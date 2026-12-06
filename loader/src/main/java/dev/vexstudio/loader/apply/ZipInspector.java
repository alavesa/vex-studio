package dev.vexstudio.loader.apply;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Reads a bundle zip into memory with hardening: only known paths, no traversal, size limits, and a
 * compression-ratio check against zip bombs. Symlink entries are never materialized as links (we only ever
 * write regular files), and entries whose name is not an allowed path are rejected outright.
 */
public final class ZipInspector {
    /** Mirrors ALLOWED_BUNDLE_PATTERNS in src/model/bundle.ts. */
    public static final List<Pattern> ALLOWED = List.of(
            Pattern.compile("^vex-manifest\\.json$"),
            Pattern.compile("^plugin\\.yml$"),
            Pattern.compile("^scripts/[A-Za-z0-9_\\-]+\\.js$"),
            Pattern.compile("^gui/[A-Za-z0-9_\\-]+\\.json$"),
            Pattern.compile("^pack/pack\\.zip$"),
            Pattern.compile("^README\\.md$"));

    public record Limits(long maxEntryBytes, long maxTotalBytes, int maxEntries, double maxRatio) {
        public static Limits defaults() {
            return new Limits(16L * 1024 * 1024, 64L * 1024 * 1024, 200, 200.0);
        }
    }

    public static final class RejectedException extends IOException {
        public RejectedException(String message) {
            super(message);
        }
    }

    private ZipInspector() {}

    public static boolean allowedPath(String name) {
        if (name == null || name.isEmpty() || name.length() > 200) return false;
        if (name.startsWith("/") || name.startsWith("\\") || name.contains("\\") || name.contains("\0")) return false;
        if (name.contains("..")) return false;
        if (name.matches("^[A-Za-z]:.*")) return false;
        for (Pattern p : ALLOWED) if (p.matcher(name).matches()) return true;
        return false;
    }

    /** Returns path → bytes. Throws {@link RejectedException} with a clear reason on any violation. */
    public static Map<String, byte[]> read(byte[] zip, Limits limits) throws IOException {
        Map<String, byte[]> out = new LinkedHashMap<>();
        long total = 0;
        int entries = 0;
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry entry;
            while ((entry = in.getNextEntry()) != null) {
                String name = entry.getName();
                if (entry.isDirectory()) {
                    if (name.contains("..") || name.startsWith("/")) throw new RejectedException("Rejected directory entry: " + name);
                    continue;
                }
                if (++entries > limits.maxEntries()) throw new RejectedException("Bundle has more than " + limits.maxEntries() + " entries");
                if (!allowedPath(name)) throw new RejectedException("Rejected entry \"" + name + "\": not an allowed bundle path");
                if (out.containsKey(name)) throw new RejectedException("Duplicate entry: " + name);
                byte[] data = readBounded(in, limits.maxEntryBytes(), name);
                total += data.length;
                if (total > limits.maxTotalBytes()) throw new RejectedException("Bundle unpacks to more than " + (limits.maxTotalBytes() / 1024 / 1024) + " MB");
                long compressed = entry.getCompressedSize();
                if (compressed > 0 && data.length > 1024 * 1024 && (double) data.length / compressed > limits.maxRatio()) {
                    throw new RejectedException("Entry \"" + name + "\" has a suspicious compression ratio (zip bomb?)");
                }
                out.put(name, data);
            }
        }
        if (zip.length > 0 && total > 1024 * 1024 && (double) total / zip.length > limits.maxRatio()) {
            throw new RejectedException("Bundle has a suspicious overall compression ratio (zip bomb?)");
        }
        return out;
    }

    private static byte[] readBounded(InputStream in, long max, String name) throws IOException {
        byte[] buf = new byte[8192];
        java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
        long n = 0;
        int r;
        while ((r = in.read(buf)) != -1) {
            n += r;
            if (n > max) throw new RejectedException("Entry \"" + name + "\" is larger than " + (max / 1024 / 1024) + " MB");
            bos.write(buf, 0, r);
        }
        return bos.toByteArray();
    }
}
