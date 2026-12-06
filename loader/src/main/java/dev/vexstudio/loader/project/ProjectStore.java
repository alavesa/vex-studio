package dev.vexstudio.loader.project;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.vexstudio.loader.apply.Manifest;
import dev.vexstudio.loader.apply.ZipInspector;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * Layout under plugins/&lt;Name&gt;/:
 * <pre>
 *   current/   scripts/, gui/, pack/pack.zip, vex-manifest.json   (what is running)
 *   inbox/     bundles uploaded for /vex apply file:&lt;name&gt;.zip
 *   backups/   v&lt;version&gt;-&lt;timestamp&gt;/ copies of current/ taken before each apply
 *   applied.json  { version, projectId, bundleSha256, appliedAt, by }
 *   audit.log
 * </pre>
 */
public final class ProjectStore {
    public static final String CURRENT = "current";
    public static final String INBOX = "inbox";
    public static final String BACKUPS = "backups";

    private final Path root;

    public ProjectStore(Path root) {
        this.root = root;
    }

    public Path root() {
        return root;
    }

    public Path current() {
        return root.resolve(CURRENT);
    }

    public Path inbox() {
        return root.resolve(INBOX);
    }

    public Path backups() {
        return root.resolve(BACKUPS);
    }

    public Path scriptsDir() {
        return current().resolve("scripts");
    }

    public Path guiDir() {
        return current().resolve("gui");
    }

    public Path packFile() {
        return current().resolve("pack").resolve("pack.zip");
    }

    public void ensureDirs() throws IOException {
        Files.createDirectories(current());
        Files.createDirectories(inbox());
        Files.createDirectories(backups());
    }

    public boolean isInstalled() {
        return Files.isRegularFile(current().resolve("vex-manifest.json")) || Files.isDirectory(scriptsDir());
    }

    /** First run: copy the project embedded in the plugin jar (scripts/, gui/, pack/, vex-manifest.json) into current/. */
    public int installFromJar(Path jar) throws IOException {
        int n = 0;
        try (ZipInputStream in = new ZipInputStream(Files.newInputStream(jar))) {
            ZipEntry e;
            while ((e = in.getNextEntry()) != null) {
                String name = e.getName();
                if (e.isDirectory() || name.equals("plugin.yml") || name.equals("README.md")) continue;
                if (!ZipInspector.allowedPath(name)) continue;
                Path target = current().resolve(name).normalize();
                if (!target.startsWith(current())) continue;
                Files.createDirectories(target.getParent());
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
                n++;
            }
        }
        return n;
    }

    public Optional<Manifest> currentManifest() {
        Path m = current().resolve("vex-manifest.json");
        if (!Files.isRegularFile(m)) return Optional.empty();
        try {
            return Optional.of(Manifest.parse(Files.readString(m, StandardCharsets.UTF_8)));
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }

    /** sha256 of every file under current/, keyed by bundle path. */
    public Map<String, String> currentHashes() throws IOException {
        return hashesOf(current());
    }

    public static Map<String, String> hashesOf(Path dir) throws IOException {
        Map<String, String> out = new TreeMap<>();
        if (!Files.isDirectory(dir)) return out;
        try (Stream<Path> s = Files.walk(dir)) {
            for (Path p : s.filter(Files::isRegularFile).toList()) {
                String rel = dir.relativize(p).toString().replace('\\', '/');
                out.put(rel, sha256(Files.readAllBytes(p)));
            }
        }
        return out;
    }

    /* ------------------------------------------------------------ applied state */

    public record Applied(int version, String projectId, String bundleSha256, String appliedAt, String by) {}

    public Optional<Applied> applied() {
        Path f = root.resolve("applied.json");
        if (!Files.isRegularFile(f)) return Optional.empty();
        try {
            JsonObject o = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject();
            return Optional.of(new Applied(
                    o.has("version") ? o.get("version").getAsInt() : 0,
                    o.has("projectId") ? o.get("projectId").getAsString() : "",
                    o.has("bundleSha256") ? o.get("bundleSha256").getAsString() : "",
                    o.has("appliedAt") ? o.get("appliedAt").getAsString() : "",
                    o.has("by") ? o.get("by").getAsString() : ""));
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }

    public void writeApplied(Applied a) throws IOException {
        JsonObject o = new JsonObject();
        o.addProperty("version", a.version());
        o.addProperty("projectId", a.projectId());
        o.addProperty("bundleSha256", a.bundleSha256());
        o.addProperty("appliedAt", a.appliedAt());
        o.addProperty("by", a.by());
        Files.writeString(root.resolve("applied.json"), o.toString(), StandardCharsets.UTF_8);
    }

    /* ------------------------------------------------------------ backups */

    public Path backup(String label) throws IOException {
        Files.createDirectories(backups());
        String stamp = Instant.now().toString().replaceAll("[:.]", "-");
        Path target = backups().resolve(label + "-" + stamp);
        copyTree(current(), target);
        return target;
    }

    /** Newest first. */
    public List<Path> listBackups() throws IOException {
        if (!Files.isDirectory(backups())) return List.of();
        try (Stream<Path> s = Files.list(backups())) {
            List<Path> dirs = new ArrayList<>(s.filter(Files::isDirectory).toList());
            dirs.sort(Comparator.comparingLong((Path p) -> {
                try {
                    return Files.getLastModifiedTime(p).toMillis();
                } catch (IOException e) {
                    return 0L;
                }
            }).reversed().thenComparing(Comparator.comparing((Path p) -> p.getFileName().toString()).reversed()));
            return dirs;
        }
    }

    public void pruneBackups(int keep) throws IOException {
        List<Path> all = listBackups();
        for (int i = keep; i < all.size(); i++) deleteTree(all.get(i));
    }

    /* ------------------------------------------------------------ atomic swap */

    /** A staged replacement of current/. Call {@link #commit()} or {@link #revert()}. */
    public final class Swap {
        private final Path old;
        private boolean done;

        private Swap(Path old) {
            this.old = old;
        }

        public void commit() throws IOException {
            if (done) return;
            done = true;
            deleteTree(old);
        }

        public void revert() throws IOException {
            if (done) return;
            done = true;
            Path cur = current();
            Path failed = root.resolve("current.failed");
            deleteTree(failed);
            if (Files.exists(cur)) Files.move(cur, failed, StandardCopyOption.ATOMIC_MOVE);
            Files.move(old, cur, StandardCopyOption.ATOMIC_MOVE);
            deleteTree(failed);
        }
    }

    /**
     * Builds the new current/ in a temp dir (starting from a copy of the old one when {@code keepExisting}),
     * writes the given files, removes {@code removed}, then swaps directories. Nothing in current/ changes until
     * the final rename.
     */
    public Swap stageAndSwap(Map<String, byte[]> files, boolean keepExisting, List<String> removed) throws IOException {
        Path tmp = root.resolve("current.tmp");
        deleteTree(tmp);
        Files.createDirectories(tmp);
        if (keepExisting && Files.isDirectory(current())) copyTree(current(), tmp);
        for (String r : removed) {
            if (!ZipInspector.allowedPath(r)) continue;
            Path p = tmp.resolve(r).normalize();
            if (p.startsWith(tmp)) Files.deleteIfExists(p);
        }
        for (Map.Entry<String, byte[]> e : files.entrySet()) {
            if (!ZipInspector.allowedPath(e.getKey())) throw new IOException("Refusing to write " + e.getKey());
            if (e.getKey().equals("plugin.yml") || e.getKey().equals("README.md")) continue;
            Path p = tmp.resolve(e.getKey()).normalize();
            if (!p.startsWith(tmp)) throw new IOException("Refusing to write outside current/: " + e.getKey());
            Files.createDirectories(p.getParent());
            Files.write(p, e.getValue());
        }
        Path old = root.resolve("current.old");
        deleteTree(old);
        if (Files.exists(current())) Files.move(current(), old, StandardCopyOption.ATOMIC_MOVE);
        else Files.createDirectories(old);
        try {
            Files.move(tmp, current(), StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException e) {
            Files.move(old, current(), StandardCopyOption.ATOMIC_MOVE);
            throw e;
        }
        return new Swap(old);
    }

    /** Replaces current/ with a copy of a backup directory. */
    public Swap restore(Path backupDir) throws IOException {
        Map<String, byte[]> files = new TreeMap<>();
        try (Stream<Path> s = Files.walk(backupDir)) {
            for (Path p : s.filter(Files::isRegularFile).toList()) {
                String rel = backupDir.relativize(p).toString().replace('\\', '/');
                files.put(rel, Files.readAllBytes(p));
            }
        }
        return stageAndSwap(files, false, List.of());
    }

    /* ------------------------------------------------------------ fs helpers */

    public static void copyTree(Path from, Path to) throws IOException {
        if (!Files.isDirectory(from)) {
            Files.createDirectories(to);
            return;
        }
        Files.walkFileTree(from, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult preVisitDirectory(Path dir, BasicFileAttributes attrs) throws IOException {
                Files.createDirectories(to.resolve(from.relativize(dir).toString()));
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                Files.copy(file, to.resolve(from.relativize(file).toString()), StandardCopyOption.REPLACE_EXISTING);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    public static void deleteTree(Path dir) throws IOException {
        if (!Files.exists(dir)) return;
        Files.walkFileTree(dir, new SimpleFileVisitor<>() {
            @Override
            public FileVisitResult visitFile(Path file, BasicFileAttributes attrs) throws IOException {
                Files.delete(file);
                return FileVisitResult.CONTINUE;
            }

            @Override
            public FileVisitResult postVisitDirectory(Path d, IOException exc) throws IOException {
                Files.delete(d);
                return FileVisitResult.CONTINUE;
            }
        });
    }

    public static String sha256(byte[] data) {
        return hex("SHA-256", data);
    }

    public static String sha1(byte[] data) {
        return hex("SHA-1", data);
    }

    private static String hex(String algo, byte[] data) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance(algo).digest(data));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static byte[] readAll(InputStream in) throws IOException {
        return in.readAllBytes();
    }
}
