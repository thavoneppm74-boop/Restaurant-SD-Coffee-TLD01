import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  Coins,
  LineChart,
  PieChart,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { labelExpenseCategory, labelOrderType, labelPaymentMethod } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { convertCurrency, formatMoney, toLocalYMD } from '../utils/cafeMath';
import { computeConsolidatedToBuyAlerts, formatBaseUnitLabel } from '../utils/inventoryAlerts';

const MONTH_LABELS_LO = ['ມ.ກ', 'ກ.ພ', 'ມີ.ນ', 'ມ.ສ', 'ພ.ພ', 'ມິ.ຖ', 'ກ.ລ', 'ສ.ຫ', 'ກ.ຍ', 'ຕ.ລ', 'ພ.ຈ', 'ທ.ວ'];
const MONTH_LABELS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DONUT_PALETTE = ['#14532D', '#0369A1', '#D97706', '#BE123C', '#6D28D9', '#0F766E', '#C2410C', '#4D7C0F', '#64748B'];

function formatCompactAxis(val: number, currency: 'LAK' | 'THB' | 'USD'): string {
  const sym = currency === 'LAK' ? '₭' : currency === 'THB' ? '฿' : '$';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs === 0) return `0${sym}`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M${sym}`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k${sym}`;
  return `${sign}${Math.round(abs)}${sym}`;
}

export function DashboardView() {
  const {
    lang,
    displayCurrency,
    selectedBranchId,
    accessibleBranches,
    orders,
    onlineOrders,
    payments,
    expenses,
    ingredients,
    recipes,
    products,
    kitchenTickets,
    cashShifts,
    settings,
    setActiveView,
    consolidateAllSharedIngredients,
    openInventoryToBuy,
    openPurchasingAutoFill,
  } = useCafe();

  const [summaryMode, setSummaryMode] = useState<'day' | 'month' | 'year'>('day');
  const [summaryDate, setSummaryDate] = useState<string>(() => toLocalYMD());
  const [summaryMonth, setSummaryMonth] = useState<string>(() => toLocalYMD().slice(0, 7));
  const [summaryYear, setSummaryYear] = useState<string>(() => toLocalYMD().slice(0, 4));
  const [chartFormat, setChartFormat] = useState<'grouped_bar' | 'trend_area' | 'breakdown'>('grouped_bar');
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);

  const fmtDisp = (baseAmt: number) =>
    formatMoney(
      convertCurrency(baseAmt, settings.baseCurrency, displayCurrency, settings.exchangeRates),
      displayCurrency,
    );

  const toDispNum = (baseAmt: number) =>
    convertCurrency(baseAmt, settings.baseCurrency, displayCurrency, settings.exchangeRates);

  const availableYears = useMemo(() => {
    const years = new Set<string>([toLocalYMD().slice(0, 4)]);
    for (const o of orders) {
      if (o.createdAtMs) years.add(toLocalYMD(o.createdAtMs).slice(0, 4));
    }
    for (const e of expenses) {
      const d = e.paidDate || toLocalYMD(e.createdAtMs);
      if (d && d.length >= 4) years.add(d.slice(0, 4));
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [expenses, orders]);

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'cancelled' && branchFilter(o.branchId));
    let netSales = 0;
    let actualReceived = 0;
    let outstandingDue = 0;
    let totalCogs = 0;

    for (const o of validOrders) {
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      actualReceived += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      outstandingDue += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      totalCogs += o.cogsCost || 0;
    }

    const totalExpenses = expenses
      .filter((e) => branchFilter(e.branchId))
      .reduce((s, e) => s + (e.baseAmount || 0), 0);

    const grossProfit = netSales - totalCogs;
    const estNetProfit = grossProfit - totalExpenses;

    return {
      orderCount: validOrders.length,
      netSales,
      actualReceived,
      outstandingDue,
      totalCogs,
      grossProfit,
      totalExpenses,
      estNetProfit,
    };
  }, [expenses, orders, selectedBranchId, settings.baseCurrency]);

  const branchRows = useMemo(() => {
    const visibleBranches =
      selectedBranchId === 'all' ? accessibleBranches : accessibleBranches.filter((b) => b.id === selectedBranchId);
    return visibleBranches.map((b) => {
      const bOrders = orders.filter((o) => o.branchId === b.id && o.status !== 'cancelled');
      const sales = bOrders.reduce(
        (s, o) => s + convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot),
        0,
      );
      const received = bOrders.reduce(
        (s, o) => s + convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot),
        0,
      );
      const cogs = bOrders.reduce((s, o) => s + (o.cogsCost || 0), 0);
      const exp = expenses.filter((e) => e.branchId === b.id).reduce((s, e) => s + (e.baseAmount || 0), 0);
      return {
        branch: b,
        ordersCount: bOrders.length,
        sales,
        received,
        due: Math.max(0, sales - received),
        estNet: sales - cogs - exp,
      };
    });
  }, [accessibleBranches, expenses, orders, selectedBranchId, settings.baseCurrency]);

  const lowStockItems = useMemo(() => {
    return ingredients.filter((ing) => {
      if (ing.isArchived) return false;
      const stock =
        selectedBranchId === 'all'
          ? Object.values(ing.branchStocks).reduce((a, b) => a + b, 0)
          : ing.branchStocks[selectedBranchId] || 0;
      const threshold = selectedBranchId === 'all' ? ing.minStock * Math.max(1, accessibleBranches.length) : ing.minStock;
      return stock <= threshold;
    });
  }, [accessibleBranches.length, ingredients, selectedBranchId]);

  const expiringSoonBatches = useMemo(() => {
    const today = new Date();
    const limit = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
    const list: { ingName: string; expiryDate: string; qty: number; unit: string }[] = [];
    for (const ing of ingredients) {
      if (ing.isArchived) continue;
      for (const b of ing.batches || []) {
        if (b.expiryDate && b.expiryDate <= limit && b.qtyBase > 0) {
          list.push({
            ingName: lang === 'lo' ? ing.nameLo : ing.name,
            expiryDate: b.expiryDate,
            qty: b.qtyBase,
            unit: ing.baseUnit,
          });
        }
      }
    }
    return list.sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
  }, [ingredients, lang]);

  const activeTickets = kitchenTickets.filter((t) => t.status !== 'ready' && branchFilter(t.branchId)).length;
  const pendingOnline = onlineOrders.filter((o) => o.status === 'received' && branchFilter(o.branchId)).length;
  const openShifts = cashShifts.filter((s) => s.status === 'open' && branchFilter(s.branchId)).length;

  const dailySummary = useMemo(() => {
    const matchesPeriod = (ymd: string) => {
      if (summaryMode === 'day') return ymd === summaryDate;
      if (summaryMode === 'month') return ymd.startsWith(summaryMonth);
      return ymd.startsWith(summaryYear);
    };

    const dayOrders = orders.filter(
      (o) => o.status !== 'cancelled' && branchFilter(o.branchId) && matchesPeriod(toLocalYMD(o.createdAtMs)),
    );
    let netSales = 0;
    let received = 0;
    let due = 0;
    let cogs = 0;
    let totalQty = 0;
    const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};

    for (const o of dayOrders) {
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;
      for (const it of o.items) {
        if (it.voided) continue;
        totalQty += it.qty;
        const key = it.productId || it.name;
        const curr = itemMap[key] || { name: lang === 'lo' ? it.nameLo : it.name, qty: 0, revenue: 0 };
        curr.qty += it.qty;
        curr.revenue += convertCurrency(
          it.qty * (it.unitPrice + it.modifierDelta),
          settings.baseCurrency,
          settings.baseCurrency,
          settings.exchangeRates,
        );
        itemMap[key] = curr;
      }
    }

    const dayExpensesList = expenses.filter(
      (e) => branchFilter(e.branchId) && matchesPeriod(e.paidDate || toLocalYMD(e.createdAtMs)),
    );
    const totalExp = dayExpensesList.reduce((s, e) => s + (e.baseAmount || 0), 0);
    const marketExp = dayExpensesList
      .filter((e) => e.category === 'ingredients')
      .reduce((s, e) => s + (e.baseAmount || 0), 0);

    return {
      orderCount: dayOrders.length,
      totalQty,
      netSales,
      received,
      due,
      cogs,
      totalExp,
      marketExp,
      expCount: dayExpensesList.length,
      estProfit: netSales - cogs - totalExp,
      soldItems: Object.values(itemMap).sort((a, b) => b.qty - a.qty),
    };
  }, [
    expenses,
    lang,
    orders,
    selectedBranchId,
    settings.baseCurrency,
    settings.exchangeRates,
    summaryDate,
    summaryMode,
    summaryMonth,
    summaryYear,
  ]);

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

  const chartAnalytics = useMemo(() => {
    const matchesPeriod = (ymd: string) => {
      if (summaryMode === 'day') return ymd === summaryDate;
      if (summaryMode === 'month') return ymd.startsWith(summaryMonth);
      return ymd.startsWith(summaryYear);
    };

    type Bucket = {
      label: string;
      fullLabel: string;
      revenueBase: number;
      cogsBase: number;
      expBase: number;
      orders: number;
    };

    const buckets: Bucket[] = [];
    if (summaryMode === 'day') {
      const blocks = ['00-03', '03-06', '06-09', '09-12', '12-15', '15-18', '18-21', '21-24'];
      for (const blk of blocks) {
        buckets.push({
          label: blk,
          fullLabel: `${summaryDate} · ${blk}:00`,
          revenueBase: 0,
          cogsBase: 0,
          expBase: 0,
          orders: 0,
        });
      }
    } else if (summaryMode === 'month') {
      const [yrStr, moStr] = summaryMonth.split('-');
      const yrNum = Number(yrStr) || new Date().getFullYear();
      const moNum = Number(moStr) || 1;
      const daysInMonth = new Date(yrNum, moNum, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const dd = String(d).padStart(2, '0');
        buckets.push({
          label: d === 1 || d % 5 === 0 || d === daysInMonth ? dd : '',
          fullLabel: `${summaryMonth}-${dd}`,
          revenueBase: 0,
          cogsBase: 0,
          expBase: 0,
          orders: 0,
        });
      }
    } else {
      for (let m = 0; m < 12; m++) {
        buckets.push({
          label: lang === 'lo' ? MONTH_LABELS_LO[m] : MONTH_LABELS_EN[m],
          fullLabel: `${summaryYear} · ${lang === 'lo' ? MONTH_LABELS_LO[m] : MONTH_LABELS_EN[m]}`,
          revenueBase: 0,
          cogsBase: 0,
          expBase: 0,
          orders: 0,
        });
      }
    }

    const orderTypeMap: Record<string, { type: string; count: number; revenueBase: number }> = {
      dine_in: { type: 'dine_in', count: 0, revenueBase: 0 },
      takeaway: { type: 'takeaway', count: 0, revenueBase: 0 },
      delivery: { type: 'delivery', count: 0, revenueBase: 0 },
    };

    for (const o of orders) {
      if (o.status === 'cancelled' || !branchFilter(o.branchId)) continue;
      const ymd = toLocalYMD(o.createdAtMs);
      if (!matchesPeriod(ymd)) continue;
      const revBase = convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      const cogsBase = o.cogsCost || 0;

      let idx = 0;
      if (summaryMode === 'day') {
        idx = Math.min(7, Math.max(0, Math.floor(new Date(o.createdAtMs).getHours() / 3)));
      } else if (summaryMode === 'month') {
        idx = Math.min(buckets.length - 1, Math.max(0, Number(ymd.slice(8, 10)) - 1));
      } else {
        idx = Math.min(11, Math.max(0, Number(ymd.slice(5, 7)) - 1));
      }

      if (buckets[idx]) {
        buckets[idx].revenueBase += revBase;
        buckets[idx].cogsBase += cogsBase;
        buckets[idx].orders += 1;
      }

      const ot = orderTypeMap[o.orderType] || { type: o.orderType, count: 0, revenueBase: 0 };
      ot.count += 1;
      ot.revenueBase += revBase;
      orderTypeMap[o.orderType] = ot;
    }

    const expCatMap: Record<string, number> = {};
    for (const e of expenses) {
      if (!branchFilter(e.branchId)) continue;
      const ymd = e.paidDate || toLocalYMD(e.createdAtMs);
      if (!matchesPeriod(ymd)) continue;
      const amtBase = e.baseAmount || 0;

      let idx = 0;
      if (summaryMode === 'day') {
        const createdYmd = toLocalYMD(e.createdAtMs);
        const hr = createdYmd === ymd ? new Date(e.createdAtMs).getHours() : 12;
        idx = Math.min(7, Math.max(0, Math.floor(hr / 3)));
      } else if (summaryMode === 'month') {
        idx = Math.min(buckets.length - 1, Math.max(0, Number(ymd.slice(8, 10)) - 1));
      } else {
        idx = Math.min(11, Math.max(0, Number(ymd.slice(5, 7)) - 1));
      }

      if (buckets[idx]) {
        buckets[idx].expBase += amtBase;
      }
      expCatMap[e.category] = (expCatMap[e.category] || 0) + amtBase;
    }

    const payMethodMap: Record<string, { method: string; count: number; amountBase: number }> = {
      cash: { method: 'cash', count: 0, amountBase: 0 },
      bank_transfer: { method: 'bank_transfer', count: 0, amountBase: 0 },
      qr: { method: 'qr', count: 0, amountBase: 0 },
    };
    for (const p of payments) {
      if (p.status !== 'verified' || !branchFilter(p.branchId)) continue;
      const ymd = toLocalYMD(p.createdAtMs);
      if (!matchesPeriod(ymd)) continue;
      const amtBase = p.baseAmount || convertCurrency(p.amount, p.currency, settings.baseCurrency, settings.exchangeRates);
      const pm = payMethodMap[p.method] || { method: p.method, count: 0, amountBase: 0 };
      pm.count += 1;
      pm.amountBase += amtBase;
      payMethodMap[p.method] = pm;
    }

    const series = buckets.map((b) => {
      const revenue = toDispNum(b.revenueBase);
      const cogs = toDispNum(b.cogsBase);
      const expense = toDispNum(b.expBase);
      const costPlusExp = cogs + expense;
      const netProfit = revenue - costPlusExp;
      return {
        label: b.label,
        fullLabel: b.fullLabel,
        revenue,
        costPlusExp,
        cogs,
        expense,
        netProfit,
        orders: b.orders,
      };
    });

    const totalExpBase = Object.values(expCatMap).reduce((s, v) => s + v, 0);
    const expenseBreakdown = Object.entries(expCatMap)
      .sort((a, b) => b[1] - a[1])
      .map(([cat, baseVal], i) => ({
        category: cat,
        label: labelExpenseCategory(lang, cat),
        valueDisp: toDispNum(baseVal),
        pct: totalExpBase > 0 ? Math.round((baseVal / totalExpBase) * 1000) / 10 : 0,
        color: DONUT_PALETTE[i % DONUT_PALETTE.length],
      }));

    const orderChannels = Object.values(orderTypeMap).map((c) => ({
      ...c,
      label: labelOrderType(lang, c.type),
      revenueDisp: toDispNum(c.revenueBase),
    }));

    const paymentChannels = Object.values(payMethodMap).map((pm) => ({
      ...pm,
      label: labelPaymentMethod(lang, pm.method),
      amountDisp: toDispNum(pm.amountBase),
    }));

    return {
      series,
      expenseBreakdown,
      totalExpenseDisp: toDispNum(totalExpBase),
      orderChannels,
      paymentChannels,
    };
  }, [
    displayCurrency,
    expenses,
    lang,
    orders,
    payments,
    selectedBranchId,
    settings.baseCurrency,
    settings.exchangeRates,
    summaryDate,
    summaryMode,
    summaryMonth,
    summaryYear,
  ]);

  return (
    <div className="space-y-6">
      {/* KPI Grid — Strict Accounting Separation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 xl:gap-4">
        <div className="surface-card rounded-2xl p-3 xl:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-[11px] xl:text-xs font-semibold text-[#526056] leading-tight">
              {lang === 'lo' ? 'ຍອດຂາຍສຸດທິ' : 'Net Sales'}
            </div>
            <div className="w-7 h-7 xl:w-8 xl:h-8 rounded-xl bg-gradient-to-br from-emerald-100 to-teal-50 border border-emerald-200/80 flex items-center justify-center text-[#14532D] shrink-0">
              <TrendingUp className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
            </div>
          </div>
          <div className="mt-1.5 xl:mt-2 text-sm sm:text-base xl:text-2xl font-bold font-mono-num text-[#1A241E] break-words leading-tight">
            {fmtDisp(metrics.netSales)}
          </div>
          <div className="mt-1.5 xl:mt-2 text-[10.5px] xl:text-xs text-[#526056] leading-tight">
            {metrics.orderCount} {lang === 'lo' ? 'ບິນ · ບໍ່ລວມບິນຍົກເລີກ' : 'orders · excl. cancelled'}
          </div>
        </div>

        <div className="surface-mint rounded-2xl p-3 xl:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-[11px] xl:text-xs font-semibold text-[#14532D] leading-tight">
              {lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Actual Received'}
            </div>
            <div className="w-7 h-7 xl:w-8 xl:h-8 rounded-xl bg-white/80 border border-emerald-200 flex items-center justify-center text-[#15803D] shrink-0">
              <Wallet className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
            </div>
          </div>
          <div className="mt-1.5 xl:mt-2 text-sm sm:text-base xl:text-2xl font-bold font-mono-num text-[#15803D] break-words leading-tight">
            {fmtDisp(metrics.actualReceived)}
          </div>
          <div className="mt-1.5 xl:mt-2 text-[10.5px] xl:text-xs text-[#526056] leading-tight">
            {lang === 'lo' ? 'ຍອດຄ້າງຮັບ:' : 'Receivables:'}{' '}
            <span className="font-mono-num font-semibold text-amber-700 break-words">
              {fmtDisp(metrics.outstandingDue)}
            </span>
          </div>
        </div>

        <div className="surface-sky rounded-2xl p-3 xl:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-[11px] xl:text-xs font-semibold text-sky-900 leading-tight">
              {lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ' : 'Gross Profit'}
            </div>
            <div className="w-7 h-7 xl:w-8 xl:h-8 rounded-xl bg-white/80 border border-sky-200 flex items-center justify-center text-sky-800 shrink-0">
              <Coins className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
            </div>
          </div>
          <div className="mt-1.5 xl:mt-2 text-sm sm:text-base xl:text-2xl font-bold font-mono-num text-[#1A241E] break-words leading-tight">
            {fmtDisp(metrics.grossProfit)}
          </div>
          <div className="mt-1.5 xl:mt-2 text-[10.5px] xl:text-xs text-[#526056] leading-tight">
            {lang === 'lo' ? 'ຕົ້ນທຶນຂາຍ:' : 'COGS:'}{' '}
            <span className="font-mono-num break-words">{fmtDisp(metrics.totalCogs)}</span>
          </div>
        </div>

        <div className="surface-amber rounded-2xl p-3 xl:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="text-[11px] xl:text-xs font-semibold text-amber-950 leading-tight">
              {lang === 'lo' ? 'ກຳໄລສຸດທິປະມານ' : 'Est. Net Profit'}
            </div>
            <div className="w-7 h-7 xl:w-8 xl:h-8 rounded-xl bg-white/80 border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
              <Sparkles className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
            </div>
          </div>
          <div
            className={`mt-1.5 xl:mt-2 text-sm sm:text-base xl:text-2xl font-bold font-mono-num break-words leading-tight ${
              metrics.estNetProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'
            }`}
          >
            {fmtDisp(metrics.estNetProfit)}
          </div>
          <div className="mt-1.5 xl:mt-2 text-[10.5px] xl:text-xs text-[#526056] leading-tight">
            {lang === 'lo' ? 'ລາຍຈ່າຍ:' : 'Expenses:'}{' '}
            <span className="font-mono-num break-words">{fmtDisp(metrics.totalExpenses)}</span>
          </div>
        </div>
      </div>

      {/* Daily / Monthly / Yearly Business Summary + Kitchen/Freezer To-Buy Checklist */}
      <div className="surface-card rounded-2xl p-3 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3.5">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#14532D]" />
            <div>
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo'
                  ? summaryMode === 'day'
                    ? 'ສະຫຼຸບປະຈຳວັນ & ລາຍການຕ້ອງຊື້ເຂົ້າຮ້ານ'
                    : summaryMode === 'month'
                      ? 'ສະຫຼຸບປະຈຳເດືອນ & ລາຍການຕ້ອງຊື້ເຂົ້າຮ້ານ'
                      : 'ສະຫຼຸບປະຈຳປີ & ລາຍການຕ້ອງຊື້ເຂົ້າຮ້ານ'
                  : summaryMode === 'day'
                    ? 'Daily Business Summary & Stock Checklist'
                    : summaryMode === 'month'
                      ? 'Monthly Business Summary & Stock Checklist'
                      : 'Yearly Business Summary & Stock Checklist'}
              </h2>
              <p className="text-[11px] text-[#526056]">
                {lang === 'lo'
                  ? summaryMode === 'day'
                    ? 'ເບິ່ງຍອດຂາຍ, ລາຍຈ່າຍຊື້ເຄື່ອງປະຈຳວັນ, ກຳໄລປະມານ ແລະ ຂອງທີ່ໝົດໃນຄົວໄດ້ໃນບ່ອນດຽວ'
                    : summaryMode === 'month'
                      ? 'ເບິ່ງຍອດຂາຍ, ລາຍຈ່າຍຊື້ເຄື່ອງປະຈຳເດືອນ, ກຳໄລປະມານ ແລະ ຂອງທີ່ໝົດໃນຄົວໄດ້ໃນບ່ອນດຽວ'
                      : 'ເບິ່ງຍອດຂາຍ, ລາຍຈ່າຍຊື້ເຄື່ອງປະຈຳປີ, ກຳໄລປະມານ ແລະ ຂອງທີ່ໝົດໃນຄົວໄດ້ໃນບ່ອນດຽວ'
                  : 'Items sold, cash collected, expenses, est. profit, and kitchen out-of-stock checklist'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] p-0.5">
              {(
                [
                  { id: 'day', lo: 'ວັນ', en: 'Day' },
                  { id: 'month', lo: 'ເດືອນ', en: 'Month' },
                  { id: 'year', lo: 'ປີ', en: 'Year' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSummaryMode(m.id)}
                  className={`px-2.5 h-8 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    summaryMode === m.id
                      ? 'btn-primary-grad text-white shadow-sm'
                      : 'text-[#526056] hover:text-[#1A241E]'
                  }`}
                >
                  {lang === 'lo' ? m.lo : m.en}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[#526056]" />
              {summaryMode === 'day' && (
                <input
                  type="date"
                  value={summaryDate}
                  onChange={(e) => setSummaryDate(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
                />
              )}
              {summaryMode === 'month' && (
                <input
                  type="month"
                  value={summaryMonth}
                  onChange={(e) => setSummaryMonth(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
                />
              )}
              {summaryMode === 'year' && (
                <select
                  value={summaryYear}
                  onChange={(e) => setSummaryYear(e.target.value)}
                  className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold text-[#1A241E]"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 xl:gap-3">
          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 xl:p-3.5 min-w-0">
            <div className="text-[10.5px] xl:text-[11px] font-semibold text-[#526056] leading-tight">
              {lang === 'lo'
                ? summaryMode === 'day'
                  ? 'ຈຳນວນຂາຍໄດ້ມື້ນີ້'
                  : summaryMode === 'month'
                    ? 'ຈຳນວນຂາຍໄດ້ເດືອນນີ້'
                    : 'ຈຳນວນຂາຍໄດ້ປີນີ້'
                : summaryMode === 'day'
                  ? 'Items Sold (Day)'
                  : summaryMode === 'month'
                    ? 'Items Sold (Month)'
                    : 'Items Sold (Year)'}
            </div>
            <div className="mt-1 text-sm sm:text-base xl:text-lg font-bold font-mono-num text-[#1A241E] break-words leading-tight">
              {dailySummary.totalQty} <span className="text-[10px] xl:text-xs font-normal text-[#526056]">{lang === 'lo' ? 'ລາຍການ' : 'items'}</span>
            </div>
            <div className="text-[10.5px] xl:text-[11px] text-[#526056] font-mono-num mt-0.5 break-words leading-tight">
              {dailySummary.orderCount} {lang === 'lo' ? 'ບິນ' : 'orders'} · {fmtDisp(dailySummary.netSales)}
            </div>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 xl:p-3.5 min-w-0">
            <div className="text-[10.5px] xl:text-[11px] font-semibold text-[#526056] leading-tight">
              {lang === 'lo'
                ? summaryMode === 'day'
                  ? 'ເງິນຮັບຈິງປະຈຳວັນ'
                  : summaryMode === 'month'
                    ? 'ເງິນຮັບຈິງປະຈຳເດືອນ'
                    : 'ເງິນຮັບຈິງປະຈຳປີ'
                : summaryMode === 'day'
                  ? 'Daily Received'
                  : summaryMode === 'month'
                    ? 'Monthly Received'
                    : 'Yearly Received'}
            </div>
            <div className="mt-1 text-sm sm:text-base xl:text-lg font-bold font-mono-num text-[#15803D] break-words leading-tight">
              {fmtDisp(dailySummary.received)}
            </div>
            <div className="text-[10.5px] xl:text-[11px] text-amber-700 font-mono-num mt-0.5 break-words leading-tight">
              {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Due:'} {fmtDisp(dailySummary.due)}
            </div>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 xl:p-3.5 min-w-0">
            <div className="text-[10.5px] xl:text-[11px] font-semibold text-[#526056] leading-tight">
              {lang === 'lo'
                ? summaryMode === 'day'
                  ? 'ລາຍຈ່າຍປະຈຳວັນ'
                  : summaryMode === 'month'
                    ? 'ລາຍຈ່າຍປະຈຳເດືອນ'
                    : 'ລາຍຈ່າຍປະຈຳປີ'
                : summaryMode === 'day'
                  ? 'Daily Expenses'
                  : summaryMode === 'month'
                    ? 'Monthly Expenses'
                    : 'Yearly Expenses'}
            </div>
            <div className="mt-1 text-sm sm:text-base xl:text-lg font-bold font-mono-num text-red-700 break-words leading-tight">
              {fmtDisp(dailySummary.totalExp)}
            </div>
            <div className="text-[10.5px] xl:text-[11px] text-[#526056] font-mono-num mt-0.5 break-words leading-tight">
              {dailySummary.expCount} {lang === 'lo' ? 'ລາຍການ' : 'entries'} · {lang === 'lo' ? 'ຊື້ເຄື່ອງ:' : 'Market:'}{' '}
              {fmtDisp(dailySummary.marketExp)}
            </div>
          </div>

          <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 xl:p-3.5 min-w-0">
            <div className="text-[10.5px] xl:text-[11px] font-semibold text-[#526056] leading-tight">
              {lang === 'lo'
                ? summaryMode === 'day'
                  ? 'ກຳໄລປະມານປະຈຳວັນ'
                  : summaryMode === 'month'
                    ? 'ກຳໄລປະມານປະຈຳເດືອນ'
                    : 'ກຳໄລປະມານປະຈຳປີ'
                : summaryMode === 'day'
                  ? 'Est. Daily Profit'
                  : summaryMode === 'month'
                    ? 'Est. Monthly Profit'
                    : 'Est. Yearly Profit'}
            </div>
            <div
              className={`mt-1 text-sm sm:text-base xl:text-lg font-bold font-mono-num break-words leading-tight ${
                dailySummary.estProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'
              }`}
            >
              {fmtDisp(dailySummary.estProfit)}
            </div>
            <div className="text-[10.5px] xl:text-[11px] text-[#526056] font-mono-num mt-0.5 break-words leading-tight">
              {lang === 'lo' ? 'ຕົ້ນທຶນສູດ:' : 'COGS:'} {fmtDisp(dailySummary.cogs)}
            </div>
          </div>
        </div>

        {/* Multi-Format Interactive Revenue vs Expense & Profit Charts */}
        <div className="border border-[#E5DFD3] rounded-xl bg-gradient-to-b from-white to-[#FAF7F2]/60 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-[#1A241E] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#14532D]" />
                <span>
                  {lang === 'lo'
                    ? `ກຣາຟວິເຄາະລາຍຮັບ-ລາຍຈ່າຍ & ກຳໄລ (${
                        summaryMode === 'day' ? summaryDate : summaryMode === 'month' ? summaryMonth : summaryYear
                      })`
                    : `Revenue, Expense & Profit Charts (${
                        summaryMode === 'day' ? summaryDate : summaryMode === 'month' ? summaryMonth : summaryYear
                      })`}
                </span>
              </h3>
              <p className="text-[11px] text-[#526056]">
                {lang === 'lo'
                  ? `ສະກຸນເງິນສະແດງຜົນ: ${displayCurrency} · ປ່ຽນຮູບແບບກຣາຟ ແລະ ເລືອກຊ່ວງເວລາ ວັນ / ເດືອນ / ປີ ດ້ານເທິງໄດ້ທັນທີ`
                  : `Showing in ${displayCurrency} · Switch chart format or Day / Month / Year period above`}
              </p>
            </div>

            <div className="inline-flex flex-wrap rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-0.5">
              {(
                [
                  { id: 'grouped_bar', lo: 'ກຣາຟແທ່ງ', en: 'Bar Comparison', icon: BarChart3 },
                  { id: 'trend_area', lo: 'ກຣາຟເສັ້ນ', en: 'Area Trend', icon: LineChart },
                  { id: 'breakdown', lo: 'ສັດສ່ວນລາຍຈ່າຍ', en: 'Breakdown', icon: PieChart },
                ] as const
              ).map((cf) => {
                const Icon = cf.icon;
                const active = chartFormat === cf.id;
                return (
                  <button
                    key={cf.id}
                    type="button"
                    onClick={() => {
                      setChartFormat(cf.id);
                      setHoveredBucketIdx(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      active ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056] hover:text-[#1A241E]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{lang === 'lo' ? cf.lo : cf.en}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Series Legends + Interactive Inspection Pill */}
          {chartFormat !== 'breakdown' && (() => {
            const series = chartAnalytics.series;
            const activeIdx =
              hoveredBucketIdx !== null && hoveredBucketIdx >= 0 && hoveredBucketIdx < series.length
                ? hoveredBucketIdx
                : series.reduce((bestIdx, item, idx, arr) => {
                    const score = item.revenue + item.costPlusExp;
                    const bestScore = arr[bestIdx].revenue + arr[bestIdx].costPlusExp;
                    return score > bestScore ? idx : bestIdx;
                  }, 0);
            const activeItem = series[activeIdx];
            const marginPct =
              activeItem && activeItem.revenue > 0
                ? Math.round((activeItem.netProfit / activeItem.revenue) * 100)
                : 0;

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#1A241E]">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D]" />
                      {lang === 'lo' ? 'ລາຍຮັບ (Revenue)' : 'Revenue'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#1A241E]">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" />
                      {lang === 'lo' ? 'ຕົ້ນທຶນ + ລາຍຈ່າຍ' : 'COGS + Expense'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#1A241E]">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
                      {lang === 'lo' ? 'ກຳໄລສຸດທິ' : 'Net Profit'}
                    </span>
                  </div>

                  {activeItem && (
                    <div className="flex flex-wrap items-center gap-2.5 px-3 py-1.5 rounded-lg bg-white border border-[#E5DFD3] font-mono-num">
                      <span className="font-bold text-[#14532D]">{activeItem.fullLabel}</span>
                      <span className="text-[#15803D]">
                        +{formatMoney(activeItem.revenue, displayCurrency)}
                      </span>
                      <span className="text-red-700">
                        -{formatMoney(activeItem.costPlusExp, displayCurrency)}
                      </span>
                      <span className={`font-bold ${activeItem.netProfit >= 0 ? 'text-amber-700' : 'text-red-700'}`}>
                        {lang === 'lo' ? 'ກຳໄລ:' : 'Net:'} {formatMoney(activeItem.netProfit, displayCurrency)} ({marginPct}%)
                      </span>
                      <span className="text-[#526056]">
                        {activeItem.orders} {lang === 'lo' ? 'ບິນ' : 'ord'}
                      </span>
                    </div>
                  )}
                </div>

                {/* SVG Responsive Grouped Bar Chart OR Multi-Series Area Trend Chart */}
                {(() => {
                  const W = 820;
                  const H = 250;
                  const padL = 62;
                  const padR = 16;
                  const padT = 18;
                  const padB = 34;
                  const plotW = W - padL - padR;
                  const plotH = H - padT - padB;

                  const allVals = series.flatMap((s) => [s.revenue, s.costPlusExp, s.netProfit, 0]);
                  const rawMax = Math.max(...allVals, 1);
                  const rawMin = Math.min(...allVals, 0);
                  const maxVal = rawMax <= 0 ? 1 : rawMax * 1.12;
                  const minVal = rawMin < 0 ? rawMin * 1.12 : 0;
                  const range = Math.max(1, maxVal - minVal);
                  const yFor = (val: number) => padT + ((maxVal - val) / range) * plotH;
                  const zeroY = yFor(0);

                  const tickCount = 4;
                  const yTicks = Array.from({ length: tickCount + 1 }, (_, i) => minVal + (range * i) / tickCount);

                  if (chartFormat === 'grouped_bar') {
                    const groupW = plotW / Math.max(1, series.length);
                    const innerW = Math.min(34, groupW * 0.78);
                    const barW = Math.max(3, innerW / 3 - 1);

                    return (
                      <div className="w-full overflow-x-auto">
                        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[540px] h-56 select-none">
                          {yTicks.map((tv, idx) => {
                            const ty = yFor(tv);
                            return (
                              <g key={idx}>
                                <line
                                  x1={padL}
                                  y1={ty}
                                  x2={W - padR}
                                  y2={ty}
                                  stroke={Math.abs(tv) < 0.001 ? '#94A3B8' : '#E5DFD3'}
                                  strokeWidth={Math.abs(tv) < 0.001 ? 1.3 : 1}
                                  strokeDasharray={Math.abs(tv) < 0.001 ? undefined : '3 3'}
                                />
                                <text
                                  x={padL - 8}
                                  y={ty + 3.5}
                                  textAnchor="end"
                                  className="fill-[#526056] text-[10px] font-mono-num"
                                >
                                  {formatCompactAxis(tv, displayCurrency)}
                                </text>
                              </g>
                            );
                          })}

                          {series.map((item, i) => {
                            const cx = padL + i * groupW + groupW / 2;
                            const startX = cx - (barW * 3 + 2) / 2;
                            const isHover = activeIdx === i;

                            const drawBar = (val: number, bx: number, fill: string, negFill?: string) => {
                              const topY = val >= 0 ? yFor(val) : zeroY;
                              const barH = Math.max(val === 0 ? 0 : 2, Math.abs(yFor(val) - zeroY));
                              return (
                                <rect
                                  x={bx}
                                  y={topY}
                                  width={barW}
                                  height={barH}
                                  rx={2}
                                  fill={val < 0 && negFill ? negFill : fill}
                                  opacity={hoveredBucketIdx === null || isHover ? 0.95 : 0.45}
                                />
                              );
                            };

                            return (
                              <g
                                key={i}
                                onMouseEnter={() => setHoveredBucketIdx(i)}
                                onClick={() => setHoveredBucketIdx(i)}
                                className="cursor-pointer"
                              >
                                <rect
                                  x={padL + i * groupW}
                                  y={padT}
                                  width={groupW}
                                  height={plotH}
                                  fill={isHover ? '#14532D' : 'transparent'}
                                  opacity={isHover ? 0.05 : 0}
                                  rx={4}
                                />
                                {drawBar(item.revenue, startX, '#15803D')}
                                {drawBar(item.costPlusExp, startX + barW + 1, '#DC2626')}
                                {drawBar(item.netProfit, startX + (barW + 1) * 2, '#D97706', '#991B1B')}
                                {item.label && (
                                  <text
                                    x={cx}
                                    y={H - 12}
                                    textAnchor="middle"
                                    className={`text-[10px] font-mono-num ${
                                      isHover ? 'fill-[#14532D] font-bold' : 'fill-[#526056]'
                                    }`}
                                  >
                                    {item.label}
                                  </text>
                                )}
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    );
                  }

                  // Area / Line Trend Chart
                  const stepX = series.length > 1 ? plotW / (series.length - 1) : plotW;
                  const xFor = (i: number) => (series.length > 1 ? padL + i * stepX : padL + plotW / 2);

                  const revPts = series.map((s, i) => `${xFor(i)},${yFor(s.revenue)}`).join(' ');
                  const costPts = series.map((s, i) => `${xFor(i)},${yFor(s.costPlusExp)}`).join(' ');
                  const netPts = series.map((s, i) => `${xFor(i)},${yFor(s.netProfit)}`).join(' ');

                  const revArea = `${xFor(0)},${zeroY} ${revPts} ${xFor(series.length - 1)},${zeroY}`;
                  const costArea = `${xFor(0)},${zeroY} ${costPts} ${xFor(series.length - 1)},${zeroY}`;

                  return (
                    <div className="w-full overflow-x-auto">
                      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[540px] h-56 select-none">
                        <defs>
                          <linearGradient id="dashRevGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#15803D" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#15803D" stopOpacity="0.02" />
                          </linearGradient>
                          <linearGradient id="dashCostGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#DC2626" stopOpacity="0.18" />
                            <stop offset="100%" stopColor="#DC2626" stopOpacity="0.02" />
                          </linearGradient>
                        </defs>

                        {yTicks.map((tv, idx) => {
                          const ty = yFor(tv);
                          return (
                            <g key={idx}>
                              <line
                                x1={padL}
                                y1={ty}
                                x2={W - padR}
                                y2={ty}
                                stroke={Math.abs(tv) < 0.001 ? '#94A3B8' : '#E5DFD3'}
                                strokeWidth={Math.abs(tv) < 0.001 ? 1.3 : 1}
                                strokeDasharray={Math.abs(tv) < 0.001 ? undefined : '3 3'}
                              />
                              <text
                                x={padL - 8}
                                y={ty + 3.5}
                                textAnchor="end"
                                className="fill-[#526056] text-[10px] font-mono-num"
                              >
                                {formatCompactAxis(tv, displayCurrency)}
                              </text>
                            </g>
                          );
                        })}

                        <polygon points={revArea} fill="url(#dashRevGrad)" />
                        <polygon points={costArea} fill="url(#dashCostGrad)" />

                        <polyline fill="none" stroke="#15803D" strokeWidth="2.5" strokeLinejoin="round" points={revPts} />
                        <polyline fill="none" stroke="#DC2626" strokeWidth="2" strokeDasharray="5 3" strokeLinejoin="round" points={costPts} />
                        <polyline fill="none" stroke="#D97706" strokeWidth="2.2" strokeLinejoin="round" points={netPts} />

                        {series.map((s, i) => {
                          const cx = xFor(i);
                          const isHover = activeIdx === i;
                          const hitW = Math.max(14, stepX);
                          return (
                            <g
                              key={i}
                              onMouseEnter={() => setHoveredBucketIdx(i)}
                              onClick={() => setHoveredBucketIdx(i)}
                              className="cursor-pointer"
                            >
                              {isHover && (
                                <line
                                  x1={cx}
                                  y1={padT}
                                  x2={cx}
                                  y2={H - padB}
                                  stroke="#14532D"
                                  strokeWidth="1"
                                  strokeDasharray="3 3"
                                  opacity={0.5}
                                />
                              )}
                              <rect
                                x={cx - hitW / 2}
                                y={padT}
                                width={hitW}
                                height={plotH}
                                fill="transparent"
                              />
                              <circle cx={cx} cy={yFor(s.revenue)} r={isHover ? 5 : 3} fill="#15803D" stroke="#FFFFFF" strokeWidth="1.5" />
                              <circle cx={cx} cy={yFor(s.costPlusExp)} r={isHover ? 4.5 : 2.5} fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.2" />
                              <circle cx={cx} cy={yFor(s.netProfit)} r={isHover ? 4.5 : 2.5} fill="#D97706" stroke="#FFFFFF" strokeWidth="1.2" />
                              {s.label && (
                                <text
                                  x={cx}
                                  y={H - 12}
                                  textAnchor="middle"
                                  className={`text-[10px] font-mono-num ${
                                    isHover ? 'fill-[#14532D] font-bold' : 'fill-[#526056]'
                                  }`}
                                >
                                  {s.label}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                })()}
              </div>
            );
          })()}

          {/* Expense Donut & Channel Breakdown */}
          {chartFormat === 'breakdown' && (
            <div className="grid grid-cols-12 gap-3 xl:gap-4 items-center">
              <div className="col-span-12 lg:col-span-6 bg-white border border-[#E5DFD3] rounded-xl p-3 xl:p-4 flex flex-col sm:flex-row items-center gap-3 xl:gap-5 min-w-0">
                {(() => {
                  const r = 46;
                  const circ = 2 * Math.PI * r;
                  const total = Math.max(1, chartAnalytics.totalExpenseDisp);
                  let accLen = 0;

                  return (
                    <>
                      <div className="relative w-28 h-28 xl:w-36 xl:h-36 shrink-0">
                        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
                          <circle cx="60" cy="60" r={r} fill="none" stroke="#EFECE4" strokeWidth="16" />
                          {chartAnalytics.expenseBreakdown.map((seg, i) => {
                            const segLen = (seg.valueDisp / total) * circ;
                            const dashArray = `${segLen} ${circ - segLen}`;
                            const dashOffset = -accLen;
                            accLen += segLen;
                            return (
                              <circle
                                key={i}
                                cx="60"
                                cy="60"
                                r={r}
                                fill="none"
                                stroke={seg.color}
                                strokeWidth="16"
                                strokeDasharray={dashArray}
                                strokeDashoffset={dashOffset}
                              />
                            );
                          })}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                          <span className="text-[9.5px] xl:text-[10px] text-[#526056] font-semibold">
                            {lang === 'lo' ? 'ລາຍຈ່າຍລວມ' : 'Total Exp.'}
                          </span>
                          <span className="text-[10px] xl:text-xs font-bold font-mono-num text-[#1A241E] leading-tight break-words">
                            {formatMoney(chartAnalytics.totalExpenseDisp, displayCurrency)}
                          </span>
                        </div>
                      </div>

                      <div className="flex-1 min-w-0 w-full space-y-2 max-h-40 overflow-y-auto">
                        {chartAnalytics.expenseBreakdown.length === 0 ? (
                          <div className="text-xs text-[#526056] py-4 text-center">
                            {lang === 'lo' ? 'ຍັງບໍ່ມີລາຍຈ່າຍໃນຊ່ວງເວລານີ້.' : 'No expenses in selected period.'}
                          </div>
                        ) : (
                          chartAnalytics.expenseBreakdown.map((seg) => (
                            <div key={seg.category} className="flex items-center justify-between gap-2 text-[11px] xl:text-xs min-w-0">
                              <span className="inline-flex items-center gap-1.5 min-w-0 font-medium text-[#1A241E]">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: seg.color }}
                                />
                                <span className="truncate">{seg.label}</span>
                              </span>
                              <span className="font-mono-num text-[#526056] shrink-0">
                                {formatMoney(seg.valueDisp, displayCurrency)} ({seg.pct}%)
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>

              <div className="col-span-12 lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5 xl:gap-3 min-w-0">
                <div className="bg-white border border-[#E5DFD3] rounded-xl p-3 xl:p-4 space-y-2.5 min-w-0">
                  <div className="text-[11px] xl:text-xs font-bold text-[#14532D]">
                    {lang === 'lo' ? 'ຍອດຂາຍຕາມປະເພດອໍເດີ' : 'Sales by Order Channel'}
                  </div>
                  <div className="space-y-2">
                    {chartAnalytics.orderChannels.map((ch) => {
                      const maxCh = Math.max(1, ...chartAnalytics.orderChannels.map((c) => c.revenueDisp));
                      const pct = Math.round((ch.revenueDisp / maxCh) * 100);
                      return (
                        <div key={ch.type} className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 text-[10.5px] xl:text-[11px] min-w-0">
                            <span className="font-semibold text-[#1A241E] truncate">
                              {ch.label} ({ch.count})
                            </span>
                            <span className="font-mono-num text-[#15803D] font-semibold shrink-0">
                              {formatMoney(ch.revenueDisp, displayCurrency)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#EFECE4] overflow-hidden">
                            <div className="h-full rounded-full bg-[#15803D]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-white border border-[#E5DFD3] rounded-xl p-3 xl:p-4 space-y-2.5 min-w-0">
                  <div className="text-[11px] xl:text-xs font-bold text-[#14532D]">
                    {lang === 'lo' ? 'ຮັບເງິນຕາມຊ່ອງທາງ (ຢືນຢັນແລ້ວ)' : 'Verified Payments by Method'}
                  </div>
                  <div className="space-y-2">
                    {chartAnalytics.paymentChannels.map((pm) => {
                      const maxPm = Math.max(1, ...chartAnalytics.paymentChannels.map((m) => m.amountDisp));
                      const pct = Math.round((pm.amountDisp / maxPm) * 100);
                      return (
                        <div key={pm.method} className="space-y-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 text-[10.5px] xl:text-[11px] min-w-0">
                            <span className="font-semibold text-[#1A241E] truncate">
                              {pm.label} ({pm.count})
                            </span>
                            <span className="font-mono-num text-sky-800 font-semibold shrink-0">
                              {formatMoney(pm.amountDisp, displayCurrency)}
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#EFECE4] overflow-hidden">
                            <div className="h-full rounded-full bg-[#0369A1]" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Sold Items Breakdown */}
          <div className="border border-[#E5DFD3] rounded-lg p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#1A241E]">
                {lang === 'lo'
                  ? summaryMode === 'day'
                    ? `ລາຍການທີ່ຂາຍໄດ້ໃນວັນທີເລືອກ (${summaryDate})`
                    : summaryMode === 'month'
                      ? `ລາຍການທີ່ຂາຍໄດ້ໃນເດືອນເລືອກ (${summaryMonth})`
                      : `ລາຍການທີ່ຂາຍໄດ້ໃນປີເລືອກ (${summaryYear})`
                  : summaryMode === 'day'
                    ? `Items Sold on ${summaryDate}`
                    : summaryMode === 'month'
                      ? `Items Sold in ${summaryMonth}`
                      : `Items Sold in ${summaryYear}`}
              </h3>
              <button
                type="button"
                onClick={() => setActiveView('reports')}
                className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
              >
                {lang === 'lo' ? 'ເບິ່ງລາຍງານເຕັມ' : 'Full Report'}
              </button>
            </div>
            {dailySummary.soldItems.length === 0 ? (
              <p className="text-xs text-[#526056] py-2">
                {lang === 'lo'
                  ? summaryMode === 'day'
                    ? 'ຍັງບໍ່ມີຍອດຂາຍໃນວັນທີນີ້.'
                    : summaryMode === 'month'
                      ? 'ຍັງບໍ່ມີຍອດຂາຍໃນເດືອນນີ້.'
                      : 'ຍັງບໍ່ມີຍອດຂາຍໃນປີນີ້.'
                  : summaryMode === 'day'
                    ? 'No sales recorded for this date.'
                    : summaryMode === 'month'
                      ? 'No sales recorded for this month.'
                      : 'No sales recorded for this year.'}
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto divide-y divide-[#E5DFD3] text-xs">
                {dailySummary.soldItems.map((it, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5">
                    <span className="font-medium text-[#1A241E] truncate pr-2">
                      <span className="font-mono-num font-bold text-[#14532D]">{it.qty}×</span> {it.name}
                    </span>
                    <span className="font-mono-num text-[#526056] shrink-0">
                      {fmtDisp(it.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Kitchen/Freezer Consolidated To-Buy Checklist */}
          <div className="border border-[#E5DFD3] rounded-lg p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-[#1A241E]">
                {lang === 'lo'
                  ? `ລາຍການວັດຖຸດິບໝົດ / ຮອດຂັ້ນຕ່ຳ (${consolidatedAlerts.totalAlertCount})`
                  : `To-Buy / Min-Stock Consolidated (${consolidatedAlerts.totalAlertCount})`}
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {(consolidatedAlerts.unlinkedRecipeIngredients.length > 0 ||
                  consolidatedAlerts.duplicateGroups.length > 0) && (
                  <>
                    <button
                      type="button"
                      onClick={() => void consolidateAllSharedIngredients()}
                      className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                    >
                      {lang === 'lo' ? 'ຮວມເຂົ້າສາງ' : 'Unify'}
                    </button>
                    <span className="text-[#E5DFD3]">|</span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => openInventoryToBuy()}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'lo' ? 'ກວດສາງລວມ' : 'View To-Buy'}
                </button>
                <span className="text-[#E5DFD3]">|</span>
                <button
                  type="button"
                  onClick={() => openPurchasingAutoFill()}
                  className="text-[11px] font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  {lang === 'lo' ? 'ສ້າງ PO ຊື້ລວມ' : 'Create PO'}
                </button>
              </div>
            </div>
            {consolidatedAlerts.totalAlertCount === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#15803D] py-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'lo' ? 'ວັດຖຸດິບໃນຄົວ & ຕູ້ແຊ່ພ້ອມໃຊ້ທຸກລາຍການ.' : 'All kitchen & freezer items are stocked.'}
                </span>
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto divide-y divide-[#E5DFD3] text-xs">
                {toBuyIngredients.map((item) => {
                  const ing = item.ingredient;
                  const unitLabel = formatBaseUnitLabel(ing.baseUnit, lang, `${ing.nameLo} ${ing.name}`);
                  return (
                    <div key={item.canonicalKey} className="flex items-center justify-between py-1.5 gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[#1A241E] truncate">
                          {lang === 'lo' ? ing.nameLo : ing.name}
                        </div>
                        <div className="text-[10px] text-[#526056] font-mono-num truncate">
                          {lang === 'lo'
                            ? `ເຫຼືອ ${item.onHand.toLocaleString()} · ຕ້ອງການ/ມື້ ${Math.ceil(item.dailyTargetBase).toLocaleString()} ${unitLabel}`
                            : `Stock ${item.onHand.toLocaleString()} · Daily ${Math.ceil(item.dailyTargetBase).toLocaleString()} ${unitLabel}`}
                          {item.menuCount > 0
                            ? lang === 'lo'
                              ? ` · ລວມ ${item.menuCount} ເມນູ`
                              : ` · ${item.menuCount} menus`
                            : ''}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-semibold text-[11px] font-mono-num shrink-0 ${
                          item.isOut
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {lang === 'lo'
                          ? `ຊື້ +${item.toBuyBase.toLocaleString()} ${unitLabel}`
                          : `Buy +${item.toBuyBase.toLocaleString()} ${unitLabel}`}
                      </span>
                    </div>
                  );
                })}
                {consolidatedAlerts.unlinkedRecipeIngredients.map((u) => {
                  const unitLabel = formatBaseUnitLabel(u.baseUnit, lang, `${u.displayNameLo} ${u.displayNameEn}`);
                  return (
                    <div key={u.canonicalKey} className="flex items-center justify-between py-1.5 gap-2 bg-rose-50/40 px-1 rounded">
                      <div className="min-w-0">
                        <div className="font-medium text-[#1A241E] truncate">
                          {lang === 'lo' ? u.displayNameLo : u.displayNameEn}
                        </div>
                        <div className="text-[10px] text-[#526056] font-mono-num truncate">
                          {lang === 'lo'
                            ? `ຕ້ອງການ/ມື້ ${Math.ceil(u.dailyTargetBase).toLocaleString()} ${unitLabel} · ລວມ ${u.menuCount} ເມນູ`
                            : `Daily ${Math.ceil(u.dailyTargetBase).toLocaleString()} ${unitLabel} · ${u.menuCount} menus`}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded font-semibold text-[11px] font-mono-num shrink-0 bg-red-50 text-red-700 border border-red-200">
                        {lang === 'lo'
                          ? `ຊື້ +${u.toBuyBase.toLocaleString()} ${unitLabel}`
                          : `Buy +${u.toBuyBase.toLocaleString()} ${unitLabel}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Operational Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 xl:gap-4">
        <button
          type="button"
          onClick={() => setActiveView('kds')}
          className="surface-card rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 hover:border-[#14532D] transition-all cursor-pointer text-left min-w-0"
        >
          <div className="flex items-center gap-2.5 xl:gap-3 min-w-0">
            <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl bg-gradient-to-br from-emerald-100 to-[#FAF7F2] text-[#14532D] flex items-center justify-center border border-emerald-200/70 shrink-0">
              <ChefHat className="w-4 h-4 xl:w-5 xl:h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] xl:text-xs text-[#526056]">{lang === 'lo' ? 'ອໍເດີໃນຄົວ KDS' : 'Active KDS Tickets'}</div>
              <div className="text-base xl:text-lg font-bold font-mono-num text-[#1A241E]">{activeTickets}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#526056] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveView('online_orders')}
          className="surface-card rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 hover:border-[#14532D] transition-all cursor-pointer text-left min-w-0"
        >
          <div className="flex items-center gap-2.5 xl:gap-3 min-w-0">
            <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl bg-gradient-to-br from-sky-100 to-[#FAF7F2] text-sky-900 flex items-center justify-center border border-sky-200/70 shrink-0">
              <ShoppingBag className="w-4 h-4 xl:w-5 xl:h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] xl:text-xs text-[#526056]">
                {lang === 'lo' ? 'ອໍເດີອອນລາຍໃໝ່' : 'Pending Online Orders'}
              </div>
              <div className="text-base xl:text-lg font-bold font-mono-num text-[#1A241E]">{pendingOnline}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#526056] shrink-0" />
        </button>

        <button
          type="button"
          onClick={() => setActiveView('finance')}
          className="surface-card rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 hover:border-[#14532D] transition-all cursor-pointer text-left min-w-0"
        >
          <div className="flex items-center gap-2.5 xl:gap-3 min-w-0">
            <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl bg-gradient-to-br from-amber-100 to-[#FAF7F2] text-amber-900 flex items-center justify-center border border-amber-200/70 shrink-0">
              <Wallet className="w-4 h-4 xl:w-5 xl:h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] xl:text-xs text-[#526056]">{lang === 'lo' ? 'ກະເງິນທີ່ເປີດຢູ່' : 'Open Cash Shifts'}</div>
              <div className="text-base xl:text-lg font-bold font-mono-num text-[#1A241E]">{openShifts}</div>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[#526056] shrink-0" />
        </button>
      </div>

      {/* Multi-Branch Comparison + Inventory Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 xl:gap-6">
        <div className="lg:col-span-2 surface-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5DFD3] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Store className="w-4 h-4 text-[#14532D]" />
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ສະຫຼຸບຍອດແຍກຕາມສາຂາ' : 'Branch Performance Summary'}
              </h2>
            </div>
            <span className="text-xs text-[#526056] font-mono-num">{displayCurrency}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFD3] bg-[#FAF7F2] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ບິນ' : 'Orders'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຍອດຂາຍ' : 'Net Sales'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຮັບຈິງ' : 'Received'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄ້າງຮັບ' : 'Due'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ກຳໄລປະມານ' : 'Est. Net'}</th>
                </tr>
              </thead>
              <tbody>
                {branchRows.map((row) => (
                  <tr key={row.branch.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                    <td className="px-4 py-3 font-medium text-[#1A241E]">
                      {lang === 'lo' ? row.branch.nameLo : row.branch.name}
                      <span className="ml-2 text-xs text-[#526056] font-mono-num">{row.branch.code}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">{row.ordersCount}</td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {fmtDisp(row.sales)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#15803D]">
                      {fmtDisp(row.received)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-amber-700">
                      {fmtDisp(row.due)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {fmtDisp(row.estNet)}
                    </td>
                  </tr>
                ))}
                {selectedBranchId === 'all' && branchRows.length > 1 && (
                  <tr className="bg-[#EAF7EE] border-t-2 border-[#7BB894] font-bold text-[#14532D]">
                    <td className="px-4 py-3">{lang === 'lo' ? 'ລວມທຸກສາຂາ' : 'All Branches Total'}</td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {branchRows.reduce((s, r) => s + r.ordersCount, 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {fmtDisp(branchRows.reduce((s, r) => s + r.sales, 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-[#15803D]">
                      {fmtDisp(branchRows.reduce((s, r) => s + r.received, 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-amber-700">
                      {fmtDisp(branchRows.reduce((s, r) => s + r.due, 0))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {fmtDisp(branchRows.reduce((s, r) => s + r.estNet, 0))}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock & Expiry Alerts */}
        <div className="surface-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#1A241E] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>{lang === 'lo' ? 'ແຈ້ງເຕືອນສາງ & ໝົດອາຍຸ' : 'Stock & Expiry Alerts'}</span>
            </h2>
            <button
              type="button"
              onClick={() => setActiveView('inventory')}
              className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
            >
              {lang === 'lo' ? 'ເບິ່ງສາງ' : 'Inventory'}
            </button>
          </div>

          {toBuyIngredients.length === 0 && expiringSoonBatches.length === 0 ? (
            <p className="text-xs text-[#526056]">
              {lang === 'lo' ? 'ວັດຖຸດິບທຸກລາຍການຢູ່ໃນລະດັບປົກກະຕິ.' : 'All ingredients are above minimum threshold.'}
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              {toBuyIngredients.slice(0, 5).map((item) => {
                const ing = item.ingredient;
                const unitLabel = formatBaseUnitLabel(ing.baseUnit, lang, `${ing.nameLo} ${ing.name}`);
                return (
                  <div key={item.canonicalKey} className="flex items-center justify-between py-2 border-b border-[#E5DFD3] last:border-0">
                    <span className="font-medium text-[#1A241E]">{lang === 'lo' ? ing.nameLo : ing.name}</span>
                    <span className="font-mono-num text-red-700 font-semibold">
                      {lang === 'lo' ? 'ຊື້ +' : 'Buy +'}{item.toBuyBase.toLocaleString()} {unitLabel}
                    </span>
                  </div>
                );
              })}

              {expiringSoonBatches.slice(0, 4).map((b, idx) => (
                <div key={idx} className="flex items-center justify-between py-2 border-b border-[#E5DFD3] last:border-0">
                  <span className="font-medium text-[#1A241E]">{b.ingName}</span>
                  <span className="font-mono-num text-amber-700 font-semibold">
                    {lang === 'lo' ? 'ໝົດອາຍຸ' : 'Exp'} {b.expiryDate}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
