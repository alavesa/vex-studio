package dev.vexstudio.loader.pack;

import dev.vexstudio.loader.apply.Manifest;
import dev.vexstudio.loader.config.LoaderConfig;
import dev.vexstudio.loader.project.ProjectStore;
import dev.vexstudio.loader.text.Text;
import org.bukkit.entity.Player;

import java.io.IOException;
import java.nio.file.Files;
import java.util.HexFormat;
import java.util.Optional;
import java.util.logging.Logger;

/** Decides where players fetch the pack from and pushes it with {@code Player#setResourcePack}. */
public final class PackDelivery {
    private final LoaderConfig config;
    private final ProjectStore store;
    private final PackServer server;
    private final Logger log;
    private boolean warnedNoUrl;

    public PackDelivery(LoaderConfig config, ProjectStore store, PackServer server, Logger log) {
        this.config = config;
        this.store = store;
        this.server = server;
        this.log = log;
    }

    public record Target(String url, String sha1) {}

    /** Empty when the project ships no pack or no delivery URL is configured. */
    public Optional<Target> target() {
        Optional<Manifest> m = store.currentManifest();
        boolean hasFile = Files.isRegularFile(store.packFile());
        String sha1 = m.map(x -> x.packSha1).filter(s -> s != null && !s.isEmpty()).orElse(null);
        if (sha1 == null && hasFile) {
            try {
                sha1 = ProjectStore.sha1(Files.readAllBytes(store.packFile()));
            } catch (IOException e) {
                return Optional.empty();
            }
        }
        if (!config.packUrl.isEmpty()) return Optional.of(new Target(config.packUrl, sha1));
        String manifestUrl = m.map(x -> x.packUrl).filter(s -> s != null && !s.isBlank()).orElse(null);
        if (manifestUrl != null) return Optional.of(new Target(manifestUrl, sha1));
        if (!hasFile) return Optional.empty();
        if (server != null && server.running()) return Optional.of(new Target(server.url(sha1), sha1));
        if (!warnedNoUrl) {
            warnedNoUrl = true;
            log.warning("The project ships a resource pack but no delivery is configured: enable pack.server or set pack.url in config.yml.");
        }
        return Optional.empty();
    }

    public void resetWarnings() {
        warnedNoUrl = false;
    }

    public boolean send(Player player) {
        Optional<Target> t = target();
        if (t.isEmpty()) return false;
        byte[] hash = null;
        if (t.get().sha1() != null && t.get().sha1().length() == 40) {
            try {
                hash = HexFormat.of().parseHex(t.get().sha1());
            } catch (IllegalArgumentException ignored) {
            }
        }
        player.setResourcePack(t.get().url(), hash, Text.component(config.packPrompt), config.packRequired);
        return true;
    }
}
