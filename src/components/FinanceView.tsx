import { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Clock, Download, Edit2, FileText, Lock, PiggyBank, Plus, Receipt, RotateCcw, ShoppingBag, Trash2, TrendingUp, Unlock, Wallet } from 'lucide-react';
import {
  labelAccountType,
  labelExpenseCategory,
  labelOrderType,
  labelPaymentMethod,
  labelPaymentStatus,
  labelShiftStatus,
  labelTableName,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import type { Account, CashShift, CurrencyCode, Expense, ExpenseCategory, Order, Payment } from '../types/cafe';
import { convertCurrency, formatDateDMY, formatDateTime, formatMoney, makeId, toLocalYMD } from '../utils/cafeMath';
import { buildCsvContent, downloadCsvFile } from '../utils/csvHelper';
import { computeConsolidatedToBuyAlerts, formatBaseUnitLabel } from '../utils/inventoryAlerts';
import { translateEnglishToLao, translateLaoToEnglish } from '../utils/laoTranslator';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { PinVerifyModal } from './PinVerifyModal';

export function FinanceView() {
  const {
    lang,
    can,
    selectedBranchId,
    effectiveBranchId,
    branches,
    accessibleBranches,
    orders,
    onlineOrders,
    payments,
    accounts,
    cashShifts,
    expenses,
    ingredients,
    recipes,
    products,
    settings,
    saveAccount,
    deleteAccount,
    openCashShift,
    updateCashShift,
    deleteCashShift,
    closeCashShift,
    firebaseUser,
    verifyManualPayment,
    updatePayment,
    deletePayment,
    refundOrderPayment,
    settleCreditOrder,
    voidCompletedOrder,
    recordExpense,
    updateExpense,
    deleteExpense,
    markIngredientsRestocked,
    setPrintModal,
    confirm,
    showToast,
  } = useCafe();

  const canCreate = can('finance', 'create') || can('finance', 'edit');
  const canEdit = can('finance', 'edit') || can('finance', 'create');
  const canDelete = can('finance', 'delete') || can('finance', 'edit');
  const canApprove = can('finance', 'approve');
  const [tab, setTab] = useState<'overview' | 'shifts' | 'payments' | 'credit' | 'expenses'>('overview');

  const activeBranchId = selectedBranchId === 'all' ? effectiveBranchId : selectedBranchId;
  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;
  const branchNameOf = (bId: string) => {
    const b = branches.find((x) => x.id === bId);
    return b ? (lang === 'lo' ? b.nameLo : b.name) : bId;
  };

  // Account modal state
  const [editingAcc, setEditingAcc] = useState<(Account & { isNew?: boolean }) | null>(null);

  // Cash shift modals state
  const [openShiftModal, setOpenShiftModal] = useState(false);
  const [shiftBranchId, setShiftBranchId] = useState(activeBranchId);
  const [shiftAccId, setShiftAccId] = useState('');
  const [shiftDate, setShiftDate] = useState(() => toLocalYMD());
  const [shiftMonth, setShiftMonth] = useState(() => toLocalYMD().slice(0, 7));
  const [openingFloat, setOpeningFloat] = useState(500000);
  const [openShiftNote, setOpenShiftNote] = useState('');

  const [editingShift, setEditingShift] = useState<{
    shift: CashShift;
    branchId: string;
    accountId: string;
    shiftDate: string;
    shiftMonth: string;
    openingFloat: number;
    cashIn: number;
    cashOut: number;
    expectedCash: number;
    countedCash: number;
    status: CashShift['status'];
    note: string;
  } | null>(null);

  const [closingShift, setClosingShift] = useState<CashShift | null>(null);
  const [countedCash, setCountedCash] = useState(0);
  const [closeNote, setCloseNote] = useState('');

  // Payment edit modal state
  const [editingPayment, setEditingPayment] = useState<{
    payment: Payment;
    accountId: string;
    method: Payment['method'];
    currency: CurrencyCode;
    amount: number;
    reference: string;
    status: Payment['status'];
  } | null>(null);

  // Expense modal state
  const [expenseModal, setExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expBranchId, setExpBranchId] = useState(activeBranchId);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('electricity');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState(0);
  const [expCurrency, setExpCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [expAccountId, setExpAccountId] = useState('');
  const [expMonth, setExpMonth] = useState(() => toLocalYMD().slice(0, 7));
  const [expPaidDate, setExpPaidDate] = useState(() => toLocalYMD());
  const [selectedRestockIds, setSelectedRestockIds] = useState<string[]>([]);

  // Payment verification (QR / Transfer) filters
  const [payPeriodMode, setPayPeriodMode] = useState<'all' | 'daily' | 'monthly' | 'yearly'>('all');
  const [payFilterDate, setPayFilterDate] = useState(() => toLocalYMD());
  const [payFilterMonth, setPayFilterMonth] = useState(() => String(new Date().getMonth() + 1).padStart(2, '0'));
  const [payFilterYear, setPayFilterYear] = useState(() => String(new Date().getFullYear()));

  // Settle Credit & PIN Void state
  const [settlingCreditOrder, setSettlingCreditOrder] = useState<Order | null>(null);
  const [settleAccId, setSettleAccId] = useState('');
  const [settleMethod, setSettleMethod] = useState<'cash' | 'bank_transfer' | 'qr'>('cash');
  const [settleCurrency, setSettleCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [settleAmount, setSettleAmount] = useState(0);
  const [settleRef, setSettleRef] = useState('');
  const [settleSubmitting, setSettleSubmitting] = useState(false);

  const [voidReasonTarget, setVoidReasonTarget] = useState<{ order: Order; reason: string } | null>(null);
  const [pinVoidOrder, setPinVoidOrder] = useState<{ order: Order; reason: string } | null>(null);

  const pnl = useMemo(() => {
    const valid = orders.filter((o) => o.status !== 'cancelled' && branchFilter(o.branchId));
    let netSales = 0;
    let actualReceived = 0;
    let dueReceivables = 0;
    let cogs = 0;
    for (const o of valid) {
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      actualReceived += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      dueReceivables += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;
    }
    const expTotal = expenses.filter((e) => branchFilter(e.branchId)).reduce((s, e) => s + (e.baseAmount || 0), 0);
    const grossProfit = netSales - cogs;
    const netProfit = grossProfit - expTotal;
    return { netSales, actualReceived, dueReceivables, cogs, grossProfit, expTotal, netProfit };
  }, [expenses, orders, selectedBranchId, settings.baseCurrency]);

  const visibleAccounts = useMemo(() => accounts.filter((a) => branchFilter(a.branchId)), [accounts, selectedBranchId]);
  const visibleShifts = useMemo(
    () => cashShifts.filter((s) => branchFilter(s.branchId)).sort((a, b) => b.openedAtMs - a.openedAtMs),
    [cashShifts, selectedBranchId],
  );
  const visiblePayments = useMemo(
    () => payments.filter((p) => branchFilter(p.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [payments, selectedBranchId],
  );

  const availablePayYears = useMemo(() => {
    const years = new Set<string>();
    const currYear = new Date().getFullYear();
    for (let y = currYear - 2; y <= currYear + 1; y++) years.add(String(y));
    for (const p of visiblePayments) {
      years.add(String(new Date(p.createdAtMs).getFullYear()));
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [visiblePayments]);

  const filteredPayments = useMemo(() => {
    return visiblePayments.filter((p) => {
      if (payPeriodMode === 'all') return true;
      const d = new Date(p.createdAtMs);
      const yyyy = String(d.getFullYear());
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      if (payPeriodMode === 'daily') return `${yyyy}-${mm}-${dd}` === payFilterDate;
      if (payPeriodMode === 'monthly') return yyyy === payFilterYear && mm === payFilterMonth;
      if (payPeriodMode === 'yearly') return yyyy === payFilterYear;
      return true;
    });
  }, [payFilterDate, payFilterMonth, payFilterYear, payPeriodMode, visiblePayments]);

  const filteredPaymentsStats = useMemo(() => {
    let verifiedBase = 0;
    let pendingCount = 0;
    for (const p of filteredPayments) {
      if (p.status === 'pending_verification') pendingCount++;
      if (p.status === 'verified') {
        verifiedBase += convertCurrency(p.amount, p.currency, settings.baseCurrency, settings.exchangeRates);
      }
    }
    return { count: filteredPayments.length, verifiedBase, pendingCount };
  }, [filteredPayments, settings.baseCurrency, settings.exchangeRates]);

  const pendingVerificationCount = visiblePayments.filter((p) => p.status === 'pending_verification').length;
  const visibleExpenses = useMemo(
    () => expenses.filter((e) => branchFilter(e.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [expenses, selectedBranchId],
  );
  const consolidatedAlerts = useMemo(
    () =>
      computeConsolidatedToBuyAlerts({
        ingredients,
        recipes,
        products,
        selectedBranchId,
        branches: accessibleBranches,
        orders,
      }),
    [accessibleBranches, ingredients, orders, products, recipes, selectedBranchId],
  );
  const toBuyIngredients = consolidatedAlerts.toBuyIngredients;
  const todayExpensesSummary = useMemo(() => {
    const today = toLocalYMD();
    const list = visibleExpenses.filter((e) => (e.paidDate || toLocalYMD(e.createdAtMs)) === today);
    const total = list.reduce((s, e) => s + (e.baseAmount || 0), 0);
    const market = list
      .filter((e) => e.category === 'ingredients')
      .reduce((s, e) => s + (e.baseAmount || 0), 0);
    return { today, count: list.length, total, market };
  }, [visibleExpenses]);

  const creditOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            branchFilter(o.branchId) &&
            o.status !== 'cancelled' &&
            (o.paymentStatus === 'credit' || (o.status === 'completed' && o.dueAmount > 0.01)),
        )
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [orders, selectedBranchId],
  );

  const creditTotalBase = useMemo(
    () =>
      creditOrders.reduce(
        (sum, o) => sum + convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot),
        0,
      ),
    [creditOrders, settings.baseCurrency],
  );

  const openSettleCreditDialog = (ord: Order) => {
    const branchAcc =
      accounts.find((a) => a.branchId === ord.branchId && a.type === 'cash_drawer') ||
      accounts.find((a) => a.branchId === ord.branchId) ||
      visibleAccounts[0] ||
      accounts[0];
    setSettlingCreditOrder(ord);
    setSettleAccId(branchAcc?.id || '');
    setSettleMethod('cash');
    setSettleCurrency(ord.currency);
    setSettleAmount(ord.dueAmount);
    setSettleRef('');
  };

  const handleViewPaymentBill = (p: Payment) => {
    const ord = orders.find((o) => o.id === p.orderId);
    if (ord) {
      setPrintModal({
        kind: 'receipt',
        title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${ord.orderNumber}`,
        order: ord,
      });
      return;
    }
    const onl = onlineOrders.find((o) => o.linkedOrderId === p.orderId || o.orderNumber === p.orderNumber);
    if (onl) {
      const paidVal = onl.paymentStatus === 'verified' ? onl.netTotal : p.amount;
      const syntheticOrder: Order = {
        id: onl.linkedOrderId || onl.id,
        orderNumber: onl.orderNumber,
        branchId: onl.branchId,
        source: 'online',
        orderType: onl.orderType === 'pickup' ? 'takeaway' : 'delivery',
        customerName: onl.customerName,
        customerPhone: onl.customerPhone,
        deliveryAddress: onl.deliveryAddress,
        items: onl.items,
        currency: onl.currency,
        exchangeRatesSnapshot: onl.exchangeRatesSnapshot,
        subtotal: onl.subtotal,
        discountAmount: 0,
        serviceChargeAmount: 0,
        taxAmount: 0,
        netTotal: onl.netTotal,
        paidAmount: paidVal,
        dueAmount: Math.max(0, onl.netTotal - paidVal),
        cogsCost: 0,
        status: onl.status === 'completed' ? 'completed' : 'sent',
        paymentStatus: onl.paymentStatus === 'verified' ? 'paid' : 'pending_verification',
        createdByUid: p.createdByUid,
        createdAtMs: onl.createdAtMs,
      };
      setPrintModal({
        kind: 'receipt',
        title: `${lang === 'lo' ? 'ໃບບິນອອນລາຍ' : 'Online Receipt'} · ${onl.orderNumber}`,
        order: syntheticOrder,
      });
      return;
    }

    const fallbackOrder: Order = {
      id: p.orderId,
      orderNumber: p.orderNumber,
      branchId: p.branchId,
      source: 'pos',
      orderType: 'dine_in',
      items: [
        {
          lineId: p.id,
          productId: p.orderId,
          name: `${labelPaymentMethod(lang, p.method)} (${p.orderNumber})`,
          nameLo: `ຊຳລະຜ່ານ ${labelPaymentMethod(lang, p.method)} (${p.orderNumber})`,
          station: 'bar',
          qty: 1,
          unitPrice: convertCurrency(p.amount, p.currency, settings.baseCurrency, settings.exchangeRates),
          modifierDelta: 0,
          modifiers: [],
          note: p.reference || '',
          sentToKitchen: true,
          cogsPerUnit: 0,
        },
      ],
      currency: p.currency,
      exchangeRatesSnapshot: settings.exchangeRates,
      subtotal: p.amount,
      discountAmount: 0,
      serviceChargeAmount: 0,
      taxAmount: 0,
      netTotal: p.amount,
      paidAmount: p.status === 'verified' ? p.amount : 0,
      dueAmount: p.status === 'verified' ? 0 : p.amount,
      cogsCost: 0,
      status: p.status === 'verified' ? 'completed' : 'open',
      paymentStatus: p.status === 'verified' ? 'paid' : 'pending_verification',
      createdByUid: p.createdByUid,
      createdAtMs: p.createdAtMs,
    };
    setPrintModal({
      kind: 'receipt',
      title: `${lang === 'lo' ? 'ໃບບິນ' : 'Receipt'} · ${p.orderNumber}`,
      order: fallbackOrder,
    });
  };

  const handleExportFinanceCsv = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    if (tab === 'overview') {
      const headers = [
        'Branch',
        'Account Name (LO)',
        'Account Name (EN)',
        'Account Type',
        'Currency',
        'Initial Balance',
        'Expenses Out',
        'Remaining Balance',
      ];
      const rows = visibleAccounts.map((acc) => {
        const outflowTotal = expenses
          .filter((e) => e.accountId === acc.id)
          .reduce((s, e) => s + convertCurrency(e.amount, e.currency, acc.currency, settings.exchangeRates), 0);
        const verifiedInflow = payments
          .filter((p) => p.accountId === acc.id && p.status === 'verified')
          .reduce((s, p) => s + convertCurrency(p.amount, p.currency, acc.currency, settings.exchangeRates), 0);
        const initialBal =
          acc.initialBalance !== undefined
            ? acc.initialBalance
            : Math.max(0, acc.balance + outflowTotal - verifiedInflow);
        return [
          branchNameOf(acc.branchId),
          acc.nameLo,
          acc.name,
          labelAccountType(lang, acc.type),
          acc.currency,
          initialBal,
          outflowTotal,
          acc.balance,
        ];
      });
      const csv = buildCsvContent(headers, rows);
      downloadCsvFile(`finance-accounts-${todayStr}.csv`, csv);
      showToast(
        lang === 'lo' ? `ສົ່ງອອກ CSV ບັນຊີ (${rows.length} ລາຍການ) ສຳເລັດ` : `Exported ${rows.length} accounts to CSV`,
        'success',
      );
      return;
    }

    if (tab === 'shifts') {
      const headers = [
        'Branch',
        'Date',
        'Month',
        'Account',
        'Opened By',
        'Opened At',
        `Opening Float (${settings.baseCurrency})`,
        `Cash In (${settings.baseCurrency})`,
        `Cash Out (${settings.baseCurrency})`,
        `Expected Cash (${settings.baseCurrency})`,
        `Counted Cash (${settings.baseCurrency})`,
        `Variance (${settings.baseCurrency})`,
        'Status',
        'Note',
      ];
      const rows = visibleShifts.map((s) => {
        const sDate = s.shiftDate || toLocalYMD(s.openedAtMs);
        const sMonth = s.shiftMonth || sDate.slice(0, 7);
        const accObj = accounts.find((a) => a.id === s.accountId);
        return [
          branchNameOf(s.branchId),
          sDate,
          sMonth,
          accObj ? (lang === 'lo' ? accObj.nameLo : accObj.name) : s.accountId,
          s.openedByName,
          formatDateTime(s.openedAtMs, lang),
          s.openingFloat,
          s.cashIn || 0,
          s.cashOut || 0,
          s.expectedCash,
          s.countedCash ?? '',
          s.variance ?? '',
          labelShiftStatus(lang, s.status),
          s.note || '',
        ];
      });
      const csv = buildCsvContent(headers, rows);
      downloadCsvFile(`finance-cash-shifts-${todayStr}.csv`, csv);
      showToast(
        lang === 'lo' ? `ສົ່ງອອກ CSV ກະເງິນສົດ (${rows.length} ລາຍການ) ສຳເລັດ` : `Exported ${rows.length} cash shifts to CSV`,
        'success',
      );
      return;
    }

    if (tab === 'payments') {
      const headers = [
        'Branch',
        'Order Number',
        'Source / Table',
        'Customer',
        'Phone',
        'Date & Time',
        'Payment Method',
        'Account',
        'Currency',
        'Amount',
        `Base Amount (${settings.baseCurrency})`,
        'Reference',
        'Status',
      ];
      const rows = filteredPayments.map((p) => {
        const ord = orders.find((o) => o.id === p.orderId);
        const onl = onlineOrders.find((o) => o.linkedOrderId === p.orderId || o.orderNumber === p.orderNumber);
        const sourceLabel = ord?.tableName
          ? `${labelTableName(lang, ord.tableName)} · ${labelOrderType(lang, ord.orderType)}`
          : ord
            ? `${labelOrderType(lang, ord.orderType)}${ord.source === 'online' ? ' (Online)' : ''}`
            : onl
              ? `${labelOrderType(lang, onl.orderType)} (Online)`
              : 'POS';
        const payAcc = accounts.find((a) => a.id === p.accountId);
        return [
          branchNameOf(p.branchId),
          p.orderNumber,
          sourceLabel,
          ord?.customerName || onl?.customerName || '',
          ord?.customerPhone || onl?.customerPhone || '',
          formatDateTime(p.createdAtMs, lang),
          labelPaymentMethod(lang, p.method),
          payAcc ? (lang === 'lo' ? payAcc.nameLo : payAcc.name) : p.accountId,
          p.currency,
          p.amount,
          p.baseAmount,
          p.reference || '',
          labelPaymentStatus(lang, p.status),
        ];
      });
      const csv = buildCsvContent(headers, rows);
      downloadCsvFile(`finance-payments-${todayStr}.csv`, csv);
      showToast(
        lang === 'lo' ? `ສົ່ງອອກ CSV ການຊຳລະເງິນ (${rows.length} ລາຍການ) ສຳເລັດ` : `Exported ${rows.length} payment records to CSV`,
        'success',
      );
      return;
    }

    if (tab === 'credit') {
      const headers = [
        'Branch',
        'Order Number',
        'Customer Name',
        'Phone',
        'Created At',
        'Due Date',
        'Note',
        'Currency',
        'Net Total',
        'Paid',
        'Balance Due',
      ];
      const rows = creditOrders.map((o) => [
        branchNameOf(o.branchId),
        o.orderNumber,
        o.creditCustomerName || o.customerName || '',
        o.creditCustomerPhone || o.customerPhone || '',
        formatDateTime(o.createdAtMs, lang),
        o.creditDueDate || '',
        o.creditNote || '',
        o.currency,
        o.netTotal,
        o.paidAmount,
        o.dueAmount,
      ]);
      const csv = buildCsvContent(headers, rows);
      downloadCsvFile(`finance-credit-bills-${todayStr}.csv`, csv);
      showToast(
        lang === 'lo' ? `ສົ່ງອອກ CSV ໜີ້ຄ້າງຊຳລະ (${rows.length} ລາຍການ) ສຳເລັດ` : `Exported ${rows.length} credit bills to CSV`,
        'success',
      );
      return;
    }

    const headers = [
      'Branch',
      'Paid Date',
      'For Month',
      'Category',
      'Description',
      'Account',
      'Currency',
      'Amount',
      `Base Amount (${settings.baseCurrency})`,
    ];
    const rows = visibleExpenses.map((e) => {
      const acc = accounts.find((a) => a.id === e.accountId);
      return [
        branchNameOf(e.branchId),
        e.paidDate || toLocalYMD(e.createdAtMs),
        e.expenseMonth || '',
        labelExpenseCategory(lang, e.category),
        e.description,
        acc ? (lang === 'lo' ? acc.nameLo : acc.name) : e.accountId,
        e.currency,
        e.amount,
        e.baseAmount,
      ];
    });
    const csv = buildCsvContent(headers, rows);
    downloadCsvFile(`finance-expenses-${todayStr}.csv`, csv);
    showToast(
      lang === 'lo' ? `ສົ່ງອອກ CSV ລາຍຈ່າຍ (${rows.length} ລາຍການ) ສຳເລັດ` : `Exported ${rows.length} expenses to CSV`,
      'success',
    );
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 xl:gap-4">
        <div className="surface-sky rounded-xl p-3 xl:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] xl:text-xs text-[#526056] min-w-0">
            <span className="leading-tight">{lang === 'lo' ? 'ຍອດຂາຍສຸດທິ' : 'Net Sales'}</span>
            <TrendingUp className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-sky-700 shrink-0" />
          </div>
          <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num break-words leading-tight">
            {formatMoney(pnl.netSales, settings.baseCurrency)}
          </div>
          <div className="text-[10.5px] xl:text-[11px] text-[#526056] mt-1 leading-tight">
            {lang === 'lo' ? 'ຕົ້ນທຶນຂາຍ:' : 'COGS:'}{' '}
            <span className="font-mono-num break-words">{formatMoney(pnl.cogs, settings.baseCurrency)}</span>
          </div>
        </div>
        <div className="surface-mint rounded-xl p-3 xl:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] xl:text-xs text-[#526056] min-w-0">
            <span className="leading-tight">{lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Actual Received'}</span>
            <Wallet className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-[#14532D] shrink-0" />
          </div>
          <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num text-[#15803D] break-words leading-tight">
            {formatMoney(pnl.actualReceived, settings.baseCurrency)}
          </div>
          <div className="text-[10.5px] xl:text-[11px] text-amber-700 mt-1 font-mono-num break-words leading-tight">
            {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Due:'} {formatMoney(pnl.dueReceivables, settings.baseCurrency)}
          </div>
        </div>
        <div className="surface-rose rounded-xl p-3 xl:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] xl:text-xs text-[#526056] min-w-0">
            <span className="leading-tight">{lang === 'lo' ? 'ລາຍຈ່າຍດຳເນີນງານ' : 'Operating Expenses'}</span>
            <Receipt className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-rose-700 shrink-0" />
          </div>
          <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num text-red-700 break-words leading-tight">
            {formatMoney(pnl.expTotal, settings.baseCurrency)}
          </div>
          <div className="text-[10.5px] xl:text-[11px] text-[#526056] mt-1 leading-tight">
            {visibleExpenses.length} {lang === 'lo' ? 'ລາຍການ' : 'items'}
          </div>
        </div>
        <div className="surface-amber rounded-xl p-3 xl:p-4 min-w-0">
          <div className="flex items-center justify-between gap-1.5 text-[11px] xl:text-xs text-[#526056] min-w-0">
            <span className="leading-tight">{lang === 'lo' ? 'ກຳໄລສຸດທິປະມານ' : 'Est. Net Profit'}</span>
            <PiggyBank className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-amber-700 shrink-0" />
          </div>
          <div className={`mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num break-words leading-tight ${pnl.netProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'}`}>
            {formatMoney(pnl.netProfit, settings.baseCurrency)}
          </div>
          <div className="text-[10.5px] xl:text-[11px] text-[#526056] mt-1 leading-tight">
            {lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ:' : 'Gross:'}{' '}
            <span className="font-mono-num break-words">{formatMoney(pnl.grossProfit, settings.baseCurrency)}</span>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap surface-card rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'overview' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ບັນຊີການເງິນ' : 'Accounts'}
          </button>
          <button
            type="button"
            onClick={() => setTab('shifts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'shifts' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ກະເງິນສົດ' : 'Cash Shifts'}
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'payments' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ຢືນຢັນໂອນ / QR' : 'Payment Verification'}
            {pendingVerificationCount > 0 ? ` (${pendingVerificationCount})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('credit')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'credit' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Wallet className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ໜີ້ຄ້າງຊຳລະ' : 'Credit Bills'}
            {creditOrders.length > 0 ? ` (${creditOrders.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('expenses')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'expenses' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ລາຍຈ່າຍ' : 'Expenses'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportFinanceCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8E5DB] bg-white text-[#14532D] hover:bg-emerald-50 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'lo' ? 'CSV Export' : 'Export CSV'}</span>
          </button>

          {canCreate && (
            <div className="flex gap-2">
              {tab === 'overview' && (
                <button
                  type="button"
                  onClick={() =>
                    setEditingAcc({
                      id: makeId('acc'),
                      branchId: activeBranchId,
                      name: '',
                      nameLo: '',
                      type: 'cash_drawer',
                      currency: settings.baseCurrency,
                      initialBalance: 0,
                      balance: 0,
                      isNew: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {lang === 'lo' ? 'ເພີ່ມບັນຊີ' : 'New Account'}
                </button>
              )}
              {tab === 'shifts' && (
                <button
                  type="button"
                  onClick={() => {
                    const today = toLocalYMD();
                    const brId = activeBranchId;
                    const cashAcc =
                      accounts.find((a) => a.branchId === brId && a.type === 'cash_drawer') ||
                      accounts.find((a) => a.branchId === brId) ||
                      visibleAccounts[0];
                    setShiftBranchId(brId);
                    setShiftAccId(cashAcc?.id || '');
                    setShiftDate(today);
                    setShiftMonth(today.slice(0, 7));
                    setOpeningFloat(500000);
                    setOpenShiftNote('');
                    setOpenShiftModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
                >
                  <Unlock className="w-4 h-4" />
                  {lang === 'lo' ? 'ເປີດກະເງິນສົດ' : 'Open Cash Shift'}
                </button>
              )}
              {tab === 'expenses' && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const today = toLocalYMD();
                      setEditingExpense(null);
                      setExpBranchId(activeBranchId);
                      setExpCategory('ingredients');
                      setExpCurrency(settings.baseCurrency);
                      setExpAccountId(visibleAccounts[0]?.id || accounts[0]?.id || '');
                      setExpAmount(0);
                      setExpDesc(lang === 'lo' ? 'ຊື້ເຄື່ອງສົດ / ວັດຖຸດິບເຂົ້າຮ້ານປະຈຳວັນ' : 'Daily Market & Ingredient Purchase');
                      setExpMonth(today.slice(0, 7));
                      setExpPaidDate(today);
                      setSelectedRestockIds(toBuyIngredients.map((i) => i.ingredient.id));
                      setExpenseModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#14532D] bg-white text-[#14532D] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {lang === 'lo' ? 'ຊື້ເຄື່ອງເຂົ້າຮ້ານປະຈຳວັນ' : 'Daily Market Purchase'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const today = toLocalYMD();
                      setEditingExpense(null);
                      setExpBranchId(activeBranchId);
                      setExpCategory('electricity');
                      setExpCurrency(settings.baseCurrency);
                      setExpAccountId(visibleAccounts[0]?.id || accounts[0]?.id || '');
                      setExpAmount(0);
                      setExpDesc('');
                      setExpMonth(today.slice(0, 7));
                      setExpPaidDate(today);
                      setSelectedRestockIds([]);
                      setExpenseModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    {lang === 'lo' ? 'ບັນທຶກລາຍຈ່າຍ' : 'Record Expense'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Accounts Tab */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 xl:gap-4">
          {visibleAccounts.map((acc) => {
            const branch = branches.find((b) => b.id === acc.branchId);
            const outflowTotal = expenses
              .filter((e) => e.accountId === acc.id)
              .reduce((s, e) => s + convertCurrency(e.amount, e.currency, acc.currency, settings.exchangeRates), 0);
            const verifiedInflow = payments
              .filter((p) => p.accountId === acc.id && p.status === 'verified')
              .reduce((s, p) => s + convertCurrency(p.amount, p.currency, acc.currency, settings.exchangeRates), 0);
            const initialBal =
              acc.initialBalance !== undefined
                ? acc.initialBalance
                : Math.max(0, acc.balance + outflowTotal - verifiedInflow);

            return (
              <div key={acc.id} className="bg-white border border-[#E5DFD3] rounded-xl p-3.5 xl:p-5 flex flex-col justify-between gap-2.5 xl:gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[11px] xl:text-xs text-[#526056] min-w-0">
                    <span className="font-mono-num truncate">{labelAccountType(lang, acc.type)}</span>
                    <span className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] font-semibold text-[#1A241E] shrink-0 whitespace-nowrap">
                      {branch ? (lang === 'lo' ? branch.nameLo : branch.name) : acc.branchId}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm xl:text-base font-bold text-[#1A241E] break-words">
                    {lang === 'lo' ? acc.nameLo : acc.name}
                  </div>
                </div>

                {/* Breakdown: Initial Balance, Outflow/Expenses, Remaining */}
                <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 xl:p-3 space-y-1.5 text-xs min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[#526056] min-w-0">
                      {lang === 'lo' ? 'ເງິນທີ່ຕັ້ງເບື້ອງຕົ້ນ:' : 'Initial Balance:'}
                    </span>
                    <span className="font-mono-num font-semibold text-[#1A241E] shrink-0 text-right">
                      {formatMoney(initialBal, acc.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[#526056] min-w-0">
                      {lang === 'lo' ? 'ລາຍຈ່າຍອອກ:' : 'Expenses Out:'}
                    </span>
                    <span className="font-mono-num font-semibold text-red-700 shrink-0 text-right">
                      -{formatMoney(outflowTotal, acc.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E5DFD3] min-w-0">
                    <span className="font-bold text-[#14532D] min-w-0">
                      {lang === 'lo' ? 'ຄົງເຫຼືອ:' : 'Remaining:'}
                    </span>
                    <span className="text-sm xl:text-base font-bold font-mono-num text-[#14532D] shrink-0 text-right">
                      {formatMoney(acc.balance, acc.currency)}
                    </span>
                  </div>
                </div>

                {(canEdit || canDelete) && (
                  <div className="flex items-center justify-end gap-2 pt-1">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => setEditingAcc(acc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#14532D] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirm({
                            title: lang === 'lo' ? 'ຢືນຢັນການລົບບັນຊີ' : 'Confirm Delete Account',
                            message: lang === 'lo' ? acc.nameLo : acc.name,
                            confirmLabel: lang === 'lo' ? 'ລົບບັນຊີ' : 'Delete',
                            danger: true,
                          });
                          if (ok) await deleteAccount(acc);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {lang === 'lo' ? 'ລົບ' : 'Delete'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Cash Shifts Tab */}
      {tab === 'shifts' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີ / ເດືອນ' : 'Date / Month'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຜູ້ເປີດກະ / ເວລາ' : 'Opened By'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ເງິນຕັ້ງຕົ້ນ' : 'Float'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ເງິນທີ່ຄວນມີ' : 'Expected'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ນັບຈິງ' : 'Counted'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຜົນຕ່າງ' : 'Variance'}</th>
                <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                {(canEdit || canDelete) && (
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                )}
              </tr>
            </thead>
            <tbody>
              {visibleShifts.length === 0 ? (
                <tr>
                  <td colSpan={canEdit || canDelete ? 9 : 8} className="px-4 py-8 text-center text-xs text-[#526056]">
                    {lang === 'lo' ? 'ຍັງບໍ່ມີຂໍ້ມູນກະເງິນສົດ.' : 'No cash shift records.'}
                  </td>
                </tr>
              ) : (
                visibleShifts.map((s) => {
                  const sDate = s.shiftDate || toLocalYMD(s.openedAtMs);
                  const sMonth = s.shiftMonth || sDate.slice(0, 7);
                  const accObj = accounts.find((a) => a.id === s.accountId);
                  return (
                    <tr key={s.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                      <td className="px-4 py-3 font-semibold text-[#1A241E] whitespace-nowrap">
                        {branchNameOf(s.branchId)}
                      </td>
                      <td className="px-4 py-3 font-mono-num whitespace-nowrap">
                        <div className="font-semibold text-[#1A241E]">{formatDateDMY(sDate)}</div>
                        <div className="text-[11px] text-[#14532D] font-semibold">{sMonth}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{s.openedByName}</div>
                        {accObj && (
                          <div className="text-[11px] text-[#526056]">{lang === 'lo' ? accObj.nameLo : accObj.name}</div>
                        )}
                        <div className="text-[11px] text-[#526056] font-mono-num">
                          {formatDateTime(s.openedAtMs, lang)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                        {formatMoney(s.openingFloat, settings.baseCurrency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-semibold whitespace-nowrap">
                        {formatMoney(s.expectedCash, settings.baseCurrency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                        {s.countedCash !== undefined ? formatMoney(s.countedCash, settings.baseCurrency) : '—'}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono-num font-bold whitespace-nowrap ${
                          (s.variance || 0) === 0 ? 'text-[#15803D]' : 'text-red-700'
                        }`}
                      >
                        {s.variance !== undefined ? formatMoney(s.variance, settings.baseCurrency) : '—'}
                      </td>
                      <td className="px-4 py-3 text-center text-xs font-semibold font-mono-num whitespace-nowrap">
                        {labelShiftStatus(lang, s.status)}
                      </td>
                      {(canEdit || canDelete) && (
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {s.status === 'open' && canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  setClosingShift(s);
                                  setCountedCash(s.expectedCash);
                                  setCloseNote('');
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ປິດກະ' : 'Close'}
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingShift({
                                    shift: s,
                                    branchId: s.branchId,
                                    accountId: s.accountId,
                                    shiftDate: sDate,
                                    shiftMonth: sMonth,
                                    openingFloat: s.openingFloat,
                                    cashIn: s.cashIn || 0,
                                    cashOut: s.cashOut || 0,
                                    expectedCash: s.expectedCash,
                                    countedCash: s.countedCash ?? s.expectedCash,
                                    status: s.status,
                                    note: s.note || '',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#14532D] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: lang === 'lo' ? 'ຢືນຢັນການລົບກະເງິນສົດ' : 'Confirm Delete Cash Shift',
                                    message: `${branchNameOf(s.branchId)} · ${formatDateDMY(sDate)} (${s.openedByName})`,
                                    confirmLabel: lang === 'lo' ? 'ລົບ' : 'Delete',
                                    danger: true,
                                  });
                                  if (ok) await deleteCashShift(s);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ລົບ' : 'Delete'}
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Payment Verification & Refund Tab */}
      {tab === 'payments' && (
        <div className="space-y-3">
          {/* Period Filter Toolbar */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-1">
                {(
                  [
                    { id: 'all', lo: 'ທັງໝົດ', en: 'All' },
                    { id: 'daily', lo: 'ລາຍວັນ', en: 'Daily' },
                    { id: 'monthly', lo: 'ລາຍເດືອນ', en: 'Monthly' },
                    { id: 'yearly', lo: 'ລາຍປີ', en: 'Yearly' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setPayPeriodMode(mode.id)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                      payPeriodMode === mode.id
                        ? 'bg-[#14532D] text-white'
                        : 'text-[#526056] hover:text-[#1A241E]'
                    }`}
                  >
                    {lang === 'lo' ? mode.lo : mode.en}
                  </button>
                ))}
              </div>

              {payPeriodMode === 'daily' && (
                <input
                  type="date"
                  value={payFilterDate}
                  onChange={(e) => setPayFilterDate(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
                />
              )}

              {payPeriodMode === 'monthly' && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={payFilterMonth}
                    onChange={(e) => setPayFilterMonth(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold text-[#1A241E]"
                  >
                    {[
                      { v: '01', lo: 'ເດືອນ 1 (ມັງກອນ)', en: 'Jan (01)' },
                      { v: '02', lo: 'ເດືອນ 2 (ກຸມພາ)', en: 'Feb (02)' },
                      { v: '03', lo: 'ເດືອນ 3 (ມີນາ)', en: 'Mar (03)' },
                      { v: '04', lo: 'ເດືອນ 4 (ເມສາ)', en: 'Apr (04)' },
                      { v: '05', lo: 'ເດືອນ 5 (ພຶດສະພາ)', en: 'May (05)' },
                      { v: '06', lo: 'ເດືອນ 6 (ມິຖຸນາ)', en: 'Jun (06)' },
                      { v: '07', lo: 'ເດືອນ 7 (ກໍລະກົດ)', en: 'Jul (07)' },
                      { v: '08', lo: 'ເດືອນ 8 (ສິງຫາ)', en: 'Aug (08)' },
                      { v: '09', lo: 'ເດືອນ 9 (ກັນຍາ)', en: 'Sep (09)' },
                      { v: '10', lo: 'ເດືອນ 10 (ຕຸລາ)', en: 'Oct (10)' },
                      { v: '11', lo: 'ເດືອນ 11 (ພະຈິກ)', en: 'Nov (11)' },
                      { v: '12', lo: 'ເດືອນ 12 (ທັນວາ)', en: 'Dec (12)' },
                    ].map((m) => (
                      <option key={m.v} value={m.v}>
                        {lang === 'lo' ? m.lo : m.en}
                      </option>
                    ))}
                  </select>
                  <select
                    value={payFilterYear}
                    onChange={(e) => setPayFilterYear(e.target.value)}
                    className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
                  >
                    {availablePayYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {payPeriodMode === 'yearly' && (
                <select
                  value={payFilterYear}
                  onChange={(e) => setPayFilterYear(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
                >
                  {availablePayYears.map((y) => (
                    <option key={y} value={y}>
                      {lang === 'lo' ? `ປີ ${y}` : y}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="text-[#526056]">
                {lang === 'lo' ? 'ສະແດງ:' : 'Showing:'}{' '}
                <strong className="font-mono-num text-[#1A241E]">{filteredPaymentsStats.count}</strong>{' '}
                {lang === 'lo' ? 'ລາຍການ' : 'records'}
              </span>
              {filteredPaymentsStats.pendingCount > 0 && (
                <span className="text-amber-700 font-semibold font-mono-num">
                  {lang === 'lo' ? 'ລໍຖ້າຢືນຢັນ:' : 'Pending:'} {filteredPaymentsStats.pendingCount}
                </span>
              )}
              <span className="text-[#15803D] font-bold font-mono-num">
                {lang === 'lo' ? 'ຍອດຢືນຢັນແລ້ວ:' : 'Verified Total:'}{' '}
                {formatMoney(filteredPaymentsStats.verifiedBase, settings.baseCurrency)}
              </span>
            </div>
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈາກໂຕະ / ປະເພດ' : 'Table / Type'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເລກບິນ' : 'Order'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີ ແລະ ເວລາຈ່າຍ' : 'Date & Time'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊ່ອງທາງ / ອ້າງອີງ' : 'Method / Ref'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈຳນວນເງິນ' : 'Amount'}</th>
                  <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#526056]">
                      {lang === 'lo' ? 'ບໍ່ມີລາຍການຊຳລະເງິນໃນຊ່ວງເວລາທີ່ເລືອກ.' : 'No payment records in selected period.'}
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => {
                    const ord = orders.find((o) => o.id === p.orderId);
                    const onl = onlineOrders.find(
                      (o) => o.linkedOrderId === p.orderId || o.orderNumber === p.orderNumber,
                    );
                    const sourceLabel = ord?.tableName
                      ? `${labelTableName(lang, ord.tableName)} · ${labelOrderType(lang, ord.orderType)}`
                      : ord
                        ? `${labelOrderType(lang, ord.orderType)}${ord.source === 'online' ? ` · ${lang === 'lo' ? 'ອອນລາຍ' : 'Online'}` : ''}`
                        : onl
                          ? `${onl.orderType === 'pickup' ? (lang === 'lo' ? 'ກັບບ້ານ (ຮັບຢູ່ຮ້ານ)' : 'Pickup') : labelOrderType(lang, 'delivery')} · ${lang === 'lo' ? 'ອອນລາຍ' : 'Online'}`
                          : lang === 'lo'
                            ? 'ໜ້າຮ້ານ POS'
                            : 'POS';
                    const guestName = ord?.customerName || onl?.customerName || '';
                    const guestPhone = ord?.customerPhone || onl?.customerPhone || '';
                    const payAcc = accounts.find((a) => a.id === p.accountId);
                    return (
                      <tr key={p.id} className="border-b border-[#E5DFD3] last:border-0">
                        <td className="px-4 py-3 text-xs font-semibold text-[#1A241E] whitespace-nowrap">
                          {branchNameOf(p.branchId)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-bold text-[#14532D]">{sourceLabel}</div>
                          {(guestName || guestPhone) && (
                            <div className="text-[11px] text-[#526056]">
                              {guestName} {guestPhone ? `· ${guestPhone}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono-num font-bold text-xs">{p.orderNumber}</td>
                        <td className="px-4 py-3 text-xs font-mono-num text-[#526056] whitespace-nowrap">
                          {formatDateTime(p.createdAtMs, lang)}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="font-semibold">{labelPaymentMethod(lang, p.method)}</span>
                          {payAcc && (
                            <div className="text-[11px] text-[#526056]">
                              {lang === 'lo' ? payAcc.nameLo : payAcc.name}
                            </div>
                          )}
                          {p.reference && (
                            <div className="text-[#526056] font-mono-num text-[11px]">
                              {lang === 'lo' ? 'ອ້າງອີງ:' : 'Ref:'} {p.reference}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold whitespace-nowrap">
                          {formatMoney(p.amount, p.currency)}
                        </td>
                        <td className="px-4 py-3 text-center text-xs font-semibold whitespace-nowrap">
                          <span
                            className={
                              p.status === 'verified'
                                ? 'text-[#15803D]'
                                : p.status === 'refunded'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                            }
                          >
                            {labelPaymentStatus(lang, p.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleViewPaymentBill(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] text-xs font-semibold hover:border-[#14532D] hover:text-[#14532D] cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {lang === 'lo' ? 'ເບິ່ງບິນ' : 'View'}
                            </button>
                            {canApprove && p.status === 'pending_verification' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await verifyManualPayment(p);
                                  } catch (err) {
                                    showToast(formatFirestoreErrorMessage(err, lang), 'error');
                                  }
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ຢືນຢັນເງິນເຂົ້າ' : 'Verify'}
                              </button>
                            )}
                            {canApprove && p.status === 'verified' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: lang === 'lo' ? 'ຢືນຢັນການຄືນເງິນ' : 'Confirm Payment Refund',
                                    message: `${p.orderNumber}: ${formatMoney(p.amount, p.currency)}`,
                                    danger: true,
                                  });
                                  if (ok) await refundOrderPayment(p);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-50 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                {lang === 'lo' ? 'ຄືນເງິນ' : 'Refund'}
                              </button>
                            )}
                            {canApprove && ord && ord.status === 'completed' && (
                              <button
                                type="button"
                                onClick={() => setVoidReasonTarget({ order: ord, reason: '' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 bg-red-50 text-red-800 text-xs font-semibold hover:bg-red-100 cursor-pointer"
                              >
                                <Ban className="w-3 h-3" />
                                {lang === 'lo' ? 'ຍົກເລີກບິນ' : 'Void'}
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingPayment({
                                    payment: p,
                                    accountId: p.accountId,
                                    method: p.method,
                                    currency: p.currency,
                                    amount: p.amount,
                                    reference: p.reference || '',
                                    status: p.status,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#14532D] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: lang === 'lo' ? 'ຢືນຢັນການລົບລາຍການຊຳລະເງິນ' : 'Confirm Delete Payment',
                                    message: `${branchNameOf(p.branchId)} · ${p.orderNumber}: ${formatMoney(p.amount, p.currency)}`,
                                    confirmLabel: lang === 'lo' ? 'ລົບ' : 'Delete',
                                    danger: true,
                                  });
                                  if (ok) await deletePayment(p);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ລົບ' : 'Delete'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Credit Receivable Tab */}
      {tab === 'credit' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E5DFD3] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <span className="text-[#526056]">{lang === 'lo' ? 'ບິນຕິດໜີ້ຄ້າງຊຳລະ:' : 'Open Credit Bills:'} </span>
                <strong className="font-mono-num text-[#1A241E]">{creditOrders.length}</strong>
              </span>
              <span>
                <span className="text-[#526056]">{lang === 'lo' ? 'ຍອດໜີ້ຄ້າງຮັບທັງໝົດ:' : 'Total Receivable:'} </span>
                <strong className="font-mono-num text-amber-700">
                  {formatMoney(creditTotalBase, settings.baseCurrency)}
                </strong>
              </span>
            </div>
            <span className="text-[11px] text-[#526056]">
              {lang === 'lo'
                ? 'ເມື່ອລູກຄ້າກັບມາຈ່າຍເງິນ ກົດ "ຮັບຊຳລະໜີ້" ເພື່ອຫັກລົບຍອດຄ້າງ ແລະ ເອົາເຂົ້າບັນຊີ'
                : 'Click Settle Credit when customer pays later to clear receivable & update account balance.'}
            </span>
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ / ເລກບິນ' : 'Branch / Order'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລູກຄ້າຕິດໜີ້ / ເບີໂທ' : 'Debtor / Phone'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີບິນ / ນັດຊຳລະ' : 'Date / Due Date'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຍອດບິນ' : 'Total'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈ່າຍແລ້ວ' : 'Paid'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄ້າງຊຳລະ' : 'Balance Due'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {creditOrders.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#526056]">
                      {lang === 'lo' ? 'ບໍ່ມີລາຍການໜີ້ຄ້າງຊຳລະ.' : 'No outstanding credit bills.'}
                    </td>
                  </tr>
                ) : (
                  creditOrders.map((ord) => (
                    <tr key={ord.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono-num font-bold text-[#14532D]">{ord.orderNumber}</div>
                        <div className="text-[11px] text-[#526056]">{branchNameOf(ord.branchId)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-[#1A241E]">
                          {ord.creditCustomerName || ord.customerName || (lang === 'lo' ? 'ລູກຄ້າ' : 'Customer')}
                        </div>
                        {(ord.creditCustomerPhone || ord.customerPhone) && (
                          <div className="text-[11px] font-mono-num text-[#526056]">
                            {ord.creditCustomerPhone || ord.customerPhone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono-num whitespace-nowrap">
                        <div className="text-[#526056]">{formatDateTime(ord.createdAtMs, lang)}</div>
                        {ord.creditDueDate && (
                          <div className="text-[11px] font-semibold text-amber-800">
                            {lang === 'lo' ? 'ນັດ:' : 'Due:'} {formatDateDMY(ord.creditDueDate)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#526056] max-w-[180px] truncate">{ord.creditNote || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono-num whitespace-nowrap">
                        {formatMoney(ord.netTotal, ord.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-[#15803D] whitespace-nowrap">
                        {formatMoney(ord.paidAmount, ord.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num font-bold text-amber-700 whitespace-nowrap">
                        {formatMoney(ord.dueAmount, ord.currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPrintModal({
                                kind: 'receipt',
                                title: `${lang === 'lo' ? 'ໃບບິນຕິດໜີ້' : 'Credit Bill'} · ${ord.orderNumber}`,
                                order: ord,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] text-xs font-semibold hover:border-[#14532D] hover:text-[#14532D] cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            {lang === 'lo' ? 'ເບິ່ງບິນ' : 'View'}
                          </button>
                          {canApprove && (
                            <button
                              type="button"
                              onClick={() => openSettleCreditDialog(ord)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {lang === 'lo' ? 'ຮັບຊຳລະໜີ້' : 'Settle Credit'}
                            </button>
                          )}
                          {canApprove && ord.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => setVoidReasonTarget({ order: ord, reason: '' })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 bg-red-50 text-red-800 text-xs font-semibold hover:bg-red-100 cursor-pointer"
                            >
                              <Ban className="w-3 h-3" />
                              {lang === 'lo' ? 'ຍົກເລີກບິນ' : 'Void'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Expenses Tab */}
      {tab === 'expenses' && (
        <div className="space-y-3">
          <div className="bg-white border border-[#E5DFD3] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                <span className="text-[#526056]">{lang === 'lo' ? 'ລາຍຈ່າຍມື້ນີ້:' : "Today's Expenses:"} </span>
                <strong className="font-mono-num text-red-700">
                  {formatMoney(todayExpensesSummary.total, settings.baseCurrency)}
                </strong>{' '}
                <span className="text-[#526056]">({todayExpensesSummary.count})</span>
              </span>
              <span>
                <span className="text-[#526056]">{lang === 'lo' ? 'ຊື້ເຄື່ອງ/ວັດຖຸດິບມື້ນີ້:' : 'Market/Ingredients Today:'} </span>
                <strong className="font-mono-num text-[#1A241E]">
                  {formatMoney(todayExpensesSummary.market, settings.baseCurrency)}
                </strong>
              </span>
            </div>
            {toBuyIngredients.length > 0 && (
              <span className="text-amber-800 font-semibold">
                {lang === 'lo'
                  ? `ມີວັດຖຸດິບໝົດ/ຮອດຂັ້ນຕ່ຳລໍຊື້ ${toBuyIngredients.length} ລາຍການ`
                  : `${toBuyIngredients.length} stock items at/below minimum`}
              </span>
            )}
          </div>

          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີຈ່າຍຈິງ' : 'Paid Date'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈ່າຍຂອງເດືອນ' : 'For Month'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ໝວດໝູ່' : 'Category'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລາຍລະອຽດ' : 'Description'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ມູນຄ່າ' : 'Amount'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {visibleExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-xs text-[#526056]">
                      {lang === 'lo' ? 'ຍັງບໍ່ມີລາຍການລາຍຈ່າຍ.' : 'No expense records yet.'}
                    </td>
                  </tr>
                ) : (
                  visibleExpenses.map((e) => {
                    const acc = accounts.find((a) => a.id === e.accountId);
                    const accLabel = acc ? (lang === 'lo' ? acc.nameLo : acc.name) : '';
                    return (
                      <tr key={e.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                        <td className="px-4 py-3 font-semibold text-[#1A241E] whitespace-nowrap">
                          {branchNameOf(e.branchId)}
                        </td>
                        <td className="px-4 py-3 font-mono-num text-[#526056] whitespace-nowrap">
                          {e.paidDate ? formatDateDMY(e.paidDate) : formatDateTime(e.createdAtMs, lang)}
                        </td>
                        <td className="px-4 py-3 font-mono-num font-semibold text-[#14532D] whitespace-nowrap">
                          {e.expenseMonth || '—'}
                        </td>
                        <td className="px-4 py-3 font-semibold whitespace-nowrap">{labelExpenseCategory(lang, e.category)}</td>
                        <td className="px-4 py-3 text-[#1A241E]">
                          <div>{e.description}</div>
                          {accLabel && <div className="text-[11px] text-[#526056]">{accLabel}</div>}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-bold text-red-700 whitespace-nowrap">
                          -{formatMoney(e.baseAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPrintModal({
                                  kind: 'expense_receipt',
                                  title: `${lang === 'lo' ? 'ໃບບິນລາຍຈ່າຍ' : 'Expense Voucher'} · ${labelExpenseCategory(lang, e.category)}`,
                                  expense: e,
                                  accountName: accLabel,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] text-xs font-semibold hover:border-[#14532D] hover:text-[#14532D] cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              {lang === 'lo' ? 'ເບິ່ງບິນ' : 'View Bill'}
                            </button>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => {
                                  const fallbackDate = toLocalYMD(e.createdAtMs || Date.now());
                                  setEditingExpense(e);
                                  setExpBranchId(e.branchId);
                                  setExpCategory(e.category);
                                  setExpDesc(e.description);
                                  setExpAmount(e.amount);
                                  setExpCurrency(e.currency);
                                  setExpAccountId(e.accountId);
                                  setExpMonth(e.expenseMonth || fallbackDate.slice(0, 7));
                                  setExpPaidDate(e.paidDate || fallbackDate);
                                  setSelectedRestockIds([]);
                                  setExpenseModal(true);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-[#14532D] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: lang === 'lo' ? 'ຢືນຢັນການລົບລາຍຈ່າຍ' : 'Confirm Delete Expense',
                                    message: `${branchNameOf(e.branchId)} · ${e.description} (-${formatMoney(e.baseAmount, settings.baseCurrency)})`,
                                    confirmLabel: lang === 'lo' ? 'ລົບ' : 'Delete',
                                    danger: true,
                                  });
                                  if (ok) await deleteExpense(e);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {lang === 'lo' ? 'ລົບ' : 'Delete'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Account Modal */}
      <DraggableModal
        open={Boolean(editingAcc)}
        onClose={() => setEditingAcc(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ບັນຊີການເງິນ' : 'Financial Account'}
      >
        {editingAcc && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveAccount({
                id: editingAcc.id,
                branchId: editingAcc.branchId,
                name: editingAcc.name,
                nameLo: editingAcc.nameLo,
                type: editingAcc.type,
                currency: editingAcc.currency,
                initialBalance: editingAcc.initialBalance ?? editingAcc.balance,
                balance: editingAcc.balance,
              });
              setEditingAcc(null);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ສາຂາ' : 'Branch'}
              </label>
              <select
                value={editingAcc.branchId}
                onChange={(e) => setEditingAcc({ ...editingAcc, branchId: e.target.value })}
                disabled={accessibleBranches.length <= 1}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-75"
              >
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
              </label>
              <input
                type="text"
                required
                value={editingAcc.nameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  const prevAutoEn = translateLaoToEnglish(editingAcc.nameLo);
                  const shouldAutoEn = !editingAcc.name.trim() || editingAcc.name.trim() === prevAutoEn;
                  setEditingAcc({
                    ...editingAcc,
                    nameLo: nextLo,
                    name: shouldAutoEn ? translateLaoToEnglish(nextLo) : editingAcc.name,
                  });
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ພາສາອັງກິດ' : 'English Name'}
              </label>
              <input
                type="text"
                required
                value={editingAcc.name}
                onChange={(e) => {
                  const nextEn = e.target.value;
                  const prevAutoLo = translateEnglishToLao(editingAcc.name);
                  const shouldAutoLo = !editingAcc.nameLo.trim() || editingAcc.nameLo.trim() === prevAutoLo;
                  setEditingAcc({
                    ...editingAcc,
                    name: nextEn,
                    nameLo: shouldAutoLo ? translateEnglishToLao(nextEn) : editingAcc.nameLo,
                  });
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ປະເພດບັນຊີ' : 'Type'}
                </label>
                <select
                  value={editingAcc.type}
                  onChange={(e) => setEditingAcc({ ...editingAcc, type: e.target.value as Account['type'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="cash_drawer">{labelAccountType(lang, 'cash_drawer')}</option>
                  <option value="bank">{labelAccountType(lang, 'bank')}</option>
                  <option value="qr">{labelAccountType(lang, 'qr')}</option>
                  <option value="petty_cash">{labelAccountType(lang, 'petty_cash')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສະກຸນເງິນ' : 'Currency'}
                </label>
                <select
                  value={editingAcc.currency}
                  onChange={(e) => setEditingAcc({ ...editingAcc, currency: e.target.value as CurrencyCode })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="LAK">LAK</option>
                  <option value="THB">THB</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເງິນທີ່ຕັ້ງເບື້ອງຕົ້ນ' : 'Initial Balance'}
                </label>
                <FormattedNumberInput
                  allowDecimal
                  value={editingAcc.initialBalance ?? editingAcc.balance}
                  onValueChange={(v) => {
                    const num = Number(v) || 0;
                    setEditingAcc((prev) =>
                      prev
                        ? {
                            ...prev,
                            initialBalance: num,
                            balance: prev.isNew ? num : prev.balance,
                          }
                        : null,
                    );
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຍອດຄົງເຫຼືອ' : 'Remaining Balance'}
                </label>
                <FormattedNumberInput
                  allowDecimal
                  value={editingAcc.balance}
                  onValueChange={(v) =>
                    setEditingAcc((prev) => (prev ? { ...prev, balance: Number(v) || 0, isNew: false } : null))
                  }
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingAcc(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Open Shift Modal */}
      <DraggableModal
        open={openShiftModal}
        onClose={() => setOpenShiftModal(false)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ເປີດກະເງິນສົດໃໝ່' : 'Open Cash Shift'}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await openCashShift({
              branchId: shiftBranchId,
              accountId: shiftAccId,
              openingFloat,
              shiftDate,
              shiftMonth,
              note: openShiftNote,
            });
            setOpenShiftModal(false);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</label>
            <select
              value={shiftBranchId}
              disabled={accessibleBranches.length <= 1}
              onChange={(e) => {
                const nextBr = e.target.value;
                setShiftBranchId(nextBr);
                const brAcc =
                  accounts.find((a) => a.branchId === nextBr && a.type === 'cash_drawer') ||
                  accounts.find((a) => a.branchId === nextBr);
                if (brAcc) setShiftAccId(brAcc.id);
              }}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-75"
            >
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ວັນທີ' : 'Date'}
              </label>
              <input
                type="date"
                required
                value={shiftDate}
                onChange={(e) => {
                  setShiftDate(e.target.value);
                  if (e.target.value.length >= 7) {
                    setShiftMonth(e.target.value.slice(0, 7));
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເດືອນ' : 'Month'}
              </label>
              <input
                type="month"
                required
                value={shiftMonth}
                onChange={(e) => setShiftMonth(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ລິ້ນຊັກເງິນສົດ' : 'Cash Drawer Account'}</label>
            <select
              value={shiftAccId}
              onChange={(e) => setShiftAccId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {branchNameOf(a.branchId)} · {lang === 'lo' ? a.nameLo : a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? `ເງິນທອນຕັ້ງຕົ້ນ (${settings.baseCurrency})` : `Opening Float (${settings.baseCurrency})`}
            </label>
            <FormattedNumberInput
              value={openingFloat}
              onValueChange={(v) => setOpeningFloat(Number(v) || 0)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
            <input
              type="text"
              value={openShiftNote}
              onChange={(e) => setOpenShiftNote(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
            <button type="button" onClick={() => setOpenShiftModal(false)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
              {lang === 'lo' ? 'ເປີດກະ' : 'Open Shift'}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Edit Cash Shift Modal */}
      <DraggableModal
        open={Boolean(editingShift)}
        onClose={() => setEditingShift(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ແກ້ໄຂຂໍ້ມູນກະເງິນສົດ' : 'Edit Cash Shift'}
      >
        {editingShift && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updateCashShift(editingShift.shift, {
                branchId: editingShift.branchId,
                accountId: editingShift.accountId,
                shiftDate: editingShift.shiftDate,
                shiftMonth: editingShift.shiftMonth,
                openingFloat: editingShift.openingFloat,
                cashIn: editingShift.cashIn,
                cashOut: editingShift.cashOut,
                expectedCash: editingShift.expectedCash,
                countedCash: editingShift.status === 'closed' ? editingShift.countedCash : undefined,
                status: editingShift.status,
                note: editingShift.note,
              });
              setEditingShift(null);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</label>
              <select
                value={editingShift.branchId}
                onChange={(e) => setEditingShift({ ...editingShift, branchId: e.target.value })}
                disabled={accessibleBranches.length <= 1}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-75"
              >
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ວັນທີ' : 'Date'}</label>
                <input
                  type="date"
                  required
                  value={editingShift.shiftDate}
                  onChange={(e) =>
                    setEditingShift({
                      ...editingShift,
                      shiftDate: e.target.value,
                      shiftMonth: e.target.value.length >= 7 ? e.target.value.slice(0, 7) : editingShift.shiftMonth,
                    })
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເດືອນ' : 'Month'}</label>
                <input
                  type="month"
                  required
                  value={editingShift.shiftMonth}
                  onChange={(e) => setEditingShift({ ...editingShift, shiftMonth: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ບັນຊີເງິນສົດ' : 'Account'}</label>
              <select
                value={editingShift.accountId}
                onChange={(e) => setEditingShift({ ...editingShift, accountId: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {branchNameOf(a.branchId)} · {lang === 'lo' ? a.nameLo : a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເງິນຕັ້ງຕົ້ນ' : 'Opening Float'}</label>
                <FormattedNumberInput
                  value={editingShift.openingFloat}
                  onValueChange={(v) => {
                    const nextFloat = Number(v) || 0;
                    setEditingShift({
                      ...editingShift,
                      openingFloat: nextFloat,
                      expectedCash: nextFloat + editingShift.cashIn - editingShift.cashOut,
                    });
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເງິນທີ່ຄວນມີ' : 'Expected Cash'}</label>
                <FormattedNumberInput
                  value={editingShift.expectedCash}
                  onValueChange={(v) => setEditingShift({ ...editingShift, expectedCash: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</label>
                <select
                  value={editingShift.status}
                  onChange={(e) => setEditingShift({ ...editingShift, status: e.target.value as CashShift['status'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="open">{labelShiftStatus(lang, 'open')}</option>
                  <option value="closed">{labelShiftStatus(lang, 'closed')}</option>
                </select>
              </div>
              {editingShift.status === 'closed' && (
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ນັບຈິງ' : 'Counted'}</label>
                  <FormattedNumberInput
                    value={editingShift.countedCash}
                    onValueChange={(v) => setEditingShift({ ...editingShift, countedCash: Number(v) || 0 })}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={editingShift.note}
                onChange={(e) => setEditingShift({ ...editingShift, note: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingShift(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກການແກ້ໄຂ' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Close Shift Modal */}
      <DraggableModal
        open={Boolean(closingShift)}
        onClose={() => setClosingShift(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ປິດກະເງິນສົດ & ກວດນັບ' : 'Close Cash Shift'}
      >
        {closingShift && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await closeCashShift({ shift: closingShift, countedCash, note: closeNote });
              setClosingShift(null);
            }}
            className="space-y-3"
          >
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3 space-y-1 text-xs font-mono-num">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ເງິນທອນຕັ້ງຕົ້ນ:' : 'Opening Float:'}</span>
                <span>{formatMoney(closingShift.openingFloat, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>{lang === 'lo' ? 'ເງິນທີ່ຄວນມີ:' : 'Expected Cash:'}</span>
                <span>{formatMoney(closingShift.expectedCash, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm">
                <span>{lang === 'lo' ? 'ຜົນຕ່າງ:' : 'Variance:'}</span>
                <span className={countedCash - closingShift.expectedCash === 0 ? 'text-[#15803D]' : 'text-red-700'}>
                  {formatMoney(countedCash - closingShift.expectedCash, settings.baseCurrency)}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຍອດເງິນທີ່ນັບໄດ້ຈິງ' : 'Counted Cash'}
              </label>
              <FormattedNumberInput
                value={countedCash}
                onValueChange={(v) => setCountedCash(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={closeNote}
                onChange={(e) => setCloseNote(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setClosingShift(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ຢືນຢັນປິດກະ' : 'Close Shift'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Edit Payment Modal */}
      <DraggableModal
        open={Boolean(editingPayment)}
        onClose={() => setEditingPayment(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ແກ້ໄຂລາຍການຊຳລະເງິນ / QR' : 'Edit Payment Record'}
      >
        {editingPayment && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await updatePayment(editingPayment.payment, {
                accountId: editingPayment.accountId,
                method: editingPayment.method,
                currency: editingPayment.currency,
                amount: editingPayment.amount,
                reference: editingPayment.reference,
                status: editingPayment.status,
              });
              setEditingPayment(null);
            }}
            className="space-y-3"
          >
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg px-3 py-2 text-xs flex justify-between">
              <span className="font-mono-num font-bold text-[#14532D]">{editingPayment.payment.orderNumber}</span>
              <span className="font-semibold text-[#526056]">{branchNameOf(editingPayment.payment.branchId)}</span>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ບັນຊີຮັບເງິນ' : 'Account'}
              </label>
              <select
                value={editingPayment.accountId}
                onChange={(e) => setEditingPayment({ ...editingPayment, accountId: e.target.value })}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {branchNameOf(a.branchId)} · {lang === 'lo' ? a.nameLo : a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊ່ອງທາງ' : 'Method'}
                </label>
                <select
                  value={editingPayment.method}
                  onChange={(e) => setEditingPayment({ ...editingPayment, method: e.target.value as Payment['method'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="cash">{labelPaymentMethod(lang, 'cash')}</option>
                  <option value="bank_transfer">{labelPaymentMethod(lang, 'bank_transfer')}</option>
                  <option value="qr">{labelPaymentMethod(lang, 'qr')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສະກຸນເງິນ' : 'Currency'}
                </label>
                <select
                  value={editingPayment.currency}
                  onChange={(e) => setEditingPayment({ ...editingPayment, currency: e.target.value as CurrencyCode })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="LAK">LAK</option>
                  <option value="THB">THB</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຈຳນວນເງິນ' : 'Amount'}
                </label>
                <FormattedNumberInput
                  allowDecimal={editingPayment.currency !== 'LAK'}
                  value={editingPayment.amount}
                  onValueChange={(v) => setEditingPayment({ ...editingPayment, amount: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສະຖານະ' : 'Status'}
                </label>
                <select
                  value={editingPayment.status}
                  onChange={(e) => setEditingPayment({ ...editingPayment, status: e.target.value as Payment['status'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="pending_verification">{labelPaymentStatus(lang, 'pending_verification')}</option>
                  <option value="verified">{labelPaymentStatus(lang, 'verified')}</option>
                  <option value="refunded">{labelPaymentStatus(lang, 'refunded')}</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເລກອ້າງອີງ / ໝາຍເຫດ' : 'Reference'}
              </label>
              <input
                type="text"
                value={editingPayment.reference}
                onChange={(e) => setEditingPayment({ ...editingPayment, reference: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingPayment(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກການແກ້ໄຂ' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Expense Modal (Create / Edit) */}
      <DraggableModal
        open={expenseModal}
        onClose={() => {
          setExpenseModal(false);
          setEditingExpense(null);
        }}
        maxWidthClass="max-w-md"
        title={
          editingExpense
            ? lang === 'lo'
              ? 'ແກ້ໄຂລາຍຈ່າຍ'
              : 'Edit Expense'
            : lang === 'lo'
              ? 'ບັນທຶກລາຍຈ່າຍ'
              : 'Record Operating Expense'
        }
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (editingExpense) {
              await updateExpense(editingExpense, {
                branchId: expBranchId,
                category: expCategory,
                description: expDesc,
                amount: expAmount,
                currency: expCurrency,
                accountId: expAccountId,
                expenseMonth: expMonth,
                paidDate: expPaidDate,
              });
            } else {
              await recordExpense({
                branchId: expBranchId,
                category: expCategory,
                description: expDesc,
                amount: expAmount,
                currency: expCurrency,
                accountId: expAccountId,
                expenseMonth: expMonth,
                paidDate: expPaidDate,
              });
            }
            if (expCategory === 'ingredients' && selectedRestockIds.length > 0) {
              await markIngredientsRestocked(selectedRestockIds);
            }
            setExpenseModal(false);
            setEditingExpense(null);
            setSelectedRestockIds([]);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? 'ສາຂາ' : 'Branch'}
            </label>
            <select
              value={expBranchId}
              onChange={(e) => setExpBranchId(e.target.value)}
              disabled={accessibleBranches.length <= 1}
              className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-75"
            >
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຈ່າຍຂອງເດືອນໃດ' : 'For Billing Month'}
              </label>
              <input
                type="month"
                required
                value={expMonth}
                onChange={(e) => setExpMonth(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ວັນທີຈ່າຍຈິງ' : 'Actual Paid Date'}
              </label>
              <input
                type="date"
                required
                value={expPaidDate}
                onChange={(e) => setExpPaidDate(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝວດໝູ່' : 'Category'}</label>
              <select
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="ingredients">{labelExpenseCategory(lang, 'ingredients')}</option>
                <option value="payroll">{labelExpenseCategory(lang, 'payroll')}</option>
                <option value="rent">{labelExpenseCategory(lang, 'rent')}</option>
                <option value="electricity">{labelExpenseCategory(lang, 'electricity')}</option>
                <option value="water">{labelExpenseCategory(lang, 'water')}</option>
                <option value="internet">{labelExpenseCategory(lang, 'internet')}</option>
                <option value="repair">{labelExpenseCategory(lang, 'repair')}</option>
                <option value="marketing">{labelExpenseCategory(lang, 'marketing')}</option>
                <option value="other">{labelExpenseCategory(lang, 'other')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສະກຸນເງິນ' : 'Currency'}</label>
              <select
                value={expCurrency}
                onChange={(e) => setExpCurrency(e.target.value as CurrencyCode)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="LAK">LAK</option>
                <option value="THB">THB</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ລາຍລະອຽດ' : 'Description'}</label>
            <input
              type="text"
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈຳນວນເງິນ' : 'Amount'}</label>
              <FormattedNumberInput
                allowDecimal={expCurrency !== 'LAK'}
                value={expAmount}
                onValueChange={(v) => setExpAmount(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ' : 'Account'}</label>
              <select
                value={expAccountId}
                onChange={(e) => setExpAccountId(e.target.value)}
                className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {branchNameOf(a.branchId)} · {lang === 'lo' ? a.nameLo : a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {expCategory === 'ingredients' && toBuyIngredients.length > 0 && (
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#1A241E]">
                  {lang === 'lo'
                    ? 'ອັບເດດສະຖານະເປັນ "ພ້ອມໃຊ້" ຫຼັງຊື້ແລ້ວ:'
                    : 'Mark Restocked as Ready:'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRestockIds(
                      selectedRestockIds.length === toBuyIngredients.length
                        ? []
                        : toBuyIngredients.map((i) => i.ingredient.id),
                    )
                  }
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {selectedRestockIds.length === toBuyIngredients.length
                    ? lang === 'lo'
                      ? 'ລ້າງທັງໝົດ'
                      : 'Clear'
                    : lang === 'lo'
                      ? 'ເລືອກທັງໝົດ'
                      : 'Select All'}
                </button>
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1">
                {toBuyIngredients.map((item) => {
                  const ing = item.ingredient;
                  const unitLabel = formatBaseUnitLabel(ing.baseUnit, lang, `${ing.nameLo} ${ing.name}`);
                  const checked = selectedRestockIds.includes(ing.id);
                  return (
                    <label key={item.canonicalKey} className="flex items-center justify-between gap-2 text-xs cursor-pointer py-0.5">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(ev) =>
                            setSelectedRestockIds((prev) =>
                              ev.target.checked ? [...prev, ing.id] : prev.filter((id) => id !== ing.id),
                            )
                          }
                          className="accent-[#14532D]"
                        />
                        <span className="truncate font-medium text-[#1A241E]">
                          {lang === 'lo' ? ing.nameLo : ing.name}
                          {item.menuCount > 0 ? (
                            <span className="ml-1 text-[10px] text-[#526056]">
                              ({item.menuCount} {lang === 'lo' ? 'ເມນູ' : 'menus'})
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className={item.isOut ? 'text-red-700 font-semibold font-mono-num' : 'text-amber-700 font-mono-num'}>
                        {lang === 'lo'
                          ? `ຊື້ +${item.toBuyBase.toLocaleString()} ${unitLabel}`
                          : `Buy +${item.toBuyBase.toLocaleString()} ${unitLabel}`}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => {
                setExpenseModal(false);
                setEditingExpense(null);
              }}
              className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold"
            >
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
              {editingExpense
                ? lang === 'lo'
                  ? 'ບັນທຶກການແກ້ໄຂ'
                  : 'Save Changes'
                : lang === 'lo'
                  ? 'ບັນທຶກ'
                  : 'Save Expense'}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Settle Credit Modal */}
      <DraggableModal
        open={Boolean(settlingCreditOrder)}
        onClose={() => setSettlingCreditOrder(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ຮັບຊຳລະໜີ້ຄ້າງຈ່າຍ' : 'Settle Credit Bill'}
      >
        {settlingCreditOrder && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!settleAccId || settleAmount <= 0 || settleSubmitting) return;
              setSettleSubmitting(true);
              try {
                await settleCreditOrder({
                  order: settlingCreditOrder,
                  accountId: settleAccId,
                  method: settleMethod,
                  currency: settleCurrency,
                  amount: settleAmount,
                  reference: settleRef,
                });
                setSettlingCreditOrder(null);
              } catch (err) {
                showToast(formatFirestoreErrorMessage(err, lang), 'error');
              } finally {
                setSettleSubmitting(false);
              }
            }}
            className="space-y-3"
          >
            <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3 text-xs space-y-1">
              <div className="flex justify-between font-bold text-[#14532D]">
                <span className="font-mono-num">{settlingCreditOrder.orderNumber}</span>
                <span>{settlingCreditOrder.creditCustomerName || settlingCreditOrder.customerName}</span>
              </div>
              <div className="flex justify-between text-[#526056]">
                <span>{lang === 'lo' ? 'ຍອດຄ້າງຊຳລະ:' : 'Outstanding Balance:'}</span>
                <strong className="font-mono-num text-amber-700">
                  {formatMoney(settlingCreditOrder.dueAmount, settlingCreditOrder.currency)}
                </strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເຂົ້າບັນຊີ' : 'Deposit Account'}
              </label>
              <select
                value={settleAccId}
                onChange={(e) => setSettleAccId(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {branchNameOf(a.branchId)} · {lang === 'lo' ? a.nameLo : a.name} ({a.currency})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊ່ອງທາງຮັບເງິນ' : 'Method'}
                </label>
                <select
                  value={settleMethod}
                  onChange={(e) => setSettleMethod(e.target.value as 'cash' | 'bank_transfer' | 'qr')}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="cash">{labelPaymentMethod(lang, 'cash')}</option>
                  <option value="bank_transfer">{labelPaymentMethod(lang, 'bank_transfer')}</option>
                  <option value="qr">{labelPaymentMethod(lang, 'qr')}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສະກຸນເງິນ' : 'Currency'}
                </label>
                <select
                  value={settleCurrency}
                  onChange={(e) => {
                    const nextCur = e.target.value as CurrencyCode;
                    setSettleCurrency(nextCur);
                    const conv = convertCurrency(
                      settlingCreditOrder.dueAmount,
                      settlingCreditOrder.currency,
                      nextCur,
                      settlingCreditOrder.exchangeRatesSnapshot,
                    );
                    setSettleAmount(nextCur === 'LAK' ? Math.round(conv) : Math.round(conv * 100) / 100);
                  }}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="LAK">LAK</option>
                  <option value="THB">THB</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຈຳນວນເງິນທີ່ຮັບ' : 'Payment Amount'}
              </label>
              <FormattedNumberInput
                allowDecimal={settleCurrency !== 'LAK'}
                value={settleAmount}
                onValueChange={(v) => setSettleAmount(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເລກອ້າງອີງ / ໝາຍເຫດ' : 'Reference / Note'}
              </label>
              <input
                type="text"
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                placeholder={lang === 'lo' ? 'ເລກບິນໂອນ ຫຼື ໝາຍເຫດ...' : 'Transfer ref or note...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button
                type="button"
                onClick={() => setSettlingCreditOrder(null)}
                className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={settleSubmitting || settleAmount <= 0}
                className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {lang === 'lo' ? 'ຢືນຢັນຮັບຊຳລະໜີ້' : 'Confirm Settlement'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Void Completed Bill Reason Modal */}
      <DraggableModal
        open={Boolean(voidReasonTarget)}
        onClose={() => setVoidReasonTarget(null)}
        maxWidthClass="max-w-sm"
        title={lang === 'lo' ? 'ຍົກເລີກບິນທີ່ຊຳລະແລ້ວ (Void)' : 'Void Completed Bill'}
      >
        {voidReasonTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleanReason = voidReasonTarget.reason.trim();
              if (!cleanReason) {
                showToast(lang === 'lo' ? 'ກະລຸນາລະບຸເຫດຜົນການຍົກເລີກບິນ' : 'Please enter void reason', 'error');
                return;
              }
              setPinVoidOrder({ order: voidReasonTarget.order, reason: cleanReason });
              setVoidReasonTarget(null);
            }}
            className="space-y-3"
          >
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-900 space-y-1">
              <div className="font-bold font-mono-num">{voidReasonTarget.order.orderNumber}</div>
              <div>
                {lang === 'lo'
                  ? 'ການ Void ຈະຍົກເລີກບິນ, ຄືນເງິນຈາກບັນຊີ/ກະ, ແລະ ຄືນສະຕັອກວັດຖຸດິບອັດຕະໂນມັດ (ຕ້ອງຢືນຢັນ PIN).'
                  : 'Voiding reverses payments/account balances and restores deducted stock (requires Manager PIN).'}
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
                value={voidReasonTarget.reason}
                onChange={(e) => setVoidReasonTarget({ ...voidReasonTarget, reason: e.target.value })}
                placeholder={lang === 'lo' ? 'ຕົວຢ່າງ: ຄີບິນຜິດ, ລູກຄ້າຍົກເລີກ...' : 'e.g. Wrong bill entry, customer cancelled...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidReasonTarget(null)}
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

      <PinVerifyModal
        open={Boolean(pinVoidOrder)}
        title={lang === 'lo' ? 'ຢືນຢັນ PIN ເພື່ອ Void ບິນ' : 'Authorize Bill Void'}
        description={
          pinVoidOrder
            ? `${pinVoidOrder.order.orderNumber} · ${pinVoidOrder.reason}`
            : undefined
        }
        confirmLabel={lang === 'lo' ? 'ຢືນຢັນ Void ບິນ' : 'Void Bill'}
        onCancel={() => setPinVoidOrder(null)}
        onSuccess={async () => {
          if (!pinVoidOrder) return;
          try {
            await voidCompletedOrder(
              pinVoidOrder.order,
              pinVoidOrder.reason,
              firebaseUser?.email || 'manager',
            );
            setPinVoidOrder(null);
          } catch (err) {
            showToast(formatFirestoreErrorMessage(err, lang), 'error');
          }
        }}
      />
    </div>
  );
}
