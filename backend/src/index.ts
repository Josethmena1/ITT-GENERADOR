import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { generalRateLimiter } from './middleware/rateLimit.js';
import { adminRouter } from './routes/admin.routes.js';
import { aiRouter } from './routes/ai.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { reportsRouter } from './routes/reports.routes.js';

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const hostStr = Array.isArray(host) ? host[0] : host;
    const isSameOrigin =
      Boolean(origin && hostStr) &&
      (origin === `https://${hostStr}` || origin === `http://${hostStr}`);
    const allowed = !origin || origin === env.FRONTEND_URL || isSameOrigin;
    callback(null, {
      origin: allowed,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    });
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(generalRateLimiter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'itt-generador-backend' });
});

app.use('/api/auth', authRouter);
app.use('/api/reports', reportsRouter);
app.use('/api/ai', aiRouter);
app.use('/api/admin', adminRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Recurso no encontrado.' });
});

app.use(
  (
    _err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.status(500).json({
      error: 'Ocurrió un error inesperado en el servidor. Intenta de nuevo en unos instantes.',
    });
  }
);

app.listen(env.PORT, () => {
  console.log(`✅ ITT GENERADOR Backend escuchando en http://localhost:${env.PORT}`);
});
