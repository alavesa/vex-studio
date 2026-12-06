package dev.vexstudio.loader.apply;

import java.io.ByteArrayOutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.zip.DataFormatException;
import java.util.zip.Inflater;

/**
 * Collects {@code /vex chunk i/n <data>} pieces per sender and reassembles the bundle:
 * base64url pieces are concatenated, decoded, then inflated (zlib or raw deflate). Pieces expire after 10 minutes.
 */
public final class ChunkAssembler {
    private static final long TTL_MS = 10 * 60 * 1000;

    private static final class Pending {
        final int total;
        final TreeMap<Integer, String> parts = new TreeMap<>();
        long touched = System.currentTimeMillis();

        Pending(int total) {
            this.total = total;
        }
    }

    private final Map<String, Pending> pending = new HashMap<>();
    private final long maxEncodedChars;

    public ChunkAssembler(long maxBundleBytes) {
        this.maxEncodedChars = (maxBundleBytes * 4) / 3 + 1024;
    }

    /** Returns a human status line. */
    public synchronized String add(String sender, int index, int total, String data) {
        if (total < 1 || total > 10_000 || index < 1 || index > total) throw new IllegalArgumentException("Chunk index must be 1..n with n >= 1");
        if (data == null || data.isEmpty() || !data.matches("[A-Za-z0-9_\\-=]+")) throw new IllegalArgumentException("Chunk data must be base64url");
        Pending p = pending.get(sender);
        if (p == null || p.total != total || p.touched + TTL_MS < System.currentTimeMillis()) {
            p = new Pending(total);
            pending.put(sender, p);
        }
        long size = p.parts.values().stream().mapToLong(String::length).sum() + data.length();
        if (size > maxEncodedChars) {
            pending.remove(sender);
            throw new IllegalArgumentException("Chunks exceed the maximum bundle size");
        }
        p.parts.put(index, data);
        p.touched = System.currentTimeMillis();
        return "Chunk " + index + "/" + total + " received (" + p.parts.size() + "/" + total + " so far)";
    }

    public synchronized int received(String sender) {
        Pending p = pending.get(sender);
        return p == null ? 0 : p.parts.size();
    }

    /** Assembles and clears the sender's chunks. */
    public synchronized byte[] assemble(String sender) throws DataFormatException {
        Pending p = pending.get(sender);
        if (p == null) throw new IllegalStateException("No chunks received. Send /vex chunk 1/n <data> first.");
        if (p.parts.size() != p.total) {
            StringBuilder missing = new StringBuilder();
            for (int i = 1; i <= p.total; i++) if (!p.parts.containsKey(i)) missing.append(missing.length() == 0 ? "" : ", ").append(i);
            throw new IllegalStateException("Missing chunks: " + missing);
        }
        StringBuilder all = new StringBuilder();
        for (String part : p.parts.values()) all.append(part);
        pending.remove(sender);
        byte[] compressed = Signing.decode(all.toString());
        return inflate(compressed);
    }

    public synchronized void clear(String sender) {
        pending.remove(sender);
    }

    /** Inflates zlib-wrapped or raw deflate data. */
    public static byte[] inflate(byte[] compressed) throws DataFormatException {
        try {
            return inflate(compressed, false);
        } catch (DataFormatException e) {
            return inflate(compressed, true);
        }
    }

    private static byte[] inflate(byte[] compressed, boolean raw) throws DataFormatException {
        Inflater inflater = new Inflater(raw);
        try {
            inflater.setInput(compressed);
            ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(1024, compressed.length * 3));
            byte[] buf = new byte[8192];
            while (!inflater.finished()) {
                int n = inflater.inflate(buf);
                if (n == 0 && (inflater.needsInput() || inflater.needsDictionary())) break;
                out.write(buf, 0, n);
                if (out.size() > 256L * 1024 * 1024) throw new DataFormatException("inflated data too large");
            }
            if (!inflater.finished()) throw new DataFormatException("truncated deflate stream");
            return out.toByteArray();
        } finally {
            inflater.end();
        }
    }
}
