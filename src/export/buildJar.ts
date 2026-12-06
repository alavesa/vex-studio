/**
 * Jar export: take the prebuilt loader jar, inject plugin.yml, scripts, GUI JSON, the resource pack,
 * the manifest and a README, and re-zip it as a valid .jar.
 */
import JSZip from 'jszip';
import type { Project } from '../model/project';
import type { CompileResult } from '../compiler/compile';
import { type BundleManifest, MANIFEST_PATH, SCRIPTS_DIR, GUI_DIR, PACK_PATH } from '../model/bundle';
import { pluginSafeName } from '../model/project';
import { generatePluginYml } from './pluginYml';
import { buildProjectFiles, hashFiles, buildManifest, FIXED_ZIP_DATE, type FileMap } from '../deploy/bundle';
import type { ResourcePackResult } from '../gui/resourcePack';
import { toBytes, sha256Hex } from '../deploy/hash';
import { installReadme } from './readme';

export interface LoaderInfo {
  version: string;
  size?: number;
  sha256?: string;
  minecraft?: string;
  builtAt?: string;
}

export const LOADER_JAR_URL = () => `${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}vex-loader.jar`;
export const LOADER_INFO_URL = () => `${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/'}vex-loader.json`;

export async function fetchLoaderInfo(): Promise<LoaderInfo | null> {
  try {
    const r = await fetch(LOADER_INFO_URL(), { cache: 'no-cache' });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') ?? '';
    if (!ct.includes('json')) return null;
    return (await r.json()) as LoaderInfo;
  } catch {
    return null;
  }
}

export async function fetchLoaderJar(): Promise<Uint8Array> {
  const r = await fetch(LOADER_JAR_URL(), { cache: 'no-cache' });
  if (!r.ok) throw new Error(`Loader jar not found (${r.status}). Build it with "cd loader && ./gradlew build" and copy it to public/vex-loader.jar.`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  // Vite dev server answers index.html for unknown paths; make sure this is a zip.
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('Loader jar is missing or not a valid jar (public/vex-loader.jar).');
  return bytes;
}

export interface JarBuildInput {
  project: Project;
  compiled: CompileResult;
  loaderBytes: Uint8Array;
  /** Manifest version; defaults to project.deploy.version (the last generated command) or 1. */
  version?: number;
  createdAt?: string;
}

export interface JarBuildResult {
  jar: Uint8Array;
  jarName: string;
  entries: string[];
  manifest: BundleManifest;
  pluginYml: string;
  pack: ResourcePackResult | null;
  /** Injected files (path → size). */
  sizes: Record<string, number>;
  warnings: string[];
  sha256: string;
}

/** Paths the loader jar may already contain that the export replaces. */
function isReplaceable(path: string): boolean {
  return path === 'plugin.yml' || path === MANIFEST_PATH || path === 'README.md' || path.startsWith(SCRIPTS_DIR) || path.startsWith(GUI_DIR) || path.startsWith('pack/');
}

export async function buildJar(input: JarBuildInput): Promise<JarBuildResult> {
  const { project, compiled, loaderBytes } = input;
  const warnings: string[] = [];
  const { yaml: pluginYml, warnings: ymlWarnings } = generatePluginYml(project, compiled.commands);
  warnings.push(...ymlWarnings);

  const projectFiles = await buildProjectFiles(project, compiled);
  warnings.push(...projectFiles.warnings);
  const files: FileMap = { ...projectFiles.files };
  const hashes = await hashFiles(files);
  const version = input.version ?? Math.max(1, project.deploy.version);
  const { manifest } = buildManifest({
    project,
    compiled,
    hashes,
    version,
    pack: projectFiles.pack ? { sha1: projectFiles.pack.sha1, url: project.deploy.packUrl || undefined } : null,
    createdAt: input.createdAt,
  });

  const zip = await JSZip.loadAsync(loaderBytes);
  for (const path of Object.keys(zip.files)) {
    if (isReplaceable(path) && !zip.files[path].dir) zip.remove(path);
  }
  const readme = installReadme(project, manifest, Boolean(projectFiles.pack));
  const inject: FileMap = { 'plugin.yml': pluginYml, [MANIFEST_PATH]: JSON.stringify(manifest, null, 2), 'README.md': readme, ...files };
  const sizes: Record<string, number> = {};
  for (const [path, data] of Object.entries(inject)) {
    const bytes = toBytes(data);
    sizes[path] = bytes.length;
    zip.file(path, bytes, { date: FIXED_ZIP_DATE, binary: true, createFolders: false, compression: path === PACK_PATH ? 'STORE' : 'DEFLATE' });
  }
  const jar = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', platform: 'UNIX' });
  const entries = Object.keys(zip.files).filter((p) => !zip.files[p].dir).sort();
  return {
    jar,
    jarName: `${pluginSafeName(project.meta.name)}-${project.meta.version.trim() || '1.0.0'}.jar`,
    entries,
    manifest,
    pluginYml,
    pack: projectFiles.pack,
    sizes,
    warnings,
    sha256: await sha256Hex(jar),
  };
}
