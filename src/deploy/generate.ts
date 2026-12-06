/**
 * Orchestrates one "Generate Command" run: files → manifest (full/delta) → signature → zip → record + summary.
 * Pure apart from hashing; the panel persists the record and the bytes.
 */
import type { Project } from '../model/project';
import type { CompileResult } from '../compiler/compile';
import type { BundleManifest, DeployRecord, DeliveryMode } from '../model/bundle';
import { buildProjectFiles, hashFiles, buildManifest, buildBundleZip, signManifest, blockFingerprints, computeDelta, type DeltaResult } from './bundle';
import { bundleFileName, inlineCommands, urlCommand, fileCommand, type InlineCommands } from './commands';
import type { SigningKey } from './keys';

export interface FileStatus {
  path: string;
  size: number;
  status: 'added' | 'changed' | 'removed' | 'unchanged';
  included: boolean;
}

export interface ChangeSummary {
  firstDeploy: boolean;
  blocksAdded: number;
  blocksChanged: number;
  blocksRemoved: number;
  scriptsChanged: boolean;
  menusChanged: string[];
  texturesChanged: boolean;
  files: FileStatus[];
  totalSize: number;
}

export interface GenerateOptions {
  mode: DeliveryMode;
  delta: boolean;
  signingKey: SigningKey | null;
  inlineLimit: number;
  /** URL mode: where the bundle will be hosted (may be a placeholder until uploaded). */
  url?: string;
  createdAt?: string;
}

export interface GeneratedDeployment {
  version: number;
  bytes: Uint8Array;
  sha256: string;
  size: number;
  manifest: BundleManifest;
  bundleName: string;
  record: DeployRecord;
  summary: ChangeSummary;
  delta: DeltaResult | null;
  inline: InlineCommands | null;
  command: string;
  warnings: string[];
}

export async function generateDeployment(project: Project, compiled: CompileResult, opts: GenerateOptions): Promise<GeneratedDeployment> {
  if (!compiled.ok) throw new Error('Fix the block errors before generating a deploy command.');
  const warnings: string[] = [];
  const projectFiles = await buildProjectFiles(project, compiled);
  warnings.push(...projectFiles.warnings);
  const hashes = await hashFiles(projectFiles.files);
  const version = project.deploy.version + 1;
  const last = project.deploy.history[0] ?? null;
  const useDelta = opts.delta && last !== null;

  let { manifest, includedPaths, delta } = buildManifest({
    project,
    compiled,
    hashes,
    version,
    pack: projectFiles.pack ? { sha1: projectFiles.pack.sha1, url: project.deploy.packUrl || undefined } : null,
    deltaBase: useDelta ? last : null,
    createdAt: opts.createdAt,
  });
  if (useDelta && includedPaths.length === 0 && (delta?.removed.length ?? 0) === 0) {
    warnings.push('Nothing changed since the last deployment; the bundle only carries the manifest.');
  }
  if (opts.signingKey) manifest = await signManifest(manifest, opts.signingKey.privateKey, opts.signingKey.publicKeyBase64);
  else if (project.deploy.signingPublicKey) warnings.push('A signing public key is configured but no private key is stored in this browser; the bundle is unsigned.');

  const built = await buildBundleZip(projectFiles.files, manifest, includedPaths);
  const bundleName = bundleFileName(project, version);

  // Change summary against the previous record (block fingerprints + file hashes).
  const currentBlocks = await blockFingerprints(project);
  const currentHashes = Object.fromEntries(Object.entries(hashes).map(([p, f]) => [p, f.sha256]));
  const fileDelta = last ? computeDelta(currentHashes, last.fileHashes) : null;
  const blockDelta = last?.blockHashes ? computeDelta(currentBlocks, last.blockHashes) : null;
  const files: FileStatus[] = Object.keys(hashes).sort().map((path) => ({
    path,
    size: hashes[path].size,
    status: !fileDelta ? 'added' : fileDelta.added.includes(path) ? 'added' : fileDelta.changed.includes(path) ? 'changed' : 'unchanged',
    included: includedPaths.includes(path),
  }));
  for (const path of fileDelta?.removed ?? []) files.push({ path, size: 0, status: 'removed', included: false });
  const summary: ChangeSummary = {
    firstDeploy: !last,
    blocksAdded: blockDelta ? blockDelta.added.length : Object.keys(currentBlocks).length,
    blocksChanged: blockDelta ? blockDelta.changed.length : 0,
    blocksRemoved: blockDelta ? blockDelta.removed.length : 0,
    scriptsChanged: files.some((f) => f.path.startsWith('scripts/') && f.status !== 'unchanged'),
    menusChanged: files.filter((f) => f.path.startsWith('gui/') && f.status !== 'unchanged').map((f) => f.path.slice(4).replace(/\.json$/, '')),
    texturesChanged: files.some((f) => f.path.startsWith('pack/') && f.status !== 'unchanged'),
    files,
    totalSize: built.size,
  };

  let inline: InlineCommands | null = null;
  let command: string;
  if (opts.mode === 'inline') {
    inline = inlineCommands(built.bytes, built.sha256, opts.inlineLimit);
    warnings.push(...inline.warnings);
    command = inline.finish;
  } else if (opts.mode === 'file') {
    command = fileCommand(bundleName);
  } else {
    command = urlCommand(opts.url?.trim() || `https://example.com/${bundleName}`, built.sha256);
  }

  const record: DeployRecord = {
    version,
    createdAt: manifest.createdAt,
    mode: opts.mode,
    command,
    sha256: built.sha256,
    size: built.size,
    delta: Boolean(useDelta),
    fileHashes: currentHashes,
    blockHashes: currentBlocks,
  };

  return { version, bytes: built.bytes, sha256: built.sha256, size: built.size, manifest, bundleName, record, summary, delta, inline, command, warnings };
}

/** Apply a generated deployment to the project (bump version, prepend history). */
export function recordDeployment(project: Project, g: GeneratedDeployment, keep = 50): Project {
  return {
    ...project,
    deploy: { ...project.deploy, version: g.version, history: [g.record, ...project.deploy.history].slice(0, keep) },
  };
}
