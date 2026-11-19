import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Dev proxy target: the OpenAI-compatible inference server the SPA talks to.
// From the browser, a Vite dev server (localhost:5173) hitting a cross-origin
// server is blocked by CORS (the server's lack of an Access-Control-Allow-Origin
// header kills the preflight). The dev server makes those requests same-origin
// and forwards them here, where CORS no longer applies. Match this to your
// server (default is the LAN IP from the earlier CORS error; override with
// VITE_PROXY_TARGET). Change the `/v1` mount below if your endpoint path differs.
const proxyTarget = process.env.VITE_PROXY_TARGET || 'http://192.168.178.56:8080'

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/v1': {
        target: proxyTarget,
        changeOrigin: true,
      },
    },
  },
})
