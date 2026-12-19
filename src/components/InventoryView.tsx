import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  ClipboardList,
  Download,
  Edit2,
  FileUp,
  FolderArchive,
  Package,
  PackagePlus,
  Plus,
  RotateCcw,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { labelIngCategory, labelStockMovementType } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Ingredient, StockMovementType } from '../types/cafe';
import { formatDateDMY, formatMoney, makeId, toLocalYMD } from '../utils/cafeMath';
import { buildCsvContent, downloadCsvFile, parseCsvNumber, parseCsvObjects } from '../utils/csvHelper';
import { computeConsolidatedToBuyAlerts, formatBaseUnitLabel } from '../utils/inventoryAlerts';
import { translateEnglishToLao, translateLaoToEnglish } from '../utils/laoTranslator';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function InventoryView() {
  const {
    lang,
    can,
    isOwner,
    confirm,
    branches,
    accessibleBranches,
    isSingleBranchRestricted,
    effectiveBranchId,
    selectedBranchId,
    ingredients,
    recipes,
    products,
    orders,
    stockMovements,
    settings,
    saveIngredient,
    archiveIngredient,
    deleteIngredientPermanent,
    bulkImportIngredients,
    setIngredientKitchenStatus,
    recordStockMovement,
    transferBranchStock,
    consolidateAllSharedIngredients,
    inventoryFilterRequest,
    setInventoryFilterRequest,
    openPurchasingAutoFill,
    showToast,
  } = useCafe();

  const canEdit = can('inventory', 'create') || can('inventory', 'edit');
  const canDelete = isOwner || can('inventory', 'delete');
  const canToggleKitchen = canEdit || can('kds', 'edit') || can('finance', 'create');
  const [tab, setTab] = useState<'stock' | 'batches' | 'ledger'>('stock');
  const [stockFilter, setStockFilter] = useState<'all' | 'to_buy'>('all');
  const [prepRoundsMultiplier, setPrepRoundsMultiplier] = useState<number>(1);
  const [consolidating, setConsolidating] = useState(false);

  useEffect(() => {
    if (inventoryFilterRequest) {
      setTab('stock');
      setStockFilter(inventoryFilterRequest);
      setInventoryFilterRequest(null);
    }
  }, [inventoryFilterRequest, setInventoryFilterRequest]);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [movementModal, setMovementModal] = useState<{
    ingredient: Ingredient;
    type: StockMovementType;
    qtyBase: number;
    unitCost: number;
    expiryDate: string;
    note: string;
  } | null>(null);
  const [transferModal, setTransferModal] = useState<{
    ingredient: Ingredient;
    fromBranchId: string;
    toBranchId: string;
    qtyBase: number;
    note: string;
  } | null>(null);

  const activeBranchId = selectedBranchId === 'all' ? effectiveBranchId : selectedBranchId;

  const activeIngredients = useMemo(() => ingredients.filter((i) => !i.isArchived), [ingredients]);
  const archivedIngredients = useMemo(
    () =>
      ingredients
        .filter((i) => Boolean(i.isArchived))
        .sort((a, b) => (b.archivedAtMs || 0) - (a.archivedAtMs || 0)),
    [ingredients],
  );

  const soonDate = useMemo(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10), []);

  const allBatches = useMemo(() => {
    const rows: { ing: Ingredient; id: string; qtyBase: number; unitCost: number; expiryDate?: string; receivedAt: string }[] = [];
    for (const ing of activeIngredients) {
      for (const b of ing.batches || []) {
        if (b.qtyBase > 0) rows.push({ ing, ...b });
      }
    }
    return rows.sort((a, b) => (a.expiryDate || '9999-12-31').localeCompare(b.expiryDate || '9999-12-31'));
  }, [activeIngredients]);

  const filteredMovements = useMemo(() => {
    return stockMovements
      .filter((m) => selectedBranchId === 'all' || m.branchId === selectedBranchId)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [selectedBranchId, stockMovements]);

  const consolidatedAlerts = useMemo(
    () =>
      computeConsolidatedToBuyAlerts({
        ingredients,
        recipes,
        products,
        selectedBranchId,
        branches,
        orders,
        prepRoundsMultiplier,
      }),
    [branches, ingredients, orders, prepRoundsMultiplier, products, recipes, selectedBranchId],
  );

  const toBuyCount = consolidatedAlerts.totalAlertCount;
  const needsUnifyCount =
    consolidatedAlerts.unlinkedRecipeIngredients.length + consolidatedAlerts.duplicateGroups.length;

  const visibleIngredients = useMemo(() => {
    if (stockFilter === 'to_buy') {
      return consolidatedAlerts.toBuyIngredients.map((item) => item.ingredient);
    }
    return activeIngredients;
  }, [activeIngredients, consolidatedAlerts.toBuyIngredients, stockFilter]);

  const openNewIngredient = () => {
    const branchStocks: Record<string, number> = {};
    for (const b of branches) branchStocks[b.id] = 0;
    setEditingIng({
      id: makeId('ing'),
      sku: `ING-${String(activeIngredients.length + 1).padStart(3, '0')}`,
      name: '',
      nameLo: '',
      category: 'General',
      baseUnit: 'g',
      purchaseUnit: 'kg',
      conversionFactor: 1000,
      minStock: 1000,
      wacCostPerBaseUnit: 0,
      branchStocks,
      batches: [],
    });
  };

  const handleArchiveIngredient = async (ing: Ingredient) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ລຶບວັດຖຸດິບໄປແຟ້ມປະຫວັດ' : 'Move Ingredient to History Folder',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລຶບ "${ing.nameLo}" ອອກຈາກສາງປັດຈຸບັນ ແລ້ວເກັບໄວ້ໃນແຟ້ມປະຫວັດຫຼືບໍ່?`
          : `Remove "${ing.name}" from active inventory and keep it in the History Folder?`,
      confirmLabel: lang === 'lo' ? 'ລຶບໄປແຟ້ມປະຫວັດ' : 'Archive',
      danger: true,
    });
    if (!ok) return;
    await archiveIngredient(ing.id, true);
  };

  const handlePermanentDeleteIngredient = async (ing: Ingredient) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ຢືນຢັນລຶບຖາວອນ' : 'Permanent Delete',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລຶບ "${ing.nameLo}" ອອກຈາກລະບົບຖາວອນຫຼືບໍ່?`
          : `Permanently delete "${ing.name}"? This cannot be undone.`,
      confirmLabel: lang === 'lo' ? 'ລຶບຖາວອນ' : 'Delete Forever',
      danger: true,
    });
    if (!ok) return;
    await deleteIngredientPermanent(ing.id);
  };

  const handleSaveIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingIng || !editingIng.name.trim()) return;
    await saveIngredient(editingIng);
    setEditingIng(null);
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movementModal) return;
    await recordStockMovement({
      branchId: activeBranchId,
      ingredientId: movementModal.ingredient.id,
      type: movementModal.type,
      qtyBase: movementModal.qtyBase,
      unitCost: movementModal.unitCost,
      expiryDate: movementModal.expiryDate || undefined,
      note: movementModal.note,
    });
    setMovementModal(null);
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferModal) return;
    await transferBranchStock({
      fromBranchId: transferModal.fromBranchId,
      toBranchId: transferModal.toBranchId,
      ingredientId: transferModal.ingredient.id,
      qtyBase: transferModal.qtyBase,
      note: transferModal.note,
    });
    setTransferModal(null);
  };

  const handleExportIngredientsCsv = () => {
    const headers = [
      'sku',
      'nameLo',
      'name',
      'category',
      'baseUnit',
      'purchaseUnit',
      'conversionFactor',
      'minStock',
      'wacCostPerBaseUnit',
      'stock',
    ];
    const rows = activeIngredients.map((ing) => {
      const currentQty =
        selectedBranchId === 'all'
          ? ing.branchStocks[effectiveBranchId] ?? Object.values(ing.branchStocks)[0] ?? 0
          : ing.branchStocks[selectedBranchId] || 0;
      return [
        ing.sku,
        ing.nameLo,
        ing.name,
        ing.category,
        ing.baseUnit,
        ing.purchaseUnit,
        ing.conversionFactor,
        ing.minStock,
        ing.wacCostPerBaseUnit,
        currentQty,
      ];
    });
    const csv = buildCsvContent(headers, rows);
    const ymd = new Date().toISOString().slice(0, 10);
    downloadCsvFile(`restaurant_sd_coffee_tld_inventory_${ymd}.csv`, csv);
    showToast(
      lang === 'lo' ? `ສົ່ງອອກ CSV ວັດຖຸດິບ ${rows.length} ລາຍການສຳເລັດ` : `Exported ${rows.length} ingredients`,
      'success',
    );
  };

  const handleImportIngredientsCsv = async (file: File | undefined) => {
    if (!file) return;
    setImportingCsv(true);
    try {
      const text = await file.text();
      const { rows } = parseCsvObjects(text);
      if (rows.length === 0) {
        showToast(lang === 'lo' ? 'ບໍ່ພົບຂໍ້ມູນໃນໄຟລ໌ CSV' : 'No rows found in CSV file', 'error');
        return;
      }

      const pick = (r: Record<string, string>, keys: string[]) => {
        for (const k of keys) {
          const v = r[k.toLowerCase()];
          if (v !== undefined && v.trim() !== '') return v.trim();
        }
        return '';
      };

      const parsed: Ingredient[] = [];
      rows.forEach((row, index) => {
        const rawLo = pick(row, ['namelo', 'name_lo', 'lao_name', 'ຊື່ລາວ', 'ຊື່ວັດຖຸດິບ']);
        const rawEn = pick(row, ['name', 'english_name', 'name_en', 'ຊື່ອັງກິດ']);
        const nameLo = rawLo || rawEn;
        if (!nameLo) return;
        const name = rawEn || translateLaoToEnglish(nameLo);
        const sku = pick(row, ['sku', 'code', 'ລະຫັດ']) || `ING-${String(ingredients.length + parsed.length + 1 + index).padStart(3, '0')}`;
        const category = pick(row, ['category', 'ໝວດໝູ່']) || 'General';
        const rawBase = pick(row, ['baseunit', 'base_unit', 'ໜ່ວຍພື້ນຖານ']).toLowerCase();
        const baseUnit: Ingredient['baseUnit'] = rawBase === 'ml' ? 'ml' : rawBase === 'piece' || rawBase === 'pcs' || rawBase === 'ອັນ' ? 'piece' : 'g';
        const rawPurch = pick(row, ['purchaseunit', 'purchase_unit', 'ໜ່ວຍຊື້']).toLowerCase();
        let purchaseUnit: Ingredient['purchaseUnit'] = 'kg';
        if (rawPurch === 'l' || rawPurch === 'liter' || rawPurch === 'ລິດ') purchaseUnit = 'L';
        else if (rawPurch === 'box' || rawPurch === 'ກ່ອງ') purchaseUnit = 'box';
        else if (rawPurch === 'bag' || rawPurch === 'ຖົງ') purchaseUnit = 'bag';
        else if (rawPurch === 'piece' || rawPurch === 'pcs' || rawPurch === 'ອັນ') purchaseUnit = 'piece';
        const conversionFactor = Math.max(1, parseCsvNumber(pick(row, ['conversionfactor', 'conversion_factor', 'factor', 'ອັດຕາແປງ']), 1000));
        const minStock = Math.max(0, parseCsvNumber(pick(row, ['minstock', 'min_stock', 'ຂັ້ນຕ່ຳ']), 0));
        const wacCostPerBaseUnit = Math.max(0, parseCsvNumber(pick(row, ['waccostperbaseunit', 'wac', 'cost', 'ຕົ້ນທຶນ']), 0));
        const stockQty = Math.max(0, parseCsvNumber(pick(row, ['stock', 'qty', 'onhand', 'ຄົງເຫຼືອ']), 0));

        const branchStocks: Record<string, number> = {};
        for (const b of branches) branchStocks[b.id] = b.id === activeBranchId ? stockQty : 0;

        parsed.push({
          id: makeId('ing'),
          sku,
          name,
          nameLo,
          category,
          baseUnit,
          purchaseUnit,
          conversionFactor,
          minStock,
          wacCostPerBaseUnit,
          branchStocks,
          batches: [],
        });
      });

      if (parsed.length === 0) {
        showToast(lang === 'lo' ? 'ບໍ່ພົບແຖວວັດຖຸດິບທີ່ຖືກຕ້ອງໃນ CSV' : 'No valid ingredient rows found in CSV', 'error');
        return;
      }
      await bulkImportIngredients(parsed);
    } catch (err) {
      console.error('CSV ingredient import error:', err);
      showToast(lang === 'lo' ? 'ອ່ານໄຟລ໌ CSV ບໍ່ສຳເລັດ' : 'Failed to parse CSV file', 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex surface-card rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('stock')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'stock' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ສາງວັດຖຸດິບ (${activeIngredients.length})` : `Stock Levels (${activeIngredients.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('batches')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'batches' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ວັນໝົດອາຍຸ FEFO (${allBatches.length})` : `FEFO Batches (${allBatches.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'ledger' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            {lang === 'lo' ? 'ປະຫວັດເຄື່ອນໄຫວສາງ' : 'Stock Ledger'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowArchiveModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl surface-card border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] hover:border-amber-600 hover:bg-amber-50/60 shadow-xs cursor-pointer transition-colors"
          >
            <FolderArchive className="w-4 h-4 text-amber-700" />
            <span>{lang === 'lo' ? 'ແຟ້ມປະຫວັດ' : 'History Folder'}</span>
            {archivedIngredients.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white font-mono-num text-[10px] font-bold">
                {archivedIngredients.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportIngredientsCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl surface-card border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] hover:border-[#14532D] hover:bg-[#FAF7F2] shadow-xs cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 text-[#14532D]" />
            <span>CSV Export</span>
          </button>
          {canEdit && (
            <>
              <input
                ref={csvInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  void handleImportIngredientsCsv(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={importingCsv}
                onClick={() => csvInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl surface-card border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] hover:border-[#14532D] hover:bg-[#FAF7F2] shadow-xs cursor-pointer transition-colors disabled:opacity-60"
              >
                <FileUp className="w-4 h-4 text-[#14532D]" />
                <span>{importingCsv ? (lang === 'lo' ? 'ກຳລັງນຳເຂົ້າ...' : 'Importing...') : 'CSV Import'}</span>
              </button>
              <button
                type="button"
                onClick={openNewIngredient}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {lang === 'lo' ? 'ເພີ່ມວັດຖຸດິບໃໝ່' : 'Add Ingredient'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Stock Table */}
      {tab === 'stock' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 surface-card rounded-xl px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                  stockFilter === 'all' ? 'btn-primary-grad text-white shadow-sm' : 'surface-soft text-[#526056]'
                }`}
              >
                {lang === 'lo' ? `ທັງໝົດ (${activeIngredients.length})` : `All (${activeIngredients.length})`}
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('to_buy')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                  stockFilter === 'to_buy'
                    ? 'bg-red-700 text-white shadow-sm'
                    : toBuyCount > 0
                      ? 'surface-amber text-amber-800'
                      : 'surface-soft text-[#526056]'
                }`}
              >
                {lang === 'lo' ? `ລາຍການຕ້ອງຊື້ / ຮອດຂັ້ນຕ່ຳ (${toBuyCount})` : `To-Buy / Min-Stock (${toBuyCount})`}
              </button>
              {consolidatedAlerts.toBuyIngredients.length > 0 && (
                <button
                  type="button"
                  onClick={() => openPurchasingAutoFill()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-primary-grad text-white text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'lo'
                      ? `ສ້າງ PO ຊື້ລວມ (${consolidatedAlerts.toBuyIngredients.length})`
                      : `Create Consolidated PO (${consolidatedAlerts.toBuyIngredients.length})`}
                  </span>
                </button>
              )}
              {canEdit && needsUnifyCount > 0 && (
                <button
                  type="button"
                  disabled={consolidating}
                  onClick={async () => {
                    setConsolidating(true);
                    try {
                      await consolidateAllSharedIngredients(activeBranchId);
                    } finally {
                      setConsolidating(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {consolidating
                      ? lang === 'lo'
                        ? 'ກຳລັງຮວມ...'
                        : 'Unifying...'
                      : lang === 'lo'
                        ? `ຮວມລາຍການຊ້ຳ & ເພີ່ມເຂົ້າສາງ (${needsUnifyCount})`
                        : `Unify Shared Items (${needsUnifyCount})`}
                  </span>
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {stockFilter === 'to_buy' && (
                <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5DFD3] bg-white p-0.5 text-[11px]">
                  {[
                    { val: 1, lo: 'ຂັ້ນຕ່ຳ/ຍອດຂາຍ', en: 'Min/Sales' },
                    { val: 5, lo: '×5 ຊຸດ', en: '×5' },
                    { val: 10, lo: '×10 ຊຸດ', en: '×10' },
                    { val: 20, lo: '×20 ຊຸດ', en: '×20' },
                    { val: 30, lo: '×30 ຊຸດ', en: '×30' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setPrepRoundsMultiplier(opt.val)}
                      className={`px-2 py-1 rounded-md font-bold cursor-pointer transition-colors ${
                        prepRoundsMultiplier === opt.val
                          ? 'bg-[#14532D] text-white'
                          : 'text-[#526056] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      {lang === 'lo' ? opt.lo : opt.en}
                    </button>
                  ))}
                </div>
              )}
              <span className="text-[11px] text-[#526056]">
                {lang === 'lo'
                  ? 'ລວມຍອດໃຊ້ຈາກທຸກເມນູເປັນຫົວຂໍ້ດຽວບໍ່ຊ້ຳກັນ · ແຈ້ງເຕືອນຕາມຍອດຂາຍ & ຂັ້ນຕ່ຳ'
                  : 'Shared ingredients consolidated into single headings across all menus'}
              </span>
            </div>
          </div>

          <div className="surface-card rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                    <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ / ບັນຈຸພັນ (ລວມທຸກເມນູ)' : 'Ingredient / Menu Usage'}</th>
                    <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະໃນຄົວ (1 ຄລິກ)' : 'Kitchen Status'}</th>
                    <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ອັດຕາແປງໜ່ວຍ' : 'Unit Conversion'}</th>
                    <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄົງເຫຼືອ' : 'On Hand'}</th>
                    <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຂັ້ນຕ່ຳ' : 'Min'}</th>
                    <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ WAC' : 'WAC / Unit'}</th>
                    {(canEdit || canDelete) && <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>}
                  </tr>
                </thead>
                <tbody>
                  {visibleIngredients.length === 0 ? (
                    <tr>
                      <td colSpan={canEdit || canDelete ? 7 : 6} className="px-4 py-8 text-center text-xs text-[#526056]">
                        {lang === 'lo' ? 'ບໍ່ມີລາຍການວັດຖຸດິບທີ່ໝົດ ຫຼື ຮອດຂັ້ນຕ່ຳ.' : 'No low or out-of-stock ingredients.'}
                      </td>
                    </tr>
                  ) : (
                    visibleIngredients.map((ing) => {
                      const qty =
                        selectedBranchId === 'all'
                          ? Object.values(ing.branchStocks).reduce((a, b) => a + b, 0)
                          : ing.branchStocks[selectedBranchId] || 0;
                      const threshold = selectedBranchId === 'all' ? ing.minStock * Math.max(1, branches.length) : ing.minStock;
                      const isLow = qty <= 0 || (threshold > 0 && qty <= threshold) || ing.kitchenStatus === 'low' || ing.kitchenStatus === 'out';
                      const kStatus = ing.kitchenStatus || 'ok';
                      const usage = consolidatedAlerts.usageByIngredientId.get(ing.id);
                      const alertMeta = consolidatedAlerts.toBuyIngredients.find((x) => x.ingredient.id === ing.id);
                      const unitLabel = formatBaseUnitLabel(ing.baseUnit, lang, `${ing.nameLo} ${ing.name}`);
                      return (
                        <tr key={ing.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#1A241E]">{lang === 'lo' ? ing.nameLo : ing.name}</div>
                            <div className="text-xs text-[#526056] font-mono-num">
                              {ing.sku} · {labelIngCategory(lang, ing.category)}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {usage && usage.menuCount > 0 && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-[#14532D] border border-emerald-200 text-[10px] font-semibold">
                                  {lang === 'lo'
                                    ? `ໃຊ້ໃນ ${usage.menuCount} ເມນູ · ລວມ ${usage.totalPerRoundQtyBase.toLocaleString()} ${unitLabel}/ຮອບ`
                                    : `${usage.menuCount} menus · ${usage.totalPerRoundQtyBase.toLocaleString()} ${unitLabel} total`}
                                </span>
                              )}
                              {alertMeta && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold font-mono-num">
                                  {lang === 'lo'
                                    ? `ຕ້ອງຊື້ +${alertMeta.toBuyBase.toLocaleString()} ${unitLabel}${ing.conversionFactor > 1 ? ` (≈ ${alertMeta.recommendedOrderQtyPurchase} ${ing.purchaseUnit})` : ''}`
                                    : `Buy +${alertMeta.toBuyBase.toLocaleString()} ${unitLabel}${ing.conversionFactor > 1 ? ` (≈ ${alertMeta.recommendedOrderQtyPurchase} ${ing.purchaseUnit})` : ''}`}
                                </span>
                              )}
                              {alertMeta && alertMeta.dailyTargetBase > 0 && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-[#FAF7F2] text-[#526056] border border-[#E5DFD3] text-[10px] font-mono-num">
                                  {lang === 'lo'
                                    ? `ຕ້ອງການ/ມື້: ${Math.ceil(alertMeta.dailyTargetBase).toLocaleString()} ${unitLabel}`
                                    : `Daily need: ${Math.ceil(alertMeta.dailyTargetBase).toLocaleString()} ${unitLabel}`}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="inline-flex items-center gap-1">
                              {(
                                [
                                  { id: 'ok', lo: 'ພ້ອມໃຊ້', en: 'Ready', activeCls: 'bg-[#14532D] text-white border-[#14532D]' },
                                  { id: 'low', lo: 'ໃກ້ໝົດ', en: 'Low', activeCls: 'bg-amber-600 text-white border-amber-600' },
                                  { id: 'out', lo: 'ໝົດ · ຊື້', en: 'Out', activeCls: 'bg-red-700 text-white border-red-700' },
                                ] as const
                              ).map((st) => {
                                const active = kStatus === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    disabled={!canToggleKitchen}
                                    onClick={() => void setIngredientKitchenStatus(ing.id, st.id)}
                                    className={`px-2 py-1 rounded text-[11px] font-semibold border transition-colors ${
                                      active
                                        ? st.activeCls
                                        : 'bg-[#FAF7F2] text-[#526056] border-[#E5DFD3] hover:border-[#14532D]'
                                    } ${canToggleKitchen ? 'cursor-pointer' : 'opacity-60 cursor-default'}`}
                                  >
                                    {lang === 'lo' ? st.lo : st.en}
                                  </button>
                                );
                              })}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs font-mono-num text-[#526056]">
                            1 {ing.purchaseUnit} = {ing.conversionFactor.toLocaleString()} {ing.baseUnit}
                          </td>
                          <td className={`px-4 py-3 text-right font-mono-num font-bold ${isLow ? 'text-red-700' : 'text-[#1A241E]'}`}>
                            {qty.toLocaleString()} {ing.baseUnit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-xs text-[#526056]">
                            {threshold.toLocaleString()} {ing.baseUnit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-num text-xs">
                            {formatMoney(ing.wacCostPerBaseUnit, settings.baseCurrency)}/{ing.baseUnit}
                          </td>
                          {(canEdit || canDelete) && (
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {canEdit && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setMovementModal({
                                          ingredient: ing,
                                          type: 'receive',
                                          qtyBase: ing.conversionFactor,
                                          unitCost: ing.wacCostPerBaseUnit,
                                          expiryDate: '',
                                          note: '',
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                    >
                                      <PackagePlus className="w-3.5 h-3.5 text-[#14532D]" />
                                      {lang === 'lo' ? 'ຮັບ/ປັບ' : 'Adjust'}
                                    </button>
                                    {!isSingleBranchRestricted && accessibleBranches.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setTransferModal({
                                            ingredient: ing,
                                            fromBranchId: activeBranchId,
                                            toBranchId: accessibleBranches.find((b) => b.id !== activeBranchId)?.id || activeBranchId,
                                            qtyBase: 0,
                                            note: '',
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                      >
                                        <ArrowLeftRight className="w-3.5 h-3.5" />
                                        {lang === 'lo' ? 'ໂອນ' : 'Transfer'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setEditingIng(ing)}
                                      className="p-1.5 rounded-lg border border-[#E5DFD3] hover:bg-[#FAF7F2] cursor-pointer"
                                      title={lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                                {(canEdit || canDelete) && (
                                  <button
                                    type="button"
                                    onClick={() => void handleArchiveIngredient(ing)}
                                    className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                                    title={lang === 'lo' ? 'ລຶບໄປແຟ້ມປະຫວັດ' : 'Move to history folder'}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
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
          </div>

          {stockFilter === 'to_buy' && consolidatedAlerts.unlinkedRecipeIngredients.length > 0 && (
            <div className="surface-card border border-amber-300 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-amber-50/80 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-amber-950">
                  {lang === 'lo'
                    ? `ວັດຖຸດິບຈາກສູດທີ່ຕ້ອງຊື້ເຂົ້າສາງລວມ (${consolidatedAlerts.unlinkedRecipeIngredients.length} ຫົວຂໍ້ດຽວ)`
                    : `Shared Recipe Ingredients Needed in Stock (${consolidatedAlerts.unlinkedRecipeIngredients.length})`}
                </div>
                {canEdit && (
                  <button
                    type="button"
                    disabled={consolidating}
                    onClick={async () => {
                      setConsolidating(true);
                      try {
                        await consolidateAllSharedIngredients(activeBranchId);
                      } finally {
                        setConsolidating(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#14532D] text-white text-[11px] font-bold cursor-pointer disabled:opacity-60"
                  >
                    {lang === 'lo' ? '+ ຮວມເຂົ້າສາງທັງໝົດ' : '+ Add All to Stock'}
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#E5DFD3]">
                {consolidatedAlerts.unlinkedRecipeIngredients.map((u) => {
                  const unitLabel = formatBaseUnitLabel(u.baseUnit, lang, `${u.displayNameLo} ${u.displayNameEn}`);
                  return (
                    <div key={u.canonicalKey} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold text-[#1A241E]">
                          {lang === 'lo' ? u.displayNameLo : u.displayNameEn}
                        </div>
                        <div className="text-[11px] text-[#526056]">
                          {lang === 'lo'
                            ? `ໃຊ້ໃນ ${u.menuCount} ເມນູ · ລວມ ${u.totalPerRoundQtyBase.toLocaleString()} ${unitLabel}/ຮອບ · ຕ້ອງການ/ມື້ ${Math.ceil(u.dailyTargetBase).toLocaleString()} ${unitLabel}`
                            : `${u.menuCount} menus · ${u.totalPerRoundQtyBase.toLocaleString()} ${unitLabel}/round · Daily need ${Math.ceil(u.dailyTargetBase).toLocaleString()} ${unitLabel}`}
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 font-mono-num font-bold shrink-0">
                        {lang === 'lo'
                          ? `ຕ້ອງຊື້ +${u.toBuyBase.toLocaleString()} ${unitLabel}`
                          : `Buy +${u.toBuyBase.toLocaleString()} ${unitLabel}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* FEFO Batches Tab */}
      {tab === 'batches' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນຮັບເຂົ້າ' : 'Received'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນໝົດອາຍຸ (FEFO)' : 'Expiry Date'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄົງເຫຼືອໃນ Lot' : 'Remaining'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ/ໜ່ວຍ' : 'Unit Cost'}</th>
              </tr>
            </thead>
            <tbody>
              {allBatches.map((b) => {
                const expiring = Boolean(b.expiryDate && b.expiryDate <= soonDate);
                return (
                  <tr key={b.id} className="border-b border-[#E5DFD3] last:border-0">
                    <td className="px-4 py-3 font-semibold">{lang === 'lo' ? b.ing.nameLo : b.ing.name}</td>
                    <td className="px-4 py-3 font-mono-num text-xs text-[#526056]">{b.receivedAt}</td>
                    <td className={`px-4 py-3 font-mono-num text-xs font-bold ${expiring ? 'text-red-700' : 'text-[#1A241E]'}`}>
                      {b.expiryDate || '—'} {expiring ? (lang === 'lo' ? '· ໃກ້ໝົດອາຍຸ' : '· Expiring soon') : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-semibold">
                      {b.qtyBase.toLocaleString()} {b.ing.baseUnit}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num text-xs">
                      {formatMoney(b.unitCost, settings.baseCurrency)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Stock Ledger Tab */}
      {tab === 'ledger' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເວລາ' : 'Time'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ປະເພດ' : 'Type'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈຳນວນ' : 'Qty Delta'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.slice(0, 120).map((m) => {
                const branch = branches.find((b) => b.id === m.branchId);
                const ing = ingredients.find((i) => i.id === m.ingredientId);
                return (
                  <tr key={m.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                    <td className="px-4 py-2.5 font-mono-num text-[#526056]">
                      {new Date(m.createdAtMs).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">{branch ? (lang === 'lo' ? branch.nameLo : branch.name) : m.branchId}</td>
                    <td className="px-4 py-2.5 font-semibold text-[#1A241E]">
                      {ing ? (lang === 'lo' ? ing.nameLo : ing.name) : m.ingredientName}
                    </td>
                    <td className="px-4 py-2.5 font-mono-num">{labelStockMovementType(lang, m.type)}</td>
                    <td className={`px-4 py-2.5 text-right font-mono-num font-bold ${m.qtyBase >= 0 ? 'text-[#15803D]' : 'text-red-700'}`}>
                      {m.qtyBase >= 0 ? '+' : ''}
                      {m.qtyBase.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-[#526056]">{m.note || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit/Add Ingredient Modal */}
      <DraggableModal
        open={Boolean(editingIng)}
        onClose={() => setEditingIng(null)}
        maxWidthClass="max-w-lg"
        title={lang === 'lo' ? 'ຂໍ້ມູນວັດຖຸດິບ / ບັນຈຸພັນ' : 'Ingredient Details'}
      >
        {editingIng && (
          <form onSubmit={handleSaveIngredient} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະຫັດ SKU' : 'SKU'}
                </label>
                <input
                  type="text"
                  required
                  value={editingIng.sku}
                  onChange={(e) => setEditingIng({ ...editingIng, sku: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໝວດໝູ່' : 'Category'}
                </label>
                <input
                  type="text"
                  value={editingIng.category}
                  onChange={(e) => setEditingIng({ ...editingIng, category: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່ພາສາລາວ' : 'Lao Name'}
                </label>
                <input
                  type="text"
                  required
                  value={editingIng.nameLo}
                  onChange={(e) => {
                    const nextLo = e.target.value;
                    const prevAutoEn = translateLaoToEnglish(editingIng.nameLo, ingredients);
                    const shouldAutoEn = !editingIng.name.trim() || editingIng.name.trim() === prevAutoEn;
                    setEditingIng({
                      ...editingIng,
                      nameLo: nextLo,
                      name: shouldAutoEn ? translateLaoToEnglish(nextLo, ingredients) : editingIng.name,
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
                  value={editingIng.name}
                  onChange={(e) => {
                    const nextEn = e.target.value;
                    const prevAutoLo = translateEnglishToLao(editingIng.name, ingredients);
                    const shouldAutoLo = !editingIng.nameLo.trim() || editingIng.nameLo.trim() === prevAutoLo;
                    setEditingIng({
                      ...editingIng,
                      name: nextEn,
                      nameLo: shouldAutoLo ? translateEnglishToLao(nextEn, ingredients) : editingIng.nameLo,
                    });
                  }}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໜ່ວຍນັບພື້ນຖານ' : 'Base Unit'}
                </label>
                <select
                  value={editingIng.baseUnit}
                  onChange={(e) => setEditingIng({ ...editingIng, baseUnit: e.target.value as Ingredient['baseUnit'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="g">{lang === 'lo' ? 'g (ກຣາມ)' : 'g (grams)'}</option>
                  <option value="ml">{lang === 'lo' ? 'ml (ມິນລີລິດ)' : 'ml'}</option>
                  <option value="piece">{lang === 'lo' ? 'piece (ອັນ/ໜ່ວຍ)' : 'piece'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໜ່ວຍຊື້' : 'Purchase Unit'}
                </label>
                <select
                  value={editingIng.purchaseUnit}
                  onChange={(e) => setEditingIng({ ...editingIng, purchaseUnit: e.target.value as Ingredient['purchaseUnit'] })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-sm bg-white"
                >
                  <option value="kg">{lang === 'lo' ? 'kg (ກິໂລກຣາມ)' : 'kg'}</option>
                  <option value="L">{lang === 'lo' ? 'L (ລິດ)' : 'L'}</option>
                  <option value="box">{lang === 'lo' ? 'box (ກ່ອງ/ແກັດ)' : 'box'}</option>
                  <option value="bag">{lang === 'lo' ? 'bag (ຖົງ)' : 'bag'}</option>
                  <option value="piece">{lang === 'lo' ? 'piece (ອັນ)' : 'piece'}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ອັດຕາແປງ' : 'Factor'}
                </label>
                <FormattedNumberInput
                  value={editingIng.conversionFactor}
                  onValueChange={(v) => setEditingIng({ ...editingIng, conversionFactor: Math.max(1, Number(v) || 1) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? `ຈຳນວນຂັ້ນຕ່ຳ (${editingIng.baseUnit})` : `Min Stock (${editingIng.baseUnit})`}
                </label>
                <FormattedNumberInput
                  value={editingIng.minStock}
                  onValueChange={(v) => setEditingIng({ ...editingIng, minStock: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? `ຕົ້ນທຶນສະເລ່ຍ / ${editingIng.baseUnit}` : `WAC / ${editingIng.baseUnit}`}
                </label>
                <FormattedNumberInput
                  allowDecimal
                  value={editingIng.wacCostPerBaseUnit}
                  onValueChange={(v) => setEditingIng({ ...editingIng, wacCostPerBaseUnit: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingIng(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Stock Movement Modal */}
      <DraggableModal
        open={Boolean(movementModal)}
        onClose={() => setMovementModal(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ບັນທຶກຮັບ / ເບີກ / ນັບສາງ / ເສຍຫາຍ' : 'Record Stock Movement'}
      >
        {movementModal && (
          <form onSubmit={handleSaveMovement} className="space-y-3">
            <div className="text-sm font-bold text-[#1A241E]">
              {lang === 'lo' ? movementModal.ingredient.nameLo : movementModal.ingredient.name}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ປະເພດການເຄື່ອນໄຫວ' : 'Movement Type'}
              </label>
              <select
                value={movementModal.type}
                onChange={(e) => setMovementModal({ ...movementModal, type: e.target.value as StockMovementType })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="receive">{lang === 'lo' ? 'ຮັບເຂົ້າສາງ' : 'Receive Stock'}</option>
                <option value="issue">{lang === 'lo' ? 'ເບີກໃຊ້' : 'Issue / Usage'}</option>
                <option value="spoilage">{lang === 'lo' ? 'ເສຍຫາຍ / ໝົດອາຍຸ' : 'Spoilage / Waste'}</option>
                <option value="count_adjust">{lang === 'lo' ? 'ປັບຍອດຕາມການນັບຈິງ' : 'Physical Count Target'}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {movementModal.type === 'count_adjust'
                    ? lang === 'lo'
                      ? `ຈຳນວນທີ່ນັບໄດ້ (${movementModal.ingredient.baseUnit})`
                      : `Counted Qty (${movementModal.ingredient.baseUnit})`
                    : lang === 'lo'
                      ? `ຈຳນວນ (${movementModal.ingredient.baseUnit})`
                      : `Quantity (${movementModal.ingredient.baseUnit})`}
                </label>
                <FormattedNumberInput
                  allowDecimal
                  value={movementModal.qtyBase}
                  onValueChange={(v) => setMovementModal({ ...movementModal, qtyBase: Number(v) || 0 })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              {movementModal.type === 'receive' && (
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? `ຕົ້ນທຶນ/${movementModal.ingredient.baseUnit}` : `Cost/${movementModal.ingredient.baseUnit}`}
                  </label>
                  <FormattedNumberInput
                    allowDecimal
                    value={movementModal.unitCost}
                    onValueChange={(v) => setMovementModal({ ...movementModal, unitCost: Number(v) || 0 })}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                  />
                </div>
              )}
            </div>
            {movementModal.type === 'receive' && (
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນໝົດອາຍຸ (FEFO)' : 'Expiry Date (FEFO)'}
                </label>
                <input
                  type="date"
                  value={movementModal.expiryDate}
                  onChange={(e) => setMovementModal({ ...movementModal, expiryDate: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={movementModal.note}
                onChange={(e) => setMovementModal({ ...movementModal, note: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setMovementModal(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Submit'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Transfer Branch Modal */}
      <DraggableModal
        open={Boolean(transferModal)}
        onClose={() => setTransferModal(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ໂອນສາງລະຫວ່າງສາຂາ' : 'Inter-Branch Stock Transfer'}
      >
        {transferModal && (
          <form onSubmit={handleTransfer} className="space-y-3">
            <div className="text-sm font-bold">{lang === 'lo' ? transferModal.ingredient.nameLo : transferModal.ingredient.name}</div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈາກສາຂາ' : 'From Branch'}</label>
                <select
                  value={transferModal.fromBranchId}
                  onChange={(e) => setTransferModal({ ...transferModal, fromBranchId: e.target.value })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs bg-white"
                >
                  {accessibleBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name} ({(transferModal.ingredient.branchStocks[b.id] || 0).toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໄປສາຂາ' : 'To Branch'}</label>
                <select
                  value={transferModal.toBranchId}
                  onChange={(e) => setTransferModal({ ...transferModal, toBranchId: e.target.value })}
                  className="w-full h-9 px-2 rounded-lg border border-[#E5DFD3] text-xs bg-white"
                >
                  {accessibleBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? `ຈຳນວນໂອນ (${transferModal.ingredient.baseUnit})` : `Transfer Qty (${transferModal.ingredient.baseUnit})`}
              </label>
              <FormattedNumberInput
                value={transferModal.qtyBase}
                onValueChange={(v) => setTransferModal({ ...transferModal, qtyBase: Number(v) || 0 })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={transferModal.note}
                onChange={(e) => setTransferModal({ ...transferModal, note: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setTransferModal(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ໂອນສາງ' : 'Transfer Now'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Archived Ingredients History Modal */}
      <DraggableModal
        open={showArchiveModal}
        onClose={() => setShowArchiveModal(false)}
        maxWidthClass="max-w-2xl"
        title={lang === 'lo' ? `ແຟ້ມປະຫວັດວັດຖຸດິບ (${archivedIngredients.length})` : `Archived Ingredients (${archivedIngredients.length})`}
        subtitle={
          lang === 'lo'
            ? 'ວັດຖຸດິບທີ່ຖືກລຶບອອກຈາກສາງປັດຈຸບັນຈະຖືກເກັບໄວ້ທີ່ນີ້ ແລະ ສາມາດກູ້ຄືນໄດ້'
            : 'Archived ingredients are stored here and can be restored anytime'
        }
      >
        <div className="space-y-3">
          {archivedIngredients.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#526056] bg-[#FAF7F2] rounded-xl border border-[#E5DFD3]">
              {lang === 'lo' ? 'ຍັງບໍ່ມີວັດຖຸດິບໃນແຟ້ມປະຫວັດ.' : 'No archived ingredients yet.'}
            </div>
          ) : (
            <div className="border border-[#E5DFD3] rounded-xl overflow-x-auto max-h-[60vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-[#526056]">
                    <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                    <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ໜ່ວຍ' : 'Unit'}</th>
                    <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ວັນທີລຶບ' : 'Archived'}</th>
                    <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {archivedIngredients.map((ing) => (
                    <tr key={ing.id} className="border-b border-[#E5DFD3] last:border-0">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#1A241E]">{lang === 'lo' ? ing.nameLo : ing.name}</div>
                        <div className="text-[11px] font-mono-num text-[#526056]">{ing.sku}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-[#526056]">
                        1 {ing.purchaseUnit} = {ing.conversionFactor} {ing.baseUnit}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-[#526056]">
                        {ing.archivedAtMs ? formatDateDMY(toLocalYMD(ing.archivedAtMs)) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(canEdit || canDelete) && (
                            <button
                              type="button"
                              onClick={() => void archiveIngredient(ing.id, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ກູ້ຄືນ' : 'Restore'}</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handlePermanentDeleteIngredient(ing)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ລຶບຖາວອນ' : 'Delete'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </DraggableModal>
    </div>
  );
}
