package dev.vexstudio.loader.text;

import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;

/** Text helpers: scripts use {@code &} colour codes everywhere. */
public final class Text {
    private static final LegacyComponentSerializer AMPERSAND = LegacyComponentSerializer.legacyAmpersand();
    private static final LegacyComponentSerializer SECTION = LegacyComponentSerializer.legacySection();

    private Text() {}

    public static Component component(String ampersandText) {
        return AMPERSAND.deserialize(ampersandText == null ? "" : ampersandText);
    }

    /** {@code &a} → {@code §a} (for APIs that still take legacy strings). */
    public static String legacy(String ampersandText) {
        return SECTION.serialize(component(ampersandText));
    }

    public static String plain(Component component) {
        return component == null ? "" : PlainTextComponentSerializer.plainText().serialize(component);
    }

    /** Removes {@code &x} and {@code §x} codes. */
    public static String strip(String text) {
        if (text == null) return "";
        return text.replaceAll("(?i)[&§][0-9a-fk-or]", "");
    }

    /** Component → ampersand string (used to hand chat messages to scripts). */
    public static String ampersand(Component component) {
        return component == null ? "" : AMPERSAND.serialize(component);
    }
}
