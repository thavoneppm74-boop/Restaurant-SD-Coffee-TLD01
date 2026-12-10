import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Globe, QrCode, Smartphone, Wifi, X } from 'lucide-react';
import { useCafe } from '../context/CafeContext';

type ShareMode = 'customer' | 'staff';

const PERMANENT_HOSTING_URL = 'https://restaurant-and-cafe-system.web.app';

export function ShareQrModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang, settings, showToast } = useCafe();
  const [shareMode, setShareMode] = useState<ShareMode>('customer');
  const [copiedType, setCopiedType] = useState<'url' | 'perm' | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : PERMANENT_HOSTING_URL;
  const isLocalHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const customerUrl = `${origin}/?order=1`;
  const staffUrl = `${origin}/?mode=staff`;
  const activeUrl = shareMode === 'customer' ? customerUrl : staffUrl;

  const permanentCustomerUrl = `${PERMANENT_HOSTING_URL}/?order=1`;
  const permanentStaffUrl = `${PERMANENT_HOSTING_URL}/?mode=staff`;
  const activePermanentUrl = shareMode === 'customer' ? permanentCustomerUrl : permanentStaffUrl;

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
      lang === 'lo' ? 'ກັອບປີ້ລິ້ງແລ້ວ! ສາມາດສົ່ງໃຫ້ລູກຄ້າ ຫຼື ພະນັກງານໄດ້ເລີຍ.' : 'Link copied! Ready to share.',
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

      // Soft warm cream card background
      ctx.fillStyle = '#FAF7F2';
      ctx.fillRect(0, 0, card.width, card.height);

      // Forest green top banner
      ctx.fillStyle = '#14532D';
      ctx.fillRect(0, 0, card.width, 136);

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText('Restaurant and SD Coffee TLD', card.width / 2, 62);

      ctx.font = '600 20px sans-serif';
      ctx.fillStyle = '#DCFCE7';
      ctx.fillText(
        shareMode === 'customer'
          ? lang === 'lo'
            ? 'ສະແກນ QR ເພື່ອເບິ່ງເມນູ, ຈອງໂຕະ & ສັ່ງອາຫານອອນລາຍ'
            : 'Scan QR to View Menu, Reserve Table & Order Online'
          : lang === 'lo'
            ? 'ສະແກນ QR ເຂົ້າໃຊ້ງານລະບົບພະນັກງານ (POS / KDS)'
            : 'Scan QR for Staff Login (POS / KDS)',
        card.width / 2,
        104,
      );

      // White inner frame for QR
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
          ? 'ເປີດໄດ້ທັງມືຖື iPhone / Android / Tablet / PC (Wi-Fi & 4G/5G)'
          : 'Works on iPhone, Android, Tablet & PC over Wi-Fi or 4G/5G',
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
        className="bg-white border border-[#E5DFD3] rounded-2xl max-w-lg w-full shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#14532D] to-[#1D6A3B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold truncate">
                {lang === 'lo' ? 'ແຊລິ້ງ & QR ມືຖື (ເປີດນອກຮ້ານ / 4G / Wi-Fi)' : 'Share Link & Mobile QR Code'}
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
          {/* Customer vs Staff QR switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#FAF7F2] border border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => setShareMode('customer')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                shareMode === 'customer' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:bg-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'QR ລູກຄ້າສັ່ງອອນລາຍ / ຈອງໂຕະ' : 'Customer Menu & Booking QR'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShareMode('staff')}
              className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                shareMode === 'staff' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:bg-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'QR ພະນັກງານ / ມືຖື POS' : 'Staff POS / Mobile QR'}</span>
            </button>
          </div>

          {/* QR Preview Card */}
          <div className="bg-gradient-to-b from-[#FAF7F2] to-white border border-[#E5DFD3] rounded-2xl p-4 flex flex-col items-center text-center">
            <div className="bg-white p-3 rounded-2xl border border-[#DCE6DE] shadow-sm">
              <canvas ref={canvasRef} className="block w-[200px] h-[200px]" />
            </div>
            <p className="mt-3 text-xs font-bold text-[#14532D]">
              {shareMode === 'customer'
                ? lang === 'lo'
                  ? 'ລູກຄ້າສະແກນ QR ນີ້ເພື່ອເປີດໜ້າເມນູ & ສັ່ງອາຫານອອນລາຍໄດ້ເລີຍ'
                  : 'Customers scan this QR to open the menu & order online directly'
                : lang === 'lo'
                  ? 'ພະນັກງານສະແກນ QR ນີ້ເພື່ອເຂົ້າໜ້າ Login / POS ຜ່ານມືຖືຫຼືແທັບເລັດ'
                  : 'Staff scan this QR to open Login / POS on mobile or tablet'}
            </p>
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
                rel="noreferrer"
                className="w-full py-2.5 px-3 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] text-xs font-bold hover:bg-[#FAF7F2] inline-flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ທົດສອບເປີດລິ້ງ' : 'Open Link'}</span>
              </a>
            </div>
          </div>

          {/* Permanent URL vs Local Info */}
          {isLocalHost && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <Wifi className="w-3.5 h-3.5 text-amber-700" />
                <span>
                  {lang === 'lo'
                    ? 'ກຳລັງເປີດຜ່ານ localhost — ສຳລັບແຈກລູກຄ້ານອກຮ້ານ / 4G ໃຫ້ໃຊ້ລິ້ງຖາວອນ:'
                    : 'Running on localhost — for external 4G/internet sharing, use the permanent hosting link:'}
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

          {/* Clear usage & permanence note */}
          <div className="p-3.5 rounded-xl bg-[#F4F9F5] border border-[#DCE8DF] text-[11px] text-[#33513E] space-y-1.5 leading-relaxed">
            <div className="font-bold text-[#14532D]">
              {lang === 'lo' ? 'ຂໍ້ມູນສຳຄັນກ່ຽວກັບລິ້ງຖາວອນ & ການສະແກນ QR:' : 'Permanent URL & Access Guide:'}
            </div>
            <p>
              {lang === 'lo'
                ? '1. ລິ້ງ Hosting ຖາວອນນີ້ຈະບໍ່ປ່ຽນແປງເລີຍ ເຖິງແມ່ນຈະອັບເດດໂຄ້ດໃໝ່ໃນອະນາຄົດ (QR ທີ່ພິມຕິດໂຕະ/ປ້າຍຮ້ານໃຊ້ໄດ້ຕະຫຼອດ).'
                : '1. The permanent Hosting URL never changes when you update the app — printed table QR codes keep working forever.'}
            </p>
            <p>
              {lang === 'lo'
                ? '2. ໃຊ້ໄດ້ທັງໃນວົງ Wi-Fi ຮ້ານ ແລະ ຜ່ານອິນເຕີເນັດມືຖື 4G/5G ຈາກທຸກບ່ອນ.'
                : '2. Works seamlessly both on in-store Wi-Fi and outside over 4G/5G mobile data.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
