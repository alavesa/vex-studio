package dev.vexstudio.loader.apply;

import com.google.gson.JsonObject;
import dev.vexstudio.loader.TestBundles;
import dev.vexstudio.loader.config.LoaderConfig;
import dev.vexstudio.loader.project.ProjectStore;
import org.bukkit.configuration.file.YamlConfiguration;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyPair;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Logger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ApplyPipelineTest {
    @TempDir
    Path dir;

    ProjectStore store;
    List<String> reloads = new ArrayList<>();
    /** When the current script contains this marker, the fake reloader fails (simulating a broken script). */
    static final String BROKEN = "BROKEN";

    LoaderConfig config(String yaml) {
        YamlConfiguration c = new YamlConfiguration();
        try {
            c.loadFromString(yaml);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        return new LoaderConfig(c);
    }

    ApplyPipeline pipeline(LoaderConfig cfg) {
        AuditLog audit = new AuditLog(dir.resolve("audit.log"), Logger.getLogger("test"));
        return new ApplyPipeline(store, cfg, () -> {
            Path main = store.scriptsDir().resolve("main.js");
            String code = Files.isRegularFile(main) ? Files.readString(main) : "";
            reloads.add(code);
            if (code.contains(BROKEN)) throw new IllegalStateException("SyntaxError: broken script");
        }, audit, Logger.getLogger("test"), () -> "26.3");
    }

    static Map<String, byte[]> content(String script) {
        Map<String, byte[]> m = new LinkedHashMap<>();
        m.put("scripts/main.js", script.getBytes(StandardCharsets.UTF_8));
        m.put("gui/Main.json", "{\"format\":1,\"name\":\"Main\",\"type\":\"chest\",\"rows\":1,\"title\":\"Main\",\"slots\":{}}".getBytes(StandardCharsets.UTF_8));
        return m;
    }

    @BeforeEach
    void setUp() throws Exception {
        store = new ProjectStore(dir.resolve("data"));
        store.ensureDirs();
    }

    @Test
    void appliesAFullBundleAndRecordsState() throws Exception {
        ApplyPipeline p = pipeline(config("require-hash: true"));
        byte[] bundle = TestBundles.bundle("proj-1", 1, content("vex.log('v1')"));
        String sha = ProjectStore.sha256(bundle);
        ApplyPipeline.Plan plan = p.plan(bundle, "sha256:" + sha, true, "test");
        assertEquals(2, plan.count("added"));
        ApplyPipeline.Result r = p.apply(plan, "console");
        assertEquals(1, r.version());
        assertEquals("vex.log('v1')", Files.readString(store.scriptsDir().resolve("main.js")));
        assertEquals(1, store.applied().orElseThrow().version());
        assertEquals("proj-1", store.applied().orElseThrow().projectId());
        assertEquals(List.of("vex.log('v1')"), reloads);
        assertTrue(Files.readString(dir.resolve("audit.log")).contains("| console | apply |"));
    }

    @Test
    void requiresHashForUrlSourcesAndRejectsMismatch() throws Exception {
        ApplyPipeline p = pipeline(config(""));
        byte[] bundle = TestBundles.bundle("proj-1", 1, content("vex.log(1)"));
        var ex = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(bundle, null, true, "url"));
        assertTrue(ex.getMessage().contains("requires a hash"));
        var ex2 = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(bundle, "sha256:" + "0".repeat(64), true, "url"));
        assertTrue(ex2.getMessage().contains("hash mismatch"));
        // file: sources may omit the hash
        assertNotNull(p.plan(bundle, null, false, "file:x.zip"));
    }

    @Test
    void rejectsTamperedFilesAndUnlistedFiles() throws Exception {
        ApplyPipeline p = pipeline(config(""));
        Map<String, byte[]> c = content("vex.log(1)");
        JsonObject manifest = TestBundles.manifest("proj-1", 1, c);
        c.put("scripts/main.js", "vex.log('tampered')".getBytes(StandardCharsets.UTF_8));
        var ex = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(manifest, c), null, false, "f"));
        assertTrue(ex.getMessage().contains("Hash mismatch for \"scripts/main.js\""));

        Map<String, byte[]> extra = content("vex.log(1)");
        JsonObject m2 = TestBundles.manifest("proj-1", 1, extra);
        extra.put("scripts/extra.js", "x".getBytes(StandardCharsets.UTF_8));
        var ex2 = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(m2, extra), null, false, "f"));
        assertTrue(ex2.getMessage().contains("not in the manifest"));
    }

    @Test
    void rejectsOtherProjectsAndWrongDeltaBase() throws Exception {
        ApplyPipeline p = pipeline(config(""));
        p.apply(p.plan(TestBundles.bundle("proj-1", 1, content("vex.log(1)")), null, false, "f"), "console");
        var ex = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle("proj-OTHER", 2, content("vex.log(2)")), null, false, "f"));
        assertTrue(ex.getMessage().contains("belongs to project"));

        Map<String, byte[]> c = content("vex.log(3)");
        JsonObject delta = TestBundles.manifest("proj-1", 3, c);
        JsonObject d = new JsonObject();
        d.addProperty("baseVersion", 2);
        d.add("removed", new com.google.gson.JsonArray());
        delta.add("delta", d);
        var ex2 = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(delta, c), null, false, "f"));
        assertTrue(ex2.getMessage().contains("based on v2"));
    }

    @Test
    void deltaKeepsUnchangedFilesAndRemovesListedOnes() throws Exception {
        ApplyPipeline p = pipeline(config(""));
        p.apply(p.plan(TestBundles.bundle("proj-1", 1, content("vex.log(1)")), null, false, "f"), "console");
        Map<String, byte[]> c = new LinkedHashMap<>();
        c.put("scripts/main.js", "vex.log(2)".getBytes(StandardCharsets.UTF_8));
        JsonObject delta = TestBundles.manifest("proj-1", 2, c);
        JsonObject d = new JsonObject();
        d.addProperty("baseVersion", 1);
        com.google.gson.JsonArray removed = new com.google.gson.JsonArray();
        removed.add("gui/Main.json");
        d.add("removed", removed);
        delta.add("delta", d);
        ApplyPipeline.Plan plan = p.plan(TestBundles.bundle(delta, c), null, false, "f");
        assertEquals(1, plan.count("changed"));
        assertEquals(1, plan.count("removed"));
        p.apply(plan, "console");
        assertEquals("vex.log(2)", Files.readString(store.scriptsDir().resolve("main.js")));
        assertFalse(Files.exists(store.guiDir().resolve("Main.json")));
        assertTrue(Files.isRegularFile(store.current().resolve("vex-manifest.json")));
    }

    @Test
    void rollsBackWhenTheNewScriptsFailToLoad() throws Exception {
        ApplyPipeline p = pipeline(config(""));
        p.apply(p.plan(TestBundles.bundle("proj-1", 1, content("vex.log('good')")), null, false, "f"), "console");
        ApplyPipeline.Plan bad = p.plan(TestBundles.bundle("proj-1", 2, content("vex.log('" + BROKEN + "')")), null, false, "f");
        var ex = assertThrows(ApplyPipeline.ApplyException.class, () -> p.apply(bad, "console"));
        assertTrue(ex.getMessage().contains("previous version was restored"), ex.getMessage());
        assertEquals("vex.log('good')", Files.readString(store.scriptsDir().resolve("main.js")));
        assertEquals(1, store.applied().orElseThrow().version());
        assertFalse(Files.exists(dir.resolve("data").resolve("current.old")));
        assertFalse(Files.exists(dir.resolve("data").resolve("current.tmp")));
        // reload sequence: good, BROKEN (failed), good (restored)
        assertEquals(3, reloads.size());
        assertTrue(reloads.get(2).contains("good"));
    }

    @Test
    void rollbackCommandRestoresTheLatestBackup() throws Exception {
        ApplyPipeline p = pipeline(config("keep-backups: 5"));
        p.apply(p.plan(TestBundles.bundle("proj-1", 1, content("vex.log(1)")), null, false, "f"), "console");
        p.apply(p.plan(TestBundles.bundle("proj-1", 2, content("vex.log(2)")), null, false, "f"), "console");
        assertEquals("vex.log(2)", Files.readString(store.scriptsDir().resolve("main.js")));
        String restored = p.rollback(1, "console");
        assertTrue(restored.startsWith("v1-"), restored);
        assertEquals("vex.log(1)", Files.readString(store.scriptsDir().resolve("main.js")));
        assertEquals(1, store.applied().orElseThrow().version());
    }

    @Test
    void verifiesSignaturesWhenAKeyIsConfigured() throws Exception {
        KeyPair kp = TestBundles.keyPair();
        KeyPair other = TestBundles.keyPair();
        String pub = TestBundles.rawPublicKeyBase64(kp);
        ApplyPipeline p = pipeline(config("signing-public-key: \"" + pub + "\""));
        Map<String, byte[]> c = content("vex.log('signed')");
        JsonObject unsigned = TestBundles.manifest("proj-1", 1, c);

        var ex = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(unsigned, c), null, false, "f"));
        assertTrue(ex.getMessage().contains("unsigned"));

        JsonObject signedByOther = TestBundles.sign(unsigned, other);
        var ex2 = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(signedByOther, c), null, false, "f"));
        assertTrue(ex2.getMessage().contains("signature does not verify"));

        JsonObject signed = TestBundles.sign(unsigned, kp);
        ApplyPipeline.Plan ok = p.plan(TestBundles.bundle(signed, c), null, false, "f");
        assertTrue(ok.manifest.isSigned());

        // Tampering with the manifest after signing breaks the signature.
        JsonObject tampered = signed.deepCopy();
        tampered.addProperty("projectName", "Evil");
        var ex3 = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(tampered, c), null, false, "f"));
        assertTrue(ex3.getMessage().contains("signature"));

        // SPKI-encoded key is accepted too.
        String spki = java.util.Base64.getEncoder().encodeToString(kp.getPublic().getEncoded());
        assertTrue(Signing.verify(Manifest.parse(CanonicalJson.serialize(signed)).canonicalUnsigned(), spki, signed.getAsJsonObject("signature").get("value").getAsString()));
    }

    @Test
    void rejectsDifferentMinecraftMajorAndWarnsOnMinor() throws Exception {
        ApplyPipeline p = pipeline(config(""));
        Map<String, byte[]> c = content("vex.log(1)");
        JsonObject m = TestBundles.manifest("proj-1", 1, c);
        m.addProperty("minecraftVersion", "1.21.4");
        var ex = assertThrows(ApplyPipeline.ApplyException.class, () -> p.plan(TestBundles.bundle(m, c), null, false, "f"));
        assertTrue(ex.getMessage().contains("different major"));
        m.addProperty("minecraftVersion", "26.2");
        ApplyPipeline.Plan plan = p.plan(TestBundles.bundle(m, c), null, false, "f");
        assertTrue(plan.warnings.stream().anyMatch(w -> w.contains("26.2")));
    }
}
