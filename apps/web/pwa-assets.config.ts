import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config';

const FONDO = '#1e293b';

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: {
      ...minimal2023Preset.maskable,
      resizeOptions: { background: FONDO },
    },
    apple: {
      ...minimal2023Preset.apple,
      resizeOptions: { background: FONDO },
    },
  },
  images: ['public/logo.svg'],
});
