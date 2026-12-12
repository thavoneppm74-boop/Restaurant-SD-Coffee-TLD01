import express from 'express';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

let buildState = fs.existsSync(indexHtmlPath) ? 'ready' : 'idle';
let buildErrorMsg = '';

function ensureDistBuildInBackground() {
  if (fs.existsSync(indexHtmlPath)) {
    buildState = 'ready';
    return;
  }
  if (buildState === 'building') {
    return;
  }
  buildState = 'building';
  buildErrorMsg = '';
  console.log('dist/index.html not found; starting background vite build...');

  const viteCli = path.join(__dirname, 'node_modules', 'vite', 'bin', 'vite.js');
  const cmd = fs.existsSync(viteCli) ? process.execPath : 'npx';
  const args = fs.existsSync(viteCli) ? [viteCli, 'build'] : ['vite', 'build'];

  try {
    const child = spawn(cmd, args, {
      cwd: __dirname,
      stdio: 'inherit',
      env: process.env,
    });
    child.on('error', (err) => {
      buildState = 'failed';
      buildErrorMsg = err instanceof Error ? err.message : String(err);
      console.error('Background vite build spawn error:', buildErrorMsg);
    });
    child.on('exit', (code) => {
      if (code === 0 && fs.existsSync(indexHtmlPath)) {
        buildState = 'ready';
        console.log('Background vite build completed.');
      } else {
        buildState = 'failed';
        buildErrorMsg = `vite build exited with code ${code}`;
        console.error('Background vite build failed:', buildErrorMsg);
      }
    });
  } catch (err) {
    buildState = 'failed';
    buildErrorMsg = err instanceof Error ? err.message : String(err);
    console.error('Failed to trigger background vite build:', buildErrorMsg);
  }
}

const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');

app.get(['/healthz', '/health', '/_ah/health'], (_req, res) => {
  res.status(200).json({ ok: true, buildState });
});

app.get('/api/network-info', (_req, res) => {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const isV4 = net.family === 'IPv4' || String(net.family) === '4';
      if (isV4 && !net.internal && net.address) {
        ips.push(net.address);
      }
    }
  }
  res.status(200).json({ ips, port });
});

app.use(
  express.static(distDir, {
    index: false,
    setHeaders(res, filePath) {
      const normalized = filePath.replace(/\\/g, '/');
      if (
        normalized.endsWith('/index.html') ||
        normalized.endsWith('/sw.js') ||
        normalized.endsWith('/registerSW.js') ||
        normalized.endsWith('/manifest.webmanifest')
      ) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (normalized.includes('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
  }),
);

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return next();
  }
  if (req.path.startsWith('/assets/')) {
    return res.status(404).send('Not Found');
  }
  if (!fs.existsSync(indexHtmlPath)) {
    if (buildState === 'idle') {
      ensureDistBuildInBackground();
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (buildState === 'failed') {
      return res.status(500).send(`Application build failed: ${buildErrorMsg}`);
    }
    return res
      .status(200)
      .type('html')
      .send(
        '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="refresh" content="2"><title>Starting...</title></head><body style="font-family:sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#FAF7F2;color:#14532D;"><div>Preparing application, please wait...</div></body></html>',
      );
  }
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  return res.sendFile(indexHtmlPath);
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Restaurant and SD Coffee TLD server listening on http://0.0.0.0:${port}`);
  if (!fs.existsSync(indexHtmlPath)) {
    ensureDistBuildInBackground();
  }
});

const shutdown = () => {
  server.close(() => process.exit(0));
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
