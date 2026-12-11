import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  ChefHat,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Monitor,
  QrCode,
  Smartphone,
  Tv,
  Wifi,
  X,
} from 'lucide-react';
import { useCafe } from '../context/CafeContext';

type ShareMode = 'customer' | 'staff' | 'cfd' | 'kds_kitchen' | 'kds_bar' | 'tables_tv';

const PERMANENT_HOSTING_URL = 'https://restau-coffees-shop-tld.web.app';

export function ShareQrModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang, settings, effectiveBranchId, showToast } = useCafe();
  const [shareMode, setShareMode] = useState<ShareMode>('customer');
  const [copiedType, setCopiedType] = useState<'url' | 'perm' | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : PERMANENT_HOSTING_URL;
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const brParam = effectiveBranchId ? `&branch=${encodeURIComponent(effectiveBranchId)}` : '';

  const buildPath = (mode: ShareMode) => {
    switch (mode) {
      case 'customer':
        return '/?order=1';
      case 'staff':
        return '/?mode=staff';
      case 'cfd':
        return `/?display=customer${brParam}`;
      case 'kds_kitchen':
        return `/?display=kds&station=kitchen${brParam}`;
      case 'kds_bar':
        return `/?display=kds&station=bar_dessert${brParam}`;
      case 'tables_tv':
        return `/?display=tables${brParam}`;
    }
  };

  const activeUrl = `${origin}${buildPath(shareMode)}`;
  const activePermanentUrl = `${PERMANENT_HOSTING_URL}${buildPath(shareMode)}`;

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
          lo: 'ເປີດເທິງຈໍທີ 2 ຫຼື ແທັບເລັດໜ້າເຄົາເຕີ ເພື່ອໃຫ້ລູກຄ້າເຫັນບິນ ແລະ ຍອດຊຳລະສົດ',
          en: 'Open on counter second screen or tablet so customers see their live itemized bill',
        };
      case 'kds_kitchen':
        return {
          lo: 'ເປີດເທິງຈໍ/ແທັບເລັດໃນຄົວ ເພື່ອເບິ່ງລາຍການອາຫານ ແລະ ກົດ "ກຳລັງປຸງແຕ່ງ / ພ້ອມເສີບ"',
          en: 'Open on kitchen screen/tablet to track dishes and tap Preparing / Ready',
        };
      case 'kds_bar':
        return {
          lo: 'ເປີດເທິງຈໍ/ແທັບເລັດຫ້ອງບາກາເຟ & ຂອງຫວານ ເພື່ອຮັບອໍເດີເຄື່ອງດື່ມ-ເຄັກແຍກສະເພາະ',
          en: 'Open on Bar & Dessert counter screen to handle beverage and dessert tickets',
        };
      case 'tables_tv':
        return {
          lo: 'ເປີດເທິງຈໍ TV ຫຼື ແທັບເລັດໜ້າຮ້ານ ເພື່ອໂຊສະຖານະໂຕະຫວ່າງ/ບໍ່ຫວ່າງໃຫ້ລູກຄ້າເຫັນສົດ',
          en: 'Open on lobby Smart TV or tablet to display live available tables in store',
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

  const storeTitle = lang === 'lo' ? settings.businessNameLo || 'Restaurant and SD Coffee TLD' : 'Restaurant and SD Coffee TLD';

  const handleCopy = (text: string, type: 'url' | 'perm') => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedType(type);
    showToast(
      lang === 'lo' ? 'ກັອບປີ້ລິ້ງແລ້ວ! ສາມາດສົ່ງໃຫ້ລູກຄ້າ ຫຼື ຕໍ່ໜ້າຈໍໄດ້ເລີຍ.' : 'Link copied! Ready to use.',
      'success',
    );
    setTimeout(() => setCopiedType(null), 2000);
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
        className="bg-white border border-[#E5DFD3] rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#14532D] to-[#1D6A3B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {lang === 'lo' ? 'ແຊລິ້ງ, QR ມືຖື & ຕໍ່ໜ້າຈໍແຍກໃນຮ້ານ' : 'Share Links, Mobile QR & Multi-Screen Displays'}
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
              {lang === 'lo' ? 'ຈໍສະແດງຜົນແຍກພາຍໃນຮ້ານ (ຕໍ່ຈໍທີ 2 / ແທັບເລັດ / TV)' : 'In-Store Dedicated Station Screens'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setShareMode('cfd')}
                className={`p-2 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'cfd'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <Monitor className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍລູກຄ້າເບິ່ງບິນ' : 'Customer Bill'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('kds_kitchen')}
                className={`p-2 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'kds_kitchen'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <ChefHat className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍຄົວ (KDS)' : 'Kitchen Screen'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('kds_bar')}
                className={`p-2 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'kds_bar'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <Coffee className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍບາ & ຂອງຫວານ' : 'Bar & Dessert'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShareMode('tables_tv')}
                className={`p-2 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-1 cursor-pointer text-center ${
                  shareMode === 'tables_tv'
                    ? 'bg-[#14532D] text-white border-[#14532D]'
                    : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                }`}
              >
                <Tv className="w-4 h-4" />
                <span>{lang === 'lo' ? 'ຈໍໂຊໂຕະຫວ່າງ' : 'Live Tables TV'}</span>
              </button>
            </div>
          </div>

          {/* QR Preview Card */}
          <div className="bg-gradient-to-b from-[#FAF7F2] to-white border border-[#E5DFD3] rounded-2xl p-4 flex flex-col items-center text-center">
            <div className="bg-white p-3 rounded-2xl border border-[#DCE6DE] shadow-sm">
              <canvas ref={canvasRef} className="block w-[190px] h-[190px]" />
            </div>
            <p className="mt-3 text-xs font-bold text-[#14532D]">{lang === 'lo' ? modeDescription.lo : modeDescription.en}</p>
            <div className="mt-2 w-full flex items-center gap-1.5">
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
                <span>{copiedType === 'url' ? (lang === 'lo' ? 'ກັອບແລ້ວ' : 'Copied') : lang === 'lo' ? 'ກັອບປີ້' : 'Copy'}</span>
              </button>
            </div>

            <div className="mt-3 w-full grid grid-cols-2 gap-2">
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
                <span>{lang === 'lo' ? 'ເປີດໜ້າຈໍນີ້ເລີຍ' : 'Open Screen'}</span>
              </a>
            </div>
          </div>

          {isLocalHost && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {lang === 'lo'
                    ? 'ກຳລັງເປີດຜ່ານ localhost — ສຳລັບແຈກລູກຄ້ານອກຮ້ານ / ແທັບເລັດອື່ນໃຫ້ໃຊ້ລິ້ງຖາວອນ:'
                    : 'Running on localhost — for external devices or tablets, use the permanent hosting link:'}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <code className="flex-1 min-w-0 truncate px-2 py-1 rounded bg-white border border-amber-200 font-mono-num text-[11px]">
                  {activePermanentUrl}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(activePermanentUrl, 'perm')}
                  className="px-2.5 py-1 rounded bg-amber-700 text-white text-[11px] font-bold hover:bg-amber-800 cursor-pointer shrink-0"
                >
                  {copiedType === 'perm' ? (lang === 'lo' ? 'ກັອບແລ້ວ' : 'Copied') : lang === 'lo' ? 'ກັອບລິ້ງຖາວອນ' : 'Copy Live URL'}
                </button>
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-xl bg-[#F4F9F5] border border-[#DCE8DF] text-[11px] text-[#33513E] space-y-1.5 leading-relaxed">
            <div className="font-bold text-[#14532D]">
              {lang === 'lo' ? 'ວິທີເຊື່ອມຕໍ່ຫຼາຍໜ້າຈໍ (Multi-Screen):' : 'How to Connect Multiple Screens:'}
            </div>
            <p>
              {lang === 'lo'
                ? '• ຕໍ່ 2 ຈໍໃນຄອມດຽວກັນ (HDMI): ກົດ "ເປີດໜ້າຈໍນີ້ເລີຍ" ແລ້ວລາກໜ້າຕ່າງ Browser ນັ້ນໄປໃສ່ຈໍທີ 2 ແລ້ວກົດ "ເຕັມຈໍ".'
                : '• Dual HDMI Monitor on same PC: Click "Open Screen", drag the browser tab onto the second monitor, and click Fullscreen.'}
            </p>
            <p>
              {lang === 'lo'
                ? '• ຕໍ່ແທັບເລັດ / iPad / Smart TV ແຍກ: ສະແກນ QR ດ້ານເທິງ ຫຼື ກັອບລິ້ງຖາວອນໄປເປີດໃນອຸປະກອນເຫຼົ່ານັ້ນຜ່ານ Wi-Fi ຮ້ານ.'
                : '• Separate Tablet / iPad / Smart TV: Scan the QR above or open the permanent link on that device over Wi-Fi.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
