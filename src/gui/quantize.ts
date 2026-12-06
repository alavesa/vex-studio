/**
 * Image → slot pixel art with a Minecraft palette.
 * Pure: takes RGBA bytes, returns one material (or null = transparent) per target cell.
 */
import type { ColorFamily } from '../model/gui';
import { hexToRgb, materialFor, nearestDye, type RGB } from './palette';

export interface QuantizeOptions {
  w: number;
  h: number;
  /** -1..1 */
  contrast: number;
  /** 0..1 Floyd–Steinberg error diffusion strength */
  dither: number;
  family: ColorFamily;
  /** alpha threshold 0..255 below which a cell is empty */
  alphaThreshold?: number;
}

export interface QuantizeResult {
  cells: (string | null)[];
  /** snapped hex per cell (for preview) */
  colors: (string | null)[];
}

/** Box-filter downsample to w×h (alpha-weighted average). */
export function downsample(rgba: Uint8ClampedArray | Uint8Array, srcW: number, srcH: number, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const y0 = Math.floor((j * srcH) / h), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * srcH) / h));
    for (let i = 0; i < w; i++) {
      const x0 = Math.floor((i * srcW) / w), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * srcW) / w));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = y0; y < y1 && y < srcH; y++) {
        for (let x = x0; x < x1 && x < srcW; x++) {
          const p = (y * srcW + x) * 4;
          const alpha = rgba[p + 3] / 255;
          r += rgba[p] * alpha; g += rgba[p + 1] * alpha; b += rgba[p + 2] * alpha; a += alpha; n++;
        }
      }
      const o = (j * w + i) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = n ? (a / n) * 255 : 0;
    }
  }
  return out;
}

export function applyContrast(v: number, contrast: number): number {
  const f = contrast >= 0 ? 1 + contrast * 2 : 1 + contrast;
  return Math.max(0, Math.min(255, (v - 128) * f + 128));
}

export function quantizeImage(rgba: Uint8ClampedArray | Uint8Array, srcW: number, srcH: number, opts: QuantizeOptions): QuantizeResult {
  const { w, h, family } = opts;
  const threshold = opts.alphaThreshold ?? 128;
  const small = downsample(rgba, srcW, srcH, w, h);
  const cells: (string | null)[] = new Array(w * h).fill(null);
  const colors: (string | null)[] = new Array(w * h).fill(null);
  // Working buffer for error diffusion.
  const buf = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    buf[i * 3] = applyContrast(small[i * 4], opts.contrast);
    buf[i * 3 + 1] = applyContrast(small[i * 4 + 1], opts.contrast);
    buf[i * 3 + 2] = applyContrast(small[i * 4 + 2], opts.contrast);
  }
  const d = Math.max(0, Math.min(1, opts.dither));
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (small[k * 4 + 3] < threshold) continue;
      const rgb: RGB = { r: buf[k * 3], g: buf[k * 3 + 1], b: buf[k * 3 + 2] };
      const snap = nearestDye(rgb, family);
      cells[k] = materialFor(snap.dye, family);
      colors[k] = snap.hex;
      if (d > 0) {
        const s = hexToRgb(snap.hex);
        const er = (rgb.r - s.r) * d, eg = (rgb.g - s.g) * d, eb = (rgb.b - s.b) * d;
        const spread = (x: number, y: number, f: number) => {
          if (x < 0 || x >= w || y >= h) return;
          const q = (y * w + x) * 3;
          buf[q] += er * f; buf[q + 1] += eg * f; buf[q + 2] += eb * f;
        };
        spread(i + 1, j, 7 / 16);
        spread(i - 1, j + 1, 3 / 16);
        spread(i, j + 1, 5 / 16);
        spread(i + 1, j + 1, 1 / 16);
      }
    }
  }
  return { cells, colors };
}
