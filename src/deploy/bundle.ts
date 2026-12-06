/**
 * Bundle builder: project → files → hashes → manifest (full or delta) → deterministic zip.
 * Used by both the Deploy panel (update bundles) and the jar export (so hashes agree).
 */
import JSZip from 'jszip';
import type { Project } from '../model/project';
import type { CompileResult } from '../compiler/compile';
import {
  type BundleManifest, type ManifestFile, type DeployRecord, canonicalJson, MANIFEST_PATH, PACK_PATH, SCRIPTS_DIR, GUI_DIR, ALLOWED_BUNDLE_PATTERNS,
} from '../model/bundle';
import { pluginSafeName } from '../model/project';
import { exportMenus } from '../gui/export';
import { buildResourcePack, type ResourcePackResult } from '../gui/resourcePack';
import { sha256Hex, sha1Hex, toBytes, base64Encode, base64Decode } from './hash';

export type FileMap = Record<string, Uint8Array | string>;

/** Fixed timestamp so identical inputs produce byte-identical zips. */
export const FIXED_ZIP_DATE = new Date('2000-01-01T00:00:00Z');

export interface ProjectFiles {
  files: FileMap;
  pack: ResourcePackResult | null;
  warnings: string[];
}

/** Collect the deployable files of a project: scripts, GUI JSON and the resource pack. */
export async function buildProjectFiles(project: Project, compiled: CompileResult): Promise<ProjectFiles> {
  const files: FileMap = {};
  const warnings: string[] = [];
  for (const [path, text] of Object.entries(compiled.files)) {
    if (path.startsWith(SCRIPTS_DIR)) files[path] = text;
  }
  const menus = exportMenus(project);
  Object.assign(files, menus.files);
  warnings.push(...menus.warnings);
  let pack: ResourcePackResult | null = null;
  try {
    pack = await buildResourcePack(project);
  } catch (e) {
    warnings.push(`Resource pack could not be built: ${(e as Error).message}`);
  }
  if (pack) {
    files[PACK_PATH] = pack.zip;
    warnings.push(...pack.notes);
  }
  for (const path of Object.keys(files)) {
    if (!ALLOWED_BUNDLE_PATTERNS.some((re) => re.test(path))) {
      warnings.push(`Skipping "${path}": not an allowed bundle path`);
      delete files[path];
    }
  }
  void GUI_DIR;
  return { files, pack, warnings };
}

export async function hashFiles(files: FileMap): Promise<Record<string, ManifestFile>> {
  const out: Record<string, ManifestFile> = {};
  for (const path of Object.keys(files).sort()) {
    const bytes = toBytes(files[path]);
    out[path] = { sha256: await sha256Hex(bytes), size: bytes.length };
  }
  return out;
}

export interface DeltaResult {
  added: string[];
  changed: string[];
  removed: string[];
  unchanged: string[];
}

/** Compare current hashes with a previous deployment's hashes. */
export function computeDelta(current: Record<string, string>, base: Record<string, string>): DeltaResult {
  const added: string[] = [], changed: string[] = [], removed: string[] = [], unchanged: string[] = [];
  for (const path of Object.keys(current).sort()) {
    if (!(path in base)) added.push(path);
    else if (base[path] !== current[path]) changed.push(path);
    else unchanged.push(path);
  }
  for (const path of Object.keys(base).sort()) if (!(path in current)) removed.push(path);
  return { added, changed, removed, unchanged };
}

export function pluginCommandNames(project: Project, compiled: CompileResult | null): string[] {
  const names = new Set<string>();
  for (const c of compiled?.commands ?? []) names.add(c);
  for (const c of project.meta.commands) if (c.name.trim()) names.add(c.name.trim().toLowerCase());
  names.add('vex');
  return [...names].sort();
}

export function pluginPermissions(project: Project): { name: string; default: string }[] {
  const out = project.meta.permissions.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), default: p.default }));
  if (!out.some((p) => p.name === 'vex.admin')) out.push({ name: 'vex.admin', default: 'op' });
  return out;
}

export interface ManifestOptions {
  project: Project;
  compiled: CompileResult | null;
  hashes: Record<string, ManifestFile>;
  version: number;
  pack?: { sha1: string; url?: string } | null;
  /** When set, build a delta manifest against this record. */
  deltaBase?: DeployRecord | null;
  createdAt?: string;
}

export function buildManifest(opts: ManifestOptions): { manifest: BundleManifest; includedPaths: string[]; delta: DeltaResult | null } {
  const { project, compiled, hashes, version } = opts;
  const currentHashes: Record<string, string> = Object.fromEntries(Object.entries(hashes).map(([p, f]) => [p, f.sha256]));
  let delta: DeltaResult | null = null;
  let includedPaths = Object.keys(hashes).sort();
  if (opts.deltaBase) {
    delta = computeDelta(currentHashes, opts.deltaBase.fileHashes);
    includedPaths = [...delta.added, ...delta.changed].sort();
  }
  const files: Record<string, ManifestFile> = {};
  for (const p of includedPaths) files[p] = hashes[p];
  const manifest: BundleManifest = {
    format: 1,
    projectId: project.id,
    projectName: project.meta.name,
    version,
    createdAt: opts.createdAt ?? new Date().toISOString(),
    minecraftVersion: project.settings.minecraftVersion,
    apiVersion: project.meta.apiVersion,
    plugin: {
      name: pluginSafeName(project.meta.name),
      version: project.meta.version,
      commands: pluginCommandNames(project, compiled),
      permissions: pluginPermissions(project),
    },
    files,
  };
  if (opts.pack) {
    manifest.pack = { path: PACK_PATH, sha1: opts.pack.sha1, ...(opts.pack.url ? { url: opts.pack.url } : {}) };
  }
  if (delta && opts.deltaBase) {
    manifest.delta = { baseVersion: opts.deltaBase.version, removed: delta.removed };
  }
  return { manifest, includedPaths, delta };
}

/* ---------------- signing ---------------- */

function manifestWithoutSignature(m: BundleManifest): BundleManifest {
  const copy = { ...m };
  delete copy.signature;
  return copy;
}

/** Bytes that are signed: canonical JSON of the manifest without its signature field. */
export function signingPayload(manifest: BundleManifest): Uint8Array {
  return new TextEncoder().encode(canonicalJson(manifestWithoutSignature(manifest)));
}

export async function signManifest(manifest: BundleManifest, privateKey: CryptoKey, publicKeyBase64: string): Promise<BundleManifest> {
  const payload = signingPayload(manifest);
  const sig = await globalThis.crypto.subtle.sign({ name: 'Ed25519' }, privateKey, payload as unknown as ArrayBuffer);
  return { ...manifestWithoutSignature(manifest), signature: { alg: 'ed25519', publicKey: publicKeyBase64, value: base64Encode(new Uint8Array(sig)) } };
}

export async function verifyManifest(manifest: BundleManifest, publicKeyBase64?: string): Promise<boolean> {
  if (!manifest.signature) return false;
  const pub = publicKeyBase64 ?? manifest.signature.publicKey;
  if (publicKeyBase64 && manifest.signature.publicKey !== publicKeyBase64) return false;
  const key = await globalThis.crypto.subtle.importKey('raw', base64Decode(pub) as unknown as ArrayBuffer, { name: 'Ed25519' }, true, ['verify']);
  return globalThis.crypto.subtle.verify({ name: 'Ed25519' }, key, base64Decode(manifest.signature.value) as unknown as ArrayBuffer, signingPayload(manifest) as unknown as ArrayBuffer);
}

/* ---------------- zip ---------------- */

export interface BuiltBundle {
  bytes: Uint8Array;
  sha256: string;
  size: number;
  manifest: BundleManifest;
  entries: string[];
}

/** Deterministic zip of the given files + manifest. Only `includedPaths` (default: all) are written. */
export async function buildBundleZip(files: FileMap, manifest: BundleManifest, includedPaths?: string[]): Promise<BuiltBundle> {
  const zip = new JSZip();
  const paths = (includedPaths ?? Object.keys(files)).slice().sort();
  const entries: string[] = [];
  zip.file(MANIFEST_PATH, JSON.stringify(manifest, null, 2), { date: FIXED_ZIP_DATE, createFolders: false });
  entries.push(MANIFEST_PATH);
  for (const p of paths) {
    if (!(p in files)) throw new Error(`Bundle is missing file ${p}`);
    zip.file(p, toBytes(files[p]), { date: FIXED_ZIP_DATE, binary: true, createFolders: false });
    entries.push(p);
  }
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 9 }, platform: 'UNIX' });
  return { bytes, sha256: await sha256Hex(bytes), size: bytes.length, manifest, entries };
}

/* ---------------- block fingerprints (for the change summary) ---------------- */

import { allBlocks } from '../compiler/serialized';

/** Stable hash per block id (content without position), so the Deploy panel can report added/changed/removed blocks. */
export async function blockFingerprints(project: Project): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const { block } of allBlocks(project.workspace)) {
    if (!block.id) continue;
    const { x: _x, y: _y, next: _next, ...rest } = block;
    void _x; void _y; void _next;
    out[block.id] = (await sha256Hex(JSON.stringify(rest))).slice(0, 16);
  }
  return out;
}

export function packSha1Of(pack: ResourcePackResult | null): Promise<string | null> {
  return pack ? (pack.sha1 ? Promise.resolve(pack.sha1) : sha1Hex(pack.zip)) : Promise.resolve(null);
}
