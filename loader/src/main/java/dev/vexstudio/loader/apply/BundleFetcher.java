package dev.vexstudio.loader.apply;

import dev.vexstudio.loader.config.LoaderConfig;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.regex.Pattern;

/**
 * Obtains bundle bytes from a source string: {@code https://…}, {@code file:<name>.zip} (inbox) or
 * {@code chunks} (assembled from /vex chunk). Network work runs on the given executor, never the main thread.
 */
public final class BundleFetcher {
    private static final Pattern FILE_NAME = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._\\-]{0,120}\\.zip");
    private static final int MAX_REDIRECTS = 5;

    public static final class FetchException extends IOException {
        public FetchException(String message) {
            super(message);
        }
    }

    private final LoaderConfig config;
    private final UrlPolicy policy;
    private final Path inbox;
    private final ChunkAssembler chunks;
    private final ExecutorService executor;

    public BundleFetcher(LoaderConfig config, UrlPolicy policy, Path inbox, ChunkAssembler chunks, ExecutorService executor) {
        this.config = config;
        this.policy = policy;
        this.inbox = inbox;
        this.chunks = chunks;
        this.executor = executor;
    }

    public enum Kind { URL, FILE, CHUNKS }

    public static Kind kindOf(String source) {
        String s = source.trim().toLowerCase(Locale.ROOT);
        if (s.equals("chunks")) return Kind.CHUNKS;
        if (s.startsWith("file:")) return Kind.FILE;
        return Kind.URL;
    }

    public CompletableFuture<byte[]> fetch(String source, String senderKey) {
        return CompletableFuture.supplyAsync(() -> {
            try {
                return switch (kindOf(source)) {
                    case CHUNKS -> chunks.assemble(senderKey);
                    case FILE -> readInbox(source.substring("file:".length()).trim());
                    case URL -> download(source.trim());
                };
            } catch (IOException | RuntimeException | java.util.zip.DataFormatException e) {
                throw new java.util.concurrent.CompletionException(e);
            }
        }, executor);
    }

    private byte[] readInbox(String name) throws IOException {
        if (!FILE_NAME.matcher(name).matches() || name.contains("..")) {
            throw new FetchException("Invalid bundle file name \"" + name + "\". Use file:<name>.zip with a file placed in " + inbox);
        }
        Path p = inbox.resolve(name).normalize();
        if (!p.startsWith(inbox) || !Files.isRegularFile(p)) throw new FetchException("No such file in inbox: " + name + " (" + inbox + ")");
        long size = Files.size(p);
        if (size > config.maxBundleBytes) throw new FetchException("Bundle is " + (size / 1024 / 1024) + " MB; max-bundle-size-mb is " + (config.maxBundleBytes / 1024 / 1024));
        return Files.readAllBytes(p);
    }

    private byte[] download(String url) throws IOException {
        URI uri;
        try {
            uri = URI.create(url);
        } catch (IllegalArgumentException e) {
            throw new FetchException("Not a valid URL: " + url);
        }
        HttpClient client = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(Duration.ofSeconds(config.downloadTimeoutSeconds))
                .executor(executor)
                .build();
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            try {
                policy.check(uri);
            } catch (UrlPolicy.Rejected r) {
                throw new FetchException(r.getMessage());
            }
            HttpRequest req = HttpRequest.newBuilder(uri)
                    .timeout(Duration.ofSeconds(config.downloadTimeoutSeconds))
                    .header("User-Agent", "VexLoader/1 (+https://vexstudio.dev)")
                    .header("Accept", "application/zip, application/octet-stream, */*")
                    .GET().build();
            HttpResponse<InputStream> resp;
            try {
                resp = client.send(req, HttpResponse.BodyHandlers.ofInputStream());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new FetchException("Download interrupted");
            }
            int code = resp.statusCode();
            if (code / 100 == 3) {
                String loc = resp.headers().firstValue("Location").orElse(null);
                resp.body().close();
                if (loc == null) throw new FetchException("Redirect without Location from " + uri.getHost());
                URI next = uri.resolve(loc);
                try {
                    policy.check(next);
                } catch (UrlPolicy.Rejected r) {
                    throw new FetchException("Refusing redirect to " + next.getHost() + ": " + r.getMessage());
                }
                uri = next;
                continue;
            }
            if (code != 200) {
                resp.body().close();
                throw new FetchException("Server answered HTTP " + code + " for " + uri);
            }
            long declared = resp.headers().firstValueAsLong("Content-Length").orElse(-1);
            if (declared > config.maxBundleBytes) {
                resp.body().close();
                throw new FetchException("Bundle is " + (declared / 1024 / 1024) + " MB; max-bundle-size-mb is " + (config.maxBundleBytes / 1024 / 1024));
            }
            try (InputStream in = resp.body()) {
                ByteArrayOutputStream bos = new ByteArrayOutputStream(declared > 0 ? (int) declared : 65536);
                byte[] buf = new byte[16384];
                long n = 0;
                int r;
                while ((r = in.read(buf)) != -1) {
                    n += r;
                    if (n > config.maxBundleBytes) throw new FetchException("Download exceeded max-bundle-size-mb (" + (config.maxBundleBytes / 1024 / 1024) + " MB)");
                    bos.write(buf, 0, r);
                }
                return bos.toByteArray();
            }
        }
        throw new FetchException("Too many redirects");
    }
}
