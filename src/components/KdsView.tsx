import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  BellOff,
  Calendar,
  CheckCircle2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Globe,
  Maximize2,
  Minimize2,
  Monitor,
  Printer,
  Send,
  Sparkles,
  Utensils,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { labelStation, labelTableName } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { DisplayStationParam, KitchenStation } from '../types/cafe';
import type { ShareScreenKey } from '../utils/displayLinks';
import { playNewOrderSound, playOrderReadySound, unlockSoundAudio } from '../utils/soundAlerts';
import {
  formatDateDMY,
  formatDateTime,
  getTicketTimingInfo,
  parseReservationDateTimeMs,
} from '../utils/cafeMath';
import { BrandLogo } from './BrandLogo';

export function KdsView({
  initialStation = 'all',
  standalone = false,
  inDetachedWindow = false,
  detachedKey,
  isLocalBridgeMode = false,
}: {
  initialStation?: DisplayStationParam;
  standalone?: boolean;
  inDetachedWindow?: boolean;
  detachedKey?: ShareScreenKey;
  isLocalBridgeMode?: boolean;
} = {}) {
  const {
    lang,
    setLang,
    can,
    accessibleBranches,
    isSingleBranchRestricted,
    settings,
    selectedBranchId,
    setSelectedBranchId,
    kitchenTickets,
    tableReservations,
    products,
    updateKitchenTicketStatus,
    fireReservationPreOrderToKitchen,
    soundMuteNewOrder,
    setSoundMuteNewOrder,
    soundMuteReady,
    setSoundMuteReady,
    setPrintModal,
    setActiveView,
    openScreenModal,
    exitDisplayScreen,
    closeDetachedWindow,
  } = useCafe();
  const [stationFilter, setStationFilter] = useState<DisplayStationParam>(initialStation);
  const [showCompleted, setShowCompleted] = useState(false);
  const [showFutureHolds, setShowFutureHolds] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const autoFiredResIdsRef = useRef<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setStationFilter(initialStation);
  }, [initialStation]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const targetDoc = containerRef.current?.ownerDocument || document;
    const onFsChange = () => setIsFullscreen(Boolean(targetDoc.fullscreenElement));
    targetDoc.addEventListener('fullscreenchange', onFsChange);
    return () => targetDoc.removeEventListener('fullscreenchange', onFsChange);
  }, [inDetachedWindow]);

  const toggleFullscreen = async () => {
    try {
      const targetDoc = containerRef.current?.ownerDocument || document;
      if (!targetDoc.fullscreenElement) {
        await targetDoc.documentElement.requestFullscreen();
      } else {
        await targetDoc.exitFullscreen();
      }
    } catch {
      // ignore fullscreen restriction
    }
  };

  const matchesStationFilter = (st: KitchenStation, filter: DisplayStationParam) => {
    if (filter === 'all') return true;
    if (filter === 'bar_dessert') return st === 'bar' || st === 'dessert';
    return st === filter;
  };

  const scopedTickets = useMemo(() => {
    return kitchenTickets
      .filter((t) => selectedBranchId === 'all' || t.branchId === selectedBranchId)
      .filter((t) => (showCompleted ? t.status === 'ready' : t.status !== 'ready' && t.status !== 'cancelled'));
  }, [kitchenTickets, selectedBranchId, showCompleted]);

  const tickets = useMemo(() => {
    return scopedTickets
      .filter((t) => matchesStationFilter(t.station, stationFilter))
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  }, [scopedTickets, stationFilter]);

  // Held reservation pre-orders that do NOT yet have KDS tickets
  const heldReservationPreOrders = useMemo(() => {
    if (showCompleted) return [];
    const ticketOrderIds = new Set(kitchenTickets.filter((t) => t.status !== 'cancelled').map((t) => t.orderId));
    return tableReservations
      .filter((r) => selectedBranchId === 'all' || r.branchId === selectedBranchId)
      .filter((r) => (r.status === 'pending' || r.status === 'confirmed') && (r.preOrderItems?.length || 0) > 0)
      .filter((r) => !(r.linkedOrderId && ticketOrderIds.has(r.linkedOrderId)))
      .filter((r) => (r.preOrderItems || []).some((it) => matchesStationFilter(it.station, stationFilter)))
      .map((r) => {
        const schedMs = parseReservationDateTimeMs(r.date, r.time);
        const minsUntil = schedMs && schedMs > 0 ? Math.round((schedMs - nowMs) / 60000) : null;
        const leadMinutes = Math.max(5, Math.min(1440, Number(r.alertMinutesBefore ?? 60)));
        const isDueNow = minsUntil !== null && minsUntil <= leadMinutes;
        return { res: r, minsUntil, leadMinutes, isDueNow };
      })
      .sort((a, b) => {
        const aMs = parseReservationDateTimeMs(a.res.date, a.res.time) || a.res.createdAtMs;
        const bMs = parseReservationDateTimeMs(b.res.date, b.res.time) || b.res.createdAtMs;
        return aMs - bMs;
      });
  }, [kitchenTickets, nowMs, selectedBranchId, showCompleted, stationFilter, tableReservations]);

  const dueReservationPreOrders = useMemo(
    () => heldReservationPreOrders.filter((x) => x.isDueNow),
    [heldReservationPreOrders],
  );

  const futureReservationHolds = useMemo(
    () => heldReservationPreOrders.filter((x) => !x.isDueNow),
    [heldReservationPreOrders],
  );

  // Auto-fire confirmed reservation pre-orders into KDS once arrival enters alertMinutesBefore window
  useEffect(() => {
    if (!(can('kds', 'edit') || can('tables', 'edit'))) return;
    for (const entry of dueReservationPreOrders) {
      if (entry.res.status !== 'confirmed') continue;
      if (autoFiredResIdsRef.current.has(entry.res.id)) continue;
      autoFiredResIdsRef.current.add(entry.res.id);
      void fireReservationPreOrderToKitchen(entry.res);
    }
  }, [can, dueReservationPreOrders, fireReservationPreOrderToKitchen]);

  const stationSummaries = useMemo(() => {
    const result: Record<
      DisplayStationParam,
      { ticketCount: number; totalQty: number; byItem: { label: string; qty: number }[] }
    > = {
      all: { ticketCount: 0, totalQty: 0, byItem: [] },
      kitchen: { ticketCount: 0, totalQty: 0, byItem: [] },
      bar_dessert: { ticketCount: 0, totalQty: 0, byItem: [] },
      bar: { ticketCount: 0, totalQty: 0, byItem: [] },
      dessert: { ticketCount: 0, totalQty: 0, byItem: [] },
    };

    const itemMaps: Record<KitchenStation, Map<string, number>> = {
      kitchen: new Map(),
      bar: new Map(),
      dessert: new Map(),
    };

    for (const t of scopedTickets) {
      const ticketQty = t.items.reduce((sum, it) => sum + (it.qty || 0), 0);
      result.all.ticketCount += 1;
      result.all.totalQty += ticketQty;
      result[t.station].ticketCount += 1;
      result[t.station].totalQty += ticketQty;
      if (t.station === 'bar' || t.station === 'dessert') {
        result.bar_dessert.ticketCount += 1;
        result.bar_dessert.totalQty += ticketQty;
      }

      const map = itemMaps[t.station];
      for (const it of t.items) {
        const label = (lang === 'lo' ? it.nameLo || it.name : it.name || it.nameLo).trim();
        map.set(label, (map.get(label) || 0) + (it.qty || 0));
      }
    }

    (['kitchen', 'bar', 'dessert'] as const).forEach((st) => {
      result[st].byItem = Array.from(itemMaps[st].entries())
        .map(([label, qty]) => ({ label, qty }))
        .sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label));
    });

    return result;
  }, [lang, scopedTickets]);

  const overdueActiveCount = useMemo(() => {
    return kitchenTickets
      .filter((t) => selectedBranchId === 'all' || t.branchId === selectedBranchId)
      .filter((t) => matchesStationFilter(t.station, stationFilter))
      .filter((t) => t.status !== 'ready' && t.status !== 'cancelled')
      .filter((t) => getTicketTimingInfo(t, products, nowMs).isOverdue).length;
  }, [kitchenTickets, nowMs, products, selectedBranchId, stationFilter]);

  const oneHourPrepAlerts = useMemo(() => {
    const ticketAlerts = kitchenTickets
      .filter((t) => selectedBranchId === 'all' || t.branchId === selectedBranchId)
      .filter((t) => matchesStationFilter(t.station, stationFilter))
      .filter((t) => t.status === 'pending')
      .map((t) => ({ ticket: t, info: getTicketTimingInfo(t, products, nowMs) }))
      .filter((x) => x.info.isWithinOneHourAlert);

    return {
      ticketAlerts,
      pendingResAlerts: dueReservationPreOrders,
      total: ticketAlerts.length + dueReservationPreOrders.length,
    };
  }, [dueReservationPreOrders, kitchenTickets, nowMs, products, selectedBranchId, stationFilter]);

  const stationLabel = (s: DisplayStationParam) => {
    if (s === 'all') return lang === 'lo' ? 'ທຸກສະຖານີ' : 'All Stations';
    if (s === 'kitchen') return lang === 'lo' ? 'ຄົວອາຫານ' : 'Hot Kitchen';
    if (s === 'bar_dessert') return lang === 'lo' ? 'ບາ & ຂອງຫວານ' : 'Bar & Dessert';
    if (s === 'bar') return lang === 'lo' ? 'ບາກາເຟ ແລະ ເຄື່ອງດື່ມ' : 'Coffee & Bar';
    return lang === 'lo' ? 'ຂອງຫວານ ແລະ ເບເກີຣີ' : 'Desserts & Bakery';
  };

  const visibleSummaryStations: KitchenStation[] =
    stationFilter === 'all'
      ? ['kitchen', 'bar', 'dessert']
      : stationFilter === 'bar_dessert'
        ? ['bar', 'dessert']
        : [stationFilter];

  const handleCompleteTicket = async (ticket: (typeof tickets)[number]) => {
    await updateKitchenTicketStatus(ticket, 'ready');
    const remainingActive = tickets.filter((kt) => kt.id !== ticket.id);
    if (!standalone && remainingActive.length === 0 && can('pos', 'view')) {
      setActiveView('pos');
    }
  };

  const storeName = (lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName) || 'Restaurant and SD Coffee TLD';

  return (
    <div ref={containerRef} className={standalone ? 'min-h-screen bg-[#FAF7F2] p-4 sm:p-5 space-y-4' : 'space-y-5'}>
      {standalone && (
        <header className="px-4 py-3 rounded-2xl bg-gradient-to-r from-[#14532D] to-[#1D6A3B] text-white flex flex-wrap items-center justify-between gap-3 shadow-md">
          <div className="flex items-center gap-3 min-w-0">
            {!inDetachedWindow && can('pos', 'view') && (
              <button
                type="button"
                onClick={exitDisplayScreen}
                className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                title={lang === 'lo' ? 'ກັບຄືນໜ້າຫຼັກ POS' : 'Back to Staff POS'}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{lang === 'lo' ? 'ກັບຄືນ POS' : 'POS'}</span>
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <BrandLogo className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold truncate flex items-center gap-2">
                <span className="truncate">{storeName}</span>
                {isLocalBridgeMode && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-400/20 border border-emerald-200/40 text-[10px] font-bold text-emerald-50 shrink-0">
                    Wi-Fi / USB LAN
                  </span>
                )}
              </div>
              <div className="text-[11px] text-emerald-100 truncate">
                {lang === 'lo' ? `ໜ້າຈໍສະຖານີ: ${stationLabel(stationFilter)}` : `Station Monitor: ${stationLabel(stationFilter)}`}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!isSingleBranchRestricted && accessibleBranches.length > 1 && (
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="h-8 px-2.5 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-semibold [&>option]:text-[#1A241E]"
              >
                <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
                {accessibleBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setLang(lang === 'lo' ? 'en' : 'lo')}
              className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'EN' : 'ລາວ'}</span>
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              <span>{lang === 'lo' ? (isFullscreen ? 'ອອກເຕັມຈໍ' : 'ເຕັມຈໍ') : isFullscreen ? 'Exit' : 'Fullscreen'}</span>
            </button>
            {inDetachedWindow && (
              <button
                type="button"
                onClick={() => closeDetachedWindow(detachedKey)}
                className="h-8 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ປິດໜ້າຈໍແຍກ' : 'Close'}</span>
              </button>
            )}
          </div>
        </header>
      )}
      {oneHourPrepAlerts.total > 0 && (
        <div className="bg-amber-50 border-2 border-amber-400 rounded-xl px-4 py-3 flex items-start gap-3 text-amber-950 shadow-xs">
          <Bell className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 animate-pulse" />
          <div className="text-xs space-y-2 flex-1">
            <div className="font-bold text-sm">
              {lang === 'lo'
                ? `🔔 ເຖິງເວລາແຈ້ງເຕືອນປຸງແຕ່ງອາຫານໂຕະຈອງລ່ວງໜ້າ (${oneHourPrepAlerts.total} ລາຍການ)`
                : `🔔 Advance Reservation Prep Window Alert (${oneHourPrepAlerts.total} pre-order(s) due for prep)`}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              {oneHourPrepAlerts.ticketAlerts.map(({ ticket, info }) => (
                <span key={ticket.id} className="px-2 py-1 rounded bg-white border border-amber-300">
                  {labelTableName(lang, ticket.tableName)} · {ticket.reservationTime || ''} (
                  {info.minsUntilArrival > 0
                    ? lang === 'lo'
                      ? `ອີກ ${info.minsUntilArrival} ນາທີ · ກ່ອນ ${info.leadMinutes} ນທ`
                      : `in ${info.minsUntilArrival}m · ${info.leadMinutes}m window`
                    : lang === 'lo'
                      ? 'ຮອດເວລາແລ້ວ'
                      : 'Now'}
                  )
                </span>
              ))}
              {oneHourPrepAlerts.pendingResAlerts.map(({ res, minsUntil, leadMinutes }) => (
                <div
                  key={res.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded bg-white border border-amber-300"
                >
                  <span>
                    {labelTableName(lang, res.tableName)} ({res.guestName}) · {res.time} (
                    {minsUntil !== null && minsUntil > 0
                      ? lang === 'lo'
                        ? `ອີກ ${minsUntil} ນທ · ກ່ອນ ${leadMinutes} ນທ`
                        : `in ${minsUntil}m`
                      : lang === 'lo'
                        ? 'ຮອດເວລາແລ້ວ'
                        : 'Now'}
                    )
                  </span>
                  {(can('kds', 'edit') || can('tables', 'edit')) && (
                    <button
                      type="button"
                      onClick={() => void fireReservationPreOrderToKitchen(res)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວດຽວນີ້' : 'Send Now'}</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {overdueActiveCount > 0 && (
        <div className="bg-red-50 border border-red-300 rounded-xl px-4 py-3 flex items-center gap-3 text-red-900">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          <div className="text-xs font-bold">
            {lang === 'lo'
              ? `⏰ ແຈ້ງເຕືອນຄົວ/ບາ: ມີ ${overdueActiveCount} ອໍເດີກາຍເວລາປຸງແຕ່ງຄາດໝາຍແລ້ວ! ກະລຸນາກວດສອບສົ່ງອອກ ແລະ ກົດ "ສຳເລັດ / ພ້ອມເສີບ" ໃຫ້ລູກຄ້າ.`
              : `⏰ Kitchen/Bar Alert: ${overdueActiveCount} ticket(s) exceeded expected prep time! Please serve and mark Ready.`}
          </div>
        </div>
      )}

      {/* Station Tabs with Top-Right Corner Item Quantity Badges */}
      <div className="surface-card rounded-2xl p-4 pt-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          {(['all', 'kitchen', 'bar_dessert', 'bar', 'dessert'] as const).map((st) => {
            const count = stationSummaries[st].totalQty;
            const active = stationFilter === st;
            const StIcon =
              st === 'all' ? ChefHat : st === 'kitchen' ? Utensils : st === 'dessert' ? Sparkles : Coffee;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStationFilter(st)}
                className={`inline-flex items-center gap-1.5 xl:gap-2 px-3 xl:px-3.5 py-2 rounded-xl text-[11px] xl:text-xs font-semibold cursor-pointer transition-all whitespace-nowrap ${
                  active
                    ? 'btn-primary-grad text-white shadow-sm'
                    : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E] border border-[#E5DFD3]/70'
                }`}
              >
                <StIcon className="w-3.5 h-3.5 shrink-0" />
                <span>{stationLabel(st)}</span>
                <span
                  className={`min-w-[18px] h-[18px] px-1.5 rounded-full inline-flex items-center justify-center font-mono-num text-[10px] font-bold shrink-0 ${
                    active
                      ? 'bg-white/20 text-white'
                      : count > 0
                        ? 'bg-amber-600 text-white'
                        : 'bg-[#E5DFD3] text-[#526056]'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!standalone && (
            <>
              <button
                type="button"
                onClick={() => openScreenModal('kds_kitchen')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#C7DFCE] bg-[#F4F9F5] text-[#14532D] text-xs font-semibold hover:bg-[#EAF7EE] cursor-pointer"
                title={lang === 'lo' ? 'ເປີດໜ້າຈໍຄົວແຍກ (ສາຍ HDMI/USB ຫຼື QR)' : 'Open dedicated Kitchen display'}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຈໍຄົວແຍກ' : 'Kitchen Screen'}</span>
              </button>
              <button
                type="button"
                onClick={() => openScreenModal('kds_bar')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#C7DFCE] bg-[#F4F9F5] text-[#14532D] text-xs font-semibold hover:bg-[#EAF7EE] cursor-pointer"
                title={lang === 'lo' ? 'ເປີດໜ້າຈໍບາ & ຂອງຫວານແຍກ (ສາຍ HDMI/USB ຫຼື QR)' : 'Open dedicated Bar & Dessert display'}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ຈໍບາ & ຂອງຫວານ' : 'Bar & Dessert Screen'}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => {
              const nextMuted = !soundMuteNewOrder;
              setSoundMuteNewOrder(nextMuted);
              if (!nextMuted) {
                void unlockSoundAudio().then(() => {
                  playNewOrderSound(lang, undefined, { force: true });
                });
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
              soundMuteNewOrder
                ? 'bg-white border-[#E5DFD3] text-[#526056]'
                : 'bg-[#EAF7EE] border-[#AED8BC] text-[#14532D]'
            }`}
          >
            {soundMuteNewOrder ? <BellOff className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
            <span>{lang === 'lo' ? (soundMuteNewOrder ? 'ປິດສຽງອໍເດີ' : 'ສຽງອໍເດີເຂົ້າ') : soundMuteNewOrder ? 'Order Muted' : 'Order Sound'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextMuted = !soundMuteReady;
              setSoundMuteReady(nextMuted);
              if (!nextMuted) {
                void unlockSoundAudio().then(() => {
                  playOrderReadySound(lang, undefined, { force: true });
                });
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
              soundMuteReady
                ? 'bg-white border-[#E5DFD3] text-[#526056]'
                : 'bg-amber-50 border-amber-300 text-amber-900'
            }`}
          >
            {soundMuteReady ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{lang === 'lo' ? (soundMuteReady ? 'ປິດສຽງພ້ອມເສີບ' : 'ສຽງພ້ອມເສີບ') : soundMuteReady ? 'Ready Muted' : 'Ready Sound'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void unlockSoundAudio().then(() => {
                playOrderReadySound(
                  lang,
                  lang === 'lo' ? 'ທົດສອບສຽງແຈ້ງເຕືອນຄົວ' : 'Kitchen alert sound test',
                  { force: true },
                );
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E5DFD3] bg-white text-xs font-semibold text-[#1A241E] hover:bg-[#FAF7F2] cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#14532D]" />
            <span>{lang === 'lo' ? 'ທົດສອບສຽງ' : 'Test Sound'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCompleted(!showCompleted)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer ${
              showCompleted
                ? 'btn-primary-grad text-white border-transparent shadow-sm'
                : 'surface-soft text-[#1A241E]'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>
              {showCompleted
                ? lang === 'lo'
                  ? 'ກຳລັງເບິ່ງ: ສຳເລັດແລ້ວ'
                  : 'Viewing: Ready'
                : lang === 'lo'
                  ? 'ສະແດງລາຍການທີ່ສຳເລັດ'
                  : 'Show Completed'}
            </span>
          </button>
        </div>
      </div>

      {/* Station Total Summary Boxes (Header Counter + Aggregated Item Quantities) */}
      <div
        className={`grid ${
          visibleSummaryStations.length === 3
            ? 'grid-cols-1 md:grid-cols-3'
            : visibleSummaryStations.length === 2
              ? 'grid-cols-1 md:grid-cols-2'
              : 'grid-cols-1'
        } gap-3 xl:gap-4`}
      >
        {visibleSummaryStations.map((st) => {
          const sum = stationSummaries[st];
          const StIcon = st === 'kitchen' ? Utensils : st === 'bar' ? Coffee : Sparkles;
          return (
            <div key={st} className="surface-card rounded-2xl min-w-0 overflow-hidden">
              <div className="px-3 py-1.5 bg-gradient-to-r from-[#F4EFE6] to-[#FAF7F2] border-b border-[#E5DFD3] flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1A241E] min-w-0">
                  <StIcon className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                  <span className="truncate">{stationLabel(st)}</span>
                  <span className="text-[11px] font-mono-num font-normal text-[#526056] shrink-0">
                    ({sum.ticketCount})
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-[#14532D] text-white font-mono-num text-[10px] font-bold shrink-0 whitespace-nowrap">
                  {lang === 'lo' ? `ລວມ ${sum.totalQty}` : `Total ${sum.totalQty}`}
                </span>
              </div>
              <div className="p-2">
                {sum.byItem.length === 0 ? (
                  <div className="text-[11px] text-[#526056] text-center py-0.5">
                    {lang === 'lo' ? 'ບໍ່ມີລາຍການ' : 'No items'}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {sum.byItem.map((entry) => (
                      <div
                        key={entry.label}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md surface-soft text-[11px]"
                      >
                        <span className="font-mono-num font-bold text-[#14532D]">{entry.qty}x</span>
                        <span className="font-medium text-[#1A241E]">{entry.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Calm Collapsible Future Reservation Holds (Waiting until alertMinutesBefore window) */}
      {futureReservationHolds.length > 0 && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowFutureHolds((v) => !v)}
            className="w-full px-3.5 py-2 bg-[#FAF7F2] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#F3EDE2]"
          >
            <span className="text-xs font-bold text-[#1A241E] inline-flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#14532D]" />
              <span>
                {lang === 'lo'
                  ? `📅 ລາຍການຈອງລ່ວງໜ້າ (ລໍຖ້າເຖິງເວລາປຸງແຕ່ງ: ${futureReservationHolds.length})`
                  : `📅 Advance Reservations Held for Future Time (${futureReservationHolds.length})`}
              </span>
            </span>
            {showFutureHolds ? (
              <ChevronUp className="w-4 h-4 text-[#526056]" />
            ) : (
              <ChevronDown className="w-4 h-4 text-[#526056]" />
            )}
          </button>

          {showFutureHolds && (
            <div className="p-2.5 flex flex-wrap items-start gap-2.5 border-t border-[#E5DFD3]">
              {futureReservationHolds.map(({ res: r, minsUntil, leadMinutes }) => {
                const filteredItems = (r.preOrderItems || []).filter((it) =>
                  matchesStationFilter(it.station, stationFilter),
                );
                const preOrderQty = filteredItems.reduce((s, it) => s + (it.qty || 0), 0);
                return (
                  <div
                    key={r.id}
                    className="w-full sm:w-[265px] xl:w-[275px] max-w-full bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-2 space-y-1.5 min-w-0 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-mono-num font-bold text-[#14532D] truncate">
                          {r.reservationNumber} · {labelTableName(lang, r.tableName)}
                        </div>
                        <div className="text-[11px] font-bold text-[#1A241E] truncate">
                          👤 {r.guestName} · 👥 {r.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {preOrderQty > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#14532D] text-white font-mono-num text-[10px] font-bold whitespace-nowrap">
                            {lang === 'lo' ? `ລວມ ${preOrderQty}` : `${preOrderQty}`}
                          </span>
                        )}
                        <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] text-[#526056] text-[10px] font-bold whitespace-nowrap">
                          {r.status === 'confirmed'
                            ? lang === 'lo'
                              ? 'ຢືນຢັນແລ້ວ'
                              : 'Confirmed'
                            : lang === 'lo'
                              ? 'ລໍຖ້າຢືນຢັນ'
                              : 'Pending'}
                        </span>
                      </div>
                    </div>

                    <div className="text-[10.5px] font-mono-num text-[#526056] flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[#1A241E] font-bold">
                        📅 {formatDateDMY(r.date)} · {r.time}
                      </span>
                      <span>
                        ⏳ {leadMinutes}m{minsUntil && minsUntil > 0 ? ` (${minsUntil}m)` : ''}
                      </span>
                    </div>

                    <div className="border-t border-[#E5DFD3] pt-1 space-y-0.5">
                      {filteredItems.map((it) => (
                        <div key={it.lineId} className="text-[11px] flex items-center justify-between gap-1">
                          <span className="truncate">
                            <strong className="font-mono-num text-[#14532D]">{it.qty}x</strong>{' '}
                            {lang === 'lo' ? it.nameLo : it.name}
                          </span>
                          <span className="text-[9.5px] text-[#526056] uppercase shrink-0">{labelStation(lang, it.station)}</span>
                        </div>
                      ))}
                    </div>

                    {(can('kds', 'edit') || can('tables', 'edit')) && (
                      <div className="pt-0.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void fireReservationPreOrderToKitchen(r)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-[10.5px] font-bold hover:bg-emerald-50 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວກ່ອນເວລາ' : 'Send to KDS Early'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tickets.length === 0 ? (
        <div className="surface-card rounded-2xl p-8 text-center text-sm text-[#526056]">
          {lang === 'lo' ? 'ບໍ່ມີອໍເດີຄ້າງໃນສະຖານີນີ້' : 'No tickets in this station queue.'}
        </div>
      ) : (
        <div className="flex flex-wrap items-start gap-2.5">
          {tickets.map((t) => {
            const timing = getTicketTimingInfo(t, products, nowMs);
            const totalTicketQty = t.items.reduce((s, it) => s + (it.qty || 0), 0);
            return (
              <div
                key={t.id}
                className={`w-full sm:w-[265px] xl:w-[275px] max-w-full surface-card rounded-2xl overflow-hidden flex flex-col min-w-0 ${
                  timing.isOverdue
                    ? 'border-red-400 ring-1 ring-red-200'
                    : timing.isWithinOneHourAlert
                      ? 'border-amber-400 ring-1 ring-amber-200'
                      : ''
                }`}
              >
                <div
                  className={`px-2.5 py-1.5 border-b flex items-center justify-between gap-1.5 min-w-0 ${
                    timing.isOverdue
                      ? 'bg-red-50 border-red-200'
                      : timing.isWithinOneHourAlert
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-[#FAF7F2] border-[#E5DFD3]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-xs font-bold text-[#1A241E] truncate">
                        {labelTableName(lang, t.tableName)}
                      </span>
                      <span className="px-1 py-0.5 rounded bg-white border border-[#E5DFD3] text-[9px] font-bold uppercase text-[#526056] shrink-0">
                        {labelStation(lang, t.station)}
                      </span>
                      {t.items.some((it) => it.isAddOn) && (
                        <span className="px-1 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-bold whitespace-nowrap shrink-0">
                          {lang === 'lo' ? 'ເພີ່ມ' : 'Add'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] font-mono-num font-semibold text-[#14532D] truncate">
                      {t.ticketNumber} · {t.orderNumber}
                    </div>
                  </div>
                  <div className="shrink-0 flex items-center gap-1">
                    <div
                      className={`text-[10px] font-mono-num font-bold flex items-center gap-0.5 whitespace-nowrap ${
                        timing.isOverdue
                          ? 'text-red-700'
                          : timing.isWaitingFutureWindow
                            ? 'text-indigo-700'
                            : 'text-amber-700'
                      }`}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      {timing.isScheduled && timing.isWaitingFutureWindow
                        ? lang === 'lo'
                          ? `${timing.minsUntilArrival}ນ.`
                          : `${timing.minsUntilArrival}m`
                        : lang === 'lo'
                          ? `${timing.minsAgo}/${timing.expectedMins}ນ.`
                          : `${timing.minsAgo}/${timing.expectedMins}m`}
                    </div>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#14532D] text-white text-[9.5px] font-bold font-mono-num whitespace-nowrap">
                      {lang === 'lo' ? `${totalTicketQty}` : `${totalTicketQty}`}
                    </span>
                  </div>
                </div>

                {timing.isScheduled && (
                  <div className="px-2.5 py-1 bg-indigo-50 border-b border-indigo-200 text-[10px] flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 font-mono-num">
                    <span className="text-indigo-950 font-bold">
                      📅 {t.reservationDate ? formatDateDMY(t.reservationDate) : ''} {t.reservationTime || ''}
                      {t.guestCount ? ` · 👥 ${t.guestCount}` : ''}
                    </span>
                    <span className="text-[#526056]">
                      🕒 {formatDateTime(t.bookedAtMs || t.createdAtMs, lang)}
                    </span>
                  </div>
                )}

                {timing.isWithinOneHourAlert && (
                  <div className="px-2.5 py-1 bg-amber-500 text-white text-[10px] font-bold flex items-center gap-1">
                    <Bell className="w-3 h-3 shrink-0" />
                    <span className="truncate">
                      {lang === 'lo'
                        ? `🔔 ໃກ້ເວລາ (${timing.minsUntilArrival > 0 ? `${timing.minsUntilArrival}ນທ` : 'ຮອດແລ້ວ'})`
                        : `🔔 Alert (${timing.leadMinutes}m)`}
                    </span>
                  </div>
                )}

                {timing.isWaitingFutureWindow && (
                  <div className="px-2.5 py-1 bg-indigo-100 text-indigo-950 text-[10px] font-semibold">
                    {lang === 'lo'
                      ? `⏳ ແຈ້ງເຕືອນກ່ອນ ${timing.leadMinutes} ນທ`
                      : `⏳ Held until ${timing.leadMinutes}m before`}
                  </div>
                )}

                {timing.isOverdue && (
                  <div className="px-2.5 py-1 bg-red-600 text-white text-[10px] font-bold flex items-center justify-between">
                    <span className="truncate">
                      {lang === 'lo'
                        ? `⏰ ກາຍເວລາ (+${timing.minsAgo - timing.expectedMins}ນທ)`
                        : `⏰ Overdue (+${timing.minsAgo - timing.expectedMins}m)`}
                    </span>
                  </div>
                )}

                <div className="px-2.5 py-1.5 space-y-1">
                  {t.items.map((it, idx) => (
                    <div key={idx} className="border-b border-[#E5DFD3]/50 pb-1 last:border-0 last:pb-0">
                      <div className="text-xs font-bold text-[#1A241E] leading-snug flex items-baseline justify-between gap-1">
                        <span className="min-w-0">
                          <span className="font-mono-num text-[#14532D] mr-1">{it.qty}x</span>
                          <span>{lang === 'lo' ? it.nameLo : it.name}</span>
                          {it.modifiersText && (
                            <span className="font-normal text-[10.5px] text-[#526056] ml-1">({it.modifiersText})</span>
                          )}
                        </span>
                        {it.isAddOn && (
                          <span className="px-1 py-0.2 rounded bg-amber-100 text-amber-800 text-[9px] font-bold shrink-0">
                            {lang === 'lo' ? 'ເພີ່ມ' : 'Add'}
                          </span>
                        )}
                      </div>
                      {it.note && <div className="text-[10.5px] text-amber-700 font-semibold leading-tight pl-3.5">* {it.note}</div>}
                    </div>
                  ))}
                </div>

                <div className="px-2.5 py-1.5 border-t border-[#E5DFD3] bg-[#FAF7F2]/60 flex items-center justify-between gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await updateKitchenTicketStatus(t, t.status, true);
                      setPrintModal({
                        kind: 'kitchen_ticket',
                        title: `${labelStation(lang, t.station)} · ${t.ticketNumber}`,
                        ticket: t,
                      });
                    }}
                    className="px-2 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[10.5px] font-semibold text-[#1A241E] hover:bg-[#FAF7F2] inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Printer className="w-3 h-3" />
                    <span>{t.printed ? (lang === 'lo' ? 'ພິມແລ້ວ' : 'Printed') : lang === 'lo' ? 'ພິມ' : 'Print'}</span>
                  </button>

                  {t.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void updateKitchenTicketStatus(t, 'preparing')}
                        className="flex-1 py-1 px-1.5 rounded-lg bg-amber-600 text-white text-[10.5px] font-bold hover:bg-amber-700 cursor-pointer whitespace-nowrap"
                      >
                        {lang === 'lo' ? 'ກຳລັງເຮັດ' : 'Start'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCompleteTicket(t)}
                        className="flex-1 py-1 px-1.5 rounded-lg bg-[#14532D] text-white text-[10.5px] font-bold hover:bg-[#166534] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{lang === 'lo' ? 'ພ້ອມເສີບ' : 'Ready'}</span>
                      </button>
                    </>
                  )}

                  {t.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => void handleCompleteTicket(t)}
                      className="flex-1 py-1 px-2 rounded-lg bg-[#14532D] text-white text-[10.5px] font-bold hover:bg-[#166534] inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>{lang === 'lo' ? 'ພ້ອມເສີບ' : 'Mark Ready'}</span>
                    </button>
                  )}

                  {t.status === 'ready' && (
                    <span className="text-[10.5px] font-bold text-[#15803D] px-2">
                      {lang === 'lo' ? 'ສຳເລັດແລ້ວ' : 'Completed'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

