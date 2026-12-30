import 'dotenv/config';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import { initializeDatabase } from './db/client.js';
import { ensureUpgradesAndFounderAccounts, seedDatabaseIfEmpty } from './db/seed.js';
import { attachUserIfPresent } from './middleware/auth.js';
import { ensureAutonomousEngineTick, resyncYouTubeChannelStats } from './services/engine.js';
import { authRouter } from './routes/auth.js';
import { onboardingRouter } from './routes/onboarding.js';
import { creatorRouter } from './routes/creator.js';
import { communityRouter } from './routes/community.js';
import { podLeaderRouter } from './routes/podLeader.js';
import { adminRouter } from './routes/admin.js';
import { foundersRouter } from './routes/founders.js';

let bootPromise: Promise<void> | null = null;

export async function ensureBackendReady(): Promise<void> {
  if (!bootPromise) {
    bootPromise = (async () => {
      await initializeDatabase();
      await seedDatabaseIfEmpty();
      await ensureUpgradesAndFounderAccounts();
      await ensureAutonomousEngineTick(false);
      // Re-sync verified YouTube channels' live stats (subscribers + videos).
      // Independent of the GEN V activity hold; throttled to ~daily via a
      // persisted timestamp so it runs on cold starts without burning quota.
      await resyncYouTubeChannelStats();
    })();
    // If boot fails (e.g. a transient cold-start DB error on serverless), do NOT
    // cache the rejection: reset bootPromise so the next request retries instead of
    // every request on this container failing forever. The original promise still
    // rejects for the in-flight request so the caller can surface a clean error.
    bootPromise.catch(() => {
      bootPromise = null;
    });
  }
  return bootPromise;
}

export function createApiExpressApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());
  app.use(attachUserIfPresent);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'GEN V', timestamp: new Date().toISOString() });
  });

  app.use('/api', foundersRouter);
  app.use('/api', authRouter);
  app.use('/api', onboardingRouter);
  app.use('/api', creatorRouter);
  app.use('/api', communityRouter);
  app.use('/api', podLeaderRouter);
  app.use('/api', adminRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Requested API endpoint does not exist.' });
  });

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[GEN V API Error]:', err?.message || err);
    res.status(500).json({
      error: 'Something unexpected happened while processing your request. Please try again.',
    });
  });

  return app;
}
