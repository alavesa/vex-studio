package dev.vexstudio.loader.runtime.proxy;

import org.bukkit.block.Block;

public final class BlockProxy extends ProxyBase {
    public BlockProxy(Block block) {
        prop("type", () -> block.getType().name());
        prop("location", () -> new LocationProxy(block.getLocation()));
        fn("breakNaturally", args -> block.breakNaturally());
    }

    @Override
    public String toString() {
        return "block";
    }
}
