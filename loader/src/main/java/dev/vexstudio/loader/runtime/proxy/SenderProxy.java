package dev.vexstudio.loader.runtime.proxy;

import dev.vexstudio.loader.text.Text;
import org.bukkit.command.CommandSender;

/** Console / command-block sender. Players use {@link PlayerProxy}, which has the same members plus more. */
public final class SenderProxy extends ProxyBase {
    public SenderProxy(CommandSender sender) {
        constant("name", sender.getName());
        constant("isPlayer", false);
        fn("sendMessage", args -> {
            sender.sendMessage(Text.component(Conv.str(args, 0)));
            return null;
        });
        fn("hasPermission", args -> sender.hasPermission(Conv.str(args, 0)));
    }

    @Override
    public String toString() {
        return "sender";
    }
}
