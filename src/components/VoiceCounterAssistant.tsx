import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  Moon,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  UserPlus,
  Volume2,
  Waves,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import type {
  Customer,
  DiningTable,
  MicDistanceMode,
  ModuleKey,
  OnlineOrder,
  Order,
  OrderLineItem,
  Product,
  TableReservation,
} from '../types/cafe';
import {
  computeOrderFinancials,
  convertCurrency,
  formatMoney,
  makeId,
  toLocalYMD,
} from '../utils/cafeMath';
import { autoTranslateTableZone } from '../constants/i18n';
import { translateLaoToEnglish } from '../utils/laoTranslator';
import { generateMenuItemImage } from '../utils/menuImageGenerator';
import {
  VoiceAudioEngine,
  encodePcm16AsWavBase64,
} from '../utils/voiceAudioEngine';
import {
  detectSleepPhrase,
  detectWakeOrDirectCommand,
  fuzzyMatchProduct,
  fuzzyMatchTable,
  isForbiddenSystemPhrase,
  matchSizeModifier,
  tryLocalVoiceParse,
  type ParsedVoiceAction,
  type ParsedVoiceResponse,
} from '../utils/voiceCommandParser';

type AssistantRuntimeState =
  | 'idle'
  | 'active'
  | 'listening'
  | 'processing'
  | 'speaking'
  | 'sleeping'
  | 'cooldown';

interface ChatTurn {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  ts: number;
}

interface PendingApprovalPrompt {
  kind: 'online_order' | 'reservation';
  id: string;
  number: string;
  customerName: string;
  customerPhone: string;
  branchId: string;
  itemsSummary: string;
  totalLabel?: string;
  stockNote: string;
  hasStockIssue: boolean;
}

interface BrowserSpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface BrowserSpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionEvent extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: BrowserSpeechRecognitionResult;
  };
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: Event & { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const VALID_MODULES: ReadonlySet<string> = new Set([
  'dashboard',
  'pos',
  'tables',
  'kds',
  'online_orders',
  'finance',
  'menu',
  'recipes',
  'inventory',
  'purchasing',
  'employees',
  'members',
  'reports',
  'settings',
]);

export function VoiceCounterAssistant() {
  const {
    lang,
    settings,
    effectiveBranchId,
    branches,
    categories,
    products,
    modifierGroups,
    ingredients,
    recipes,
    tables,
    orders,
    onlineOrders,
    tableReservations,
    customers,
    payments,
    accounts,
    firebaseUser,
    activeView,
    isLauncherOpen,
    setActiveView,
    openLauncher,
    closeLauncher,
    openScreenModal,
    openThreeSplitScreens,
    setAppSurface,
    openTableInPos,
    saveBusinessSettings,
    createOrUpdatePosOrder,
    sendOrderItemsToKitchen,
    recordOrderPayment,
    recordCreditOrder,
    settleCreditOrder,
    updateOnlineOrderStatus,
    confirmOnlineOrderCustomer,
    updateTableReservationStatus,
    saveCustomer,
    saveProduct,
    saveCategory,
    deleteCategory,
    saveTable,
    deleteTable,
    ensureDefaultBranchAccount,
    showToast,
  } = useCafe();

  const cfg = settings.voiceAssistantConfig;
  const assistantName = cfg?.assistantName?.trim() || 'ເຄົາເຕີ້';
  const voiceGender = cfg?.voiceGender === 'male' ? 'male' : 'female';
  const voiceName = cfg?.voiceName || (voiceGender === 'male' ? 'Puck' : 'Kore');
  const liveModeEnabled = cfg?.liveModeEnabled !== false;
  const autoSleepSeconds = Math.max(12, Number(cfg?.autoSleepSeconds || 35));

  const [micDistance, setMicDistance] = useState<MicDistanceMode>(cfg?.micDistance || 'medium');
  const [status, setStatus] = useState<AssistantRuntimeState>('idle');
  const [expanded, setExpanded] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [cooldownLeftSec, setCooldownLeftSec] = useState(0);
  const [liveConnected, setLiveConnected] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApprovalPrompt | null>(null);
  const [history, setHistory] = useState<ChatTurn[]>([]);

  // Active conversational context tracked across short utterances
  const lastFocusedOrderIdRef = useRef<string | null>(null);
  const pendingSleepAfterSpeechRef = useRef(false);
  const micActiveRef = useRef(false);
  const statusRef = useRef<AssistantRuntimeState>('idle');
  const lastInteractionMsRef = useRef<number>(Date.now());
  const silencePromptShownRef = useRef(false);
  const engineRef = useRef<VoiceAudioEngine | null>(null);
  const liveWsRef = useRef<WebSocket | null>(null);
  const cooldownUntilRef = useRef<number>(0);
  const pendingApprovalRef = useRef<PendingApprovalPrompt | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const lastSpeechTranscriptRef = useRef<{ text: string; ts: number }>({ text: '', ts: 0 });
  const lastWakeSpeechMsRef = useRef<number>(0);

  // Track incoming online orders & reservations so new ones trigger proactive voice alerts
  const watchersInitializedRef = useRef(false);
  const seenOnlineOrderIdsRef = useRef<Set<string>>(new Set());
  const seenReservationIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    pendingApprovalRef.current = pendingApproval;
  }, [pendingApproval]);

  useEffect(() => {
    if (cfg?.micDistance && cfg.micDistance !== micDistance) {
      setMicDistance(cfg.micDistance);
      engineRef.current?.setMicDistance(cfg.micDistance);
    }
  }, [cfg?.micDistance, micDistance]);

  // Check whether Gemini API key is configured on the server
  useEffect(() => {
    let active = true;
    fetch('/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { geminiConfigured?: boolean } | null) => {
        if (!active || !data) return;
        setGeminiConfigured(Boolean(data.geminiConfigured));
      })
      .catch(() => {
        if (active) setGeminiConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const appendTurn = useCallback((role: ChatTurn['role'], text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setHistory((prev) => [...prev.slice(-24), { id: makeId('vt'), role, text: clean, ts: Date.now() }]);
  }, []);

  const currentBranchId = useMemo(() => {
    if (effectiveBranchId && effectiveBranchId !== 'all') return effectiveBranchId;
    return branches[0]?.id || 'branch_vte';
  }, [branches, effectiveBranchId]);

  const branchAccounts = useMemo(
    () => accounts.filter((a) => a.branchId === currentBranchId || !a.branchId),
    [accounts, currentBranchId],
  );

  // Live stock & recipe feasibility calculator
  const computeStockSummary = useCallback(
    (branchIdOverride?: string) => {
      const targetBranch = branchIdOverride || currentBranchId;
      const activeIngs = ingredients.filter((i) => !i.isArchived);
      const ingMap = new Map(activeIngs.map((i) => [i.id, i]));

      const outIngredients: Array<{ id: string; nameLo: string; stock: number; unit: string }> = [];
      const lowIngredients: Array<{ id: string; nameLo: string; stock: number; unit: string }> = [];

      for (const ing of activeIngs) {
        const stock = Math.max(0, Number(ing.branchStocks?.[targetBranch] ?? 0));
        const label = ing.nameLo || ing.name;
        if (ing.kitchenStatus === 'out' || stock <= 0) {
          outIngredients.push({ id: ing.id, nameLo: label, stock, unit: ing.baseUnit });
        } else if (ing.kitchenStatus === 'low' || (ing.minStock > 0 && stock <= ing.minStock)) {
          lowIngredients.push({ id: ing.id, nameLo: label, stock, unit: ing.baseUnit });
        }
      }

      const outIds = new Set(outIngredients.map((x) => x.id));
      const lowIds = new Set(lowIngredients.map((x) => x.id));

      const readyProducts: Array<{ id: string; nameLo: string }> = [];
      const lowProducts: Array<{ id: string; nameLo: string; lowIngs: string[] }> = [];
      const unavailableProducts: Array<{ id: string; nameLo: string; missingIngs: string[] }> = [];

      for (const prod of products) {
        if (!prod.isActive || prod.isArchived) continue;
        const rec = recipes.find((r) => r.productId === prod.id);
        const prodLabel = prod.nameLo || prod.name;
        if (!rec || !rec.items || rec.items.length === 0) {
          readyProducts.push({ id: prod.id, nameLo: prodLabel });
          continue;
        }
        const missingIngs: string[] = [];
        const lowIngs: string[] = [];
        for (const item of rec.items) {
          const ing = ingMap.get(item.ingredientId);
          const ingLabel = ing?.nameLo || ing?.name || item.ingredientName;
          if (outIds.has(item.ingredientId)) {
            missingIngs.push(ingLabel);
          } else if (lowIds.has(item.ingredientId)) {
            lowIngs.push(ingLabel);
          }
        }
        if (missingIngs.length > 0) {
          unavailableProducts.push({ id: prod.id, nameLo: prodLabel, missingIngs });
        } else if (lowIngs.length > 0) {
          lowProducts.push({ id: prod.id, nameLo: prodLabel, lowIngs });
        } else {
          readyProducts.push({ id: prod.id, nameLo: prodLabel });
        }
      }

      return {
        outIngredients,
        lowIngredients,
        readyProducts,
        lowProducts,
        unavailableProducts,
        totalIngredients: activeIngs.length,
      };
    },
    [currentBranchId, ingredients, products, recipes],
  );

  const checkOrderItemsStock = useCallback(
    (items: OrderLineItem[], branchId: string) => {
      const summary = computeStockSummary(branchId);
      const unavailMap = new Map(summary.unavailableProducts.map((u) => [u.id, u]));
      const lowMap = new Map(summary.lowProducts.map((l) => [l.id, l]));

      const missingDetails: string[] = [];
      const lowDetails: string[] = [];
      for (const line of items) {
        if (line.voided) continue;
        const u = unavailMap.get(line.productId);
        if (u) {
          missingDetails.push(`${line.nameLo || line.name} (ຂາດ: ${u.missingIngs.join(', ')})`);
          continue;
        }
        const l = lowMap.get(line.productId);
        if (l) {
          lowDetails.push(`${line.nameLo || line.name} (ໃກ້ໝົດ: ${l.lowIngs.join(', ')})`);
        }
      }
      return { missingDetails, lowDetails, canFulfill: missingDetails.length === 0 };
    },
    [computeStockSummary],
  );

  const getOrCreateEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new VoiceAudioEngine({});
    }
    return engineRef.current;
  }, []);

  // Cooldown countdown ticker
  useEffect(() => {
    if (status !== 'cooldown') return;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((cooldownUntilRef.current - Date.now()) / 1000));
      setCooldownLeftSec(rem);
      if (rem <= 0) {
        setStatus(micActiveRef.current ? 'active' : 'idle');
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [status]);

  const enterQuotaCooldown = useCallback(() => {
    cooldownUntilRef.current = Date.now() + 20000;
    setCooldownLeftSec(20);
    setStatus('cooldown');
    showToast(
      lang === 'lo'
        ? 'ລະບົບສຽງ AI ກຳລັງພັກໂຄຕ້າຊົ່ວຄາວ 20 ວິນາທີ (ກຳລັງໃຊ້ຄຳສັ່ງພາຍໃນແທນ)'
        : 'AI voice cooldown for 20s; local voice commands remain active.',
      'info',
    );
  }, [lang, showToast]);

  // Speak response reliably using Gemini streaming TTS -> Web Audio 24kHz, with immediate SpeechSynthesis fallback
  const speakText = useCallback(
    async (text: string): Promise<void> => {
      const clean = text.trim();
      if (!clean) return;

      lastInteractionMsRef.current = Date.now();
      silencePromptShownRef.current = false;
      const engine = getOrCreateEngine();
      engine.unlockPlaybackAudio();
      setStatus('speaking');

      const fallbackBrowserSpeak = () =>
        new Promise<void>((resolve) => {
          if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            resolve();
            return;
          }
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(clean);
            const isLaoOrThai = /[ກ-ໝก-ฮ]/.test(clean);
            const voices = window.speechSynthesis.getVoices();
            if (voices.length > 0) {
              const preferred =
                voices.find((v) => v.lang.toLowerCase().startsWith(isLaoOrThai ? 'lo' : 'en')) ||
                (isLaoOrThai ? voices.find((v) => v.lang.toLowerCase().startsWith('th')) : undefined);
              if (preferred) utter.voice = preferred;
            }
            utter.lang = isLaoOrThai ? 'lo-LA' : 'en-US';
            utter.pitch = voiceGender === 'male' ? 0.88 : 1.06;
            utter.rate = 1.05;
            let settled = false;
            const done = () => {
              if (settled) return;
              settled = true;
              resolve();
            };
            utter.onend = done;
            utter.onerror = done;
            window.speechSynthesis.speak(utter);
            window.setTimeout(done, Math.min(11000, Math.max(2200, clean.length * 95)));
          } catch {
            resolve();
          }
        });

      const inCooldown = Date.now() < cooldownUntilRef.current;
      const skipServerTts = inCooldown || geminiConfigured === false;
      if (skipServerTts) {
        await fallbackBrowserSpeak();
      } else {
        try {
          const resp = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: clean,
              voiceGender,
              voiceName,
              stream: true,
            }),
          });

          if (resp.status === 429) {
            enterQuotaCooldown();
            await fallbackBrowserSpeak();
          } else if (resp.ok && resp.body) {
            const reader = resp.body.getReader();
            const decoder = new TextDecoder();
            let leftover = '';
            let streamedChunks = 0;

            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              leftover += decoder.decode(value, { stream: true });
              const lines = leftover.split('\n');
              leftover = lines.pop() || '';
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                try {
                  const evt = JSON.parse(trimmed) as { pcmBase64?: string; sampleRate?: number };
                  if (evt.pcmBase64) {
                    streamedChunks += 1;
                    engine.enqueuePcm24kBase64(evt.pcmBase64, evt.sampleRate || 24000);
                  }
                } catch {
                  // ignore partial chunk
                }
              }
            }
            if (streamedChunks > 0) {
              await engine.waitForPlaybackIdle();
            } else {
              await fallbackBrowserSpeak();
            }
          } else {
            await fallbackBrowserSpeak();
          }
        } catch {
          await fallbackBrowserSpeak();
        }
      }

      if (pendingSleepAfterSpeechRef.current) {
        pendingSleepAfterSpeechRef.current = false;
        engine.setSleepMode(true);
        engine.playCueChime('sleep');
        setStatus(micActiveRef.current ? 'sleeping' : 'idle');
      } else if (statusRef.current === 'speaking') {
        setStatus(micActiveRef.current ? 'active' : 'idle');
      }
    },
    [enterQuotaCooldown, geminiConfigured, getOrCreateEngine, voiceGender, voiceName],
  );

  // Enroll customer into loyalty members if not already registered
  const enrollCustomerIfNeeded = useCallback(
    async (
      rawName: string,
      rawPhone: string,
      branchId: string,
      favoriteItem?: string,
    ): Promise<{ customer: Customer; alreadyMember: boolean } | null> => {
      const cleanName = rawName.trim();
      const cleanPhone = rawPhone.trim();
      if (!cleanName && !cleanPhone) return null;

      const normPhone = cleanPhone.replace(/\D/g, '');
      const existing = customers.find((c) => {
        const cPhone = (c.phone || '').replace(/\D/g, '');
        if (normPhone.length >= 6 && cPhone && (cPhone.includes(normPhone) || normPhone.includes(cPhone))) {
          return true;
        }
        return cleanName.length > 0 && c.name.trim().toLowerCase() === cleanName.toLowerCase();
      });

      if (existing) {
        return { customer: existing, alreadyMember: true };
      }

      const saved = await saveCustomer({
        id: makeId('mem'),
        branchId,
        name: cleanName || cleanPhone,
        phone: cleanPhone || '-',
        points: 0,
        visitCount: 1,
        totalSpent: 0,
        favoriteItem,
        note: 'ເພີ່ມອັດຕະໂນມັດຜ່ານຜູ້ຊ່ວຍສຽງເຄົາເຕີ້',
        isActive: true,
      });
      return { customer: saved, alreadyMember: false };
    },
    [customers, saveCustomer],
  );

  // Helper: Find or resolve open order for a table or takeaway
  const findTargetOrder = useCallback(
    (tableQuery?: string, isTakeaway?: boolean): { order?: Order; table?: DiningTable } => {
      if (isTakeaway) {
        const focused = orders.find(
          (o) =>
            o.id === lastFocusedOrderIdRef.current &&
            o.orderType === 'takeaway' &&
            o.status === 'open',
        );
        if (focused) return { order: focused };
        const latestTakeaway = orders.find(
          (o) =>
            o.branchId === currentBranchId &&
            o.orderType === 'takeaway' &&
            o.status === 'open',
        );
        return { order: latestTakeaway };
      }

      if (tableQuery) {
        const tbl =
          fuzzyMatchTable(
            tableQuery,
            tables.filter((t) => t.branchId === currentBranchId),
          ) || fuzzyMatchTable(tableQuery, tables);
        if (tbl) {
          const openForTbl = orders.find(
            (o) =>
              o.status === 'open' &&
              (o.tableId === tbl.id || o.id === tbl.currentOrderId),
          );
          return { table: tbl, order: openForTbl };
        }
      }

      const fallbackFocused = orders.find(
        (o) => o.id === lastFocusedOrderIdRef.current && o.status === 'open',
      );
      if (fallbackFocused) {
        const tbl = tables.find((t) => t.id === fallbackFocused.tableId);
        return { order: fallbackFocused, table: tbl };
      }

      return {};
    },
    [currentBranchId, orders, tables],
  );

  // Helper: Build or append line items onto a table / takeaway bill
  const executeAddItemsToTarget = useCallback(
    async (action: ParsedVoiceAction): Promise<{ summaryText: string; missingItems: string[] }> => {
      const requested = action.items || [];
      if (requested.length === 0) {
        return { summaryText: '', missingItems: [] };
      }

      const { order: existingOrder, table } = findTargetOrder(action.tableQuery, action.isTakeaway);
      if (!action.isTakeaway && !table && !existingOrder) {
        return {
          summaryText: lang === 'lo' ? 'ຍັງບໍ່ທັນຮູ້ວ່າເປັນໂຕະໃດ ຫຼື ຊື້ກັບບ້ານເຈົ້າ' : 'Target table is unclear',
          missingItems: [],
        };
      }

      const branchId = table?.branchId || existingOrder?.branchId || currentBranchId;
      const builtItems: OrderLineItem[] = [];
      const missingItems: string[] = [];

      for (const req of requested) {
        const directById = req.productId ? products.find((p) => p.id === req.productId) : undefined;
        const matched = directById
          ? { product: directById, score: 100 }
          : fuzzyMatchProduct(req.productName, products);
        if (!matched) {
          missingItems.push(req.productName);
          continue;
        }
        const prod: Product = matched.product;
        const mod = matchSizeModifier(req.sizeName, prod, modifierGroups);
        builtItems.push({
          lineId: makeId('line'),
          productId: prod.id,
          name: prod.name,
          nameLo: prod.nameLo,
          qty: Math.max(1, Number(req.qty) || 1),
          unitPrice: prod.price,
          modifierDelta: mod ? mod.priceDelta : 0,
          modifiers: mod
            ? [{ groupName: 'Option', optionName: mod.name, priceDelta: mod.priceDelta }]
            : req.sizeName
              ? [{ groupName: 'Option', optionName: req.sizeName, priceDelta: 0 }]
              : [],
          station: prod.station,
          note: req.note,
          sentToKitchen: false,
          cogsPerUnit: prod.cost || 0,
        });
      }

      if (builtItems.length === 0) {
        return { summaryText: '', missingItems };
      }

      const stockCheck = checkOrderItemsStock(builtItems, branchId);

      const mergedItems = existingOrder ? [...existingOrder.items, ...builtItems] : builtItems;
      const financials = computeOrderFinancials({
        items: mergedItems,
        discountAmount: existingOrder?.discountAmount || 0,
        promoDiscountAmount: existingOrder?.promoDiscountAmount || 0,
        serviceChargeRate: settings.serviceChargeRate || 0,
        taxRate: settings.taxRate || 0,
        paidAmount: existingOrder?.paidAmount || 0,
        currency: existingOrder?.currency || settings.baseCurrency,
        baseCurrency: settings.baseCurrency,
        rates: settings.exchangeRates,
      });

      const orderType: Order['orderType'] = action.isTakeaway
        ? 'takeaway'
        : existingOrder?.orderType || 'dine_in';

      const draftOrder: Order = existingOrder
        ? {
            ...existingOrder,
            items: mergedItems,
            ...financials,
          }
        : {
            id: makeId('ord'),
            orderNumber: `POS-${Date.now().toString().slice(-6)}`,
            branchId,
            source: 'pos',
            orderType,
            tableId: table?.id,
            tableName: table ? table.nameLo || table.name : undefined,
            guestCount: table ? Math.max(1, table.actualGuests || 1) : 1,
            items: mergedItems,
            currency: settings.baseCurrency,
            exchangeRatesSnapshot: { ...settings.exchangeRates },
            ...financials,
            status: 'open',
            paymentStatus: 'unpaid',
            createdByUid: firebaseUser?.uid || 'voice_assistant',
            createdAtMs: Date.now(),
          };

      const saved = await createOrUpdatePosOrder(draftOrder);
      lastFocusedOrderIdRef.current = saved.id;
      engineRef.current?.playCueChime('added');

      setActiveView('pos');
      closeLauncher('pos');
      window.dispatchEvent(new CustomEvent('pos:voice-action', { detail: { type: 'open_order', orderId: saved.id } }));

      const itemNamesText = builtItems
        .map((i) => {
          const modLabel = (i.modifiers || []).map((m) => m.optionName).join(', ');
          return `${i.nameLo || i.name}${modLabel ? ` (${modLabel})` : ''} x${i.qty}`;
        })
        .join(', ');
      const targetLabel = action.isTakeaway
        ? 'ຊື້ກັບບ້ານ'
        : table?.nameLo || table?.name || existingOrder?.tableName || 'ບິນປັດຈຸບັນ';

      const stockNote =
        stockCheck.missingDetails.length > 0
          ? ` (ແຈ້ງເຕືອນວັດຖຸດິບໝົດ: ${stockCheck.missingDetails.join(', ')})`
          : '';

      return {
        summaryText: `ເພີ່ມ ${itemNamesText} ລົງ${targetLabel} ແລ້ວ${stockNote}`,
        missingItems,
      };
    },
    [
      checkOrderItemsStock,
      closeLauncher,
      createOrUpdatePosOrder,
      currentBranchId,
      findTargetOrder,
      firebaseUser?.uid,
      lang,
      modifierGroups,
      products,
      setActiveView,
      settings.baseCurrency,
      settings.exchangeRates,
      settings.serviceChargeRate,
      settings.taxRate,
    ],
  );

  // Execute structured ParsedVoiceAction array against live CafeContext state
  const executeActions = useCallback(
    async (parsed: ParsedVoiceResponse): Promise<string> => {
      if (parsed.blockedSystemCommand) {
        return parsed.replyText;
      }

      const executionNotes: string[] = [];

      for (const action of parsed.actions || []) {
        switch (action.type) {
          case 'none':
            break;

          case 'sleep_assistant': {
            pendingSleepAfterSpeechRef.current = true;
            break;
          }

          case 'open_launcher': {
            openLauncher();
            break;
          }

          case 'navigate': {
            const mod = (action.targetModule || '').trim();
            if (isForbiddenSystemPhrase(mod)) {
              executionNotes.push('ຂໍອະໄພ! ຖືກບລັອກບໍ່ໃຫ້ເຂົ້າ "ກ່ຽວກັບລະບົບ" ຫຼື "ປັບປຸງລະບົບ".');
              break;
            }
            if (VALID_MODULES.has(mod)) {
              setActiveView(mod as ModuleKey);
              closeLauncher(mod as ModuleKey);
            }
            break;
          }

          case 'open_customer_display': {
            openScreenModal('cfd');
            break;
          }

          case 'open_split_screens': {
            await openThreeSplitScreens(currentBranchId);
            break;
          }

          case 'open_online_store': {
            setAppSurface('online_store');
            break;
          }

          case 'select_takeaway': {
            setActiveView('pos');
            closeLauncher('pos');
            window.dispatchEvent(new CustomEvent('pos:voice-action', { detail: { type: 'start_takeaway' } }));
            break;
          }

          case 'select_table': {
            if (action.tableQuery) {
              const tbl =
                fuzzyMatchTable(
                  action.tableQuery,
                  tables.filter((t) => t.branchId === currentBranchId),
                ) || fuzzyMatchTable(action.tableQuery, tables);
              if (tbl) {
                openTableInPos(tbl.id);
                closeLauncher('pos');
                window.dispatchEvent(
                  new CustomEvent('pos:voice-action', { detail: { type: 'open_table', tableId: tbl.id } }),
                );
                if (tbl.currentOrderId) lastFocusedOrderIdRef.current = tbl.currentOrderId;
              } else {
                executionNotes.push(`ບໍ່ພົບ ${action.tableQuery} ໃນລະບົບເຈົ້າ`);
              }
            }
            break;
          }

          case 'add_items_to_table': {
            const res = await executeAddItemsToTarget(action);
            if (res.summaryText) executionNotes.push(res.summaryText);
            if (res.missingItems.length > 0) {
              executionNotes.push(
                `ບໍ່ພົບເມນູ "${res.missingItems.join(', ')}" ໃນລະບົບ — ຕ້ອງການໃຫ້ເພີ່ມເມນູໃໝ່ນີ້ເຂົ້າຮ້ານບໍ່ ແລະ ລາຄາເທົ່າໃດ?`,
              );
            }
            break;
          }

          case 'send_kitchen': {
            const { order } = findTargetOrder(action.tableQuery, action.isTakeaway);
            if (order) {
              await sendOrderItemsToKitchen(order);
              engineRef.current?.playCueChime('added');
              executionNotes.push(`ສົ່ງອໍເດີ ${order.tableName || order.orderNumber} ເຂົ້າຄົວແລ້ວ`);
            }
            break;
          }

          case 'approve_online_order': {
            const pendingId =
              action.orderId ||
              (pendingApprovalRef.current?.kind === 'online_order' ? pendingApprovalRef.current.id : undefined);
            const targetOnline: OnlineOrder | undefined =
              (pendingId ? onlineOrders.find((o) => o.id === pendingId) : undefined) ||
              onlineOrders.find((o) => o.status === 'received') ||
              onlineOrders.find((o) => o.status === 'confirmed' && !o.posCustomerConfirmed);

            if (!targetOnline) {
              executionNotes.push('ຂະນະນີ້ຍັງບໍ່ມີອໍເດີອອນລາຍໃໝ່ທີ່ລໍຖ້າຢືນຢັນເຈົ້າ');
              break;
            }

            await confirmOnlineOrderCustomer(targetOnline.id);
            await updateOnlineOrderStatus(targetOnline, 'confirmed', Boolean(action.verifyPayment));
            engineRef.current?.playCueChime('added');

            let memberNote = '';
            if (action.enrollMember !== false && (targetOnline.customerName || targetOnline.customerPhone)) {
              const enrolled = await enrollCustomerIfNeeded(
                targetOnline.customerName,
                targetOnline.customerPhone,
                targetOnline.branchId,
                targetOnline.items[0]?.nameLo || targetOnline.items[0]?.name,
              );
              if (enrolled) {
                memberNote = enrolled.alreadyMember
                  ? ` ແລະ ລູກຄ້າ ${enrolled.customer.name} ເປັນສະມາຊິກຢູ່ແລ້ວ`
                  : ` ແລະ ເພີ່ມ ${enrolled.customer.name} ເຂົ້າລະບົບສະມາຊິກສຳເລັດ`;
              }
            }

            setPendingApproval((prev) => (prev?.id === targetOnline.id ? null : prev));
            executionNotes.push(
              `ຢືນຢັນອໍເດີອອນລາຍ #${targetOnline.orderNumber} ຂອງ ${targetOnline.customerName} ສົ່ງເຂົ້າຄົວແລ້ວ${memberNote}`,
            );
            break;
          }

          case 'approve_reservation': {
            const pendingId =
              action.reservationId ||
              (pendingApprovalRef.current?.kind === 'reservation' ? pendingApprovalRef.current.id : undefined);
            const targetRes: TableReservation | undefined =
              (pendingId ? tableReservations.find((r) => r.id === pendingId) : undefined) ||
              tableReservations.find((r) => r.status === 'pending');

            if (!targetRes) {
              executionNotes.push('ຂະນະນີ້ບໍ່ມີການຈອງໂຕະໃໝ່ທີ່ລໍຖ້າຢືນຢັນເຈົ້າ');
              break;
            }

            await updateTableReservationStatus(targetRes, 'confirmed');
            engineRef.current?.playCueChime('added');

            let memberNote = '';
            if (action.enrollMember !== false && (targetRes.guestName || targetRes.guestPhone)) {
              const enrolled = await enrollCustomerIfNeeded(
                targetRes.guestName,
                targetRes.guestPhone,
                targetRes.branchId,
              );
              if (enrolled) {
                memberNote = enrolled.alreadyMember
                  ? ` (${enrolled.customer.name} ເປັນສະມາຊິກແລ້ວ)`
                  : ` ແລະ ເພີ່ມ ${enrolled.customer.name} ເຂົ້າສະມາຊິກແລ້ວ`;
              }
            }

            setPendingApproval((prev) => (prev?.id === targetRes.id ? null : prev));
            executionNotes.push(
              `ຢືນຢັນການຈອງໂຕະ ${targetRes.tableNameLo || targetRes.tableName} ໃຫ້ ${targetRes.guestName} ແລ້ວ${memberNote}`,
            );
            break;
          }

          case 'enroll_member': {
            const name = action.customerName?.trim() || pendingApprovalRef.current?.customerName || '';
            const phone = action.customerPhone?.trim() || pendingApprovalRef.current?.customerPhone || '';
            if (!name && !phone) {
              executionNotes.push('ກະລຸນາບອກຊື່ ແລະ ເບີໂທລູກຄ້າທີ່ຈະເພີ່ມເຂົ້າສະມາຊິກເຈົ້າ');
              break;
            }
            const enrolled = await enrollCustomerIfNeeded(name, phone, currentBranchId);
            if (enrolled) {
              engineRef.current?.playCueChime('added');
              executionNotes.push(
                enrolled.alreadyMember
                  ? `ລູກຄ້າ ${enrolled.customer.name} (${enrolled.customer.phone}) ເປັນສະມາຊິກໃນລະບົບແລ້ວ ມີ ${enrolled.customer.points} ຄະແນນ`
                  : `ເພີ່ມ ${enrolled.customer.name} ເຂົ້າລະບົບສະມາຊິກແລ້ວ! ລະຫັດ ${enrolled.customer.memberCode}`,
              );
            }
            break;
          }

          case 'check_inventory_stock': {
            const summary = computeStockSummary(currentBranchId);
            if (summary.totalIngredients === 0) {
              executionNotes.push(
                'ໃນລະບົບຍັງບໍ່ມີລາຍການວັດຖຸດິບເທື່ອ ທຸກເມນູທີ່ເປີດຂາຍສາມາດຮັບອໍເດີໄດ້ເຈົ້າ',
              );
              break;
            }

            const query = (action.productQuery || action.ingredientQuery || '').trim();
            if (query) {
              const matchedProd = fuzzyMatchProduct(query, products);
              if (matchedProd) {
                const prodId = matchedProd.product.id;
                const prodLabel = matchedProd.product.nameLo || matchedProd.product.name;
                const bad = summary.unavailableProducts.find((u) => u.id === prodId);
                const low = summary.lowProducts.find((l) => l.id === prodId);
                if (bad) {
                  executionNotes.push(
                    `ເມນູ ${prodLabel} ຕອນນີ້ຮັບອໍເດີບໍ່ໄດ້ເຈົ້າ ເພາະຂາດວັດຖຸດິບ: ${bad.missingIngs.join(', ')}`,
                  );
                } else if (low) {
                  executionNotes.push(
                    `ເມນູ ${prodLabel} ຍັງຮັບອໍເດີໄດ້ຢູ່ ແຕ່ວັດຖຸດິບໃກ້ໝົດແລ້ວ (${low.lowIngs.join(', ')})`,
                  );
                } else {
                  executionNotes.push(`ເມນູ ${prodLabel} ຍັງມີວັດຖຸດິບຄົບ ພ້ອມຮັບອໍເດີເຕັມທີ່ເຈົ້າ`);
                }
                break;
              }
            }

            const parts: string[] = [];
            if (summary.outIngredients.length > 0) {
              parts.push(
                `ວັດຖຸດິບທີ່ໝົດແລ້ວ: ${summary.outIngredients.slice(0, 6).map((x) => x.nameLo).join(', ')}`,
              );
            } else {
              parts.push('ຕອນນີ້ບໍ່ມີວັດຖຸດິບໃດໝົດ');
            }
            if (summary.lowIngredients.length > 0) {
              parts.push(
                `ທີ່ໃກ້ໝົດ: ${summary.lowIngredients.slice(0, 5).map((x) => x.nameLo).join(', ')}`,
              );
            }
            if (summary.unavailableProducts.length > 0) {
              parts.push(
                `ເມນູທີ່ຮັບບໍ່ໄດ້: ${summary.unavailableProducts.slice(0, 5).map((p) => p.nameLo).join(', ')}`,
              );
            } else {
              parts.push(`ສ່ວນເມນູທັງໝົດ ${summary.readyProducts.length} ລາຍການ ຍັງພ້ອມຮັບອໍເດີຄົບ`);
            }
            executionNotes.push(parts.join('. '));
            break;
          }

          case 'read_bill': {
            const { order, table } = findTargetOrder(action.tableQuery, action.isTakeaway);
            if (!order) {
              executionNotes.push(
                table
                  ? `${table.nameLo || table.name} ຍັງບໍ່ມີບິນເປີດຢູ່ເຈົ້າ`
                  : 'ບໍ່ພົບບິນທີ່ຕ້ອງການອ່ານເຈົ້າ',
              );
              break;
            }
            const label = order.tableName || (order.orderType === 'takeaway' ? 'ຊື້ກັບບ້ານ' : order.orderNumber);
            const activeItems = order.items.filter((i) => !i.voided);
            if (action.readDetailed) {
              const lines = activeItems
                .map(
                  (i) =>
                    `${i.nameLo || i.name} ${i.qty} ລາຍການ ${formatMoney(
                      (i.unitPrice + i.modifierDelta) * i.qty,
                      settings.baseCurrency,
                    )}`,
                )
                .join(', ');
              executionNotes.push(
                `ລາຍການບິນ ${label}: ${lines}. ລວມທັງໝົດ ${formatMoney(order.dueAmount || order.netTotal, order.currency)}`,
              );
            } else {
              executionNotes.push(
                `ບິນ ${label} ມີ ${activeItems.reduce((s, i) => s + i.qty, 0)} ລາຍການ ຍອດລວມ ${formatMoney(
                  order.dueAmount || order.netTotal,
                  order.currency,
                )}`,
              );
            }
            break;
          }

          case 'read_daily_sales': {
            const today = toLocalYMD();
            let bills = 0;
            let salesBase = 0;
            for (const o of orders) {
              if (
                (effectiveBranchId === 'all' || o.branchId === currentBranchId) &&
                o.status !== 'cancelled' &&
                toLocalYMD(o.createdAtMs) === today
              ) {
                bills += 1;
                salesBase += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
              }
            }
            let cashInBase = 0;
            for (const p of payments) {
              if (
                (effectiveBranchId === 'all' || p.branchId === currentBranchId) &&
                p.status === 'verified' &&
                toLocalYMD(p.createdAtMs) === today
              ) {
                cashInBase += Number(p.baseAmount) || 0;
              }
            }
            executionNotes.push(
              `ຍອດຂາຍມື້ນີ້ມີ ${bills} ບິນ, ລວມມູນຄ່າ ${formatMoney(salesBase, settings.baseCurrency)}, ຮັບເງິນແລ້ວ ${formatMoney(
                cashInBase,
                settings.baseCurrency,
              )}`,
            );
            break;
          }

          case 'request_checkout_confirmation': {
            const { order } = findTargetOrder(action.tableQuery, action.isTakeaway);
            if (order) {
              lastFocusedOrderIdRef.current = order.id;
              setActiveView('pos');
              closeLauncher('pos');
              window.dispatchEvent(
                new CustomEvent('pos:voice-action', { detail: { type: 'open_order', orderId: order.id } }),
              );
              window.setTimeout(() => {
                window.dispatchEvent(new CustomEvent('pos:voice-action', { detail: { type: 'open_pay' } }));
              }, 120);
            }
            break;
          }

          case 'checkout_payment': {
            const { order } = findTargetOrder(action.tableQuery, action.isTakeaway);
            if (!order) {
              executionNotes.push('ບໍ່ພົບບິນທີ່ຈະໄລ່ເງິນເຈົ້າ');
              break;
            }
            const defaultAcc =
              branchAccounts.find((a) => a.branchId === order.branchId) ||
              branchAccounts[0] ||
              (await ensureDefaultBranchAccount(order.branchId));

            const due = Math.max(0, Number(order.dueAmount || order.netTotal) || 0);
            let updatedOrd = order;

            if (action.paymentMethod === 'mixed') {
              const cashAmt = Math.max(0, Number(action.cashAmount) || 0);
              const transferAmt = Math.max(0, Number(action.transferAmount) || 0);
              const creditAmt = Math.max(0, Number(action.creditAmount) || Math.max(0, due - cashAmt - transferAmt));

              const cashAcc = branchAccounts.find((a) => a.type === 'cash_drawer' || a.type === 'petty_cash') || defaultAcc;
              const bankAcc = branchAccounts.find((a) => a.type === 'bank' || a.type === 'qr') || defaultAcc;

              if (cashAmt > 0) {
                updatedOrd = await recordOrderPayment({
                  order: updatedOrd,
                  accountId: cashAcc.id,
                  method: 'cash',
                  currency: order.currency,
                  amount: cashAmt,
                  autoVerify: true,
                });
              }
              if (transferAmt > 0) {
                updatedOrd = await recordOrderPayment({
                  order: updatedOrd,
                  accountId: bankAcc.id,
                  method: 'bank_transfer',
                  currency: order.currency,
                  amount: transferAmt,
                  reference: 'Voice Split Bank Transfer',
                  autoVerify: true,
                });
              }
              if (creditAmt > 0.01 && updatedOrd.dueAmount > 0.01) {
                updatedOrd = await recordCreditOrder({
                  order: updatedOrd,
                  customerName: action.customerName?.trim() || order.customerName || 'ລູກຄ້າຕິດໜີ້',
                  customerPhone: action.customerPhone || order.customerPhone || '',
                  note: 'ບັນທຶກຕິດໜີ້ສ່ວນທີ່ເຫຼືອຜ່ານສຽງ AI',
                });
              }
              engineRef.current?.playCueChime('added');
              executionNotes.push(`ໄລ່ເງິນແບບປະສົມບິນ ${order.tableName || order.orderNumber} ສຳເລັດແລ້ວ`);
            } else if (action.paymentMethod === 'credit') {
              await recordCreditOrder({
                order: updatedOrd,
                customerName: action.customerName?.trim() || order.customerName || 'ລູກຄ້າຕິດໜີ້',
                customerPhone: action.customerPhone || order.customerPhone || '',
              });
              engineRef.current?.playCueChime('added');
              executionNotes.push(`ບັນທຶກບິນ ${order.tableName || order.orderNumber} ເປັນບິນຕິດໜີ້ແລ້ວ`);
            } else {
              const method = action.paymentMethod === 'qr' ? 'qr' : action.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'cash';
              const targetAcc =
                method === 'cash'
                  ? branchAccounts.find((a) => a.type === 'cash_drawer' || a.type === 'petty_cash') || defaultAcc
                  : branchAccounts.find((a) => a.type === 'bank' || a.type === 'qr') || defaultAcc;
              await recordOrderPayment({
                order: updatedOrd,
                accountId: targetAcc.id,
                method,
                currency: order.currency,
                amount: due,
                autoVerify: true,
              });
              engineRef.current?.playCueChime('added');
              executionNotes.push(`ໄລ່ເງິນບິນ ${order.tableName || order.orderNumber} ຄົບແລ້ວ`);
            }
            break;
          }

          case 'save_credit_bill': {
            const { order } = findTargetOrder(action.tableQuery, action.isTakeaway);
            if (order) {
              await recordCreditOrder({
                order,
                customerName: action.customerName?.trim() || order.customerName || 'ລູກຄ້າຕິດໜີ້',
                customerPhone: action.customerPhone || order.customerPhone || '',
              });
              engineRef.current?.playCueChime('added');
              executionNotes.push(`ບັນທຶກບິນຕິດໜີ້ໃຫ້ ${action.customerName || order.tableName || order.orderNumber} ແລ້ວ`);
            }
            break;
          }

          case 'settle_credit_bill': {
            const q = (action.customerName || action.tableQuery || '').toLowerCase();
            const creditOrder = orders.find(
              (o) =>
                o.paymentStatus === 'credit' &&
                Number(o.dueAmount || 0) > 0 &&
                (!q ||
                  (o.creditCustomerName || o.customerName || '').toLowerCase().includes(q) ||
                  (o.tableName || '').toLowerCase().includes(q)),
            );
            if (!creditOrder) {
              executionNotes.push('ບໍ່ພົບບິນຕິດໜີ້ຂອງລູກຄ້ານີ້ເຈົ້າ');
              break;
            }
            const method = action.paymentMethod === 'bank_transfer' ? 'bank_transfer' : action.paymentMethod === 'qr' ? 'qr' : 'cash';
            const defaultAcc =
              branchAccounts.find((a) => a.branchId === creditOrder.branchId) ||
              branchAccounts[0] ||
              (await ensureDefaultBranchAccount(creditOrder.branchId));
            await settleCreditOrder({
              order: creditOrder,
              accountId: defaultAcc.id,
              method,
              currency: creditOrder.currency,
              amount: action.cashAmount || action.transferAmount || creditOrder.dueAmount,
            });
            engineRef.current?.playCueChime('added');
            executionNotes.push(
              `ຊຳລະໜີ້ບິນ ${creditOrder.creditCustomerName || creditOrder.orderNumber} ສຳເລັດແລ້ວ`,
            );
            break;
          }

          case 'create_menu_item': {
            const nameLo = (action.newNameLo || action.oldName || '').trim();
            const price = Math.max(0, Number(action.newPrice) || 0);
            if (!nameLo || price <= 0) {
              executionNotes.push('ກະລຸນາລະບຸຊື່ເມນູ ແລະ ລາຄາຂາຍໃຫ້ຊັດເຈນເຈົ້າ');
              break;
            }
            let targetCat = categories[0];
            if (action.categoryName) {
              const matchedCat = categories.find(
                (c) =>
                  c.nameLo.toLowerCase().includes(action.categoryName!.toLowerCase()) ||
                  c.name.toLowerCase().includes(action.categoryName!.toLowerCase()),
              );
              if (matchedCat) targetCat = matchedCat;
            }
            if (!targetCat) {
              const newCatId = makeId('cat');
              const catObj = {
                id: newCatId,
                name: 'General Menu',
                nameLo: 'ເມນູທົ່ວໄປ',
                sortOrder: 1,
                isActive: true,
              };
              await saveCategory(catObj);
              targetCat = catObj;
            }
            const station = action.station || 'kitchen';
            const nameEn = action.newNameEn?.trim() || translateLaoToEnglish(nameLo) || nameLo;
            const imageUrl = generateMenuItemImage(nameLo, station);
            await saveProduct({
              id: makeId('prod'),
              sku: `SKU-${Date.now().toString().slice(-5)}`,
              name: nameEn,
              nameLo,
              categoryId: targetCat.id,
              station,
              price,
              cost: Math.round(price * 0.4),
              imageUrl,
              modifierGroupIds: [],
              showOnline: true,
              isActive: true,
            });
            engineRef.current?.playCueChime('added');
            executionNotes.push(
              `ເພີ່ມເມນູໃໝ່ "${nameLo}" ລາຄາ ${formatMoney(price, settings.baseCurrency)} ພ້ອມຮູບອາຫານແລ້ວ!`,
            );
            break;
          }

          case 'edit_menu_item': {
            const matched = fuzzyMatchProduct(action.oldName || action.newNameLo || '', products);
            if (!matched) {
              executionNotes.push(`ບໍ່ພົບເມນູ "${action.oldName || action.newNameLo}" ເຈົ້າ`);
              break;
            }
            const p = matched.product;
            await saveProduct({
              ...p,
              nameLo: action.newNameLo?.trim() || p.nameLo,
              name: action.newNameEn?.trim() || (action.newNameLo ? translateLaoToEnglish(action.newNameLo) : p.name),
              price: action.newPrice !== undefined && action.newPrice > 0 ? action.newPrice : p.price,
            });
            executionNotes.push(`ແກ້ໄຂເມນູ "${action.newNameLo || p.nameLo}" ແລ້ວ`);
            break;
          }

          case 'create_category': {
            const nameLo = (action.newNameLo || action.categoryName || '').trim();
            if (!nameLo) break;
            const nameEn = action.newNameEn?.trim() || translateLaoToEnglish(nameLo) || nameLo;
            await saveCategory({
              id: makeId('cat'),
              name: nameEn,
              nameLo,
              sortOrder: (categories.length || 0) + 1,
              isActive: true,
            });
            executionNotes.push(`ເພີ່ມໝວດໝູ່ "${nameLo}" ແລ້ວ`);
            break;
          }

          case 'edit_category': {
            const target = categories.find(
              (c) =>
                c.nameLo.toLowerCase().includes((action.oldName || action.categoryName || '').toLowerCase()) ||
                c.name.toLowerCase().includes((action.oldName || action.categoryName || '').toLowerCase()),
            );
            if (target && (action.newNameLo || action.newNameEn)) {
              const nameLo = action.newNameLo?.trim() || target.nameLo;
              await saveCategory({
                ...target,
                nameLo,
                name: action.newNameEn?.trim() || translateLaoToEnglish(nameLo) || target.name,
              });
              executionNotes.push(`ແກ້ໄຂໝວດໝູ່ເປັນ "${nameLo}" ແລ້ວ`);
            }
            break;
          }

          case 'delete_category': {
            const target = categories.find(
              (c) =>
                c.nameLo.toLowerCase().includes((action.categoryName || action.oldName || '').toLowerCase()) ||
                c.name.toLowerCase().includes((action.categoryName || action.oldName || '').toLowerCase()),
            );
            if (target) {
              await deleteCategory(target.id);
              executionNotes.push(`ລົບໝວດໝູ່ "${target.nameLo}" ແລ້ວ`);
            }
            break;
          }

          case 'create_table': {
            const nameLo = (action.newNameLo || action.tableQuery || '').trim();
            if (!nameLo) break;
            const count = tables.filter((t) => t.branchId === currentBranchId).length + 1;
            const zoneLo = action.zoneLo?.trim() || 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)';
            await saveTable({
              id: makeId('tbl'),
              branchId: currentBranchId,
              code: `T${count}`,
              name: action.newNameEn?.trim() || `Table ${nameLo.replace(/^\D+/g, '') || count}`,
              nameLo,
              zone: autoTranslateTableZone(zoneLo, 'en') || 'Indoor Café',
              zoneLo,
              seats: Math.max(1, Number(action.seats) || 4),
              status: 'available',
              posX: 40 + (count % 4) * 160,
              posY: 40 + Math.floor(count / 4) * 130,
            });
            executionNotes.push(`ເພີ່ມ ${nameLo} ແລ້ວ`);
            break;
          }

          case 'edit_table': {
            const tbl = fuzzyMatchTable(action.oldName || action.tableQuery || '', tables);
            if (tbl) {
              const nameLo = action.newNameLo?.trim() || tbl.nameLo;
              await saveTable({
                ...tbl,
                nameLo,
                name: action.newNameEn?.trim() || tbl.name,
                seats: action.seats ? Math.max(1, Number(action.seats)) : tbl.seats,
              });
              executionNotes.push(`ແກ້ໄຂໂຕະເປັນ "${nameLo}" ແລ້ວ`);
            }
            break;
          }

          case 'delete_table': {
            const tbl = fuzzyMatchTable(action.tableQuery || action.oldName || '', tables);
            if (tbl) {
              const deleted = await deleteTable(tbl.id);
              executionNotes.push(deleted ? `ລົບ ${tbl.nameLo} ແລ້ວ` : `ບໍ່ສາມາດລົບ ${tbl.nameLo} ເພາະກຳລັງໃຊ້ງານຢູ່`);
            }
            break;
          }
        }
      }

      if (parsed.shouldSleepAfterReply) {
        pendingSleepAfterSpeechRef.current = true;
      }

      const priorityActionExecuted = parsed.actions.some(
        (a) =>
          a.type === 'read_daily_sales' ||
          a.type === 'read_bill' ||
          a.type === 'check_inventory_stock' ||
          a.type === 'approve_online_order' ||
          a.type === 'approve_reservation' ||
          a.type === 'enroll_member',
      );

      if (executionNotes.length > 0 && (!parsed.replyText || parsed.replyText.includes('ກຳລັງ') || priorityActionExecuted)) {
        return executionNotes.join('. ');
      }
      return parsed.replyText || executionNotes.join('. ') || 'ຮັບທາບເຈົ້າ.';
    },
    [
      branchAccounts,
      categories,
      closeLauncher,
      computeStockSummary,
      confirmOnlineOrderCustomer,
      currentBranchId,
      deleteCategory,
      deleteTable,
      effectiveBranchId,
      enrollCustomerIfNeeded,
      ensureDefaultBranchAccount,
      executeAddItemsToTarget,
      findTargetOrder,
      onlineOrders,
      openLauncher,
      openScreenModal,
      openTableInPos,
      openThreeSplitScreens,
      orders,
      payments,
      products,
      recordCreditOrder,
      recordOrderPayment,
      saveCategory,
      saveProduct,
      saveTable,
      sendOrderItemsToKitchen,
      setActiveView,
      setAppSurface,
      settleCreditOrder,
      settings.baseCurrency,
      tableReservations,
      tables,
      updateOnlineOrderStatus,
      updateTableReservationStatus,
    ],
  );

  // Build compact live store context JSON (including inventory stock, pending online orders & bookings)
  const buildStoreContext = useCallback(() => {
    const activeTbls = tables
      .filter((t) => effectiveBranchId === 'all' || t.branchId === currentBranchId)
      .slice(0, 40)
      .map((t) => ({ id: t.id, code: t.code, nameLo: t.nameLo, status: t.status, currentOrderId: t.currentOrderId }));
    const activeProds = products
      .filter((p) => p.isActive && !p.isArchived)
      .slice(0, 90)
      .map((p) => ({
        id: p.id,
        nameLo: p.nameLo,
        name: p.name,
        price: p.price,
        station: p.station,
        hasSizes: (p.modifierGroupIds || []).length > 0,
      }));
    const openBills = orders
      .filter((o) => o.status === 'open')
      .slice(0, 20)
      .map((o) => ({
        id: o.id,
        tableName: o.tableName || (o.orderType === 'takeaway' ? 'ຊື້ກັບບ້ານ' : o.orderNumber),
        dueAmount: o.dueAmount,
        itemsCount: o.items.filter((i) => !i.voided).length,
      }));

    const stock = computeStockSummary(currentBranchId);
    const pendingOnline = onlineOrders
      .filter((o) => o.status === 'received' || (o.status === 'confirmed' && !o.posCustomerConfirmed))
      .slice(0, 8)
      .map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        netTotal: o.netTotal,
        items: o.items.map((i) => `${i.nameLo || i.name}x${i.qty}`).join(', '),
      }));
    const pendingBookings = tableReservations
      .filter((r) => r.status === 'pending')
      .slice(0, 8)
      .map((r) => ({
        id: r.id,
        reservationNumber: r.reservationNumber,
        guestName: r.guestName,
        guestPhone: r.guestPhone,
        tableName: r.tableNameLo || r.tableName,
        date: r.date,
        time: r.time,
        guests: r.guests,
      }));

    return {
      assistantName,
      currentView: isLauncherOpen ? 'launcher' : activeView,
      focusedOrderId: lastFocusedOrderIdRef.current,
      currency: settings.baseCurrency,
      categories: categories.map((c) => ({ id: c.id, nameLo: c.nameLo })),
      tables: activeTbls,
      menu: activeProds,
      openBills,
      pendingOnlineOrders: pendingOnline,
      pendingReservations: pendingBookings,
      stockSummary: {
        outIngredients: stock.outIngredients.map((x) => x.nameLo),
        lowIngredients: stock.lowIngredients.map((x) => x.nameLo),
        unavailableProducts: stock.unavailableProducts.map((p) => `${p.nameLo} (ຂາດ: ${p.missingIngs.join(',')})`),
        readyProductsCount: stock.readyProducts.length,
      },
    };
  }, [
    activeView,
    assistantName,
    categories,
    computeStockSummary,
    currentBranchId,
    effectiveBranchId,
    isLauncherOpen,
    onlineOrders,
    orders,
    products,
    settings.baseCurrency,
    tableReservations,
    tables,
  ]);

  // Keep connected Gemini Live WS continuously refreshed with store/stock/online context changes
  useEffect(() => {
    if (!liveConnected || !liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN) return;
    const timer = window.setTimeout(() => {
      if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) {
        liveWsRef.current.send(
          JSON.stringify({
            type: 'context',
            systemInstruction: `LIVE STORE DATA:\n${JSON.stringify(buildStoreContext())}`,
          }),
        );
      }
    }, 650);
    return () => window.clearTimeout(timer);
  }, [buildStoreContext, liveConnected]);

  // Process a text command (from SpeechRecognition, REST ASR, or typed input)
  const processUserText = useCallback(
    async (rawTranscript: string, viaVoiceMode: 'rest' | 'typed' = 'rest') => {
      const cleanedRaw = rawTranscript.trim();
      if (!cleanedRaw) return;

      lastInteractionMsRef.current = Date.now();
      silencePromptShownRef.current = false;

      if (isForbiddenSystemPhrase(cleanedRaw)) {
        appendTurn('user', cleanedRaw);
        const blockMsg = 'ຂໍອະໄພ! ຄຳສັ່ງເຂົ້າ "ກ່ຽວກັບລະບົບ" ຫຼື "ປັບປຸງລະບົບ" ຖືກບລັອກເພື່ອຄວາມປອດໄພ.';
        appendTurn('assistant', blockMsg);
        await speakText(blockMsg);
        return;
      }

      let commandText = cleanedRaw;
      if (statusRef.current === 'sleeping' && viaVoiceMode === 'rest') {
        const wakeCheck = detectWakeOrDirectCommand(cleanedRaw, assistantName);
        if (!wakeCheck.woken) {
          return;
        }
        getOrCreateEngine().setSleepMode(false);
        getOrCreateEngine().playCueChime('wake');
        setStatus('active');
        commandText = wakeCheck.cleanedText || cleanedRaw;
        if (wakeCheck.hasExplicitWakeWord && commandText.length <= 2) {
          appendTurn('user', cleanedRaw);
          const hi = `ເຈົ້າ! ${assistantName} ພ້ອມຮັບຄຳສັ່ງແລ້ວ ຕ້ອງການຫຍັງບອກໄດ້ເລີຍ.`;
          appendTurn('assistant', hi);
          await speakText(hi);
          return;
        }
      }

      appendTurn('user', cleanedRaw);
      setStatus('processing');

      // Step 1: Zero-quota local fast parser
      const localParsed = tryLocalVoiceParse(commandText, assistantName, tables, products);
      if (localParsed) {
        const finalReply = await executeActions(localParsed);
        appendTurn('assistant', finalReply);
        await speakText(finalReply);
        return;
      }

      if (detectSleepPhrase(commandText)) {
        pendingSleepAfterSpeechRef.current = true;
        const bye = `ເຈົ້າ, ${assistantName} ຂໍພັກຜ່ອນກ່ອນເດີ້.`;
        appendTurn('assistant', bye);
        await speakText(bye);
        return;
      }

      // If Gemini API key is not configured locally or quota cooldown is active, reply concisely offline
      if (geminiConfigured === false) {
        const offlineHint =
          'ຕອນນີ້ໃຊ້ໂໝດສຽງອອຟລາຍ — ສັ່ງໄດ້ເລີຍເຊັ່ນ "ໂຕະ 1 ເຝີ 1", "ຊື້ກັບບ້ານ ລາເຕ້ 2", "ຢືນຢັນອອນລາຍ", "ອັນໃດໝົດ", "ຍອດຂາຍມື້ນີ້".';
        appendTurn('assistant', offlineHint);
        await speakText(offlineHint);
        return;
      }

      if (Date.now() < cooldownUntilRef.current) {
        const fallbackMsg = 'ລະບົບ AI ກຳລັງພັກໂຄຕ້າຊົ່ວຄາວ ສາມາດສັ່ງຄຳສັ່ງດ່ວນໄດ້ເຊັ່ນ "ໂຕະ 1 ເຝີ 1" ຫຼື "ຢືນຢັນອອນລາຍ".';
        appendTurn('assistant', fallbackMsg);
        await speakText(fallbackMsg);
        return;
      }

      try {
        const resp = await fetch('/api/ai/voice-command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: commandText,
            assistantName,
            lang,
            conversationHistory: history.slice(-6).map((h) => ({
              role: h.role === 'user' ? 'user' : 'assistant',
              text: h.text,
            })),
            storeContext: buildStoreContext(),
          }),
        });

        if (resp.status === 429) {
          enterQuotaCooldown();
          const qMsg = 'ຂໍອະໄພ! ລະບົບສຽງ AI ກຳລັງພັກໂຄຕ້າ 20 ວິນາທີ ລອງສັ່ງໃໝ່ອີກບຶດໜຶ່ງເດີ້.';
          appendTurn('assistant', qMsg);
          await speakText(qMsg);
          return;
        }

        if (!resp.ok) {
          throw new Error(`HTTP ${resp.status}`);
        }

        const parsed = (await resp.json()) as ParsedVoiceResponse;
        const finalReply = await executeActions(parsed);
        appendTurn('assistant', finalReply);
        await speakText(finalReply);
      } catch {
        const errReply = 'ຂໍອະໄພ, ຟັງບໍ່ທັນຊັດ ກະລຸນາເວົ້າຄືນໃໝ່ອີກຄັ້ງເຈົ້າ.';
        appendTurn('assistant', errReply);
        await speakText(errReply);
      }
    },
    [
      appendTurn,
      assistantName,
      buildStoreContext,
      enterQuotaCooldown,
      executeActions,
      geminiConfigured,
      getOrCreateEngine,
      history,
      lang,
      products,
      speakText,
      tables,
    ],
  );

  // Maintain latest callbacks in refs for engine, WebSocket, and SpeechRecognition
  const processUserTextRef = useRef(processUserText);
  const executeActionsRef = useRef(executeActions);
  const speakTextRef = useRef(speakText);
  useEffect(() => {
    processUserTextRef.current = processUserText;
    executeActionsRef.current = executeActions;
    speakTextRef.current = speakText;
  }, [executeActions, processUserText, speakText]);

  // Proactive Watcher: announce new Incoming Online Orders & Table Reservations aloud with stock awareness
  useEffect(() => {
    if (!watchersInitializedRef.current) {
      for (const o of onlineOrders) seenOnlineOrderIdsRef.current.add(o.id);
      for (const r of tableReservations) seenReservationIdsRef.current.add(r.id);
      watchersInitializedRef.current = true;
      return;
    }

    const newOnline = onlineOrders.find(
      (o) => !seenOnlineOrderIdsRef.current.has(o.id) && o.status === 'received',
    );
    for (const o of onlineOrders) seenOnlineOrderIdsRef.current.add(o.id);

    if (newOnline) {
      const itemsText = newOnline.items
        .map((i) => `${i.nameLo || i.name} ${i.qty} ອັນ`)
        .join(', ');
      const totalLabel = formatMoney(newOnline.netTotal, newOnline.currency);
      const stockCheck = checkOrderItemsStock(newOnline.items, newOnline.branchId);
      const stockVoice = stockCheck.canFulfill
        ? stockCheck.lowDetails.length > 0
          ? `ວັດຖຸດິບຍັງພໍຮັບໄດ້ (ແຕ່ ${stockCheck.lowDetails[0]} ໃກ້ໝົດ).`
          : 'ວັດຖຸດິບຄົບພ້ອມຮັບອໍເດີໄດ້ເລີຍ.'
        : `ແຈ້ງເຕືອນ! ຂາດວັດຖຸດິບສຳລັບ: ${stockCheck.missingDetails.join(', ')}.`;

      const alertPrompt: PendingApprovalPrompt = {
        kind: 'online_order',
        id: newOnline.id,
        number: newOnline.orderNumber,
        customerName: newOnline.customerName || 'ລູກຄ້າອອນລາຍ',
        customerPhone: newOnline.customerPhone || '',
        branchId: newOnline.branchId,
        itemsSummary: itemsText,
        totalLabel,
        stockNote: stockVoice,
        hasStockIssue: !stockCheck.canFulfill,
      };
      setPendingApproval(alertPrompt);
      setExpanded(true);

      const engine = getOrCreateEngine();
      engine.unlockPlaybackAudio();
      engine.playCueChime('alert');

      if (statusRef.current === 'sleeping') {
        engine.setSleepMode(false);
        setStatus(micActiveRef.current ? 'active' : 'idle');
      }

      const announceText = `ມີອໍເດີອອນລາຍໃໝ່ #${newOnline.orderNumber} ຈາກທ່ານ ${alertPrompt.customerName}! ລາຍການ: ${itemsText}, ຍອດລວມ ${totalLabel}. ${stockVoice} ຕ້ອງການໃຫ້ກົດຢືນຢັນອໍເດີ ແລະ ເອົາເຂົ້າລະບົບສະມາຊິກບໍ່?`;
      appendTurn('assistant', announceText);
      void speakTextRef.current(announceText);
      return;
    }

    const newBooking = tableReservations.find(
      (r) => !seenReservationIdsRef.current.has(r.id) && r.status === 'pending',
    );
    for (const r of tableReservations) seenReservationIdsRef.current.add(r.id);

    if (newBooking) {
      const preText =
        newBooking.preOrderItems && newBooking.preOrderItems.length > 0
          ? `, ສັ່ງອາຫານລ່ວງໜ້າ ${newBooking.preOrderItems.map((i) => `${i.nameLo || i.name}x${i.qty}`).join(', ')}`
          : '';
      const preCheck =
        newBooking.preOrderItems && newBooking.preOrderItems.length > 0
          ? checkOrderItemsStock(newBooking.preOrderItems, newBooking.branchId)
          : { canFulfill: true, missingDetails: [], lowDetails: [] };
      const stockVoice = preCheck.canFulfill
        ? 'ໂຕະ ແລະ ວັດຖຸດິບພ້ອມຮັບຈອງໄດ້ເຈົ້າ.'
        : `ລະວັງ: ອາຫານສັ່ງລ່ວງໜ້າຂາດ ${preCheck.missingDetails.join(', ')}.`;

      const alertPrompt: PendingApprovalPrompt = {
        kind: 'reservation',
        id: newBooking.id,
        number: newBooking.reservationNumber,
        customerName: newBooking.guestName || 'ລູກຄ້າຈອງໂຕະ',
        customerPhone: newBooking.guestPhone || '',
        branchId: newBooking.branchId,
        itemsSummary: `${newBooking.tableNameLo || newBooking.tableName} (${newBooking.guests} ຄົນ, ${newBooking.date} ${newBooking.time})${preText}`,
        stockNote: stockVoice,
        hasStockIssue: !preCheck.canFulfill,
      };
      setPendingApproval(alertPrompt);
      setExpanded(true);

      const engine = getOrCreateEngine();
      engine.unlockPlaybackAudio();
      engine.playCueChime('alert');

      if (statusRef.current === 'sleeping') {
        engine.setSleepMode(false);
        setStatus(micActiveRef.current ? 'active' : 'idle');
      }

      const announceText = `ມີການຈອງໂຕະອອນລາຍໃໝ່ຈາກທ່ານ ${alertPrompt.customerName}! ${alertPrompt.itemsSummary}. ${stockVoice} ຕ້ອງການໃຫ້ຢືນຢັນ ແລະ ບັນທຶກເຂົ້າສະມາຊິກບໍ່?`;
      appendTurn('assistant', announceText);
      void speakTextRef.current(announceText);
    }
  }, [appendTurn, checkOrderItemsStock, getOrCreateEngine, onlineOrders, tableReservations]);

  // Auto-sleep inactivity timer while active & idle
  useEffect(() => {
    const id = window.setInterval(() => {
      if (!micActiveRef.current) return;
      if (statusRef.current !== 'active') return;
      const elapsedSec = (Date.now() - lastInteractionMsRef.current) / 1000;
      if (elapsedSec >= autoSleepSeconds) {
        getOrCreateEngine().setSleepMode(true);
        getOrCreateEngine().playCueChime('sleep');
        setStatus('sleeping');
        appendTurn('system', `${assistantName} ເຂົ້າສູ່ໂໝດພັກຜ່ອນອັດຕະໂນມັດ (ເວົ້າ "${assistantName}" ຫຼື ສັ່ງເລີຍເພື່ອປຸກ).`);
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [appendTurn, assistantName, autoSleepSeconds, getOrCreateEngine]);

  // Continuous zero-latency SpeechRecognition listener for hands-free Sleep Wake-up + offline/backup ASR
  useEffect(() => {
    const needBrowserAsr =
      status !== 'idle' &&
      (status === 'sleeping' || geminiConfigured === false || !liveConnected);

    if (!needBrowserAsr) {
      if (speechRecRef.current) {
        try {
          speechRecRef.current.onend = null;
          speechRecRef.current.stop();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
      }
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    let cancelled = false;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = lang === 'lo' ? 'lo-LA' : 'en-US';
    speechRecRef.current = rec;

    rec.onresult = (ev) => {
      if (cancelled || statusRef.current === 'speaking') return;
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        const text = (res?.[0]?.transcript || '').trim();
        if (!text) continue;

        // Instant zero-button wake from sleep on interim OR final speech
        if (statusRef.current === 'sleeping') {
          const wake = detectWakeOrDirectCommand(text, assistantName);
          if (wake.woken && Date.now() - lastWakeSpeechMsRef.current > 1200) {
            lastWakeSpeechMsRef.current = Date.now();
            const engine = getOrCreateEngine();
            engine.unlockPlaybackAudio();
            engine.setSleepMode(false);
            engine.playCueChime('wake');
            lastInteractionMsRef.current = Date.now();
            setStatus('active');

            if (res.isFinal) {
              lastSpeechTranscriptRef.current = { text, ts: Date.now() };
              void processUserTextRef.current(wake.cleanedText || text, 'rest');
            }
          }
          continue;
        }

        // Active offline / non-Live-WS fast SpeechRecognition path
        if (res.isFinal && (!liveWsRef.current || liveWsRef.current.readyState !== WebSocket.OPEN)) {
          const prev = lastSpeechTranscriptRef.current;
          if (prev.text === text && Date.now() - prev.ts < 1400) continue;
          lastSpeechTranscriptRef.current = { text, ts: Date.now() };
          void processUserTextRef.current(text, 'rest');
        }
      }
    };

    rec.onerror = () => {
      // handled gracefully by onend retry
    };

    rec.onend = () => {
      if (cancelled || !micActiveRef.current) return;
      window.setTimeout(() => {
        if (!cancelled && micActiveRef.current && speechRecRef.current === rec) {
          try {
            rec.start();
          } catch {
            // ignore duplicate start errors
          }
        }
      }, 350);
    };

    try {
      rec.start();
    } catch {
      // ignore if browser blocks concurrent SpeechRecognition
    }

    return () => {
      cancelled = true;
      try {
        rec.onend = null;
        rec.stop();
      } catch {
        // ignore
      }
      if (speechRecRef.current === rec) speechRecRef.current = null;
    };
  }, [assistantName, geminiConfigured, getOrCreateEngine, lang, liveConnected, status]);

  // Transcribe captured VAD utterance via REST /api/ai/transcribe (REST fallback or Gemini-powered sleep wake)
  const handleCapturedSpeech = useCallback(
    async (pcm16: Int16Array, mimeType: string) => {
      if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN && statusRef.current !== 'sleeping') {
        return;
      }
      if (geminiConfigured === false || Date.now() < cooldownUntilRef.current) {
        return;
      }

      const wavBase64 = encodePcm16AsWavBase64(pcm16, 16000);
      try {
        const resp = await fetch('/api/ai/transcribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: wavBase64,
            mimeType,
            assistantName,
          }),
        });
        if (resp.status === 429) {
          enterQuotaCooldown();
          return;
        }
        if (!resp.ok) return;
        const data = (await resp.json()) as { transcript?: string };
        const transcript = (data.transcript || '').trim();
        if (transcript) {
          const prev = lastSpeechTranscriptRef.current;
          if (prev.text === transcript && Date.now() - prev.ts < 1400) return;
          lastSpeechTranscriptRef.current = { text: transcript, ts: Date.now() };
          await processUserTextRef.current(transcript, 'rest');
        }
      } catch {
        // Ignore transient network drops
      }
    },
    [assistantName, enterQuotaCooldown, geminiConfigured],
  );

  const connectLiveWebSocket = useCallback(() => {
    if (!liveModeEnabled || geminiConfigured === false || typeof window === 'undefined') return;
    if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/voice-live?name=${encodeURIComponent(
      assistantName,
    )}&gender=${encodeURIComponent(voiceGender)}&voice=${encodeURIComponent(voiceName)}`;

    try {
      const ws = new WebSocket(wsUrl);
      liveWsRef.current = ws;

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(String(event.data || '{}')) as {
            type?: string;
            data?: string;
            text?: string;
            id?: string;
            name?: string;
            args?: { actionJson?: string };
            quotaExceeded?: boolean;
            message?: string;
          };

          if (msg.type === 'ready') {
            setLiveConnected(true);
            getOrCreateEngine().setLiveStreamActive(true);
            ws.send(
              JSON.stringify({
                type: 'context',
                systemInstruction: `LIVE STORE DATA:\n${JSON.stringify(buildStoreContext())}`,
              }),
            );
          } else if (msg.type === 'audio' && msg.data) {
            if (statusRef.current !== 'sleeping') {
              setStatus('speaking');
              getOrCreateEngine().enqueuePcm24kBase64(msg.data, 24000);
            }
          } else if (msg.type === 'interrupted') {
            getOrCreateEngine().stopAllPlayback();
            if (micActiveRef.current) setStatus('active');
          } else if (msg.type === 'inputTranscript' && msg.text) {
            lastInteractionMsRef.current = Date.now();
            if (isForbiddenSystemPhrase(msg.text)) {
              getOrCreateEngine().stopAllPlayback();
              const block = 'ຂໍອະໄພ! ຄຳສັ່ງເຂົ້າ "ກ່ຽວກັບລະບົບ" ຫຼື "ປັບປຸງລະບົບ" ຖືກບລັອກເພື່ອຄວາມປອດໄພ.';
              appendTurn('assistant', block);
            } else {
              appendTurn('user', msg.text);
            }
          } else if (msg.type === 'outputTranscript' && msg.text) {
            appendTurn('assistant', msg.text);
          } else if (msg.type === 'turnComplete') {
            await getOrCreateEngine().waitForPlaybackIdle();
            if (pendingSleepAfterSpeechRef.current) {
              pendingSleepAfterSpeechRef.current = false;
              getOrCreateEngine().setSleepMode(true);
              getOrCreateEngine().playCueChime('sleep');
              setStatus(micActiveRef.current ? 'sleeping' : 'idle');
            } else if (micActiveRef.current && statusRef.current === 'speaking') {
              setStatus('active');
            }
          } else if (msg.type === 'toolCall' && msg.name === 'execute_pos_voice_intent') {
            let parsed: ParsedVoiceResponse = { replyText: '', actions: [] };
            try {
              parsed = JSON.parse(msg.args?.actionJson || '{}') as ParsedVoiceResponse;
            } catch {
              // ignore
            }
            const note = await executeActionsRef.current(parsed);
            ws.send(
              JSON.stringify({
                type: 'toolResponse',
                functionResponses: [
                  {
                    id: msg.id,
                    name: msg.name,
                    response: { ok: !parsed.blockedSystemCommand, summary: note },
                  },
                ],
              }),
            );
          } else if (msg.type === 'error') {
            setLiveConnected(false);
            getOrCreateEngine().setLiveStreamActive(false);
            if (msg.quotaExceeded) enterQuotaCooldown();
          } else if (msg.type === 'closed') {
            setLiveConnected(false);
            getOrCreateEngine().setLiveStreamActive(false);
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        setLiveConnected(false);
        getOrCreateEngine().setLiveStreamActive(false);
        if (liveWsRef.current === ws) liveWsRef.current = null;
      };
    } catch {
      setLiveConnected(false);
    }
  }, [
    appendTurn,
    assistantName,
    buildStoreContext,
    enterQuotaCooldown,
    geminiConfigured,
    getOrCreateEngine,
    liveModeEnabled,
    voiceGender,
    voiceName,
  ]);

  const stopAssistantMic = useCallback(() => {
    micActiveRef.current = false;
    pendingSleepAfterSpeechRef.current = false;
    engineRef.current?.setLiveStreamActive(false);
    engineRef.current?.stopCapture();
    engineRef.current?.stopAllPlayback();
    if (speechRecRef.current) {
      try {
        speechRecRef.current.onend = null;
        speechRecRef.current.stop();
      } catch {
        // ignore
      }
      speechRecRef.current = null;
    }
    if (liveWsRef.current) {
      try {
        liveWsRef.current.close();
      } catch {
        // ignore
      }
      liveWsRef.current = null;
    }
    setLiveConnected(false);
    setStatus('idle');
  }, []);

  const startAssistantMic = useCallback(async () => {
    const engine = getOrCreateEngine();
    // Synchronously unlock speaker output inside user tap gesture!
    engine.unlockPlaybackAudio();
    engine.setCallbacks({
      onSpeechDetected: (pcm, mime) => {
        void handleCapturedSpeech(pcm, mime);
      },
      onLiveAudioChunk: (b64) => {
        if (liveWsRef.current && liveWsRef.current.readyState === WebSocket.OPEN && statusRef.current !== 'sleeping') {
          liveWsRef.current.send(JSON.stringify({ type: 'audio', audio: b64 }));
        }
      },
      onSpeakingStateChange: (isSpeaking) => {
        if (!micActiveRef.current || statusRef.current === 'sleeping' || statusRef.current === 'cooldown') return;
        if (isSpeaking) setStatus('listening');
        else if (statusRef.current === 'listening') setStatus('active');
      },
      onBargeIn: () => {
        if (micActiveRef.current) setStatus('listening');
      },
    });

    try {
      await engine.startCapture(micDistance);
      micActiveRef.current = true;
      engine.setSleepMode(false);
      engine.playCueChime('wake');
      lastInteractionMsRef.current = Date.now();
      setStatus('active');
      setExpanded(true);
      connectLiveWebSocket();

      const greet =
        lang === 'lo'
          ? `ສະບາຍດີເຈົ້າ! ${assistantName} ພ້ອມຟັງ ແລະ ຕອບສຽງໜ້າເຄົາເຕີ້ແລ້ວ.`
          : `Hi! ${assistantName} is ready.`;
      appendTurn('assistant', greet);
      // Always speak audible confirmation immediately so owner hears sound output right away!
      void speakText(greet);
    } catch {
      showToast(
        lang === 'lo'
          ? 'ບໍ່ສາມາດເປີດໄມໂຄຣໂຟນໄດ້ — ກະລຸນາອະນຸຍາດສິດໄມໃນບຣາວເຊີ'
          : 'Microphone access denied or unavailable.',
        'error',
      );
    }
  }, [
    appendTurn,
    assistantName,
    connectLiveWebSocket,
    getOrCreateEngine,
    handleCapturedSpeech,
    lang,
    micDistance,
    showToast,
    speakText,
  ]);

  const handleToggleMic = () => {
    getOrCreateEngine().unlockPlaybackAudio();
    if (micActiveRef.current) {
      stopAssistantMic();
    } else {
      void startAssistantMic();
    }
  };

  const handleWakeNow = () => {
    getOrCreateEngine().unlockPlaybackAudio();
    if (!micActiveRef.current) {
      void startAssistantMic();
      return;
    }
    const engine = getOrCreateEngine();
    engine.setSleepMode(false);
    engine.playCueChime('wake');
    lastInteractionMsRef.current = Date.now();
    setStatus('active');
    const wakeMsg = `ເຈົ້າ! ${assistantName} ຕື່ນແລ້ວ ພ້ອມຮັບຄຳສັ່ງເລີຍ.`;
    appendTurn('assistant', wakeMsg);
    void speakText(wakeMsg);
  };

  const handleSpeakerTest = () => {
    const engine = getOrCreateEngine();
    engine.unlockPlaybackAudio();
    engine.playCueChime('wake');
    const testMsg =
      lang === 'lo'
        ? `ສະບາຍດີເຈົ້າ! ລຳໂພງ ${assistantName} ດັງຊັດເຈນ ແລະ ພ້ອມສົນທະນາແລ້ວ.`
        : `Hello! ${assistantName} speaker output is active.`;
    appendTurn('assistant', testMsg);
    void speakText(testMsg);
  };

  const handleQuickApprovePending = async (enrollMember: boolean) => {
    const p = pendingApproval;
    if (!p) return;
    getOrCreateEngine().unlockPlaybackAudio();
    const action: ParsedVoiceAction =
      p.kind === 'online_order'
        ? { type: 'approve_online_order', orderId: p.id, enrollMember }
        : { type: 'approve_reservation', reservationId: p.id, enrollMember };
    const summary = await executeActions({
      replyText: '',
      actions: [action],
    });
    appendTurn('assistant', summary);
    void speakText(summary);
  };

  const handleDistanceChange = (mode: MicDistanceMode) => {
    setMicDistance(mode);
    engineRef.current?.setMicDistance(mode);
    void saveBusinessSettings({
      voiceAssistantConfig: {
        enabled: cfg?.enabled !== false,
        assistantName,
        voiceGender,
        voiceName,
        micDistance: mode,
        liveModeEnabled,
        autoSleepSeconds,
        autoGreeting: cfg?.autoGreeting ?? true,
      },
    });
  };

  const handleTypedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    getOrCreateEngine().unlockPlaybackAudio();
    const val = textInput.trim();
    if (!val) return;
    setTextInput('');
    if (statusRef.current === 'sleeping') {
      getOrCreateEngine().setSleepMode(false);
      setStatus(micActiveRef.current ? 'active' : 'idle');
    }
    await processUserText(val, 'typed');
  };

  useEffect(() => {
    return () => {
      stopAssistantMic();
      engineRef.current?.destroy();
    };
  }, [stopAssistantMic]);

  if (cfg?.enabled === false) {
    return null;
  }

  const statusMeta = (() => {
    switch (status) {
      case 'listening':
        return { label: lang === 'lo' ? 'ກຳລັງຟັງສຽງ...' : 'Listening...', dot: 'bg-rose-400 animate-ping' };
      case 'active':
        return { label: lang === 'lo' ? 'ພ້ອມຮັບຄຳສັ່ງ' : 'Active', dot: 'bg-emerald-400 animate-pulse' };
      case 'processing':
        return { label: lang === 'lo' ? 'ກຳລັງດຳເນີນການ...' : 'Thinking...', dot: 'bg-amber-400 animate-pulse' };
      case 'speaking':
        return { label: lang === 'lo' ? 'ກຳລັງຕອບ...' : 'Speaking...', dot: 'bg-sky-400 animate-pulse' };
      case 'sleeping':
        return { label: lang === 'lo' ? 'ພັກຜ່ອນ (ເອີ້ນຊື່ເພື່ອປຸກ)' : 'Sleeping (voice wake)', dot: 'bg-indigo-400' };
      case 'cooldown':
        return {
          label: lang === 'lo' ? `ພັກໂຄຕ້າ ${cooldownLeftSec}s` : `Cooldown ${cooldownLeftSec}s`,
          dot: 'bg-amber-500',
        };
      default:
        return { label: lang === 'lo' ? 'ປິດໄມ' : 'Mic Off', dot: 'bg-stone-400' };
    }
  })();

  return (
    <div className="fixed bottom-3.5 left-3.5 z-[85] no-print flex flex-col items-start gap-2 max-w-[calc(100vw-28px)]">
      {expanded && (
        <div className="w-[345px] sm:w-[405px] rounded-2xl bg-[#1A241E]/95 text-white border border-emerald-400/25 shadow-2xl backdrop-blur-md overflow-hidden flex flex-col">
          {/* Header */}
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#14532D] to-[#1E6A3E] flex items-center justify-between gap-2 border-b border-white/15">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate flex items-center gap-1.5">
                  <span>{assistantName}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/25 font-semibold text-emerald-100">
                    {liveConnected ? 'Live 2-Way' : geminiConfigured === false ? 'Local Voice' : 'Voice'}
                  </span>
                </div>
                <div className="text-[10px] text-white/80 flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dot}`} />
                  <span className="truncate">{statusMeta.label}</span>
                  <span>·</span>
                  <span>{voiceGender === 'male' ? (lang === 'lo' ? 'ສຽງຊາຍ' : 'Male') : (lang === 'lo' ? 'ສຽງຍິງ' : 'Female')}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleSpeakerTest}
                className="px-2 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                title={lang === 'lo' ? 'ທົດສອບສຽງລຳໂພງ' : 'Test Speaker Sound'}
              >
                <Volume2 className="w-3 h-3" />
                <span>{lang === 'lo' ? 'ລອງສຽງ' : 'Test'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextGender = voiceGender === 'female' ? 'male' : 'female';
                  void saveBusinessSettings({
                    voiceAssistantConfig: {
                      enabled: true,
                      assistantName,
                      voiceGender: nextGender,
                      voiceName: nextGender === 'male' ? 'Puck' : 'Kore',
                      micDistance,
                      liveModeEnabled,
                      autoSleepSeconds,
                      autoGreeting: cfg?.autoGreeting ?? true,
                    },
                  });
                }}
                className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-bold cursor-pointer"
                title={lang === 'lo' ? 'ສະຫຼັບສຽງ ຍິງ/ຊາຍ' : 'Switch Female/Male voice'}
              >
                {voiceGender === 'female' ? 'ຍິງ' : 'ຊາຍ'}
              </button>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Minimize assistant panel"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Local/Unconfigured Gemini Notice */}
          {geminiConfigured === false && (
            <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-400/25 text-[10px] text-amber-200 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span>
                {lang === 'lo'
                  ? 'ກຳລັງໃຊ້ສຽງດ່ວນພາຍໃນ + ລຳໂພງບຣາວເຊີ (ຖ້າຕ້ອງການ Gemini Live ສົດ ໃຫ້ຕັ້ງຄ່າ GEMINI_API_KEY)'
                  : 'Using fast offline voice + browser TTS (configure GEMINI_API_KEY for full Live AI audio).'}
              </span>
            </div>
          )}

          {/* Mic Pickup Distance Selector */}
          <div className="px-3 py-1.5 bg-black/25 border-b border-white/10 flex items-center justify-between gap-2 text-[10px]">
            <span className="text-white/70 font-semibold flex items-center gap-1">
              <Waves className="w-3 h-3 text-emerald-300" />
              {lang === 'lo' ? 'ໄລຍະໄມ:' : 'Mic Range:'}
            </span>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'near', lo: 'ໃກ້', en: 'Near' },
                  { id: 'medium', lo: 'ປານກາງ', en: 'Medium' },
                  { id: 'far', lo: 'ເວົ້າໄກ', en: 'Far' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleDistanceChange(opt.id)}
                  className={`px-2 py-0.5 rounded-md font-bold cursor-pointer transition-colors ${
                    micDistance === opt.id
                      ? 'bg-emerald-500 text-white'
                      : 'bg-white/10 text-white/75 hover:bg-white/20'
                  }`}
                >
                  {lang === 'lo' ? opt.lo : opt.en}
                </button>
              ))}
            </div>
          </div>

          {/* Proactive Online Order / Reservation Confirmation Banner */}
          {pendingApproval && (
            <div className="p-2.5 bg-gradient-to-r from-amber-950/90 to-emerald-950/80 border-b border-amber-400/35 space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-300">
                  <BellRing className="w-3.5 h-3.5 animate-bounce shrink-0" />
                  <span>
                    {pendingApproval.kind === 'online_order'
                      ? `ອໍເດີອອນລາຍໃໝ່ #${pendingApproval.number}`
                      : `ຈອງໂຕະໃໝ່ #${pendingApproval.number}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingApproval(null)}
                  className="text-[10px] text-white/60 hover:text-white cursor-pointer"
                >
                  ປິດ
                </button>
              </div>
              <div className="text-[11px] text-white leading-snug">
                <span className="font-bold text-emerald-200">{pendingApproval.customerName}</span>
                {pendingApproval.customerPhone ? ` (${pendingApproval.customerPhone})` : ''} —{' '}
                {pendingApproval.itemsSummary}
                {pendingApproval.totalLabel ? ` · ${pendingApproval.totalLabel}` : ''}
              </div>
              <div className={`text-[10px] font-semibold ${pendingApproval.hasStockIssue ? 'text-rose-300' : 'text-emerald-300'}`}>
                {pendingApproval.stockNote}
              </div>
              <div className="flex items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => void handleQuickApprovePending(true)}
                  className="flex-1 py-1 px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>ຢືນຢັນ + ເຂົ້າສະມາຊິກ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleQuickApprovePending(false)}
                  className="py-1 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>ຢືນຢັນເທົ່ານັ້ນ</span>
                </button>
              </div>
            </div>
          )}

          {/* Transcript History */}
          <div className="p-3 space-y-2 max-h-[235px] overflow-y-auto text-xs">
            {history.length === 0 ? (
              <div className="text-[11px] text-white/70 space-y-1.5 py-2">
                <div className="font-bold text-amber-300">
                  {lang === 'lo'
                    ? `ຕົວຢ່າງຄຳສັ່ງເວົ້າກັບ "${assistantName}":`
                    : `Try speaking to "${assistantName}":`}
                </div>
                <div>• "ໂຕະ 1 ເຝີ ຖ້ວຍນ້ອຍ 1 ແລະ ໂຕະ 2 ໝີ່ຈິນ 2"</div>
                <div>• "ຊື້ກັບບ້ານ ລາເຕ້ເຢັນ 2 ຈອກ" / "ສົ່ງຄົວ"</div>
                <div>• "ອັນໃດໝົດ?" / "ຍັງມີວັດຖຸດິບຫຍັງແດ່?"</div>
                <div>• "ຢືນຢັນອໍເດີອອນລາຍ ແລະ ເພີ່ມເຂົ້າສະມາຊິກ"</div>
              </div>
            ) : (
              history.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex ${
                    turn.role === 'user'
                      ? 'justify-end'
                      : turn.role === 'system'
                        ? 'justify-center'
                        : 'justify-start'
                  }`}
                >
                  <div
                    className={`px-2.5 py-1.5 rounded-xl max-w-[88%] leading-relaxed ${
                      turn.role === 'user'
                        ? 'bg-emerald-600 text-white'
                        : turn.role === 'system'
                          ? 'bg-white/10 text-amber-200 text-[10px]'
                          : 'bg-white/15 text-white border border-white/10'
                    }`}
                  >
                    {turn.text}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Wake / Sleep & Security Hint Bar */}
          {status === 'sleeping' && (
            <div className="px-3 py-1.5 bg-indigo-950/90 border-t border-indigo-400/30 flex items-center justify-between gap-2">
              <span className="text-[11px] text-indigo-200 flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 shrink-0" />
                {lang === 'lo' ? `ເອີ້ນ "${assistantName}" ຫຼື ສັ່ງເລີຍເພື່ອປຸກອັດຕະໂນມັດ` : `Say "${assistantName}" to wake hands-free`}
              </span>
              <button
                type="button"
                onClick={handleWakeNow}
                className="px-2.5 py-1 rounded-lg bg-amber-400 text-[#1A241E] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer hover:bg-amber-300"
              >
                <Sun className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ປຸກດຽວນີ້' : 'Wake Now'}</span>
              </button>
            </div>
          )}

          {/* Typed Fallback Input */}
          <form onSubmit={handleTypedSubmit} className="p-2 bg-black/30 border-t border-white/10 flex items-center gap-1.5">
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder={lang === 'lo' ? `ພິມສັ່ງ "${assistantName}"...` : `Type command for ${assistantName}...`}
              className="flex-1 h-8 px-2.5 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center cursor-pointer"
              aria-label="Send voice text command"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Always-accessible Single-Click Mic Pill */}
      <div className="flex items-center gap-1.5 bg-[#1A241E]/95 text-white border border-white/20 rounded-full p-1 pr-2.5 shadow-2xl backdrop-blur-md">
        <button
          type="button"
          onClick={handleToggleMic}
          className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-all shadow-md ${
            status === 'idle'
              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
              : status === 'sleeping'
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                : status === 'listening'
                  ? 'bg-rose-600 text-white ring-4 ring-rose-400/40'
                  : 'bg-emerald-500 text-white ring-4 ring-emerald-400/30'
          }`}
          title={
            status === 'idle'
              ? lang === 'lo'
                ? `ກົດເພື່ອເປີດຜູ້ຊ່ວຍສຽງ "${assistantName}"`
                : `Start ${assistantName} Voice Assistant`
              : lang === 'lo'
                ? 'ກົດເພື່ອປິດໄມ'
                : 'Stop Microphone'
          }
        >
          {status === 'idle' ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex items-center gap-1.5 text-left cursor-pointer px-1"
        >
          <span className={`w-2 h-2 rounded-full ${statusMeta.dot}`} />
          <div className="leading-tight">
            <div className="text-[11px] font-extrabold text-white">{assistantName}</div>
            <div className="text-[10px] text-white/75">{statusMeta.label}</div>
          </div>
          {expanded ? <ChevronDown className="w-3.5 h-3.5 text-white/70" /> : <ChevronUp className="w-3.5 h-3.5 text-white/70" />}
        </button>

        {pendingApproval && !expanded && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="ml-0.5 px-2 py-1 rounded-full bg-amber-400 text-[#1A241E] text-[10px] font-extrabold cursor-pointer animate-pulse inline-flex items-center gap-1"
          >
            <BellRing className="w-3 h-3" />
            <span>{pendingApproval.kind === 'online_order' ? 'ອອນລາຍໃໝ່' : 'ຈອງໂຕະ'}</span>
          </button>
        )}

        {status === 'sleeping' && (
          <button
            type="button"
            onClick={handleWakeNow}
            className="ml-1 px-2 py-1 rounded-full bg-amber-400 text-[#1A241E] text-[10px] font-extrabold cursor-pointer hover:bg-amber-300 inline-flex items-center gap-1"
          >
            <Sun className="w-3 h-3" />
            <span>{lang === 'lo' ? 'ປຸກດຽວນີ້' : 'Wake'}</span>
          </button>
        )}

        {status === 'cooldown' && (
          <span className="ml-1 text-[10px] text-amber-300 font-bold flex items-center gap-0.5">
            <ShieldAlert className="w-3 h-3" />
            {cooldownLeftSec}s
          </span>
        )}
      </div>
    </div>
  );
}
