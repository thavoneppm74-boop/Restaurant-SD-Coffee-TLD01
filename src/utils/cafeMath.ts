import type {
  Category,
  CurrencyCode,
  DiningTable,
  ExchangeRates,
  IngredientBatch,
  KitchenStation,
  KitchenTicket,
  LanguageCode,
  LoyaltyConfig,
  MemberTier,
  OrderLineItem,
  Product,
} from '../types/cafe';

export function sanitizeDocId(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120) || `id_${Date.now()}`;
}

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return sanitizeDocId(`${prefix}_${Date.now()}_${rand}`);
}

export function convertCurrency(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  rates: ExchangeRates,
): number {
  if (!Number.isFinite(amount)) return 0;
  if (from === to) return amount;
  const fromInLak = amount * (rates[from] || 1);
  const toRate = rates[to] || 1;
  const converted = fromInLak / toRate;
  return to === 'LAK' ? Math.round(converted) : Math.round(converted * 100) / 100;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'LAK') {
    return `${Math.round(safe).toLocaleString('en-US')} ₭`;
  }
  if (currency === 'THB') {
    return `${safe.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ฿`;
  }
  return `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDateTime(ms: number | undefined, lang: LanguageCode): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  const timePart = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  return lang === 'lo' ? `${datePart} · ${timePart}` : `${datePart} ${timePart}`;
}

export function computeOrderFinancials(params: {
  items: OrderLineItem[];
  discountAmount?: number;
  promoDiscountAmount?: number;
  manualDiscountAmount?: number;
  serviceChargeRate: number;
  taxRate: number;
  paidAmount: number;
  currency: CurrencyCode;
  baseCurrency: CurrencyCode;
  rates: ExchangeRates;
}) {
  const activeItems = params.items.filter((i) => !i.voided);
  const subtotalBase = activeItems.reduce(
    (sum, item) => sum + item.qty * (item.unitPrice + item.modifierDelta),
    0,
  );
  const subtotal = convertCurrency(subtotalBase, params.baseCurrency, params.currency, params.rates);
  const safePromo = Math.min(Math.max(0, params.promoDiscountAmount || 0), subtotal);
  const afterPromo = Math.max(0, subtotal - safePromo);
  const serviceChargeAmount =
    params.currency === 'LAK'
      ? Math.round((afterPromo * params.serviceChargeRate) / 100)
      : Math.round(((afterPromo * params.serviceChargeRate) / 100) * 100) / 100;
  const taxable = afterPromo + serviceChargeAmount;
  const taxAmount =
    params.currency === 'LAK'
      ? Math.round((taxable * params.taxRate) / 100)
      : Math.round(((taxable * params.taxRate) / 100) * 100) / 100;
  const totalBeforeManualDiscount = Math.max(0, taxable + taxAmount);
  const rawManual =
    params.manualDiscountAmount !== undefined
      ? params.manualDiscountAmount
      : Math.max(0, (params.discountAmount || 0) - safePromo);
  const safeManual = Math.min(Math.max(0, rawManual), totalBeforeManualDiscount);
  const safeDiscount =
    params.currency === 'LAK'
      ? Math.round(safePromo + safeManual)
      : Math.round((safePromo + safeManual) * 100) / 100;
  const netTotal = Math.max(
    0,
    params.currency === 'LAK'
      ? Math.round(totalBeforeManualDiscount - safeManual)
      : Math.round((totalBeforeManualDiscount - safeManual) * 100) / 100,
  );
  const safePaid = Math.max(0, params.paidAmount);
  const dueAmount = Math.max(
    0,
    params.currency === 'LAK'
      ? Math.round(netTotal - safePaid)
      : Math.round((netTotal - safePaid) * 100) / 100,
  );
  const cogsCost = activeItems.reduce((sum, item) => sum + item.qty * (item.cogsPerUnit || 0), 0);

  return {
    subtotal,
    discountAmount: safeDiscount,
    serviceChargeAmount,
    taxAmount,
    netTotal,
    paidAmount: safePaid,
    dueAmount,
    cogsCost,
  };
}

export function computeWeightedAverageCost(
  currentQty: number,
  currentWac: number,
  receivedQty: number,
  receivedUnitCost: number,
): number {
  const safeCurrentQty = Math.max(0, currentQty);
  const safeReceivedQty = Math.max(0, receivedQty);
  const totalQty = safeCurrentQty + safeReceivedQty;
  if (totalQty <= 0) return currentWac;
  const totalVal = safeCurrentQty * currentWac + safeReceivedQty * receivedUnitCost;
  return Math.round((totalVal / totalQty) * 100) / 100;
}

/**
 * FEFO (First Expired, First Out) deduction across ingredient batches.
 */
export function deductBatchesFEFO(
  batches: IngredientBatch[],
  qtyToDeduct: number,
): IngredientBatch[] {
  if (qtyToDeduct <= 0 || batches.length === 0) return batches;
  const sorted = [...batches].sort((a, b) => {
    const expA = a.expiryDate || '9999-12-31';
    const expB = b.expiryDate || '9999-12-31';
    return expA.localeCompare(expB);
  });
  let remaining = qtyToDeduct;
  const updated: IngredientBatch[] = [];
  for (const batch of sorted) {
    if (remaining <= 0) {
      updated.push(batch);
      continue;
    }
    if (batch.qtyBase <= remaining) {
      remaining -= batch.qtyBase;
    } else {
      updated.push({ ...batch, qtyBase: batch.qtyBase - remaining });
      remaining = 0;
    }
  }
  return updated;
}

export function computePayrollNet(params: {
  baseSalary: number;
  otPay: number;
  bonus: number;
  advanceDeducted: number;
  otherDeductions: number;
}): number {
  const gross = Math.max(0, params.baseSalary) + Math.max(0, params.otPay) + Math.max(0, params.bonus);
  const deduct = Math.max(0, params.advanceDeducted) + Math.max(0, params.otherDeductions);
  return Math.max(0, gross - deduct);
}

export function emailToInviteKey(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
}

function resolveZoneSortKey(zone: string, representativeCode?: string): string {
  const z = (zone || '').trim();
  const explicit = z.match(/^(?:zone|ໂຊນ|area|floor|ຊັ້ນ)?\s*([a-zA-Z0-9]+)$/i);
  if (explicit) {
    return `1_${explicit[1].toUpperCase()}`;
  }
  const knownOrder: Record<string, string> = {
    'Indoor Hall': '1_A',
    'Indoor Café': '1_A',
    'ຫ້ອງແອໃນຮ້ານ': '1_A',
    'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)': '1_A',
    Indoor: '1_A',
    'ໂຊນໃນຮ້ານ': '1_A',
    'Café Bar': '1_B',
    'ບາກາເຟ': '1_B',
    'ບາ ກາເຟ': '1_B',
    'Bar Front': '1_C',
    'ໜ້າບາ': '1_C',
    'Garden Terrace': '1_F',
    'ລະບຽງສ່ວນ': '1_F',
    'ລະບຽງສວນ': '1_F',
    'Garden Patio': '1_G',
    'Outdoor Garden': '1_G',
    'ສວນນອກຮ້ານ': '1_G',
    'ໂຊນສວນນອກຮ້ານ': '1_G',
    Garden: '1_G',
    'ໂຊນສວນ': '1_G',
    Private: '1_VIP',
    'VIP Room': '1_VIP',
    'ຫ້ອງສ່ວນຕົວ': '1_VIP',
    'ຫ້ອງ VIP': '1_VIP',
    '2nd Floor': '1_Z2',
    'ຊັ້ນ 2': '1_Z2',
  };
  if (knownOrder[z]) return knownOrder[z];
  if (representativeCode) {
    const prefix = representativeCode.trim().match(/^([a-zA-Z]+)/);
    if (prefix) return `2_${prefix[1].toUpperCase()}_${z}`;
  }
  return `3_${z}`;
}

export function sortTablesByZoneAndNumber<T extends { zone: string; code: string; name: string }>(list: T[]): T[] {
  const minCodeByZone = new Map<string, string>();
  for (const tbl of list) {
    const cur = minCodeByZone.get(tbl.zone);
    const code = tbl.code || tbl.name;
    if (!cur || code.localeCompare(cur, undefined, { numeric: true, sensitivity: 'base' }) < 0) {
      minCodeByZone.set(tbl.zone, code);
    }
  }

  return [...list].sort((a, b) => {
    const za = resolveZoneSortKey(a.zone, minCodeByZone.get(a.zone));
    const zb = resolveZoneSortKey(b.zone, minCodeByZone.get(b.zone));
    const zoneCmp = za.localeCompare(zb, undefined, { numeric: true, sensitivity: 'base' });
    if (zoneCmp !== 0) return zoneCmp;
    const rawZoneCmp = (a.zone || '').localeCompare(b.zone || '', undefined, { numeric: true, sensitivity: 'base' });
    if (rawZoneCmp !== 0) return rawZoneCmp;
    const codeCmp = (a.code || '').localeCompare(b.code || '', undefined, { numeric: true, sensitivity: 'base' });
    if (codeCmp !== 0) return codeCmp;
    return (a.name || '').localeCompare(b.name || '', undefined, { numeric: true, sensitivity: 'base' });
  });
}

export function sortZoneList(zones: string[], tables: DiningTable[]): string[] {
  const minCodeByZone = new Map<string, string>();
  for (const tbl of tables) {
    const cur = minCodeByZone.get(tbl.zone);
    const code = tbl.code || tbl.name;
    if (!cur || code.localeCompare(cur, undefined, { numeric: true, sensitivity: 'base' }) < 0) {
      minCodeByZone.set(tbl.zone, code);
    }
  }
  return [...zones].sort((a, b) => {
    const za = resolveZoneSortKey(a, minCodeByZone.get(a));
    const zb = resolveZoneSortKey(b, minCodeByZone.get(b));
    const cmp = za.localeCompare(zb, undefined, { numeric: true, sensitivity: 'base' });
    if (cmp !== 0) return cmp;
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  });
}

const CATEGORY_PREP_MINUTES: Record<string, number> = {
  cat_drinks: 3,
  cat_coffee: 4,
  cat_tea: 4,
  cat_desserts: 5,
  cat_snacks: 8,
  cat_noodles: 12,
  cat_food: 15,
};

const STATION_PREP_MINUTES: Record<KitchenStation, number> = {
  bar: 4,
  dessert: 5,
  kitchen: 12,
};

export function getExpectedPrepMinutesForProduct(categoryId?: string, station: KitchenStation = 'kitchen'): number {
  if (categoryId && CATEGORY_PREP_MINUTES[categoryId] !== undefined) {
    return CATEGORY_PREP_MINUTES[categoryId];
  }
  return STATION_PREP_MINUTES[station] ?? 10;
}

export function getTicketExpectedPrepMinutes(ticket: KitchenTicket, products: Product[]): number {
  let maxMins = 0;
  for (const item of ticket.items) {
    const matched = products.find(
      (p) => p.name === item.name || p.nameLo === item.nameLo,
    );
    const mins = getExpectedPrepMinutesForProduct(matched?.categoryId, ticket.station);
    if (mins > maxMins) maxMins = mins;
  }
  return maxMins > 0 ? maxMins : STATION_PREP_MINUTES[ticket.station] ?? 10;
}

export function sortProductsByCategoryAndOrder(
  list: Product[],
  categories: Category[],
): Product[] {
  const catOrderMap = new Map<string, number>();
  for (const c of categories) {
    catOrderMap.set(c.id, Number.isFinite(c.sortOrder) ? c.sortOrder : 9999);
  }
  return [...list].sort((a, b) => {
    const orderA = catOrderMap.get(a.categoryId) ?? 9999;
    const orderB = catOrderMap.get(b.categoryId) ?? 9999;
    if (orderA !== orderB) return orderA - orderB;
    const catCmp = (a.categoryId || '').localeCompare(b.categoryId || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (catCmp !== 0) return catCmp;
    const skuCmp = (a.sku || '').localeCompare(b.sku || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    });
    if (skuCmp !== 0) return skuCmp;
    return (a.nameLo || a.name || '').localeCompare(b.nameLo || b.name || '', undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

export function formatShortReservationBadge(reservation?: DiningTable['reservation']): string {
  if (!reservation) return '';
  let datePart = '';
  if (reservation.date) {
    const m = reservation.date.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) {
      datePart = `${Number(m[3])}/${Number(m[2])}/${m[1].slice(-2)}`;
    } else {
      datePart = reservation.date;
    }
  }
  let timePart = reservation.time || '';
  const tm = timePart.match(/^0?(\d{1,2}):(\d{2})/);
  if (tm) {
    timePart = `${tm[1]}:${tm[2]}`;
  }
  return [datePart, timePart].filter(Boolean).join(' · ');
}

export function formatDateDMY(dateStr?: string): string {
  if (!dateStr) return '—';
  const m = dateStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return dateStr;
  return `${String(Number(m[3])).padStart(2, '0')}/${String(Number(m[2])).padStart(2, '0')}/${m[1]}`;
}

export function toLocalYMD(ms: number = Date.now()): string {
  const d = new Date(Number.isFinite(ms) ? ms : Date.now());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatTimeHM(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '—';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatElapsedDuration(startMs: number | undefined, nowMs: number, lang: LanguageCode): string {
  if (!startMs || !Number.isFinite(startMs) || startMs <= 0) return '';
  const totalMins = Math.max(0, Math.floor((nowMs - startMs) / 60000));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs > 0) {
    return lang === 'lo' ? `${hrs} ຊມ ${mins} ນທ` : `${hrs}h ${mins}m`;
  }
  return lang === 'lo' ? `${mins} ນາທີ` : `${mins}m`;
}

export function parseReservationDateTimeMs(dateStr?: string, timeStr?: string): number | undefined {
  if (!dateStr || !timeStr) return undefined;
  const dm = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const tm = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!dm || !tm) return undefined;
  const d = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), Number(tm[1]), Number(tm[2]), 0, 0);
  const ms = d.getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

export function getTicketTimingInfo(ticket: KitchenTicket, products: Product[], nowMs: number) {
  const expectedMins = getTicketExpectedPrepMinutes(ticket, products);
  const leadMinutes = Math.max(5, Math.min(1440, Number(ticket.alertMinutesBefore ?? 60)));
  if (ticket.status === 'cancelled') {
    return {
      isScheduled: Boolean(ticket.scheduledForMs && ticket.scheduledForMs > 0),
      expectedMins,
      leadMinutes,
      minsAgo: 0,
      minsUntilArrival: 0,
      isWaitingFutureWindow: false,
      isWithinOneHourAlert: false,
      isOverdue: false,
    };
  }
  const isScheduled = Boolean(ticket.scheduledForMs && ticket.scheduledForMs > 0);
  if (!isScheduled || !ticket.scheduledForMs) {
    const minsAgo = Math.max(0, Math.floor((nowMs - ticket.createdAtMs) / 60000));
    const isOverdue = ticket.status !== 'ready' && minsAgo >= expectedMins;
    return {
      isScheduled: false,
      expectedMins,
      leadMinutes,
      minsAgo,
      minsUntilArrival: 0,
      isWaitingFutureWindow: false,
      isWithinOneHourAlert: false,
      isOverdue,
    };
  }

  const msUntilArrival = ticket.scheduledForMs - nowMs;
  const minsUntilArrival = Math.ceil(msUntilArrival / 60000);
  const leadMs = leadMinutes * 60 * 1000;
  const isWaitingFutureWindow = ticket.status !== 'ready' && msUntilArrival > leadMs;
  const isWithinOneHourAlert = ticket.status === 'pending' && msUntilArrival <= leadMs;
  const prepWindowStartMs = ticket.scheduledForMs - leadMs;
  const minsAgo =
    nowMs < prepWindowStartMs ? 0 : Math.max(0, Math.floor((nowMs - prepWindowStartMs) / 60000));
  const isOverdue =
    ticket.status !== 'ready' && nowMs >= ticket.scheduledForMs + expectedMins * 60000;

  return {
    isScheduled: true,
    expectedMins,
    leadMinutes,
    minsAgo,
    minsUntilArrival,
    isWaitingFutureWindow,
    isWithinOneHourAlert,
    isOverdue,
  };
}

export const FALLBACK_LOYALTY_CONFIG: LoyaltyConfig = {
  lakPerEarnPoint: 10000,
  lakPerRedeemPoint: 1000,
  minRedeemPoints: 10,
  welcomeBonusPoints: 20,
  tiers: {
    bronze: { minPoints: 0, discountPercent: 0 },
    silver: { minPoints: 100, discountPercent: 3 },
    gold: { minPoints: 350, discountPercent: 6 },
    vip: { minPoints: 1000, discountPercent: 10 },
  },
};

export function resolveLoyaltyConfig(config?: Partial<LoyaltyConfig>): LoyaltyConfig {
  return {
    lakPerEarnPoint: Math.max(100, Number(config?.lakPerEarnPoint ?? FALLBACK_LOYALTY_CONFIG.lakPerEarnPoint)),
    lakPerRedeemPoint: Math.max(1, Number(config?.lakPerRedeemPoint ?? FALLBACK_LOYALTY_CONFIG.lakPerRedeemPoint)),
    minRedeemPoints: Math.max(1, Number(config?.minRedeemPoints ?? FALLBACK_LOYALTY_CONFIG.minRedeemPoints)),
    welcomeBonusPoints: Math.max(0, Number(config?.welcomeBonusPoints ?? FALLBACK_LOYALTY_CONFIG.welcomeBonusPoints)),
    tiers: {
      bronze: {
        minPoints: Math.max(0, Number(config?.tiers?.bronze?.minPoints ?? FALLBACK_LOYALTY_CONFIG.tiers.bronze.minPoints)),
        discountPercent: Math.max(0, Math.min(50, Number(config?.tiers?.bronze?.discountPercent ?? FALLBACK_LOYALTY_CONFIG.tiers.bronze.discountPercent))),
      },
      silver: {
        minPoints: Math.max(0, Number(config?.tiers?.silver?.minPoints ?? FALLBACK_LOYALTY_CONFIG.tiers.silver.minPoints)),
        discountPercent: Math.max(0, Math.min(50, Number(config?.tiers?.silver?.discountPercent ?? FALLBACK_LOYALTY_CONFIG.tiers.silver.discountPercent))),
      },
      gold: {
        minPoints: Math.max(0, Number(config?.tiers?.gold?.minPoints ?? FALLBACK_LOYALTY_CONFIG.tiers.gold.minPoints)),
        discountPercent: Math.max(0, Math.min(50, Number(config?.tiers?.gold?.discountPercent ?? FALLBACK_LOYALTY_CONFIG.tiers.gold.discountPercent))),
      },
      vip: {
        minPoints: Math.max(0, Number(config?.tiers?.vip?.minPoints ?? FALLBACK_LOYALTY_CONFIG.tiers.vip.minPoints)),
        discountPercent: Math.max(0, Math.min(50, Number(config?.tiers?.vip?.discountPercent ?? FALLBACK_LOYALTY_CONFIG.tiers.vip.discountPercent))),
      },
    },
  };
}

export function normalizeMemberTier(tier?: string): MemberTier {
  if (tier === 'vip' || tier === 'gold' || tier === 'silver' || tier === 'bronze') return tier;
  return 'bronze';
}

export function calculateMemberTier(lifetimePoints: number, loyaltyConfig?: LoyaltyConfig): MemberTier {
  const cfg = resolveLoyaltyConfig(loyaltyConfig);
  const pts = Math.max(0, Number(lifetimePoints) || 0);
  if (pts >= cfg.tiers.vip.minPoints) return 'vip';
  if (pts >= cfg.tiers.gold.minPoints) return 'gold';
  if (pts >= cfg.tiers.silver.minPoints) return 'silver';
  return 'bronze';
}

export function getNextTierProgress(
  lifetimePoints: number,
  loyaltyConfig?: LoyaltyConfig,
): { currentTier: MemberTier; nextTier: MemberTier | null; pointsRemaining: number } {
  const cfg = resolveLoyaltyConfig(loyaltyConfig);
  const pts = Math.max(0, Math.round(Number(lifetimePoints) || 0));
  const currentTier = calculateMemberTier(pts, cfg);
  if (currentTier === 'bronze') {
    return {
      currentTier,
      nextTier: 'silver',
      pointsRemaining: Math.max(0, cfg.tiers.silver.minPoints - pts),
    };
  }
  if (currentTier === 'silver') {
    return {
      currentTier,
      nextTier: 'gold',
      pointsRemaining: Math.max(0, cfg.tiers.gold.minPoints - pts),
    };
  }
  if (currentTier === 'gold') {
    return {
      currentTier,
      nextTier: 'vip',
      pointsRemaining: Math.max(0, cfg.tiers.vip.minPoints - pts),
    };
  }
  return { currentTier: 'vip', nextTier: null, pointsRemaining: 0 };
}

export function computePointsEarned(
  baseAmount: number,
  baseCurrency: CurrencyCode = 'LAK',
  rates?: ExchangeRates,
  loyaltyConfig?: LoyaltyConfig,
): number {
  const cfg = resolveLoyaltyConfig(loyaltyConfig);
  const amountLak =
    baseCurrency === 'LAK'
      ? baseAmount
      : convertCurrency(baseAmount, baseCurrency, 'LAK', rates || { LAK: 1, THB: 650, USD: 22000 });
  if (!Number.isFinite(amountLak) || amountLak <= 0) return 0;
  return Math.floor(amountLak / cfg.lakPerEarnPoint);
}

export function pointsToBaseDiscount(
  points: number,
  baseCurrency: CurrencyCode = 'LAK',
  rates?: ExchangeRates,
  loyaltyConfig?: LoyaltyConfig,
): number {
  const cfg = resolveLoyaltyConfig(loyaltyConfig);
  const lakDiscount = Math.max(0, Math.floor(points)) * cfg.lakPerRedeemPoint;
  if (baseCurrency === 'LAK') return lakDiscount;
  return convertCurrency(lakDiscount, 'LAK', baseCurrency, rates || { LAK: 1, THB: 650, USD: 22000 });
}



