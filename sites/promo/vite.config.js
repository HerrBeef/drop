import { defineConfig } from 'vite';
import { resolve } from 'path';

const rawBase = process.env.PAGES_BASE_PATH || '/';
const base = rawBase === '/' ? '/' : `/${rawBase.replace(/^\/+|\/+$/g, '')}/`;

export default defineConfig({
  base,
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        about: resolve(__dirname, 'about/index.html'),
        download: resolve(__dirname, 'download/index.html'),
        gallery: resolve(__dirname, 'gallery/index.html'),
        notFound: resolve(__dirname, '404.html'),
      },
    },
  },
});
