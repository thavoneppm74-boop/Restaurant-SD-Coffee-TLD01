import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Globe,
  Maximize2,
  Minimize2,
  QrCode,
  Sparkles,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { labelTableName, labelTableZone } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { PublicTable, TableStatus } from '../types/cafe';
import { sortTablesByZoneAndNumber } from '../utils/cafeMath';
import { getShareableBaseUrl, type ShareScreenKey } from '../utils/displayLinks';
import { BrandLogo } from './BrandLogo';

export function LiveTableBoardView({
  inDetachedWindow = false,
  detachedKey = 'tables_tv',
}: {
  inDetachedWindow?: boolean;
  detachedKey?: ShareScreenKey;
} = {}) {
  const {
    lang,
    setLang,
    branches,
    publicTables,
    settings,
    displayBranchId,
    effectiveBranchId,
    detectedLanOrigins,
    accessStatus,
    can,
    exitDisplayScreen,
    closeDetachedWindow,
  } = useCafe();

  const activeBranches = useMemo(() => branches.filter((b) => b.isActive !== false), [branches]);
  const resolvedDefaultBranch = useMemo(() => {
    if (displayBranchId) return displayBranchId;
    if (effectiveBranchId) return effectiveBranchId;
    return activeBranches[0]?.id || 'branch_vte';
  }, [activeBranches, displayBranchId, effectiveBranchId]);

  const [manualBranchSelected, setManualBranchSelected] = useState(false);
  const [branchId, setBranchId] = useState<string>(resolvedDefaultBranch);
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!manualBranchSelected && resolvedDefaultBranch && branchId !== resolvedDefaultBranch) {
      setBranchId(resolvedDefaultBranch);
    }
  }, [branchId, manualBranchSelected, resolvedDefaultBranch]);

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

  const orderPageUrl = useMemo(() => {
    return `${getShareableBaseUrl(undefined, detectedLanOrigins[0])}/?order=1`;
  }, [detectedLanOrigins]);

  useEffect(() => {
    if (!qrCanvasRef.current) return;
    QRCode.toCanvas(
      qrCanvasRef.current,
      orderPageUrl,
      {
        width: 84,
        margin: 1,
        color: { dark: '#14532D', light: '#FFFFFF' },
        errorCorrectionLevel: 'M',
      },
      () => {},
    );
  }, [orderPageUrl]);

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

  const branchTables = useMemo(
    () => sortTablesByZoneAndNumber(publicTables.filter((t) => !branchId || t.branchId === branchId)),
    [branchId, publicTables],
  );

  const zones = useMemo(() => {
    const map = new Map<string, { zone: string; zoneLo?: string }>();
    for (const t of branchTables) {
      const key = t.zone.trim();
      if (!map.has(key)) map.set(key, { zone: t.zone, zoneLo: t.zoneLo });
    }
    return Array.from(map.entries()).map(([key, val]) => ({ key, ...val }));
  }, [branchTables]);

  const filteredTables = useMemo(
    () => (zoneFilter === 'all' ? branchTables : branchTables.filter((t) => t.zone.trim() === zoneFilter)),
    [branchTables, zoneFilter],
  );

  const groupedByZone = useMemo(() => {
    const groups = new Map<string, { label: string; tables: PublicTable[] }>();
    for (const t of filteredTables) {
      const key = t.zone.trim();
      if (!groups.has(key)) {
        groups.set(key, {
          label: labelTableZone(lang, t.zone, t.zoneLo),
          tables: [],
        });
      }
      groups.get(key)!.tables.push(t);
    }
    return Array.from(groups.entries());
  }, [filteredTables, lang]);

  const counts = useMemo(() => {
    let available = 0;
    let occupied = 0;
    let reserved = 0;
    let other = 0;
    for (const t of branchTables) {
      if (t.status === 'available') available++;
      else if (t.status === 'occupied') occupied++;
      else if (t.status === 'reserved') reserved++;
      else other++;
    }
    return { available, occupied, reserved, other, total: branchTables.length };
  }, [branchTables]);

  const statusMeta = (status: TableStatus) => {
    switch (status) {
      case 'available':
        return {
          cardCls: 'border-emerald-400 bg-gradient-to-br from-emerald-50 to-white ring-2 ring-emerald-500/20',
          badgeCls: 'bg-[#15803D] text-white',
          label: lang === 'lo' ? 'ຫວ່າງ · ພ້ອມນັ່ງ' : 'Available',
        };
      case 'occupied':
        return {
          cardCls: 'border-amber-300 bg-amber-50/80',
          badgeCls: 'bg-amber-600 text-white',
          label: lang === 'lo' ? 'ມີລູກຄ້າແລ້ວ' : 'Occupied',
        };
      case 'reserved':
        return {
          cardCls: 'border-indigo-300 bg-indigo-50/80',
          badgeCls: 'bg-indigo-700 text-white',
          label: lang === 'lo' ? 'ຈອງແລ້ວ' : 'Reserved',
        };
      case 'billing':
        return {
          cardCls: 'border-rose-300 bg-rose-50/80',
          badgeCls: 'bg-rose-600 text-white',
          label: lang === 'lo' ? 'ກຳລັງຄິດເງິນ' : 'Billing',
        };
      case 'cleaning':
        return {
          cardCls: 'border-sky-300 bg-sky-50/80',
          badgeCls: 'bg-sky-600 text-white',
          label: lang === 'lo' ? 'ກຳລັງອະນາໄມ' : 'Cleaning',
        };
    }
  };

  const activeBranch = activeBranches.find((b) => b.id === branchId);
  const storeName = (lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName) || 'Restaurant and SD Coffee TLD';

  return (
    <div ref={containerRef} className="min-h-screen bg-[#FAF7F2] text-[#1A241E] flex flex-col">
      {/* Header */}
      <header className="px-4 sm:px-6 py-3.5 bg-gradient-to-r from-[#14532D] to-[#1D6A3B] text-white flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          {!inDetachedWindow && accessStatus === 'ready' && (can('tables', 'view') || can('pos', 'view')) && (
            <button
              type="button"
              onClick={exitDisplayScreen}
              className="h-9 px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
              title={lang === 'lo' ? 'ກັບຄືນໜ້າຫຼັກ' : 'Back to App'}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{lang === 'lo' ? 'ກັບຄືນ' : 'Back'}</span>
            </button>
          )}
          <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
            <BrandLogo className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold tracking-tight truncate">{storeName}</h1>
            <div className="text-xs text-emerald-100 flex items-center gap-2 truncate">
              <Utensils className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'lo' ? 'ຈໍສະແດງໂຕະຫວ່າງພາຍໃນຮ້ານ (ອັບເດດສົດ)' : 'In-Store Live Table Availability'}</span>
              {activeBranch && <span>· {lang === 'lo' ? activeBranch.nameLo : activeBranch.name}</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeBranches.length > 1 && (
            <select
              value={branchId}
              onChange={(e) => {
                setManualBranchSelected(true);
                setBranchId(e.target.value);
                setZoneFilter('all');
              }}
              className="h-9 px-2.5 rounded-lg bg-white/15 border border-white/25 text-white text-xs font-semibold focus:outline-none [&>option]:text-[#1A241E]"
            >
              {activeBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 text-xs font-mono-num">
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
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{lang === 'lo' ? (isFullscreen ? 'ອອກເຕັມຈໍ' : 'ເຕັມຈໍ TV') : isFullscreen ? 'Exit' : 'TV Fullscreen'}</span>
          </button>

          {inDetachedWindow && (
            <button
              type="button"
              onClick={() => closeDetachedWindow(detachedKey)}
              className="h-9 px-3 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ປິດຈໍ TV' : 'Close'}</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto space-y-5">
        {/* Live Counters + Scan to Book */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-[#14532D]">{lang === 'lo' ? 'ໂຕະຫວ່າງພ້ອມນັ່ງ' : 'Available Now'}</div>
              <div className="text-3xl font-extrabold font-mono-num text-[#15803D] mt-1">{counts.available}</div>
            </div>
            <CheckCircle2 className="w-8 h-8 text-[#15803D]" />
          </div>

          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-amber-900">{lang === 'lo' ? 'ມີລູກຄ້າແລ້ວ' : 'Occupied'}</div>
              <div className="text-3xl font-extrabold font-mono-num text-amber-700 mt-1">{counts.occupied}</div>
            </div>
            <Users className="w-8 h-8 text-amber-600" />
          </div>

          <div className="bg-indigo-50 border border-indigo-300 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-indigo-900">{lang === 'lo' ? 'ຈອງລ່ວງໜ້າ' : 'Reserved'}</div>
              <div className="text-3xl font-extrabold font-mono-num text-indigo-700 mt-1">{counts.reserved}</div>
            </div>
            <Clock className="w-8 h-8 text-indigo-600" />
          </div>

          <div className="bg-sky-50 border border-sky-300 rounded-2xl p-4 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-sky-900">{lang === 'lo' ? 'ກຽມໂຕະ / ຄິດເງິນ' : 'Cleaning / Billing'}</div>
              <div className="text-3xl font-extrabold font-mono-num text-sky-700 mt-1">{counts.other}</div>
            </div>
            <Sparkles className="w-8 h-8 text-sky-600" />
          </div>

          <div className="col-span-2 lg:col-span-1 bg-white border border-[#E5DFD3] rounded-2xl p-3 flex items-center gap-3">
            <canvas ref={qrCanvasRef} className="w-[70px] h-[70px] rounded-lg border border-[#DCE6DE] shrink-0" />
            <div className="min-w-0 text-[11px] leading-snug">
              <div className="font-bold text-[#14532D] flex items-center gap-1">
                <QrCode className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'lo' ? 'ຈອງ/ສັ່ງດ້ວຍມືຖື' : 'Scan to Book'}</span>
              </div>
              <div className="text-[#526056] mt-0.5">
                {lang === 'lo' ? 'ສະແກນ QR ເພື່ອຈອງໂຕະ ຫຼື ເບິ່ງເມນູ' : 'Scan QR to book a table or browse menu'}
              </div>
            </div>
          </div>
        </div>

        {/* Zone Filter Bar */}
        {zones.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setZoneFilter('all')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                zoneFilter === 'all' ? 'bg-[#14532D] text-white shadow-sm' : 'bg-white border border-[#E5DFD3] text-[#526056]'
              }`}
            >
              {lang === 'lo' ? 'ທຸກໂຊນ' : 'All Zones'} ({branchTables.length})
            </button>
            {zones.map((z) => (
              <button
                key={z.key}
                type="button"
                onClick={() => setZoneFilter(z.key)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                  zoneFilter === z.key ? 'bg-[#14532D] text-white shadow-sm' : 'bg-white border border-[#E5DFD3] text-[#526056]'
                }`}
              >
                {labelTableZone(lang, z.zone, z.zoneLo)}
              </button>
            ))}
          </div>
        )}

        {/* Live Table Grid by Zone */}
        {groupedByZone.length === 0 ? (
          <div className="bg-white border border-[#E5DFD3] rounded-3xl p-12 text-center text-sm text-[#526056]">
            {lang === 'lo' ? 'ຍັງບໍ່ມີຂໍ້ມູນໂຕະໃນສາຂານີ້' : 'No tables configured for this branch.'}
          </div>
        ) : (
          <div className="space-y-5">
            {groupedByZone.map(([zoneKey, group]) => (
              <section key={zoneKey} className="bg-white border border-[#E5DFD3] rounded-3xl p-4 sm:p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-[#E5DFD3] pb-2.5">
                  <h2 className="text-sm font-bold text-[#14532D] uppercase tracking-wide">{group.label}</h2>
                  <span className="text-xs font-mono-num font-bold text-[#15803D]">
                    {lang === 'lo'
                      ? `ຫວ່າງ ${group.tables.filter((t) => t.status === 'available').length} / ${group.tables.length} ໂຕະ`
                      : `${group.tables.filter((t) => t.status === 'available').length} / ${group.tables.length} Available`}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                  {group.tables.map((t) => {
                    const meta = statusMeta(t.status);
                    return (
                      <div
                        key={t.id}
                        className={`rounded-2xl border-2 p-4 flex flex-col justify-between gap-3 transition-all ${meta.cardCls}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-mono-num font-bold text-[#526056]">{t.code}</div>
                            <div className="text-base sm:text-lg font-extrabold text-[#1A241E] truncate">
                              {labelTableName(lang, t.name, t.nameLo)}
                            </div>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-[#E5DFD3] text-[11px] font-mono-num font-bold text-[#1A241E] shrink-0">
                            <Users className="w-3 h-3 text-[#14532D]" />
                            {t.seats}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <span className={`inline-block w-full text-center px-2.5 py-1.5 rounded-xl text-xs font-bold ${meta.badgeCls}`}>
                            {meta.label}
                          </span>
                          {t.status === 'reserved' && t.reservedTime && (
                            <div className="text-[11px] font-mono-num font-semibold text-indigo-900 text-center">
                              🕒 {t.reservedTime}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
