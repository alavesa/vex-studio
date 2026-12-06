package dev.vexstudio.loader;

import dev.vexstudio.loader.gui.MenuJson;
import dev.vexstudio.loader.gui.MenuTemplate;
import org.bukkit.event.inventory.ClickType;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockbukkit.mockbukkit.MockBukkit;
import org.mockbukkit.mockbukkit.ServerMock;
import org.mockbukkit.mockbukkit.entity.PlayerMock;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** MockBukkit tests: plugin boot, script runtime, command registration, /vex permissions, menus. */
class PluginMockTest {
    ServerMock server;
    VexLoaderPlugin plugin;

    @BeforeEach
    void setUp() {
        server = MockBukkit.mock();
        plugin = MockBukkit.load(VexLoaderPlugin.class);
    }

    @AfterEach
    void tearDown() {
        MockBukkit.unmock();
    }

    private void installScript(String code) throws Exception {
        Path scripts = plugin.store().scriptsDir();
        Files.createDirectories(scripts);
        Files.writeString(scripts.resolve("main.js"), code, StandardCharsets.UTF_8);
        plugin.reloadRuntime();
    }

    @Test
    void loadsScriptsAndRunsCommandsAndEvents() throws Exception {
        installScript("""
                let joins = 0;
                vex.on("serverStart", async () => { vex.log("started " + vex.titleCase("hello world")); });
                vex.on("playerJoin", async (event) => {
                  const player = event.player;
                  joins = Number(joins) + 1;
                  player.sendMessage("&aWelcome " + player.name + " #" + joins);
                });
                vex.command("ping", async (event) => {
                  const sender = event.sender;
                  sender.sendMessage("pong " + event.args.length + " " + vex.lists.getIndex([10, 20, 30], "GET", "FROM_END", 1));
                });
                """);
        assertNotNull(plugin.runtime());
        assertEquals(java.util.List.of("main.js"), plugin.runtime().loadedScripts());
        assertTrue(plugin.runtime().commandNames().contains("ping"));

        PlayerMock steve = server.addPlayer("Steve");
        server.getScheduler().performTicks(2);
        assertEquals("§aWelcome Steve #1", steve.nextMessage());

        server.executeConsole("ping", "a", "b").assertSucceeded();
        server.getScheduler().performTicks(1);
        assertEquals("pong 2 30", server.getConsoleSender().nextMessage());

        assertEquals("1", plugin.runtime().variable("joins"));
        assertEquals(0, plugin.runtime().errorCount());
    }

    @Test
    void waitResumesOnTheSchedulerWithoutBlocking() throws Exception {
        installScript("""
                vex.command("slow", async (event) => {
                  event.sender.sendMessage("one");
                  await vex.waitTicks(5);
                  event.sender.sendMessage("two");
                });
                """);
        server.executeConsole("slow").assertSucceeded();
        assertEquals("one", server.getConsoleSender().nextMessage());
        server.getScheduler().performTicks(3);
        assertEquals(null, server.getConsoleSender().nextMessage());
        server.getScheduler().performTicks(3);
        assertEquals("two", server.getConsoleSender().nextMessage());
    }

    @Test
    void scriptErrorsAreReportedNotFatal() throws Exception {
        installScript("""
                vex.command("boom", async () => { throw new Error("kaboom"); });
                vex.command("ok", async (e) => { e.sender.sendMessage("fine"); });
                """);
        server.executeConsole("boom").assertSucceeded();
        server.getScheduler().performTicks(1);
        assertTrue(plugin.runtime().errorCount() >= 1);
        server.executeConsole("ok").assertSucceeded();
        assertEquals("fine", server.getConsoleSender().nextMessage());
    }

    @Test
    void sandboxHasNoHostAccess() throws Exception {
        installScript("""
                vex.command("probe", async (e) => {
                  let hostClass = "blocked";
                  try { hostClass = String(Java.type("java.lang.System")); } catch (err) { hostClass = "blocked"; }
                  let load = "blocked";
                  try { load("/etc/passwd"); load = "loaded"; } catch (err) { load = "blocked"; }
                  e.sender.sendMessage(String(typeof java) + "," + String(typeof Polyglot) + "," + hostClass + "," + load);
                });
                """);
        server.executeConsole("probe").assertSucceeded();
        assertEquals("undefined,undefined,blocked,blocked", server.getConsoleSender().nextMessage());
    }

    @Test
    void reloadTearsDownOldCommands() throws Exception {
        installScript("vex.command(\"first\", async (e) => e.sender.sendMessage(\"1\"));");
        assertTrue(plugin.runtime().commandNames().contains("first"));
        installScript("vex.command(\"second\", async (e) => e.sender.sendMessage(\"2\"));");
        assertFalse(plugin.runtime().commandNames().contains("first"));
        assertTrue(plugin.runtime().commandNames().contains("second"));
        server.executeConsole("second").assertSucceeded();
        assertEquals("2", server.getConsoleSender().nextMessage());
    }

    @Test
    void vexCommandRequiresPermission() {
        PlayerMock player = server.addPlayer("Alex");
        player.setOp(false);
        server.execute("vex", player, "status").assertSucceeded();
        String first = player.nextMessage();
        // Either Bukkit's own permission gate (plugin.yml) or our check answers; both mention permission.
        assertTrue(first != null && first.toLowerCase().contains("permission"), first);

        player.setOp(true);
        server.execute("vex", player, "status").assertSucceeded();
        boolean sawVersion = false;
        for (String m = player.nextMessage(); m != null; m = player.nextMessage()) if (m.contains("Version:")) sawVersion = true;
        assertTrue(sawVersion);
    }

    @Test
    void menusLoadFromJsonAndResolveActions() throws Exception {
        Path gui = plugin.store().guiDir();
        Files.createDirectories(gui);
        Files.writeString(gui.resolve("Shop.json"), """
                {"format":1,"name":"Shop","type":"chest","rows":3,"title":"&8Shop",
                 "slots":{
                   "13":{"item":{"material":"DIAMOND_SWORD","amount":1,"name":"&bSword","lore":["&7Sharp"],"glow":true},
                         "behavior":{"locked":true,"left":{"type":"event"},"right":{"type":"command","command":"say hi {player}","asConsole":true},
                                     "shiftLeft":{"type":"open","menu":"Other"},"shiftRight":{"type":"close"}}},
                   "26":{"item":{"material":"BARRIER","amount":1,"name":"&cClose"},"behavior":{"locked":true,"left":{"type":"close"},"right":{"type":"close"},"shiftLeft":{"type":"close"},"shiftRight":{"type":"close"}},"role":"close"}
                 }}
                """);
        installScript("""
                vex.gui.onClick("Shop", async (event) => { event.player.sendMessage("clicked " + event.slot + " " + event.clickType); });
                vex.command("shop", async (e) => vex.gui.open("Shop", e.player));
                """);
        MenuTemplate t = plugin.menus().templates().get("Shop");
        assertNotNull(t);
        assertEquals(27, t.size());
        MenuTemplate.Slot slot = t.slots.get(13);
        assertEquals("event", slot.behavior.forClick(ClickType.LEFT).type);
        assertEquals("command", slot.behavior.forClick(ClickType.RIGHT).type);
        assertEquals("open", slot.behavior.forClick(ClickType.SHIFT_LEFT).type);
        assertEquals("Other", slot.behavior.forClick(ClickType.SHIFT_LEFT).menu);
        assertEquals("close", t.slots.get(26).role);

        PlayerMock p = server.addPlayer("Steve");
        server.execute("shop", p).assertSucceeded();
        assertTrue(plugin.menus().isOpen(p, "Shop"));
        assertEquals(1, plugin.menus().openCount());
        var inv = p.getOpenInventory().getTopInventory();
        assertEquals(org.bukkit.Material.DIAMOND_SWORD, inv.getItem(13).getType());
        assertTrue(inv.getItem(13).getItemMeta().hasLore());

        p.simulateInventoryClick(p.getOpenInventory(), ClickType.LEFT, 13);
        server.getScheduler().performTicks(1);
        assertEquals("clicked 13 LEFT", p.nextMessage());
        assertEquals(org.bukkit.Material.DIAMOND_SWORD, inv.getItem(13).getType(), "locked slot keeps its item");

        plugin.menus().close(p);
        assertFalse(plugin.menus().isOpen(p, "Shop"));
    }

    @Test
    void menuJsonIsLenient() {
        MenuTemplate t = MenuJson.parse("{\"name\":\"X\",\"type\":\"hopper\",\"slots\":{\"99\":{\"item\":{\"material\":\"STONE\"}},\"2\":{\"item\":{\"material\":\"STONE\"}}}}");
        assertEquals(5, t.size());
        assertEquals(1, t.slots.size());
        assertTrue(t.slots.containsKey(2));
    }
}
