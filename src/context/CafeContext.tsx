import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirestoreUnavailableError,
  isQuotaExceededError,
  onQuotaExceeded,
  OperationType,
  stripUndefined,
  testConnection,
} from '../lib/firebase';
import {
  DEFAULT_BUSINESS_SETTINGS,
  DEFAULT_LOYALTY_CONFIG,
  ROLE_DEFAULT_PERMISSIONS,
  SEED_ACCOUNTS,
  SEED_BRANCHES,
  SEED_CATEGORIES,
  SEED_CUSTOMERS,
  SEED_EMPLOYEES,
  SEED_INGREDIENTS,
  SEED_MODIFIERS,
  SEED_PRODUCTS,
  SEED_RECIPES,
  SEED_SUPPLIERS,
  SEED_TABLES,
  autoTranslateTableName,
  autoTranslateTableZone,
  labelOrderType,
} from '../constants/i18n';
import type {
  Account,
  Attendance,
  AuditLog,
  Branch,
  BusinessSettings,
  CashShift,
  Category,
  CurrencyCode,
  Customer,
  CustomerDisplayState,
  DiningTable,
  DisplayScreenMode,
  DisplayStationParam,
  Employee,
  Expense,
  GoodsReceipt,
  Ingredient,
  KitchenStation,
  KitchenTicket,
  LanguageCode,
  LoyaltyConfig,
  MemberPointLog,
  ModifierGroup,
  ModuleKey,
  OnlineOrder,
  OnlineOrderStatus,
  Order,
  OrderLineItem,
  Payment,
  Payroll,
  PermissionAction,
  Product,
  Promotion,
  PublicTable,
  PublicTableSlot,
  PurchaseOrder,
  Recipe,
  RecipeItem,
  RecipeSizeKey,
  StaffInvite,
  StockMovement,
  StockMovementType,
  Supplier,
  TableReservation,
  TableReservationStatus,
  UserProfile,
} from '../types/cafe';
import {
  calculateMemberTier,
  computeOrderFinancials,
  computePointsEarned,
  computeWeightedAverageCost,
  convertCurrency,
  deductBatchesFEFO,
  emailToInviteKey,
  makeId,
  normalizeMemberTier,
  parseReservationDateTimeMs,
  resolveLoyaltyConfig,
  sanitizeDocId,
  toLocalYMD,
} from '../utils/cafeMath';
import { buildAutoRecipeDraft } from '../utils/autoRecipe';
import {
  computeConsolidatedToBuyAlerts,
  findDuplicateIngredientGroups,
  findMatchingActiveIngredient,
  mergeRecipeItemsWithSharedIngredient,
} from '../utils/inventoryAlerts';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { installAudioUnlockListeners, playNewOrderSound, playOnlineOrderSound, playOrderReadySound } from '../utils/soundAlerts';
import { translateEnglishToLao, translateLaoToEnglish } from '../utils/laoTranslator';
import {
  canUseLocalServerBridge,
  isCloudFirebaseHost,
  isEmbeddedIframe,
  isLocalLoopbackHost,
  isPrivateLanHost,
  shareKeyToDisplayParams,
  supportsDocumentPip,
  type ShareScreenKey,
} from '../utils/displayLinks';

const LEGACY_BRAND_NAMES = new Set(['SabaiBistro & Café', 'ສະບາຍບິສໂທຣ & ຄາເຟ່', 'SabaiBistro', 'ສະບາຍບິສໂທຣ']);

function normalizeBrandName(value: unknown): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (!str || LEGACY_BRAND_NAMES.has(str)) {
    return DEFAULT_BUSINESS_SETTINGS.businessName;
  }
  return str;
}

function normalizeTagline(value: unknown): string {
  const str = typeof value === 'string' ? value.trim() : '';
  if (!str || str.includes('SabaiBistro') || str.includes('ສະບາຍບິສໂທຣ')) {
    return DEFAULT_BUSINESS_SETTINGS.tagline || '';
  }
  return str;
}

export type AccessStatus = 'loading' | 'signed_out' | 'uninvited' | 'inactive' | 'ready';
export type AppSurface = 'staff' | 'online_store';

export interface DetachedScreenEntry {
  key: ShareScreenKey;
  mode: 'customer' | 'kds' | 'tables' | 'online_store' | 'bank_transfers' | 'menu_board';
  station: DisplayStationParam;
  branchId: string;
  containerEl: HTMLElement;
  pipWindow: Window;
  usedPip?: boolean;
}

export interface PrintModalPayload {
  kind: 'receipt' | 'statement' | 'kitchen_ticket' | 'payslip' | 'expense_receipt';
  title: string;
  order?: Order;
  ticket?: KitchenTicket;
  payroll?: Payroll;
  expense?: Expense;
  accountName?: string;
  branch?: Branch;
  completeReceiptLabel?: string;
  onCompleteReceipt?: () => Promise<void> | void;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
}

const BOOTSTRAP_OWNER_EMAIL = 'msstoulidarestaucoffeeshop@gmail.com';
// Temporary Open Build Mode: every signed-in Google user gets full Owner permissions while building the system.
// Flip to false (and restore isOpenBuildMode() => false in firestore.rules) when ready to enforce strict per-role/per-branch RBAC.
export const OPEN_ACCESS_BUILD_MODE = true;
const OFFLINE_QUEUE_KEY = 'sabaibistro_offline_pos_queue_v1';
const SEEDED_FLAG_KEY = 'sabaibistro_seeded_v2';
const SOUND_MUTE_ONLINE_KEY = 'sabaibistro_mute_online_order_v1';
const SOUND_MUTE_NEW_KEY = 'sabaibistro_mute_new_order_v1';
const SOUND_MUTE_READY_KEY = 'sabaibistro_mute_ready_order_v1';
const LAUNCHER_IDLE_TIMEOUT_KEY = 'sabaibistro_idle_sec_v1';
const STAFF_SURFACE_KEY = 'sabaibistro_staff_surface_v1';
export const CUSTOMER_DISPLAY_CHANNEL_NAME = 'tld_customer_display_v1';
export const CUSTOMER_DISPLAY_STORAGE_PREFIX = 'tld_customer_display_state_';
export const KDS_SYNC_CHANNEL_NAME = 'tld_kds_sync_v1';

function tsToMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (typeof (val as Timestamp).toMillis === 'function') return (val as Timestamp).toMillis();
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : Date.now();
  }
  return Date.now();
}

const REQUIRED_ORDER_KEYS = [
  'orderNumber', 'branchId', 'source', 'orderType', 'items', 'currency',
  'exchangeRatesSnapshot', 'subtotal', 'discountAmount', 'serviceChargeAmount',
  'taxAmount', 'netTotal', 'paidAmount', 'dueAmount', 'cogsCost', 'status',
  'paymentStatus', 'createdByUid', 'createdAt', 'updatedAt',
] as const;

const ALLOWED_ORDER_KEYS = new Set<string>([
  ...REQUIRED_ORDER_KEYS,
  'tableId', 'tableName', 'guestCount', 'customerId', 'customerName',
  'customerPhone', 'deliveryAddress', 'isHeld', 'heldAtMs', 'creditCustomerName',
  'creditCustomerPhone', 'creditDueDate', 'creditNote', 'creditSettledAtMs',
  'voidedByUid', 'voidAuthorizedBy', 'promotionId', 'promotionName',
  'promoDiscountAmount', 'paidByOrderId', 'paidByTableId', 'paidByTableName',
  'sponsoredNote', 'voidReason', 'clientRequestId', 'scheduledForMs',
  'reservationId', 'reservationDate', 'reservationTime', 'alertMinutesBefore',
]);

function isFirestoreTimestampLike(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  const obj = val as { toMillis?: unknown; constructor?: { name?: string } };
  return typeof obj.toMillis === 'function' || obj.constructor?.name === 'Timestamp';
}

function isExactValidFirestoreId(val: unknown, maxLen = 128): boolean {
  return typeof val === 'string' && val.length >= 1 && val.length <= maxLen && /^[a-zA-Z0-9_-]+$/.test(val);
}

function isValidFirestoreId(val: unknown, maxLen = 64): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return /^[a-zA-Z0-9_-]{1,128}$/.test(s) && s.length <= maxLen ? s : '';
}

async function getDocServerFirst(ref: ReturnType<typeof doc>) {
  try {
    return await getDocFromServer(ref);
  } catch {
    return await getDoc(ref);
  }
}

function sanitizeBranchDocId(val: unknown): string {
  const s = isValidFirestoreId(val, 64);
  return s && s !== 'all' ? s : '';
}

const ORDER_OPTIONAL_STRING_KEYS = new Set<string>([
  'tableId', 'tableName', 'customerId', 'customerName', 'customerPhone',
  'deliveryAddress', 'creditCustomerName', 'creditCustomerPhone', 'creditDueDate',
  'creditNote', 'voidedByUid', 'voidAuthorizedBy', 'promotionId', 'promotionName',
  'paidByOrderId', 'paidByTableId', 'paidByTableName', 'sponsoredNote', 'voidReason',
  'clientRequestId', 'reservationId', 'reservationDate', 'reservationTime',
]);

const ORDER_NON_NEG_NUM_KEYS = [
  'subtotal', 'discountAmount', 'serviceChargeAmount', 'taxAmount',
  'netTotal', 'paidAmount', 'dueAmount', 'cogsCost',
] as const;

const ALLOWED_ACCOUNT_KEYS = new Set<string>([
  'branchId', 'name', 'nameLo', 'type', 'currency', 'initialBalance', 'balance', 'createdAt', 'updatedAt',
]);

const ALLOWED_CASH_SHIFT_KEYS = new Set<string>([
  'branchId', 'accountId', 'shiftDate', 'shiftMonth', 'openedByUid', 'openedByName',
  'closedByUid', 'closedByName', 'openingFloat', 'cashIn', 'cashOut', 'expectedCash',
  'countedCash', 'variance', 'note', 'status', 'openedAt', 'closedAt', 'updatedAt',
]);

function parseCleanNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') {
    const cleaned = val.replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function isFirestorePermissionDenied(err: unknown): boolean {
  const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code.toLowerCase() : '';
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return code === 'permission-denied' || msg.includes('missing or insufficient permissions') || msg.includes('permission-denied');
}

const ORDER_OPTIONAL_STRING_MAX_LEN: Record<string, number> = {
  tableId: 64,
  tableName: 60,
  customerId: 64,
  customerName: 120,
  customerPhone: 40,
  deliveryAddress: 240,
  creditCustomerName: 120,
  creditCustomerPhone: 40,
  creditDueDate: 20,
  creditNote: 240,
  voidedByUid: 128,
  voidAuthorizedBy: 80,
  promotionId: 64,
  promotionName: 120,
  paidByOrderId: 64,
  paidByTableId: 64,
  paidByTableName: 60,
  sponsoredNote: 160,
  voidReason: 240,
  clientRequestId: 80,
  reservationId: 64,
  reservationDate: 20,
  reservationTime: 20,
};

function needsOrderDocRepair(data: Record<string, unknown> | null | undefined): boolean {
  if (!data) return true;
  for (const reqKey of REQUIRED_ORDER_KEYS) {
    if (!(reqKey in data) || data[reqKey] === undefined || data[reqKey] === null) return true;
  }
  for (const k of Object.keys(data)) {
    if (!ALLOWED_ORDER_KEYS.has(k)) return true;
    if (ORDER_OPTIONAL_STRING_KEYS.has(k)) {
      const val = data[k];
      const maxLen = ORDER_OPTIONAL_STRING_MAX_LEN[k] ?? 240;
      if (typeof val !== 'string' || val.length > maxLen) return true;
    }
  }
  if (!isFirestoreTimestampLike(data.createdAt)) return true;
  if (!isFirestoreTimestampLike(data.updatedAt)) return true;
  if (!isExactValidFirestoreId(data.createdByUid, 128)) return true;
  if (!isExactValidFirestoreId(data.branchId, 64)) return true;
  if (typeof data.orderNumber !== 'string' || data.orderNumber.length === 0 || data.orderNumber.length > 40) {
    return true;
  }
  if (data.source !== 'pos' && data.source !== 'online') return true;
  if (data.orderType !== 'dine_in' && data.orderType !== 'takeaway' && data.orderType !== 'delivery') return true;
  if (data.currency !== 'LAK' && data.currency !== 'THB' && data.currency !== 'USD') return true;
  if (!['open', 'sent', 'completed', 'cancelled'].includes(String(data.status))) return true;
  if (!['unpaid', 'partial', 'pending_verification', 'paid', 'credit'].includes(String(data.paymentStatus))) {
    return true;
  }
  for (const numKey of ORDER_NON_NEG_NUM_KEYS) {
    const v = data[numKey];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return true;
  }
  if ('guestCount' in data && (typeof data.guestCount !== 'number' || !Number.isFinite(data.guestCount) || data.guestCount < 0 || data.guestCount > 100)) {
    return true;
  }
  if ('isHeld' in data && typeof data.isHeld !== 'boolean') return true;
  for (const optNonNeg of ['heldAtMs', 'creditSettledAtMs', 'promoDiscountAmount', 'scheduledForMs'] as const) {
    if (optNonNeg in data) {
      const ov = data[optNonNeg];
      if (typeof ov !== 'number' || !Number.isFinite(ov) || ov < 0) return true;
    }
  }
  if ('alertMinutesBefore' in data) {
    const av = data.alertMinutesBefore;
    if (typeof av !== 'number' || !Number.isFinite(av) || av < 5 || av > 1440) return true;
  }
  if (!Array.isArray(data.items) || data.items.length > 100) return true;
  if (data.items.some((it) => !it || typeof it !== 'object' || Array.isArray(it))) return true;
  if (!data.exchangeRatesSnapshot || typeof data.exchangeRatesSnapshot !== 'object' || Array.isArray(data.exchangeRatesSnapshot)) return true;
  return false;
}

function stripNestedUndefined<T>(value: T): T {
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripNestedUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripNestedUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

interface CafeContextValue {
  lang: LanguageCode;
  setLang: (l: LanguageCode) => void;
  displayCurrency: CurrencyCode;
  setDisplayCurrency: (c: CurrencyCode) => void;
  appSurface: AppSurface;
  setAppSurface: (s: AppSurface) => void;
  displayMode: DisplayScreenMode;
  setDisplayMode: (m: DisplayScreenMode) => void;
  displayStation: DisplayStationParam;
  displayBranchId: string;
  enterDisplayScreen: (mode: DisplayScreenMode, station?: DisplayStationParam, branchId?: string) => void;
  exitDisplayScreen: () => void;
  screenModalState: { open: boolean; mode: ShareScreenKey };
  openScreenModal: (mode?: ShareScreenKey) => void;
  closeScreenModal: () => void;
  detachedScreen: DetachedScreenEntry | null;
  detachedScreens: DetachedScreenEntry[];
  launchDetachedWindow: (
    key: ShareScreenKey,
    branchId?: string,
    options?: { skipPip?: boolean; preOpenedWin?: Window | null },
  ) => Promise<boolean>;
  openThreeSplitScreens: (branchId?: string) => Promise<number>;
  closeDetachedWindow: (key?: ShareScreenKey | unknown) => void;
  detectedLanOrigins: string[];
  detectedLanEntries: { url: string; name: string; isUsb: boolean }[];
  localBridgeSupported: boolean;
  isLocalBridgeDisplay: boolean;
  localCustomerDisplays: Record<string, CustomerDisplayState>;
  activeView: ModuleKey;
  setActiveView: (v: ModuleKey) => void;
  isLauncherOpen: boolean;
  openLauncher: () => void;
  closeLauncher: (targetView?: ModuleKey) => void;
  lastActiveModule: ModuleKey | null;
  idleTimeoutSec: number;
  setIdleTimeoutSec: (sec: number) => void;
  unsavedModules: Partial<Record<ModuleKey, string>>;
  setModuleUnsaved: (mod: ModuleKey, reason: string | null) => void;
  clearUnsavedWork: (mod?: ModuleKey) => void;
  posRequestedTableId: string | null;
  setPosRequestedTableId: (id: string | null) => void;
  openTableInPos: (tableId: string) => void;
  inventoryFilterRequest: 'all' | 'to_buy' | null;
  setInventoryFilterRequest: (f: 'all' | 'to_buy' | null) => void;
  openInventoryToBuy: () => void;
  purchasingAutoFillRequest: boolean;
  setPurchasingAutoFillRequest: (v: boolean) => void;
  openPurchasingAutoFill: () => void;
  selectedBranchId: string; // 'all' or branch.id
  setSelectedBranchId: (id: string) => void;
  effectiveBranchId: string; // Always resolves to a real branch ID for creating POS/orders
  accessibleBranches: Branch[]; // Scoped to assigned branch when staff is single-branch isolated
  isSingleBranchRestricted: boolean;

  firebaseUser: User | null;
  userProfile: UserProfile | null;
  accessStatus: AccessStatus;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  logout: () => Promise<void>;
  can: (mod: ModuleKey, action?: PermissionAction) => boolean;
  isOwner: boolean;

  isOnline: boolean;
  offlineQueue: Order[];
  syncOfflineQueue: () => Promise<number>;
  quotaExceededError: boolean;
  dismissQuotaError: () => void;
  soundMuteOnlineOrder: boolean;
  setSoundMuteOnlineOrder: (muted: boolean) => void;
  soundMuteNewOrder: boolean;
  setSoundMuteNewOrder: (muted: boolean) => void;
  soundMuteReady: boolean;
  setSoundMuteReady: (muted: boolean) => void;

  settings: BusinessSettings;
  branches: Branch[];
  users: UserProfile[];
  staffInvites: StaffInvite[];
  categories: Category[];
  modifierGroups: ModifierGroup[];
  products: Product[];
  recipes: Recipe[];
  promotions: Promotion[];
  ingredients: Ingredient[];
  stockMovements: StockMovement[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  goodsReceipts: GoodsReceipt[];
  tables: DiningTable[];
  publicTables: PublicTable[];
  publicTableSlots: PublicTableSlot[];
  tableReservations: TableReservation[];
  orders: Order[];
  onlineOrders: OnlineOrder[];
  kitchenTickets: KitchenTicket[];
  payments: Payment[];
  accounts: Account[];
  cashShifts: CashShift[];
  expenses: Expense[];
  employees: Employee[];
  attendance: Attendance[];
  payroll: Payroll[];
  customers: Customer[];
  auditLogs: AuditLog[];
  uatCheckedIds: string[];

  toast: { message: string; tone: 'success' | 'error' | 'info' } | null;
  showToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
  pendingConfirm: ConfirmRequest | null;
  confirm: (req: ConfirmRequest) => Promise<boolean>;
  resolveConfirm: (accepted: boolean) => void;
  printModal: PrintModalPayload | null;
  setPrintModal: (payload: PrintModalPayload | null) => void;

  // Actions
  seedInitialDataIfEmpty: () => Promise<void>;
  saveBusinessSettings: (data: Partial<BusinessSettings>) => Promise<void>;
  saveBranch: (branch: Branch) => Promise<void>;
  saveStaffInvite: (invite: Omit<StaffInvite, 'createdByUid'>, previousInviteId?: string) => Promise<void>;
  deleteStaffInvite: (inviteId: string) => Promise<void>;
  updateUserProfileAdmin: (uid: string, patch: Partial<UserProfile>) => Promise<void>;
  deleteUserProfileAdmin: (uid: string) => Promise<void>;
  saveCategory: (cat: Category) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<boolean>;
  saveModifierGroup: (grp: ModifierGroup) => Promise<void>;
  deleteModifierGroup: (groupId: string) => Promise<void>;
  saveProduct: (prod: Product) => Promise<void>;
  archiveProduct: (productId: string, archived: boolean) => Promise<void>;
  deleteProductPermanent: (productId: string) => Promise<void>;
  bulkImportProducts: (items: Product[]) => Promise<number>;
  saveRecipe: (rec: Recipe, options?: { silent?: boolean }) => Promise<void>;
  savePromotion: (promo: Promotion) => Promise<void>;
  deletePromotion: (promoId: string) => Promise<void>;
  saveIngredient: (ing: Ingredient, options?: { sourceCustomId?: string; silent?: boolean }) => Promise<void>;
  linkSharedIngredientToRecipes: (ing: Ingredient, sourceCustomId?: string) => Promise<number>;
  consolidateAllSharedIngredients: (targetBranchId?: string) => Promise<{ merged: number; created: number; recipesLinked: number }>;
  archiveIngredient: (ingredientId: string, archived: boolean) => Promise<void>;
  deleteIngredientPermanent: (ingredientId: string) => Promise<void>;
  bulkImportIngredients: (items: Ingredient[]) => Promise<number>;
  setIngredientKitchenStatus: (ingredientId: string, status: 'ok' | 'low' | 'out') => Promise<void>;
  markIngredientsRestocked: (ingredientIds: string[]) => Promise<void>;
  recordStockMovement: (params: {
    branchId: string;
    ingredientId: string;
    type: StockMovementType;
    qtyBase: number; // positive delta for receive/transfer_in, positive magnitude for issue/spoilage
    unitCost?: number;
    expiryDate?: string;
    note?: string;
    referenceId?: string;
  }) => Promise<void>;
  transferBranchStock: (params: {
    fromBranchId: string;
    toBranchId: string;
    ingredientId: string;
    qtyBase: number;
    note?: string;
  }) => Promise<void>;
  saveSupplier: (sup: Supplier) => Promise<void>;
  archiveSupplier: (supplierId: string, archived: boolean) => Promise<void>;
  deleteSupplierPermanent: (supplierId: string) => Promise<void>;
  createPurchaseOrder: (po: Omit<PurchaseOrder, 'id' | 'createdByUid' | 'createdAtMs'>) => Promise<string>;
  updatePurchaseOrder: (po: PurchaseOrder) => Promise<void>;
  archivePurchaseOrder: (poId: string, archived: boolean) => Promise<void>;
  deletePurchaseOrderPermanent: (poId: string) => Promise<void>;
  receivePurchaseOrder: (params: {
    poId: string;
    receivedItems: { ingredientId: string; qtyReceived: number; unitPrice: number; expiryDate?: string }[];
    note?: string;
  }) => Promise<void>;
  payPurchaseOrder: (params: { poId: string; accountId: string; amount: number }) => Promise<void>;
  saveTable: (table: DiningTable) => Promise<void>;
  deleteTable: (tableId: string) => Promise<boolean>;
  markTableClean: (tableId: string) => Promise<void>;

  createOrUpdatePosOrder: (
    order: Order,
    options?: { keepTableStatus?: boolean; allowReplacementOnPermissionDenied?: boolean },
  ) => Promise<Order>;
  reopenOrderFromHistory: (order: Order) => Promise<Order | null>;
  updateTableGuests: (tableId: string, guestCount: number) => Promise<void>;
  sendOrderItemsToKitchen: (order: Order) => Promise<Order>;
  recordOrderPayment: (params: {
    order: Order;
    accountId: string;
    method: 'cash' | 'bank_transfer' | 'qr';
    currency: CurrencyCode;
    amount: number;
    cashTendered?: number;
    reference?: string;
    autoVerify?: boolean;
    sponsoredOrders?: Order[];
  }) => Promise<Order>;
  verifyManualPayment: (payment: Payment) => Promise<void>;
  updatePayment: (
    payment: Payment,
    updates: {
      accountId: string;
      method: Payment['method'];
      currency: CurrencyCode;
      amount: number;
      reference?: string;
      status: Payment['status'];
    },
  ) => Promise<void>;
  deletePayment: (payment: Payment) => Promise<void>;
  refundOrderPayment: (payment: Payment) => Promise<void>;
  voidOrderItem: (order: Order, lineId: string, reason: string) => Promise<Order>;
  cancelPosOrder: (order: Order, reason?: string) => Promise<boolean>;
  holdPosOrder: (order: Order, held: boolean) => Promise<Order>;
  recordCreditOrder: (params: {
    order: Order;
    customerName: string;
    customerPhone?: string;
    dueDate?: string;
    note?: string;
    authorizedBy?: string;
  }) => Promise<Order>;
  settleCreditOrder: (params: {
    order: Order;
    accountId: string;
    method: 'cash' | 'bank_transfer' | 'qr';
    currency: CurrencyCode;
    amount: number;
    reference?: string;
  }) => Promise<Order>;
  voidCompletedOrder: (order: Order, reason: string, authorizedBy: string) => Promise<boolean>;
  restoreRecipeStockForOrder: (order: Order) => Promise<void>;
  moveOrderToTable: (order: Order, targetTable: DiningTable) => Promise<void>;
  splitOrderItems: (
    sourceOrder: Order,
    lineIdsToSplit: string[],
    payer?: { orderId?: string; tableId: string; tableName: string; note?: string },
  ) => Promise<void>;
  mergeOrders: (primaryOrder: Order, secondaryOrder: Order) => Promise<void>;
  assignOrderSponsor: (
    targetOrder: Order,
    sponsor: { orderId?: string; tableId: string; tableName: string; note?: string } | null,
  ) => Promise<Order>;
  saveCustomer: (cust: Customer) => Promise<Customer>;
  deleteCustomer: (customerId: string) => Promise<void>;
  adjustCustomerPoints: (customerId: string, deltaPoints: number, reason?: string) => Promise<void>;
  seedSampleMembers: () => Promise<number>;

  placePublicOnlineOrder: (params: {
    branchId: string;
    orderType: 'pickup' | 'delivery';
    customerName: string;
    customerPhone: string;
    deliveryVillage?: string;
    deliveryDistrict?: string;
    deliveryAddress?: string;
    note?: string;
    items: OrderLineItem[];
    paymentMethod: 'cash' | 'bank_transfer' | 'qr';
    paymentReference?: string;
  }) => Promise<OnlineOrder>;
  placePublicTableReservation: (params: {
    branchId: string;
    table: PublicTable;
    guestName: string;
    guestPhone: string;
    date: string;
    time: string;
    guests: number;
    note?: string;
    preOrderItems?: OrderLineItem[];
    preOrderCurrency?: CurrencyCode;
    alertMinutesBefore?: number;
  }) => Promise<TableReservation>;
  createStaffTableReservation: (params: {
    table: DiningTable;
    guestName: string;
    guestPhone: string;
    date: string;
    time: string;
    guests: number;
    note?: string;
    preOrderItems?: OrderLineItem[];
    preOrderCurrency?: CurrencyCode;
    alertMinutesBefore?: number;
  }) => Promise<TableReservation>;
  updateTableReservationStatus: (res: TableReservation, nextStatus: TableReservationStatus) => Promise<Order | null>;
  updateTableReservationDetails: (
    res: TableReservation,
    updates: {
      guestName: string;
      guestPhone: string;
      date: string;
      time: string;
      guests: number;
      tableId: string;
      note?: string;
    },
  ) => Promise<void>;
  prepareReservationOrder: (res: TableReservation) => Promise<Order | null>;
  fireReservationPreOrderToKitchen: (res: TableReservation) => Promise<void>;
  updateReservationAlertWindow: (res: TableReservation, alertMinutesBefore: number) => Promise<void>;
  updateOnlineOrderStatus: (onlineOrder: OnlineOrder, nextStatus: OnlineOrderStatus, verifyPayment?: boolean) => Promise<Order | null>;
  confirmOnlineOrderCustomer: (onlineOrderId: string) => Promise<void>;
  issueOnlineOrderReceipt: (onlineOrder: OnlineOrder) => Promise<void>;
  deleteCancelledOnlineOrder: (onlineOrder: OnlineOrder) => Promise<void>;
  deleteCancelledReservation: (res: TableReservation) => Promise<void>;
  updateKitchenTicketStatus: (ticket: KitchenTicket, status: KitchenTicket['status'], printed?: boolean) => Promise<void>;

  ensureDefaultBranchAccount: (branchId: string) => Promise<Account | null>;
  saveAccount: (acc: Account) => Promise<void>;
  deleteAccount: (acc: Account) => Promise<void>;
  openCashShift: (params: {
    branchId: string;
    accountId: string;
    openingFloat: number;
    shiftDate?: string;
    shiftMonth?: string;
    note?: string;
  }) => Promise<void>;
  updateCashShift: (
    shift: CashShift,
    updates: {
      branchId: string;
      accountId: string;
      shiftDate: string;
      shiftMonth: string;
      openingFloat: number;
      cashIn: number;
      cashOut: number;
      expectedCash: number;
      countedCash?: number;
      note?: string;
      status: CashShift['status'];
    },
  ) => Promise<void>;
  deleteCashShift: (shift: CashShift) => Promise<void>;
  closeCashShift: (params: { shift: CashShift; countedCash: number; note?: string }) => Promise<void>;
  recordExpense: (params: {
    branchId: string;
    category: Expense['category'];
    description: string;
    amount: number;
    currency: CurrencyCode;
    accountId: string;
    expenseMonth?: string;
    paidDate?: string;
    referenceId?: string;
  }) => Promise<void>;
  updateExpense: (
    expense: Expense,
    updates: {
      branchId?: string;
      category: Expense['category'];
      description: string;
      amount: number;
      currency: CurrencyCode;
      accountId: string;
      expenseMonth?: string;
      paidDate?: string;
    },
  ) => Promise<void>;
  deleteExpense: (expense: Expense) => Promise<void>;

  saveEmployee: (emp: Employee) => Promise<void>;
  archiveEmployee: (employeeId: string, archived: boolean) => Promise<void>;
  deleteEmployeePermanent: (employeeId: string) => Promise<void>;
  recordAttendance: (att: Attendance) => Promise<void>;
  giveEmployeeAdvance: (params: {
    employee: Employee;
    amount: number;
    accountId: string;
    paidDate?: string;
    expenseMonth?: string;
    note?: string;
  }) => Promise<void>;
  saveAndPayPayroll: (pay: Omit<Payroll, 'id' | 'createdByUid' | 'createdAtMs'>, markPaid: boolean) => Promise<void>;
  updatePayroll: (
    existingPayroll: Payroll,
    updates: {
      period: string;
      paidDate: string;
      baseSalary: number;
      otHours: number;
      otPay: number;
      bonus: number;
      advanceDeducted: number;
      otherDeductions: number;
      netPay: number;
      paidAccountId?: string;
    },
  ) => Promise<void>;

  publishCustomerDisplay: (payload: Omit<CustomerDisplayState, 'updatedAtMs' | 'updatedByUid'>) => void;
  toggleUatItem: (itemId: string) => Promise<void>;
  resetUatChecklist: () => Promise<void>;
  exportFullBackup: () => Record<string, unknown>;
  restoreFullBackup: (payload: Record<string, unknown>) => Promise<void>;
}

const CafeContext = createContext<CafeContextValue | null>(null);

export function CafeProvider({ children }: { children: React.ReactNode }) {
  const isOnline = useOnlineStatus();
  const [lang, setLang] = useState<LanguageCode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('sabaibistro_lang');
      if (saved === 'en' || saved === 'lo') return saved;
    }
    return 'lo';
  });

  const [displayCurrency, setDisplayCurrencyState] = useState<CurrencyCode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('sabaibistro_display_currency');
      if (saved === 'LAK' || saved === 'THB' || saved === 'USD') return saved;
    }
    return 'LAK';
  });

  const setDisplayCurrency = useCallback((c: CurrencyCode) => {
    setDisplayCurrencyState(c);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('sabaibistro_display_currency', c);
    }
  }, []);

  const langRef = useRef<LanguageCode>(lang);
  useEffect(() => {
    langRef.current = lang;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('sabaibistro_lang', lang);
      document.documentElement.lang = lang;
      document.title = 'Restaurant and SD Coffee TLD';
    }
  }, [lang]);

  const [displayMode, setDisplayMode] = useState<DisplayScreenMode>(() => {
    if (typeof window !== 'undefined') {
      const d = new URLSearchParams(window.location.search).get('display');
      if (d === 'customer' || d === 'kds' || d === 'tables' || d === 'bank_transfers' || d === 'menu_board') return d;
    }
    return 'none';
  });
  const [displayStation, setDisplayStation] = useState<DisplayStationParam>(() => {
    if (typeof window !== 'undefined') {
      const st = new URLSearchParams(window.location.search).get('station');
      if (st === 'kitchen' || st === 'bar' || st === 'dessert' || st === 'bar_dessert' || st === 'all') {
        return st;
      }
    }
    return 'all';
  });
  const [displayBranchId, setDisplayBranchId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const br = new URLSearchParams(window.location.search).get('branch');
      return isValidFirestoreId(br, 64);
    }
    return '';
  });
  const [screenModalState, setScreenModalState] = useState<{ open: boolean; mode: ShareScreenKey }>({
    open: false,
    mode: 'cfd',
  });
  const [detachedScreens, setDetachedScreens] = useState<DetachedScreenEntry[]>([]);
  const detachedWinsRef = useRef<Map<ShareScreenKey, { win: Window; usedPip?: boolean }>>(new Map());
  const detachedScreen = detachedScreens[0] || null;
  const [detectedLanOrigins, setDetectedLanOrigins] = useState<string[]>([]);
  const [detectedLanEntries, setDetectedLanEntries] = useState<{ url: string; name: string; isUsb: boolean }[]>([]);
  const [localBridgeSupported, setLocalBridgeSupported] = useState(false);
  const [localBridgeReady, setLocalBridgeReady] = useState(false);
  const [localCustomerDisplays, setLocalCustomerDisplays] = useState<Record<string, CustomerDisplayState>>({});
  const latestCustomerDisplaysRef = useRef<Record<string, CustomerDisplayState>>({});
  const processedBridgeActionIdsRef = useRef<Set<string>>(new Set());

  const openScreenModal = useCallback((mode: ShareScreenKey = 'cfd') => {
    setScreenModalState({ open: true, mode });
  }, []);

  const closeScreenModal = useCallback(() => {
    setScreenModalState((prev) => ({ ...prev, open: false }));
  }, []);

  const closeDetachedWindow = useCallback((key?: ShareScreenKey | unknown) => {
    if (typeof key === 'string') {
      const targetKey = key as ShareScreenKey;
      const entry = detachedWinsRef.current.get(targetKey);
      if (entry?.win && !entry.win.closed) {
        try {
          entry.win.close();
        } catch {
          // ignore close errors
        }
      }
      detachedWinsRef.current.delete(targetKey);
      setDetachedScreens((prev) => prev.filter((item) => item.key !== targetKey));
      return;
    }

    for (const [, entry] of detachedWinsRef.current.entries()) {
      if (entry.win && !entry.win.closed) {
        try {
          entry.win.close();
        } catch {
          // ignore close errors
        }
      }
    }
    detachedWinsRef.current.clear();
    setDetachedScreens([]);
  }, []);

  useEffect(() => {
    if (detachedScreens.length === 0) return;
    const poll = window.setInterval(() => {
      const closedKeys: ShareScreenKey[] = [];
      for (const [k, entry] of detachedWinsRef.current.entries()) {
        if (!entry.win || entry.win.closed) {
          closedKeys.push(k);
        }
      }
      if (closedKeys.length > 0) {
        for (const k of closedKeys) detachedWinsRef.current.delete(k);
        setDetachedScreens((prev) => prev.filter((item) => !closedKeys.includes(item.key) && !item.pipWindow.closed));
      }
    }, 800);
    return () => window.clearInterval(poll);
  }, [detachedScreens.length]);

  useEffect(() => {
    return () => {
      for (const [, entry] of detachedWinsRef.current.entries()) {
        if (entry.win && !entry.win.closed) {
          try {
            entry.win.close();
          } catch {
            // ignore
          }
        }
      }
      detachedWinsRef.current.clear();
    };
  }, []);

  const [appSurface, setAppSurfaceState] = useState<AppSurface>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('display') === 'kds') return 'staff';
      if (params.get('order') === '1') return 'online_store';
      if (params.get('mode') === 'staff') return 'staff';
      try {
        if (window.localStorage.getItem(STAFF_SURFACE_KEY) === '1') return 'staff';
      } catch {
        // ignore storage errors
      }
    }
    return 'online_store';
  });
  const [activeView, setActiveView] = useState<ModuleKey>('pos');
  const [isLauncherOpen, setIsLauncherOpen] = useState<boolean>(true);
  const [lastActiveModule, setLastActiveModule] = useState<ModuleKey | null>(null);
  const [unsavedModules, setUnsavedModules] = useState<Partial<Record<ModuleKey, string>>>({});
  const [idleTimeoutSec, setIdleTimeoutSecState] = useState<number>(() => {
    try {
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(LAUNCHER_IDLE_TIMEOUT_KEY);
        if (raw !== null) {
          const parsed = Number(raw);
          if (Number.isFinite(parsed) && parsed >= 0) return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return 180;
  });

  const setIdleTimeoutSec = useCallback((sec: number) => {
    const safe = Math.max(0, Math.round(Number(sec) || 0));
    setIdleTimeoutSecState(safe);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LAUNCHER_IDLE_TIMEOUT_KEY, String(safe));
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setModuleUnsaved = useCallback((mod: ModuleKey, reason: string | null) => {
    setUnsavedModules((prev) => {
      const current = prev[mod] || null;
      if (current === reason) return prev;
      const next = { ...prev };
      if (reason) {
        next[mod] = reason;
      } else {
        delete next[mod];
      }
      return next;
    });
  }, []);

  const clearUnsavedWork = useCallback((mod?: ModuleKey) => {
    if (!mod) {
      setUnsavedModules({});
      return;
    }
    setUnsavedModules((prev) => {
      if (!(mod in prev)) return prev;
      const next = { ...prev };
      delete next[mod];
      return next;
    });
  }, []);

  const activeViewRef = useRef<ModuleKey>(activeView);
  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  const openLauncher = useCallback(() => {
    setLastActiveModule(activeViewRef.current);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('launcher:before-open'));
    }
    setIsLauncherOpen(true);
  }, []);

  const closeLauncher = useCallback((targetView?: ModuleKey) => {
    if (targetView) {
      setActiveView(targetView);
    }
    setIsLauncherOpen(false);
  }, []);

  const [posRequestedTableId, setPosRequestedTableId] = useState<string | null>(null);
  const [inventoryFilterRequest, setInventoryFilterRequest] = useState<'all' | 'to_buy' | null>(null);
  const [purchasingAutoFillRequest, setPurchasingAutoFillRequest] = useState(false);
  const [rawSelectedBranchId, setRawSelectedBranchId] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const br = new URLSearchParams(window.location.search).get('branch');
      const clean = isValidFirestoreId(br, 64);
      if (clean && clean !== 'all') return clean;
    }
    return 'all';
  });

  const openTableInPos = useCallback((tableId: string) => {
    setPosRequestedTableId(tableId);
    setActiveView('pos');
    setIsLauncherOpen(false);
  }, []);

  const openInventoryToBuy = useCallback(() => {
    setInventoryFilterRequest('to_buy');
    setActiveView('inventory');
    setIsLauncherOpen(false);
  }, []);

  const openPurchasingAutoFill = useCallback(() => {
    setPurchasingAutoFillRequest(true);
    setActiveView('purchasing');
    setIsLauncherOpen(false);
  }, []);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [accessStatus, setAccessStatus] = useState<AccessStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);

  const [settings, setSettings] = useState<BusinessSettings>({
    id: 'main',
    ...DEFAULT_BUSINESS_SETTINGS,
    updatedByUid: 'system',
  });
  const [branches, setBranches] = useState<Branch[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [modifierGroups, setModifierGroups] = useState<ModifierGroup[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [quotaExceededError, setQuotaExceededError] = useState(false);
  const quotaExceededRef = useRef(false);
  useEffect(() => {
    quotaExceededRef.current = quotaExceededError;
  }, [quotaExceededError]);
  useEffect(() => {
    return onQuotaExceeded(() => {
      setQuotaExceededError(true);
    });
  }, []);
  const dismissQuotaError = useCallback(() => setQuotaExceededError(false), []);

  const [soundMuteOnlineOrder, setSoundMuteOnlineOrderState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(SOUND_MUTE_ONLINE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [soundMuteNewOrder, setSoundMuteNewOrderState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(SOUND_MUTE_NEW_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [soundMuteReady, setSoundMuteReadyState] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(SOUND_MUTE_READY_KEY) === '1';
    } catch {
      return false;
    }
  });

  const setSoundMuteOnlineOrder = useCallback((muted: boolean) => {
    setSoundMuteOnlineOrderState(muted);
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(SOUND_MUTE_ONLINE_KEY, muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, []);

  const setSoundMuteNewOrder = useCallback((muted: boolean) => {
    setSoundMuteNewOrderState(muted);
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(SOUND_MUTE_NEW_KEY, muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, []);

  const setSoundMuteReady = useCallback((muted: boolean) => {
    setSoundMuteReadyState(muted);
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(SOUND_MUTE_READY_KEY, muted ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }, []);

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [goodsReceipts, setGoodsReceipts] = useState<GoodsReceipt[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [publicTables, setPublicTables] = useState<PublicTable[]>([]);
  const [publicTableSlots, setPublicTableSlots] = useState<PublicTableSlot[]>([]);
  const [tableReservations, setTableReservations] = useState<TableReservation[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [onlineOrders, setOnlineOrders] = useState<OnlineOrder[]>([]);
  const [kitchenTickets, setKitchenTickets] = useState<KitchenTicket[]>([]);
  const [onlineOrdersReady, setOnlineOrdersReady] = useState(false);
  const [resReady, setResReady] = useState(false);
  const [kdsReady, setKdsReady] = useState(false);
  const [recipesReady, setRecipesReady] = useState(false);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [cashShifts, setCashShifts] = useState<CashShift[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [payroll, setPayroll] = useState<Payroll[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const autoRecipeAttemptedRef = useRef<Set<string>>(new Set());
  const prevUserProfileJsonRef = useRef<string>('');
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [uatCheckedIds, setUatCheckedIds] = useState<string[]>([]);

  const [offlineQueue, setOfflineQueue] = useState<Order[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? (JSON.parse(raw) as Order[]) : [];
    } catch {
      return [];
    }
  });

  const [toast, setToast] = useState<{ message: string; tone: 'success' | 'error' | 'info' } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<ConfirmRequest | null>(null);
  const [confirmResolver, setConfirmResolver] = useState<((ok: boolean) => void) | null>(null);
  const [printModal, setPrintModal] = useState<PrintModalPayload | null>(null);

  const showToast = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3500);
  }, []);

  const confirm = useCallback((req: ConfirmRequest) => {
    return new Promise<boolean>((resolve) => {
      setPendingConfirm(req);
      setConfirmResolver(() => resolve);
    });
  }, []);

  const resolveConfirm = useCallback(
    (accepted: boolean) => {
      if (confirmResolver) confirmResolver(accepted);
      setPendingConfirm(null);
      setConfirmResolver(null);
    },
    [confirmResolver],
  );

  // Persist offline queue
  useEffect(() => {
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(offlineQueue));
    } catch {
      // ignore storage quota
    }
  }, [offlineQueue]);

  const quotaSafeErrorHandler = useCallback((err: unknown, op: OperationType, path: string) => {
    if (isQuotaExceededError(err)) {
      console.warn(`Firestore quota exceeded on ${op} (${path}) — serving cached/partial data.`);
      setQuotaExceededError(true);
      return;
    }
    if (isFirestoreUnavailableError(err)) {
      console.warn(`Firestore temporarily unavailable on ${op} (${path}) — operating with offline cache.`);
      return;
    }
    handleFirestoreError(err, op, path);
  }, []);

  const publicStorefrontErrorHandler = useCallback((err: unknown, op: OperationType, path: string) => {
    if (isQuotaExceededError(err)) {
      console.warn(`Firestore quota exceeded on ${op} (${path}) — serving cached storefront data.`);
      setQuotaExceededError(true);
      return;
    }
    if (isFirestorePermissionDenied(err) || isFirestoreUnavailableError(err)) {
      console.warn(`Public storefront listener fallback (${op} ${path}):`, err);
      return;
    }
    handleFirestoreError(err, op, path);
  }, []);

  // Connection test on boot and when browser regains connectivity
  useEffect(() => {
    void testConnection();
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      void testConnection();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // Public Storefront Subscriptions (non-PII catalog)
  useEffect(() => {
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'businessSettings', 'main'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            const rawSounds = (d.soundAlerts || {}) as Partial<{
              onlineOrderEnabled: boolean;
              newOrderEnabled: boolean;
              readyOrderEnabled: boolean;
            }>;
            const rawVoice = (d.voiceAssistantConfig || {}) as Partial<NonNullable<BusinessSettings['voiceAssistantConfig']>>;
            setSettings({
              id: snap.id,
              businessName: normalizeBrandName(d.businessName),
              businessNameLo: normalizeBrandName(d.businessNameLo),
              tagline: normalizeTagline(d.tagline),
              baseCurrency: d.baseCurrency || 'LAK',
              exchangeRates: d.exchangeRates || DEFAULT_BUSINESS_SETTINGS.exchangeRates,
              taxRate: Number(d.taxRate ?? 7),
              serviceChargeRate: Number(d.serviceChargeRate ?? 0),
              receiptFooter: d.receiptFooter || DEFAULT_BUSINESS_SETTINGS.receiptFooter,
              printerConfig: d.printerConfig || DEFAULT_BUSINESS_SETTINGS.printerConfig,
              loyaltyConfig: resolveLoyaltyConfig(d.loyaltyConfig as Partial<LoyaltyConfig> | undefined),
              posAutoHideSeconds: Math.max(
                0,
                Number(d.posAutoHideSeconds ?? DEFAULT_BUSINESS_SETTINGS.posAutoHideSeconds ?? 0),
              ),
              onlineHeroImageUrl: d.onlineHeroImageUrl || '',
              managerPin: d.managerPin || '',
              soundAlerts: {
                onlineOrderEnabled: rawSounds.onlineOrderEnabled !== false,
                newOrderEnabled: rawSounds.newOrderEnabled !== false,
                readyOrderEnabled: rawSounds.readyOrderEnabled !== false,
              },
              voiceAssistantConfig: {
                assistantName: String(rawVoice.assistantName || 'ເຄົາເຕີ້').trim() || 'ເຄົາເຕີ້',
                voiceGender: rawVoice.voiceGender === 'male' ? 'male' : 'female',
                voiceName: String(rawVoice.voiceName || (rawVoice.voiceGender === 'male' ? 'Puck' : 'Kore')),
                micDistance:
                  rawVoice.micDistance === 'near' || rawVoice.micDistance === 'far' ? rawVoice.micDistance : 'medium',
                liveModeEnabled: rawVoice.liveModeEnabled !== false,
                autoSleepSeconds: Math.max(15, Math.min(180, Number(rawVoice.autoSleepSeconds ?? 35))),
              },
              updatedByUid: d.updatedByUid || 'system',
            });
          }
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.GET, 'businessSettings/main'),
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'branches'),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Branch, 'id'>) }));
          setBranches(list);
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.LIST, 'branches'),
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'categories'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }))
            .sort((a, b) => a.sortOrder - b.sortOrder);
          setCategories(list);
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.LIST, 'categories'),
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'modifierGroups'),
        (snap) => {
          setModifierGroups(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModifierGroup, 'id'>) })));
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.LIST, 'modifierGroups'),
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'products'),
        (snap) => {
          setProducts(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) })));
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.LIST, 'products'),
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'promotions'),
        (snap) => {
          setPromotions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Promotion, 'id'>) })));
        },
        (err) => {
          if (isQuotaExceededError(err)) {
            setQuotaExceededError(true);
            return;
          }
          console.warn('Promotions listener fallback:', err);
        },
      ),
    );

    unsubs.push(
      onSnapshot(
        collection(db, 'publicTables'),
        (snap) => {
          setPublicTables(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicTable, 'id'>) })));
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.LIST, 'publicTables'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'publicTableSlots'), limit(200)),
        (snap) => {
          setPublicTableSlots(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<PublicTableSlot, 'id' | 'createdAtMs'>),
              createdAtMs: tsToMs(d.data().createdAt),
            })),
          );
        },
        (err) => publicStorefrontErrorHandler(err, OperationType.LIST, 'publicTableSlots'),
      ),
    );

    return () => unsubs.forEach((u) => u());
  }, [publicStorefrontErrorHandler]);

  const syncPublicTableMirror = useCallback(async (tbl: DiningTable) => {
    try {
      const pubRef = doc(db, 'publicTables', tbl.id);
      const pubSnap = await getDoc(pubRef);
      const cleanNameEn = (tbl.name || autoTranslateTableName(tbl.nameLo || '', 'en') || tbl.code).trim().slice(0, 60);
      const cleanNameLo = (tbl.nameLo || autoTranslateTableName(cleanNameEn, 'lo') || cleanNameEn).trim().slice(0, 60);
      const cleanZoneEn = (tbl.zone || autoTranslateTableZone(tbl.zoneLo || '', 'en') || 'Indoor Café').trim().slice(0, 60);
      const cleanZoneLo = (tbl.zoneLo || autoTranslateTableZone(cleanZoneEn, 'lo') || cleanZoneEn).trim().slice(0, 60);
      const payload = {
        branchId: tbl.branchId,
        code: tbl.code,
        name: cleanNameEn,
        nameLo: cleanNameLo,
        zone: cleanZoneEn,
        zoneLo: cleanZoneLo,
        seats: Number(tbl.seats),
        status: tbl.status,
        reservedDate: tbl.status === 'reserved' ? tbl.reservation?.date || '' : '',
        reservedTime: tbl.status === 'reserved' ? tbl.reservation?.time || '' : '',
        reservedGuests: tbl.status === 'reserved' ? Number(tbl.reservation?.guests || 0) : 0,
        updatedAt: serverTimestamp(),
      };
      if (pubSnap.exists()) {
        await updateDoc(pubRef, payload);
      } else {
        await setDoc(pubRef, { ...payload, createdAt: serverTimestamp() });
      }
    } catch (err) {
      console.warn('Public table mirror sync skipped:', err);
    }
  }, []);

  const seedInitialDataIfEmpty = useCallback(async () => {
    if (!auth.currentUser || quotaExceededRef.current) return;
    let flaggedSeeded = false;
    try {
      flaggedSeeded = typeof window !== 'undefined' && window.localStorage.getItem(SEEDED_FLAG_KEY) === '1';
    } catch {
      // ignore storage errors
    }
    const uid = auth.currentUser.uid;
    let branchSnap;
    try {
      branchSnap = await getDocs(query(collection(db, 'branches'), limit(1)));
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setQuotaExceededError(true);
        return;
      }
      if (isFirestoreUnavailableError(err)) {
        console.warn('Initial seed check skipped while Firestore is offline.');
        return;
      }
      throw err;
    }
    if (flaggedSeeded && !branchSnap.empty) {
      // Verify default accounts also exist if DB was partially reset
      try {
        const accCheck = await getDocs(query(collection(db, 'accounts'), limit(1)));
        if (!accCheck.empty) return;
        if (typeof window !== 'undefined') window.localStorage.removeItem(SEEDED_FLAG_KEY);
      } catch (err) {
        if (isQuotaExceededError(err)) setQuotaExceededError(true);
        return;
      }
    } else if (flaggedSeeded && branchSnap.empty) {
      try {
        if (typeof window !== 'undefined') window.localStorage.removeItem(SEEDED_FLAG_KEY);
      } catch {
        // ignore storage errors
      }
    }
    if (!branchSnap.empty) {
      try {
        if (typeof window !== 'undefined') window.localStorage.setItem(SEEDED_FLAG_KEY, '1');
      } catch {
        // ignore storage errors
      }
      // One-time migration for drink temperature & container modifier groups on existing workspaces
      try {
        const migratedKey = 'sabaibistro_migrated_temp_mods_v1';
        if (typeof window !== 'undefined' && !window.localStorage.getItem(migratedKey)) {
          const ensureIds = ['mod_temp', 'mod_container'];
          for (const mId of ensureIds) {
            const seedMod = SEED_MODIFIERS.find((m) => m.id === mId);
            if (!seedMod) continue;
            const mRef = doc(db, 'modifierGroups', mId);
            const mSnap = await getDoc(mRef);
            if (!mSnap.exists()) {
              await setDoc(mRef, {
                name: seedMod.name,
                nameLo: seedMod.nameLo,
                required: seedMod.required,
                multiSelect: seedMod.multiSelect,
                options: seedMod.options,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
          window.localStorage.setItem(migratedKey, '1');
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaExceededError(true);
          return;
        }
      }

      // Ensure non-PII publicTables mirror exists for all existing dining tables (once per browser)
      try {
        const pubTblKey = 'sabaibistro_migrated_pubtables_v1';
        if (typeof window !== 'undefined' && !window.localStorage.getItem(pubTblKey)) {
          const [tblSnapExisting, pubTblSnapExisting] = await Promise.all([
            getDocs(collection(db, 'tables')),
            getDocs(collection(db, 'publicTables')),
          ]);
          const pubIds = new Set(pubTblSnapExisting.docs.map((d) => d.id));
          const backfillBatch = writeBatch(db);
          let backfillCount = 0;
          for (const tDoc of tblSnapExisting.docs) {
            if (pubIds.has(tDoc.id)) continue;
            const t = tDoc.data() as Omit<DiningTable, 'id'>;
            const cleanNameEn = (t.name || autoTranslateTableName(t.nameLo || '', 'en') || t.code).trim().slice(0, 60);
            const cleanNameLo = (t.nameLo || autoTranslateTableName(cleanNameEn, 'lo') || cleanNameEn).trim().slice(0, 60);
            const cleanZoneEn = (t.zone || autoTranslateTableZone(t.zoneLo || '', 'en') || 'Indoor Café').trim().slice(0, 60);
            const cleanZoneLo = (t.zoneLo || autoTranslateTableZone(cleanZoneEn, 'lo') || cleanZoneEn).trim().slice(0, 60);
            backfillBatch.set(doc(db, 'publicTables', tDoc.id), {
              branchId: t.branchId,
              code: t.code,
              name: cleanNameEn,
              nameLo: cleanNameLo,
              zone: cleanZoneEn,
              zoneLo: cleanZoneLo,
              seats: Number(t.seats || 4),
              status: t.status || 'available',
              reservedDate: t.status === 'reserved' ? t.reservation?.date || '' : '',
              reservedTime: t.status === 'reserved' ? t.reservation?.time || '' : '',
              reservedGuests: t.status === 'reserved' ? Number(t.reservation?.guests || 0) : 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            backfillCount++;
          }
          if (backfillCount > 0) {
            await backfillBatch.commit();
          }
          window.localStorage.setItem(pubTblKey, '1');
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaExceededError(true);
          return;
        }
        console.warn('Public tables backfill skipped:', err);
      }

      // One-time seed of 5 sample loyalty members if customers collection is empty
      try {
        const memSeedKey = 'sabaibistro_seed_members_v1';
        if (typeof window !== 'undefined' && !window.localStorage.getItem(memSeedKey)) {
          const existingCustSnap = await getDocs(collection(db, 'customers'));
          if (existingCustSnap.empty) {
            const memBatch = writeBatch(db);
            for (const c of SEED_CUSTOMERS) {
              memBatch.set(doc(db, 'customers', c.id), {
                ...stripUndefined({
                  branchId: c.branchId,
                  memberCode: c.memberCode,
                  name: c.name,
                  phone: c.phone,
                  email: c.email || '',
                  tier: c.tier,
                  points: c.points,
                  lifetimePoints: c.lifetimePoints ?? c.points,
                  visitCount: c.visitCount ?? 1,
                  totalSpent: c.totalSpent,
                  favoriteItem: c.favoriteItem || '',
                  pointHistory: c.pointHistory || [],
                  note: c.note || '',
                  isActive: c.isActive,
                }),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            await memBatch.commit();
          }
          window.localStorage.setItem(memSeedKey, '1');
        }
      } catch (err) {
        console.warn('Sample members backfill skipped:', err);
      }
      return;
    }

    const [
      settingsSnap,
      catSnap,
      modSnap,
      ingSnap,
      supSnap,
      tblSnap,
      accSnap,
      empSnap,
      prodSnap,
      recSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'businessSettings', 'main')),
      getDocs(collection(db, 'categories')),
      getDocs(collection(db, 'modifierGroups')),
      getDocs(collection(db, 'ingredients')),
      getDocs(collection(db, 'suppliers')),
      getDocs(collection(db, 'tables')),
      getDocs(collection(db, 'accounts')),
      getDocs(collection(db, 'employees')),
      getDocs(collection(db, 'products')),
      getDocs(collection(db, 'recipes')),
    ]);

    const existingIds = (snap: { docs: { id: string }[] }) => new Set(snap.docs.map((d) => d.id));
    const catIds = existingIds(catSnap);
    const modIds = existingIds(modSnap);
    const ingIds = existingIds(ingSnap);
    const supIds = existingIds(supSnap);
    const tblIds = existingIds(tblSnap);
    const accIds = existingIds(accSnap);
    const empIds = existingIds(empSnap);
    const prodIds = existingIds(prodSnap);
    const recIds = existingIds(recSnap);

    // Batch 1: Core independent collections (branches, categories, modifiers, ingredients, suppliers, accounts, employees, settings)
    const batch1 = writeBatch(db);
    let batch1Writes = 0;

    if (!settingsSnap.exists()) {
      batch1.set(doc(db, 'businessSettings', 'main'), {
        ...DEFAULT_BUSINESS_SETTINGS,
        updatedByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    const branchCheckSnap = await getDocs(query(collection(db, 'branches'), limit(1)));
    if (branchCheckSnap.empty) {
      for (const b of SEED_BRANCHES) {
        batch1.set(doc(db, 'branches', b.id), {
          code: b.code,
          name: b.name,
          nameLo: b.nameLo,
          address: b.address || '',
          phone: b.phone || '',
          openHours: b.openHours || '',
          isActive: b.isActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch1Writes++;
      }
    }

    for (const c of SEED_CATEGORIES) {
      if (catIds.has(c.id)) continue;
      batch1.set(doc(db, 'categories', c.id), {
        name: c.name,
        nameLo: c.nameLo,
        sortOrder: c.sortOrder,
        isActive: c.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    for (const m of SEED_MODIFIERS) {
      if (modIds.has(m.id)) continue;
      batch1.set(doc(db, 'modifierGroups', m.id), {
        name: m.name,
        nameLo: m.nameLo,
        required: m.required,
        multiSelect: m.multiSelect,
        options: m.options,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    for (const ing of SEED_INGREDIENTS) {
      if (ingIds.has(ing.id)) continue;
      batch1.set(doc(db, 'ingredients', ing.id), {
        sku: ing.sku,
        name: ing.name,
        nameLo: ing.nameLo,
        category: ing.category,
        baseUnit: ing.baseUnit,
        purchaseUnit: ing.purchaseUnit,
        conversionFactor: ing.conversionFactor,
        minStock: ing.minStock,
        wacCostPerBaseUnit: ing.wacCostPerBaseUnit,
        branchStocks: ing.branchStocks,
        batches: ing.batches,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    for (const s of SEED_SUPPLIERS) {
      if (supIds.has(s.id)) continue;
      batch1.set(doc(db, 'suppliers', s.id), {
        name: s.name,
        phone: s.phone || '',
        address: s.address || '',
        balanceDue: s.balanceDue,
        isActive: s.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    for (const acc of SEED_ACCOUNTS) {
      if (accIds.has(acc.id)) continue;
      batch1.set(doc(db, 'accounts', acc.id), {
        branchId: acc.branchId,
        name: acc.name,
        nameLo: acc.nameLo,
        type: acc.type,
        currency: acc.currency,
        balance: acc.balance,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    for (const emp of SEED_EMPLOYEES) {
      if (empIds.has(emp.id)) continue;
      batch1.set(doc(db, 'employees', emp.id), {
        branchId: emp.branchId,
        name: emp.name,
        position: emp.position,
        phone: emp.phone || '',
        baseSalary: emp.baseSalary,
        advanceBalance: emp.advanceBalance,
        isActive: emp.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch1Writes++;
    }

    if (batch1Writes > 0) {
      await batch1.commit();
    }

    // Batch 2: Tables (require branches to exist) & Products (require categories to exist)
    const batch2 = writeBatch(db);
    let batch2Writes = 0;

    for (const tbl of SEED_TABLES) {
      if (tblIds.has(tbl.id)) continue;
      batch2.set(doc(db, 'tables', tbl.id), {
        branchId: tbl.branchId,
        code: tbl.code,
        name: tbl.name,
        nameLo: tbl.nameLo || autoTranslateTableName(tbl.name, 'lo'),
        zone: tbl.zone,
        zoneLo: tbl.zoneLo || autoTranslateTableZone(tbl.zone, 'lo'),
        seats: tbl.seats,
        status: tbl.status,
        posX: tbl.posX,
        posY: tbl.posY,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch2.set(doc(db, 'publicTables', tbl.id), {
        branchId: tbl.branchId,
        code: tbl.code,
        name: tbl.name,
        nameLo: tbl.nameLo || autoTranslateTableName(tbl.name, 'lo'),
        zone: tbl.zone,
        zoneLo: tbl.zoneLo || autoTranslateTableZone(tbl.zone, 'lo'),
        seats: tbl.seats,
        status: tbl.status,
        reservedDate: '',
        reservedTime: '',
        reservedGuests: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch2Writes++;
    }

    for (const p of SEED_PRODUCTS) {
      if (prodIds.has(p.id)) continue;
      batch2.set(doc(db, 'products', p.id), {
        sku: p.sku,
        name: p.name,
        nameLo: p.nameLo,
        description: p.description || '',
        categoryId: p.categoryId,
        station: p.station,
        price: p.price,
        cost: p.cost,
        imageUrl: p.imageUrl || '',
        modifierGroupIds: p.modifierGroupIds || [],
        showOnline: p.showOnline,
        isActive: p.isActive,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch2Writes++;
    }

    if (batch2Writes > 0) {
      await batch2.commit();
    }

    // Batch 3: Recipes (require products to exist)
    const batch3 = writeBatch(db);
    let batch3Writes = 0;
    for (const r of SEED_RECIPES) {
      if (recIds.has(r.id)) continue;
      batch3.set(doc(db, 'recipes', r.id), {
        productId: r.productId,
        items: r.items,
        totalCost: r.totalCost,
        note: r.note || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch3Writes++;
    }
    if (batch3Writes > 0) {
      await batch3.commit();
    }

    // Batch 4: Sample Loyalty Members
    const custSnap = await getDocs(collection(db, 'customers'));
    if (custSnap.empty) {
      const batch4 = writeBatch(db);
      for (const c of SEED_CUSTOMERS) {
        batch4.set(doc(db, 'customers', c.id), {
          ...stripUndefined({
            branchId: c.branchId,
            memberCode: c.memberCode,
            name: c.name,
            phone: c.phone,
            email: c.email || '',
            tier: c.tier,
            points: c.points,
            lifetimePoints: c.lifetimePoints ?? c.points,
            visitCount: c.visitCount ?? 1,
            totalSpent: c.totalSpent,
            favoriteItem: c.favoriteItem || '',
            pointHistory: c.pointHistory || [],
            note: c.note || '',
            isActive: c.isActive,
          }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch4.commit();
    }
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(SEEDED_FLAG_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  // Auth State & Profile Resolution
  useEffect(() => {
    if (!isEmbeddedIframe()) {
      void getRedirectResult(auth).catch((err) => {
        if (err && typeof err === 'object' && 'message' in err) {
          console.warn('Google redirect sign-in notice:', (err as Error).message);
        }
      });
    }
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);
      if (!user) {
        setUserProfile(null);
        setAccessStatus('signed_out');
        return;
      }

      setAccessStatus('loading');
      let step = 'get_user_profile';
      try {
        const userRef = doc(db, 'users', user.uid);
        let snap = await getDoc(userRef);
        const emailLower = (user.email || '').toLowerCase();
        const isBootstrap = emailLower === BOOTSTRAP_OWNER_EMAIL && user.emailVerified;

        let fallbackProfile: UserProfile | null = null;
        if (!snap.exists()) {
          if (isBootstrap) {
            step = 'create_owner_profile';
            const ownerProfile = {
              uid: user.uid,
              email: user.email || BOOTSTRAP_OWNER_EMAIL,
              displayName: user.displayName || 'Business Owner',
              role: 'owner' as const,
              branchId: 'all',
              isActive: true,
              permissions: ROLE_DEFAULT_PERMISSIONS.owner,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            await setDoc(userRef, ownerProfile);
            snap = await getDoc(userRef);
          } else if (user.email && user.emailVerified) {
            step = 'get_staff_invite';
            const inviteKey = emailToInviteKey(user.email);
            const inviteSnap = await getDoc(doc(db, 'staffInvites', inviteKey));
            if (inviteSnap.exists()) {
              const inv = inviteSnap.data();
              if (inv.isActive || OPEN_ACCESS_BUILD_MODE) {
                step = 'create_staff_profile';
                await setDoc(userRef, {
                  uid: user.uid,
                  email: user.email,
                  displayName: user.displayName || inv.displayName || user.email,
                  role: inv.role,
                  branchId: inv.branchId,
                  isActive: true,
                  permissions: inv.permissions || ROLE_DEFAULT_PERMISSIONS.owner,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                snap = await getDoc(userRef);
              }
            }
          }

          if (!snap.exists() && OPEN_ACCESS_BUILD_MODE) {
            step = 'create_open_build_profile';
            const openProfileData = {
              uid: user.uid,
              email: user.email || `${user.uid}@staff.local`,
              displayName: user.displayName || user.email || 'Staff Tester',
              role: 'owner' as const,
              branchId: 'all',
              isActive: true,
              permissions: ROLE_DEFAULT_PERMISSIONS.owner,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            try {
              await setDoc(userRef, openProfileData);
              snap = await getDoc(userRef);
            } catch (openProfileErr) {
              console.warn('Open build mode profile persistence skipped, using session profile:', openProfileErr);
            }
            if (!snap.exists()) {
              fallbackProfile = {
                uid: user.uid,
                email: openProfileData.email,
                displayName: openProfileData.displayName,
                role: 'owner',
                branchId: 'all',
                isActive: true,
                permissions: ROLE_DEFAULT_PERMISSIONS.owner,
              };
            }
          }
        } else if (isBootstrap) {
          const existing = snap.data() as Partial<UserProfile>;
          if (
            existing.role !== 'owner' ||
            existing.branchId !== 'all' ||
            !existing.isActive ||
            !existing.permissions?.settings?.edit ||
            !existing.permissions?.employees?.delete
          ) {
            await updateDoc(userRef, {
              role: 'owner',
              branchId: 'all',
              isActive: true,
              permissions: ROLE_DEFAULT_PERMISSIONS.owner,
              updatedAt: serverTimestamp(),
            });
            snap = await getDoc(userRef);
          }
        }

        if (!snap.exists() && !fallbackProfile) {
          setUserProfile(null);
          setAccessStatus('uninvited');
          return;
        }

        const data = snap.exists() ? (snap.data() as UserProfile) : (fallbackProfile as UserProfile);
        if (!data.isActive && !isBootstrap && !OPEN_ACCESS_BUILD_MODE) {
          setUserProfile(data);
          setAccessStatus('inactive');
          return;
        }

        // Auto-migrate legacy brand name in Firestore once when an owner logs in
        if (isBootstrap || data.role === 'owner') {
          try {
            const cfgRef = doc(db, 'businessSettings', 'main');
            const cfgSnap = await getDoc(cfgRef);
            if (cfgSnap.exists()) {
              const cfgData = cfgSnap.data();
              const needsNameFix =
                LEGACY_BRAND_NAMES.has(String(cfgData.businessName || '').trim()) ||
                LEGACY_BRAND_NAMES.has(String(cfgData.businessNameLo || '').trim()) ||
                String(cfgData.tagline || '').includes('SabaiBistro');
              if (needsNameFix) {
                await updateDoc(cfgRef, {
                  businessName: normalizeBrandName(cfgData.businessName),
                  businessNameLo: normalizeBrandName(cfgData.businessNameLo),
                  tagline: normalizeTagline(cfgData.tagline),
                  updatedAt: serverTimestamp(),
                });
              }
            }
          } catch {
            // non-critical brand migration
          }
        }

        setUserProfile(data);
        prevUserProfileJsonRef.current = JSON.stringify(data);
        if (data.role !== 'owner' && data.branchId && data.branchId !== 'all') {
          setRawSelectedBranchId(data.branchId);
        }

        // Choose POS Storefront first on login whenever permitted for the role
        const firstAllowed: ModuleKey =
          OPEN_ACCESS_BUILD_MODE || data.role === 'owner' || data.permissions?.pos?.view
            ? 'pos'
            : data.role === 'kitchen' || data.permissions?.kds?.view
              ? 'kds'
              : data.permissions?.online_orders?.view
                ? 'online_orders'
                : data.permissions?.tables?.view
                  ? 'tables'
                  : data.role === 'store' || data.permissions?.inventory?.view
                    ? 'inventory'
                    : data.role === 'accountant' || data.permissions?.finance?.view
                      ? 'finance'
                      : 'dashboard';
        setActiveView(firstAllowed);
        setIsLauncherOpen(true);
        setAccessStatus('ready');

        if (data.role === 'owner' || isBootstrap) {
          try {
            await seedInitialDataIfEmpty();
          } catch (seedErr) {
            if (isQuotaExceededError(seedErr)) {
              setQuotaExceededError(true);
            } else {
              console.error('Initial seed error:', seedErr);
            }
          }
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          console.warn(`Firestore quota exceeded during auth bootstrap (${step})`);
          setQuotaExceededError(true);
          setAuthError(
            langRef.current === 'lo'
              ? 'ໂຄຕ້າອ່ານ/ຂຽນຂໍ້ມູນຟຣີ Firestore ປະຈຳວັນເຕັມແລ້ວ — ລໍຖ້າ Reset ຫຼື ອັບເກຣດແຜນ Blaze'
              : 'Firestore daily free-tier quota exceeded — waiting for daily reset or Blaze upgrade',
          );
          setAccessStatus('signed_out');
          return;
        }
        if (isFirestoreUnavailableError(err)) {
          const isBootstrap =
            (user.email || '').toLowerCase() === BOOTSTRAP_OWNER_EMAIL && user.emailVerified;
          if (OPEN_ACCESS_BUILD_MODE || isBootstrap) {
            const offlineProfile: UserProfile = {
              uid: user.uid,
              email: user.email || `${user.uid}@staff.local`,
              displayName: user.displayName || user.email || 'Staff Tester',
              role: 'owner',
              branchId: 'all',
              isActive: true,
              permissions: ROLE_DEFAULT_PERMISSIONS.owner,
            };
            setUserProfile(offlineProfile);
            prevUserProfileJsonRef.current = JSON.stringify(offlineProfile);
            setActiveView('pos');
            setIsLauncherOpen(true);
            setAccessStatus('ready');
            return;
          }
          setAuthError(
            langRef.current === 'lo'
              ? 'ບໍ່ສາມາດເຊື່ອມຕໍ່ Cloud Firestore ໄດ້ຊົ່ວຄາວ — ກະລຸນາກວດສອບອິນເຕີເນັດແລ້ວລອງໃໝ່'
              : 'Temporarily unable to reach Cloud Firestore — check your connection and try again',
          );
          setAccessStatus('signed_out');
          return;
        }
        console.error(`Auth profile resolution error (${step}):`, err);
        setAuthError(err instanceof Error ? `${step}: ${err.message}` : String(err));
        setAccessStatus('uninvited');
      }
    });
    return () => unsub();
  }, [seedInitialDataIfEmpty]);

  // Real-time staff permissions, branch assignment, and active status sync
  useEffect(() => {
    if (!firebaseUser?.uid) return;
    const userRef = doc(db, 'users', firebaseUser.uid);
    const unsub = onSnapshot(
      userRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as UserProfile;
        const nextJson = JSON.stringify(data);
        if (nextJson !== prevUserProfileJsonRef.current) {
          prevUserProfileJsonRef.current = nextJson;
          setUserProfile(data);
        }
        const isBootstrap =
          (firebaseUser.email || '').toLowerCase() === BOOTSTRAP_OWNER_EMAIL && firebaseUser.emailVerified;
        if (!data.isActive && !isBootstrap && !OPEN_ACCESS_BUILD_MODE) {
          setAccessStatus('inactive');
          return;
        }
        setAccessStatus((prev) => (prev === 'loading' ? prev : 'ready'));
        if (!OPEN_ACCESS_BUILD_MODE && data.role !== 'owner' && !isBootstrap && data.branchId !== 'all') {
          setRawSelectedBranchId(data.branchId);
        }
      },
      (err) => {
        if (isQuotaExceededError(err)) {
          setQuotaExceededError(true);
        }
      },
    );
    return () => unsub();
  }, [firebaseUser?.uid, firebaseUser?.email, firebaseUser?.emailVerified]);

  const userUid = userProfile?.uid || '';
  const userRole = userProfile?.role || '';
  const userBranchId = userProfile?.branchId || '';
  const userIsActive = Boolean(userProfile?.isActive);
  const userPermsKey = useMemo(() => JSON.stringify(userProfile?.permissions || {}), [userProfile?.permissions]);

  const isOwner = useMemo(() => {
    if (!firebaseUser) return false;
    if (OPEN_ACCESS_BUILD_MODE) return true;
    if (!userUid) return false;
    const isBootstrap =
      (firebaseUser.email || '').toLowerCase() === BOOTSTRAP_OWNER_EMAIL && firebaseUser.emailVerified;
    return isBootstrap || (userIsActive && userRole === 'owner');
  }, [firebaseUser, userIsActive, userRole, userUid]);

  const can = useCallback(
    (mod: ModuleKey, action: PermissionAction = 'view') => {
      if (isOwner) return true;
      if (!userUid || !userIsActive) return false;
      const parsedPerms = JSON.parse(userPermsKey || '{}') as UserProfile['permissions'];
      const modPerms = parsedPerms?.[mod];
      if (!modPerms) return false;
      return Boolean(modPerms[action]);
    },
    [isOwner, userIsActive, userPermsKey, userUid],
  );

  const isSingleBranchRestricted = useMemo(
    () => accessStatus === 'ready' && !isOwner && Boolean(userBranchId) && userBranchId !== 'all',
    [accessStatus, isOwner, userBranchId],
  );

  const selectedBranchId = useMemo(() => {
    if (isSingleBranchRestricted) {
      return sanitizeBranchDocId(userBranchId) || rawSelectedBranchId;
    }
    return rawSelectedBranchId;
  }, [isSingleBranchRestricted, rawSelectedBranchId, userBranchId]);

  const setSelectedBranchId = useCallback(
    (id: string) => {
      if (isSingleBranchRestricted) {
        const locked = sanitizeBranchDocId(userBranchId);
        if (locked) {
          setRawSelectedBranchId(locked);
          return;
        }
      }
      setRawSelectedBranchId(id);
    },
    [isSingleBranchRestricted, userBranchId],
  );

  const accessibleBranches = useMemo(() => {
    if (!isSingleBranchRestricted) return branches;
    const assigned = branches.filter((b) => b.id === userBranchId);
    return assigned;
  }, [branches, isSingleBranchRestricted, userBranchId]);

  const setAppSurface = useCallback((nextSurface: AppSurface) => {
    setAppSurfaceState(nextSurface);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STAFF_SURFACE_KEY, nextSurface === 'staff' ? '1' : '0');
        const url = new URL(window.location.href);
        if (nextSurface === 'staff') {
          url.searchParams.delete('order');
          url.searchParams.set('mode', 'staff');
        } else {
          url.searchParams.delete('mode');
        }
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore storage/history errors
    }
    if (nextSurface === 'staff') {
      setIsLauncherOpen(true);
    }
  }, []);

  // Global idle auto-return to Home Launcher Hub (respects both Launcher idle timer & Settings inactivity seconds)
  useEffect(() => {
    const settingsIdleSec = Math.max(0, Number(settings.posAutoHideSeconds || 0));
    const effectiveIdleSec =
      idleTimeoutSec > 0 && settingsIdleSec > 0
        ? Math.min(idleTimeoutSec, settingsIdleSec)
        : idleTimeoutSec > 0
          ? idleTimeoutSec
          : settingsIdleSec;

    if (
      accessStatus !== 'ready' ||
      appSurface !== 'staff' ||
      displayMode !== 'none' ||
      isLauncherOpen ||
      effectiveIdleSec <= 0
    ) {
      return;
    }

    let timerId: number | null = null;
    let lastResetMs = Date.now();

    const scheduleReturn = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        openLauncher();
      }, effectiveIdleSec * 1000);
    };

    const handleActivity = (ev: Event) => {
      const now = Date.now();
      if (ev.type === 'pointermove' && now - lastResetMs < 1000) return;
      lastResetMs = now;
      scheduleReturn();
    };

    scheduleReturn();
    const events: (keyof WindowEventMap)[] = [
      'pointerdown',
      'pointermove',
      'mousedown',
      'keydown',
      'touchstart',
      'wheel',
      'scroll',
      'input',
    ];
    for (const evt of events) {
      window.addEventListener(evt, handleActivity, { passive: true, capture: true });
    }
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      for (const evt of events) {
        window.removeEventListener(evt, handleActivity, { capture: true });
      }
    };
  }, [accessStatus, appSurface, displayMode, idleTimeoutSec, isLauncherOpen, openLauncher, settings.posAutoHideSeconds]);

  // Staff Firestore Listeners (strictly gated by permissions + branchId query + primitive deps!)
  useEffect(() => {
    if (accessStatus !== 'ready' || !userUid) {
      setRecipesReady(false);
      return;
    }

    const isSingleBranchLocked =
      accessStatus === 'ready' && !isOwner && Boolean(userBranchId) && userBranchId !== 'all';
    const unsubs: (() => void)[] = [];
    const branchConstraint = isSingleBranchLocked ? [where('branchId', '==', userBranchId)] : [];

    const subBranchCol = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      allowed: boolean,
      maxDocs?: number,
      onFirstSnap?: () => void,
    ) => {
      if (!allowed) {
        onFirstSnap?.();
        return;
      }
      const constraints = [...branchConstraint, ...(maxDocs ? [limit(maxDocs)] : [])];
      const q = constraints.length > 0 ? query(collection(db, colName), ...constraints) : collection(db, colName);
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const list = snap.docs.map((d) => {
              const raw = d.data();
              return {
                id: d.id,
                ...raw,
                createdAtMs: tsToMs(raw.createdAt),
                openedAtMs: raw.openedAt ? tsToMs(raw.openedAt) : undefined,
                closedAtMs: raw.closedAt ? tsToMs(raw.closedAt) : undefined,
              } as unknown as T;
            });
            setter(list);
            onFirstSnap?.();
          },
          (err) => quotaSafeErrorHandler(err, OperationType.LIST, colName),
        ),
      );
    };

    const subGlobalCol = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      allowed: boolean,
      onFirstSnap?: () => void,
    ) => {
      if (!allowed) {
        onFirstSnap?.();
        return;
      }
      unsubs.push(
        onSnapshot(
          collection(db, colName),
          (snap) => {
            setter(
              snap.docs.map((d) => ({
                id: d.id,
                ...d.data(),
                createdAtMs: tsToMs(d.data().createdAt),
              })) as unknown as T[],
            );
            onFirstSnap?.();
          },
          (err) => quotaSafeErrorHandler(err, OperationType.LIST, colName),
        ),
      );
    };

    subGlobalCol<Recipe>(
      'recipes',
      setRecipes,
      can('recipes', 'view') ||
        can('recipes', 'create') ||
        can('recipes', 'edit') ||
        can('menu', 'view') ||
        can('menu', 'create') ||
        can('menu', 'edit') ||
        can('pos', 'view') ||
        can('pos', 'create') ||
        can('pos', 'edit') ||
        can('pos', 'approve') ||
        can('online_orders', 'edit'),
      () => setRecipesReady(true),
    );
    subGlobalCol<Ingredient>(
      'ingredients',
      setIngredients,
      can('inventory', 'view') ||
        can('inventory', 'create') ||
        can('recipes', 'view') ||
        can('recipes', 'create') ||
        can('pos', 'view') ||
        can('pos', 'create') ||
        can('pos', 'edit') ||
        can('pos', 'approve') ||
        can('purchasing', 'view') ||
        can('purchasing', 'create') ||
        can('kds', 'view') ||
        can('finance', 'view'),
    );
    subGlobalCol<Supplier>('suppliers', setSuppliers, can('purchasing', 'view'));

    subBranchCol<StockMovement>('stockMovements', setStockMovements, can('inventory', 'view'), 250);
    subBranchCol<PurchaseOrder>('purchaseOrders', setPurchaseOrders, can('purchasing', 'view'), 150);
    subBranchCol<GoodsReceipt>('goodsReceipts', setGoodsReceipts, can('purchasing', 'view'), 150);
    subBranchCol<DiningTable>(
      'tables',
      setTables,
      can('tables', 'view') || can('tables', 'create') || can('tables', 'edit') || can('pos', 'view') || can('pos', 'create') || can('pos', 'edit') || can('online_orders', 'view'),
    );
    subBranchCol<TableReservation>(
      'tableReservations',
      setTableReservations,
      can('tables', 'view') || can('pos', 'view') || can('kds', 'view') || can('online_orders', 'view'),
      200,
      () => setResReady(true),
    );
    subBranchCol<Order>(
      'orders',
      setOrders,
      can('pos', 'view') || can('pos', 'create') || can('pos', 'edit') || can('pos', 'approve') || can('finance', 'view') || can('reports', 'view') || can('tables', 'view') || can('online_orders', 'view'),
      350,
    );
    subBranchCol<OnlineOrder>(
      'onlineOrders',
      setOnlineOrders,
      can('online_orders', 'view') || can('pos', 'view') || can('pos', 'create') || can('pos', 'edit') || can('pos', 'approve'),
      200,
      () => setOnlineOrdersReady(true),
    );
    subBranchCol<KitchenTicket>(
      'kitchenTickets',
      setKitchenTickets,
      can('kds', 'view') || can('pos', 'view') || can('pos', 'create') || can('pos', 'edit') || can('pos', 'approve') || can('online_orders', 'view'),
      200,
      () => setKdsReady(true),
    );
    subBranchCol<Payment>(
      'payments',
      setPayments,
      can('pos', 'view') || can('pos', 'create') || can('pos', 'edit') || can('pos', 'approve') || can('finance', 'view') || can('finance', 'create'),
      350,
    );
    subBranchCol<Account>('accounts', setAccounts, can('finance', 'view') || can('pos', 'view') || can('purchasing', 'view'));
    subBranchCol<CashShift>('cashShifts', setCashShifts, can('finance', 'view') || can('pos', 'view'), 120);
    subBranchCol<Expense>('expenses', setExpenses, can('finance', 'view'), 250);
    subBranchCol<Employee>('employees', setEmployees, can('employees', 'view'));
    subBranchCol<Attendance>('attendance', setAttendance, can('employees', 'view'), 250);
    subBranchCol<Payroll>('payroll', setPayroll, can('employees', 'view') || can('finance', 'view'), 150);
    subBranchCol<Customer>('customers', setCustomers, can('pos', 'view') || can('online_orders', 'view') || can('members', 'view'), 300);

    if (isOwner || can('settings', 'view')) {
      const usersQuery =
        branchConstraint.length > 0
          ? query(collection(db, 'users'), ...branchConstraint)
          : collection(db, 'users');
      const invitesQuery =
        branchConstraint.length > 0
          ? query(collection(db, 'staffInvites'), ...branchConstraint)
          : collection(db, 'staffInvites');
      const auditQuery =
        branchConstraint.length > 0
          ? query(collection(db, 'auditLogs'), ...branchConstraint, limit(150))
          : query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(150));

      unsubs.push(
        onSnapshot(
          usersQuery,
          (snap) => setUsers(snap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<UserProfile, 'uid'>) }))),
          (err) => quotaSafeErrorHandler(err, OperationType.LIST, 'users'),
        ),
      );
      unsubs.push(
        onSnapshot(
          invitesQuery,
          (snap) => setStaffInvites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffInvite, 'id'>) }))),
          (err) => quotaSafeErrorHandler(err, OperationType.LIST, 'staffInvites'),
        ),
      );
      unsubs.push(
        onSnapshot(
          auditQuery,
          (snap) =>
            setAuditLogs(
              snap.docs
                .map((d) => ({
                  id: d.id,
                  ...(d.data() as Omit<AuditLog, 'id' | 'createdAtMs'>),
                  createdAtMs: tsToMs(d.data().createdAt),
                }))
                .sort((a, b) => b.createdAtMs - a.createdAtMs),
            ),
          (err) => quotaSafeErrorHandler(err, OperationType.LIST, 'auditLogs'),
        ),
      );
    }

    if (isOwner || can('reports', 'view')) {
      unsubs.push(
        onSnapshot(
          doc(db, 'uatChecklist', 'main'),
          (snap) => {
            if (snap.exists()) {
              setUatCheckedIds((snap.data().checkedIds as string[]) || []);
            }
          },
          (err) => quotaSafeErrorHandler(err, OperationType.GET, 'uatChecklist/main'),
        ),
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [accessStatus, can, isOwner, quotaSafeErrorHandler, userBranchId, userPermsKey, userUid]);

  // Audible Order, Table Reservation & Ready Alert Watchers (skips initial snapshot so historical bills never chime)
  const audioInitOnlineRef = useRef(false);
  const seenOnlineStatusRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (accessStatus !== 'ready' || !onlineOrdersReady) {
      audioInitOnlineRef.current = false;
      seenOnlineStatusRef.current = {};
      return;
    }
    if (!audioInitOnlineRef.current) {
      const initMap: Record<string, string> = {};
      for (const oo of onlineOrders) initMap[oo.id] = oo.status;
      seenOnlineStatusRef.current = initMap;
      audioInitOnlineRef.current = true;
      return;
    }

    let triggeredNew = false;
    let triggeredReady = false;
    const prevMap = seenOnlineStatusRef.current;
    const nextMap: Record<string, string> = {};
    for (const oo of onlineOrders) {
      nextMap[oo.id] = oo.status;
      const inSelected = selectedBranchId === 'all' || oo.branchId === selectedBranchId;
      if (!inSelected) continue;
      if (!(oo.id in prevMap)) {
        if (oo.status === 'received' || oo.status === 'confirmed') triggeredNew = true;
      } else if (prevMap[oo.id] !== 'ready' && oo.status === 'ready') {
        triggeredReady = true;
      }
    }
    seenOnlineStatusRef.current = nextMap;

    if (triggeredNew && !soundMuteOnlineOrder && settings.soundAlerts?.onlineOrderEnabled !== false) {
      playOnlineOrderSound(lang, lang === 'lo' ? 'ມີອໍເດີອອນລາຍໃໝ່ເຂົ້າມາ' : 'New online order received');
    } else if (triggeredReady && !soundMuteReady && settings.soundAlerts?.readyOrderEnabled !== false) {
      playOrderReadySound(lang, lang === 'lo' ? 'ອໍເດີອອນລາຍພ້ອມເສີບແລ້ວ' : 'Online order is ready');
    }
  }, [accessStatus, lang, onlineOrders, onlineOrdersReady, selectedBranchId, settings.soundAlerts, soundMuteOnlineOrder, soundMuteReady]);

  const audioInitResRef = useRef(false);
  const seenResStatusRef = useRef<Record<string, string>>({});
  useEffect(() => {
    if (accessStatus !== 'ready' || !resReady) {
      audioInitResRef.current = false;
      seenResStatusRef.current = {};
      return;
    }
    if (!audioInitResRef.current) {
      const initMap: Record<string, string> = {};
      for (const r of tableReservations) initMap[r.id] = r.status;
      seenResStatusRef.current = initMap;
      audioInitResRef.current = true;
      return;
    }

    let triggeredNewRes = false;
    const prevMap = seenResStatusRef.current;
    const nextMap: Record<string, string> = {};
    for (const r of tableReservations) {
      nextMap[r.id] = r.status;
      const inSelected = selectedBranchId === 'all' || r.branchId === selectedBranchId;
      if (!inSelected) continue;
      if (!(r.id in prevMap) && r.status === 'pending') {
        triggeredNewRes = true;
      }
    }
    seenResStatusRef.current = nextMap;

    if (triggeredNewRes && !soundMuteOnlineOrder && settings.soundAlerts?.onlineOrderEnabled !== false) {
      playOnlineOrderSound(lang, lang === 'lo' ? 'ມີການຈອງໂຕະອອນລາຍໃໝ່ເຂົ້າມາ' : 'New online table reservation received');
    }
  }, [accessStatus, lang, resReady, selectedBranchId, settings.soundAlerts, soundMuteOnlineOrder, tableReservations]);

  useEffect(() => {
    installAudioUnlockListeners();
  }, []);

  const audioInitKdsRef = useRef(false);
  const seenKdsStatusRef = useRef<Record<string, string>>({});
  useEffect(() => {
    const canListenKds = (accessStatus === 'ready' && kdsReady) || (accessStatus !== 'ready' && localBridgeReady);
    if (!canListenKds) {
      audioInitKdsRef.current = false;
      seenKdsStatusRef.current = {};
      return;
    }
    if (!audioInitKdsRef.current) {
      const initMap: Record<string, string> = {};
      for (const kt of kitchenTickets) initMap[kt.id] = kt.status;
      seenKdsStatusRef.current = initMap;
      audioInitKdsRef.current = true;
      return;
    }

    let triggeredNewKds = false;
    let triggeredReadyKds = false;
    const prevMap = seenKdsStatusRef.current;
    const nextMap: Record<string, string> = {};
    for (const kt of kitchenTickets) {
      nextMap[kt.id] = kt.status;
      const inSelected = selectedBranchId === 'all' || kt.branchId === selectedBranchId;
      if (!inSelected) continue;
      if (!(kt.id in prevMap)) {
        if (kt.status === 'pending') triggeredNewKds = true;
      } else if (prevMap[kt.id] !== 'ready' && kt.status === 'ready') {
        triggeredReadyKds = true;
      }
    }
    seenKdsStatusRef.current = nextMap;

    if (triggeredNewKds && !soundMuteNewOrder && settings.soundAlerts?.newOrderEnabled !== false) {
      playNewOrderSound(lang, lang === 'lo' ? 'ມີອໍເດີໃໝ່ສົ່ງເຂົ້າຄົວ' : 'New kitchen ticket received');
    } else if (triggeredReadyKds && !soundMuteReady && settings.soundAlerts?.readyOrderEnabled !== false) {
      playOrderReadySound(lang, lang === 'lo' ? 'ເມນູແຕ່ງສຳເລັດ ພ້ອມເສີບແລ້ວ' : 'Kitchen order is ready to serve');
    }
  }, [accessStatus, kdsReady, kitchenTickets, lang, localBridgeReady, selectedBranchId, settings.soundAlerts, soundMuteNewOrder, soundMuteReady]);

  // Automatically generate missing recipes & sync standard WAC cost only after recipes listener has loaded
  useEffect(() => {
    if (accessStatus !== 'ready' || !auth.currentUser || !recipesReady || quotaExceededError) return;
    if (!(isOwner || can('recipes', 'create') || can('recipes', 'edit') || can('menu', 'create') || can('menu', 'edit'))) return;
    if (products.length === 0 || ingredients.length === 0) return;

    const missing = products.filter(
      (p) => !recipes.some((r) => r.productId === p.id) && !autoRecipeAttemptedRef.current.has(p.id),
    );
    if (missing.length === 0) return;

    for (const p of missing) {
      autoRecipeAttemptedRef.current.add(p.id);
    }

    void (async () => {
      try {
        for (const prod of missing) {
          if (quotaExceededRef.current) break;
          const draft = buildAutoRecipeDraft(prod, categories, ingredients);
          if (draft.items.length === 0) continue;
          const safeProdId = sanitizeDocId(prod.id).slice(0, 64);
          if (!safeProdId) continue;
          const recId = `rec_${safeProdId}`;
          const recRef = doc(db, 'recipes', recId);
          const existingRec = await getDoc(recRef);
          if (!existingRec.exists()) {
            await setDoc(recRef, {
              productId: prod.id,
              items: draft.items,
              totalCost: Number(draft.totalCost),
              note: draft.note,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          if (Number(prod.cost || 0) !== Number(draft.totalCost)) {
            await updateDoc(doc(db, 'products', prod.id), {
              cost: Number(draft.totalCost),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        if (isQuotaExceededError(err)) {
          setQuotaExceededError(true);
          return;
        }
        console.warn('Background auto-recipe sync skipped:', err);
      }
    })();
  }, [accessStatus, can, categories, ingredients, isOwner, products, quotaExceededError, recipes, recipesReady]);

  const effectiveBranchId = useMemo(() => {
    const assignedSingleBranch =
      !isOwner && userProfile && userProfile.branchId && userProfile.branchId !== 'all'
        ? sanitizeBranchDocId(userProfile.branchId)
        : '';
    if (assignedSingleBranch) {
      return assignedSingleBranch;
    }
    if (selectedBranchId !== 'all' && branches.some((b) => b.id === selectedBranchId)) {
      return selectedBranchId;
    }
    return branches[0]?.id || 'branch_vte';
  }, [branches, isOwner, selectedBranchId, userProfile]);

  const enterDisplayScreen = useCallback(
    (mode: DisplayScreenMode, station: DisplayStationParam = 'all', branchId?: string) => {
      const cleanBr = sanitizeBranchDocId(branchId || effectiveBranchId);
      setDisplayMode(mode);
      setDisplayStation(station);
      if (cleanBr) setDisplayBranchId(cleanBr);
      if (mode === 'kds') {
        setAppSurfaceState('staff');
      }
      if (typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href);
          if (mode === 'none') {
            url.searchParams.delete('display');
            url.searchParams.delete('station');
          } else {
            url.searchParams.set('display', mode);
            if (mode === 'kds') {
              url.searchParams.set('station', station);
            } else {
              url.searchParams.delete('station');
            }
            if (cleanBr) url.searchParams.set('branch', cleanBr);
          }
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore history errors
        }
      }
    },
    [effectiveBranchId],
  );

  const exitDisplayScreen = useCallback(() => {
    setDisplayMode('none');
    setDisplayStation('all');
    setAppSurfaceState('staff');
    setIsLauncherOpen(true);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STAFF_SURFACE_KEY, '1');
        const url = new URL(window.location.href);
        url.searchParams.delete('display');
        url.searchParams.delete('station');
        url.searchParams.set('mode', 'staff');
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore history errors
      }
    }
  }, []);

  const launchDetachedWindow = useCallback(
    async (
      key: ShareScreenKey,
      branchId?: string,
      options?: { skipPip?: boolean; preOpenedWin?: Window | null },
    ): Promise<boolean> => {
      const mapped =
        key === 'customer'
          ? { mode: 'online_store' as const, station: 'all' as DisplayStationParam }
          : shareKeyToDisplayParams(key);
      if (mapped.mode === 'none') return false;
      const cleanBr = sanitizeBranchDocId(branchId || effectiveBranchId) || effectiveBranchId;

      if (!options?.preOpenedWin) {
        const existing = detachedWinsRef.current.get(key);
        if (existing?.win && !existing.win.closed) {
          try {
            existing.win.close();
          } catch {
            // ignore
          }
          detachedWinsRef.current.delete(key);
        }
      }

      const winTitle =
        key === 'cfd'
          ? 'Restaurant and SD Coffee TLD — ຈໍບິນລູກຄ້າ (Customer Bill)'
          : key === 'bank_transfers'
            ? 'Restaurant and SD Coffee TLD — ຈໍເງິນໂອນເຂົ້າທະນາຄານ (Bank Transfers)'
            : key === 'menu_board'
              ? 'Restaurant and SD Coffee TLD — ຈໍເມນູອາຫານ (Menu Board)'
              : key === 'kds_kitchen'
                ? 'Restaurant and SD Coffee TLD — Screen 3 (Kitchen KDS)'
                : key === 'kds_bar'
                  ? 'Restaurant and SD Coffee TLD — Screen 4 (Bar & Dessert)'
                  : key === 'tables_tv'
                    ? 'Restaurant and SD Coffee TLD — Live Tables TV'
                    : 'Restaurant and SD Coffee TLD — Customer Online Ordering';

      let targetWin: Window | null = options?.preOpenedWin || null;
      let usedPip = false;
      const hasActivePip = Array.from(detachedWinsRef.current.values()).some((e) => e.usedPip && !e.win.closed);

      // 1) In standalone top-level browser (installed Windows App / Hosting / Published URL), use Document PiP for the first window if supported
      if (!targetWin && !options?.skipPip && !isEmbeddedIframe() && supportsDocumentPip() && !hasActivePip) {
        try {
          const pipApi = (
            window as unknown as {
              documentPictureInPicture: {
                requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
              };
            }
          ).documentPictureInPicture;
          targetWin = await pipApi.requestWindow({ width: 1120, height: 740 });
          usedPip = true;
        } catch (err) {
          console.warn('Document PiP unavailable, falling back to detached browser window:', err);
        }
      }

      // 2) Synchronous blank-origin detached OS window (works inside AI Studio iframe & all desktop browsers without AI Studio redirect!)
      if (!targetWin) {
        const stagger = detachedWinsRef.current.size * 36;
        const left = Math.max(40, Math.round((window.screenX || 0) + 60 + stagger));
        const top = Math.max(40, Math.round((window.screenY || 0) + 50 + stagger));
        const features = `popup=yes,width=1120,height=740,left=${left},top=${top},resizable=yes,scrollbars=yes,menubar=no,toolbar=no,location=no,status=no`;
        targetWin = window.open('', `tld_screen_${key}`, features);
      }

      if (!targetWin) {
        return false;
      }

      try {
        const originHref = window.location?.origin ? `${window.location.origin}/` : '';
        if (!usedPip) {
          targetWin.document.open();
          targetWin.document.write(
            `<!doctype html><html lang="${langRef.current}"><head><meta charset="utf-8">${originHref ? `<base href="${originHref}">` : ''}<meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${winTitle}</title></head><body class="m-0 p-0 bg-[#FAF7F2] text-[#1A241E]"></body></html>`,
          );
          targetWin.document.close();
        } else {
          targetWin.document.documentElement.lang = langRef.current;
          targetWin.document.title = winTitle;
          targetWin.document.body.className = 'm-0 p-0 bg-[#FAF7F2] text-[#1A241E]';
        }

        // Try placing directly onto extended HDMI/USB Monitor if Chrome Window Management is granted
        try {
          const screenWin = window as unknown as {
            getScreenDetails?: () => Promise<{
              screens: Array<{
                isPrimary: boolean;
                availLeft: number;
                availTop: number;
                availWidth: number;
                availHeight: number;
              }>;
            }>;
          };
          if (typeof screenWin.getScreenDetails === 'function') {
            const details = await screenWin.getScreenDetails();
            const extScreens = details.screens.filter((s) => !s.isPrimary);
            const extScreen = extScreens[detachedWinsRef.current.size % Math.max(1, extScreens.length)];
            if (extScreen) {
              const targetW = Math.min(1280, Math.max(800, extScreen.availWidth - 48));
              const targetH = Math.min(820, Math.max(600, extScreen.availHeight - 48));
              targetWin.resizeTo(targetW, targetH);
              targetWin.moveTo(extScreen.availLeft + 24, extScreen.availTop + 24);
            }
          }
        } catch {
          // User can freely drag this separate OS window onto HDMI Monitor 2/3/4
        }

        // Copy <link rel="stylesheet">, <link rel="icon">, and <style> elements from main head
        const appendedCssHrefs = new Set<string>();
        const headNodes = Array.from(
          document.head.querySelectorAll('link[rel="stylesheet"], link[rel="icon"], link[rel="shortcut icon"], style'),
        );
        for (const node of headNodes) {
          try {
            if (node instanceof HTMLLinkElement && node.href) {
              if (node.rel === 'stylesheet') {
                if (appendedCssHrefs.has(node.href)) continue;
                appendedCssHrefs.add(node.href);
              }
              const clonedLink = targetWin.document.createElement('link');
              clonedLink.rel = node.rel;
              clonedLink.href = node.href;
              if (node.type) clonedLink.type = node.type;
              targetWin.document.head.appendChild(clonedLink);
            } else if (node instanceof HTMLStyleElement) {
              const clonedStyle = targetWin.document.createElement('style');
              clonedStyle.textContent = node.textContent || '';
              targetWin.document.head.appendChild(clonedStyle);
            }
          } catch {
            // ignore stylesheet copy error
          }
        }

        // Also ensure any CSSStyleSheet rules not captured by inline textContent are copied
        for (const sheet of Array.from(document.styleSheets)) {
          try {
            if (sheet.href) {
              if (appendedCssHrefs.has(sheet.href)) continue;
              appendedCssHrefs.add(sheet.href);
              const link = targetWin.document.createElement('link');
              link.rel = 'stylesheet';
              link.href = sheet.href;
              targetWin.document.head.appendChild(link);
            } else if (sheet.cssRules && !(sheet.ownerNode instanceof HTMLStyleElement && sheet.ownerNode.textContent)) {
              const style = targetWin.document.createElement('style');
              style.textContent = Array.from(sheet.cssRules)
                .map((r) => r.cssText)
                .join('\n');
              targetWin.document.head.appendChild(style);
            }
          } catch {
            if (sheet.ownerNode instanceof HTMLLinkElement && sheet.ownerNode.href && !appendedCssHrefs.has(sheet.ownerNode.href)) {
              appendedCssHrefs.add(sheet.ownerNode.href);
              const link = targetWin.document.createElement('link');
              link.rel = 'stylesheet';
              link.href = sheet.ownerNode.href;
              targetWin.document.head.appendChild(link);
            }
          }
        }

        targetWin.document.body.innerHTML = '';
        const mountEl = targetWin.document.createElement('div');
        mountEl.id = `tld-detached-screen-root-${key}`;
        mountEl.className = 'min-h-screen w-full';
        targetWin.document.body.appendChild(mountEl);

        detachedWinsRef.current.set(key, { win: targetWin, usedPip });
        const winRef = targetWin;
        const onClosed = () => {
          const cur = detachedWinsRef.current.get(key);
          if (cur?.win === winRef) detachedWinsRef.current.delete(key);
          setDetachedScreens((prev) => prev.filter((item) => item.pipWindow !== winRef));
        };
        targetWin.addEventListener('pagehide', onClosed);
        targetWin.addEventListener('beforeunload', onClosed);
        targetWin.focus();

        const nextEntry: DetachedScreenEntry = {
          key,
          mode: mapped.mode,
          station: mapped.station,
          branchId: cleanBr,
          containerEl: mountEl,
          pipWindow: targetWin,
          usedPip,
        };
        setDetachedScreens((prev) => [...prev.filter((item) => item.key !== key), nextEntry]);
        return true;
      } catch (err) {
        console.warn('Could not initialize detached window:', err);
        try {
          targetWin.close();
        } catch {
          // ignore
        }
        return false;
      }
    },
    [effectiveBranchId],
  );

  const openThreeSplitScreens = useCallback(
    async (branchId?: string): Promise<number> => {
      const keys: ShareScreenKey[] = ['cfd', 'bank_transfers', 'menu_board'];
      const cleanBr = sanitizeBranchDocId(branchId || effectiveBranchId) || effectiveBranchId;
      // Synchronously open all 3 OS windows inside the click activation gesture so popup blockers allow all 3
      const preOpened = keys.map((key, idx) => {
        const existing = detachedWinsRef.current.get(key);
        if (existing?.win && !existing.win.closed) {
          try {
            existing.win.close();
          } catch {
            // ignore
          }
          detachedWinsRef.current.delete(key);
        }
        const left = Math.max(30, Math.round((window.screenX || 0) + 40 + idx * 90));
        const top = Math.max(30, Math.round((window.screenY || 0) + 40 + idx * 45));
        const features = `popup=yes,width=1080,height=720,left=${left},top=${top},resizable=yes,scrollbars=yes,menubar=no,toolbar=no,location=no,status=no`;
        return { key, win: window.open('', `tld_screen_${key}`, features) };
      });

      let openedCount = 0;
      for (const item of preOpened) {
        if (!item.win) continue;
        const ok = await launchDetachedWindow(item.key, cleanBr, {
          skipPip: true,
          preOpenedWin: item.win,
        });
        if (ok) openedCount++;
      }
      if (openedCount === 3) {
        showToast(
          lang === 'lo'
            ? 'ເປີດຈໍແຍກ 3 ຈໍສຳເລັດ: 1) ຈໍບິນລູກຄ້າ · 2) ຈໍເງິນໂອນ · 3) ຈໍເມນູ'
            : 'Opened 3 split screens: Customer Bill, Bank Transfers, and Menu Board',
          'success',
        );
      } else if (openedCount > 0) {
        showToast(
          lang === 'lo'
            ? `ເປີດໄດ້ ${openedCount}/3 ຈໍ (ກະລຸນາອະນຸຍາດ Pop-ups ເພື່ອໃຫ້ເປີດຄົບທັງ 3 ຈໍ)`
            : `Opened ${openedCount}/3 screens (allow popups to open all 3 at once)`,
          'info',
        );
      } else {
        showToast(
          lang === 'lo'
            ? 'ບຣາວເຊີບລັອກ Pop-up: ກະລຸນາອະນຸຍາດ Pop-ups ຫຼື ໃຊ້ປຸ່ມຈໍແຍກແຕ່ລະຈໍ'
            : 'Browser blocked popups — allow popups or open each screen individually',
          'error',
        );
      }
      return openedCount;
    },
    [effectiveBranchId, lang, launchDetachedWindow, showToast],
  );

  // Sync KDS tickets across same-PC windows via BroadcastChannel for instant wired display updates
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    if (accessStatus !== 'ready') return;
    try {
      const ch = new BroadcastChannel(KDS_SYNC_CHANNEL_NAME);
      ch.postMessage({ type: 'kds_tickets_snapshot', tickets: kitchenTickets, sentAt: Date.now() });
      ch.close();
    } catch {
      // ignore BroadcastChannel errors
    }
  }, [accessStatus, kitchenTickets]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    if (displayMode !== 'kds' && !detachedScreen) return;
    const ch = new BroadcastChannel(KDS_SYNC_CHANNEL_NAME);
    ch.onmessage = (evt: MessageEvent) => {
      const msg = evt.data as { type?: string; tickets?: KitchenTicket[] } | undefined;
      if (msg?.type === 'kds_tickets_snapshot' && Array.isArray(msg.tickets)) {
        setKitchenTickets((prev) => {
          const prevJson = JSON.stringify(prev.map((t) => `${t.id}:${t.status}:${t.printed}`));
          const nextJson = JSON.stringify(msg.tickets!.map((t) => `${t.id}:${t.status}:${t.printed}`));
          return prevJson === nextJson ? prev : msg.tickets!;
        });
      }
    };
    return () => ch.close();
  }, [detachedScreen, displayMode]);

  // Discover PC Shop Wi-Fi / USB LAN IPs & Local Screen Bridge support when running on local server.mjs
  useEffect(() => {
    if (!canUseLocalServerBridge()) return;
    let active = true;
    fetch('/api/network-info')
      .then(async (res) => {
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
        return (await res.json()) as {
          ips?: string[];
          interfaces?: { ip: string; name: string; isUsb?: boolean }[];
          port?: number;
          localBridgeAvailable?: boolean;
        };
      })
      .then((data) => {
        if (!active || !data) return;
        const proto = typeof window !== 'undefined' ? window.location.protocol : 'http:';
        const portSuffix =
          typeof window !== 'undefined' && window.location.port
            ? `:${window.location.port}`
            : data.port && data.port !== 80 && data.port !== 443
              ? `:${data.port}`
              : '';
        const urls = (data.ips || []).map((ip) => `${proto}//${ip}${portSuffix}`);
        const entries = (data.interfaces || []).map((it) => ({
          url: `${proto}//${it.ip}${portSuffix}`,
          name: it.name || '',
          isUsb: Boolean(it.isUsb),
        }));
        setDetectedLanOrigins(urls);
        setDetectedLanEntries(entries);
        if (data.localBridgeAvailable) {
          setLocalBridgeSupported(true);
        }
      })
      .catch(() => {
        // optional local server helper
      });
    return () => {
      active = false;
    };
  }, []);

  const logAudit = useCallback(
    async (branchId: string, action: string, entityType: string, entityId: string, details: string) => {
      if (!auth.currentUser) return;
      try {
        await setDoc(doc(db, 'auditLogs', makeId('log')), {
          branchId: branchId || 'all',
          actorUid: auth.currentUser.uid,
          actorEmail: auth.currentUser.email || 'staff',
          action: action.slice(0, 80),
          entityType: entityType.slice(0, 60),
          entityId: entityId.slice(0, 80),
          details: details.slice(0, 480),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Audit log error:', err);
      }
    },
    [],
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      try {
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(STAFF_SURFACE_KEY, '1');
        }
      } catch {
        // ignore storage errors
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      const isPopupIssue =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request';
      const canUseRedirectHost =
        typeof window !== 'undefined' &&
        !isEmbeddedIframe() &&
        !isPrivateLanHost() &&
        (isCloudFirebaseHost() ||
          isLocalLoopbackHost() ||
          window.location.hostname.startsWith('ais-pre-'));
      if (isPopupIssue && canUseRedirectHost) {
        try {
          if (typeof window !== 'undefined') {
            window.localStorage.setItem(STAFF_SURFACE_KEY, '1');
          }
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirErr) {
          setAuthError(
            redirErr instanceof Error
              ? redirErr.message
              : lang === 'lo'
                ? 'ເຂົ້າສູ່ລະບົບ Google ບໍ່ສຳເລັດ'
                : 'Google Sign-In failed',
          );
          return;
        }
      }
      setAuthError(
        err instanceof Error
          ? err.message
          : lang === 'lo'
            ? 'ເຂົ້າສູ່ລະບົບ Google ບໍ່ສຳເລັດ'
            : 'Google Sign-In failed',
      );
    }
  }, [lang]);

  const signInWithGoogleRedirect = useCallback(async () => {
    setAuthError(null);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(STAFF_SURFACE_KEY, '1');
      }
    } catch {
      // ignore storage errors
    }
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : lang === 'lo'
            ? 'ເຂົ້າສູ່ລະບົບ Google ບໍ່ສຳເລັດ'
            : 'Google Sign-In failed',
      );
    }
  }, [lang]);

  const logout = useCallback(async () => {
    await signOut(auth);
    setUserProfile(null);
    setLastActiveModule(null);
    setUnsavedModules({});
    setIsLauncherOpen(true);
    setAccessStatus('signed_out');
  }, []);

  // Settings & Branches & Users
  const saveBusinessSettings = useCallback(
    async (data: Partial<BusinessSettings>) => {
      if (!auth.currentUser) return;
      const merged = {
        businessName: data.businessName ?? settings.businessName,
        businessNameLo: data.businessNameLo ?? settings.businessNameLo,
        tagline: data.tagline ?? settings.tagline ?? '',
        baseCurrency: data.baseCurrency ?? settings.baseCurrency,
        exchangeRates: data.exchangeRates ?? settings.exchangeRates,
        taxRate: Number(data.taxRate ?? settings.taxRate),
        serviceChargeRate: Number(data.serviceChargeRate ?? settings.serviceChargeRate),
        receiptFooter: data.receiptFooter ?? settings.receiptFooter ?? '',
        printerConfig: data.printerConfig ?? settings.printerConfig,
        loyaltyConfig: resolveLoyaltyConfig(data.loyaltyConfig ?? settings.loyaltyConfig ?? DEFAULT_LOYALTY_CONFIG),
        posAutoHideSeconds: Math.max(
          0,
          Math.min(86400, Math.round(Number(data.posAutoHideSeconds ?? settings.posAutoHideSeconds ?? 0))),
        ),
        onlineHeroImageUrl: String(data.onlineHeroImageUrl ?? settings.onlineHeroImageUrl ?? '').trim().slice(0, 150000),
        managerPin: String(data.managerPin ?? settings.managerPin ?? '').replace(/\D/g, '').slice(0, 8),
        soundAlerts: data.soundAlerts ?? settings.soundAlerts ?? { onlineOrderEnabled: true, newOrderEnabled: true, readyOrderEnabled: true },
        voiceAssistantConfig: data.voiceAssistantConfig ??
          settings.voiceAssistantConfig ?? {
            assistantName: 'ເຄົາເຕີ້',
            voiceGender: 'female',
            voiceName: 'Kore',
            micDistance: 'medium',
            liveModeEnabled: true,
            autoSleepSeconds: 35,
          },
        updatedByUid: auth.currentUser.uid,
        updatedAt: serverTimestamp(),
      };
      try {
        const ref = doc(db, 'businessSettings', 'main');
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, stripUndefined(merged));
        } else {
          await setDoc(ref, { ...stripUndefined(merged), createdAt: serverTimestamp() });
        }
        await logAudit('all', 'UPDATE_SETTINGS', 'businessSettings', 'main', `Updated settings / PIN / sound / voice`);
        showToast(lang === 'lo' ? 'ບັນທຶກການຕັ້ງຄ່າສຳເລັດ' : 'Business settings saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'businessSettings/main');
      }
    },
    [lang, logAudit, settings, showToast],
  );

  const saveBranch = useCallback(
    async (branch: Branch) => {
      const code = String(branch.code || '').trim().slice(0, 32);
      const rawName = String(branch.name || '').trim().slice(0, 120);
      const rawNameLo = String(branch.nameLo || '').trim().slice(0, 120);
      const name = (rawName || translateLaoToEnglish(rawNameLo)).slice(0, 120);
      const nameLo = (rawNameLo || translateEnglishToLao(rawName)).slice(0, 120);
      if (!code || !name || !nameLo) {
        showToast(
          lang === 'lo' ? 'ກະລຸນາປ້ອນລະຫັດ ແລະ ຊື່ສາຂາໃຫ້ຄົບ' : 'Please provide branch code and names',
          'error',
        );
        throw new Error('Invalid branch fields');
      }

      try {
        const ref = doc(db, 'branches', branch.id);
        const snap = await getDoc(ref);
        const payload = stripUndefined({
          code,
          name,
          nameLo,
          address: String(branch.address || '').trim().slice(0, 250),
          phone: String(branch.phone || '').trim().slice(0, 40),
          openHours: String(branch.openHours || '').trim().slice(0, 80),
          isActive: Boolean(branch.isActive ?? true),
          updatedAt: serverTimestamp(),
        });
        const canManageAllBranches = isOwner || (can('settings', 'edit') && userProfile?.branchId === 'all');
        const canEditTargetBranch =
          canManageAllBranches || (can('settings', 'edit') && userProfile?.branchId === branch.id);

        if (snap.exists()) {
          if (!canEditTargetBranch) {
            showToast(
              lang === 'lo'
                ? 'ບັນຊີຂອງທ່ານບໍ່ມີສິດແກ້ໄຂຂໍ້ມູນສາຂານີ້'
                : 'You do not have permission to edit this branch',
              'error',
            );
            return;
          }
          const existingData = snap.data();
          if (!existingData?.createdAt) {
            await updateDoc(ref, { ...payload, createdAt: serverTimestamp() });
          } else {
            await updateDoc(ref, payload);
          }
        } else {
          if (!canManageAllBranches) {
            showToast(
              lang === 'lo'
                ? 'ສະເພາະເຈົ້າຂອງຮ້ານ ຫຼື ຜູ້ຈັດການທຸກສາຂາເທົ່ານັ້ນທີ່ສາມາດເພີ່ມສາຂາໃໝ່ໄດ້'
                : 'Only the owner or all-branch managers can create new branches',
              'error',
            );
            return;
          }
          await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
          // Auto-create a default Cash Drawer account for newly created branches so POS payments work right away
          const defaultAccId = sanitizeDocId(`acc_cash_${branch.id}`).slice(0, 64);
          const accRef = doc(db, 'accounts', defaultAccId);
          const accSnap = await getDoc(accRef);
          if (!accSnap.exists()) {
            await setDoc(accRef, {
              branchId: branch.id,
              name: `Cash Drawer (${code})`.slice(0, 100),
              nameLo: `ຕູ້ເງິນສົດ (${code})`.slice(0, 100),
              type: 'cash_drawer',
              currency: settings.baseCurrency,
              initialBalance: 0,
              balance: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await logAudit(branch.id, 'SAVE_BRANCH', 'branches', branch.id, `${name} (${code})`);
        showToast(lang === 'lo' ? 'ບັນທຶກຂໍ້ມູນສາຂາສຳເລັດ' : 'Branch saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `branches/${branch.id}`);
      }
    },
    [can, isOwner, lang, logAudit, settings.baseCurrency, showToast, userProfile?.branchId],
  );

  const saveStaffInvite = useCallback(
    async (invite: Omit<StaffInvite, 'createdByUid'>, previousInviteId?: string) => {
      if (!auth.currentUser) return;
      const cleanEmail = invite.email.trim().toLowerCase();
      const key = emailToInviteKey(cleanEmail);
      const fallbackSingleBranch =
        (userBranchId && userBranchId !== 'all' ? userBranchId : branches[0]?.id) || 'branch_vte';
      const isMultiBranchAdmin = isOwner || userBranchId === 'all';
      const effectiveBranch =
        invite.role === 'owner'
          ? 'all'
          : !isMultiBranchAdmin
            ? fallbackSingleBranch
            : !isOwner && invite.branchId === 'all'
              ? fallbackSingleBranch
              : invite.branchId || fallbackSingleBranch;
      const effectivePermissions =
        invite.role === 'owner' ? ROLE_DEFAULT_PERMISSIONS.owner : invite.permissions;
      try {
        const ref = doc(db, 'staffInvites', key);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          await updateDoc(ref, {
            displayName: invite.displayName,
            role: invite.role,
            branchId: effectiveBranch,
            isActive: invite.isActive,
            permissions: effectivePermissions,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            email: cleanEmail,
            displayName: invite.displayName,
            role: invite.role,
            branchId: effectiveBranch,
            isActive: invite.isActive,
            permissions: effectivePermissions,
            createdByUid: auth.currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (previousInviteId && previousInviteId !== key) {
          await deleteDoc(doc(db, 'staffInvites', previousInviteId));
        }
        await logAudit(effectiveBranch, 'SAVE_INVITE', 'staffInvites', key, `${cleanEmail} -> ${invite.role}`);
        showToast(lang === 'lo' ? 'ບັນທຶກສິດພະນັກງານສຳເລັດ' : 'Staff invitation saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `staffInvites/${key}`);
      }
    },
    [branches, isOwner, lang, logAudit, showToast, userBranchId],
  );

  const deleteStaffInvite = useCallback(
    async (inviteId: string) => {
      try {
        await deleteDoc(doc(db, 'staffInvites', inviteId));
        await logAudit('all', 'DELETE_INVITE', 'staffInvites', inviteId, `Deleted invitation ${inviteId}`);
        showToast(lang === 'lo' ? 'ລົບຄຳເຊີນພະນັກງານສຳເລັດ' : 'Staff invitation deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `staffInvites/${inviteId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const updateUserProfileAdmin = useCallback(
    async (uid: string, patch: Partial<UserProfile>) => {
      const safeNonOwnerBranch =
        patch.branchId === 'all' && !isOwner
          ? (userBranchId && userBranchId !== 'all' ? userBranchId : branches[0]?.id || 'branch_vte')
          : patch.branchId;
      const normalizedPatch: Partial<UserProfile> =
        patch.role === 'owner'
          ? {
              ...patch,
              branchId: 'all',
              permissions: ROLE_DEFAULT_PERMISSIONS.owner,
            }
          : safeNonOwnerBranch !== undefined
            ? { ...patch, branchId: safeNonOwnerBranch }
            : patch;
      try {
        await updateDoc(doc(db, 'users', uid), {
          ...stripUndefined(normalizedPatch),
          updatedAt: serverTimestamp(),
        });
        await logAudit(normalizedPatch.branchId || 'all', 'UPDATE_USER_ROLE', 'users', uid, JSON.stringify(normalizedPatch));
        showToast(lang === 'lo' ? 'ອັບເດດສິດຜູ້ໃຊ້ສຳເລັດ' : 'User permissions updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [branches, isOwner, lang, logAudit, showToast, userBranchId],
  );

  const deleteUserProfileAdmin = useCallback(
    async (uid: string) => {
      if (uid === auth.currentUser?.uid) {
        showToast(
          lang === 'lo' ? 'ບໍ່ສາມາດລົບບັນຊີທີ່ກຳລັງເຂົ້າໃຊ້ງານຢູ່ໄດ້' : 'Cannot delete your own active account',
          'error',
        );
        return;
      }
      const target = users.find((u) => u.uid === uid);
      if (target && target.email.trim().toLowerCase() === BOOTSTRAP_OWNER_EMAIL) {
        showToast(
          lang === 'lo' ? 'ບໍ່ສາມາດລົບບັນຊີເຈົ້າຂອງລະບົບຫຼັກໄດ້' : 'Cannot delete primary system owner',
          'error',
        );
        return;
      }
      try {
        await deleteDoc(doc(db, 'users', uid));
        await logAudit(target?.branchId || 'all', 'DELETE_USER', 'users', uid, target?.email || uid);
        showToast(lang === 'lo' ? 'ລົບບັນຊີຜູ້ໃຊ້ສຳເລັດ' : 'User account deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
      }
    },
    [lang, logAudit, showToast, users],
  );

  // Menu & Recipes
  const saveCategory = useCallback(
    async (cat: Category) => {
      try {
        const ref = doc(db, 'categories', cat.id);
        const snap = await getDoc(ref);
        const rawEn = String(cat.name || '').trim();
        const rawLo = String(cat.nameLo || '').trim();
        const payload = {
          name: rawEn || translateLaoToEnglish(rawLo),
          nameLo: rawLo || translateEnglishToLao(rawEn),
          sortOrder: Number(cat.sortOrder),
          isActive: cat.isActive,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        showToast(lang === 'lo' ? 'ບັນທຶກໝວດໝູ່ສຳເລັດ' : 'Category saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `categories/${cat.id}`);
      }
    },
    [lang, showToast],
  );

  const deleteCategory = useCallback(
    async (categoryId: string): Promise<boolean> => {
      if (!auth.currentUser) return false;
      const inUse = products.some((p) => !p.isArchived && p.categoryId === categoryId);
      if (inUse) {
        showToast(
          lang === 'lo' ? 'ບໍ່ສາມາດລົບໝວດໝູ່ທີ່ຍັງມີເມນູນຳໃຊ້ຢູ່' : 'Cannot delete a category that still has active menu items',
          'error',
        );
        return false;
      }
      try {
        await deleteDoc(doc(db, 'categories', categoryId));
        showToast(lang === 'lo' ? 'ລົບໝວດໝູ່ສຳເລັດ' : 'Category deleted', 'success');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
        return false;
      }
    },
    [lang, products, showToast],
  );

  const saveModifierGroup = useCallback(
    async (grp: ModifierGroup) => {
      try {
        const ref = doc(db, 'modifierGroups', grp.id);
        const snap = await getDoc(ref);
        const rawEn = String(grp.name || '').trim();
        const rawLo = String(grp.nameLo || '').trim();
        const normalizedOptions = (grp.options || []).map((opt) => {
          const oEn = String(opt.name || '').trim();
          const oLo = String(opt.nameLo || '').trim();
          return {
            ...opt,
            name: oEn || translateLaoToEnglish(oLo),
            nameLo: oLo || translateEnglishToLao(oEn),
          };
        });
        const payload = {
          name: rawEn || translateLaoToEnglish(rawLo),
          nameLo: rawLo || translateEnglishToLao(rawEn),
          required: grp.required,
          multiSelect: grp.multiSelect,
          options: normalizedOptions,
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        showToast(lang === 'lo' ? 'ບັນທຶກຕົວເລືອກເພີ່ມສຳເລັດ' : 'Modifier group saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `modifierGroups/${grp.id}`);
      }
    },
    [lang, showToast],
  );

  const deleteModifierGroup = useCallback(
    async (groupId: string) => {
      if (!auth.currentUser) return;
      try {
        const existingGrp = modifierGroups.find((g) => g.id === groupId);
        await deleteDoc(doc(db, 'modifierGroups', groupId));

        // Clean up references on products that still include this modifier group
        const affectedProducts = products.filter((p) => (p.modifierGroupIds || []).includes(groupId));
        for (const p of affectedProducts) {
          await updateDoc(doc(db, 'products', p.id), {
            modifierGroupIds: (p.modifierGroupIds || []).filter((id) => id !== groupId),
            updatedAt: serverTimestamp(),
          });
        }

        await logAudit(
          'all',
          'DELETE_MODIFIER_GROUP',
          'modifierGroups',
          groupId,
          `Deleted modifier group ${existingGrp?.name || groupId}`,
        );
        showToast(lang === 'lo' ? 'ລຶບຕົວເລືອກເພີ່ມສຳເລັດ' : 'Modifier group deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `modifierGroups/${groupId}`);
      }
    },
    [lang, logAudit, modifierGroups, products, showToast],
  );

  const saveProduct = useCallback(
    async (prod: Product) => {
      try {
        const ref = doc(db, 'products', prod.id);
        const snap = await getDoc(ref);
        const hasRecipe = recipes.some((r) => r.productId === prod.id);
        const autoDraft = !hasRecipe ? buildAutoRecipeDraft(prod, categories, ingredients) : null;
        const resolvedCost =
          !snap.exists() && autoDraft && autoDraft.totalCost > 0 && Number(prod.cost || 0) === 0
            ? autoDraft.totalCost
            : Number(prod.cost);

        const rawNameEn = String(prod.name || '').trim();
        const rawNameLo = String(prod.nameLo || '').trim();
        const sanitizedOverrides = stripNestedUndefined(prod.branchOverrides || {}) as Product['branchOverrides'];
        const payload = {
          ...stripUndefined({
            sku: prod.sku,
            name: rawNameEn || translateLaoToEnglish(rawNameLo, products),
            nameLo: rawNameLo || translateEnglishToLao(rawNameEn, products),
            description: prod.description || '',
            categoryId: prod.categoryId,
            station: prod.station,
            price: Number(prod.price),
            cost: resolvedCost,
            imageUrl: prod.imageUrl || '',
            modifierGroupIds: prod.modifierGroupIds || [],
            branchOverrides: sanitizedOverrides,
            showOnline: prod.showOnline,
            isActive: prod.isActive,
          }),
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });

        // Automatically create a standard recipe when adding a menu item that has no recipe yet
        if (!hasRecipe && autoDraft && autoDraft.items.length > 0) {
          try {
            autoRecipeAttemptedRef.current.add(prod.id);
            const recId = makeId('rec');
            await setDoc(doc(db, 'recipes', recId), {
              productId: prod.id,
              items: autoDraft.items,
              totalCost: Number(autoDraft.totalCost),
              note: autoDraft.note,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            if (resolvedCost !== Number(autoDraft.totalCost)) {
              await updateDoc(ref, {
                cost: Number(autoDraft.totalCost),
                updatedAt: serverTimestamp(),
              });
            }
          } catch (recErr) {
            console.warn('Auto recipe creation on product save skipped:', recErr);
          }
        }

        await logAudit('all', 'SAVE_PRODUCT', 'products', prod.id, `${prod.name} @ ${prod.price}`);
        showToast(
          !snap.exists() && autoDraft && autoDraft.items.length > 0
            ? lang === 'lo'
              ? 'ບັນທຶກເມນູ ແລະ ສ້າງສູດອັດຕະໂນມັດສຳເລັດ'
              : 'Menu item saved & recipe auto-created'
            : lang === 'lo'
              ? 'ບັນທຶກເມນູສຳເລັດ'
              : 'Menu item saved',
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `products/${prod.id}`);
      }
    },
    [categories, ingredients, lang, logAudit, recipes, showToast],
  );

  const archiveProduct = useCallback(
    async (productId: string, archived: boolean) => {
      try {
        await updateDoc(doc(db, 'products', productId), {
          isArchived: archived,
          archivedAtMs: archived ? Date.now() : 0,
          updatedAt: serverTimestamp(),
        });
        await logAudit('all', archived ? 'ARCHIVE_PRODUCT' : 'RESTORE_PRODUCT', 'products', productId, archived ? 'Moved to archive folder' : 'Restored from archive');
        showToast(
          archived
            ? lang === 'lo' ? 'ຍ້າຍເມນູໄປແຟ້ມປະຫວັດແລ້ວ' : 'Menu item moved to history folder'
            : lang === 'lo' ? 'ກູ້ຄືນເມນູສຳເລັດ' : 'Menu item restored',
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `products/${productId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deleteProductPermanent = useCallback(
    async (productId: string) => {
      try {
        await deleteDoc(doc(db, 'products', productId));
        await logAudit('all', 'DELETE_PRODUCT', 'products', productId, 'Permanently deleted product');
        showToast(lang === 'lo' ? 'ລຶບເມນູຖາວອນສຳເລັດ' : 'Menu item deleted permanently', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const bulkImportProducts = useCallback(
    async (items: Product[]): Promise<number> => {
      if (!auth.currentUser || items.length === 0) return 0;
      let count = 0;
      try {
        const existingMap = new Map(products.map((p) => [p.id, p]));
        const skuMap = new Map(products.map((p) => [p.sku.toLowerCase(), p]));

        for (let i = 0; i < items.length; i += 40) {
          const slice = items.slice(i, i + 40);
          const batch = writeBatch(db);
          for (const raw of slice) {
            const matched = existingMap.get(raw.id) || (raw.sku ? skuMap.get(raw.sku.toLowerCase()) : undefined);
            const targetId = matched?.id || raw.id || makeId('prd');
            const hasRecipe = recipes.some((r) => r.productId === targetId);
            const autoDraft =
              !hasRecipe ? buildAutoRecipeDraft({ ...raw, id: targetId }, categories, ingredients) : null;
            const resolvedCost =
              Number(raw.cost || 0) > 0
                ? Number(raw.cost)
                : autoDraft && autoDraft.totalCost > 0
                  ? autoDraft.totalCost
                  : Number(matched?.cost || 0);

            const payload = stripUndefined({
              sku: raw.sku || matched?.sku || `SKU-${targetId.slice(-4).toUpperCase()}`,
              name: raw.name || raw.nameLo,
              nameLo: raw.nameLo || raw.name,
              description: raw.description ?? matched?.description ?? '',
              categoryId: raw.categoryId,
              station: raw.station || 'kitchen',
              price: Math.max(0, Number(raw.price || 0)),
              cost: Math.max(0, resolvedCost),
              imageUrl: raw.imageUrl ?? matched?.imageUrl ?? '',
              modifierGroupIds: raw.modifierGroupIds ?? matched?.modifierGroupIds ?? [],
              branchOverrides: matched?.branchOverrides || {},
              showOnline: raw.showOnline !== false,
              isActive: raw.isActive !== false,
              updatedAt: serverTimestamp(),
            });

            if (matched) {
              batch.update(doc(db, 'products', targetId), payload);
            } else {
              batch.set(doc(db, 'products', targetId), { ...payload, createdAt: serverTimestamp() });
              if (autoDraft && autoDraft.items.length > 0) {
                autoRecipeAttemptedRef.current.add(targetId);
                batch.set(doc(db, 'recipes', makeId('rec')), {
                  productId: targetId,
                  items: autoDraft.items,
                  totalCost: Number(autoDraft.totalCost),
                  note: autoDraft.note,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              }
            }
            count++;
          }
          await batch.commit();
        }
        await logAudit('all', 'CSV_IMPORT_PRODUCTS', 'products', 'bulk', `Imported ${count} menu items from CSV`);
        showToast(
          lang === 'lo' ? `ນຳເຂົ້າເມນູຈາກ CSV ສຳເລັດ ${count} ລາຍການ` : `Imported ${count} menu items from CSV`,
          'success',
        );
        return count;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'products/bulkImport');
        return count;
      }
    },
    [categories, ingredients, lang, logAudit, products, recipes, showToast],
  );

  const saveRecipe = useCallback(
    async (rec: Recipe, options?: { silent?: boolean }) => {
      try {
        const ref = doc(db, 'recipes', rec.id);
        const snap = await getDoc(ref);
        const payload = {
          ...stripUndefined({
            productId: rec.productId,
            items: stripNestedUndefined(rec.items),
            sizeVariants: rec.sizeVariants ? stripNestedUndefined(rec.sizeVariants) : undefined,
            totalCost: Number(rec.totalCost),
            note: rec.note || '',
          }),
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });

        // Sync product's current cost reference (does not affect closed historical orders!)
        await updateDoc(doc(db, 'products', rec.productId), {
          cost: Number(rec.totalCost),
          updatedAt: serverTimestamp(),
        });
        await logAudit('all', 'SAVE_RECIPE', 'recipes', rec.id, `Product ${rec.productId} cost=${rec.totalCost}`);
        if (!options?.silent) {
          showToast(lang === 'lo' ? 'ບັນທຶກສູດອາຫານສຳເລັດ' : 'Recipe saved', 'success');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `recipes/${rec.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const savePromotion = useCallback(
    async (promo: Promotion) => {
      try {
        const ref = doc(db, 'promotions', promo.id);
        const snap = await getDoc(ref);
        const rawEn = String(promo.name || '').trim();
        const rawLo = String(promo.nameLo || '').trim();
        const payload = stripUndefined({
          code: promo.code.trim().toUpperCase().slice(0, 40),
          name: (rawEn || translateLaoToEnglish(rawLo)).slice(0, 120),
          nameLo: (rawLo || translateEnglishToLao(rawEn)).slice(0, 120),
          description: (promo.description || '').trim().slice(0, 300),
          discountType: promo.discountType,
          discountValue: Math.max(0, Number(promo.discountValue) || 0),
          minSpend: Math.max(0, Number(promo.minSpend) || 0),
          maxDiscount: promo.maxDiscount !== undefined ? Math.max(0, Number(promo.maxDiscount) || 0) : undefined,
          applicableScope: promo.applicableScope || 'all',
          startDate: promo.startDate || '',
          endDate: promo.endDate || '',
          isActive: Boolean(promo.isActive),
          updatedAt: serverTimestamp(),
        });
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        await logAudit('all', 'SAVE_PROMOTION', 'promotions', promo.id, `${promo.code} (${promo.discountType} ${promo.discountValue})`);
        showToast(lang === 'lo' ? 'ບັນທຶກໂປຣໂມຊັ້ນສຳເລັດ' : 'Promotion saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `promotions/${promo.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deletePromotion = useCallback(
    async (promoId: string) => {
      try {
        await deleteDoc(doc(db, 'promotions', promoId));
        await logAudit('all', 'DELETE_PROMOTION', 'promotions', promoId, `Deleted promotion ${promoId}`);
        showToast(lang === 'lo' ? 'ລົບໂປຣໂມຊັ້ນສຳເລັດ' : 'Promotion deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `promotions/${promoId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  // Inventory
  const linkSharedIngredientToRecipes = useCallback(
    async (ing: Ingredient, sourceCustomId?: string): Promise<number> => {
      if (!auth.currentUser || recipes.length === 0) return 0;
      const ingMap = new Map(ingredients.map((i) => [i.id, i]));
      ingMap.set(ing.id, ing);

      const updates: {
        recId: string;
        productId: string;
        items: RecipeItem[];
        sizeVariants?: Recipe['sizeVariants'];
        totalCost: number;
      }[] = [];

      const calcCost = (rows: RecipeItem[]) =>
        Math.round(
          rows.reduce((sum, item) => {
            const matched = ingMap.get(item.ingredientId) || findMatchingActiveIngredient(item, Array.from(ingMap.values()));
            const unitCost = matched?.wacCostPerBaseUnit ?? item.estimatedUnitCost ?? 0;
            return sum + item.qtyBase * unitCost;
          }, 0) * 100,
        ) / 100;

      for (const rec of recipes) {
        const regRes = mergeRecipeItemsWithSharedIngredient(rec.items || [], ing, sourceCustomId);
        const smallRes = rec.sizeVariants?.small
          ? mergeRecipeItemsWithSharedIngredient(rec.sizeVariants.small, ing, sourceCustomId)
          : null;
        const largeRes = rec.sizeVariants?.large
          ? mergeRecipeItemsWithSharedIngredient(rec.sizeVariants.large, ing, sourceCustomId)
          : null;

        if (regRes.changed || smallRes?.changed || largeRes?.changed) {
          const nextVariants: Recipe['sizeVariants'] | undefined =
            smallRes || largeRes
              ? {
                  ...(smallRes ? { small: smallRes.nextItems } : {}),
                  ...(largeRes ? { large: largeRes.nextItems } : {}),
                }
              : rec.sizeVariants;
          updates.push({
            recId: rec.id,
            productId: rec.productId,
            items: regRes.nextItems,
            sizeVariants: nextVariants,
            totalCost: calcCost(regRes.nextItems),
          });
        }
      }

      if (updates.length === 0) return 0;

      try {
        for (let i = 0; i < updates.length; i += 100) {
          const slice = updates.slice(i, i + 100);
          const batch = writeBatch(db);
          for (const upd of slice) {
            batch.update(
              doc(db, 'recipes', upd.recId),
              stripUndefined({
                items: stripNestedUndefined(upd.items),
                sizeVariants: upd.sizeVariants ? stripNestedUndefined(upd.sizeVariants) : undefined,
                totalCost: upd.totalCost,
                updatedAt: serverTimestamp(),
              }),
            );
            batch.update(doc(db, 'products', upd.productId), {
              cost: upd.totalCost,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }
        return updates.length;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `recipes/link_${ing.id}`);
        return 0;
      }
    },
    [ingredients, recipes],
  );

  const consolidateAllSharedIngredients = useCallback(
    async (targetBranchId?: string): Promise<{ merged: number; created: number; recipesLinked: number }> => {
      if (!auth.currentUser) return { merged: 0, created: 0, recipesLinked: 0 };
      const branchKey = targetBranchId || (selectedBranchId === 'all' ? branches[0]?.id || 'branch_vte' : selectedBranchId);
      const alerts = computeConsolidatedToBuyAlerts({
        ingredients,
        recipes,
        products,
        selectedBranchId,
        branches,
      });

      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
      const activeIngsCopy: Ingredient[] = ingredients.filter((i) => !i.isArchived).map((i) => ({ ...i, branchStocks: { ...(i.branchStocks || {}) }, batches: [...(i.batches || [])] }));
      const dupRemap = new Map<string, Ingredient>();
      let mergedCount = 0;
      let createdCount = 0;

      // 1. Merge existing duplicate active ingredients into one primary doc
      for (const grp of alerts.duplicateGroups) {
        const primary = activeIngsCopy.find((x) => x.id === grp.primary.id);
        if (!primary) continue;
        let nextMin = primary.minStock || 0;
        for (const dup of grp.duplicates) {
          for (const [bId, qty] of Object.entries(dup.branchStocks || {})) {
            primary.branchStocks[bId] = Math.round(((primary.branchStocks[bId] || 0) + (Number(qty) || 0)) * 100) / 100;
          }
          nextMin = Math.max(nextMin, Number(dup.minStock) || 0);
          if (dup.batches?.length) primary.batches.push(...dup.batches);
          dupRemap.set(dup.id, primary);
          mergedCount++;
          ops.push((b) =>
            b.update(doc(db, 'ingredients', dup.id), {
              isArchived: true,
              archivedAtMs: Date.now(),
              updatedAt: serverTimestamp(),
            }),
          );
        }
        primary.minStock = nextMin;
        const totalStock = Object.values(primary.branchStocks).reduce((s, n) => s + (Number(n) || 0), 0);
        const kStatus: Ingredient['kitchenStatus'] =
          totalStock <= 0 ? 'out' : nextMin > 0 && totalStock <= nextMin ? 'low' : 'ok';
        primary.kitchenStatus = kStatus;
        ops.push((b) =>
          b.update(doc(db, 'ingredients', primary.id), {
            branchStocks: primary.branchStocks,
            minStock: primary.minStock,
            batches: primary.batches,
            kitchenStatus: kStatus,
            updatedAt: serverTimestamp(),
          }),
        );
      }

      // Remove archived duplicates from working array
      const dupIds = new Set(dupRemap.keys());
      const workingIngs = activeIngsCopy.filter((i) => !dupIds.has(i.id));

      // 2. Create single shared Ingredient docs for each consolidated unlinked recipe ingredient
      const newlyCreatedPairs: Array<{ ing: Ingredient; sourceKey: string }> = [];
      for (const unlinked of alerts.unlinkedRecipeIngredients) {
        const already = findMatchingActiveIngredient(unlinked.sampleItem, workingIngs);
        if (already) {
          newlyCreatedPairs.push({ ing: already, sourceKey: unlinked.sampleItem.ingredientId });
          continue;
        }
        const newId = makeId('ing');
        const minBase = unlinked.baseUnit === 'piece' ? 20 : 500;
        const newIng: Ingredient = {
          id: newId,
          sku: `ING-${newId.slice(-5).toUpperCase()}`,
          name: unlinked.displayNameEn,
          nameLo: unlinked.displayNameLo,
          category: unlinked.baseUnit === 'piece' ? 'Kitchen' : 'General',
          baseUnit: unlinked.baseUnit,
          purchaseUnit: unlinked.baseUnit === 'ml' ? 'L' : unlinked.baseUnit === 'g' ? 'kg' : 'piece',
          conversionFactor: unlinked.baseUnit === 'piece' ? 1 : 1000,
          minStock: minBase,
          wacCostPerBaseUnit: unlinked.sampleItem.estimatedUnitCost || 0,
          branchStocks: { [branchKey]: 0 },
          batches: [],
          kitchenStatus: 'out',
        };
        workingIngs.push(newIng);
        newlyCreatedPairs.push({ ing: newIng, sourceKey: unlinked.sampleItem.ingredientId });
        createdCount++;
        ops.push((b) =>
          b.set(
            doc(db, 'ingredients', newId),
            stripUndefined({
              sku: newIng.sku,
              name: newIng.name,
              nameLo: newIng.nameLo,
              category: newIng.category,
              baseUnit: newIng.baseUnit,
              purchaseUnit: newIng.purchaseUnit,
              conversionFactor: newIng.conversionFactor,
              minStock: newIng.minStock,
              wacCostPerBaseUnit: newIng.wacCostPerBaseUnit,
              branchStocks: newIng.branchStocks,
              batches: [],
              kitchenStatus: 'out',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          ),
        );
      }

      // 3. Re-link all recipes cleanly to the canonical single Ingredient IDs
      const workingMap = new Map(workingIngs.map((i) => [i.id, i]));
      const calcCost = (rows: RecipeItem[]) =>
        Math.round(
          rows.reduce((sum, item) => {
            const matched = workingMap.get(item.ingredientId) || findMatchingActiveIngredient(item, workingIngs);
            const unitCost = matched?.wacCostPerBaseUnit ?? item.estimatedUnitCost ?? 0;
            return sum + item.qtyBase * unitCost;
          }, 0) * 100,
        ) / 100;

      let recipesLinked = 0;
      const linkTargets = [
        ...workingIngs.map((ing) => ({ ing, sourceKey: undefined as string | undefined })),
        ...newlyCreatedPairs,
      ];

      for (const rec of recipes) {
        let nextItems = [...(rec.items || [])];
        let nextSmall = rec.sizeVariants?.small ? [...rec.sizeVariants.small] : undefined;
        let nextLarge = rec.sizeVariants?.large ? [...rec.sizeVariants.large] : undefined;
        let recChanged = false;

        // Remap archived duplicate IDs first
        const remapList = (list: RecipeItem[]) => {
          let listChanged = false;
          const mapped = list.map((it) => {
            const target = dupRemap.get(it.ingredientId);
            if (!target) return it;
            listChanged = true;
            return {
              ...it,
              ingredientId: target.id,
              ingredientName: target.name || target.nameLo,
              isCustom: false,
              estimatedUnitCost: undefined,
            };
          });
          if (!listChanged) return { list, changed: false };
          const deduped: RecipeItem[] = [];
          for (const row of mapped) {
            const existing = deduped.find((d) => d.ingredientId === row.ingredientId);
            if (existing) existing.qtyBase = Math.round((existing.qtyBase + row.qtyBase) * 100) / 100;
            else deduped.push({ ...row });
          }
          return { list: deduped, changed: true };
        };

        const r1 = remapList(nextItems);
        if (r1.changed) { nextItems = r1.list; recChanged = true; }
        if (nextSmall) {
          const rs = remapList(nextSmall);
          if (rs.changed) { nextSmall = rs.list; recChanged = true; }
        }
        if (nextLarge) {
          const rl = remapList(nextLarge);
          if (rl.changed) { nextLarge = rl.list; recChanged = true; }
        }

        // Link unlinked/matching items
        for (const t of linkTargets) {
          const m1 = mergeRecipeItemsWithSharedIngredient(nextItems, t.ing, t.sourceKey);
          if (m1.changed) { nextItems = m1.nextItems; recChanged = true; }
          if (nextSmall) {
            const ms = mergeRecipeItemsWithSharedIngredient(nextSmall, t.ing, t.sourceKey);
            if (ms.changed) { nextSmall = ms.nextItems; recChanged = true; }
          }
          if (nextLarge) {
            const ml = mergeRecipeItemsWithSharedIngredient(nextLarge, t.ing, t.sourceKey);
            if (ml.changed) { nextLarge = ml.nextItems; recChanged = true; }
          }
        }

        if (recChanged) {
          recipesLinked++;
          const totalCost = calcCost(nextItems);
          const nextVariants: Recipe['sizeVariants'] | undefined =
            nextSmall || nextLarge
              ? {
                  ...(nextSmall ? { small: nextSmall } : {}),
                  ...(nextLarge ? { large: nextLarge } : {}),
                }
              : rec.sizeVariants;
          ops.push((b) =>
            b.update(
              doc(db, 'recipes', rec.id),
              stripUndefined({
                items: stripNestedUndefined(nextItems),
                sizeVariants: nextVariants ? stripNestedUndefined(nextVariants) : undefined,
                totalCost,
                updatedAt: serverTimestamp(),
              }),
            ),
          );
          ops.push((b) =>
            b.update(doc(db, 'products', rec.productId), {
              cost: totalCost,
              updatedAt: serverTimestamp(),
            }),
          );
        }
      }

      if (ops.length === 0) {
        showToast(lang === 'lo' ? 'ວັດຖຸດິບທຸກລາຍການຖືກຮວມເປັນອັນດຽວກັນແລ້ວ' : 'All shared ingredients are already unified', 'info');
        return { merged: 0, created: 0, recipesLinked: 0 };
      }

      try {
        for (let i = 0; i < ops.length; i += 200) {
          const slice = ops.slice(i, i + 200);
          const batch = writeBatch(db);
          for (const fn of slice) fn(batch);
          await batch.commit();
        }
        showToast(
          lang === 'lo'
            ? `ຮວມວັດຖຸດິບສຳເລັດ: ຮວມລາຍການຊ້ຳ ${mergedCount}, ເພີ່ມເຂົ້າສາງ ${createdCount}, ເຊື່ອມສູດ ${recipesLinked} ເມນູ`
            : `Unified ingredients: ${mergedCount} merged, ${createdCount} added to stock, ${recipesLinked} recipes linked`,
          'success',
        );
        return { merged: mergedCount, created: createdCount, recipesLinked };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'ingredients/consolidate');
        return { merged: 0, created: 0, recipesLinked: 0 };
      }
    },
    [branches, ingredients, lang, products, recipes, selectedBranchId, showToast],
  );

  const saveIngredient = useCallback(
    async (ing: Ingredient, options?: { sourceCustomId?: string; silent?: boolean }) => {
      try {
        const ref = doc(db, 'ingredients', ing.id);
        const snap = await getDoc(ref);
        const rawEn = String(ing.name || '').trim();
        const rawLo = String(ing.nameLo || '').trim();
        const resolvedEn = rawEn || translateLaoToEnglish(rawLo, ingredients);
        const resolvedLo = rawLo || translateEnglishToLao(rawEn, ingredients);
        const totalStock = Object.values(ing.branchStocks || {}).reduce((s, n) => s + (Number(n) || 0), 0);
        const minThreshold = Number(ing.minStock) || 0;
        const autoStatus: Ingredient['kitchenStatus'] =
          ing.kitchenStatus ||
          (totalStock <= 0 ? 'out' : minThreshold > 0 && totalStock <= minThreshold ? 'low' : 'ok');

        const payload = stripUndefined({
          sku: ing.sku,
          name: resolvedEn,
          nameLo: resolvedLo,
          category: ing.category || 'General',
          baseUnit: ing.baseUnit,
          purchaseUnit: ing.purchaseUnit,
          conversionFactor: Number(ing.conversionFactor),
          minStock: minThreshold,
          wacCostPerBaseUnit: Number(ing.wacCostPerBaseUnit),
          branchStocks: ing.branchStocks,
          batches: ing.batches,
          kitchenStatus: autoStatus,
          updatedAt: serverTimestamp(),
        });
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });

        const normalizedIng: Ingredient = {
          ...ing,
          name: resolvedEn,
          nameLo: resolvedLo,
          kitchenStatus: autoStatus,
        };
        const linkedCount = await linkSharedIngredientToRecipes(normalizedIng, options?.sourceCustomId);

        if (!options?.silent) {
          showToast(
            linkedCount > 0
              ? lang === 'lo'
                ? `ບັນທຶກວັດຖຸດິບ ແລະ ເຊື່ອມຕໍ່ສູດຮ່ວມກັນ ${linkedCount} ເມນູສຳເລັດ`
                : `Ingredient saved & linked to ${linkedCount} shared recipe(s)`
              : lang === 'lo'
                ? 'ບັນທຶກວັດຖຸດິບສຳເລັດ'
                : 'Ingredient saved',
            'success',
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `ingredients/${ing.id}`);
      }
    },
    [ingredients, lang, linkSharedIngredientToRecipes, showToast],
  );

  const archiveIngredient = useCallback(
    async (ingredientId: string, archived: boolean) => {
      try {
        await updateDoc(doc(db, 'ingredients', ingredientId), {
          isArchived: archived,
          archivedAtMs: archived ? Date.now() : 0,
          updatedAt: serverTimestamp(),
        });
        await logAudit('all', archived ? 'ARCHIVE_INGREDIENT' : 'RESTORE_INGREDIENT', 'ingredients', ingredientId, archived ? 'Moved to archive folder' : 'Restored from archive');
        showToast(
          archived
            ? lang === 'lo' ? 'ຍ້າຍວັດຖຸດິບໄປແຟ້ມປະຫວັດແລ້ວ' : 'Ingredient moved to history folder'
            : lang === 'lo' ? 'ກູ້ຄືນວັດຖຸດິບສຳເລັດ' : 'Ingredient restored',
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `ingredients/${ingredientId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deleteIngredientPermanent = useCallback(
    async (ingredientId: string) => {
      try {
        await deleteDoc(doc(db, 'ingredients', ingredientId));
        await logAudit('all', 'DELETE_INGREDIENT', 'ingredients', ingredientId, 'Permanently deleted ingredient');
        showToast(lang === 'lo' ? 'ລຶບວັດຖຸດິບຖາວອນສຳເລັດ' : 'Ingredient deleted permanently', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `ingredients/${ingredientId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const bulkImportIngredients = useCallback(
    async (items: Ingredient[]): Promise<number> => {
      if (!auth.currentUser || items.length === 0) return 0;
      let count = 0;
      try {
        const existingMap = new Map(ingredients.map((ing) => [ing.id, ing]));
        const skuMap = new Map(ingredients.map((ing) => [ing.sku.toLowerCase(), ing]));

        for (let i = 0; i < items.length; i += 40) {
          const slice = items.slice(i, i + 40);
          const batch = writeBatch(db);
          for (const raw of slice) {
            const matched = existingMap.get(raw.id) || (raw.sku ? skuMap.get(raw.sku.toLowerCase()) : undefined);
            const targetId = matched?.id || raw.id || makeId('ing');
            const mergedBranchStocks = {
              ...(matched?.branchStocks || {}),
              ...(raw.branchStocks || {}),
            };
            const payload = stripUndefined({
              sku: raw.sku || matched?.sku || `ING-${targetId.slice(-4).toUpperCase()}`,
              name: raw.name || raw.nameLo,
              nameLo: raw.nameLo || raw.name,
              category: raw.category || matched?.category || 'General',
              baseUnit: raw.baseUnit,
              purchaseUnit: raw.purchaseUnit,
              conversionFactor: Math.max(1, Number(raw.conversionFactor || 1)),
              minStock: Math.max(0, Number(raw.minStock || 0)),
              wacCostPerBaseUnit: Math.max(0, Number(raw.wacCostPerBaseUnit || 0)),
              branchStocks: mergedBranchStocks,
              batches: matched?.batches || raw.batches || [],
              kitchenStatus: raw.kitchenStatus || matched?.kitchenStatus || 'ok',
              updatedAt: serverTimestamp(),
            });
            if (matched) {
              batch.update(doc(db, 'ingredients', targetId), payload);
            } else {
              batch.set(doc(db, 'ingredients', targetId), { ...payload, createdAt: serverTimestamp() });
            }
            count++;
          }
          await batch.commit();
        }
        await logAudit('all', 'CSV_IMPORT_INGREDIENTS', 'ingredients', 'bulk', `Imported ${count} ingredients from CSV`);
        showToast(
          lang === 'lo' ? `ນຳເຂົ້າວັດຖຸດິບຈາກ CSV ສຳເລັດ ${count} ລາຍການ` : `Imported ${count} ingredients from CSV`,
          'success',
        );
        return count;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'ingredients/bulkImport');
        return count;
      }
    },
    [ingredients, lang, logAudit, showToast],
  );

  const setIngredientKitchenStatus = useCallback(
    async (ingredientId: string, status: 'ok' | 'low' | 'out') => {
      if (!auth.currentUser) return;
      try {
        await updateDoc(doc(db, 'ingredients', ingredientId), {
          kitchenStatus: status,
          updatedAt: serverTimestamp(),
        });
        const label =
          status === 'ok'
            ? lang === 'lo'
              ? 'ພ້ອມໃຊ້'
              : 'Ready'
            : status === 'low'
              ? lang === 'lo'
                ? 'ໃກ້ໝົດ'
                : 'Low Stock'
              : lang === 'lo'
                ? 'ໝົດແລ້ວ (ລາຍການຊື້)'
                : 'Out of Stock';
        showToast(lang === 'lo' ? `ອັບເດດສະຖານະຄົວ: ${label}` : `Kitchen status: ${label}`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `ingredients/${ingredientId}`);
      }
    },
    [lang, showToast],
  );

  const markIngredientsRestocked = useCallback(
    async (ingredientIds: string[]) => {
      if (!auth.currentUser || ingredientIds.length === 0) return;
      try {
        const batch = writeBatch(db);
        for (const id of ingredientIds) {
          batch.update(doc(db, 'ingredients', id), {
            kitchenStatus: 'ok',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'ingredients/restock');
      }
    },
    [],
  );

  const recordStockMovement = useCallback(
    async (params: {
      branchId: string;
      ingredientId: string;
      type: StockMovementType;
      qtyBase: number;
      unitCost?: number;
      expiryDate?: string;
      note?: string;
      referenceId?: string;
    }) => {
      if (!auth.currentUser) return;
      const ing = ingredients.find((i) => i.id === params.ingredientId);
      if (!ing) return;

      const currentStock = ing.branchStocks[params.branchId] || 0;
      const isInflow = params.type === 'receive' || params.type === 'transfer_in';
      const isAdjustment = params.type === 'count_adjust';

      let nextStock = currentStock;
      let signedQty = params.qtyBase;
      let nextWac = ing.wacCostPerBaseUnit;
      let nextBatches = [...(ing.batches || [])];
      const costToUse = params.unitCost ?? ing.wacCostPerBaseUnit;

      if (isInflow) {
        const added = Math.abs(params.qtyBase);
        nextStock = currentStock + added;
        signedQty = added;
        if (params.type === 'receive') {
          nextWac = computeWeightedAverageCost(currentStock, ing.wacCostPerBaseUnit, added, costToUse);
        }
        if (params.expiryDate) {
          nextBatches.push({
            id: makeId('bat'),
            qtyBase: added,
            unitCost: costToUse,
            expiryDate: params.expiryDate,
            receivedAt: new Date().toISOString().slice(0, 10),
          });
        }
      } else if (isAdjustment) {
        // qtyBase represents the target counted qty when count_adjust, or delta
        signedQty = params.qtyBase - currentStock;
        nextStock = Math.max(0, params.qtyBase);
        if (signedQty < 0) {
          nextBatches = deductBatchesFEFO(nextBatches, Math.abs(signedQty));
        }
      } else {
        // Outflow: issue, transfer_out, spoilage, sale_deduct
        const outQty = Math.abs(params.qtyBase);
        nextStock = Math.max(0, currentStock - outQty);
        signedQty = -outQty;
        nextBatches = deductBatchesFEFO(nextBatches, outQty);
      }

      try {
        const minThreshold = Number(ing.minStock) || 0;
        const nextKitchenStatus: Ingredient['kitchenStatus'] =
          nextStock <= 0 ? 'out' : minThreshold > 0 && nextStock <= minThreshold ? 'low' : 'ok';
        const batch = writeBatch(db);
        batch.update(doc(db, 'ingredients', ing.id), {
          branchStocks: { ...ing.branchStocks, [params.branchId]: nextStock },
          wacCostPerBaseUnit: nextWac,
          batches: nextBatches,
          kitchenStatus: nextKitchenStatus,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stockMovements', makeId('mov')), {
          branchId: params.branchId,
          ingredientId: ing.id,
          ingredientName: ing.nameLo || ing.name,
          type: params.type,
          qtyBase: signedQty,
          unitCost: costToUse,
          referenceId: params.referenceId || '',
          note: params.note || '',
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        if (params.type === 'count_adjust' || params.type === 'spoilage') {
          await logAudit(params.branchId, `STOCK_${params.type.toUpperCase()}`, 'ingredients', ing.id, `Delta ${signedQty} ${ing.baseUnit} (${params.note || ''})`);
        }
        if (signedQty < 0 && (nextStock <= 0 || (minThreshold > 0 && nextStock <= minThreshold))) {
          showToast(
            lang === 'lo'
              ? `⚠️ ແຈ້ງເຕືອນຂັ້ນຕ່ຳ: ${ing.nameLo || ing.name} ${nextStock <= 0 ? 'ໝົດແລ້ວ' : 'ຮອດຂັ້ນຕ່ຳ'} (ເຫຼືອ ${nextStock.toLocaleString()} / ຂັ້ນຕ່ຳ ${minThreshold.toLocaleString()} ${ing.baseUnit})`
              : `⚠️ Min Stock Alert: ${ing.name} ${nextStock <= 0 ? 'OUT OF STOCK' : 'at minimum'} (${nextStock.toLocaleString()} / min ${minThreshold.toLocaleString()} ${ing.baseUnit})`,
            'info',
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `ingredients/${ing.id}`);
      }
    },
    [ingredients, lang, logAudit, showToast],
  );

  const transferBranchStock = useCallback(
    async (params: { fromBranchId: string; toBranchId: string; ingredientId: string; qtyBase: number; note?: string }) => {
      if (!auth.currentUser || params.fromBranchId === params.toBranchId) return;
      const ing = ingredients.find((i) => i.id === params.ingredientId);
      if (!ing) return;

      const fromStock = ing.branchStocks[params.fromBranchId] || 0;
      const toStock = ing.branchStocks[params.toBranchId] || 0;
      const qty = Math.min(fromStock, Math.max(0, params.qtyBase));
      if (qty <= 0) return;
      const nextFrom = fromStock - qty;
      const minThreshold = Number(ing.minStock) || 0;
      const nextKitchenStatus: Ingredient['kitchenStatus'] =
        nextFrom <= 0 ? 'out' : minThreshold > 0 && nextFrom <= minThreshold ? 'low' : ing.kitchenStatus || 'ok';

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'ingredients', ing.id), {
          branchStocks: {
            ...ing.branchStocks,
            [params.fromBranchId]: nextFrom,
            [params.toBranchId]: toStock + qty,
          },
          kitchenStatus: nextKitchenStatus,
          updatedAt: serverTimestamp(),
        });
        const refId = makeId('trf');
        batch.set(doc(db, 'stockMovements', makeId('mov')), {
          branchId: params.fromBranchId,
          ingredientId: ing.id,
          ingredientName: ing.nameLo || ing.name,
          type: 'transfer_out',
          qtyBase: -qty,
          unitCost: ing.wacCostPerBaseUnit,
          referenceId: refId,
          note: `Transfer to ${params.toBranchId}: ${params.note || ''}`,
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stockMovements', makeId('mov')), {
          branchId: params.toBranchId,
          ingredientId: ing.id,
          ingredientName: ing.nameLo || ing.name,
          type: 'transfer_in',
          qtyBase: qty,
          unitCost: ing.wacCostPerBaseUnit,
          referenceId: refId,
          note: `Transfer from ${params.fromBranchId}: ${params.note || ''}`,
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        await logAudit(params.fromBranchId, 'STOCK_TRANSFER', 'ingredients', ing.id, `${qty} ${ing.baseUnit} -> ${params.toBranchId}`);
        showToast(lang === 'lo' ? 'ໂອນສາງສຳເລັດ' : 'Stock transferred', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `ingredients/${ing.id}`);
      }
    },
    [ingredients, lang, logAudit, showToast],
  );

  // Purchasing
  const saveSupplier = useCallback(
    async (sup: Supplier) => {
      try {
        const ref = doc(db, 'suppliers', sup.id);
        const snap = await getDoc(ref);
        const payload = stripUndefined({
          name: sup.name,
          phone: sup.phone || '',
          email: sup.email || '',
          address: sup.address || '',
          balanceDue: Number(sup.balanceDue),
          isActive: sup.isActive,
          updatedAt: serverTimestamp(),
        });
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        showToast(lang === 'lo' ? 'ບັນທຶກຜູ້ສະໜອງສຳເລັດ' : 'Supplier saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `suppliers/${sup.id}`);
      }
    },
    [lang, showToast],
  );

  const archiveSupplier = useCallback(
    async (supplierId: string, archived: boolean) => {
      try {
        await updateDoc(doc(db, 'suppliers', supplierId), {
          isArchived: archived,
          archivedAtMs: archived ? Date.now() : 0,
          updatedAt: serverTimestamp(),
        });
        await logAudit('all', archived ? 'ARCHIVE_SUPPLIER' : 'RESTORE_SUPPLIER', 'suppliers', supplierId, archived ? 'Moved to archive folder' : 'Restored from archive');
        showToast(
          archived
            ? lang === 'lo' ? 'ຍ້າຍຜູ້ສະໜອງໄປແຟ້ມປະຫວັດແລ້ວ' : 'Supplier moved to history folder'
            : lang === 'lo' ? 'ກູ້ຄືນຜູ້ສະໜອງສຳເລັດ' : 'Supplier restored',
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `suppliers/${supplierId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deleteSupplierPermanent = useCallback(
    async (supplierId: string) => {
      try {
        await deleteDoc(doc(db, 'suppliers', supplierId));
        await logAudit('all', 'DELETE_SUPPLIER', 'suppliers', supplierId, 'Permanently deleted supplier');
        showToast(lang === 'lo' ? 'ລຶບຜູ້ສະໜອງຖາວອນສຳເລັດ' : 'Supplier deleted permanently', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `suppliers/${supplierId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const createPurchaseOrder = useCallback(
    async (po: Omit<PurchaseOrder, 'id' | 'createdByUid' | 'createdAtMs'>) => {
      if (!auth.currentUser) return '';
      const id = makeId('po');
      try {
        await setDoc(doc(db, 'purchaseOrders', id), {
          poNumber: po.poNumber,
          branchId: po.branchId,
          supplierId: po.supplierId,
          supplierName: po.supplierName,
          items: po.items,
          totalAmount: Number(po.totalAmount),
          receivedAmount: 0,
          paidAmount: 0,
          status: po.status,
          note: po.note || '',
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(lang === 'lo' ? 'ສ້າງໃບສັ່ງຊື້ (PO) ສຳເລັດ' : 'Purchase Order created', 'success');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `purchaseOrders/${id}`);
      }
    },
    [lang, showToast],
  );

  const updatePurchaseOrder = useCallback(
    async (po: PurchaseOrder) => {
      if (!auth.currentUser) return;
      try {
        await updateDoc(doc(db, 'purchaseOrders', po.id), {
          poNumber: po.poNumber,
          supplierId: po.supplierId,
          supplierName: po.supplierName,
          items: po.items,
          totalAmount: Number(po.totalAmount),
          status: po.status,
          note: po.note || '',
          updatedAt: serverTimestamp(),
        });
        await logAudit(po.branchId, 'UPDATE_PO', 'purchaseOrders', po.id, `Updated ${po.poNumber} (${po.totalAmount})`);
        showToast(lang === 'lo' ? 'ດັດແກ້ໃບສັ່ງຊື້ (PO) ສຳເລັດ' : 'Purchase Order updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `purchaseOrders/${po.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const archivePurchaseOrder = useCallback(
    async (poId: string, archived: boolean) => {
      try {
        await updateDoc(doc(db, 'purchaseOrders', poId), {
          isArchived: archived,
          archivedAtMs: archived ? Date.now() : 0,
          updatedAt: serverTimestamp(),
        });
        await logAudit('all', archived ? 'ARCHIVE_PO' : 'RESTORE_PO', 'purchaseOrders', poId, archived ? 'Moved PO to archive folder' : 'Restored PO from archive');
        showToast(
          archived
            ? lang === 'lo' ? 'ຍ້າຍໃບສັ່ງຊື້ໄປແຟ້ມປະຫວັດແລ້ວ' : 'Purchase order moved to history folder'
            : lang === 'lo' ? 'ກູ້ຄືນໃບສັ່ງຊື້ສຳເລັດ' : 'Purchase order restored',
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `purchaseOrders/${poId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deletePurchaseOrderPermanent = useCallback(
    async (poId: string) => {
      try {
        await deleteDoc(doc(db, 'purchaseOrders', poId));
        await logAudit('all', 'DELETE_PO', 'purchaseOrders', poId, 'Permanently deleted PO');
        showToast(lang === 'lo' ? 'ລຶບໃບສັ່ງຊື້ຖາວອນສຳເລັດ' : 'Purchase order deleted permanently', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `purchaseOrders/${poId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const receivePurchaseOrder = useCallback(
    async (params: {
      poId: string;
      receivedItems: { ingredientId: string; qtyReceived: number; unitPrice: number; expiryDate?: string }[];
      note?: string;
    }) => {
      if (!auth.currentUser) return;
      const po = purchaseOrders.find((p) => p.id === params.poId);
      if (!po) return;

      let receiptValue = 0;
      const updatedPoItems = po.items.map((item) => {
        const rec = params.receivedItems.find((r) => r.ingredientId === item.ingredientId);
        if (!rec || rec.qtyReceived <= 0) return item;
        receiptValue += rec.qtyReceived * rec.unitPrice;
        return {
          ...item,
          receivedQty: item.receivedQty + rec.qtyReceived,
        };
      });

      if (receiptValue <= 0) return;

      const allReceived = updatedPoItems.every((i) => i.receivedQty >= i.orderedQty);
      const nextStatus: PurchaseOrder['status'] = allReceived ? 'received' : 'partial_received';
      const nextReceivedAmount = po.receivedAmount + receiptValue;
      const grId = makeId('gr');

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'purchaseOrders', po.id), {
          items: updatedPoItems,
          receivedAmount: nextReceivedAmount,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });

        batch.set(doc(db, 'goodsReceipts', grId), {
          grNumber: `GR-${Date.now().toString().slice(-6)}`,
          poId: po.id,
          branchId: po.branchId,
          items: params.receivedItems.filter((r) => r.qtyReceived > 0),
          totalValue: receiptValue,
          note: params.note || '',
          receivedByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });

        // Increase supplier payable balance ONLY by actually received goods value!
        const sup = suppliers.find((s) => s.id === po.supplierId);
        if (sup) {
          batch.update(doc(db, 'suppliers', sup.id), {
            balanceDue: (sup.balanceDue || 0) + receiptValue,
            updatedAt: serverTimestamp(),
          });
        }

        // Increase ingredient stock ONLY by actually received quantity * conversionFactor
        for (const rec of params.receivedItems) {
          if (rec.qtyReceived <= 0) continue;
          const ing = ingredients.find((i) => i.id === rec.ingredientId);
          if (!ing) continue;
          const addedBase = rec.qtyReceived * ing.conversionFactor;
          const unitCostPerBase = rec.unitPrice / ing.conversionFactor;
          const prevQty = ing.branchStocks[po.branchId] || 0;
          const nextWac = computeWeightedAverageCost(prevQty, ing.wacCostPerBaseUnit, addedBase, unitCostPerBase);
          const nextBatches = [...(ing.batches || [])];
          nextBatches.push({
            id: makeId('bat'),
            qtyBase: addedBase,
            unitCost: unitCostPerBase,
            expiryDate: rec.expiryDate || undefined,
            receivedAt: new Date().toISOString().slice(0, 10),
          });
          const nextQty = prevQty + addedBase;
          const minThreshold = Number(ing.minStock) || 0;
          const nextKitchenStatus: Ingredient['kitchenStatus'] =
            nextQty <= 0 ? 'out' : minThreshold > 0 && nextQty <= minThreshold ? 'low' : 'ok';
          batch.update(doc(db, 'ingredients', ing.id), {
            branchStocks: { ...ing.branchStocks, [po.branchId]: nextQty },
            wacCostPerBaseUnit: nextWac,
            batches: nextBatches,
            kitchenStatus: nextKitchenStatus,
            updatedAt: serverTimestamp(),
          });
          batch.set(doc(db, 'stockMovements', makeId('mov')), {
            branchId: po.branchId,
            ingredientId: ing.id,
            ingredientName: ing.nameLo || ing.name,
            type: 'receive',
            qtyBase: addedBase,
            unitCost: unitCostPerBase,
            referenceId: grId,
            note: `PO ${po.poNumber}`,
            createdByUid: auth.currentUser.uid,
            createdAt: serverTimestamp(),
          });
        }

        await batch.commit();
        showToast(lang === 'lo' ? 'ຮັບສິນຄ້າເຂົ້າສາງສຳເລັດ' : 'Goods receipt recorded', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `purchaseOrders/${po.id}`);
      }
    },
    [ingredients, lang, purchaseOrders, showToast, suppliers],
  );

  const payPurchaseOrder = useCallback(
    async (params: { poId: string; accountId: string; amount: number }) => {
      if (!auth.currentUser || params.amount <= 0) return;
      const po = purchaseOrders.find((p) => p.id === params.poId);
      const acc = accounts.find((a) => a.id === params.accountId);
      if (!po || !acc) return;

      const sup = suppliers.find((s) => s.id === po.supplierId);
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'purchaseOrders', po.id), {
          paidAmount: po.paidAmount + params.amount,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'accounts', acc.id), {
          balance: acc.balance - params.amount,
          updatedAt: serverTimestamp(),
        });
        if (sup) {
          batch.update(doc(db, 'suppliers', sup.id), {
            balanceDue: Math.max(0, (sup.balanceDue || 0) - params.amount),
            updatedAt: serverTimestamp(),
          });
        }
        batch.set(doc(db, 'expenses', makeId('exp')), {
          branchId: po.branchId,
          category: 'ingredients',
          description: `Supplier payment for ${po.poNumber} (${po.supplierName})`,
          amount: params.amount,
          currency: settings.baseCurrency,
          baseAmount: params.amount,
          accountId: acc.id,
          expenseMonth: new Date().toISOString().slice(0, 7),
          paidDate: new Date().toISOString().slice(0, 10),
          referenceId: po.id,
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
        showToast(lang === 'lo' ? 'ບັນທຶກການຈ່າຍເງິນຜູ້ສະໜອງສຳເລັດ' : 'Supplier payment recorded', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `purchaseOrders/${po.id}`);
      }
    },
    [accounts, lang, purchaseOrders, settings.baseCurrency, showToast, suppliers],
  );

  // Tables
  const saveTable = useCallback(
    async (table: DiningTable) => {
      try {
        const ref = doc(db, 'tables', table.id);
        const snap = await getDoc(ref);
        const isFreeOrReservedOrCleaning =
          table.status === 'available' || table.status === 'reserved' || table.status === 'cleaning';
        const cleanCode = (table.code || '').trim().slice(0, 20);
        const rawLoName = (table.nameLo || '').trim();
        const rawEnName = (table.name || '').trim();
        const resolvedNameEn = (rawEnName || autoTranslateTableName(rawLoName, 'en') || cleanCode).slice(0, 60);
        const resolvedNameLo = (rawLoName || autoTranslateTableName(resolvedNameEn, 'lo') || resolvedNameEn).slice(0, 60);
        const rawLoZone = (table.zoneLo || '').trim();
        const rawEnZone = (table.zone || '').trim();
        const resolvedZoneEn = (rawEnZone || autoTranslateTableZone(rawLoZone, 'en') || 'Indoor Café').slice(0, 60);
        const resolvedZoneLo = (rawLoZone || autoTranslateTableZone(resolvedZoneEn, 'lo') || resolvedZoneEn).slice(0, 60);

        const normalizedTable: DiningTable = {
          ...table,
          code: cleanCode,
          name: resolvedNameEn,
          nameLo: resolvedNameLo,
          zone: resolvedZoneEn,
          zoneLo: resolvedZoneLo,
        };

        const payload = stripUndefined({
          branchId: normalizedTable.branchId,
          code: normalizedTable.code,
          name: normalizedTable.name,
          nameLo: normalizedTable.nameLo,
          zone: normalizedTable.zone,
          zoneLo: normalizedTable.zoneLo,
          seats: Number(normalizedTable.seats),
          actualGuests: isFreeOrReservedOrCleaning ? 0 : Math.max(1, Number(normalizedTable.actualGuests || 1)),
          occupiedAtMs: isFreeOrReservedOrCleaning ? 0 : Number(normalizedTable.occupiedAtMs || Date.now()),
          status: normalizedTable.status,
          posX: Number(normalizedTable.posX),
          posY: Number(normalizedTable.posY),
          currentOrderId:
            normalizedTable.status === 'cleaning' || normalizedTable.status === 'available'
              ? ''
              : normalizedTable.currentOrderId || '',
          reservation: normalizedTable.reservation
            ? stripUndefined(normalizedTable.reservation)
            : snap.exists()
              ? deleteField()
              : undefined,
          updatedAt: serverTimestamp(),
        });
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        await syncPublicTableMirror(normalizedTable);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tables/${table.id}`);
      }
    },
    [syncPublicTableMirror],
  );

  const deleteTable = useCallback(
    async (tableId: string): Promise<boolean> => {
      if (!auth.currentUser) return false;
      const tbl = tables.find((t) => t.id === tableId);
      if (!tbl) return false;
      const hasActiveOrder = orders.some(
        (o) =>
          o.tableId === tableId &&
          o.status !== 'completed' &&
          o.status !== 'cancelled',
      );
      if (tbl.status === 'occupied' || tbl.status === 'billing' || hasActiveOrder) {
        showToast(
          lang === 'lo'
            ? 'ບໍ່ສາມາດລົບໂຕະທີ່ກຳລັງມີແຂກ ຫຼື ມີບິນຄ້າງຢູ່ໄດ້'
            : 'Cannot delete a table with active guests or open bills',
          'error',
        );
        return false;
      }
      try {
        await deleteDoc(doc(db, 'tables', tableId));
        try {
          await deleteDoc(doc(db, 'publicTables', tableId));
        } catch {
          // ignore if public mirror does not exist
        }
        await logAudit(
          tbl.branchId,
          'DELETE_TABLE',
          'tables',
          tableId,
          `Deleted table ${tbl.code} (${tbl.nameLo || tbl.name})`,
        );
        showToast(lang === 'lo' ? 'ລົບໂຕະສຳເລັດ' : 'Table deleted', 'success');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tables/${tableId}`);
        return false;
      }
    },
    [lang, logAudit, orders, showToast, tables],
  );

  const markTableClean = useCallback(
    async (tableId: string) => {
      if (!auth.currentUser) return;
      const tbl = tables.find((t) => t.id === tableId);
      if (!tbl) return;
      try {
        await updateDoc(doc(db, 'tables', tableId), {
          status: 'available',
          currentOrderId: '',
          actualGuests: 0,
          occupiedAtMs: 0,
          reservation: deleteField(),
          updatedAt: serverTimestamp(),
        });
        await syncPublicTableMirror({ ...tbl, status: 'available', reservation: undefined });
        showToast(
          lang === 'lo' ? `ໂຕະ ${tbl.name} ອະນາໄມແລ້ວ (ຫວ່າງ)` : `Table ${tbl.name} cleaned & available`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tables/${tableId}`);
      }
    },
    [lang, showToast, syncPublicTableMirror, tables],
  );

  // Resolve cup size ('12oz'/'small', '16oz'/'regular', '22oz'/'large') from order item modifiers
  const resolveOrderLineRecipeItems = useCallback((item: OrderLineItem, recipe: Recipe): { items: RecipeItem[]; mult: number } => {
    const modText = item.modifiers.map((m) => m.optionName.toLowerCase()).join(' ');
    let sizeKey: RecipeSizeKey = 'regular';
    let mult = 1;
    if (/22\s*oz|\(l\)|\blarge\b|ໃຫຍ່/.test(modText)) {
      sizeKey = 'large';
      mult = 1.35;
    } else if (/12\s*oz|\(s\)|\bsmall\b|ຮ້ອນ|ນ້ອຍ/.test(modText)) {
      sizeKey = 'small';
      mult = 0.85;
    }
    const customVariant = recipe.sizeVariants?.[sizeKey];
    if (customVariant && customVariant.length > 0) {
      return { items: customVariant, mult: 1 };
    }
    return { items: recipe.items, mult };
  }, []);

  // Deduct inventory once when order is completed (idempotent via status transition)
  const deductRecipeStockForOrder = useCallback(
    async (order: Order) => {
      if (!auth.currentUser) return;
      const neededByIngredient: Record<string, { ing: Ingredient; qty: number }> = {};
      for (const item of order.items) {
        if (item.voided) continue;
        const recipe = recipes.find((r) => r.productId === item.productId);
        if (!recipe) continue;
        const { items: rItems, mult } = resolveOrderLineRecipeItems(item, recipe);
        for (const rItem of rItems) {
          const matchedIng = findMatchingActiveIngredient(rItem, ingredients);
          if (!matchedIng) continue;
          const usedQty = Math.round(rItem.qtyBase * mult * item.qty * 100) / 100;
          if (usedQty <= 0) continue;
          const prevEntry = neededByIngredient[matchedIng.id];
          neededByIngredient[matchedIng.id] = {
            ing: matchedIng,
            qty: Math.round(((prevEntry?.qty || 0) + usedQty) * 100) / 100,
          };
        }
      }

      const entries = Object.values(neededByIngredient);
      if (entries.length === 0) return;

      const batch = writeBatch(db);
      let hasWrites = false;
      const lowStockAlerts: string[] = [];
      for (const { ing, qty } of entries) {
        const prev = Number(ing.branchStocks?.[order.branchId] || 0);
        const nextStock = Math.max(0, Math.round((prev - qty) * 100) / 100);
        const nextBatches = deductBatchesFEFO(ing.batches || [], qty);
        const safeUnitCost = Math.max(0, Number(ing.wacCostPerBaseUnit) || 0);
        const minThreshold = Number(ing.minStock) || 0;
        const nextKitchenStatus: Ingredient['kitchenStatus'] =
          nextStock <= 0 ? 'out' : minThreshold > 0 && nextStock <= minThreshold ? 'low' : 'ok';
        batch.update(doc(db, 'ingredients', ing.id), {
          branchStocks: { ...(ing.branchStocks || {}), [order.branchId]: nextStock },
          batches: nextBatches,
          kitchenStatus: nextKitchenStatus,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stockMovements', makeId('mov')), {
          branchId: order.branchId,
          ingredientId: ing.id,
          ingredientName: ing.nameLo || ing.name,
          type: 'sale_deduct',
          qtyBase: -qty,
          unitCost: safeUnitCost,
          referenceId: order.id,
          note: `Sale ${order.orderNumber}`.slice(0, 240),
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        if (nextStock <= 0 || (minThreshold > 0 && nextStock <= minThreshold)) {
          lowStockAlerts.push(`${ing.nameLo || ing.name} (${nextStock}/${minThreshold} ${ing.baseUnit})`);
        }
        hasWrites = true;
      }
      if (hasWrites) {
        await batch.commit();
        if (lowStockAlerts.length > 0) {
          showToast(
            lang === 'lo'
              ? `🔔 ແຈ້ງເຕືອນສາງຮອດຂັ້ນຕ່ຳ: ${lowStockAlerts.slice(0, 3).join(', ')}${lowStockAlerts.length > 3 ? ` +${lowStockAlerts.length - 3}` : ''}`
              : `🔔 Low/Min Stock Alert: ${lowStockAlerts.slice(0, 3).join(', ')}${lowStockAlerts.length > 3 ? ` +${lowStockAlerts.length - 3}` : ''}`,
            'info',
          );
        }
      }
    },
    [ingredients, lang, recipes, resolveOrderLineRecipeItems, showToast],
  );

  // Restore inventory when a completed order is voided by Manager PIN
  const restoreRecipeStockForOrder = useCallback(
    async (order: Order) => {
      if (!auth.currentUser) return;
      const restoreByIngredient: Record<string, { ing: Ingredient; qty: number }> = {};
      for (const item of order.items) {
        if (item.voided) continue;
        const recipe = recipes.find((r) => r.productId === item.productId);
        if (!recipe) continue;
        const { items: rItems, mult } = resolveOrderLineRecipeItems(item, recipe);
        for (const rItem of rItems) {
          const matchedIng = findMatchingActiveIngredient(rItem, ingredients);
          if (!matchedIng) continue;
          const usedQty = Math.round(rItem.qtyBase * mult * item.qty * 100) / 100;
          if (usedQty <= 0) continue;
          const prevEntry = restoreByIngredient[matchedIng.id];
          restoreByIngredient[matchedIng.id] = {
            ing: matchedIng,
            qty: Math.round(((prevEntry?.qty || 0) + usedQty) * 100) / 100,
          };
        }
      }

      const entries = Object.values(restoreByIngredient);
      if (entries.length === 0) return;

      const batch = writeBatch(db);
      let hasWrites = false;
      for (const { ing, qty } of entries) {
        const prev = Number(ing.branchStocks?.[order.branchId] || 0);
        const nextStock = prev + qty;
        const safeUnitCost = Math.max(0, Number(ing.wacCostPerBaseUnit) || 0);
        const nextBatches = [
          ...(ing.batches || []),
          {
            id: makeId('bat'),
            qtyBase: qty,
            unitCost: safeUnitCost,
            receivedAt: toLocalYMD(),
          },
        ];
        const minThreshold = Number(ing.minStock) || 0;
        const nextKitchenStatus: Ingredient['kitchenStatus'] =
          nextStock <= 0 ? 'out' : minThreshold > 0 && nextStock <= minThreshold ? 'low' : 'ok';
        batch.update(doc(db, 'ingredients', ing.id), {
          branchStocks: { ...(ing.branchStocks || {}), [order.branchId]: nextStock },
          batches: nextBatches,
          kitchenStatus: nextKitchenStatus,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'stockMovements', makeId('mov')), {
          branchId: order.branchId,
          ingredientId: ing.id,
          ingredientName: ing.nameLo || ing.name,
          type: 'count_adjust',
          qtyBase: qty,
          unitCost: safeUnitCost,
          referenceId: order.id,
          note: `Void restore ${order.orderNumber}`.slice(0, 240),
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        hasWrites = true;
      }
      if (hasWrites) {
        await batch.commit();
      }
    },
    [ingredients, recipes, resolveOrderLineRecipeItems],
  );

  // POS Operations
  const createOrUpdatePosOrder = useCallback(
    async (
      order: Order,
      options?: { keepTableStatus?: boolean; allowReplacementOnPermissionDenied?: boolean },
    ): Promise<Order> => {
      if (!isOnline) {
        setOfflineQueue((prev) => {
          const exists = prev.some((o) => o.id === order.id);
          return exists ? prev.map((o) => (o.id === order.id ? order : o)) : [...prev, order];
        });
        showToast(
          lang === 'lo' ? 'ອອບໄລນ໌: ບັນທຶກອໍເດີໄວ້ໃນຄິວ Sync ແລ້ວ' : 'Offline: Order queued locally for sync',
          'info',
        );
        return order;
      }
      if (!auth.currentUser) return order;
      const safeNum = (v: unknown) => {
        const n = parseCleanNum(v);
        return Number.isFinite(n) && n >= 0 ? n : 0;
      };

      let opStep: 'get' | 'update' | 'create' = 'get';
      let effectiveOrderId = order.id;
      let resolvedBranchId = sanitizeBranchDocId(order.branchId) || sanitizeBranchDocId(branches[0]?.id) || 'branch_vte';
      let resolvedCreatedByUid = auth.currentUser.uid;
      let wasAlreadyCompletedOrCancelled = false;
      try {
        const ref = doc(db, 'orders', order.id);
        const snap = await getDocServerFirst(ref);
        const existingData = snap.exists() ? snap.data() : null;
        wasAlreadyCompletedOrCancelled = Boolean(
          existingData && (existingData.status === 'completed' || existingData.status === 'cancelled'),
        );
        opStep = existingData ? 'update' : 'create';

        const validExistingCreatedBy =
          existingData && isExactValidFirestoreId(existingData.createdByUid, 128)
            ? (existingData.createdByUid as string)
            : '';
        resolvedCreatedByUid = validExistingCreatedBy || auth.currentUser.uid;

        const assignedSingleBranch =
          !isOwner && userBranchId && userBranchId !== 'all' ? sanitizeBranchDocId(userBranchId) : '';
        const cleanOrderBranch = sanitizeBranchDocId(order.branchId);
        const activeBranchMatch = cleanOrderBranch && branches.some((b) => b.id === cleanOrderBranch) ? cleanOrderBranch : '';
        let fallbackBranchId =
          assignedSingleBranch ||
          activeBranchMatch ||
          sanitizeBranchDocId(branches[0]?.id) ||
          cleanOrderBranch ||
          'branch_vte';

        if (!existingData && !assignedSingleBranch && !branches.some((b) => b.id === fallbackBranchId)) {
          try {
            const branchSnap = await getDocs(query(collection(db, 'branches'), limit(1)));
            if (!branchSnap.empty) {
              const serverBranchId = sanitizeBranchDocId(branchSnap.docs[0].id);
              if (serverBranchId) fallbackBranchId = serverBranchId;
            } else if (isOwner) {
              const seedB = SEED_BRANCHES[0];
              if (seedB) {
                await setDoc(doc(db, 'branches', seedB.id), {
                  code: seedB.code,
                  name: seedB.name,
                  nameLo: seedB.nameLo,
                  address: seedB.address || '',
                  phone: seedB.phone || '',
                  openHours: seedB.openHours || '',
                  isActive: seedB.isActive,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                fallbackBranchId = seedB.id;
              }
            }
          } catch (branchCheckErr) {
            console.warn('Branch existence check skipped:', branchCheckErr);
          }
        }

        // Normalize existing branchId (converting legacy 'all' to an active branch ID) so full overwrites always pass branch validation
        const validExistingBranch =
          existingData ? sanitizeBranchDocId(existingData.branchId) : '';
        resolvedBranchId = existingData
          ? (validExistingBranch || fallbackBranchId)
          : (assignedSingleBranch || fallbackBranchId);

        const rawRates =
          order.exchangeRatesSnapshot && typeof order.exchangeRatesSnapshot === 'object' && !Array.isArray(order.exchangeRatesSnapshot)
            ? order.exchangeRatesSnapshot
            : settings.exchangeRates;
        const safeRates = {
          LAK: Math.max(1, parseCleanNum(rawRates?.LAK) || settings.exchangeRates.LAK || 1),
          THB: Math.max(0.0001, parseCleanNum(rawRates?.THB) || settings.exchangeRates.THB || 1),
          USD: Math.max(0.0001, parseCleanNum(rawRates?.USD) || settings.exchangeRates.USD || 1),
        };
        const safeStatus: Order['status'] =
          order.status === 'open' || order.status === 'sent' || order.status === 'completed' || order.status === 'cancelled'
            ? order.status
            : 'open';
        const safePayStatus: Order['paymentStatus'] =
          order.paymentStatus === 'unpaid' ||
          order.paymentStatus === 'partial' ||
          order.paymentStatus === 'pending_verification' ||
          order.paymentStatus === 'paid' ||
          order.paymentStatus === 'credit'
            ? order.paymentStatus
            : 'unpaid';

        const safeItems = Array.isArray(order.items)
          ? stripNestedUndefined(
              order.items
                .filter((it): it is OrderLineItem => Boolean(it) && typeof it === 'object' && !Array.isArray(it))
                .slice(0, 100),
            )
          : [];

        const cleanPayload: Record<string, unknown> = stripUndefined({
          orderNumber: String(order.orderNumber || 'POS').trim().slice(0, 40) || 'POS',
          branchId: resolvedBranchId,
          source: order.source === 'online' ? 'online' : 'pos',
          orderType: order.orderType === 'takeaway' || order.orderType === 'delivery' ? order.orderType : 'dine_in',
          tableId: String(order.tableId || '').slice(0, 64),
          tableName: String(order.tableName || '').slice(0, 60),
          guestCount: Math.min(100, safeNum(order.guestCount)),
          customerId: String(order.customerId || '').slice(0, 64),
          customerName: String(order.customerName || '').slice(0, 120),
          customerPhone: String(order.customerPhone || '').slice(0, 40),
          deliveryAddress: String(order.deliveryAddress || '').slice(0, 240),
          items: safeItems,
          currency: order.currency === 'THB' || order.currency === 'USD' ? order.currency : 'LAK',
          exchangeRatesSnapshot: safeRates,
          subtotal: safeNum(order.subtotal),
          discountAmount: safeNum(order.discountAmount),
          serviceChargeAmount: safeNum(order.serviceChargeAmount),
          taxAmount: safeNum(order.taxAmount),
          netTotal: safeNum(order.netTotal),
          paidAmount: safeNum(order.paidAmount),
          dueAmount: safeNum(order.dueAmount),
          cogsCost: safeNum(order.cogsCost),
          status: safeStatus,
          paymentStatus: safePayStatus,
          isHeld: Boolean(order.isHeld),
          heldAtMs: safeNum(order.heldAtMs),
          creditCustomerName: String(order.creditCustomerName || '').slice(0, 120),
          creditCustomerPhone: String(order.creditCustomerPhone || '').slice(0, 40),
          creditDueDate: String(order.creditDueDate || '').slice(0, 20),
          creditNote: String(order.creditNote || '').slice(0, 240),
          creditSettledAtMs: safeNum(order.creditSettledAtMs),
          voidedByUid: String(order.voidedByUid || '').slice(0, 128),
          voidAuthorizedBy: String(order.voidAuthorizedBy || '').slice(0, 80),
          promotionId: String(order.promotionId || '').slice(0, 64),
          promotionName: String(order.promotionName || '').slice(0, 120),
          promoDiscountAmount: safeNum(order.promoDiscountAmount),
          paidByOrderId: String(order.paidByOrderId || '').slice(0, 64),
          paidByTableId: String(order.paidByTableId || '').slice(0, 64),
          paidByTableName: String(order.paidByTableName || '').slice(0, 60),
          sponsoredNote: String(order.sponsoredNote || '').slice(0, 160),
          voidReason: String(order.voidReason || '').slice(0, 240),
          clientRequestId: String(order.clientRequestId || order.id).slice(0, 80),
          scheduledForMs: safeNum(order.scheduledForMs),
          reservationId: String(order.reservationId || '').slice(0, 64),
          reservationDate: String(order.reservationDate || '').slice(0, 20),
          reservationTime: String(order.reservationTime || '').slice(0, 20),
          alertMinutesBefore:
            order.alertMinutesBefore && Number(order.alertMinutesBefore) >= 5
              ? Math.max(5, Math.min(1440, Number(order.alertMinutesBefore)))
              : undefined,
          createdByUid: resolvedCreatedByUid,
          updatedAt: serverTimestamp(),
        });

        const preservedCreatedAt =
          existingData && isFirestoreTimestampLike(existingData.createdAt)
            ? existingData.createdAt
            : serverTimestamp();
        try {
          await setDoc(ref, {
            ...cleanPayload,
            createdAt: preservedCreatedAt,
          });
        } catch (writeErr) {
          if (opStep === 'update' && isFirestorePermissionDenied(writeErr)) {
            // Retry once with fresh serverTimestamp() in case cached createdAt differed from server
            try {
              await setDoc(ref, {
                ...cleanPayload,
                createdAt: serverTimestamp(),
              });
            } catch (retryErr) {
              if (options?.allowReplacementOnPermissionDenied && isFirestorePermissionDenied(retryErr)) {
                const replacementId = makeId('ord');
                opStep = 'create';
                effectiveOrderId = replacementId;
                resolvedCreatedByUid = auth.currentUser.uid;
                await setDoc(doc(db, 'orders', replacementId), {
                  ...cleanPayload,
                  createdByUid: resolvedCreatedByUid,
                  createdAt: serverTimestamp(),
                });
              } else {
                throw retryErr;
              }
            }
          } else {
            throw writeErr;
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        const opType =
          opStep === 'get' ? OperationType.GET : opStep === 'update' ? OperationType.UPDATE : OperationType.CREATE;
        handleFirestoreError(err, opType, `orders/${effectiveOrderId}`);
      }

      const tblObj = order.tableId ? tables.find((t) => t.id === order.tableId) : undefined;
      const linkedRes = order.reservationId
        ? tableReservations.find((r) => r.id === order.reservationId)
        : undefined;
      const keepReservedHold = Boolean(
        tblObj?.status === 'reserved' &&
          order.status !== 'completed' &&
          order.status !== 'cancelled' &&
          (!linkedRes || linkedRes.status === 'pending' || linkedRes.status === 'confirmed'),
      );

      const tableBelongsToAnotherOrder = Boolean(
        tblObj?.currentOrderId &&
          tblObj.currentOrderId !== order.id &&
          tblObj.currentOrderId !== effectiveOrderId,
      );
      const skipAlreadyReleasedTable = Boolean(
        tblObj &&
          (order.status === 'completed' || order.status === 'cancelled') &&
          (wasAlreadyCompletedOrCancelled || tblObj.status === 'available' || tableBelongsToAnotherOrder),
      );

      if (order.tableId && tblObj && !options?.keepTableStatus && !keepReservedHold && !skipAlreadyReleasedTable) {
        const tableStatus: DiningTable['status'] =
          order.status === 'completed'
            ? 'cleaning'
            : order.status === 'cancelled'
              ? 'available'
              : order.paymentStatus === 'partial'
                ? 'billing'
                : 'occupied';
        const isCleared = tableStatus === 'available' || tableStatus === 'cleaning';
        const nextActualGuests = isCleared
          ? 0
          : Math.max(1, Math.min(100, Number(order.guestCount || tblObj.actualGuests || tblObj.reservation?.guests || 1)));
        const nextOccupiedAtMs = isCleared ? 0 : Math.max(0, Number(tblObj.occupiedAtMs || order.createdAtMs || Date.now()));

        try {
          const tblRef = doc(db, 'tables', order.tableId);
          const tblSnap = await getDoc(tblRef);
          if (tblSnap.exists()) {
            const tblData = tblSnap.data();
            const needsTblRepair =
              !sanitizeBranchDocId(tblData?.branchId) ||
              !tblData?.code ||
              !tblData?.name ||
              !tblData?.zone ||
              typeof tblData?.seats !== 'number' ||
              typeof tblData?.posX !== 'number' ||
              typeof tblData?.posY !== 'number' ||
              !isFirestoreTimestampLike(tblData?.createdAt);
            const tablePatch: Record<string, unknown> = stripUndefined({
              status: tableStatus,
              currentOrderId: isCleared ? '' : effectiveOrderId,
              actualGuests: nextActualGuests,
              occupiedAtMs: nextOccupiedAtMs,
              reservation: isCleared || tableStatus === 'occupied' ? deleteField() : undefined,
              updatedAt: serverTimestamp(),
            });
            if (needsTblRepair) {
              tablePatch.branchId = sanitizeBranchDocId(tblData?.branchId) || resolvedBranchId;
              tablePatch.code = (tblObj.code || tblObj.name || 'T').slice(0, 20);
              tablePatch.name = (tblObj.name || tblObj.code || 'Table').slice(0, 60);
              tablePatch.nameLo = (tblObj.nameLo || tblObj.name || tblObj.code || 'ໂຕະ').slice(0, 60);
              tablePatch.zone = (tblObj.zone || 'Indoor Café').slice(0, 60);
              tablePatch.zoneLo = (tblObj.zoneLo || tblObj.zone || 'ໃນຮ້ານ').slice(0, 60);
              tablePatch.seats = Math.max(1, Math.min(40, Number(tblObj.seats || 4)));
              tablePatch.posX = Math.max(0, Number(tblObj.posX || 0));
              tablePatch.posY = Math.max(0, Number(tblObj.posY || 0));
              if (!isFirestoreTimestampLike(tblData?.createdAt)) {
                tablePatch.createdAt = serverTimestamp();
              }
            }
            await updateDoc(tblRef, tablePatch);
            await syncPublicTableMirror({
              ...tblObj,
              status: tableStatus,
              actualGuests: nextActualGuests,
              occupiedAtMs: nextOccupiedAtMs,
              reservation: isCleared || tableStatus === 'occupied' ? undefined : tblObj.reservation,
            });
          }
        } catch (tblErr) {
          // Non-blocking when bill was already completed/cancelled so payment/credit/cancel receipts never fail on table release
          if (order.status === 'completed' || order.status === 'cancelled') {
            console.warn('Table status release skipped after order completion:', tblErr);
          } else {
            handleFirestoreError(tblErr, OperationType.WRITE, `tables/${order.tableId}`);
          }
        }
      }
      if (order.reservationId && order.status === 'completed') {
        try {
          const resObj = tableReservations.find((r) => r.id === order.reservationId);
          if (!resObj || (resObj.status !== 'completed' && resObj.status !== 'cancelled')) {
            const resRef = doc(db, 'tableReservations', order.reservationId);
            const resSnap = await getDoc(resRef);
            if (resSnap.exists() && resSnap.data().status !== 'completed' && resSnap.data().status !== 'cancelled') {
              await updateDoc(resRef, { status: 'completed', updatedAt: serverTimestamp() });
            }
            const slotRef = doc(db, 'publicTableSlots', order.reservationId);
            const slotSnap = await getDoc(slotRef);
            if (slotSnap.exists() && slotSnap.data().status !== 'completed' && slotSnap.data().status !== 'cancelled') {
              await updateDoc(slotRef, { status: 'completed', updatedAt: serverTimestamp() });
            }
          }
        } catch (resDoneErr) {
          console.warn('Reservation completion sync skipped:', resDoneErr);
        }
      }

      return {
        ...order,
        id: effectiveOrderId,
        branchId: resolvedBranchId,
        createdByUid: resolvedCreatedByUid,
      };
    },
    [branches, isOnline, isOwner, lang, settings.exchangeRates, showToast, syncPublicTableMirror, tableReservations, tables, userBranchId],
  );

  const ensureOrderDocValid = useCallback(
    async (order: Order, createIfMissing = false): Promise<Order> => {
      if (!auth.currentUser) return order;
      const snap = await getDocServerFirst(doc(db, 'orders', order.id));
      if (!snap.exists()) {
        if (createIfMissing) {
          return await createOrUpdatePosOrder(order, { keepTableStatus: true });
        }
        return order;
      }
      const existingData = snap.data();
      if (needsOrderDocRepair(existingData)) {
        return await createOrUpdatePosOrder(order, { keepTableStatus: true });
      }
      return {
        ...order,
        branchId: isValidFirestoreId(existingData.branchId, 64) || order.branchId,
        createdByUid: isValidFirestoreId(existingData.createdByUid, 128) || order.createdByUid,
      };
    },
    [createOrUpdatePosOrder],
  );

  const ensureAccountDocValid = useCallback(
    async (acc: Account | undefined, fallbackBranchId: string): Promise<boolean> => {
      if (!auth.currentUser || !acc || !isValidFirestoreId(acc.id, 64)) return false;
      try {
        const ref = doc(db, 'accounts', acc.id);
        const snap = await getDoc(ref);
        const safeBranch =
          sanitizeBranchDocId(snap.data()?.branchId) ||
          sanitizeBranchDocId(acc.branchId) ||
          sanitizeBranchDocId(fallbackBranchId) ||
          sanitizeBranchDocId(branches[0]?.id) ||
          'branch_vte';
        const validTypes = ['cash_drawer', 'bank', 'qr', 'petty_cash'] as const;
        const safeType = validTypes.includes(acc.type) ? acc.type : 'cash_drawer';
        const safeCurrency: CurrencyCode =
          acc.currency === 'THB' || acc.currency === 'USD' ? acc.currency : 'LAK';
        if (!snap.exists()) {
          await setDoc(ref, {
            branchId: safeBranch,
            name: (acc.name || 'Cash Register').slice(0, 100),
            nameLo: (acc.nameLo || acc.name || 'ຕູ້ເງິນສົດ').slice(0, 100),
            type: safeType,
            currency: safeCurrency,
            initialBalance: Number.isFinite(Number(acc.initialBalance)) ? Number(acc.initialBalance) : parseCleanNum(acc.balance),
            balance: parseCleanNum(acc.balance),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return true;
        }
        const d = snap.data() as Record<string, unknown>;
        const extraKeys = Object.keys(d).filter((k) => !ALLOWED_ACCOUNT_KEYS.has(k));
        const hasInvalidInitial =
          'initialBalance' in d && (typeof d.initialBalance !== 'number' || !Number.isFinite(d.initialBalance));
        const needsRepair =
          extraKeys.length > 0 ||
          hasInvalidInitial ||
          !isValidFirestoreId(d?.branchId, 64) ||
          typeof d?.name !== 'string' ||
          !d.name.trim() ||
          d.name.length > 100 ||
          typeof d?.nameLo !== 'string' ||
          !d.nameLo.trim() ||
          d.nameLo.length > 100 ||
          !validTypes.includes(d?.type as typeof validTypes[number]) ||
          (d?.currency !== 'LAK' && d?.currency !== 'THB' && d?.currency !== 'USD') ||
          typeof d?.balance !== 'number' ||
          !Number.isFinite(d.balance) ||
          !isFirestoreTimestampLike(d?.createdAt);
        if (needsRepair) {
          const patch: Record<string, unknown> = {
            branchId: safeBranch,
            name: (typeof d?.name === 'string' && d.name.trim() ? d.name : acc.name || 'Cash Register').slice(0, 100),
            nameLo: (typeof d?.nameLo === 'string' && d.nameLo.trim() ? d.nameLo : acc.nameLo || acc.name || 'ຕູ້ເງິນສົດ').slice(0, 100),
            type: validTypes.includes(d?.type as typeof validTypes[number]) ? d.type : safeType,
            currency: d?.currency === 'LAK' || d?.currency === 'THB' || d?.currency === 'USD' ? d.currency : safeCurrency,
            balance: typeof d?.balance === 'number' && Number.isFinite(d.balance) ? d.balance : parseCleanNum(acc.balance),
            updatedAt: serverTimestamp(),
          };
          if (hasInvalidInitial) {
            patch.initialBalance = typeof d?.balance === 'number' && Number.isFinite(d.balance) ? d.balance : parseCleanNum(acc.initialBalance ?? acc.balance);
          }
          for (const ek of extraKeys) {
            patch[ek] = deleteField();
          }
          if (!isFirestoreTimestampLike(d?.createdAt)) {
            patch.createdAt = serverTimestamp();
          }
          await updateDoc(ref, patch);
        }
        return true;
      } catch (err) {
        console.warn('Account repair check skipped:', err);
        return false;
      }
    },
    [branches],
  );

  const ensureDefaultBranchAccount = useCallback(
    async (targetBranchId: string): Promise<Account | null> => {
      if (!auth.currentUser) return null;
      const safeBranch =
        sanitizeBranchDocId(targetBranchId) ||
        sanitizeBranchDocId(branches[0]?.id) ||
        'branch_vte';
      const localMatch =
        accounts.find((a) => a.branchId === safeBranch && a.type === 'cash_drawer') ||
        accounts.find((a) => a.branchId === safeBranch);
      if (localMatch) {
        await ensureAccountDocValid(localMatch, safeBranch);
        return localMatch;
      }
      try {
        const snap = await getDocs(query(collection(db, 'accounts'), where('branchId', '==', safeBranch), limit(5)));
        if (!snap.empty) {
          const foundDoc =
            snap.docs.find((docItem) => docItem.data()?.type === 'cash_drawer') || snap.docs[0];
          const raw = foundDoc.data() as Omit<Account, 'id'>;
          const hydrated: Account = {
            id: foundDoc.id,
            ...raw,
            balance: parseCleanNum(raw.balance),
          };
          await ensureAccountDocValid(hydrated, safeBranch);
          setAccounts((prev) => (prev.some((a) => a.id === hydrated.id) ? prev : [...prev, hydrated]));
          return hydrated;
        }
        if (
          !(
            isOwner ||
            can('pos', 'create') ||
            can('pos', 'edit') ||
            can('pos', 'approve') ||
            can('online_orders', 'edit') ||
            can('finance', 'create') ||
            can('finance', 'edit')
          )
        ) {
          return null;
        }
        const defaultId = `acc_cash_${safeBranch}`.slice(0, 64);
        const branchObj = branches.find((b) => b.id === safeBranch);
        const suffix = branchObj?.code ? ` (${branchObj.code})` : '';
        const newAcc: Account = {
          id: defaultId,
          branchId: safeBranch,
          name: `Cash Drawer${suffix}`.slice(0, 100),
          nameLo: `ຕູ້ເງິນສົດ${suffix}`.slice(0, 100),
          type: 'cash_drawer',
          currency: settings.baseCurrency,
          initialBalance: 0,
          balance: 0,
        };
        await setDoc(doc(db, 'accounts', defaultId), {
          branchId: newAcc.branchId,
          name: newAcc.name,
          nameLo: newAcc.nameLo,
          type: newAcc.type,
          currency: newAcc.currency,
          initialBalance: 0,
          balance: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setAccounts((prev) => (prev.some((a) => a.id === newAcc.id) ? prev : [...prev, newAcc]));
        return newAcc;
      } catch (err) {
        console.warn('Auto branch account lookup/create skipped:', err);
        return null;
      }
    },
    [accounts, branches, can, ensureAccountDocValid, isOwner, settings.baseCurrency],
  );

  const ensureCashShiftDocValid = useCallback(
    async (shift: CashShift | undefined): Promise<boolean> => {
      if (!auth.currentUser || !shift || !isValidFirestoreId(shift.id, 64)) return false;
      try {
        const ref = doc(db, 'cashShifts', shift.id);
        const snap = await getDoc(ref);
        if (!snap.exists()) return false;
        const d = snap.data() as Record<string, unknown>;
        const extraKeys = Object.keys(d).filter((k) => !ALLOWED_CASH_SHIFT_KEYS.has(k));
        const badOptStr = (['shiftDate', 'shiftMonth', 'closedByUid', 'closedByName', 'note'] as const).some(
          (k) => k in d && typeof d[k] !== 'string',
        );
        const badOptNonNeg = (['cashIn', 'cashOut', 'countedCash'] as const).some(
          (k) => k in d && (typeof d[k] !== 'number' || !Number.isFinite(d[k]) || (d[k] as number) < 0),
        );
        const badVariance = 'variance' in d && (typeof d.variance !== 'number' || !Number.isFinite(d.variance));
        const badClosedAt = 'closedAt' in d && !isFirestoreTimestampLike(d.closedAt);
        const needsRepair =
          extraKeys.length > 0 ||
          badOptStr ||
          badOptNonNeg ||
          badVariance ||
          badClosedAt ||
          !isValidFirestoreId(d?.branchId, 64) ||
          !isValidFirestoreId(d?.accountId, 64) ||
          !isValidFirestoreId(d?.openedByUid, 128) ||
          typeof d?.openedByName !== 'string' ||
          !d.openedByName.trim() ||
          typeof d?.openingFloat !== 'number' ||
          !Number.isFinite(d.openingFloat) ||
          d.openingFloat < 0 ||
          typeof d?.expectedCash !== 'number' ||
          !Number.isFinite(d.expectedCash) ||
          (d?.status !== 'open' && d?.status !== 'closed') ||
          !isFirestoreTimestampLike(d?.openedAt);
        if (needsRepair) {
          const patch: Record<string, unknown> = {
            branchId: isValidFirestoreId(d?.branchId, 64) || shift.branchId || branches[0]?.id || 'branch_vte',
            accountId: isValidFirestoreId(d?.accountId, 64) || shift.accountId,
            openedByUid: isValidFirestoreId(d?.openedByUid, 128) || auth.currentUser.uid,
            openedByName: (typeof d?.openedByName === 'string' && d.openedByName.trim() ? d.openedByName : shift.openedByName || 'Staff').slice(0, 120),
            openingFloat: Math.max(0, parseCleanNum(d?.openingFloat ?? shift.openingFloat ?? 0)),
            cashIn: Math.max(0, parseCleanNum(d?.cashIn ?? shift.cashIn ?? 0)),
            cashOut: Math.max(0, parseCleanNum(d?.cashOut ?? shift.cashOut ?? 0)),
            expectedCash: parseCleanNum(d?.expectedCash ?? shift.expectedCash ?? 0),
            status: d?.status === 'closed' ? 'closed' : 'open',
            updatedAt: serverTimestamp(),
          };
          if (badVariance) {
            patch.variance = parseCleanNum(d?.variance ?? 0);
          }
          if ('countedCash' in d && (typeof d.countedCash !== 'number' || !Number.isFinite(d.countedCash) || (d.countedCash as number) < 0)) {
            patch.countedCash = Math.max(0, parseCleanNum(d.countedCash));
          }
          for (const sk of ['shiftDate', 'shiftMonth', 'closedByUid', 'closedByName', 'note'] as const) {
            if (sk in d && typeof d[sk] !== 'string') {
              patch[sk] = '';
            }
          }
          if (badClosedAt) {
            patch.closedAt = deleteField();
          }
          for (const ek of extraKeys) {
            patch[ek] = deleteField();
          }
          if (!isFirestoreTimestampLike(d?.openedAt)) {
            patch.openedAt = serverTimestamp();
          }
          await updateDoc(ref, patch);
        }
        return true;
      } catch (err) {
        console.warn('Cash shift repair check skipped:', err);
        return false;
      }
    },
    [branches],
  );

  const safeUpdateTableStatus = useCallback(
    async (
      tableId: string,
      statusPatch: Record<string, unknown>,
      mirrorNext?: Partial<DiningTable> & { status: DiningTable['status']; reservation?: DiningTable['reservation'] },
    ) => {
      if (!auth.currentUser || !isValidFirestoreId(tableId, 64)) return;
      try {
        const tblRef = doc(db, 'tables', tableId);
        const tblSnap = await getDoc(tblRef);
        const tblObj = tables.find((t) => t.id === tableId);
        if (tblSnap.exists()) {
          const tblData = tblSnap.data();
          const needsTblRepair =
            !tblData?.code ||
            !tblData?.name ||
            !tblData?.zone ||
            typeof tblData?.seats !== 'number' ||
            typeof tblData?.posX !== 'number' ||
            typeof tblData?.posY !== 'number' ||
            !isFirestoreTimestampLike(tblData?.createdAt);
          const patch: Record<string, unknown> = stripUndefined({
            ...statusPatch,
            updatedAt: serverTimestamp(),
          });
          if (needsTblRepair && tblObj) {
            patch.code = (tblObj.code || tblObj.name || 'T').slice(0, 20);
            patch.name = (tblObj.name || tblObj.code || 'Table').slice(0, 60);
            patch.nameLo = (tblObj.nameLo || tblObj.name || tblObj.code || 'ໂຕະ').slice(0, 60);
            patch.zone = (tblObj.zone || 'Indoor Café').slice(0, 60);
            patch.zoneLo = (tblObj.zoneLo || tblObj.zone || 'ໃນຮ້ານ').slice(0, 60);
            patch.seats = Math.max(1, Math.min(40, Number(tblObj.seats || 4)));
            patch.posX = Math.max(0, Number(tblObj.posX || 0));
            patch.posY = Math.max(0, Number(tblObj.posY || 0));
            if (!isFirestoreTimestampLike(tblData?.createdAt)) {
              patch.createdAt = serverTimestamp();
            }
          }
          await updateDoc(tblRef, patch);
        }
        if (tblObj && mirrorNext) {
          await syncPublicTableMirror({ ...tblObj, ...mirrorNext });
        }
      } catch (err) {
        console.warn('Non-blocking table status update skipped:', err);
      }
    },
    [syncPublicTableMirror, tables],
  );

  const reopenOrderFromHistory = useCallback(
    async (order: Order): Promise<Order | null> => {
      if (!auth.currentUser) return null;
      const hasSentItems = order.items.some((i) => i.sentToKitchen && !i.voided);
      const nextStatus: Order['status'] = hasSentItems ? 'sent' : 'open';
      let nextTableId = order.tableId || '';
      let nextTableName = order.tableName || '';
      let reattachTable = false;

      if (nextTableId) {
        const tbl = tables.find((t) => t.id === nextTableId);
        const otherOpenOnTable = orders.find(
          (o) =>
            o.id !== order.id &&
            o.tableId === nextTableId &&
            o.status !== 'completed' &&
            o.status !== 'cancelled',
        );
        if (tbl && (tbl.status === 'available' || tbl.status === 'cleaning') && !otherOpenOnTable) {
          reattachTable = true;
        } else {
          // Table is currently in use by another bill/reservation -> keep bill standalone so live table stays untouched
          nextTableId = '';
          nextTableName = '';
        }
      }

      try {
        await ensureOrderDocValid(order, true);
        await updateDoc(doc(db, 'orders', order.id), {
          status: nextStatus,
          tableId: nextTableId,
          tableName: nextTableName,
          voidReason: '',
          updatedAt: serverTimestamp(),
        });

        if (reattachTable && nextTableId) {
          const tblObj = tables.find((t) => t.id === nextTableId);
          const tblStatus: DiningTable['status'] = order.paymentStatus === 'partial' ? 'billing' : 'occupied';
          const nextGuests = Math.max(1, Number(order.guestCount || 1));
          const nextOccupiedAt = Number(order.createdAtMs || Date.now());
          await updateDoc(doc(db, 'tables', nextTableId), {
            status: tblStatus,
            currentOrderId: order.id,
            actualGuests: nextGuests,
            occupiedAtMs: nextOccupiedAt,
            updatedAt: serverTimestamp(),
          });
          if (tblObj) {
            await syncPublicTableMirror({
              ...tblObj,
              status: tblStatus,
              actualGuests: nextGuests,
              occupiedAtMs: nextOccupiedAt,
            });
          }
        }

        await logAudit(
          order.branchId,
          'REOPEN_ORDER',
          'orders',
          order.id,
          `Reopened ${order.orderNumber} from history -> ${nextStatus}`,
        );
        showToast(
          lang === 'lo' ? `ເປີດບິນ ${order.orderNumber} ຄືນເພື່ອແກ້ໄຂແລ້ວ` : `Reopened ${order.orderNumber} for editing`,
          'success',
        );
        return {
          ...order,
          status: nextStatus,
          tableId: nextTableId,
          tableName: nextTableName,
          voidReason: '',
        };
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [ensureOrderDocValid, lang, logAudit, orders, showToast, syncPublicTableMirror, tables],
  );

  const updateTableGuests = useCallback(
    async (tableId: string, guestCount: number) => {
      if (!auth.currentUser) return;
      const cleanCount = Math.max(1, Math.min(100, Math.round(Number(guestCount) || 1)));
      const tbl = tables.find((t) => t.id === tableId);
      try {
        await updateDoc(doc(db, 'tables', tableId), {
          actualGuests: cleanCount,
          updatedAt: serverTimestamp(),
        });
        const linkedOrder = orders.find(
          (o) =>
            (tbl?.currentOrderId && o.id === tbl.currentOrderId) ||
            (o.tableId === tableId && o.status !== 'completed' && o.status !== 'cancelled'),
        );
        if (linkedOrder) {
          await ensureOrderDocValid(linkedOrder, false);
          await updateDoc(doc(db, 'orders', linkedOrder.id), {
            guestCount: cleanCount,
            updatedAt: serverTimestamp(),
          });
        }
        showToast(
          lang === 'lo' ? `ອັບເດດຈຳນວນລູກຄ້າ ${cleanCount} ຄົນແລ້ວ` : `Updated guest count to ${cleanCount}`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tables/${tableId}`);
      }
    },
    [ensureOrderDocValid, lang, orders, showToast, tables],
  );

  const sendOrderItemsToKitchen = useCallback(
    async (order: Order): Promise<Order> => {
      const unsent = order.items.filter((i) => !i.sentToKitchen && !i.voided);
      if (unsent.length === 0) return order;

      const byStation: Partial<Record<KitchenStation, OrderLineItem[]>> = {};
      for (const item of unsent) {
        byStation[item.station] = [...(byStation[item.station] || []), item];
      }

      const updatedOrder: Order = {
        ...order,
        status: order.status === 'open' ? 'sent' : order.status,
        items: order.items.map((i) => (!i.voided ? { ...i, sentToKitchen: true } : i)),
      };

      await createOrUpdatePosOrder(updatedOrder);

      if (isOnline && auth.currentUser) {
        const batch = writeBatch(db);
        for (const [station, items] of Object.entries(byStation) as [KitchenStation, OrderLineItem[]][]) {
          const ticketId = makeId('kds');
          batch.set(
            doc(db, 'kitchenTickets', ticketId),
            stripUndefined({
              ticketNumber: `K-${Date.now().toString().slice(-4)}-${station.slice(0, 1).toUpperCase()}`,
              branchId: order.branchId,
              orderId: order.id,
              orderNumber: order.orderNumber,
              source: order.source,
              tableName: order.tableName || labelOrderType(lang, order.orderType),
              station,
              items: items.map((it) => {
                const giftText =
                  it.giftedToTableNames && it.giftedToTableNames.length > 0
                    ? `${lang === 'lo' ? '🎁 ມອບໃຫ້ໂຕະ' : '🎁 Gift to'}: ${it.giftedToTableNames.join(', ')}`
                    : '';
                const combinedNote = [giftText, it.note || ''].filter(Boolean).join(' · ');
                return {
                  name: it.name,
                  nameLo: it.nameLo,
                  qty: it.qty,
                  modifiersText: it.modifiers.map((m) => m.optionName).join(', '),
                  note: combinedNote,
                  isAddOn: Boolean(it.isAddOn),
                };
              }),
              status: 'pending',
              printed: false,
              scheduledForMs: Number(order.scheduledForMs || 0),
              bookedAtMs: Number(order.createdAtMs || Date.now()),
              reservationId: order.reservationId || '',
              reservationNumber: order.reservationId ? order.orderNumber : '',
              reservationDate: order.reservationDate || '',
              reservationTime: order.reservationTime || '',
              guestCount: Number(order.guestCount || 0),
              alertMinutesBefore: order.alertMinutesBefore ? Math.max(5, Math.min(1440, Number(order.alertMinutesBefore))) : undefined,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        }
        await batch.commit();
        showToast(lang === 'lo' ? 'ສົ່ງອໍເດີເຂົ້າຄົວ / ບາກາເຟແລ້ວ' : 'Sent to Kitchen & Bar stations', 'success');
      }
      return updatedOrder;
    },
    [createOrUpdatePosOrder, isOnline, lang, showToast],
  );

  const recordOrderPayment = useCallback(
    async (params: {
      order: Order;
      accountId: string;
      method: 'cash' | 'bank_transfer' | 'qr';
      currency: CurrencyCode;
      amount: number;
      cashTendered?: number;
      reference?: string;
      autoVerify?: boolean;
      sponsoredOrders?: Order[];
    }): Promise<Order> => {
      if (!auth.currentUser) {
        throw new Error(lang === 'lo' ? 'ກະລຸນາເຂົ້າສູ່ລະບົບກ່ອນ' : 'Authentication required');
      }
      const { order, accountId, method, currency, amount, cashTendered, reference } = params;
      if (order.status === 'completed' && order.paymentStatus === 'paid' && parseCleanNum(order.dueAmount) <= 0.01) {
        return order;
      }

      const cleanAmount = Math.max(0, parseCleanNum(amount));
      const cleanTendered = parseCleanNum(cashTendered);
      const sponsoredList = (params.sponsoredOrders || []).filter((s) => s.id !== order.id);
      const isCash = method === 'cash';
      const verified = isCash || Boolean(params.autoVerify);
      const rawRate = parseCleanNum(order.exchangeRatesSnapshot?.[currency]);
      const rateFrom = Math.max(0.0001, rawRate || 1);
      const amountInOrderCurrency = Math.max(
        0,
        parseCleanNum(convertCurrency(cleanAmount, currency, order.currency, order.exchangeRatesSnapshot)),
      );
      const baseAmount = Math.max(
        0,
        parseCleanNum(convertCurrency(cleanAmount, currency, settings.baseCurrency, order.exchangeRatesSnapshot)),
      );
      const cleanOrderDue = Math.max(0, parseCleanNum(order.dueAmount));
      const cleanOrderNet = Math.max(0, parseCleanNum(order.netTotal));
      const cleanOrderPaid = Math.max(0, parseCleanNum(order.paidAmount));
      const appliedPayment = Math.min(cleanOrderDue, amountInOrderCurrency);
      const changeAmount =
        isCash && cleanTendered > cleanAmount ? Math.max(0, cleanTendered - cleanAmount) : 0;

      const wasAlreadyCheckedOut = order.status === 'completed' || order.paymentStatus === 'credit';
      const payId = makeId('pay');
      const nextPaid = verified ? Math.min(cleanOrderNet, cleanOrderPaid + appliedPayment) : cleanOrderPaid;
      const nextDue = Math.max(0, cleanOrderNet - nextPaid);
      const nextPayStatus: Order['paymentStatus'] =
        nextDue <= 0.01
          ? 'paid'
          : order.paymentStatus === 'credit'
            ? 'credit'
            : verified
              ? nextPaid > 0
                ? 'partial'
                : 'unpaid'
              : 'pending_verification';
      const willComplete = nextPayStatus === 'paid' && order.status !== 'completed';
      const nextOrderStatus: Order['status'] = willComplete ? 'completed' : order.status;

      const updatedOrder: Order = {
        ...order,
        paidAmount: nextPaid,
        dueAmount: nextDue,
        paymentStatus: nextPayStatus,
        status: nextOrderStatus,
        ...(order.paymentStatus === 'credit' && nextPayStatus === 'paid' ? { creditSettledAtMs: Date.now() } : {}),
      };

      try {
        // Ensure parent order exists and legacy metadata is valid before creating linked payment documents
        const validOrder = await ensureOrderDocValid(order, true);
        const resolvedOrderBranchId = validOrder.branchId;
        const safeOrderNumber =
          String(validOrder.orderNumber || order.orderNumber || 'POS').trim().slice(0, 40) || 'POS';
        const resolvedUpdatedOrder: Order = {
          ...updatedOrder,
          orderNumber: safeOrderNumber,
          branchId: resolvedOrderBranchId,
          createdByUid: validOrder.createdByUid,
        };

        const batch = writeBatch(db);
        let batchWrites = 0;

        const primaryPayAmount =
          sponsoredList.length > 0 && verified
            ? Math.max(
                0,
                parseCleanNum(convertCurrency(appliedPayment, order.currency, currency, order.exchangeRatesSnapshot)),
              )
            : cleanAmount;
        const primaryPayBase =
          sponsoredList.length > 0 && verified
            ? Math.max(
                0,
                parseCleanNum(
                  convertCurrency(appliedPayment, order.currency, settings.baseCurrency, order.exchangeRatesSnapshot),
                ),
              )
            : baseAmount;

        // Resolve payment deposit account reliably (auto-create branch drawer if none exists yet)
        let resolvedAcc: Account | undefined =
          accountId && accountId !== 'none' && isValidFirestoreId(accountId, 64)
            ? accounts.find((a) => a.id === accountId)
            : undefined;
        if (!resolvedAcc && primaryPayAmount > 0) {
          const fallbackAcc = await ensureDefaultBranchAccount(resolvedOrderBranchId);
          if (fallbackAcc) resolvedAcc = fallbackAcc;
        }
        const resolvedAccountId =
          resolvedAcc?.id || (accountId && accountId !== 'none' && isValidFirestoreId(accountId, 64) ? accountId : '');

        if (primaryPayAmount > 0 && !resolvedAccountId) {
          throw new Error(
            lang === 'lo'
              ? 'ຍັງບໍ່ມີບັນຊີຮັບເງິນໃນສາຂານີ້ — ກະລຸນາລອງອີກຄັ້ງ'
              : 'No deposit account found for this branch.',
          );
        }

        // Save parent order status + release table FIRST (with replacement-ID auto-recovery if an old locked order ID blocks update)
        const persistedMainOrder = await createOrUpdatePosOrder(resolvedUpdatedOrder, {
          allowReplacementOnPermissionDenied: true,
          keepTableStatus: wasAlreadyCheckedOut,
        });
        const effectiveMainOrderId = persistedMainOrder.id;

        if (primaryPayAmount > 0 && resolvedAccountId) {
          batch.set(doc(db, 'payments', payId), {
            branchId: persistedMainOrder.branchId,
            orderId: effectiveMainOrderId,
            orderNumber: safeOrderNumber,
            accountId: resolvedAccountId,
            method,
            currency,
            amount: primaryPayAmount,
            exchangeRate: rateFrom,
            baseAmount: Math.max(0.01, primaryPayBase || primaryPayAmount),
            cashTendered: isCash ? Math.max(primaryPayAmount, cleanTendered || primaryPayAmount) : 0,
            changeAmount: Number.isFinite(changeAmount) ? Math.max(0, changeAmount) : 0,
            reference: (reference || '').slice(0, 120),
            status: verified ? 'verified' : 'pending_verification',
            verifiedByUid: verified ? auth.currentUser.uid : '',
            createdByUid: auth.currentUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batchWrites++;
        }

        let totalVerifiedAccDelta = 0;
        let totalCashInBaseDelta = 0;
        const completedSponsored: Order[] = [];

        if (verified) {
          if (resolvedAcc && appliedPayment > 0) {
            totalVerifiedAccDelta += Math.max(
              0,
              parseCleanNum(
                convertCurrency(appliedPayment, order.currency, resolvedAcc.currency, order.exchangeRatesSnapshot),
              ),
            );
          }
          if (isCash && primaryPayAmount > 0) {
            totalCashInBaseDelta += Math.max(0, primaryPayBase || 0);
          }

          // Also settle & record payments for any linked sponsored tables included in this checkout
          for (const sp of sponsoredList) {
            if (parseCleanNum(sp.dueAmount) <= 0 && sp.status === 'completed') continue;
            const validSp = await ensureOrderDocValid(sp, true);
            const spDue = Math.max(0, parseCleanNum(sp.dueAmount));
            const spAmountInPayCur = Math.max(
              0,
              parseCleanNum(convertCurrency(spDue, sp.currency, currency, sp.exchangeRatesSnapshot)),
            );
            const spBaseAmount = Math.max(
              0,
              parseCleanNum(convertCurrency(spDue, sp.currency, settings.baseCurrency, sp.exchangeRatesSnapshot)),
            );
            const safeSpNumber =
              String(validSp.orderNumber || sp.orderNumber || 'POS').trim().slice(0, 40) || 'POS';

            const settledSpDraft: Order = {
              ...validSp,
              paidAmount: Math.max(0, parseCleanNum(sp.netTotal)),
              dueAmount: 0,
              paymentStatus: 'paid',
              status: 'completed',
              paidByOrderId: sp.paidByOrderId || effectiveMainOrderId,
              paidByTableId: sp.paidByTableId || order.tableId || '',
              paidByTableName: sp.paidByTableName || order.tableName || safeOrderNumber,
            };
            const settledSp = await createOrUpdatePosOrder(settledSpDraft, {
              allowReplacementOnPermissionDenied: true,
              keepTableStatus: sp.status === 'completed' || sp.paymentStatus === 'credit',
            });
            completedSponsored.push(settledSp);

            if (spAmountInPayCur > 0 && resolvedAccountId) {
              batch.set(doc(db, 'payments', makeId('pay')), {
                branchId: settledSp.branchId,
                orderId: settledSp.id,
                orderNumber: safeSpNumber,
                accountId: resolvedAccountId,
                method,
                currency,
                amount: spAmountInPayCur,
                exchangeRate: Math.max(0.0001, parseCleanNum(sp.exchangeRatesSnapshot?.[currency]) || rateFrom),
                baseAmount: Math.max(0.01, spBaseAmount || spAmountInPayCur),
                cashTendered: isCash ? spAmountInPayCur : 0,
                changeAmount: 0,
                reference: (reference || `Paid by ${order.tableName || safeOrderNumber}`).slice(0, 120),
                status: 'verified',
                verifiedByUid: auth.currentUser.uid,
                createdByUid: auth.currentUser.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              batchWrites++;
            }

            if (resolvedAcc && spDue > 0) {
              totalVerifiedAccDelta += Math.max(
                0,
                parseCleanNum(convertCurrency(spDue, sp.currency, resolvedAcc.currency, sp.exchangeRatesSnapshot)),
              );
            }
            if (isCash && spBaseAmount > 0) {
              totalCashInBaseDelta += spBaseAmount;
            }
          }

          if (resolvedAcc && Number.isFinite(totalVerifiedAccDelta) && totalVerifiedAccDelta > 0) {
            const accOk = await ensureAccountDocValid(resolvedAcc, persistedMainOrder.branchId);
            if (accOk) {
              batch.update(doc(db, 'accounts', resolvedAcc.id), {
                balance: parseCleanNum(resolvedAcc.balance) + totalVerifiedAccDelta,
                updatedAt: serverTimestamp(),
              });
              batchWrites++;
            }
          }
          if (isCash && Number.isFinite(totalCashInBaseDelta) && totalCashInBaseDelta > 0) {
            const openShift = cashShifts.find(
              (s) =>
                s.branchId === persistedMainOrder.branchId &&
                s.accountId === (resolvedAccountId || accountId) &&
                s.status === 'open',
            );
            if (openShift) {
              const shiftOk = await ensureCashShiftDocValid(openShift);
              if (shiftOk) {
                batch.update(doc(db, 'cashShifts', openShift.id), {
                  cashIn: Math.max(0, parseCleanNum(openShift.cashIn) + totalCashInBaseDelta),
                  expectedCash: parseCleanNum(openShift.expectedCash) + totalCashInBaseDelta,
                  updatedAt: serverTimestamp(),
                });
                batchWrites++;
              }
            }
          }
        }

        if (batchWrites > 0) {
          await batch.commit();
        }

        // Secondary inventory & online order synchronization (non-blocking so receipt still issues cleanly)
        if (willComplete) {
          try {
            await deductRecipeStockForOrder(resolvedUpdatedOrder);
          } catch (stockErr) {
            console.warn('Recipe stock deduction skipped:', stockErr);
          }
        }
        for (const doneSp of completedSponsored) {
          try {
            await deductRecipeStockForOrder(doneSp);
          } catch (stockErr) {
            console.warn('Sponsored stock deduction skipped:', stockErr);
          }
        }

        if (verified && nextPayStatus === 'paid') {
          const linkedOnline = onlineOrders.find(
            (oo) =>
              oo.linkedOrderId === updatedOrder.id ||
              (updatedOrder.source === 'online' && oo.orderNumber === updatedOrder.orderNumber),
          );
          if (linkedOnline && linkedOnline.status !== 'cancelled') {
            try {
              const onlinePatch: Record<string, unknown> = {
                updatedAt: serverTimestamp(),
              };
              if (linkedOnline.paymentStatus !== 'verified') {
                onlinePatch.paymentStatus = 'verified';
              }
              if (linkedOnline.posCustomerConfirmed !== true) {
                onlinePatch.posCustomerConfirmed = true;
              }
              if (willComplete) {
                if (linkedOnline.status !== 'completed') {
                  onlinePatch.status = 'completed';
                }
                if (!linkedOnline.receiptIssued) {
                  onlinePatch.receiptIssued = true;
                  onlinePatch.receiptIssuedAtMs = Date.now();
                }
              } else if (linkedOnline.status === 'completed' && !linkedOnline.receiptIssued) {
                onlinePatch.receiptIssued = true;
                onlinePatch.receiptIssuedAtMs = Date.now();
              }
              if (Object.keys(onlinePatch).length > 1) {
                await updateDoc(doc(db, 'onlineOrders', linkedOnline.id), onlinePatch);
              }
            } catch (onlErr) {
              console.warn('Linked online order payment sync skipped:', onlErr);
            }
          }

          // Accrue member loyalty points, visitCount, favoriteItem & pointHistory when order becomes paid
          if (willComplete && (updatedOrder.customerId || updatedOrder.customerPhone)) {
            const matchedCust = customers.find(
              (c) =>
                (updatedOrder.customerId && c.id === updatedOrder.customerId) ||
                (updatedOrder.customerPhone && c.phone === updatedOrder.customerPhone),
            );
            if (matchedCust) {
              try {
                const netBase = convertCurrency(
                  updatedOrder.netTotal,
                  updatedOrder.currency,
                  settings.baseCurrency,
                  updatedOrder.exchangeRatesSnapshot,
                );
                const earnedPts = computePointsEarned(
                  netBase,
                  settings.baseCurrency,
                  settings.exchangeRates,
                  settings.loyaltyConfig,
                );
                const nextSpent = Math.max(0, (matchedCust.totalSpent || 0) + netBase);
                const nextPts = Math.max(0, (matchedCust.points || 0) + earnedPts);
                const nextLifetime = Math.max(
                  nextPts,
                  (matchedCust.lifetimePoints ?? matchedCust.points ?? 0) + earnedPts,
                );
                const nextVisits = Math.max(1, (matchedCust.visitCount || 0) + 1);
                const nextTier = calculateMemberTier(nextLifetime, settings.loyaltyConfig);
                const firstItem = updatedOrder.items?.[0];
                const favTitle =
                  matchedCust.favoriteItem ||
                  (firstItem ? firstItem.nameLo || firstItem.name : '') ||
                  '';
                const logEntry: MemberPointLog = {
                  id: makeId('plog'),
                  delta: earnedPts,
                  balanceAfter: nextPts,
                  reference: updatedOrder.orderNumber,
                  description: `Earned from POS bill ${updatedOrder.orderNumber}`,
                  createdAtMs: Date.now(),
                };
                const nextHistory = earnedPts > 0
                  ? [logEntry, ...(matchedCust.pointHistory || [])].slice(0, 50)
                  : matchedCust.pointHistory || [];
                await updateDoc(doc(db, 'customers', matchedCust.id), stripUndefined({
                  points: nextPts,
                  lifetimePoints: nextLifetime,
                  visitCount: nextVisits,
                  totalSpent: nextSpent,
                  tier: nextTier,
                  favoriteItem: favTitle.slice(0, 140),
                  pointHistory: nextHistory,
                  updatedAt: serverTimestamp(),
                }));
              } catch (custErr) {
                console.warn('Customer loyalty accrual skipped:', custErr);
              }
            }
          }
        }

        showToast(
          verified
            ? lang === 'lo'
              ? 'ຮັບຊຳລະເງິນສຳເລັດ'
              : 'Payment verified & recorded'
            : lang === 'lo'
              ? 'ບັນທຶກລາຍການໂອນ/QR ລໍຖ້າຢືນຢັນແລ້ວ'
              : 'Payment saved as pending verification',
          'success',
        );
        return resolvedUpdatedOrder;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.WRITE, `payments/${payId}`);
      }
    },
    [accounts, cashShifts, createOrUpdatePosOrder, customers, deductRecipeStockForOrder, ensureAccountDocValid, ensureCashShiftDocValid, ensureDefaultBranchAccount, ensureOrderDocValid, lang, onlineOrders, settings.baseCurrency, settings.exchangeRates, settings.loyaltyConfig, showToast],
  );

  const verifyManualPayment = useCallback(
    async (payment: Payment) => {
      if (!auth.currentUser || payment.status !== 'pending_verification') return;
      const order = orders.find((o) => o.id === payment.orderId);
      const acc = accounts.find((a) => a.id === payment.accountId);
      try {
        if (order) {
          await ensureOrderDocValid(order, false);
        }
        const accOk = acc ? await ensureAccountDocValid(acc, payment.branchId) : false;
        const batch = writeBatch(db);
        batch.update(doc(db, 'payments', payment.id), {
          status: 'verified',
          verifiedByUid: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });

        if (acc && accOk) {
          const accDelta = Math.max(0, parseCleanNum(convertCurrency(payment.amount, payment.currency, acc.currency, settings.exchangeRates)));
          batch.update(doc(db, 'accounts', acc.id), {
            balance: parseCleanNum(acc.balance) + accDelta,
            updatedAt: serverTimestamp(),
          });
        }

        let completedOrder: Order | null = null;
        if (order && order.status !== 'cancelled' && !(order.status === 'completed' && order.paymentStatus === 'paid')) {
          const applied = Math.max(0, parseCleanNum(convertCurrency(payment.amount, payment.currency, order.currency, order.exchangeRatesSnapshot)));
          const cleanNet = Math.max(0, parseCleanNum(order.netTotal));
          const nextPaid = Math.min(cleanNet, Math.max(0, parseCleanNum(order.paidAmount)) + applied);
          const nextDue = Math.max(0, cleanNet - nextPaid);
          const nextPayStatus: Order['paymentStatus'] = nextDue <= 0.01 ? 'paid' : 'partial';
          const willComplete = nextPayStatus === 'paid' && order.status !== 'completed';
          const nextStatus: Order['status'] = willComplete ? 'completed' : order.status;

          batch.update(doc(db, 'orders', order.id), {
            paidAmount: nextPaid,
            dueAmount: nextDue,
            paymentStatus: nextPayStatus,
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });

          if (willComplete) {
            completedOrder = { ...order, paidAmount: nextPaid, dueAmount: nextDue, paymentStatus: nextPayStatus, status: nextStatus };
          }
        }
        await batch.commit();

        if (completedOrder) {
          try {
            await deductRecipeStockForOrder(completedOrder);
          } catch (stockErr) {
            console.warn('Recipe stock deduction skipped after verifyPayment:', stockErr);
          }
          const linkedOnline = onlineOrders.find(
            (oo) =>
              oo.linkedOrderId === completedOrder.id ||
              (completedOrder.source === 'online' && oo.orderNumber === completedOrder.orderNumber),
          );
          if (
            linkedOnline &&
            linkedOnline.paymentStatus !== 'verified' &&
            linkedOnline.status !== 'completed' &&
            linkedOnline.status !== 'cancelled'
          ) {
            try {
              await updateDoc(doc(db, 'onlineOrders', linkedOnline.id), {
                paymentStatus: 'verified',
                updatedAt: serverTimestamp(),
              });
            } catch (onlErr) {
              console.warn('Online order verify sync skipped:', onlErr);
            }
          }
          if (completedOrder.tableId) {
            await safeUpdateTableStatus(
              completedOrder.tableId,
              {
                status: 'cleaning',
                currentOrderId: '',
                actualGuests: 0,
                occupiedAtMs: 0,
                reservation: deleteField(),
              },
              { status: 'cleaning', reservation: undefined },
            );
          }
          if (completedOrder.customerId || completedOrder.customerPhone) {
            const matchedCust = customers.find(
              (c) =>
                (completedOrder!.customerId && c.id === completedOrder!.customerId) ||
                (completedOrder!.customerPhone && c.phone === completedOrder!.customerPhone),
            );
            if (matchedCust) {
              try {
                const netBase = convertCurrency(
                  completedOrder.netTotal,
                  completedOrder.currency,
                  settings.baseCurrency,
                  completedOrder.exchangeRatesSnapshot,
                );
                const earnedPts = computePointsEarned(
                  netBase,
                  settings.baseCurrency,
                  settings.exchangeRates,
                  settings.loyaltyConfig,
                );
                const nextSpent = Math.max(0, (matchedCust.totalSpent || 0) + netBase);
                const nextPts = Math.max(0, (matchedCust.points || 0) + earnedPts);
                const nextLifetime = Math.max(
                  nextPts,
                  (matchedCust.lifetimePoints ?? matchedCust.points ?? 0) + earnedPts,
                );
                const nextVisits = Math.max(1, (matchedCust.visitCount || 0) + 1);
                const nextTier = calculateMemberTier(nextLifetime, settings.loyaltyConfig);
                const firstItem = completedOrder.items?.[0];
                const favTitle =
                  matchedCust.favoriteItem ||
                  (firstItem ? firstItem.nameLo || firstItem.name : '') ||
                  '';
                const logEntry: MemberPointLog = {
                  id: makeId('plog'),
                  delta: earnedPts,
                  balanceAfter: nextPts,
                  reference: completedOrder.orderNumber,
                  description: `Earned from POS bill ${completedOrder.orderNumber}`,
                  createdAtMs: Date.now(),
                };
                const nextHistory = earnedPts > 0
                  ? [logEntry, ...(matchedCust.pointHistory || [])].slice(0, 50)
                  : matchedCust.pointHistory || [];
                await updateDoc(doc(db, 'customers', matchedCust.id), stripUndefined({
                  points: nextPts,
                  lifetimePoints: nextLifetime,
                  visitCount: nextVisits,
                  totalSpent: nextSpent,
                  tier: nextTier,
                  favoriteItem: favTitle.slice(0, 140),
                  pointHistory: nextHistory,
                  updatedAt: serverTimestamp(),
                }));
              } catch (custErr) {
                console.warn('Customer loyalty accrual skipped:', custErr);
              }
            }
          }
        }
        await logAudit(payment.branchId, 'VERIFY_PAYMENT', 'payments', payment.id, `Verified ${payment.amount} ${payment.currency}`);
        showToast(lang === 'lo' ? 'ຢືນຢັນການຮັບເງິນສຳເລັດ' : 'Payment verified', 'success');
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
      }
    },
    [accounts, customers, deductRecipeStockForOrder, ensureAccountDocValid, ensureOrderDocValid, lang, logAudit, onlineOrders, orders, safeUpdateTableStatus, settings.baseCurrency, settings.exchangeRates, settings.loyaltyConfig, showToast],
  );

  const refundOrderPayment = useCallback(
    async (payment: Payment) => {
      if (!auth.currentUser || payment.status !== 'verified') return;
      const order = orders.find((o) => o.id === payment.orderId);
      const acc = accounts.find((a) => a.id === payment.accountId);
      try {
        if (order) {
          await ensureOrderDocValid(order, false);
        }
        const accOk = acc ? await ensureAccountDocValid(acc, payment.branchId) : false;
        const batch = writeBatch(db);
        batch.update(doc(db, 'payments', payment.id), {
          status: 'refunded',
          updatedAt: serverTimestamp(),
        });
        if (acc && accOk) {
          const accDelta = convertCurrency(payment.amount, payment.currency, acc.currency, settings.exchangeRates);
          batch.update(doc(db, 'accounts', acc.id), {
            balance: acc.balance - accDelta,
            updatedAt: serverTimestamp(),
          });
        }
        if (order) {
          const reversed = convertCurrency(payment.amount, payment.currency, order.currency, order.exchangeRatesSnapshot);
          const nextPaid = Math.max(0, order.paidAmount - reversed);
          const nextDue = Math.max(0, order.netTotal - nextPaid);
          batch.update(doc(db, 'orders', order.id), {
            paidAmount: nextPaid,
            dueAmount: nextDue,
            paymentStatus: nextPaid > 0 ? 'partial' : 'unpaid',
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        await logAudit(payment.branchId, 'REFUND_PAYMENT', 'payments', payment.id, `Refunded ${payment.amount} ${payment.currency}`);
        showToast(lang === 'lo' ? 'ຄືນເງິນສຳເລັດ' : 'Payment refunded', 'success');
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
      }
    },
    [accounts, ensureAccountDocValid, ensureOrderDocValid, lang, logAudit, orders, settings.exchangeRates, showToast],
  );

  const updatePayment = useCallback(
    async (
      payment: Payment,
      updates: {
        accountId: string;
        method: Payment['method'];
        currency: CurrencyCode;
        amount: number;
        reference?: string;
        status: Payment['status'];
      },
    ) => {
      if (!auth.currentUser || updates.amount <= 0) return;
      const newRate = settings.exchangeRates[updates.currency] || 1;
      const newBaseAmount = convertCurrency(updates.amount, updates.currency, settings.baseCurrency, settings.exchangeRates);
      const oldAcc = accounts.find((a) => a.id === payment.accountId);
      const newAcc = accounts.find((a) => a.id === updates.accountId);
      const order = orders.find((o) => o.id === payment.orderId);
      const wasVerified = payment.status === 'verified';
      const willVerify = updates.status === 'verified';

      try {
        if (order) {
          await ensureOrderDocValid(order, false);
        }
        if (oldAcc && (wasVerified || willVerify)) await ensureAccountDocValid(oldAcc, payment.branchId);
        if (newAcc && newAcc.id !== oldAcc?.id && willVerify) await ensureAccountDocValid(newAcc, payment.branchId);
        const batch = writeBatch(db);
        batch.update(doc(db, 'payments', payment.id), {
          accountId: updates.accountId,
          method: updates.method,
          currency: updates.currency,
          amount: Number(updates.amount),
          exchangeRate: newRate,
          baseAmount: newBaseAmount,
          reference: (updates.reference || '').trim().slice(0, 120),
          status: updates.status,
          verifiedByUid: willVerify ? payment.verifiedByUid || auth.currentUser.uid : payment.verifiedByUid || '',
          updatedAt: serverTimestamp(),
        });

        if (oldAcc && newAcc && oldAcc.id === newAcc.id) {
          const oldAccDelta = wasVerified
            ? convertCurrency(payment.amount, payment.currency, oldAcc.currency, settings.exchangeRates)
            : 0;
          const newAccDelta = willVerify
            ? convertCurrency(updates.amount, updates.currency, newAcc.currency, settings.exchangeRates)
            : 0;
          const diff = newAccDelta - oldAccDelta;
          if (diff !== 0) {
            batch.update(doc(db, 'accounts', oldAcc.id), {
              balance: oldAcc.balance + diff,
              updatedAt: serverTimestamp(),
            });
          }
          const oldShiftCash = wasVerified && payment.method === 'cash' ? payment.baseAmount : 0;
          const newShiftCash = willVerify && updates.method === 'cash' ? newBaseAmount : 0;
          const cashDiff = newShiftCash - oldShiftCash;
          if (cashDiff !== 0) {
            const openShift = cashShifts.find(
              (s) => s.branchId === payment.branchId && s.accountId === oldAcc.id && s.status === 'open',
            );
            if (openShift) {
              batch.update(doc(db, 'cashShifts', openShift.id), {
                cashIn: Math.max(0, (openShift.cashIn || 0) + cashDiff),
                expectedCash: openShift.expectedCash + cashDiff,
                updatedAt: serverTimestamp(),
              });
            }
          }
        } else {
          if (oldAcc && wasVerified) {
            const oldAccDelta = convertCurrency(payment.amount, payment.currency, oldAcc.currency, settings.exchangeRates);
            batch.update(doc(db, 'accounts', oldAcc.id), {
              balance: oldAcc.balance - oldAccDelta,
              updatedAt: serverTimestamp(),
            });
            if (payment.method === 'cash') {
              const oldShift = cashShifts.find(
                (s) => s.branchId === payment.branchId && s.accountId === oldAcc.id && s.status === 'open',
              );
              if (oldShift) {
                batch.update(doc(db, 'cashShifts', oldShift.id), {
                  cashIn: Math.max(0, (oldShift.cashIn || 0) - payment.baseAmount),
                  expectedCash: oldShift.expectedCash - payment.baseAmount,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
          if (newAcc && willVerify) {
            const newAccDelta = convertCurrency(updates.amount, updates.currency, newAcc.currency, settings.exchangeRates);
            batch.update(doc(db, 'accounts', newAcc.id), {
              balance: newAcc.balance + newAccDelta,
              updatedAt: serverTimestamp(),
            });
            if (updates.method === 'cash') {
              const newShift = cashShifts.find(
                (s) => s.branchId === payment.branchId && s.accountId === newAcc.id && s.status === 'open',
              );
              if (newShift) {
                batch.update(doc(db, 'cashShifts', newShift.id), {
                  cashIn: (newShift.cashIn || 0) + newBaseAmount,
                  expectedCash: newShift.expectedCash + newBaseAmount,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }

        if (order) {
          const oldOrdApplied = wasVerified
            ? convertCurrency(payment.amount, payment.currency, order.currency, order.exchangeRatesSnapshot)
            : 0;
          const newOrdApplied = willVerify
            ? convertCurrency(updates.amount, updates.currency, order.currency, order.exchangeRatesSnapshot)
            : 0;
          const nextPaid = Math.max(0, Math.min(order.netTotal, order.paidAmount + (newOrdApplied - oldOrdApplied)));
          const nextDue = Math.max(0, order.netTotal - nextPaid);
          const nextPayStatus: Order['paymentStatus'] =
            nextDue <= 0.01
              ? 'paid'
              : nextPaid > 0
                ? 'partial'
                : updates.status === 'pending_verification'
                  ? 'pending_verification'
                  : 'unpaid';
          batch.update(doc(db, 'orders', order.id), {
            paidAmount: nextPaid,
            dueAmount: nextDue,
            paymentStatus: nextPayStatus,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        await logAudit(
          payment.branchId,
          'UPDATE_PAYMENT',
          'payments',
          payment.id,
          `${payment.orderNumber}: ${payment.amount} ${payment.currency} (${payment.status}) -> ${updates.amount} ${updates.currency} (${updates.status})`,
        );
        showToast(lang === 'lo' ? 'ແກ້ໄຂລາຍການຊຳລະເງິນສຳເລັດ' : 'Payment updated', 'success');
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.id}`);
      }
    },
    [accounts, cashShifts, ensureAccountDocValid, ensureOrderDocValid, lang, logAudit, orders, settings.baseCurrency, settings.exchangeRates, showToast],
  );

  const deletePayment = useCallback(
    async (payment: Payment) => {
      if (!auth.currentUser) return;
      const order = orders.find((o) => o.id === payment.orderId);
      const acc = accounts.find((a) => a.id === payment.accountId);
      try {
        if (order && payment.status === 'verified') {
          await ensureOrderDocValid(order, false);
        }
        const accOk = acc && payment.status === 'verified' ? await ensureAccountDocValid(acc, payment.branchId) : false;
        const batch = writeBatch(db);
        if (payment.status === 'verified') {
          if (acc && accOk) {
            const accDelta = convertCurrency(payment.amount, payment.currency, acc.currency, settings.exchangeRates);
            batch.update(doc(db, 'accounts', acc.id), {
              balance: acc.balance - accDelta,
              updatedAt: serverTimestamp(),
            });
          }
          if (payment.method === 'cash') {
            const openShift = cashShifts.find(
              (s) => s.branchId === payment.branchId && s.accountId === payment.accountId && s.status === 'open',
            );
            if (openShift && (await ensureCashShiftDocValid(openShift))) {
              batch.update(doc(db, 'cashShifts', openShift.id), {
                cashIn: Math.max(0, (openShift.cashIn || 0) - payment.baseAmount),
                expectedCash: openShift.expectedCash - payment.baseAmount,
                updatedAt: serverTimestamp(),
              });
            }
          }
          if (order) {
            const reversed = convertCurrency(payment.amount, payment.currency, order.currency, order.exchangeRatesSnapshot);
            const nextPaid = Math.max(0, order.paidAmount - reversed);
            const nextDue = Math.max(0, order.netTotal - nextPaid);
            batch.update(doc(db, 'orders', order.id), {
              paidAmount: nextPaid,
              dueAmount: nextDue,
              paymentStatus: nextDue <= 0.01 ? 'paid' : nextPaid > 0 ? 'partial' : 'unpaid',
              updatedAt: serverTimestamp(),
            });
          }
        }
        batch.delete(doc(db, 'payments', payment.id));
        await batch.commit();
        await logAudit(
          payment.branchId,
          'DELETE_PAYMENT',
          'payments',
          payment.id,
          `Deleted ${payment.orderNumber}: ${payment.amount} ${payment.currency}`,
        );
        showToast(lang === 'lo' ? 'ລົບລາຍການຊຳລະເງິນສຳເລັດ' : 'Payment deleted', 'success');
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.DELETE, `payments/${payment.id}`);
      }
    },
    [accounts, cashShifts, ensureAccountDocValid, ensureCashShiftDocValid, ensureOrderDocValid, lang, logAudit, orders, settings.exchangeRates, showToast],
  );

  const voidOrderItem = useCallback(
    async (order: Order, lineId: string, reason: string): Promise<Order> => {
      const nextItems = order.items.map((it) =>
        it.lineId === lineId ? { ...it, voided: true, voidReason: reason } : it,
      );
      const promoDisc = order.promoDiscountAmount || 0;
      const manualDisc = Math.max(0, (order.discountAmount || 0) - promoDisc);
      const fin = computeOrderFinancials({
        items: nextItems,
        promoDiscountAmount: promoDisc,
        manualDiscountAmount: manualDisc,
        serviceChargeRate: settings.serviceChargeRate,
        taxRate: settings.taxRate,
        paidAmount: order.paidAmount,
        currency: order.currency,
        baseCurrency: settings.baseCurrency,
        rates: order.exchangeRatesSnapshot,
      });
      const updated: Order = { ...order, items: nextItems, promoDiscountAmount: promoDisc, ...fin };
      await createOrUpdatePosOrder(updated);
      await logAudit(order.branchId, 'VOID_ITEM', 'orders', order.id, `Line ${lineId} voided: ${reason}`);
      return updated;
    },
    [createOrUpdatePosOrder, logAudit, settings.baseCurrency, settings.serviceChargeRate, settings.taxRate],
  );

  const cancelPosOrder = useCallback(
    async (order: Order, reason?: string): Promise<boolean> => {
      if (!auth.currentUser) return false;
      if (parseCleanNum(order.paidAmount) > 0.01) {
        showToast(
          lang === 'lo'
            ? 'ບິນນີ້ມີການຮັບຊຳລະເງິນແລ້ວ ກະລຸນາໃຊ້ໂໝດ Void ບິນດ້ວຍ PIN ຜູ້ຈັດການ'
            : 'Order already has recorded payments. Use Manager-PIN Void Bill to refund & cancel.',
          'error',
        );
        return false;
      }

      const cleanReason = (reason || (lang === 'lo' ? 'ຍົກເລີກບິນຈາກໜ້າ POS' : 'Cancelled from POS')).slice(0, 200);
      try {
        await createOrUpdatePosOrder(
          {
            ...order,
            status: 'cancelled',
            isHeld: false,
            heldAtMs: 0,
            voidReason: cleanReason,
            voidedByUid: auth.currentUser.uid,
          },
          { keepTableStatus: true, allowReplacementOnPermissionDenied: true },
        );

        // Cancel any active kitchen tickets linked to this order
        const linkedTickets = kitchenTickets.filter((t) => t.orderId === order.id && t.status !== 'cancelled');
        for (const t of linkedTickets) {
          try {
            await updateDoc(doc(db, 'kitchenTickets', t.id), {
              status: 'cancelled',
              updatedAt: serverTimestamp(),
            });
          } catch (ktErr) {
            console.warn('Cancel ticket skipped:', ktErr);
          }
        }

        // Release dining table if attached (non-blocking if table doc missing or legacy)
        if (order.tableId) {
          await safeUpdateTableStatus(
            order.tableId,
            {
              status: 'available',
              currentOrderId: '',
              actualGuests: 0,
              occupiedAtMs: 0,
              reservation: deleteField(),
            },
            { status: 'available', reservation: undefined },
          );
        }

        // Cancel linked reservation if open/confirmed/seated
        if (order.reservationId) {
          const resObj = tableReservations.find((r) => r.id === order.reservationId);
          if (resObj && resObj.status !== 'completed' && resObj.status !== 'cancelled') {
            try {
              const resRef = doc(db, 'tableReservations', resObj.id);
              if ((await getDoc(resRef)).exists()) {
                await updateDoc(resRef, {
                  status: 'cancelled',
                  updatedAt: serverTimestamp(),
                });
              }
              const slotRef = doc(db, 'publicTableSlots', resObj.id);
              if ((await getDoc(slotRef)).exists()) {
                await updateDoc(slotRef, {
                  status: 'cancelled',
                  updatedAt: serverTimestamp(),
                });
              }
            } catch (resErr) {
              console.warn('Reservation cancel sync skipped:', resErr);
            }
          }
        }

        await logAudit(order.branchId || 'all', 'CANCEL_ORDER', 'orders', order.id, `Cancelled ${order.orderNumber}: ${cleanReason}`);
        showToast(
          lang === 'lo' ? `ຍົກເລີກບິນ ${order.orderNumber} ແລ້ວ` : `Cancelled bill ${order.orderNumber}`,
          'success',
        );
        return true;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [createOrUpdatePosOrder, kitchenTickets, lang, logAudit, safeUpdateTableStatus, showToast, tableReservations],
  );

  const holdPosOrder = useCallback(
    async (order: Order, held: boolean): Promise<Order> => {
      const updated: Order = {
        ...order,
        isHeld: held,
        heldAtMs: held ? Date.now() : 0,
      };
      const saved = await createOrUpdatePosOrder(updated, { keepTableStatus: true });
      await logAudit(
        saved.branchId,
        held ? 'HOLD_ORDER' : 'RESUME_HELD_ORDER',
        'orders',
        saved.id,
        `${held ? 'Held' : 'Resumed'} ${saved.orderNumber}`,
      );
      showToast(
        held
          ? lang === 'lo'
            ? `ພັກອໍເດີ ${saved.orderNumber} ໄວ້ແລ້ວ`
            : `Order ${saved.orderNumber} placed on hold`
          : lang === 'lo'
            ? `ເອີ້ນຄືນອໍເດີ ${saved.orderNumber} ແລ້ວ`
            : `Resumed order ${saved.orderNumber}`,
        'success',
      );
      return saved;
    },
    [createOrUpdatePosOrder, lang, logAudit, showToast],
  );

  const recordCreditOrder = useCallback(
    async (params: {
      order: Order;
      customerName: string;
      customerPhone?: string;
      dueDate?: string;
      note?: string;
      authorizedBy?: string;
    }): Promise<Order> => {
      if (!auth.currentUser) throw new Error(lang === 'lo' ? 'ກະລຸນາເຂົ້າສູ່ລະບົບກ່ອນ' : 'Authentication required');
      const { order, customerName, customerPhone, dueDate, note, authorizedBy } = params;
      const cleanCustName = customerName.trim().slice(0, 120);
      const cleanCustPhone = (customerPhone || order.customerPhone || '').trim().slice(0, 40);
      const cleanDueDate = (dueDate || '').trim().slice(0, 20);
      const cleanNote = (note || '').trim().slice(0, 240);
      const cleanPaid = Math.max(0, parseCleanNum(order.paidAmount));
      const cleanNet = Math.max(0, parseCleanNum(order.netTotal));
      const cleanDue = Math.max(0, cleanNet - cleanPaid);
      const updatedOrder: Order = {
        ...order,
        customerName: cleanCustName,
        customerPhone: cleanCustPhone,
        creditCustomerName: cleanCustName,
        creditCustomerPhone: cleanCustPhone,
        creditDueDate: cleanDueDate,
        creditNote: cleanNote,
        isHeld: false,
        heldAtMs: 0,
        status: 'completed',
        paymentStatus: 'credit',
        paidAmount: cleanPaid,
        dueAmount: cleanDue,
        voidAuthorizedBy: (authorizedBy || '').slice(0, 80),
      };

      const savedOrder = await createOrUpdatePosOrder(updatedOrder, {
        allowReplacementOnPermissionDenied: true,
      });
      try {
        await deductRecipeStockForOrder(savedOrder);
      } catch (stockErr) {
        console.warn('Credit order stock deduction skipped:', stockErr);
      }
      await logAudit(
        savedOrder.branchId,
        'CREDIT_ORDER',
        'orders',
        savedOrder.id,
        `Credit bill ${savedOrder.orderNumber} (${cleanCustName}): due ${savedOrder.dueAmount} ${savedOrder.currency}`,
      );
      showToast(
        lang === 'lo'
          ? `ບັນທຶກບິນຕິດໜີ້ ${savedOrder.orderNumber} (${cleanCustName}) ສຳເລັດ`
          : `Saved credit bill ${savedOrder.orderNumber} for ${cleanCustName}`,
        'success',
      );
      return savedOrder;
    },
    [createOrUpdatePosOrder, deductRecipeStockForOrder, lang, logAudit, showToast],
  );

  const settleCreditOrder = useCallback(
    async (params: {
      order: Order;
      accountId: string;
      method: 'cash' | 'bank_transfer' | 'qr';
      currency: CurrencyCode;
      amount: number;
      reference?: string;
    }): Promise<Order> => {
      if (!auth.currentUser) throw new Error(lang === 'lo' ? 'ກະລຸນາເຂົ້າສູ່ລະບົບກ່ອນ' : 'Authentication required');
      const { order, accountId, method, currency, amount, reference } = params;
      const cleanAmount = Math.max(0, parseCleanNum(amount));
      const rateFrom = Math.max(0.0001, parseCleanNum(order.exchangeRatesSnapshot?.[currency]) || 1);
      const amountInOrderCur = Math.max(
        0,
        parseCleanNum(convertCurrency(cleanAmount, currency, order.currency, order.exchangeRatesSnapshot)),
      );
      const baseAmount = Math.max(
        0,
        parseCleanNum(convertCurrency(cleanAmount, currency, settings.baseCurrency, order.exchangeRatesSnapshot)),
      );
      const cleanDue = Math.max(0, parseCleanNum(order.dueAmount));
      const cleanNet = Math.max(0, parseCleanNum(order.netTotal));
      const cleanPaid = Math.max(0, parseCleanNum(order.paidAmount));
      const applied = Math.min(cleanDue, amountInOrderCur);
      const nextPaid = Math.min(cleanNet, cleanPaid + applied);
      const nextDue = Math.max(0, cleanNet - nextPaid);
      const isPaidOff = nextDue <= 0.01;
      const nextPayStatus: Order['paymentStatus'] = isPaidOff ? 'paid' : 'credit';

      try {
        const validOrder = await ensureOrderDocValid(order, true);
        let acc = accounts.find((a) => a.id === accountId);
        if (!acc) {
          const fallbackAcc = await ensureDefaultBranchAccount(validOrder.branchId);
          if (fallbackAcc) acc = fallbackAcc;
        }
        const resolvedAccountId = acc?.id || accountId;
        const safeOrderNumber = String(validOrder.orderNumber || order.orderNumber || 'POS').trim().slice(0, 40) || 'POS';

        const batch = writeBatch(db);
        const payId = makeId('pay');
        batch.set(doc(db, 'payments', payId), {
          branchId: validOrder.branchId,
          orderId: order.id,
          orderNumber: safeOrderNumber,
          accountId: resolvedAccountId,
          method,
          currency,
          amount: cleanAmount,
          exchangeRate: rateFrom,
          baseAmount: Math.max(0.01, baseAmount || cleanAmount),
          cashTendered: method === 'cash' ? cleanAmount : 0,
          changeAmount: 0,
          reference: (reference || `Credit Settlement ${safeOrderNumber}`).slice(0, 120),
          status: 'verified',
          verifiedByUid: auth.currentUser.uid,
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (acc && applied > 0) {
          const accOk = await ensureAccountDocValid(acc, validOrder.branchId);
          if (accOk) {
            const accDelta = Math.max(
              0,
              parseCleanNum(convertCurrency(applied, order.currency, acc.currency, order.exchangeRatesSnapshot)),
            );
            batch.update(doc(db, 'accounts', acc.id), {
              balance: parseCleanNum(acc.balance) + accDelta,
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (method === 'cash' && baseAmount > 0) {
          const openShift = cashShifts.find(
            (s) => s.branchId === validOrder.branchId && s.accountId === resolvedAccountId && s.status === 'open',
          );
          if (openShift && (await ensureCashShiftDocValid(openShift))) {
            batch.update(doc(db, 'cashShifts', openShift.id), {
              cashIn: Math.max(0, parseCleanNum(openShift.cashIn) + baseAmount),
              expectedCash: parseCleanNum(openShift.expectedCash) + baseAmount,
              updatedAt: serverTimestamp(),
            });
          }
        }

        batch.update(
          doc(db, 'orders', order.id),
          stripUndefined({
            paidAmount: nextPaid,
            dueAmount: nextDue,
            paymentStatus: nextPayStatus,
            creditSettledAtMs: isPaidOff ? Date.now() : 0,
            updatedAt: serverTimestamp(),
          }),
        );

        await batch.commit();
        await logAudit(
          validOrder.branchId,
          'SETTLE_CREDIT',
          'orders',
          order.id,
          `Settled ${cleanAmount} ${currency} for ${safeOrderNumber} (${nextPayStatus})`,
        );
        showToast(
          isPaidOff
            ? lang === 'lo'
              ? `ຊຳລະໜີ້ ${safeOrderNumber} ຄົບແລ້ວ`
              : `Credit bill ${safeOrderNumber} paid in full`
            : lang === 'lo'
              ? `ຮັບຊຳລະໜີ້ບາງສ່ວນ ${safeOrderNumber} ແລ້ວ`
              : `Recorded partial credit payment for ${safeOrderNumber}`,
          'success',
        );
        return {
          ...validOrder,
          paidAmount: nextPaid,
          dueAmount: nextDue,
          paymentStatus: nextPayStatus,
          creditSettledAtMs: isPaidOff ? Date.now() : order.creditSettledAtMs,
        };
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [accounts, cashShifts, ensureAccountDocValid, ensureCashShiftDocValid, ensureDefaultBranchAccount, ensureOrderDocValid, lang, logAudit, settings.baseCurrency, showToast],
  );

  const voidCompletedOrder = useCallback(
    async (order: Order, reason: string, authorizedBy: string): Promise<boolean> => {
      if (!auth.currentUser) return false;
      const cleanReason = (reason || (lang === 'lo' ? 'ຍົກເລີກບິນໂດຍຜູ້ຈັດການ' : 'Voided with Manager PIN')).slice(0, 220);
      try {
        await ensureOrderDocValid(order, false);
        const linkedPayments = payments.filter((p) => p.orderId === order.id && p.status === 'verified');
        const batch = writeBatch(db);
        let hasBatchWrites = false;

        // Track cumulative balance & cash-shift deltas by ID in case multiple payments hit same account/shift
        const accDeltaMap: Record<string, number> = {};
        const shiftDeltaMap: Record<string, number> = {};

        for (const p of linkedPayments) {
          batch.update(doc(db, 'payments', p.id), {
            status: 'refunded',
            updatedAt: serverTimestamp(),
          });
          hasBatchWrites = true;
          const acc = accounts.find((a) => a.id === p.accountId);
          if (acc) {
            const delta = convertCurrency(p.amount, p.currency, acc.currency, settings.exchangeRates);
            accDeltaMap[acc.id] = (accDeltaMap[acc.id] || 0) + delta;
          }
          if (p.method === 'cash') {
            const openShift = cashShifts.find(
              (s) => s.branchId === p.branchId && s.accountId === p.accountId && s.status === 'open',
            );
            if (openShift) {
              shiftDeltaMap[openShift.id] = (shiftDeltaMap[openShift.id] || 0) + p.baseAmount;
            }
          }
        }

        for (const [accId, delta] of Object.entries(accDeltaMap)) {
          const acc = accounts.find((a) => a.id === accId);
          if (acc && delta > 0 && (await ensureAccountDocValid(acc, order.branchId))) {
            batch.update(doc(db, 'accounts', acc.id), {
              balance: acc.balance - delta,
              updatedAt: serverTimestamp(),
            });
          }
        }

        for (const [shiftId, cashRev] of Object.entries(shiftDeltaMap)) {
          const s = cashShifts.find((x) => x.id === shiftId);
          if (s && cashRev > 0 && (await ensureCashShiftDocValid(s))) {
            batch.update(doc(db, 'cashShifts', s.id), {
              cashIn: Math.max(0, (s.cashIn || 0) - cashRev),
              expectedCash: s.expectedCash - cashRev,
              updatedAt: serverTimestamp(),
            });
          }
        }

        batch.update(doc(db, 'orders', order.id), {
          status: 'cancelled',
          voidReason: cleanReason,
          voidedByUid: auth.currentUser.uid,
          voidAuthorizedBy: authorizedBy.slice(0, 80),
          updatedAt: serverTimestamp(),
        });
        hasBatchWrites = true;

        if (hasBatchWrites) {
          await batch.commit();
        }

        // Restore recipe stock if order had already deducted stock (was completed)
        if (order.status === 'completed') {
          try {
            await restoreRecipeStockForOrder(order);
          } catch (stockErr) {
            console.warn('Void stock restore skipped:', stockErr);
          }
        }

        // Cancel active KDS tickets
        const linkedTickets = kitchenTickets.filter((t) => t.orderId === order.id && t.status !== 'cancelled');
        for (const t of linkedTickets) {
          try {
            await updateDoc(doc(db, 'kitchenTickets', t.id), {
              status: 'cancelled',
              updatedAt: serverTimestamp(),
            });
          } catch (ktErr) {
            console.warn('Void cancel ticket skipped:', ktErr);
          }
        }

        // Release dining table if still linked to this order
        if (order.tableId) {
          const tblObj = tables.find((t) => t.id === order.tableId);
          if (tblObj && tblObj.currentOrderId === order.id) {
            await safeUpdateTableStatus(
              tblObj.id,
              {
                status: 'available',
                currentOrderId: '',
                actualGuests: 0,
                occupiedAtMs: 0,
                reservation: deleteField(),
              },
              { status: 'available', reservation: undefined },
            );
          }
        }

        await logAudit(
          order.branchId,
          'VOID_COMPLETED_ORDER',
          'orders',
          order.id,
          `Voided ${order.orderNumber} (${cleanReason}) [PIN:${authorizedBy}]`,
        );
        showToast(
          lang === 'lo' ? `ຍົກເລີກບິນ ${order.orderNumber} & ຄືນສາງແລ້ວ` : `Voided ${order.orderNumber} & reversed records`,
          'success',
        );
        return true;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [
      accounts,
      cashShifts,
      ensureAccountDocValid,
      ensureCashShiftDocValid,
      ensureOrderDocValid,
      kitchenTickets,
      lang,
      logAudit,
      payments,
      restoreRecipeStockForOrder,
      safeUpdateTableStatus,
      settings.exchangeRates,
      showToast,
      tables,
    ],
  );

  const moveOrderToTable = useCallback(
    async (order: Order, targetTable: DiningTable) => {
      if (targetTable.status !== 'available') return;
      const oldTableId = order.tableId;
      const oldTbl = oldTableId ? tables.find((t) => t.id === oldTableId) : undefined;
      const keepGuests = Math.max(1, Number(order.guestCount || oldTbl?.actualGuests || 1));
      const keepOccupiedAt = Number(oldTbl?.occupiedAtMs || order.createdAtMs || Date.now());
      const updatedOrder: Order = {
        ...order,
        orderType: 'dine_in',
        tableId: targetTable.id,
        tableName: targetTable.name,
        guestCount: keepGuests,
      };
      await createOrUpdatePosOrder(updatedOrder, { keepTableStatus: true });
      if (oldTableId) {
        await safeUpdateTableStatus(
          oldTableId,
          {
            status: 'available',
            currentOrderId: '',
            actualGuests: 0,
            occupiedAtMs: 0,
          },
          { status: 'available', reservation: undefined },
        );
      }
      const nextTblStatus: DiningTable['status'] = order.paymentStatus === 'partial' ? 'billing' : 'occupied';
      await safeUpdateTableStatus(
        targetTable.id,
        {
          status: nextTblStatus,
          currentOrderId: order.id,
          actualGuests: keepGuests,
          occupiedAtMs: keepOccupiedAt,
        },
        { status: nextTblStatus },
      );
      await logAudit(order.branchId, 'MOVE_TABLE', 'orders', order.id, `Moved to ${targetTable.name}`);
      showToast(lang === 'lo' ? `ຍ້າຍໄປໂຕະ ${targetTable.name} ສຳເລັດ` : `Moved to ${targetTable.name}`, 'success');
    },
    [createOrUpdatePosOrder, lang, logAudit, safeUpdateTableStatus, showToast, tables],
  );

  const splitOrderItems = useCallback(
    async (
      sourceOrder: Order,
      lineIdsToSplit: string[],
      payer?: { orderId?: string; tableId: string; tableName: string; note?: string },
    ) => {
      if (!auth.currentUser || lineIdsToSplit.length === 0) return;
      const movingItems = sourceOrder.items.filter((i) => lineIdsToSplit.includes(i.lineId));
      const stayingItems = sourceOrder.items.filter((i) => !lineIdsToSplit.includes(i.lineId));
      if (movingItems.length === 0 || stayingItems.length === 0) return;

      const stayPromoDisc = sourceOrder.promoDiscountAmount || 0;
      const stayManualDisc = Math.max(0, (sourceOrder.discountAmount || 0) - stayPromoDisc);
      const finStay = computeOrderFinancials({
        items: stayingItems,
        promoDiscountAmount: stayPromoDisc,
        manualDiscountAmount: stayManualDisc,
        serviceChargeRate: settings.serviceChargeRate,
        taxRate: settings.taxRate,
        paidAmount: sourceOrder.paidAmount,
        currency: sourceOrder.currency,
        baseCurrency: settings.baseCurrency,
        rates: sourceOrder.exchangeRatesSnapshot,
      });
      const finMove = computeOrderFinancials({
        items: movingItems,
        promoDiscountAmount: 0,
        manualDiscountAmount: 0,
        serviceChargeRate: settings.serviceChargeRate,
        taxRate: settings.taxRate,
        paidAmount: 0,
        currency: sourceOrder.currency,
        baseCurrency: settings.baseCurrency,
        rates: sourceOrder.exchangeRatesSnapshot,
      });

      await createOrUpdatePosOrder({ ...sourceOrder, items: stayingItems, ...finStay });
      const newOrder: Order = {
        ...sourceOrder,
        id: makeId('ord'),
        orderNumber: `${sourceOrder.orderNumber}-B`,
        items: movingItems,
        ...finMove,
        status: 'sent',
        paymentStatus: 'unpaid',
        paidByOrderId: payer?.orderId || '',
        paidByTableId: payer?.tableId || '',
        paidByTableName: payer?.tableName || '',
        sponsoredNote: payer?.note || '',
        createdAtMs: Date.now(),
      };
      await createOrUpdatePosOrder(newOrder);
      if (sourceOrder.tableId) {
        await safeUpdateTableStatus(sourceOrder.tableId, { currentOrderId: sourceOrder.id });
      }
      await logAudit(
        sourceOrder.branchId,
        'SPLIT_BILL',
        'orders',
        sourceOrder.id,
        `Split ${movingItems.length} items -> ${newOrder.orderNumber}${payer ? ` (paid by ${payer.tableName})` : ''}`,
      );
      showToast(
        payer
          ? lang === 'lo'
            ? `ແຍກບິນສຳເລັດ · ຈ່າຍໂດຍ ${payer.tableName}`
            : `Bill split · Paid by ${payer.tableName}`
          : lang === 'lo'
            ? 'ແຍກບິນສຳເລັດ'
            : 'Bill split successfully',
        'success',
      );
    },
    [createOrUpdatePosOrder, lang, logAudit, safeUpdateTableStatus, settings.baseCurrency, settings.serviceChargeRate, settings.taxRate, showToast],
  );

  const assignOrderSponsor = useCallback(
    async (
      targetOrder: Order,
      sponsor: { orderId?: string; tableId: string; tableName: string; note?: string } | null,
    ): Promise<Order> => {
      const updated: Order = {
        ...targetOrder,
        paidByOrderId: sponsor?.orderId || '',
        paidByTableId: sponsor?.tableId || '',
        paidByTableName: sponsor?.tableName || '',
        sponsoredNote: sponsor?.note || '',
      };
      await createOrUpdatePosOrder(updated);
      await logAudit(
        targetOrder.branchId,
        sponsor ? 'ASSIGN_SPONSOR_TABLE' : 'CLEAR_SPONSOR_TABLE',
        'orders',
        targetOrder.id,
        sponsor ? `Sponsored/Paid by ${sponsor.tableName} (${sponsor.tableId})` : 'Removed sponsor payer',
      );
      showToast(
        sponsor
          ? lang === 'lo'
            ? `ກຳນົດໃຫ້ ${sponsor.tableName} ເປັນຜູ້ຈ່າຍແລ້ວ (ກິນຟຣີມີຜູ້ຈ່າຍ)`
            : `Assigned ${sponsor.tableName} as payer (Free meal / sponsored)`
          : lang === 'lo'
            ? 'ຍົກເລີກຜູ້ຈ່າຍແທນແລ້ວ'
            : 'Removed payer table link',
        'success',
      );
      return updated;
    },
    [createOrUpdatePosOrder, lang, logAudit, showToast],
  );

  const mergeOrders = useCallback(
    async (primaryOrder: Order, secondaryOrder: Order) => {
      if (primaryOrder.id === secondaryOrder.id) return;
      const mergedItems = [...primaryOrder.items, ...secondaryOrder.items];
      const mergedPromoDisc = (primaryOrder.promoDiscountAmount || 0) + (secondaryOrder.promoDiscountAmount || 0);
      const mergedManualDisc =
        Math.max(0, (primaryOrder.discountAmount || 0) - (primaryOrder.promoDiscountAmount || 0)) +
        Math.max(0, (secondaryOrder.discountAmount || 0) - (secondaryOrder.promoDiscountAmount || 0));
      const fin = computeOrderFinancials({
        items: mergedItems,
        promoDiscountAmount: mergedPromoDisc,
        manualDiscountAmount: mergedManualDisc,
        serviceChargeRate: settings.serviceChargeRate,
        taxRate: settings.taxRate,
        paidAmount: primaryOrder.paidAmount + secondaryOrder.paidAmount,
        currency: primaryOrder.currency,
        baseCurrency: settings.baseCurrency,
        rates: primaryOrder.exchangeRatesSnapshot,
      });
      await createOrUpdatePosOrder({
        ...primaryOrder,
        items: mergedItems,
        promoDiscountAmount: mergedPromoDisc,
        ...fin,
      });
      await ensureOrderDocValid(secondaryOrder, false);
      await updateDoc(doc(db, 'orders', secondaryOrder.id), {
        status: 'cancelled',
        voidReason: `Merged into ${primaryOrder.orderNumber}`,
        updatedAt: serverTimestamp(),
      });
      if (secondaryOrder.tableId) {
        await safeUpdateTableStatus(
          secondaryOrder.tableId,
          {
            status: 'available',
            currentOrderId: '',
            actualGuests: 0,
            occupiedAtMs: 0,
          },
          { status: 'available', reservation: undefined },
        );
      }
      await logAudit(primaryOrder.branchId, 'MERGE_BILLS', 'orders', primaryOrder.id, `Merged ${secondaryOrder.orderNumber}`);
      showToast(lang === 'lo' ? 'ລວມບິນສຳເລັດ' : 'Bills merged successfully', 'success');
    },
    [createOrUpdatePosOrder, ensureOrderDocValid, lang, logAudit, safeUpdateTableStatus, settings.baseCurrency, settings.serviceChargeRate, settings.taxRate, showToast],
  );

  const syncOfflineQueue = useCallback(async (): Promise<number> => {
    if (!isOnline || !auth.currentUser || offlineQueue.length === 0) return 0;
    let synced = 0;
    const remaining: Order[] = [];
    for (const qOrder of offlineQueue) {
      try {
        await createOrUpdatePosOrder(qOrder);
        synced++;
      } catch {
        remaining.push(qOrder);
      }
    }
    setOfflineQueue(remaining);
    if (synced > 0) {
      showToast(lang === 'lo' ? `Sync ອໍເດີອອບໄລນ໌ ${synced} ລາຍການສຳເລັດ` : `Synced ${synced} offline orders`, 'success');
    }
    return synced;
  }, [createOrUpdatePosOrder, isOnline, lang, offlineQueue, showToast]);

  // Customer Online Ordering
  const placePublicOnlineOrder = useCallback(
    async (params: {
      branchId: string;
      orderType: 'pickup' | 'delivery';
      customerName: string;
      customerPhone: string;
      deliveryVillage?: string;
      deliveryDistrict?: string;
      deliveryAddress?: string;
      note?: string;
      items: OrderLineItem[];
      paymentMethod: 'cash' | 'bank_transfer' | 'qr';
      paymentReference?: string;
    }): Promise<OnlineOrder> => {
      const cleanName = params.customerName.trim().slice(0, 120);
      const cleanPhone = params.customerPhone.trim().slice(0, 40);
      const cleanItems = params.items.filter((it) => !it.voided && it.qty > 0).slice(0, 50);
      if (!params.branchId || !cleanName || cleanPhone.length < 4 || cleanItems.length === 0) {
        throw new Error(
          lang === 'lo'
            ? 'ຂໍ້ມູນການສັ່ງບໍ່ຄົບຖ້ວນ: ກະລຸນາໃສ່ຊື່, ເບີໂທ (ຢ່າງໜ້ອຍ 4 ຕົວເລກ) ແລະ ເລືອກເມນູກ່ອນ'
            : 'Invalid order details: name, 4+ digit phone, and at least one item are required',
        );
      }

      const id = makeId('onl');
      const orderNumber = `WEB-${Date.now().toString().slice(-6)}`;
      const subtotal = cleanItems.reduce((s, i) => s + i.qty * (i.unitPrice + i.modifierDelta), 0);
      const paymentStatus: OnlineOrder['paymentStatus'] =
        params.paymentMethod === 'cash' ? 'unpaid' : 'pending_verification';

      const payload = {
        orderNumber,
        branchId: params.branchId,
        orderType: params.orderType,
        customerName: cleanName,
        customerPhone: cleanPhone,
        deliveryVillage: (params.deliveryVillage || '').trim().slice(0, 100),
        deliveryDistrict: (params.deliveryDistrict || '').trim().slice(0, 100),
        deliveryAddress: (params.deliveryAddress || '').trim().slice(0, 240),
        note: (params.note || '').trim().slice(0, 300),
        items: cleanItems,
        currency: settings.baseCurrency,
        exchangeRatesSnapshot: settings.exchangeRates,
        subtotal,
        netTotal: subtotal,
        paymentMethod: params.paymentMethod,
        paymentReference: (params.paymentReference || '').trim().slice(0, 120),
        paymentStatus,
        status: 'received' as const,
        linkedOrderId: '',
        posCustomerConfirmed: false,
        receiptIssued: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'onlineOrders', id), payload);
        return {
          id,
          ...payload,
          createdAtMs: Date.now(),
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `onlineOrders/${id}`);
      }
    },
    [lang, settings.baseCurrency, settings.exchangeRates],
  );

  const ensureReservationPreOrderLinked = useCallback(
    async (res: TableReservation, mode: 'confirm' | 'seat'): Promise<Order | null> => {
      if (!auth.currentUser) return null;
      const preItems = (res.preOrderItems || []).filter((it) => !it.voided && it.qty > 0);
      const leadMinutes = Math.max(5, Math.min(1440, Number(res.alertMinutesBefore ?? 60)));
      const scheduledForMs = parseReservationDateTimeMs(res.date, res.time) || Date.now();
      const bookedAtMs = res.createdAtMs || Date.now();
      const shouldFireNow = preItems.length > 0 && (mode === 'seat' || mode === 'confirm');

      // Check existing linked order
      let targetOrderId = res.linkedOrderId || '';
      const existingByRes =
        (targetOrderId ? orders.find((o) => o.id === targetOrderId) : undefined) ||
        orders.find((o) => o.reservationId === res.id && o.status !== 'cancelled');
      if (existingByRes) {
        targetOrderId = existingByRes.id;
      }

      if (targetOrderId) {
        const ordRef = doc(db, 'orders', targetOrderId);
        const ordSnap = await getDocServerFirst(ordRef);
        if (!shouldFireNow) {
          if (existingByRes) return existingByRes;
          if (ordSnap.exists()) {
            const raw = ordSnap.data();
            return {
              id: ordSnap.id,
              ...(raw as Omit<Order, 'id' | 'createdAtMs'>),
              createdAtMs: tsToMs(raw.createdAt),
            };
          }
          return null;
        }
        const alreadyHasTickets = kitchenTickets.some(
          (kt) => (kt.orderId === targetOrderId || kt.reservationId === res.id) && kt.status !== 'cancelled',
        );
        if (alreadyHasTickets) {
          return existingByRes || null;
        }

        // Fire pre-order items to KDS stations deterministically
        if (ordSnap.exists() && needsOrderDocRepair(ordSnap.data()) && existingByRes) {
          await ensureOrderDocValid(existingByRes, false);
        }
        const byStation: Partial<Record<KitchenStation, OrderLineItem[]>> = {};
        for (const it of preItems) {
          byStation[it.station] = [...(byStation[it.station] || []), it];
        }
        const batch = writeBatch(db);
        for (const [station, stationItems] of Object.entries(byStation) as [KitchenStation, OrderLineItem[]][]) {
          const ticketId = sanitizeDocId(`kds_${res.id}_${station}`);
          batch.set(
            doc(db, 'kitchenTickets', ticketId),
            stripUndefined({
              ticketNumber: `K-${res.reservationNumber.slice(-4)}-${station.slice(0, 1).toUpperCase()}`,
              branchId: res.branchId,
              orderId: targetOrderId,
              orderNumber: res.reservationNumber,
              source: 'pos',
              tableName: `${res.tableName} (${res.guestName})`,
              station,
              items: stationItems.map((it) => ({
                name: it.name,
                nameLo: it.nameLo,
                qty: it.qty,
                modifiersText: it.modifiers.map((m) => m.optionName).join(', '),
                note: it.note || '',
              })),
              status: 'pending',
              printed: false,
              scheduledForMs,
              bookedAtMs,
              reservationId: res.id,
              reservationNumber: res.reservationNumber,
              reservationDate: res.date,
              reservationTime: res.time,
              guestCount: res.guests,
              alertMinutesBefore: leadMinutes,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        }
        const sentItems = preItems.map((it) => ({ ...it, sentToKitchen: true }));
        if (ordSnap.exists() && ordSnap.data().status !== 'completed') {
          batch.update(ordRef, {
            status: 'sent',
            items: sentItems,
            alertMinutesBefore: leadMinutes,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        if (existingByRes) {
          return { ...existingByRes, status: 'sent', items: sentItems };
        }
        if (ordSnap.exists()) {
          const raw = ordSnap.data();
          return {
            id: ordSnap.id,
            ...(raw as Omit<Order, 'id' | 'createdAtMs'>),
            status: 'sent',
            items: sentItems,
            createdAtMs: tsToMs(raw.createdAt),
          };
        }
        return null;
      }

      targetOrderId = makeId('ord');
      const orderCurrency = res.preOrderCurrency || settings.baseCurrency;
      const fin = computeOrderFinancials({
        items: preItems,
        promoDiscountAmount: 0,
        manualDiscountAmount: 0,
        serviceChargeRate: settings.serviceChargeRate,
        taxRate: settings.taxRate,
        paidAmount: 0,
        currency: orderCurrency,
        baseCurrency: settings.baseCurrency,
        rates: settings.exchangeRates,
      });

      const posOrder: Order = {
        id: targetOrderId,
        orderNumber: res.reservationNumber,
        branchId: res.branchId,
        source: 'pos',
        orderType: 'dine_in',
        tableId: res.tableId,
        tableName: res.tableName,
        guestCount: res.guests,
        customerName: res.guestName,
        customerPhone: res.guestPhone,
        items: preItems.map((it) => ({ ...it, sentToKitchen: shouldFireNow })),
        currency: orderCurrency,
        exchangeRatesSnapshot: { ...settings.exchangeRates },
        ...fin,
        status: shouldFireNow ? 'sent' : 'open',
        paymentStatus: 'unpaid',
        scheduledForMs,
        reservationId: res.id,
        reservationDate: res.date,
        reservationTime: res.time,
        alertMinutesBefore: leadMinutes,
        createdByUid: auth.currentUser.uid,
        createdAtMs: bookedAtMs,
      };

      const savedOrder = await createOrUpdatePosOrder(posOrder, { keepTableStatus: mode === 'confirm' });

      const batch = writeBatch(db);
      if (shouldFireNow) {
        const byStation: Partial<Record<KitchenStation, OrderLineItem[]>> = {};
        for (const it of preItems) {
          byStation[it.station] = [...(byStation[it.station] || []), it];
        }
        for (const [station, stationItems] of Object.entries(byStation) as [KitchenStation, OrderLineItem[]][]) {
          const ticketId = sanitizeDocId(`kds_${res.id}_${station}`);
          batch.set(
            doc(db, 'kitchenTickets', ticketId),
            stripUndefined({
              ticketNumber: `K-${res.reservationNumber.slice(-4)}-${station.slice(0, 1).toUpperCase()}`,
              branchId: res.branchId,
              orderId: targetOrderId,
              orderNumber: res.reservationNumber,
              source: 'pos',
              tableName: `${res.tableName} (${res.guestName})`,
              station,
              items: stationItems.map((it) => ({
                name: it.name,
                nameLo: it.nameLo,
                qty: it.qty,
                modifiersText: it.modifiers.map((m) => m.optionName).join(', '),
                note: it.note || '',
              })),
              status: 'pending',
              printed: false,
              scheduledForMs,
              bookedAtMs,
              reservationId: res.id,
              reservationNumber: res.reservationNumber,
              reservationDate: res.date,
              reservationTime: res.time,
              guestCount: res.guests,
              alertMinutesBefore: leadMinutes,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        }
      }
      batch.update(doc(db, 'tableReservations', res.id), {
        linkedOrderId: targetOrderId,
        alertMinutesBefore: leadMinutes,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return savedOrder;
    },
    [createOrUpdatePosOrder, ensureOrderDocValid, kitchenTickets, orders, settings.baseCurrency, settings.exchangeRates, settings.serviceChargeRate, settings.taxRate],
  );

  const fireReservationPreOrderToKitchen = useCallback(
    async (res: TableReservation) => {
      if (!auth.currentUser) return;
      try {
        await ensureReservationPreOrderLinked(res, 'seat');
        showToast(
          lang === 'lo'
            ? `ສົ່ງລາຍການອາຫານຈອງລ່ວງໜ້າ ${res.reservationNumber} ເຂົ້າຄົວ/ບາແລ້ວ`
            : `Fired reservation ${res.reservationNumber} pre-order to KDS`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tableReservations/${res.id}`);
      }
    },
    [ensureReservationPreOrderLinked, lang, showToast],
  );

  const prepareReservationOrder = useCallback(
    async (res: TableReservation): Promise<Order | null> => {
      if (!auth.currentUser) return null;
      const existingOrd = orders.find(
        (o) =>
          o.status !== 'completed' &&
          o.status !== 'cancelled' &&
          ((res.linkedOrderId && o.id === res.linkedOrderId) || o.reservationId === res.id),
      );
      if (existingOrd) return existingOrd;

      try {
        const targetOrderId = makeId('ord');
        const preItems = (res.preOrderItems || []).filter((it) => !it.voided && it.qty > 0);
        const orderCurrency = res.preOrderCurrency || settings.baseCurrency;
        const leadMinutes = Math.max(5, Math.min(1440, Number(res.alertMinutesBefore ?? 60)));
        const scheduledForMs = parseReservationDateTimeMs(res.date, res.time) || Date.now();
        const fin = computeOrderFinancials({
          items: preItems,
          promoDiscountAmount: 0,
          manualDiscountAmount: 0,
          serviceChargeRate: settings.serviceChargeRate,
          taxRate: settings.taxRate,
          paidAmount: 0,
          currency: orderCurrency,
          baseCurrency: settings.baseCurrency,
          rates: settings.exchangeRates,
        });

        const posOrder: Order = {
          id: targetOrderId,
          orderNumber: res.reservationNumber,
          branchId: res.branchId,
          source: 'pos',
          orderType: 'dine_in',
          tableId: res.tableId,
          tableName: res.tableName,
          guestCount: res.guests,
          customerName: res.guestName,
          customerPhone: res.guestPhone,
          items: preItems.map((it) => ({ ...it, sentToKitchen: false })),
          currency: orderCurrency,
          exchangeRatesSnapshot: { ...settings.exchangeRates },
          ...fin,
          status: 'open',
          paymentStatus: 'unpaid',
          scheduledForMs,
          reservationId: res.id,
          reservationDate: res.date,
          reservationTime: res.time,
          alertMinutesBefore: leadMinutes,
          createdByUid: auth.currentUser.uid,
          createdAtMs: Date.now(),
        };

        await createOrUpdatePosOrder(posOrder, { keepTableStatus: true });
        await updateDoc(doc(db, 'tableReservations', res.id), {
          linkedOrderId: targetOrderId,
          updatedAt: serverTimestamp(),
        });
        const tbl = tables.find((t) => t.id === res.tableId);
        if (tbl && tbl.status === 'reserved') {
          await safeUpdateTableStatus(tbl.id, { currentOrderId: targetOrderId });
        }
        return posOrder;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `tableReservations/${res.id}`);
      }
    },
    [createOrUpdatePosOrder, orders, safeUpdateTableStatus, settings.baseCurrency, settings.exchangeRates, settings.serviceChargeRate, settings.taxRate, tables],
  );

  const updateReservationAlertWindow = useCallback(
    async (res: TableReservation, alertMinutesBefore: number) => {
      if (!auth.currentUser) return;
      const mins = Math.max(5, Math.min(1440, Math.round(Number(alertMinutesBefore) || 60)));
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'tableReservations', res.id), {
          alertMinutesBefore: mins,
          updatedAt: serverTimestamp(),
        });
        if (res.linkedOrderId) {
          const ordSnap = await getDocServerFirst(doc(db, 'orders', res.linkedOrderId));
          if (ordSnap.exists() && ordSnap.data().status !== 'completed') {
            const matchedOrd = orders.find((o) => o.id === res.linkedOrderId);
            if (needsOrderDocRepair(ordSnap.data()) && matchedOrd) {
              await ensureOrderDocValid(matchedOrd, false);
            }
            batch.update(doc(db, 'orders', res.linkedOrderId), {
              alertMinutesBefore: mins,
              updatedAt: serverTimestamp(),
            });
          }
        }
        const matchingTickets = kitchenTickets.filter(
          (kt) => kt.reservationId === res.id || (res.linkedOrderId && kt.orderId === res.linkedOrderId),
        );
        for (const kt of matchingTickets) {
          batch.update(doc(db, 'kitchenTickets', kt.id), {
            alertMinutesBefore: mins,
            updatedAt: serverTimestamp(),
          });
        }
        const tbl = tables.find((t) => t.id === res.tableId);
        if (tbl && tbl.status === 'reserved' && tbl.reservation) {
          batch.update(doc(db, 'tables', tbl.id), {
            reservation: stripUndefined({ ...tbl.reservation, alertMinutesBefore: mins }),
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        showToast(
          lang === 'lo' ? `ຕັ້ງແຈ້ງເຕືອນກ່ອນເວລາ ${mins} ນາທີແລ້ວ` : `Pre-order alert set to ${mins} mins before`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tableReservations/${res.id}`);
      }
    },
    [ensureOrderDocValid, kitchenTickets, lang, orders, showToast, tables],
  );

  const placePublicTableReservation = useCallback(
    async (params: {
      branchId: string;
      table: PublicTable;
      guestName: string;
      guestPhone: string;
      date: string;
      time: string;
      guests: number;
      note?: string;
      preOrderItems?: OrderLineItem[];
      preOrderCurrency?: CurrencyCode;
      alertMinutesBefore?: number;
    }): Promise<TableReservation> => {
      const id = makeId('res');
      const reservationNumber = `RES-${Date.now().toString().slice(-6)}`;
      const cleanName = params.guestName.trim().slice(0, 120);
      const cleanPhone = params.guestPhone.trim().slice(0, 40);
      const cleanDate = params.date.trim().slice(0, 20);
      const cleanTime = params.time.trim().slice(0, 20);
      const cleanGuests = Math.max(1, Math.min(40, Number(params.guests) || params.table.seats || 2));
      const cleanNote = (params.note || '').trim().slice(0, 300);
      const cleanPreItems = (params.preOrderItems || []).filter((it) => !it.voided && it.qty > 0).slice(0, 50);
      const preOrderCurrency = params.preOrderCurrency || settings.baseCurrency;
      const preOrderTotal = cleanPreItems.reduce((s, i) => s + i.qty * (i.unitPrice + i.modifierDelta), 0);
      const leadMinutes = Math.max(5, Math.min(1440, Math.round(Number(params.alertMinutesBefore ?? 60))));

      const resDoc = {
        reservationNumber,
        branchId: params.branchId,
        tableId: params.table.id,
        tableCode: params.table.code,
        tableName: params.table.name,
        tableNameLo: (params.table.nameLo || autoTranslateTableName(params.table.name, 'lo')).slice(0, 60),
        zone: params.table.zone,
        zoneLo: (params.table.zoneLo || autoTranslateTableZone(params.table.zone, 'lo')).slice(0, 60),
        guestName: cleanName,
        guestPhone: cleanPhone,
        date: cleanDate,
        time: cleanTime,
        guests: cleanGuests,
        note: cleanNote,
        preOrderItems: cleanPreItems,
        preOrderTotal,
        preOrderCurrency,
        linkedOrderId: '',
        alertMinutesBefore: leadMinutes,
        status: 'pending' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const slotDoc = {
        branchId: params.branchId,
        tableId: params.table.id,
        date: cleanDate,
        time: cleanTime,
        guests: cleanGuests,
        hasPreOrder: cleanPreItems.length > 0,
        status: 'pending' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'tableReservations', id), resDoc);
        batch.set(doc(db, 'publicTableSlots', id), slotDoc);
        await batch.commit();
        return {
          id,
          reservationNumber,
          branchId: params.branchId,
          tableId: params.table.id,
          tableCode: params.table.code,
          tableName: params.table.name,
          zone: params.table.zone,
          guestName: cleanName,
          guestPhone: cleanPhone,
          date: cleanDate,
          time: cleanTime,
          guests: cleanGuests,
          note: cleanNote,
          preOrderItems: cleanPreItems,
          preOrderTotal,
          preOrderCurrency,
          linkedOrderId: '',
          alertMinutesBefore: leadMinutes,
          status: 'pending',
          createdAtMs: Date.now(),
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tableReservations/${id}`);
      }
    },
    [settings.baseCurrency],
  );

  const createStaffTableReservation = useCallback(
    async (params: {
      table: DiningTable;
      guestName: string;
      guestPhone: string;
      date: string;
      time: string;
      guests: number;
      note?: string;
      preOrderItems?: OrderLineItem[];
      preOrderCurrency?: CurrencyCode;
      alertMinutesBefore?: number;
    }): Promise<TableReservation> => {
      if (!auth.currentUser) {
        throw new Error('Authentication required');
      }
      const id = makeId('res');
      const reservationNumber = `RES-${Date.now().toString().slice(-6)}`;
      const cleanName = params.guestName.trim().slice(0, 120);
      const cleanPhone = params.guestPhone.trim().slice(0, 40);
      const cleanDate = params.date.trim().slice(0, 20);
      const cleanTime = params.time.trim().slice(0, 20);
      const cleanGuests = Math.max(1, Math.min(40, Number(params.guests) || params.table.seats || 2));
      const cleanNote = (params.note || '').trim().slice(0, 300);
      const cleanPreItems = (params.preOrderItems || []).filter((it) => !it.voided && it.qty > 0).slice(0, 50);
      const preOrderCurrency = params.preOrderCurrency || settings.baseCurrency;
      const preOrderTotal = cleanPreItems.reduce((s, i) => s + i.qty * (i.unitPrice + i.modifierDelta), 0);
      const leadMinutes = Math.max(5, Math.min(1440, Math.round(Number(params.alertMinutesBefore ?? 60))));

      const resDoc = {
        reservationNumber,
        branchId: params.table.branchId,
        tableId: params.table.id,
        tableCode: params.table.code,
        tableName: params.table.name,
        tableNameLo: (params.table.nameLo || autoTranslateTableName(params.table.name, 'lo')).slice(0, 60),
        zone: params.table.zone,
        zoneLo: (params.table.zoneLo || autoTranslateTableZone(params.table.zone, 'lo')).slice(0, 60),
        guestName: cleanName,
        guestPhone: cleanPhone,
        date: cleanDate,
        time: cleanTime,
        guests: cleanGuests,
        note: cleanNote,
        preOrderItems: cleanPreItems,
        preOrderTotal,
        preOrderCurrency,
        linkedOrderId: '',
        alertMinutesBefore: leadMinutes,
        status: 'confirmed' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const slotDoc = {
        branchId: params.table.branchId,
        tableId: params.table.id,
        date: cleanDate,
        time: cleanTime,
        guests: cleanGuests,
        hasPreOrder: cleanPreItems.length > 0,
        status: 'confirmed' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const resObj: TableReservation = {
        id,
        reservationNumber,
        branchId: params.table.branchId,
        tableId: params.table.id,
        tableCode: params.table.code,
        tableName: params.table.name,
        zone: params.table.zone,
        guestName: cleanName,
        guestPhone: cleanPhone,
        date: cleanDate,
        time: cleanTime,
        guests: cleanGuests,
        note: cleanNote,
        preOrderItems: cleanPreItems,
        preOrderTotal,
        preOrderCurrency,
        linkedOrderId: '',
        alertMinutesBefore: leadMinutes,
        status: 'confirmed',
        createdAtMs: Date.now(),
      };

      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'tableReservations', id), resDoc);
        batch.set(doc(db, 'publicTableSlots', id), slotDoc);
        await batch.commit();

        const linkedOrder = await ensureReservationPreOrderLinked(resObj, 'confirm');
        const linkedOrderId = linkedOrder?.id || '';
        await saveTable({
          ...params.table,
          status: 'reserved',
          currentOrderId: linkedOrderId || params.table.currentOrderId || '',
          actualGuests: 0,
          occupiedAtMs: 0,
          reservation: {
            guestName: cleanName,
            guestPhone: cleanPhone,
            date: cleanDate,
            time: cleanTime,
            guests: cleanGuests,
            note: cleanNote || undefined,
            preOrderItems: cleanPreItems.length > 0 ? cleanPreItems : undefined,
            alertMinutesBefore: leadMinutes,
          },
        });
        await logAudit(
          params.table.branchId,
          'CREATE_TABLE_RESERVATION',
          'tableReservations',
          id,
          `${reservationNumber} (${params.table.name}) ${cleanDate} ${cleanTime}`,
        );
        showToast(
          lang === 'lo' ? `ຈອງໂຕະ ${params.table.name} ສຳເລັດ` : `Reserved table ${params.table.name}`,
          'success',
        );
        return { ...resObj, linkedOrderId };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tableReservations/${id}`);
      }
    },
    [ensureReservationPreOrderLinked, lang, logAudit, saveTable, settings.baseCurrency, showToast],
  );

  const updateTableReservationStatus = useCallback(
    async (res: TableReservation, nextStatus: TableReservationStatus): Promise<Order | null> => {
      if (!auth.currentUser) return null;
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'tableReservations', res.id), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'publicTableSlots', res.id), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const tbl = tables.find((t) => t.id === res.tableId);
        let resultOrder: Order | null = null;
        if (nextStatus === 'confirmed') {
          resultOrder = await ensureReservationPreOrderLinked(res, 'confirm');
          const linkedOrderId = resultOrder?.id || res.linkedOrderId || '';
          if (tbl) {
            await saveTable({
              ...tbl,
              status: 'reserved',
              currentOrderId: linkedOrderId || tbl.currentOrderId || '',
              actualGuests: 0,
              occupiedAtMs: 0,
              reservation: {
                guestName: res.guestName,
                guestPhone: res.guestPhone,
                date: res.date,
                time: res.time,
                guests: res.guests,
                note: res.note || undefined,
                preOrderItems: res.preOrderItems && res.preOrderItems.length > 0 ? res.preOrderItems : undefined,
                alertMinutesBefore: res.alertMinutesBefore ?? 60,
              },
            });
          }
        } else if (nextStatus === 'seated') {
          resultOrder = await ensureReservationPreOrderLinked(res, 'seat');
          const linkedOrderId = resultOrder?.id || res.linkedOrderId || '';
          if (tbl) {
            await saveTable({
              ...tbl,
              status: 'occupied',
              currentOrderId: linkedOrderId || tbl.currentOrderId || '',
              actualGuests: res.guests,
              occupiedAtMs: Date.now(),
              reservation: undefined,
            });
          }
        } else if (nextStatus === 'cancelled' || nextStatus === 'completed') {
          if (
            tbl &&
            tbl.status === 'reserved' &&
            (!tbl.reservation || (tbl.reservation.date === res.date && tbl.reservation.time === res.time))
          ) {
            await saveTable({
              ...tbl,
              status: 'available',
              currentOrderId: '',
              actualGuests: 0,
              occupiedAtMs: 0,
              reservation: undefined,
            });
          }
          if (nextStatus === 'cancelled' && res.linkedOrderId) {
            const linkedSnap = await getDocServerFirst(doc(db, 'orders', res.linkedOrderId));
            if (linkedSnap.exists() && linkedSnap.data().status !== 'completed' && linkedSnap.data().paidAmount === 0) {
              const matchedOrd = orders.find((o) => o.id === res.linkedOrderId);
              if (needsOrderDocRepair(linkedSnap.data()) && matchedOrd) {
                await ensureOrderDocValid(matchedOrd, false);
              }
              await updateDoc(doc(db, 'orders', res.linkedOrderId), {
                status: 'cancelled',
                voidReason: `Reservation ${res.reservationNumber} cancelled`,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        await logAudit(
          res.branchId,
          'UPDATE_TABLE_RESERVATION',
          'tableReservations',
          res.id,
          `${res.reservationNumber} (${res.tableName}) -> ${nextStatus}`,
        );
        showToast(
          lang === 'lo'
            ? `ອັບເດດການຈອງ ${res.reservationNumber} ສຳເລັດ`
            : `Reservation ${res.reservationNumber} updated`,
          'success',
        );
        return resultOrder;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tableReservations/${res.id}`);
      }
    },
    [ensureOrderDocValid, ensureReservationPreOrderLinked, lang, logAudit, orders, saveTable, showToast, tables],
  );

  const updateTableReservationDetails = useCallback(
    async (
      res: TableReservation,
      updates: {
        guestName: string;
        guestPhone: string;
        date: string;
        time: string;
        guests: number;
        tableId: string;
        note?: string;
      },
    ) => {
      if (!auth.currentUser) return;
      const targetTable = tables.find((t) => t.id === updates.tableId) || tables.find((t) => t.id === res.tableId);
      const cleanName = updates.guestName.trim().slice(0, 120) || res.guestName;
      const cleanPhone = updates.guestPhone.trim().slice(0, 40) || res.guestPhone;
      const cleanDate = updates.date.trim().slice(0, 20) || res.date;
      const cleanTime = updates.time.trim().slice(0, 20) || res.time;
      const cleanGuests = Math.max(1, Math.min(40, Math.round(Number(updates.guests) || res.guests || 2)));
      const cleanNote = (updates.note || '').trim().slice(0, 300);
      const nextTableId = targetTable?.id || res.tableId;
      const nextTableCode = targetTable?.code || res.tableCode;
      const nextTableName = targetTable?.name || res.tableName;
      const nextTableNameLo = targetTable?.nameLo || res.tableNameLo || autoTranslateTableName(nextTableName, 'lo');
      const nextZone = targetTable?.zone || res.zone;
      const nextZoneLo = targetTable?.zoneLo || res.zoneLo || autoTranslateTableZone(nextZone, 'lo');
      const scheduledForMs = parseReservationDateTimeMs(cleanDate, cleanTime) || Date.now();

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'tableReservations', res.id), {
          guestName: cleanName,
          guestPhone: cleanPhone,
          date: cleanDate,
          time: cleanTime,
          guests: cleanGuests,
          tableId: nextTableId,
          tableCode: nextTableCode,
          tableName: nextTableName,
          tableNameLo: nextTableNameLo,
          zone: nextZone,
          zoneLo: nextZoneLo,
          note: cleanNote,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'publicTableSlots', res.id), {
          tableId: nextTableId,
          date: cleanDate,
          time: cleanTime,
          guests: cleanGuests,
          updatedAt: serverTimestamp(),
        });
        if (res.linkedOrderId) {
          const ordRef = doc(db, 'orders', res.linkedOrderId);
          const ordSnap = await getDocServerFirst(ordRef);
          if (ordSnap.exists() && ordSnap.data().status !== 'completed' && ordSnap.data().status !== 'cancelled') {
            const matchedOrd = orders.find((o) => o.id === res.linkedOrderId);
            if (needsOrderDocRepair(ordSnap.data()) && matchedOrd) {
              await ensureOrderDocValid(matchedOrd, false);
            }
            batch.update(ordRef, {
              customerName: cleanName,
              customerPhone: cleanPhone,
              guestCount: cleanGuests,
              tableId: nextTableId,
              tableName: nextTableName,
              reservationDate: cleanDate,
              reservationTime: cleanTime,
              scheduledForMs,
              updatedAt: serverTimestamp(),
            });
          }
        }
        const matchingTickets = kitchenTickets.filter(
          (kt) => (kt.reservationId === res.id || (res.linkedOrderId && kt.orderId === res.linkedOrderId)) && kt.status !== 'cancelled',
        );
        for (const kt of matchingTickets) {
          batch.update(doc(db, 'kitchenTickets', kt.id), {
            tableName: `${nextTableName} (${cleanName})`,
            reservationDate: cleanDate,
            reservationTime: cleanTime,
            guestCount: cleanGuests,
            scheduledForMs,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();

        const oldTbl = tables.find((t) => t.id === res.tableId);
        if (oldTbl && oldTbl.status === 'reserved' && oldTbl.id !== nextTableId) {
          await saveTable({
            ...oldTbl,
            status: 'available',
            currentOrderId: '',
            actualGuests: 0,
            occupiedAtMs: 0,
            reservation: undefined,
          });
        }
        if (targetTable && (targetTable.status === 'reserved' || res.status === 'confirmed')) {
          await saveTable({
            ...targetTable,
            status: 'reserved',
            currentOrderId: res.linkedOrderId || targetTable.currentOrderId || '',
            actualGuests: 0,
            occupiedAtMs: 0,
            reservation: {
              guestName: cleanName,
              guestPhone: cleanPhone,
              date: cleanDate,
              time: cleanTime,
              guests: cleanGuests,
              note: cleanNote || undefined,
              preOrderItems: res.preOrderItems && res.preOrderItems.length > 0 ? res.preOrderItems : undefined,
              alertMinutesBefore: res.alertMinutesBefore ?? 60,
            },
          });
        }

        await logAudit(
          res.branchId,
          'EDIT_TABLE_RESERVATION',
          'tableReservations',
          res.id,
          `${res.reservationNumber}: ${cleanName} (${nextTableName}) ${cleanDate} ${cleanTime}`,
        );
        showToast(
          lang === 'lo' ? `ແກ້ໄຂການຈອງ ${res.reservationNumber} ສຳເລັດ` : `Updated reservation ${res.reservationNumber}`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tableReservations/${res.id}`);
      }
    },
    [ensureOrderDocValid, kitchenTickets, lang, logAudit, orders, saveTable, showToast, tables],
  );

  const updateOnlineOrderStatus = useCallback(
    async (onlineOrder: OnlineOrder, nextStatus: OnlineOrderStatus, verifyPayment?: boolean): Promise<Order | null> => {
      if (!auth.currentUser) return null;
      const nextPayStatus: OnlineOrder['paymentStatus'] = verifyPayment ? 'verified' : onlineOrder.paymentStatus;
      const bothCompletedAndPaid = nextStatus === 'completed' && nextPayStatus === 'verified';

      try {
        let linkedOrderId = onlineOrder.linkedOrderId || '';
        let resultPosOrder: Order | null = null;

        const recordVerifiedPaymentForOrder = async (targetOrd: Order) => {
          const branchAccs = accounts.filter((a) => a.branchId === targetOrd.branchId);
          const preferredType =
            onlineOrder.paymentMethod === 'cash' ? 'cash_drawer' : onlineOrder.paymentMethod === 'qr' ? 'qr' : 'bank';
          let targetAcc = branchAccs.find((a) => a.type === preferredType) || branchAccs[0];
          if (!targetAcc) {
            const ensured = await ensureDefaultBranchAccount(targetOrd.branchId);
            if (ensured) targetAcc = ensured;
          }
          if (!targetAcc) {
            targetAcc = accounts.find((a) => a.type === preferredType) || accounts[0];
          }
          if (!targetAcc) return;

          const payCur = targetOrd.currency || onlineOrder.currency;
          const payAmt = Math.max(0, parseCleanNum(targetOrd.netTotal || onlineOrder.netTotal || 0));
          if (payAmt <= 0) return;
          const rates = targetOrd.exchangeRatesSnapshot || onlineOrder.exchangeRatesSnapshot || settings.exchangeRates;
          const payBase = Math.max(0, parseCleanNum(convertCurrency(payAmt, payCur, settings.baseCurrency, rates)));
          const accDelta = Math.max(0, parseCleanNum(convertCurrency(payAmt, payCur, targetAcc.currency, rates)));
          const safeOrdNum = String(targetOrd.orderNumber || onlineOrder.orderNumber || 'ONL').trim().slice(0, 40) || 'ONL';

          const batch = writeBatch(db);
          batch.set(doc(db, 'payments', makeId('pay')), {
            branchId: targetOrd.branchId,
            orderId: targetOrd.id,
            orderNumber: safeOrdNum,
            accountId: targetAcc.id,
            method: onlineOrder.paymentMethod,
            currency: payCur,
            amount: payAmt,
            exchangeRate: Math.max(0.0001, parseCleanNum(rates?.[payCur]) || 1),
            baseAmount: Math.max(0.01, payBase || payAmt),
            cashTendered: onlineOrder.paymentMethod === 'cash' ? payAmt : 0,
            changeAmount: 0,
            reference: (onlineOrder.paymentReference || `Online ${safeOrdNum}`).slice(0, 120),
            status: 'verified',
            verifiedByUid: auth.currentUser!.uid,
            createdByUid: auth.currentUser!.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (await ensureAccountDocValid(targetAcc, targetOrd.branchId)) {
            batch.update(doc(db, 'accounts', targetAcc.id), {
              balance: parseCleanNum(targetAcc.balance) + accDelta,
              updatedAt: serverTimestamp(),
            });
          }
          if (onlineOrder.paymentMethod === 'cash' && payBase > 0) {
            const openShift = cashShifts.find(
              (s) => s.branchId === targetOrd.branchId && s.accountId === targetAcc!.id && s.status === 'open',
            );
            if (openShift && (await ensureCashShiftDocValid(openShift))) {
              batch.update(doc(db, 'cashShifts', openShift.id), {
                cashIn: Math.max(0, parseCleanNum(openShift.cashIn) + payBase),
                expectedCash: parseCleanNum(openShift.expectedCash) + payBase,
                updatedAt: serverTimestamp(),
              });
            }
          }
          await batch.commit();
        };

        // When confirming or preparing (or jumping straight to complete/verify) for the first time, push into POS orders & KDS!
        if (nextStatus !== 'cancelled' && !linkedOrderId) {
          const newOrderId = makeId('ord');
          linkedOrderId = newOrderId;
          const cleanPhone = (onlineOrder.customerPhone || '').trim();
          const matchedCust =
            cleanPhone.length >= 4
              ? customers.find((c) => c.isActive !== false && c.phone.trim() === cleanPhone)
              : undefined;
          const posOrder: Order = {
            id: newOrderId,
            orderNumber: onlineOrder.orderNumber,
            branchId: onlineOrder.branchId,
            source: 'online',
            orderType: onlineOrder.orderType === 'pickup' ? 'takeaway' : 'delivery',
            customerId: matchedCust?.id || '',
            customerName: onlineOrder.customerName,
            customerPhone: onlineOrder.customerPhone,
            deliveryAddress: onlineOrder.deliveryAddress,
            items: onlineOrder.items.map((it) => ({ ...it, sentToKitchen: true })),
            currency: onlineOrder.currency,
            exchangeRatesSnapshot: onlineOrder.exchangeRatesSnapshot,
            subtotal: onlineOrder.subtotal,
            discountAmount: 0,
            serviceChargeAmount: 0,
            taxAmount: 0,
            netTotal: onlineOrder.netTotal,
            paidAmount: nextPayStatus === 'verified' ? onlineOrder.netTotal : 0,
            dueAmount: nextPayStatus === 'verified' ? 0 : onlineOrder.netTotal,
            cogsCost: onlineOrder.items.reduce((s, i) => s + i.qty * (i.cogsPerUnit || 0), 0),
            status: bothCompletedAndPaid ? 'completed' : 'sent',
            paymentStatus: nextPayStatus === 'verified' ? 'paid' : nextPayStatus,
            createdByUid: auth.currentUser.uid,
            createdAtMs: Date.now(),
          };
          const createdPosOrder = await createOrUpdatePosOrder(posOrder);
          resultPosOrder = createdPosOrder;
          if (nextPayStatus === 'verified') {
            await recordVerifiedPaymentForOrder(createdPosOrder);
          }
          if (bothCompletedAndPaid) {
            try {
              await deductRecipeStockForOrder(createdPosOrder);
            } catch (stockErr) {
              console.warn('Online order stock deduction skipped:', stockErr);
            }
          }

          // Route items to KDS stations
          const byStation: Partial<Record<KitchenStation, OrderLineItem[]>> = {};
          for (const it of onlineOrder.items) {
            byStation[it.station] = [...(byStation[it.station] || []), it];
          }
          const batch = writeBatch(db);
          for (const [station, items] of Object.entries(byStation) as [KitchenStation, OrderLineItem[]][]) {
            batch.set(doc(db, 'kitchenTickets', makeId('kds')), {
              ticketNumber: `K-${Date.now().toString().slice(-4)}-${station.slice(0, 1).toUpperCase()}`,
              branchId: createdPosOrder.branchId,
              orderId: newOrderId,
              orderNumber: onlineOrder.orderNumber,
              onlineOrderId: onlineOrder.id,
              source: 'online',
              tableName: `${labelOrderType(lang, onlineOrder.orderType)} · ${onlineOrder.customerName}`,
              station,
              items: items.map((it) => ({
                name: it.name,
                nameLo: it.nameLo,
                qty: it.qty,
                modifiersText: it.modifiers.map((m) => m.optionName).join(', '),
                note: it.note || '',
              })),
              status: bothCompletedAndPaid ? 'ready' : 'pending',
              printed: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        } else if (linkedOrderId) {
          let linkedOrd = orders.find((o) => o.id === linkedOrderId);
          if (!linkedOrd) {
            const fetchedSnap = await getDoc(doc(db, 'orders', linkedOrderId));
            if (fetchedSnap.exists()) {
              const raw = fetchedSnap.data();
              linkedOrd = {
                id: fetchedSnap.id,
                ...(raw as Omit<Order, 'id' | 'createdAtMs'>),
                createdAtMs: tsToMs(raw.createdAt),
              };
            }
          }
          if (nextStatus === 'cancelled') {
            if (linkedOrd && linkedOrd.status !== 'cancelled' && parseCleanNum(linkedOrd.paidAmount) <= 0.01) {
              try {
                await ensureOrderDocValid(linkedOrd, false);
                await updateDoc(doc(db, 'orders', linkedOrderId), {
                  status: 'cancelled',
                  voidReason: `Online order ${onlineOrder.orderNumber} cancelled`,
                  updatedAt: serverTimestamp(),
                });
              } catch (cancelErr) {
                console.warn('Linked order cancel skipped:', cancelErr);
              }
            }
            const linkedKds = kitchenTickets.filter((kt) => kt.orderId === linkedOrderId && kt.status !== 'cancelled');
            for (const kt of linkedKds) {
              try {
                await updateDoc(doc(db, 'kitchenTickets', kt.id), {
                  status: 'cancelled',
                  updatedAt: serverTimestamp(),
                });
              } catch (ktErr) {
                console.warn('Linked KDS ticket cancel skipped:', ktErr);
              }
            }
          } else {
            if (linkedOrd && linkedOrd.status !== 'cancelled') {
              linkedOrd = await ensureOrderDocValid(linkedOrd, true);
              resultPosOrder = linkedOrd;
            }
            if (verifyPayment) {
              const pendingPays = payments.filter((p) => p.orderId === linkedOrderId && p.status === 'pending_verification');
              const hasVerifiedPay = payments.some((p) => p.orderId === linkedOrderId && p.status === 'verified');
              for (const p of pendingPays) {
                const pAcc = accounts.find((a) => a.id === p.accountId);
                const batch = writeBatch(db);
                batch.update(doc(db, 'payments', p.id), {
                  status: 'verified',
                  verifiedByUid: auth.currentUser.uid,
                  updatedAt: serverTimestamp(),
                });
                if (pAcc && (await ensureAccountDocValid(pAcc, onlineOrder.branchId))) {
                  const accDelta = Math.max(
                    0,
                    parseCleanNum(convertCurrency(p.amount, p.currency, pAcc.currency, settings.exchangeRates)),
                  );
                  batch.update(doc(db, 'accounts', pAcc.id), {
                    balance: parseCleanNum(pAcc.balance) + accDelta,
                    updatedAt: serverTimestamp(),
                  });
                }
                await batch.commit();
              }
              if (pendingPays.length === 0 && !hasVerifiedPay && linkedOrd && parseCleanNum(linkedOrd.dueAmount) > 0.01) {
                await recordVerifiedPaymentForOrder(linkedOrd);
              }
            }

            if (linkedOrd && linkedOrd.status !== 'cancelled') {
              const orderPatch: Record<string, unknown> = {};
              const shouldMarkPaid =
                Boolean(verifyPayment) && (parseCleanNum(linkedOrd.dueAmount) > 0.01 || linkedOrd.paymentStatus !== 'paid');
              const shouldCompleteOrd = bothCompletedAndPaid && linkedOrd.status !== 'completed';
              if (shouldMarkPaid) {
                orderPatch.paidAmount = parseCleanNum(linkedOrd.netTotal);
                orderPatch.dueAmount = 0;
                orderPatch.paymentStatus = 'paid';
              }
              if (shouldCompleteOrd) {
                orderPatch.status = 'completed';
              }
              if (Object.keys(orderPatch).length > 0) {
                orderPatch.updatedAt = serverTimestamp();
                await updateDoc(doc(db, 'orders', linkedOrderId), orderPatch);
                resultPosOrder = {
                  ...linkedOrd,
                  ...(shouldMarkPaid
                    ? { paidAmount: parseCleanNum(linkedOrd.netTotal), dueAmount: 0, paymentStatus: 'paid' as const }
                    : {}),
                  ...(shouldCompleteOrd ? { status: 'completed' as const } : {}),
                };
                if (shouldCompleteOrd) {
                  try {
                    await deductRecipeStockForOrder(resultPosOrder);
                  } catch (stockErr) {
                    console.warn('Online order stock deduction skipped:', stockErr);
                  }
                }
              }
            }
          }
        }

        // Only include changed fields so payment-only verification satisfies strict staff rule paths
        const onlinePatch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (nextStatus !== onlineOrder.status) {
          onlinePatch.status = nextStatus;
        }
        if (nextPayStatus !== onlineOrder.paymentStatus) {
          onlinePatch.paymentStatus = nextPayStatus;
        }
        if (linkedOrderId && linkedOrderId !== (onlineOrder.linkedOrderId || '')) {
          onlinePatch.linkedOrderId = linkedOrderId;
        }
        const nextConfirmed =
          Boolean(verifyPayment) || nextStatus === 'completed' || onlineOrder.posCustomerConfirmed === true;
        if (nextConfirmed && onlineOrder.posCustomerConfirmed !== true) {
          onlinePatch.posCustomerConfirmed = true;
        }
        if (bothCompletedAndPaid && !onlineOrder.receiptIssued) {
          onlinePatch.receiptIssued = true;
          onlinePatch.receiptIssuedAtMs = Date.now();
        }

        await updateDoc(doc(db, 'onlineOrders', onlineOrder.id), onlinePatch);
        showToast(lang === 'lo' ? `ອັບເດດອໍເດີ ${onlineOrder.orderNumber} ແລ້ວ` : `Updated ${onlineOrder.orderNumber}`, 'success');
        return resultPosOrder;
      } catch (err) {
        if (err instanceof Error && err.message.startsWith('{"error":')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.UPDATE, `onlineOrders/${onlineOrder.id}`);
      }
    },
    [accounts, cashShifts, createOrUpdatePosOrder, customers, deductRecipeStockForOrder, ensureAccountDocValid, ensureCashShiftDocValid, ensureDefaultBranchAccount, ensureOrderDocValid, kitchenTickets, lang, orders, payments, settings.baseCurrency, settings.exchangeRates, showToast],
  );

  const confirmOnlineOrderCustomer = useCallback(
    async (onlineOrderId: string) => {
      if (!auth.currentUser || !onlineOrderId) return;
      try {
        await updateDoc(doc(db, 'onlineOrders', onlineOrderId), {
          posCustomerConfirmed: true,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `onlineOrders/${onlineOrderId}`);
      }
    },
    [],
  );

  const issueOnlineOrderReceipt = useCallback(
    async (onlineOrder: OnlineOrder) => {
      if (!auth.currentUser) return;
      try {
        const now = Date.now();
        await updateDoc(doc(db, 'onlineOrders', onlineOrder.id), {
          receiptIssued: true,
          receiptIssuedAtMs: now,
          updatedAt: serverTimestamp(),
        });
        let linkedData: (Omit<Order, 'id'> & { id?: string }) | null = null;
        if (onlineOrder.linkedOrderId) {
          try {
            const ordRef = doc(db, 'orders', onlineOrder.linkedOrderId);
            const ordSnap = await getDocServerFirst(ordRef);
            if (ordSnap.exists()) {
              linkedData = ordSnap.data() as Omit<Order, 'id'>;
              if (linkedData.status !== 'completed') {
                const matchedOrd = orders.find((o) => o.id === onlineOrder.linkedOrderId);
                if (needsOrderDocRepair(ordSnap.data()) && matchedOrd) {
                  await ensureOrderDocValid(matchedOrd, false);
                }
                await updateDoc(ordRef, {
                  status: 'completed',
                  updatedAt: serverTimestamp(),
                });
              }
            }
          } catch (ordErr) {
            console.warn('Linked POS order completion sync skipped:', ordErr);
          }
        }
        // Accrue member loyalty points on completion if attached member hasn't earned points for this order yet
        const custId = linkedData?.customerId || '';
        const custPhone = (linkedData?.customerPhone || onlineOrder.customerPhone || '').trim();
        const matchedCust = customers.find(
          (c) => (custId && c.id === custId) || (custPhone.length >= 4 && c.phone.trim() === custPhone),
        );
        if (matchedCust) {
          const alreadyLogged = (matchedCust.pointHistory || []).some(
            (p) => p.reference === onlineOrder.orderNumber && p.delta > 0,
          );
          if (!alreadyLogged) {
            try {
              const netAmt = Number(linkedData?.netTotal ?? onlineOrder.netTotal);
              const cur = linkedData?.currency || onlineOrder.currency;
              const rates = linkedData?.exchangeRatesSnapshot || onlineOrder.exchangeRatesSnapshot || settings.exchangeRates;
              const netBase = convertCurrency(netAmt, cur, settings.baseCurrency, rates);
              const earnedPts = computePointsEarned(
                netBase,
                settings.baseCurrency,
                settings.exchangeRates,
                settings.loyaltyConfig,
              );
              const nextSpent = Math.max(0, (matchedCust.totalSpent || 0) + netBase);
              const nextPts = Math.max(0, (matchedCust.points || 0) + earnedPts);
              const nextLifetime = Math.max(
                nextPts,
                (matchedCust.lifetimePoints ?? matchedCust.points ?? 0) + earnedPts,
              );
              const nextVisits = Math.max(1, (matchedCust.visitCount || 0) + 1);
              const nextTier = calculateMemberTier(nextLifetime, settings.loyaltyConfig);
              const firstItem = onlineOrder.items?.[0];
              const favTitle = matchedCust.favoriteItem || (firstItem ? firstItem.nameLo || firstItem.name : '') || '';
              const logEntry: MemberPointLog = {
                id: makeId('plog'),
                delta: earnedPts,
                balanceAfter: nextPts,
                reference: onlineOrder.orderNumber,
                description: `Earned from Online Order ${onlineOrder.orderNumber}`,
                createdAtMs: now,
              };
              const nextHistory =
                earnedPts > 0
                  ? [logEntry, ...(matchedCust.pointHistory || [])].slice(0, 50)
                  : matchedCust.pointHistory || [];
              await updateDoc(
                doc(db, 'customers', matchedCust.id),
                stripUndefined({
                  points: nextPts,
                  lifetimePoints: nextLifetime,
                  visitCount: nextVisits,
                  totalSpent: nextSpent,
                  tier: nextTier,
                  favoriteItem: favTitle.slice(0, 140),
                  pointHistory: nextHistory,
                  updatedAt: serverTimestamp(),
                }),
              );
            } catch (custErr) {
              console.warn('Online receipt customer accrual skipped:', custErr);
            }
          }
        }
        showToast(
          lang === 'lo'
            ? `ອອກບິນໃຫ້ລູກຄ້າ ${onlineOrder.orderNumber} ແລະ ເກັບເຂົ້າປະຫວັດແລ້ວ`
            : `Receipt issued & archived for ${onlineOrder.orderNumber}`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `onlineOrders/${onlineOrder.id}`);
      }
    },
    [customers, lang, settings.baseCurrency, settings.exchangeRates, settings.loyaltyConfig, showToast],
  );

  const deleteCancelledOnlineOrder = useCallback(
    async (onlineOrder: OnlineOrder) => {
      if (!auth.currentUser || onlineOrder.status !== 'cancelled') return;
      try {
        await deleteDoc(doc(db, 'onlineOrders', onlineOrder.id));
        await logAudit(
          onlineOrder.branchId,
          'delete_cancelled_online_order',
          'onlineOrder',
          onlineOrder.id,
          `Deleted cancelled online order ${onlineOrder.orderNumber} (${onlineOrder.customerName})`,
        );
        showToast(
          lang === 'lo'
            ? `ລົບອໍເດີທີ່ຍົກເລີກ ${onlineOrder.orderNumber} ອອກແລ້ວ`
            : `Deleted cancelled order ${onlineOrder.orderNumber}`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `onlineOrders/${onlineOrder.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deleteCancelledReservation = useCallback(
    async (res: TableReservation) => {
      if (!auth.currentUser || res.status !== 'cancelled') return;
      try {
        const batch = writeBatch(db);
        batch.delete(doc(db, 'tableReservations', res.id));
        const slotRef = doc(db, 'publicTableSlots', res.id);
        const slotSnap = await getDoc(slotRef);
        if (slotSnap.exists() && slotSnap.data()?.status === 'cancelled') {
          batch.delete(slotRef);
        }
        await batch.commit();
        await logAudit(
          res.branchId,
          'delete_cancelled_reservation',
          'tableReservation',
          res.id,
          `Deleted cancelled reservation ${res.reservationNumber} (${res.guestName})`,
        );
        showToast(
          lang === 'lo'
            ? `ລົບລາຍການຈອງທີ່ຍົກເລີກ ${res.reservationNumber} ອອກແລ້ວ`
            : `Deleted cancelled reservation ${res.reservationNumber}`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tableReservations/${res.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const updateKitchenTicketStatus = useCallback(
    async (ticket: KitchenTicket, status: KitchenTicket['status'], printed?: boolean) => {
      // On local Shop Wi-Fi / USB-tethered KDS tablet without Google Sign-In, relay action to Main POS PC
      if (accessStatus !== 'ready' && localBridgeSupported) {
        try {
          setKitchenTickets((prev) =>
            prev.map((t) => (t.id === ticket.id ? { ...t, status, printed: printed ?? t.printed } : t)),
          );
          const res = await fetch('/api/local-bridge/kds-action', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ticketId: ticket.id,
              status,
              printed: printed ?? ticket.printed,
            }),
          });
          if (!res.ok) throw new Error('Local bridge KDS action failed');
          if (status === 'ready') {
            showToast(
              lang === 'lo' ? `ສົ່ງສະຖານະພ້ອມເສີບ (${ticket.orderNumber}) ແລ້ວ` : `Marked ${ticket.orderNumber} Ready`,
              'success',
            );
          }
        } catch (err) {
          console.error('Local bridge KDS action error:', err);
          showToast(
            lang === 'lo' ? 'ບໍ່ສາມາດສົ່ງຄຳສັ່ງຫາເຄື່ອງຫຼັກ POS ໄດ້' : 'Could not sync KDS action to Main POS',
            'error',
          );
        }
        return;
      }

      try {
        await updateDoc(doc(db, 'kitchenTickets', ticket.id), {
          status,
          printed: printed ?? ticket.printed,
          updatedAt: serverTimestamp(),
        });

        // Sync OnlineOrder status automatically when KDS marks online order tickets Preparing or Ready
        if (ticket.source === 'online' && (status === 'preparing' || status === 'ready')) {
          const matchedOnlineId =
            ticket.onlineOrderId ||
            onlineOrders.find(
              (oo) =>
                oo.linkedOrderId === ticket.orderId ||
                (oo.branchId === ticket.branchId && oo.orderNumber === ticket.orderNumber),
            )?.id;

          if (matchedOnlineId) {
            const ticketSnap = await getDocs(
              query(collection(db, 'kitchenTickets'), where('orderId', '==', ticket.orderId)),
            );
            const allOrderTickets = ticketSnap.docs
              .map((d) => ({ id: d.id, ...(d.data() as Omit<KitchenTicket, 'id'>) }))
              .map((t) => (t.id === ticket.id ? { ...t, status } : t))
              .filter((t) => t.status !== 'cancelled');

            const onlRef = doc(db, 'onlineOrders', matchedOnlineId);
            const onlSnap = await getDoc(onlRef);
            if (onlSnap.exists()) {
              const currStatus = onlSnap.data().status as OnlineOrderStatus;
              if (
                status === 'ready' &&
                allOrderTickets.length > 0 &&
                allOrderTickets.every((t) => t.status === 'ready') &&
                (currStatus === 'received' || currStatus === 'confirmed' || currStatus === 'preparing')
              ) {
                await updateDoc(onlRef, {
                  status: 'ready',
                  updatedAt: serverTimestamp(),
                });
                showToast(
                  lang === 'lo'
                    ? `ອໍເດີອອນລາຍ ${ticket.orderNumber} ແຕ່ງສຳເລັດແລ້ວ · ພ້ອມຮັບເງິນ / ຈັດສົ່ງ`
                    : `Online order ${ticket.orderNumber} is Ready for payment & delivery`,
                  'success',
                );
              } else if (
                status === 'preparing' &&
                (currStatus === 'received' || currStatus === 'confirmed')
              ) {
                await updateDoc(onlRef, {
                  status: 'preparing',
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `kitchenTickets/${ticket.id}`);
      }
    },
    [accessStatus, lang, localBridgeSupported, onlineOrders, showToast],
  );

  // Finance & Shifts
  const saveAccount = useCallback(
    async (acc: Account) => {
      try {
        const ref = doc(db, 'accounts', acc.id);
        const snap = await getDoc(ref);
        const rawEn = String(acc.name || '').trim();
        const rawLo = String(acc.nameLo || '').trim();
        const payload = {
          branchId: acc.branchId,
          name: rawEn || translateLaoToEnglish(rawLo),
          nameLo: rawLo || translateEnglishToLao(rawEn),
          type: acc.type,
          currency: acc.currency,
          initialBalance: Number(acc.initialBalance ?? acc.balance),
          balance: Number(acc.balance),
          updatedAt: serverTimestamp(),
        };
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        showToast(lang === 'lo' ? 'ບັນທຶກບັນຊີສຳເລັດ' : 'Account saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `accounts/${acc.id}`);
      }
    },
    [lang, showToast],
  );

  const deleteAccount = useCallback(
    async (acc: Account) => {
      if (!auth.currentUser) return;
      try {
        await deleteDoc(doc(db, 'accounts', acc.id));
        await logAudit(acc.branchId, 'DELETE_ACCOUNT', 'accounts', acc.id, acc.nameLo || acc.name);
        showToast(lang === 'lo' ? 'ລົບບັນຊີການເງິນສຳເລັດ' : 'Account deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `accounts/${acc.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const openCashShift = useCallback(
    async (params: {
      branchId: string;
      accountId: string;
      openingFloat: number;
      shiftDate?: string;
      shiftMonth?: string;
      note?: string;
    }) => {
      if (!auth.currentUser || !userProfile) return;
      const id = makeId('shift');
      const shiftDate = (params.shiftDate || toLocalYMD()).slice(0, 20);
      const shiftMonth = (params.shiftMonth || shiftDate.slice(0, 7)).slice(0, 20);
      try {
        await setDoc(doc(db, 'cashShifts', id), {
          branchId: params.branchId,
          accountId: params.accountId,
          shiftDate,
          shiftMonth,
          openedByUid: auth.currentUser.uid,
          openedByName: userProfile.displayName,
          openingFloat: Number(params.openingFloat),
          cashIn: 0,
          cashOut: 0,
          expectedCash: Number(params.openingFloat),
          note: params.note || '',
          status: 'open',
          openedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAudit(params.branchId, 'OPEN_SHIFT', 'cashShifts', id, `${shiftDate} Float ${params.openingFloat}`);
        showToast(lang === 'lo' ? 'ເປີດກະເງິນສຳເລັດ' : 'Cash shift opened', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `cashShifts/${id}`);
      }
    },
    [lang, logAudit, showToast, userProfile],
  );

  const updateCashShift = useCallback(
    async (
      shift: CashShift,
      updates: {
        branchId: string;
        accountId: string;
        shiftDate: string;
        shiftMonth: string;
        openingFloat: number;
        cashIn: number;
        cashOut: number;
        expectedCash: number;
        countedCash?: number;
        note?: string;
        status: CashShift['status'];
      },
    ) => {
      if (!auth.currentUser || !userProfile) return;
      try {
        const cleanDate = (updates.shiftDate || shift.shiftDate || toLocalYMD(shift.openedAtMs)).slice(0, 20);
        const cleanMonth = (updates.shiftMonth || shift.shiftMonth || cleanDate.slice(0, 7)).slice(0, 20);
        const isClosed = updates.status === 'closed';
        const countedVal = isClosed ? Number(updates.countedCash ?? updates.expectedCash) : undefined;
        const varianceVal = isClosed && countedVal !== undefined ? countedVal - Number(updates.expectedCash) : undefined;
        const payload: Record<string, unknown> = {
          branchId: updates.branchId,
          accountId: updates.accountId,
          shiftDate: cleanDate,
          shiftMonth: cleanMonth,
          openingFloat: Number(updates.openingFloat),
          cashIn: Number(updates.cashIn),
          cashOut: Number(updates.cashOut),
          expectedCash: Number(updates.expectedCash),
          note: (updates.note || '').trim().slice(0, 240),
          status: updates.status,
          updatedAt: serverTimestamp(),
        };
        if (isClosed) {
          payload.countedCash = countedVal;
          payload.variance = varianceVal;
          payload.closedByUid = shift.closedByUid || auth.currentUser.uid;
          payload.closedByName = shift.closedByName || userProfile.displayName;
          if (shift.status === 'open') {
            payload.closedAt = serverTimestamp();
          }
        } else if (shift.status === 'closed') {
          payload.countedCash = deleteField();
          payload.variance = deleteField();
          payload.closedByUid = deleteField();
          payload.closedByName = deleteField();
          payload.closedAt = deleteField();
        }
        await updateDoc(doc(db, 'cashShifts', shift.id), payload);
        await logAudit(updates.branchId, 'UPDATE_CASH_SHIFT', 'cashShifts', shift.id, `${cleanDate} (${updates.status})`);
        showToast(lang === 'lo' ? 'ແກ້ໄຂກະເງິນສົດສຳເລັດ' : 'Cash shift updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cashShifts/${shift.id}`);
      }
    },
    [lang, logAudit, showToast, userProfile],
  );

  const deleteCashShift = useCallback(
    async (shift: CashShift) => {
      if (!auth.currentUser) return;
      try {
        await deleteDoc(doc(db, 'cashShifts', shift.id));
        await logAudit(shift.branchId, 'DELETE_CASH_SHIFT', 'cashShifts', shift.id, `${shift.shiftDate || ''} ${shift.openedByName}`);
        showToast(lang === 'lo' ? 'ລົບກະເງິນສົດສຳເລັດ' : 'Cash shift deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `cashShifts/${shift.id}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const closeCashShift = useCallback(
    async (params: { shift: CashShift; countedCash: number; note?: string }) => {
      if (!auth.currentUser || !userProfile) return;
      const variance = Number(params.countedCash) - params.shift.expectedCash;
      try {
        await updateDoc(doc(db, 'cashShifts', params.shift.id), {
          closedByUid: auth.currentUser.uid,
          closedByName: userProfile.displayName,
          countedCash: Number(params.countedCash),
          variance,
          note: params.note || params.shift.note || '',
          status: 'closed',
          closedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAudit(
          params.shift.branchId,
          'CLOSE_SHIFT',
          'cashShifts',
          params.shift.id,
          `Expected=${params.shift.expectedCash}, Counted=${params.countedCash}, Var=${variance}`,
        );
        showToast(lang === 'lo' ? 'ປິດກະເງິນສຳເລັດ' : 'Cash shift closed', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `cashShifts/${params.shift.id}`);
      }
    },
    [lang, logAudit, showToast, userProfile],
  );

  const recordExpense = useCallback(
    async (params: {
      branchId: string;
      category: Expense['category'];
      description: string;
      amount: number;
      currency: CurrencyCode;
      accountId: string;
      expenseMonth?: string;
      paidDate?: string;
      referenceId?: string;
    }) => {
      if (!auth.currentUser || params.amount <= 0) return;
      const baseAmount = convertCurrency(params.amount, params.currency, settings.baseCurrency, settings.exchangeRates);
      const acc = accounts.find((a) => a.id === params.accountId);
      const id = makeId('exp');
      const todayIso = toLocalYMD();
      const defaultMonth = todayIso.slice(0, 7);
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'expenses', id), {
          branchId: params.branchId,
          category: params.category,
          description: params.description.trim().slice(0, 240),
          amount: Number(params.amount),
          currency: params.currency,
          baseAmount,
          accountId: params.accountId,
          expenseMonth: (params.expenseMonth || defaultMonth).slice(0, 20),
          paidDate: (params.paidDate || todayIso).slice(0, 20),
          referenceId: params.referenceId || '',
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        if (acc) {
          const delta = convertCurrency(params.amount, params.currency, acc.currency, settings.exchangeRates);
          batch.update(doc(db, 'accounts', acc.id), {
            balance: acc.balance - delta,
            updatedAt: serverTimestamp(),
          });
          if (acc.type === 'cash_drawer') {
            const openShift = cashShifts.find((s) => s.branchId === params.branchId && s.accountId === acc.id && s.status === 'open');
            if (openShift) {
              batch.update(doc(db, 'cashShifts', openShift.id), {
                cashOut: (openShift.cashOut || 0) + baseAmount,
                expectedCash: openShift.expectedCash - baseAmount,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        await batch.commit();
        showToast(lang === 'lo' ? 'ບັນທຶກລາຍຈ່າຍສຳເລັດ' : 'Expense recorded', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
      }
    },
    [accounts, cashShifts, lang, settings.baseCurrency, settings.exchangeRates, showToast],
  );

  const updateExpense = useCallback(
    async (
      expense: Expense,
      updates: {
        branchId?: string;
        category: Expense['category'];
        description: string;
        amount: number;
        currency: CurrencyCode;
        accountId: string;
        expenseMonth?: string;
        paidDate?: string;
      },
    ) => {
      if (!auth.currentUser || updates.amount <= 0) return;
      const targetBranchId = updates.branchId || expense.branchId;
      const newBaseAmount = convertCurrency(
        updates.amount,
        updates.currency,
        settings.baseCurrency,
        settings.exchangeRates,
      );
      const oldAcc = accounts.find((a) => a.id === expense.accountId);
      const newAcc = accounts.find((a) => a.id === updates.accountId);
      const todayIso = toLocalYMD();
      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'expenses', expense.id), {
          branchId: targetBranchId,
          category: updates.category,
          description: updates.description.trim().slice(0, 240),
          amount: Number(updates.amount),
          currency: updates.currency,
          baseAmount: newBaseAmount,
          accountId: updates.accountId,
          expenseMonth: (updates.expenseMonth || expense.expenseMonth || todayIso.slice(0, 7)).slice(0, 20),
          paidDate: (updates.paidDate || expense.paidDate || todayIso).slice(0, 20),
        });

        if (oldAcc && newAcc && oldAcc.id === newAcc.id) {
          const oldAccDelta = convertCurrency(
            expense.amount,
            expense.currency,
            oldAcc.currency,
            settings.exchangeRates,
          );
          const newAccDelta = convertCurrency(
            updates.amount,
            updates.currency,
            newAcc.currency,
            settings.exchangeRates,
          );
          const netAccDiff = newAccDelta - oldAccDelta;
          if (netAccDiff !== 0) {
            batch.update(doc(db, 'accounts', oldAcc.id), {
              balance: oldAcc.balance - netAccDiff,
              updatedAt: serverTimestamp(),
            });
          }
          if (oldAcc.type === 'cash_drawer') {
            const baseDiff = newBaseAmount - expense.baseAmount;
            if (baseDiff !== 0) {
              const openShift = cashShifts.find(
                (s) => s.branchId === targetBranchId && s.accountId === oldAcc.id && s.status === 'open',
              );
              if (openShift) {
                batch.update(doc(db, 'cashShifts', openShift.id), {
                  cashOut: Math.max(0, (openShift.cashOut || 0) + baseDiff),
                  expectedCash: openShift.expectedCash - baseDiff,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        } else {
          if (oldAcc) {
            const refundOld = convertCurrency(
              expense.amount,
              expense.currency,
              oldAcc.currency,
              settings.exchangeRates,
            );
            batch.update(doc(db, 'accounts', oldAcc.id), {
              balance: oldAcc.balance + refundOld,
              updatedAt: serverTimestamp(),
            });
            if (oldAcc.type === 'cash_drawer') {
              const openOldShift = cashShifts.find(
                (s) => s.branchId === expense.branchId && s.accountId === oldAcc.id && s.status === 'open',
              );
              if (openOldShift) {
                batch.update(doc(db, 'cashShifts', openOldShift.id), {
                  cashOut: Math.max(0, (openOldShift.cashOut || 0) - expense.baseAmount),
                  expectedCash: openOldShift.expectedCash + expense.baseAmount,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
          if (newAcc) {
            const deductNew = convertCurrency(
              updates.amount,
              updates.currency,
              newAcc.currency,
              settings.exchangeRates,
            );
            batch.update(doc(db, 'accounts', newAcc.id), {
              balance: newAcc.balance - deductNew,
              updatedAt: serverTimestamp(),
            });
            if (newAcc.type === 'cash_drawer') {
              const openNewShift = cashShifts.find(
                (s) => s.branchId === targetBranchId && s.accountId === newAcc.id && s.status === 'open',
              );
              if (openNewShift) {
                batch.update(doc(db, 'cashShifts', openNewShift.id), {
                  cashOut: (openNewShift.cashOut || 0) + newBaseAmount,
                  expectedCash: openNewShift.expectedCash - newBaseAmount,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          }
        }

        await batch.commit();
        await logAudit(
          targetBranchId,
          'UPDATE_EXPENSE',
          'expenses',
          expense.id,
          `${updates.category}: ${updates.description.trim()} (${expense.amount} ${expense.currency} -> ${updates.amount} ${updates.currency})`,
        );
        showToast(lang === 'lo' ? 'ແກ້ໄຂລາຍຈ່າຍສຳເລັດ' : 'Expense updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `expenses/${expense.id}`);
      }
    },
    [accounts, cashShifts, lang, logAudit, settings.baseCurrency, settings.exchangeRates, showToast],
  );

  const deleteExpense = useCallback(
    async (expense: Expense) => {
      if (!auth.currentUser) return;
      const acc = accounts.find((a) => a.id === expense.accountId);
      try {
        const batch = writeBatch(db);
        if (acc) {
          const refundDelta = convertCurrency(expense.amount, expense.currency, acc.currency, settings.exchangeRates);
          batch.update(doc(db, 'accounts', acc.id), {
            balance: acc.balance + refundDelta,
            updatedAt: serverTimestamp(),
          });
          if (acc.type === 'cash_drawer') {
            const openShift = cashShifts.find(
              (s) => s.branchId === expense.branchId && s.accountId === acc.id && s.status === 'open',
            );
            if (openShift) {
              batch.update(doc(db, 'cashShifts', openShift.id), {
                cashOut: Math.max(0, (openShift.cashOut || 0) - expense.baseAmount),
                expectedCash: openShift.expectedCash + expense.baseAmount,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        batch.delete(doc(db, 'expenses', expense.id));
        await batch.commit();
        await logAudit(
          expense.branchId,
          'DELETE_EXPENSE',
          'expenses',
          expense.id,
          `${expense.category}: ${expense.description} (${expense.amount} ${expense.currency})`,
        );
        showToast(lang === 'lo' ? 'ລົບລາຍຈ່າຍສຳເລັດ' : 'Expense deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.id}`);
      }
    },
    [accounts, cashShifts, lang, logAudit, settings.exchangeRates, showToast],
  );

  // Employees & Payroll
  const saveEmployee = useCallback(
    async (emp: Employee) => {
      try {
        const ref = doc(db, 'employees', emp.id);
        const snap = await getDoc(ref);
        const payload = stripUndefined({
          branchId: emp.branchId,
          name: emp.name,
          position: emp.position,
          phone: emp.phone || '',
          baseSalary: Number(emp.baseSalary),
          advanceBalance: Number(emp.advanceBalance),
          isActive: emp.isActive,
          updatedAt: serverTimestamp(),
        });
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        showToast(lang === 'lo' ? 'ບັນທຶກຂໍ້ມູນພະນັກງານສຳເລັດ' : 'Employee saved', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `employees/${emp.id}`);
      }
    },
    [lang, showToast],
  );

  const archiveEmployee = useCallback(
    async (employeeId: string, archived: boolean) => {
      try {
        await updateDoc(doc(db, 'employees', employeeId), {
          isArchived: archived,
          isActive: !archived,
          archivedAtMs: archived ? Date.now() : 0,
          updatedAt: serverTimestamp(),
        });
        await logAudit('all', archived ? 'ARCHIVE_EMPLOYEE' : 'RESTORE_EMPLOYEE', 'employees', employeeId, archived ? 'Moved employee to archive folder' : 'Restored employee from archive');
        showToast(
          archived
            ? lang === 'lo' ? 'ຍ້າຍພະນັກງານໄປແຟ້ມປະຫວັດແລ້ວ' : 'Employee moved to history folder'
            : lang === 'lo' ? 'ກູ້ຄືນຂໍ້ມູນພະນັກງານສຳເລັດ' : 'Employee restored',
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `employees/${employeeId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const deleteEmployeePermanent = useCallback(
    async (employeeId: string) => {
      try {
        await deleteDoc(doc(db, 'employees', employeeId));
        await logAudit('all', 'DELETE_EMPLOYEE', 'employees', employeeId, 'Permanently deleted employee');
        showToast(lang === 'lo' ? 'ລຶບຂໍ້ມູນພະນັກງານຖາວອນສຳເລັດ' : 'Employee deleted permanently', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `employees/${employeeId}`);
      }
    },
    [lang, logAudit, showToast],
  );

  const recordAttendance = useCallback(
    async (att: Attendance) => {
      try {
        const ref = doc(db, 'attendance', att.id);
        const snap = await getDoc(ref);
        const payload = stripUndefined({
          branchId: att.branchId,
          employeeId: att.employeeId,
          employeeName: att.employeeName,
          date: att.date,
          clockIn: att.clockIn || '',
          clockOut: att.clockOut || '',
          status: att.status,
          otHours: Number(att.otHours),
          lateMinutes: Number(att.lateMinutes || 0),
          updatedAt: serverTimestamp(),
        });
        if (snap.exists()) await updateDoc(ref, payload);
        else await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        showToast(lang === 'lo' ? 'ບັນທຶກການມາວຽກສຳເລັດ' : 'Attendance logged', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `attendance/${att.id}`);
      }
    },
    [lang, showToast],
  );

  const giveEmployeeAdvance = useCallback(
    async (params: {
      employee: Employee;
      amount: number;
      accountId: string;
      paidDate?: string;
      expenseMonth?: string;
      note?: string;
    }) => {
      if (!auth.currentUser || params.amount <= 0) return;
      const acc = accounts.find((a) => a.id === params.accountId);
      const expId = makeId('exp');
      const paidDate = params.paidDate || toLocalYMD();
      const expenseMonth = params.expenseMonth || paidDate.slice(0, 7);
      try {
        const batch = writeBatch(db);
        // Advance increases employee's advanceBalance and records cash outflow now;
        // When monthly payroll runs later, ONLY netPay (gross - advanceDeducted) is expensed so advance is NEVER double-counted!
        batch.update(doc(db, 'employees', params.employee.id), {
          advanceBalance: (params.employee.advanceBalance || 0) + params.amount,
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'expenses', expId), {
          branchId: params.employee.branchId,
          category: 'payroll',
          description: `Salary Advance: ${params.employee.name} (${params.note || ''})`.slice(0, 240),
          amount: params.amount,
          currency: settings.baseCurrency,
          baseAmount: params.amount,
          accountId: params.accountId,
          expenseMonth,
          paidDate,
          referenceId: params.employee.id,
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        if (acc) {
          batch.update(doc(db, 'accounts', acc.id), {
            balance: acc.balance - params.amount,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        await logAudit(
          params.employee.branchId,
          'EMPLOYEE_ADVANCE',
          'employees',
          params.employee.id,
          `Advance ${params.amount} (${paidDate}) for ${params.employee.name}`,
        );
        showToast(lang === 'lo' ? 'ບັນທຶກເງິນລ່ວງໜ້າພະນັກງານສຳເລັດ' : 'Salary advance recorded', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `employees/${params.employee.id}`);
      }
    },
    [accounts, lang, logAudit, settings.baseCurrency, showToast],
  );

  const saveAndPayPayroll = useCallback(
    async (pay: Omit<Payroll, 'id' | 'createdByUid' | 'createdAtMs'>, markPaid: boolean) => {
      if (!auth.currentUser) return;
      const id = makeId('pay');
      const emp = employees.find((e) => e.id === pay.employeeId);
      const acc = pay.paidAccountId ? accounts.find((a) => a.id === pay.paidAccountId) : undefined;
      const paidDate = pay.paidDate || toLocalYMD();
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'payroll', id), {
          ...stripUndefined({ ...pay, paidDate }),
          status: markPaid ? 'paid' : 'draft',
          createdByUid: auth.currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (markPaid) {
          if (emp && pay.advanceDeducted > 0) {
            batch.update(doc(db, 'employees', emp.id), {
              advanceBalance: Math.max(0, (emp.advanceBalance || 0) - pay.advanceDeducted),
              updatedAt: serverTimestamp(),
            });
          }
          // CRITICAL: Expense ONLY pay.netPay (never gross + advance again!)
          if (pay.netPay > 0 && acc) {
            batch.set(doc(db, 'expenses', makeId('exp')), {
              branchId: pay.branchId,
              category: 'payroll',
              description: `Payroll ${pay.period}: ${pay.employeeName} (Net after ${pay.advanceDeducted} advance)`.slice(0, 240),
              amount: pay.netPay,
              currency: settings.baseCurrency,
              baseAmount: pay.netPay,
              accountId: acc.id,
              expenseMonth: pay.period.slice(0, 7),
              paidDate,
              referenceId: id,
              createdByUid: auth.currentUser.uid,
              createdAt: serverTimestamp(),
            });
            batch.update(doc(db, 'accounts', acc.id), {
              balance: acc.balance - pay.netPay,
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
        await logAudit(
          pay.branchId,
          'PAY_PAYROLL',
          'payroll',
          id,
          `Payroll ${pay.period} (${paidDate}): ${pay.employeeName} net ${pay.netPay}`,
        );
        showToast(lang === 'lo' ? 'ບັນທຶກເງິນເດືອນສຳເລັດ' : 'Payroll processed', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `payroll/${id}`);
      }
    },
    [accounts, employees, lang, logAudit, settings.baseCurrency, showToast],
  );

  const updatePayroll = useCallback(
    async (
      existingPayroll: Payroll,
      updates: {
        period: string;
        paidDate: string;
        baseSalary: number;
        otHours: number;
        otPay: number;
        bonus: number;
        advanceDeducted: number;
        otherDeductions: number;
        netPay: number;
        paidAccountId?: string;
      },
    ) => {
      if (!auth.currentUser) return;
      const emp = employees.find((e) => e.id === existingPayroll.employeeId);
      const oldAccId = existingPayroll.paidAccountId || '';
      const newAccId = updates.paidAccountId ?? oldAccId;
      const oldAcc = oldAccId ? accounts.find((a) => a.id === oldAccId) : undefined;
      const newAcc = newAccId ? accounts.find((a) => a.id === newAccId) : undefined;
      const paidDate = updates.paidDate || existingPayroll.paidDate || toLocalYMD();

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'payroll', existingPayroll.id), {
          ...stripUndefined({
            period: updates.period,
            paidDate,
            baseSalary: updates.baseSalary,
            otHours: updates.otHours,
            otPay: updates.otPay,
            bonus: updates.bonus,
            advanceDeducted: updates.advanceDeducted,
            otherDeductions: updates.otherDeductions,
            netPay: updates.netPay,
            paidAccountId: newAccId || undefined,
          }),
          updatedAt: serverTimestamp(),
        });

        if (existingPayroll.status === 'paid') {
          if (emp && (existingPayroll.advanceDeducted || 0) !== updates.advanceDeducted) {
            const nextAdvBal = Math.max(
              0,
              (emp.advanceBalance || 0) + (existingPayroll.advanceDeducted || 0) - updates.advanceDeducted,
            );
            batch.update(doc(db, 'employees', emp.id), {
              advanceBalance: nextAdvBal,
              updatedAt: serverTimestamp(),
            });
          }

          if (oldAccId && oldAccId === newAccId && oldAcc) {
            const deltaNet = updates.netPay - (existingPayroll.netPay || 0);
            if (deltaNet !== 0) {
              batch.update(doc(db, 'accounts', oldAcc.id), {
                balance: oldAcc.balance - deltaNet,
                updatedAt: serverTimestamp(),
              });
            }
          } else {
            if (oldAcc && (existingPayroll.netPay || 0) > 0) {
              batch.update(doc(db, 'accounts', oldAcc.id), {
                balance: oldAcc.balance + (existingPayroll.netPay || 0),
                updatedAt: serverTimestamp(),
              });
            }
            if (newAcc && updates.netPay > 0) {
              batch.update(doc(db, 'accounts', newAcc.id), {
                balance: newAcc.balance - updates.netPay,
                updatedAt: serverTimestamp(),
              });
            }
          }

          const linkedExpense = expenses.find(
            (e) => e.referenceId === existingPayroll.id && e.category === 'payroll',
          );
          if (linkedExpense) {
            batch.update(doc(db, 'expenses', linkedExpense.id), {
              description: `Payroll ${updates.period}: ${existingPayroll.employeeName} (Net after ${updates.advanceDeducted} advance)`.slice(0, 240),
              amount: updates.netPay,
              baseAmount: updates.netPay,
              accountId: newAccId || linkedExpense.accountId,
              expenseMonth: updates.period.slice(0, 7),
              paidDate,
            });
          } else if (updates.netPay > 0 && newAcc) {
            batch.set(doc(db, 'expenses', makeId('exp')), {
              branchId: existingPayroll.branchId,
              category: 'payroll',
              description: `Payroll ${updates.period}: ${existingPayroll.employeeName} (Net after ${updates.advanceDeducted} advance)`.slice(0, 240),
              amount: updates.netPay,
              currency: settings.baseCurrency,
              baseAmount: updates.netPay,
              accountId: newAcc.id,
              expenseMonth: updates.period.slice(0, 7),
              paidDate,
              referenceId: existingPayroll.id,
              createdByUid: auth.currentUser.uid,
              createdAt: serverTimestamp(),
            });
          }
        }

        await batch.commit();
        await logAudit(
          existingPayroll.branchId,
          'UPDATE_PAYROLL',
          'payroll',
          existingPayroll.id,
          `Updated payroll ${updates.period} (${paidDate}) for ${existingPayroll.employeeName}: net ${updates.netPay}`,
        );
        showToast(lang === 'lo' ? 'ແກ້ໄຂຂໍ້ມູນເງິນເດືອນສຳເລັດ' : 'Payroll updated', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `payroll/${existingPayroll.id}`);
      }
    },
    [accounts, employees, expenses, lang, logAudit, settings.baseCurrency, showToast],
  );

  // Customers & Memberships
  const saveCustomer = useCallback(
    async (cust: Customer): Promise<Customer> => {
      if (!auth.currentUser) return cust;
      const cleanId = cust.id || makeId('mem');
      const ref = doc(db, 'customers', cleanId);
      const snap = await getDoc(ref);
      const isNew = !snap.exists();
      const loyaltyCfg = resolveLoyaltyConfig(settings.loyaltyConfig);

      const cleanTotal = Math.max(0, Number(cust.totalSpent || 0));
      const baseInputPts = Math.max(0, Math.round(Number(cust.points || 0)));
      const shouldAwardWelcome = isNew && baseInputPts === 0 && loyaltyCfg.welcomeBonusPoints > 0;
      const cleanPts = shouldAwardWelcome ? loyaltyCfg.welcomeBonusPoints : baseInputPts;
      const cleanLifetime = Math.max(
        cleanPts,
        Math.round(Number(cust.lifetimePoints ?? cleanPts)),
      );
      const resolvedTier = cust.tier
        ? normalizeMemberTier(cust.tier)
        : calculateMemberTier(cleanLifetime, loyaltyCfg);
      const cleanMemberCode = (cust.memberCode || `SB-${cleanId.slice(-4).toUpperCase()}`).slice(0, 40);

      let pointHistory = Array.isArray(cust.pointHistory) ? cust.pointHistory.slice(0, 50) : [];
      if (shouldAwardWelcome && pointHistory.length === 0) {
        pointHistory = [
          {
            id: makeId('plog'),
            delta: loyaltyCfg.welcomeBonusPoints,
            balanceAfter: cleanPts,
            description: 'Welcome Bonus · ຄະແນນຕ້ອນຮັບສະມາຊິກໃໝ່',
            createdAtMs: Date.now(),
          },
        ];
      }

      const cleanDoc: Customer = {
        id: cleanId,
        branchId: cust.branchId || effectiveBranchId,
        memberCode: cleanMemberCode,
        name: cust.name.trim().slice(0, 120),
        phone: cust.phone.trim().slice(0, 40),
        email: (cust.email || '').trim().slice(0, 160),
        tier: resolvedTier,
        points: cleanPts,
        lifetimePoints: cleanLifetime,
        visitCount: Math.max(0, Math.round(Number(cust.visitCount ?? (isNew ? 0 : 1)))),
        totalSpent: cleanTotal,
        favoriteItem: (cust.favoriteItem || '').trim().slice(0, 140),
        pointHistory,
        note: (cust.note || '').trim().slice(0, 300),
        isActive: cust.isActive !== false,
      };
      try {
        const payload = stripUndefined({
          branchId: cleanDoc.branchId,
          memberCode: cleanDoc.memberCode,
          name: cleanDoc.name,
          phone: cleanDoc.phone,
          email: cleanDoc.email,
          tier: cleanDoc.tier,
          points: cleanDoc.points,
          lifetimePoints: cleanDoc.lifetimePoints,
          visitCount: cleanDoc.visitCount,
          totalSpent: cleanDoc.totalSpent,
          favoriteItem: cleanDoc.favoriteItem,
          pointHistory: cleanDoc.pointHistory,
          note: cleanDoc.note,
          isActive: cleanDoc.isActive,
          updatedAt: serverTimestamp(),
        });
        if (!isNew) {
          await updateDoc(ref, payload);
        } else {
          await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
        }
        await logAudit(cleanDoc.branchId, 'SAVE_MEMBER', 'customers', cleanId, `${cleanDoc.name} (${cleanDoc.phone})`);
        showToast(lang === 'lo' ? 'ບັນທຶກຂໍ້ມູນສະມາຊິກສຳເລັດ' : 'Member saved', 'success');
        return cleanDoc;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `customers/${cleanId}`);
      }
    },
    [effectiveBranchId, lang, logAudit, settings.loyaltyConfig, showToast],
  );

  const deleteCustomer = useCallback(
    async (customerId: string) => {
      if (!auth.currentUser) return;
      const target = customers.find((c) => c.id === customerId);
      try {
        await deleteDoc(doc(db, 'customers', customerId));
        if (target) {
          await logAudit(target.branchId, 'DELETE_MEMBER', 'customers', customerId, `${target.name} (${target.phone})`);
        }
        showToast(lang === 'lo' ? 'ລຶບສະມາຊິກສຳເລັດ' : 'Member deleted', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
      }
    },
    [customers, lang, logAudit, showToast],
  );

  const adjustCustomerPoints = useCallback(
    async (customerId: string, deltaPoints: number, reason?: string) => {
      if (!auth.currentUser) return;
      const target = customers.find((c) => c.id === customerId);
      if (!target) return;
      const cleanDelta = Math.round(deltaPoints);
      const nextPoints = Math.max(0, Math.round((target.points || 0) + cleanDelta));
      const baseLifetime = Math.max(target.points || 0, target.lifetimePoints ?? target.points ?? 0);
      const nextLifetime = cleanDelta > 0 ? baseLifetime + cleanDelta : baseLifetime;
      const nextTier = calculateMemberTier(nextLifetime, settings.loyaltyConfig);
      const logEntry: MemberPointLog = {
        id: makeId('plog'),
        delta: cleanDelta,
        balanceAfter: nextPoints,
        description: (reason || (cleanDelta >= 0 ? 'Manual bonus points' : 'Redeemed / deducted points')).slice(0, 180),
        createdAtMs: Date.now(),
      };
      const nextHistory = [logEntry, ...(target.pointHistory || [])].slice(0, 50);

      try {
        await updateDoc(doc(db, 'customers', customerId), {
          points: nextPoints,
          lifetimePoints: nextLifetime,
          tier: nextTier,
          pointHistory: nextHistory,
          updatedAt: serverTimestamp(),
        });
        await logAudit(
          target.branchId,
          'ADJUST_MEMBER_POINTS',
          'customers',
          customerId,
          `${target.name}: ${cleanDelta >= 0 ? '+' : ''}${cleanDelta} pts (${reason || 'Manual'}) -> ${nextPoints}`,
        );
        showToast(
          lang === 'lo' ? `ອັບເດດຄະແນນສະມາຊິກແລ້ວ (${nextPoints} ຄະແນນ)` : `Updated points: ${nextPoints}`,
          'success',
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `customers/${customerId}`);
      }
    },
    [customers, lang, logAudit, settings.loyaltyConfig, showToast],
  );

  const seedSampleMembers = useCallback(async (): Promise<number> => {
    if (!auth.currentUser) return 0;
    try {
      const existingSnap = await getDocs(collection(db, 'customers'));
      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      const batch = writeBatch(db);
      let added = 0;
      for (const c of SEED_CUSTOMERS) {
        if (existingIds.has(c.id)) continue;
        batch.set(doc(db, 'customers', c.id), {
          ...stripUndefined({
            branchId: c.branchId,
            memberCode: c.memberCode,
            name: c.name,
            phone: c.phone,
            email: c.email || '',
            tier: c.tier,
            points: c.points,
            lifetimePoints: c.lifetimePoints ?? c.points,
            visitCount: c.visitCount ?? 1,
            totalSpent: c.totalSpent,
            favoriteItem: c.favoriteItem || '',
            pointHistory: c.pointHistory || [],
            note: c.note || '',
            isActive: c.isActive,
          }),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added++;
      }
      if (added > 0) {
        await batch.commit();
        showToast(
          lang === 'lo' ? `ເພີ່ມສະມາຊິກຕົວຢ່າງ ${added} ທ່ານສຳເລັດ` : `Loaded ${added} sample members`,
          'success',
        );
      }
      return added;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'customers/seed');
      return 0;
    }
  }, [lang, showToast]);

  const lastCustomerDisplaySigRef = useRef<string>('');
  const customerDisplayTimerRef = useRef<number | null>(null);

  const publishCustomerDisplay = useCallback(
    (rawPayload: Omit<CustomerDisplayState, 'updatedAtMs' | 'updatedByUid'>) => {
      const cleanBranchId = sanitizeBranchDocId(rawPayload.branchId);
      if (!cleanBranchId) return;

      const cleanItems = (rawPayload.items || []).slice(0, 120).map((it) => ({
        name: String(it.name || '').slice(0, 100),
        nameLo: String(it.nameLo || it.name || '').slice(0, 100),
        qty: Math.max(0, Number(it.qty) || 0),
        unitPrice: Math.max(0, Number(it.unitPrice) || 0),
        modifierDelta: Math.max(0, Number(it.modifierDelta) || 0),
        modifiersText: String(it.modifiersText || '').slice(0, 160),
        voided: Boolean(it.voided),
      }));

      const normalized: CustomerDisplayState = {
        branchId: cleanBranchId,
        branchName: String(rawPayload.branchName || 'Restaurant and SD Coffee TLD').trim().slice(0, 120) || 'Restaurant and SD Coffee TLD',
        branchNameLo: String(rawPayload.branchNameLo || rawPayload.branchName || 'Restaurant and SD Coffee TLD').trim().slice(0, 120) || 'Restaurant and SD Coffee TLD',
        orderNumber: String(rawPayload.orderNumber || '').trim().slice(0, 40),
        orderType: rawPayload.orderType,
        tableName: String(rawPayload.tableName || '').trim().slice(0, 60),
        currency: rawPayload.currency,
        exchangeRatesSnapshot: rawPayload.exchangeRatesSnapshot || settings.exchangeRates,
        status: rawPayload.status,
        paymentMethod: rawPayload.paymentMethod || '',
        items: cleanItems,
        subtotal: Math.max(0, Number(rawPayload.subtotal) || 0),
        discountAmount: Math.max(0, Number(rawPayload.discountAmount) || 0),
        serviceChargeAmount: Math.max(0, Number(rawPayload.serviceChargeAmount) || 0),
        taxAmount: Math.max(0, Number(rawPayload.taxAmount) || 0),
        netTotal: Math.max(0, Number(rawPayload.netTotal) || 0),
        paidAmount: Math.max(0, Number(rawPayload.paidAmount) || 0),
        dueAmount: Math.max(0, Number(rawPayload.dueAmount) || 0),
        changeAmount: Math.max(0, Number(rawPayload.changeAmount) || 0),
        updatedAtMs: Date.now(),
        updatedByUid: auth.currentUser?.uid || 'local',
      };

      const sig = JSON.stringify({
        ...normalized,
        updatedAtMs: 0,
        updatedByUid: '',
      });
      if (sig === lastCustomerDisplaySigRef.current) return;
      lastCustomerDisplaySigRef.current = sig;

      // 1) Zero-latency dual-monitor & local Wi-Fi/USB bridge sync
      latestCustomerDisplaysRef.current[cleanBranchId] = normalized;
      if (localBridgeSupported && accessStatus === 'ready') {
        void fetch('/api/local-bridge/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ customerDisplay: normalized }),
        }).catch(() => {
          // ignore local bridge push failure
        });
      }
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(`${CUSTOMER_DISPLAY_STORAGE_PREFIX}${cleanBranchId}`, JSON.stringify(normalized));
        } catch {
          // ignore localStorage quota issues
        }
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            const ch = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL_NAME);
            ch.postMessage({ type: 'customer_display_update', payload: normalized });
            ch.close();
          }
        } catch {
          // ignore BroadcastChannel unsupported
        }
      }

      // 2) Cross-device tablet/screen sync via Firestore (debounced >= 1s, skip redundant idle/mount & quota errors)
      if (!auth.currentUser || quotaExceededRef.current) return;
      if (typeof window !== 'undefined') {
        const fsSigKey = `tld_cd_fs_sig_${cleanBranchId}`;
        const fsStatusKey = `tld_cd_fs_status_${cleanBranchId}`;
        try {
          const prevFsSig = window.sessionStorage.getItem(fsSigKey) || '';
          const prevFsStatus = window.sessionStorage.getItem(fsStatusKey) || '';
          if (prevFsSig === sig) return;
          // Skip writing an initial 'idle' document on page mount if Firestore display wasn't showing an active bill
          if (normalized.status === 'idle' && (!prevFsStatus || prevFsStatus === 'idle')) {
            return;
          }
        } catch {
          // ignore sessionStorage errors
        }
        const uid = auth.currentUser.uid;
        if (customerDisplayTimerRef.current !== null) {
          window.clearTimeout(customerDisplayTimerRef.current);
        }
        customerDisplayTimerRef.current = window.setTimeout(() => {
          if (quotaExceededRef.current) return;
          void setDoc(doc(db, 'customerDisplays', cleanBranchId), {
            branchId: normalized.branchId,
            branchName: normalized.branchName,
            branchNameLo: normalized.branchNameLo,
            orderNumber: normalized.orderNumber,
            orderType: normalized.orderType,
            tableName: normalized.tableName,
            currency: normalized.currency,
            exchangeRatesSnapshot: normalized.exchangeRatesSnapshot,
            status: normalized.status,
            paymentMethod: normalized.paymentMethod,
            items: normalized.items,
            subtotal: normalized.subtotal,
            discountAmount: normalized.discountAmount,
            serviceChargeAmount: normalized.serviceChargeAmount,
            taxAmount: normalized.taxAmount,
            netTotal: normalized.netTotal,
            paidAmount: normalized.paidAmount,
            dueAmount: normalized.dueAmount,
            changeAmount: normalized.changeAmount,
            updatedAtMs: normalized.updatedAtMs,
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          })
            .then(() => {
              try {
                window.sessionStorage.setItem(fsSigKey, sig);
                window.sessionStorage.setItem(fsStatusKey, normalized.status);
              } catch {
                // ignore sessionStorage errors
              }
            })
            .catch((err) => {
              if (isQuotaExceededError(err)) {
                setQuotaExceededError(true);
              }
              console.warn('Customer display Firestore sync skipped:', err);
            });
        }, 1200);
      }
    },
    [accessStatus, localBridgeSupported, settings.exchangeRates],
  );

  // Refs for local bridge polling without restarting interval
  const kitchenTicketsRef = useRef(kitchenTickets);
  useEffect(() => {
    kitchenTicketsRef.current = kitchenTickets;
  }, [kitchenTickets]);

  const updateKitchenTicketStatusRef = useRef(updateKitchenTicketStatus);
  useEffect(() => {
    updateKitchenTicketStatusRef.current = updateKitchenTicketStatus;
  }, [updateKitchenTicketStatus]);

  const processPendingBridgeActions = useCallback(
    async (actions: Array<{ id: string; ticketId: string; status: KitchenTicket['status']; printed?: boolean }>) => {
      if (!Array.isArray(actions) || actions.length === 0) return;
      const toAck: string[] = [];
      for (const act of actions) {
        if (!act?.id || processedBridgeActionIdsRef.current.has(act.id)) continue;
        processedBridgeActionIdsRef.current.add(act.id);
        toAck.push(act.id);
        const ticket = kitchenTicketsRef.current.find((t) => t.id === act.ticketId);
        if (ticket) {
          await updateKitchenTicketStatusRef.current(ticket, act.status, act.printed);
        }
      }
      if (toAck.length > 0) {
        void fetch('/api/local-bridge/ack-actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: toAck }),
        }).catch(() => {
          // ignore ack error
        });
      }
    },
    [],
  );

  // Main POS PC -> Local Bridge push (branches, settings summary, KDS tickets, tables, reservations)
  useEffect(() => {
    if (!localBridgeSupported || accessStatus !== 'ready') return;
    const timer = window.setTimeout(() => {
      const payload = {
        branches,
        settingsSummary: {
          businessName: settings.businessName,
          businessNameLo: settings.businessNameLo,
          baseCurrency: settings.baseCurrency,
          exchangeRates: settings.exchangeRates,
        },
        customerDisplays: latestCustomerDisplaysRef.current,
        kitchenTickets,
        publicTables,
        tableReservations,
        productsSummary: products.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          nameLo: p.nameLo,
          categoryId: p.categoryId,
          station: p.station,
          price: p.price,
        })),
      };
      void fetch('/api/local-bridge/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const json = (await res.json()) as {
            pendingKdsActions?: Array<{ id: string; ticketId: string; status: KitchenTicket['status']; printed?: boolean }>;
          };
          if (json.pendingKdsActions?.length) {
            void processPendingBridgeActions(json.pendingKdsActions);
          }
        })
        .catch(() => {
          // ignore bridge push errors
        });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [
    accessStatus,
    branches,
    kitchenTickets,
    localBridgeSupported,
    processPendingBridgeActions,
    products,
    publicTables,
    settings.baseCurrency,
    settings.businessName,
    settings.businessNameLo,
    settings.exchangeRates,
    tableReservations,
  ]);

  // Main POS PC -> Poll for incoming KDS actions from USB/Wi-Fi tablets every 1.2s
  useEffect(() => {
    if (!localBridgeSupported || accessStatus !== 'ready') return;
    const poll = window.setInterval(() => {
      void fetch('/api/local-bridge/state')
        .then(async (res) => {
          if (!res.ok) return null;
          return (await res.json()) as {
            pendingKdsActions?: Array<{ id: string; ticketId: string; status: KitchenTicket['status']; printed?: boolean }>;
          };
        })
        .then((data) => {
          if (data?.pendingKdsActions?.length) {
            void processPendingBridgeActions(data.pendingKdsActions);
          }
        })
        .catch(() => {
          // ignore poll errors
        });
    }, 1200);
    return () => window.clearInterval(poll);
  }, [accessStatus, localBridgeSupported, processPendingBridgeActions]);

  // Unsigned-in Local Wi-Fi / USB Tablet Display Receiver (Screen 2 / Screen 3 KDS / Screen 4 Bar / Tables TV)
  useEffect(() => {
    if (!localBridgeSupported || accessStatus === 'ready' || displayMode === 'none') {
      if (accessStatus === 'ready') setLocalBridgeReady(false);
      return;
    }

    let active = true;
    const syncOnce = () => {
      void fetch('/api/local-bridge/state')
        .then(async (res) => {
          if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
          return (await res.json()) as {
            ready?: boolean;
            branches?: Branch[];
            settingsSummary?: Partial<BusinessSettings> | null;
            customerDisplays?: Record<string, CustomerDisplayState>;
            kitchenTickets?: KitchenTicket[];
            publicTables?: PublicTable[];
            tableReservations?: TableReservation[];
            productsSummary?: Array<Partial<Product>>;
          };
        })
        .then((data) => {
          if (!active || !data) return;
          if (!data.ready) {
            setLocalBridgeReady(false);
            return;
          }
          setLocalBridgeReady(true);
          if (data.customerDisplays) {
            setLocalCustomerDisplays(data.customerDisplays);
          }
          if (Array.isArray(data.kitchenTickets)) {
            setKitchenTickets((prev) => {
              const prevSig = JSON.stringify(prev.map((t) => `${t.id}:${t.status}:${t.printed}:${t.items?.length}`));
              const nextSig = JSON.stringify(
                data.kitchenTickets!.map((t) => `${t.id}:${t.status}:${t.printed}:${t.items?.length}`),
              );
              return prevSig === nextSig ? prev : data.kitchenTickets!;
            });
          }
          if (Array.isArray(data.tableReservations)) {
            setTableReservations((prev) => {
              const prevSig = JSON.stringify(prev.map((r) => `${r.id}:${r.status}:${r.date}:${r.time}`));
              const nextSig = JSON.stringify(
                data.tableReservations!.map((r) => `${r.id}:${r.status}:${r.date}:${r.time}`),
              );
              return prevSig === nextSig ? prev : data.tableReservations!;
            });
          }
          if (Array.isArray(data.branches) && data.branches.length > 0) {
            setBranches((prev) => (prev.length > 0 ? prev : data.branches!));
          }
          if (Array.isArray(data.publicTables) && data.publicTables.length > 0) {
            setPublicTables((prev) => (prev.length > 0 && isOnline ? prev : data.publicTables!));
          }
          if (Array.isArray(data.productsSummary) && data.productsSummary.length > 0) {
            setProducts((prev) => (prev.length > 0 ? prev : (data.productsSummary as Product[])));
          }
          if (data.settingsSummary) {
            setSettings((prev) => ({
              ...prev,
              businessName: data.settingsSummary?.businessName || prev.businessName,
              businessNameLo: data.settingsSummary?.businessNameLo || prev.businessNameLo,
              exchangeRates: data.settingsSummary?.exchangeRates || prev.exchangeRates,
            }));
          }
        })
        .catch(() => {
          // ignore local bridge poll failure
        });
    };

    syncOnce();
    const poll = window.setInterval(syncOnce, 1000);
    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, [accessStatus, displayMode, isOnline, localBridgeSupported]);

  const isLocalBridgeDisplay = localBridgeSupported && accessStatus !== 'ready' && localBridgeReady;

  // UAT Checklist & Backup/Restore
  const toggleUatItem = useCallback(
    async (itemId: string) => {
      if (!auth.currentUser) return;
      const next = uatCheckedIds.includes(itemId)
        ? uatCheckedIds.filter((i) => i !== itemId)
        : [...uatCheckedIds, itemId];
      setUatCheckedIds(next);
      try {
        await setDoc(doc(db, 'uatChecklist', 'main'), {
          checkedIds: next,
          updatedByUid: auth.currentUser.uid,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'uatChecklist/main');
      }
    },
    [uatCheckedIds],
  );

  const resetUatChecklist = useCallback(async () => {
    if (!auth.currentUser) return;
    setUatCheckedIds([]);
    try {
      await setDoc(doc(db, 'uatChecklist', 'main'), {
        checkedIds: [],
        updatedByUid: auth.currentUser.uid,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'uatChecklist/main');
    }
  }, []);

  const exportFullBackup = useCallback(() => {
    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      settings,
      branches,
      categories,
      modifierGroups,
      products,
      recipes,
      ingredients,
      suppliers,
      tables,
      accounts,
      employees,
    };
  }, [accounts, branches, categories, employees, ingredients, modifierGroups, products, recipes, settings, suppliers, tables]);

  const restoreFullBackup = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!auth.currentUser || !isOwner) return;
      const ok = await confirm({
        title: lang === 'lo' ? 'ຢືນຢັນການກູ້ຄືນຂໍ້ມູນ (Restore)' : 'Confirm Backup Restore',
        message:
          lang === 'lo'
            ? 'ຂໍ້ມູນສາຂາ, ເມນູ, ສູດອາຫານ, ສາງ ແລະ ໂຕະ ຈະຖືກຂຽນທັບດ້ວຍໄຟລ໌ Backup.'
            : 'Branches, menu, recipes, inventory, and tables will be restored from the backup JSON.',
        confirmLabel: lang === 'lo' ? 'ກູ້ຄືນທັນທີ' : 'Restore Now',
        danger: true,
      });
      if (!ok) return;

      const writeArr = async (colName: string, arr: unknown) => {
        if (!Array.isArray(arr) || arr.length === 0) return;
        const existingSnap = await getDocs(collection(db, colName));
        const existingMap = new Map<string, unknown>();
        existingSnap.docs.forEach((d) => {
          const data = d.data();
          if (data.createdAt) existingMap.set(d.id, data.createdAt);
        });

        const batch = writeBatch(db);
        let writeCount = 0;
        for (const row of arr) {
          if (!row || typeof row !== 'object') continue;
          const r = row as Record<string, unknown>;
          const id = String(r.id || makeId(colName.slice(0, 3)));
          const rest = { ...r };
          delete rest.id;
          delete rest.createdAtMs;
          delete rest.createdAt;
          delete rest.updatedAt;
          batch.set(doc(db, colName, id), {
            ...stripUndefined(rest),
            createdAt: existingMap.get(id) ?? serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          writeCount++;
        }
        if (writeCount > 0) {
          await batch.commit();
        }
      };

      try {
        await writeArr('branches', payload.branches);
        await writeArr('categories', payload.categories);
        await writeArr('modifierGroups', payload.modifierGroups);
        await writeArr('ingredients', payload.ingredients);
        await writeArr('suppliers', payload.suppliers);
        await writeArr('tables', payload.tables);
        await writeArr('accounts', payload.accounts);
        await writeArr('employees', payload.employees);
        await writeArr('products', payload.products);
        await writeArr('recipes', payload.recipes);
        await logAudit('all', 'RESTORE_BACKUP', 'system', 'backup', 'Restored full business snapshot');
        showToast(lang === 'lo' ? 'ກູ້ຄືນຂໍ້ມູນສຳເລັດ' : 'Backup restored successfully', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'backup/restore');
      }
    },
    [confirm, isOwner, lang, logAudit, showToast],
  );

  const value: CafeContextValue = {
    lang,
    setLang,
    displayCurrency,
    setDisplayCurrency,
    appSurface,
    setAppSurface,
    displayMode,
    setDisplayMode,
    displayStation,
    displayBranchId,
    enterDisplayScreen,
    exitDisplayScreen,
    screenModalState,
    openScreenModal,
    closeScreenModal,
    detachedScreen,
    detachedScreens,
    launchDetachedWindow,
    openThreeSplitScreens,
    closeDetachedWindow,
    detectedLanOrigins,
    detectedLanEntries,
    localBridgeSupported,
    isLocalBridgeDisplay,
    localCustomerDisplays,
    activeView,
    setActiveView,
    isLauncherOpen,
    openLauncher,
    closeLauncher,
    lastActiveModule,
    idleTimeoutSec,
    setIdleTimeoutSec,
    unsavedModules,
    setModuleUnsaved,
    clearUnsavedWork,
    posRequestedTableId,
    setPosRequestedTableId,
    openTableInPos,
    inventoryFilterRequest,
    setInventoryFilterRequest,
    openInventoryToBuy,
    purchasingAutoFillRequest,
    setPurchasingAutoFillRequest,
    openPurchasingAutoFill,
    selectedBranchId,
    setSelectedBranchId,
    effectiveBranchId,
    accessibleBranches,
    isSingleBranchRestricted,

    firebaseUser,
    userProfile,
    accessStatus,
    authError,
    signInWithGoogle,
    signInWithGoogleRedirect,
    logout,
    can,
    isOwner,

    isOnline,
    offlineQueue,
    syncOfflineQueue,
    quotaExceededError,
    dismissQuotaError,
    soundMuteOnlineOrder,
    setSoundMuteOnlineOrder,
    soundMuteNewOrder,
    setSoundMuteNewOrder,
    soundMuteReady,
    setSoundMuteReady,

    settings,
    branches,
    users,
    staffInvites,
    categories,
    modifierGroups,
    products,
    recipes,
    promotions,
    ingredients,
    stockMovements,
    suppliers,
    purchaseOrders,
    goodsReceipts,
    tables,
    publicTables,
    publicTableSlots,
    tableReservations,
    orders,
    onlineOrders,
    kitchenTickets,
    payments,
    accounts,
    cashShifts,
    expenses,
    employees,
    attendance,
    payroll,
    customers,
    auditLogs,
    uatCheckedIds,

    toast,
    showToast,
    pendingConfirm,
    confirm,
    resolveConfirm,
    printModal,
    setPrintModal,

    seedInitialDataIfEmpty,
    saveBusinessSettings,
    saveBranch,
    saveStaffInvite,
    deleteStaffInvite,
    updateUserProfileAdmin,
    deleteUserProfileAdmin,
    saveCategory,
    deleteCategory,
    saveModifierGroup,
    deleteModifierGroup,
    saveProduct,
    archiveProduct,
    deleteProductPermanent,
    bulkImportProducts,
    saveRecipe,
    savePromotion,
    deletePromotion,
    saveIngredient,
    linkSharedIngredientToRecipes,
    consolidateAllSharedIngredients,
    archiveIngredient,
    deleteIngredientPermanent,
    bulkImportIngredients,
    setIngredientKitchenStatus,
    markIngredientsRestocked,
    recordStockMovement,
    transferBranchStock,
    saveSupplier,
    archiveSupplier,
    deleteSupplierPermanent,
    createPurchaseOrder,
    updatePurchaseOrder,
    archivePurchaseOrder,
    deletePurchaseOrderPermanent,
    receivePurchaseOrder,
    payPurchaseOrder,
    saveTable,
    deleteTable,
    markTableClean,

    createOrUpdatePosOrder,
    reopenOrderFromHistory,
    updateTableGuests,
    sendOrderItemsToKitchen,
    recordOrderPayment,
    verifyManualPayment,
    updatePayment,
    deletePayment,
    refundOrderPayment,
    voidOrderItem,
    cancelPosOrder,
    holdPosOrder,
    recordCreditOrder,
    settleCreditOrder,
    voidCompletedOrder,
    restoreRecipeStockForOrder,
    moveOrderToTable,
    splitOrderItems,
    mergeOrders,
    assignOrderSponsor,
    saveCustomer,
    deleteCustomer,
    adjustCustomerPoints,
    seedSampleMembers,

    placePublicOnlineOrder,
    placePublicTableReservation,
    createStaffTableReservation,
    updateTableReservationStatus,
    updateTableReservationDetails,
    prepareReservationOrder,
    fireReservationPreOrderToKitchen,
    updateReservationAlertWindow,
    updateOnlineOrderStatus,
    confirmOnlineOrderCustomer,
    issueOnlineOrderReceipt,
    deleteCancelledOnlineOrder,
    deleteCancelledReservation,
    updateKitchenTicketStatus,

    ensureDefaultBranchAccount,
    saveAccount,
    deleteAccount,
    openCashShift,
    updateCashShift,
    deleteCashShift,
    closeCashShift,
    recordExpense,
    updateExpense,
    deleteExpense,

    saveEmployee,
    archiveEmployee,
    deleteEmployeePermanent,
    recordAttendance,
    giveEmployeeAdvance,
    saveAndPayPayroll,
    updatePayroll,

    publishCustomerDisplay,
    toggleUatItem,
    resetUatChecklist,
    exportFullBackup,
    restoreFullBackup,
  };

  return <CafeContext.Provider value={value}>{children}</CafeContext.Provider>;
}

export function useCafe() {
  const ctx = useContext(CafeContext);
  if (!ctx) throw new Error('useCafe must be used inside CafeProvider');
  return ctx;
}
