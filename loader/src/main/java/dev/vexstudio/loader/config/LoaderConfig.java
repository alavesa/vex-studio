package dev.vexstudio.loader.config;

import org.bukkit.configuration.ConfigurationSection;

import java.util.List;

/** Typed view of config.yml. See docs/CONFIG.md. */
public final class LoaderConfig {
    public final boolean requireHash;
    public final boolean requireConfirm;
    public final String signingPublicKey;
    public final boolean requireSignature;
    public final List<String> allowedHosts;
    public final boolean allowPrivateHosts;
    public final boolean allowHttp;
    public final boolean commandBlocks;
    public final long maxBundleBytes;
    public final long maxUnpackedBytes;
    public final int downloadTimeoutSeconds;
    public final int keepBackups;
    public final int rateLimitSeconds;
    public final int confirmTimeoutSeconds;

    public final String packUrl;
    public final boolean packRequired;
    public final String packPrompt;
    public final boolean packServerEnabled;
    public final String packServerBind;
    public final int packServerPort;
    public final String packServerPublicUrl;

    public LoaderConfig(ConfigurationSection c) {
        requireHash = c.getBoolean("require-hash", true);
        requireConfirm = c.getBoolean("require-confirm", false);
        signingPublicKey = c.getString("signing-public-key", "").trim();
        requireSignature = c.getBoolean("require-signature", !signingPublicKey.isEmpty()) || !signingPublicKey.isEmpty();
        allowedHosts = c.getStringList("allowed-hosts");
        allowPrivateHosts = c.getBoolean("allow-private-hosts", false);
        allowHttp = c.getBoolean("allow-http", false);
        commandBlocks = c.getBoolean("command-blocks", false);
        maxBundleBytes = (long) Math.max(1, c.getInt("max-bundle-size-mb", 20)) * 1024 * 1024;
        maxUnpackedBytes = (long) Math.max(1, c.getInt("max-unpacked-size-mb", 64)) * 1024 * 1024;
        downloadTimeoutSeconds = Math.max(5, c.getInt("download-timeout-seconds", 30));
        keepBackups = Math.max(0, c.getInt("keep-backups", 5));
        rateLimitSeconds = Math.max(0, c.getInt("rate-limit-seconds", 10));
        confirmTimeoutSeconds = Math.max(10, c.getInt("confirm-timeout-seconds", 60));

        ConfigurationSection pack = c.getConfigurationSection("pack");
        packUrl = pack == null ? "" : pack.getString("url", "").trim();
        packRequired = pack != null && pack.getBoolean("required", false);
        packPrompt = pack == null ? "This server uses a custom resource pack" : pack.getString("prompt", "This server uses a custom resource pack");
        ConfigurationSection server = pack == null ? null : pack.getConfigurationSection("server");
        packServerEnabled = server != null && server.getBoolean("enabled", false);
        packServerBind = server == null ? "0.0.0.0" : server.getString("bind", "0.0.0.0");
        packServerPort = server == null ? 8765 : server.getInt("port", 8765);
        packServerPublicUrl = server == null ? "" : server.getString("public-url", "").trim();
    }
}
