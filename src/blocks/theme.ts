import * as Blockly from 'blockly';
import { CATEGORIES, blockStyleName, categoryStyleName, shade } from './categories';
import type { CategoryId } from '../compiler/registry';

/** Blockly's built-in blocks reference these style names; map them onto our categories. */
const BUILTIN_STYLE_MAP: Record<string, CategoryId> = {
  logic_blocks: 'control',
  loop_blocks: 'control',
  math_blocks: 'math',
  text_blocks: 'text',
  list_blocks: 'lists',
  variable_blocks: 'variables',
  variable_dynamic_blocks: 'variables',
  procedure_blocks: 'functions',
  colour_blocks: 'messages',
  hat_blocks: 'events',
};

const themes = new Map<string, Blockly.Theme>();

export function createVexTheme(dark: boolean): Blockly.Theme {
  const name = dark ? 'vexDark' : 'vexLight';
  const cached = themes.get(name);
  if (cached) return cached;

  const blockStyles: Record<string, Blockly.Theme.BlockStyle> = {};
  const categoryStyles: Record<string, Blockly.Theme.CategoryStyle> = {};
  const styleFor = (colour: string): Blockly.Theme.BlockStyle => ({
    colourPrimary: colour,
    colourSecondary: shade(colour, 0.12),
    colourTertiary: shade(colour, 0.25),
    hat: '',
  });
  for (const c of CATEGORIES) {
    blockStyles[blockStyleName(c.id)] = styleFor(c.colour);
    categoryStyles[categoryStyleName(c.id)] = { colour: c.colour };
  }
  for (const [builtin, cat] of Object.entries(BUILTIN_STYLE_MAP)) {
    blockStyles[builtin] = blockStyles[blockStyleName(cat)];
  }

  const theme = Blockly.Theme.defineTheme(name, {
    name,
    base: Blockly.Themes.Zelos,
    blockStyles,
    categoryStyles,
    componentStyles: dark
      ? {
          workspaceBackgroundColour: '#1e1f26',
          toolboxBackgroundColour: '#15161b',
          toolboxForegroundColour: '#d7d9e0',
          flyoutBackgroundColour: '#262830',
          flyoutForegroundColour: '#d7d9e0',
          flyoutOpacity: 1,
          scrollbarColour: '#6b6f7f',
          scrollbarOpacity: 0.5,
          insertionMarkerColour: '#ffffff',
          insertionMarkerOpacity: 0.3,
          cursorColour: '#ffffff',
          selectedGlowColour: '#ffffff',
          selectedGlowOpacity: 0.4,
        }
      : {
          workspaceBackgroundColour: '#f9f9fb',
          toolboxBackgroundColour: '#ffffff',
          toolboxForegroundColour: '#575e75',
          flyoutBackgroundColour: '#f0f1f5',
          flyoutForegroundColour: '#575e75',
          flyoutOpacity: 1,
          scrollbarColour: '#c9cbd3',
          scrollbarOpacity: 0.8,
          insertionMarkerColour: '#000000',
          insertionMarkerOpacity: 0.2,
          cursorColour: '#000000',
          selectedGlowColour: '#fff200',
          selectedGlowOpacity: 0.7,
        },
    fontStyle: { family: '"Helvetica Neue", Helvetica, Arial, sans-serif', weight: 'bold', size: 12 },
    startHats: true,
  });
  themes.set(name, theme);
  return theme;
}
