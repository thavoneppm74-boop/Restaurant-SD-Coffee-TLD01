import 'dotenv/config';
import express from 'express';
import http from 'http';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');
const isProduction = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------
// Server-Side Gemini Clients (Module Scope)
// ---------------------------------------------------------
function getGeminiApiKey(): string {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

const ai = new GoogleGenAI({
  apiKey: getGeminiApiKey(),
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Audio transcription (gemini-3.5-transcribe) and TTS (gemini-3.8-flash-lite-tts) require v1beta
const audioAi = new GoogleGenAI({
  apiKey: getGeminiApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Live API (gemini-4-live) requires v1beta
const liveAi = new GoogleGenAI({
  apiKey: getGeminiApiKey(),
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = msg.toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit')
  );
}

// Preset Gemini voices separated cleanly by Male / Female
function resolvePresetVoice(gender?: string, explicitVoice?: string): string {
  if (explicitVoice && explicitVoice.trim()) return explicitVoice.trim();
  return gender === 'male' ? 'Puck' : 'Kore';
}

// ---------------------------------------------------------
// Security Guardrail: Block About System / System Update UI & Voice Commands
// ---------------------------------------------------------
const FORBIDDEN_SYSTEM_PATTERNS = [
  'ກ່ຽວກັບລະບົບ',
  'ປັບປຸງລະບົບ',
  'ອັບເດດລະບົບ',
  'ອັບເກຣດລະບົບ',
  'about system',
  'system update',
  'system upgrade',
  'update system',
  'upgrade system',
  'system info',
];

function containsForbiddenSystemCommand(text: string): boolean {
  const lower = String(text || '').toLowerCase();
  return FORBIDDEN_SYSTEM_PATTERNS.some((p) => lower.includes(p));
}

// ---------------------------------------------------------
// Production Dist Builder (kept compatible with Windows / standalone host)
// ---------------------------------------------------------
let buildState = fs.existsSync(indexHtmlPath) ? 'ready' : 'idle';
let buildErrorMsg = '';

function ensureDistBuildInBackground() {
  if (fs.existsSync(indexHtmlPath)) {
    buildState = 'ready';
    return;
  }
  if (buildState === 'building') return;
  buildState = 'building';
  buildErrorMsg = '';
  console.log('dist/index.html not found; starting background vite build...');

  const viteCli = path.join(__dirname, 'node_modules', 'vite', 'bin', 'vite.js');
  const cmd = fs.existsSync(viteCli) ? process.execPath : 'npx';
  const args = fs.existsSync(viteCli) ? [viteCli, 'build'] : ['vite', 'build'];

  try {
    const child = spawn(cmd, args, { cwd: __dirname, stdio: 'inherit', env: process.env });
    child.on('error', (err) => {
      buildState = 'failed';
      buildErrorMsg = err instanceof Error ? err.message : String(err);
    });
    child.on('exit', (code) => {
      if (code === 0 && fs.existsSync(indexHtmlPath)) {
        buildState = 'ready';
      } else {
        buildState = 'failed';
        buildErrorMsg = `vite build exited with code ${code}`;
      }
    });
  } catch (err) {
    buildState = 'failed';
    buildErrorMsg = err instanceof Error ? err.message : String(err);
  }
}

// ---------------------------------------------------------
// LAN & Local Bridge State (preserved from server.mjs)
// ---------------------------------------------------------
function getRankedLanInterfaces() {
  const nets = os.networkInterfaces();
  const entries: Array<{ ip: string; name: string; isUsb: boolean; isVirtual: boolean; score: number }> = [];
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
      if (!isV4 || net.internal || !addr || addr.startsWith('169.254.')) continue;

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
  const seen = new Set<string>();
  return entries.filter((entry) => {
    if (seen.has(entry.ip)) return false;
    seen.add(entry.ip);
    return true;
  });
}

const localBridgeState = {
  updatedAtMs: 0,
  branches: [] as unknown[],
  settingsSummary: null as unknown,
  customerDisplays: {} as Record<string, unknown>,
  kitchenTickets: [] as Array<Record<string, unknown>>,
  publicTables: [] as unknown[],
  tableReservations: [] as unknown[],
  productsSummary: [] as unknown[],
  pendingKdsActions: [] as Array<{
    id: string;
    ticketId: string;
    status: string;
    printed?: boolean;
    createdAtMs: number;
  }>,
};

// ---------------------------------------------------------
// Express Application
// ---------------------------------------------------------
const app = express();
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');
app.use(express.json({ limit: '10mb' }));

app.get(['/healthz', '/health', '/_ah/health'], (_req, res) => {
  res.status(200).json({ ok: true, buildState, geminiConfigured: Boolean(getGeminiApiKey()) });
});

app.get('/api/network-info', (_req, res) => {
  const interfaces = getRankedLanInterfaces();
  const ips = interfaces.map((e) => e.ip);
  res.status(200).json({ ips, interfaces, port, localBridgeAvailable: true });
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
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  if (Array.isArray(body.branches)) localBridgeState.branches = body.branches;
  if (body.settingsSummary && typeof body.settingsSummary === 'object') {
    localBridgeState.settingsSummary = body.settingsSummary;
  }
  if (
    body.customerDisplay &&
    typeof body.customerDisplay === 'object' &&
    (body.customerDisplay as Record<string, unknown>).branchId
  ) {
    const cd = body.customerDisplay as Record<string, unknown>;
    localBridgeState.customerDisplays[String(cd.branchId)] = cd;
  }
  if (body.customerDisplays && typeof body.customerDisplays === 'object') {
    for (const [k, v] of Object.entries(body.customerDisplays as Record<string, unknown>)) {
      if (v && typeof v === 'object') localBridgeState.customerDisplays[k] = v;
    }
  }
  if (Array.isArray(body.kitchenTickets)) {
    localBridgeState.kitchenTickets = body.kitchenTickets as Array<Record<string, unknown>>;
  }
  if (Array.isArray(body.publicTables)) localBridgeState.publicTables = body.publicTables;
  if (Array.isArray(body.tableReservations)) localBridgeState.tableReservations = body.tableReservations;
  if (Array.isArray(body.productsSummary)) localBridgeState.productsSummary = body.productsSummary;
  localBridgeState.updatedAtMs = Date.now();
  res.status(200).json({
    ok: true,
    updatedAtMs: localBridgeState.updatedAtMs,
    pendingKdsActions: localBridgeState.pendingKdsActions,
  });
});

app.post('/api/local-bridge/kds-action', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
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
  localBridgeState.kitchenTickets = localBridgeState.kitchenTickets.map((t) =>
    t && t.id === ticketId ? { ...t, status, printed: printed ?? t.printed } : t,
  );
  localBridgeState.updatedAtMs = Date.now();
  return res.status(200).json({ ok: true, action });
});

app.post('/api/local-bridge/ack-actions', (req, res) => {
  const ids = Array.isArray((req.body as Record<string, unknown>)?.ids)
    ? new Set(((req.body as Record<string, unknown>).ids as unknown[]).map(String))
    : new Set<string>();
  if (ids.size > 0) {
    localBridgeState.pendingKdsActions = localBridgeState.pendingKdsActions.filter((a) => !ids.has(a.id));
  }
  res.status(200).json({ ok: true, remaining: localBridgeState.pendingKdsActions.length });
});

// ---------------------------------------------------------
// AI Voice Assistant Endpoints (gemini-3.5-flash-lite, gemini-3.5-transcribe, gemini-3.8-flash-lite-tts)
// ---------------------------------------------------------

const VOICE_COMMAND_SCHEMA = {
  type: 'object',
  properties: {
    replyText: {
      type: 'string',
      description: 'Natural, friendly, concise Lao (or English matching user) spoken reply to read back aloud.',
    },
    needsClarification: {
      type: 'boolean',
      description: 'True if waiting for user answer (e.g., missing table/size or cash received confirmation).',
    },
    shouldSleepAfterReply: {
      type: 'boolean',
      description: 'True only if the user explicitly asked assistant to rest / sleep ("ພັກຜ່ອນ", "ນອນກ່ອນ").',
    },
    blockedSystemCommand: {
      type: 'boolean',
      description: 'True if user asked to open or change About System / System Update ("ກ່ຽວກັບລະບົບ" / "ປັບປຸງລະບົບ").',
    },
    pendingQuestionType: {
      type: 'string',
      enum: ['none', 'need_table', 'need_size', 'confirm_cash_and_transfer', 'confirm_create_menu', 'confirm_credit_customer'],
    },
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [
              'none',
              'navigate',
              'open_launcher',
              'open_customer_display',
              'open_split_screens',
              'open_online_store',
              'select_table',
              'select_takeaway',
              'select_category',
              'add_items_to_table',
              'remove_item',
              'send_kitchen',
              'read_bill',
              'read_daily_sales',
              'request_checkout_confirmation',
              'checkout_payment',
              'save_credit_bill',
              'settle_credit_bill',
              'create_menu_item',
              'edit_menu_item',
              'create_category',
              'edit_category',
              'delete_category',
              'create_table',
              'edit_table',
              'delete_table',
              'approve_online_order',
              'approve_reservation',
              'enroll_member',
              'check_inventory_stock',
              'click_button',
              'sleep_assistant',
            ],
          },
          targetModule: { type: 'string' },
          tableQuery: { type: 'string' },
          isTakeaway: { type: 'boolean' },
          categoryName: { type: 'string' },
          buttonLabel: { type: 'string' },
          readDetailed: { type: 'boolean' },
          orderId: { type: 'string' },
          reservationId: { type: 'string' },
          enrollMember: { type: 'boolean' },
          verifyPayment: { type: 'boolean' },
          productQuery: { type: 'string' },
          ingredientQuery: { type: 'string' },
          customerName: { type: 'string' },
          customerPhone: { type: 'string' },
          paymentMethod: { type: 'string', enum: ['cash', 'bank_transfer', 'qr', 'mixed', 'credit'] },
          cashAmount: { type: 'number' },
          transferAmount: { type: 'number' },
          creditAmount: { type: 'number' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                productId: { type: 'string' },
                productName: { type: 'string' },
                qty: { type: 'number' },
                sizeName: { type: 'string' },
                note: { type: 'string' },
                unitPrice: { type: 'number' },
              },
              required: ['productName', 'qty'],
            },
          },
          newNameLo: { type: 'string' },
          newNameEn: { type: 'string' },
          newPrice: { type: 'number' },
          oldName: { type: 'string' },
          station: { type: 'string', enum: ['kitchen', 'bar', 'dessert'] },
          seats: { type: 'number' },
          zoneLo: { type: 'string' },
        },
        required: ['type'],
      },
    },
  },
  required: ['replyText', 'actions'],
};

app.post('/api/ai/transcribe', async (req, res) => {
  if (!getGeminiApiKey()) {
    return res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
  }
  const body = (req.body || {}) as { audioBase64?: string; mimeType?: string; assistantName?: string };
  const audioBase64 = String(body.audioBase64 || '').trim();
  const mimeType = String(body.mimeType || 'audio/wav').trim();
  if (!audioBase64) {
    return res.status(400).json({ error: 'Missing audioBase64 payload' });
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: audioBase64,
          mime_type: mimeType,
        },
        {
          type: 'text',
          text: `Transcribe the spoken audio accurately into Lao (or Thai/English words spoken). Preserve restaurant terms like "${body.assistantName || 'ເຄົາເຕີ້'}", "ໂຕະ 1", "ເຝີ", "ເຂົ້າປຽກ", "ໝີ່ຈິນ", "ຊື້ກັບບ້ານ", "ໄລ່ເງິນ", "ຈ່າຍສົດ", "ໂອນ", "ຕິດໜີ້", "ພັກຜ່ອນ". Output only the transcript text.`,
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text || '').trim();
    return res.status(200).json({ transcript });
  } catch (err) {
    if (isQuotaError(err)) {
      return res.status(429).json({
        error: 'Gemini transcription quota temporarily reached.',
        quotaExceeded: true,
      });
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('/api/ai/transcribe error:', msg);
    return res.status(500).json({ error: msg });
  }
});

app.post('/api/ai/voice-command', async (req, res) => {
  const body = (req.body || {}) as {
    transcript?: string;
    assistantName?: string;
    lang?: string;
    conversationHistory?: Array<{ role: 'user' | 'assistant'; text: string }>;
    storeContext?: Record<string, unknown>;
  };

  const transcript = String(body.transcript || '').trim();
  if (!transcript) {
    return res.status(400).json({ error: 'Empty voice transcript' });
  }

  if (containsForbiddenSystemCommand(transcript)) {
    return res.status(200).json({
      replyText:
        body.lang === 'en'
          ? 'Sorry, access to About System or System Update is restricted and blocked for security.'
          : 'ຂໍອະໄພ! ຄຳສັ່ງເຂົ້າ "ກ່ຽວກັບລະບົບ" ຫຼື "ປັບປຸງລະບົບ" ຖືກບລັອກເພື່ອຄວາມປອດໄພ.',
      blockedSystemCommand: true,
      needsClarification: false,
      shouldSleepAfterReply: false,
      actions: [],
    });
  }

  if (!getGeminiApiKey()) {
    return res.status(503).json({ error: 'Gemini API key is not configured on the server.' });
  }

  const assistantName = String(body.assistantName || 'ເຄົາເຕີ້').trim();
  const historyLines = (body.conversationHistory || [])
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'User' : assistantName}: ${m.text}`)
    .join('\n');

  const systemInstruction = `You are "${assistantName}", an ultra-fast, warm, natural Lao Restaurant & Cafe counter staff managing the entire POS system for "Restaurant and SD Coffee TLD".
Speak like real counter staff talking with the shop owner: brisk, warm, natural spoken Lao (1-2 short crisp sentences for rush hour!).
Handle ALL 3 customer flows seamlessly:
1) Dine-in multi-table rapid sequence ("ໂຕະ 1 ເຝີ 2 ແລ້ວໂຕະ 2 ກາເຟເຢັນ 1" or back-to-back table switches),
2) Walk-in Takeaway ("ຊື້ກັບບ້ານ"),
3) Incoming Online Orders & Table Bookings: when asked to confirm/accept or enroll member, emit approve_online_order / approve_reservation (with enrollMember=true if owner agrees to add to Loyalty Members!) or enroll_member.
Also answer Inventory/Ingredient stock questions ("ວັດຖຸດິບອັນໃດໝົດ ອັນໃດຍັງ / ເມນູໃດຍັງເຮັດໄດ້?") using check_inventory_stock and live storeContext stock data!
For mixed cash+transfer+credit checkout, first emit request_checkout_confirmation to verify cash counted & transfer confirmed, then checkout_payment once confirmed.
CRITICAL SECURITY RULE: If user mentions "ກ່ຽວກັບລະບົບ" (About System) or "ປັບປຸງລະບົບ" (System Update/Upgrade), set blockedSystemCommand=true, actions=[], and refuse politely immediately.
If user says to rest/sleep ("ພັກຜ່ອນ", "ນອນກ່ອນ"), emit sleep_assistant and set shouldSleepAfterReply=true.`;

  const promptText = `STORE CONTEXT JSON:
${JSON.stringify(body.storeContext || {}, null, 0).slice(0, 12000)}

RECENT CONVERSATION:
${historyLines || '(none)'}

CURRENT USER UTTERANCE:
"${transcript}"

Parse intent carefully and return valid JSON matching the schema.`;

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: systemInstruction,
      input: promptText,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: VOICE_COMMAND_SCHEMA,
      },
      generation_config: {
        thinking_level: 'minimal',
        temperature: 0.2,
      },
      store: false,
    });

    const raw = (interaction.output_text || '{}').trim();
    const parsed = JSON.parse(raw);
    if (parsed.blockedSystemCommand) {
      parsed.actions = [];
    }
    return res.status(200).json(parsed);
  } catch (err) {
    if (isQuotaError(err)) {
      return res.status(429).json({
        error: 'Gemini voice command quota temporarily reached. Please retry in 20s.',
        quotaExceeded: true,
      });
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('/api/ai/voice-command error:', msg);
    return res.status(500).json({ error: msg });
  }
});

// Streaming TTS endpoint (audio/l16 24kHz PCM streamed cleanly over chunked binary or NDJSON/SSE)
app.post('/api/ai/tts', async (req, res) => {
  if (!getGeminiApiKey()) {
    return res.status(503).json({ error: 'Gemini API key is not configured.' });
  }
  const body = (req.body || {}) as {
    text?: string;
    voiceGender?: 'female' | 'male';
    voiceName?: string;
    stream?: boolean;
  };
  const text = String(body.text || '').trim();
  if (!text) return res.status(400).json({ error: 'Missing text for TTS' });

  const voice = resolvePresetVoice(body.voiceGender, body.voiceName);

  try {
    if (body.stream !== false) {
      const stream = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: text,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice }],
        },
        stream: true,
        store: false,
      });

      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Transfer-Encoding', 'chunked');

      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta?.type === 'audio' && event.delta.data) {
          res.write(`${JSON.stringify({ pcmBase64: event.delta.data, sampleRate: 24000 })}\n`);
        }
      }
      res.end();
      return;
    }

    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: text,
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ voice }],
      },
      store: false,
    });
    const audioData = interaction.output_audio?.data || '';
    return res.status(200).json({ wavBase64: audioData, mimeType: 'audio/wav' });
  } catch (err) {
    if (isQuotaError(err)) {
      return res.status(429).json({ error: 'TTS quota temporarily reached.', quotaExceeded: true });
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('/api/ai/tts error:', msg);
    if (!res.headersSent) {
      return res.status(500).json({ error: msg });
    }
    res.end();
  }
});

// Bank Transfer Slip Verification via gemini-3.5-flash-lite (replaces gemini-4-hydrogen)
app.post('/api/ai/verify-slip', async (req, res) => {
  if (!getGeminiApiKey()) {
    return res.status(503).json({ error: 'Gemini API key is not configured.' });
  }
  const body = (req.body || {}) as {
    imageBase64?: string;
    mimeType?: string;
    expectedAmount?: number;
    expectedCurrency?: string;
    lang?: string;
  };
  const imageBase64 = String(body.imageBase64 || '').trim();
  const mimeType = String(body.mimeType || 'image/jpeg').trim();
  if (!imageBase64) return res.status(400).json({ error: 'Missing bank slip image.' });

  const schema = {
    type: 'object',
    properties: {
      isValidBankSlip: { type: 'boolean' },
      detectedBank: { type: 'string' },
      detectedAmount: { type: 'number' },
      detectedCurrency: { type: 'string' },
      referenceNumber: { type: 'string' },
      transactionTime: { type: 'string' },
      matchesExpectedAmount: { type: 'boolean' },
      summaryLo: { type: 'string' },
    },
    required: ['isValidBankSlip', 'detectedAmount', 'matchesExpectedAmount', 'summaryLo'],
  };

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: [
        {
          type: 'text',
          text: `Inspect this bank transfer receipt image (such as BCEL One, LDB Trust, JDB, Phongsavanh, APB, Thai QR, etc.). Expected payment is around ${body.expectedAmount || 0} ${body.expectedCurrency || 'LAK'}. Extract bank name, transferred numeric amount, currency, reference code, time, and whether amount >= expected amount. Summarize clearly in Lao.`,
        },
        {
          type: 'image',
          data: imageBase64,
          mime_type: mimeType,
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      generation_config: { thinking_level: 'low' },
      store: false,
    });

    const parsed = JSON.parse((interaction.output_text || '{}').trim());
    return res.status(200).json(parsed);
  } catch (err) {
    if (isQuotaError(err)) {
      return res.status(429).json({ error: 'Slip check quota temporarily reached.', quotaExceeded: true });
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error('/api/ai/verify-slip error:', msg);
    return res.status(500).json({ error: msg });
  }
});

// ---------------------------------------------------------
// Live WebSocket Bridge (gemini-4-live on v1beta)
// ---------------------------------------------------------
const LIVE_POS_TOOLS: FunctionDeclaration[] = [
  {
    name: 'execute_pos_voice_intent',
    description:
      'Execute any POS / Kitchen / Online Order / Table Reservation / Member Loyalty / Inventory Check / Checkout / Menu / Category / Table / Navigation command immediately. NEVER call for About System or System Update.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionJson: {
          type: Type.STRING,
          description:
            'JSON string: { blockedSystemCommand?: boolean, actions: Array<{ type: string, tableQuery?: string, isTakeaway?: boolean, categoryName?: string, targetModule?: string, readDetailed?: boolean, orderId?: string, reservationId?: string, enrollMember?: boolean, verifyPayment?: boolean, productQuery?: string, ingredientQuery?: string, customerName?: string, customerPhone?: string, paymentMethod?: string, cashAmount?: number, transferAmount?: number, creditAmount?: number, newNameLo?: string, newNameEn?: string, newPrice?: number, oldName?: string, station?: string, seats?: number, zoneLo?: string, items?: Array<{ productName: string, qty: number, sizeName?: string, note?: string, unitPrice?: number }> }> }',
        },
      },
      required: ['actionJson'],
    },
  },
];

function setupLiveWebSocket(server: http.Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/api/voice-live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    if (!getGeminiApiKey()) {
      clientWs.send(JSON.stringify({ type: 'error', message: 'Missing GEMINI_API_KEY' }));
      clientWs.close();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const assistantName = reqUrl.searchParams.get('name') || 'ເຄົາເຕີ້';
    const voiceGender = reqUrl.searchParams.get('gender') || 'female';
    const voiceName = resolvePresetVoice(voiceGender, reqUrl.searchParams.get('voice') || undefined);

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let isClosing = false;

    const sendSafe = (payload: unknown) => {
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const systemInstruction = `You are "${assistantName}", a fast, natural, real-time Lao counter staff member running the entire POS & restaurant system for "Restaurant and SD Coffee TLD".
RULES FOR FAST HUMAN VOICE CONVERSATION:
- Talk purely like a sharp, helpful colleague in natural spoken Lao! Keep normal replies to ONE short brisk sentence (especially during busy rush-hour ordering from table to table, e.g. "ໂຕະ 1 ເຝີ 2 ຖ້ວຍ ລົງບິນແລ້ວ! ຕໍ່ເລີຍເຈົ້າ!") unless the owner asks to read a detailed list or explain inventory stock.
- Support instant barge-in: if the owner interrupts to add another table ("ໂຕະ 2 ກາເຟເຢັນ 1"), immediately stop talking, execute the tool, and confirm fast!
- Full store control via execute_pos_voice_intent:
  * Dine-in multi-table orders & table-to-table switching ("ໂຕະ 1 ... ຕໍ່ໂຕະ 3 ...")
  * Walk-in Takeaway ("ຊື້ກັບບ້ານ")
  * Online Orders & Table Bookings: announce customer name, items, stock availability; confirm & enroll into Loyalty Members on owner approval (approve_online_order, approve_reservation, enroll_member)
  * Inventory & Recipe Knowledge: explain clearly which raw ingredients are out/low/in stock and what dishes can still be served (check_inventory_stock)
  * Kitchen send (send_kitchen), Bill readback (read_bill), Daily Sales (read_daily_sales), Mixed Cash+Transfer+Credit Checkout (verify cash counted & transfer confirmed first), Credit bills & settlement, Menu/Category/Table CRUD, Navigation & 3-Screen Split
  * Rest/Sleep ("ພັກຜ່ອນ") -> execute sleep_assistant right after saying a brief warm goodbye.
- HARD SECURITY RULE: NEVER open or touch "ກ່ຽວກັບລະບົບ" (About System) or "ປັບປຸງລະບົບ" (System Update). Refuse politely immediately without tools.`;

      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: LIVE_POS_TOOLS }],
          systemInstruction,
        },
        callbacks: {
          onmessage: (message: LiveServerMessage) => {
            if (isClosing) return;
            const sc = message.serverContent;
            if (sc?.inputTranscription?.text) {
              sendSafe({ type: 'inputTranscript', text: sc.inputTranscription.text });
            }
            if (sc?.outputTranscription?.text) {
              sendSafe({ type: 'outputTranscript', text: sc.outputTranscription.text });
            }
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (sc?.interrupted) {
              sendSafe({ type: 'interrupted' });
            }
            if (sc?.turnComplete) {
              sendSafe({ type: 'turnComplete' });
            }
            for (const call of message.toolCall?.functionCalls ?? []) {
              sendSafe({
                type: 'toolCall',
                id: call.id,
                name: call.name,
                args: call.args || {},
              });
            }
          },
          onerror: (err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err || 'Live API error');
            sendSafe({ type: 'error', quotaExceeded: isQuotaError(err), message: msg });
          },
          onclose: () => {
            sendSafe({ type: 'closed' });
          },
        },
      });

      sendSafe({ type: 'ready', voiceName });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      sendSafe({ type: 'error', quotaExceeded: isQuotaError(err), message: msg });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || isClosing) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          systemInstruction?: string;
          functionResponses?: Array<{ id?: string; name?: string; response: Record<string, unknown> }>;
        };
        if (msg.type === 'audio' && msg.audio) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'text' && msg.text) {
          if (containsForbiddenSystemCommand(msg.text)) {
            sendSafe({
              type: 'blocked',
              message: 'ຂໍອະໄພ! ຄຳສັ່ງເຂົ້າ "ກ່ຽວກັບລະບົບ" ຫຼື "ປັບປຸງລະບົບ" ຖືກບລັອກເພື່ອຄວາມປອດໄພ.',
            });
            return;
          }
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'context' && msg.systemInstruction) {
          liveSession.sendContextUpdate({ systemInstruction: msg.systemInstruction });
        } else if (msg.type === 'toolResponse' && Array.isArray(msg.functionResponses)) {
          liveSession.sendToolResponse({
            functionResponses: msg.functionResponses.map((r) => ({
              id: r.id,
              name: r.name,
              response: r.response,
            })),
          });
        }
      } catch {
        // ignore malformed frames
      }
    });

    clientWs.on('close', () => {
      isClosing = true;
      try {
        liveSession?.close();
      } catch {
        // ignore
      }
    });
  });
}

// ---------------------------------------------------------
// Vite Dev Middleware vs Static Production Serving
// ---------------------------------------------------------
async function startServer() {
  const server = http.createServer(app);
  setupLiveWebSocket(server);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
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
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/assets/')) return res.status(404).send('Not Found');
      if (!fs.existsSync(indexHtmlPath)) {
        if (buildState === 'idle') ensureDistBuildInBackground();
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
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`Restaurant and SD Coffee TLD server listening on http://0.0.0.0:${port}`);
    if (isProduction && !fs.existsSync(indexHtmlPath)) {
      ensureDistBuildInBackground();
    }
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

void startServer();
