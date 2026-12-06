/**
 * Resource pack generation for custom GUI backgrounds.
 *
 * Each menu with an image element in "background" mode gets a texture under
 * assets/vexstudio/textures/font/<menu>.png and a glyph in the font assets/vexstudio/font/gui.json.
 * The loader composes the inventory title as  §f<><glyph><>§r<title>  so the texture is
 * drawn behind the whole GUI and the real title is written on top.
 */
import JSZip from 'jszip';
import type { Project } from '../model/project';
import type { ProjectAsset } from '../model/gui';
import { BACKGROUND_FONT, backgroundGlyph, backgroundImages, safeMenuFileName } from './export';

export interface ResourcePackResult {
  zip: Uint8Array;
  sha1: string;
  /** Human-readable compatibility notes. */
  notes: string[];
  packFormat: number;
  /** Files inside the pack (for display). */
  entries: string[];
}

/** pack_format for a Minecraft version label like "1.21.4". */
export function packFormatFor(version: string): number {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version.trim());
  if (!m) return 46;
  const major = Number(m[1]), minor = Number(m[2]), patch = Number(m[3] ?? 0);
  if (major >= 26) return 97;
  if (minor >= 21) {
    if (patch >= 9) return 69;
    if (patch >= 6) return 63;
    if (patch >= 5) return 55;
    if (patch >= 4) return 46;
    if (patch >= 2) return 42;
    return 34;
  }
  if (minor === 20) return patch >= 5 ? 32 : patch >= 3 ? 22 : patch >= 2 ? 18 : 15;
  return 15;
}

/** Texture size the background glyph is drawn at (GUI pixels). 256 covers the widest chest GUI. */
export const TEXTURE_SIZE = 256;
export const GLYPH_ASCENT = 13;
export const SPACE_BACK_TO_EDGE = '';
export const SPACE_BACK_OVER_GLYPH = '';

export async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const buf = new Uint8Array(bytes).buffer as ArrayBuffer;
  const digest = await globalThis.crypto.subtle.digest('SHA-1', buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function dataUrlBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!m) return null;
  const mime = m[1] ?? 'application/octet-stream';
  if (m[2]) {
    const bin = atob(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  }
  return { mime, bytes: new TextEncoder().encode(decodeURIComponent(m[3])) };
}

/**
 * Turn an asset into a TEXTURE_SIZE×TEXTURE_SIZE PNG. In the browser any image type is drawn
 * onto a canvas; in Node (tests) PNG assets are passed through unchanged and other types are skipped.
 */
export async function assetToTexture(asset: ProjectAsset): Promise<Uint8Array | null> {
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Could not decode ${asset.name}`));
      img.src = asset.dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = TEXTURE_SIZE;
    canvas.height = TEXTURE_SIZE;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(img, 0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) return null;
    return new Uint8Array(await blob.arrayBuffer());
  }
  const d = dataUrlBytes(asset.dataUrl);
  if (!d || d.mime !== 'image/png') return null;
  return d.bytes;
}

/** Returns null when the project has no resource-pack content (no background images). */
export async function buildResourcePack(project: Project): Promise<ResourcePackResult | null> {
  const backgrounds = backgroundImages(project);
  if (backgrounds.length === 0) return null;

  const packFormat = packFormatFor(project.settings.minecraftVersion);
  const zip = new JSZip();
  const date = new Date(0);
  const notes: string[] = [];
  const entries: string[] = [];
  const add = (path: string, content: string | Uint8Array) => {
    zip.file(path, content, { date });
    entries.push(path);
  };

  const providers: unknown[] = [
    { type: 'space', advances: { [SPACE_BACK_TO_EDGE]: -8, [SPACE_BACK_OVER_GLYPH]: -(TEXTURE_SIZE - 8) } },
  ];
  for (const { menu, image, index } of backgrounds) {
    const asset = project.assets.find((a) => a.id === image.assetId);
    if (!asset) {
      notes.push(`Menu "${menu.name}": its background image is missing from the project assets and was skipped.`);
      continue;
    }
    const png = await assetToTexture(asset);
    if (!png) {
      notes.push(`Menu "${menu.name}": the background image could not be converted to PNG and was skipped.`);
      continue;
    }
    const file = `${safeMenuFileName(menu.name)}.png`;
    add(`assets/vexstudio/textures/font/${file}`, png);
    providers.push({ type: 'bitmap', file: `vexstudio:font/${file}`, ascent: GLYPH_ASCENT, height: TEXTURE_SIZE, chars: [backgroundGlyph(index)] });
  }
  add('assets/vexstudio/font/gui.json', JSON.stringify({ providers }, null, 2));
  add('pack.mcmeta', JSON.stringify({ pack: { pack_format: packFormat, description: `Vex Studio GUI backgrounds for ${project.meta.name}` } }, null, 2));

  notes.push(
    `pack_format ${packFormat} targets Minecraft ${project.settings.minecraftVersion}. Clients on other versions may show a "made for a different version" warning but usually still load it.`,
    `Backgrounds use a custom font (${BACKGROUND_FONT}). The loader prefixes the inventory title with the glyph; vanilla clients without the pack see a blank square and the normal grey inventory.`,
    'Custom fonts render in the title line only, so the texture is anchored to the top-left of the inventory window. Design your background image to match the chest layout (176×166 px for 3 rows, 222 px tall for 6 rows) inside a 256×256 canvas.',
    'Bedrock/Geyser players and clients that reject server packs will not see backgrounds; slot items still work.',
  );

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  return { zip: bytes, sha1: await sha1Hex(bytes), notes, packFormat, entries: entries.sort() };
}
