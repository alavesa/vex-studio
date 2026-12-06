/**
 * Shared contract between the editor (bundle builder, jar export) and the Java loader plugin.
 *
 * Jar / bundle layout (identical for both; a bundle simply omits unchanged files when it is a delta):
 *
 *   plugin.yml                     (jar only; bundles carry pluginYml in the manifest for diffing)
 *   vex-manifest.json              BundleManifest
 *   scripts/main.js                generated script(s)
 *   gui/<menu-name>.json           ExportedMenu
 *   pack/pack.zip                  resource pack (optional)
 *   README.md                      install guide (jar only)
 */

export const MANIFEST_PATH = 'vex-manifest.json';
export const SCRIPTS_DIR = 'scripts/';
export const GUI_DIR = 'gui/';
export const PACK_PATH = 'pack/pack.zip';

/** Paths the loader accepts inside a bundle. Anything else is rejected. */
export const ALLOWED_BUNDLE_PATTERNS: RegExp[] = [
  /^vex-manifest\.json$/,
  /^plugin\.yml$/,
  /^scripts\/[A-Za-z0-9_\-]+\.js$/,
  /^gui\/[A-Za-z0-9_\-]+\.json$/,
  /^pack\/pack\.zip$/,
  /^README\.md$/,
];

export interface ManifestFile {
  sha256: string;
  size: number;
}

export interface BundleManifest {
  format: 1;
  projectId: string;
  projectName: string;
  /** Monotonic project version; increments on every generated command. */
  version: number;
  createdAt: string;
  minecraftVersion: string;
  apiVersion: string;
  /** Plugin metadata the loader may apply (commands/permissions are registered dynamically). */
  plugin: {
    name: string;
    version: string;
    commands: string[];
    permissions: { name: string; default: string }[];
  };
  /** Every file in the bundle (except the manifest itself) with its hash. */
  files: Record<string, ManifestFile>;
  /** Resource pack info when the project ships one. */
  pack?: { path: string; sha1: string; url?: string };
  /** Present for delta bundles: files missing from `files` but present in the base are kept; `removed` are deleted. */
  delta?: { baseVersion: number; removed: string[] };
  /** Ed25519 signature over the canonical manifest (without this field). */
  signature?: { alg: 'ed25519'; publicKey: string; value: string };
}

/** Canonical JSON (sorted keys) used for hashing/signing the manifest. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) out[k] = sortKeys((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

export type DeliveryMode = 'url' | 'file' | 'inline';

export interface DeployRecord {
  version: number;
  createdAt: string;
  mode: DeliveryMode;
  command: string;
  sha256: string;
  size: number;
  delta: boolean;
  /** Hashes of every file in the full project at that version (for later deltas). */
  fileHashes: Record<string, string>;
  /** Block id → content fingerprint at that version (for the "blocks added/changed/removed" summary). */
  blockHashes?: Record<string, string>;
}

export interface DeploySettings {
  mode: DeliveryMode;
  allowedHosts: string[];
  /** External URL of the resource pack, if the user hosts it themselves. */
  packUrl: string;
  /** Ed25519 public key (base64) the plugin verifies against; private key stays in the browser. */
  signingPublicKey: string | null;
  /** Current project version counter. */
  version: number;
  history: DeployRecord[];
}

export const defaultDeploySettings = (): DeploySettings => ({
  mode: 'url',
  allowedHosts: ['github.com', 'objects.githubusercontent.com', 'gist.githubusercontent.com', 'raw.githubusercontent.com'],
  packUrl: '',
  signingPublicKey: null,
  version: 0,
  history: [],
});
