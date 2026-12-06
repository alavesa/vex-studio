package dev.vexstudio.loader.apply;

import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.function.Function;
import java.util.zip.Deflater;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PolicyAndChunksTest {
    private static Function<String, InetAddress[]> resolver(String ip) {
        return host -> {
            try {
                return new InetAddress[]{InetAddress.getByName(ip)};
            } catch (Exception e) {
                throw new IllegalStateException(e);
            }
        };
    }

    @Test
    void allowlistMatchesHostAndSubdomains() throws Exception {
        UrlPolicy p = new UrlPolicy(List.of("github.com"), false, false, resolver("140.82.121.3"));
        assertDoesNotThrow(() -> p.check(URI.create("https://github.com/x/y/releases/download/v1/bundle.zip")));
        assertDoesNotThrow(() -> p.check(URI.create("https://objects.github.com/bundle.zip")));
        var ex = assertThrows(UrlPolicy.Rejected.class, () -> p.check(URI.create("https://evil.example.com/bundle.zip")));
        assertTrue(ex.getMessage().contains("allowed-hosts"));
        assertThrows(UrlPolicy.Rejected.class, () -> p.check(URI.create("https://notgithub.com/bundle.zip")));
    }

    @Test
    void rejectsHttpUnlessAllowed() {
        UrlPolicy strict = new UrlPolicy(List.of("example.com"), false, false, resolver("93.184.216.34"));
        assertThrows(UrlPolicy.Rejected.class, () -> strict.check(URI.create("http://example.com/b.zip")));
        UrlPolicy lax = new UrlPolicy(List.of("example.com"), false, true, resolver("93.184.216.34"));
        assertDoesNotThrow(() -> lax.check(URI.create("http://example.com/b.zip")));
        assertThrows(UrlPolicy.Rejected.class, () -> lax.check(URI.create("ftp://example.com/b.zip")));
    }

    @Test
    void rejectsPrivateAddressesUnlessAllowed() {
        for (String ip : List.of("127.0.0.1", "10.1.2.3", "192.168.1.5", "172.16.0.9", "169.254.1.1", "100.64.0.1", "0.0.0.0", "fd12::1", "::1")) {
            UrlPolicy p = new UrlPolicy(List.of("*"), false, false, resolver(ip));
            var ex = assertThrows(UrlPolicy.Rejected.class, () -> p.check(URI.create("https://internal.test/b.zip")), ip);
            assertTrue(ex.getMessage().contains("private"), ip);
        }
        UrlPolicy allowed = new UrlPolicy(List.of("*"), true, false, resolver("10.1.2.3"));
        assertDoesNotThrow(() -> allowed.check(URI.create("https://internal.test/b.zip")));
        UrlPolicy pub = new UrlPolicy(List.of("*"), false, false, resolver("8.8.8.8"));
        assertDoesNotThrow(() -> pub.check(URI.create("https://public.test/b.zip")));
    }

    @Test
    void redirectTargetsGoThroughTheSamePolicy() {
        // BundleFetcher re-checks every redirect hop with UrlPolicy.check; an off-list target is refused.
        UrlPolicy p = new UrlPolicy(List.of("github.com"), false, false, resolver("140.82.121.3"));
        URI first = URI.create("https://github.com/x/y/releases/download/v1/bundle.zip");
        URI redirect = first.resolve("https://attacker.example/bundle.zip");
        assertDoesNotThrow(() -> p.check(first));
        assertThrows(UrlPolicy.Rejected.class, () -> p.check(redirect));
        assertFalse(p.hostAllowed("attacker.example"));
        assertThrows(UrlPolicy.Rejected.class, () -> p.check(URI.create("https://user:pw@github.com/b.zip")));
    }

    private static byte[] deflate(byte[] data, boolean raw) {
        Deflater d = new Deflater(Deflater.BEST_COMPRESSION, raw);
        d.setInput(data);
        d.finish();
        byte[] buf = new byte[data.length + 64];
        int n = d.deflate(buf);
        d.end();
        byte[] out = new byte[n];
        System.arraycopy(buf, 0, out, 0, n);
        return out;
    }

    @Test
    void reassemblesChunksInAnyOrder() throws Exception {
        byte[] payload = "{\"hello\":\"world\",\"n\":12345678901234567890}".repeat(20).getBytes(StandardCharsets.UTF_8);
        for (boolean raw : new boolean[]{false, true}) {
            String encoded = Base64.getUrlEncoder().withoutPadding().encodeToString(deflate(payload, raw));
            int size = 40;
            int n = (encoded.length() + size - 1) / size;
            ChunkAssembler asm = new ChunkAssembler(1024 * 1024);
            for (int i = n; i >= 1; i--) {
                String part = encoded.substring((i - 1) * size, Math.min(encoded.length(), i * size));
                asm.add("console", i, n, part);
            }
            assertEquals(n, asm.received("console"));
            assertArrayEquals(payload, asm.assemble("console"));
            assertEquals(0, asm.received("console"));
        }
    }

    @Test
    void reportsMissingChunks() {
        ChunkAssembler asm = new ChunkAssembler(1024 * 1024);
        asm.add("steve", 1, 3, "abcd");
        asm.add("steve", 3, 3, "efgh");
        var ex = assertThrows(IllegalStateException.class, () -> asm.assemble("steve"));
        assertTrue(ex.getMessage().contains("Missing chunks: 2"));
        assertThrows(IllegalArgumentException.class, () -> asm.add("steve", 0, 3, "x"));
        assertThrows(IllegalArgumentException.class, () -> asm.add("steve", 1, 3, "not base64!"));
        assertThrows(IllegalStateException.class, () -> asm.assemble("nobody"));
    }

    @Test
    void canonicalJsonMatchesJavaScript() {
        // Expected string produced by: JSON.stringify(sortKeys(obj)) in Node.
        String input = "{\"z\":1,\"a\":{\"y\":[3,2,{\"q\":\"x\\\"y\"}],\"b\":true},\"m\":\"ä<>&\",\"n\":null,\"f\":1.5,\"big\":20}";
        String expected = "{\"a\":{\"b\":true,\"y\":[3,2,{\"q\":\"x\\\"y\"}]},\"big\":20,\"f\":1.5,\"m\":\"ä<>&\",\"n\":null,\"z\":1}";
        assertEquals(expected, CanonicalJson.serialize(JsonParser.parseString(input)));
    }
}
