import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath, URL } from 'node:url'

const pagesBase = process.env.GITHUB_PAGES_BASE_PATH?.replace(/^\/+|\/+$/g, '')

export default defineConfig({ base: pagesBase ? `/${pagesBase}/` : '/', plugins: [react(), tailwindcss()], resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } } })