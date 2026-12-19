import type { DiningTable, ModifierGroup, Product } from '../types/cafe';

export interface ParsedVoiceActionItem {
  productId?: string;
  productName: string;
  qty: number;
  sizeName?: string;
  note?: string;
  unitPrice?: number;
}

export interface ParsedVoiceAction {
  type:
    | 'none'
    | 'navigate'
    | 'open_launcher'
    | 'open_customer_display'
    | 'open_split_screens'
    | 'open_online_store'
    | 'select_table'
    | 'select_takeaway'
    | 'select_category'
    | 'add_items_to_table'
    | 'remove_item'
    | 'send_kitchen'
    | 'read_bill'
    | 'read_daily_sales'
    | 'request_checkout_confirmation'
    | 'checkout_payment'
    | 'save_credit_bill'
    | 'settle_credit_bill'
    | 'create_menu_item'
    | 'edit_menu_item'
    | 'create_category'
    | 'edit_category'
    | 'delete_category'
    | 'create_table'
    | 'edit_table'
    | 'delete_table'
    | 'approve_online_order'
    | 'approve_reservation'
    | 'enroll_member'
    | 'check_inventory_stock'
    | 'click_button'
    | 'sleep_assistant';
  targetModule?: string;
  tableQuery?: string;
  isTakeaway?: boolean;
  categoryName?: string;
  buttonLabel?: string;
  readDetailed?: boolean;
  orderId?: string;
  reservationId?: string;
  enrollMember?: boolean;
  verifyPayment?: boolean;
  productQuery?: string;
  ingredientQuery?: string;
  customerName?: string;
  customerPhone?: string;
  paymentMethod?: 'cash' | 'bank_transfer' | 'qr' | 'mixed' | 'credit';
  cashAmount?: number;
  transferAmount?: number;
  creditAmount?: number;
  items?: ParsedVoiceActionItem[];
  newNameLo?: string;
  newNameEn?: string;
  newPrice?: number;
  oldName?: string;
  station?: 'kitchen' | 'bar' | 'dessert';
  seats?: number;
  zoneLo?: string;
}

export interface ParsedVoiceResponse {
  replyText: string;
  needsClarification?: boolean;
  shouldSleepAfterReply?: boolean;
  blockedSystemCommand?: boolean;
  pendingQuestionType?:
    | 'none'
    | 'need_table'
    | 'need_size'
    | 'confirm_cash_and_transfer'
    | 'confirm_create_menu'
    | 'confirm_credit_customer';
  actions: ParsedVoiceAction[];
}

const FORBIDDEN_PATTERNS = [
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

const SLEEP_PHRASES = [
  'ພັກຜ່ອນ',
  'ໄປພັກ',
  'ນອນກ່ອນ',
  'ຢຸດຟັງ',
  'ປິດໄມ',
  'sleep',
  'go to sleep',
  'rest now',
];

const DEFAULT_WAKE_ALIASES = ['ເຄົາເຕີ້', 'ເຄົ້າເຕີ້', 'ເຄົາເຕີ', 'ຄົນຫຼໍ່', 'ຄົນຫລໍ່', 'ຄົນງາມ', 'counter'];

export function isForbiddenSystemPhrase(text: string): boolean {
  const lower = String(text || '').toLowerCase();
  return FORBIDDEN_PATTERNS.some((p) => lower.includes(p));
}

export function detectSleepPhrase(text: string): boolean {
  const lower = String(text || '').toLowerCase().trim();
  return SLEEP_PHRASES.some((p) => lower.includes(p));
}

export function normalizeLaoDigits(text: string): string {
  const map: Record<string, string> = {
    '໐': '0',
    '໑': '1',
    '໒': '2',
    '໓': '3',
    '໔': '4',
    '໕': '5',
    '໖': '6',
    '໗': '7',
    '໘': '8',
    '໙': '9',
  };
  return String(text || '').replace(/[໐-໙]/g, (ch) => map[ch] || ch);
}

export function detectWakeOrDirectCommand(
  text: string,
  assistantName = 'ເຄົາເຕີ້',
): { woken: boolean; hasExplicitWakeWord: boolean; cleanedText: string } {
  const raw = normalizeLaoDigits(text).trim();
  if (!raw) return { woken: false, hasExplicitWakeWord: false, cleanedText: '' };

  const aliases = Array.from(new Set([assistantName.trim().toLowerCase(), ...DEFAULT_WAKE_ALIASES].filter(Boolean)));
  const lower = raw.toLowerCase();
  const hasExplicitWakeWord = aliases.some((alias) => lower.includes(alias));

  let cleaned = raw;
  for (const alias of aliases) {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(escaped, 'gi'), ' ').trim();
  }

  const directTriggers = [
    'ໂຕະ',
    'table',
    'ຊື້ກັບບ້ານ',
    'ກັບບ້ານ',
    'takeaway',
    'ເຊັກບິນ',
    'ໄລ່ເງິນ',
    'ຄິດໄລ່',
    'ຈ່າຍເງິນ',
    'ອ່ານບິນ',
    'ຍອດຂາຍ',
    'ຂາຍໄດ້',
    'ຕິດໜີ້',
    'ອອນລາຍ',
    'ຈອງໂຕະ',
    'ຢືນຢັນ',
    'ສະມາຊິກ',
    'ວັດຖຸດິບ',
    'ອັນໃດໝົດ',
    'ອັນໃດຍັງ',
    'ສົ່ງຄົວ',
    'ເປີດ',
    'ຈໍແຍກ',
    'ຈໍລູກຄ້າ',
    'ເພີ່ມເມນູ',
    'ພັກຜ່ອນ',
    'ຕື່ນ',
  ];
  const hasDirectCommand = directTriggers.some((t) => lower.includes(t));

  return {
    woken: hasExplicitWakeWord || hasDirectCommand,
    hasExplicitWakeWord,
    cleanedText: cleaned || raw,
  };
}

export function fuzzyMatchTable(query: string, tables: DiningTable[]): DiningTable | null {
  const q = normalizeLaoDigits(query).toLowerCase().trim();
  if (!q) return null;
  const numMatch = q.match(/(\d+)/);
  const targetNum = numMatch ? numMatch[1] : null;

  for (const tbl of tables) {
    const nameLo = normalizeLaoDigits(tbl.nameLo || '').toLowerCase();
    const nameEn = normalizeLaoDigits(tbl.name || '').toLowerCase();
    const code = normalizeLaoDigits(tbl.code || '').toLowerCase();
    if (q === nameLo || q === nameEn || q === code) return tbl;
  }

  if (targetNum) {
    for (const tbl of tables) {
      const codeDigits = tbl.code.replace(/\D/g, '');
      const nameDigits = (tbl.nameLo || tbl.name).replace(/\D/g, '');
      if (codeDigits === targetNum || nameDigits === targetNum) return tbl;
    }
  }

  return (
    tables.find((t) => {
      const lo = (t.nameLo || '').toLowerCase();
      const en = (t.name || '').toLowerCase();
      return (lo && (q.includes(lo) || lo.includes(q))) || (en && (q.includes(en) || en.includes(q)));
    }) || null
  );
}

export function fuzzyMatchProduct(
  query: string,
  products: Product[],
): { product: Product; score: number } | null {
  const q = normalizeLaoDigits(query).toLowerCase().replace(/\s+/g, '');
  if (!q) return null;

  let best: { product: Product; score: number } | null = null;
  for (const p of products) {
    if (p.isArchived || !p.isActive) continue;
    const lo = (p.nameLo || '').toLowerCase().replace(/\s+/g, '');
    const en = (p.name || '').toLowerCase().replace(/\s+/g, '');

    let score = 0;
    if (lo === q || en === q) score = 100;
    else if ((lo && q.includes(lo)) || (en && q.includes(en))) score = 85;
    else if ((lo && lo.includes(q)) || (en && en.includes(q))) score = 70;
    else {
      // Character overlap heuristic for short Lao food names
      const chars = Array.from(new Set(q.split('')));
      const hitLo = lo ? chars.filter((c) => lo.includes(c)).length / Math.max(1, lo.length) : 0;
      const hitEn = en ? chars.filter((c) => en.includes(c)).length / Math.max(1, en.length) : 0;
      score = Math.round(Math.max(hitLo, hitEn) * 60);
    }

    if (score >= 48 && (!best || score > best.score)) {
      best = { product: p, score };
    }
  }
  return best;
}

export function matchSizeModifier(
  hint: string | undefined,
  product: Product,
  modifierGroups: ModifierGroup[],
): { name: string; priceDelta: number } | null {
  if (!hint) return null;
  const q = hint.toLowerCase();
  const groupIds = product.modifierGroupIds || [];
  const relevantGroups = modifierGroups.filter((g) => groupIds.includes(g.id));
  for (const grp of relevantGroups) {
    for (const opt of grp.options || []) {
      const optLo = (opt.nameLo || '').toLowerCase();
      const optEn = (opt.name || '').toLowerCase();
      if (
        (optLo && (q.includes(optLo) || optLo.includes(q))) ||
        (optEn && (q.includes(optEn) || optEn.includes(q)))
      ) {
        return { name: opt.nameLo || opt.name, priceDelta: Number(opt.priceDelta) || 0 };
      }
    }
  }
  return null;
}

/**
 * Zero-quota local fast parser for common unambiguous Lao voice intents
 * (navigation, split screens, sleep, system block, sales total, multi-table orders).
 * Returns null if ambiguous/conversational -> delegates to Gemini NLU.
 */
export function tryLocalVoiceParse(
  transcript: string,
  assistantName: string,
  tables: DiningTable[],
  products: Product[],
): ParsedVoiceResponse | null {
  const normalized = normalizeLaoDigits(transcript).trim();
  if (!normalized) return null;

  if (isForbiddenSystemPhrase(normalized)) {
    return {
      replyText: 'ຂໍອະໄພ! ຄຳສັ່ງເຂົ້າ "ກ່ຽວກັບລະບົບ" ຫຼື "ປັບປຸງລະບົບ" ຖືກບລັອກເພື່ອຄວາມປອດໄພ.',
      blockedSystemCommand: true,
      actions: [],
    };
  }

  if (detectSleepPhrase(normalized)) {
    return {
      replyText: `ເຈົ້າ, ${assistantName} ຂໍພັກຜ່ອນກ່ອນເດີ້! ຕ້ອງການຫຍັງເອີ້ນຊື່ໄດ້ທຸກເວລາ.`,
      shouldSleepAfterReply: true,
      actions: [{ type: 'sleep_assistant' }],
    };
  }

  const lower = normalized.toLowerCase();

  // Open 3 split screens
  if (lower.includes('ຈໍແຍກ') || lower.includes('3 ຈໍ') || lower.includes('ສາມຈໍ')) {
    return {
      replyText: 'ເປີດໜ້າຈໍແຍກ 3 ຈໍ ໃຫ້ແລ້ວ: ຈໍບິນລູກຄ້າ, ຈໍເງິນໂອນເຂົ້າທະນາຄານ ແລະ ຈໍເມນູອາຫານ.',
      actions: [{ type: 'open_split_screens' }],
    };
  }

  // Open Home Launcher
  if (lower === 'ໜ້າຫຼັກ' || lower === 'ເປີດໜ້າຫຼັກ' || lower.includes('ກັບໜ້າຫຼັກ')) {
    return {
      replyText: 'ເປີດໜ້າຫຼັກໃຫ້ແລ້ວເຈົ້າ.',
      actions: [{ type: 'open_launcher' }],
    };
  }

  // Pure navigation phrases (short, single command)
  const navMap: Array<{ keys: string[]; module: string; labelLo: string }> = [
    { keys: ['ໜ້າຂາຍ', 'ຂາຍໜ້າຮ້ານ', 'pos'], module: 'pos', labelLo: 'ໜ້າຂາຍ POS' },
    { keys: ['ຈໍຄົວ', 'kds', 'ໜ້າຈໍຄົວ'], module: 'kds', labelLo: 'ຈໍຄົວ KDS' },
    { keys: ['ອໍເດີອອນລາຍ', 'ສັ່ງອອນລາຍ'], module: 'online_orders', labelLo: 'ອໍເດີອອນລາຍ' },
    { keys: ['ແຜນຜັງໂຕະ', 'ຈັດການໂຕະ', 'ໜ້າໂຕະ'], module: 'tables', labelLo: 'ແຜນຜັງໂຕະ' },
    { keys: ['ການເງິນ', 'ບັນຊີການເງິນ'], module: 'finance', labelLo: 'ການເງິນ' },
    { keys: ['ຈັດການເມນູ', 'ໜ້າເມນູ'], module: 'menu', labelLo: 'ຈັດການເມນູ' },
    { keys: ['ລາຍງານ', 'ຍອດຂາຍລາຍງານ'], module: 'reports', labelLo: 'ລາຍງານ' },
    { keys: ['ຕັ້ງຄ່າ', 'ໜ້າຕັ້ງຄ່າ'], module: 'settings', labelLo: 'ຕັ້ງຄ່າ' },
  ];
  if (normalized.length < 35 && (lower.startsWith('ເປີດ') || lower.startsWith('ໄປ'))) {
    for (const nav of navMap) {
      if (nav.keys.some((k) => lower.includes(k))) {
        return {
          replyText: `ເປີດ${nav.labelLo}ໃຫ້ແລ້ວເຈົ້າ.`,
          actions: [{ type: 'navigate', targetModule: nav.module }],
        };
      }
    }
  }

  // Daily sales inquiry
  if (
    (lower.includes('ຍອດຂາຍ') || lower.includes('ຂາຍໄດ້') || lower.includes('ລາຍໄດ້')) &&
    (lower.includes('ເທົ່າໃດ') || lower.includes('ມື້ນີ້') || lower.includes('ສະຫຼຸບ'))
  ) {
    return {
      replyText: 'ກຳລັງກວດສອບຍອດຂາຍມື້ນີ້ໃຫ້ເຈົ້າ...',
      actions: [{ type: 'read_daily_sales' }],
    };
  }

  // Stock / ingredient availability inquiry
  if (
    lower.includes('ວັດຖຸດິບ') ||
    lower.includes('ອັນໃດໝົດ') ||
    lower.includes('ອັນໃດຍັງ') ||
    lower.includes('ສາງວັດຖຸດິບ') ||
    lower.includes('ຮັບອໍເດີຫຍັງໄດ້') ||
    lower.includes('ມີຫຍັງຂາຍແດ່')
  ) {
    return {
      replyText: 'ກຳລັງກວດສອບສາງວັດຖຸດິບ ແລະ ເມນູທີ່ພ້ອມຂາຍໃຫ້ເຈົ້າ...',
      actions: [{ type: 'check_inventory_stock', productQuery: normalized }],
    };
  }

  // Send current order to kitchen
  if (lower.includes('ສົ່ງຄົວ') || lower.includes('ສັ່ງຄົວ') || lower === 'ສົ່ງອໍເດີ') {
    const tblMatch = normalized.match(/(?:ໂຕະ|table)\s*([a-zA-Z0-9]+)/i);
    return {
      replyText: 'ສົ່ງອໍເດີເຂົ້າຄົວແລ້ວເຈົ້າ!',
      actions: [{ type: 'send_kitchen', tableQuery: tblMatch ? tblMatch[1] : undefined }],
    };
  }

  // Approve pending online order / table reservation (+ optional loyalty member enrollment)
  const wantsMember = lower.includes('ສະມາຊິກ') || lower.includes('ເຂົ້າລະບົບ') || lower.includes('ບັນທຶກຊື່');
  if (
    lower.includes('ຢືນຢັນອອນລາຍ') ||
    lower.includes('ຮັບອໍເດີອອນລາຍ') ||
    lower.includes('ກົດຢືນຢັນ') ||
    (wantsMember && (lower.includes('ຢືນຢັນ') || lower.includes('ຮັບ') || lower.includes('ເອົາ')))
  ) {
    return {
      replyText: 'ກຳລັງຢືນຢັນອໍເດີ ແລະ ຈັດການລະບົບສະມາຊິກໃຫ້ເຈົ້າ...',
      actions: [
        {
          type: 'approve_online_order',
          enrollMember: wantsMember || !lower.includes('ບໍ່ເອົາ'),
          verifyPayment: lower.includes('ໂອນ') || lower.includes('ຈ່າຍແລ້ວ'),
        },
      ],
    };
  }

  if (lower.includes('ຢືນຢັນຈອງ') || lower.includes('ຮັບຈອງໂຕະ')) {
    return {
      replyText: 'ກຳລັງຢືນຢັນການຈອງໂຕະໃຫ້ເຈົ້າ...',
      actions: [{ type: 'approve_reservation', enrollMember: wantsMember }],
    };
  }

  // Customer QR / Bill Screen
  if (lower.includes('ຈໍລູກຄ້າ') || lower.includes('ຈໍບິນລູກຄ້າ') || lower.includes('ຈໍ 2')) {
    return {
      replyText: 'ເປີດໜ້າຈໍລູກຄ້າໃຫ້ແລ້ວເຈົ້າ.',
      actions: [{ type: 'open_customer_display' }],
    };
  }

  // Fast local parse for explicit multi-table or table + items (e.g. "ໂຕະ 1 ເຝີ ຖ້ວຍນ້ອຍ 1 ແລະ ໂຕະ 2 ໝີ່ຈິນ 2")
  if ((lower.includes('ໂຕະ') || lower.includes('ກັບບ້ານ')) && !lower.includes('ເຊັກບິນ') && !lower.includes('ໄລ່ເງິນ') && !lower.includes('ລົບ') && !lower.includes('ສ້າງ') && !lower.includes('ປ່ຽນ')) {
    const segments = normalized.split(/\s*(?:ແລະ|ກັບ|,)\s*(?=ໂຕະ|ກັບບ້ານ|ຊື້ກັບບ້ານ)/i);
    const extractedActions: ParsedVoiceAction[] = [];

    for (const seg of segments) {
      const isTakeaway = /ກັບບ້ານ/.test(seg);
      const tblMatch = seg.match(/(?:ໂຕະ|table)\s*([a-zA-Z0-9]+)/i);
      const tableQuery = tblMatch ? tblMatch[1] : undefined;
      if (!isTakeaway && !tableQuery) continue;

      if (tableQuery && !fuzzyMatchTable(tableQuery, tables)) continue;

      const bodyWithoutTarget = seg
        .replace(/ຊື້ກັບບ້ານ|ກັບບ້ານ/gi, ' ')
        .replace(/(?:ໂຕະ|table)\s*[a-zA-Z0-9]+/gi, ' ')
        .trim();

      if (!bodyWithoutTarget) {
        if (isTakeaway) {
          extractedActions.push({ type: 'select_takeaway', isTakeaway: true });
        } else if (tableQuery) {
          extractedActions.push({ type: 'select_table', tableQuery });
        }
        continue;
      }

      // Extract item + optional size + qty
      const sizeMatch = bodyWithoutTarget.match(/(ຖ້ວຍນ້ອຍ|ຖ້ວຍໃຫຍ່|ນ້ອຍ|ກາງ|ໃຫຍ່|ພິເສດ|ທຳມະດາ|ເຢັນ|ຮ້ອນ|ປັ່ນ)/i);
      const qtyMatch = bodyWithoutTarget.match(/(\d+)\s*(?:ຖ້ວຍ|ຈານ|ຈອກ|ແກ້ວ|ອັນ)?$/);
      const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1;
      const productCandidate = bodyWithoutTarget
        .replace(/(\d+)\s*(?:ຖ້ວຍ|ຈານ|ຈອກ|ແກ້ວ|ອັນ)?/g, ' ')
        .replace(/(ຖ້ວຍນ້ອຍ|ຖ້ວຍໃຫຍ່|ຈຳນວນ|ເອົາ)/gi, ' ')
        .trim();

      const matched = fuzzyMatchProduct(productCandidate, products);
      if (matched && matched.score >= 70) {
        extractedActions.push({
          type: 'add_items_to_table',
          tableQuery,
          isTakeaway,
          items: [
            {
              productId: matched.product.id,
              productName: matched.product.nameLo || matched.product.name,
              qty,
              sizeName: sizeMatch ? sizeMatch[1] : undefined,
            },
          ],
        });
      }
    }

    if (extractedActions.length > 0 && extractedActions.length === segments.length) {
      return {
        replyText: 'ຮັບທາບ! ກຳລັງຈົດອໍເດີລົງບິນໃຫ້ແລ້ວເຈົ້າ.',
        actions: extractedActions,
      };
    }
  }

  return null;
}
