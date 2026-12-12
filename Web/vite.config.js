import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  base: './',
  plugins: [
    react({
      include: /\.(jsx|js|tsx|ts)$/,
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  esbuild: {
    loader: 'jsx',
    include: /src\/.*\.[tj]sx?$/,
    exclude: [],
  },
  // the desktop app's offline speech engine runs in a worker that loads more code (ES module workers)
  worker: { format: 'es' },
  optimizeDeps: {
    exclude: ['@huggingface/transformers'],
    esbuildOptions: {
      loader: {
        '.js': 'jsx',
      },
    },
  },
});
