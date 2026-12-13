import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BellOff,
  BookOpenCheck,
  Boxes,
  ChefHat,
  ExternalLink,
  Globe,
  LayoutDashboard,
  LogOut,
  Monitor,
  RefreshCw,
  Settings,
  ShoppingBag,
  Truck,
  Users,
  Utensils,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wallet,
  X,
} from 'lucide-react';
import { NAV_ITEMS, ROLE_LABELS } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { CurrencyCode, ModuleKey } from '../types/cafe';
import { BrandLogo } from './BrandLogo';

const NAV_COLLAPSED_KEY = 'sabaibistro_nav_collapsed_v1';

function isCompactDeviceViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth < 1024) return true;
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches && window.innerWidth <= 1180);
}

function MenuToggleIcon({ collapsed }: { collapsed: boolean }) {
  if (collapsed) {
    // 3 horizontal bars + ">" (expand / show menu)
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="w-5 h-5"
        aria-hidden="true"
      >
        <path d="M3 6h11" />
        <path d="M3 12h9" />
        <path d="M3 18h11" />
        <path d="M17 8.5 21 12l-4 3.5" />
      </svg>
    );
  }
  // "<" + 3 horizontal bars (collapse / hide menu)
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-5 h-5"
      aria-hidden="true"
    >
      <path d="M7 8.5 3 12l4 3.5" />
      <path d="M10 6h11" />
      <path d="M12 12h9" />
      <path d="M10 18h11" />
    </svg>
  );
}

const NAV_ICON_MAP: Record<ModuleKey, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  pos: ShoppingBag,
  tables: Utensils,
  kds: ChefHat,
  online_orders: Globe,
  finance: Wallet,
  menu: UtensilsCrossed,
  recipes: BookOpenCheck,
  inventory: Boxes,
  purchasing: Truck,
  employees: Users,
  members: Award,
  reports: BarChart3,
  settings: Settings,
};

export function LayoutShell({ children }: { children: React.ReactNode }) {
  const {
    lang,
    setLang,
    displayCurrency,
    setDisplayCurrency,
    activeView,
    setActiveView,
    setAppSurface,
    selectedBranchId,
    setSelectedBranchId,
    branches,
    firebaseUser,
    userProfile,
    isOwner,
    can,
    logout,
    settings,
    isOnline,
    offlineQueue,
    syncOfflineQueue,
    onlineOrders,
    kitchenTickets,
    tableReservations,
    tables,
    quotaExceededError,
    dismissQuotaError,
    soundMuteNewOrder,
    setSoundMuteNewOrder,
    soundMuteReady,
    setSoundMuteReady,
    openScreenModal,
    detachedScreen,
    toast,
  } = useCafe();

  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const headerScrollRef = useRef<HTMLDivElement | null>(null);
  const [navCollapsed, setNavCollapsed] = useState<boolean>(() => {
    if (isCompactDeviceViewport()) {
      return true;
    }
    try {
      return localStorage.getItem(NAV_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const onResize = () => {
      if (isCompactDeviceViewport()) {
        setNavCollapsed(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const el = headerScrollRef.current;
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

  const userEmail = firebaseUser?.email || userProfile?.email || '';
  const userPhotoUrl = !avatarLoadError ? firebaseUser?.photoURL || '' : '';
  const userInitial = (userProfile?.displayName || userEmail || 'U').trim().charAt(0).toUpperCase();

  const toggleNavCollapsed = () => {
    setNavCollapsed((prev) => {
      const next = !prev;
      try {
        if (!isCompactDeviceViewport()) {
          localStorage.setItem(NAV_COLLAPSED_KEY, next ? '1' : '0');
        }
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const visibleNav = NAV_ITEMS.filter((item) => can(item.key, 'view'));
  const inBranch = (branchId: string) => selectedBranchId === 'all' || branchId === selectedBranchId;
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
  const posBadgeCount = activeOnlineCount + activeResCount;
  const tablesBadgeCount = pendingResCount + cleaningTableCount;

  const getNavBadgeCount = (key: string): number => {
    if (key === 'pos') return posBadgeCount;
    if (key === 'kds') return activeKdsCount;
    if (key === 'tables') return tablesBadgeCount;
    if (key === 'online_orders') return activeOnlineCount + activeResCount;
    return 0;
  };

  const currentNav = NAV_ITEMS.find((i) => i.key === activeView);
  const CurrentHeaderIcon = currentNav ? NAV_ICON_MAP[currentNav.key] : LayoutDashboard;
  const storeTitle = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;
  const currentBranchName =
    selectedBranchId === 'all'
      ? lang === 'lo'
        ? 'ທຸກສາຂາ'
        : 'All Branches'
      : branches.find((b) => b.id === selectedBranchId)?.[lang === 'lo' ? 'nameLo' : 'name'] || '';

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-gradient-to-br from-[#FBF9F4] via-[#F4F9F5] to-[#EFECE4] text-[#1A241E] flex">
      {/* Compact Phone/Tablet Backdrop when Sidebar Drawer is Open */}
      {!navCollapsed && (
        <div
          onClick={() => setNavCollapsed(true)}
          className="fixed inset-0 z-[60] bg-black/50 lg:hidden no-print"
          aria-hidden="true"
        />
      )}

      {/* Persistent Desktop Sidebar / Compact Slide-over Drawer on Phone & Tablet */}
      {!navCollapsed && (
        <aside className="fixed inset-y-0 left-0 z-[70] lg:sticky lg:top-0 lg:z-auto lg:h-screen flex w-[236px] max-w-[66vw] sm:w-[248px] md:w-[252px] lg:w-[252px] xl:w-[268px] shrink-0 bg-white bg-gradient-to-b from-[#FFFFFF] via-[#F7FBF8] to-[#ECF4EE] border-r border-[#DFD8CA] shadow-[8px_0_32px_-8px_rgba(20,83,45,0.32)] flex-col overflow-hidden no-print">
          {/* Store Brand Sign (ປ້າຍຮ້ານ) with hide-menu toggle aligned on the branch row */}
          <div className="px-2.5 lg:px-3.5 py-2.5 lg:py-3 border-b border-[#E5DFD3] bg-white shrink-0">
            <div className="flex items-start gap-2 lg:gap-2.5 min-w-0">
              <BrandLogo size="md" />
              <div className="min-w-0 flex-1">
                <div className="text-sm sm:text-[15px] font-bold text-[#14532D] leading-snug break-words">
                  {storeTitle}
                </div>
                <div className="flex items-center justify-between gap-1.5 mt-0.5 min-w-0">
                  <div className="text-[11.5px] lg:text-[11px] text-[#526056] truncate">
                    {currentBranchName}
                  </div>
                  <button
                    type="button"
                    onClick={toggleNavCollapsed}
                    title={lang === 'lo' ? 'ຊ່ອນເມນູ' : 'Hide Menu'}
                    className="btn-transparent-toggle p-0.5 lg:p-1 text-[#14532D] hover:text-[#166534] cursor-pointer shrink-0"
                    aria-label={lang === 'lo' ? 'ຊ່ອນເມນູ' : 'Hide Menu'}
                  >
                    <MenuToggleIcon collapsed={false} />
                  </button>
                </div>
              </div>
            </div>
          </div>

          <nav className="flex-1 min-h-0 overflow-y-auto no-scrollbar overscroll-y-contain px-3 py-3 lg:p-3 lg:pt-4 space-y-1.5">
            {visibleNav.map((item) => {
              const active = activeView === item.key;
              const badgeCount = getNavBadgeCount(item.key);
              const Icon = NAV_ICON_MAP[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    if (item.key === 'pos') {
                      window.dispatchEvent(new CustomEvent('pos:reset-to-dine-in'));
                    }
                    setActiveView(item.key);
                    if (isCompactDeviceViewport()) {
                      setNavCollapsed(true);
                    }
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 lg:px-2.5 lg:py-2 rounded-xl text-left text-[14px] sm:text-[13.5px] lg:text-[13px] font-medium transition-all cursor-pointer whitespace-nowrap border ${
                    active
                      ? 'bg-[#E2F3E7] text-[#14532D] border-[#AED8BC] font-semibold shadow-xs'
                      : 'border-transparent text-[#243229] hover:bg-[#F3F8F4] hover:border-[#E5DFD3]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span
                      className={`w-8 h-8 lg:w-7 lg:h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                        active
                          ? 'bg-[#14532D] text-white border-[#14532D] shadow-xs'
                          : 'bg-white text-[#33513E] border-[#E3DDD0]'
                      }`}
                    >
                      <Icon className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
                    </span>
                    <span className="truncate">{lang === 'lo' ? item.lo : item.en}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`shrink-0 ml-auto min-w-[22px] h-[20px] px-1.5 rounded-full inline-flex items-center justify-center tabular-nums text-[11px] font-bold leading-none shadow-xs ${
                        active ? 'bg-[#14532D] text-white' : 'bg-amber-600 text-white'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="p-3 border-t border-[#E5DFD3] space-y-2 bg-[#F4F9F5] shrink-0">
            <button
              type="button"
              onClick={() => setAppSurface('online_store')}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#C7DFCE] bg-white text-[13px] lg:text-xs font-semibold text-[#14532D] hover:bg-[#EAF7EE] cursor-pointer shadow-xs whitespace-nowrap"
            >
              <Globe className="w-4 h-4 lg:w-3.5 lg:h-3.5 text-[#14532D] shrink-0" />
              <span className="truncate">{lang === 'lo' ? 'ໜ້າເວັບເພດຮ້ານ / ສັ່ງອອນລາຍ' : 'Restaurant Webpage'}</span>
            </button>

            <div className="pt-2 border-t border-[#E5DFD3] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {userPhotoUrl ? (
                  <img
                    src={userPhotoUrl}
                    alt={userProfile?.displayName || userEmail}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarLoadError(true)}
                    className="w-9 h-9 rounded-full object-cover border border-[#AED8BC] shadow-xs shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#14532D] text-white text-xs font-bold flex items-center justify-center border border-[#AED8BC] shrink-0">
                    {userInitial}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] lg:text-xs font-semibold text-[#1A241E] truncate">
                    {userProfile?.displayName || firebaseUser?.displayName}
                  </div>
                  {userEmail && (
                    <div className="text-[11px] lg:text-[10px] font-mono-num text-[#526056] truncate" title={userEmail}>
                      {userEmail}
                    </div>
                  )}
                  <div className="text-[11px] lg:text-[10px] font-semibold text-[#14532D] truncate">
                    {userProfile ? ROLE_LABELS[userProfile.role][lang] : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                title={lang === 'lo' ? 'ອອກຈາກລະບົບ' : 'Sign Out'}
                className="p-2 rounded-lg text-[#526056] hover:bg-red-50 hover:text-red-600 cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 max-w-full flex flex-col">
        <header className="sticky top-0 z-30 w-full max-w-full bg-gradient-to-r from-white/95 via-[#FBFDFB]/95 to-[#F2F7F3]/95 backdrop-blur border-b border-[#DFD8CA] shadow-[0_2px_12px_-6px_rgba(26,36,30,0.12)] px-3 xl:px-5 h-13 flex items-center gap-2 overflow-hidden no-print">
          {/* Pinned Left Zone: Always visible Logo, Shop Name, and Transparent 3-line Toggle (or Current Page on desktop when open) */}
          <div className="shrink-0 flex items-center gap-2 min-w-0">
            {navCollapsed ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <BrandLogo size="sm" />
                <span className="font-bold text-sm sm:text-[15px] text-[#14532D] whitespace-nowrap">
                  {storeTitle}
                </span>
                <button
                  type="button"
                  onClick={toggleNavCollapsed}
                  title={lang === 'lo' ? 'ສະແດງເມນູ' : 'Show Menu'}
                  aria-label={lang === 'lo' ? 'ສະແດງເມນູ' : 'Show Menu'}
                  className="btn-transparent-toggle p-1 text-[#14532D] hover:text-[#166534] cursor-pointer shrink-0"
                >
                  <MenuToggleIcon collapsed={true} />
                </button>
              </div>
            ) : (
              <div className="min-w-0 flex items-center gap-2 max-w-[260px] sm:max-w-none">
                <span className="inline-flex w-8 h-8 rounded-lg items-center justify-center bg-gradient-to-br from-[#E6F4EB] to-[#D4ECD9] border border-[#B9DEC3] text-[#14532D] shrink-0">
                  <CurrentHeaderIcon className="w-4 h-4" />
                </span>
                <span className="font-bold text-sm sm:text-[15px] text-[#14532D] truncate">
                  {currentNav ? (lang === 'lo' ? currentNav.lo : currentNav.en) : storeTitle}
                </span>
              </div>
            )}
          </div>

          {/* Horizontally Scrollable Header Bar (Screen 2 right behind menu title, right-aligned controls at far right) */}
          <div
            ref={headerScrollRef}
            className="flex-1 min-w-0 overflow-x-auto no-scrollbar"
          >
            <div className="min-w-full w-max flex items-center gap-1.5 py-1">
              {navCollapsed && (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] shrink-0">
                  <CurrentHeaderIcon className="w-4 h-4 text-[#14532D] shrink-0" />
                  <span className="font-bold text-sm sm:text-[15px] text-[#14532D] whitespace-nowrap">
                    {currentNav ? (lang === 'lo' ? currentNav.lo : currentNav.en) : storeTitle}
                  </span>
                </div>
              )}

              {navCollapsed && (
                <button
                  type="button"
                  onClick={() => setAppSurface('online_store')}
                  title={lang === 'lo' ? 'ໜ້າເວັບເພດຮ້ານ' : 'Restaurant Webpage'}
                  className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 rounded-xl border border-[#C7DFCE] bg-gradient-to-r from-[#F4FBF6] to-[#E8F5EC] text-xs font-semibold text-[#14532D] hover:from-[#EAF7EE] hover:to-[#DCF0E2] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ເວັບຮ້ານ' : 'Webpage'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => openScreenModal('cfd')}
                title={
                  lang === 'lo'
                    ? 'ຕໍ່ໜ້າຈໍລູກຄ້າເບິ່ງບິນ (ຈໍທີ 2 — ສາຍ HDMI/USB ຫຼື ໄຮ້ສາຍ)'
                    : 'Customer-Facing Bill Display (Screen 2)'
                }
                className={`h-8 sm:h-9 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  detachedScreen?.mode === 'customer'
                    ? 'border-[#14532D] bg-[#EAF7EE] text-[#14532D] ring-1 ring-[#14532D]/30'
                    : 'border-[#C7DFCE] bg-[#F4F9F5] text-[#14532D] hover:bg-[#EAF7EE]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'lo' ? 'ຈໍລູກຄ້າ (ຈໍ 2)' : 'Customer Screen'}</span>
                {detachedScreen?.mode === 'customer' && (
                  <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                )}
              </button>

              <div className="ml-auto flex items-center gap-1.5 shrink-0">

              {offlineQueue.length > 0 && isOnline && (
                <button
                  type="button"
                  onClick={() => void syncOfflineQueue()}
                  className="inline-flex items-center gap-1.5 h-8 sm:h-9 px-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-500 text-white text-xs font-semibold hover:from-amber-700 hover:to-amber-600 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? `ຊິ້ງ (${offlineQueue.length})` : `Sync (${offlineQueue.length})`}</span>
                </button>
              )}

              {(isOwner || userProfile?.branchId === 'all') && branches.length > 0 && (
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="h-8 sm:h-9 px-2.5 rounded-xl border border-[#DFD8CA] bg-gradient-to-b from-white to-[#F7F4EC] text-xs font-semibold text-[#1A241E] focus:outline-none focus:border-[#14532D] cursor-pointer shrink-0"
                >
                  <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              )}

              {/* Currency Dropdown in front of Bell */}
              <select
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value as CurrencyCode)}
                aria-label={lang === 'lo' ? 'ສະກຸນເງິນສະແດງຜົນ' : 'Display Currency'}
                className="h-8 sm:h-9 px-2 rounded-xl border border-[#DFD8CA] bg-gradient-to-b from-white to-[#F7F4EC] text-xs font-bold text-[#14532D] focus:outline-none focus:border-[#14532D] cursor-pointer shrink-0"
              >
                <option value="LAK">{lang === 'lo' ? 'ລາວ (LAK ₭)' : 'LAK (₭)'}</option>
                <option value="THB">{lang === 'lo' ? 'ໄທ (THB ฿)' : 'THB (฿)'}</option>
                <option value="USD">{lang === 'lo' ? 'ບາດ/ໂດລາ ($)' : 'USD ($)'}</option>
              </select>

              <button
                type="button"
                onClick={() => setSoundMuteNewOrder(!soundMuteNewOrder)}
                title={
                  lang === 'lo'
                    ? soundMuteNewOrder
                      ? 'ປິດສຽງແຈ້ງເຕືອນອໍເດີເຂົ້າ (ກົດເພື່ອເປີດ)'
                      : 'ເປີດສຽງແຈ້ງເຕືອນອໍເດີເຂົ້າ (ກົດເພື່ອປິດ)'
                    : soundMuteNewOrder
                      ? 'New order sound muted (click to unmute)'
                      : 'New order sound on (click to mute)'
                }
                className={`h-8 sm:h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  soundMuteNewOrder
                    ? 'border-[#DFD8CA] bg-white text-[#526056]'
                    : 'border-[#AED8BC] bg-[#EAF7EE] text-[#14532D]'
                }`}
              >
                {soundMuteNewOrder ? <BellOff className="w-3.5 h-3.5 shrink-0" /> : <Bell className="w-3.5 h-3.5 shrink-0" />}
                <span className="hidden xl:inline">{lang === 'lo' ? 'ສຽງອໍເດີ' : 'Order'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSoundMuteReady(!soundMuteReady)}
                title={
                  lang === 'lo'
                    ? soundMuteReady
                      ? 'ປິດສຽງແຈ້ງເມນູພ້ອມເສີບ (ກົດເພື່ອເປີດ)'
                      : 'ເປີດສຽງແຈ້ງເມນູພ້ອມເສີບ (ກົດເພື່ອປິດ)'
                    : soundMuteReady
                      ? 'Ready bell muted (click to unmute)'
                      : 'Ready bell on (click to mute)'
                }
                className={`h-8 sm:h-9 px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  soundMuteReady
                    ? 'border-[#DFD8CA] bg-white text-[#526056]'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
                }`}
              >
                {soundMuteReady ? <VolumeX className="w-3.5 h-3.5 shrink-0" /> : <Volume2 className="w-3.5 h-3.5 shrink-0" />}
                <span className="hidden xl:inline">{lang === 'lo' ? 'ພ້ອມເສີບ' : 'Ready'}</span>
              </button>

              {/* Side-by-side Language Buttons (ລາວ | EN) */}
              <div className="inline-flex items-center h-8 sm:h-9 p-0.5 rounded-xl border border-[#DFD8CA] bg-gradient-to-b from-white to-[#F7F4EC] shrink-0">
                <button
                  type="button"
                  onClick={() => setLang('lo')}
                  className={`h-full px-2.5 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    lang === 'lo' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:text-[#1A241E]'
                  }`}
                >
                  ລາວ
                </button>
                <button
                  type="button"
                  onClick={() => setLang('en')}
                  className={`h-full px-2.5 rounded-lg text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    lang === 'en' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:text-[#1A241E]'
                  }`}
                >
                  EN
                </button>
              </div>
              </div>
            </div>
          </div>
        </header>

        {quotaExceededError && (
          <div className="no-print mx-3 sm:mx-4 lg:mx-6 mt-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-xs flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  {lang === 'lo'
                    ? 'ໂຄຕ້າອ່ານ/ຂຽນຂໍ້ມູນຟຣີປະຈຳວັນຂອງຖານຂໍ້ມູນ Firebase ເຕັມແລ້ວ'
                    : 'Daily Firebase Free Read/Write Database Quota Reached'}
                </div>
                <p className="text-[11px] text-amber-900">
                  {lang === 'lo'
                    ? 'ຂໍ້ມູນທີ່ແຄຊໄວ້ໃນເຄື່ອງຍັງເບິ່ງໄດ້ປົກກະຕິ. ລະບົບຈະຣີເຊັດໂຄຕ້າອັດຕະໂນມັດຫຼັງທ່ຽງຄືນຕາມເວລາ Pacific (PT) ຫຼື ທ່ານສາມາດອັບເກຣດເປັນແຜນ Blaze ເພື່ອໃຊ້ງານຕໍ່ເນື່ອງ.'
                    : 'Cached data remains viewable offline. Quota resets automatically at midnight Pacific Time, or upgrade to the Blaze plan for higher limits.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href="https://console.firebase.google.com/project/restau-coffees-shop-tld/firestore/databases/ai-studio-restaurantsdcoff-1825d265-b3bd-42bf-9c04-5b29787afeac/data?openUpgradeDialog=true"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-700 text-white text-[11px] font-bold hover:bg-amber-800"
              >
                <span>{lang === 'lo' ? 'ອັບເກຣດແຜນ Firebase' : 'Upgrade Plan'}</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={dismissQuotaError}
                className="p-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 hover:bg-amber-100 cursor-pointer"
                aria-label={lang === 'lo' ? 'ປິດແຈ້ງເຕືອນ' : 'Dismiss'}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <main
          className={
            activeView === 'pos'
              ? 'flex-1 min-w-0 p-1.5 lg:p-2 max-w-none w-full'
              : 'flex-1 min-w-0 p-2 lg:p-3.5 max-w-none w-full'
          }
        >
          {children}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[110] px-4 py-2.5 rounded-xl border text-xs font-semibold shadow-lg no-print max-w-md break-words ${
            toast.tone === 'error'
              ? 'bg-gradient-to-r from-red-50 to-rose-50 border-red-200 text-red-800'
              : toast.tone === 'success'
                ? 'btn-primary-grad border-[#14532D] text-white'
                : 'surface-card border-[#E5DFD3] text-[#1A241E]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
