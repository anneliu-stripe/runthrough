import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const root = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root,
  publicDir: false,
  plugins: [react()],
  build: {
    lib: {
      entry: resolve(root, 'src/index.js'),
      formats: ['es'],
      fileName: 'index',
    },
    outDir: resolve(root, 'dist'),
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      external: [
        'react',
        'react-dom',
        'react/jsx-runtime',
        'react-router-dom',
        '@sail/ui',
        '@sail/icons/react/Icon',
      ],
    },
  },
});
