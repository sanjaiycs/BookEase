import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ensureSeeded } from './src/db/seed.ts';
import { authRouter } from './src/server/routes-auth.ts';
import { publicRouter } from './src/server/routes-public.ts';
import { businessRouter } from './src/server/routes-business.ts';
import { adminRouter, customerRouter } from './src/server/routes-admin-customer.ts';
import { runScheduledBookingMaintenance } from './src/server/services.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture raw body for Razorpay webhook HMAC verification
  app.use(
    express.json({
      limit: '2mb',
      verify: (req: any, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Security headers (no X-Frame-Options so AI Studio preview iframe works seamlessly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Lazy seed on first API call (no eager startup DB probe)
  app.use('/api', async (_req, res, next) => {
    try {
      await ensureSeeded();
      next();
    } catch (err) {
      console.error('Database initialization error:', err);
      res.status(503).json({ error: 'Service temporarily unavailable. Please try again shortly.' });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'BookEase' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/business', businessRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/admin', adminRouter);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BookEase server running on http://localhost:${PORT}`);
    // Background maintenance sweep every 15 minutes (releases expired holds & sends due reminders)
    setInterval(() => {
      runScheduledBookingMaintenance().catch((err) =>
        console.error('Scheduled maintenance failed:', err)
      );
    }, 15 * 60 * 1000).unref();
  });
}

startServer().catch((err) => {
  console.error('Failed to start BookEase server:', err);
  process.exit(1);
});
