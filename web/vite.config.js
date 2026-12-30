import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const server = 'http://127.0.0.1:18770' // ssh-туннель к серверу агента
export default defineConfig({ plugins: [react(), tailwindcss()], server: { host: '127.0.0.1', port: 8770, strictPort: true, proxy: { '/api': server, '/p/': server } } })
