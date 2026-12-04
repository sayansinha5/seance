// Single source of truth for the app name. Set VITE_APP_NAME in frontend/.env (public: it is
// bundled into the browser). index.html uses the same variable through %VITE_APP_NAME%.
const DEFAULT_APP_NAME = 'Séance';

export const APP_NAME = (import.meta.env.VITE_APP_NAME ?? '').trim() || DEFAULT_APP_NAME;
