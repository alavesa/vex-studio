/**
 * project.yml ⇄ Project. Round trip must be lossless: yamlToProject(projectToYaml(p)) deep-equals p.
 */
import * as yaml from 'js-yaml';
import { createProject, normalizeProject, type Project } from '../model/project';
import { validateProjectYaml, type SchemaError } from './schema';
import { locateLine } from './locate';
import { VEX_STUDIO_VERSION } from '../compiler/compile';

export const PROJECT_YML_FORMAT = 1;

/** YAML document shape (v1). See docs/PROJECT_YML.md. */
export interface ProjectYamlDoc {
  vex: { format: number; generator?: string };
  project: { id: string; createdAt: string; updatedAt: string };
  plugin: Project['meta'];
  settings: Project['settings'];
  variables: NonNullable<Project['workspace']['variables']>;
  workspace: Omit<Project['workspace'], 'variables'>;
  menus: Project['menus'];
  assets: Project['assets'];
  deploy: Project['deploy'];
}

export function projectToDoc(p: Project): ProjectYamlDoc {
  const { variables, ...workspace } = p.workspace;
  return {
    vex: { format: PROJECT_YML_FORMAT, generator: `Vex Studio ${VEX_STUDIO_VERSION}` },
    project: { id: p.id, createdAt: p.createdAt, updatedAt: p.updatedAt },
    plugin: p.meta,
    settings: p.settings,
    variables: variables ?? [],
    workspace,
    menus: p.menus,
    assets: p.assets,
    deploy: p.deploy,
  };
}

export function docToProject(doc: ProjectYamlDoc): Project {
  const base = createProject(doc.plugin.name);
  return normalizeProject({
    ...base,
    id: doc.project.id,
    createdAt: doc.project.createdAt ?? base.createdAt,
    updatedAt: doc.project.updatedAt ?? base.updatedAt,
    meta: { ...doc.plugin, version: String(doc.plugin.version), apiVersion: doc.plugin.apiVersion === undefined ? base.meta.apiVersion : String(doc.plugin.apiVersion) },
    settings: doc.settings ?? base.settings,
    workspace: { ...(doc.workspace ?? {}), variables: doc.variables ?? [] },
    menus: doc.menus ?? [],
    assets: doc.assets ?? [],
    deploy: doc.deploy ?? base.deploy,
  });
}

const HEADER = `# Vex Studio project file (project.yml, format ${PROJECT_YML_FORMAT})
# Import it with "Open…" or by dropping it onto the editor. Schema: docs/PROJECT_YML.md
`;

export function projectToYaml(p: Project): string {
  const body = yaml.dump(projectToDoc(p), {
    schema: yaml.CORE_SCHEMA,
    noRefs: true,
    lineWidth: -1,
    forceQuotes: false,
    sortKeys: false,
    // `quotingType` exists in js-yaml 4 but is missing from the bundled types.
    ...({ quotingType: '"' } as object),
  });
  return HEADER + body;
}

export class ProjectYamlError extends Error {
  constructor(message: string, readonly problems: { line?: number; path?: string; message: string }[]) {
    super(message);
    this.name = 'ProjectYamlError';
  }
}

/** Parse + validate + migrate. Throws ProjectYamlError with line-numbered problems. */
export function yamlToProject(text: string): Project {
  let raw: unknown;
  try {
    raw = yaml.load(text, { schema: yaml.CORE_SCHEMA });
  } catch (e) {
    const err = e as { mark?: { line: number; column: number }; reason?: string; message: string };
    const line = err.mark ? err.mark.line + 1 : undefined;
    throw new ProjectYamlError('The file is not valid YAML', [{ line, message: err.reason ?? err.message }]);
  }
  if (!raw || typeof raw !== 'object') throw new ProjectYamlError('The file is empty or not a mapping', [{ line: 1, message: 'expected a YAML mapping with vex/project/plugin keys' }]);

  const migrated = migrate(raw as Record<string, unknown>);
  const errors = validateProjectYaml(migrated);
  if (errors.length) {
    throw new ProjectYamlError(
      `project.yml has ${errors.length} problem${errors.length > 1 ? 's' : ''}`,
      errors.map((e) => ({ line: locateLine(text, e.path), path: e.path, message: e.message })),
    );
  }
  return docToProject(migrated as unknown as ProjectYamlDoc);
}

/** Older / foreign shapes → current document shape. */
export function migrate(doc: Record<string, unknown>): Record<string, unknown> {
  // A raw Project JSON (schemaVersion: 1) pasted as YAML → wrap it.
  if (doc.schemaVersion === 1 && doc.meta && doc.workspace && !doc.vex) {
    return projectToDoc(normalizeProject(doc as unknown as Project)) as unknown as Record<string, unknown>;
  }
  // Pre-release "format: 0" files used `metadata` instead of `plugin` and `blocks` instead of `workspace`.
  const vex = doc.vex as { format?: number } | undefined;
  if (vex && vex.format === 0) {
    const out: Record<string, unknown> = { ...doc, vex: { ...vex, format: 1 } };
    if (doc.metadata && !doc.plugin) { out.plugin = doc.metadata; delete out.metadata; }
    if (doc.blocks && !doc.workspace) { out.workspace = { blocks: doc.blocks }; delete out.blocks; }
    return out;
  }
  return doc;
}

export function formatProblems(e: ProjectYamlError): string {
  return [e.message, ...e.problems.map((p) => `${p.line ? `line ${p.line}: ` : ''}${p.path ? `${p.path} ` : ''}${p.message}`)].join('\n');
}

export type { SchemaError };
