import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Satu berkas HTML: bisa dibuka dari mana saja tanpa server aset.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  build: { target: 'es2022', assetsInlineLimit: 100_000_000, chunkSizeWarningLimit: 4000 },
});
