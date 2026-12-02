// LAB: builds the texture lab (src/lab/textures.html) as one self-contained page.
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({
  root: path.join(root, 'src'),
  base: './',
  plugins: [viteSingleFile()],
  logLevel: 'warn',
  build: {
    target: 'esnext',
    outDir: process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : path.join(root, 'dist-textures'),
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 8000,
    modulePreload: false,
    rollupOptions: { input: path.join(root, 'src/lab/textures.html') },
  },
});
