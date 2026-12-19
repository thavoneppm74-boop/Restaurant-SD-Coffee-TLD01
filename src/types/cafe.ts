export type LanguageCode = 'lo' | 'en';
export type CurrencyCode = 'LAK' | 'THB' | 'USD';

export interface ExchangeRates {
  LAK: number; // 1 LAK = 1
  THB: number; // e.g., 1 THB = 650 LAK
  USD: number; // e.g., 1 USD = 22000 LAK
}

export type UserRole = 'owner' | 'manager' | 'cashier' | 'kitchen' | 'store' | 'accountant';

export type ModuleKey =
  | 'dashboard'
  | 'pos'
  | 'tables'
  | 'kds'
  | 'online_orders'
  | 'finance'
  | 'menu'
  | 'recipes'
  | 'inventory'
  | 'purchasing'
  | 'employees'
  | 'members'
  | 'reports'
  | 'settings';

export type PermissionAction = 'view' | 'create' | 'edit' | 'approve' | 'delete';
export type PermissionsMap = Partial<Record<ModuleKey, Partial<Record<PermissionAction, boolean>>>>;

export interface BusinessSettings {
  id: string;
  businessName: string;
  businessNameLo: string;
  tagline?: string;
  baseCurrency: CurrencyCode;
  exchangeRates: ExchangeRates;
  taxRate: number;
  serviceChargeRate: number;
  receiptFooter?: string;
  printerConfig?: {
    receiptWidth: '80mm' | '58mm';
    autoPrintKitchen: boolean;
    cashDrawerPulse: boolean;
    barcodePrefix?: string;
  };
  loyaltyConfig?: LoyaltyConfig;
  posAutoHideSeconds?: number;
  onlineHeroImageUrl?: string;
  managerPin?: string;
  soundAlerts?: {
    onlineOrderEnabled?: boolean;
    newOrderEnabled: boolean;
    readyOrderEnabled: boolean;
  };
  voiceAssistantConfig?: VoiceAssistantConfig;
  updatedByUid: string;
}

export type MicDistanceMode = 'near' | 'medium' | 'far';

export interface VoiceAssistantConfig {
  enabled?: boolean;
  assistantName: string;
  voiceGender: 'female' | 'male';
  voiceName?: string;
  micDistance: MicDistanceMode;
  liveModeEnabled?: boolean;
  autoSleepSeconds?: number;
  autoGreeting?: boolean;
}

export interface LoyaltyTierRule {
  minPoints: number;
  discountPercent: number;
}

export interface LoyaltyConfig {
  lakPerEarnPoint: number;
  lakPerRedeemPoint: number;
  minRedeemPoints: number;
  welcomeBonusPoints: number;
  tiers: Record<MemberTier, LoyaltyTierRule>;
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  nameLo: string;
  address?: string;
  phone?: string;
  openHours?: string;
  isActive: boolean;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  branchId: string; // 'all' or specific branchId
  isActive: boolean;
  permissions: PermissionsMap;
}

export interface StaffInvite {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  branchId: string;
  isActive: boolean;
  permissions: PermissionsMap;
  createdByUid: string;
}

export interface Category {
  id: string;
  name: string;
  nameLo: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ModifierOption {
  id: string;
  name: string;
  nameLo: string;
  priceDelta: number;
}

export interface ModifierGroup {
  id: string;
  name: string;
  nameLo: string;
  required: boolean;
  multiSelect: boolean;
  options: ModifierOption[];
}

export type KitchenStation = 'kitchen' | 'bar' | 'dessert';

export interface Product {
  id: string;
  sku: string;
  name: string;
  nameLo: string;
  description?: string;
  categoryId: string;
  station: KitchenStation;
  price: number;
  cost: number;
  imageUrl?: string;
  modifierGroupIds?: string[];
  branchOverrides?: Record<string, { price?: number; isActive?: boolean }>;
  showOnline: boolean;
  isActive: boolean;
  isArchived?: boolean;
  archivedAtMs?: number;
}

export type RecipeSizeKey = 'small' | 'regular' | 'large';

export interface RecipeItem {
  ingredientId: string;
  ingredientName: string;
  qtyBase: number;
  baseUnit: 'g' | 'ml' | 'piece';
  isCustom?: boolean;
  estimatedUnitCost?: number;
}

export interface Recipe {
  id: string;
  productId: string;
  items: RecipeItem[];
  sizeVariants?: Partial<Record<RecipeSizeKey, RecipeItem[]>>;
  totalCost: number;
  note?: string;
}

export interface IngredientBatch {
  id: string;
  qtyBase: number;
  unitCost: number;
  expiryDate?: string; // YYYY-MM-DD
  receivedAt: string;
}

export interface Ingredient {
  id: string;
  sku: string;
  name: string;
  nameLo: string;
  category: string;
  baseUnit: 'g' | 'ml' | 'piece';
  purchaseUnit: 'kg' | 'L' | 'box' | 'bag' | 'piece';
  conversionFactor: number;
  minStock: number;
  wacCostPerBaseUnit: number;
  branchStocks: Record<string, number>;
  batches: IngredientBatch[];
  kitchenStatus?: 'ok' | 'low' | 'out';
  isArchived?: boolean;
  archivedAtMs?: number;
}

export type StockMovementType =
  | 'receive'
  | 'issue'
  | 'transfer_in'
  | 'transfer_out'
  | 'count_adjust'
  | 'spoilage'
  | 'sale_deduct';

export interface StockMovement {
  id: string;
  branchId: string;
  ingredientId: string;
  ingredientName: string;
  type: StockMovementType;
  qtyBase: number;
  unitCost: number;
  referenceId?: string;
  note?: string;
  createdByUid: string;
  createdAtMs: number;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  balanceDue: number;
  isActive: boolean;
  isArchived?: boolean;
  archivedAtMs?: number;
}

export interface PurchaseOrderItem {
  ingredientId: string;
  ingredientName: string;
  purchaseUnit: string;
  conversionFactor: number;
  orderedQty: number;
  receivedQty: number;
  unitPrice: number;
  expiryDate?: string;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  branchId: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseOrderItem[];
  totalAmount: number;
  receivedAmount: number;
  paidAmount: number;
  status: 'draft' | 'ordered' | 'partial_received' | 'received' | 'cancelled';
  note?: string;
  createdByUid: string;
  createdAtMs: number;
  isArchived?: boolean;
  archivedAtMs?: number;
}

export interface GoodsReceipt {
  id: string;
  grNumber: string;
  poId: string;
  branchId: string;
  items: { ingredientId: string; ingredientName: string; receivedQty: number; unitPrice: number; expiryDate?: string }[];
  totalValue: number;
  note?: string;
  receivedByUid: string;
  createdAtMs: number;
}

export type TableStatus = 'available' | 'occupied' | 'reserved' | 'billing' | 'cleaning';

export interface DiningTable {
  id: string;
  branchId: string;
  code: string;
  name: string;
  nameLo?: string;
  zone: string;
  zoneLo?: string;
  seats: number;
  status: TableStatus;
  posX: number;
  posY: number;
  currentOrderId?: string;
  actualGuests?: number;
  occupiedAtMs?: number;
  reservation?: {
    reservationId?: string;
    bookedAtMs?: number;
    guestName: string;
    guestPhone: string;
    date?: string;
    time: string;
    guests?: number;
    note?: string;
    preOrderItems?: OrderLineItem[];
    alertMinutesBefore?: number;
  };
}

export interface PublicTable {
  id: string;
  branchId: string;
  code: string;
  name: string;
  nameLo?: string;
  zone: string;
  zoneLo?: string;
  seats: number;
  status: TableStatus;
  reservedDate?: string;
  reservedTime?: string;
  reservedGuests?: number;
}

export type TableReservationStatus = 'pending' | 'confirmed' | 'seated' | 'completed' | 'cancelled';

export interface TableReservation {
  id: string;
  reservationNumber: string;
  branchId: string;
  tableId: string;
  tableCode: string;
  tableName: string;
  tableNameLo?: string;
  zone: string;
  zoneLo?: string;
  guestName: string;
  guestPhone: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  guests: number;
  note?: string;
  preOrderItems?: OrderLineItem[];
  preOrderTotal?: number;
  preOrderCurrency?: CurrencyCode;
  linkedOrderId?: string;
  alertMinutesBefore?: number;
  status: TableReservationStatus;
  createdAtMs: number;
}

export interface PublicTableSlot {
  id: string;
  branchId: string;
  tableId: string;
  date: string;
  time: string;
  guests: number;
  hasPreOrder?: boolean;
  status: TableReservationStatus;
  createdAtMs: number;
}

export interface OrderItemModifier {
  groupName: string;
  optionName: string;
  priceDelta: number;
}

export interface OrderLineItem {
  lineId: string;
  productId: string;
  name: string;
  nameLo: string;
  station: KitchenStation;
  qty: number;
  unitPrice: number;
  modifierDelta: number;
  modifiers: OrderItemModifier[];
  note?: string;
  sentToKitchen: boolean;
  isAddOn?: boolean;
  cogsPerUnit: number;
  giftedToTableIds?: string[];
  giftedToTableNames?: string[];
  voided?: boolean;
  voidReason?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  branchId: string;
  source: 'pos' | 'online';
  orderType: 'dine_in' | 'takeaway' | 'delivery';
  tableId?: string;
  tableName?: string;
  guestCount?: number;
  scheduledForMs?: number;
  reservationId?: string;
  reservationDate?: string;
  reservationTime?: string;
  alertMinutesBefore?: number;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  deliveryAddress?: string;
  items: OrderLineItem[];
  currency: CurrencyCode;
  exchangeRatesSnapshot: ExchangeRates;
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount: number;
  taxAmount: number;
  netTotal: number;
  paidAmount: number;
  dueAmount: number;
  cogsCost: number;
  status: 'open' | 'sent' | 'completed' | 'cancelled';
  paymentStatus: 'unpaid' | 'partial' | 'pending_verification' | 'paid' | 'credit';
  isHeld?: boolean;
  heldAtMs?: number;
  creditCustomerName?: string;
  creditCustomerPhone?: string;
  creditDueDate?: string;
  creditNote?: string;
  creditSettledAtMs?: number;
  voidedByUid?: string;
  voidAuthorizedBy?: string;
  promotionId?: string;
  promotionName?: string;
  promoDiscountAmount?: number;
  paidByOrderId?: string;
  paidByTableId?: string;
  paidByTableName?: string;
  sponsoredNote?: string;
  voidReason?: string;
  clientRequestId?: string;
  createdByUid: string;
  createdAtMs: number;
}

export type OnlineOrderStatus =
  | 'received'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'delivering'
  | 'completed'
  | 'cancelled';

export interface OnlineOrder {
  id: string;
  orderNumber: string;
  branchId: string;
  orderType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  deliveryVillage?: string;
  deliveryDistrict?: string;
  deliveryAddress?: string;
  note?: string;
  items: OrderLineItem[];
  currency: CurrencyCode;
  exchangeRatesSnapshot: ExchangeRates;
  subtotal: number;
  netTotal: number;
  paymentMethod: 'cash' | 'bank_transfer' | 'qr';
  paymentReference?: string;
  paymentStatus: 'unpaid' | 'pending_verification' | 'verified';
  status: OnlineOrderStatus;
  linkedOrderId?: string;
  posCustomerConfirmed?: boolean;
  receiptIssued?: boolean;
  receiptIssuedAtMs?: number;
  createdAtMs: number;
}

export interface KitchenTicket {
  id: string;
  ticketNumber: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  onlineOrderId?: string;
  source: 'pos' | 'online';
  tableName: string;
  station: KitchenStation;
  items: { name: string; nameLo: string; qty: number; modifiersText?: string; note?: string; isAddOn?: boolean }[];
  status: 'pending' | 'preparing' | 'ready' | 'cancelled';
  printed: boolean;
  scheduledForMs?: number;
  bookedAtMs?: number;
  reservationId?: string;
  reservationNumber?: string;
  reservationDate?: string;
  reservationTime?: string;
  guestCount?: number;
  alertMinutesBefore?: number;
  createdAtMs: number;
}

export interface Payment {
  id: string;
  branchId: string;
  orderId: string;
  orderNumber: string;
  accountId: string;
  method: 'cash' | 'bank_transfer' | 'qr';
  currency: CurrencyCode;
  amount: number;
  exchangeRate: number;
  baseAmount: number;
  cashTendered?: number;
  changeAmount?: number;
  reference?: string;
  status: 'pending_verification' | 'verified' | 'refunded';
  verifiedByUid?: string;
  createdByUid: string;
  createdAtMs: number;
}

export interface Account {
  id: string;
  branchId: string;
  name: string;
  nameLo: string;
  type: 'cash_drawer' | 'bank' | 'qr' | 'petty_cash';
  currency: CurrencyCode;
  initialBalance?: number;
  balance: number;
}

export interface CashShift {
  id: string;
  branchId: string;
  accountId: string;
  shiftDate?: string;
  shiftMonth?: string;
  openedByUid: string;
  openedByName: string;
  closedByUid?: string;
  closedByName?: string;
  openingFloat: number;
  cashIn?: number;
  cashOut?: number;
  expectedCash: number;
  countedCash?: number;
  variance?: number;
  note?: string;
  status: 'open' | 'closed';
  openedAtMs: number;
  closedAtMs?: number;
}

export type ExpenseCategory =
  | 'ingredients'
  | 'payroll'
  | 'rent'
  | 'electricity'
  | 'water'
  | 'internet'
  | 'repair'
  | 'marketing'
  | 'other';

export interface Expense {
  id: string;
  branchId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: CurrencyCode;
  baseAmount: number;
  accountId: string;
  expenseMonth?: string;
  paidDate?: string;
  referenceId?: string;
  createdByUid: string;
  createdAtMs: number;
}

export interface Employee {
  id: string;
  branchId: string;
  name: string;
  position: string;
  phone?: string;
  baseSalary: number;
  advanceBalance: number;
  isActive: boolean;
  isArchived?: boolean;
  archivedAtMs?: number;
}

export interface Attendance {
  id: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  date: string;
  clockIn?: string;
  clockOut?: string;
  status: 'present' | 'late' | 'absent' | 'leave';
  otHours: number;
  lateMinutes?: number;
}

export interface Payroll {
  id: string;
  branchId: string;
  employeeId: string;
  employeeName: string;
  period: string;
  paidDate?: string;
  baseSalary: number;
  otHours?: number;
  otPay: number;
  bonus: number;
  advanceDeducted: number;
  otherDeductions: number;
  netPay: number;
  status: 'draft' | 'paid';
  paidAccountId?: string;
  createdByUid: string;
  createdAtMs: number;
}

export type MemberTier = 'bronze' | 'silver' | 'gold' | 'vip';

export interface MemberPointLog {
  id: string;
  delta: number;
  balanceAfter: number;
  description: string;
  reference?: string;
  createdAtMs: number;
}

export interface Customer {
  id: string;
  branchId: string;
  memberCode?: string;
  name: string;
  phone: string;
  email?: string;
  tier?: MemberTier;
  points: number;
  lifetimePoints?: number;
  visitCount?: number;
  totalSpent: number;
  favoriteItem?: string;
  pointHistory?: MemberPointLog[];
  note?: string;
  isActive?: boolean;
}

export interface Promotion {
  id: string;
  code: string;
  name: string;
  nameLo: string;
  description?: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSpend: number;
  maxDiscount?: number;
  applicableScope: 'all' | 'pos' | 'online';
  startDate?: string;
  endDate?: string;
  isActive: boolean;
}

export interface AuditLog {
  id: string;
  branchId: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAtMs: number;
}

export type DisplayScreenMode = 'none' | 'customer' | 'kds' | 'tables' | 'bank_transfers' | 'menu_board';
export type DisplayStationParam = 'all' | 'kitchen' | 'bar' | 'dessert' | 'bar_dessert';

export interface CustomerDisplayLineItem {
  name: string;
  nameLo: string;
  qty: number;
  unitPrice: number;
  modifierDelta: number;
  modifiersText: string;
  voided: boolean;
}

export interface CustomerDisplayState {
  branchId: string;
  branchName: string;
  branchNameLo: string;
  orderNumber: string;
  orderType: 'dine_in' | 'takeaway' | 'delivery';
  tableName: string;
  currency: CurrencyCode;
  exchangeRatesSnapshot: ExchangeRates;
  status: 'idle' | 'active' | 'paying' | 'paid';
  paymentMethod: '' | 'cash' | 'bank_transfer' | 'qr';
  items: CustomerDisplayLineItem[];
  subtotal: number;
  discountAmount: number;
  serviceChargeAmount: number;
  taxAmount: number;
  netTotal: number;
  paidAmount: number;
  dueAmount: number;
  changeAmount: number;
  updatedAtMs: number;
  updatedByUid: string;
}

