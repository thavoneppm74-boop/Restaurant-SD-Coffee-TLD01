import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Cable,
  Check,
  ChefHat,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Maximize2,
  Monitor,
  PictureInPicture2,
  QrCode,
  RotateCcw,
  Smartphone,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import {
  PERMANENT_HOSTING_URL,
  type ShareScreenKey,
  buildDisplayPath,
  canOpenSameOriginNewTab,
  getCustomDisplayBaseUrl,
  getShareableBaseUrl,
  isAiStudioDevHost,
  isEmbeddedIframe,
  setCustomDisplayBaseUrl,
  shareKeyToDisplayParams,
  supportsDocumentPip,
} from '../utils/displayLinks';

export function ShareQrModal({
  open,
  onClose,
  initialMode = 'customer',
}: {
  open: boolean;
  onClose: () => void;
  initialMode?: ShareScreenKey;
}) {
  const {
    lang,
    settings,
    effectiveBranchId,
    enterDisplayScreen,
    launchDetachedWindow,
    detachedScreen,
    closeDetachedWindow,
    showToast,
  } = useCafe();

  const [shareMode, setShareMode] = useState<ShareScreenKey>(initialMode);
  const [copiedType, setCopiedType] = useState<'url' | 'perm' | null>(null);
  const [customBaseInput, setCustomBaseInput] = useState<string>(() => getCustomDisplayBaseUrl());
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);
  const [launchingDetached, setLaunchingDetached] = useState(false);
  const [detachedFallbackNotice, setDetachedFallbackNotice] = useState(false);
  const [lanUrls, setLanUrls] = useState<string[]>([]);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open) {
      setShareMode(initialMode);
      setDetachedFallbackNotice(false);
      setCustomBaseInput(getCustomDisplayBaseUrl());
    }
  }, [initialMode, open]);

  const isDevAiStudio = isAiStudioDevHost();
  const isInIframe = isEmbeddedIframe();
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const allowDirectSameOriginTab = canOpenSameOriginNewTab();
  const hasPipSupport = supportsDocumentPip();

  useEffect(() => {
    if (!open || isDevAiStudio) return;
    let active = true;
    fetch('/api/network-info')
      .then(async (res) => {
        if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return null;
        return (await res.json()) as { ips?: string[]; port?: number };
      })
      .then((data) => {
        if (!active || !data?.ips?.length) return;
        const proto = typeof window !== 'undefined' ? window.location.protocol : 'http:';
        const portSuffix =
          typeof window !== 'undefined' && window.location.port
            ? `:${window.location.port}`
            : data.port && data.port !== 80 && data.port !== 443
              ? `:${data.port}`
              : '';
        setLanUrls(data.ips.map((ip) => `${proto}//${ip}${portSuffix}`));
      })
      .catch(() => {
        // optional local server helper
      });
    return () => {
      active = false;
    };
  }, [isDevAiStudio, open]);

  const shareBaseUrl = getShareableBaseUrl(customBaseInput);
  const path = buildDisplayPath(shareMode, effectiveBranchId);
  const activeUrl = `${shareBaseUrl}${path}`;
  const activePermanentUrl = `${PERMANENT_HOSTING_URL}${path}`;
  const sameOriginUrl =
    typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}${path}` : activeUrl;

  const isStationScreen =
    shareMode === 'cfd' || shareMode === 'kds_kitchen' || shareMode === 'kds_bar' || shareMode === 'tables_tv';

  const currentDetachedMatches =
    detachedScreen &&
    ((shareMode === 'cfd' && detachedScreen.mode === 'customer') ||
      (shareMode === 'tables_tv' && detachedScreen.mode === 'tables') ||
      (shareMode === 'kds_kitchen' && detachedScreen.mode === 'kds' && detachedScreen.station === 'kitchen') ||
      (shareMode === 'kds_bar' && detachedScreen.mode === 'kds' && detachedScreen.station === 'bar_dessert'));

  const modeDescription = (() => {
    switch (shareMode) {
      case 'customer':
        return {
          lo: 'ລູກຄ້າສະແກນ QR ນີ້ເພື່ອເປີດໜ້າເມນູ, ຈອງໂຕະ & ສັ່ງອາຫານອອນລາຍໄດ້ເລີຍ',
          en: 'Customers scan this QR to view the menu, book a table & order online',
        };
      case 'staff':
        return {
          lo: 'ພະນັກງານສະແກນ QR ນີ້ເພື່ອເຂົ້າໜ້າ Login / POS ຜ່ານມືຖືຫຼືແທັບເລັດ',
          en: 'Staff scan this QR to open Login / POS on mobile or tablet',
        };
      case 'cfd':
        return {
          lo: 'ຈໍທີ 2 (ລູກຄ້າເບິ່ງບິນ POS): ກົດບິນໃດໃນ POS ກໍຈະໂຊບິນນັ້ນເທິງຈໍນີ້ທັນທີ (ສາຍ HDMI/USB ຫຼື ໄຮ້ສາຍ)',
          en: 'Screen 2 (Customer Bill): Clicking any bill in POS shows it here live (HDMI/USB or Wireless)',
        };
      case 'kds_kitchen':
        return {
          lo: 'ຈໍທີ 3 (ໜ້າຈໍຄົວ KDS): ຮັບອໍເດີອາຫານສົດຈາກ POS & ອອນລາຍ — ກົດ "ກຳລັງເຮັດ / ພ້ອມເສີບ"',
          en: 'Screen 3 (Kitchen KDS): Live food orders from POS & Online — tap Preparing / Ready',
        };
      case 'kds_bar':
        return {
          lo: 'ຈໍທີ 4 (ບາ & ຂອງຫວານ): ຮັບອໍເດີກາເຟ-ເຄື່ອງດື່ມ-ຂອງຫວານແຍກສະເພາະ (ສາຍ ຫຼື ແທັບເລັດໄຮ້ສາຍ)',
          en: 'Screen 4 (Bar & Dessert): Live beverage & dessert tickets (Wired or Wireless Tablet)',
        };
      case 'tables_tv':
        return {
          lo: 'ຈໍ TV ໂຊໂຕະຫວ່າງໜ້າຮ້ານ: ສະແດງໂຕະຫວ່າງ/ບໍ່ຫວ່າງ/ຕິດຈອງສົດພ້ອມ QR ໃຫ້ລູກຄ້າສະແກນສັ່ງ',
          en: 'Lobby Live Tables TV: Shows available/occupied/reserved tables with self-order QR',
        };
    }
  })();

  useEffect(() => {
    if (!open || !canvasRef.current) return;
    QRCode.toCanvas(
      canvasRef.current,
      activeUrl,
      {
        width: 224,
        margin: 2,
        color: {
          dark: '#14532D',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'M',
      },
      () => {},
    );
  }, [open, activeUrl]);

  if (!open) return null;

  const storeTitle =
    lang === 'lo' ? settings.businessNameLo || 'Restaurant and SD Coffee TLD' : 'Restaurant and SD Coffee TLD';

  const handleCopy = (text: string, type: 'url' | 'perm') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedType(type);
    showToast(
      lang === 'lo' ? 'ກັອບປີ້ລິ້ງແລ້ວ! ພ້ອມນຳໄປເປີດໃນຈໍ ຫຼື ອຸປະກອນອື່ນ.' : 'Link copied! Ready to use.',
      'success',
    );
    setTimeout(() => setCopiedType(null), 2000);
  };

  const handleLaunchDetached = async () => {
    if (!isStationScreen) return;
    setLaunchingDetached(true);
    setDetachedFallbackNotice(false);
    try {
      const ok = await launchDetachedWindow(shareMode, effectiveBranchId);
      if (ok) {
        showToast(
          lang === 'lo'
            ? 'ເປີດໜ້າຕ່າງແຍກສຳເລັດ! ລາກໜ້າຕ່າງນີ້ໄປວາງໃສ່ຈໍ HDMI / USB ທີ 2/3/4 ແລະ ຂະຫຍາຍເຕັມຈໍໄດ້ເລີຍ.'
            : 'Detached monitor window opened! Drag it onto your HDMI/USB secondary monitor and maximize.',
          'success',
        );
        onClose();
      } else {
        setDetachedFallbackNotice(true);
      }
    } finally {
      setLaunchingDetached(false);
    }
  };

  const handleOpenFullscreenHere = () => {
    if (!isStationScreen) return;
    const { mode, station } = shareKeyToDisplayParams(shareMode);
    enterDisplayScreen(mode, station, effectiveBranchId);
    onClose();
  };

  const handleSaveCustomBase = (val: string) => {
    const cleaned = setCustomDisplayBaseUrl(val);
    setCustomBaseInput(cleaned);
    showToast(
      cleaned
        ? lang === 'lo'
          ? `ບັນທຶກ Base URL ສຳລັບ QR ແລ້ວ: ${cleaned}`
          : `Saved custom QR base URL: ${cleaned}`
        : lang === 'lo'
          ? 'ຣີເຊັດ Base URL ກັບຄືນຄ່າເລີ່ມຕົ້ນແລ້ວ'
          : 'Reset QR base URL to default',
      'success',
    );
  };

  const handleDownloadQrPng = async () => {
    try {
      const qrCanvas = document.createElement('canvas');
      await QRCode.toCanvas(qrCanvas, activeUrl, {
        width: 560,
        margin: 2,
        color: { dark: '#14532D', light: '#FFFFFF' },
        errorCorrectionLevel: 'H',
      });

      const card = document.createElement('canvas');
      card.width = 720;
      card.height = 900;
      const ctx = card.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FAF7F2';
      ctx.fillRect(0, 0, card.width, card.height);

      ctx.fillStyle = '#14532D';
      ctx.fillRect(0, 0, card.width, 136);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('Restaurant and SD Coffee TLD', card.width / 2, 62);

      ctx.font = '600 18px sans-serif';
      ctx.fillStyle = '#DCFCE7';
      const bannerSub = lang === 'lo' ? modeDescription.lo : modeDescription.en;
      ctx.fillText(bannerSub.length > 56 ? `${bannerSub.slice(0, 53)}...` : bannerSub, card.width / 2, 104);

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#D5E4D8';
      ctx.lineWidth = 4;
      ctx.fillRect(60, 175, 600, 610);
      ctx.strokeRect(60, 175, 600, 610);

      ctx.drawImage(qrCanvas, (card.width - 520) / 2, 200, 520, 520);

      ctx.fillStyle = '#14532D';
      ctx.font = 'bold 18px monospace';
      const displayLabel = activeUrl.length > 52 ? `${activeUrl.slice(0, 49)}...` : activeUrl;
      ctx.fillText(displayLabel, card.width / 2, 756);

      ctx.fillStyle = '#526056';
      ctx.font = '600 17px sans-serif';
      ctx.fillText(
        lang === 'lo'
          ? 'ເປີດໄດ້ທັງມືຖື iPhone / Android / Tablet / PC / Smart TV'
          : 'Works on iPhone, Android, Tablet, PC & Smart TV',
        card.width / 2,
        840,
      );

      const link = document.createElement('a');
      link.download = `QR-Restaurant-SD-Coffee-TLD-${shareMode}.png`;
      link.href = card.toDataURL('image/png');
      link.click();
      showToast(lang === 'lo' ? 'ດາວໂຫຼດຮູບ QR (.png) ສຳເລັດ!' : 'QR image (.png) downloaded!', 'success');
    } catch {
      showToast(lang === 'lo' ? 'ບໍ່ສາມາດສ້າງຮູບ QR ໄດ້' : 'Could not export QR image', 'error');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 no-print"
      onClick={onClose}
    >
      <div
        className="bg-white border border-[#E5DFD3] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#14532D] to-[#1D6A3B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {lang === 'lo'
                  ? 'ຕໍ່ຫຼາຍໜ້າຈໍ 2 / 3 / 4 (ສາຍ HDMI/USB & ໄຮ້ສາຍ) & QR ມືຖື'
                  : 'Multi-Screen 2/3/4 Hub (Wired HDMI/USB & Wireless QR)'}
              </h2>
              <p className="text-[11px] text-emerald-100 truncate">{storeTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Primary Portal QR Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => setShareMode('customer')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                shareMode === 'customer' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:bg-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'lo' ? 'ລູກຄ້າສັ່ງອອນລາຍ / ຈອງໂຕະ' : 'Customer Ordering & Booking'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShareMode('staff')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                shareMode === 'staff' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:bg-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>{lang === 'lo' ? 'ພະນັກງານ / ມືຖື POS' : 'Staff POS / Mobile'}</span>
            </button>
          </div>

          {/* 4 Dedicated In-Store Station Screens */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wide text-[#526056]">
              {lang === 'lo'
                ? 'ຈໍສະແດງຜົນແຍກພາຍໃນຮ້ານ (ຈໍ 2 ລູກຄ້າ · ຈໍ 3 ຄົວ · ຈໍ 4 ບາ & ຂອງຫວານ · ຈໍ TV ໂຕະ)'
                : 'In-Store Dedicated Screens (Screen 2 Bill · Screen 3 Kitchen · Screen 4 Bar · Table TV)'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setShareMode('cfd')}
                className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'cfd'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <Monitor className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍ 2: ລູກຄ້າເບິ່ງບິນ' : 'Screen 2: Customer'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('kds_kitchen')}
                className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'kds_kitchen'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <ChefHat className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍ 3: ຄົວ (KDS)' : 'Screen 3: Kitchen'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('kds_bar')}
                className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'kds_bar'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <Coffee className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍ 4: ບາ & ຂອງຫວານ' : 'Screen 4: Bar & Dessert'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('tables_tv')}
                className={`p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'tables_tv'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <Tv className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍ TV ໂຊໂຕະຫວ່າງ' : 'Live Tables TV'}</span>
              </button>
            </div>
          </div>

          {/* Wired HDMI / USB & Instant Screen Launchers */}
          {isStationScreen && (
            <div className="p-4 rounded-2xl bg-gradient-to-br from-[#F0F9F3] to-[#E5F4EA] border border-[#BBDAC5] space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#14532D]">
                  <Cable className="w-4 h-4 shrink-0" />
                  <span>
                    {lang === 'lo'
                      ? 'ຕໍ່ສາຍໜ້າຈໍ HDMI / USB / USB-C ໃນຄອມດຽວກັນ'
                      : 'Wired HDMI / USB / USB-C Extended Monitor (Same PC)'}
                  </span>
                </div>
                {currentDetachedMatches && (
                  <button
                    type="button"
                    onClick={closeDetachedWindow}
                    className="px-2.5 py-1 rounded-lg bg-red-100 text-red-800 text-[11px] font-bold hover:bg-red-200 cursor-pointer"
                  >
                    {lang === 'lo' ? 'ປິດໜ້າຕ່າງແຍກທີ່ກຳລັງເປີດ' : 'Close Detached Window'}
                  </button>
                )}
              </div>

              {(isInIframe || isDevAiStudio) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 space-y-1.5 leading-relaxed">
                  <div className="font-bold flex items-center gap-1.5 text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>
                      {lang === 'lo'
                        ? 'ໝາຍເຫດສຳຄັນ (ກຳລັງເປີດຢູ່ໃນໜ້າ Preview ຂອງ AI Studio):'
                        : 'Important Note (Running Inside AI Studio Embedded Preview):'}
                    </span>
                  </div>
                  {lang === 'lo' ? (
                    <ul className="list-disc pl-4 space-y-1">
                      <li>
                        <strong>ຕໍ່ສາຍ HDMI (Win + P → Extend):</strong> Chrome/Edge ບລັອກບໍ່ໃຫ້ໜ້າ Preview ນີ້ເປີດໜ້າຕ່າງແຍກໄປຈໍທີ 2 ໂດຍກົງ. ໃຫ້<strong>ກົດ Publish ແອັບຢູ່ມຸມຂວາເທິງຂອງ AI Studio</strong> ຫຼື <strong>ຕິດຕັ້ງ/ເປີດເທິງ Windows</strong> ຜ່ານ <code>Start-Restaurant-and-SD-Coffee-TLD-Local.bat</code> ແລ້ວເປີດໜ້າຕ່າງທີ 2 ລາກໄປຈໍ HDMI ແລ້ວກົດ <code>F11</code>.
                      </li>
                      <li>
                        <strong>ໄອແພດ / ໂທລະສັບສະແກນ QR:</strong> ລິ້ງ <code>ais-pre-...</code> ຈະເປີດຈາກ iPad/ມືຖືໄດ້ກໍຕໍ່ເມື່ອ<strong>ກົດ Publish ແອັບແລ້ວ</strong> ຫຼື Deploy ຂຶ້ນ <code>{PERMANENT_HOSTING_URL}</code> ຫຼື ໃຊ້ Wi-Fi IP ຂອງຄອມໃນຮ້ານ (ເຊັ່ນ <code>http://192.168.1.xx:4173</code>).
                      </li>
                    </ul>
                  ) : (
                    <ul className="list-disc pl-4 space-y-1">
                      <li>
                        <strong>Wired HDMI (Win + P → Extend):</strong> Embedded AI Studio preview blocks launching Monitor 2 windows directly. <strong>Publish the app</strong> (top-right in AI Studio) or run locally on Windows, then pop out or drag a new tab to Monitor 2 and press <code>F11</code>.
                      </li>
                      <li>
                        <strong>Wireless iPad / Phone QR:</strong> External devices can scan and open this app once you <strong>Publish</strong> in AI Studio, deploy to Firebase Hosting, or run on your shop PC Wi-Fi LAN IP.
                      </li>
                    </ul>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={launchingDetached}
                  onClick={() => void handleLaunchDetached()}
                  className="py-2.5 px-3 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <PictureInPicture2 className="w-4 h-4 shrink-0" />
                  <span>
                    {launchingDetached
                      ? lang === 'lo'
                        ? 'ກຳລັງເປີດໜ້າຕ່າງແຍກ...'
                        : 'Opening window...'
                      : lang === 'lo'
                        ? 'ເປີດໜ້າຕ່າງແຍກ → ຈໍ 2 (HDMI/USB)'
                        : 'Pop Out Window → Monitor 2'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenFullscreenHere}
                  className="py-2.5 px-3 rounded-xl border border-[#14532D] bg-white text-[#14532D] text-xs font-bold hover:bg-emerald-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4 shrink-0" />
                  <span>{lang === 'lo' ? 'ສະແດງເທິງໜ້າຈໍນີ້ເລີຍ (Full Screen)' : 'Show Fullscreen on This Window'}</span>
                </button>
              </div>

              {allowDirectSameOriginTab ? (
                <a
                  href={sameOriginUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 px-3 rounded-xl border border-[#8BC39E] bg-white/80 text-[#14532D] text-xs font-bold hover:bg-white inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'lo'
                      ? 'ເປີດເປັນ Tab ໃໝ່ → ລາກໄປຈໍ HDMI 2 ແລ້ວກົດ F11'
                      : 'Open in New Tab → Drag to HDMI Monitor 2 & Press F11'}
                  </span>
                </a>
              ) : (
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 px-3 rounded-xl border border-[#8BC39E] bg-white/80 text-[#14532D] text-xs font-bold hover:bg-white inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'lo'
                      ? 'ເປີດຜ່ານລິ້ງທີ່ Publish / Share ແລ້ວ (ນອກກອບ Preview)'
                      : 'Open Published / Safe Shared URL'}
                  </span>
                </a>
              )}

              {(detachedFallbackNotice || (!hasPipSupport && !isInIframe)) && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1 leading-relaxed">
                    {lang === 'lo' ? (
                      <>
                        <div className="font-bold">
                          {isInIframe
                            ? 'ໜ້າ Preview ໃນ AI Studio ບລັອກການເປີດໜ້າຕ່າງແຍກ:'
                            : 'Browser ນີ້ບໍ່ຮອງຮັບປຸ່ມແຍກໜ້າຕ່າງອັດຕະໂນມັດ:'}
                        </div>
                        <div>
                          • ໃຫ້ເປີດ POS ເທິງ <strong>Chrome/Edge ໂດຍກົງ</strong> (ຫຼັງຈາກ Publish ຫຼື ຜ່ານ <code>Start-Restaurant-and-SD-Coffee-TLD-Local.bat</code>) ແລ້ວກົດປຸ່ມນີ້ ຫຼື ກົດ <strong>"ເປີດເປັນ Tab ໃໝ່"</strong> ແລ້ວລາກໄປຈໍ HDMI ທີ 2 ແລະ ກົດ <code>F11</code>.
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="font-bold">
                          {isInIframe
                            ? 'AI Studio preview iframe blocked the detached window:'
                            : 'This browser blocked automatic detached window popup:'}
                        </div>
                        <div>
                          Open the POS in a standalone Chrome/Edge window (Published URL, Firebase Hosting, or Windows local launcher), then click <strong>Open in New Tab</strong> and drag it to Monitor 2 (<code>F11</code>).
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Wireless QR Preview Card */}
          <div className="bg-gradient-to-b from-[#FAF7F2] to-white border border-[#E5DFD3] rounded-2xl p-4 flex flex-col items-center text-center">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#14532D] mb-2">
              <Wifi className="w-3.5 h-3.5" />
              <span>
                {lang === 'lo'
                  ? 'ເຊື່ອມຕໍ່ແບບໄຮ້ສາຍ: ສະແກນ QR ດ້ວຍ iPad / ແທັບເລັດ / ມືຖື / Smart TV'
                  : 'Wireless Connection: Scan QR on Tablet / Phone / Smart TV'}
              </span>
            </div>

            <div className="bg-white p-3 rounded-2xl border border-[#DCE6DE] shadow-sm">
              <canvas ref={canvasRef} className="block w-[184px] h-[184px]" />
            </div>

            <p className="mt-3 text-xs font-bold text-[#14532D] max-w-lg">
              {lang === 'lo' ? modeDescription.lo : modeDescription.en}
            </p>

            <div className="mt-2.5 w-full flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={activeUrl}
                onClick={(e) => (e.target as HTMLInputElement).select()}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#E5DFD3] bg-white text-[11px] font-mono-num text-[#1A241E]"
              />
              <button
                type="button"
                onClick={() => handleCopy(activeUrl, 'url')}
                className="px-3 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                {copiedType === 'url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>
                  {copiedType === 'url' ? (lang === 'lo' ? 'ກັອບແລ້ວ' : 'Copied') : lang === 'lo' ? 'ກັອບປີ້' : 'Copy'}
                </span>
              </button>
            </div>

            <div className="mt-3 w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleDownloadQrPng()}
                className="w-full py-2.5 px-3 rounded-xl border border-[#AED8BC] bg-gradient-to-r from-[#F4FBF6] to-[#E8F5EC] text-[#14532D] text-xs font-bold hover:from-[#EAF7EE] hover:to-[#DCF0E2] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ດາວໂຫຼດຮູບ QR (.png)' : 'Download QR (.png)'}</span>
              </button>
              <a
                href={activeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-3 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] text-xs font-bold hover:bg-[#FAF7F2] inline-flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ເປີດໜ້າຈໍນີ້ (Safe URL)' : 'Open Screen (Safe URL)'}</span>
              </a>
            </div>
          </div>

          {/* AI Studio / Localhost / Custom LAN Base URL Config */}
          <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 text-xs text-amber-950 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="font-bold flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>
                  {isDevAiStudio
                    ? lang === 'lo'
                      ? 'ກຳລັງຢູ່ໃນໜ້າ AI Studio Preview — ຖ້າ iPad/ມືຖືສະແກນຍັງບໍ່ເຂົ້າ, ໃຫ້ Publish ຫຼື ໃຊ້ລິ້ງ Hosting/LAN IP:'
                      : 'AI Studio Preview mode — publish first, or switch QR Base URL to Hosting / Shop Wi-Fi LAN IP:'
                    : isLocalHost
                      ? lang === 'lo'
                        ? 'ກຳລັງໃຊ້ Localhost — ສຳລັບ iPad/ມືຖື Wi-Fi ໃຫ້ເລືອກ/ໃສ່ IP Wi-Fi ຂອງຄອມ (ຫຼື ໃຊ້ລິ້ງຖາວອນ):'
                        : 'Running on localhost — pick your PC Wi-Fi LAN IP for iPad/phone scanning or use permanent URL:'
                      : lang === 'lo'
                        ? 'ຕັ້ງຄ່າ Base URL ສຳລັບ QR / Wi-Fi ພາຍໃນຮ້ານ'
                        : 'Configure Store Wi-Fi / Custom Base URL for QR'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowNetworkConfig((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 text-[11px] font-bold hover:bg-amber-100 cursor-pointer shrink-0"
              >
                {showNetworkConfig
                  ? lang === 'lo'
                    ? 'ຊ່ອນຕັ້ງຄ່າ IP/URL'
                    : 'Hide URL Config'
                  : lang === 'lo'
                    ? 'ປ່ຽນ IP / URL ສຳລັບ QR'
                    : 'Set LAN IP / Hosting URL'}
              </button>
            </div>

            {lanUrls.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10.5px] font-bold text-emerald-900">
                  {lang === 'lo' ? 'IP Wi-Fi ຂອງເຄື່ອງນີ້:' : 'Detected PC Wi-Fi IP:'}
                </span>
                {lanUrls.map((ipUrl) => (
                  <button
                    key={ipUrl}
                    type="button"
                    onClick={() => handleSaveCustomBase(ipUrl)}
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-mono-num font-bold cursor-pointer ${
                      customBaseInput === ipUrl
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-white text-[#14532D] border-emerald-400 hover:bg-emerald-50'
                    }`}
                  >
                    {ipUrl}
                  </button>
                ))}
              </div>
            )}

            {(showNetworkConfig || isLocalHost) && (
              <div className="space-y-2 pt-1 border-t border-amber-200">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customBaseInput}
                    onChange={(e) => setCustomBaseInput(e.target.value)}
                    placeholder="https://restau-coffees-shop-tld.web.app or http://192.168.1.10:4173"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white border border-amber-300 text-[11px] font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveCustomBase(customBaseInput)}
                    className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer shrink-0"
                  >
                    {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
                  </button>
                  {customBaseInput && (
                    <button
                      type="button"
                      onClick={() => handleSaveCustomBase('')}
                      title={lang === 'lo' ? 'ຣີເຊັດຄ່າເລີ່ມຕົ້ນ' : 'Reset'}
                      className="p-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSaveCustomBase(PERMANENT_HOSTING_URL)}
                    className="px-2 py-1 rounded bg-white border border-amber-300 text-[10.5px] font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    {lang === 'lo' ? 'ໃຊ້ລິ້ງ Web Hosting ຖາວອນ (.web.app)' : 'Use Permanent Web Hosting'}
                  </button>
                  {typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-') && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSaveCustomBase(
                          `${window.location.protocol}//${window.location.host.replace(/^ais-dev-/, 'ais-pre-')}`,
                        )
                      }
                      className="px-2 py-1 rounded bg-white border border-amber-300 text-[10.5px] font-semibold hover:bg-amber-100 cursor-pointer"
                    >
                      {lang === 'lo' ? 'ໃຊ້ລິ້ງ Shared App (ais-pre)' : 'Use Shared App URL'}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <code className="flex-1 min-w-0 truncate px-2 py-1 rounded bg-white border border-amber-200 font-mono-num text-[11px]">
                {activePermanentUrl}
              </code>
              <button
                type="button"
                onClick={() => handleCopy(activePermanentUrl, 'perm')}
                className="px-2.5 py-1 rounded bg-amber-700 text-white text-[11px] font-bold hover:bg-amber-800 cursor-pointer shrink-0"
              >
                {copiedType === 'perm'
                  ? lang === 'lo'
                    ? 'ກັອບແລ້ວ'
                    : 'Copied'
                  : lang === 'lo'
                    ? 'ກັອບລິ້ງຖາວອນ (.web.app)'
                    : 'Copy Live URL'}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F9F5] border border-[#DCE8DF] text-[11px] text-[#33513E] space-y-1.5 leading-relaxed">
            <div className="font-bold text-[#14532D]">
              {lang === 'lo' ? 'ວິທີເຊື່ອມຕໍ່ທັງແບບຕໍ່ສາຍ & ໄຮ້ສາຍ:' : 'How to Connect Wired & Wireless Displays:'}
            </div>
            <p>
              {lang === 'lo'
                ? '• ຕໍ່ສາຍ HDMI / USB ຈໍທີ 2/3/4 ໃນຄອມດຽວກັນ: ຕັ້ງ Windows ເປັນ Extend Displays ແລ້ວກົດ "ເປີດໜ້າຕ່າງແຍກລາກໄປຈໍ 2/3/4" (ຫຼື ເປີດແອັບອີກໜ້າຕ່າງແລ້ວກົດ "ສະແດງເທິງໜ້າຈໍນີ້ເລີຍ"). ພໍກົດໃສ່ບິນໃດໃນ POS ຈໍ 2 ຈະປ່ຽນຕາມທັນທີ.'
                : '• Wired HDMI/USB Monitor 2/3/4 on same PC: Set Windows to Extend Displays, click "Pop Out Window" (or open a second app window & click Fullscreen). Clicking any bill in POS updates Screen 2 immediately.'}
            </p>
            <p>
              {lang === 'lo'
                ? '• ແບບໄຮ້ສາຍ (iPad / ແທັບເລັດຄົວ / ບາ / Smart TV): ສະແກນ QR ຂ້າງເທິງ ຫຼື ກັອບລິ້ງໄປເປີດໃນອຸປະກອນນັ້ນ (ຮັບອໍເດີ & ສະຖານະສົດຜ່ານລະບົບອອນລາຍ).'
                : '• Wireless (iPad / Kitchen & Bar Tablets / Smart TV): Scan the QR above or open the link on each device.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
