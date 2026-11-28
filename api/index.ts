import { createApiExpressApp, ensureBackendReady } from '../server/app.js';

const app = createApiExpressApp();

export default async function handler(req: any, res: any) {
  await ensureBackendReady();
  if (req.url && !req.url.startsWith('/api')) {
    req.url = `/api${req.url.startsWith('/') ? '' : '/'}${req.url}`;
  }
  return app(req, res);
}
