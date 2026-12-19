import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  Bell,
  BookOpenCheck,
  Boxes,
  ChefHat,
  Clock,
  Columns3,
  Globe,
  LayoutDashboard,
  LogOut,
  Monitor,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Utensils,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { NAV_ITEMS, ROLE_LABELS } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { CurrencyCode, ModuleKey } from '../types/cafe';
import { convertCurrency, formatMoney, toLocalYMD } from '../utils/cafeMath';
import { computeConsolidatedToBuyAlerts } from '../utils/inventoryAlerts';
import { BrandLogo } from './BrandLogo';
import { SoundControlButton } from './SoundControlButton';

const MODULE_ICON_MAP: Record<ModuleKey, React.ComponentType<{ className?: string }>> = {
  pos: ShoppingBag,
  kds: ChefHat,
  online_orders: Globe,
  tables: Utensils,
  dashboard: LayoutDashboard,
  finance: Wallet,
  members: Award,
  menu: UtensilsCrossed,
  recipes: BookOpenCheck,
  inventory: Boxes,
  purchasing: Truck,
  employees: Users,
  reports: BarChart3,
  settings: Settings,
};

type TileStyle = {
  card: string;
  iconBox: string;
  subText: string;
  badge: string;
};

const MODULE_TILE_STYLES: Record<ModuleKey, TileStyle> = {
  pos: {
    card: 'bg-[#15803D] hover:bg-[#166534] text-white border-[#14532D]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-emerald-100',
    badge: 'bg-white text-[#14532D]',
  },
  kds: {
    card: 'bg-[#DC2626] hover:bg-[#B91C1C] text-white border-[#991B1B]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-red-100',
    badge: 'bg-amber-300 text-[#1A241E]',
  },
  online_orders: {
    card: 'bg-[#0284C7] hover:bg-[#0369A1] text-white border-[#075985]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-sky-100',
    badge: 'bg-amber-300 text-[#1A241E]',
  },
  tables: {
    card: 'bg-[#4338CA] hover:bg-[#3730A3] text-white border-[#312E81]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-indigo-100',
    badge: 'bg-amber-300 text-[#1A241E]',
  },
  dashboard: {
    card: 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border-[#1E3A8A]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-blue-100',
    badge: 'bg-white text-[#1D4ED8]',
  },
  finance: {
    card: 'bg-[#0F766E] hover:bg-[#115E59] text-white border-[#134E4A]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-teal-100',
    badge: 'bg-white text-[#0F766E]',
  },
  members: {
    card: 'bg-[#D97706] hover:bg-[#B45309] text-white border-[#92400E]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-amber-100',
    badge: 'bg-white text-[#92400E]',
  },
  menu: {
    card: 'bg-[#E11D48] hover:bg-[#BE123C] text-white border-[#9F1239]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-rose-100',
    badge: 'bg-white text-[#BE123C]',
  },
  recipes: {
    card: 'bg-[#92400E] hover:bg-[#78350F] text-white border-[#451A03]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-amber-100',
    badge: 'bg-white text-[#78350F]',
  },
  inventory: {
    card: 'bg-[#7C3AED] hover:bg-[#6D28D9] text-white border-[#5B21B6]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-violet-100',
    badge: 'bg-amber-300 text-[#1A241E]',
  },
  purchasing: {
    card: 'bg-[#4D7C0F] hover:bg-[#3F6212] text-white border-[#365314]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-lime-100',
    badge: 'bg-white text-[#3F6212]',
  },
  employees: {
    card: 'bg-[#C026D3] hover:bg-[#A21CAF] text-white border-[#86198F]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-fuchsia-100',
    badge: 'bg-white text-[#A21CAF]',
  },
  reports: {
    card: 'bg-[#0891B2] hover:bg-[#0E7490] text-white border-[#155E75]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-cyan-100',
    badge: 'bg-white text-[#0E7490]',
  },
  settings: {
    card: 'bg-[#475569] hover:bg-[#334155] text-white border-[#1E293B]/30',
    iconBox: 'bg-white/20 text-white',
    subText: 'text-slate-100',
    badge: 'bg-white text-[#334155]',
  },
};

export function LauncherScreen() {
  const {
    lang,
    setLang,
    displayCurrency,
    setDisplayCurrency,
    selectedBranchId,
    setSelectedBranchId,
    accessibleBranches,
    isSingleBranchRestricted,
    firebaseUser,
    userProfile,
    can,
    logout,
    settings,
    orders,
    payments,
    onlineOrders,
    kitchenTickets,
    tableReservations,
    tables,
    ingredients,
    recipes,
    products,
    closeLauncher,
    lastActiveModule,
    idleTimeoutSec,
    setIdleTimeoutSec,
    unsavedModules,
    clearUnsavedWork,
    openScreenModal,
    openThreeSplitScreens,
    setAppSurface,
    openInventoryToBuy,
    detachedScreen,
    detachedScreens,
  } = useCafe();

  const [nowClock, setNowClock] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNowClock(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const menuGridRef = useRef<HTMLDivElement | null>(null);
  const [topDarkBlockHeight, setTopDarkBlockHeight] = useState<number | null>(null);

  const visibleModules = useMemo(
    () => NAV_ITEMS.filter((item) => can(item.key, 'view')),
    [can],
  );

  const inBranch = (branchId: string) => selectedBranchId === 'all' || branchId === selectedBranchId;
  const todayYmd = toLocalYMD();

  const todaySummary = useMemo(() => {
    let billCount = 0;
    let itemCount = 0;
    let salesBase = 0;
    let creditBillCount = 0;
    let creditTotalBase = 0;

    for (const o of orders) {
      if (!inBranch(o.branchId) || o.status === 'cancelled') continue;
      if (o.paymentStatus === 'credit' || (o.status === 'completed' && Number(o.dueAmount || 0) > 0.01)) {
        creditBillCount += 1;
        creditTotalBase += convertCurrency(o.dueAmount, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      }
      if (toLocalYMD(o.createdAtMs) === todayYmd) {
        billCount += 1;
        for (const it of o.items || []) {
          if (!it.voided) itemCount += Number(it.qty) || 0;
        }
        salesBase += convertCurrency(o.netTotal, o.currency, settings.baseCurrency, o.exchangeRatesSnapshot);
      }
    }

    let receivedBase = 0;
    for (const p of payments) {
      if (!inBranch(p.branchId) || p.status !== 'verified') continue;
      if (toLocalYMD(p.createdAtMs) === todayYmd) {
        receivedBase += Number(p.baseAmount) || 0;
      }
    }

    return { billCount, itemCount, salesBase, receivedBase, creditBillCount, creditTotalBase };
  }, [orders, payments, selectedBranchId, settings.baseCurrency, todayYmd]);

  const activeOnlineCount = onlineOrders.filter(
    (o) =>
      inBranch(o.branchId) &&
      o.status !== 'cancelled' &&
      (o.status !== 'completed' || o.paymentStatus !== 'verified' || o.receiptIssued === false),
  ).length;
  const activeResCount = tableReservations.filter(
    (r) => inBranch(r.branchId) && (r.status === 'pending' || r.status === 'confirmed'),
  ).length;
  const activeKdsCount = kitchenTickets.filter(
    (t) => inBranch(t.branchId) && t.status !== 'ready' && t.status !== 'cancelled',
  ).length;
  const pendingResCount = tableReservations.filter((r) => inBranch(r.branchId) && r.status === 'pending').length;
  const cleaningTableCount = tables.filter((t) => inBranch(t.branchId) && t.status === 'cleaning').length;

  const stockAlerts = useMemo(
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

  const fmtDisp = (baseAmt: number) =>
    formatMoney(
      convertCurrency(baseAmt, settings.baseCurrency, displayCurrency, settings.exchangeRates),
      displayCurrency,
    );

  const getBadgeCount = (key: ModuleKey): number => {
    if (key === 'pos') return activeOnlineCount + activeResCount;
    if (key === 'kds') return activeKdsCount;
    if (key === 'tables') return pendingResCount + cleaningTableCount;
    if (key === 'online_orders') return activeOnlineCount + activeResCount;
    if (key === 'inventory') return stockAlerts.totalAlertCount;
    return 0;
  };

  const unsavedEntries = useMemo(() => {
    const entries = (Object.entries(unsavedModules) as [ModuleKey, string][])
      .filter(([mod, reason]) => Boolean(reason) && can(mod, 'view'))
      .sort(([a], [b]) => (a === lastActiveModule ? -1 : b === lastActiveModule ? 1 : 0));
    return entries;
  }, [can, lastActiveModule, unsavedModules]);

  const primaryResumeModule: ModuleKey | null = unsavedEntries[0]?.[0] || null;
  const storeTitle = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;
  const branchName =
    selectedBranchId === 'all' && !isSingleBranchRestricted
      ? lang === 'lo'
        ? 'ທຸກສາຂາ'
        : 'All Branches'
      : accessibleBranches.find((b) => b.id === selectedBranchId)?.[lang === 'lo' ? 'nameLo' : 'name'] || '';

  const staffName = userProfile?.displayName || firebaseUser?.displayName || firebaseUser?.email || '';
  const staffRole = userProfile ? ROLE_LABELS[userProfile.role][lang] : '';

  const timeFormatted = nowClock.toLocaleTimeString(lang === 'lo' ? 'lo-LA' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  useEffect(() => {
    const grid = menuGridRef.current;
    if (!grid) return;

    const measure = () => {
      if (window.innerWidth < 1024 || visibleModules.length < 5) {
        setTopDarkBlockHeight(null);
        return;
      }
      const row2FirstTile = grid.children[4] as HTMLElement | undefined;
      if (!row2FirstTile) {
        setTopDarkBlockHeight(null);
        return;
      }
      const next = Math.round(row2FirstTile.offsetTop);
      setTopDarkBlockHeight((prev) => (prev === next ? prev : next > 0 ? next : null));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [visibleModules.length]);

  return (
    <div className="relative min-h-screen w-full bg-gradient-to-br from-[#FDE68A] via-[#EA580C] to-[#6B1D0B] text-white flex flex-col justify-between overflow-x-clip">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-28 -left-24 w-[560px] h-[560px] rounded-full bg-amber-100/50 blur-3xl" />
        <div className="absolute -bottom-32 -right-24 w-[580px] h-[580px] rounded-full bg-[#3B0D06]/60 blur-3xl" />
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[620px] h-[360px] rounded-full bg-orange-400/20 blur-3xl" />
      </div>

      {/* Top Bar: Top-Left Logo & Shop Title, Top-Right Controls */}
      <header className="relative z-10 w-full px-4 sm:px-6 lg:px-8 pt-4 pb-3 flex flex-wrap items-center justify-between gap-3 border-b border-white/25 bg-[#1F120D]/55 backdrop-blur-md">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="lg" bare />
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-extrabold text-white leading-tight truncate max-w-[240px] sm:max-w-[380px] drop-shadow-xs">
              {storeTitle}
            </div>
            <div className="text-xs font-semibold text-white/85 truncate">
              {branchName}
              {staffName ? ` · ${staffName}` : ''}
              {staffRole ? ` (${staffRole})` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-black/25 border border-white/15 text-xs font-mono-num font-bold text-white/95">
            <Clock className="w-3.5 h-3.5 text-amber-200" />
            <span>{timeFormatted}</span>
          </div>

          {!isSingleBranchRestricted && accessibleBranches.length > 0 && (
            <select
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              aria-label={lang === 'lo' ? 'ເລືອກສາຂາ' : 'Select Branch'}
              className="h-9 px-2.5 rounded-xl bg-white text-[#1A241E] text-xs font-bold shadow-xs focus:outline-none cursor-pointer"
            >
              <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
              {accessibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          )}

          {/* Idle Auto-Return Timeout */}
          <label className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-xl bg-black/25 border border-white/20 text-xs font-semibold text-white cursor-pointer">
            <span className="hidden md:inline text-white/85">
              {lang === 'lo' ? 'ພັກໜ້າຈໍ:' : 'Idle:'}
            </span>
            <select
              value={idleTimeoutSec}
              onChange={(e) => setIdleTimeoutSec(Number(e.target.value))}
              aria-label={lang === 'lo' ? 'ເວລາພັກໜ້າຈໍອັດຕະໂນມັດ' : 'Auto-return idle timer'}
              className="bg-transparent text-white font-bold focus:outline-none cursor-pointer [&>option]:text-[#1A241E]"
            >
              <option value={10}>{lang === 'lo' ? '10 ວິນາທີ' : '10 sec'}</option>
              <option value={15}>{lang === 'lo' ? '15 ວິນາທີ' : '15 sec'}</option>
              <option value={30}>{lang === 'lo' ? '30 ວິນາທີ' : '30 sec'}</option>
              <option value={60}>{lang === 'lo' ? '1 ນາທີ' : '1 min'}</option>
              <option value={180}>{lang === 'lo' ? '3 ນາທີ' : '3 min'}</option>
              <option value={300}>{lang === 'lo' ? '5 ນາທີ' : '5 min'}</option>
              <option value={600}>{lang === 'lo' ? '10 ນາທີ' : '10 min'}</option>
              <option value={0}>{lang === 'lo' ? 'ປິດ' : 'Off'}</option>
            </select>
          </label>

          {/* Currency */}
          <select
            value={displayCurrency}
            onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
            aria-label={lang === 'lo' ? 'ສະກຸນເງິນ' : 'Currency'}
            className="h-9 px-2.5 rounded-xl bg-white text-[#14532D] text-xs font-extrabold shadow-xs focus:outline-none cursor-pointer"
          >
            <option value="LAK">LAK (₭)</option>
            <option value="THB">THB (฿)</option>
            <option value="USD">USD ($)</option>
          </select>

          <SoundControlButton variant="launcher" />

          {/* Language Toggle */}
          <div className="inline-flex items-center h-9 p-0.5 rounded-xl bg-black/25 border border-white/20">
            <button
              type="button"
              onClick={() => setLang('lo')}
              className={`h-full px-2.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                lang === 'lo' ? 'bg-white text-[#C2410C]' : 'text-white/90 hover:text-white'
              }`}
            >
              ລາວ
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`h-full px-2.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                lang === 'en' ? 'bg-white text-[#C2410C]' : 'text-white/90 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>

          <button
            type="button"
            onClick={logout}
            title={lang === 'lo' ? 'ອອກຈາກລະບົບ' : 'Sign Out'}
            className="h-9 px-3 rounded-xl bg-white text-[#B91C1C] hover:bg-red-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{lang === 'lo' ? 'ອອກລະບົບ' : 'Sign Out'}</span>
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <div className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col gap-5">
        {/* Conditional Resume Banner: ONLY shown when there are unfinished forms or active unsaved bills */}
        {unsavedEntries.length > 0 && primaryResumeModule && (
          <div className="rounded-2xl bg-[#1A1412]/95 border-2 border-amber-400 px-4 py-3 shadow-xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-400 text-[#1A241E] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-extrabold text-amber-300">
                  {lang === 'lo'
                    ? 'ກັບໄປໜ້າທັດມາ — ຍັງບັນທຶກບໍ່ແລ້ວ'
                    : 'Return to Previous Page — Unsaved Work In Progress'}
                </div>
                <div className="text-xs text-white/85 truncate">
                  {unsavedEntries
                    .map(([mod, reason]) => {
                      const meta = NAV_ITEMS.find((i) => i.key === mod);
                      const modLabel = meta ? (lang === 'lo' ? meta.lo : meta.en) : mod;
                      return `${modLabel}: ${reason}`;
                    })
                    .join(' · ')}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {unsavedEntries.map(([mod]) => {
                const meta = NAV_ITEMS.find((i) => i.key === mod);
                const modLabel = meta ? (lang === 'lo' ? meta.lo : meta.en) : mod;
                return (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => closeLauncher(mod)}
                    className="h-10 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#1A241E] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md transition-colors"
                  >
                    <span>
                      {lang === 'lo' ? `ກັບໄປໜ້າ ${modLabel}` : `Resume ${modLabel}`}
                    </span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => clearUnsavedWork()}
                title={lang === 'lo' ? 'ປິດແຈ້ງເຕືອນນີ້' : 'Dismiss notice'}
                className="h-10 px-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Two-Column Split Matching Reference Layout: Dark Summary Column Left + 4-Col Menu Tiles Right (Flush Top & Bottom) */}
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] xl:grid-cols-[370px_1fr] gap-5 lg:gap-6 items-stretch">
          {/* LEFT COLUMN: 4 Gradient Dark Summary Blocks ("ບັອກດຳ") */}
          <div className="flex flex-col gap-3.5 h-full">
            {/* Dark Block 1: Today's Sales Summary — bottom edge flush with top edge of Menu Row 2 */}
            <button
              type="button"
              onClick={() => closeLauncher(can('reports', 'view') ? 'reports' : 'dashboard')}
              style={topDarkBlockHeight ? { height: `${topDarkBlockHeight}px` } : undefined}
              className="w-full shrink-0 text-left rounded-2xl bg-gradient-to-br from-[#3D2218] via-[#20130F] to-[#0B0706] hover:from-[#47281D] hover:via-[#261712] hover:to-[#100B09] border border-amber-300/20 px-5 py-3.5 shadow-[0_14px_30px_rgba(0,0,0,0.4)] transition-all cursor-pointer flex flex-col justify-center"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300/95 mb-1.5 text-center">
                {lang === 'lo' ? 'ຍອດຂາຍປະຈຳມື້ນີ້' : "Today's Sales Summary"}
              </div>
              <div className="space-y-0.5 text-center">
                <div className="text-xl sm:text-2xl font-extrabold font-mono-num text-white leading-tight">
                  {todaySummary.billCount.toLocaleString()} {lang === 'lo' ? 'ບິນ' : 'Bills'}
                </div>
                <div className="text-sm font-bold font-mono-num text-white/90 leading-snug">
                  {lang === 'lo' ? 'ຈຳນວນ:' : 'Items:'} {todaySummary.itemCount.toLocaleString()}
                </div>
                <div className="text-lg sm:text-xl font-extrabold font-mono-num text-emerald-300 leading-tight pt-0.5">
                  {lang === 'lo' ? 'ລາຍໄດ້:' : 'Revenue:'} {fmtDisp(todaySummary.salesBase)}
                </div>
              </div>
            </button>

            {/* Dark Block 2: Today's Cash Received & Credit / Debt Bills */}
            <button
              type="button"
              onClick={() => closeLauncher(can('finance', 'view') ? 'finance' : 'pos')}
              className="w-full text-left rounded-2xl bg-gradient-to-br from-[#2B2024] via-[#191215] to-[#0A0809] hover:from-[#34272C] hover:via-[#1F171A] hover:to-[#0E0B0D] border border-white/15 p-5 shadow-[0_14px_30px_rgba(0,0,0,0.4)] transition-all cursor-pointer"
            >
              <div className="text-xs font-bold uppercase tracking-wider text-amber-300/95 mb-2.5 text-center">
                {lang === 'lo' ? 'ຮັບເງິນມື້ນີ້ & ບິນຕິດໜີ້' : "Today's Cash & Credit Debt"}
              </div>
              <div className="grid grid-cols-2 gap-3 text-center">
                <div className="rounded-xl bg-gradient-to-b from-white/10 to-white/[0.03] px-3 py-2 border border-white/10">
                  <div className="text-[11px] text-white/70">{lang === 'lo' ? 'ຮັບແລ້ວມື້ນີ້' : 'Verified Today'}</div>
                  <div className="text-sm font-extrabold font-mono-num text-emerald-300 mt-0.5 truncate">
                    {fmtDisp(todaySummary.receivedBase)}
                  </div>
                </div>
                <div className="rounded-xl bg-gradient-to-b from-white/10 to-white/[0.03] px-3 py-2 border border-white/10">
                  <div className="text-[11px] text-white/70">
                    {lang === 'lo' ? 'ຈຳນວນບິນ & ເງິນຕິດໜີ້' : 'Credit Bills & Debt'}
                  </div>
                  <div className="text-sm font-extrabold font-mono-num text-rose-300 mt-0.5 truncate">
                    {todaySummary.creditBillCount.toLocaleString()} {lang === 'lo' ? 'ບິນ' : 'Bills'} ·{' '}
                    {fmtDisp(todaySummary.creditTotalBase)}
                  </div>
                </div>
              </div>
            </button>

            {/* Dark Blocks 3 & 4: Bottom Side-by-Side Gradient Cards */}
            <div className="grid grid-cols-2 gap-3.5 flex-1">
              {/* Dark Block 3: Kitchen & Online / Reservations Queue */}
              <button
                type="button"
                onClick={() => closeLauncher(can('kds', 'view') ? 'kds' : 'online_orders')}
                className="text-left rounded-2xl bg-gradient-to-br from-[#2D2218] via-[#1A130E] to-[#0B0806] hover:from-[#37291E] hover:via-[#201812] hover:to-[#0F0B09] border border-white/15 p-4 shadow-[0_14px_30px_rgba(0,0,0,0.4)] transition-all cursor-pointer flex flex-col justify-between min-h-[175px] h-full"
              >
                <div>
                  <div className="text-xs font-bold text-amber-300/95 text-center pb-2 border-b border-white/10">
                    {lang === 'lo' ? 'ຄົວ & ອໍເດີຄ້າງ' : 'Kitchen & Queue'}
                  </div>
                  <div className="mt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-white/80">{lang === 'lo' ? 'ບັດຄົວ (KDS)' : 'KDS Tickets'}</span>
                      <span className="font-mono-num font-extrabold text-amber-300">{activeKdsCount}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-white/80">{lang === 'lo' ? 'ອອນລາຍ' : 'Online'}</span>
                      <span className="font-mono-num font-extrabold text-sky-300">{activeOnlineCount}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-white/80">{lang === 'lo' ? 'ຈອງໂຕະ' : 'Bookings'}</span>
                      <span className="font-mono-num font-extrabold text-emerald-300">{activeResCount}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-white/10 text-[11px] text-white/65 text-center">
                  {lang === 'lo' ? 'ກົດເພື່ອເປີດຈໍຄົວ' : 'Open KDS'}
                </div>
              </button>

              {/* Dark Block 4: Low Stock / Consolidated To-Buy Alerts */}
              <button
                type="button"
                onClick={() => {
                  if (can('inventory', 'view')) {
                    openInventoryToBuy();
                  }
                }}
                className="text-left rounded-2xl bg-gradient-to-br from-[#351F1D] via-[#1C1110] to-[#0B0707] hover:from-[#3F2623] hover:via-[#231514] hover:to-[#0F0A0A] border border-white/15 p-4 shadow-[0_14px_30px_rgba(0,0,0,0.4)] transition-all cursor-pointer flex flex-col justify-between min-h-[175px] h-full"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-300/95 text-center pb-2 border-b border-white/10 flex items-center justify-center gap-1">
                    <Bell className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{lang === 'lo' ? 'ສິນຄ້າໃກ້ໝົດ / ຕ້ອງຊື້' : 'Stock To-Buy'}</span>
                  </div>
                  {stockAlerts.totalAlertCount === 0 ? (
                    <div className="mt-4 text-center text-xs text-emerald-300 font-semibold">
                      {lang === 'lo' ? 'ສາງພ້ອມໃຊ້ຄົບທຸກລາຍການ' : 'All stock levels healthy'}
                    </div>
                  ) : (
                    <div className="mt-2.5 space-y-1.5 text-[11px]">
                      {stockAlerts.toBuyIngredients.slice(0, 3).map((item) => (
                        <div key={item.canonicalKey} className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-white/90">
                            • {lang === 'lo' ? item.ingredient.nameLo : item.ingredient.name}
                          </span>
                          <span
                            className={`font-mono-num font-bold shrink-0 ${
                              item.isOut ? 'text-rose-400' : 'text-amber-300'
                            }`}
                          >
                            +{item.toBuyBase.toLocaleString()}
                          </span>
                        </div>
                      ))}
                      {stockAlerts.unlinkedRecipeIngredients.slice(0, Math.max(0, 3 - stockAlerts.toBuyIngredients.length)).map((u) => (
                        <div key={u.canonicalKey} className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-white/90">
                            • {lang === 'lo' ? u.displayNameLo : u.displayNameEn}
                          </span>
                          <span className="font-mono-num font-bold text-rose-400 shrink-0">
                            +{u.toBuyBase.toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div className="mt-3 pt-2 border-t border-white/10 text-[11px] font-bold text-center text-amber-200">
                  {stockAlerts.totalAlertCount > 0
                    ? lang === 'lo'
                      ? `ລວມ ${stockAlerts.totalAlertCount} ລາຍການຕ້ອງຊື້`
                      : `${stockAlerts.totalAlertCount} items to buy`
                    : lang === 'lo'
                      ? 'ກວດເບິ່ງສາງ'
                      : 'Open Inventory'}
                </div>
              </button>
            </div>
          </div>

          {/* RIGHT COLUMN: 4-Column Menu Tiles ("ບັອກເມນູ") */}
          <div
            ref={menuGridRef}
            className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 xl:gap-4 h-full auto-rows-fr"
          >
            {visibleModules.map((item) => {
              const Icon = MODULE_ICON_MAP[item.key] || LayoutDashboard;
              const style = MODULE_TILE_STYLES[item.key];
              const badgeCount = getBadgeCount(item.key);
              const hasUnsaved = Boolean(unsavedModules[item.key]);

              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => closeLauncher(item.key)}
                  className={`relative group rounded-2xl border p-4 sm:p-5 min-h-[126px] lg:min-h-[138px] flex flex-col items-center justify-center text-center gap-2.5 shadow-lg hover:-translate-y-0.5 active:translate-y-0 transition-all duration-150 cursor-pointer ${style.card} ${
                    hasUnsaved ? 'ring-3 ring-amber-400 ring-offset-2 ring-offset-[#D84A12]' : ''
                  }`}
                >
                  {badgeCount > 0 && (
                    <span
                      className={`absolute top-2.5 right-2.5 min-w-[24px] h-6 px-1.5 rounded-full text-[11px] font-extrabold font-mono-num inline-flex items-center justify-center shadow-sm ${style.badge}`}
                    >
                      {badgeCount}
                    </span>
                  )}

                  {hasUnsaved && (
                    <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-amber-400 text-[#1A241E] text-[10px] font-extrabold shadow-xs">
                      {lang === 'lo' ? 'ຍັງບັນທຶກບໍ່ແລ້ວ' : 'Unsaved'}
                    </span>
                  )}

                  <div
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${style.iconBox}`}
                  >
                    <Icon className="w-7 h-7" />
                  </div>

                  <span className="text-sm sm:text-[15px] font-extrabold leading-snug line-clamp-2">
                    {lang === 'lo' ? item.lo : item.en}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Row Underneath Menu Blocks: Customer Screen & Online Store */}
        <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] xl:grid-cols-[370px_1fr] gap-5 lg:gap-6">
          <div className="hidden lg:block" />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => openScreenModal('cfd')}
              className="h-12 px-5 rounded-2xl bg-white hover:bg-[#FAF7F2] border border-white text-[#14532D] text-sm font-extrabold inline-flex items-center justify-center gap-2.5 shadow-xl cursor-pointer transition-all"
            >
              <Monitor className="w-5 h-5 text-[#14532D] shrink-0" />
              <span>{lang === 'lo' ? 'ຈໍບິນລູກຄ້າ (ຈໍ 2)' : 'Customer Bill Screen'}</span>
              {detachedScreen?.mode === 'customer' && (
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => void openThreeSplitScreens()}
              className="h-12 px-5 rounded-2xl bg-gradient-to-r from-[#0284C7] to-[#0369A1] hover:from-[#0369A1] hover:to-[#075985] text-white border border-sky-300/40 text-sm font-extrabold inline-flex items-center justify-center gap-2.5 shadow-xl cursor-pointer transition-all"
            >
              <Columns3 className="w-5 h-5 shrink-0" />
              <span>{lang === 'lo' ? 'ເປີດຈໍແຍກ (3 ຈໍ)' : 'Open 3 Split Screens'}</span>
              {detachedScreens.length >= 2 && (
                <span className="px-2 py-0.5 rounded-full bg-white text-[#0369A1] text-xs font-mono-num">
                  {detachedScreens.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setAppSurface('online_store')}
              className="h-12 px-5 rounded-2xl bg-white hover:bg-[#F3F8F4] text-[#14532D] border border-white text-sm font-extrabold inline-flex items-center justify-center gap-2.5 shadow-xl cursor-pointer transition-all"
            >
              <Globe className="w-5 h-5 text-[#14532D] shrink-0" />
              <span>{lang === 'lo' ? 'ໜ້າເວັບອອນລາຍ' : 'Online Store Webpage'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
