import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  // The committed backend CORS_ORIGIN is http://localhost:5173.
  // Stop the dev server before starting production preview.
  server: { port: 5173, strictPort: true },
  preview: { port: 5173, strictPort: true }
})
