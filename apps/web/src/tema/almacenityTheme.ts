import { themePalette } from '@astryxdesign/core/palette';
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

export const colorModes = ['light', 'dark'] as const;

export const almacenityTheme = defineTheme({
  name: 'almacenity',
  extends: neutralTheme,
  palette: themePalette({
    accent: '#1377ac',
    neutral: '#64748b',
    danger: '#dc2626',
    success: '#047857',
    recipe: 'astryx-oklch-v2',
  }),
  tokens: {
    '--color-accent-muted': ['#dcedf7', '#044e73'],
    '--color-text-primary': ['#141c28', '#eef1f4'],
    '--color-background-body': ['#f5f7fa', '#151c26'],
    '--size-element-sm': '32px',
    '--size-element-md': '36px',
    '--size-element-lg': '44px',
  },
  adaptations: {
    rules: [
      {
        when: { pointer: 'coarse' },
        value: {
          tokens: {
            '--size-element-sm': '48px',
            '--size-element-md': '48px',
            '--size-element-lg': '52px',
          },
        },
      },
    ],
  },
});
