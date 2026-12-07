import { defineConfig } from 'vite';

export default defineConfig({
  // Относительный base позволяет без перенастройки деплоить
  // как в корень домена (Cloudflare Pages / Vercel), так и в подпапку (GitHub Pages).
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets'
  }
});
