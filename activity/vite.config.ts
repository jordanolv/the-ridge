import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const BOT_WEB_SERVER = `http://localhost:${process.env.WEB_PORT ?? 3001}`;

const DEV_ONLY_MODULES = [/features\/ascension\/game\/autopilot\.ts$/];

/** Le pilote automatique d'Ascension sort un journal de course valide : il ne doit jamais être servi en production. */
function keepDevOnlyModulesOut(): Plugin {
  return {
    name: 'keep-dev-only-modules-out',
    apply: 'build',
    generateBundle(_, bundle) {
      const shipped = Object.values(bundle).flatMap(file => (file.type === 'chunk' ? Object.keys(file.modules) : []));
      const leaked = shipped.filter(id => DEV_ONLY_MODULES.some(pattern => pattern.test(id)));
      if (leaked.length > 0) this.error(`Module réservé au développement livré dans le bundle : ${leaked.join(', ')}`);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), keepDevOnlyModulesOut()],
  base: '/',
  build: { outDir: 'dist', assetsDir: 'activity-assets', chunkSizeWarningLimit: 2500 },
  server: {
    port: 5173,
    allowedHosts: ['activity-dev.theridge.fr', '.trycloudflare.com'],
    proxy: { '/api': { target: BOT_WEB_SERVER, ws: true } },
  },
});
