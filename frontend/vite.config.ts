import { defineConfig, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const qrProxy: Record<string, ProxyOptions> = {
  '^/api/qr-payment$': {
    target: 'http://127.0.0.1:8080',
    changeOrigin: true,
    configure: (proxy) => {
      proxy.on('proxyReq', (request) => request.removeHeader('origin'))
    },
  },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: qrProxy },
  preview: { proxy: qrProxy },
})
