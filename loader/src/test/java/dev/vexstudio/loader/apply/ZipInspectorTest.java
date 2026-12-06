package dev.vexstudio.loader.apply;

import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.util.Map;

import static dev.vexstudio.loader.TestBundles.zip;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ZipInspectorTest {
    private final ZipInspector.Limits limits = new ZipInspector.Limits(1024 * 1024, 4L * 1024 * 1024, 50, 200.0);

    @Test
    void acceptsKnownPaths() throws IOException {
        Map<String, byte[]> files = Map.of("vex-manifest.json", "{}".getBytes(), "scripts/main.js", "vex.log('hi')".getBytes(), "gui/Main.json", "{}".getBytes(), "pack/pack.zip", new byte[10]);
        Map<String, byte[]> out = ZipInspector.read(zip(files), limits);
        assertEquals(4, out.size());
        assertEquals("vex.log('hi')", new String(out.get("scripts/main.js")));
    }

    @Test
    void rejectsPathTraversalAndAbsolutePaths() {
        assertFalse(ZipInspector.allowedPath("../scripts/main.js"));
        assertFalse(ZipInspector.allowedPath("scripts/../../etc/passwd"));
        assertFalse(ZipInspector.allowedPath("/scripts/main.js"));
        assertFalse(ZipInspector.allowedPath("C:\\scripts\\main.js"));
        assertFalse(ZipInspector.allowedPath("scripts\\main.js"));
        var ex = assertThrows(ZipInspector.RejectedException.class, () -> ZipInspector.read(zip(Map.of("../evil.js", "x".getBytes())), limits));
        assertTrue(ex.getMessage().contains("not an allowed bundle path"));
    }

    @Test
    void rejectsUnknownFileTypes() {
        assertFalse(ZipInspector.allowedPath("scripts/main.class"));
        assertFalse(ZipInspector.allowedPath("lib/evil.jar"));
        assertFalse(ZipInspector.allowedPath("scripts/sub/main.js"));
        assertThrows(ZipInspector.RejectedException.class, () -> ZipInspector.read(zip(Map.of("lib/evil.jar", "x".getBytes())), limits));
    }

    @Test
    void rejectsOversizedEntries() {
        byte[] big = new byte[2 * 1024 * 1024];
        var ex = assertThrows(ZipInspector.RejectedException.class, () -> ZipInspector.read(zip(Map.of("scripts/main.js", big)), limits));
        assertTrue(ex.getMessage().contains("larger than"));
    }

    @Test
    void rejectsZipBombRatio() {
        // 3 MB of zeros compresses to a few KB: ratio far above 200.
        byte[] zeros = new byte[3 * 1024 * 1024];
        ZipInspector.Limits generous = new ZipInspector.Limits(8L * 1024 * 1024, 16L * 1024 * 1024, 50, 200.0);
        var ex = assertThrows(ZipInspector.RejectedException.class, () -> ZipInspector.read(zip(Map.of("scripts/main.js", zeros)), generous));
        assertTrue(ex.getMessage().toLowerCase().contains("zip bomb"));
    }

    @Test
    void rejectsTooManyEntries() {
        ZipInspector.Limits tiny = new ZipInspector.Limits(1024, 1024 * 1024, 2, 200.0);
        Map<String, byte[]> files = Map.of("scripts/a.js", "1".getBytes(), "scripts/b.js", "2".getBytes(), "scripts/c.js", "3".getBytes());
        assertThrows(ZipInspector.RejectedException.class, () -> ZipInspector.read(zip(files), tiny));
    }
}
