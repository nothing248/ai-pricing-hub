import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

const isSingleFile = process.env.VITE_SINGLEFILE === '1'

// https://vite.dev/config/
export default defineConfig({
  base: isSingleFile ? './' : (process.env.VITE_BASE || './'),
  plugins: isSingleFile ? [react(), viteSingleFile()] : [react()],
  build: {
    outDir: isSingleFile ? 'dist-standalone' : 'dist',
    emptyOutDir: true,
  },
})

