import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { coreOrigin } from './src/env.ts';

export default defineConfig(({ mode }) => {
  const target = coreOrigin(loadEnv(mode, import.meta.dirname, 'VITE_'));
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        '^/api/v1/': { target },
        '^/actuator/health$': { target },
      },
    },
    preview: { port: 4174, strictPort: true },
  };
});
