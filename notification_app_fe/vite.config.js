import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Proxy frontend API calls in development to the backend on port 4000
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      '/register': 'http://localhost:4000',
      '/auth': 'http://localhost:4000',
      '/trigger-log': 'http://localhost:4000',
      '/status': 'http://localhost:4000'
    }
  }
})
