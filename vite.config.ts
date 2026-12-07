/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves the site under /vex-studio/; local dev and tests use '/'.
  base: process.env.VEX_BASE ?? '/',
  plugins: [react()],
  server: { port: 5180 },
  build: { chunkSizeWarningLimit: 2500 },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
