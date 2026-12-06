package dev.vexstudio.loader;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.vexstudio.loader.apply.CanonicalJson;
import dev.vexstudio.loader.project.ProjectStore;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

/** Builds bundles the way the editor does (manifest with file hashes, optional delta/signature). */
public final class TestBundles {
    private TestBundles() {}

    public static byte[] zip(Map<String, byte[]> files) {
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            try (ZipOutputStream out = new ZipOutputStream(bos)) {
                for (Map.Entry<String, byte[]> e : files.entrySet()) {
                    out.putNextEntry(new ZipEntry(e.getKey()));
                    out.write(e.getValue());
                    out.closeEntry();
                }
            }
            return bos.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Manifest JSON for the given content files (paths other than the manifest). */
    public static JsonObject manifest(String projectId, int version, Map<String, byte[]> content) {
        JsonObject m = new JsonObject();
        m.addProperty("format", 1);
        m.addProperty("projectId", projectId);
        m.addProperty("projectName", "Test Plugin");
        m.addProperty("version", version);
        m.addProperty("createdAt", "2026-12-06T00:00:00Z");
        m.addProperty("minecraftVersion", "26.3");
        m.addProperty("apiVersion", "1.21");
        JsonObject plugin = new JsonObject();
        plugin.addProperty("name", "TestPlugin");
        plugin.addProperty("version", "1.0.0");
        plugin.add("commands", new JsonArray());
        plugin.add("permissions", new JsonArray());
        m.add("plugin", plugin);
        JsonObject files = new JsonObject();
        for (Map.Entry<String, byte[]> e : content.entrySet()) {
            if (e.getKey().equals("plugin.yml") || e.getKey().equals("README.md")) continue;
            JsonObject f = new JsonObject();
            f.addProperty("sha256", ProjectStore.sha256(e.getValue()));
            f.addProperty("size", e.getValue().length);
            files.add(e.getKey(), f);
        }
        m.add("files", files);
        if (content.containsKey("pack/pack.zip")) {
            JsonObject pack = new JsonObject();
            pack.addProperty("path", "pack/pack.zip");
            pack.addProperty("sha1", ProjectStore.sha1(content.get("pack/pack.zip")));
            m.add("pack", pack);
        }
        return m;
    }

    public static byte[] bundle(String projectId, int version, Map<String, byte[]> content) {
        return bundle(manifest(projectId, version, content), content);
    }

    public static byte[] bundle(JsonObject manifest, Map<String, byte[]> content) {
        Map<String, byte[]> all = new LinkedHashMap<>();
        all.put("vex-manifest.json", CanonicalJson.serialize(manifest).getBytes(StandardCharsets.UTF_8));
        all.putAll(content);
        return zip(all);
    }

    public static KeyPair keyPair() throws Exception {
        return KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
    }

    /** Raw 32-byte public key, base64 (what the browser exports). */
    public static String rawPublicKeyBase64(KeyPair kp) {
        byte[] spki = kp.getPublic().getEncoded();
        byte[] raw = new byte[32];
        System.arraycopy(spki, spki.length - 32, raw, 0, 32);
        return Base64.getEncoder().encodeToString(raw);
    }

    public static JsonObject sign(JsonObject manifest, KeyPair kp) throws Exception {
        JsonObject copy = manifest.deepCopy();
        copy.remove("signature");
        String canonical = CanonicalJson.serialize(copy);
        Signature sig = Signature.getInstance("Ed25519");
        sig.initSign(kp.getPrivate());
        sig.update(canonical.getBytes(StandardCharsets.UTF_8));
        JsonObject s = new JsonObject();
        s.addProperty("alg", "ed25519");
        s.addProperty("publicKey", rawPublicKeyBase64(kp));
        s.addProperty("value", Base64.getEncoder().encodeToString(sig.sign()));
        JsonObject signed = manifest.deepCopy();
        signed.add("signature", s);
        return signed;
    }
}
