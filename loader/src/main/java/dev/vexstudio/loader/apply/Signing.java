package dev.vexstudio.loader.apply;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;

/**
 * Ed25519 verification. Public keys are accepted as base64 of either the raw 32-byte key (what the browser's
 * WebCrypto {@code exportKey("raw")} gives) or the SPKI DER encoding.
 */
public final class Signing {
    private Signing() {}

    /** SPKI prefix for Ed25519 (RFC 8410). */
    private static final byte[] SPKI_PREFIX = {0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00};

    public static PublicKey parsePublicKey(String base64) throws GeneralSecurityException {
        byte[] bytes = decode(base64.trim());
        byte[] spki;
        if (bytes.length == 32) {
            spki = new byte[SPKI_PREFIX.length + 32];
            System.arraycopy(SPKI_PREFIX, 0, spki, 0, SPKI_PREFIX.length);
            System.arraycopy(bytes, 0, spki, SPKI_PREFIX.length, 32);
        } else {
            spki = bytes;
        }
        return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(spki));
    }

    public static boolean verify(String canonicalManifest, String publicKeyBase64, String signatureBase64) {
        try {
            PublicKey key = parsePublicKey(publicKeyBase64);
            Signature sig = Signature.getInstance("Ed25519");
            sig.initVerify(key);
            sig.update(canonicalManifest.getBytes(StandardCharsets.UTF_8));
            return sig.verify(decode(signatureBase64.trim()));
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            return false;
        }
    }

    /** Accepts standard and URL-safe base64, with or without padding. */
    public static byte[] decode(String s) {
        String t = s.replace('-', '+').replace('_', '/');
        int pad = (4 - t.length() % 4) % 4;
        if (pad != 4) t = t + "=".repeat(pad);
        return Base64.getDecoder().decode(t);
    }

    /** Normalizes a key string for equality comparison (raw 32-byte form, standard base64). */
    public static String normalizeKey(String base64) {
        try {
            byte[] bytes = decode(base64.trim());
            if (bytes.length == SPKI_PREFIX.length + 32) {
                byte[] raw = new byte[32];
                System.arraycopy(bytes, SPKI_PREFIX.length, raw, 0, 32);
                bytes = raw;
            }
            return Base64.getEncoder().encodeToString(bytes);
        } catch (IllegalArgumentException e) {
            return base64.trim();
        }
    }
}
