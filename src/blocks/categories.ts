import type { CategoryId } from '../compiler/registry';

export interface CategoryInfo {
  id: CategoryId;
  name: string;
  colour: string;
  /** Blockly dynamic flyout (variables / procedures). */
  custom?: 'VARIABLE' | 'PROCEDURE';
}

/** Scratch-inspired palette, one hue per category. Order = toolbox order. */
export const CATEGORIES: CategoryInfo[] = [
  { id: 'events', name: 'Events', colour: '#FFBF00' },
  { id: 'player', name: 'Player', colour: '#4C97FF' },
  { id: 'world', name: 'World', colour: '#59C059' },
  { id: 'blocks', name: 'Blocks', colour: '#0FBD8C' },
  { id: 'items', name: 'Items', colour: '#D4A017' },
  { id: 'entities', name: 'Entities', colour: '#FF6680' },
  { id: 'commands', name: 'Commands', colour: '#9966FF' },
  { id: 'messages', name: 'Messages', colour: '#5CB1D6' },
  { id: 'gui', name: 'GUI / Menus', colour: '#CF63CF' },
  { id: 'control', name: 'Control', colour: '#FFAB19' },
  { id: 'variables', name: 'Variables', colour: '#FF8C1A', custom: 'VARIABLE' },
  { id: 'functions', name: 'Functions', colour: '#FF6680', custom: 'PROCEDURE' },
  { id: 'math', name: 'Math', colour: '#40BF4A' },
  { id: 'text', name: 'Text', colour: '#2E8EB8' },
  { id: 'lists', name: 'Lists', colour: '#FF661A' },
];

export const categoryById = (id: CategoryId): CategoryInfo => CATEGORIES.find((c) => c.id === id)!;

export const blockStyleName = (id: CategoryId): string => `${id}_blocks`;
export const categoryStyleName = (id: CategoryId): string => `${id}_category`;

/** Darken a hex colour by a fraction (0–1). */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * (1 - amount));
  const g = Math.round(((n >> 8) & 255) * (1 - amount));
  const b = Math.round((n & 255) * (1 - amount));
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}
