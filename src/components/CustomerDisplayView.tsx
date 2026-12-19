import { useEffect, useMemo, useRef, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Globe,
  Maximize2,
  Minimize2,
  Monitor,
  QrCode,
  ShoppingBag,
  Sparkles,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { labelOrderType, labelPaymentMethod, labelTableName } from '../constants/i18n';
import {
  CUSTOMER_DISPLAY_CHANNEL_NAME,
  CUSTOMER_DISPLAY_STORAGE_PREFIX,
  useCafe,
} from '../context/CafeContext';
import { db } from '../lib/firebase';
import type { CurrencyCode, CustomerDisplayState } from '../types/cafe';
import { convertCurrency, formatMoney } from '../utils/cafeMath';
import type { ShareScreenKey } from '../utils/displayLinks';
import { BrandLogo } from './BrandLogo';

export function CustomerDisplayView({
  inDetachedWindow = false,
  detachedKey = 'cfd',
}: {
  inDetachedWindow?: boolean;
  detachedKey?: ShareScreenKey;
} = {}) {
  const {
    lang,
    setLang,
    branches,
    accessibleBranches,
    isSingleBranchRestricted,
    settings,
    displayBranchId,
    effectiveBranchId,
    localCustomerDisplays,
    accessStatus,
    can,
    exitDisplayScreen,
    closeDetachedWindow,
  } = useCafe();

  const visibleBranches = accessStatus === 'ready' ? accessibleBranches : branches;

  const resolvedAutoBranch = useMemo(() => {
    if (isSingleBranchRestricted && effectiveBranchId) return effectiveBranchId;
    if (displayBranchId) return displayBranchId;
    if (effectiveBranchId) return effectiveBranchId;
    return visibleBranches[0]?.id || 'branch_vte';
  }, [displayBranchId, effectiveBranchId, isSingleBranchRestricted, visibleBranches]);

  const [manualBranchSelected, setManualBranchSelected] = useState(false);
  const [branchId, setBranchId] = useState<string>(resolvedAutoBranch);
  const [liveState, setLiveState] = useState<CustomerDisplayState | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(`${CUSTOMER_DISPLAY_STORAGE_PREFIX}${resolvedAutoBranch}`);
      return raw ? (JSON.parse(raw) as CustomerDisplayState) : null;
    } catch {
      return null;
    }
  });
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!manualBranchSelected && resolvedAutoBranch && branchId !== resolvedAutoBranch) {
      setBranchId(resolvedAutoBranch);
    }
  }, [branchId, manualBranchSelected, resolvedAutoBranch]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const targetDoc = containerRef.current?.ownerDocument || document;
    const onFsChange = () => setIsFullscreen(Boolean(targetDoc.fullscreenElement));
    targetDoc.addEventListener('fullscreenchange', onFsChange);
    return () => targetDoc.removeEventListener('fullscreenchange', onFsChange);
  }, [inDetachedWindow]);

  // Load initial snapshot from localStorage when switching branch
  useEffect(() => {
    if (!branchId || typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(`${CUSTOMER_DISPLAY_STORAGE_PREFIX}${branchId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomerDisplayState;
        setLiveState((prev) => (!prev || parsed.updatedAtMs >= prev.updatedAtMs ? parsed : prev));
      }
    } catch {
      // ignore storage errors
    }
  }, [branchId]);

  // 1) Instant Dual-Monitor Sync (BroadcastChannel + storage event)
  useEffect(() => {
    if (!branchId || typeof window === 'undefined') return;
    let ch: BroadcastChannel | null = null;
    const acceptPayload = (payload: CustomerDisplayState | undefined) => {
      if (!payload) return;
      if (payload.branchId === branchId || (!manualBranchSelected && !displayBranchId)) {
        if (payload.branchId && payload.branchId !== branchId && !manualBranchSelected && !displayBranchId) {
          setBranchId(payload.branchId);
        }
        setLiveState(payload);
      }
    };

    if (typeof BroadcastChannel !== 'undefined') {
      ch = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL_NAME);
      ch.onmessage = (evt: MessageEvent) => {
        const msg = evt.data as { type?: string; payload?: CustomerDisplayState } | undefined;
        if (msg?.type === 'customer_display_update') {
          acceptPayload(msg.payload);
        }
      };
    }

    const onStorage = (evt: StorageEvent) => {
      if (evt.key && evt.key.startsWith(CUSTOMER_DISPLAY_STORAGE_PREFIX) && evt.newValue) {
        try {
          const parsed = JSON.parse(evt.newValue) as CustomerDisplayState;
          acceptPayload(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      ch?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [branchId, displayBranchId, manualBranchSelected]);

  // 2) Cross-Device Wireless Sync (Firestore customerDisplays/{branchId})
  useEffect(() => {
    if (!branchId) return;
    const unsub = onSnapshot(
      doc(db, 'customerDisplays', branchId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as CustomerDisplayState;
        setLiveState((prev) => {
          if (!prev) return data;
          return (data.updatedAtMs || 0) >= (prev.updatedAtMs || 0) ? data : prev;
        });
      },
      (err) => {
        console.warn('Customer display Firestore listener:', err);
      },
    );
    return () => unsub();
  }, [branchId]);

  // 3) Local Shop Wi-Fi / USB Bridge Sync
  useEffect(() => {
    const bridged = localCustomerDisplays?.[branchId];
    if (!bridged) return;
    setLiveState((prev) => {
      if (!prev) return bridged;
      return (bridged.updatedAtMs || 0) >= (prev.updatedAtMs || 0) ? bridged : prev;
    });
  }, [branchId, localCustomerDisplays]);

  const toggleFullscreen = async () => {
    try {
      const targetDoc = containerRef.current?.ownerDocument || document;
      if (!targetDoc.fullscreenElement) {
        await targetDoc.documentElement.requestFullscreen();
      } else {
        await targetDoc.exitFullscreen();
      }
    } catch {
      // ignore fullscreen restrictions
    }
  };

  const activeBranch = branches.find((b) => b.id === branchId);
  const storeName = (lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName) || 'Restaurant and SD Coffee TLD';
  const branchLabel = activeBranch
    ? lang === 'lo'
      ? activeBranch.nameLo || activeBranch.name
      : activeBranch.name
    : liveState
      ? lang === 'lo'
        ? liveState.branchNameLo
        : liveState.branchName
      : '';

  const visibleItems = useMemo(
    () => (liveState?.items || []).filter((i) => !i.voided && i.qty > 0),
    [liveState?.items],
  );

  const isIdle = !liveState || liveState.status === 'idle' || (visibleItems.length === 0 && liveState.status !== 'paid');
  const currency: CurrencyCode = liveState?.currency || settings.baseCurrency || 'LAK';
  const rates = liveState?.exchangeRatesSnapshot || settings.exchangeRates;
  const secondaryCurrencies = (['LAK', 'THB', 'USD'] as CurrencyCode[]).filter((c) => c !== currency);

  return (
    <div ref={containerRef} className="min-h-screen bg-[#FAF7F2] text-[#1A241E] flex flex-col">
      {/* Top Display Header */}
      <header className="px-4 sm:px-6 py-3 bg-gradient-to-r from-[#14532D] to-[#1D6A3B] text-white flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          {!inDetachedWindow && accessStatus === 'ready' && can('pos', 'view') && (
            <button
              type="button"
              onClick={exitDisplayScreen}
              className="h-9 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              title={lang === 'lo' ? 'ກັບຄືນໜ້າຂາຍ POS' : 'Back to Staff POS'}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'lo' ? 'ກັບຄືນ POS' : 'POS'}</span>
            </button>
          )}
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <BrandLogo className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <div className="text-base sm:text-lg font-bold tracking-tight truncate">{storeName}</div>
            <div className="text-xs text-emerald-100 flex items-center gap-2 truncate">
              <span className="inline-flex items-center gap-1">
                <Monitor className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຈໍສະແດງລາຍການບິນສຳລັບລູກຄ້າ' : 'Customer Bill Display'}</span>
              </span>
              {branchLabel && <span>· {branchLabel}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {visibleBranches.length > 1 && !isSingleBranchRestricted && (
            <select
              value={branchId}
              onChange={(e) => {
                setManualBranchSelected(true);
                setBranchId(e.target.value);
              }}
              className="h-9 px-2.5 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-semibold focus:outline-none [&>option]:text-[#1A241E]"
            >
              {visibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          )}

          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 text-xs font-mono-num">
            <Clock className="w-3.5 h-3.5 text-emerald-200" />
            <span>
              {now.toLocaleTimeString(lang === 'lo' ? 'lo-LA' : 'en-US', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setLang(lang === 'lo' ? 'en' : 'lo')}
            className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{lang === 'lo' ? 'EN' : 'ລາວ'}</span>
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            title={lang === 'lo' ? 'ຂະຫຍາຍເຕັມຈໍ' : 'Toggle Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{lang === 'lo' ? (isFullscreen ? 'ອອກເຕັມຈໍ' : 'ເຕັມຈໍ') : isFullscreen ? 'Exit' : 'Fullscreen'}</span>
          </button>

          {inDetachedWindow && (
            <button
              type="button"
              onClick={() => closeDetachedWindow(detachedKey)}
              className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ປິດຈໍທີ 2' : 'Close'}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="p-3 sm:p-5 max-w-7xl w-full mx-auto">
        {isIdle ? (
          <div className="bg-white border border-[#E5DFD3] rounded-3xl shadow-sm p-6 sm:p-10 flex flex-col items-center justify-center text-center space-y-5 my-2 sm:my-6">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#F2FBF5] to-[#DCEFE3] border border-[#AED8BC] flex items-center justify-center shadow-inner">
              <BrandLogo className="w-14 h-14" />
            </div>
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#14532D]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຍິນດີຕ້ອນຮັບ · ເຊື່ອມຕໍ່ແລ້ວ' : 'Welcome · Connected & Ready'}</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-bold text-[#14532D]">{storeName}</h1>
              <p className="text-sm sm:text-base text-[#526056]">
                {lang === 'lo'
                  ? 'ກະລຸນາສັ່ງອາຫານ ແລະ ເຄື່ອງດື່ມທີ່ເຄົາເຕີ. ລາຍການ ແລະ ຍອດເງິນຂອງທ່ານຈະສະແດງທີ່ໜ້າຈໍນີ້ໂດຍອັດຕະໂນມັດ.'
                  : 'Please place your order at the counter. Your itemized bill and total will appear here automatically.'}
              </p>
            </div>
            {activeBranch?.openHours && (
              <div className="text-xs text-[#526056] font-medium bg-[#FAF7F2] px-4 py-2 rounded-xl border border-[#E5DFD3]">
                🕒 {lang === 'lo' ? 'ເວລາເປີດບໍລິການ:' : 'Open Hours:'} {activeBranch.openHours}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
            {/* Left 7 Cols: Live Itemized Bill (hugs actual item count and expands cleanly as items increase) */}
            <section className="lg:col-span-7 bg-white border border-[#E5DFD3] rounded-2xl sm:rounded-3xl shadow-sm overflow-hidden">
              <div className="px-4 sm:px-5 py-3 sm:py-3.5 bg-[#FAF7F2] border-b border-[#E5DFD3] flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#14532D] text-white flex items-center justify-center shrink-0">
                    {liveState.orderType === 'dine_in' ? (
                      <Utensils className="w-4 h-4 sm:w-5 sm:h-5" />
                    ) : (
                      <ShoppingBag className="w-4 h-4 sm:w-5 sm:h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm sm:text-lg font-bold text-[#1A241E] truncate">
                      {liveState.tableName
                        ? labelTableName(lang, liveState.tableName)
                        : labelOrderType(lang, liveState.orderType)}
                    </div>
                    <div className="text-xs text-[#526056] font-mono-num">
                      {liveState.orderNumber || (lang === 'lo' ? 'ບິນປັດຈຸບັນ' : 'Current Ticket')} ·{' '}
                      {visibleItems.reduce((s, it) => s + it.qty, 0)}{' '}
                      {lang === 'lo' ? 'ລາຍການ' : 'items'}
                    </div>
                  </div>
                </div>

                <span
                  className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 ${
                    liveState.status === 'paid'
                      ? 'bg-emerald-600 text-white'
                      : liveState.status === 'paying'
                        ? 'bg-amber-500 text-white animate-pulse'
                        : 'bg-[#EAF7EE] text-[#14532D] border border-[#AED8BC]'
                  }`}
                >
                  {liveState.status === 'paid' ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{lang === 'lo' ? 'ຊຳລະເງິນສຳເລັດແລ້ວ' : 'Paid · Thank You'}</span>
                    </>
                  ) : liveState.status === 'paying' ? (
                    <>
                      <Wallet className="w-4 h-4" />
                      <span>{lang === 'lo' ? 'ກະລຸນາຊຳລະເງິນ' : 'Ready for Payment'}</span>
                    </>
                  ) : (
                    <span>{lang === 'lo' ? 'ລາຍການອໍເດີຂອງທ່ານ' : 'Your Order Items'}</span>
                  )}
                </span>
              </div>

              <div className="p-3 sm:p-4 max-h-[64vh] overflow-y-auto divide-y divide-[#EFECE4]">
                {visibleItems.length === 0 ? (
                  <div className="py-6 text-center text-sm text-[#526056]">
                    {liveState.status === 'paid'
                      ? lang === 'lo'
                        ? 'ຊຳລະເງິນສຳເລັດແລ້ວ · ຂໍຂອບໃຈທີ່ໃຊ້ບໍລິການ!'
                        : 'Payment completed · Thank you for visiting!'
                      : lang === 'lo'
                        ? 'ຍັງບໍ່ມີລາຍການອາຫານ'
                        : 'No items yet'}
                  </div>
                ) : (
                  visibleItems.map((item, idx) => {
                    const lineTotal = (item.unitPrice + item.modifierDelta) * item.qty;
                    return (
                      <div key={`${item.name}-${idx}`} className="py-2.5 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="min-w-[32px] h-8 px-2 rounded-lg bg-[#F2FBF5] border border-[#C7DFCE] text-[#14532D] font-mono-num text-xs sm:text-sm font-bold inline-flex items-center justify-center shrink-0">
                            {item.qty}x
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm sm:text-base font-bold text-[#1A241E] leading-snug">
                              {lang === 'lo' ? item.nameLo || item.name : item.name}
                            </div>
                            {item.modifiersText && (
                              <div className="text-xs text-[#526056] mt-0.5">+ {item.modifiersText}</div>
                            )}
                            <div className="text-[11px] font-mono-num text-[#526056] mt-0.5">
                              {formatMoney(item.unitPrice + item.modifierDelta, currency)} / {lang === 'lo' ? 'ໜ່ວຍ' : 'unit'}
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono-num text-sm sm:text-base font-bold text-[#14532D] shrink-0">
                          {formatMoney(lineTotal, currency)}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            {/* Right 5 Cols: Totals & Payment Prompt */}
            <aside className="lg:col-span-5 flex flex-col gap-3 sm:gap-4">
              <div className="bg-white border border-[#E5DFD3] rounded-2xl sm:rounded-3xl shadow-sm p-4 sm:p-5 space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-[#526056]">
                  {lang === 'lo' ? 'ສະຫຼຸບຍອດຊຳລະ' : 'Bill Summary'}
                </div>

                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-[#526056]">{lang === 'lo' ? 'ລວມກ່ອນຫຼຸດ' : 'Subtotal'}</span>
                    <span className="font-mono-num font-semibold">{formatMoney(liveState.subtotal, currency)}</span>
                  </div>

                  {liveState.serviceChargeAmount > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#526056]">{lang === 'lo' ? 'ຄ່າບໍລິການ' : 'Service Charge'}</span>
                      <span className="font-mono-num font-semibold">
                        {formatMoney(liveState.serviceChargeAmount, currency)}
                      </span>
                    </div>
                  )}

                  {liveState.taxAmount > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#526056]">{lang === 'lo' ? 'ອາກອນ VAT' : 'VAT'}</span>
                      <span className="font-mono-num font-semibold">{formatMoney(liveState.taxAmount, currency)}</span>
                    </div>
                  )}

                  {liveState.discountAmount > 0 && (
                    <div className="flex items-center justify-between text-[#15803D] font-semibold">
                      <span>{lang === 'lo' ? 'ສ່ວນຫຼຸດ' : 'Discount'}</span>
                      <span className="font-mono-num">-{formatMoney(liveState.discountAmount, currency)}</span>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-[#E5DFD3]">
                  <div className="text-xs font-semibold text-[#526056] mb-1">
                    {liveState.paidAmount > 0 && liveState.status !== 'paid'
                      ? lang === 'lo'
                        ? 'ຍອດຄ້າງຊຳລະ'
                        : 'Balance Due'
                      : lang === 'lo'
                        ? 'ຍອດສຸດທິທີ່ຕ້ອງຊຳລະ'
                        : 'Total Amount'}
                  </div>
                  <div className="text-2xl sm:text-4xl font-extrabold font-mono-num text-[#14532D] tracking-tight">
                    {formatMoney(
                      liveState.paidAmount > 0 && liveState.status !== 'paid'
                        ? liveState.dueAmount
                        : liveState.netTotal,
                      currency,
                    )}
                  </div>

                  {/* Multi-currency conversion preview */}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {secondaryCurrencies.map((c) => {
                      const baseTarget =
                        liveState.paidAmount > 0 && liveState.status !== 'paid'
                          ? liveState.dueAmount
                          : liveState.netTotal;
                      const converted = convertCurrency(baseTarget, currency, c, rates);
                      return (
                        <span
                          key={c}
                          className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] text-xs font-mono-num font-semibold text-[#526056]"
                        >
                          ≈ {formatMoney(converted, c)}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Payment Status Box */}
              {liveState.status === 'paid' ? (
                <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#14532D] to-[#15803D] text-white p-4 sm:p-5 flex flex-col justify-center items-center text-center space-y-2.5 shadow-md">
                  <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
                    <CheckCircle2 className="w-7 h-7 text-emerald-200" />
                  </div>
                  <div className="text-lg sm:text-xl font-bold">
                    {lang === 'lo' ? 'ຊຳລະເງິນສຳເລັດແລ້ວ!' : 'Payment Completed!'}
                  </div>
                  <div className="w-full max-w-xs space-y-1.5 text-sm bg-white/10 rounded-2xl p-3 font-mono-num">
                    <div className="flex justify-between">
                      <span className="text-emerald-100">{lang === 'lo' ? 'ຮັບຊຳລະ:' : 'Paid:'}</span>
                      <span className="font-bold">{formatMoney(liveState.paidAmount || liveState.netTotal, currency)}</span>
                    </div>
                    {liveState.changeAmount > 0 && (
                      <div className="flex justify-between text-amber-200 font-bold text-base pt-1 border-t border-white/15">
                        <span>{lang === 'lo' ? 'ເງິນທອນ:' : 'Change:'}</span>
                        <span>{formatMoney(liveState.changeAmount, currency)}</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs text-emerald-100">
                    {lang === 'lo'
                      ? 'ຂໍຂອບໃຈທີ່ອຸດໜູນ Restaurant and SD Coffee TLD!'
                      : 'Thank you for choosing Restaurant and SD Coffee TLD!'}
                  </p>
                </div>
              ) : liveState.status === 'paying' ? (
                <div className="rounded-2xl sm:rounded-3xl bg-amber-50 border-2 border-amber-300 p-4 sm:p-5 flex flex-col justify-center items-center text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center">
                    {liveState.paymentMethod === 'qr' ? (
                      <QrCode className="w-5 h-5" />
                    ) : liveState.paymentMethod === 'bank_transfer' ? (
                      <CreditCard className="w-5 h-5" />
                    ) : (
                      <Wallet className="w-5 h-5" />
                    )}
                  </div>
                  <div className="text-base sm:text-lg font-bold text-amber-950">
                    {lang === 'lo' ? 'ກຳລັງດຳເນີນການຊຳລະເງິນ' : 'Checkout in Progress'}
                  </div>
                  {liveState.paymentMethod && (
                    <div className="px-3 py-1 rounded-lg bg-white border border-amber-200 text-xs font-bold text-amber-900">
                      {lang === 'lo' ? 'ຊ່ອງທາງ:' : 'Method:'} {labelPaymentMethod(lang, liveState.paymentMethod)}
                    </div>
                  )}
                  <p className="text-xs text-amber-900/80 max-w-xs">
                    {lang === 'lo'
                      ? 'ກະລຸນາກວດສອບລາຍການ ແລະ ຍອດເງິນໃຫ້ຖືກຕ້ອງ.'
                      : 'Please verify your order items and total amount shown on screen.'}
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl sm:rounded-3xl bg-white border border-[#E5DFD3] p-4 sm:p-5 flex flex-col justify-center items-center text-center space-y-1.5">
                  <div className="text-sm font-bold text-[#14532D]">
                    {lang === 'lo' ? 'ກຳລັງຮັບອໍເດີ...' : 'Building Your Order...'}
                  </div>
                  <p className="text-xs text-[#526056] max-w-xs">
                    {lang === 'lo'
                      ? 'ທ່ານສາມາດສັ່ງເມນູເພີ່ມເຕີມ ຫຼື ແຈ້ງພະນັກງານເພື່ອປິດບິນຊຳລະເງິນ.'
                      : 'Feel free to add more items or let our staff know when you are ready to pay.'}
                  </p>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
