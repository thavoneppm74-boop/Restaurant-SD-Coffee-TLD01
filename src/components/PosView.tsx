import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Award,
  Ban,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Coffee,
  CreditCard,
  Crown,
  Eye,
  EyeOff,
  Gift,
  GitMerge,
  Globe,
  HandCoins,
  History,
  KeyRound,
  Lock,
  MapPin,
  Minus,
  Monitor,
  PauseCircle,
  Pencil,
  Percent,
  Phone,
  PlayCircle,
  Plus,
  Printer,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Split,
  Trash2,
  Truck,
  User,
  UserCheck,
  UserPlus,
  Users,
  Utensils,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  labelMemberTier,
  labelOnlineOrderStatus,
  labelOrderStatus,
  labelOrderType,
  labelPaymentMethod,
  labelPaymentStatus,
  labelReservationStatus,
  labelStation,
  labelTableName,
  labelTableStatus,
  labelTableZone,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import type {
  CurrencyCode,
  Customer,
  ModifierGroup,
  ModifierOption,
  OnlineOrder,
  OnlineOrderStatus,
  Order,
  OrderItemModifier,
  OrderLineItem,
  Product,
  TableReservation,
} from '../types/cafe';
import {
  computeOrderFinancials,
  convertCurrency,
  formatDateDMY,
  formatDateTime,
  formatElapsedDuration,
  formatMoney,
  formatShortReservationBadge,
  formatTimeHM,
  getTicketExpectedPrepMinutes,
  getTicketTimingInfo,
  makeId,
  normalizeMemberTier,
  parseReservationDateTimeMs,
  pointsToBaseDiscount,
  resolveLoyaltyConfig,
  sortProductsByCategoryAndOrder,
  sortTablesByZoneAndNumber,
  toLocalYMD,
} from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { PinVerifyModal } from './PinVerifyModal';

type PosMode = 'dine_in' | 'takeaway' | 'delivery' | 'online' | 'credit' | 'all' | 'history';

function WheelScrollStrip({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta !== 0) {
        e.preventDefault();
        el.scrollLeft += delta;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  return (
    <div ref={ref} className={`no-scrollbar overflow-x-auto ${className}`}>
      {children}
    </div>
  );
}

export function PosView() {
  const {
    lang,
    displayCurrency,
    selectedBranchId,
    effectiveBranchId,
    branches,
    categories,
    products,
    modifierGroups,
    promotions,
    recipes,
    tables,
    tableReservations,
    orders,
    onlineOrders,
    kitchenTickets,
    accounts,
    customers,
    settings,
    firebaseUser,
    userProfile,
    isOwner,
    can,
    createOrUpdatePosOrder,
    updateTableGuests,
    markTableClean,
    sendOrderItemsToKitchen,
    recordOrderPayment,
    voidOrderItem,
    cancelPosOrder,
    holdPosOrder,
    recordCreditOrder,
    voidCompletedOrder,
    moveOrderToTable,
    splitOrderItems,
    mergeOrders,
    assignOrderSponsor,
    saveCustomer,
    adjustCustomerPoints,
    reopenOrderFromHistory,
    prepareReservationOrder,
    updateTableReservationStatus,
    updateTableReservationDetails,
    updateOnlineOrderStatus,
    confirmOnlineOrderCustomer,
    issueOnlineOrderReceipt,
    ensureDefaultBranchAccount,
    setAppSurface,
    setPrintModal,
    publishCustomerDisplay,
    posRequestedTableId,
    setPosRequestedTableId,
    setModuleUnsaved,
    confirm,
    showToast,
  } = useCafe();

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyPeriodScope, setHistoryPeriodScope] = useState<'day' | 'month' | 'year' | 'all'>('day');
  const [historyDate, setHistoryDate] = useState(() => toLocalYMD());
  const [historyMonth, setHistoryMonth] = useState(() => toLocalYMD().slice(0, 7));
  const [historyYear, setHistoryYear] = useState(() => toLocalYMD().slice(0, 4));
  const [historyBillType, setHistoryBillType] = useState<'all' | 'dine_in' | 'takeaway' | 'delivery' | 'online' | 'reservation'>('all');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'paid' | 'open' | 'reservation' | 'credit' | 'cancelled'>('all');
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [previewDisplayOrder, setPreviewDisplayOrder] = useState<Order | null>(null);
  const [posMode, setPosMode] = useState<PosMode>('dine_in');
  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [isBillVisible, setIsBillVisible] = useState<boolean>(false);
  const [orderCurrency, setOrderCurrency] = useState<CurrencyCode>(displayCurrency || settings.baseCurrency);
  const [discountInput, setDiscountInput] = useState<string>('0');

  const canPosCreate = can('pos', 'create') || can('pos', 'edit') || can('pos', 'approve');
  const canPosEdit = can('pos', 'edit') || can('pos', 'create');
  const canPosApprove = can('pos', 'approve') || can('pos', 'create') || can('pos', 'edit');
  const canPosDelete = can('pos', 'delete') || can('pos', 'edit');

  // Modifier Modal State
  const [pickingProduct, setPickingProduct] = useState<Product | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<Record<string, ModifierOption[]>>({});
  const [itemNote, setItemNote] = useState('');

  // Quick Serving Option Modal on Existing Cart Line
  const [servingEditLine, setServingEditLine] = useState<OrderLineItem | null>(null);

  // Auto-open linked POS bill once both Verify Payment and Delivered are completed on an Online Order
  const [pendingOpenOnlineOrderId, setPendingOpenOnlineOrderId] = useState<string | null>(null);

  // Edit Online Table Reservation Modal
  const [editingReservation, setEditingReservation] = useState<{
    res: TableReservation;
    guestName: string;
    guestPhone: string;
    date: string;
    time: string;
    guests: number;
    tableId: string;
    note: string;
    busy: boolean;
  } | null>(null);

  // Gift Item to Tables Modal
  const [giftingLine, setGiftingLine] = useState<OrderLineItem | null>(null);
  const [giftTableIds, setGiftTableIds] = useState<string[]>([]);

  // Sponsor / Pay for Another Table Modal
  const [showSponsorModal, setShowSponsorModal] = useState(false);

  // Payment Modal State
  const [showPayModal, setShowPayModal] = useState(false);
  const [payMethod, setPayMethod] = useState<'cash' | 'bank_transfer' | 'qr' | 'mixed'>('cash');
  const [payCurrency, setPayCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [payAmount, setPayAmount] = useState<string>('');
  const [cashTendered, setCashTendered] = useState<string>('');
  const [payAccountId, setPayAccountId] = useState<string>('');
  const [payReference, setPayReference] = useState<string>('');
  const [mixedCashAmount, setMixedCashAmount] = useState<string>('');
  const [mixedTransferAmount, setMixedTransferAmount] = useState<string>('');
  const [mixedTransferMethod, setMixedTransferMethod] = useState<'bank_transfer' | 'qr'>('bank_transfer');
  const [mixedCashAccountId, setMixedCashAccountId] = useState<string>('');
  const [mixedTransferAccountId, setMixedTransferAccountId] = useState<string>('');
  const [mixedConvertRemainderToCredit, setMixedConvertRemainderToCredit] = useState(false);
  const [mixedCreditName, setMixedCreditName] = useState('');
  const [mixedCreditPhone, setMixedCreditPhone] = useState('');
  const [cashVerifiedChecked, setCashVerifiedChecked] = useState(false);
  const [transferVerifiedChecked, setTransferVerifiedChecked] = useState(false);
  const [slipChecking, setSlipChecking] = useState(false);
  const [slipCheckResult, setSlipCheckResult] = useState<{
    ok: boolean;
    amountDetected?: number | null;
    message: string;
  } | null>(null);
  const [includeSponsoredIds, setIncludeSponsoredIds] = useState<string[]>([]);
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payError, setPayError] = useState('');
  const [autoSendUnsentOnPay, setAutoSendUnsentOnPay] = useState(true);
  const [cancellingBill, setCancellingBill] = useState(false);
  const [onlineActionBusyId, setOnlineActionBusyId] = useState<string | null>(null);

  // Move / Split / Merge Modals
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showSplitModal, setShowSplitModal] = useState(false);
  const [splitLineIds, setSplitLineIds] = useState<string[]>([]);
  const [splitPayerTableId, setSplitPayerTableId] = useState<string>('');
  const [showMergeModal, setShowMergeModal] = useState(false);

  // Representative Guest Contact, Member Loyalty, Actual Guest Count & KDS Checkout Guard
  const [draftCustomerId, setDraftCustomerId] = useState('');
  const [draftCustomerName, setDraftCustomerName] = useState('');
  const [draftCustomerPhone, setDraftCustomerPhone] = useState('');
  const [draftGuestCount, setDraftGuestCount] = useState<number>(1);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [showInlineRegPhone, setShowInlineRegPhone] = useState(false);
  const [inlineRegPhone, setInlineRegPhone] = useState('');
  const customerNameBoxRef = useRef<HTMLDivElement | null>(null);
  const billPanelRef = useRef<HTMLDivElement | null>(null);
  const activeOrderRef = useRef<Order | null>(null);
  const discountSaveTimerRef = useRef<number | null>(null);
  const pendingDiscountValRef = useRef<{ orderId: string; valStr: string } | null>(null);
  const [redeemPointsInput, setRedeemPointsInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [kdsBlockedAlert, setKdsBlockedAlert] = useState<{ title: string; details: string[] } | null>(null);

  // PIN-gated discount, Credit Checkout, and Completed Bill Void states
  const [discountPinUnlocked, setDiscountPinUnlocked] = useState(false);
  const [showDiscountPinModal, setShowDiscountPinModal] = useState(false);
  const [showCreditModal, setShowCreditModal] = useState(false);
  const [creditCustomerName, setCreditCustomerName] = useState('');
  const [creditCustomerPhone, setCreditCustomerPhone] = useState('');
  const [creditDueDate, setCreditDueDate] = useState('');
  const [creditNote, setCreditNote] = useState('');
  const [creditFormError, setCreditFormError] = useState('');
  const [creditSubmitting, setCreditSubmitting] = useState(false);
  const [creditPinOpen, setCreditPinOpen] = useState(false);
  const [voidReasonModal, setVoidReasonModal] = useState<{ order: Order; reason: string } | null>(null);
  const [voidPinTarget, setVoidPinTarget] = useState<{ order: Order; reason: string } | null>(null);

  const activePosPromotions = useMemo(() => {
    const todayYmd = toLocalYMD();
    return promotions.filter((p) => {
      if (!p.isActive || p.applicableScope === 'online') return false;
      if (p.startDate && todayYmd < p.startDate) return false;
      if (p.endDate && todayYmd > p.endDate) return false;
      return true;
    });
  }, [promotions]);

  const calcPromoDiscountInCurrency = (promoId: string | undefined, subtotalInOrderCur: number, ord: Order): number => {
    if (!promoId) return 0;
    const promo = promotions.find((p) => p.id === promoId);
    if (!promo) return 0;
    const minSpendInCur = convertCurrency(
      promo.minSpend || 0,
      settings.baseCurrency,
      ord.currency,
      ord.exchangeRatesSnapshot,
    );
    if (subtotalInOrderCur < minSpendInCur) return 0;
    let raw = 0;
    if (promo.discountType === 'percent') {
      raw = (subtotalInOrderCur * promo.discountValue) / 100;
      if (promo.maxDiscount && promo.maxDiscount > 0) {
        const capInCur = convertCurrency(
          promo.maxDiscount,
          settings.baseCurrency,
          ord.currency,
          ord.exchangeRatesSnapshot,
        );
        raw = Math.min(raw, capInCur);
      }
    } else {
      raw = convertCurrency(promo.discountValue, settings.baseCurrency, ord.currency, ord.exchangeRatesSnapshot);
    }
    const clamped = Math.min(subtotalInOrderCur, Math.max(0, raw));
    return ord.currency === 'LAK' ? Math.round(clamped) : Math.round(clamped * 100) / 100;
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (customerNameBoxRef.current && !customerNameBoxRef.current.contains(e.target as Node)) {
        setCustomerDropdownOpen(false);
        setShowInlineRegPhone(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  // Note: Screen inactivity now bounces back directly to the Big-Icon Home Launcher via CafeContext,
  // preserving the open POS bill panel (`isBillVisible`) and any unsent cart/modal work intact.

  const effectiveOrderType: 'dine_in' | 'takeaway' | 'delivery' =
    posMode === 'takeaway' ? 'takeaway' : posMode === 'delivery' ? 'delivery' : 'dine_in';

  const branchTables = useMemo(
    () => sortTablesByZoneAndNumber(tables.filter((t) => t.branchId === effectiveBranchId)),
    [effectiveBranchId, tables],
  );
  const branchOrders = useMemo(
    () =>
      orders
        .filter((o) => o.branchId === effectiveBranchId && o.status !== 'completed' && o.status !== 'cancelled')
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [effectiveBranchId, orders],
  );
  const branchAccounts = useMemo(
    () => accounts.filter((a) => a.branchId === effectiveBranchId),
    [accounts, effectiveBranchId],
  );
  const selectablePayAccounts = useMemo(() => {
    if (branchAccounts.length > 0) return branchAccounts;
    if (isOwner || userProfile?.branchId === 'all') return accounts;
    return accounts.filter((a) => !userProfile?.branchId || a.branchId === userProfile.branchId);
  }, [accounts, branchAccounts, isOwner, userProfile?.branchId]);

  const activeOrder: Order | null = useMemo(() => {
    if (!activeOrderId) return null;
    return orders.find((o) => o.id === activeOrderId) || null;
  }, [activeOrderId, orders]);
  activeOrderRef.current = activeOrder;

  useEffect(() => {
    if (!activeOrder) return;
    if (pendingDiscountValRef.current?.orderId === activeOrder.id) return;
    const savedManual = Math.max(0, (activeOrder.discountAmount || 0) - (activeOrder.promoDiscountAmount || 0));
    setDiscountInput(String(savedManual));
  }, [activeOrder?.id, activeOrder?.discountAmount, activeOrder?.promoDiscountAmount]);

  useEffect(() => {
    return () => {
      if (discountSaveTimerRef.current !== null) {
        window.clearTimeout(discountSaveTimerRef.current);
      }
    };
  }, []);

  // Track active unsaved POS work (unsent cart items, open checkout/modifier/table modals, or typed guest info)
  useEffect(() => {
    const hasUnsentItems = Boolean(
      activeOrder &&
        activeOrder.status !== 'completed' &&
        activeOrder.status !== 'cancelled' &&
        activeOrder.items.some((it) => !it.voided && !it.sentToKitchen),
    );
    const hasOpenModal = Boolean(
      pickingProduct ||
        servingEditLine ||
        showPayModal ||
        showCreditModal ||
        editingReservation ||
        giftingLine ||
        showSponsorModal ||
        showMoveModal ||
        showSplitModal ||
        showMergeModal ||
        showMemberModal ||
        voidReasonModal,
    );
    const hasDraftGuest = Boolean(draftCustomerName.trim() || draftCustomerPhone.trim());

    if (showPayModal || showCreditModal) {
      setModuleUnsaved('pos', lang === 'lo' ? 'ກຳລັງຊຳລະເງິນ / ບັນທຶກບິນຄ້າງຈ່າຍ' : 'Checkout dialog in progress');
    } else if (hasUnsentItems) {
      setModuleUnsaved(
        'pos',
        lang === 'lo' ? 'ມີລາຍການໃນບິນທີ່ຍັງບໍ່ທັນສົ່ງຄົວ/ຊຳລະ' : 'Unsent items in active POS bill',
      );
    } else if (hasOpenModal || hasDraftGuest) {
      setModuleUnsaved('pos', lang === 'lo' ? 'ກຳລັງປ້ອນຂໍ້ມູນການຂາຍຍັງບໍ່ແລ້ວ' : 'POS form in progress');
    } else {
      setModuleUnsaved('pos', null);
    }
  }, [
    activeOrder,
    draftCustomerName,
    draftCustomerPhone,
    editingReservation,
    giftingLine,
    lang,
    pickingProduct,
    servingEditLine,
    setModuleUnsaved,
    showCreditModal,
    showMemberModal,
    showMergeModal,
    showMoveModal,
    showPayModal,
    showSplitModal,
    showSponsorModal,
    voidReasonModal,
  ]);

  const paidDisplayHoldRef = useRef<number>(0);
  const paidDisplayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const branchObj = branches.find((b) => b.id === effectiveBranchId);
    const branchName = branchObj?.name || 'Restaurant and SD Coffee TLD';
    const branchNameLo = branchObj?.nameLo || branchName;
    const displaySourceOrder = activeOrder || previewDisplayOrder;

    if (displaySourceOrder) {
      paidDisplayHoldRef.current = 0;
      if (paidDisplayTimerRef.current !== null) {
        window.clearTimeout(paidDisplayTimerRef.current);
        paidDisplayTimerRef.current = null;
      }
      const totalDiscount = Number(displaySourceOrder.discountAmount) || 0;
      const isPaidPreview =
        !activeOrder && displaySourceOrder.paymentStatus === 'paid' && displaySourceOrder.status === 'completed';
      const displayStatus = activeOrder && showPayModal ? 'paying' : isPaidPreview ? 'paid' : 'active';
      publishCustomerDisplay({
        branchId: displaySourceOrder.branchId || effectiveBranchId,
        branchName,
        branchNameLo,
        orderNumber: displaySourceOrder.orderNumber,
        orderType: displaySourceOrder.orderType,
        tableName: displaySourceOrder.tableName || '',
        currency: displaySourceOrder.currency,
        exchangeRatesSnapshot: displaySourceOrder.exchangeRatesSnapshot || settings.exchangeRates,
        status: displayStatus,
        paymentMethod: activeOrder && showPayModal ? (payMethod === 'mixed' ? 'bank_transfer' : payMethod) : '',
        items: (displaySourceOrder.items || []).map((it) => ({
          name: it.name,
          nameLo: it.nameLo || it.name,
          qty: it.qty,
          unitPrice: it.unitPrice,
          modifierDelta: it.modifierDelta,
          modifiersText: (it.modifiers || []).map((m) => m.optionName).join(', '),
          voided: Boolean(it.voided),
        })),
        subtotal: displaySourceOrder.subtotal,
        discountAmount: totalDiscount,
        serviceChargeAmount: displaySourceOrder.serviceChargeAmount,
        taxAmount: displaySourceOrder.taxAmount,
        netTotal: displaySourceOrder.netTotal,
        paidAmount: displaySourceOrder.paidAmount || (isPaidPreview ? displaySourceOrder.netTotal : 0),
        dueAmount: isPaidPreview ? 0 : displaySourceOrder.dueAmount,
        changeAmount: 0,
      });
      return;
    }

    if (Date.now() < paidDisplayHoldRef.current) {
      return;
    }

    publishCustomerDisplay({
      branchId: effectiveBranchId,
      branchName,
      branchNameLo,
      orderNumber: '',
      orderType: 'dine_in',
      tableName: '',
      currency: orderCurrency || settings.baseCurrency,
      exchangeRatesSnapshot: settings.exchangeRates,
      status: 'idle',
      paymentMethod: '',
      items: [],
      subtotal: 0,
      discountAmount: 0,
      serviceChargeAmount: 0,
      taxAmount: 0,
      netTotal: 0,
      paidAmount: 0,
      dueAmount: 0,
      changeAmount: 0,
    });
  }, [
    activeOrder,
    branches,
    effectiveBranchId,
    orderCurrency,
    payMethod,
    previewDisplayOrder,
    publishCustomerDisplay,
    settings.baseCurrency,
    settings.exchangeRates,
    showPayModal,
  ]);

  useEffect(() => {
    return () => {
      if (paidDisplayTimerRef.current !== null) {
        window.clearTimeout(paidDisplayTimerRef.current);
      }
    };
  }, []);

  const activeOnlineOrder = useMemo(() => {
    if (!activeOrder) return undefined;
    return onlineOrders.find(
      (o) =>
        o.linkedOrderId === activeOrder.id ||
        (activeOrder.source === 'online' && o.orderNumber === activeOrder.orderNumber),
    );
  }, [activeOrder, onlineOrders]);

  const findOpenOrdersForTable = (tblId: string): Order[] => {
    if (!tblId) return [];
    const tbl = branchTables.find((x) => x.id === tblId);
    const list = branchOrders.filter((o) => o.tableId === tblId || (tbl?.currentOrderId && o.id === tbl.currentOrderId));
    return Array.from(new Map(list.map((o) => [o.id, o])).values());
  };

  const findOpenOrderForTable = (tblId: string): Order | undefined => {
    return findOpenOrdersForTable(tblId)[0];
  };

  const selectedTableActiveOrder =
    posMode === 'dine_in' && selectedTableId ? findOpenOrderForTable(selectedTableId) : undefined;

  const selectedTableOrders = useMemo(
    () => (posMode === 'dine_in' && selectedTableId ? findOpenOrdersForTable(selectedTableId) : []),
    [branchOrders, branchTables, posMode, selectedTableId],
  );

  const branchActiveOnlineOrders = useMemo(
    () =>
      onlineOrders
        .filter(
          (o) =>
            (selectedBranchId === 'all' || o.branchId === selectedBranchId) &&
            o.status !== 'cancelled' &&
            (o.status !== 'completed' || o.paymentStatus !== 'verified' || o.receiptIssued === false),
        )
        .sort((a, b) => a.createdAtMs - b.createdAtMs),
    [onlineOrders, selectedBranchId],
  );

  const branchReadyOnlineCount = useMemo(
    () => branchActiveOnlineOrders.filter((o) => o.status === 'ready').length,
    [branchActiveOnlineOrders],
  );

  const branchOnlineTableReservations = useMemo(
    () =>
      tableReservations
        .filter(
          (r) =>
            (selectedBranchId === 'all' || r.branchId === selectedBranchId) &&
            (r.status === 'pending' || r.status === 'confirmed' || r.status === 'seated'),
        )
        .sort((a, b) => a.createdAtMs - b.createdAtMs),
    [selectedBranchId, tableReservations],
  );

  const branchCreditOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            (selectedBranchId === 'all' || o.branchId === effectiveBranchId) &&
            o.status !== 'cancelled' &&
            (o.paymentStatus === 'credit' || (o.status === 'completed' && Number(o.dueAmount || 0) > 0.01)),
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [effectiveBranchId, orders, selectedBranchId],
  );

  const activeOnlineLinkedOrderIds = useMemo(
    () =>
      new Set(
        branchActiveOnlineOrders
          .map((o) => o.linkedOrderId)
          .filter((id): id is string => Boolean(id)),
      ),
    [branchActiveOnlineOrders],
  );

  const activeReservationLinkedOrderIds = useMemo(
    () =>
      new Set(
        branchOnlineTableReservations
          .map((r) => r.linkedOrderId)
          .filter((id): id is string => Boolean(id)),
      ),
    [branchOnlineTableReservations],
  );

  // Bills displayed in the unified bill strip depending on posMode
  const visibleBillsStrip = useMemo(() => {
    if (posMode === 'all') {
      return branchOrders.filter(
        (o) => !activeOnlineLinkedOrderIds.has(o.id) && !activeReservationLinkedOrderIds.has(o.id),
      );
    }
    if (posMode === 'takeaway') {
      return branchOrders.filter((o) => o.orderType === 'takeaway' && o.source !== 'online' && !o.reservationId);
    }
    if (posMode === 'delivery') {
      return branchOrders.filter((o) => o.orderType === 'delivery' && o.source !== 'online' && !o.reservationId);
    }
    if (posMode === 'credit') {
      return branchCreditOrders;
    }
    if (posMode === 'online') {
      return orders
        .filter(
          (o) =>
            (selectedBranchId === 'all' || o.branchId === selectedBranchId) &&
            (o.source === 'online' || Boolean(o.reservationId)) &&
            o.status !== 'completed' &&
            o.status !== 'cancelled' &&
            !activeOnlineLinkedOrderIds.has(o.id) &&
            !activeReservationLinkedOrderIds.has(o.id),
        )
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
    }
    // In dine_in: ONLY show bills of the selected table after a table is clicked!
    return selectedTableOrders;
  }, [
    activeOnlineLinkedOrderIds,
    activeReservationLinkedOrderIds,
    branchCreditOrders,
    branchOrders,
    orders,
    posMode,
    selectedBranchId,
    selectedTableOrders,
  ]);

  const modeCounts = useMemo(() => {
    const dineIn = branchOrders.filter((o) => o.orderType === 'dine_in').length;
    const takeaway = branchOrders.filter(
      (o) => o.orderType === 'takeaway' && o.source !== 'online' && !o.reservationId,
    ).length;
    const delivery = branchOrders.filter(
      (o) => o.orderType === 'delivery' && o.source !== 'online' && !o.reservationId,
    ).length;
    const onlineOrphans = orders.filter(
      (o) =>
        (selectedBranchId === 'all' || o.branchId === selectedBranchId) &&
        (o.source === 'online' || Boolean(o.reservationId)) &&
        o.status !== 'completed' &&
        o.status !== 'cancelled' &&
        !activeOnlineLinkedOrderIds.has(o.id) &&
        !activeReservationLinkedOrderIds.has(o.id),
    ).length;
    const online = onlineOrphans + branchActiveOnlineOrders.length + branchOnlineTableReservations.length;
    const credit = branchCreditOrders.length;

    const allOpenOrders = branchOrders.filter(
      (o) => !activeOnlineLinkedOrderIds.has(o.id) && !activeReservationLinkedOrderIds.has(o.id),
    );
    const allOpenIds = new Set(allOpenOrders.map((o) => o.id));
    const allCreditExtra = branchCreditOrders.filter((c) => !allOpenIds.has(c.id)).length;
    const all =
      allOpenOrders.length +
      allCreditExtra +
      branchActiveOnlineOrders.length +
      branchOnlineTableReservations.length;

    return {
      dine_in: dineIn,
      takeaway,
      delivery,
      online,
      credit,
      all,
    };
  }, [
    activeOnlineLinkedOrderIds,
    activeReservationLinkedOrderIds,
    branchActiveOnlineOrders.length,
    branchCreditOrders,
    branchOnlineTableReservations.length,
    branchOrders,
    orders,
    selectedBranchId,
  ]);

  const historyYearOptions = useMemo(() => {
    const years = new Set<string>([toLocalYMD().slice(0, 4)]);
    for (const o of orders) {
      years.add(toLocalYMD(o.createdAtMs).slice(0, 4));
    }
    for (const r of tableReservations) {
      const y = (r.date || toLocalYMD(r.createdAtMs)).slice(0, 4);
      if (/^\d{4}$/.test(y)) years.add(y);
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [orders, tableReservations]);

  const historyAnalytics = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const matchesPeriod = (ms: number, explicitYmd?: string) => {
      const ymd = explicitYmd && /^\d{4}-\d{2}-\d{2}$/.test(explicitYmd) ? explicitYmd : toLocalYMD(ms);
      if (historyPeriodScope === 'day') return !historyDate || ymd === historyDate;
      if (historyPeriodScope === 'month') return !historyMonth || ymd.slice(0, 7) === historyMonth;
      if (historyPeriodScope === 'year') return !historyYear || ymd.slice(0, 4) === historyYear;
      return true;
    };
    const matchesOrderType = (o: Order) => {
      if (historyBillType === 'all') return true;
      if (historyBillType === 'online') return o.source === 'online';
      if (historyBillType === 'reservation') return Boolean(o.reservationId);
      if (historyBillType === 'dine_in') return o.orderType === 'dine_in' && o.source !== 'online' && !o.reservationId;
      if (historyBillType === 'takeaway') return o.orderType === 'takeaway' && o.source !== 'online';
      if (historyBillType === 'delivery') return o.orderType === 'delivery' && o.source !== 'online';
      return true;
    };
    const matchesQueryOrder = (o: Order) => {
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        (o.tableName || '').toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.customerPhone || '').toLowerCase().includes(q) ||
        (o.creditCustomerName || '').toLowerCase().includes(q)
      );
    };

    const scopedOrders = orders
      .filter((o) => o.branchId === effectiveBranchId)
      .filter((o) => matchesPeriod(o.createdAtMs) && matchesOrderType(o) && matchesQueryOrder(o))
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    const paidOrders = scopedOrders.filter(
      (o) => o.status === 'completed' && o.paymentStatus === 'paid' && Number(o.dueAmount || 0) <= 0.01,
    );
    const openOrders = scopedOrders.filter(
      (o) => o.status !== 'completed' && o.status !== 'cancelled' && o.paymentStatus !== 'credit',
    );
    const creditOrders = scopedOrders.filter(
      (o) => o.status !== 'cancelled' && (o.paymentStatus === 'credit' || (o.status === 'completed' && Number(o.dueAmount || 0) > 0.01)),
    );
    const cancelledOrders = scopedOrders.filter((o) => o.status === 'cancelled');

    const scopedReservations = tableReservations
      .filter((r) => r.branchId === effectiveBranchId)
      .filter((r) => historyBillType === 'all' || historyBillType === 'reservation')
      .filter((r) => matchesPeriod(r.createdAtMs, r.date))
      .filter((r) => {
        if (!q) return true;
        return (
          r.reservationNumber.toLowerCase().includes(q) ||
          (r.tableName || '').toLowerCase().includes(q) ||
          (r.tableCode || '').toLowerCase().includes(q) ||
          (r.guestName || '').toLowerCase().includes(q) ||
          (r.guestPhone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    const scopedOnlineOrders = onlineOrders
      .filter((oo) => oo.branchId === effectiveBranchId)
      .filter((oo) => historyBillType === 'all' || historyBillType === 'online')
      .filter((oo) => matchesPeriod(oo.createdAtMs))
      .filter((oo) => {
        if (!q) return true;
        return (
          oo.orderNumber.toLowerCase().includes(q) ||
          (oo.customerName || '').toLowerCase().includes(q) ||
          (oo.customerPhone || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);

    const toBase = (amt: number, cur: CurrencyCode, snap?: Record<CurrencyCode, number>) =>
      convertCurrency(amt, cur, settings.baseCurrency, snap || settings.exchangeRates);

    const paidTotal = paidOrders.reduce((s, o) => s + toBase(o.netTotal, o.currency, o.exchangeRatesSnapshot), 0);
    const openTotal = openOrders.reduce((s, o) => s + toBase(o.netTotal, o.currency, o.exchangeRatesSnapshot), 0);
    const creditTotal = creditOrders.reduce((s, o) => s + toBase(o.dueAmount || o.netTotal, o.currency, o.exchangeRatesSnapshot), 0);
    const cancelledTotal = cancelledOrders.reduce((s, o) => s + toBase(o.netTotal, o.currency, o.exchangeRatesSnapshot), 0);
    const reservationTotal =
      scopedReservations.reduce(
        (s, r) => s + toBase(r.preOrderTotal || 0, r.preOrderCurrency || settings.baseCurrency),
        0,
      ) +
      scopedOnlineOrders.reduce((s, oo) => s + toBase(oo.netTotal, oo.currency, oo.exchangeRatesSnapshot), 0);

    const visibleOrders =
      historyStatusFilter === 'paid'
        ? paidOrders
        : historyStatusFilter === 'open'
          ? openOrders
          : historyStatusFilter === 'credit'
            ? creditOrders
            : historyStatusFilter === 'cancelled'
              ? cancelledOrders
              : historyStatusFilter === 'reservation'
                ? []
                : scopedOrders;

    const showBookings = historyStatusFilter === 'reservation' || historyStatusFilter === 'all';

    return {
      paidOrders,
      openOrders,
      creditOrders,
      cancelledOrders,
      scopedReservations,
      scopedOnlineOrders,
      visibleOrders,
      showBookings,
      counts: {
        paid: paidOrders.length,
        open: openOrders.length,
        reservation: scopedReservations.length + scopedOnlineOrders.length,
        credit: creditOrders.length,
        cancelled: cancelledOrders.length,
      },
      totals: {
        paid: paidTotal,
        open: openTotal,
        reservation: reservationTotal,
        credit: creditTotal,
        cancelled: cancelledTotal,
      },
    };
  }, [
    effectiveBranchId,
    historyBillType,
    historyDate,
    historyMonth,
    historyPeriodScope,
    historySearch,
    historyStatusFilter,
    historyYear,
    onlineOrders,
    orders,
    settings.baseCurrency,
    settings.exchangeRates,
    tableReservations,
  ]);

  const orderedQtyByProductId = useMemo(() => {
    const map = new Map<string, number>();
    const target = activeOrder || selectedTableActiveOrder;
    if (!target) return map;
    for (const it of target.items) {
      if (it.voided) continue;
      map.set(it.productId, (map.get(it.productId) || 0) + it.qty);
    }
    return map;
  }, [activeOrder, selectedTableActiveOrder]);

  // Orders sponsored/paid by current activeOrder (or its table)
  const sponsoredByActiveOrder = useMemo(() => {
    if (!activeOrder) return [];
    return branchOrders.filter(
      (o) =>
        o.id !== activeOrder.id &&
        o.dueAmount > 0 &&
        ((o.paidByOrderId && o.paidByOrderId === activeOrder.id) ||
          (activeOrder.tableId && o.paidByTableId === activeOrder.tableId)),
    );
  }, [activeOrder, branchOrders]);

  // Tables that received gifts from another open table order
  const incomingGiftsByTable = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const o of branchOrders) {
      const fromName = o.tableName ? labelTableName(lang, o.tableName) : o.orderNumber;
      for (const it of o.items) {
        if (it.voided || !it.giftedToTableIds?.length) continue;
        for (const tid of it.giftedToTableIds) {
          const prev = map.get(tid) || [];
          if (!prev.includes(fromName)) map.set(tid, [...prev, fromName]);
        }
      }
    }
    return map;
  }, [branchOrders, lang]);

  useEffect(() => {
    if (!posRequestedTableId) return;
    setPosMode('dine_in');
    setSelectedTableId(posRequestedTableId);
    const tbl = tables.find((t) => t.id === posRequestedTableId);
    const existingOrd =
      (tbl?.currentOrderId ? branchOrders.find((o) => o.id === tbl.currentOrderId) : undefined) ||
      branchOrders.find((o) => o.tableId === posRequestedTableId);
    if (existingOrd) {
      const manualDisc = Math.max(0, (existingOrd.discountAmount || 0) - (existingOrd.promoDiscountAmount || 0));
      setActiveOrderId(existingOrd.id);
      setOrderCurrency(existingOrd.currency);
      setDiscountInput(String(manualDisc));
      setDraftCustomerId(existingOrd.customerId || '');
      setDraftCustomerName(existingOrd.customerName || tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(existingOrd.customerPhone || tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(existingOrd.guestCount || tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(true);
    } else {
      setActiveOrderId(null);
      setDiscountInput('0');
      setDraftCustomerId('');
      setDraftCustomerName(tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(false);
    }
    setPosRequestedTableId(null);
  }, [branchOrders, posRequestedTableId, setPosRequestedTableId, tables]);

  const resetPosToDefaultDineIn = () => {
    setPosMode('dine_in');
    setSelectedTableId('');
    setActiveOrderId(null);
    setPreviewDisplayOrder(null);
    setDraftCustomerId('');
    setDraftCustomerName('');
    setDraftCustomerPhone('');
    setDraftGuestCount(1);
    setRedeemPointsInput('');
    setDiscountInput('0');
    setDiscountPinUnlocked(false);
    setIsBillVisible(false);
  };

  useEffect(() => {
    const onResetToDineIn = () => {
      resetPosToDefaultDineIn();
    };
    window.addEventListener('pos:reset-to-dine-in', onResetToDineIn);
    return () => window.removeEventListener('pos:reset-to-dine-in', onResetToDineIn);
  }, []);

  useEffect(() => {
    const onVoicePosAction = (evt: Event) => {
      const detail = (evt as CustomEvent<{
        type: 'open_table' | 'open_order' | 'start_takeaway' | 'open_mode' | 'open_pay' | 'open_credit';
        tableId?: string;
        orderId?: string;
        mode?: PosMode;
      }>).detail;
      if (!detail) return;
      if (detail.type === 'open_mode' && detail.mode) {
        handleModeChange(detail.mode);
      } else if (detail.type === 'open_table' && detail.tableId) {
        handleSelectTable(detail.tableId);
        setIsBillVisible(true);
      } else if (detail.type === 'open_order' && detail.orderId) {
        const ord = orders.find((o) => o.id === detail.orderId);
        if (ord) {
          if (ord.orderType === 'takeaway') setPosMode('takeaway');
          else if (ord.orderType === 'delivery') setPosMode('delivery');
          else if (ord.paymentStatus === 'credit') setPosMode('credit');
          else setPosMode('dine_in');
          handleOpenBill(ord);
          window.setTimeout(() => {
            billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
      } else if (detail.type === 'start_takeaway') {
        void handleQuickTakeawayClick(false);
      } else if (detail.type === 'open_pay') {
        setIsBillVisible(true);
        window.setTimeout(() => {
          void openPaymentDialog();
        }, 80);
      } else if (detail.type === 'open_credit') {
        setIsBillVisible(true);
        window.setTimeout(() => {
          void openCreditBillModal();
        }, 80);
      }
    };
    window.addEventListener('pos:voice-action', onVoicePosAction);
    return () => window.removeEventListener('pos:voice-action', onVoicePosAction);
  });

  const handleModeChange = (nextMode: PosMode) => {
    setPosMode(nextMode);
    setSelectedTableId('');
    setActiveOrderId(null);
    setPreviewDisplayOrder(null);
    setDraftCustomerId('');
    setDraftCustomerName('');
    setDraftCustomerPhone('');
    setDraftGuestCount(1);
    setDiscountPinUnlocked(false);
    setIsBillVisible(false);
  };

  const handleSelectTable = (tid: string) => {
    setPosMode('dine_in');
    setSelectedTableId(tid);
    setPreviewDisplayOrder(null);
    setDiscountPinUnlocked(false);
    if (!tid) {
      setActiveOrderId(null);
      setDraftCustomerId('');
      setDraftCustomerName('');
      setDraftCustomerPhone('');
      setDraftGuestCount(1);
      setIsBillVisible(false);
      return;
    }
    const tbl = branchTables.find((t) => t.id === tid);
    const existingOrd = findOpenOrderForTable(tid);
    if (existingOrd) {
      const manualDisc = Math.max(0, (existingOrd.discountAmount || 0) - (existingOrd.promoDiscountAmount || 0));
      setActiveOrderId(existingOrd.id);
      setOrderCurrency(existingOrd.currency);
      setDiscountInput(String(manualDisc));
      setDraftCustomerId(existingOrd.customerId || '');
      setDraftCustomerName(existingOrd.customerName || tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(existingOrd.customerPhone || tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(existingOrd.guestCount || tbl?.actualGuests || tbl?.reservation?.guests || 1);
      if (typeof window === 'undefined' || window.innerWidth >= 1024) {
        setIsBillVisible(true);
      }
    } else {
      setActiveOrderId(null);
      setDiscountInput('0');
      setDraftCustomerId('');
      setDraftCustomerName(tbl?.reservation?.guestName || '');
      setDraftCustomerPhone(tbl?.reservation?.guestPhone || '');
      setDraftGuestCount(tbl?.actualGuests || tbl?.reservation?.guests || 1);
      setIsBillVisible(false);
    }
  };

  const handleOpenBill = (o: Order) => {
    setDiscountPinUnlocked(false);
    setPreviewDisplayOrder(null);
    setActiveOrderId(o.id);
    const isCheckedOutCredit = o.paymentStatus === 'credit' || o.status === 'completed';
    if (o.tableId && !isCheckedOutCredit) {
      setSelectedTableId(o.tableId);
    } else if (isCheckedOutCredit) {
      setSelectedTableId('');
    }
    const tbl = o.tableId ? branchTables.find((t) => t.id === o.tableId) : undefined;
    const manualDisc = Math.max(0, (o.discountAmount || 0) - (o.promoDiscountAmount || 0));
    setOrderCurrency(o.currency);
    setDiscountInput(String(manualDisc));
    setDraftCustomerId(o.customerId || '');
    setDraftCustomerName(o.customerName || '');
    setDraftCustomerPhone(o.customerPhone || '');
    setDraftGuestCount(o.guestCount || tbl?.actualGuests || tbl?.reservation?.guests || 1);
    setIsBillVisible(true);
  };

  const filteredProducts = useMemo(() => {
    const matched = products.filter((p) => {
      if (p.isArchived || !p.isActive) return false;
      const override = p.branchOverrides?.[effectiveBranchId];
      if (override && override.isActive === false) return false;
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.nameLo.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortProductsByCategoryAndOrder(matched, categories);
  }, [categories, effectiveBranchId, products, searchTerm, selectedCat]);

  const getProductPrice = (p: Product) => {
    const override = p.branchOverrides?.[effectiveBranchId];
    return override?.price !== undefined ? override.price : p.price;
  };

  const getProductCogs = (p: Product) => {
    const rec = recipes.find((r) => r.productId === p.id);
    return rec ? rec.totalCost : p.cost || 0;
  };

  // Resolve modifier groups strictly from the product's explicit modifierGroupIds
  const getPickerGroupIdsForProduct = (p: Product): string[] => {
    return [...(p.modifierGroupIds || [])];
  };

  const startNewOrder = async (tblId?: string) => {
    const targetTblId = tblId || selectedTableId;
    if (effectiveOrderType === 'dine_in' && targetTblId) {
      const existingOrd = findOpenOrderForTable(targetTblId);
      if (existingOrd) {
        const manualDisc = Math.max(0, (existingOrd.discountAmount || 0) - (existingOrd.promoDiscountAmount || 0));
        setDiscountPinUnlocked(false);
        setActiveOrderId(existingOrd.id);
        setOrderCurrency(existingOrd.currency);
        setDiscountInput(String(manualDisc));
        setIsBillVisible(true);
        showToast(
          lang === 'lo'
            ? `ໂຕະນີ້ມີບິນ ${existingOrd.orderNumber} ຢູ່ແລ້ວ — ໃຫ້ສັ່ງເພີ່ມໃນບິນດຽວກັນ`
            : `Table already has ${existingOrd.orderNumber} — add items to the same bill`,
          'info',
        );
        return;
      }
    }

    if (!canPosCreate) {
      showToast(lang === 'lo' ? 'ບັນຊີນີ້ບໍ່ມີສິດສ້າງອໍເດີ POS' : 'No permission to create POS orders', 'error');
      return;
    }
    const tbl = effectiveOrderType === 'dine_in' ? branchTables.find((t) => t.id === targetTblId) : undefined;
    const resolvedGuests = tbl ? Math.max(1, draftGuestCount || tbl.actualGuests || tbl.reservation?.guests || 1) : undefined;
    const fin = computeOrderFinancials({
      items: [],
      promoDiscountAmount: 0,
      manualDiscountAmount: 0,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: 0,
      currency: orderCurrency,
      baseCurrency: settings.baseCurrency,
      rates: settings.exchangeRates,
    });
    const newOrder: Order = {
      id: makeId('ord'),
      orderNumber: `POS-${Date.now().toString().slice(-6)}`,
      branchId: effectiveBranchId,
      source: 'pos',
      orderType: tbl ? 'dine_in' : effectiveOrderType,
      tableId: tbl?.id || '',
      tableName: tbl?.name || '',
      ...(resolvedGuests ? { guestCount: resolvedGuests } : {}),
      customerId: draftCustomerId || '',
      customerName: draftCustomerName.trim() || tbl?.reservation?.guestName || '',
      customerPhone: draftCustomerPhone.trim() || tbl?.reservation?.guestPhone || '',
      items: [],
      currency: orderCurrency,
      exchangeRatesSnapshot: { ...settings.exchangeRates },
      ...fin,
      status: 'open',
      paymentStatus: 'unpaid',
      createdByUid: firebaseUser?.uid || 'staff',
      createdAtMs: Date.now(),
    };
    try {
      await createOrUpdatePosOrder(newOrder, tbl?.status === 'reserved' ? { keepTableStatus: true } : undefined);
      setDiscountPinUnlocked(false);
      setActiveOrderId(newOrder.id);
      setDiscountInput('0');
      if (typeof window === 'undefined' || window.innerWidth >= 1024) {
        setIsBillVisible(true);
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, lang), 'error');
    }
  };

  const openProductPicker = (p: Product) => {
    if (!canPosCreate) {
      showToast(lang === 'lo' ? 'ບັນຊີນີ້ມີສິດເບິ່ງຢ່າງດຽວ (ບໍ່ສາມາດເພີ່ມເມນູ)' : 'View-only permission: cannot add items', 'error');
      return;
    }
    if (activeOrder && (activeOrder.status === 'completed' || activeOrder.paymentStatus === 'credit')) {
      showToast(
        lang === 'lo'
          ? 'ບິນຕິດໜີ້ນີ້ເຊັກອອກໂຕະໄປແລ້ວ (ສຳລັບຮັບຊຳລະເງິນຄືນເທົ່ານັ້ນ)'
          : 'This credit bill has already checked out and is for payment collection only',
        'info',
      );
      return;
    }
    const grpIds = getPickerGroupIdsForProduct(p);
    if (grpIds.length === 0) {
      void addLineItemToOrder(p, [], '');
      return;
    }
    const defaults: Record<string, ModifierOption[]> = {};
    for (const gid of grpIds) {
      const grp = modifierGroups.find((g) => g.id === gid);
      if (grp && grp.required && grp.options.length > 0) {
        defaults[gid] = [grp.options[0]];
      }
    }
    setSelectedModifiers(defaults);
    setItemNote('');
    setPickingProduct(p);
  };

  const addLineItemToOrder = async (p: Product, mods: OrderItemModifier[], note: string) => {
    if (!canPosCreate) {
      showToast(lang === 'lo' ? 'ບໍ່ມີສິດເພີ່ມລາຍການໃນ POS' : 'No permission to add POS items', 'error');
      return;
    }
    let targetOrder = activeOrder;
    if (!targetOrder && effectiveOrderType === 'dine_in' && selectedTableId) {
      const existingForTable = findOpenOrderForTable(selectedTableId);
      if (existingForTable) {
        targetOrder = existingForTable;
        setActiveOrderId(existingForTable.id);
      }
    }
    if (!targetOrder) {
      const tbl = effectiveOrderType === 'dine_in' ? branchTables.find((t) => t.id === selectedTableId) : undefined;
      const resolvedGuests = tbl ? Math.max(1, draftGuestCount || tbl.actualGuests || tbl.reservation?.guests || 1) : undefined;
      targetOrder = {
        id: makeId('ord'),
        orderNumber: `POS-${Date.now().toString().slice(-6)}`,
        branchId: effectiveBranchId,
        source: 'pos',
        orderType: tbl ? 'dine_in' : effectiveOrderType,
        tableId: tbl?.id || '',
        tableName: tbl?.name || '',
        ...(resolvedGuests ? { guestCount: resolvedGuests } : {}),
        customerId: draftCustomerId || '',
        customerName: draftCustomerName.trim() || tbl?.reservation?.guestName || '',
        customerPhone: draftCustomerPhone.trim() || tbl?.reservation?.guestPhone || '',
        items: [],
        currency: orderCurrency,
        exchangeRatesSnapshot: { ...settings.exchangeRates },
        subtotal: 0,
        discountAmount: 0,
        serviceChargeAmount: 0,
        taxAmount: 0,
        netTotal: 0,
        paidAmount: 0,
        dueAmount: 0,
        cogsCost: 0,
        status: 'open',
        paymentStatus: 'unpaid',
        createdByUid: firebaseUser?.uid || 'staff',
        createdAtMs: Date.now(),
      };
    }

    const isAddOnOrder = Boolean(
      targetOrder.status === 'sent' || targetOrder.items.some((i) => i.sentToKitchen && !i.voided),
    );
    const modDelta = mods.reduce((s, m) => s + m.priceDelta, 0);
    const newLine: OrderLineItem = {
      lineId: makeId('ln'),
      productId: p.id,
      name: p.name,
      nameLo: p.nameLo,
      station: p.station,
      qty: 1,
      unitPrice: getProductPrice(p),
      modifierDelta: modDelta,
      modifiers: mods,
      note: note.trim(),
      sentToKitchen: false,
      isAddOn: isAddOnOrder,
      cogsPerUnit: getProductCogs(p),
    };

    const nextItems = [...targetOrder.items, newLine];
    const manualDisc = Math.max(0, (targetOrder.discountAmount || 0) - (targetOrder.promoDiscountAmount || 0));
    const nextSubtotal = nextItems
      .filter((i) => !i.voided)
      .reduce(
        (s, i) =>
          s +
          convertCurrency(
            i.qty * (i.unitPrice + i.modifierDelta),
            settings.baseCurrency,
            targetOrder.currency,
            targetOrder.exchangeRatesSnapshot,
          ),
        0,
      );
    const nextPromoDisc = calcPromoDiscountInCurrency(targetOrder.promotionId, nextSubtotal, targetOrder);
    const fin = computeOrderFinancials({
      items: nextItems,
      promoDiscountAmount: nextPromoDisc,
      manualDiscountAmount: manualDisc,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: targetOrder.paidAmount,
      currency: targetOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: targetOrder.exchangeRatesSnapshot,
    });

    const targetTable = targetOrder.tableId ? branchTables.find((t) => t.id === targetOrder.tableId) : undefined;
    try {
      const saved = await createOrUpdatePosOrder(
        { ...targetOrder, items: nextItems, promoDiscountAmount: nextPromoDisc, ...fin },
        targetTable?.status === 'reserved' ? { keepTableStatus: true } : undefined,
      );
      setActiveOrderId(saved.id);
      setPickingProduct(null);
      if (typeof window === 'undefined' || window.innerWidth >= 1024) {
        setIsBillVisible(true);
      }
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, lang), 'error');
    }
  };

  const updateLineQty = async (lineId: string, delta: number) => {
    if (!activeOrder) return;
    if (!canPosCreate) {
      showToast(lang === 'lo' ? 'ບໍ່ມີສິດແກ້ໄຂຈຳນວນໃນບິນ' : 'No permission to modify bill quantities', 'error');
      return;
    }
    const target = activeOrder.items.find((i) => i.lineId === lineId);
    if (!target) return;
    if (target.sentToKitchen && delta < 0) {
      showToast(
        lang === 'lo' ? 'ລາຍການທີ່ສົ່ງຄົວແລ້ວຕ້ອງໃຊ້ປຸ່ມຍົກເລີກ' : 'Sent items must be voided with reason',
        'error',
      );
      return;
    }

    const nextItems =
      target.sentToKitchen && delta > 0
        ? [
            ...activeOrder.items,
            {
              ...target,
              lineId: makeId('ln'),
              qty: delta,
              sentToKitchen: false,
              isAddOn: true,
            },
          ]
        : activeOrder.items
            .map((it) => (it.lineId === lineId ? { ...it, qty: it.qty + delta } : it))
            .filter((it) => it.qty > 0);

    const manualDisc = Math.max(0, (activeOrder.discountAmount || 0) - (activeOrder.promoDiscountAmount || 0));
    const nextSubtotal = nextItems
      .filter((i) => !i.voided)
      .reduce(
        (s, i) =>
          s +
          convertCurrency(
            i.qty * (i.unitPrice + i.modifierDelta),
            settings.baseCurrency,
            activeOrder.currency,
            activeOrder.exchangeRatesSnapshot,
          ),
        0,
      );
    const nextPromoDisc = calcPromoDiscountInCurrency(activeOrder.promotionId, nextSubtotal, activeOrder);
    const fin = computeOrderFinancials({
      items: nextItems,
      promoDiscountAmount: nextPromoDisc,
      manualDiscountAmount: manualDisc,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    try {
      await createOrUpdatePosOrder({ ...activeOrder, items: nextItems, promoDiscountAmount: nextPromoDisc, ...fin });
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, lang), 'error');
    }
  };

  const getServingGroupsForLine = (line: OrderLineItem): ModifierGroup[] => {
    const product = products.find((p) => p.id === line.productId);
    const groupIds = product ? getPickerGroupIdsForProduct(product) : [];
    const seen = new Set<string>();
    const list: ModifierGroup[] = [];
    for (const gid of groupIds) {
      if (seen.has(gid)) continue;
      seen.add(gid);
      const grp = modifierGroups.find((g) => g.id === gid);
      if (grp && grp.options.length > 0) list.push(grp);
    }
    return list;
  };

  const toggleQuickServingOption = async (
    line: OrderLineItem,
    grp: ModifierGroup,
    opt: ModifierOption,
  ) => {
    if (!activeOrder) return;
    const isSameGroup = (m: OrderItemModifier) =>
      m.groupName === grp.nameLo || m.groupName === grp.name;
    const isSameOption = (m: OrderItemModifier) =>
      m.optionName === opt.nameLo || m.optionName === opt.name;

    const alreadySelected = line.modifiers.some((m) => isSameGroup(m) && isSameOption(m)) ||
      line.modifiers.some((m) => isSameOption(m));

    const newModEntry: OrderItemModifier = {
      groupName: lang === 'lo' ? grp.nameLo : grp.name,
      optionName: lang === 'lo' ? opt.nameLo : opt.name,
      priceDelta: opt.priceDelta || 0,
    };

    let nextMods: OrderItemModifier[];
    if (grp.multiSelect) {
      if (alreadySelected) {
        nextMods = line.modifiers.filter((m) => !(isSameOption(m) && (isSameGroup(m) || !m.groupName)));
      } else {
        nextMods = [...line.modifiers, newModEntry];
      }
    } else {
      const others = line.modifiers.filter((m) => !isSameGroup(m) && !isSameOption(m));
      if (alreadySelected) {
        if (grp.required) {
          return;
        }
        nextMods = others;
      } else {
        nextMods = [...others, newModEntry];
      }
    }

    const modDelta = nextMods.reduce((s, m) => s + (m.priceDelta || 0), 0);
    const nextItems = activeOrder.items.map((it) =>
      it.lineId === line.lineId ? { ...it, modifiers: nextMods, modifierDelta: modDelta } : it,
    );
    const promoDisc = activeOrder.promoDiscountAmount || 0;
    const manualDisc = Math.max(0, (activeOrder.discountAmount || 0) - promoDisc);
    const fin = computeOrderFinancials({
      items: nextItems,
      promoDiscountAmount: promoDisc,
      manualDiscountAmount: manualDisc,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    await createOrUpdatePosOrder({ ...activeOrder, items: nextItems, promoDiscountAmount: promoDisc, ...fin });
    const updatedLine = nextItems.find((it) => it.lineId === line.lineId) || null;
    setServingEditLine(updatedLine);
  };

  const saveGiftTablesForLine = async () => {
    if (!activeOrder || !giftingLine) return;
    const names = branchTables
      .filter((t) => giftTableIds.includes(t.id))
      .map((t) => labelTableName(lang, t.name, t.nameLo));
    const nextItems = activeOrder.items.map((it) =>
      it.lineId === giftingLine.lineId
        ? { ...it, giftedToTableIds: giftTableIds, giftedToTableNames: names }
        : it,
    );
    await createOrUpdatePosOrder({ ...activeOrder, items: nextItems });
    showToast(
      names.length > 0
        ? lang === 'lo'
          ? `ມອບໃຫ້: ${names.join(', ')} ແລ້ວ`
          : `Marked as gift to: ${names.join(', ')}`
        : lang === 'lo'
          ? 'ຍົກເລີກການມອບໃຫ້ໂຕະອື່ນແລ້ວ'
          : 'Cleared table gift mark',
      'success',
    );
    setGiftingLine(null);
  };

  const persistManualDiscount = async (ord: Order, valStr: string): Promise<Order> => {
    const promoDisc = ord.promoDiscountAmount || 0;
    const prevManual = Math.max(0, (ord.discountAmount || 0) - promoDisc);
    const totalBeforeManual = (ord.netTotal || 0) + prevManual;
    const parsed = Number(String(valStr || '0').replace(/,/g, '').trim());
    const rawManual = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const manualDisc = Math.min(rawManual, totalBeforeManual);
    if (rawManual > totalBeforeManual) {
      setDiscountInput(String(manualDisc));
    }
    const fin = computeOrderFinancials({
      items: ord.items,
      promoDiscountAmount: promoDisc,
      manualDiscountAmount: manualDisc,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: ord.paidAmount,
      currency: ord.currency,
      baseCurrency: settings.baseCurrency,
      rates: ord.exchangeRatesSnapshot,
    });
    const updated = await createOrUpdatePosOrder({ ...ord, promoDiscountAmount: promoDisc, ...fin });
    return updated;
  };

  const flushPendingDiscount = async (): Promise<Order | null> => {
    if (discountSaveTimerRef.current !== null) {
      window.clearTimeout(discountSaveTimerRef.current);
      discountSaveTimerRef.current = null;
    }
    const pending = pendingDiscountValRef.current;
    pendingDiscountValRef.current = null;
    const currentOrd = activeOrderRef.current;
    if (!pending || !currentOrd || currentOrd.id !== pending.orderId) {
      return currentOrd;
    }
    return persistManualDiscount(currentOrd, pending.valStr);
  };

  const applyDiscount = (valStr: string) => {
    if (!canPosEdit) {
      showToast(lang === 'lo' ? 'ບໍ່ມີສິດໃຫ້ສ່ວນຫຼຸດໃນບິນ' : 'No permission to apply bill discounts', 'error');
      return;
    }
    if ((settings.managerPin || '').trim() && !discountPinUnlocked) {
      setShowDiscountPinModal(true);
      return;
    }
    setDiscountInput(valStr);
    const currentOrd = activeOrderRef.current;
    if (!currentOrd) return;
    pendingDiscountValRef.current = { orderId: currentOrd.id, valStr };
    if (discountSaveTimerRef.current !== null) {
      window.clearTimeout(discountSaveTimerRef.current);
    }
    discountSaveTimerRef.current = window.setTimeout(() => {
      discountSaveTimerRef.current = null;
      const pending = pendingDiscountValRef.current;
      const latestOrd = activeOrderRef.current;
      if (!pending || !latestOrd || latestOrd.id !== pending.orderId) return;
      pendingDiscountValRef.current = null;
      void persistManualDiscount(latestOrd, pending.valStr);
    }, 180);
  };

  const applyPromotionToActiveOrder = async (promoId: string) => {
    if (!activeOrder) return;
    const manualDisc = Math.max(0, (activeOrder.discountAmount || 0) - (activeOrder.promoDiscountAmount || 0));
    if (!promoId) {
      const fin = computeOrderFinancials({
        items: activeOrder.items,
        promoDiscountAmount: 0,
        manualDiscountAmount: manualDisc,
        serviceChargeRate: settings.serviceChargeRate,
        taxRate: settings.taxRate,
        paidAmount: activeOrder.paidAmount,
        currency: activeOrder.currency,
        baseCurrency: settings.baseCurrency,
        rates: activeOrder.exchangeRatesSnapshot,
      });
      await createOrUpdatePosOrder({
        ...activeOrder,
        promotionId: '',
        promotionName: '',
        promoDiscountAmount: 0,
        ...fin,
      });
      return;
    }
    const promo = promotions.find((p) => p.id === promoId);
    if (!promo) return;
    const promoDisc = calcPromoDiscountInCurrency(promo.id, activeOrder.subtotal, activeOrder);
    if (promo.minSpend > 0 && promoDisc === 0) {
      showToast(
        lang === 'lo'
          ? `ຍອດຂັ້ນຕ່ຳສຳລັບໂປຣ "${promo.nameLo || promo.name}" ແມ່ນ ${formatMoney(promo.minSpend, settings.baseCurrency)}`
          : `Minimum spend for "${promo.name}" is ${formatMoney(promo.minSpend, settings.baseCurrency)}`,
        'error',
      );
      return;
    }
    const fin = computeOrderFinancials({
      items: activeOrder.items,
      promoDiscountAmount: promoDisc,
      manualDiscountAmount: manualDisc,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    await createOrUpdatePosOrder({
      ...activeOrder,
      promotionId: promo.id,
      promotionName: lang === 'lo' ? promo.nameLo || promo.name : promo.name,
      promoDiscountAmount: promoDisc,
      ...fin,
    });
  };

  const switchCurrency = async (cur: CurrencyCode) => {
    setOrderCurrency(cur);
    if (!activeOrder) return;
    const manualOld = Math.max(0, (activeOrder.discountAmount || 0) - (activeOrder.promoDiscountAmount || 0));
    const convertedManual = convertCurrency(
      manualOld,
      activeOrder.currency,
      cur,
      activeOrder.exchangeRatesSnapshot,
    );
    const convertedPromo = convertCurrency(
      activeOrder.promoDiscountAmount || 0,
      activeOrder.currency,
      cur,
      activeOrder.exchangeRatesSnapshot,
    );
    const convertedPaid = convertCurrency(
      activeOrder.paidAmount,
      activeOrder.currency,
      cur,
      activeOrder.exchangeRatesSnapshot,
    );
    const fin = computeOrderFinancials({
      items: activeOrder.items,
      promoDiscountAmount: convertedPromo,
      manualDiscountAmount: convertedManual,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: convertedPaid,
      currency: cur,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    setDiscountInput(String(convertedManual));
    await createOrUpdatePosOrder({ ...activeOrder, currency: cur, promoDiscountAmount: convertedPromo, ...fin });
  };

  const prevDisplayCurrencyRef = useRef<CurrencyCode>(displayCurrency);
  useEffect(() => {
    if (prevDisplayCurrencyRef.current === displayCurrency) return;
    prevDisplayCurrencyRef.current = displayCurrency;
    if (!activeOrder || (activeOrder.paidAmount || 0) === 0) {
      void switchCurrency(displayCurrency);
    } else {
      setOrderCurrency(displayCurrency);
    }
  }, [displayCurrency]);

  const computeCombinedDueInCurrency = (cur: CurrencyCode, spIds: string[]): number => {
    if (!activeOrder) return 0;
    const ownDue = convertCurrency(activeOrder.dueAmount, activeOrder.currency, cur, activeOrder.exchangeRatesSnapshot);
    const spDue = sponsoredByActiveOrder
      .filter((s) => spIds.includes(s.id))
      .reduce(
        (sum, s) => sum + convertCurrency(s.dueAmount, s.currency, cur, s.exchangeRatesSnapshot),
        0,
      );
    return cur === 'LAK' ? Math.round(ownDue + spDue) : Math.round((ownDue + spDue) * 100) / 100;
  };

  const attachedMember = useMemo(() => {
    const cid = activeOrder?.customerId || draftCustomerId;
    const cphone = (activeOrder?.customerPhone || draftCustomerPhone || '').trim();
    if (cid) {
      const byId = customers.find((c) => c.id === cid);
      if (byId) return byId;
    }
    if (cphone.length >= 6) {
      return customers.find((c) => c.phone.trim() === cphone);
    }
    return undefined;
  }, [activeOrder?.customerId, activeOrder?.customerPhone, customers, draftCustomerId, draftCustomerPhone]);

  const filteredMembersList = useMemo(() => {
    const activeOnly = customers.filter((c) => c.isActive !== false);
    if (!memberSearch.trim()) return activeOnly.slice(0, 40);
    const q = memberSearch.toLowerCase();
    return activeOnly.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.memberCode || '').toLowerCase().includes(q),
    );
  }, [customers, memberSearch]);

  const inlineMatchedMembers = useMemo(() => {
    const activeOnly = customers.filter((c) => c.isActive !== false);
    const q = draftCustomerName.trim().toLowerCase();
    if (!q) return activeOnly.slice(0, 6);
    return activeOnly
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.memberCode || '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [customers, draftCustomerName]);

  const markActiveOnlineCustomerConfirmed = async () => {
    if (activeOnlineOrder && !activeOnlineOrder.posCustomerConfirmed) {
      await confirmOnlineOrderCustomer(activeOnlineOrder.id);
    }
  };

  const attachMemberToOrder = async (member: Customer) => {
    setDraftCustomerId(member.id);
    setDraftCustomerName(member.name);
    setDraftCustomerPhone(member.phone);
    setShowMemberModal(false);
    setCustomerDropdownOpen(false);
    setShowInlineRegPhone(false);
    setInlineRegPhone('');
    setRedeemPointsInput('');
    if (activeOrder) {
      await createOrUpdatePosOrder({
        ...activeOrder,
        customerId: member.id,
        customerName: member.name,
        customerPhone: member.phone,
      });
    }
    await markActiveOnlineCustomerConfirmed();
    showToast(
      lang === 'lo' ? `ເຊື່ອມຕໍ່ສະມາຊິກ ${member.name} ແລ້ວ` : `Attached member ${member.name}`,
      'success',
    );
  };

  const detachMemberFromOrder = async () => {
    setDraftCustomerId('');
    setRedeemPointsInput('');
    if (activeOrder) {
      await createOrUpdatePosOrder({
        ...activeOrder,
        customerId: '',
      });
    }
  };

  const handleQuickRegisterMember = async (overridePhone?: string) => {
    const cleanName = draftCustomerName.trim();
    const cleanPhone = (overridePhone ?? draftCustomerPhone).trim();
    if (!cleanName || !cleanPhone) {
      showToast(
        lang === 'lo' ? 'ກະລຸນາປ້ອນຊື່ ແລະ ເບີໂທກ່ອນສະໝັກສະມາຊິກ' : 'Enter guest name and phone first',
        'error',
      );
      return;
    }
    const saved = await saveCustomer({
      id: makeId('mem'),
      branchId: effectiveBranchId,
      name: cleanName,
      phone: cleanPhone,
      tier: 'bronze',
      points: 0,
      totalSpent: 0,
      isActive: true,
    });
    setDraftCustomerId(saved.id);
    setDraftCustomerName(saved.name);
    setDraftCustomerPhone(saved.phone);
    setCustomerDropdownOpen(false);
    setShowInlineRegPhone(false);
    setInlineRegPhone('');
    if (activeOrder) {
      await createOrUpdatePosOrder({
        ...activeOrder,
        customerId: saved.id,
        customerName: saved.name,
        customerPhone: saved.phone,
      });
    }
    await markActiveOnlineCustomerConfirmed();
  };

  const handleRedeemMemberPoints = async () => {
    if (!activeOrder || !attachedMember) return;
    const loyaltyCfg = resolveLoyaltyConfig(settings.loyaltyConfig);
    const pts = Math.max(0, Math.round(Number(redeemPointsInput) || 0));
    if (pts <= 0) return;
    if (pts < loyaltyCfg.minRedeemPoints) {
      showToast(
        lang === 'lo'
          ? `ຕ້ອງແລກຢ່າງໜ້ອຍ ${loyaltyCfg.minRedeemPoints} ຄະແນນ`
          : `Minimum redeem is ${loyaltyCfg.minRedeemPoints} points`,
        'error',
      );
      return;
    }
    if (pts > attachedMember.points) {
      showToast(
        lang === 'lo' ? 'ຄະແນນສະມາຊິກບໍ່ພຽງພໍ' : 'Insufficient member points',
        'error',
      );
      return;
    }
    const baseDisc = pointsToBaseDiscount(pts, settings.baseCurrency, settings.exchangeRates, loyaltyCfg);
    const discInOrderCur = convertCurrency(
      baseDisc,
      settings.baseCurrency,
      activeOrder.currency,
      activeOrder.exchangeRatesSnapshot,
    );
    const promoDisc = activeOrder.promoDiscountAmount || 0;
    const prevManual = Math.max(0, (activeOrder.discountAmount || 0) - promoDisc);
    const totalBeforeManual = (activeOrder.netTotal || 0) + prevManual;
    const nextManual = Math.min(totalBeforeManual, prevManual + discInOrderCur);
    const fin = computeOrderFinancials({
      items: activeOrder.items,
      promoDiscountAmount: promoDisc,
      manualDiscountAmount: nextManual,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: activeOrder.paidAmount,
      currency: activeOrder.currency,
      baseCurrency: settings.baseCurrency,
      rates: activeOrder.exchangeRatesSnapshot,
    });
    await createOrUpdatePosOrder({
      ...activeOrder,
      customerId: attachedMember.id,
      promoDiscountAmount: promoDisc,
      ...fin,
    });
    await adjustCustomerPoints(
      attachedMember.id,
      -pts,
      `Redeem on ${activeOrder.orderNumber}`,
    );
    setDiscountInput(String(nextManual));
    setRedeemPointsInput('');
  };

  const handleCancelActiveBill = async () => {
    if (!activeOrder || cancellingBill) return;
    if (!canPosDelete) {
      showToast(lang === 'lo' ? 'ບໍ່ມີສິດຍົກເລີກບິນ' : 'No permission to cancel bills', 'error');
      return;
    }
    const ok = await confirm({
      title: lang === 'lo' ? 'ຢືນຢັນການຍົກເລີກບິນ' : 'Cancel Active Bill',
      message:
        lang === 'lo'
          ? `ຕ້ອງການຍົກເລີກບິນ ${activeOrder.orderNumber} ແທ້ບໍ່? ລະບົບຈະຍົກເລີກຄິວຄົວ ແລະ ປ່ອຍໂຕະໃຫ້ຫວ່າງທັນທີ.`
          : `Cancel bill ${activeOrder.orderNumber}? Active kitchen tickets will be cancelled and any attached table will be released.`,
      confirmLabel: lang === 'lo' ? 'ຍົກເລີກບິນ' : 'Cancel Bill',
      danger: true,
    });
    if (!ok) return;
    setCancellingBill(true);
    try {
      const done = await cancelPosOrder(activeOrder);
      if (done) {
        setActiveOrderId(null);
        setSelectedTableId('');
        setDraftCustomerId('');
        setDraftCustomerName('');
        setDraftCustomerPhone('');
        setDiscountInput('0');
        setIsBillVisible(false);
      }
    } catch (err) {
      const msg = formatFirestoreErrorMessage(err, lang);
      showToast(
        lang === 'lo' ? `ຍົກເລີກບິນບໍ່ສຳເລັດ: ${msg}` : `Failed to cancel bill: ${msg}`,
        'error',
      );
    } finally {
      setCancellingBill(false);
    }
  };

  const saveOrderCustomerContact = async (nextName: string, nextPhone: string) => {
    if (!activeOrder) return;
    const cleanName = nextName.trim().slice(0, 120);
    const cleanPhone = nextPhone.trim().slice(0, 40);
    if (
      cleanName === (activeOrder.customerName || '') &&
      cleanPhone === (activeOrder.customerPhone || '') &&
      (draftCustomerId || '') === (activeOrder.customerId || '')
    ) {
      return;
    }
    const matched = cleanPhone.length >= 6 ? customers.find((c) => c.phone.trim() === cleanPhone) : undefined;
    const nextCid = matched?.id || draftCustomerId || activeOrder.customerId || '';
    if (matched && matched.id !== draftCustomerId) setDraftCustomerId(matched.id);
    await createOrUpdatePosOrder({
      ...activeOrder,
      customerId: nextCid,
      customerName: cleanName,
      customerPhone: cleanPhone,
    });
  };

  const activeOrderTickets = useMemo(() => {
    if (!activeOrder) return [];
    return kitchenTickets.filter((t) => t.orderId === activeOrder.id && t.status !== 'cancelled');
  }, [activeOrder, kitchenTickets]);

  const unreadyActiveTickets = useMemo(
    () => activeOrderTickets.filter((t) => t.status !== 'ready'),
    [activeOrderTickets],
  );

  const branchUnsentOrders = useMemo(
    () => branchOrders.filter((o) => o.items.some((i) => !i.sentToKitchen && !i.voided)),
    [branchOrders],
  );

  const branchOverdueTickets = useMemo(
    () =>
      kitchenTickets
        .filter((t) => t.branchId === effectiveBranchId && t.status !== 'ready' && t.status !== 'cancelled')
        .filter((t) => getTicketTimingInfo(t, products, nowMs).isOverdue),
    [effectiveBranchId, kitchenTickets, nowMs, products],
  );

  const oneHourReservationAlerts = useMemo(() => {
    const ticketAlerts = kitchenTickets
      .filter((t) => t.branchId === effectiveBranchId && t.status === 'pending')
      .map((t) => ({ ticket: t, timing: getTicketTimingInfo(t, products, nowMs) }))
      .filter((x) => x.timing.isWithinOneHourAlert);

    const linkedResIds = new Set(
      ticketAlerts.map((x) => x.ticket.reservationId).filter((id): id is string => Boolean(id)),
    );

    const pendingResAlerts = tableReservations
      .filter((r) => r.branchId === effectiveBranchId)
      .filter(
        (r) =>
          (r.status === 'pending' || r.status === 'confirmed') &&
          (r.preOrderItems?.length || 0) > 0 &&
          !linkedResIds.has(r.id),
      )
      .map((r) => {
        const scheduledMs = parseReservationDateTimeMs(r.date, r.time);
        const minsUntil = scheduledMs ? Math.ceil((scheduledMs - nowMs) / 60000) : null;
        const leadMinutes = Math.max(5, Math.min(1440, Number(r.alertMinutesBefore ?? 60)));
        return { res: r, minsUntil, leadMinutes };
      })
      .filter((x) => x.minsUntil !== null && x.minsUntil <= x.leadMinutes);

    return { ticketAlerts, pendingResAlerts, total: ticketAlerts.length + pendingResAlerts.length };
  }, [effectiveBranchId, kitchenTickets, nowMs, products, tableReservations]);

  const unsentCount = activeOrder ? activeOrder.items.filter((i) => !i.sentToKitchen && !i.voided).length : 0;

  const handleAdjustBillGuestCount = async (nextCount: number) => {
    const clean = Math.max(1, Math.min(100, Math.round(nextCount)));
    setDraftGuestCount(clean);
    const targetTableId = activeOrder?.tableId || (posMode === 'dine_in' ? selectedTableId : '');
    if (targetTableId) {
      await updateTableGuests(targetTableId, clean);
    }
  };

  const runOnlineOrderStatusUpdate = async (
    ord: OnlineOrder,
    targetStatus: OnlineOrderStatus,
    verifyPayment?: boolean,
  ) => {
    if (onlineActionBusyId === ord.id) return;
    setOnlineActionBusyId(ord.id);
    try {
      const linkedOrd = await updateOnlineOrderStatus(ord, targetStatus, verifyPayment);
      const willBePaid = Boolean(verifyPayment) || ord.paymentStatus === 'verified';
      const willBeCompleted = targetStatus === 'completed';

      if (targetStatus === 'cancelled') {
        if (ord.linkedOrderId && activeOrderId === ord.linkedOrderId) {
          setActiveOrderId(null);
          setIsBillVisible(false);
        }
        return;
      }

      if (willBePaid && willBeCompleted) {
        resetPosToDefaultDineIn();
        return;
      }

      if (linkedOrd) {
        handleOpenBill(linkedOrd);
        window.setTimeout(() => {
          billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      } else if (willBePaid && willBeCompleted) {
        setPendingOpenOnlineOrderId(ord.id);
      }
    } catch (err) {
      const msg = formatFirestoreErrorMessage(err, lang);
      showToast(
        lang === 'lo' ? `ອັບເດດບໍ່ສຳເລັດ: ${msg}` : `Update failed: ${msg}`,
        'error',
      );
    } finally {
      setOnlineActionBusyId((prev) => (prev === ord.id ? null : prev));
    }
  };

  useEffect(() => {
    if (!pendingOpenOnlineOrderId) return;
    const oo = onlineOrders.find((o) => o.id === pendingOpenOnlineOrderId);
    if (!oo) {
      setPendingOpenOnlineOrderId(null);
      return;
    }
    const linkedPos = oo.linkedOrderId ? orders.find((o) => o.id === oo.linkedOrderId) : undefined;
    const isPaid = oo.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
    if (isPaid && oo.status === 'completed' && linkedPos) {
      setPendingOpenOnlineOrderId(null);
      if (linkedPos.status === 'completed') {
        void reopenOrderFromHistory(linkedPos).then((reopened) => {
          if (reopened) handleOpenBill(reopened);
          window.setTimeout(() => {
            billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        });
      } else {
        handleOpenBill(linkedPos);
        window.setTimeout(() => {
          billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      }
    }
  }, [onlineOrders, orders, pendingOpenOnlineOrderId, reopenOrderFromHistory]);

  const openPaymentDialogForOrder = async (targetOrd: Order) => {
    if (!canPosApprove) {
      showToast(lang === 'lo' ? 'ບໍ່ມີສິດຮັບຊຳລະເງິນ (ກະລຸນາຕິດຕໍ່ຜູ້ຈັດການ)' : 'No permission to collect POS payment', 'error');
      return;
    }

    const latestOrder = targetOrd.id === activeOrder?.id ? (await flushPendingDiscount()) || targetOrd : targetOrd;
    const targetSponsored = branchOrders.filter(
      (o) =>
        o.id !== latestOrder.id &&
        o.dueAmount > 0 &&
        ((o.paidByOrderId && o.paidByOrderId === latestOrder.id) ||
          (latestOrder.tableId && o.paidByTableId === latestOrder.tableId)),
    );
    const defaultSpIds = targetSponsored.map((s) => s.id);
    setIncludeSponsoredIds(defaultSpIds);
    const unsentItems = latestOrder.items.filter((i) => !i.sentToKitchen && !i.voided).length;
    setAutoSendUnsentOnPay(unsentItems > 0);
    setPayCurrency(latestOrder.currency);
    const ownDue = convertCurrency(latestOrder.dueAmount, latestOrder.currency, latestOrder.currency, latestOrder.exchangeRatesSnapshot);
    const spDue = targetSponsored
      .filter((s) => defaultSpIds.includes(s.id))
      .reduce(
        (sum, s) => sum + convertCurrency(s.dueAmount, s.currency, latestOrder.currency, s.exchangeRatesSnapshot),
        0,
      );
    const totalDue =
      latestOrder.currency === 'LAK' ? Math.round(ownDue + spDue) : Math.round((ownDue + spDue) * 100) / 100;
    setPayAmount(String(totalDue));
    setCashTendered(String(totalDue));
    const cashAcc = selectablePayAccounts.find((a) => a.type === 'cash_drawer')?.id || selectablePayAccounts[0]?.id || '';
    const bankAcc =
      selectablePayAccounts.find((a) => a.type === 'bank' || a.type === 'qr')?.id || selectablePayAccounts[0]?.id || '';
    setPayAccountId(cashAcc);
    setMixedCashAccountId(cashAcc);
    setMixedTransferAccountId(bankAcc);
    setMixedCashAmount('');
    setMixedTransferAmount('');
    setMixedTransferMethod('bank_transfer');
    setMixedConvertRemainderToCredit(false);
    setMixedCreditName((draftCustomerName || latestOrder.customerName || '').trim());
    setMixedCreditPhone((draftCustomerPhone || latestOrder.customerPhone || '').trim());
    setCashVerifiedChecked(false);
    setTransferVerifiedChecked(false);
    setSlipChecking(false);
    setSlipCheckResult(null);
    setPayMethod('cash');
    setPayReference('');
    setPayError('');
    setShowPayModal(true);
    if (!cashAcc) {
      void ensureDefaultBranchAccount(latestOrder.branchId || effectiveBranchId).then((createdAcc) => {
        if (createdAcc) {
          setPayAccountId((prev) => prev || createdAcc.id);
          setMixedCashAccountId((prev) => prev || createdAcc.id);
          setMixedTransferAccountId((prev) => prev || createdAcc.id);
        }
      });
    }
  };

  const openPaymentDialog = async () => {
    if (!activeOrder) return;
    await openPaymentDialogForOrder(activeOrder);
  };

  const handleQuickTakeawayClick = async (createIfEmpty = true) => {
    setPosMode('takeaway');
    setSelectedTableId('');
    setPreviewDisplayOrder(null);
    setDiscountPinUnlocked(false);
    const existingTakeaway = branchOrders.find(
      (o) => o.orderType === 'takeaway' && o.source !== 'online' && !o.reservationId,
    );
    if (existingTakeaway) {
      handleOpenBill(existingTakeaway);
      window.setTimeout(() => {
        billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }
    if (!createIfEmpty || !canPosCreate) {
      setActiveOrderId(null);
      setIsBillVisible(false);
      return;
    }
    const fin = computeOrderFinancials({
      items: [],
      promoDiscountAmount: 0,
      manualDiscountAmount: 0,
      serviceChargeRate: settings.serviceChargeRate,
      taxRate: settings.taxRate,
      paidAmount: 0,
      currency: orderCurrency,
      baseCurrency: settings.baseCurrency,
      rates: settings.exchangeRates,
    });
    const newTakeawayOrder: Order = {
      id: makeId('ord'),
      orderNumber: `TK-${Date.now().toString().slice(-6)}`,
      branchId: effectiveBranchId,
      source: 'pos',
      orderType: 'takeaway',
      tableId: '',
      tableName: '',
      customerId: '',
      customerName: '',
      customerPhone: '',
      items: [],
      currency: orderCurrency,
      exchangeRatesSnapshot: { ...settings.exchangeRates },
      ...fin,
      status: 'open',
      paymentStatus: 'unpaid',
      createdByUid: firebaseUser?.uid || 'staff',
      createdAtMs: Date.now(),
    };
    try {
      await createOrUpdatePosOrder(newTakeawayOrder);
      setActiveOrderId(newTakeawayOrder.id);
      setDiscountInput('0');
      setIsBillVisible(true);
      window.setTimeout(() => {
        billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, lang), 'error');
    }
  };

  const openCreditBillModal = async () => {
    if (!activeOrder) return;
    if (!canPosApprove) {
      showToast(
        lang === 'lo' ? 'ບໍ່ມີສິດບັນທຶກບິນຕິດໜີ້ (ກະລຸນາຕິດຕໍ່ຜູ້ຈັດການ)' : 'No permission to save credit bills',
        'error',
      );
      return;
    }
    await flushPendingDiscount();
    const defaultDue = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    setCreditCustomerName((draftCustomerName || activeOrder.customerName || '').trim());
    setCreditCustomerPhone((draftCustomerPhone || activeOrder.customerPhone || '').trim());
    setCreditDueDate(defaultDue);
    setCreditNote('');
    setCreditFormError('');
    setShowPayModal(false);
    setShowCreditModal(true);
  };

  const handleAnalyzeBankSlip = async (file: File | undefined, expectedAmt: number) => {
    if (!file) return;
    setSlipChecking(true);
    setSlipCheckResult(null);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });
      const res = await fetch('/api/ai/verify-slip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: dataUrl,
          expectedAmount: expectedAmt,
          currency: payCurrency,
        }),
      });
      const parsed = (await res.json()) as {
        isValidSlip?: boolean;
        amount?: number | null;
        currency?: string;
        reference?: string;
        bankName?: string;
        confidenceReason?: string;
        error?: string;
      };
      if (!res.ok || parsed.error) {
        setSlipCheckResult({
          ok: false,
          message: parsed.error || (lang === 'lo' ? 'ບໍ່ສາມາດກວດສະລິບໄດ້ ກະລຸນາກວດດ້ວຍຕາເປົ່າ' : 'Could not analyze slip'),
        });
        return;
      }
      if (parsed.reference && !payReference.trim()) {
        setPayReference(parsed.reference);
      }
      const detAmt = typeof parsed.amount === 'number' ? parsed.amount : null;
      const amtMatches = detAmt !== null && expectedAmt > 0 && Math.abs(detAmt - expectedAmt) <= Math.max(1000, expectedAmt * 0.02);
      setSlipCheckResult({
        ok: Boolean(parsed.isValidSlip),
        amountDetected: detAmt,
        message:
          parsed.confidenceReason ||
          (parsed.isValidSlip
            ? lang === 'lo'
              ? `ສະລິບຖືກຕ້ອງ${parsed.bankName ? ` (${parsed.bankName})` : ''}${detAmt !== null ? ` · ຍອດ ${formatMoney(detAmt, payCurrency)}` : ''}${amtMatches ? ' ✓ ກົງຍອດ' : ''}`
              : `Valid slip${parsed.bankName ? ` (${parsed.bankName})` : ''}`
            : lang === 'lo'
              ? 'ບໍ່ແມ່ນສະລິບໂອນເງິນທີ່ຊັດເຈນ ກະລຸນາກວດສອບອີກຄັ້ງ'
              : 'Slip unclear — please inspect manually'),
      });
      if (parsed.isValidSlip) {
        setTransferVerifiedChecked(true);
      }
    } catch {
      setSlipCheckResult({
        ok: false,
        message: lang === 'lo' ? 'ກວດສະລິບບໍ່ສຳເລັດ' : 'Slip check failed',
      });
    } finally {
      setSlipChecking(false);
    }
  };

  const handleConfirmPayment = async () => {
    if (!activeOrder || paySubmitting) return;
    setPayError('');
    const parseInputNum = (raw: string | number | undefined) => {
      const n = Number(String(raw ?? '').replace(/,/g, '').trim());
      return Number.isFinite(n) ? n : 0;
    };
    const checkedSponsored = sponsoredByActiveOrder.filter((s) => includeSponsoredIds.includes(s.id));

    if (payMethod === 'mixed') {
      const cashAmt = Math.max(0, parseInputNum(mixedCashAmount));
      const trAmt = Math.max(0, parseInputNum(mixedTransferAmount));
      const totalPaidNow = cashAmt + trAmt;
      const remainder = Math.max(0, combinedDueInPayCurrency - totalPaidNow);
      if (totalPaidNow <= 0 && !mixedConvertRemainderToCredit) {
        const msg =
          lang === 'lo'
            ? 'ກະລຸນາປ້ອນຍອດເງິນສົດ ຫຼື ຍອດໂອນຢ່າງໜ້ອຍ 1 ຊ່ອງທາງ'
            : 'Enter Cash or Transfer amount for split payment';
        setPayError(msg);
        showToast(msg, 'error');
        return;
      }
      if (cashAmt > 0 && !cashVerifiedChecked) {
        const msg = lang === 'lo' ? 'ກະລຸນາກວດນັບເງິນສົດ ແລະ ຕິກຢືນຢັນເງິນສົດກ່ອນ' : 'Please count cash and tick cash confirmation';
        setPayError(msg);
        showToast(msg, 'error');
        return;
      }
      if (trAmt > 0 && !transferVerifiedChecked) {
        const msg = lang === 'lo' ? 'ກະລຸນາກວດຍອດເງິນໂອນເຂົ້າ ແລະ ຕິກຢືນຢັນເງິນໂອນກ່ອນ' : 'Please verify incoming bank transfer before closing';
        setPayError(msg);
        showToast(msg, 'error');
        return;
      }
      if (remainder > 0.01 && mixedConvertRemainderToCredit && !mixedCreditName.trim()) {
        const msg = lang === 'lo' ? 'ກະລຸນາປ້ອນຊື່ລູກຄ້າທີ່ຕິດໜີ້ສ່ວນທີ່ເຫຼືອ' : 'Enter customer name for remaining credit debt';
        setPayError(msg);
        showToast(msg, 'error');
        return;
      }

      setPaySubmitting(true);
      try {
        let targetOrder = activeOrder;
        if (autoSendUnsentOnPay && activeOrder.items.some((i) => !i.sentToKitchen && !i.voided)) {
          try {
            targetOrder = await sendOrderItemsToKitchen(activeOrder);
          } catch (kdsErr) {
            console.warn('Auto send to kitchen skipped:', kdsErr);
          }
        }
        if (activeOnlineOrder && !activeOnlineOrder.posCustomerConfirmed) {
          try {
            await confirmOnlineOrderCustomer(activeOnlineOrder.id);
          } catch (onlConfirmErr) {
            console.warn('Auto confirm online customer skipped:', onlConfirmErr);
          }
        }
        let cashAccId = mixedCashAccountId || selectablePayAccounts.find((a) => a.type === 'cash_drawer')?.id || selectablePayAccounts[0]?.id || '';
        let bankAccId = mixedTransferAccountId || selectablePayAccounts.find((a) => a.type === 'bank' || a.type === 'qr')?.id || cashAccId;
        if (!cashAccId || !bankAccId) {
          const autoAcc = await ensureDefaultBranchAccount(targetOrder.branchId || effectiveBranchId);
          if (autoAcc) {
            if (!cashAccId) cashAccId = autoAcc.id;
            if (!bankAccId) bankAccId = autoAcc.id;
          }
        }
        let latestOrd = targetOrder;
        const paidOnlineOrd = activeOnlineOrder;
        if (cashAmt > 0) {
          latestOrd = await recordOrderPayment({
            order: latestOrd,
            accountId: cashAccId,
            method: 'cash',
            currency: payCurrency,
            amount: cashAmt,
            cashTendered: cashAmt,
            reference: 'Mixed Split - Cash',
            autoVerify: true,
            sponsoredOrders: trAmt <= 0 ? checkedSponsored : [],
          });
        }
        if (trAmt > 0) {
          latestOrd = await recordOrderPayment({
            order: latestOrd,
            accountId: bankAccId,
            method: mixedTransferMethod,
            currency: payCurrency,
            amount: trAmt,
            reference: payReference || 'Mixed Split - Transfer',
            autoVerify: true,
            sponsoredOrders: checkedSponsored,
          });
        }
        if (remainder > 0.01 && mixedConvertRemainderToCredit && latestOrd.dueAmount > 0.01) {
          latestOrd = await recordCreditOrder({
            order: latestOrd,
            customerName: mixedCreditName.trim(),
            customerPhone: mixedCreditPhone.trim(),
            dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
            note: `Mixed partial cash+transfer, remaining debt`,
          });
        }
        setShowPayModal(false);
        if (latestOrd.paymentStatus === 'paid' || latestOrd.paymentStatus === 'credit') {
          if (paidOnlineOrd && latestOrd.paymentStatus === 'paid') {
            await issueOnlineOrderReceipt(paidOnlineOrd);
          }
          setPrintModal({
            kind: 'receipt',
            title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${latestOrd.orderNumber}`,
            order: latestOrd,
          });
          resetPosToDefaultDineIn();
        }
      } catch (err) {
        const msg = formatFirestoreErrorMessage(err, lang);
        setPayError(msg);
        showToast(msg, 'error');
      } finally {
        setPaySubmitting(false);
      }
      return;
    }

    const amt = Math.max(0, parseInputNum(payAmount));
    const tendered = Math.max(0, parseInputNum(cashTendered));
    const needsAccount = combinedDueInPayCurrency > 0.01 && amt > 0;
    if (amt <= 0 && combinedDueInPayCurrency > 0.01) {
      const msg =
        lang === 'lo' ? 'ກະລຸນາລະບຸຈຳນວນເງິນທີ່ຈະຮັບຊຳລະ' : 'Please enter a valid payment amount';
      setPayError(msg);
      showToast(msg, 'error');
      return;
    }

    setPaySubmitting(true);
    try {
      let chosenAccountId = payAccountId || selectablePayAccounts[0]?.id || (needsAccount ? '' : 'none');
      if (needsAccount && !chosenAccountId) {
        const autoAcc = await ensureDefaultBranchAccount(activeOrder.branchId || effectiveBranchId);
        if (autoAcc) {
          chosenAccountId = autoAcc.id;
          setPayAccountId(autoAcc.id);
        }
      }
      if (needsAccount && !chosenAccountId) {
        const msg =
          lang === 'lo'
            ? 'ຍັງບໍ່ມີບັນຊີຮັບເງິນໃນລະບົບ ກະລຸນາສ້າງບັນຊີໃນໜ້າການເງິນກ່ອນ'
            : 'No deposit account found. Please configure a payment account first.';
        setPayError(msg);
        showToast(msg, 'error');
        return;
      }

      let targetOrder = activeOrder;
      if (autoSendUnsentOnPay && activeOrder.items.some((i) => !i.sentToKitchen && !i.voided)) {
        try {
          targetOrder = await sendOrderItemsToKitchen(activeOrder);
        } catch (kdsErr) {
          console.warn('Auto send to kitchen before checkout skipped:', kdsErr);
        }
      }
      if (activeOnlineOrder && !activeOnlineOrder.posCustomerConfirmed) {
        try {
          await confirmOnlineOrderCustomer(activeOnlineOrder.id);
        } catch (onlConfirmErr) {
          console.warn('Auto confirm online customer skipped:', onlConfirmErr);
        }
      }

      const paidOnlineOrd = activeOnlineOrder;
      const updated = await recordOrderPayment({
        order: targetOrder,
        accountId: chosenAccountId,
        method: payMethod,
        currency: payCurrency,
        amount: amt,
        cashTendered: payMethod === 'cash' ? (tendered > 0 ? tendered : amt) : undefined,
        reference: payReference,
        autoVerify: true,
        sponsoredOrders: checkedSponsored,
      });

      setShowPayModal(false);
      if (updated.paymentStatus === 'paid') {
        const payBranch = branches.find((b) => b.id === (updated.branchId || effectiveBranchId));
        const bName = payBranch?.name || 'Restaurant and SD Coffee TLD';
        const bNameLo = payBranch?.nameLo || bName;
        const paidChange = payMethod === 'cash' ? Math.max(0, (tendered > 0 ? tendered : amt) - amt) : 0;
        const totalDiscountPaid = Number(updated.discountAmount) || 0;
        paidDisplayHoldRef.current = Date.now() + 6500;
        publishCustomerDisplay({
          branchId: updated.branchId || effectiveBranchId,
          branchName: bName,
          branchNameLo: bNameLo,
          orderNumber: updated.orderNumber,
          orderType: updated.orderType,
          tableName: updated.tableName || '',
          currency: updated.currency,
          exchangeRatesSnapshot: updated.exchangeRatesSnapshot || settings.exchangeRates,
          status: 'paid',
          paymentMethod: payMethod,
          items: (updated.items || []).map((it) => ({
            name: it.name,
            nameLo: it.nameLo || it.name,
            qty: it.qty,
            unitPrice: it.unitPrice,
            modifierDelta: it.modifierDelta,
            modifiersText: (it.modifiers || []).map((m) => m.optionName).join(', '),
            voided: Boolean(it.voided),
          })),
          subtotal: updated.subtotal,
          discountAmount: totalDiscountPaid,
          serviceChargeAmount: updated.serviceChargeAmount,
          taxAmount: updated.taxAmount,
          netTotal: updated.netTotal,
          paidAmount: updated.paidAmount || updated.netTotal,
          dueAmount: 0,
          changeAmount: paidChange,
        });
        if (paidDisplayTimerRef.current !== null) {
          window.clearTimeout(paidDisplayTimerRef.current);
        }
        paidDisplayTimerRef.current = window.setTimeout(() => {
          paidDisplayHoldRef.current = 0;
          publishCustomerDisplay({
            branchId: updated.branchId || effectiveBranchId,
            branchName: bName,
            branchNameLo: bNameLo,
            orderNumber: '',
            orderType: 'dine_in',
            tableName: '',
            currency: settings.baseCurrency,
            exchangeRatesSnapshot: settings.exchangeRates,
            status: 'idle',
            paymentMethod: '',
            items: [],
            subtotal: 0,
            discountAmount: 0,
            serviceChargeAmount: 0,
            taxAmount: 0,
            netTotal: 0,
            paidAmount: 0,
            dueAmount: 0,
            changeAmount: 0,
          });
        }, 6500);

        setPrintModal({
          kind: 'receipt',
          title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${updated.orderNumber}`,
          order: updated,
          ...(paidOnlineOrd
            ? {
                completeReceiptLabel: lang === 'lo' ? 'ອອກບິນສຳເລັດ' : 'Finish Receipt',
                onCompleteReceipt: async () => {
                  await issueOnlineOrderReceipt(paidOnlineOrd);
                  resetPosToDefaultDineIn();
                },
              }
            : {}),
        });
        resetPosToDefaultDineIn();
      }
    } catch (err) {
      const msg = formatFirestoreErrorMessage(err, lang);
      const friendly = lang === 'lo' ? `ບັນທຶກການຮັບເງິນບໍ່ສຳເລັດ: ${msg}` : `Payment failed: ${msg}`;
      setPayError(friendly);
      showToast(friendly, 'error');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleVoidLine = async (lineId: string) => {
    if (!activeOrder) return;
    if (!canPosDelete) {
      showToast(lang === 'lo' ? 'ບໍ່ມີສິດຍົກເລີກລາຍການ' : 'No permission to void items', 'error');
      return;
    }
    const ok = await confirm({
      title: lang === 'lo' ? 'ຢືນຢັນການຍົກເລີກລາຍການ' : 'Confirm Void Item',
      message:
        lang === 'lo'
          ? 'ລາຍການນີ້ຈະຖືກໝາຍວ່າຍົກເລີກ ແລະ ບັນທຶກລົງໃນ Audit Log.'
          : 'This item will be marked voided and logged in the Audit Log.',
      confirmLabel: lang === 'lo' ? 'ຍົກເລີກລາຍການ' : 'Void Item',
      danger: true,
    });
    if (!ok) return;
    try {
      await voidOrderItem(activeOrder, lineId, 'Voided at POS by staff');
    } catch (err) {
      showToast(formatFirestoreErrorMessage(err, lang), 'error');
    }
  };

  const combinedDueInPayCurrency = computeCombinedDueInCurrency(payCurrency, includeSponsoredIds);
  const changePreview =
    payMethod === 'cash' ? Math.max(0, Number(cashTendered || 0) - Number(payAmount || 0)) : 0;
  const activeItemCount = activeOrder ? activeOrder.items.filter((i) => !i.voided).reduce((s, i) => s + i.qty, 0) : 0;

  const formatOrderDisplayLabel = (o: Order) => {
    const place = o.tableName ? labelTableName(lang, o.tableName) : labelOrderType(lang, o.orderType);
    if (o.customerName?.trim()) {
      return `${place} · ${o.customerName.trim()}`;
    }
    const cnt = o.items.filter((i) => !i.voided).reduce((s, i) => s + i.qty, 0);
    return `${place} · ${cnt} ${lang === 'lo' ? 'ລາຍການ' : 'items'}`;
  };

  return (
    <div className="space-y-2.5 xl:space-y-3">
      {/* Full-Width Top Bar: Mode Bar, Alerts, Table Selector (dine_in only), and Open Bills Strip */}
      <div className="surface-card rounded-2xl p-2.5 xl:p-3 space-y-2 xl:space-y-2.5 overflow-hidden">
          <WheelScrollStrip className="flex items-center gap-2 pt-2 pb-0.5 pl-0.5 pr-1 max-w-full">
            {(
              [
                { id: 'dine_in', lo: 'ກິນໃນຮ້ານ', en: 'Dine-in', badgeCls: 'bg-[#14532D] text-white' },
                { id: 'takeaway', lo: 'ຊື້ກັບບ້ານ (ບໍ່ນັ່ງ)', en: 'Takeaway (No Table)', badgeCls: 'bg-sky-600 text-white' },
                { id: 'delivery', lo: 'ຈັດສົ່ງ', en: 'Delivery', badgeCls: 'bg-indigo-600 text-white' },
                {
                  id: 'online',
                  lo: 'ອໍເດີອອນລາຍ',
                  en: 'Online Orders',
                  badgeCls: branchReadyOnlineCount > 0 ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white',
                },
                { id: 'credit', lo: 'ຕິດໜີ້', en: 'Credit', badgeCls: 'bg-rose-600 text-white' },
                { id: 'all', lo: 'ເບິ່ງທັງໝົດ', en: 'View All', badgeCls: 'bg-[#1A241E] text-white' },
              ] as const
            ).map((m) => {
              const count = modeCounts[m.id];
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`relative px-2.5 sm:px-3 py-1.5 rounded-xl border text-[11px] xl:text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center transition-all shadow-xs ${
                    posMode === m.id
                      ? 'bg-gradient-to-br from-[#F2FBF5] via-[#DCEFE3] to-[#C6E6D2] border-[#5CA77B] text-[#14532D] font-bold ring-1 ring-[#14532D]/15'
                      : 'bg-gradient-to-b from-white to-[#F7F4EC] border-[#E5DFD3] text-[#1A241E] hover:border-[#7BB894] hover:to-[#EEF7F1]'
                  }`}
                >
                  <span>{lang === 'lo' ? m.lo : m.en}</span>
                  {count > 0 && (
                    <span
                      className={`absolute -top-2 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full tabular-nums text-[10px] font-bold leading-none inline-flex items-center justify-center shadow-xs ring-2 ring-white pointer-events-none ${m.badgeCls}`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            {posMode === 'dine_in' && (
              <select
                value={selectedTableId}
                onChange={(e) => handleSelectTable(e.target.value)}
                className="h-8 xl:h-9 px-2 xl:px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] xl:text-xs font-semibold text-[#1A241E] max-w-[148px] sm:max-w-[185px] xl:max-w-none truncate shrink-0"
              >
                <option value="">{lang === 'lo' ? '-- ເລືອກໂຕະ --' : '-- Select Table --'}</option>
                {branchTables.map((t) => {
                  const ord = findOpenOrderForTable(t.id);
                  return (
                    <option key={t.id} value={t.id}>
                      {labelTableName(lang, t.name, t.nameLo)} (
                      {ord
                        ? ord.paidByTableName
                          ? lang === 'lo'
                            ? 'ກິນຟຣີ·ມີຜູ້ຈ່າຍ'
                            : 'Sponsored'
                          : lang === 'lo'
                            ? 'ມີອໍເດີແລ້ວ'
                            : 'Ordered'
                        : labelTableStatus(lang, t.status)}
                      )
                    </option>
                  );
                })}
              </select>
            )}

            {posMode !== 'all' && posMode !== 'online' && posMode !== 'credit' && posMode !== 'history' && canPosCreate && (
              <button
                type="button"
                disabled={posMode === 'dine_in' && Boolean(selectedTableActiveOrder)}
                onClick={() => void startNewOrder()}
                title={
                  selectedTableActiveOrder
                    ? lang === 'lo'
                      ? 'ໂຕະນີ້ມີບິນເປີດຢູ່ແລ້ວ — ໃຫ້ສັ່ງເພີ່ມໃນບິນເດີມ'
                      : 'Table already has an active bill — add items to the existing bill'
                    : undefined
                }
                className="h-8 xl:h-9 px-2.5 xl:px-3 rounded-lg bg-[#14532D] text-white text-[11px] xl:text-xs font-semibold hover:bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
              >
                {selectedTableActiveOrder
                  ? lang === 'lo'
                    ? 'ມີບິນແລ້ວ · ສັ່ງເພີ່ມ'
                    : 'Ordered · Add-on'
                  : `+ ${lang === 'lo' ? 'ອໍເດີໃໝ່' : 'New Order'}`}
              </button>
            )}

            <div className="flex items-center gap-1.5 ml-auto shrink-0">
              {posMode === 'online' && (
                <button
                  type="button"
                  onClick={() => setAppSurface('online_store')}
                  className="h-8 xl:h-9 px-2.5 xl:px-3 rounded-lg border border-[#14532D] text-[#14532D] text-[11px] xl:text-xs font-semibold hover:bg-emerald-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  {lang === 'lo' ? 'ເປີດໜ້າສັ່ງອອນລາຍລູກຄ້າ' : 'Customer Ordering Page'}
                </button>
              )}

              {!isBillVisible && activeOrder && (
                <button
                  type="button"
                  onClick={() => setIsBillVisible(true)}
                  className="inline-flex h-8 xl:h-9 px-2.5 xl:px-3 rounded-lg border border-[#14532D] bg-emerald-50 text-[#14532D] text-[11px] xl:text-xs font-bold items-center gap-1.5 hover:bg-emerald-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span className="truncate max-w-[160px] sm:max-w-[180px]">
                    {lang === 'lo'
                      ? `ສະແດງບິນ ${formatOrderDisplayLabel(activeOrder)} (${activeItemCount})`
                      : `Show Bill ${formatOrderDisplayLabel(activeOrder)} (${activeItemCount})`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleModeChange('history')}
                className={`h-8 xl:h-9 px-2.5 xl:px-3 rounded-xl border text-[11px] xl:text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  posMode === 'history'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-xs'
                    : 'bg-gradient-to-b from-[#FAF7F2] to-[#F4EFE6] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ປະຫວັດບິນ' : 'History'}</span>
              </button>
            </div>
          </WheelScrollStrip>

          {/* Unsent Orders, 1-Hour Reservation Prep Alerts, & Overdue Kitchen/Bar Alerts */}
          {(branchUnsentOrders.length > 0 || oneHourReservationAlerts.total > 0 || branchOverdueTickets.length > 0) && (
            <div className="space-y-2">
              {oneHourReservationAlerts.total > 0 && (
                <div className="bg-amber-50 border-2 border-amber-400 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-amber-950">
                  <Bell className="w-4 h-4 text-amber-600 shrink-0 animate-pulse" />
                  <span className="font-bold">
                    {lang === 'lo'
                      ? `🔔 ແຈ້ງເຕືອນຈອງໂຕະລ່ວງໜ້າ (~1 ຊົ່ວໂມງກ່ອນເຂົ້າ): ຄວນເລີ່ມປຸງແຕ່ງອາຫານ (${oneHourReservationAlerts.total})`
                      : `🔔 ~1-Hour Pre-Order Prep Alert (${oneHourReservationAlerts.total})`}
                  </span>
                  {oneHourReservationAlerts.ticketAlerts.map(({ ticket, timing }) => (
                    <span
                      key={ticket.id}
                      className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-semibold font-mono-num"
                    >
                      {labelTableName(lang, ticket.tableName)} · {labelStation(lang, ticket.station)} (
                      {timing.minsUntilArrival <= 0
                        ? lang === 'lo'
                          ? 'ເຖິງເວລາເຂົ້າແລ້ວ'
                          : 'Arriving now'
                        : lang === 'lo'
                          ? `ອີກ ${timing.minsUntilArrival} ນທ`
                          : `in ${timing.minsUntilArrival}m`}
                      )
                    </span>
                  ))}
                  {oneHourReservationAlerts.pendingResAlerts.map(({ res, minsUntil }) => (
                    <span
                      key={res.id}
                      className="px-2 py-0.5 rounded bg-amber-200 text-amber-950 font-semibold font-mono-num"
                    >
                      {labelTableName(lang, res.tableName)} · {res.guestName} (
                      {minsUntil !== null && minsUntil <= 0
                        ? lang === 'lo'
                          ? 'ເຖິງເວລາເຂົ້າແລ້ວ'
                          : 'Arriving now'
                        : lang === 'lo'
                          ? `ອີກ ${minsUntil} ນທ`
                          : `in ${minsUntil}m`}
                      )
                    </span>
                  ))}
                </div>
              )}

              {branchUnsentOrders.length > 0 && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-amber-950">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span className="font-bold">
                    {lang === 'lo'
                      ? `ແຈ້ງເຕືອນ: ມີ ${branchUnsentOrders.length} ບິນຍັງບໍ່ໄດ້ກົດ "ສົ່ງຄົວ/ບາ":`
                      : `Reminder: ${branchUnsentOrders.length} bill(s) not sent to Kitchen/Bar:`}
                  </span>
                  {branchUnsentOrders.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => handleOpenBill(o)}
                      className="px-2 py-0.5 rounded bg-amber-200 hover:bg-amber-300 text-amber-950 font-semibold cursor-pointer"
                    >
                      {formatOrderDisplayLabel(o)}
                    </button>
                  ))}
                </div>
              )}
              {branchOverdueTickets.length > 0 && (
                <div className="bg-red-50 border border-red-300 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-xs text-red-900">
                  <Clock className="w-4 h-4 text-red-600 shrink-0" />
                  <span className="font-bold">
                    {lang === 'lo'
                      ? `⏰ ຄົວ/ບາໃຊ້ເວລາເກີນກຳນົດ (${branchOverdueTickets.length} ລາຍການ) — ກວດສອບວ່າລືມກົດສົ່ງອອກຫຼືບໍ່:`
                      : `⏰ Kitchen/Bar overdue (${branchOverdueTickets.length} ticket(s)) — check if ready:`}
                  </span>
                  {branchOverdueTickets.map((t) => {
                    const timing = getTicketTimingInfo(t, products, nowMs);
                    return (
                      <span key={t.id} className="px-2 py-0.5 rounded bg-red-100 text-red-900 font-semibold">
                        {labelTableName(lang, t.tableName)} · {labelStation(lang, t.station)} ({timing.minsAgo}/
                        {timing.expectedMins}m)
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Table Strip — ONLY visible when Dine-in is selected, with Pinned Quick Takeaway (No Table) first */}
          {posMode === 'dine_in' && (
            <>
              <WheelScrollStrip className="flex items-center gap-2 py-0.5">
                <button
                  type="button"
                  onClick={() => void handleQuickTakeawayClick(true)}
                  className="px-3 py-1.5 rounded-xl border border-sky-400 bg-gradient-to-br from-[#F0F9FF] via-[#E0F2FE] to-[#BAE6FD] text-sky-950 hover:border-sky-600 text-[11px] xl:text-xs font-extrabold shrink-0 cursor-pointer inline-flex items-center gap-1.5 shadow-xs transition-all"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                  <span>{lang === 'lo' ? 'ຊື້ກັບບ້ານ (ບໍ່ນັ່ງ)' : 'Takeaway (No Table)'}</span>
                </button>
                {branchTables.map((t) => {
                  const tableOrder = findOpenOrderForTable(t.id);
                  const isSelected = selectedTableId === t.id;
                  const isSponsored = Boolean(tableOrder?.paidByTableName);
                  const isReserved = t.status === 'reserved';
                  const isCleaning = t.status === 'cleaning' && !tableOrder;
                  const isOccupied = !isReserved && !isCleaning && (Boolean(tableOrder) || t.status === 'occupied' || t.status === 'billing');

                  let toneCls =
                    'bg-gradient-to-b from-white to-[#F7F4EC] border-[#E5DFD3] text-[#1A241E] hover:border-[#7BB894] hover:to-[#EEF7F1]';
                  if (isReserved) {
                    toneCls =
                      'bg-gradient-to-br from-[#F8F8FF] via-[#E8EBFC] to-[#D4DAF9] border-indigo-300 text-indigo-950 hover:border-indigo-400';
                  } else if (isSponsored) {
                    toneCls =
                      'bg-gradient-to-br from-[#F2FBF6] via-[#DCF4E5] to-[#C2EAD1] border-emerald-400 text-[#14532D] hover:border-emerald-500';
                  } else if (isOccupied) {
                    toneCls =
                      'bg-gradient-to-br from-[#FFFDF6] via-[#FEF1CE] to-[#FDE4A6] border-amber-400 text-amber-950 hover:border-amber-500';
                  } else if (isCleaning) {
                    toneCls =
                      'bg-gradient-to-br from-[#F7FBFF] via-[#E3F1FE] to-[#CCE5FC] border-sky-300 text-sky-950 hover:border-sky-400';
                  } else if (isSelected) {
                    toneCls =
                      'bg-gradient-to-br from-[#F2FBF5] via-[#DCEFE3] to-[#C6E6D2] border-[#5CA77B] text-[#14532D] font-bold';
                  }

                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTable(t.id)}
                      className={`px-3 py-1.5 rounded-xl border text-[11px] xl:text-xs font-semibold shrink-0 cursor-pointer inline-flex items-center gap-1.5 transition-all shadow-xs ${toneCls} ${
                        isSelected ? 'ring-2 ring-offset-1 ring-[#5CA77B]/60 shadow-sm' : ''
                      }`}
                    >
                      <span className="font-mono-num font-bold">{t.code}</span>
                      <span>{labelTableName(lang, t.name, t.nameLo)}</span>
                    </button>
                  );
                })}
              </WheelScrollStrip>

              {(() => {
                const selectedTbl = branchTables.find((x) => x.id === selectedTableId);
                if (!selectedTbl || selectedTbl.status !== 'cleaning') return null;
                return (
                  <div className="inline-flex flex-wrap items-center gap-2 w-fit max-w-full bg-gradient-to-r from-sky-50 to-sky-100/80 border border-sky-300 rounded-xl px-2.5 py-1.5 text-[11px] xl:text-xs">
                    <div className="inline-flex items-center gap-1.5 text-sky-950 font-semibold">
                      <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span>
                        {lang === 'lo'
                          ? `${labelTableName(lang, selectedTbl.name, selectedTbl.nameLo)} ກຳລັງອະນາໄມ (ລູກຄ້າອອນລາຍຍັງບໍ່ເຫັນ)`
                          : `${labelTableName(lang, selectedTbl.name, selectedTbl.nameLo)} is being cleaned (hidden online)`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void markTableClean(selectedTbl.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] xl:text-xs font-bold cursor-pointer shrink-0 shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{lang === 'lo' ? 'ອະນາໄມແລ້ວ' : 'Mark Clean'}</span>
                    </button>
                  </div>
                );
              })()}
            </>
          )}

          {/* Unified Single-Row Horizontal Bill Strip (POS Bills, Credit Bills, Online Menu Orders & Online Reservations) */}
          {posMode !== 'history' && (() => {
            const showOnlineItems = posMode === 'online' || posMode === 'all';
            const showCreditItemsInAll = posMode === 'all';
            const creditExtraInAll = showCreditItemsInAll
              ? branchCreditOrders.filter((c) => !visibleBillsStrip.some((v) => v.id === c.id))
              : [];
            const hasOnlineMenu = showOnlineItems && branchActiveOnlineOrders.length > 0;
            const hasOnlineRes = showOnlineItems && branchOnlineTableReservations.length > 0;
            const hasStripContent =
              visibleBillsStrip.length > 0 || creditExtraInAll.length > 0 || hasOnlineMenu || hasOnlineRes;

            const formatShortDMY = (dateStr?: string) => {
              if (!dateStr) return '—';
              const m = dateStr.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
              if (!m) return dateStr;
              return `${String(Number(m[3])).padStart(2, '0')}/${String(Number(m[2])).padStart(2, '0')}/${m[1].slice(-2)}`;
            };
            const formatShortBookedStamp = (ms?: number) => {
              if (!ms || !Number.isFinite(ms)) return '—';
              const d = new Date(ms);
              const pad = (n: number) => String(n).padStart(2, '0');
              return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(-2)} * ${pad(d.getHours())}:${pad(d.getMinutes())}`;
            };

            if (!hasStripContent) {
              if (posMode === 'online') {
                return (
                  <div className="py-3 text-center text-xs text-[#526056]">
                    {lang === 'lo' ? 'ຍັງບໍ່ມີອໍເດີອອນລາຍ ຫຼື ຈອງໂຕະໃໝ່ໃນສາຂານີ້.' : 'No active online orders or reservations.'}
                  </div>
                );
              }
              if (posMode === 'credit') {
                return (
                  <div className="py-3 text-center text-xs text-[#526056]">
                    {lang === 'lo' ? 'ຍັງບໍ່ມີບິນຕິດໜີ້ຄ້າງຊຳລະໃນສາຂານີ້.' : 'No outstanding credit bills.'}
                  </div>
                );
              }
              if (posMode === 'all') {
                return (
                  <div className="py-3 text-center text-xs text-[#526056]">
                    {lang === 'lo' ? 'ຍັງບໍ່ມີບິນທີ່ເປີດຢູ່ໃນສາຂານີ້.' : 'No active open bills right now.'}
                  </div>
                );
              }
              return null;
            }

            const renderPosBillCard = (o: Order) => {
              const hasGifts = o.items.some((it) => !it.voided && it.giftedToTableNames?.length);
              const hasUnsent = o.items.some((it) => !it.voided && !it.sentToKitchen);
              const isCredit = o.paymentStatus === 'credit';
              const isActive = activeOrderId === o.id && isBillVisible;
              const billTable = o.tableId ? branchTables.find((t) => t.id === o.tableId) : undefined;
              const tableTitle = billTable
                ? `${billTable.code} ${labelTableName(lang, billTable.name, billTable.nameLo)}`
                : o.tableName
                  ? labelTableName(lang, o.tableName)
                  : labelOrderType(lang, o.orderType);
              const entryTimeMs = billTable?.occupiedAtMs || o.createdAtMs;

              if (isCredit) {
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => handleOpenBill(o)}
                    className={`w-[185px] xl:w-[205px] shrink-0 rounded-xl border p-2 text-left cursor-pointer flex flex-col justify-between gap-0.5 min-w-0 overflow-hidden transition-all ${
                      isActive
                        ? 'bg-gradient-to-br from-[#FFF6F7] via-[#FEE2E6] to-[#FAD0D7] border-rose-400 text-rose-950 ring-2 ring-rose-400/35 shadow-sm'
                        : 'bg-gradient-to-br from-white via-[#FFF9FA] to-[#FDEBEF] border-rose-200 text-[#1A241E] hover:border-rose-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <span className="px-1 py-0.5 rounded text-[9px] font-bold shrink-0 bg-rose-600/90 text-white">
                        {lang === 'lo' ? 'ຕິດໜີ້' : 'CR'}
                      </span>
                      <span className="text-[10.5px] font-bold font-mono-num truncate">
                        {o.orderNumber}
                      </span>
                      <span className="text-[10px] font-semibold truncate text-rose-800">
                        {tableTitle}
                      </span>
                    </div>
                    <div className="text-xs font-bold truncate text-rose-950">
                      {o.creditCustomerName || o.customerName || (lang === 'lo' ? 'ລູກຄ້າຕິດໜີ້' : 'Credit Guest')}
                    </div>
                    <div className="text-[10.5px] font-mono-num truncate text-[#526056]">
                      {o.creditCustomerPhone || o.customerPhone || '—'}
                      {o.creditDueDate ? ` · ${formatShortDMY(o.creditDueDate)}` : ''}
                    </div>
                    <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono-num pt-0.5">
                      <span className="inline-flex items-center gap-0.5 text-[#526056]">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        {formatTimeHM(o.createdAtMs)}
                      </span>
                      <span className="font-bold text-rose-800">
                        {formatMoney(o.dueAmount, o.currency)}
                      </span>
                    </div>
                  </button>
                );
              }

              const billStatusLabel = o.isHeld
                ? lang === 'lo'
                  ? 'ພັກອໍເດີ'
                  : 'Held'
                : hasUnsent
                  ? lang === 'lo'
                    ? 'ຍັງບໍ່ສົ່ງຄົວ'
                    : 'Unsent'
                  : o.paidByTableName
                    ? lang === 'lo'
                      ? 'ກິນຟຣີ'
                      : 'Sponsored'
                    : lang === 'lo'
                      ? 'ສັ່ງແລ້ວ'
                      : 'Ordered';

              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => handleOpenBill(o)}
                  className={`w-[205px] xl:w-[225px] shrink-0 rounded-xl border p-2 text-left cursor-pointer flex flex-col justify-between gap-1 min-w-0 overflow-hidden transition-all ${
                    isActive
                      ? 'bg-gradient-to-br from-[#F2FBF5] via-[#DCF2E4] to-[#C6E8D3] border-[#5CA77B] text-[#14532D] ring-2 ring-[#5CA77B]/35 shadow-sm'
                      : 'bg-gradient-to-br from-white via-[#FAF8F3] to-[#F3EFE6] border-[#E5DFD3] text-[#1A241E] hover:border-[#7BB894] hover:to-[#EEF7F1]'
                  }`}
                >
                  {/* Row 1: Table Code+Name & Status (same line) */}
                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                    <span className="text-[11px] font-bold truncate">
                      {tableTitle}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {hasGifts && <span className="text-[10px]">🎁</span>}
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold whitespace-nowrap ${
                          isActive
                            ? 'bg-white/75 text-[#14532D] border border-[#5CA77B]/35'
                            : o.isHeld
                              ? 'bg-sky-100 text-sky-900'
                              : hasUnsent
                                ? 'bg-amber-200 text-amber-950'
                                : o.paidByTableName
                                  ? 'bg-emerald-100 text-[#14532D]'
                                  : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {billStatusLabel}
                      </span>
                    </div>
                  </div>

                  {/* Row 2: Customer Name & Phone Icon + Number (same line) */}
                  <div className="flex items-center justify-between gap-1.5 min-w-0 text-[10.5px]">
                    <span className="font-semibold truncate text-[#14532D]">
                      {o.customerName?.trim() || o.orderNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-0.5 font-mono-num shrink-0 ${
                        isActive ? 'text-[#285E3E]' : 'text-[#526056]'
                      }`}
                    >
                      <Phone className="w-2.5 h-2.5 shrink-0" />
                      <span>{o.customerPhone?.trim() || '—'}</span>
                    </span>
                  </div>

                  {/* Row 3: Clock + Entry Time & Bill Total (same line) */}
                  <div className="flex items-center justify-between gap-1.5 text-[10.5px] font-mono-num pt-0.5 border-t border-black/10">
                    <span className={`inline-flex items-center gap-1 ${isActive ? 'text-[#285E3E]' : 'text-[#526056]'}`}>
                      <Clock className="w-2.5 h-2.5 shrink-0" />
                      <span>{formatTimeHM(entryTimeMs)}</span>
                    </span>
                    <span className="font-bold text-[#14532D]">
                      {formatMoney(o.netTotal, o.currency)}
                    </span>
                  </div>
                </button>
              );
            };

            const renderOnlineMenuCard = (ord: OnlineOrder) => {
              const totalOnlineQty = ord.items.reduce((s, it) => s + it.qty, 0);
              const linkedPos = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
              const isPaidOrVerified = ord.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
              const isDelivery = ord.orderType === 'delivery';
              const isSelectedCard = Boolean(linkedPos && activeOrderId === linkedPos.id && isBillVisible);
              const canManageOnline = can('online_orders', 'edit') || can('pos', 'edit') || can('pos', 'create');
              const linkedTickets = ord.linkedOrderId
                ? kitchenTickets.filter((t) => t.orderId === ord.linkedOrderId && t.status !== 'cancelled')
                : [];
              const readyTicketsCount = linkedTickets.filter((t) => t.status === 'ready').length;
              const isKitchenReady =
                ord.status === 'ready' ||
                ord.status === 'delivering' ||
                ord.status === 'completed' ||
                (linkedTickets.length > 0 && readyTicketsCount === linkedTickets.length);
              const displayAmount = formatMoney(
                linkedPos ? linkedPos.netTotal : ord.netTotal,
                linkedPos ? linkedPos.currency : ord.currency,
              );
              const fulfillmentLabel =
                ord.orderType === 'pickup'
                  ? lang === 'lo'
                    ? 'ມາຮັບຢູ່ຮ້ານ'
                    : 'Pickup'
                  : lang === 'lo'
                    ? 'ຈັດສົ່ງ'
                    : 'Delivery';

              const openLinkedPosBill = async (openPayAfterLoad = false) => {
                let resolvedOrder = linkedPos;
                if (!resolvedOrder) {
                  if (openPayAfterLoad) {
                    const created = await updateOnlineOrderStatus(
                      ord,
                      ord.status === 'received' ? 'confirmed' : ord.status,
                      false,
                    );
                    if (created) {
                      resolvedOrder = created;
                    }
                  } else {
                    const previewOnline: Order = {
                      id: `preview_${ord.id}`,
                      orderNumber: ord.orderNumber,
                      branchId: ord.branchId,
                      source: 'online',
                      orderType: ord.orderType === 'delivery' ? 'delivery' : 'takeaway',
                      tableName: ord.customerName || '',
                      customerName: ord.customerName,
                      customerPhone: ord.customerPhone,
                      deliveryAddress: ord.deliveryAddress,
                      items: ord.items || [],
                      currency: ord.currency,
                      exchangeRatesSnapshot: ord.exchangeRatesSnapshot || settings.exchangeRates,
                      subtotal: ord.subtotal,
                      discountAmount: 0,
                      serviceChargeAmount: 0,
                      taxAmount: 0,
                      netTotal: ord.netTotal,
                      paidAmount: ord.paymentStatus === 'verified' ? ord.netTotal : 0,
                      dueAmount: ord.paymentStatus === 'verified' ? 0 : ord.netTotal,
                      cogsCost: 0,
                      status: ord.status === 'completed' ? 'completed' : 'open',
                      paymentStatus: ord.paymentStatus === 'verified' ? 'paid' : 'unpaid',
                      createdByUid: 'online',
                      createdAtMs: ord.createdAtMs,
                    };
                    setActiveOrderId(null);
                    setPreviewDisplayOrder(previewOnline);
                    if (posMode === 'all') setPosMode('online');
                    return;
                  }
                }
                if (!resolvedOrder) return;
                let openedOrder = resolvedOrder;
                if (resolvedOrder.status === 'completed' && !openPayAfterLoad) {
                  const reopened = await reopenOrderFromHistory(resolvedOrder);
                  if (reopened) {
                    openedOrder = reopened;
                    handleOpenBill(reopened);
                  }
                } else {
                  handleOpenBill(resolvedOrder);
                }
                window.setTimeout(() => {
                  billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  if (openPayAfterLoad) {
                    void openPaymentDialogForOrder(openedOrder);
                  }
                }, 90);
              };

              // Compact Mini Bill Card in "View All" mode
              if (posMode === 'all') {
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => void openLinkedPosBill()}
                    className={`w-[205px] xl:w-[225px] shrink-0 rounded-xl border p-2 text-left cursor-pointer flex flex-col justify-between gap-0.5 min-w-0 overflow-hidden transition-all ${
                      isSelectedCard ? 'ring-2 ring-[#14532D]' : ''
                    } ${isDelivery ? 'border-teal-300 bg-teal-50/90 hover:border-teal-500' : 'border-sky-300 bg-sky-50/90 hover:border-sky-500'}`}
                  >
                    {/* Row 1: ONL + WEB-xxxxxx + Fulfillment on one line */}
                    <div className="flex items-center gap-1 min-w-0">
                      <span
                        className={`px-1 py-0.5 rounded text-[9px] font-bold text-white shrink-0 ${
                          isDelivery ? 'bg-teal-700' : 'bg-sky-700'
                        }`}
                      >
                        ONL
                      </span>
                      <span className="text-[10.5px] font-bold font-mono-num text-[#1A241E] truncate">
                        {ord.orderNumber}
                      </span>
                      <span
                        className={`ml-auto text-[10px] font-bold truncate shrink-0 ${
                          isDelivery ? 'text-teal-800' : 'text-sky-800'
                        }`}
                      >
                        {fulfillmentLabel}
                      </span>
                    </div>
                    {/* Row 2: Name */}
                    <div className="text-xs font-bold text-[#14532D] truncate">
                      {ord.customerName}
                    </div>
                    {/* Row 3: Phone */}
                    <div className="text-[10.5px] font-mono-num text-[#1A241E] truncate">
                      {ord.customerPhone}
                    </div>
                    {/* Row 4: Clock + Time & Total */}
                    <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono-num pt-0.5">
                      <span className="inline-flex items-center gap-0.5 text-[#526056]">
                        <Clock className="w-2.5 h-2.5 shrink-0" />
                        <span>{formatTimeHM(ord.createdAtMs)}</span>
                      </span>
                      <span className="font-bold text-[#14532D] truncate">
                        {displayAmount}
                      </span>
                    </div>
                  </button>
                );
              }

              // Detailed Online Menu Order Card inside "Online Orders" mode horizontal strip
              const statusTag =
                ord.status === 'received'
                  ? lang === 'lo'
                    ? 'ລໍຖ້າຢືນຢັນ'
                    : 'New'
                  : ord.status === 'completed'
                    ? lang === 'lo'
                      ? 'ມອບຮັບແລ້ວ'
                      : 'Delivered'
                    : isKitchenReady
                      ? lang === 'lo'
                        ? 'ແຕ່ງສຳເລັດ'
                        : 'Ready'
                      : lang === 'lo'
                        ? `ຄົວ ${readyTicketsCount}/${linkedTickets.length || 1}`
                        : `KDS ${readyTicketsCount}/${linkedTickets.length || 1}`;

              return (
                <div
                  key={ord.id}
                  onClick={() => void openLinkedPosBill()}
                    className={`w-[245px] xl:w-[265px] shrink-0 rounded-xl border p-2.5 flex flex-col justify-between gap-1.5 min-w-0 overflow-hidden transition-all cursor-pointer hover:ring-2 hover:ring-[#5CA77B]/40 ${
                      isSelectedCard || previewDisplayOrder?.id === `preview_${ord.id}` ? 'ring-2 ring-[#5CA77B] shadow-sm' : ''
                    } ${
                      isDelivery
                        ? isSelectedCard
                          ? 'border-teal-400 bg-gradient-to-br from-white via-[#E7F8F5] to-[#C8EDE6]'
                          : 'border-teal-200 bg-gradient-to-br from-white via-[#F3FCFA] to-[#E1F5F1]'
                        : isSelectedCard
                          ? 'border-sky-400 bg-gradient-to-br from-white via-[#E8F4FE] to-[#CCE5FC]'
                          : 'border-sky-200 bg-gradient-to-br from-white via-[#F5FAFF] to-[#E3F1FE]'
                    }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    {/* Row 1: ONL + WEB-xxx + Status */}
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold text-white shrink-0 ${
                            isDelivery ? 'bg-teal-700' : 'bg-sky-700'
                          }`}
                        >
                          ONL
                        </span>
                        <span className="text-[11px] font-bold font-mono-num text-[#1A241E] truncate">
                          {ord.orderNumber}
                        </span>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold shrink-0 whitespace-nowrap ${
                          ord.status === 'received'
                            ? 'bg-amber-600 text-white'
                            : isKitchenReady
                              ? 'bg-emerald-700 text-white'
                              : 'bg-sky-700 text-white'
                        }`}
                      >
                        {statusTag}
                      </span>
                    </div>

                    {/* Row 2: Customer Name */}
                    <div className="text-xs font-bold text-[#14532D] truncate">
                      {ord.customerName}
                    </div>

                    {/* Row 3: Fulfillment & Phone */}
                    <div className="text-[11px] font-mono-num text-[#1A241E] truncate">
                      {fulfillmentLabel} · {ord.customerPhone}
                    </div>

                    {/* Row 4: Order Timestamp */}
                    <div className="text-[10.5px] font-mono-num text-[#526056] truncate">
                      {lang === 'lo' ? 'ສັ່ງ' : 'Ordered'} {formatShortBookedStamp(ord.createdAtMs)}
                    </div>

                    {/* Row 5: Item Count + Amount */}
                    <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] border-t border-black/10">
                      <span className="font-semibold text-[#1A241E] font-mono-num">
                        {totalOnlineQty} {lang === 'lo' ? 'ລາຍການ' : 'items'}
                      </span>
                      <span className="font-bold font-mono-num text-[#14532D] truncate">
                        {displayAmount}
                      </span>
                    </div>
                  </div>

                  {/* Row 6: Action Buttons */}
                  {canManageOnline && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 pt-1 border-t border-black/10"
                    >
                      {ord.status === 'received' ? (
                        <button
                          type="button"
                          disabled={onlineActionBusyId === ord.id}
                          onClick={() => void runOnlineOrderStatusUpdate(ord, 'confirmed')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[10.5px] font-bold hover:bg-[#166534] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>{lang === 'lo' ? 'ຢືນຢັນ' : 'Confirm'}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={onlineActionBusyId === ord.id || isPaidOrVerified}
                            onClick={() => {
                              if (isPaidOrVerified) return;
                              void openLinkedPosBill(true);
                            }}
                            title={
                              lang === 'lo'
                                ? 'ເປີດບິນນີ້ໄປໜ້າຈ່າຍເງິນທາງຂວາ (ສົດ / ໂອນ / QR / ຈ່າຍປະສົມ)'
                                : 'Open bill in right-side POS payment panel'
                            }
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition-opacity ${
                              isPaidOrVerified
                                ? 'border border-emerald-400 bg-emerald-100 text-[#14532D] opacity-80 cursor-not-allowed'
                                : 'bg-[#14532D] text-white hover:bg-[#166534] cursor-pointer disabled:opacity-50'
                            }`}
                          >
                            <Wallet className="w-3 h-3 shrink-0" />
                            <span>
                              {isPaidOrVerified
                                ? lang === 'lo'
                                  ? '✓ ຈ່າຍແລ້ວ'
                                  : '✓ Paid'
                                : lang === 'lo'
                                  ? 'ຮັບເງິນ (ຈໍຂວາ)'
                                  : 'Pay (Bill Panel)'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={onlineActionBusyId === ord.id || ord.status === 'completed'}
                            onClick={() => {
                              if (ord.status === 'completed') return;
                              void runOnlineOrderStatusUpdate(ord, 'completed');
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition-opacity ${
                              ord.status === 'completed'
                                ? 'border border-emerald-400 bg-emerald-100 text-emerald-900 opacity-80 cursor-not-allowed'
                                : 'bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3 shrink-0" />
                            <span>
                              {ord.status === 'completed'
                                ? lang === 'lo'
                                  ? '✓ ມອບຮັບແລ້ວ'
                                  : '✓ Delivered'
                                : lang === 'lo'
                                  ? 'ມອບຮັບ'
                                  : 'Deliver'}
                            </span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={!isPaidOrVerified || !linkedPos}
                        title={
                          !isPaidOrVerified
                            ? lang === 'lo'
                              ? 'ກົດຮັບເງິນກ່ອນຈຶ່ງພິມໃບບິນໄດ້'
                              : 'Collect payment before printing receipt'
                            : lang === 'lo'
                              ? 'ພິມໃບບິນ'
                              : 'Print Bill'
                        }
                        onClick={() => {
                          if (!linkedPos) return;
                          setPrintModal({
                            kind: 'receipt',
                            title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${ord.orderNumber}`,
                            order: linkedPos,
                            completeReceiptLabel: lang === 'lo' ? 'ອອກບິນສຳເລັດ' : 'Finish Receipt',
                            onCompleteReceipt: async () => {
                              await issueOnlineOrderReceipt(ord);
                              resetPosToDefaultDineIn();
                            },
                          });
                        }}
                        className={`p-1.5 rounded-lg border ml-auto ${
                          !isPaidOrVerified
                            ? 'border-[#E5DFD3] bg-[#FAF7F2] text-[#526056]/60 cursor-not-allowed'
                            : 'border-[#14532D]/30 bg-white text-[#14532D] hover:bg-emerald-50 cursor-pointer'
                        }`}
                      >
                        {!isPaidOrVerified ? <Lock className="w-3 h-3" /> : <Printer className="w-3 h-3" />}
                      </button>

                      <button
                        type="button"
                        disabled={onlineActionBusyId === ord.id}
                        title={lang === 'lo' ? 'ຍົກເລີກອໍເດີ' : 'Cancel Order'}
                        onClick={async () => {
                          const ok = await confirm({
                            title: lang === 'lo' ? 'ຍົກເລີກອໍເດີອອນລາຍ' : 'Cancel Online Order',
                            message:
                              lang === 'lo'
                                ? `ຕ້ອງການຍົກເລີກອໍເດີ ${ord.orderNumber} (${ord.customerName}) ແທ້ບໍ່?`
                                : `Cancel online order ${ord.orderNumber} for ${ord.customerName}?`,
                            confirmLabel: lang === 'lo' ? 'ຍົກເລີກອໍເດີ' : 'Cancel Order',
                            danger: true,
                          });
                          if (ok) await runOnlineOrderStatusUpdate(ord, 'cancelled');
                        }}
                        className="p-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            };

            const renderReservationCard = (res: TableReservation) => {
              const hasPreOrder = (res.preOrderItems?.length || 0) > 0;
              const canManageTables = can('tables', 'edit') || can('pos', 'create');
              const isPending = res.status === 'pending';
              const isConfirmed = res.status === 'confirmed';

              const openReservationBillOnRight = async (autoPrint?: boolean) => {
                const existing =
                  (res.linkedOrderId
                    ? orders.find((o) => o.id === res.linkedOrderId && o.status !== 'cancelled')
                    : undefined) ||
                  orders.find((o) => o.reservationId === res.id && o.status !== 'cancelled');
                const ord = existing || (await prepareReservationOrder(res));
                if (!ord) return;
                handleOpenBill(ord);
                window.setTimeout(() => {
                  billPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
                if (autoPrint) {
                  setPrintModal({
                    kind: 'receipt',
                    title: `${lang === 'lo' ? 'ໃບບິນຈອງໂຕະ' : 'Reservation Bill'} · ${ord.orderNumber}`,
                    order: ord,
                  });
                }
              };

              return (
                <div
                  key={res.id}
                  onClick={() => void openReservationBillOnRight(false)}
                  className={`w-[225px] xl:w-[240px] shrink-0 border rounded-xl p-2 xl:p-2.5 flex flex-col justify-between gap-1.5 cursor-pointer transition-all hover:ring-2 hover:ring-[#5CA77B]/40 min-w-0 overflow-hidden ${
                    isPending
                      ? 'border-amber-300 bg-gradient-to-br from-white via-[#FFFDF5] to-[#FEF1CF]'
                      : 'border-indigo-300 bg-gradient-to-br from-white via-[#F6F7FF] to-[#E2E6FC]'
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    {/* Row 1: ONL + Table Code/Name + Status on one line */}
                    <div className="flex items-center justify-between gap-1 min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <span
                          className={`px-1 py-0.5 rounded text-[9px] font-bold text-white shrink-0 ${
                            isPending ? 'bg-amber-700' : 'bg-indigo-700'
                          }`}
                        >
                          ONL
                        </span>
                        <span className="text-[11px] font-bold text-[#1A241E] truncate">
                          {res.tableCode ? `${res.tableCode} · ` : ''}
                          {labelTableName(lang, res.tableName, res.tableNameLo)}
                        </span>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold shrink-0 whitespace-nowrap ${
                          isPending
                            ? 'bg-amber-600 text-white'
                            : isConfirmed
                              ? 'bg-indigo-700 text-white'
                              : 'bg-emerald-700 text-white'
                        }`}
                      >
                        {isPending
                          ? lang === 'lo'
                            ? 'ລໍຖ້າການຢືນຢັນ'
                            : 'Pending'
                          : isConfirmed
                            ? lang === 'lo'
                              ? 'ຢືນຢັນແລ້ວ'
                              : 'Confirmed'
                            : labelReservationStatus(lang, res.status)}
                      </span>
                    </div>

                    {/* Row 2: Guest Name */}
                    <div className="text-xs font-bold text-[#14532D] truncate">
                      {res.guestName}
                    </div>

                    {/* Row 3: Guest Count * Phone */}
                    <div className="text-[11px] font-mono-num text-[#1A241E] truncate">
                      {res.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'} * {res.guestPhone}
                    </div>

                    {/* Row 4: Booked Timestamp */}
                    <div className="text-[10.5px] font-mono-num text-[#526056] truncate">
                      {lang === 'lo' ? 'ຈອງ' : 'Booked'} {formatShortBookedStamp(res.createdAtMs)}
                    </div>

                    {/* Row 5: Arrival Timestamp */}
                    <div className="text-[10.5px] font-mono-num font-bold text-[#312E81] truncate">
                      {lang === 'lo' ? 'ເຂົ້າ' : 'Visit'} {formatShortDMY(res.date)} * {res.time}
                    </div>

                    {hasPreOrder && res.preOrderItems && (
                      <div className="pt-0.5 text-[10px] font-semibold text-[#14532D] flex items-center justify-between border-t border-black/10">
                        <span>
                          🍽️ {res.preOrderItems.reduce((s, it) => s + it.qty, 0)}{' '}
                          {lang === 'lo' ? 'ລາຍການ' : 'items'}
                        </span>
                        <span className="font-mono-num">
                          {formatMoney(res.preOrderTotal || 0, res.preOrderCurrency || settings.baseCurrency)}
                        </span>
                      </div>
                    )}
                  </div>

                  {canManageTables && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 pt-1 border-t border-black/10"
                    >
                      {isPending && (
                        <button
                          type="button"
                          onClick={async () => {
                            const linkedOrd = await updateTableReservationStatus(res, 'confirmed');
                            if (linkedOrd) handleOpenBill(linkedOrd);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#14532D] text-white text-[10.5px] font-bold hover:bg-[#166534] cursor-pointer whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3 h-3 shrink-0" />
                          <span>{lang === 'lo' ? 'ຢືນຢັນ' : 'Confirm'}</span>
                        </button>
                      )}

                      {isConfirmed && (
                        <button
                          type="button"
                          onClick={async () => {
                            const linkedOrd = await updateTableReservationStatus(res, 'seated');
                            if (linkedOrd) handleOpenBill(linkedOrd);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-700 text-white text-[10.5px] font-bold hover:bg-indigo-800 cursor-pointer whitespace-nowrap"
                        >
                          <Users className="w-3 h-3 shrink-0" />
                          <span>{lang === 'lo' ? 'ເຂົ້າໂຕະ' : 'Seat'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        title={lang === 'lo' ? 'ແກ້ໄຂຂໍ້ມູນການຈອງ' : 'Edit Reservation'}
                        onClick={() =>
                          setEditingReservation({
                            res,
                            guestName: res.guestName,
                            guestPhone: res.guestPhone,
                            date: res.date,
                            time: res.time,
                            guests: res.guests,
                            tableId: res.tableId,
                            note: res.note || '',
                            busy: false,
                          })
                        }
                        className="p-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] hover:border-[#14532D] hover:text-[#14532D] cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>

                      <button
                        type="button"
                        disabled={isPending}
                        title={
                          isPending
                            ? lang === 'lo'
                              ? 'ກົດຢືນຢັນກ່ອນຈຶ່ງພິມໃບບິນໄດ້'
                              : 'Confirm reservation before printing'
                            : lang === 'lo'
                              ? 'ພິມໃບບິນ'
                              : 'Print Bill'
                        }
                        onClick={() => void openReservationBillOnRight(true)}
                        className={`p-1.5 rounded-lg border ${
                          isPending
                            ? 'border-[#E5DFD3] bg-[#FAF7F2] text-[#526056]/60 cursor-not-allowed'
                            : 'border-[#14532D]/30 bg-white text-[#14532D] hover:bg-emerald-50 cursor-pointer'
                        }`}
                      >
                        {isPending ? <Lock className="w-3 h-3" /> : <Printer className="w-3 h-3" />}
                      </button>

                      <button
                        type="button"
                        title={lang === 'lo' ? 'ຍົກເລີກການຈອງ' : 'Cancel Reservation'}
                        onClick={async () => {
                          const ok = await confirm({
                            title: lang === 'lo' ? 'ຍົກເລີກການຈອງໂຕະ' : 'Cancel Reservation',
                            message:
                              lang === 'lo'
                                ? `ຕ້ອງການຍົກເລີກການຈອງ ${labelTableName(lang, res.tableName, res.tableNameLo)} (${res.guestName}) ແທ້ບໍ່?`
                                : `Cancel reservation for ${res.guestName} at ${res.tableName}?`,
                            confirmLabel: lang === 'lo' ? 'ຍົກເລີກການຈອງ' : 'Cancel Reservation',
                            danger: true,
                          });
                          if (ok) await updateTableReservationStatus(res, 'cancelled');
                        }}
                        className="p-1.5 rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50 cursor-pointer ml-auto"
                      >
                        <XCircle className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            };

            return (
              <WheelScrollStrip className="flex items-stretch gap-2 py-0.5">
                {visibleBillsStrip.map((o) => renderPosBillCard(o))}
                {creditExtraInAll.map((o) => renderPosBillCard(o))}
                {showOnlineItems && branchActiveOnlineOrders.map((ord) => renderOnlineMenuCard(ord))}
                {showOnlineItems && branchOnlineTableReservations.map((res) => renderReservationCard(res))}
              </WheelScrollStrip>
            );
          })()}
      </div>

      {/* Main Split Row: Search & Menu (Left) Aligned Level With Compact Bill Panel (Right) */}
      <div
        className={
          isBillVisible
            ? 'grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_355px] lg:grid-cols-[minmax(0,1fr)_385px] xl:grid-cols-[minmax(0,1fr)_410px] gap-2.5 xl:gap-3 items-start'
            : 'grid grid-cols-1 gap-2.5 xl:gap-3 items-start'
        }
      >
        <div className="min-w-0">
          {/* History Panel or Search & Categories + Menu Grid */}
          {posMode === 'history' ? (
            <div className="surface-card rounded-2xl p-2.5 xl:p-3 space-y-3">
            {/* Header & Search + Date Scope (Day / Month / Year / All) + Bill Type */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E5DFD3] pb-3">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#14532D]" />
                <h3 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ປະຫວັດບິນ & ສະຫຼຸບລາຍວັນ' : 'Bill History & Summary'}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 xl:gap-2">
                {/* Day / Month / Year / All Scope Switcher */}
                <div className="inline-flex items-center gap-1">
                  {(
                    [
                      { id: 'day', lo: 'ລາຍມື້', en: 'Day' },
                      { id: 'month', lo: 'ລາຍເດືອນ', en: 'Month' },
                      { id: 'year', lo: 'ລາຍປີ', en: 'Year' },
                      { id: 'all', lo: 'ທັງໝົດ', en: 'All' },
                    ] as const
                  ).map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setHistoryPeriodScope(sc.id)}
                      className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-all ${
                        historyPeriodScope === sc.id
                          ? 'bg-gradient-to-br from-[#F2FBF5] via-[#DCEFE3] to-[#C6E6D2] border-[#5CA77B] text-[#14532D] font-bold'
                          : 'bg-white border-[#E5DFD3] text-[#526056] hover:border-[#7BB894]'
                      }`}
                    >
                      {lang === 'lo' ? sc.lo : sc.en}
                    </button>
                  ))}
                </div>

                {historyPeriodScope === 'day' && (
                  <input
                    type="date"
                    value={historyDate}
                    onChange={(e) => setHistoryDate(e.target.value)}
                    aria-label={lang === 'lo' ? 'ເລືອກວັນທີ' : 'Select Date'}
                    className="h-8 xl:h-9 px-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
                  />
                )}
                {historyPeriodScope === 'month' && (
                  <input
                    type="month"
                    value={historyMonth}
                    onChange={(e) => setHistoryMonth(e.target.value)}
                    aria-label={lang === 'lo' ? 'ເລືອກເດືອນ' : 'Select Month'}
                    className="h-8 xl:h-9 px-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
                  />
                )}
                {historyPeriodScope === 'year' && (
                  <select
                    value={historyYear}
                    onChange={(e) => setHistoryYear(e.target.value)}
                    aria-label={lang === 'lo' ? 'ເລືອກປີ' : 'Select Year'}
                    className="h-8 xl:h-9 px-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold focus:outline-none focus:border-[#14532D]"
                  >
                    {historyYearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  value={historyBillType}
                  onChange={(e) =>
                    setHistoryBillType(
                      e.target.value as 'all' | 'dine_in' | 'takeaway' | 'delivery' | 'online' | 'reservation',
                    )
                  }
                  aria-label={lang === 'lo' ? 'ປະເພດບິນ' : 'Bill Type'}
                  className="h-8 xl:h-9 px-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] focus:outline-none focus:border-[#14532D]"
                >
                  <option value="all">{lang === 'lo' ? 'ປະເພດບິນ: ທັງໝົດ' : 'Type: All'}</option>
                  <option value="dine_in">{lang === 'lo' ? 'ກິນໃນຮ້ານ' : 'Dine-in'}</option>
                  <option value="takeaway">{lang === 'lo' ? 'ກັບບ້ານ' : 'Takeaway'}</option>
                  <option value="delivery">{lang === 'lo' ? 'ຈັດສົ່ງ' : 'Delivery'}</option>
                  <option value="online">{lang === 'lo' ? 'ສັ່ງອອນລາຍ' : 'Online Order'}</option>
                  <option value="reservation">{lang === 'lo' ? 'ບິນຈອງໂຕະ' : 'Table Reservation'}</option>
                </select>

                <div className="relative w-full sm:w-52">
                  <Search className="w-3.5 h-3.5 text-[#526056] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder={lang === 'lo' ? 'ຄົ້ນຫາເລກບິນ, ໂຕະ, ຊື່...' : 'Search bill #, table, guest...'}
                    className="w-full h-8 xl:h-9 pl-8 pr-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
                  />
                </div>
              </div>
            </div>

            {/* 5 Status Summary Cards (Paid, Open/Seated, Reservations, Credit, Cancelled) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {(
                [
                  {
                    key: 'paid',
                    lo: 'ບິນຮັບເງິນແລ້ວ',
                    en: 'Paid Bills',
                    grad: 'from-[#F3FBF6] via-[#E1F4E8] to-[#CEEBD9] border-emerald-300 text-[#14532D]',
                    activeRing: 'ring-2 ring-emerald-500/45 border-emerald-500',
                  },
                  {
                    key: 'open',
                    lo: 'ກຳລັງນັ່ງ / ເປີດ',
                    en: 'Seated / Open',
                    grad: 'from-[#FFFDF6] via-[#FEF3D4] to-[#FDE7B2] border-amber-300 text-amber-950',
                    activeRing: 'ring-2 ring-amber-500/45 border-amber-500',
                  },
                  {
                    key: 'reservation',
                    lo: 'ບິນສັ່ງຈອງ',
                    en: 'Reservations & Online',
                    grad: 'from-[#F6F8FF] via-[#E5ECFE] to-[#D1DEFC] border-indigo-300 text-indigo-950',
                    activeRing: 'ring-2 ring-indigo-500/45 border-indigo-500',
                  },
                  {
                    key: 'credit',
                    lo: 'ບິນຕິດໜີ້',
                    en: 'Credit Bills',
                    grad: 'from-[#FFF8F9] via-[#FDE6EA] to-[#FBD2D9] border-rose-300 text-rose-950',
                    activeRing: 'ring-2 ring-rose-500/45 border-rose-500',
                  },
                  {
                    key: 'cancelled',
                    lo: 'ບິນຍົກເລີກ',
                    en: 'Cancelled',
                    grad: 'from-[#F9F9F9] via-[#EFEFEF] to-[#E2E2E2] border-stone-300 text-stone-800',
                    activeRing: 'ring-2 ring-stone-500/45 border-stone-500',
                  },
                ] as const
              ).map((card) => {
                const selected = historyStatusFilter === card.key;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => setHistoryStatusFilter((prev) => (prev === card.key ? 'all' : card.key))}
                    className={`rounded-xl border bg-gradient-to-br p-2.5 text-left cursor-pointer transition-all min-w-0 ${card.grad} ${
                      selected ? card.activeRing : 'hover:brightness-98'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">{lang === 'lo' ? card.lo : card.en}</span>
                      <span className="px-1.5 py-0.5 rounded-full bg-white/75 text-[10px] font-bold tabular-nums shrink-0">
                        {historyAnalytics.counts[card.key]}
                      </span>
                    </div>
                    <div className="mt-1 text-xs xl:text-sm font-bold font-mono-num truncate">
                      {formatMoney(historyAnalytics.totals[card.key], settings.baseCurrency)}
                    </div>
                  </button>
                );
              })}
            </div>

            {historyStatusFilter !== 'all' && (
              <div className="flex items-center justify-between text-xs bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl px-3 py-1.5">
                <span className="font-semibold text-[#526056]">
                  {lang === 'lo' ? 'ກຳລັງສະແດງສະເພາະໝວດທີ່ເລືອກ' : 'Filtering by selected status bucket'}
                </span>
                <button
                  type="button"
                  onClick={() => setHistoryStatusFilter('all')}
                  className="font-bold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'lo' ? 'ສະແດງທຸກສະຖານະ' : 'Show All Statuses'}
                </button>
              </div>
            )}

            {historyAnalytics.visibleOrders.length === 0 &&
            (!historyAnalytics.showBookings ||
              (historyAnalytics.scopedReservations.length === 0 && historyAnalytics.scopedOnlineOrders.length === 0)) ? (
              <div className="py-10 text-center text-xs text-[#526056]">
                {lang === 'lo' ? 'ບໍ່ພົບລາຍການບິນໃນຊ່ວງເວລາ ຫຼື ເງື່ອນໄຂທີ່ເລືອກ.' : 'No bills found for the selected period or filter.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start max-h-[62vh] overflow-y-auto no-scrollbar pr-0.5">
                {historyAnalytics.visibleOrders.map((ord) => {
                  const activeLines = ord.items.filter((i) => !i.voided);
                  const isCreditOrd =
                    ord.status !== 'cancelled' &&
                    (ord.paymentStatus === 'credit' || (ord.status === 'completed' && Number(ord.dueAmount || 0) > 0.01));
                  const isOpenOrd = ord.status !== 'completed' && ord.status !== 'cancelled' && !isCreditOrd;
                  const cardTone =
                    ord.status === 'cancelled'
                      ? 'from-white via-[#F8F8F8] to-[#EFEFEF] border-stone-300'
                      : isCreditOrd
                        ? 'from-white via-[#FFF7F8] to-[#FDE6EA] border-rose-200'
                        : isOpenOrd
                          ? 'from-white via-[#FFFDF5] to-[#FEF2D1] border-amber-300'
                          : 'from-white via-[#F6FBF8] to-[#E6F4EB] border-emerald-200';
                  return (
                    <div
                      key={ord.id}
                      onClick={() => setPreviewDisplayOrder(ord)}
                      className={`bg-gradient-to-br border rounded-xl p-2.5 xl:p-3.5 space-y-2 min-w-0 overflow-hidden cursor-pointer transition-all hover:ring-2 hover:ring-[#5CA77B]/40 ${
                        previewDisplayOrder?.id === ord.id ? 'ring-2 ring-[#14532D]' : ''
                      } ${cardTone}`}
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] xl:text-xs font-bold text-[#1A241E] font-mono-num truncate">
                            {ord.orderNumber} ·{' '}
                            {ord.tableName ? labelTableName(lang, ord.tableName) : labelOrderType(lang, ord.orderType)}
                            {ord.source === 'online' ? ` · ${lang === 'lo' ? 'ອອນລາຍ' : 'Online'}` : ''}
                          </div>
                          <div className="text-[10px] xl:text-[11px] text-[#526056] font-mono-num truncate">
                            {formatDateTime(ord.createdAtMs, lang)}
                            {ord.customerName ? ` · ${ord.customerName}` : ''}
                            {ord.customerPhone ? ` (${ord.customerPhone})` : ''}
                          </div>
                        </div>
                        <div className="text-right shrink-0 min-w-0 max-w-[44%]">
                          <div className="text-xs xl:text-sm font-bold font-mono-num text-[#14532D] truncate">
                            {formatMoney(isCreditOrd ? ord.dueAmount : ord.netTotal, ord.currency)}
                          </div>
                          <span
                            className={`inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${
                              ord.status === 'cancelled'
                                ? 'bg-red-100 text-red-700'
                                : isCreditOrd
                                  ? 'bg-rose-100 text-rose-800'
                                  : ord.paymentStatus === 'paid' && ord.status === 'completed'
                                    ? 'bg-emerald-100 text-[#14532D]'
                                    : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {labelOrderStatus(lang, ord.status)} · {labelPaymentStatus(lang, ord.paymentStatus)}
                          </span>
                        </div>
                      </div>

                      <div className="bg-white/90 border border-[#E5DFD3] rounded-lg p-2 space-y-1 text-[11px] max-h-24 overflow-y-auto no-scrollbar">
                        {activeLines.map((it) => (
                          <div key={it.lineId} className="flex justify-between gap-2">
                            <span className="truncate">
                              <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                            </span>
                            <span className="font-mono-num shrink-0">
                              {formatMoney(
                                convertCurrency(
                                  it.qty * (it.unitPrice + it.modifierDelta),
                                  settings.baseCurrency,
                                  ord.currency,
                                  ord.exchangeRatesSnapshot,
                                ),
                                ord.currency,
                              )}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-[#526056] font-mono-num">
                          {activeLines.reduce((s, i) => s + i.qty, 0)} {lang === 'lo' ? 'ລາຍການ' : 'items'}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap justify-end" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setPreviewDisplayOrder(ord)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                              previewDisplayOrder?.id === ord.id
                                ? 'border-[#14532D] bg-[#14532D] text-white'
                                : 'border-[#C7DFCE] bg-[#F4F9F5] text-[#14532D] hover:bg-[#EAF7EE]'
                            }`}
                          >
                            <Monitor className="w-3 h-3" />
                            <span>{lang === 'lo' ? 'ໂຊຈໍ 2' : 'Screen 2'}</span>
                          </button>
                          {(isOpenOrd || isCreditOrd) && (
                            <button
                              type="button"
                              onClick={() => {
                                setPosMode(
                                  ord.tableId
                                    ? 'dine_in'
                                    : isCreditOrd
                                      ? 'credit'
                                      : ord.orderType === 'takeaway'
                                        ? 'takeaway'
                                        : ord.orderType === 'delivery'
                                          ? 'delivery'
                                          : 'all',
                                );
                                if (ord.tableId) setSelectedTableId(ord.tableId);
                                handleOpenBill(ord);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#5CA77B] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ເປີດບິນ' : 'Open Bill'}</span>
                            </button>
                          )}
                          {can('pos', 'edit') && ord.status === 'completed' && !isCreditOrd && (
                            <button
                              type="button"
                              onClick={async () => {
                                const reopened = await reopenOrderFromHistory(ord);
                                if (reopened) {
                                  setPosMode(
                                    reopened.tableId
                                      ? 'dine_in'
                                      : reopened.orderType === 'takeaway'
                                        ? 'takeaway'
                                        : reopened.orderType === 'delivery'
                                          ? 'delivery'
                                          : 'all',
                                  );
                                  setSelectedTableId(reopened.tableId || '');
                                  handleOpenBill(reopened);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-400 bg-amber-50 text-amber-950 text-[11px] font-bold hover:bg-amber-100 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ແກ້ໄຂບິນ' : 'Edit Bill'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                kind: 'receipt',
                                title: `${lang === 'lo' ? 'ໃບບິນຄືນ' : 'Reprint Receipt'} · ${ord.orderNumber}`,
                                order: ord,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>{lang === 'lo' ? 'ພິມບິນຄືນ' : 'Print Receipt'}</span>
                          </button>
                          {canPosApprove && ord.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => setVoidReasonModal({ order: ord, reason: '' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-300 bg-red-50 text-red-800 text-[11px] font-bold hover:bg-red-100 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ຍົກເລີກບິນ (Void)' : 'Void'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {historyAnalytics.showBookings &&
                  historyAnalytics.scopedReservations.map((res) => (
                    <div
                      key={`hist-res-${res.id}`}
                      className="bg-gradient-to-br from-white via-[#F6F8FF] to-[#E4ECFD] border border-indigo-200 rounded-xl p-2.5 xl:p-3.5 space-y-2 min-w-0 overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] xl:text-xs font-bold text-indigo-950 font-mono-num truncate">
                            {res.reservationNumber} · {res.tableCode ? `${res.tableCode} ` : ''}
                            {labelTableName(lang, res.tableName, res.tableNameLo)}
                          </div>
                          <div className="text-[10px] xl:text-[11px] text-[#526056] font-mono-num truncate">
                            {lang === 'lo' ? 'ເຂົ້າ' : 'Visit'} {res.date} {res.time} · {res.guests}{' '}
                            {lang === 'lo' ? 'ຄົນ' : 'pax'} · {res.guestName} ({res.guestPhone})
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs xl:text-sm font-bold font-mono-num text-[#14532D]">
                            {formatMoney(res.preOrderTotal || 0, res.preOrderCurrency || settings.baseCurrency)}
                          </div>
                          <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900">
                            {lang === 'lo' ? 'ຈອງໂຕະ' : 'Reservation'} · {labelReservationStatus(lang, res.status)}
                          </span>
                        </div>
                      </div>
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => setPosMode('online')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-indigo-300 bg-white text-indigo-900 text-[11px] font-bold hover:bg-indigo-50 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{lang === 'lo' ? 'ເບິ່ງໃນອອນລາຍ' : 'View in Online'}</span>
                        </button>
                      </div>
                    </div>
                  ))}

                {historyAnalytics.showBookings &&
                  historyAnalytics.scopedOnlineOrders.map((oo) => (
                    <div
                      key={`hist-oo-${oo.id}`}
                      className="bg-gradient-to-br from-white via-[#F4FAFF] to-[#E2F0FE] border border-sky-200 rounded-xl p-2.5 xl:p-3.5 space-y-2 min-w-0 overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] xl:text-xs font-bold text-[#1A241E] font-mono-num truncate">
                            {oo.orderNumber} · {labelOrderType(lang, oo.orderType === 'pickup' ? 'takeaway' : 'delivery')}
                          </div>
                          <div className="text-[10px] xl:text-[11px] text-[#526056] font-mono-num truncate">
                            {formatDateTime(oo.createdAtMs, lang)} · {oo.customerName} ({oo.customerPhone})
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs xl:text-sm font-bold font-mono-num text-[#14532D]">
                            {formatMoney(oo.netTotal, oo.currency)}
                          </div>
                          <span className="inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-100 text-sky-900">
                            {lang === 'lo' ? 'ສັ່ງອອນລາຍ' : 'Online'} · {labelOnlineOrderStatus(lang, oo.status)}
                          </span>
                        </div>
                      </div>
                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => setPosMode('online')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-sky-300 bg-white text-sky-900 text-[11px] font-bold hover:bg-sky-50 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>{lang === 'lo' ? 'ເບິ່ງໃນອອນລາຍ' : 'View in Online'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        ) : (
        <div className="surface-card rounded-2xl p-2.5 xl:p-3 space-y-2 xl:space-y-2.5 overflow-hidden">
          <div className="relative">
            <Search className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-[#526056] absolute left-2.5 xl:left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'lo' ? 'ຄົ້ນຫາເມນູ...' : 'Search menu...'}
              className="w-full h-8 xl:h-10 pl-8 xl:pl-9 pr-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs xl:text-sm focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <WheelScrollStrip className="flex items-center gap-1 xl:gap-1.5 pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCat('all')}
              className={`px-2.5 py-1 xl:px-3 xl:py-1.5 rounded-lg text-[11px] xl:text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer ${
                selectedCat === 'all' ? 'btn-primary-grad text-white' : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
              }`}
            >
              {lang === 'lo' ? 'ທັງໝົດ' : 'All'}
            </button>
            {categories
              .filter((c) => c.isActive)
              .map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCat(cat.id)}
                  className={`px-2.5 py-1 xl:px-3 xl:py-1.5 rounded-lg text-[11px] xl:text-xs font-semibold shrink-0 whitespace-nowrap cursor-pointer ${
                    selectedCat === cat.id
                      ? 'btn-primary-grad text-white'
                      : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
                  }`}
                >
                  {lang === 'lo' ? cat.nameLo : cat.name}
                </button>
              ))}
          </WheelScrollStrip>

          {/* Product Grid (6 columns across all viewports for fast, dense edge-to-edge menu selection) */}
          <div className="grid grid-cols-6 gap-1.5 xl:gap-2 pt-0.5">
            {filteredProducts.map((p) => {
              const price = convertCurrency(
                getProductPrice(p),
                settings.baseCurrency,
                orderCurrency,
                settings.exchangeRates,
              );
              const orderedQty = orderedQtyByProductId.get(p.id) || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openProductPicker(p)}
                  className={`relative group surface-soft border rounded-lg xl:rounded-xl overflow-hidden text-left transition-all cursor-pointer flex flex-col hover:shadow-sm min-w-0 ${
                    orderedQty > 0
                      ? 'border-[#14532D] ring-1 ring-[#14532D]/30'
                      : 'border-[#E5DFD3] hover:border-[#14532D]'
                  }`}
                >
                  {orderedQty > 0 && (
                    <span className="absolute top-1 right-1 z-10 min-w-[16px] h-4 px-1 rounded bg-[#14532D] text-white text-[9px] xl:text-[10px] font-mono-num font-bold inline-flex items-center justify-center shadow-sm">
                      {orderedQty}
                    </span>
                  )}
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className={`w-full object-cover ${
                        isBillVisible ? 'h-14 xl:h-20' : 'aspect-[4/3] max-h-24 xl:max-h-28'
                      }`}
                    />
                  ) : (
                    <div
                      className={`w-full bg-[#F3EDE2] flex items-center justify-center text-[#14532D]/35 ${
                        isBillVisible ? 'h-14 xl:h-20' : 'aspect-[4/3] max-h-24 xl:max-h-28'
                      }`}
                    >
                      {p.station === 'bar' ? (
                        <Coffee className="w-5 h-5 xl:w-6 xl:h-6" />
                      ) : (
                        <Utensils className="w-5 h-5 xl:w-6 xl:h-6" />
                      )}
                    </div>
                  )}
                  <div className="p-1.5 xl:p-2 flex-1 flex flex-col justify-between gap-0.5 min-w-0 w-full">
                    <div className="text-[10px] xl:text-xs font-bold text-[#1A241E] truncate leading-tight">
                      {lang === 'lo' ? p.nameLo : p.name}
                    </div>
                    <div className="text-[9.5px] xl:text-xs font-bold font-mono-num text-[#14532D] truncate">
                      {formatMoney(price, orderCurrency)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        )}
        </div>

        {/* Right 5 Cols (Inline Sticky Bill Panel aligned flush with Menu Search Bar) */}
        {isBillVisible && (() => {
          const isCheckedOutCreditBill = Boolean(
            activeOrder && (activeOrder.paymentStatus === 'credit' || activeOrder.status === 'completed'),
          );
          const hasBillTable = !isCheckedOutCreditBill && Boolean(activeOrder?.tableId || (posMode === 'dine_in' && selectedTableId));
          const billTable = hasBillTable
            ? branchTables.find((t) => t.id === (activeOrder?.tableId || selectedTableId))
            : undefined;
          const currentGuests = activeOrder?.guestCount || billTable?.actualGuests || draftGuestCount || 1;
          const entryMs =
            billTable?.occupiedAtMs || (billTable?.status !== 'reserved' ? activeOrder?.createdAtMs : undefined);
          const isReservedTable = billTable?.status === 'reserved';

          return (
          <div className="min-w-0 w-full">
          <div
            ref={billPanelRef}
            className="surface-card rounded-2xl p-2.5 xl:p-3 md:sticky md:top-14 xl:top-16 scroll-mt-20 space-y-2 xl:space-y-2.5 overflow-hidden"
          >
          <div className="flex items-start justify-between gap-1.5 xl:gap-2 border-b border-[#E5DFD3] pb-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="text-xs xl:text-sm font-bold text-[#1A241E] truncate">
                {activeOrder
                  ? activeOrder.tableName
                    ? labelTableName(lang, activeOrder.tableName)
                    : labelOrderType(lang, activeOrder.orderType)
                  : billTable
                    ? labelTableName(lang, billTable.name, billTable.nameLo)
                    : lang === 'lo'
                      ? 'ບິນປັດຈຸບັນ (ໃໝ່)'
                      : 'Current Ticket'}
              </div>
              <div className="text-xs text-[#526056] font-mono-num mt-0.5 flex items-center gap-1">
                {isCheckedOutCreditBill && activeOrder ? (
                  <span className="text-rose-700 font-semibold truncate">
                    {lang === 'lo'
                      ? `ຮັບຊຳລະໜີ້ຄືນ · ${activeOrder.orderNumber} · ${formatTimeHM(activeOrder.createdAtMs)}`
                      : `Credit Repayment · ${activeOrder.orderNumber} · ${formatTimeHM(activeOrder.createdAtMs)}`}
                  </span>
                ) : hasBillTable ? (
                  isReservedTable ? (
                    <>
                      <Calendar className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                      <span className="font-semibold text-indigo-900">
                        {lang === 'lo'
                          ? `ຈອງລ່ວງໜ້າ: ${formatDateDMY(activeOrder?.reservationDate || billTable?.reservation?.date)} ${
                              activeOrder?.reservationTime || billTable?.reservation?.time || ''
                            }`
                          : `Reserved: ${formatDateDMY(activeOrder?.reservationDate || billTable?.reservation?.date)} ${
                              activeOrder?.reservationTime || billTable?.reservation?.time || ''
                            }`}
                      </span>
                    </>
                  ) : (
                    <>
                      <Clock className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                      <span>
                        {lang === 'lo' ? 'ເຂົ້າໂຕະ:' : 'Seated:'}{' '}
                        <strong className="text-[#1A241E]">{formatTimeHM(entryMs)}</strong>
                        {entryMs ? ` (${formatElapsedDuration(entryMs, nowMs, lang)})` : ''}
                      </span>
                    </>
                  )
                ) : activeOrder ? (
                  <span>
                    {activeOrder.orderNumber} · {formatTimeHM(activeOrder.createdAtMs)}
                  </span>
                ) : (
                  <span>{lang === 'lo' ? 'ກົດເລືອກເມນູເພື່ອເລີ່ມອໍເດີ' : 'Select menu items to begin'}</span>
                )}
              </div>
            </div>

              <div className="flex items-center gap-1 xl:gap-1.5 shrink-0">
                {activeOrder && canPosCreate && !isCheckedOutCreditBill && (
                  <button
                    type="button"
                    onClick={async () => {
                      const nextHeld = !activeOrder.isHeld;
                      await holdPosOrder(activeOrder, nextHeld);
                      if (nextHeld) setIsBillVisible(false);
                    }}
                    title={lang === 'lo' ? 'ພັກບິນຊົ່ວຄາວ ເພື່ອຄ່ອຍກັບມາຊຳລະພາຍຫຼັງ' : 'Put bill on hold or resume'}
                    className={`inline-flex items-center gap-1 px-2 py-1 xl:px-2.5 xl:py-1.5 rounded-lg border text-[11px] xl:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                      activeOrder.isHeld
                        ? 'border-sky-400 bg-sky-100 text-sky-950 hover:bg-sky-200'
                        : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    {activeOrder.isHeld ? <PlayCircle className="w-3.5 h-3.5" /> : <PauseCircle className="w-3.5 h-3.5" />}
                    <span>
                      {activeOrder.isHeld
                        ? lang === 'lo'
                          ? 'ເອີ້ນຄືນ'
                          : 'Resume'
                        : lang === 'lo'
                          ? 'ພັກອໍເດີ'
                          : 'Hold'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsBillVisible(false)}
                  title={lang === 'lo' ? 'ຊ້ອນໜ້າຕ່າງບິນໄວ້ກ່ອນ' : 'Hide bill panel'}
                  className="inline-flex items-center gap-1 px-2 py-1 xl:px-2.5 xl:py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] xl:text-xs font-semibold text-[#526056] hover:text-[#1A241E] hover:border-[#14532D] cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ຊ້ອນບິນ' : 'Hide Bill'}</span>
                </button>
              </div>
            </div>

          {/* Order Actions Bar: Even 4-column row fitting edge-to-edge */}
          {activeOrder && canPosEdit && !isCheckedOutCreditBill && (
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => setShowMoveModal(true)}
                className="w-full inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-[#E5DFD3] text-[10.5px] xl:text-[11px] font-medium hover:bg-[#FAF7F2] cursor-pointer whitespace-nowrap min-w-0"
              >
                <ArrowRightLeft className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'lo' ? 'ຍ້າຍໂຕະ' : 'Move'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSplitLineIds([]);
                  setSplitPayerTableId('');
                  setShowSplitModal(true);
                }}
                className="w-full inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-[#E5DFD3] text-[10.5px] xl:text-[11px] font-medium hover:bg-[#FAF7F2] cursor-pointer whitespace-nowrap min-w-0"
              >
                <Split className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'lo' ? 'ແຍກບິນ' : 'Split'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMergeModal(true)}
                className="w-full inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-[#E5DFD3] text-[10.5px] xl:text-[11px] font-medium hover:bg-[#FAF7F2] cursor-pointer whitespace-nowrap min-w-0"
              >
                <GitMerge className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'lo' ? 'ລວມບິນ' : 'Merge'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSponsorModal(true)}
                className="w-full inline-flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] text-[10.5px] xl:text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer whitespace-nowrap min-w-0"
              >
                <HandCoins className="w-3 h-3 shrink-0" />
                <span className="truncate">{lang === 'lo' ? 'ຈ່າຍໃຫ້ໂຕະອື່ນ' : 'Sponsor'}</span>
              </button>
            </div>
          )}

          {/* Guest Count Row (Above Customer Name / Below Action Buttons) */}
          {hasBillTable && (
            <div className="h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#526056] min-w-0">
                <Users className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                <span className="truncate">
                  {lang === 'lo'
                    ? isReservedTable
                      ? 'ຈຳນວນຜູ້ຈອງ / ຜູ້ນັ່ງຮ່ວມ'
                      : 'ຈຳນວນລູກຄ້າ / ຜູ້ນັ່ງຮ່ວມ'
                    : isReservedTable
                      ? 'Reserved Party Size'
                      : 'Guests at Table'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleAdjustBillGuestCount(Math.max(1, currentGuests - 1))}
                  className="w-5 h-5 rounded border border-[#E5DFD3] bg-white flex items-center justify-center text-[#526056] hover:text-[#1A241E] cursor-pointer"
                >
                  <Minus className="w-2.5 h-2.5" />
                </button>
                <span className="px-1.5 text-xs font-mono-num font-bold text-[#1A241E] whitespace-nowrap">
                  {currentGuests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleAdjustBillGuestCount(currentGuests + 1)}
                  className="w-5 h-5 rounded border border-[#E5DFD3] bg-white flex items-center justify-center text-[#526056] hover:text-[#1A241E] cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5" />
                </button>
              </div>
            </div>
          )}

          {/* Clean 2-Column Guest Strip: Name | Phone */}
          <div className="grid grid-cols-2 gap-2">
            <div ref={customerNameBoxRef} className="relative">
              <User className="w-3.5 h-3.5 text-[#526056] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={draftCustomerName}
                onFocus={() => setCustomerDropdownOpen(true)}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setDraftCustomerName(nextName);
                  if (draftCustomerId && attachedMember && attachedMember.name !== nextName.trim()) {
                    setDraftCustomerId('');
                  }
                  setCustomerDropdownOpen(true);
                  setShowInlineRegPhone(false);
                }}
                onBlur={() => void saveOrderCustomerContact(draftCustomerName, draftCustomerPhone)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setCustomerDropdownOpen(false);
                    setShowInlineRegPhone(false);
                  }
                }}
                placeholder={lang === 'lo' ? 'ຊື່ລູກຄ້າ / ຄົ້ນຫາສະມາຊິກ' : 'Guest / Search Member'}
                className="w-full h-8 pl-8 pr-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
              />

              {customerDropdownOpen && (
                <div className="absolute left-0 top-full mt-1 w-full min-w-[240px] bg-white border border-[#E5DFD3] rounded-xl shadow-xl z-50 overflow-hidden">
                  <div className="px-2.5 py-1.5 bg-[#FAF7F2] border-b border-[#E5DFD3] flex items-center justify-between text-[10px] font-bold text-[#526056]">
                    <span>
                      {inlineMatchedMembers.length > 0
                        ? lang === 'lo'
                          ? `ສະມາຊິກທີ່ພົບ (${inlineMatchedMembers.length})`
                          : `Matching Members (${inlineMatchedMembers.length})`
                        : lang === 'lo'
                          ? 'ບໍ່ພົບສະມາຊິກເກົ່າ'
                          : 'No existing member'}
                    </span>
                    {draftCustomerName.trim() && inlineMatchedMembers.length > 0 && (
                      <span className="text-[#14532D]">
                        {lang === 'lo' ? 'ກົດເລືອກໄດ້ເລີຍ' : 'Click to fill'}
                      </span>
                    )}
                  </div>

                  {inlineMatchedMembers.length > 0 && (
                    <div className="max-h-44 overflow-y-auto divide-y divide-[#E5DFD3]">
                      {inlineMatchedMembers.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => void attachMemberToOrder(m)}
                          className="w-full px-2.5 py-2 text-left hover:bg-emerald-50/70 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <Crown className="w-3 h-3 text-amber-600 shrink-0" />
                              <span className="text-xs font-bold text-[#1A241E] truncate">{m.name}</span>
                            </div>
                            <div className="text-[10px] text-[#526056] font-mono-num truncate">
                              {m.phone}
                              {m.memberCode ? ` · ${m.memberCode}` : ''}
                            </div>
                          </div>
                          <span className="text-[10px] font-mono-num font-bold text-amber-700 shrink-0">
                            ★ {m.points.toLocaleString()}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {draftCustomerName.trim().length > 0 &&
                    (!attachedMember || attachedMember.name.trim().toLowerCase() !== draftCustomerName.trim().toLowerCase()) && (
                      <div className="p-2 bg-emerald-50/60 border-t border-[#E5DFD3]">
                        {!showInlineRegPhone ? (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              if (draftCustomerPhone.trim().length >= 4) {
                                void handleQuickRegisterMember();
                              } else {
                                setInlineRegPhone(draftCustomerPhone);
                                setShowInlineRegPhone(true);
                              }
                            }}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {lang === 'lo'
                                ? `ສະໝັກ "${draftCustomerName.trim()}" ເປັນສະມາຊິກໃໝ່`
                                : `Register "${draftCustomerName.trim()}" as Member`}
                            </span>
                          </button>
                        ) : (
                          <div
                            className="space-y-1.5"
                            onMouseDown={(e) => e.stopPropagation()}
                          >
                            <div className="text-[10px] font-semibold text-[#14532D]">
                              {lang === 'lo' ? 'ປ້ອນເບີໂທເພື່ອສະໝັກສະມາຊິກ:' : 'Enter phone to register:'}
                            </div>
                            <div className="flex items-center gap-1">
                              <input
                                type="tel"
                                autoFocus
                                value={inlineRegPhone}
                                onChange={(e) => setInlineRegPhone(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    void handleQuickRegisterMember(inlineRegPhone);
                                  }
                                }}
                                placeholder={lang === 'lo' ? 'ເຊັ່ນ 020 5555 1234' : 'Phone number'}
                                className="flex-1 min-w-0 h-7 px-2 rounded border border-emerald-300 bg-white text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
                              />
                              <button
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => void handleQuickRegisterMember(inlineRegPhone)}
                                className="h-7 px-2.5 rounded bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer shrink-0"
                              >
                                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                </div>
              )}
            </div>
            <div className="relative">
              <Phone className="w-3.5 h-3.5 text-[#526056] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                value={draftCustomerPhone}
                onChange={(e) => setDraftCustomerPhone(e.target.value)}
                onBlur={() => void saveOrderCustomerContact(draftCustomerName, draftCustomerPhone)}
                placeholder={lang === 'lo' ? 'ເບີໂທ' : 'Phone'}
                className="w-full h-8 pl-8 pr-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num focus:outline-none focus:border-[#14532D]"
              />
            </div>
          </div>

          {/* Member Loyalty Strip: Attach Member, Quick Register & Points Redemption */}
          <div className="surface-mint rounded-xl p-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              {attachedMember ? (
                <div className="flex items-center gap-1.5 min-w-0">
                  <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="font-bold text-[#14532D] truncate">
                    {attachedMember.name}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-white/80 border border-emerald-200 text-[10px] font-bold text-[#14532D] shrink-0">
                    {labelMemberTier(lang, normalizeMemberTier(attachedMember.tier))}
                  </span>
                  <span className="font-mono-num font-bold text-amber-800 text-[11px] shrink-0">
                    ★ {attachedMember.points.toLocaleString()} {lang === 'lo' ? 'ຄະແນນ' : 'pts'}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-[#526056]">
                  <Award className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                  <span className="font-medium">
                    {lang === 'lo' ? 'ສະມາຊິກ / ສະສົມຄະແນນ' : 'Member Loyalty'}
                  </span>
                </div>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setMemberSearch('');
                    setShowMemberModal(true);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-emerald-300 text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                >
                  <UserCheck className="w-3 h-3" />
                  <span>{attachedMember ? (lang === 'lo' ? 'ປ່ຽນ' : 'Change') : (lang === 'lo' ? 'ເລືອກສະມາຊິກ' : 'Select Member')}</span>
                </button>
                {!attachedMember && (draftCustomerName.trim() || draftCustomerPhone.trim()) && (
                  <button
                    type="button"
                    onClick={() => void handleQuickRegisterMember()}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer"
                  >
                    <UserPlus className="w-3 h-3" />
                    <span>{lang === 'lo' ? 'ສະໝັກດ່ວນ' : 'Register'}</span>
                  </button>
                )}
                {attachedMember && (
                  <button
                    type="button"
                    onClick={() => void detachMemberFromOrder()}
                    title={lang === 'lo' ? 'ຖອດສະມາຊິກອອກ' : 'Detach member'}
                    className="px-1.5 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[#526056] hover:text-red-600 text-[10px] font-semibold cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {attachedMember && attachedMember.points > 0 && activeOrder && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
                <span className="text-[11px] text-[#14532D]">
                  {lang === 'lo' ? 'ແລກຄະແນນເປັນສ່ວນຫຼຸດ:' : 'Redeem points:'}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={attachedMember.points}
                    value={redeemPointsInput}
                    onChange={(e) => setRedeemPointsInput(e.target.value)}
                    placeholder={String(Math.min(attachedMember.points, 10))}
                    className="w-20 h-7 px-2 rounded-lg border border-emerald-300 bg-white text-right font-mono-num text-[11px] focus:outline-none focus:border-[#14532D]"
                  />
                  <button
                    type="button"
                    disabled={!redeemPointsInput || Number(redeemPointsInput) <= 0}
                    onClick={() => void handleRedeemMemberPoints()}
                    className="h-7 px-2.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] disabled:opacity-40 cursor-pointer"
                  >
                    {lang === 'lo' ? 'ແລກສ່ວນຫຼຸດ' : 'Redeem'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Unsent Warning & KDS Prep Status */}
          {activeOrder && unsentCount > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-xs text-amber-950 flex items-center justify-between gap-2">
              <span className="font-bold">
                ⚠️ {lang === 'lo'
                  ? `ຍັງບໍ່ໄດ້ກົດ "ສົ່ງຄົວ/ບາ" (${unsentCount} ລາຍການ)`
                  : `${unsentCount} unsent item(s) — press Send KDS!`}
              </span>
              <button
                type="button"
                onClick={() => void sendOrderItemsToKitchen(activeOrder)}
                className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700 cursor-pointer shrink-0"
              >
                {lang === 'lo' ? 'ສົ່ງຄົວດຽວນີ້' : 'Send Now'}
              </button>
            </div>
          )}

          {activeOrder && activeOrderTickets.length > 0 && (
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-2.5 space-y-1.5 text-[11px]">
              <div className="font-bold text-[#526056]">
                {lang === 'lo' ? 'ສະຖານະຄົວ / ບາກາເຟ:' : 'Kitchen / Bar Status:'}
              </div>
              {activeOrderTickets.map((t) => {
                const timing = getTicketTimingInfo(t, products, nowMs);
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded ${
                      t.status === 'ready'
                        ? 'bg-emerald-50 text-[#15803D]'
                        : timing.isOverdue
                          ? 'bg-red-50 text-red-800 font-bold'
                          : timing.isWithinOneHourAlert
                            ? 'bg-amber-100 text-amber-950 font-bold'
                            : timing.isWaitingFutureWindow
                              ? 'bg-indigo-50 text-indigo-900'
                              : 'bg-amber-50 text-amber-900'
                    }`}
                  >
                    <span>
                      {labelStation(lang, t.station)} ({t.ticketNumber})
                    </span>
                    <span className="font-mono-num">
                      {t.status === 'ready'
                        ? lang === 'lo'
                          ? '✓ ສຳເລັດ / ພ້ອມເສີບ'
                          : '✓ Ready'
                        : timing.isWaitingFutureWindow
                          ? lang === 'lo'
                            ? `⏳ ຈອງລ່ວງໜ້າ ${formatDateDMY(t.reservationDate)} ${t.reservationTime || ''}`
                            : `⏳ Scheduled ${formatDateDMY(t.reservationDate)} ${t.reservationTime || ''}`
                          : timing.isWithinOneHourAlert
                            ? lang === 'lo'
                              ? `🔔 ໃກ້ຮອດເວລາຈອງ (${
                                  timing.minsUntilArrival <= 0 ? 'ເຖິງເວລາແລ້ວ' : `ອີກ ${timing.minsUntilArrival}ນທ`
                                }) — ຄວນເລີ່ມປຸງ`
                              : `🔔 Prep Window (${
                                  timing.minsUntilArrival <= 0 ? 'Now' : `in ${timing.minsUntilArrival}m`
                                })`
                            : timing.isOverdue
                              ? lang === 'lo'
                                ? `⏰ ກາຍເວລາ ${timing.minsAgo}/${timing.expectedMins}ນາທີ (ລໍຄົວກົດສົ່ງອອກ)`
                                : `⏰ Overdue ${timing.minsAgo}/${timing.expectedMins}m`
                              : lang === 'lo'
                                ? `${t.status === 'pending' ? 'ລໍຖ້າ' : 'ກຳລັງປຸງ'} (${timing.minsAgo}/${timing.expectedMins}ນາທີ)`
                                : `${t.status} (${timing.minsAgo}/${timing.expectedMins}m)`}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Sponsorship / Free Meal / Covering Other Tables Banners */}
          {activeOrder?.paidByTableName && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="font-bold text-[#14532D]">
                  {lang === 'lo'
                    ? `🎁 ກິນຟຣີ · ມີໂຕະອື່ນຈ່າຍໃຫ້: ${labelTableName(lang, activeOrder.paidByTableName)}`
                    : `🎁 Free Meal · Paid by: ${labelTableName(lang, activeOrder.paidByTableName)}`}
                </div>
                {activeOrder.sponsoredNote && (
                  <div className="text-[11px] text-[#526056] mt-0.5">{activeOrder.sponsoredNote}</div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void assignOrderSponsor(activeOrder, null)}
                className="px-2 py-1 rounded border border-emerald-300 bg-white text-[11px] font-semibold text-red-700 hover:bg-red-50 cursor-pointer shrink-0"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Clear'}
              </button>
            </div>
          )}

          {sponsoredByActiveOrder.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs space-y-1">
              <div className="font-bold text-amber-900">
                {lang === 'lo'
                  ? `🤝 ກຳລັງຮັບຈ່າຍບິນໃຫ້ ${sponsoredByActiveOrder.length} ໂຕະ:`
                  : `🤝 Covering ${sponsoredByActiveOrder.length} sponsored bill(s):`}
              </div>
              {sponsoredByActiveOrder.map((sp) => (
                <div key={sp.id} className="flex items-center justify-between text-[11px] text-amber-950 font-mono-num">
                  <span>
                    {sp.tableName ? labelTableName(lang, sp.tableName) : sp.orderNumber} ({sp.orderNumber})
                  </span>
                  <span className="font-bold">{formatMoney(sp.dueAmount, sp.currency)}</span>
                </div>
              ))}
            </div>
          )}

          {/* Line Items (hugs exact item count and expands smoothly as items increase) */}
          <div className="max-h-[40vh] md:max-h-[300px] overflow-y-auto no-scrollbar divide-y divide-[#E5DFD3]">
            {!activeOrder || activeOrder.items.length === 0 ? (
              <div className="py-4 text-center text-xs text-[#526056]">
                {lang === 'lo' ? 'ຍັງບໍ່ມີລາຍການອາຫານໃນບິນ' : 'No items in current ticket'}
              </div>
            ) : (
              activeOrder.items.map((item) => {
                const lineTotal = convertCurrency(
                  item.qty * (item.unitPrice + item.modifierDelta),
                  settings.baseCurrency,
                  activeOrder.currency,
                  activeOrder.exchangeRatesSnapshot,
                );
                const lineServingGroups = !item.voided ? getServingGroupsForLine(item) : [];
                return (
                  <div key={item.lineId} className={`py-1.5 xl:py-2 flex items-start justify-between gap-2 ${item.voided ? 'opacity-45 line-through' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="text-xs font-bold text-[#1A241E] min-w-0">
                          {lineServingGroups.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setServingEditLine(item)}
                              title={lang === 'lo' ? 'ກົດເພື່ອແກ້ໄຂຕົວເລືອກເພີ່ມ' : 'Click to edit item options'}
                              className="text-left hover:text-[#14532D] hover:underline cursor-pointer"
                            >
                              {lang === 'lo' ? item.nameLo : item.name}
                            </button>
                          ) : (
                            <span>{lang === 'lo' ? item.nameLo : item.name}</span>
                          )}
                          {item.isAddOn && !item.voided && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                              {lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'Add-on'}
                            </span>
                          )}
                          {item.sentToKitchen && !item.voided && (
                            <span className="ml-1.5 text-[10px] font-semibold text-[#15803D]">· KDS</span>
                          )}
                        </div>
                        {!item.voided && (
                          <button
                            type="button"
                            onClick={() => {
                              setGiftingLine(item);
                              setGiftTableIds(item.giftedToTableIds || []);
                            }}
                            className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-amber-300 bg-amber-50 text-[10px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                          >
                            <Gift className="w-2.5 h-2.5" />
                            <span>{lang === 'lo' ? 'ມອບໃຫ້ໂຕະ' : 'Gift Table'}</span>
                          </button>
                        )}
                      </div>
                      {item.modifiers.length > 0 && (
                        <div className="text-[11px] text-[#526056]">
                          {item.modifiers.map((m) => m.optionName).join(', ')}
                        </div>
                      )}
                      {item.giftedToTableNames && item.giftedToTableNames.length > 0 && (
                        <div className="text-[11px] font-semibold text-amber-800 mt-0.5">
                          🎁 {lang === 'lo' ? 'ມອບໃຫ້:' : 'Gifted to:'} {item.giftedToTableNames.join(', ')}
                        </div>
                      )}
                      {item.note && <div className="text-[11px] text-amber-700">* {item.note}</div>}
                    </div>

                    {!item.voided && (
                      <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
                        <div className="flex items-center border border-[#E5DFD3] rounded-lg bg-[#FAF7F2]">
                          <button
                            type="button"
                            disabled={!canPosCreate}
                            onClick={() => void updateLineQty(item.lineId, -1)}
                            className="p-1 xl:p-1.5 text-[#526056] hover:text-[#1A241E] disabled:opacity-35 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-1.5 xl:px-2 text-[11px] xl:text-xs font-mono-num font-bold">{item.qty}</span>
                          <button
                            type="button"
                            disabled={!canPosCreate}
                            onClick={() => void updateLineQty(item.lineId, 1)}
                            className="p-1 xl:p-1.5 text-[#526056] hover:text-[#1A241E] disabled:opacity-35 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="min-w-[60px] max-w-[96px] text-right text-[11px] xl:text-xs font-mono-num font-bold truncate">
                          {formatMoney(lineTotal, activeOrder.currency)}
                        </div>
                        {canPosDelete && (
                          <button
                            type="button"
                            onClick={() => void handleVoidLine(item.lineId)}
                            title={lang === 'lo' ? 'ຍົກເລີກລາຍການ' : 'Void item'}
                            className="p-1 text-[#526056] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Totals & Post-Tax Extra Discount */}
          {activeOrder && (() => {
            const promoDiscVal = activeOrder.promoDiscountAmount || 0;
            const savedManualDiscVal = Math.max(0, (activeOrder.discountAmount || 0) - promoDiscVal);
            const totalBeforeManual = activeOrder.netTotal + savedManualDiscVal;
            const parsedInput = Number(String(discountInput || '0').replace(/,/g, '').trim());
            const liveManualDisc = Math.min(
              totalBeforeManual,
              Number.isFinite(parsedInput) ? Math.max(0, parsedInput) : savedManualDiscVal,
            );
            const liveNetTotal = Math.max(
              0,
              activeOrder.currency === 'LAK'
                ? Math.round(totalBeforeManual - liveManualDisc)
                : Math.round((totalBeforeManual - liveManualDisc) * 100) / 100,
            );
            const liveDueAmount = Math.max(
              0,
              activeOrder.currency === 'LAK'
                ? Math.round(liveNetTotal - activeOrder.paidAmount)
                : Math.round((liveNetTotal - activeOrder.paidAmount) * 100) / 100,
            );
            return (
            <div className="border-t border-[#E5DFD3] pt-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຍອດກ່ອນຫຼຸດ' : 'Subtotal'}</span>
                <span className="font-mono-num font-semibold">
                  {formatMoney(activeOrder.subtotal, activeOrder.currency)}
                </span>
              </div>

              {/* Promotion Selector (Pre-Tax) */}
              {activePosPromotions.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[#526056]">
                    <Percent className="w-3 h-3 text-[#14532D]" />
                    {lang === 'lo' ? 'ໂປຣໂມຊັ້ນ' : 'Promo'}
                  </span>
                  <select
                    disabled={!canPosEdit}
                    value={activeOrder.promotionId || ''}
                    onChange={(e) => void applyPromotionToActiveOrder(e.target.value)}
                    className="max-w-[180px] h-8 px-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E] disabled:opacity-60"
                  >
                    <option value="">{lang === 'lo' ? '-- ບໍ່ໃຊ້ໂປຣໂມຊັ້ນ --' : '-- No Promo --'}</option>
                    {activePosPromotions.map((pr) => (
                      <option key={pr.id} value={pr.id}>
                        {pr.code} · {lang === 'lo' ? pr.nameLo || pr.name : pr.name} (
                        {pr.discountType === 'percent' ? `${pr.discountValue}%` : formatMoney(pr.discountValue, settings.baseCurrency)}
                        )
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {promoDiscVal > 0 && (
                <div className="flex items-center justify-between text-[#14532D] font-semibold">
                  <span>
                    {lang === 'lo' ? 'ສ່ວນຫຼຸດໂປຣໂມຊັ້ນ' : 'Promo Discount'}
                    {activeOrder.promotionName ? ` (${activeOrder.promotionName})` : ''}
                  </span>
                  <span className="font-mono-num">
                    -{formatMoney(promoDiscVal, activeOrder.currency)}
                  </span>
                </div>
              )}

              {activeOrder.serviceChargeAmount > 0 && (
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[#526056] truncate">
                    {lang === 'lo' ? `ຄ່າບໍລິການ (${settings.serviceChargeRate}%)` : `Service (${settings.serviceChargeRate}%)`}
                  </span>
                  <span className="font-mono-num shrink-0">
                    {formatMoney(activeOrder.serviceChargeAmount, activeOrder.currency)}
                  </span>
                </div>
              )}

              {activeOrder.taxAmount > 0 && (
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[#526056] truncate">
                    {lang === 'lo' ? `ອາກອນ VAT (${settings.taxRate}%)` : `VAT (${settings.taxRate}%)`}
                  </span>
                  <span className="font-mono-num shrink-0">{formatMoney(activeOrder.taxAmount, activeOrder.currency)}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5DFD3] text-xs font-bold text-[#1A241E] min-w-0">
                <span className="truncate">{lang === 'lo' ? 'ລວມຍອດສຸດທິ' : 'Total (Incl. Tax)'}</span>
                <span className="font-mono-num text-sm text-[#1A241E] shrink-0">
                  {formatMoney(totalBeforeManual, activeOrder.currency)}
                </span>
              </div>

              {/* Post-Tax Extra Discount / Rounding (Placed in lower bill summary directly above Payable Total) */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526056] font-medium">
                  {lang === 'lo' ? 'ສ່ວນຫຼຸດເພີ່ມເຕີມ' : 'Extra Discount'}
                </span>
                <div className="flex items-center gap-1.5">
                  {Boolean((settings.managerPin || '').trim()) && !discountPinUnlocked && (
                    <button
                      type="button"
                      disabled={!canPosEdit}
                      onClick={() => setShowDiscountPinModal(true)}
                      className="inline-flex items-center gap-1 px-2 h-8 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-bold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{lang === 'lo' ? 'PIN' : 'Unlock'}</span>
                    </button>
                  )}
                  <FormattedNumberInput
                    disabled={!canPosEdit || (Boolean((settings.managerPin || '').trim()) && !discountPinUnlocked)}
                    value={discountInput}
                    onValueChange={(v) => applyDiscount(v)}
                    allowDecimal={activeOrder.currency !== 'LAK'}
                    className="w-24 xl:w-28 h-8 px-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-right font-mono-num font-semibold text-red-700 disabled:opacity-60"
                  />
                </div>
              </div>

              {activeOrder.paidAmount > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2 text-[11px] xl:text-xs min-w-0">
                    <span className="text-[#526056] truncate">{lang === 'lo' ? 'ຍອດຫຼັງຫຼຸດ' : 'After Discount'}</span>
                    <span className="font-mono-num font-semibold text-[#1A241E] shrink-0">
                      {formatMoney(liveNetTotal, activeOrder.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] xl:text-xs min-w-0">
                    <span className="text-[#526056] truncate">{lang === 'lo' ? 'ຮັບເງິນຈິງແລ້ວ' : 'Paid'}</span>
                    <span className="font-mono-num text-[#15803D] font-semibold shrink-0">
                      {formatMoney(activeOrder.paidAmount, activeOrder.currency)}
                    </span>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-[#E5DFD3] text-xs xl:text-sm font-bold min-w-0">
                <span className="text-[#1A241E] truncate">
                  {lang === 'lo'
                    ? activeOrder.paidAmount > 0
                      ? 'ຍອດຄ້າງຊຳລະ'
                      : 'ຍອດຈ່າຍຈິງ'
                    : activeOrder.paidAmount > 0
                      ? 'Balance Due'
                      : 'Net Payable'}
                </span>
                <span className="font-mono-num text-sm xl:text-base text-[#14532D] shrink-0">
                  {formatMoney(liveDueAmount, activeOrder.currency)}
                </span>
              </div>
            </div>
            );
          })()}

          {/* Primary POS Actions */}
          <div className="space-y-2 pt-1.5 xl:pt-2">
            {activeOrder && activeItemCount > 0 && unsentCount > 0 && (
              <div className="text-[10.5px] xl:text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                <span>
                  {lang === 'lo'
                    ? `ຍັງມີ ${unsentCount} ລາຍການທີ່ຍັງບໍ່ໄດ້ສົ່ງຄົວ/ບາ (ສາມາດກົດສົ່ງຄົວ ຫຼື ຮັບຊຳລະເງິນເລີຍໄດ້)`
                    : `${unsentCount} unsent item(s) — you can send to KDS or checkout right away`}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!canPosCreate || !activeOrder || unsentCount === 0}
                onClick={() => activeOrder && void sendOrderItemsToKitchen(activeOrder)}
                className="h-9 xl:h-11 px-2 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#14532D] bg-gradient-to-b from-white to-emerald-50/70 text-[#14532D] text-[11px] xl:text-xs font-bold hover:to-emerald-100/70 disabled:opacity-40 cursor-pointer shadow-xs whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" />
                <span className="truncate">
                  {lang === 'lo' ? `ສົ່ງຄົວ/ບາ (${unsentCount})` : `Send KDS (${unsentCount})`}
                </span>
              </button>

              <button
                type="button"
                disabled={!canPosApprove || !activeOrder || activeItemCount === 0}
                title={
                  !canPosApprove
                    ? lang === 'lo'
                      ? 'ບັນຊີນີ້ບໍ່ມີສິດຮັບຊຳລະເງິນ'
                      : 'No payment collection permission'
                    : undefined
                }
                onClick={openPaymentDialog}
                className="h-9 xl:h-11 px-2 inline-flex items-center justify-center gap-1.5 rounded-xl btn-primary-grad text-white text-[11px] xl:text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                {!canPosApprove ? <Lock className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" /> : <CreditCard className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" />}
                <span className="truncate">{lang === 'lo' ? 'ຮັບຊຳລະເງິນ' : 'Checkout / Pay'}</span>
              </button>
            </div>

            {/* Pre-Check Bill, Credit/Pay Later & Cancel Bill Actions underneath Checkout */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 px-0.5">
              <button
                type="button"
                disabled={!activeOrder || activeItemCount === 0}
                onClick={() =>
                  activeOrder &&
                  setPrintModal({
                    kind: 'statement',
                    title: `${lang === 'lo' ? 'ໃບບິນຕົວຢ່າງ (ກວດກ່ອນຈ່າຍ)' : 'Pre-Check Bill'} · ${activeOrder.orderNumber}`,
                    order: activeOrder,
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D] hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed bg-transparent border-0 p-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ພິມໃບບິນຕົວຢ່າງ' : 'Pre-Check Bill'}</span>
              </button>

              {canPosApprove && (
                <button
                  type="button"
                  disabled={
                    !activeOrder ||
                    activeItemCount === 0 ||
                    (activeOrder?.dueAmount || 0) <= 0.01 ||
                    activeOrder?.paymentStatus === 'credit'
                  }
                  title={
                    !activeOrder || activeItemCount === 0
                      ? lang === 'lo'
                        ? 'ກະລຸນາເພີ່ມລາຍການກ່ອນ'
                        : 'Add items to order first'
                      : activeOrder?.paymentStatus === 'credit'
                        ? lang === 'lo'
                          ? 'ບິນນີ້ບັນທຶກເປັນຕິດໜີ້ແລ້ວ'
                          : 'Already saved as credit bill'
                        : (activeOrder?.dueAmount || 0) <= 0.01
                          ? lang === 'lo'
                            ? 'ບິນນີ້ຊຳລະຄົບແລ້ວ'
                            : 'Order is already fully paid'
                          : undefined
                  }
                  onClick={openCreditBillModal}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed bg-transparent border-0 p-0"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ຕິດໜີ້ / ຈ່າຍພາຍຫຼັງ' : 'Credit / Pay Later'}</span>
                </button>
              )}

              {canPosDelete && (
                <button
                  type="button"
                  disabled={!activeOrder || cancellingBill}
                  onClick={() => {
                    if (!activeOrder) return;
                    if ((Number(activeOrder.paidAmount) || 0) > 0.01) {
                      setVoidReasonModal({ order: activeOrder, reason: '' });
                    } else {
                      void handleCancelActiveBill();
                    }
                  }}
                  className="inline-flex items-center text-xs font-semibold text-red-700 hover:underline disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed bg-transparent border-0 p-0"
                >
                  <span>
                    {cancellingBill
                      ? lang === 'lo'
                        ? 'ກຳລັງຍົກເລີກ...'
                        : 'Cancelling...'
                      : activeOrder && (Number(activeOrder.paidAmount) || 0) > 0.01
                        ? lang === 'lo'
                          ? 'ຍົກເລີກ / Void ບິນ'
                          : 'Void Paid Bill'
                        : lang === 'lo'
                          ? 'ຍົກເລີກບິນ'
                          : 'Cancel Bill'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
        </div>
        );
      })()}
      </div>

      {/* Product Modifier Modal */}
      {pickingProduct && (
        <DraggableModal
          open
          onClose={() => setPickingProduct(null)}
          title={lang === 'lo' ? pickingProduct.nameLo : pickingProduct.name}
          subtitle={formatMoney(
            convertCurrency(
              getProductPrice(pickingProduct),
              settings.baseCurrency,
              orderCurrency,
              settings.exchangeRates,
            ),
            orderCurrency,
          )}
        >
          <div className="space-y-4">
            {getPickerGroupIdsForProduct(pickingProduct).map((gid) => {
              const grp = modifierGroups.find((g) => g.id === gid);
              if (!grp) return null;
              const chosen = selectedModifiers[gid] || [];
              return (
                <div key={gid} className="space-y-2">
                  <div className="text-xs font-bold text-[#1A241E]">
                    {lang === 'lo' ? grp.nameLo : grp.name}{' '}
                    <span className="text-[#526056] font-normal">
                      · {grp.required ? (lang === 'lo' ? 'ຈຳເປັນ' : 'Required') : lang === 'lo' ? 'ເລືອກເພີ່ມ' : 'Optional'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {grp.options.map((opt) => {
                      const active = chosen.some((c) => c.id === opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedModifiers((prev) => {
                              if (!grp.multiSelect) {
                                // Toggle off if optional & already active
                                if (!grp.required && active) {
                                  const next = { ...prev };
                                  delete next[gid];
                                  return next;
                                }
                                return { ...prev, [gid]: [opt] };
                              }
                              const list = prev[gid] || [];
                              return {
                                ...prev,
                                [gid]: active ? list.filter((x) => x.id !== opt.id) : [...list, opt],
                              };
                            });
                          }}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                            active
                              ? 'bg-[#14532D] border-[#14532D] text-white'
                              : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                          }`}
                        >
                          <span>{lang === 'lo' ? opt.nameLo : opt.name}</span>
                          {opt.priceDelta > 0 && (
                            <span className="font-mono-num shrink-0 text-[11px]">
                              +{opt.priceDelta.toLocaleString()}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໝາຍເຫດ (ເຊັ່ນ: ຫວານໜ້ອຍ, ບໍ່ໃສ່ຜັກ)' : 'Item Note'}
              </label>
              <input
                type="text"
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const flatMods: OrderItemModifier[] = [];
                for (const [gid, opts] of Object.entries(selectedModifiers)) {
                  const grp = modifierGroups.find((g) => g.id === gid);
                  for (const o of opts) {
                    flatMods.push({
                      groupName: lang === 'lo' ? grp?.nameLo || grp?.name || '' : grp?.name || '',
                      optionName: lang === 'lo' ? o.nameLo : o.name,
                      priceDelta: o.priceDelta,
                    });
                  }
                }
                void addLineItemToOrder(pickingProduct, flatMods, itemNote);
              }}
              className="w-full h-10 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#166534] cursor-pointer"
            >
              {lang === 'lo' ? 'ເພີ່ມລົງບິນ' : 'Add to Ticket'}
            </button>
          </div>
        </DraggableModal>
      )}

      {/* Dynamic Serving & Modifier Modal for Existing Cart Line */}
      {servingEditLine && activeOrder && (() => {
        const liveGroups = getServingGroupsForLine(servingEditLine);
        return (
          <DraggableModal
            open
            onClose={() => setServingEditLine(null)}
            maxWidthClass="max-w-md"
            title={
              liveGroups.length > 0
                ? liveGroups.map((g) => (lang === 'lo' ? g.nameLo : g.name)).join(' · ')
                : lang === 'lo'
                  ? 'ຕົວເລືອກເພີ່ມເຕີມ'
                  : 'Item Options'
            }
            subtitle={lang === 'lo' ? servingEditLine.nameLo : servingEditLine.name}
          >
            <div className="space-y-4">
              {liveGroups.length === 0 ? (
                <div className="text-xs text-[#526056] text-center py-4">
                  {lang === 'lo' ? 'ເມນູນີ້ຍັງບໍ່ມີກຸ່ມຕົວເລືອກເພີ່ມ.' : 'No modifier groups configured for this item.'}
                </div>
              ) : (
                liveGroups.map((grp) => (
                  <div key={grp.id} className="space-y-2">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {lang === 'lo' ? grp.nameLo : grp.name}{' '}
                      <span className="text-[#526056] font-normal">
                        · {grp.required ? (lang === 'lo' ? 'ຈຳເປັນ' : 'Required') : lang === 'lo' ? 'ເລືອກເພີ່ມ' : 'Optional'}
                        {grp.multiSelect ? (lang === 'lo' ? ' (ເລືອກໄດ້ຫຼາຍ)' : ' (Multi)') : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {grp.options.map((opt) => {
                        const active = servingEditLine.modifiers.some(
                          (m) =>
                            (m.optionName === opt.nameLo || m.optionName === opt.name) &&
                            (!m.groupName || m.groupName === grp.nameLo || m.groupName === grp.name),
                        );
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => void toggleQuickServingOption(servingEditLine, grp, opt)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                              active
                                ? 'bg-[#14532D] border-[#14532D] text-white'
                                : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                            }`}
                          >
                            <span>{lang === 'lo' ? opt.nameLo : opt.name}</span>
                            {opt.priceDelta > 0 && (
                              <span className="font-mono-num shrink-0 text-[11px]">
                                +{opt.priceDelta.toLocaleString()}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}

              <button
                type="button"
                onClick={() => setServingEditLine(null)}
                className="w-full h-10 rounded-xl bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'lo' ? 'ສຳເລັດ' : 'Done'}
              </button>
            </div>
          </DraggableModal>
        );
      })()}

      {/* Gift Item to Other Tables Modal (e.g. Table 1 sends beer to Table 2 & 3) */}
      {giftingLine && activeOrder && (
        <DraggableModal
          open
          onClose={() => setGiftingLine(null)}
          maxWidthClass="max-w-md"
          title={lang === 'lo' ? '🎁 ມອບລາຍການນີ້ໃຫ້ໂຕະອື່ນ' : '🎁 Gift Item to Other Table(s)'}
          subtitle={`${giftingLine.qty}x ${lang === 'lo' ? giftingLine.nameLo : giftingLine.name}`}
        >
          <div className="space-y-4">
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ເລືອກໂຕະທີ່ຕ້ອງການມອບໃຫ້ (ສາມາດເລືອກໄດ້ຫຼາຍໂຕະ ເຊັ່ນ ໂຕະ 2 ແລະ 3). ຍອດເງິນຍັງຢູ່ໃນບິນໂຕະປັດຈຸບັນ.'
                : 'Select one or more receiving tables (e.g., Table 2 & 3). Payment remains on this bill.'}
            </p>
            <div className="grid grid-cols-2 gap-2 max-h-60 overflow-y-auto">
              {branchTables
                .filter((t) => t.id !== activeOrder.tableId)
                .map((t) => {
                  const checked = giftTableIds.includes(t.id);
                  return (
                    <label
                      key={t.id}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        checked ? 'border-[#14532D] bg-emerald-50 text-[#14532D]' : 'border-[#E5DFD3]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setGiftTableIds((prev) =>
                            checked ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                          )
                        }
                      />
                      <span>{labelTableName(lang, t.name, t.nameLo)}</span>
                    </label>
                  );
                })}
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
              <button
                type="button"
                onClick={() => setGiftTableIds([])}
                className="px-3 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ລ້າງການເລືອກ' : 'Clear'}
              </button>
              <button
                type="button"
                onClick={() => void saveGiftTablesForLine()}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'lo' ? 'ບັນທຶກການມອບໃຫ້ໂຕະ' : 'Save Table Gift'}
              </button>
            </div>
          </div>
        </DraggableModal>
      )}

      {/* Sponsor / Cover Another Table's Bill Modal */}
      {showSponsorModal && activeOrder && (
        <DraggableModal
          open
          onClose={() => setShowSponsorModal(false)}
          maxWidthClass="max-w-lg"
          title={lang === 'lo' ? '🤝 ຈ່າຍບິນໃຫ້ໂຕະອື່ນ / ກິນຟຣີມີຜູ້ຈ່າຍ' : '🤝 Sponsor / Cover Another Table'}
          subtitle={`${activeOrder.orderNumber} · ${activeOrder.tableName ? labelTableName(lang, activeOrder.tableName) : labelOrderType(lang, activeOrder.orderType)}`}
        >
          <div className="space-y-5">
            {/* Option A: Have another table pay THIS order */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-[#14532D]">
                {lang === 'lo'
                  ? '1. ບິນນີ້ກິນຟຣີ (ໃຫ້ໂຕະອື່ນເປັນຜູ້ຮັບຈ່າຍແທນ)'
                  : '1. Mark THIS bill as Free Meal (Paid by another table)'}
              </div>
              <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto">
                {branchTables
                  .filter((t) => t.id !== activeOrder.tableId)
                  .map((t) => {
                    const payerOrd = findOpenOrderForTable(t.id);
                    const isCurrentSponsor = activeOrder.paidByTableId === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={async () => {
                          await assignOrderSponsor(activeOrder, {
                            orderId: payerOrd?.id,
                            tableId: t.id,
                            tableName: t.name,
                            note: lang === 'lo' ? `ກິນຟຣີ · ຈ່າຍໂດຍ ${t.name}` : `Sponsored by ${t.name}`,
                          });
                          setShowSponsorModal(false);
                        }}
                        className={`p-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                          isCurrentSponsor
                            ? 'bg-[#14532D] border-[#14532D] text-white'
                            : 'bg-[#FAF7F2] border-[#E5DFD3] hover:border-[#14532D]'
                        }`}
                      >
                        <div>{labelTableName(lang, t.name, t.nameLo)}</div>
                        <div className={`text-[10px] ${isCurrentSponsor ? 'text-emerald-200' : 'text-[#526056]'}`}>
                          {payerOrd ? payerOrd.orderNumber : lang === 'lo' ? 'ໂຕະ' : 'Table'}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Option B: Current table agrees to pay another open table's bill */}
            <div className="space-y-2 border-t border-[#E5DFD3] pt-4">
              <div className="text-xs font-bold text-amber-900">
                {lang === 'lo'
                  ? '2. ໂຕະນີ້ຂໍຈ່າຍບິນໃຫ້ໂຕະອື່ນ (ລວມຈ່າຍຕອນເກັບເງິນ ຫຼື ໝາຍໃຫ້ກິນຟຣີ)'
                  : '2. This table will pay for another open table bill'}
              </div>
              {branchOrders.filter((o) => o.id !== activeOrder.id && o.dueAmount > 0).length === 0 ? (
                <div className="text-xs text-[#526056]">
                  {lang === 'lo' ? 'ບໍ່ມີບິນໂຕະອື່ນທີ່ຄ້າງຊຳລະ' : 'No other unpaid open bills'}
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {branchOrders
                    .filter((o) => o.id !== activeOrder.id && o.dueAmount > 0)
                    .map((other) => {
                      const alreadyLinked =
                        other.paidByOrderId === activeOrder.id ||
                        (activeOrder.tableId && other.paidByTableId === activeOrder.tableId);
                      return (
                        <div
                          key={other.id}
                          className="p-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-between gap-2"
                        >
                          <div className="text-xs">
                            <div className="font-bold">
                              {other.tableName ? labelTableName(lang, other.tableName) : labelOrderType(lang, other.orderType)}{' '}
                              · <span className="font-mono-num">{other.orderNumber}</span>
                            </div>
                            <div className="font-mono-num text-[#14532D] font-bold">
                              {formatMoney(other.dueAmount, other.currency)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (alreadyLinked) {
                                await assignOrderSponsor(other, null);
                              } else {
                                await assignOrderSponsor(other, {
                                  orderId: activeOrder.id,
                                  tableId: activeOrder.tableId || activeOrder.id,
                                  tableName: activeOrder.tableName || activeOrder.orderNumber,
                                  note:
                                    lang === 'lo'
                                      ? `ກິນຟຣີ · ຈ່າຍໂດຍ ${activeOrder.tableName || activeOrder.orderNumber}`
                                      : `Paid by ${activeOrder.tableName || activeOrder.orderNumber}`,
                                });
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                              alreadyLinked
                                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                : 'bg-[#14532D] text-white hover:bg-[#166534]'
                            }`}
                          >
                            {alreadyLinked
                              ? lang === 'lo'
                                ? '✓ ຮັບຈ່າຍແລ້ວ (ກົດເພື່ອຍົກເລີກ)'
                                : '✓ Linked (Unlink)'
                              : lang === 'lo'
                                ? 'ຮັບຈ່າຍໃຫ້ໂຕະນີ້'
                                : 'Cover This Bill'}
                          </button>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          </div>
        </DraggableModal>
      )}

      {/* Multi-Currency & Manual Payment Modal */}
      {showPayModal && activeOrder && (
        <DraggableModal
          open
          onClose={() => setShowPayModal(false)}
          title={lang === 'lo' ? 'ຮັບຊຳລະເງິນ' : 'Checkout & Payment'}
          subtitle={`${activeOrder.orderNumber} · ${lang === 'lo' ? 'ຄ້າງຊຳລະ' : 'Due'} ${formatMoney(activeOrder.dueAmount, activeOrder.currency)}`}
        >
          <div className="space-y-4">
            {activeOrder.paidByTableName && (
              <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-2.5 text-xs font-bold text-[#14532D]">
                {lang === 'lo'
                  ? `🎁 ໝາຍເຫດ: ບິນນີ້ກິນຟຣີ — ຜູ້ຮັບຈ່າຍຄື ${labelTableName(lang, activeOrder.paidByTableName)}`
                  : `🎁 Note: Sponsored / Paid by ${labelTableName(lang, activeOrder.paidByTableName)}`}
              </div>
            )}

            {sponsoredByActiveOrder.length > 0 && (
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-amber-900">
                  {lang === 'lo' ? 'ລວມຈ່າຍບິນໂຕະທີ່ຮັບຜິດຊອບໃຫ້:' : 'Include sponsored table bills:'}
                </div>
                {sponsoredByActiveOrder.map((sp) => {
                  const checked = includeSponsoredIds.includes(sp.id);
                  return (
                    <label key={sp.id} className="flex items-center justify-between text-xs cursor-pointer">
                      <span className="flex items-center gap-2 font-semibold">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const nextIds = checked
                              ? includeSponsoredIds.filter((id) => id !== sp.id)
                              : [...includeSponsoredIds, sp.id];
                            setIncludeSponsoredIds(nextIds);
                            const nextTotal = computeCombinedDueInCurrency(payCurrency, nextIds);
                            setPayAmount(String(nextTotal));
                            setCashTendered(String(nextTotal));
                          }}
                        />
                        {sp.tableName ? labelTableName(lang, sp.tableName) : sp.orderNumber} ({sp.orderNumber})
                      </span>
                      <span className="font-mono-num font-bold">{formatMoney(sp.dueAmount, sp.currency)}</span>
                    </label>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['cash', 'bank_transfer', 'qr', 'mixed'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setPayMethod(m);
                    if (m !== 'mixed') {
                      const matched = selectablePayAccounts.find((a) =>
                        m === 'cash' ? a.type === 'cash_drawer' : m === 'qr' ? a.type === 'qr' : a.type === 'bank',
                      );
                      if (matched) setPayAccountId(matched.id);
                    } else {
                      const dueNow = combinedDueInPayCurrency;
                      if (!mixedCashAmount && !mixedTransferAmount && dueNow > 0) {
                        const half = payCurrency === 'LAK' ? Math.round(dueNow / 2) : Math.round((dueNow / 2) * 100) / 100;
                        setMixedCashAmount(String(half));
                        setMixedTransferAmount(String(Math.max(0, dueNow - half)));
                      }
                    }
                  }}
                  className={`py-2.5 px-2 rounded-lg border text-xs font-bold cursor-pointer ${
                    payMethod === m
                      ? 'bg-[#14532D] border-[#14532D] text-white'
                      : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E]'
                  }`}
                >
                  {m === 'mixed'
                    ? lang === 'lo'
                      ? 'ຈ່າຍປະສົມ (ສົດ+ໂອນ+ໜີ້)'
                      : 'Mixed Split'
                    : labelPaymentMethod(lang, m)}
                </button>
              ))}
            </div>

            {payMethod === 'mixed' ? (
              (() => {
                const parseN = (v: string) => {
                  const n = Number(String(v || '').replace(/,/g, '').trim());
                  return Number.isFinite(n) && n > 0 ? n : 0;
                };
                const cashVal = parseN(mixedCashAmount);
                const trVal = parseN(mixedTransferAmount);
                const remainDebt = Math.max(0, combinedDueInPayCurrency - cashVal - trVal);
                return (
                  <div className="space-y-3 rounded-xl border border-[#C7DFCE] bg-[#F4F9F5] p-3">
                    <div className="flex items-center justify-between text-xs font-bold text-[#14532D]">
                      <span>{lang === 'lo' ? 'ຍອດຕ້ອງຊຳລະທັງໝົດ' : 'Total Due'}</span>
                      <span className="font-mono-num text-sm">
                        {formatMoney(combinedDueInPayCurrency, payCurrency)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white rounded-lg p-2.5 border border-[#E5DFD3]">
                      <div>
                        <label className="block text-[11px] font-bold text-[#1A241E] mb-1">
                          {lang === 'lo' ? '1. ເງິນສົດ (Cash)' : '1. Cash Amount'}
                        </label>
                        <FormattedNumberInput
                          value={mixedCashAmount}
                          onValueChange={setMixedCashAmount}
                          allowDecimal={payCurrency !== 'LAK'}
                          className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] font-mono-num text-sm font-bold"
                        />
                        <label className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#14532D] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={cashVerifiedChecked}
                            onChange={(e) => setCashVerifiedChecked(e.target.checked)}
                          />
                          <span>{lang === 'lo' ? 'ນັບເງິນສົດຖືກຕ້ອງແລ້ວ' : 'Cash counted & verified'}</span>
                        </label>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#1A241E] mb-1">
                          {lang === 'lo' ? 'ບັນຊີເກັບເງິນສົດ' : 'Cash Account'}
                        </label>
                        <select
                          value={mixedCashAccountId}
                          onChange={(e) => setMixedCashAccountId(e.target.value)}
                          className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
                        >
                          {selectablePayAccounts.map((a) => (
                            <option key={a.id} value={a.id}>
                              {lang === 'lo' ? a.nameLo : a.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2 bg-white rounded-lg p-2.5 border border-[#E5DFD3]">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-[#1A241E] mb-1">
                            {lang === 'lo' ? '2. ເງິນໂອນ / QR' : '2. Transfer / QR Amount'}
                          </label>
                          <FormattedNumberInput
                            value={mixedTransferAmount}
                            onValueChange={setMixedTransferAmount}
                            allowDecimal={payCurrency !== 'LAK'}
                            className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] font-mono-num text-sm font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#1A241E] mb-1">
                            {lang === 'lo' ? 'ບັນຊີທະນາຄານ / QR' : 'Bank / QR Account'}
                          </label>
                          <select
                            value={mixedTransferAccountId}
                            onChange={(e) => setMixedTransferAccountId(e.target.value)}
                            className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
                          >
                            {selectablePayAccounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {lang === 'lo' ? a.nameLo : a.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={payReference}
                          onChange={(e) => setPayReference(e.target.value)}
                          placeholder={lang === 'lo' ? 'ເລກອ້າງອີງໂອນ...' : 'Transfer ref...'}
                          className="flex-1 min-w-[140px] h-8 px-2.5 rounded-lg border border-[#E5DFD3] text-xs"
                        />
                        <label className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-sky-300 bg-sky-50 text-sky-900 text-[11px] font-bold cursor-pointer hover:bg-sky-100">
                          <span>{slipChecking ? (lang === 'lo' ? 'ກຳລັງກວດ...' : 'Checking...') : lang === 'lo' ? 'ກວດສະລິບ AI' : 'AI Slip Check'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              void handleAnalyzeBankSlip(e.target.files?.[0], trVal || combinedDueInPayCurrency);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                      {slipCheckResult && (
                        <div
                          className={`text-[11px] px-2.5 py-1.5 rounded-lg font-semibold ${
                            slipCheckResult.ok
                              ? 'bg-emerald-50 text-[#14532D] border border-emerald-200'
                              : 'bg-amber-50 text-amber-900 border border-amber-200'
                          }`}
                        >
                          {slipCheckResult.message}
                        </div>
                      )}
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-[#14532D] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={transferVerifiedChecked}
                          onChange={(e) => setTransferVerifiedChecked(e.target.checked)}
                        />
                        <span>{lang === 'lo' ? 'ກວດຍອດເງິນໂອນເຂົ້າບັນຊີຖືກຕ້ອງແລ້ວ' : 'Bank transfer verified in account'}</span>
                      </label>
                    </div>

                    {remainDebt > 0.01 && (
                      <div className="bg-amber-50 border border-amber-300 rounded-lg p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-amber-950">
                          <span>{lang === 'lo' ? '3. ຍອດທີ່ຍັງເຫຼືອ' : '3. Remaining Balance'}</span>
                          <span className="font-mono-num text-rose-700">{formatMoney(remainDebt, payCurrency)}</span>
                        </div>
                        <label className="flex items-center gap-2 text-xs font-bold text-amber-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={mixedConvertRemainderToCredit}
                            onChange={(e) => setMixedConvertRemainderToCredit(e.target.checked)}
                          />
                          <span>
                            {lang === 'lo'
                              ? 'ບັນທຶກຍອດເຫຼືອນີ້ເປັນບິນຕິດໜີ້'
                              : 'Save remaining balance as Credit Debt'}
                          </span>
                        </label>
                        {mixedConvertRemainderToCredit && (
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={mixedCreditName}
                              onChange={(e) => setMixedCreditName(e.target.value)}
                              placeholder={lang === 'lo' ? 'ຊື່ລູກຄ້າຕິດໜີ້ *' : 'Debtor Name *'}
                              className="h-8 px-2.5 rounded-lg border border-amber-300 bg-white text-xs"
                            />
                            <input
                              type="tel"
                              value={mixedCreditPhone}
                              onChange={(e) => setMixedCreditPhone(e.target.value)}
                              placeholder={lang === 'lo' ? 'ເບີໂທ' : 'Phone'}
                              className="h-8 px-2.5 rounded-lg border border-amber-300 bg-white text-xs font-mono-num"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#526056] mb-1">
                      {lang === 'lo' ? 'ສະກຸນເງິນຮັບ' : 'Pay Currency'}
                    </label>
                    <select
                      value={payCurrency}
                      onChange={(e) => {
                        const nextCur = e.target.value as CurrencyCode;
                        setPayCurrency(nextCur);
                        const conv = computeCombinedDueInCurrency(nextCur, includeSponsoredIds);
                        setPayAmount(String(conv));
                        setCashTendered(String(conv));
                      }}
                      className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-sm font-mono-num font-bold"
                    >
                      <option value="LAK">LAK (₭)</option>
                      <option value="THB">THB (฿)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#526056] mb-1">
                      {lang === 'lo' ? 'ບັນຊີຮັບເງິນ' : 'Deposit Account'}
                    </label>
                    <select
                      value={payAccountId || selectablePayAccounts[0]?.id || ''}
                      onChange={(e) => setPayAccountId(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
                    >
                      {selectablePayAccounts.length === 0 ? (
                        <option value="">{lang === 'lo' ? 'ບໍ່ພົບບັນຊີຮັບເງິນ' : 'No accounts available'}</option>
                      ) : (
                        selectablePayAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {lang === 'lo' ? a.nameLo : a.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ຍອດຕ້ອງຊຳລະ (ຮອງຮັບຈ່າຍບາງສ່ວນ) — ຍອດຄ້າງ:' : 'Payment Amount (Partial Supported) — Due:'}{' '}
                    <span className="font-mono-num">{formatMoney(combinedDueInPayCurrency, payCurrency)}</span>
                  </label>
                  <FormattedNumberInput
                    value={payAmount}
                    onValueChange={setPayAmount}
                    allowDecimal={payCurrency !== 'LAK'}
                    className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] font-mono-num text-base font-bold"
                  />
                </div>

                {payMethod === 'cash' ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#526056] mb-1">
                        {lang === 'lo' ? 'ເງິນທີ່ລູກຄ້າໃຫ້' : 'Cash Tendered'}
                      </label>
                      <FormattedNumberInput
                        value={cashTendered}
                        onValueChange={setCashTendered}
                        allowDecimal={payCurrency !== 'LAK'}
                        className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] font-mono-num text-sm font-bold"
                      />
                    </div>
                    <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 flex flex-col justify-center">
                      <span className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ເງິນທອນ' : 'Change'}</span>
                      <span className="text-sm font-mono-num font-bold text-[#14532D]">
                        {formatMoney(changePreview, payCurrency)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#526056]">
                      {lang === 'lo' ? 'ເລກອ້າງອີງໂອນ / QR & ກວດສະລິບ AI' : 'Transfer / QR Ref & AI Slip Verification'}
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={payReference}
                        onChange={(e) => setPayReference(e.target.value)}
                        placeholder={lang === 'lo' ? 'ເລກອ້າງອີງ...' : 'Ref #...'}
                        className="flex-1 min-w-[160px] h-10 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                      />
                      <label className="inline-flex items-center gap-1.5 px-3 h-10 rounded-lg border border-sky-300 bg-sky-50 text-sky-900 text-xs font-bold cursor-pointer hover:bg-sky-100 shrink-0">
                        <span>{slipChecking ? (lang === 'lo' ? 'ກຳລັງກວດ...' : 'Checking...') : lang === 'lo' ? 'ອັບໂຫຼດສະລິບ AI' : 'Check Slip (AI)'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            void handleAnalyzeBankSlip(e.target.files?.[0], Number(payAmount || combinedDueInPayCurrency));
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {slipCheckResult && (
                      <div
                        className={`text-xs px-3 py-2 rounded-lg font-semibold ${
                          slipCheckResult.ok
                            ? 'bg-emerald-50 text-[#14532D] border border-emerald-200'
                            : 'bg-amber-50 text-amber-900 border border-amber-200'
                        }`}
                      >
                        {slipCheckResult.message}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {unsentCount > 0 && (
              <label className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-950 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSendUnsentOnPay}
                  onChange={(e) => setAutoSendUnsentOnPay(e.target.checked)}
                />
                <span>
                  {lang === 'lo'
                    ? `ສົ່ງ ${unsentCount} ລາຍການເຂົ້າຄົວ/ບາອັດຕະໂນມັດຕອນຢືນຢັນຮັບເງິນ`
                    : `Auto-send ${unsentCount} unsent item(s) to Kitchen/Bar on confirm`}
                </span>
              </label>
            )}

            {unreadyActiveTickets.length > 0 && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 text-[11px] text-blue-900 font-semibold">
                {lang === 'lo'
                  ? `ℹ️ ມີ ${unreadyActiveTickets.length} ຄິວຄົວ/ບາກຳລັງກຽມຢູ່ (ສາມາດຮັບຊຳລະເງິນກ່ອນໄດ້)`
                  : `ℹ️ ${unreadyActiveTickets.length} Kitchen/Bar ticket(s) still preparing (checkout allowed)`}
              </div>
            )}

            {payError && (
              <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words">
                {payError}
              </div>
            )}

            <button
              type="button"
              disabled={paySubmitting}
              onClick={() => void handleConfirmPayment()}
              className="w-full h-11 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#166534] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {paySubmitting
                  ? lang === 'lo'
                    ? 'ກຳລັງບັນທຶກ & ອອກບິນ...'
                    : 'Saving & Issuing Receipt...'
                  : lang === 'lo'
                    ? 'ຢືນຢັນຮັບເງິນ'
                    : 'Verify & Confirm Payment'}
              </span>
            </button>

            {canPosApprove && (activeOrder.dueAmount || 0) > 0.01 && activeOrder.paymentStatus !== 'credit' && (
              <button
                type="button"
                disabled={paySubmitting}
                onClick={openCreditBillModal}
                className="w-full h-10 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Wallet className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ບັນທຶກບິນຕິດໜີ້ / ຈ່າຍພາຍຫຼັງ' : 'Save as Credit / Pay Later Bill'}</span>
              </button>
            )}
          </div>
        </DraggableModal>
      )}

      {/* Move Table Modal */}
      {showMoveModal && activeOrder && (
        <DraggableModal open onClose={() => setShowMoveModal(false)} title={lang === 'lo' ? 'ຍ້າຍໂຕະ' : 'Move Order to Table'}>
          <div className="grid grid-cols-2 gap-2.5">
            {branchTables
              .filter((t) => t.status === 'available')
              .map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={async () => {
                    await moveOrderToTable(activeOrder, t);
                    setSelectedTableId(t.id);
                    setShowMoveModal(false);
                  }}
                  className="p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] hover:border-[#14532D] text-left cursor-pointer"
                >
                  <div className="text-sm font-bold text-[#1A241E]">{labelTableName(lang, t.name, t.nameLo)}</div>
                  <div className="text-xs text-[#526056]">
                    {labelTableZone(lang, t.zone, t.zoneLo)} · {t.seats} {lang === 'lo' ? 'ບ່ອນນັ່ງ' : 'seats'}
                  </div>
                </button>
              ))}
          </div>
        </DraggableModal>
      )}

      {/* Split Bill Modal (with optional Sponsor/Payer Table for "ກິນຢູ່ ແຕ່ມີໂຕະອື່ນຈ່າຍໃຫ້") */}
      {showSplitModal && activeOrder && (
        <DraggableModal open onClose={() => setShowSplitModal(false)} title={lang === 'lo' ? 'ແຍກບິນ (ເລືອກລາຍການທີ່ຈະແຍກ)' : 'Split Bill'}>
          <div className="space-y-3">
            {activeOrder.items
              .filter((i) => !i.voided)
              .map((it) => {
                const checked = splitLineIds.includes(it.lineId);
                return (
                  <label
                    key={it.lineId}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-[#E5DFD3] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSplitLineIds((prev) =>
                            checked ? prev.filter((x) => x !== it.lineId) : [...prev, it.lineId],
                          )
                        }
                      />
                      <span className="text-xs font-semibold">
                        {it.qty}x {lang === 'lo' ? it.nameLo : it.name}
                      </span>
                    </div>
                  </label>
                );
              })}

            <div className="border-t border-[#E5DFD3] pt-3 space-y-1.5">
              <label className="block text-xs font-semibold text-[#526056]">
                {lang === 'lo'
                  ? 'ກໍລະນີກິນຢູ່ ແຕ່ມີໂຕະອື່ນຈ່າຍໃຫ້ (ເລືອກໂຕະຜູ້ຈ່າຍ)'
                  : 'Optional: Paid by Another Table (Still Dining)'}
              </label>
              <select
                value={splitPayerTableId}
                onChange={(e) => setSplitPayerTableId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
              >
                <option value="">
                  {lang === 'lo' ? '-- ແຍກເປັນບິນທຳມະດາ (ຈ່າຍເອງ) --' : '-- Standard Split (Self-pay) --'}
                </option>
                {branchTables
                  .filter((t) => t.id !== activeOrder.tableId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {lang === 'lo' ? `ໃຫ້ ${labelTableName(lang, t.name, t.nameLo)} ຈ່າຍໃຫ້` : `Paid by ${labelTableName(lang, t.name, t.nameLo)}`}
                    </option>
                  ))}
              </select>
            </div>

            <button
              type="button"
              disabled={splitLineIds.length === 0 || splitLineIds.length >= activeOrder.items.filter((i) => !i.voided).length}
              onClick={async () => {
                const payerTbl = splitPayerTableId ? branchTables.find((t) => t.id === splitPayerTableId) : undefined;
                const payerOrd = payerTbl ? findOpenOrderForTable(payerTbl.id) : undefined;
                await splitOrderItems(
                  activeOrder,
                  splitLineIds,
                  payerTbl
                    ? {
                        orderId: payerOrd?.id,
                        tableId: payerTbl.id,
                        tableName: payerTbl.name,
                        note:
                          lang === 'lo'
                            ? `ກິນຢູ່ · ຈ່າຍໂດຍ ${payerTbl.name}`
                            : `Still dining · Paid by ${payerTbl.name}`,
                      }
                    : undefined,
                );
                setShowSplitModal(false);
              }}
              className="w-full h-10 rounded-xl bg-[#14532D] text-white text-xs font-bold disabled:opacity-40 cursor-pointer"
            >
              {lang === 'lo' ? 'ຢືນຢັນແຍກບິນ' : 'Confirm Split'}
            </button>
          </div>
        </DraggableModal>
      )}

      {/* Merge Bills Modal */}
      {showMergeModal && activeOrder && (
        <DraggableModal open onClose={() => setShowMergeModal(false)} title={lang === 'lo' ? 'ລວມບິນ' : 'Merge Another Order'}>
          <div className="space-y-2.5">
            {branchOrders
              .filter((o) => o.id !== activeOrder.id)
              .map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={async () => {
                    await mergeOrders(activeOrder, o);
                    setShowMergeModal(false);
                  }}
                  className="w-full p-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] hover:border-[#14532D] flex items-center justify-between cursor-pointer"
                >
                  <div className="text-left">
                    <div className="text-xs font-bold">{formatOrderDisplayLabel(o)}</div>
                    <div className="text-[11px] text-[#526056] font-mono-num">{o.orderNumber}</div>
                  </div>
                  <div className="text-xs font-mono-num font-bold">{formatMoney(o.netTotal, o.currency)}</div>
                </button>
              ))}
          </div>
        </DraggableModal>
      )}

      {/* KDS Checkout Block Modal */}
      {kdsBlockedAlert && (
        <DraggableModal
          open
          onClose={() => setKdsBlockedAlert(null)}
          maxWidthClass="max-w-md"
          title={kdsBlockedAlert.title}
        >
          <div className="space-y-4">
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 space-y-1.5 text-xs text-red-900">
              {kdsBlockedAlert.details.map((line, i) => (
                <div key={i} className={i === 0 ? 'font-bold' : 'pl-2 font-mono-num'}>
                  {i > 0 ? `• ${line}` : line}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              {activeOrder && unsentCount > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    await sendOrderItemsToKitchen(activeOrder);
                    setKdsBlockedAlert(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 cursor-pointer"
                >
                  {lang === 'lo' ? `ສົ່ງຄົວ/ບາດຽວນີ້ (${unsentCount})` : `Send to KDS (${unsentCount})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setKdsBlockedAlert(null)}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer"
              >
                {lang === 'lo' ? 'ຮັບຊາບ' : 'OK'}
              </button>
            </div>
          </div>
        </DraggableModal>
      )}

      {/* Edit Online Table Reservation Modal */}
      {editingReservation && (
        <DraggableModal
          open
          onClose={() => {
            if (!editingReservation.busy) setEditingReservation(null);
          }}
          maxWidthClass="max-w-md"
          title={lang === 'lo' ? 'ແກ້ໄຂຂໍ້ມູນການຈອງໂຕະ' : 'Edit Table Reservation'}
          subtitle={editingReservation.res.reservationNumber}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (editingReservation.busy) return;
              setEditingReservation((prev) => (prev ? { ...prev, busy: true } : null));
              try {
                await updateTableReservationDetails(editingReservation.res, {
                  guestName: editingReservation.guestName,
                  guestPhone: editingReservation.guestPhone,
                  date: editingReservation.date,
                  time: editingReservation.time,
                  guests: editingReservation.guests,
                  tableId: editingReservation.tableId,
                  note: editingReservation.note,
                });
                setEditingReservation(null);
              } finally {
                setEditingReservation((prev) => (prev ? { ...prev, busy: false } : null));
              }
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່ຜູ້ຈອງ *' : 'Guest Name *'}
                </label>
                <input
                  type="text"
                  required
                  value={editingReservation.guestName}
                  onChange={(e) =>
                    setEditingReservation((prev) => (prev ? { ...prev, guestName: e.target.value } : null))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເບີໂທ *' : 'Phone *'}
                </label>
                <input
                  type="tel"
                  required
                  value={editingReservation.guestPhone}
                  onChange={(e) =>
                    setEditingReservation((prev) => (prev ? { ...prev, guestPhone: e.target.value } : null))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໂຕະ' : 'Table'}
                </label>
                <select
                  value={editingReservation.tableId}
                  onChange={(e) =>
                    setEditingReservation((prev) => (prev ? { ...prev, tableId: e.target.value } : null))
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold"
                >
                  {sortTablesByZoneAndNumber(
                    tables.filter((t) => t.branchId === editingReservation.res.branchId),
                  ).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.code} · {labelTableName(lang, t.name, t.nameLo)} ({t.seats} {lang === 'lo' ? 'ບ່ອນນັ່ງ' : 'seats'})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຈຳນວນຄົນ' : 'Guests'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={editingReservation.guests}
                  onChange={(e) =>
                    setEditingReservation((prev) =>
                      prev ? { ...prev, guests: Math.max(1, Number(e.target.value) || 1) } : null,
                    )
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນທີເຂົ້າ' : 'Visit Date'}
                </label>
                <input
                  type="date"
                  required
                  value={editingReservation.date}
                  onChange={(e) =>
                    setEditingReservation((prev) => (prev ? { ...prev, date: e.target.value } : null))
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເວລາເຂົ້າ' : 'Visit Time'}
                </label>
                <input
                  type="time"
                  required
                  value={editingReservation.time}
                  onChange={(e) =>
                    setEditingReservation((prev) => (prev ? { ...prev, time: e.target.value } : null))
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}
              </label>
              <input
                type="text"
                value={editingReservation.note}
                onChange={(e) =>
                  setEditingReservation((prev) => (prev ? { ...prev, note: e.target.value } : null))
                }
                placeholder={lang === 'lo' ? 'ເພີ່ມເຕີມ...' : 'Optional note...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
              <button
                type="button"
                disabled={editingReservation.busy}
                onClick={() => setEditingReservation(null)}
                className="px-3.5 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={editingReservation.busy}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer disabled:opacity-50"
              >
                {editingReservation.busy
                  ? lang === 'lo'
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : lang === 'lo'
                    ? 'ບັນທຶກການແກ້ໄຂ'
                    : 'Save Changes'}
              </button>
            </div>
          </form>
        </DraggableModal>
      )}

      {/* Member Picker Modal */}
      {showMemberModal && (
        <DraggableModal
          open
          onClose={() => setShowMemberModal(false)}
          maxWidthClass="max-w-lg"
          title={lang === 'lo' ? 'ເລືອກສະມາຊິກເຂົ້າບິນ' : 'Attach Member to Bill'}
          subtitle={lang === 'lo' ? 'ສະສົມຄະແນນ & ແລກສ່ວນຫຼຸດອັດຕະໂນມັດ' : 'Earn points & redeem rewards'}
        >
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#526056] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={lang === 'lo' ? 'ຄົ້ນຫາຊື່, ເບີໂທ, ຫຼື ລະຫັດສະມາຊິກ...' : 'Search name, phone, or member code...'}
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs focus:outline-none focus:border-[#14532D]"
              />
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-0.5">
              {filteredMembersList.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#526056]">
                  {lang === 'lo' ? 'ບໍ່ພົບຂໍ້ມູນສະມາຊິກ' : 'No matching members found'}
                </div>
              ) : (
                filteredMembersList.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void attachMemberToOrder(m)}
                    className="w-full surface-soft hover:border-[#14532D] rounded-xl p-3 flex items-center justify-between gap-2 text-left cursor-pointer transition-all"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Crown className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span className="text-xs font-bold text-[#1A241E] truncate">{m.name}</span>
                        {m.memberCode && (
                          <span className="text-[10px] font-mono-num text-[#526056] bg-white px-1.5 py-0.5 rounded border border-[#E5DFD3]">
                            {m.memberCode}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#526056] font-mono-num mt-0.5">{m.phone}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#14532D] text-[10px] font-bold">
                        {labelMemberTier(lang, normalizeMemberTier(m.tier))}
                      </span>
                      <div className="text-[11px] font-mono-num font-bold text-amber-700 mt-0.5">
                        ★ {m.points.toLocaleString()} {lang === 'lo' ? 'ຄະແນນ' : 'pts'}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </DraggableModal>
      )}
      {/* Credit / Pay Later Modal */}
      <DraggableModal
        open={showCreditModal && Boolean(activeOrder)}
        onClose={() => {
          setShowCreditModal(false);
          setCreditFormError('');
        }}
        maxWidthClass="max-w-md"
        zIndexClass="z-[75]"
        title={lang === 'lo' ? 'ບັນທຶກບິນຕິດໜີ້ / ຈ່າຍພາຍຫຼັງ' : 'Credit / Pay Later Bill'}
      >
        {activeOrder && (() => {
          const hasManagerPin = Boolean((settings.managerPin || '').replace(/\D/g, '').trim());
          return (
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (creditSubmitting) return;
              if (!creditCustomerName.trim()) {
                const msg =
                  lang === 'lo' ? 'ກະລຸນາລະບຸຊື່ລູກຄ້າທີ່ຕິດໜີ້' : 'Please enter customer name for credit bill';
                setCreditFormError(msg);
                showToast(msg, 'error');
                return;
              }
              setCreditFormError('');
              if (hasManagerPin) {
                setShowCreditModal(false);
                setCreditPinOpen(true);
                return;
              }
              setCreditSubmitting(true);
              try {
                await recordCreditOrder({
                  order: activeOrder,
                  customerName:
                    creditCustomerName.trim() ||
                    draftCustomerName.trim() ||
                    activeOrder.customerName ||
                    'Credit Customer',
                  customerPhone: creditCustomerPhone.trim(),
                  dueDate: creditDueDate,
                  note: creditNote.trim(),
                  authorizedBy: firebaseUser?.email || 'staff',
                });
                setShowCreditModal(false);
                resetPosToDefaultDineIn();
              } catch (err) {
                const msg = formatFirestoreErrorMessage(err, lang);
                setCreditFormError(msg);
                showToast(msg, 'error');
              } finally {
                setCreditSubmitting(false);
              }
            }}
            className="space-y-3"
          >
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs space-y-1">
              <div className="flex justify-between font-bold text-amber-950">
                <span className="font-mono-num">{activeOrder.orderNumber}</span>
                <span className="font-mono-num">{formatMoney(activeOrder.dueAmount, activeOrder.currency)}</span>
              </div>
              <div className="text-amber-900">
                {hasManagerPin
                  ? lang === 'lo'
                    ? 'ບິນຈະຖືກຍ້າຍໄປເກັບໃນແຟ້ມ "ໜີ້ຄ້າງຊຳລະ" ທີ່ໜ້າການເງິນ ແລະ ຫັກສະຕັອກວັດຖຸດິບແລ້ວປ່ອຍໂຕະ (ຕ້ອງໃຊ້ PIN ຜູ້ຈັດການ).'
                    : 'Bill moves to Credit Receivables in Finance, deducts stock, and releases table (requires Manager PIN).'
                  : lang === 'lo'
                    ? 'ບິນຈະຖືກຍ້າຍໄປເກັບໃນແຟ້ມ "ໜີ້ຄ້າງຊຳລະ" ທີ່ໜ້າການເງິນ ແລະ ຫັກສະຕັອກວັດຖຸດິບແລ້ວປ່ອຍໂຕະ.'
                    : 'Bill moves to Credit Receivables in Finance, deducts stock, and releases table.'}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ລູກຄ້າ / ຜູ້ຕິດໜີ້ *' : 'Customer / Debtor Name *'}
              </label>
              <input
                type="text"
                autoFocus
                value={creditCustomerName}
                onChange={(e) => {
                  setCreditCustomerName(e.target.value);
                  if (creditFormError) setCreditFormError('');
                }}
                placeholder={lang === 'lo' ? 'ພິມຊື່ລູກຄ້າທີ່ຕິດໜີ້...' : 'Customer name...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເບີໂທຕິດຕໍ່' : 'Phone'}
                </label>
                <input
                  type="text"
                  value={creditCustomerPhone}
                  onChange={(e) => setCreditCustomerPhone(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນທີນັດຊຳລະ' : 'Due Date'}
                </label>
                <input
                  type="date"
                  value={creditDueDate}
                  onChange={(e) => setCreditDueDate(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-xs font-mono-num bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}
              </label>
              <input
                type="text"
                value={creditNote}
                onChange={(e) => setCreditNote(e.target.value)}
                placeholder={lang === 'lo' ? 'ລາຍລະອຽດການຕິດໜີ້...' : 'Credit note...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            {creditFormError && (
              <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words">
                {creditFormError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={creditSubmitting}
                onClick={() => {
                  setShowCreditModal(false);
                  setCreditFormError('');
                }}
                className="px-3.5 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creditSubmitting}
                className="px-4 py-2 rounded-lg bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 cursor-pointer disabled:opacity-50"
              >
                {creditSubmitting
                  ? lang === 'lo'
                    ? 'ກຳລັງບັນທຶກ...'
                    : 'Saving...'
                  : hasManagerPin
                    ? lang === 'lo'
                      ? 'ຕໍ່ໄປ (ຢືນຢັນ PIN)'
                      : 'Next (Manager PIN)'
                    : lang === 'lo'
                      ? 'ບັນທຶກບິນຕິດໜີ້'
                      : 'Save Credit Bill'}
              </button>
            </div>
          </form>
          );
        })()}
      </DraggableModal>

      {/* Void Completed History Bill Reason Modal */}
      <DraggableModal
        open={Boolean(voidReasonModal)}
        onClose={() => setVoidReasonModal(null)}
        maxWidthClass="max-w-sm"
        title={lang === 'lo' ? 'ຍົກເລີກບິນທີ່ຊຳລະແລ້ວ (Void)' : 'Void Completed Bill'}
      >
        {voidReasonModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanReason = voidReasonModal.reason.trim();
              if (!cleanReason) {
                showToast(lang === 'lo' ? 'ກະລຸນາລະບຸເຫດຜົນການຍົກເລີກບິນ' : 'Please enter void reason', 'error');
                return;
              }
              setVoidPinTarget({ order: voidReasonModal.order, reason: cleanReason });
              setVoidReasonModal(null);
            }}
            className="space-y-3"
          >
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-900 space-y-1">
              <div className="font-bold font-mono-num">{voidReasonModal.order.orderNumber}</div>
              <div>
                {lang === 'lo'
                  ? 'ການ Void ຈະຍົກເລີກບິນ, ຄືນເງິນຈາກບັນຊີ/ກະ, ແລະ ຄືນສະຕັອກວັດຖຸດິບອັດຕະໂນມັດ.'
                  : 'Voiding reverses payments/account balances and restores deducted stock.'}
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເຫດຜົນການຍົກເລີກ *' : 'Void Reason *'}
              </label>
              <input
                type="text"
                autoFocus
                required
                value={voidReasonModal.reason}
                onChange={(e) => setVoidReasonModal({ ...voidReasonModal, reason: e.target.value })}
                placeholder={lang === 'lo' ? 'ຕົວຢ່າງ: ຄີບິນຜິດ...' : 'e.g. Wrong bill entry...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidReasonModal(null)}
                className="px-3.5 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-red-700 text-white text-xs font-bold hover:bg-red-800 cursor-pointer"
              >
                {lang === 'lo' ? 'ຕໍ່ໄປ (ຢືນຢັນ PIN)' : 'Next (Manager PIN)'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* PIN Dialogs */}
      <PinVerifyModal
        open={showDiscountPinModal}
        title={lang === 'lo' ? 'ປົດລັອກສ່ວນຫຼຸດເພີ່ມເຕີມ' : 'Unlock Manual Discount'}
        description={
          activeOrder
            ? `${activeOrder.orderNumber} · ${lang === 'lo' ? 'ໃສ່ PIN ເພື່ອແກ້ໄຂສ່ວນຫຼຸດດ້ວຍມື' : 'Enter PIN to edit manual discount'}`
            : undefined
        }
        confirmLabel={lang === 'lo' ? 'ປົດລັອກ' : 'Unlock'}
        onCancel={() => setShowDiscountPinModal(false)}
        onSuccess={() => {
          setDiscountPinUnlocked(true);
          setShowDiscountPinModal(false);
        }}
      />

      <PinVerifyModal
        open={creditPinOpen && Boolean(activeOrder)}
        title={lang === 'lo' ? 'ຢືນຢັນບິນຕິດໜີ້ / ຈ່າຍພາຍຫຼັງ' : 'Authorize Credit / Pay Later Bill'}
        description={
          activeOrder
            ? `${activeOrder.orderNumber} · ${creditCustomerName} (${formatMoney(activeOrder.dueAmount, activeOrder.currency)})`
            : undefined
        }
        confirmLabel={lang === 'lo' ? 'ບັນທຶກບິນຕິດໜີ້' : 'Approve Credit Bill'}
        onCancel={() => setCreditPinOpen(false)}
        onSuccess={async () => {
          if (!activeOrder) return;
          try {
            await recordCreditOrder({
              order: activeOrder,
              customerName: creditCustomerName.trim() || draftCustomerName.trim() || activeOrder.customerName || 'Credit Customer',
              customerPhone: creditCustomerPhone.trim(),
              dueDate: creditDueDate,
              note: creditNote.trim(),
              authorizedBy: firebaseUser?.email || 'manager',
            });
            setCreditPinOpen(false);
            resetPosToDefaultDineIn();
          } catch (err) {
            showToast(formatFirestoreErrorMessage(err, lang), 'error');
          }
        }}
      />

      <PinVerifyModal
        open={Boolean(voidPinTarget)}
        title={lang === 'lo' ? 'ຢືນຢັນ PIN ເພື່ອ Void ບິນ' : 'Authorize Bill Void'}
        description={
          voidPinTarget ? `${voidPinTarget.order.orderNumber} · ${voidPinTarget.reason}` : undefined
        }
        confirmLabel={lang === 'lo' ? 'ຢືນຢັນ Void ບິນ' : 'Void Bill'}
        onCancel={() => setVoidPinTarget(null)}
        onSuccess={async () => {
          if (!voidPinTarget) return;
          const voidedId = voidPinTarget.order.id;
          try {
            await voidCompletedOrder(
              voidPinTarget.order,
              voidPinTarget.reason,
              firebaseUser?.email || 'manager',
            );
            if (activeOrderId === voidedId) {
              setActiveOrderId(null);
              setSelectedTableId('');
              setDraftCustomerId('');
              setDraftCustomerName('');
              setDraftCustomerPhone('');
              setDiscountInput('0');
              setIsBillVisible(false);
            }
            setVoidPinTarget(null);
          } catch (err) {
            showToast(formatFirestoreErrorMessage(err, lang), 'error');
          }
        }}
      />
    </div>
  );
}
