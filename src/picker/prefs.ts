/**
 * Recents and favourites per kind. Pure list logic + a localStorage persistence layer that
 * never throws (private mode, blocked storage…).
 */
import type { McKind } from './data';

export const MAX_RECENTS = 12;

export function addRecent(list: string[], id: string, max = MAX_RECENTS): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}

export function toggleFavorite(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

const key = (what: 'recents' | 'favorites', kind: McKind) => `vex-studio:picker:${what}:${kind}`;

export function readList(what: 'recents' | 'favorites', kind: McKind): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(key(what, kind));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function writeList(what: 'recents' | 'favorites', kind: McKind, list: string[]): void {
  try {
    globalThis.localStorage?.setItem(key(what, kind), JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
