import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApiExpressApp, ensureBackendReady } from './app.js';
import { closeDatabase } from './db/client.js';
import { ensureAutonomousEngineTick, resyncYouTubeChannelStats } from './services/engine.js';
import { runRetentionCleanup } from './services/retention.js';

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

  // Autonomous background engine check every 5 minutes
  const scheduler = setInterval(async () => {
    try {
      await ensureAutonomousEngineTick(false);
      // Re-sync verified YouTube channels' live stats (throttled to ~daily).
      await resyncYouTubeChannelStats();
    } catch (e) {
      console.error('[GEN V Scheduler Error]:', e);
    }
  }, 5 * 60 * 1000);

  // Retention cleanup: run once at startup, then once every 24 hours.
  // Enforces the NDPA retention schedule (notifications 90d,
  // financial archive 6yr, audit logs 24mo).
  const retentionScheduler = setInterval(async () => {
    try {
      const summary = await runRetentionCleanup();
      if (Object.values(summary).some((n) => n > 0)) {
        console.log('[GEN V Retention] Cleanup summary:', summary);
      }
    } catch (e) {
      console.error('[GEN V Retention Error]:', e);
    }
  }, 24 * 60 * 60 * 1000);

  // Run retention cleanup once on startup (after a short delay to let the DB init).
  setTimeout(async () => {
    try {
      const summary = await runRetentionCleanup();
      if (Object.values(summary).some((n) => n > 0)) {
        console.log('[GEN V Retention] Startup cleanup summary:', summary);
      }
    } catch (e) {
      console.error('[GEN V Retention Error]:', e);
    }
  }, 5 * 60 * 1000);

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[GEN V] Platform running on http://0.0.0.0:${PORT}`);
  });

  let shuttingDown = false;
  const gracefulShutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    clearInterval(scheduler);
    clearInterval(retentionScheduler);
    server.close();
    try {
      await closeDatabase();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGTERM', gracefulShutdown);
  process.on('SIGINT', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start GEN V server:', err);
  process.exit(1);
});
