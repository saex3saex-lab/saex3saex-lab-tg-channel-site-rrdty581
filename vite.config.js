import { defineConfig } from 'vite';
import { seoPrerenderPlugin } from './scripts/seo_prerender.mjs';

export default defineConfig({
  // Относительный base позволяет без перенастройки деплоить
  // как в корень домена (Cloudflare Pages / Vercel), так и в подпапку (GitHub Pages).
  base: './',
  plugins: [seoPrerenderPlugin()],
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsDir: 'assets'
  }
});
