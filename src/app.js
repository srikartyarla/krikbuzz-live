const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const { buildCorsOptions } = require('./config/cors');
const { IS_PROD } = require('./config/environment');
const { errorHandler } = require('./middlewares/error.middleware');
const authRoutes = require('./routes/auth.routes');
const matchRoutes = require('./routes/match.routes');
const predictionRoutes = require('./routes/prediction.routes');
const { router: chatRoutes } = require('./routes/chat.routes');
const aiRoutes = require('./routes/ai.routes');

function resolveFrontendDir() {
  const reactDistDir = path.join(__dirname, '../client/dist');
  if (fs.existsSync(path.join(reactDistDir, 'index.html'))) {
    return reactDistDir;
  }
  if (IS_PROD) {
    throw new Error('React production build not found at client/dist/index.html. Run `npm run build` first.');
  }
  return path.join(__dirname, '../public');
}

function createApp() {
  const app = express();
  const frontendDir = resolveFrontendDir();

  // Trust immediate reverse proxy hop (e.g. Render) so req.ip reflects actual client IP for rate limiting
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(cors(buildCorsOptions()));
  app.use(express.json({ limit: '100kb' }));
  app.use(express.static(frontendDir));

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      uptime: Math.round(process.uptime()),
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/matches', matchRoutes);
  app.use('/api/matches', predictionRoutes);
  app.use('/api/matches', chatRoutes);
  app.use('/api/matches', aiRoutes);

  app.use('/api', (req, res) => {
    res.status(404).json({
      success: false,
      error: `API route not found: ${req.method} ${req.originalUrl}`,
      message: `API route not found: ${req.method} ${req.originalUrl}`
    });
  });

  app.use(errorHandler);

  app.get('*', (req, res) => {
    res.sendFile(path.join(frontendDir, 'index.html'));
  });

  return app;
}

module.exports = { createApp };
