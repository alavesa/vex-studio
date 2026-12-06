package dev.vexstudio.loader.gui;

import dev.vexstudio.loader.runtime.Items;

import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/** Parsed {@code gui/<name>.json} (ExportedMenu in the editor). */
public final class MenuTemplate {
    public enum Type { CHEST, HOPPER, DISPENSER, DROPPER, ANVIL }

    /** One click action. */
    public static final class Action {
        public String type = "event"; // none | event | command | close | open | page | toggle
        public String command;
        public boolean asConsole;
        public String menu;
        public String direction; // next | prev

        public static Action of(String type) {
            Action a = new Action();
            a.type = type;
            return a;
        }
    }

    public static final class Behavior {
        public boolean locked = true;
        public Action left = Action.of("event");
        public Action right = Action.of("event");
        public Action shiftLeft = Action.of("event");
        public Action shiftRight = Action.of("event");

        public Action forClick(org.bukkit.event.inventory.ClickType click) {
            return switch (click) {
                case RIGHT -> right;
                case SHIFT_LEFT -> shiftLeft;
                case SHIFT_RIGHT -> shiftRight;
                default -> left;
            };
        }
    }

    public static final class Slot {
        public Items.Def item;
        public Items.Def altItem;
        public Behavior behavior = new Behavior();
        public String role;
    }

    public final String name;
    public final Type type;
    public final int rows;
    public final String title;
    public final int pages;
    public final Map<Integer, Slot> slots = new LinkedHashMap<>();

    public MenuTemplate(String name, Type type, int rows, String title, int pages) {
        this.name = name;
        this.type = type;
        this.rows = type == Type.CHEST ? Math.max(1, Math.min(6, rows)) : rows;
        this.title = title == null ? name : title;
        this.pages = Math.max(1, pages);
    }

    public int size() {
        return switch (type) {
            case CHEST -> rows * 9;
            case HOPPER -> 5;
            case DISPENSER, DROPPER -> 9;
            case ANVIL -> 3;
        };
    }

    public static Type parseType(String s) {
        if (s == null) return Type.CHEST;
        try {
            return Type.valueOf(s.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            return Type.CHEST;
        }
    }
}
