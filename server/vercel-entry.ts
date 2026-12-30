import { createApiExpressApp, ensureBackendReady } from './app.js';

const app = createApiExpressApp();

export default async function handler(req: any, res: any) {
  // Boot the backend (DB schema/migrations/seed) once per warm container. If this
  // fails on a cold start, return a clean, user-safe JSON error — never a raw
  // serverless 500 with stack traces or DB details.
  try {
    await ensureBackendReady();
  } catch (err: any) {
    console.error('[GEN V Boot Error]:', err?.message || err);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'We are having trouble loading the platform right now. Please try again in a moment.',
      });
    }
    return;
  }

  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return app(req, res);
}
