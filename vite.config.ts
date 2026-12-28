import { defineConfig } from 'vitest/config'
import { notices } from './scripts/notices.ts'

export default defineConfig({
  base: './',
  plugins: [notices()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  // The file:// edition embeds the complete SDK and all its lazy helpers.
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 850,
    rollupOptions: { output: { inlineDynamicImports: true } } },
  test: { include: ['tests/**/*.test.{ts,mjs}'], environment: 'node', watch: false },
})
