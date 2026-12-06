package dev.vexstudio.loader.pack;

import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.ExecutorService;
import java.util.function.Supplier;
import java.util.logging.Logger;

/**
 * Minimal HTTP server that serves the current resource pack at {@code /pack.zip}. Clients fetch packs directly,
 * so the port must be reachable from players' machines: hosts that do not open ports must use an external
 * pack URL instead (config {@code pack.url}).
 */
public final class PackServer {
    private final String bind;
    private final int port;
    private final String publicUrl;
    private final Supplier<Path> packFile;
    private final Logger log;
    private HttpServer server;

    public PackServer(String bind, int port, String publicUrl, Supplier<Path> packFile, Logger log) {
        this.bind = bind;
        this.port = port;
        this.publicUrl = publicUrl;
        this.packFile = packFile;
        this.log = log;
    }

    public void start(ExecutorService executor) throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getByName(bind), port), 16);
        server.createContext("/", ex -> {
            try (ex) {
                String path = ex.getRequestURI().getPath();
                Path file = packFile.get();
                if (!"GET".equals(ex.getRequestMethod()) && !"HEAD".equals(ex.getRequestMethod())) {
                    ex.sendResponseHeaders(405, -1);
                    return;
                }
                if (!path.endsWith(".zip") || file == null || !Files.isRegularFile(file)) {
                    ex.sendResponseHeaders(404, -1);
                    return;
                }
                byte[] data = Files.readAllBytes(file);
                ex.getResponseHeaders().set("Content-Type", "application/zip");
                ex.getResponseHeaders().set("Cache-Control", "no-cache");
                if ("HEAD".equals(ex.getRequestMethod())) {
                    ex.sendResponseHeaders(200, -1);
                    return;
                }
                ex.sendResponseHeaders(200, data.length);
                try (OutputStream out = ex.getResponseBody()) {
                    out.write(data);
                }
            }
        });
        server.setExecutor(executor);
        server.start();
        log.info("Resource pack server listening on " + bind + ":" + port + " → " + url(""));
    }

    public void stop() {
        if (server != null) {
            server.stop(0);
            server = null;
        }
    }

    public boolean running() {
        return server != null;
    }

    /** URL players will download from. */
    public String url(String sha1) {
        String base;
        if (publicUrl != null && !publicUrl.isBlank()) {
            base = publicUrl.replaceAll("/+$", "");
        } else {
            String host = bind;
            if (host.equals("0.0.0.0") || host.equals("::") || host.isEmpty()) {
                try {
                    host = InetAddress.getLocalHost().getHostAddress();
                } catch (IOException e) {
                    host = "127.0.0.1";
                }
            }
            base = "http://" + host + ":" + port;
        }
        return base + "/pack.zip" + (sha1 == null || sha1.isEmpty() ? "" : "?v=" + sha1.substring(0, Math.min(12, sha1.length())));
    }
}
