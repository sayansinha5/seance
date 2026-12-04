import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const here = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  // Reads frontend/.env (and .env.<mode>) from this directory, whatever the
  // working directory is. Real environment variables take precedence. Only
  // VITE_-prefixed keys are loaded, so backend secrets can never get here.
  const env = loadEnv(mode, here, 'VITE_');
  const proxy = {
    '/api': {
      // 127.0.0.1, not localhost: Node resolves localhost to ::1 first, and
      // Docker Desktop on Windows accepts on [::]:8000 but never answers, so
      // proxied requests hang.
      target: env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8000',
      changeOrigin: true,
    },
  };

  // Fills %VITE_APP_NAME% in index.html, with the same default as src/config/app.js when the
  // variable is unset or blank (Vite alone would leave the placeholder text in the page).
  const appName = (env.VITE_APP_NAME ?? '').trim() || 'Séance';
  const appNameHtml = {
    name: 'app-name-html',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) => html.replaceAll('%VITE_APP_NAME%', appName),
    },
  };

  return {
    plugins: [react(), tailwindcss(), appNameHtml],
    // History fallback to index.html for deep links in `dev` and `preview`.
    appType: 'spa',
    envDir: here,
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
  };
});
