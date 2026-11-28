import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApiExpressApp, ensureBackendReady } from './app.js';
import { recalculateLeaderboards, runAccountabilityStatusEngine } from './services/engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  await ensureBackendReady();
  const app = createApiExpressApp();

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, '../dist');
    app.use(express.static(distPath));
    app.use((_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  setInterval(async () => {
    try {
      await runAccountabilityStatusEngine();
      await recalculateLeaderboards();
    } catch (e) {
      console.error('[GEN V Scheduler Error]:', e);
    }
  }, 30 * 60 * 1000);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[GEN V] Platform running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start GEN V server:', err);
  process.exit(1);
});
