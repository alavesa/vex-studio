package dev.vexstudio.loader.apply;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.logging.Logger;

/** Append-only audit trail: who applied / rolled back what, and when. */
public final class AuditLog {
    private final Path file;
    private final Logger log;

    public AuditLog(Path file, Logger log) {
        this.file = file;
        this.log = log;
    }

    public synchronized void record(String who, String action, String detail) {
        String line = Instant.now() + " | " + who + " | " + action + " | " + detail.replace('\n', ' ') + System.lineSeparator();
        try {
            Files.createDirectories(file.getParent());
            Files.writeString(file, line, StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            log.warning("Could not write audit log: " + e.getMessage());
        }
        log.info("[audit] " + who + " " + action + ": " + detail);
    }
}
