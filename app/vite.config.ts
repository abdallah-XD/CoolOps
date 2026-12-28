import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Load env WITHOUT the VITE_ filter so we can read server-only vars.
  // FORTYGUARD_API_KEY (no VITE_ prefix) stays in Node and never reaches the browser.
  const env = loadEnv(mode, process.cwd(), '');
  const apiKey = env.FORTYGUARD_API_KEY ?? '';
  const hasKey = apiKey.length > 0;

  return {
    plugins: [react()],

    // Expose ONLY a boolean flag to the browser — never the key itself.
    define: {
      __VITE_HAS_API_KEY__: JSON.stringify(hasKey),
    },

    server: {
      port: 5173,
      proxy: {
        // FortyGuard Enterprise API proxy.
        // The Node.js proxy process injects the api-key header server-side.
        // The browser never sees the key.
        '/fortyguard': {
          target: 'https://api.fortyguard.com',
          changeOrigin: true,
          secure: true,
          rewrite: (path) => path.replace(/^\/fortyguard/, ''),
          timeout: 120000,
          proxyTimeout: 120000,
          configure: (proxy) => {
            if (hasKey) {
              // Inject auth header in the proxy — never in browser code.
              proxy.on('proxyReq', (proxyReq) => {
                proxyReq.setHeader('api-key', apiKey);
              });
            }
          },
        },
        // Optional OpenAI-compatible LLM proxy for the Copilot language layer.
        '/llm': {
          target: env.LLM_BASE_URL || 'https://api.openai.com',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/llm/, ''),
          secure: true,
        },
      },
    },

    build: {
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react':  ['react', 'react-dom'],
            'vendor-map':    ['leaflet', 'react-leaflet'],
            'vendor-charts': ['recharts'],
            'vendor-icons':  ['lucide-react'],
          },
        },
      },
    },

    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'api/**/*.test.js'],
    },
  };
});
