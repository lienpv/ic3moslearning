import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['**/*.test.ts', '**/*.test.tsx'], exclude: ['**/node_modules/**', '**/dist/**', '**/.superpowers/**'], testTimeout: 15000 }, resolve: { alias: { '@ic3/shared': new URL('./packages/shared/src/index.ts', import.meta.url).pathname } } });
