import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock, Landmark, Maximize2, Minimize2, QrCode, X } from 'lucide-react';
import { labelPaymentMethod } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { convertCurrency, formatMoney, formatTimeHM, toLocalYMD } from '../utils/cafeMath';
import type { ShareScreenKey } from '../utils/displayLinks';
import { BrandLogo } from './BrandLogo';

export function BankTransfersDisplayView({
  inDetachedWindow = false,
  detachedKey = 'bank_transfers',
}: {
  inDetachedWindow?: boolean;
  detachedKey?: ShareScreenKey;
} = {}) {
  const {
    lang,
    setLang,
    displayCurrency,
    branches,
    accessibleBranches,
    isSingleBranchRestricted,
    settings,
    displayBranchId,
    effectiveBranchId,
    payments,
    orders,
    onlineOrders,
    accessStatus,
    exitDisplayScreen,
    closeDetachedWindow,
  } = useCafe();

  const visibleBranches = accessStatus === 'ready' ? accessibleBranches : branches;
  const resolvedAutoBranch = useMemo(() => {
    if (isSingleBranchRestricted && effectiveBranchId) return effectiveBranchId;
    if (displayBranchId) return displayBranchId;
    if (effectiveBranchId) return effectiveBranchId;
    return visibleBranches[0]?.id || 'all';
  }, [displayBranchId, effectiveBranchId, isSingleBranchRestricted, visibleBranches]);

  const [branchId, setBranchId] = useState<string>(resolvedAutoBranch);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setBranchId(resolvedAutoBranch);
  }, [resolvedAutoBranch]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 5000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      const targetDoc = containerRef.current?.ownerDocument || document;
      if (!targetDoc.fullscreenElement) {
        await (containerRef.current || targetDoc.documentElement).requestFullscreen?.();
      } else {
        await targetDoc.exitFullscreen?.();
      }
    } catch {
      // ignore fullscreen restrictions
    }
  };

  const todayYmd = toLocalYMD();

  const transferEntries = useMemo(() => {
    const inBr = (bId: string) => branchId === 'all' || !branchId || bId === branchId;
    const payRows = payments
      .filter((p) => inBr(p.branchId) && (p.method === 'bank_transfer' || p.method === 'qr') && toLocalYMD(p.createdAtMs) === todayYmd)
      .map((p) => {
        const linkedOrd = orders.find((o) => o.id === p.orderId);
        return {
          id: `pay_${p.id}`,
          createdAtMs: p.createdAtMs,
          orderNumber: p.orderNumber || linkedOrd?.orderNumber || '-',
          tableOrCustomer: linkedOrd?.tableName || linkedOrd?.customerName || (lang === 'lo' ? 'ລູກຄ້າໜ້າຮ້ານ' : 'Walk-in'),
          method: p.method,
          amount: p.amount,
          currency: p.currency,
          baseAmount: Number(p.baseAmount) || convertCurrency(p.amount, p.currency, settings.baseCurrency, settings.exchangeRates),
          reference: p.reference || '',
          verified: p.status === 'verified',
          source: 'pos' as const,
        };
      });

    const onlineRows = onlineOrders
      .filter(
        (oo) =>
          inBr(oo.branchId) &&
          (oo.paymentMethod === 'bank_transfer' || oo.paymentMethod === 'qr') &&
          oo.status !== 'cancelled' &&
          toLocalYMD(oo.createdAtMs) === todayYmd &&
          (!oo.linkedOrderId || !payments.some((p) => p.orderId === oo.linkedOrderId && (p.method === 'bank_transfer' || p.method === 'qr'))),
      )
      .map((oo) => ({
        id: `onl_${oo.id}`,
        createdAtMs: oo.createdAtMs,
        orderNumber: oo.orderNumber,
        tableOrCustomer: `${oo.customerName}${oo.customerPhone ? ` · ${oo.customerPhone}` : ''}`,
        method: oo.paymentMethod,
        amount: oo.netTotal,
        currency: oo.currency,
        baseAmount: convertCurrency(oo.netTotal, oo.currency, settings.baseCurrency, oo.exchangeRatesSnapshot),
        reference: oo.paymentReference || '',
        verified: oo.paymentStatus === 'verified',
        source: 'online' as const,
      }));

    return [...payRows, ...onlineRows].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [branchId, lang, onlineOrders, orders, payments, settings.baseCurrency, settings.exchangeRates, todayYmd]);

  const verifiedBaseTotal = useMemo(
    () => transferEntries.filter((e) => e.verified).reduce((s, e) => s + e.baseAmount, 0),
    [transferEntries],
  );
  const pendingBaseTotal = useMemo(
    () => transferEntries.filter((e) => !e.verified).reduce((s, e) => s + e.baseAmount, 0),
    [transferEntries],
  );

  const fmtDisp = (baseAmt: number) =>
    formatMoney(convertCurrency(baseAmt, settings.baseCurrency, displayCurrency, settings.exchangeRates), displayCurrency);

  const storeTitle = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-gradient-to-br from-[#0F172A] via-[#0F2922] to-[#14532D] text-white flex flex-col"
    >
      <header className="px-5 py-3.5 border-b border-white/15 bg-black/25 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandLogo size="md" bare />
          <div>
            <div className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Landmark className="w-5 h-5 text-emerald-300" />
              <span>{lang === 'lo' ? 'ຈໍເງິນໂອນເຂົ້າທະນາຄານ / QR (Real-time)' : 'Live Bank Transfer & QR Monitor'}</span>
            </div>
            <div className="text-xs text-white/75">{storeTitle}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 h-9 rounded-xl bg-white/10 text-xs font-mono-num font-bold">
            <Clock className="w-3.5 h-3.5 text-emerald-300" />
            <span>{now.toLocaleTimeString(lang === 'lo' ? 'lo-LA' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
          </div>

          {!isSingleBranchRestricted && visibleBranches.length > 0 && (
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-9 px-2.5 rounded-xl bg-white/15 border border-white/20 text-xs font-bold text-white focus:outline-none [&>option]:text-[#1A241E]"
            >
              <option value="all">{lang === 'lo' ? 'ທຸກສາຂາ' : 'All Branches'}</option>
              {visibleBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {lang === 'lo' ? b.nameLo : b.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setLang(lang === 'lo' ? 'en' : 'lo')}
            className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold cursor-pointer"
          >
            {lang === 'lo' ? 'EN' : 'ລາວ'}
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? (lang === 'lo' ? 'ຫຍໍ້ຈໍ' : 'Exit Full') : lang === 'lo' ? 'ເຕັມຈໍ' : 'Fullscreen'}</span>
          </button>

          <button
            type="button"
            onClick={() => (inDetachedWindow ? closeDetachedWindow(detachedKey) : exitDisplayScreen())}
            className="h-9 px-3 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            {inDetachedWindow ? <X className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{lang === 'lo' ? 'ປິດ' : 'Close'}</span>
          </button>
        </div>
      </header>

      <div className="p-5 space-y-5 flex-1 max-w-6xl w-full mx-auto">
        {/* Top Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-emerald-950/60 border border-emerald-400/30 p-4">
            <div className="text-xs font-bold text-emerald-300 uppercase">
              {lang === 'lo' ? 'ຍອດໂອນເຂົ້າທີ່ຢືນຢັນແລ້ວມື້ນີ້' : 'Verified Transfers Today'}
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono-num text-white mt-1">
              {fmtDisp(verifiedBaseTotal)}
            </div>
          </div>

          <div className="rounded-2xl bg-amber-950/50 border border-amber-400/30 p-4">
            <div className="text-xs font-bold text-amber-300 uppercase">
              {lang === 'lo' ? 'ລໍຖ້າກວດສະລິບ / ຢືນຢັນ' : 'Pending Verification'}
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono-num text-amber-200 mt-1">
              {fmtDisp(pendingBaseTotal)}
            </div>
          </div>

          <div className="rounded-2xl bg-white/10 border border-white/15 p-4">
            <div className="text-xs font-bold text-sky-200 uppercase">
              {lang === 'lo' ? 'ຈຳນວນລາຍການໂອນມື້ນີ້' : 'Transfer Transactions Today'}
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold font-mono-num text-white mt-1">
              {transferEntries.length.toLocaleString()} {lang === 'lo' ? 'ລາຍການ' : 'txns'}
            </div>
          </div>
        </div>

        {/* Live Transfer Feed */}
        {transferEntries.length === 0 ? (
          <div className="rounded-3xl bg-white/5 border border-white/15 p-12 text-center space-y-2">
            <QrCode className="w-12 h-12 mx-auto text-emerald-300/70" />
            <div className="text-lg font-bold">
              {lang === 'lo' ? 'ຍັງບໍ່ມີລາຍການເງິນໂອນເຂົ້າມື້ນີ້' : 'No incoming bank transfers yet today'}
            </div>
            <p className="text-xs text-white/70">
              {lang === 'lo'
                ? 'ທຸກລາຍການຊຳລະຜ່ານໂອນທະນາຄານ ຫຼື QR ຈະສະແດງອັດຕະໂນມັດແບບສົດຢູ່ຈໍນີ້.'
                : 'Every incoming Bank Transfer or QR payment appears here automatically in real time.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {transferEntries.map((item, idx) => (
              <div
                key={item.id}
                className={`rounded-2xl p-4 border transition-all flex items-center justify-between gap-3 ${
                  item.verified
                    ? 'bg-emerald-950/65 border-emerald-400/40'
                    : 'bg-amber-950/65 border-amber-400/60 ring-2 ring-amber-400/30'
                } ${idx === 0 ? 'md:col-span-2 shadow-xl' : ''}`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-white/15 text-[11px] font-mono-num font-bold">
                      {formatTimeHM(item.createdAtMs)}
                    </span>
                    <span className="text-sm font-extrabold font-mono-num text-white">{item.orderNumber}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold ${
                        item.verified ? 'bg-emerald-500 text-white' : 'bg-amber-400 text-[#1A241E] animate-pulse'
                      }`}
                    >
                      {item.verified
                        ? lang === 'lo'
                          ? '✓ ເຂົ້າບັນຊີແລ້ວ'
                          : '✓ Verified'
                        : lang === 'lo'
                          ? '⏳ ລໍຖ້າກວດເງິນເຂົ້າ'
                          : '⏳ Pending Check'}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-white/10 text-sky-200 font-semibold">
                      {labelPaymentMethod(lang, item.method)}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-white/95 truncate">{item.tableOrCustomer}</div>
                  {item.reference && (
                    <div className="text-xs font-mono-num text-white/70 truncate">
                      {lang === 'lo' ? 'ອ້າງອີງ:' : 'Ref:'} {item.reference}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0">
                  <div className={`font-extrabold font-mono-num ${idx === 0 ? 'text-2xl sm:text-3xl text-emerald-300' : 'text-xl text-emerald-300'}`}>
                    +{formatMoney(item.amount, item.currency)}
                  </div>
                  <div className="inline-flex items-center gap-1 text-[11px] text-white/70 mt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{item.source === 'online' ? (lang === 'lo' ? 'ອໍເດີອອນລາຍ' : 'Online') : 'POS'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
