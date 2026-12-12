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

function getRankedLanInterfaces() {
  const nets = os.networkInterfaces();
  const entries = [];
  for (const name of Object.keys(nets)) {
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('vethernet') ||
      lowerName.includes('wsl') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('vmware') ||
      lowerName.includes('virtualbox') ||
      lowerName.includes('docker') ||
      lowerName.includes('vbox');
    const isUsb =
      lowerName.includes('usb') ||
      lowerName.includes('rndis') ||
      lowerName.includes('tether') ||
      lowerName.includes('apple');

    for (const net of nets[name] || []) {
      const isV4 = net.family === 'IPv4' || String(net.family) === '4';
      const addr = net.address || '';
      if (!isV4 || net.internal || !addr) continue;
      // Exclude APIPA link-local addresses (169.254.x.x)
      if (addr.startsWith('169.254.')) continue;

      let score = 0;
      if (!isVirtual) score += 100;
      if (addr.startsWith('192.168.')) score += 50;
      else if (addr.startsWith('10.')) score += 30;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(addr)) score += 20;
      if (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan')) score += 15;
      if (lowerName.includes('ethernet') && !isVirtual) score += 12;
      if (isUsb) score += 10;

      entries.push({ ip: addr, name, isUsb, isVirtual, score });
    }
  }

  entries.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));
  const seen = new Set();
  const uniqueEntries = [];
  for (const entry of entries) {
    if (!seen.has(entry.ip)) {
      seen.add(entry.ip);
      uniqueEntries.push(entry);
    }
  }
  return uniqueEntries;
}

// In-memory Local Screen Bridge for Shop Wi-Fi & USB-tethered tablets (Screen 2 / 3 / 4 / Tables TV)
const localBridgeState = {
  updatedAtMs: 0,
  branches: [],
  settingsSummary: null,
  customerDisplays: {},
  kitchenTickets: [],
  publicTables: [],
  tableReservations: [],
  productsSummary: [],
  pendingKdsActions: [],
};

const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

app.get(['/healthz', '/health', '/_ah/health'], (_req, res) => {
  res.status(200).json({ ok: true, buildState });
});

app.get('/api/network-info', (_req, res) => {
  const interfaces = getRankedLanInterfaces();
  const ips = interfaces.map((e) => e.ip);
  res.status(200).json({
    ips,
    interfaces,
    port,
    localBridgeAvailable: true,
  });
});

app.get('/api/local-bridge/state', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.status(200).json({
    available: true,
    ready: localBridgeState.updatedAtMs > 0,
    ...localBridgeState,
  });
});

app.post('/api/local-bridge/push', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (Array.isArray(body.branches)) {
    localBridgeState.branches = body.branches;
  }
  if (body.settingsSummary && typeof body.settingsSummary === 'object') {
    localBridgeState.settingsSummary = body.settingsSummary;
  }
  if (body.customerDisplay && typeof body.customerDisplay === 'object' && body.customerDisplay.branchId) {
    localBridgeState.customerDisplays[String(body.customerDisplay.branchId)] = body.customerDisplay;
  }
  if (body.customerDisplays && typeof body.customerDisplays === 'object') {
    for (const [k, v] of Object.entries(body.customerDisplays)) {
      if (v && typeof v === 'object') {
        localBridgeState.customerDisplays[k] = v;
      }
    }
  }
  if (Array.isArray(body.kitchenTickets)) {
    localBridgeState.kitchenTickets = body.kitchenTickets;
  }
  if (Array.isArray(body.publicTables)) {
    localBridgeState.publicTables = body.publicTables;
  }
  if (Array.isArray(body.tableReservations)) {
    localBridgeState.tableReservations = body.tableReservations;
  }
  if (Array.isArray(body.productsSummary)) {
    localBridgeState.productsSummary = body.productsSummary;
  }
  localBridgeState.updatedAtMs = Date.now();
  res.status(200).json({
    ok: true,
    updatedAtMs: localBridgeState.updatedAtMs,
    pendingKdsActions: localBridgeState.pendingKdsActions,
  });
});

app.post('/api/local-bridge/kds-action', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const ticketId = typeof body.ticketId === 'string' ? body.ticketId.trim() : '';
  const status = typeof body.status === 'string' ? body.status.trim() : '';
  const printed = typeof body.printed === 'boolean' ? body.printed : undefined;

  if (!ticketId || !['pending', 'preparing', 'ready', 'cancelled'].includes(status)) {
    return res.status(400).json({ ok: false, error: 'Invalid KDS action payload' });
  }

  const action = {
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ticketId,
    status,
    printed,
    createdAtMs: Date.now(),
  };
  localBridgeState.pendingKdsActions = [...localBridgeState.pendingKdsActions.slice(-99), action];

  // Optimistic update in memory so all USB/Wi-Fi KDS tablets reflect immediately
  localBridgeState.kitchenTickets = localBridgeState.kitchenTickets.map((t) =>
    t && t.id === ticketId
      ? {
          ...t,
          status,
          printed: printed ?? t.printed,
        }
      : t,
  );
  localBridgeState.updatedAtMs = Date.now();

  return res.status(200).json({ ok: true, action });
});

app.post('/api/local-bridge/ack-actions', (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? new Set(req.body.ids.map(String)) : new Set();
  if (ids.size > 0) {
    localBridgeState.pendingKdsActions = localBridgeState.pendingKdsActions.filter((a) => !ids.has(a.id));
  }
  res.status(200).json({ ok: true, remaining: localBridgeState.pendingKdsActions.length });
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
