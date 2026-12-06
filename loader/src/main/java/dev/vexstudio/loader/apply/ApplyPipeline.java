package dev.vexstudio.loader.apply;

import dev.vexstudio.loader.config.LoaderConfig;
import dev.vexstudio.loader.project.ProjectStore;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.function.Supplier;
import java.util.logging.Logger;

/**
 * Verify → plan → backup → stage → swap → hot reload → (rollback on failure).
 * {@link #plan} is pure and may run on any thread; {@link #apply} and {@link #rollback} must run on the main thread.
 */
public final class ApplyPipeline {
    /** Reloads scripts/menus/pack from current/. Throwing means "the new version is broken". */
    @FunctionalInterface
    public interface Reloader {
        void reload() throws Exception;
    }

    public record Change(String path, String kind) {} // added | changed | removed | kept

    public static final class Plan {
        public final Manifest manifest;
        public final Map<String, byte[]> entries;
        public final String bundleSha256;
        public final String source;
        public final List<Change> changes = new ArrayList<>();
        public final List<String> warnings = new ArrayList<>();
        public final String packSha1;
        public final int installedVersion;

        Plan(Manifest manifest, Map<String, byte[]> entries, String bundleSha256, String source, String packSha1, int installedVersion) {
            this.manifest = manifest;
            this.entries = entries;
            this.bundleSha256 = bundleSha256;
            this.source = source;
            this.packSha1 = packSha1;
            this.installedVersion = installedVersion;
        }

        public long count(String kind) {
            return changes.stream().filter(c -> c.kind().equals(kind)).count();
        }

        public List<String> summaryLines() {
            List<String> out = new ArrayList<>();
            out.add("Project " + manifest.projectName + " v" + manifest.version + (manifest.delta ? " (delta on v" + manifest.baseVersion + ")" : " (full)")
                    + ", bundle sha256 " + bundleSha256.substring(0, 12) + "…" + (manifest.isSigned() ? ", signed" : ", unsigned"));
            out.add("Changes: " + count("added") + " added, " + count("changed") + " changed, " + count("removed") + " removed, " + count("kept") + " unchanged");
            for (Change c : changes) if (!c.kind().equals("kept")) out.add("  " + c.kind() + "  " + c.path());
            if (packSha1 != null) out.add("Resource pack: sha1 " + packSha1);
            for (String w : warnings) out.add("Warning: " + w);
            return out;
        }
    }

    public static final class ApplyException extends Exception {
        public ApplyException(String message) {
            super(message);
        }

        public ApplyException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    public record Result(int version, List<Change> changes, String packSha1, List<String> warnings, boolean rolledBack) {}

    private final ProjectStore store;
    private final LoaderConfig config;
    private final Reloader reloader;
    private final AuditLog audit;
    private final Logger log;
    private final Supplier<String> serverMinecraftVersion;

    public ApplyPipeline(ProjectStore store, LoaderConfig config, Reloader reloader, AuditLog audit, Logger log, Supplier<String> serverMinecraftVersion) {
        this.store = store;
        this.config = config;
        this.reloader = reloader;
        this.audit = audit;
        this.log = log;
        this.serverMinecraftVersion = serverMinecraftVersion;
    }

    /* ------------------------------------------------------------ plan (any thread) */

    public Plan plan(byte[] zip, String expectedSha256, boolean hashRequired, String source) throws ApplyException, IOException {
        if (zip.length > config.maxBundleBytes) throw new ApplyException("Bundle is larger than max-bundle-size-mb");
        String sha = ProjectStore.sha256(zip);
        if (expectedSha256 != null) {
            String exp = expectedSha256.trim().toLowerCase(Locale.ROOT).replaceFirst("^sha256:", "");
            if (!exp.equals(sha)) throw new ApplyException("Bundle hash mismatch: command says sha256:" + exp + " but the download is " + sha + ". The file at that URL changed; refusing to apply.");
        } else if (hashRequired) {
            throw new ApplyException("This source requires a hash. Append sha256:<hash> to the command (the editor prints it) or set require-hash: false.");
        }

        ZipInspector.Limits limits = new ZipInspector.Limits(Math.min(config.maxUnpackedBytes, 32L * 1024 * 1024), config.maxUnpackedBytes, 200, 200.0);
        Map<String, byte[]> entries = ZipInspector.read(zip, limits);
        byte[] manifestBytes = entries.get("vex-manifest.json");
        if (manifestBytes == null) throw new ApplyException("Bundle has no vex-manifest.json");
        Manifest manifest;
        try {
            manifest = Manifest.parse(new String(manifestBytes, StandardCharsets.UTF_8));
        } catch (RuntimeException e) {
            throw new ApplyException("Invalid manifest: " + e.getMessage());
        }

        // Every content file must be listed with the right hash and size; listed files must be present.
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            String path = e.getKey();
            if (path.equals("vex-manifest.json") || path.equals("plugin.yml") || path.equals("README.md")) continue;
            Manifest.FileEntry fe = manifest.files.get(path);
            if (fe == null) throw new ApplyException("File \"" + path + "\" is in the bundle but not in the manifest");
            String actual = ProjectStore.sha256(e.getValue());
            if (!actual.equals(fe.sha256())) throw new ApplyException("Hash mismatch for \"" + path + "\": manifest " + fe.sha256() + ", actual " + actual);
            if (fe.size() >= 0 && fe.size() != e.getValue().length) throw new ApplyException("Size mismatch for \"" + path + "\"");
        }
        for (String listed : manifest.files.keySet()) {
            if (!entries.containsKey(listed)) throw new ApplyException("Manifest lists \"" + listed + "\" but the bundle does not contain it");
        }

        // Signature policy.
        if (!config.signingPublicKey.isEmpty()) {
            if (!manifest.isSigned()) throw new ApplyException("config.yml has a signing-public-key but this bundle is unsigned. Enable signing in the editor's Deploy panel.");
            if (!Signing.verify(manifest.canonicalUnsigned(), config.signingPublicKey, manifest.signatureValue)) {
                throw new ApplyException("Bundle signature does not verify against signing-public-key. Refusing to apply.");
            }
        } else if (config.requireSignature) {
            throw new ApplyException("require-signature is on but no signing-public-key is configured");
        }

        Optional<Manifest> installed = store.currentManifest();
        Optional<ProjectStore.Applied> applied = store.applied();
        int installedVersion = applied.map(ProjectStore.Applied::version).orElse(installed.map(m -> m.version).orElse(0));
        String installedProject = applied.map(ProjectStore.Applied::projectId).filter(s -> !s.isEmpty()).orElse(installed.map(m -> m.projectId).orElse(""));
        if (!installedProject.isEmpty() && !installedProject.equals(manifest.projectId)) {
            throw new ApplyException("This bundle belongs to project " + manifest.projectId + " (" + manifest.projectName + ") but the installed project is " + installedProject + ". Export a new jar instead of applying.");
        }

        Plan plan = new Plan(manifest, entries, sha, source, packSha1(entries, manifest), installedVersion);

        if (manifest.delta) {
            if (installedVersion != manifest.baseVersion) {
                throw new ApplyException("Delta bundle is based on v" + manifest.baseVersion + " but the server runs v" + installedVersion + ". Generate a full bundle.");
            }
        }
        if (manifest.version <= installedVersion && installedVersion > 0) {
            plan.warnings.add("Bundle version v" + manifest.version + " is not newer than the installed v" + installedVersion + ".");
        }
        String serverVersion = serverMinecraftVersion.get();
        if (serverVersion != null && !manifest.minecraftVersion.isEmpty() && !serverVersion.isEmpty()) {
            String sMajor = major(serverVersion), bMajor = major(manifest.minecraftVersion);
            if (!sMajor.equals(bMajor)) {
                throw new ApplyException("Bundle targets Minecraft " + manifest.minecraftVersion + " but the server runs " + serverVersion + " (different major line).");
            }
            if (!serverVersion.equals(manifest.minecraftVersion)) plan.warnings.add("Bundle targets Minecraft " + manifest.minecraftVersion + ", server runs " + serverVersion + ".");
        }
        if (manifest.isSigned() && config.signingPublicKey.isEmpty()) plan.warnings.add("Bundle is signed but no signing-public-key is configured, so the signature was not checked.");

        // Change list vs current/.
        Map<String, String> current = store.currentHashes();
        Map<String, String> incoming = new LinkedHashMap<>();
        for (Map.Entry<String, byte[]> e : entries.entrySet()) {
            if (e.getKey().equals("plugin.yml") || e.getKey().equals("README.md") || e.getKey().equals("vex-manifest.json")) continue;
            incoming.put(e.getKey(), ProjectStore.sha256(e.getValue()));
        }
        for (Map.Entry<String, String> e : incoming.entrySet()) {
            String was = current.get(e.getKey());
            plan.changes.add(new Change(e.getKey(), was == null ? "added" : was.equals(e.getValue()) ? "kept" : "changed"));
        }
        for (String path : current.keySet()) {
            if (incoming.containsKey(path) || path.equals("vex-manifest.json")) continue;
            if (manifest.delta && !manifest.removed.contains(path)) plan.changes.add(new Change(path, "kept"));
            else plan.changes.add(new Change(path, "removed"));
        }
        if (entries.containsKey("plugin.yml")) plan.warnings.add("plugin.yml changes (name, commands list) only take effect after a jar re-export and restart; script commands still work via dynamic registration.");
        return plan;
    }

    private static String packSha1(Map<String, byte[]> entries, Manifest manifest) throws ApplyException {
        byte[] pack = entries.get("pack/pack.zip");
        if (pack == null) return null;
        String sha1 = ProjectStore.sha1(pack);
        if (manifest.packSha1 != null && !manifest.packSha1.isEmpty() && !manifest.packSha1.equals(sha1)) {
            throw new ApplyException("Resource pack sha1 mismatch: manifest " + manifest.packSha1 + ", actual " + sha1);
        }
        return sha1;
    }

    private static String major(String v) {
        String[] parts = v.trim().split("\\.");
        if (parts.length == 0) return v;
        // 1.21.4 → "1.21"; 26.3 → "26"
        return parts[0].equals("1") && parts.length > 1 ? parts[0] + "." + parts[1] : parts[0];
    }

    /* ------------------------------------------------------------ apply (main thread) */

    public Result apply(Plan plan, String by) throws ApplyException {
        Manifest m = plan.manifest;
        Path backupDir = null;
        try {
            store.ensureDirs();
            if (store.isInstalled()) backupDir = store.backup("v" + plan.installedVersion);
        } catch (IOException e) {
            throw new ApplyException("Could not back up the current version: " + e.getMessage(), e);
        }
        ProjectStore.Swap swap;
        try {
            swap = store.stageAndSwap(plan.entries, m.delta, m.removed);
        } catch (IOException e) {
            throw new ApplyException("Could not write the new files: " + e.getMessage(), e);
        }
        try {
            reloader.reload();
        } catch (Exception e) {
            String reason = e.getMessage() == null ? e.toString() : e.getMessage();
            log.warning("Reload of v" + m.version + " failed, rolling back: " + reason);
            try {
                swap.revert();
                reloader.reload();
            } catch (Exception rollbackError) {
                audit.record(by, "apply-failed", "v" + m.version + " failed AND rollback failed: " + rollbackError.getMessage());
                throw new ApplyException("Applying v" + m.version + " failed (" + reason + ") and restoring the previous version also failed: " + rollbackError.getMessage(), e);
            }
            audit.record(by, "apply-rolled-back", "v" + m.version + " from " + plan.source + ": " + reason);
            throw new ApplyException("Applying v" + m.version + " failed and the previous version was restored. Reason: " + reason, e);
        }
        try {
            swap.commit();
            store.writeApplied(new ProjectStore.Applied(m.version, m.projectId, plan.bundleSha256, Instant.now().toString(), by));
            store.pruneBackups(config.keepBackups);
        } catch (IOException e) {
            plan.warnings.add("Applied, but bookkeeping failed: " + e.getMessage());
        }
        List<Change> real = plan.changes.stream().filter(c -> !c.kind().equals("kept")).toList();
        audit.record(by, "apply", "v" + m.version + " sha256:" + plan.bundleSha256 + " from " + plan.source + " (" + real.size() + " files changed)"
                + (backupDir == null ? "" : ", backup " + backupDir.getFileName()));
        return new Result(m.version, real, plan.packSha1, plan.warnings, false);
    }

    /** Restores the n-th most recent backup (1 = latest). */
    public String rollback(int n, String by) throws ApplyException {
        List<Path> backups;
        try {
            backups = store.listBackups();
        } catch (IOException e) {
            throw new ApplyException("Could not list backups: " + e.getMessage(), e);
        }
        if (backups.isEmpty()) throw new ApplyException("There are no backups to roll back to.");
        if (n < 1 || n > backups.size()) throw new ApplyException("Choose a backup between 1 and " + backups.size() + ":\n" + describeBackups(backups));
        Path target = backups.get(n - 1);
        ProjectStore.Swap swap;
        try {
            store.backup("pre-rollback");
            swap = store.restore(target);
        } catch (IOException e) {
            throw new ApplyException("Could not restore " + target.getFileName() + ": " + e.getMessage(), e);
        }
        try {
            reloader.reload();
        } catch (Exception e) {
            try {
                swap.revert();
                reloader.reload();
            } catch (Exception ignored) {
            }
            audit.record(by, "rollback-failed", target.getFileName() + ": " + e.getMessage());
            throw new ApplyException("Rollback to " + target.getFileName() + " failed and was undone: " + e.getMessage(), e);
        }
        try {
            swap.commit();
            Optional<Manifest> m = store.currentManifest();
            store.writeApplied(new ProjectStore.Applied(m.map(x -> x.version).orElse(0), m.map(x -> x.projectId).orElse(""), "", Instant.now().toString(), by + " (rollback)"));
            store.pruneBackups(config.keepBackups);
        } catch (IOException ignored) {
        }
        audit.record(by, "rollback", target.getFileName().toString());
        return target.getFileName().toString();
    }

    public String describeBackups(List<Path> backups) {
        StringBuilder sb = new StringBuilder();
        int i = 1;
        for (Path p : backups) {
            String version = "?";
            Path mf = p.resolve("vex-manifest.json");
            if (Files.isRegularFile(mf)) {
                try {
                    version = "v" + Manifest.parse(Files.readString(mf, StandardCharsets.UTF_8)).version;
                } catch (IOException | RuntimeException ignored) {
                }
            }
            sb.append(i++).append(". ").append(p.getFileName()).append(" (").append(version).append(")\n");
        }
        return sb.toString().trim();
    }
}
