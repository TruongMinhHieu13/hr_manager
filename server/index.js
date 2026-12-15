import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import apiRouter from './routes.js';
import { pool } from './db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

// Middleware
app.use((req, res, next) => {
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const appUrlOrigin = (() => {
    try {
      return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
    } catch {
      return '';
    }
  })();

  return cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      try {
        const parsed = new URL(origin);
        const matchesHost = Boolean(hostHeader && parsed.host.toLowerCase() === hostHeader);
        const matchesAppUrl = Boolean(appUrlOrigin && parsed.origin === appUrlOrigin);
        const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
        return callback(null, matchesHost || matchesAppUrl || isLocal);
      } catch {
        return callback(null, false);
      }
    },
    credentials: true,
  })(req, res, next);
});
// Cho phép payload JSON lớn đến 50MB (đáp ứng ảnh thẻ dạng base64 khi import/chụp ảnh)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Middleware chống cache cho toàn bộ file mẫu (Excel, CSV, Word) và HTML
const setNoCacheHeaders = (res, filePath) => {
  const lower = (filePath || '').toLowerCase();
  if (
    lower.endsWith('.html') ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.csv') ||
    lower.endsWith('.docx') ||
    lower.includes('template')
  ) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Surrogate-Control', 'no-store');
  }
};

// Static files (Templates & Assets)
app.use(express.static(path.join(__dirname, '..', 'public'), { setHeaders: setNoCacheHeaders }));

// Health check (lazy DB check only on incoming request, never at startup)
app.get('/api/health', async (_req, res) => {
  try {
    const dbTest = await pool.query('SELECT NOW() AS now');
    res.json({
      status: 'ok',
      dbTime: dbTest.rows[0]?.now || new Date().toISOString(),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[Health] Database check failed:', err);
    res.status(503).json({
      status: 'error',
      error: 'Service temporarily unavailable.',
    });
  }
});

// API Routes
app.use('/api', apiRouter);

async function startServer() {
  try {
    if (isProd) {
      app.use(express.static(path.join(__dirname, '..', 'dist'), { setHeaders: setNoCacheHeaders }));
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.setHeader('Surrogate-Control', 'no-store');
        res.sendFile(path.join(__dirname, '..', 'dist', 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: process.env.DISABLE_HMR !== 'true',
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[VietSun HRM] Running at: http://0.0.0.0:${PORT}`);
    });
  } catch (err) {
    console.error('[Server] Lỗi khởi động server:', err);
    process.exit(1);
  }
}

startServer();
