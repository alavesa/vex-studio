/**
 * project.yml schema (v1) — validation with friendly, path-addressed errors.
 * Documented in docs/PROJECT_YML.md. Kept dependency-free (no ajv) on purpose.
 */

export interface SchemaError {
  path: string;
  message: string;
}

type Check = (v: unknown, path: string, errs: SchemaError[]) => void;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

const str = (opts: { required?: boolean; pattern?: RegExp; hint?: string } = {}): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (opts.required) errs.push({ path, message: 'is required' });
    return;
  }
  if (typeof v !== 'string') errs.push({ path, message: `must be text (got ${typeName(v)})` });
  else if (opts.pattern && !opts.pattern.test(v)) errs.push({ path, message: opts.hint ?? `does not match ${opts.pattern}` });
};
const num = (opts: { required?: boolean; min?: number; max?: number; int?: boolean } = {}): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (opts.required) errs.push({ path, message: 'is required' });
    return;
  }
  if (typeof v !== 'number' || Number.isNaN(v)) return void errs.push({ path, message: `must be a number (got ${typeName(v)})` });
  if (opts.int && !Number.isInteger(v)) errs.push({ path, message: 'must be a whole number' });
  if (opts.min !== undefined && v < opts.min) errs.push({ path, message: `must be at least ${opts.min}` });
  if (opts.max !== undefined && v > opts.max) errs.push({ path, message: `must be at most ${opts.max}` });
};
/** Text, but a bare number (e.g. `version: 1.0`) is accepted and coerced later. */
const strOrNum = (opts: { required?: boolean } = {}): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (opts.required) errs.push({ path, message: 'is required' });
    return;
  }
  if (typeof v !== 'string' && typeof v !== 'number') errs.push({ path, message: `must be text (got ${typeName(v)})` });
};
const bool = (required = false): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (required) errs.push({ path, message: 'is required' });
    return;
  }
  if (typeof v !== 'boolean') errs.push({ path, message: `must be true or false (got ${typeName(v)})` });
};
const oneOf = (values: string[], required = false): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (required) errs.push({ path, message: `is required (one of ${values.join(', ')})` });
    return;
  }
  if (!values.includes(String(v))) errs.push({ path, message: `must be one of ${values.join(', ')} (got ${JSON.stringify(v)})` });
};
const arr = (item: Check, opts: { required?: boolean } = {}): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (opts.required) errs.push({ path, message: 'is required' });
    return;
  }
  if (!Array.isArray(v)) return void errs.push({ path, message: `must be a list (got ${typeName(v)})` });
  v.forEach((x, i) => item(x, `${path}[${i}]`, errs));
};
const obj = (fields: Record<string, Check>, opts: { required?: boolean; extra?: boolean } = {}): Check => (v, path, errs) => {
  if (v === undefined || v === null) {
    if (opts.required) errs.push({ path, message: 'is required' });
    return;
  }
  if (!isObj(v)) return void errs.push({ path, message: `must be a mapping (got ${typeName(v)})` });
  for (const [k, check] of Object.entries(fields)) check(v[k], path ? `${path}.${k}` : k, errs);
  if (!opts.extra) {
    for (const k of Object.keys(v)) if (!(k in fields)) errs.push({ path: path ? `${path}.${k}` : k, message: `unknown key "${k}"` });
  }
};
const any: Check = () => {};

function typeName(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'a list';
  return typeof v === 'object' ? 'a mapping' : typeof v;
}

const slotItem = obj({
  material: str({ required: true }),
  amount: num({ min: 1, max: 99, int: true }),
  name: str(),
  lore: arr(str()),
  glow: bool(),
  customModelData: num({ int: true }),
  hideTooltip: bool(),
  dynamic: any,
}, { extra: true });

const clickAction: Check = (v, path, errs) => {
  if (v === undefined) return;
  if (!isObj(v)) return void errs.push({ path, message: 'must be a mapping with a "type"' });
  oneOf(['none', 'event', 'command', 'close', 'open', 'page', 'toggle'], true)(v.type, `${path}.type`, errs);
};

const behavior = obj({ locked: bool(), left: clickAction, right: clickAction, shiftLeft: clickAction, shiftRight: clickAction }, { extra: true });

const element: Check = (v, path, errs) => {
  if (!isObj(v)) return void errs.push({ path, message: 'must be a mapping' });
  oneOf(['slot', 'shape', 'image', 'group'], true)(v.kind, `${path}.kind`, errs);
  str({ required: true })(v.id, `${path}.id`, errs);
  if (v.kind === 'slot') {
    num({ required: true, min: 0, max: 53, int: true })(v.slot, `${path}.slot`, errs);
    slotItem(v.item, `${path}.item`, errs);
    behavior(v.behavior, `${path}.behavior`, errs);
  }
};

const menu = obj({
  id: str({ required: true }),
  name: str({ required: true, pattern: /^[^\s][^\n]{0,63}$/, hint: 'must be 1–64 characters' }),
  type: oneOf(['chest', 'hopper', 'dispenser', 'dropper', 'anvil'], true),
  rows: num({ min: 1, max: 6, int: true }),
  title: str(),
  elements: arr(element),
  pages: num({ min: 1, int: true }),
}, { extra: true });

export const PROJECT_SCHEMA = obj({
  vex: obj({
    format: num({ required: true, int: true, min: 1, max: 1 }),
    generator: str(),
  }, { required: true }),
  project: obj({
    id: str({ required: true }),
    createdAt: str(),
    updatedAt: str(),
  }, { required: true }),
  plugin: obj({
    name: str({ required: true, pattern: /^.{1,64}$/, hint: 'must be 1–64 characters' }),
    version: strOrNum({ required: true }),
    author: str(),
    description: str(),
    apiVersion: strOrNum(),
    commands: arr(obj({ name: str({ required: true }), description: str(), usage: str(), permission: str(), aliases: arr(str()) })),
    permissions: arr(obj({ name: str({ required: true }), description: str(), default: oneOf(['op', 'true', 'false', 'not op']) })),
  }, { required: true }),
  settings: obj({ sourceComments: bool(), minecraftVersion: str() }),
  variables: arr(obj({ id: str({ required: true }), name: str({ required: true }), type: str() })),
  workspace: obj({ blocks: any, variables: any, procedures: any, workspaceComments: any }, { extra: true }),
  menus: arr(menu),
  assets: arr(obj({ id: str({ required: true }), name: str(), mime: str(), dataUrl: str({ required: true }), width: num(), height: num() })),
  deploy: obj({
    mode: oneOf(['url', 'file', 'inline']),
    allowedHosts: arr(str()),
    packUrl: str(),
    signingPublicKey: str(),
    version: num({ int: true, min: 0 }),
    history: arr(any),
  }),
});

export function validateProjectYaml(doc: unknown): SchemaError[] {
  const errs: SchemaError[] = [];
  PROJECT_SCHEMA(doc, '', errs);
  return errs;
}
