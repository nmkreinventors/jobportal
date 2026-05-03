import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],

  // amazon-cognito-identity-js (and its `buffer` dep) references the Node.js
  // `global` object. Vite doesn't polyfill it — tell the bundler to alias it
  // to the browser-native `globalThis`.
  define: {
    global: 'globalThis',
  },

  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path: string) => path.replace(/^\/api/, ''),
      },
    },
  },

  build: {
    // Emit a clean dist/ for S3 upload on every build
    emptyOutDir: true,
    // Slightly larger limit warning — Recharts bundles are legitimately big
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        // Vendor splitting: keeps app chunks small and maximises CDN cache hits
        manualChunks: {
          'vendor-react':    ['react', 'react-dom', 'react-router-dom'],
          'vendor-charts':   ['recharts'],
          'vendor-ui':       ['lucide-react'],
          'vendor-auth':     ['amazon-cognito-identity-js'],
          'vendor-http':     ['axios'],
        },
      },
    },
  },
});
