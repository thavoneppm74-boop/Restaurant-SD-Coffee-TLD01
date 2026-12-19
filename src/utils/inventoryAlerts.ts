import type { Branch, Ingredient, Order, Product, Recipe, RecipeItem } from '../types/cafe';
import { STANDARD_SPECS } from './autoRecipe';

export interface MenuUsageEntry {
  productId: string;
  productName: string;
  productNameLo: string;
  qtyBase: number;
  baseUnit: RecipeItem['baseUnit'];
}

export interface RecipeUsageSummary {
  menuCount: number;
  totalPerRoundQtyBase: number;
  baseUnit: RecipeItem['baseUnit'];
  usedInMenus: MenuUsageEntry[];
}

export interface ConsolidatedToBuyItem {
  canonicalKey: string;
  ingredient: Ingredient;
  mergedIngredientIds: string[];
  onHand: number;
  threshold: number;
  isOut: boolean;
  isBelowMin: boolean;
  shortfallBase: number;
  avgDailyUsedBase: number;
  dailyTargetBase: number;
  toBuyBase: number;
  recommendedOrderQtyPurchase: number;
  menuCount: number;
  totalPerRoundQtyBase: number;
  usedInMenus: MenuUsageEntry[];
}

export interface UnlinkedSharedIngredientItem {
  canonicalKey: string;
  sampleItem: RecipeItem;
  displayNameLo: string;
  displayNameEn: string;
  baseUnit: RecipeItem['baseUnit'];
  defaultMinStock: number;
  avgDailyUsedBase: number;
  dailyTargetBase: number;
  toBuyBase: number;
  menuCount: number;
  totalPerRoundQtyBase: number;
  usedInMenus: MenuUsageEntry[];
}

export interface DuplicateIngredientGroup {
  canonicalKey: string;
  primary: Ingredient;
  duplicates: Ingredient[];
}

export function normalizeIngredientText(text?: string | null): string {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function extractIngredientNameVariants(text?: string | null): string[] {
  const full = normalizeIngredientText(text);
  if (!full) return [];
  const parts = full
    .split(/[·/|]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2);
  return Array.from(new Set([full, ...parts]));
}

export function formatBaseUnitLabel(baseUnit: RecipeItem['baseUnit'], lang: 'lo' | 'en', nameHint?: string): string {
  if (baseUnit === 'piece') {
    if (lang === 'lo') {
      const hint = normalizeIngredientText(nameHint);
      if (hint.includes('egg') || hint.includes('ໄຂ່')) return 'ໜ່ວຍ';
      if (hint.includes('cup') || hint.includes('ຈອກ')) return 'ຈອກ';
      return 'ອັນ';
    }
    return 'pcs';
  }
  return baseUnit;
}

const SPEC_VALUES = Object.values(STANDARD_SPECS);

export function findSpecForRecipeItem(item: { ingredientId?: string; ingredientName?: string }) {
  const id = String(item.ingredientId || '');
  if (id.startsWith('custom_')) {
    const key = id.slice('custom_'.length);
    const byKey = SPEC_VALUES.find((s) => s.key === key);
    if (byKey) return byKey;
  }
  const variants = extractIngredientNameVariants(item.ingredientName);
  if (variants.length === 0) return undefined;
  return SPEC_VALUES.find((s) => {
    const sEn = normalizeIngredientText(s.nameEn);
    const sLo = normalizeIngredientText(s.nameLo);
    return variants.includes(sEn) || variants.includes(sLo);
  });
}

export function getCanonicalKeyForIngredient(ing: Ingredient): string {
  const nameEn = normalizeIngredientText(ing.name);
  const nameLo = normalizeIngredientText(ing.nameLo);
  // Check exact spec name match first
  const exactSpec = SPEC_VALUES.find(
    (s) =>
      normalizeIngredientText(s.nameEn) === nameEn ||
      normalizeIngredientText(s.nameLo) === nameLo ||
      normalizeIngredientText(s.nameLo) === nameEn ||
      normalizeIngredientText(s.nameEn) === nameLo,
  );
  if (exactSpec) return `spec:${exactSpec.key}:${ing.baseUnit}`;
  return `name:${nameLo || nameEn || ing.id}:${ing.baseUnit}`;
}

export function getCanonicalKeyForRecipeItem(item: RecipeItem): string {
  const spec = findSpecForRecipeItem(item);
  if (spec) return `spec:${spec.key}:${item.baseUnit}`;
  const parts = extractIngredientNameVariants(item.ingredientName);
  const primary = parts[1] || parts[0] || normalizeIngredientText(item.ingredientId);
  return `name:${primary}:${item.baseUnit}`;
}

export function findMatchingActiveIngredient(
  target: { ingredientId?: string; ingredientName?: string; baseUnit?: RecipeItem['baseUnit'] },
  ingredients: Ingredient[],
): Ingredient | undefined {
  const active = ingredients.filter((i) => !i.isArchived);
  if (target.ingredientId) {
    const byId = active.find((i) => i.id === target.ingredientId);
    if (byId) return byId;
  }

  const targetVariants = extractIngredientNameVariants(target.ingredientName);
  if (targetVariants.length > 0) {
    const exactNameMatch = active.find((ing) => {
      const ingNames = [
        normalizeIngredientText(ing.name),
        normalizeIngredientText(ing.nameLo),
        normalizeIngredientText(ing.sku),
      ].filter(Boolean);
      return targetVariants.some((tv) => ingNames.includes(tv));
    });
    if (exactNameMatch) return exactNameMatch;
  }

  const spec = findSpecForRecipeItem(target);
  if (spec) {
    const patternMatches = active.filter((ing) => {
      const hay = `${ing.name} ${ing.nameLo} ${ing.category}`.toLowerCase();
      return spec.patterns.some((p) => hay.includes(p));
    });
    if (patternMatches.length > 0) {
      if (target.baseUnit) {
        const unitMatched = patternMatches.find((i) => i.baseUnit === target.baseUnit);
        if (unitMatched) return unitMatched;
      }
      return patternMatches[0];
    }
  }

  return undefined;
}

export function doesRecipeItemMatchIngredient(
  item: RecipeItem,
  ing: Ingredient,
  sourceCustomId?: string,
): boolean {
  if (item.ingredientId === ing.id) return false; // already linked
  if (sourceCustomId && item.ingredientId === sourceCustomId) return true;

  const ingVariants = new Set(
    [
      ...extractIngredientNameVariants(ing.name),
      ...extractIngredientNameVariants(ing.nameLo),
      normalizeIngredientText(ing.sku),
    ].filter(Boolean),
  );
  const itemVariants = extractIngredientNameVariants(item.ingredientName);
  if (itemVariants.some((v) => ingVariants.has(v))) return true;

  if (item.ingredientId.startsWith('custom_')) {
    const spec = findSpecForRecipeItem(item);
    if (spec) {
      const hay = `${ing.name} ${ing.nameLo} ${ing.category}`.toLowerCase();
      if (spec.patterns.some((p) => hay.includes(p))) {
        return true;
      }
    }
  }
  return false;
}

export function mergeRecipeItemsWithSharedIngredient(
  items: RecipeItem[],
  ing: Ingredient,
  sourceCustomId?: string,
): { nextItems: RecipeItem[]; changed: boolean } {
  let changed = false;
  const mapped = items.map((item) => {
    if (!doesRecipeItemMatchIngredient(item, ing, sourceCustomId)) return item;
    changed = true;
    return {
      ...item,
      ingredientId: ing.id,
      ingredientName: ing.name || ing.nameLo,
      isCustom: false,
      estimatedUnitCost: undefined,
    };
  });
  if (!changed) return { nextItems: items, changed: false };

  const deduped: RecipeItem[] = [];
  for (const row of mapped) {
    const existing = deduped.find((d) => d.ingredientId === row.ingredientId);
    if (existing) {
      existing.qtyBase = Math.round((existing.qtyBase + row.qtyBase) * 100) / 100;
    } else {
      deduped.push({ ...row });
    }
  }
  return { nextItems: deduped, changed: true };
}

export function getBranchStockAndThreshold(
  ing: Ingredient,
  selectedBranchId: string,
  branchCount: number,
): {
  onHand: number;
  threshold: number;
  isOut: boolean;
  isBelowMin: boolean;
  needsBuy: boolean;
  shortfallBase: number;
  recommendedOrderQtyPurchase: number;
} {
  const onHand =
    selectedBranchId === 'all'
      ? Object.values(ing.branchStocks || {}).reduce((a, b) => a + (Number(b) || 0), 0)
      : Number(ing.branchStocks?.[selectedBranchId] || 0);
  const safeBranches = Math.max(1, branchCount);
  const threshold =
    selectedBranchId === 'all' ? Math.max(0, Number(ing.minStock) || 0) * safeBranches : Math.max(0, Number(ing.minStock) || 0);
  const kStatus = ing.kitchenStatus || 'ok';
  const isOut = onHand <= 0 || kStatus === 'out';
  const isBelowMin = (threshold > 0 && onHand <= threshold) || kStatus === 'low';
  const needsBuy = isOut || isBelowMin;
  const shortfallBase = Math.max(0, Math.round((threshold - onHand) * 100) / 100);
  const conv = Math.max(1, Number(ing.conversionFactor) || 1);
  const targetRestockBase = Math.max(shortfallBase, threshold > 0 ? threshold : conv);
  const recommendedOrderQtyPurchase = needsBuy ? Math.max(1, Math.ceil(targetRestockBase / conv)) : 0;

  return {
    onHand,
    threshold,
    isOut,
    isBelowMin,
    needsBuy,
    shortfallBase,
    recommendedOrderQtyPurchase,
  };
}

function estimateDailyUsageFromOrders(params: {
  orders?: Order[];
  recipes: Recipe[];
  ingredients: Ingredient[];
  selectedBranchId: string;
}): { byIngredientId: Map<string, number>; byCanonicalKey: Map<string, number> } {
  const byIngredientId = new Map<string, number>();
  const byCanonicalKey = new Map<string, number>();
  const { orders, recipes, ingredients, selectedBranchId } = params;
  if (!orders || orders.length === 0) return { byIngredientId, byCanonicalKey };

  const cutoffMs = Date.now() - 7 * 86400000;
  const recentOrders = orders.filter(
    (o) =>
      o.status !== 'cancelled' &&
      (selectedBranchId === 'all' || o.branchId === selectedBranchId) &&
      (o.createdAtMs || 0) >= cutoffMs,
  );
  if (recentOrders.length === 0) return { byIngredientId, byCanonicalKey };

  const activeDays = new Set<string>();
  const totalsByIng = new Map<string, number>();
  const totalsByKey = new Map<string, number>();
  const recipeByProd = new Map(recipes.map((r) => [r.productId, r]));

  for (const ord of recentOrders) {
    const day = new Date(ord.createdAtMs || Date.now()).toISOString().slice(0, 10);
    activeDays.add(day);
    for (const item of ord.items || []) {
      if (item.voided) continue;
      const rec = recipeByProd.get(item.productId);
      if (!rec) continue;
      const modText = (item.modifiers || []).map((m) => m.optionName.toLowerCase()).join(' ');
      let mult = 1;
      let rItems = rec.items || [];
      if (/22\s*oz|\(l\)|\blarge\b|ໃຫຍ່/.test(modText)) {
        if (rec.sizeVariants?.large?.length) rItems = rec.sizeVariants.large;
        else mult = 1.35;
      } else if (/12\s*oz|\(s\)|\bsmall\b|ຮ້ອນ|ນ້ອຍ/.test(modText)) {
        if (rec.sizeVariants?.small?.length) rItems = rec.sizeVariants.small;
        else mult = 0.85;
      }
      for (const rItem of rItems) {
        const used = rItem.qtyBase * mult * item.qty;
        if (used <= 0) continue;
        const matched = findMatchingActiveIngredient(rItem, ingredients);
        if (matched) {
          totalsByIng.set(matched.id, (totalsByIng.get(matched.id) || 0) + used);
          const ck = getCanonicalKeyForIngredient(matched);
          totalsByKey.set(ck, (totalsByKey.get(ck) || 0) + used);
        } else {
          const ck = getCanonicalKeyForRecipeItem(rItem);
          totalsByKey.set(ck, (totalsByKey.get(ck) || 0) + used);
        }
      }
    }
  }

  const dayDivisor = Math.max(1, activeDays.size);
  for (const [id, total] of totalsByIng.entries()) {
    byIngredientId.set(id, Math.round((total / dayDivisor) * 100) / 100);
  }
  for (const [ck, total] of totalsByKey.entries()) {
    byCanonicalKey.set(ck, Math.round((total / dayDivisor) * 100) / 100);
  }
  return { byIngredientId, byCanonicalKey };
}

export function findDuplicateIngredientGroups(ingredients: Ingredient[]): DuplicateIngredientGroup[] {
  const active = ingredients.filter((i) => !i.isArchived);
  const groups = new Map<string, Ingredient[]>();
  for (const ing of active) {
    const ck = getCanonicalKeyForIngredient(ing);
    const list = groups.get(ck) || [];
    list.push(ing);
    groups.set(ck, list);
  }
  const result: DuplicateIngredientGroup[] = [];
  for (const [canonicalKey, list] of groups.entries()) {
    if (list.length <= 1) continue;
    // Pick the one with highest stock or earliest seeded ID as primary
    const sorted = [...list].sort((a, b) => {
      const sa = Object.values(a.branchStocks || {}).reduce((s, n) => s + (Number(n) || 0), 0);
      const sb = Object.values(b.branchStocks || {}).reduce((s, n) => s + (Number(n) || 0), 0);
      if (sb !== sa) return sb - sa;
      return a.id.localeCompare(b.id);
    });
    result.push({
      canonicalKey,
      primary: sorted[0],
      duplicates: sorted.slice(1),
    });
  }
  return result;
}

export function computeConsolidatedToBuyAlerts(params: {
  ingredients: Ingredient[];
  recipes: Recipe[];
  products: Product[];
  selectedBranchId: string;
  branches: Branch[];
  orders?: Order[];
  prepRoundsMultiplier?: number;
}): {
  usageByIngredientId: Map<string, RecipeUsageSummary>;
  usageByCustomKey: Map<string, UnlinkedSharedIngredientItem>;
  toBuyIngredients: ConsolidatedToBuyItem[];
  unlinkedRecipeIngredients: UnlinkedSharedIngredientItem[];
  duplicateGroups: DuplicateIngredientGroup[];
  outCount: number;
  lowCount: number;
  totalAlertCount: number;
} {
  const { ingredients, recipes, products, selectedBranchId, branches, orders, prepRoundsMultiplier = 1 } = params;
  const activeIngredients = ingredients.filter((i) => !i.isArchived);
  const activeProductsById = new Map(products.filter((p) => !p.isArchived).map((p) => [p.id, p]));
  const branchCount = Math.max(1, branches.filter((b) => b.isActive !== false).length || branches.length);

  const dailySales = estimateDailyUsageFromOrders({
    orders,
    recipes,
    ingredients: activeIngredients,
    selectedBranchId,
  });

  // First compute duplicate groups so duplicate Ingredient docs merge cleanly into one canonical row!
  const duplicateGroups = findDuplicateIngredientGroups(activeIngredients);
  const canonicalPrimaryById = new Map<string, Ingredient>();
  const mergedIdsByPrimaryId = new Map<string, string[]>();

  for (const ing of activeIngredients) {
    canonicalPrimaryById.set(ing.id, ing);
    mergedIdsByPrimaryId.set(ing.id, [ing.id]);
  }
  for (const grp of duplicateGroups) {
    mergedIdsByPrimaryId.set(
      grp.primary.id,
      [grp.primary.id, ...grp.duplicates.map((d) => d.id)],
    );
    for (const dup of grp.duplicates) {
      canonicalPrimaryById.set(dup.id, grp.primary);
    }
  }

  const usageByIngredientId = new Map<string, RecipeUsageSummary>();
  const customMap = new Map<string, UnlinkedSharedIngredientItem>();

  for (const rec of recipes) {
    const prod = activeProductsById.get(rec.productId);
    if (!prod) continue;
    const baseItems = rec.items?.length ? rec.items : rec.sizeVariants?.regular || [];
    const seenInRecipe = new Set<string>();

    for (const item of baseItems) {
      const rawMatched = findMatchingActiveIngredient(item, activeIngredients);
      const matchedIng = rawMatched ? canonicalPrimaryById.get(rawMatched.id) || rawMatched : undefined;
      if (matchedIng) {
        if (seenInRecipe.has(matchedIng.id)) continue;
        seenInRecipe.add(matchedIng.id);

        const prev = usageByIngredientId.get(matchedIng.id) || {
          menuCount: 0,
          totalPerRoundQtyBase: 0,
          baseUnit: matchedIng.baseUnit,
          usedInMenus: [],
        };
        prev.usedInMenus.push({
          productId: prod.id,
          productName: prod.name,
          productNameLo: prod.nameLo || prod.name,
          qtyBase: item.qtyBase,
          baseUnit: item.baseUnit,
        });
        prev.menuCount = prev.usedInMenus.length;
        prev.totalPerRoundQtyBase = Math.round((prev.totalPerRoundQtyBase + item.qtyBase) * 100) / 100;
        usageByIngredientId.set(matchedIng.id, prev);
      } else {
        const canonicalKey = getCanonicalKeyForRecipeItem(item);
        if (seenInRecipe.has(canonicalKey)) continue;
        seenInRecipe.add(canonicalKey);

        const spec = findSpecForRecipeItem(item);
        const parts = item.ingredientName.split('·').map((s) => s.trim());
        const displayNameLo = spec?.nameLo || parts[0] || item.ingredientName;
        const displayNameEn = spec?.nameEn || parts[1] || parts[0] || item.ingredientName;
        const defaultMinStock =
          item.baseUnit === 'piece'
            ? 20 * (selectedBranchId === 'all' ? branchCount : 1)
            : 500 * (selectedBranchId === 'all' ? branchCount : 1);

        const prev = customMap.get(canonicalKey) || {
          canonicalKey,
          sampleItem: item,
          displayNameLo,
          displayNameEn,
          baseUnit: item.baseUnit,
          defaultMinStock,
          avgDailyUsedBase: dailySales.byCanonicalKey.get(canonicalKey) || 0,
          dailyTargetBase: 0,
          toBuyBase: 0,
          menuCount: 0,
          totalPerRoundQtyBase: 0,
          usedInMenus: [],
        };
        prev.usedInMenus.push({
          productId: prod.id,
          productName: prod.name,
          productNameLo: prod.nameLo || prod.name,
          qtyBase: item.qtyBase,
          baseUnit: item.baseUnit,
        });
        prev.menuCount = prev.usedInMenus.length;
        prev.totalPerRoundQtyBase = Math.round((prev.totalPerRoundQtyBase + item.qtyBase) * 100) / 100;
        const roundTarget = prev.totalPerRoundQtyBase * Math.max(1, prepRoundsMultiplier);
        prev.dailyTargetBase = Math.max(prev.avgDailyUsedBase, prev.defaultMinStock, roundTarget);
        prev.toBuyBase = Math.ceil(prev.dailyTargetBase);
        customMap.set(canonicalKey, prev);
      }
    }
  }

  // Also ensure lookup via duplicate IDs resolves cleanly to primary usage summary
  for (const grp of duplicateGroups) {
    const primaryUsage = usageByIngredientId.get(grp.primary.id);
    if (primaryUsage) {
      for (const dup of grp.duplicates) {
        usageByIngredientId.set(dup.id, primaryUsage);
      }
    }
  }

  // Build deduplicated primary-only list of stock ingredients
  const processedPrimaryIds = new Set<string>();
  const toBuyIngredients: ConsolidatedToBuyItem[] = [];

  for (const ing of activeIngredients) {
    const primary = canonicalPrimaryById.get(ing.id) || ing;
    if (processedPrimaryIds.has(primary.id)) continue;
    processedPrimaryIds.add(primary.id);

    const groupIds = mergedIdsByPrimaryId.get(primary.id) || [primary.id];
    const groupDocs = activeIngredients.filter((x) => groupIds.includes(x.id));

    let combinedOnHand = 0;
    let maxThreshold = 0;
    let hasOutFlag = false;
    let hasLowFlag = false;
    let sumAvgDaily = 0;

    for (const gDoc of groupDocs) {
      const s = getBranchStockAndThreshold(gDoc, selectedBranchId, branchCount);
      combinedOnHand += s.onHand;
      maxThreshold = Math.max(maxThreshold, s.threshold);
      if (gDoc.kitchenStatus === 'out') hasOutFlag = true;
      if (gDoc.kitchenStatus === 'low') hasLowFlag = true;
      sumAvgDaily += dailySales.byIngredientId.get(gDoc.id) || 0;
    }

    const isOut = combinedOnHand <= 0 || hasOutFlag;
    const isBelowMin = (maxThreshold > 0 && combinedOnHand <= maxThreshold) || hasLowFlag;
    const needsBuy = isOut || isBelowMin;
    if (!needsBuy) continue;

    const usage = usageByIngredientId.get(primary.id);
    const roundDemand = (usage?.totalPerRoundQtyBase || 0) * Math.max(1, prepRoundsMultiplier);
    const shortfallBase = Math.max(0, Math.round((maxThreshold - combinedOnHand) * 100) / 100);
    const dailyTargetBase = Math.max(sumAvgDaily, maxThreshold, roundDemand);
    const toBuyBase = Math.max(
      1,
      Math.ceil(Math.max(shortfallBase, dailyTargetBase - combinedOnHand, maxThreshold > 0 ? maxThreshold - combinedOnHand : 0)),
    );
    const conv = Math.max(1, Number(primary.conversionFactor) || 1);
    const recommendedOrderQtyPurchase = Math.max(1, Math.ceil(toBuyBase / conv));

    toBuyIngredients.push({
      canonicalKey: getCanonicalKeyForIngredient(primary),
      ingredient: primary,
      mergedIngredientIds: groupIds,
      onHand: combinedOnHand,
      threshold: maxThreshold,
      isOut,
      isBelowMin,
      shortfallBase,
      avgDailyUsedBase: sumAvgDaily,
      dailyTargetBase,
      toBuyBase,
      recommendedOrderQtyPurchase,
      menuCount: usage?.menuCount || 0,
      totalPerRoundQtyBase: usage?.totalPerRoundQtyBase || 0,
      usedInMenus: usage?.usedInMenus || [],
    });
  }

  toBuyIngredients.sort((a, b) => {
    if (a.isOut !== b.isOut) return a.isOut ? -1 : 1;
    if (b.menuCount !== a.menuCount) return b.menuCount - a.menuCount;
    return (a.ingredient.nameLo || a.ingredient.name).localeCompare(b.ingredient.nameLo || b.ingredient.name);
  });

  const unlinkedRecipeIngredients = Array.from(customMap.values()).sort((a, b) => b.menuCount - a.menuCount);
  const outCount = toBuyIngredients.filter((i) => i.isOut).length;
  const lowCount = toBuyIngredients.filter((i) => !i.isOut && i.isBelowMin).length;

  return {
    usageByIngredientId,
    usageByCustomKey: customMap,
    toBuyIngredients,
    unlinkedRecipeIngredients,
    duplicateGroups,
    outCount,
    lowCount,
    totalAlertCount: toBuyIngredients.length + unlinkedRecipeIngredients.length,
  };
}
