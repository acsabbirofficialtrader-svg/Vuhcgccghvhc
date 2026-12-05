import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { attachAuth } from './server/authMiddleware.ts';
import { setupLiveVoiceWebSocket } from './server/liveVoice.ts';
import { authRouter } from './server/routes/auth.ts';
import { builderRouter, publishedSiteRouter } from './server/routes/builder.ts';
import { chatRouter } from './server/routes/chat.ts';
import { filesRouter } from './server/routes/files.ts';
import { mediaRouter } from './server/routes/media.ts';
import { settingsRouter } from './server/routes/settings.ts';

dotenv.config({ override: true });

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'display-capture=(*), microphone=(*), camera=(*)');
    next();
  });

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));
  app.use(attachAuth);

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      app: 'Mafia AI',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.use('/api', authRouter);
  app.use('/api', builderRouter);
  app.use('/api', settingsRouter);
  app.use('/api', filesRouter);
  app.use('/api', chatRouter);
  app.use('/api', mediaRouter);
  app.use('/', publishedSiteRouter);

  const httpServer = http.createServer(app);
  setupLiveVoiceWebSocket(httpServer);

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/p/')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Mafia AI server running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mafia AI server:', err);
  process.exit(1);
});
