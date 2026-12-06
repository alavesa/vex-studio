/**
 * Browser-side image helpers: file → ProjectAsset, asset → RGBA → quantized slot cells.
 */
import type { ProjectAsset, ImageElement } from '../model/gui';
import { quantizeImage } from './quantize';

export async function fileToAsset(file: File): Promise<ProjectAsset> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  const { width, height } = await imageSize(dataUrl);
  return { id: `asset_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: file.name, mime: file.type || 'image/png', dataUrl, width, height };
}

export function imageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 });
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = dataUrl;
  });
}

const rgbaCache = new Map<string, { data: Uint8ClampedArray; w: number; h: number }>();

export async function assetRgba(asset: ProjectAsset): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
  const cached = rgbaCache.get(asset.id);
  if (cached) return cached;
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = asset.dataUrl;
  });
  // Cap the decode size; the quantizer box-filters anyway.
  const max = 512;
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const out = { data: ctx.getImageData(0, 0, w, h).data, w, h };
  rgbaCache.set(asset.id, out);
  return out;
}

export async function quantizeElement(el: ImageElement, asset: ProjectAsset): Promise<(string | null)[]> {
  const { data, w, h } = await assetRgba(asset);
  const r = quantizeImage(data, w, h, { w: Math.max(1, Math.round(el.w)), h: Math.max(1, Math.round(el.h)), contrast: el.contrast, dither: el.dither, family: el.family });
  return r.cells;
}
