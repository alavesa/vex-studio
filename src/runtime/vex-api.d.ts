/**
 * Runtime API exposed to generated scripts by the Vex loader plugin (GraalJS).
 * This file documents the contract the compiler targets. Phase 3 implements it in Java.
 * Scripts never touch Java objects directly: every value is a thin, allow-listed wrapper.
 */

export type McId = string; // Bukkit enum form, e.g. "DIAMOND_SWORD", "ZOMBIE", "ENTITY_PLAYER_LEVELUP"

export interface VexLocation {
  readonly x: number; readonly y: number; readonly z: number; readonly world: string;
  add(dx: number, dy: number, dz: number): VexLocation;
  distance(other: VexLocation): number;
}

export interface VexItem {
  readonly type: McId; readonly amount: number; readonly name: string | null;
}

export interface VexBlock {
  readonly type: McId; readonly location: VexLocation;
  breakNaturally(): void;
}

export interface VexEntity {
  readonly type: McId; readonly location: VexLocation; readonly name: string | null;
  setName(name: string): void; remove(): void; damage(hearts: number): void; teleport(loc: VexLocation): void;
}

export interface VexSender {
  readonly name: string; readonly isPlayer: boolean;
  sendMessage(text: string): void; hasPermission(perm: string): boolean;
}

export interface VexPlayer extends VexSender, VexEntity {
  readonly world: string; readonly health: number; readonly maxHealth: number; readonly food: number; readonly level: number;
  readonly gameMode: string; readonly isOp: boolean;
  readonly isSneaking: boolean; readonly isSprinting: boolean; readonly isFlying: boolean; readonly isOnGround: boolean; readonly isInWater: boolean;
  readonly mainHand: VexItem; readonly offHand: VexItem; readonly helmet: VexItem; readonly chestplate: VexItem; readonly leggings: VexItem; readonly boots: VexItem;
  sendActionBar(text: string): void; sendTitle(title: string, subtitle: string): void;
  give(item: VexItem): void; hasItem(type: McId, amount: number): boolean; removeItem(type: McId, amount: number): void; clearInventory(): void;
  playSound(sound: McId, volume: number, pitch: number): void;
  addEffect(effect: McId, seconds: number, level: number): void; clearEffects(): void;
  setHealth(n: number): void; setFood(n: number): void; setLevel(n: number): void; setGameMode(mode: string): void;
  kick(reason: string): void; runCommand(command: string): void;
}

export interface VexWorld {
  readonly name: string; readonly time: number;
  setTime(ticks: number): void; setWeather(weather: 'CLEAR' | 'RAIN' | 'THUNDER'): void;
}

export interface VexEvent {
  cancel(): void;
  // Per-event context (only the relevant ones are defined):
  player?: VexPlayer; block?: VexBlock; message?: string; entity?: VexEntity; killer?: VexPlayer | null;
  sender?: VexSender; args?: string[];
  menu?: string; slot?: number; item?: VexItem | null; clickType?: string;
}

export type EventName =
  | 'playerJoin' | 'playerQuit' | 'blockBreak' | 'blockPlace' | 'blockInteract' | 'playerChat'
  | 'playerDeath' | 'entityDeath' | 'serverStart';

export interface VexApi {
  on(event: EventName, handler: (event: VexEvent) => Promise<void> | void): void;
  command(name: string, handler: (event: VexEvent) => Promise<void> | void): void;
  every(ticks: number, handler: () => Promise<void> | void): void;
  later(seconds: number, handler: () => Promise<void> | void): void;
  wait(seconds: number): Promise<void>;
  waitTicks(ticks: number): Promise<void>;
  attempt(body: () => Promise<void>, onError: (error: string) => Promise<void>): Promise<void>;

  log(text: string): void; broadcast(text: string): void; runCommand(command: string): void;
  stripColors(text: string): string;

  player(name: string): VexPlayer | null; onlinePlayers(): VexPlayer[]; isOnline(p: VexPlayer | null): boolean;
  playerHead(p: VexPlayer): VexItem;

  loc(world: string, x: number, y: number, z: number): VexLocation;
  world(name: string): VexWorld;
  setBlock(loc: VexLocation, type: McId): void; blockAt(loc: VexLocation): VexBlock;
  fill(a: VexLocation, b: VexLocation, type: McId): void;
  strikeLightning(loc: VexLocation, effectOnly: boolean): void;
  explode(loc: VexLocation, power: number, breakBlocks: boolean): void;
  particles(type: McId, loc: VexLocation, count: number): void;
  spawn(type: McId, loc: VexLocation): VexEntity; entitiesNear(loc: VexLocation, radius: number): VexEntity[];
  dropItem(loc: VexLocation, item: VexItem): void;

  item(type: McId, amount: number): VexItem;
  itemWith(item: VexItem, props: { name?: string; lore?: string | string[]; glow?: boolean; customModelData?: number }): VexItem;
  id(value: unknown): McId; // normalizes "minecraft:diamond_sword" → "DIAMOND_SWORD" at runtime

  gui: {
    open(menu: string, player: VexPlayer): void; close(player: VexPlayer): void;
    setSlot(menu: string, slot: number, item: VexItem): void; setSlotFor(player: VexPlayer, slot: number, item: VexItem): void;
    setTitleFor(player: VexPlayer, title: string): void; isOpen(player: VexPlayer, menu: string): boolean;
    onClick(menu: string, handler: (event: VexEvent) => Promise<void> | void): void;
    onClose(menu: string, handler: (event: VexEvent) => Promise<void> | void): void;
  };

  // Pure helpers
  randomInt(from: number, to: number): number; toNumber(x: unknown): number; pick<T>(cond: unknown, a: T, b: T): T;
  trig(op: 'SIN' | 'COS' | 'TAN' | 'ASIN' | 'ACOS' | 'ATAN', degrees: number): number;
  numberIs(prop: string, n: number, divisor?: number): boolean;
  titleCase(s: string): string; substring(s: string, from: number, to: number): string;
  lists: {
    repeat<T>(item: T, n: number): T[]; random<T>(list: T[]): T; removeValue<T>(list: T[], value: T): void;
    getIndex<T>(list: T[], mode: 'GET' | 'GET_REMOVE' | 'REMOVE', where: 'FROM_START' | 'FROM_END' | 'FIRST' | 'LAST' | 'RANDOM', at: number | null): T;
    setIndex<T>(list: T[], mode: 'SET' | 'INSERT', where: 'FROM_START' | 'FROM_END' | 'FIRST' | 'LAST' | 'RANDOM', at: number | null, value: T): void;
    sort<T>(list: T[], type: 'NUMERIC' | 'TEXT' | 'IGNORE_CASE', direction: 1 | -1): T[];
  };
}

declare global {
  const vex: VexApi;
}
