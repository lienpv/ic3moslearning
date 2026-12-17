import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import {offlineShellPlugin} from './offlineWorker';
export default defineConfig({ plugins: [react(),tailwind(),offlineShellPlugin()], server: { port: 5173, strictPort: true, proxy: { '/api': { target:'http://127.0.0.1:65421', changeOrigin:false, rewrite:path=>'/functions/v1/api'+path } } }, resolve: { alias: { '@':new URL('./src',import.meta.url).pathname } } });
