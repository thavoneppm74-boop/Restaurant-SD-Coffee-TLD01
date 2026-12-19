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
  Landmark,
  Maximize2,
  Monitor,
  PictureInPicture2,
  QrCode,
  RotateCcw,
  Smartphone,
  Tv,
  UtensilsCrossed,
  Wifi,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import {
  AI_STUDIO_PUBLISHED_URL,
  ALT_HOSTING_URL,
  PERMANENT_HOSTING_URL,
  type ShareScreenKey,
  buildDisplayPath,
  canOpenSameOriginNewTab,
  getCustomDisplayBaseUrl,
  getShareableBaseUrl,
  isAiStudioDevHost,
  isUnreachableQrBaseUrl,
  setCustomDisplayBaseUrl,
  shareKeyToDisplayParams,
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
    branches,
    appSurface,
    setAppSurface,
    effectiveBranchId,
    detectedLanOrigins,
    detectedLanEntries,
    localBridgeSupported,
    enterDisplayScreen,
    launchDetachedWindow,
    detachedScreens,
    closeDetachedWindow,
    showToast,
  } = useCafe();

  const [shareMode, setShareMode] = useState<ShareScreenKey>(initialMode);
  const [copiedType, setCopiedType] = useState<'url' | 'perm' | null>(null);
  const [customBaseInput, setCustomBaseInput] = useState<string>(() => getCustomDisplayBaseUrl());
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);
  const [launchingDetached, setLaunchingDetached] = useState(false);
  const [detachedFallbackNotice, setDetachedFallbackNotice] = useState(false);
  const [hostHealth, setHostHealth] = useState<{ firebaseapp: 'checking' | 'ok' | 'fail'; webapp: 'checking' | 'ok' | 'fail' }>({
    firebaseapp: 'checking',
    webapp: 'checking',
  });
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (open) {
      setShareMode(initialMode);
      setDetachedFallbackNotice(false);
      setCustomBaseInput(getCustomDisplayBaseUrl());
    }
  }, [initialMode, open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setHostHealth({ firebaseapp: 'checking', webapp: 'checking' });
    const probe = async (baseUrl: string): Promise<'ok' | 'fail'> => {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 5000);
        await fetch(`${baseUrl}/manifest.webmanifest`, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal });
        window.clearTimeout(timer);
        return 'ok';
      } catch {
        return 'fail';
      }
    };
    void Promise.all([probe(PERMANENT_HOSTING_URL), probe(ALT_HOSTING_URL)]).then(([fb, wa]) => {
      if (cancelled) return;
      setHostHealth({ firebaseapp: fb, webapp: wa });
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const isDevAiStudio = isAiStudioDevHost();
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const allowDirectSameOriginTab = canOpenSameOriginNewTab();

  const qrBranchId =
    effectiveBranchId && effectiveBranchId !== 'all' ? effectiveBranchId : branches[0]?.id || 'branch_vte';
  const isAiStudioLive =
    isDevAiStudio ||
    (typeof window !== 'undefined' && window.location.hostname.startsWith('ais-pre-'));
  const shareBaseUrl = getShareableBaseUrl(customBaseInput, detectedLanOrigins[0]);
  const path = buildDisplayPath(shareMode, qrBranchId);
  const activeUrl = `${shareBaseUrl}${path}`;
  const activePermanentUrl = `${isAiStudioLive ? AI_STUDIO_PUBLISHED_URL : PERMANENT_HOSTING_URL}${path}`;
  const sameOriginUrl =
    typeof window !== 'undefined' && window.location?.origin ? `${window.location.origin}${path}` : activeUrl;

  const isStationScreen =
    shareMode === 'cfd' ||
    shareMode === 'bank_transfers' ||
    shareMode === 'menu_board' ||
    shareMode === 'kds_kitchen' ||
    shareMode === 'kds_bar' ||
    shareMode === 'tables_tv';
  const canLaunchDetached = shareMode !== 'staff';
  const isDetachedOpen = (key: ShareScreenKey) => detachedScreens.some((s) => s.key === key);
  const currentDetachedMatches = isDetachedOpen(shareMode);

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
      case 'bank_transfers':
        return {
          lo: 'ຈໍແຍກ 2 (ເງິນໂອນເຂົ້າທະນາຄານ / QR): ຕິດຕາມລາຍການໂອນເຂົ້າ, ຍອດເງິນໂອນສົດ ແລະ ສະຖານະຢືນຢັນອັດຕະໂນມັດ',
          en: 'Split Screen 2 (Bank Transfers & QR): Real-time incoming transfer monitor & payment confirmations',
        };
      case 'menu_board':
        return {
          lo: 'ຈໍແຍກ 3 (ຈໍເມນູອາຫານ & ເຄື່ອງດື່ມ): ສະແດງເມນູສົດພ້ອມຮູບ ແລະ ລາຄາປະຈຸບັນສຳລັບຈໍໜ້າເຄົາເຕີ້ / TV',
          en: 'Split Screen 3 (Digital Menu Board): Live food & drink menu display with prices for TV / counter screen',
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
    void QRCode.toCanvas(
      canvasRef.current,
      activeUrl,
      {
        width: 224,
        margin: 3,
        color: {
          dark: '#14532D',
          light: '#FFFFFF',
        },
        errorCorrectionLevel: 'Q',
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
    if (!canLaunchDetached) return;
    setLaunchingDetached(true);
    setDetachedFallbackNotice(false);
    try {
      const ok = await launchDetachedWindow(shareMode, qrBranchId);
      if (ok) {
        showToast(
          lang === 'lo'
            ? shareMode === 'customer'
              ? 'ເປີດໜ້າຕ່າງສັ່ງອອນລາຍແລ້ວ! ສາມາດທົດລອງສັ່ງອາຫານ & ຈອງໂຕະໄດ້ເລີຍ.'
              : 'ເປີດໜ້າຕ່າງແຍກສຳເລັດ! ລາກໄປວາງໃສ່ຈໍ HDMI / USB ທີ 2/3/4 ແລະ ກົດເຕັມຈໍໄດ້ເລີຍ.'
            : shareMode === 'customer'
              ? 'Customer ordering preview window opened!'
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
    if (shareMode === 'customer') {
      setAppSurface('online_store');
      onClose();
      return;
    }
    if (shareMode === 'staff') {
      setAppSurface('staff');
      if (appSurface === 'staff') {
        showToast(lang === 'lo' ? 'ກຳລັງໃຊ້ງານຢູ່ໜ້າ Staff POS ແລ້ວ' : 'Already in Staff POS view', 'info');
      }
      onClose();
      return;
    }
    const { mode, station } = shareKeyToDisplayParams(shareMode);
    enterDisplayScreen(mode, station, qrBranchId);
    onClose();
  };

  const handleTestLinkHere = async () => {
    if (shareMode === 'staff') {
      handleOpenFullscreenHere();
      return;
    }
    setLaunchingDetached(true);
    setDetachedFallbackNotice(false);
    try {
      const ok = await launchDetachedWindow(shareMode, qrBranchId);
      if (ok) {
        onClose();
      } else {
        handleOpenFullscreenHere();
      }
    } finally {
      setLaunchingDetached(false);
    }
  };

  const handleSaveCustomBase = (val: string) => {
    if (val.trim() && isUnreachableQrBaseUrl(val)) {
      showToast(
        lang === 'lo'
          ? 'ບໍ່ສາມາດໃຊ້ localhost / ais-dev ເປັນ QR ໄຮ້ສາຍໄດ້ (ໂທລະສັບສະແກນບໍ່ເຫັນ). ກະລຸນາໃຊ້ .firebaseapp.com ຫຼື IP 192.168.x.x'
          : 'Cannot use localhost or preview URLs for wireless QR scanning. Please use .firebaseapp.com or a 192.168.x.x LAN IP.',
        'error',
      );
      return;
    }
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
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setShareMode('cfd')}
                className={`relative p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'cfd'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {isDetachedOpen('cfd') && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
                <Monitor className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍ 2: ລູກຄ້າເບິ່ງບິນ' : 'Screen 2: Customer'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('bank_transfers')}
                className={`relative p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'bank_transfers'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {isDetachedOpen('bank_transfers') && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
                <Landmark className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍເງິນໂອນເຂົ້າທະນາຄານ' : 'Bank Transfers Monitor'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('menu_board')}
                className={`relative p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'menu_board'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {isDetachedOpen('menu_board') && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
                <UtensilsCrossed className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍເມນູອາຫານ (TV)' : 'Menu Board (TV)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('kds_kitchen')}
                className={`relative p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'kds_kitchen'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {isDetachedOpen('kds_kitchen') && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
                <ChefHat className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍຄົວ (KDS)' : 'Kitchen KDS'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('kds_bar')}
                className={`relative p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'kds_bar'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {isDetachedOpen('kds_bar') && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
                <Coffee className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍບາ & ຂອງຫວານ' : 'Bar & Dessert'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('tables_tv')}
                className={`relative p-2.5 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'tables_tv'
                    ? 'bg-[#14532D] text-white border-[#14532D] shadow-sm'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                {isDetachedOpen('tables_tv') && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
                <Tv className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍ TV ໂຊໂຕະຫວ່າງ' : 'Live Tables TV'}</span>
              </button>
            </div>
          </div>

          {/* Wired HDMI / USB & Instant Screen Launchers + Live Test */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#F0F9F3] to-[#E5F4EA] border border-[#BBDAC5] space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#14532D]">
                <Cable className="w-4 h-4 shrink-0" />
                <span>
                  {isStationScreen
                    ? lang === 'lo'
                      ? 'ເປີດໜ້າຕ່າງແຍກສຳລັບຈໍ HDMI / USB (Win + P → Extend) & ທົດລອງ'
                      : 'Open Detached Monitor Window (HDMI / USB Extend) & Live Test'
                    : lang === 'lo'
                      ? 'ທົດລອງເປີດໜ້າຈໍນີ້ທັນທີ (ບໍ່ເດັ່ງໄປ Google AI Studio)'
                      : 'Test This Screen Live Right Now'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {currentDetachedMatches && (
                  <button
                    type="button"
                    onClick={() => closeDetachedWindow(shareMode)}
                    className="px-2.5 py-1 rounded-lg bg-red-100 text-red-800 text-[11px] font-bold hover:bg-red-200 cursor-pointer"
                  >
                    {lang === 'lo' ? 'ປິດໜ້າຕ່າງແຍກນີ້' : 'Close This Window'}
                  </button>
                )}
                {detachedScreens.length > 1 && (
                  <button
                    type="button"
                    onClick={() => closeDetachedWindow()}
                    className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 text-[11px] font-bold hover:bg-red-50 cursor-pointer"
                  >
                    {lang === 'lo' ? `ປິດທັງໝົດ (${detachedScreens.length})` : `Close All (${detachedScreens.length})`}
                  </button>
                )}
              </div>
            </div>

            {canLaunchDetached ? (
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
                      : shareMode === 'customer'
                        ? lang === 'lo'
                          ? 'ເປີດໜ້າຕ່າງແຍກ (ທົດລອງໜ້າສັ່ງອອນລາຍ)'
                          : 'Pop Out Window (Test Online Store)'
                        : lang === 'lo'
                          ? 'ເປີດໜ້າຕ່າງແຍກ → ລາກໄປຈໍ HDMI 2'
                          : 'Pop Out Window → Drag to Monitor 2'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleOpenFullscreenHere}
                  className="py-2.5 px-3 rounded-xl border border-[#14532D] bg-white text-[#14532D] text-xs font-bold hover:bg-emerald-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4 shrink-0" />
                  <span>
                    {shareMode === 'customer'
                      ? lang === 'lo'
                        ? 'ເປີດທົດລອງເທິງໜ້າຈໍນີ້ເລີຍ'
                        : 'Open Store View Here'
                      : lang === 'lo'
                        ? 'ສະແດງເທິງໜ້າຈໍນີ້ເລີຍ (Full Screen)'
                        : 'Show Fullscreen on This Window'}
                  </span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleOpenFullscreenHere}
                className="w-full py-2.5 px-3 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>{lang === 'lo' ? 'ເປີດທົດລອງໜ້າ Staff / POS ຕອນນີ້' : 'Switch to Staff / POS View Now'}</span>
              </button>
            )}

            {allowDirectSameOriginTab && (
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
            )}

            <p className="text-[11px] text-[#285337] leading-relaxed">
              {lang === 'lo'
                ? '• ກົດ "ເປີດໜ້າຕ່າງແຍກ" ແລ້ວລາກໜ້າຕ່າງນັ້ນໄປວາງໃສ່ຈໍ HDMI ທີ 2/3/4 (Win + P → Extend) ແລະ ກົດ "ເຕັມຈໍ" ຢູ່ຫົວໜ້າຕ່າງນັ້ນໄດ້ເລີຍ — ໃຊ້ງານ ແລະ ທົດລອງໄດ້ທັນທີ.'
                : '• Click "Pop Out Window", drag it onto your HDMI Monitor 2/3/4 (Win + P → Extend), and click Fullscreen on that window — works immediately for testing and live POS use.'}
            </p>

            {detachedFallbackNotice && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1 leading-relaxed">
                  {lang === 'lo' ? (
                    <>
                      <div className="font-bold">Browser ປິດກັ້ນໜ້າຕ່າງ Popup ຊົ່ວຄາວ:</div>
                      <div>
                        • ກົດໄອຄອນ <strong>Popup blocked</strong> ຢູ່ແຖບດ້ານຂວາເທິງຂອງ Chrome/Edge ແລ້ວເລືອກ <strong>Always allow pop-ups</strong> ຈາກນັ້ນກົດປຸ່ມ <strong>"ເປີດໜ້າຕ່າງແຍກ"</strong> ອີກຄັ້ງ (ຫຼື ກົດ <strong>"ສະແດງເທິງໜ້າຈໍນີ້ເລີຍ"</strong>).
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="font-bold">Browser blocked the popup window:</div>
                      <div>
                        Click the <strong>Pop-up blocked</strong> icon in the top-right address bar, choose <strong>Always allow pop-ups</strong>, and click <strong>Pop Out Window</strong> again (or use <strong>Show Fullscreen on This Window</strong>).
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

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

            {/* 1-Click Wireless Source Selector right above the QR */}
            <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2">
              <button
                type="button"
                onClick={() => handleSaveCustomBase(AI_STUDIO_PUBLISHED_URL)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                  shareBaseUrl === AI_STUDIO_PUBLISHED_URL
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-[#14532D] border-[#C7DFCE] hover:bg-emerald-50'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>
                  {lang === 'lo'
                    ? 'AI Studio Publish (ອັບເດດໂດຍບໍ່ຕ້ອງໂຫຼດໄຟລ໌)'
                    : 'AI Studio Live (Auto-updates on Publish)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveCustomBase(PERMANENT_HOSTING_URL)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                  shareBaseUrl === PERMANENT_HOSTING_URL
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-[#14532D] border-[#C7DFCE] hover:bg-emerald-50'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>
                  {lang === 'lo'
                    ? 'Firebase (.firebaseapp.com)'
                    : 'Firebase (.firebaseapp.com)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveCustomBase(ALT_HOSTING_URL)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                  shareBaseUrl === ALT_HOSTING_URL
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-white text-[#526056] border-[#E5DFD3] hover:bg-emerald-50'
                }`}
              >
                <Globe className="w-3 h-3" />
                <span>{lang === 'lo' ? 'ສຳຮອງ (.web.app)' : 'Backup (.web.app)'}</span>
              </button>
              {detectedLanOrigins[0] && (
                <button
                  type="button"
                  onClick={() => handleSaveCustomBase(detectedLanOrigins[0])}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                    shareBaseUrl === detectedLanOrigins[0]
                      ? 'bg-[#14532D] text-white border-[#14532D]'
                      : 'bg-white text-[#14532D] border-[#C7DFCE] hover:bg-emerald-50'
                  }`}
                >
                  <Wifi className="w-3 h-3" />
                  <span>{lang === 'lo' ? `Wi-Fi ຮ້ານ (${detectedLanOrigins[0].replace(/^https?:\/\//, '')})` : `Shop Wi-Fi (${detectedLanOrigins[0].replace(/^https?:\/\//, '')})`}</span>
                </button>
              )}
            </div>

            {hostHealth.firebaseapp !== 'checking' && (
              <div className="mb-2 text-[10.5px] font-semibold">
                {hostHealth.firebaseapp === 'ok' ? (
                  <span className="text-emerald-700">
                    ✓{' '}
                    {lang === 'lo'
                      ? '.firebaseapp.com ພ້ອມສະແກນແລ້ວ'
                      : '.firebaseapp.com is reachable & ready to scan'}
                    {hostHealth.webapp === 'fail'
                      ? lang === 'lo'
                        ? ' (.web.app ຖືກບລັອກໂດຍເຄືອຂ່າຍ — ລະບົບປ່ຽນມາໃຊ້ .firebaseapp.com ແລ້ວ)'
                        : ' (.web.app blocked on this network — switched to .firebaseapp.com)'
                      : ''}
                  </span>
                ) : hostHealth.webapp === 'ok' ? (
                  <button
                    type="button"
                    onClick={() => handleSaveCustomBase(ALT_HOSTING_URL)}
                    className="text-amber-700 underline cursor-pointer"
                  >
                    {lang === 'lo'
                      ? '⚠️ .firebaseapp.com ຊ້າໃນເຄືອຂ່າຍນີ້ — ກົດເພື່ອສະຫຼັບໄປໃຊ້ .web.app'
                      : '⚠️ Switch to .web.app for this network'}
                  </button>
                ) : (
                  <span className="text-amber-700">
                    {lang === 'lo'
                      ? '⚠️ ກວດສອບເຄືອຂ່າຍອິນເຕີເນັດ ຫຼື ໃຊ້ Shop Wi-Fi IP ຈາກ Start-...-Local.bat'
                      : '⚠️ Check internet or use Shop Wi-Fi IP via Start-...-Local.bat'}
                  </span>
                )}
              </div>
            )}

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
              {allowDirectSameOriginTab ? (
                <a
                  href={sameOriginUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-3 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] text-xs font-bold hover:bg-[#FAF7F2] inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ທົດລອງເປີດລິ້ງນີ້ (Tab ໃໝ່)' : 'Test Link (New Tab)'}</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled={launchingDetached}
                  onClick={() => void handleTestLinkHere()}
                  className="w-full py-2.5 px-3 rounded-xl border border-[#14532D] bg-white text-[#14532D] text-xs font-bold hover:bg-emerald-50 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{lang === 'lo' ? 'ກົດທົດລອງລິ້ງນີ້ເລີຍ (Test Live)' : 'Test Link Live Here'}</span>
                </button>
              )}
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
                      ? 'QR ແລະ ລິ້ງຊີ້ໄປທີ່ AI Studio Cloud (ais-pre-...) ແລ້ວ — ກົດ Publish ໃນ AI Studio ຄັ້ງດຽວ ເຄື່ອງອື່ນກໍເຫັນເວີຊັນໃໝ່ທັນທີ ໂດຍບໍ່ຕ້ອງ Download ໄຟລ໌!'
                      : 'QR & links now point to your AI Studio Published URL (ais-pre-...) — click Publish in AI Studio once and all devices see updates immediately without downloading files!'
                    : isLocalHost
                      ? lang === 'lo'
                        ? localBridgeSupported
                          ? 'ກຳລັງໃຊ້ Local Server — QR ເລືອກ IP Wi-Fi / USB LAN ໃຫ້ອັດຕະໂນມັດ (ຈໍ 2/3/4 ເຊື່ອມຕໍ່ໂດຍບໍ່ຕ້ອງ Login Google):'
                          : 'ກຳລັງໃຊ້ Localhost — ສຳລັບ iPad/ມືຖື Wi-Fi ໃຫ້ເລືອກ IP Wi-Fi/USB ຂອງຄອມ ຫຼື ລິ້ງຖາວອນ:'
                        : 'Running on localhost — pick your PC Wi-Fi/USB LAN IP or permanent hosting URL:'
                      : lang === 'lo'
                        ? 'ຕັ້ງຄ່າ Base URL ສຳລັບ QR / Wi-Fi / USB ພາຍໃນຮ້ານ'
                        : 'Configure Store Wi-Fi / USB / Custom Base URL for QR'}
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

            {detectedLanOrigins.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10.5px] font-bold text-emerald-900">
                  {lang === 'lo' ? 'IP Wi-Fi / USB ຂອງຄອມນີ້:' : 'Detected PC Wi-Fi / USB IPs:'}
                </span>
                {(detectedLanEntries.length > 0
                  ? detectedLanEntries
                  : detectedLanOrigins.map((u) => ({ url: u, name: '', isUsb: false }))
                ).map((entry) => (
                  <button
                    key={entry.url}
                    type="button"
                    onClick={() => handleSaveCustomBase(entry.url)}
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-mono-num font-bold cursor-pointer ${
                      shareBaseUrl === entry.url
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-white text-[#14532D] border-emerald-400 hover:bg-emerald-50'
                    }`}
                  >
                    {entry.isUsb ? '🔌 USB ' : '📶 '}
                    {entry.url}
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
                    placeholder="https://restau-coffees-shop-tld.firebaseapp.com or http://192.168.1.10:4173"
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
                    {lang === 'lo' ? 'ໃຊ້ .firebaseapp.com (ແນະນຳ)' : 'Use .firebaseapp.com'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveCustomBase(ALT_HOSTING_URL)}
                    className="px-2 py-1 rounded bg-white border border-amber-300 text-[10.5px] font-semibold hover:bg-amber-100 cursor-pointer"
                  >
                    {lang === 'lo' ? 'ໃຊ້ .web.app (ສຳຮອງ)' : 'Use .web.app'}
                  </button>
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
                  : isAiStudioLive
                    ? lang === 'lo'
                      ? 'ກັອບລິ້ງ Cloud (AI Studio)'
                      : 'Copy Cloud Link'
                    : lang === 'lo'
                      ? 'ກັອບລິ້ງຖາວອນ (.firebaseapp.com)'
                      : 'Copy Live URL'}
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F9F5] border border-[#DCE8DF] text-[11px] text-[#33513E] space-y-1.5 leading-relaxed">
            <div className="font-bold text-[#14532D]">
              {lang === 'lo' ? 'ວິທີເຊື່ອມຕໍ່ທັງ 3 ແບບ (HDMI · ສາຍ USB · ໄຮ້ສາຍ):' : 'How to Connect All 3 Modes (HDMI · USB · Wireless):'}
            </div>
            <p>
              {lang === 'lo'
                ? '1. ສາຍ HDMI / USB-C ຕໍ່ຈໍທີ 2/3/4 ກັບຄອມ: ກົດ Win + P → Extend ແລ້ວກົດ "ເປີດໜ້າຕ່າງແຍກ" ລາກໄປວາງຈໍ 2/3/4. ກົດບິນໃດໃນ POS ຈໍ 2 ຈະປ່ຽນຕາມທັນທີ.'
                : '1. HDMI / USB-C Monitor 2/3/4 on PC: Press Win + P → Extend, click "Pop Out Window" and drag onto Monitor 2/3/4.'}
            </p>
            <p>
              {lang === 'lo'
                ? '2. ສາຍ USB ກັບ iPad / ແທັບເລັດ (USB Tethering ຫຼື ຈໍເສີມ USB): ເປີດແອັບຜ່ານ Start-Restaurant-and-SD-Coffee-TLD-Local.bat ເທິງຄອມ Windows, ຈາກນັ້ນເລືອກ IP 🔌 USB / 📶 Wi-Fi ຂ້າງເທິງແລ້ວສະແກນ QR — ຈໍ 2, ຈໍ 3 (ຄົວ), ຈໍ 4 (ບາ) ຈະໃຊ້ງານໄດ້ທັນທີໂດຍບໍ່ຕິດ Login Google!'
                : '2. USB Cable to iPad / Android Tablet (USB Tethering or USB Display): Run Start-Restaurant-and-SD-Coffee-TLD-Local.bat on Windows, pick the PC USB/Wi-Fi IP above, and scan QR — Screen 2, 3, and 4 sync live with zero Google login errors!'}
            </p>
            <p>
              {lang === 'lo'
                ? '3. ໄຮ້ສາຍ (Wi-Fi / 4G/5G): ສະແກນ QR ລິ້ງຖາວອນ (.firebaseapp.com) ຂ້າງເທິງ (ສຳລັບຈໍຄົວ/ບາຜ່ານອິນເຕີເນັດ ໃຫ້ Login ດ້ວຍບັນຊີພະນັກງານ 1 ຄັ້ງ, ຫຼື ໃຊ້ IP Wi-Fi ຂອງຄອມຫຼັກພາຍໃນຮ້ານເພື່ອໃຊ້ທັນທີໂດຍບໍ່ຕ້ອງ Login).'
                : '3. Wireless (Wi-Fi / Internet): Scan the .firebaseapp.com QR above (cloud Kitchen/Bar signs in once with Staff Google, or use Shop PC Wi-Fi IP for zero-login instant sync).'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
