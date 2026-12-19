import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpenCheck, Calculator, CheckCircle2, Coffee, Download, Plus, Save, Sparkles, Trash2 } from 'lucide-react';
import { RECIPE_CUP_SIZES } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { RecipeItem, RecipeSizeKey } from '../types/cafe';
import { buildAutoRecipeDraft } from '../utils/autoRecipe';
import { formatMoney, makeId, sortProductsByCategoryAndOrder } from '../utils/cafeMath';
import { buildCsvContent, downloadCsvFile } from '../utils/csvHelper';
import {
  computeConsolidatedToBuyAlerts,
  findMatchingActiveIngredient,
  formatBaseUnitLabel,
  getCanonicalKeyForRecipeItem,
  normalizeIngredientText,
} from '../utils/inventoryAlerts';
import { FormattedNumberInput } from './FormattedNumberInput';

export function RecipesView() {
  const {
    lang,
    can,
    effectiveBranchId,
    accessibleBranches,
    categories,
    products,
    recipes,
    ingredients,
    orders,
    settings,
    saveRecipe,
    saveIngredient,
    linkSharedIngredientToRecipes,
    consolidateAllSharedIngredients,
    openPurchasingAutoFill,
    setModuleUnsaved,
    showToast,
  } = useCafe();
  const canEdit = can('recipes', 'create') || can('recipes', 'edit');
  const canCreateInventory = can('inventory', 'create') || can('inventory', 'edit');

  const orderedProducts = useMemo(
    () => sortProductsByCategoryAndOrder(products.filter((p) => !p.isArchived), categories),
    [categories, products],
  );
  const activeIngredients = useMemo(() => ingredients.filter((i) => !i.isArchived), [ingredients]);

  const [selectedCatId, setSelectedCatId] = useState<string>('all');
  const [selectedProdId, setSelectedProdId] = useState<string>(orderedProducts[0]?.id || '');
  const [selectedSize, setSelectedSize] = useState<RecipeSizeKey>('regular');
  const [batchCount, setBatchCount] = useState<number>(1);
  const [stockBranchId, setStockBranchId] = useState<string>(effectiveBranchId);
  const [sizeItemsMap, setSizeItemsMap] = useState<Partial<Record<RecipeSizeKey, RecipeItem[]>>>({ regular: [] });
  const [note, setNote] = useState('');
  const [addIngId, setAddIngId] = useState<string>(activeIngredients[0]?.id || '');
  const [customIngName, setCustomIngName] = useState('');
  const [customIngQty, setCustomIngQty] = useState<number>(20);
  const [customIngUnit, setCustomIngUnit] = useState<'g' | 'ml' | 'piece'>('g');
  const [customIngUnitCost, setCustomIngUnitCost] = useState<number>(0);
  const [prepRoundsMultiplier, setPrepRoundsMultiplier] = useState<number>(1);
  const [consolidating, setConsolidating] = useState(false);
  const [showConsolidatedSummary, setShowConsolidatedSummary] = useState(true);

  useEffect(() => {
    if (effectiveBranchId) setStockBranchId(effectiveBranchId);
  }, [effectiveBranchId]);

  const filteredProducts = useMemo(() => {
    if (selectedCatId === 'all') return orderedProducts;
    return orderedProducts.filter((p) => p.categoryId === selectedCatId);
  }, [orderedProducts, selectedCatId]);

  const selectedProduct = useMemo(
    () =>
      filteredProducts.find((p) => p.id === selectedProdId) ||
      filteredProducts[0] ||
      orderedProducts.find((p) => p.id === selectedProdId),
    [filteredProducts, orderedProducts, selectedProdId],
  );

  const currentRecipe = useMemo(
    () => recipes.find((r) => r.productId === selectedProduct?.id),
    [recipes, selectedProduct],
  );

  useEffect(() => {
    if (!selectedProduct) return;
    setSelectedProdId(selectedProduct.id);
    const regularItems = currentRecipe?.items ? currentRecipe.items.map((x) => ({ ...x })) : [];
    const nextMap: Partial<Record<RecipeSizeKey, RecipeItem[]>> = {
      regular: regularItems,
    };
    if (currentRecipe?.sizeVariants?.small) {
      nextMap.small = currentRecipe.sizeVariants.small.map((x) => ({ ...x }));
    }
    if (currentRecipe?.sizeVariants?.large) {
      nextMap.large = currentRecipe.sizeVariants.large.map((x) => ({ ...x }));
    }
    setSizeItemsMap(nextMap);
    setSelectedSize('regular');
    setBatchCount(1);
    setNote(currentRecipe?.note || '');
  }, [currentRecipe, selectedProduct?.id]);

  const sizeMeta = useMemo(
    () => RECIPE_CUP_SIZES.find((s) => s.key === selectedSize) || RECIPE_CUP_SIZES[1],
    [selectedSize],
  );

  const isCustomSizeVariant = selectedSize === 'regular' || Boolean(sizeItemsMap[selectedSize]);

  const activeDraftItems: RecipeItem[] = useMemo(() => {
    const custom = sizeItemsMap[selectedSize];
    if (custom) return custom;
    const base = sizeItemsMap.regular || [];
    return base.map((it) => ({
      ...it,
      qtyBase: Math.round(it.qtyBase * sizeMeta.defaultMultiplier * 100) / 100,
    }));
  }, [selectedSize, sizeItemsMap, sizeMeta.defaultMultiplier]);

  const setActiveDraftItems = (next: RecipeItem[]) => {
    setSizeItemsMap((prev) => ({
      ...prev,
      [selectedSize]: next,
    }));
  };

  useEffect(() => {
    if (!selectedProduct) {
      setModuleUnsaved('recipes', null);
      return;
    }
    const savedRegular = JSON.stringify(currentRecipe?.items || []);
    const draftRegular = JSON.stringify(sizeItemsMap.regular || []);
    const savedNote = currentRecipe?.note || '';
    const hasDraftCustom = customIngName.trim().length > 0;
    const isModified =
      hasDraftCustom ||
      savedRegular !== draftRegular ||
      note !== savedNote ||
      JSON.stringify(currentRecipe?.sizeVariants?.small || null) !== JSON.stringify(sizeItemsMap.small || null) ||
      JSON.stringify(currentRecipe?.sizeVariants?.large || null) !== JSON.stringify(sizeItemsMap.large || null);

    setModuleUnsaved(
      'recipes',
      isModified ? (lang === 'lo' ? 'ສູດອາຫານ/ເຄື່ອງດື່ມຍັງບໍ່ທັນກົດບັນທຶກ' : 'Unsaved recipe edits') : null,
    );
  }, [currentRecipe, customIngName, lang, note, selectedProduct, setModuleUnsaved, sizeItemsMap]);

  const handleScaleFromRegular = () => {
    const base = sizeItemsMap.regular || [];
    const scaled = base.map((it) => ({
      ...it,
      qtyBase: Math.round(it.qtyBase * sizeMeta.defaultMultiplier * 100) / 100,
    }));
    setSizeItemsMap((prev) => ({
      ...prev,
      [selectedSize]: scaled,
    }));
  };

  const consolidatedAlerts = useMemo(
    () =>
      computeConsolidatedToBuyAlerts({
        ingredients,
        recipes,
        products,
        selectedBranchId: stockBranchId,
        branches: accessibleBranches,
        orders,
        prepRoundsMultiplier,
      }),
    [accessibleBranches, ingredients, orders, prepRoundsMultiplier, products, recipes, stockBranchId],
  );

  const unifiedDailyRows = useMemo(() => {
    type Row = {
      key: string;
      nameLo: string;
      nameEn: string;
      baseUnit: 'g' | 'ml' | 'piece';
      purchaseUnitLabel: string;
      conversionFactor: number;
      menuCount: number;
      usedInMenus: { productId: string; productName: string; productNameLo: string; qtyBase: number }[];
      totalPerRoundQtyBase: number;
      onHand: number;
      dailyTargetBase: number;
      toBuyBase: number;
      isLinked: boolean;
      isOut: boolean;
    };
    const rows: Row[] = [
      ...consolidatedAlerts.toBuyIngredients.map((item) => ({
        key: item.canonicalKey,
        nameLo: item.ingredient.nameLo || item.ingredient.name,
        nameEn: item.ingredient.name || item.ingredient.nameLo,
        baseUnit: item.ingredient.baseUnit,
        purchaseUnitLabel: item.ingredient.purchaseUnit,
        conversionFactor: Math.max(1, item.ingredient.conversionFactor || 1),
        menuCount: item.menuCount,
        usedInMenus: item.usedInMenus,
        totalPerRoundQtyBase: item.totalPerRoundQtyBase,
        onHand: item.onHand,
        dailyTargetBase: item.dailyTargetBase,
        toBuyBase: item.toBuyBase,
        isLinked: true,
        isOut: item.isOut,
      })),
      ...consolidatedAlerts.unlinkedRecipeIngredients.map((u) => ({
        key: u.canonicalKey,
        nameLo: u.displayNameLo,
        nameEn: u.displayNameEn,
        baseUnit: u.baseUnit,
        purchaseUnitLabel: u.baseUnit === 'ml' ? 'L' : u.baseUnit === 'g' ? 'kg' : 'piece',
        conversionFactor: u.baseUnit === 'piece' ? 1 : 1000,
        menuCount: u.menuCount,
        usedInMenus: u.usedInMenus,
        totalPerRoundQtyBase: u.totalPerRoundQtyBase,
        onHand: 0,
        dailyTargetBase: u.dailyTargetBase,
        toBuyBase: u.toBuyBase,
        isLinked: false,
        isOut: true,
      })),
    ];
    return rows.sort((a, b) => {
      if (b.menuCount !== a.menuCount) return b.menuCount - a.menuCount;
      return b.toBuyBase - a.toBuyBase;
    });
  }, [consolidatedAlerts]);

  const needsConsolidationCount =
    consolidatedAlerts.unlinkedRecipeIngredients.length + consolidatedAlerts.duplicateGroups.length;

  const resolveIngredient = (item: RecipeItem) => findMatchingActiveIngredient(item, ingredients);

  const getItemUnitCost = (item: RecipeItem) => {
    const ing = resolveIngredient(item);
    return ing?.wacCostPerBaseUnit ?? item.estimatedUnitCost ?? 0;
  };

  const computedTotalCost = useMemo(() => {
    return activeDraftItems.reduce((sum, item) => {
      return sum + item.qtyBase * getItemUnitCost(item);
    }, 0);
  }, [activeDraftItems, ingredients, activeIngredients]);

  const grossMarginPct = useMemo(() => {
    if (!selectedProduct || selectedProduct.price <= 0) return 0;
    return Math.round(((selectedProduct.price - computedTotalCost) / selectedProduct.price) * 100);
  }, [computedTotalCost, selectedProduct]);

  const stockCheck = useMemo(() => {
    const rows = activeDraftItems.map((item) => {
      const ing = resolveIngredient(item);
      const inInventory = Boolean(ing);
      const requiredPerCup = item.qtyBase;
      const requiredBatch = Math.round(requiredPerCup * batchCount * 100) / 100;
      const available = ing?.branchStocks?.[stockBranchId] ?? 0;
      const toBuyQty = Math.max(0, Math.round((requiredBatch - available) * 100) / 100);
      const isShort = !inInventory || requiredBatch > available;
      const status: 'sufficient' | 'short' | 'not_in_stock' = !inInventory
        ? 'not_in_stock'
        : requiredBatch > available
          ? 'short'
          : 'sufficient';
      const makeable = !inInventory ? 0 : requiredPerCup > 0 ? Math.floor(available / requiredPerCup) : Infinity;
      const unitCost = ing?.wacCostPerBaseUnit ?? item.estimatedUnitCost ?? 0;
      return {
        ingredientId: item.ingredientId,
        displayName: ing ? (lang === 'lo' ? ing.nameLo : ing.name) : item.ingredientName,
        baseUnit: item.baseUnit,
        inInventory,
        status,
        requiredBatch,
        available,
        toBuyQty,
        toBuyEstCost: Math.round(toBuyQty * unitCost * 100) / 100,
        isShort,
        makeable,
      };
    });
    const shortageCount = rows.filter((r) => r.isShort).length;
    const missingCatalogCount = rows.filter((r) => r.status === 'not_in_stock').length;
    const inStockList = rows.filter((r) => r.inInventory);
    const toBuyList = rows.filter((r) => r.toBuyQty > 0 || !r.inInventory);
    const finiteMakeables = rows.map((r) => r.makeable).filter((m) => Number.isFinite(m));
    const maxMakeableCups = finiteMakeables.length > 0 ? Math.min(...finiteMakeables) : null;
    const byId = new Map(rows.map((r) => [r.ingredientId, r]));
    return { rows, byId, shortageCount, missingCatalogCount, inStockList, toBuyList, maxMakeableCups };
  }, [activeDraftItems, activeIngredients, batchCount, ingredients, lang, stockBranchId]);

  const handleAddIngredient = () => {
    const ing = ingredients.find((i) => i.id === addIngId);
    if (!ing) return;
    if (activeDraftItems.some((d) => d.ingredientId === ing.id)) return;
    setActiveDraftItems([
      ...activeDraftItems,
      {
        ingredientId: ing.id,
        ingredientName: ing.name,
        qtyBase: ing.baseUnit === 'piece' ? 1 : 20,
        baseUnit: ing.baseUnit,
      },
    ]);
  };

  const handleAddCustomIngredient = () => {
    const cleanName = customIngName.trim();
    if (!cleanName) {
      showToast(lang === 'lo' ? 'ກະລຸນາໃສ່ຊື່ວັດຖຸດິບຕາມສູດຈິງກ່ອນ' : 'Enter real-world ingredient name first', 'error');
      return;
    }
    const matched = findMatchingActiveIngredient(
      { ingredientName: cleanName, baseUnit: customIngUnit },
      activeIngredients,
    );
    const targetId = matched ? matched.id : makeId('custom_ing');
    if (
      activeDraftItems.some(
        (d) =>
          d.ingredientId === targetId ||
          normalizeIngredientText(d.ingredientName) === normalizeIngredientText(cleanName),
      )
    ) {
      showToast(lang === 'lo' ? 'ມີວັດຖຸດິບນີ້ໃນສູດແລ້ວ' : 'Ingredient already in recipe', 'info');
      return;
    }
    setActiveDraftItems([
      ...activeDraftItems,
      {
        ingredientId: targetId,
        ingredientName: matched ? matched.name : cleanName,
        qtyBase: Math.max(0.01, Number(customIngQty) || (customIngUnit === 'piece' ? 1 : 20)),
        baseUnit: matched ? matched.baseUnit : customIngUnit,
        isCustom: !matched,
        estimatedUnitCost: !matched ? Math.max(0, Number(customIngUnitCost) || 0) : undefined,
      },
    ]);
    setCustomIngName('');
    setCustomIngUnitCost(0);
  };

  const handleSave = async () => {
    if (!selectedProduct) return;
    const regularItems = sizeItemsMap.regular || activeDraftItems;
    const regularCost = regularItems.reduce((sum, item) => {
      return sum + item.qtyBase * getItemUnitCost(item);
    }, 0);
    const cleanVariants: Partial<Record<RecipeSizeKey, RecipeItem[]>> = {};
    if (sizeItemsMap.small && sizeItemsMap.small.length > 0) cleanVariants.small = sizeItemsMap.small;
    if (sizeItemsMap.large && sizeItemsMap.large.length > 0) cleanVariants.large = sizeItemsMap.large;
    await saveRecipe({
      id: currentRecipe?.id || makeId('rec'),
      productId: selectedProduct.id,
      items: regularItems,
      sizeVariants: Object.keys(cleanVariants).length > 0 ? cleanVariants : undefined,
      totalCost: Math.round(regularCost * 100) / 100,
      note,
    });
    setModuleUnsaved('recipes', null);
  };

  const handleAutoGenerateSingle = async () => {
    if (!selectedProduct) return;
    const draft = buildAutoRecipeDraft(selectedProduct, categories, activeIngredients);
    const nextSmall = draft.items.map((it) => ({
      ...it,
      qtyBase: Math.round(it.qtyBase * 0.85 * 100) / 100,
    }));
    const nextLarge = draft.items.map((it) => ({
      ...it,
      qtyBase: Math.round(it.qtyBase * 1.35 * 100) / 100,
    }));
    setSizeItemsMap({
      regular: draft.items,
      small: nextSmall,
      large: nextLarge,
    });
    setNote(draft.note);
    await saveRecipe({
      id: currentRecipe?.id || makeId('rec'),
      productId: selectedProduct.id,
      items: draft.items,
      sizeVariants: { small: nextSmall, large: nextLarge },
      totalCost: draft.totalCost,
      note: draft.note,
    });
  };

  const missingRecipeProducts = useMemo(
    () => orderedProducts.filter((p) => !recipes.some((r) => r.productId === p.id)),
    [orderedProducts, recipes],
  );

  const handleAutoGenerateAllMissing = async () => {
    if (missingRecipeProducts.length === 0) {
      showToast(lang === 'lo' ? 'ທຸກເມນູມີສູດຄົບແລ້ວ.' : 'All menu items already have recipes.', 'info');
      return;
    }
    let created = 0;
    for (const prod of missingRecipeProducts) {
      const draft = buildAutoRecipeDraft(prod, categories, activeIngredients);
      await saveRecipe(
        {
          id: makeId('rec'),
          productId: prod.id,
          items: draft.items,
          totalCost: draft.totalCost,
          note: draft.note,
        },
        { silent: true },
      );
      created++;
    }
    showToast(
      lang === 'lo'
        ? `ສ້າງສູດ ແລະ ຄິດໄລ່ຕົ້ນທຶນອັດຕະໂນມັດສຳເລັດ ${created} ເມນູ`
        : `Auto-generated recipes & costs for ${created} menu items`,
      'success',
    );
  };

  const handleExportRecipesCsv = () => {
    const headers = [
      'SKU',
      'Product (EN)',
      'Product (LO)',
      'Category',
      'Station',
      'Has Recipe',
      `Selling Price (${settings.baseCurrency})`,
      `Recipe Cost WAC (${settings.baseCurrency})`,
      `Gross Profit (${settings.baseCurrency})`,
      'Gross Margin (%)',
      'Ingredients Breakdown (16oz)',
      'Cup Size Variants',
      'Note',
    ];
    const rows = filteredProducts.map((prod) => {
      const cat = categories.find((c) => c.id === prod.categoryId);
      const rec = recipes.find((r) => r.productId === prod.id);
      const cost = rec
        ? rec.items.reduce((sum, item) => {
            return sum + item.qtyBase * getItemUnitCost(item);
          }, 0)
        : prod.cost || 0;
      const roundedCost = Math.round(cost * 100) / 100;
      const profit = Math.round((prod.price - roundedCost) * 100) / 100;
      const margin = prod.price > 0 ? Math.round(((prod.price - roundedCost) / prod.price) * 100) : 0;
      const breakdown = rec
        ? rec.items
            .map((item) => {
              const ing = ingredients.find((i) => i.id === item.ingredientId);
              const name = ing ? (lang === 'lo' ? ing.nameLo : ing.name) : item.ingredientName;
              return `${name} (${item.qtyBase}${item.baseUnit})`;
            })
            .join('; ')
        : '';
      const variantKeys = rec?.sizeVariants ? Object.keys(rec.sizeVariants).join(', ') : '';
      return [
        prod.sku,
        prod.name,
        prod.nameLo,
        cat ? (lang === 'lo' ? cat.nameLo : cat.name) : '',
        prod.station,
        rec ? 'Yes' : 'No',
        prod.price,
        roundedCost,
        profit,
        margin,
        breakdown,
        variantKeys,
        rec?.note || '',
      ];
    });
    const csv = buildCsvContent(headers, rows);
    downloadCsvFile(`recipes-costing-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    showToast(
      lang === 'lo'
        ? `ສົ່ງອອກ CSV ສູດອາຫານ (${rows.length} ລາຍການ) ສຳເລັດ`
        : `Exported ${rows.length} recipe rows to CSV`,
      'success',
    );
  };

  return (
    <div className="space-y-5">
      {/* Consolidated All-Menus Ingredient Shopping Summary (Single Heading Per Ingredient) */}
      <div className="surface-card border border-[#D8E5DB] rounded-xl overflow-hidden">
        <div className="px-4 py-3 bg-gradient-to-r from-[#F1F6F2] via-[#FAF7F2] to-[#FFFFFF] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2.5">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-[#14532D] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#14532D]" />
                <span>
                  {lang === 'lo'
                    ? `ສັງລວມວັດຖຸດິບລວມທີ່ຕ້ອງຊື້ຕໍ່ມື້ (${unifiedDailyRows.length} ລາຍການ — ຫົວຂໍ້ດຽວບໍ່ຊ້ຳກັນ)`
                    : `Consolidated Daily Ingredient Buy List (${unifiedDailyRows.length} unique headings)`}
                </span>
              </h2>
              {needsConsolidationCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-bold">
                  {lang === 'lo'
                    ? `ພົບ ${needsConsolidationCount} ລາຍການຍັງບໍ່ທັນຮວມສາງ`
                    : `${needsConsolidationCount} to unify`}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#526056]">
              {lang === 'lo'
                ? 'ລວມວັດຖຸດິບທີ່ໃຊ້ຮ່ວມກັນໃນຫຼາຍເມນູ (ເຊັ່ນ: ໄຂ່ໄກ່, ນ້ຳມັນພືດ, ກະທຽມ+ໝາກເຜັດ, ນ້ຳກ້ອນ...) ເປັນຫົວຂໍ້ດຽວ ແລະ ຄິດໄລ່ຈຳນວນທີ່ຕ້ອງຊື້ເຂົ້າຕໍ່ມື້.'
                : 'Groups shared ingredients used across multiple menus into one heading and calculates daily buy quantities in base units.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 rounded-lg border border-[#E5DFD3] bg-white p-0.5 text-[11px]">
              <span className="px-2 font-semibold text-[#526056]">
                {lang === 'lo' ? 'ຄາດຄະເນ/ມື້:' : 'Est./day:'}
              </span>
              {[
                { val: 1, lo: 'ຍອດຂາຍ/ຂັ້ນຕ່ຳ', en: 'Sales/Min' },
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

            {canCreateInventory && needsConsolidationCount > 0 && (
              <button
                type="button"
                disabled={consolidating}
                onClick={async () => {
                  setConsolidating(true);
                  try {
                    await consolidateAllSharedIngredients(stockBranchId);
                  } finally {
                    setConsolidating(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {consolidating
                    ? lang === 'lo'
                      ? 'ກຳລັງຮວມ...'
                      : 'Unifying...'
                    : lang === 'lo'
                      ? 'ຮວມລາຍການຊ້ຳ & ເພີ່ມເຂົ້າສາງລວມທັງໝົດ'
                      : 'Unify All Shared Ingredients'}
                </span>
              </button>
            )}

            {consolidatedAlerts.toBuyIngredients.length > 0 && (
              <button
                type="button"
                onClick={() => openPurchasingAutoFill()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-primary-grad text-white text-xs font-bold cursor-pointer"
              >
                <span>{lang === 'lo' ? 'ສ້າງ PO ຊື້ລວມ' : 'Create PO'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowConsolidatedSummary((prev) => !prev)}
              className="px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-[#526056] hover:text-[#1A241E] cursor-pointer"
            >
              {showConsolidatedSummary
                ? lang === 'lo'
                  ? 'ຊ່ອນ'
                  : 'Hide'
                : lang === 'lo'
                  ? 'ສະແດງ'
                  : 'Show'}
            </button>
          </div>
        </div>

        {showConsolidatedSummary && (
          <div className="p-3">
            {unifiedDailyRows.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-[#15803D] py-2 px-1">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'lo'
                    ? 'ວັດຖຸດິບລວມທຸກລາຍການໃນສາງພຽງພໍ ແລະ ຖືກຮວມເປັນຫົວຂໍ້ດຽວຄົບແລ້ວ.'
                    : 'All shared ingredients are unified and sufficiently stocked.'}
                </span>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto overflow-x-auto border border-[#E5DFD3] rounded-lg">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-[#526056]">
                      <th className="text-left px-3 py-2 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ (ຫົວຂໍ້ດຽວ)' : 'Shared Ingredient'}</th>
                      <th className="text-left px-3 py-2 font-semibold">{lang === 'lo' ? 'ໃຊ້ຮ່ວມໃນເມນູ' : 'Used Across Menus'}</th>
                      <th className="text-right px-3 py-2 font-semibold">{lang === 'lo' ? 'ຕ້ອງການ/ມື້' : 'Daily Need'}</th>
                      <th className="text-right px-3 py-2 font-semibold">{lang === 'lo' ? 'ຄົງເຫຼືອໃນສາງ' : 'On Hand'}</th>
                      <th className="text-right px-3 py-2 font-semibold">{lang === 'lo' ? 'ຕ້ອງຊື້ເຂົ້າ' : 'To Buy'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD3]">
                    {unifiedDailyRows.map((row) => {
                      const displayName = lang === 'lo' ? row.nameLo : row.nameEn;
                      const unitLabel = formatBaseUnitLabel(row.baseUnit, lang, `${row.nameLo} ${row.nameEn}`);
                      const menuNames = row.usedInMenus
                        .slice(0, 3)
                        .map((m) => (lang === 'lo' ? m.productNameLo : m.productName))
                        .join(', ');
                      const estPurchase = Math.max(1, Math.ceil(row.toBuyBase / row.conversionFactor));
                      return (
                        <tr key={row.key} className="hover:bg-[#FAF7F2]/60">
                          <td className="px-3 py-2">
                            <div className="font-bold text-[#1A241E]">{displayName}</div>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                  !row.isLinked
                                    ? 'bg-rose-100 text-rose-800'
                                    : row.isOut
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {!row.isLinked
                                  ? lang === 'lo'
                                    ? 'ຍັງບໍ່ຢູ່ໃນສາງລວມ'
                                    : 'Unlinked'
                                  : row.isOut
                                    ? lang === 'lo'
                                      ? 'ໝົດສະຕັອກ'
                                      : 'Out of Stock'
                                    : lang === 'lo'
                                      ? 'ຮອດຂັ້ນຕ່ຳ'
                                      : 'Low Stock'}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-[#14532D]">
                              {lang === 'lo'
                                ? `ໃຊ້ໃນ ${row.menuCount} ເມນູ · ${row.totalPerRoundQtyBase.toLocaleString()} ${unitLabel}/ຮອບ`
                                : `${row.menuCount} menu(s) · ${row.totalPerRoundQtyBase.toLocaleString()} ${unitLabel}/round`}
                            </div>
                            {menuNames && (
                              <div className="text-[10px] text-[#526056] truncate max-w-[260px]">
                                {menuNames}
                                {row.menuCount > 3 ? ` +${row.menuCount - 3}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num font-semibold text-[#1A241E]">
                            {Math.ceil(row.dailyTargetBase).toLocaleString()} {unitLabel}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-[#526056]">
                            {row.onHand.toLocaleString()} {unitLabel}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num">
                            <div className="font-bold text-red-700 text-xs">
                              +{row.toBuyBase.toLocaleString()} {unitLabel}
                            </div>
                            {row.conversionFactor > 1 && (
                              <div className="text-[10px] text-[#526056]">
                                ≈ {estPurchase} {row.purchaseUnitLabel}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-12 gap-6">
        {/* Product Selector List */}
        <div className="col-span-4 surface-card border border-[#E5DFD3] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5DFD3] bg-gradient-to-r from-[#FAF7F2] to-[#F1F6F2] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[#1A241E] flex items-center gap-2">
              <BookOpenCheck className="w-4 h-4 text-[#14532D]" />
              <span>{lang === 'lo' ? 'ເລືອກເມນູເພື່ອກຳນົດສູດ' : 'Select Menu Item'}</span>
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExportRecipesCsv}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#D8E5DB] bg-white text-[#14532D] text-[11px] font-semibold hover:bg-emerald-50 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                <span>{lang === 'lo' ? 'CSV Export' : 'Export CSV'}</span>
              </button>
              {canEdit && missingRecipeProducts.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleAutoGenerateAllMissing()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg btn-primary-grad text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  {lang === 'lo' ? `ສ້າງທຸກເມນູ (${missingRecipeProducts.length})` : `Auto All (${missingRecipeProducts.length})`}
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? 'ເລືອກໝວດໝູ່ສ້າງສູດ' : 'Recipe Category'}
            </label>
            <select
              value={selectedCatId}
              onChange={(e) => {
                const nextCat = e.target.value;
                setSelectedCatId(nextCat);
                const first = (nextCat === 'all' ? orderedProducts : orderedProducts.filter((p) => p.categoryId === nextCat))[0];
                if (first) setSelectedProdId(first.id);
              }}
              className="w-full h-9 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold text-[#1A241E]"
            >
              <option value="all">{lang === 'lo' ? 'ທຸກໝວດໝູ່' : 'All Categories'}</option>
              {categories
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {lang === 'lo' ? c.nameLo : c.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div className="divide-y divide-[#E5DFD3] max-h-[600px] overflow-y-auto">
          {filteredProducts.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#526056]">
              {lang === 'lo' ? 'ບໍ່ມີເມນູໃນໝວດໝູ່ນີ້' : 'No menu items in this category'}
            </div>
          ) : (
            filteredProducts.map((prod) => {
              const prodRecipe = recipes.find((r) => r.productId === prod.id);
              const active = selectedProduct?.id === prod.id;
              const cat = categories.find((c) => c.id === prod.categoryId);
              let notInStockCount = 0;
              let shortStockCount = 0;
              if (prodRecipe) {
                for (const item of prodRecipe.items) {
                  const ing = resolveIngredient(item);
                  if (!ing) {
                    notInStockCount++;
                  } else if ((ing.branchStocks?.[stockBranchId] ?? 0) < item.qtyBase) {
                    shortStockCount++;
                  }
                }
              }
              return (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => setSelectedProdId(prod.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-[#DCF2E3] via-[#EAF7EE] to-[#F6FBF7] text-[#14532D]'
                      : 'hover:bg-gradient-to-r hover:from-[#FAF7F2] hover:to-white'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{lang === 'lo' ? prod.nameLo : prod.name}</div>
                    <div className={`text-xs font-mono-num ${active ? 'text-[#246A41]' : 'text-[#526056]'}`}>
                      {prod.sku} · {cat ? (lang === 'lo' ? cat.nameLo : cat.name) : ''} · {formatMoney(prod.price, settings.baseCurrency)}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                    <span className={`text-[11px] font-semibold ${active ? 'text-[#14532D]' : prodRecipe ? 'text-[#15803D]' : 'text-amber-700'}`}>
                      {prodRecipe ? (lang === 'lo' ? 'ມີສູດ' : 'BOM Set') : lang === 'lo' ? 'ຍັງບໍ່ມີ' : 'No BOM'}
                    </span>
                    {prodRecipe && (notInStockCount > 0 || shortStockCount > 0) && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                          notInStockCount > 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {notInStockCount > 0
                          ? lang === 'lo'
                            ? `ຂາດ ${notInStockCount} ໃນສາງ`
                            : `${notInStockCount} not in stock`
                          : lang === 'lo'
                            ? `ສາງບໍ່ພໍ (${shortStockCount})`
                            : `${shortStockCount} short`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Recipe Builder & Costing */}
      <div className="col-span-8 space-y-4">
        {selectedProduct ? (
          <div className="surface-card border border-[#E5DFD3] rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DFD3] pb-4">
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[#1A241E] flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-[#14532D]" />
                  <span>{lang === 'lo' ? selectedProduct.nameLo : selectedProduct.name}</span>
                </h2>
                <p className="text-xs text-[#526056]">
                  {lang === 'lo'
                    ? 'ການອັບເດດສູດຈະຄິດໄລ່ຕົ້ນທຶນມາດຕະຖານໃໝ່ ແຕ່ບໍ່ແກ້ໄຂບິນເກົ່າທີ່ປິດແລ້ວ.'
                    : 'Updating recipe recalculates current standard cost without altering closed historical orders.'}
                </p>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => void handleAutoGenerateSingle()}
                    className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#AED8BC] surface-mint text-[#14532D] text-xs font-semibold hover:brightness-98 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {lang === 'lo' ? 'ສ້າງສູດ & ຄິດໄລ່ຕົ້ນທຶນອັດຕະໂນມັດ' : 'Auto-Generate Recipe & Cost'}
                  </button>
                )}
              </div>
              <div className="text-right font-mono-num">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ລາຄາຂາຍ' : 'Selling Price'}</div>
                <div className="text-lg font-bold text-[#1A241E]">
                  {formatMoney(selectedProduct.price, settings.baseCurrency)}
                </div>
              </div>
            </div>

            {/* Cup Size Tabs + Batch Multiplier + Branch Stock Checker */}
            <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {RECIPE_CUP_SIZES.map((sz) => {
                    const active = selectedSize === sz.key;
                    const hasSaved = sz.key === 'regular' || Boolean(sizeItemsMap[sz.key]);
                    return (
                      <button
                        key={sz.key}
                        type="button"
                        onClick={() => setSelectedSize(sz.key)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#14532D] text-white border-[#14532D]'
                            : 'bg-white text-[#1A241E] border-[#E5DFD3] hover:border-[#14532D]'
                        }`}
                      >
                        <Coffee className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? sz.lo : sz.en}</span>
                        {!hasSaved && (
                          <span className="text-[10px] opacity-75">
                            ({Math.round(sz.defaultMultiplier * 100)}%)
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedSize !== 'regular' && canEdit && (
                  <button
                    type="button"
                    onClick={handleScaleFromRegular}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {lang === 'lo'
                        ? `ຄຳນວນອັດຕະໂນມັດຈາກ 16oz (×${sizeMeta.defaultMultiplier})`
                        : `Auto-scale from 16oz (×${sizeMeta.defaultMultiplier})`}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E5DFD3] text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ຄຳນວນການຊົງ (Batch):' : 'Batch Scale:'}
                  </span>
                  {[1, 2, 5, 10].map((mult) => (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => setBatchCount(mult)}
                      className={`px-2.5 py-1 rounded-md font-mono-num font-bold border cursor-pointer ${
                        batchCount === mult
                          ? 'bg-[#14532D] text-white border-[#14532D]'
                          : 'bg-white text-[#1A241E] border-[#E5DFD3]'
                      }`}
                    >
                      ×{mult}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ກວດສາງສາຂາ:' : 'Check Stock:'}
                  </span>
                  <select
                    value={stockBranchId}
                    onChange={(e) => setStockBranchId(e.target.value)}
                    disabled={accessibleBranches.length <= 1}
                    className="h-8 px-2 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold disabled:opacity-75"
                  >
                    {accessibleBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {lang === 'lo' ? b.nameLo : b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {activeDraftItems.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[11px] font-medium text-[#526056] bg-white border border-[#E5DFD3] rounded-lg px-3 py-1.5">
                    {lang === 'lo'
                      ? 'ລະບົບສ້າງສູດຕາມມາດຕະຖານຈິງຂອງເມນູ ແລະ ທຽບກັບວັດຖຸດິບທີ່ຊື້ເຂົ້າສາງອັດຕະໂນມັດ — ແຈ້ງເຕືອນລາຍການທີ່ຍັງຂາດ ຫຼື ຕ້ອງຊື້ເຂົ້າມາຕື່ມ.'
                      : 'Recipes follow real-world dish standards and automatically compare against purchased inventory to alert missing or short ingredients.'}
                  </div>
                  <div
                    className={`rounded-lg px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                      stockCheck.shortageCount > 0
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-emerald-50 border-emerald-200 text-[#14532D]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      {stockCheck.shortageCount > 0 ? (
                        <>
                          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                          <span>
                            {lang === 'lo'
                              ? `ແຈ້ງເຕືອນຕ້ອງຊື້ເພີ່ມ! ຂາດ ${stockCheck.shortageCount} ລາຍການ (${stockCheck.missingCatalogCount > 0 ? `ຍັງບໍ່ທັນຊື້ເຂົ້າສາງ ${stockCheck.missingCatalogCount} ລາຍການ · ` : ''}ຂາດ/ບໍ່ພໍສຳລັບ ×${batchCount})`
                              : `Purchase Alert! ${stockCheck.shortageCount} ingredient(s) missing or short for ×${batchCount}`}
                          </span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
                          <span>
                            {lang === 'lo'
                              ? `ວັດຖຸດິບໃນສາງຄົບ ແລະ ພຽງພໍສຳລັບ ×${batchCount} ຊຸດ`
                              : `Inventory sufficient for ×${batchCount} unit(s)`}
                          </span>
                        </>
                      )}
                    </div>
                    {stockCheck.maxMakeableCups !== null && (
                      <span className="font-mono-num font-bold">
                        {lang === 'lo'
                          ? `ສາມາດປຸງໄດ້ສູງສຸດ: ${stockCheck.maxMakeableCups} ຊຸດ (${sizeMeta.ozLabel})`
                          : `Max makeable: ${stockCheck.maxMakeableCups} (${sizeMeta.ozLabel})`}
                      </span>
                    )}
                  </div>

                  {/* Inventory vs To-Buy Comparison for Selected Menu */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1.5">
                      <div className="font-bold text-[#14532D] flex items-center justify-between">
                        <span>
                          {lang === 'lo'
                            ? `✓ ວັດຖຸດິບທີ່ຊື້ເຂົ້າ / ມີໃນສາງ (${stockCheck.inStockList.length})`
                            : `✓ Purchased / In System Stock (${stockCheck.inStockList.length})`}
                        </span>
                      </div>
                      {stockCheck.inStockList.length === 0 ? (
                        <div className="text-[11px] text-[#526056]">
                          {lang === 'lo' ? 'ຍັງບໍ່ມີວັດຖຸດິບຂອງສູດນີ້ໃນສາງ' : 'None of these recipe items are in stock yet'}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {stockCheck.inStockList.map((r) => (
                            <div key={r.ingredientId} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate font-medium text-[#1A241E]">{r.displayName}</span>
                              <span
                                className={`font-mono-num font-bold shrink-0 ${
                                  r.status === 'sufficient' ? 'text-[#15803D]' : 'text-amber-700'
                                }`}
                              >
                                {r.available.toLocaleString()} / {r.requiredBatch.toLocaleString()} {r.baseUnit}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border border-amber-200 bg-white p-2.5 space-y-1.5">
                      <div className="font-bold text-amber-900 flex items-center justify-between">
                        <span>
                          {lang === 'lo'
                            ? `🛒 ວັດຖຸດິບທີ່ຂາດ / ຕ້ອງຊື້ເຂົ້າມາຕື່ມ (${stockCheck.toBuyList.length})`
                            : `🛒 Missing / Need to Buy (${stockCheck.toBuyList.length})`}
                        </span>
                      </div>
                      {stockCheck.toBuyList.length === 0 ? (
                        <div className="text-[11px] text-[#15803D] font-medium">
                          {lang === 'lo' ? 'ຄົບຖ້ວນແລ້ວ — ບໍ່ຕ້ອງຊື້ເພີ່ມ' : 'All recipe ingredients are sufficiently stocked'}
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {stockCheck.toBuyList.map((r) => {
                            const rawItem = activeDraftItems.find((it) => it.ingredientId === r.ingredientId);
                            const matchedShared = rawItem ? resolveIngredient(rawItem) : undefined;
                            const sharedUsage = matchedShared
                              ? consolidatedAlerts.usageByIngredientId.get(matchedShared.id)
                              : rawItem
                                ? consolidatedAlerts.usageByCustomKey.get(getCanonicalKeyForRecipeItem(rawItem))
                                : undefined;
                            return (
                              <div key={r.ingredientId} className="flex items-center justify-between gap-2 text-[11px]">
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-[#1A241E]">
                                    {r.displayName}{' '}
                                    <span
                                      className={`text-[10px] px-1 py-0.5 rounded font-bold ${
                                        r.status === 'not_in_stock'
                                          ? 'bg-red-100 text-red-800'
                                          : 'bg-amber-100 text-amber-800'
                                      }`}
                                    >
                                      {r.status === 'not_in_stock'
                                        ? lang === 'lo'
                                          ? 'ຍັງບໍ່ໄດ້ຊື້ເຂົ້າສາງ'
                                          : 'Not in Stock'
                                        : lang === 'lo'
                                          ? 'ສະຕັອກບໍ່ພໍ'
                                          : 'Short'}
                                    </span>
                                  </div>
                                  {sharedUsage && sharedUsage.menuCount > 1 && (
                                    <div className="text-[10px] text-[#526056]">
                                      {lang === 'lo'
                                        ? `ໃຊ້ຮ່ວມ ${sharedUsage.menuCount} ເມນູ · ລວມ ${sharedUsage.totalPerRoundQtyBase.toLocaleString()} ${r.baseUnit}/ຮອບ`
                                        : `Shared across ${sharedUsage.menuCount} menus · ${sharedUsage.totalPerRoundQtyBase.toLocaleString()} ${r.baseUnit} total`}
                                    </div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="font-mono-num font-bold text-red-700">
                                    +{r.toBuyQty.toLocaleString()} {r.baseUnit}
                                  </span>
                                  {r.status === 'not_in_stock' && canCreateInventory && rawItem && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const existing = findMatchingActiveIngredient(rawItem, activeIngredients);
                                        if (existing) {
                                          const linkedCount = await linkSharedIngredientToRecipes(
                                            existing,
                                            rawItem.ingredientId,
                                          );
                                          const replaceWithExisting = (it: RecipeItem) =>
                                            it.ingredientId === rawItem.ingredientId
                                              ? {
                                                  ...it,
                                                  ingredientId: existing.id,
                                                  ingredientName: existing.name || existing.nameLo,
                                                  isCustom: false,
                                                  estimatedUnitCost: undefined,
                                                }
                                              : it;
                                          setSizeItemsMap((prev) => ({
                                            regular: (prev.regular || activeDraftItems).map(replaceWithExisting),
                                            ...(prev.small ? { small: prev.small.map(replaceWithExisting) } : {}),
                                            ...(prev.large ? { large: prev.large.map(replaceWithExisting) } : {}),
                                          }));
                                          showToast(
                                            lang === 'lo'
                                              ? `ເຊື່ອມກັບສາງ "${existing.nameLo}" ທີ່ມີຢູ່ແລ້ວ (${Math.max(1, linkedCount)} ເມນູ)`
                                              : `Linked to existing stock "${existing.name}" (${Math.max(1, linkedCount)} recipe(s))`,
                                            'success',
                                          );
                                          return;
                                        }

                                        const parts = rawItem.ingredientName.split('·').map((s) => s.trim());
                                        const nameLo = parts[0] || rawItem.ingredientName;
                                        const nameEn = parts[1] || parts[0] || rawItem.ingredientName;
                                        const newId = makeId('ing');
                                        const newIng = {
                                          id: newId,
                                          sku: `ING-${newId.slice(-5).toUpperCase()}`,
                                          name: nameEn,
                                          nameLo,
                                          category: selectedProduct?.station === 'bar' ? 'Beverage' : 'Kitchen',
                                          baseUnit: rawItem.baseUnit,
                                          purchaseUnit:
                                            rawItem.baseUnit === 'ml'
                                              ? ('L' as const)
                                              : rawItem.baseUnit === 'g'
                                                ? ('kg' as const)
                                                : ('piece' as const),
                                          conversionFactor: rawItem.baseUnit === 'piece' ? 1 : 1000,
                                          minStock: rawItem.baseUnit === 'piece' ? 20 : 500,
                                          wacCostPerBaseUnit: rawItem.estimatedUnitCost || 0,
                                          branchStocks: { [stockBranchId]: 0 },
                                          batches: [],
                                          kitchenStatus: 'out' as const,
                                        };
                                        await saveIngredient(newIng, { sourceCustomId: rawItem.ingredientId });
                                        const replaceItem = (it: RecipeItem) =>
                                          it.ingredientId === rawItem.ingredientId
                                            ? {
                                                ...it,
                                                ingredientId: newId,
                                                ingredientName: nameEn,
                                                isCustom: false,
                                                estimatedUnitCost: undefined,
                                              }
                                            : it;
                                        const nextRegular = (sizeItemsMap.regular || activeDraftItems).map(replaceItem);
                                        const nextSmall = sizeItemsMap.small?.map(replaceItem);
                                        const nextLarge = sizeItemsMap.large?.map(replaceItem);
                                        setSizeItemsMap({
                                          regular: nextRegular,
                                          ...(nextSmall ? { small: nextSmall } : {}),
                                          ...(nextLarge ? { large: nextLarge } : {}),
                                        });
                                        if (currentRecipe) {
                                          await saveRecipe(
                                            {
                                              id: currentRecipe.id,
                                              productId: currentRecipe.productId,
                                              items: nextRegular,
                                              sizeVariants:
                                                nextSmall || nextLarge
                                                  ? {
                                                      ...(nextSmall ? { small: nextSmall } : {}),
                                                      ...(nextLarge ? { large: nextLarge } : {}),
                                                    }
                                                  : undefined,
                                              totalCost:
                                                Math.round(
                                                  nextRegular.reduce((s, d) => s + d.qtyBase * getItemUnitCost(d), 0) *
                                                    100,
                                                ) / 100,
                                              note,
                                            },
                                            { silent: true },
                                          );
                                        }
                                      }}
                                      className="px-1.5 py-0.5 rounded bg-[#14532D] text-white text-[10px] font-bold hover:bg-[#166534] cursor-pointer whitespace-nowrap"
                                    >
                                      {lang === 'lo' ? '+ ເພີ່ມເຂົ້າສາງລວມ' : '+ Add Shared Stock'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!isCustomSizeVariant && (
                <div className="text-[11px] text-amber-800 font-medium">
                  {lang === 'lo'
                    ? `ຂະໜາດ ${sizeMeta.lo} ກຳລັງຄິດໄລ່ຕາມອັດຕາສ່ວນມາດຕະຖານ (×${sizeMeta.defaultMultiplier}). ທ່ານສາມາດແກ້ໄຂປະລິມານແລ້ວກົດບັນທຶກເພື່ອກຳນົດສູດສະເພາະຂະໜາດນີ້ໄດ້.`
                    : `${sizeMeta.en} is currently auto-scaled (×${sizeMeta.defaultMultiplier}) from 16oz. Edit quantities and save to store custom amounts.`}
                </div>
              )}
            </div>

            {/* Costing Summary */}
            <div className="grid grid-cols-3 gap-4">
              <div className="surface-soft border border-[#E5DFD3] rounded-xl p-3.5">
                <div className="text-xs text-[#526056]">
                  {lang === 'lo'
                    ? `ຕົ້ນທຶນ (${sizeMeta.ozLabel} · ×${batchCount})`
                    : `Recipe Cost (${sizeMeta.ozLabel} · ×${batchCount})`}
                </div>
                <div className="mt-1 text-lg font-bold font-mono-num text-[#1A241E]">
                  {formatMoney(computedTotalCost * batchCount, settings.baseCurrency)}
                </div>
                {batchCount > 1 && (
                  <div className="text-[11px] text-[#526056] font-mono-num">
                    {formatMoney(computedTotalCost, settings.baseCurrency)} / {lang === 'lo' ? 'ຈອກ' : 'cup'}
                  </div>
                )}
              </div>
              <div className="surface-mint border border-[#C7E4D0] rounded-xl p-3.5">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ກຳໄລຂັ້ນຕົ້ນ / ຈານ' : 'Gross Profit / Unit'}</div>
                <div className="mt-1 text-lg font-bold font-mono-num text-[#15803D]">
                  {formatMoney(selectedProduct.price - computedTotalCost, settings.baseCurrency)}
                </div>
              </div>
              <div className="surface-sky border border-[#C5DDF5] rounded-xl p-3.5">
                <div className="text-xs text-[#526056]">{lang === 'lo' ? 'ອັດຕາກຳໄລ' : 'Gross Margin'}</div>
                <div className="mt-1 text-lg font-bold font-mono-num text-[#14532D]">{grossMarginPct}%</div>
              </div>
            </div>

            {/* Add Ingredient Rows: 1) From Inventory 2) Custom Real-World Ingredient */}
            {canEdit && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={addIngId}
                    onChange={(e) => setAddIngId(e.target.value)}
                    className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-medium"
                  >
                    {activeIngredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {lang === 'lo' ? ing.nameLo : ing.name} ({ing.baseUnit} · {formatMoney(ing.wacCostPerBaseUnit, settings.baseCurrency)}/{ing.baseUnit})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddIngredient}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#14532D] text-[#14532D] text-xs font-semibold hover:bg-emerald-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {lang === 'lo' ? 'ເພີ່ມຈາກສາງ' : 'Add from Stock'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[#D8E5DB] bg-[#FAF7F2]/70 p-2">
                  <input
                    type="text"
                    value={customIngName}
                    onChange={(e) => setCustomIngName(e.target.value)}
                    placeholder={
                      lang === 'lo'
                        ? 'ຫຼື ພິມວັດຖຸດິບຕາມສູດຈິງ (ຍັງບໍ່ທັນມີໃນສາງ)...'
                        : 'Or enter real-world ingredient (not in stock yet)...'
                    }
                    className="flex-1 min-w-[180px] h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
                  />
                  <FormattedNumberInput
                    allowDecimal
                    value={customIngQty}
                    onValueChange={(v) => setCustomIngQty(Number(v) || 0)}
                    className="w-16 h-8 px-2 text-right rounded-lg border border-[#E5DFD3] bg-white text-xs font-mono-num"
                  />
                  <select
                    value={customIngUnit}
                    onChange={(e) => setCustomIngUnit(e.target.value as 'g' | 'ml' | 'piece')}
                    className="h-8 px-2 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold"
                  >
                    <option value="g">g</option>
                    <option value="ml">ml</option>
                    <option value="piece">piece</option>
                  </select>
                  <FormattedNumberInput
                    allowDecimal
                    value={customIngUnitCost}
                    onValueChange={(v) => setCustomIngUnitCost(Number(v) || 0)}
                    placeholder={lang === 'lo' ? 'ທຶນຄາດຄະເນ/ໜ່ວຍ' : 'Est. cost'}
                    className="w-24 h-8 px-2 text-right rounded-lg border border-[#E5DFD3] bg-white text-xs font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomIngredient}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{lang === 'lo' ? 'ເພີ່ມຕາມສູດຈິງ' : 'Add Custom'}</span>
                  </button>
                </div>
              </div>
            )}

            {/* BOM Table */}
            <div className="overflow-x-auto border border-[#E5DFD3] rounded-xl">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ວັດຖຸດິບ' : 'Ingredient'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">
                      {lang === 'lo' ? `ປະລິມານ (${sizeMeta.ozLabel})` : `Qty (${sizeMeta.ozLabel})`}
                    </th>
                    {batchCount > 1 && (
                      <th className="text-right px-4 py-2.5 font-semibold">
                        {lang === 'lo' ? `ລວມ ×${batchCount}` : `Total ×${batchCount}`}
                      </th>
                    )}
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ທຽບສາງ / ຕ້ອງຊື້' : 'Stock / To Buy'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຕົ້ນທຶນ/ໜ່ວຍ' : 'Unit Cost'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ລວມຕົ້ນທຶນ' : 'Line Cost'}</th>
                    {canEdit && <th className="w-12" />}
                  </tr>
                </thead>
                <tbody>
                  {activeDraftItems.length === 0 ? (
                    <tr>
                      <td colSpan={batchCount > 1 ? 7 : 6} className="px-4 py-6 text-center text-xs text-[#526056]">
                        {lang === 'lo' ? 'ຍັງບໍ່ໄດ້ກຳນົດວັດຖຸດິບໃນສູດນີ້.' : 'No ingredients added to this recipe yet.'}
                      </td>
                    </tr>
                  ) : (
                    activeDraftItems.map((item, idx) => {
                      const ing = resolveIngredient(item);
                      const unitCost = ing?.wacCostPerBaseUnit ?? item.estimatedUnitCost ?? 0;
                      const lineCost = item.qtyBase * batchCount * unitCost;
                      const chk = stockCheck.byId.get(item.ingredientId);
                      const sharedUsage = ing
                        ? consolidatedAlerts.usageByIngredientId.get(ing.id)
                        : consolidatedAlerts.usageByCustomKey.get(getCanonicalKeyForRecipeItem(item));
                      return (
                        <tr
                          key={item.ingredientId}
                          className={`border-b border-[#E5DFD3] last:border-0 ${chk?.isShort ? 'bg-red-50/40' : ''}`}
                        >
                          <td className="px-4 py-2.5 font-medium text-[#1A241E]">
                            <div>{ing ? (lang === 'lo' ? ing.nameLo : ing.name) : item.ingredientName}</div>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5">
                              {!ing && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                                  {lang === 'lo' ? 'ສູດຈິງ · ຍັງບໍ່ມີໃນສາງ' : 'Custom · Not in Stock'}
                                </span>
                              )}
                              {sharedUsage && sharedUsage.menuCount > 1 && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-[#14532D] border border-emerald-200 text-[10px] font-semibold">
                                  {lang === 'lo'
                                    ? `ໃຊ້ຮ່ວມ ${sharedUsage.menuCount} ເມນູ · ລວມ ${sharedUsage.totalPerRoundQtyBase.toLocaleString()} ${item.baseUnit}`
                                    : `Shared ${sharedUsage.menuCount} menus · ${sharedUsage.totalPerRoundQtyBase.toLocaleString()} ${item.baseUnit} total`}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <FormattedNumberInput
                                allowDecimal
                                disabled={!canEdit}
                                value={item.qtyBase}
                                onValueChange={(v) => {
                                  const next = activeDraftItems.map((d, i) =>
                                    i === idx ? { ...d, qtyBase: Number(v) || 0 } : d,
                                  );
                                  setActiveDraftItems(next);
                                }}
                                className="w-20 h-8 px-2 text-right rounded border border-[#E5DFD3] font-mono-num text-xs bg-white"
                              />
                              <span className="text-xs text-[#526056] font-mono-num w-10 text-left">{item.baseUnit}</span>
                            </div>
                          </td>
                          {batchCount > 1 && (
                            <td className="px-4 py-2.5 text-right font-mono-num text-xs font-bold text-[#14532D]">
                              {Math.round(item.qtyBase * batchCount * 100) / 100} {item.baseUnit}
                            </td>
                          )}
                          <td className="px-4 py-2.5 text-right font-mono-num text-xs">
                            {chk?.status === 'not_in_stock' ? (
                              <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                                {lang === 'lo'
                                  ? `ຕ້ອງຊື້ ${chk.toBuyQty} ${item.baseUnit}`
                                  : `Buy ${chk.toBuyQty} ${item.baseUnit}`}
                              </span>
                            ) : (
                              <>
                                <span className={chk?.isShort ? 'font-bold text-red-700' : 'text-[#15803D] font-semibold'}>
                                  {(chk?.available ?? 0).toLocaleString()} {item.baseUnit}
                                </span>
                                {chk?.isShort && (
                                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-red-100 text-red-700 text-[10px] font-bold">
                                    {lang === 'lo' ? `ຊື້ຕື່ມ +${chk.toBuyQty}` : `Buy +${chk.toBuyQty}`}
                                  </span>
                                )}
                              </>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-num text-xs text-[#526056]">
                            {!ing && canEdit ? (
                              <FormattedNumberInput
                                allowDecimal
                                value={item.estimatedUnitCost ?? 0}
                                onValueChange={(v) => {
                                  const next = activeDraftItems.map((d, i) =>
                                    i === idx ? { ...d, estimatedUnitCost: Math.max(0, Number(v) || 0) } : d,
                                  );
                                  setActiveDraftItems(next);
                                }}
                                className="w-20 h-8 px-2 text-right rounded border border-[#E5DFD3] font-mono-num text-xs bg-white"
                              />
                            ) : (
                              formatMoney(unitCost, settings.baseCurrency)
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-num font-semibold text-[#1A241E]">
                            {formatMoney(lineCost, settings.baseCurrency)}
                          </td>
                          {canEdit && (
                            <td className="px-2 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setActiveDraftItems(activeDraftItems.filter((_, i) => i !== idx))}
                                className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                disabled={!canEdit}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={lang === 'lo' ? 'ໝາຍເຫດການປຸງແຕ່ງ / ສູດ...' : 'Preparation note...'}
                className="flex-1 min-w-[220px] h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
              {canEdit && (
                <button
                  type="button"
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl btn-primary-grad text-white text-xs font-semibold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {lang === 'lo' ? 'ບັນທຶກສູດ & ອັບເດດຕົ້ນທຶນ' : 'Save Recipe & Sync Cost'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="surface-card border border-[#E5DFD3] rounded-xl p-10 text-center text-sm text-[#526056]">
            <Calculator className="w-8 h-8 mx-auto mb-2 opacity-50" />
            {lang === 'lo' ? 'ກະລຸນາເລືອກເມນູ' : 'Select a product'}
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
