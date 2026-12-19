import { useMemo, useState } from 'react';
import { BarChart3, Boxes, Calendar, CheckCircle2, CheckSquare, ClipboardList, Download, RotateCcw, Square } from 'lucide-react';
import { UAT_CHECKLIST_ITEMS, labelIngCategory } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { CurrencyCode } from '../types/cafe';
import { convertCurrency, formatMoney, toLocalYMD } from '../utils/cafeMath';
import { buildCsvContent, downloadCsvFile } from '../utils/csvHelper';
import { computeConsolidatedToBuyAlerts, formatBaseUnitLabel, getCanonicalKeyForIngredient } from '../utils/inventoryAlerts';

export function ReportsView() {
  const {
    lang,
    selectedBranchId,
    accessibleBranches,
    orders,
    payments,
    expenses,
    ingredients,
    recipes,
    products,
    stockMovements,
    settings,
    uatCheckedIds,
    toggleUatItem,
    resetUatChecklist,
  } = useCafe();

  const [tab, setTab] = useState<'sales' | 'materials' | 'uat'>('sales');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dailyDate, setDailyDate] = useState<string>(() => toLocalYMD());
  const [matCatFilter, setMatCatFilter] = useState<string>('all');

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;

  const filteredOrders = useMemo(() => {
    const fromMs = dateFrom ? Date.parse(dateFrom) : 0;
    const toMs = dateTo ? Date.parse(dateTo) + 86399999 : Infinity;
    return orders.filter(
      (o) => o.status !== 'cancelled' && branchFilter(o.branchId) && o.createdAtMs >= fromMs && o.createdAtMs <= toMs,
    );
  }, [dateFrom, dateTo, orders, selectedBranchId]);

  const summary = useMemo(() => {
    let gross = 0;
    let serviceAndTax = 0;
    let discounts = 0;
    let promoDiscounts = 0;
    let manualDiscounts = 0;
    let netSales = 0;
    let received = 0;
    let due = 0;
    let cogs = 0;
    const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};

    for (const o of filteredOrders) {
      const promoVal = o.promoDiscountAmount || 0;
      const manualVal = Math.max(0, (o.discountAmount || 0) - promoVal);
      gross += convertCurrency(o.subtotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      serviceAndTax += convertCurrency(
        (o.serviceChargeAmount || 0) + (o.taxAmount || 0),
        o.currency,
        settings.baseCurrency,
        o.exchangeRatesSnapshot,
      );
      discounts += convertCurrency(o.discountAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      promoDiscounts += convertCurrency(promoVal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      manualDiscounts += convertCurrency(manualVal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;

      for (const it of o.items) {
        if (it.voided) continue;
        const curr = itemMap[it.productId] || { name: lang === 'lo' ? it.nameLo : it.name, qty: 0, revenue: 0 };
        curr.qty += it.qty;
        curr.revenue += it.qty * (it.unitPrice + it.modifierDelta);
        itemMap[it.productId] = curr;
      }
    }

    const byCurrency: Record<CurrencyCode, number> = { LAK: 0, THB: 0, USD: 0 };
    for (const p of payments) {
      if (p.status === 'verified' && branchFilter(p.branchId)) {
        byCurrency[p.currency] = (byCurrency[p.currency] || 0) + p.amount;
      }
    }

    const fromMs = dateFrom ? Date.parse(dateFrom) : 0;
    const toMs = dateTo ? Date.parse(dateTo) + 86399999 : Infinity;
    const filteredExpenses = expenses.filter((e) => {
      if (!branchFilter(e.branchId)) return false;
      const expMs = e.paidDate ? Date.parse(e.paidDate) : e.createdAtMs;
      return expMs >= fromMs && expMs <= toMs;
    });
    const expTotal = filteredExpenses.reduce((s, e) => s + (e.baseAmount || 0), 0);
    const topItems = Object.values(itemMap)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    return {
      gross,
      serviceAndTax,
      discounts,
      promoDiscounts,
      manualDiscounts,
      netSales,
      received,
      due,
      cogs,
      grossProfit: netSales - cogs,
      expTotal,
      netProfit: netSales - cogs - expTotal,
      byCurrency,
      topItems,
    };
  }, [dateFrom, dateTo, expenses, filteredOrders, lang, payments, selectedBranchId, settings.baseCurrency]);

  const branchBreakdown = useMemo(() => {
    if (selectedBranchId !== 'all') return [];
    const fromMs = dateFrom ? Date.parse(dateFrom) : 0;
    const toMs = dateTo ? Date.parse(dateTo) + 86399999 : Infinity;
    return accessibleBranches.map((b) => {
      const bOrders = filteredOrders.filter((o) => o.branchId === b.id);
      let gross = 0;
      let manualDiscounts = 0;
      let discounts = 0;
      let netSales = 0;
      let received = 0;
      let due = 0;
      let cogs = 0;
      for (const o of bOrders) {
        const promoVal = o.promoDiscountAmount || 0;
        const manualVal = Math.max(0, (o.discountAmount || 0) - promoVal);
        gross += convertCurrency(o.subtotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
        discounts += convertCurrency(o.discountAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
        manualDiscounts += convertCurrency(manualVal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
        netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
        received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
        due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
        cogs += o.cogsCost || 0;
      }
      const exp = expenses
        .filter((e) => {
          if (e.branchId !== b.id) return false;
          const expMs = e.paidDate ? Date.parse(e.paidDate) : e.createdAtMs;
          return expMs >= fromMs && expMs <= toMs;
        })
        .reduce((s, e) => s + (e.baseAmount || 0), 0);
      return {
        branch: b,
        orderCount: bOrders.length,
        gross,
        discounts,
        manualDiscounts,
        netSales,
        received,
        due,
        cogs,
        exp,
        estNetProfit: netSales - cogs - exp,
      };
    });
  }, [accessibleBranches, dateFrom, dateTo, expenses, filteredOrders, selectedBranchId, settings.baseCurrency]);

  const dailySummary = useMemo(() => {
    const dayOrders = orders.filter(
      (o) => o.status !== 'cancelled' && branchFilter(o.branchId) && toLocalYMD(o.createdAtMs) === dailyDate,
    );
    let netSales = 0;
    let received = 0;
    let due = 0;
    let cogs = 0;
    let soldQty = 0;
    let manualDiscounts = 0;
    let discounts = 0;
    const itemMap: Record<string, { name: string; qty: number; revenue: number }> = {};
    for (const o of dayOrders) {
      const promoVal = o.promoDiscountAmount || 0;
      const manualVal = Math.max(0, (o.discountAmount || 0) - promoVal);
      discounts += convertCurrency(o.discountAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      manualDiscounts += convertCurrency(manualVal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      netSales += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      received += convertCurrency(o.paidAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      due += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      cogs += o.cogsCost || 0;
      for (const it of o.items) {
        if (it.voided) continue;
        soldQty += it.qty;
        const key = it.productId || it.name;
        const curr = itemMap[key] || { name: lang === 'lo' ? it.nameLo : it.name, qty: 0, revenue: 0 };
        curr.qty += it.qty;
        curr.revenue += it.qty * (it.unitPrice + it.modifierDelta);
        itemMap[key] = curr;
      }
    }
    const dayExpenses = expenses.filter(
      (e) => branchFilter(e.branchId) && (e.paidDate || toLocalYMD(e.createdAtMs)) === dailyDate,
    );
    const expTotal = dayExpenses.reduce((s, e) => s + (e.baseAmount || 0), 0);
    const marketExp = dayExpenses
      .filter((e) => e.category === 'ingredients')
      .reduce((s, e) => s + (e.baseAmount || 0), 0);
    return {
      orderCount: dayOrders.length,
      soldQty,
      discounts,
      manualDiscounts,
      netSales,
      received,
      due,
      cogs,
      expTotal,
      marketExp,
      estProfit: netSales - cogs - expTotal,
      soldItems: Object.values(itemMap).sort((a, b) => b.qty - a.qty),
    };
  }, [dailyDate, expenses, lang, orders, selectedBranchId, settings.baseCurrency]);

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

  const exportCsv = () => {
    const header =
      'OrderNumber,Branch,Source,Type,Currency,Subtotal,PromoDiscount,ServiceCharge,VAT,ExtraDiscount,TotalDiscount,NetTotal,Paid,Due,COGS,Status\n';
    const rows = filteredOrders
      .map((o) => {
        const promoDisc = o.promoDiscountAmount || 0;
        const extraDisc = Math.max(0, (o.discountAmount || 0) - promoDisc);
        return [
          o.orderNumber,
          o.branchId,
          o.source,
          o.orderType,
          o.currency,
          o.subtotal,
          promoDisc,
          o.serviceChargeAmount,
          o.taxAmount,
          extraDisc,
          o.discountAmount,
          o.netTotal,
          o.paidAmount,
          o.dueAmount,
          o.cogsCost,
          o.status,
        ].join(',');
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `restaurant-sd-coffee-tld-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const materialReport = useMemo(() => {
    const fromMs = dateFrom ? Date.parse(dateFrom) : 0;
    const toMs = dateTo ? Date.parse(dateTo) + 86399999 : Infinity;
    const filteredMoves = stockMovements.filter(
      (m) => branchFilter(m.branchId) && m.createdAtMs >= fromMs && m.createdAtMs <= toMs,
    );

    const activeIngs = ingredients.filter((i) => !i.isArchived);
    const categoriesSet = Array.from(new Set(activeIngs.map((i) => i.category || 'Other')));

    // Group active ingredients by canonical key so duplicate headings never appear twice
    const groupedIngsMap = new Map<string, typeof activeIngs>();
    for (const ing of activeIngs) {
      const ck = getCanonicalKeyForIngredient(ing);
      const list = groupedIngsMap.get(ck) || [];
      list.push(ing);
      groupedIngsMap.set(ck, list);
    }

    const rows = Array.from(groupedIngsMap.values())
      .map((group) => group[0])
      .filter((ing) => matCatFilter === 'all' || (ing.category || 'Other') === matCatFilter)
      .map((ing) => {
        const ck = getCanonicalKeyForIngredient(ing);
        const group = groupedIngsMap.get(ck) || [ing];
        const groupIds = new Set(group.map((g) => g.id));

        let currentStock = 0;
        let minStock = 0;
        let stockValue = 0;
        let isOutFlag = false;
        let isLowFlag = false;
        for (const g of group) {
          const st =
            selectedBranchId === 'all'
              ? accessibleBranches.reduce((s, b) => s + (g.branchStocks?.[b.id] ?? 0), 0)
              : g.branchStocks?.[selectedBranchId] ?? 0;
          currentStock += st;
          stockValue += st * (g.wacCostPerBaseUnit || 0);
          const gMin =
            selectedBranchId === 'all' ? (g.minStock || 0) * Math.max(1, accessibleBranches.length) : g.minStock || 0;
          minStock = Math.max(minStock, gMin);
          if (g.kitchenStatus === 'out') isOutFlag = true;
          if (g.kitchenStatus === 'low') isLowFlag = true;
        }

        let usedQty = 0;
        let receivedQty = 0;
        for (const mv of filteredMoves) {
          if (!groupIds.has(mv.ingredientId)) continue;
          if (mv.type === 'sale_deduct' || mv.type === 'issue' || mv.type === 'spoilage') {
            usedQty += Math.abs(mv.qtyBase);
          } else if (mv.type === 'receive') {
            receivedQty += Math.abs(mv.qtyBase);
          }
        }
        const neededToBuy = Math.max(0, minStock - currentStock);
        const estRestockCost = neededToBuy * (ing.wacCostPerBaseUnit || 0);
        const isOut = currentStock <= 0 || isOutFlag;
        const isLow = !isOut && (currentStock <= minStock || isLowFlag);

        return {
          ing,
          category: ing.category || 'Other',
          currentStock: Math.round(currentStock * 100) / 100,
          usedQty: Math.round(usedQty * 100) / 100,
          receivedQty: Math.round(receivedQty * 100) / 100,
          minStock,
          neededToBuy: Math.round(neededToBuy * 100) / 100,
          estRestockCost,
          stockValue,
          isOut,
          isLow,
        };
      });

    const grouped = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = grouped.get(r.category) || [];
      list.push(r);
      grouped.set(r.category, list);
    }

    const totalStockValue = rows.reduce((s, r) => s + r.stockValue, 0);
    const totalRestockCost = rows.reduce((s, r) => s + r.estRestockCost, 0);
    const lowOrOutCount = rows.filter((r) => r.isOut || r.isLow || r.neededToBuy > 0).length;

    return {
      categories: categoriesSet,
      rows,
      grouped: Array.from(grouped.entries()),
      totalStockValue,
      totalRestockCost,
      lowOrOutCount,
    };
  }, [accessibleBranches, dateFrom, dateTo, ingredients, matCatFilter, selectedBranchId, stockMovements]);

  const exportMaterialsCsv = () => {
    const headers = [
      'Category',
      'SKU',
      'Material (EN)',
      'Material (LO)',
      'Base Unit',
      'Current Stock',
      'Used in Period',
      'Received in Period',
      'Min Stock',
      'Need to Restock',
      `Est. Restock Cost (${settings.baseCurrency})`,
      `Stock Value (${settings.baseCurrency})`,
      'Status',
    ];
    const csvRows = materialReport.rows.map((r) => [
      labelIngCategory(lang, r.category),
      r.ing.sku,
      r.ing.name,
      r.ing.nameLo,
      r.ing.baseUnit,
      r.currentStock,
      r.usedQty,
      r.receivedQty,
      r.minStock,
      r.neededToBuy,
      Math.round(r.estRestockCost),
      Math.round(r.stockValue),
      r.isOut ? 'OUT' : r.isLow ? 'LOW' : 'OK',
    ]);
    const csv = buildCsvContent(headers, csvRows);
    downloadCsvFile(`materials-restock-${new Date().toISOString().slice(0, 10)}.csv`, csv);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap surface-card rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('sales')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'sales' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ລາຍງານຍອດຂາຍ & P&L' : 'Sales & P&L Report'}
          </button>
          <button
            type="button"
            onClick={() => setTab('materials')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'materials' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ລາຍງານວັດຖຸດິບ & ສັ່ງຊື້' : 'Materials & Restock'}
          </button>
          <button
            type="button"
            onClick={() => setTab('uat')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'uat' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            {lang === 'lo'
              ? `ລາຍການກວດສອບ UAT (${uatCheckedIds.length}/24)`
              : `UAT Checklist (${uatCheckedIds.length}/24)`}
          </button>
        </div>

        {(tab === 'sales' || tab === 'materials') && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
            />
            <span className="text-xs text-[#526056]">→</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
            />
            <button
              type="button"
              onClick={tab === 'materials' ? exportMaterialsCsv : exportCsv}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        )}
      </div>

      {tab === 'sales' && (
        <div className="space-y-6">
          {/* Daily Business Summary Card */}
          <div className="surface-card rounded-xl p-3 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-3">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#14532D]" />
                <h2 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ສະຫຼຸບປະຈຳວັນ (Daily Summary)' : 'Daily Cashflow & Stock Checklist'}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#526056]" />
                <input
                  type="date"
                  value={dailyDate}
                  onChange={(e) => setDailyDate(e.target.value)}
                  className="h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-mono-num font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 xl:gap-3 text-xs">
              <div className="surface-sky rounded-lg p-2.5 xl:p-3 min-w-0">
                <div className="text-[#526056] text-[10.5px] xl:text-xs leading-tight">{lang === 'lo' ? 'ຈຳນວນຂາຍໄດ້' : 'Sold Qty'}</div>
                <div className="mt-1 text-sm xl:text-base font-bold font-mono-num text-[#1A241E] break-words leading-tight">
                  {dailySummary.soldQty} {lang === 'lo' ? 'ລາຍການ' : 'items'}
                </div>
                <div className="text-[10.5px] xl:text-[11px] text-[#526056] font-mono-num break-words leading-tight mt-0.5">
                  {dailySummary.orderCount} {lang === 'lo' ? 'ບິນ' : 'orders'} · {formatMoney(dailySummary.netSales, settings.baseCurrency)}
                </div>
                {dailySummary.manualDiscounts > 0 && (
                  <div className="text-[10px] text-red-700 font-mono-num mt-0.5">
                    {lang === 'lo' ? 'ສ່ວນຕ່າງສ່ວນຫຼຸດເພີ່ມ:' : 'Extra Disc.:'} -{formatMoney(dailySummary.manualDiscounts, settings.baseCurrency)}
                  </div>
                )}
              </div>
              <div className="surface-mint rounded-lg p-2.5 xl:p-3 min-w-0">
                <div className="text-[#526056] text-[10.5px] xl:text-xs leading-tight">{lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Cash Received'}</div>
                <div className="mt-1 text-sm xl:text-base font-bold font-mono-num text-[#15803D] break-words leading-tight">
                  {formatMoney(dailySummary.received, settings.baseCurrency)}
                </div>
                <div className="text-[10.5px] xl:text-[11px] text-amber-700 font-mono-num break-words leading-tight mt-0.5">
                  {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Due:'} {formatMoney(dailySummary.due, settings.baseCurrency)}
                </div>
              </div>
              <div className="surface-rose rounded-lg p-2.5 xl:p-3 min-w-0">
                <div className="text-[#526056] text-[10.5px] xl:text-xs leading-tight">{lang === 'lo' ? 'ລາຍຈ່າຍມື້ນີ້' : 'Daily Expenses'}</div>
                <div className="mt-1 text-sm xl:text-base font-bold font-mono-num text-red-700 break-words leading-tight">
                  {formatMoney(dailySummary.expTotal, settings.baseCurrency)}
                </div>
                <div className="text-[10.5px] xl:text-[11px] text-[#526056] font-mono-num break-words leading-tight mt-0.5">
                  {lang === 'lo' ? 'ຊື້ເຄື່ອງເຂົ້າຄົວ:' : 'Market:'} {formatMoney(dailySummary.marketExp, settings.baseCurrency)}
                </div>
              </div>
              <div className="surface-amber rounded-lg p-2.5 xl:p-3 min-w-0">
                <div className="text-[#526056] text-[10.5px] xl:text-xs leading-tight">{lang === 'lo' ? 'ກຳໄລປະມານມື້ນີ້' : 'Est. Daily Profit'}</div>
                <div className={`mt-1 text-sm xl:text-base font-bold font-mono-num break-words leading-tight ${dailySummary.estProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'}`}>
                  {formatMoney(dailySummary.estProfit, settings.baseCurrency)}
                </div>
                <div className="text-[10.5px] xl:text-[11px] text-[#526056] font-mono-num break-words leading-tight mt-0.5">
                  {lang === 'lo' ? 'ຕົ້ນທຶນສູດ:' : 'COGS:'} {formatMoney(dailySummary.cogs, settings.baseCurrency)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="border border-[#E5DFD3] rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ລາຍການເມນູທີ່ຂາຍໄດ້ໃນວັນ' : 'Items Sold Breakdown'}
                </div>
                {dailySummary.soldItems.length === 0 ? (
                  <p className="text-[#526056]">{lang === 'lo' ? 'ບໍ່ມີລາຍການຂາຍໃນວັນທີນີ້.' : 'No items sold on this date.'}</p>
                ) : (
                  <div className="max-h-36 overflow-y-auto divide-y divide-[#E5DFD3]">
                    {dailySummary.soldItems.map((it, idx) => (
                      <div key={idx} className="flex justify-between py-1">
                        <span>
                          <strong className="font-mono-num text-[#14532D]">{it.qty}×</strong> {it.name}
                        </span>
                        <span className="font-mono-num font-semibold">{formatMoney(it.revenue, settings.baseCurrency)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border border-[#E5DFD3] rounded-lg p-3 space-y-1.5">
                <div className="font-bold text-[#1A241E]">
                  {lang === 'lo'
                    ? `ລາຍການວັດຖຸດິບໝົດ / ຮອດຂັ້ນຕ່ຳ (${consolidatedAlerts.totalAlertCount})`
                    : `To-Buy Checklist (${consolidatedAlerts.totalAlertCount})`}
                </div>
                {consolidatedAlerts.totalAlertCount === 0 ? (
                  <div className="flex items-center gap-1.5 text-[#15803D]">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{lang === 'lo' ? 'ວັດຖຸດິບທຸກລາຍການພ້ອມໃຊ້.' : 'All kitchen ingredients stocked.'}</span>
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-[#E5DFD3]">
                    {toBuyIngredients.map((item) => {
                      const ing = item.ingredient;
                      const unitLabel = formatBaseUnitLabel(ing.baseUnit, lang, `${ing.nameLo} ${ing.name}`);
                      return (
                        <div key={item.canonicalKey} className="flex justify-between py-1 items-center gap-2">
                          <div className="min-w-0">
                            <div className="truncate font-medium">{lang === 'lo' ? ing.nameLo : ing.name}</div>
                            <div className="text-[10px] text-[#526056] font-mono-num">
                              {item.onHand.toLocaleString()}/{Math.ceil(item.dailyTargetBase).toLocaleString()} {unitLabel}
                              {item.menuCount > 0 ? ` · ${item.menuCount} ${lang === 'lo' ? 'ເມນູ' : 'menus'}` : ''}
                            </div>
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded font-semibold font-mono-num shrink-0 ${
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
                        <div key={u.canonicalKey} className="flex justify-between py-1 items-center gap-2 bg-rose-50/40 px-1 rounded">
                          <div className="min-w-0">
                            <div className="truncate font-medium">{lang === 'lo' ? u.displayNameLo : u.displayNameEn}</div>
                            <div className="text-[10px] text-[#526056] font-mono-num">
                              {lang === 'lo'
                                ? `ຕ້ອງການ/ມື້ ${Math.ceil(u.dailyTargetBase).toLocaleString()} ${unitLabel} · ${u.menuCount} ເມນູ`
                                : `Daily ${Math.ceil(u.dailyTargetBase).toLocaleString()} ${unitLabel} · ${u.menuCount} menus`}
                            </div>
                          </div>
                          <span className="px-1.5 py-0.5 rounded font-semibold font-mono-num shrink-0 bg-red-50 text-red-700 border border-red-200">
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

          {/* Multi-Branch Revenue, Extra Discount & Profit Comparison (Owner All-Branch View) */}
          {selectedBranchId === 'all' && branchBreakdown.length > 0 && (
            <div className="surface-card rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#1A241E]">
                    {lang === 'lo'
                      ? 'ສະຫຼຸບລາຍຮັບ-ລາຍຈ່າຍ ແຍກຕາມສາຂາ & ລວມທຸກສາຂາ'
                      : 'Per-Branch & Consolidated Multi-Branch Summary'}
                  </h2>
                  <p className="text-[11px] text-[#526056]">
                    {lang === 'lo'
                      ? 'ສຳລັບເຈົ້າຂອງຮ້ານ: ກວດສອບທັງໝົດລວມກັນ ຫຼື ເລືອກເບິ່ງສະເພາະສາຂາຈາກແຖບເທິງສຸດ'
                      : 'Owner consolidated view across all branches alongside individual branch totals'}
                  </p>
                </div>
                <span className="text-xs font-mono-num font-semibold text-[#526056]">{settings.baseCurrency}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5DFD3] bg-[#FAF7F2]/60 text-[#526056]">
                      <th className="text-left px-3.5 py-2.5 font-semibold">{lang === 'lo' ? 'ສາຂາ / ຈຸດ' : 'Branch'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ບິນ' : 'Orders'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ກ່ອນຫຼຸດ' : 'Gross'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ສ່ວນຫຼຸດເພີ່ມ' : 'Extra Disc.'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຍອດຂາຍສຸດທິ' : 'Net Sales'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຮັບຈິງ' : 'Received'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ລາຍຈ່າຍ' : 'Expenses'}</th>
                      <th className="text-right px-3.5 py-2.5 font-semibold">{lang === 'lo' ? 'ກຳໄລປະມານ' : 'Est. Profit'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {branchBreakdown.map((row) => (
                      <tr key={row.branch.id} className="border-b border-[#E5DFD3] hover:bg-[#FAF7F2]/70">
                        <td className="px-3.5 py-2.5 font-semibold text-[#1A241E]">
                          {lang === 'lo' ? row.branch.nameLo : row.branch.name}
                          <span className="ml-1.5 text-[10px] font-mono-num text-[#526056]">{row.branch.code}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num">{row.orderCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono-num">{formatMoney(row.gross, settings.baseCurrency)}</td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-red-700">
                          {row.manualDiscounts > 0 ? `-${formatMoney(row.manualDiscounts, settings.baseCurrency)}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num font-bold text-[#1A241E]">
                          {formatMoney(row.netSales, settings.baseCurrency)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-[#15803D] font-semibold">
                          {formatMoney(row.received, settings.baseCurrency)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num text-red-700">
                          {formatMoney(row.exp, settings.baseCurrency)}
                        </td>
                        <td
                          className={`px-3.5 py-2.5 text-right font-mono-num font-bold ${
                            row.estNetProfit >= 0 ? 'text-[#14532D]' : 'text-red-700'
                          }`}
                        >
                          {formatMoney(row.estNetProfit, settings.baseCurrency)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-[#EAF7EE] border-t-2 border-[#7BB894] font-bold text-[#14532D]">
                      <td className="px-3.5 py-2.5">{lang === 'lo' ? 'ລວມທຸກສາຂາ (Grand Total)' : 'All Branches Combined'}</td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {branchBreakdown.reduce((s, r) => s + r.orderCount, 0)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(branchBreakdown.reduce((s, r) => s + r.gross, 0), settings.baseCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-red-700">
                        -{formatMoney(branchBreakdown.reduce((s, r) => s + r.manualDiscounts, 0), settings.baseCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num">
                        {formatMoney(branchBreakdown.reduce((s, r) => s + r.netSales, 0), settings.baseCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-[#15803D]">
                        {formatMoney(branchBreakdown.reduce((s, r) => s + r.received, 0), settings.baseCurrency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num text-red-700">
                        {formatMoney(branchBreakdown.reduce((s, r) => s + r.exp, 0), settings.baseCurrency)}
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono-num">
                        {formatMoney(branchBreakdown.reduce((s, r) => s + r.estNetProfit, 0), settings.baseCurrency)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Accounting Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 xl:gap-6">
            <div className="surface-card rounded-xl p-3.5 sm:p-5 space-y-2.5 text-sm">
              <h2 className="text-sm font-bold text-[#1A241E] pb-2 border-b border-[#E5DFD3]">
                {lang === 'lo' ? 'ສະຫຼຸບບັນຊີ ແລະ ກຳໄລ' : 'Accounting & Profit Summary'}
              </h2>
              <div className="flex justify-between gap-2">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຍອດຂາຍລວມກ່ອນຫຼຸດ' : 'Gross Sales'}</span>
                <span className="font-mono-num shrink-0">{formatMoney(summary.gross, settings.baseCurrency)}</span>
              </div>
              {summary.serviceAndTax > 0 && (
                <div className="flex justify-between gap-2 text-xs">
                  <span className="text-[#526056]">{lang === 'lo' ? 'ຄ່າບໍລິການ & ອາກອນ VAT' : 'Service Charge & VAT'}</span>
                  <span className="font-mono-num shrink-0">+{formatMoney(summary.serviceAndTax, settings.baseCurrency)}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-[#526056]">{lang === 'lo' ? 'ສ່ວນຫຼຸດລວມທັງໝົດ' : 'Total Discounts'}</span>
                <span className="font-mono-num text-red-700 shrink-0">-{formatMoney(summary.discounts, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2 text-xs pl-3">
                <span className="text-[#526056]">
                  {lang === 'lo' ? '• ສ່ວນຫຼຸດໂປຣໂມຊັ້ນ' : '• Promo Discounts'}
                </span>
                <span className="font-mono-num text-[#526056] shrink-0">
                  -{formatMoney(summary.promoDiscounts, settings.baseCurrency)}
                </span>
              </div>
              <div className="flex justify-between gap-2 text-xs pl-3">
                <span className="text-amber-800 font-medium">
                  {lang === 'lo' ? '• ສ່ວນຕ່າງຈາກສ່ວນຫຼຸດເພີ່ມເຕີມ (ແກ້ຍອດ/ປັດເສດ)' : '• Extra / Rounding Discount Variance'}
                </span>
                <span className="font-mono-num font-bold text-red-700 shrink-0">
                  -{formatMoney(summary.manualDiscounts, settings.baseCurrency)}
                </span>
              </div>
              <div className="flex justify-between gap-2 font-bold pt-1 border-t border-[#E5DFD3]">
                <span>{lang === 'lo' ? 'ຍອດຂາຍສຸດທິ' : 'Net Sales'}</span>
                <span className="font-mono-num shrink-0">{formatMoney(summary.netSales, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2 text-[#15803D]">
                <span>{lang === 'lo' ? 'ເງິນຮັບຈິງ' : 'Actual Verified Received'}</span>
                <span className="font-mono-num font-semibold shrink-0">{formatMoney(summary.received, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2 text-amber-700">
                <span>{lang === 'lo' ? 'ໜີ້ຄ້າງຮັບ' : 'Outstanding Receivables'}</span>
                <span className="font-mono-num font-semibold shrink-0">{formatMoney(summary.due, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2 pt-2 border-t border-[#E5DFD3]">
                <span className="text-[#526056]">{lang === 'lo' ? 'ຕົ້ນທຶນສູດອາຫານ' : 'COGS (Recipe Cost)'}</span>
                <span className="font-mono-num shrink-0">{formatMoney(summary.cogs, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526056]">{lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ' : 'Gross Profit'}</span>
                <span className="font-mono-num font-semibold shrink-0">{formatMoney(summary.grossProfit, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#526056]">{lang === 'lo' ? 'ລາຍຈ່າຍດຳເນີນງານ' : 'Operating Expenses'}</span>
                <span className="font-mono-num text-red-700 shrink-0">-{formatMoney(summary.expTotal, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between gap-2 font-bold text-base pt-2 border-t border-[#E5DFD3]">
                <span>{lang === 'lo' ? 'ກຳໄລສຸດທິປະມານ' : 'Estimated Net Profit'}</span>
                <span className="font-mono-num text-[#14532D] shrink-0">{formatMoney(summary.netProfit, settings.baseCurrency)}</span>
              </div>
            </div>

            <div className="space-y-4">
              {/* Currency Breakdown */}
              <div className="bg-white border border-[#E5DFD3] rounded-xl p-3.5 sm:p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ຍອດຮັບເງິນຈິງແຍກຕາມສະກຸນເງິນ' : 'Verified Receipts by Currency'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 xl:gap-3 font-mono-num">
                  {(['LAK', 'THB', 'USD'] as CurrencyCode[]).map((cur) => (
                    <div key={cur} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-2.5 xl:p-3 min-w-0 flex sm:block items-center justify-between gap-2">
                      <div className="text-[11px] font-semibold text-[#526056]">{cur}</div>
                      <div className="sm:mt-1 text-sm font-bold break-words">{formatMoney(summary.byCurrency[cur] || 0, cur)}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Calculation Self-Check §11.2 */}
              <div className="bg-white border border-[#E5DFD3] rounded-xl p-5 space-y-2 text-xs">
                <h3 className="font-bold text-[#14532D]">
                  {lang === 'lo' ? 'ຕົວຢ່າງກວດສອບຄວາມຖືກຕ້ອງທາງບັນຊີ' : 'Accounting Formula Verification'}
                </h3>
                <p className="text-[#526056]">
                  {lang === 'lo' ? (
                    <>
                      100,000 - 10,000 ສ່ວນຫຼຸດ ={' '}
                      <strong className="font-mono-num text-[#1A241E]">90,000 ຍອດຂາຍສຸດທິ</strong> · ຮັບແລ້ວ 50,000 →{' '}
                      <strong className="font-mono-num text-[#15803D]">50,000 ເງິນຮັບຈິງ</strong> ·{' '}
                      <strong className="font-mono-num text-amber-700">40,000 ຄ້າງຮັບ</strong>
                    </>
                  ) : (
                    <>
                      100,000 - 10,000 Discount ={' '}
                      <strong className="font-mono-num text-[#1A241E]">90,000 Net Sales</strong> · Paid 50,000 →{' '}
                      <strong className="font-mono-num text-[#15803D]">50,000 Received</strong> ·{' '}
                      <strong className="font-mono-num text-amber-700">40,000 Due</strong>
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Top Selling Menu Items */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E5DFD3] text-sm font-bold">
              {lang === 'lo' ? '10 ເມນູຂາຍດີທີ່ສຸດ' : 'Top 10 Best-Selling Items'}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ເມນູ' : 'Item'}</th>
                  <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຈຳນວນ' : 'Qty Sold'}</th>
                  <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຍອດຂາຍ' : 'Revenue'}</th>
                </tr>
              </thead>
              <tbody>
                {summary.topItems.map((it, idx) => (
                  <tr key={idx} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                    <td className="px-4 py-2.5 font-semibold">{it.name}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num">{it.qty}</td>
                    <td className="px-4 py-2.5 text-right font-mono-num font-bold">
                      {formatMoney(it.revenue, settings.baseCurrency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Categorized Material Usage & Restock Report */}
      {tab === 'materials' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 xl:gap-4">
            <div className="surface-mint rounded-xl p-3 xl:p-4 min-w-0">
              <div className="text-[11px] xl:text-xs text-[#526056]">
                {lang === 'lo' ? 'ມູນຄ່າສາງວັດຖຸດິບຄົງເຫຼືອ' : 'Current Inventory Value'}
              </div>
              <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num text-[#14532D] break-words">
                {formatMoney(materialReport.totalStockValue, settings.baseCurrency)}
              </div>
            </div>
            <div className="surface-amber rounded-xl p-3 xl:p-4 min-w-0">
              <div className="text-[11px] xl:text-xs text-[#526056]">
                {lang === 'lo' ? 'ລາຍການໃກ້ໝົດ / ຕ້ອງສັ່ງຊື້' : 'Low / Out-of-Stock Items'}
              </div>
              <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num text-amber-800 break-words">
                {materialReport.lowOrOutCount} {lang === 'lo' ? 'ລາຍການ' : 'items'}
              </div>
            </div>
            <div className="surface-rose rounded-xl p-3 xl:p-4 min-w-0">
              <div className="text-[11px] xl:text-xs text-[#526056]">
                {lang === 'lo' ? 'ງົບປະມານສັ່ງຊື້ເພີ່ມເຕີມ' : 'Estimated Restock Budget'}
              </div>
              <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num text-red-700 break-words">
                {formatMoney(materialReport.totalRestockCost, settings.baseCurrency)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMatCatFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                matCatFilter === 'all'
                  ? 'bg-[#14532D] text-white border-[#14532D]'
                  : 'bg-white border-[#E5DFD3] text-[#1A241E]'
              }`}
            >
              {lang === 'lo' ? 'ທຸກໝວດໝູ່' : 'All Categories'}
            </button>
            {materialReport.categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setMatCatFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  matCatFilter === cat
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white border-[#E5DFD3] text-[#1A241E]'
                }`}
              >
                {labelIngCategory(lang, cat)}
              </button>
            ))}
          </div>

          {materialReport.grouped.map(([cat, list]) => (
            <div key={cat} className="surface-card rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#14532D]">
                  {labelIngCategory(lang, cat)} ({list.length})
                </h3>
                <span className="text-xs font-mono-num text-[#526056]">
                  {lang === 'lo' ? 'ມູນຄ່າສາງ:' : 'Value:'}{' '}
                  <strong className="text-[#1A241E]">
                    {formatMoney(list.reduce((s, r) => s + r.stockValue, 0), settings.baseCurrency)}
                  </strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E5DFD3] text-[#526056]">
                      <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Material'}</th>
                      <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຄົງເຫຼືອ' : 'Current'}</th>
                      <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ນຳໃຊ້ໃນຊ່ວງ' : 'Used'}</th>
                      <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຮັບເຂົ້າ' : 'Received'}</th>
                      <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຂັ້ນຕ່ຳ' : 'Min Stock'}</th>
                      <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຕ້ອງຊື້ເພີ່ມ' : 'To Buy'}</th>
                      <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ມູນຄ່າສັ່ງຊື້' : 'Restock Cost'}</th>
                      <th className="text-center px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r) => (
                      <tr key={r.ing.id} className="border-b border-[#E5DFD3] last:border-0">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-[#1A241E]">{lang === 'lo' ? r.ing.nameLo : r.ing.name}</div>
                          <div className="text-[11px] font-mono-num text-[#526056]">{r.ing.sku}</div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-bold">
                          {r.currentStock.toLocaleString()} {r.ing.baseUnit}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-amber-800">
                          {r.usedQty.toLocaleString()} {r.ing.baseUnit}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-[#15803D]">
                          {r.receivedQty.toLocaleString()} {r.ing.baseUnit}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num text-[#526056]">
                          {r.minStock.toLocaleString()} {r.ing.baseUnit}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num font-bold text-red-700">
                          {r.neededToBuy > 0 ? `${r.neededToBuy.toLocaleString()} ${r.ing.baseUnit}` : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono-num">
                          {r.estRestockCost > 0 ? formatMoney(r.estRestockCost, settings.baseCurrency) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded font-bold ${
                              r.isOut
                                ? 'bg-red-100 text-red-700'
                                : r.isLow
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-[#14532D]'
                            }`}
                          >
                            {r.isOut ? (lang === 'lo' ? 'ໝົດ' : 'Out') : r.isLow ? (lang === 'lo' ? 'ໃກ້ໝົດ' : 'Low') : lang === 'lo' ? 'ພຽງພໍ' : 'OK'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 24-Item Interactive UAT Checklist */}
      {tab === 'uat' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl p-3.5 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
            <div>
              <h2 className="text-base font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ລາຍການກວດສອບກ່ອນເປີດໃຊ້ງານຈິງ (24 UAT Tests)' : '24-Item Production Readiness UAT Checklist'}
              </h2>
              <p className="text-xs text-[#526056]">
                {uatCheckedIds.length} / 24 {lang === 'lo' ? 'ລາຍການຜ່ານການທົດສອບ' : 'items verified'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void resetUatChecklist()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ຣີເຊັດ' : 'Reset'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-3">
            {UAT_CHECKLIST_ITEMS.map((item) => {
              const checked = uatCheckedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void toggleUatItem(item.id)}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    checked ? 'border-[#14532D] bg-emerald-50/50' : 'border-[#E5DFD3] hover:bg-[#FAF7F2]'
                  }`}
                >
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-[#526056] shrink-0 mt-0.5" />
                  )}
                  <div className="text-xs">
                    <div className="font-mono-num font-bold text-[#14532D]">
                      {item.id} · {lang === 'lo' ? item.groupLo : item.groupEn}
                    </div>
                    <div className="mt-0.5 font-medium text-[#1A241E]">
                      {lang === 'lo' ? item.labelLo : item.labelEn}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
