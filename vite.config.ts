/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { licences } from './scripts/licences-plugin.ts'

export default defineConfig({
  plugins: [react(), tailwindcss(), licences()],
  test: {
    include: ['src/**/*.test.ts'],
  },
})
