import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BellRing, Check, Play, Volume2, VolumeX, X } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import {
  playNewOrderSound,
  playOnlineOrderSound,
  playOrderReadySound,
  unlockSoundAudio,
} from '../utils/soundAlerts';

interface SoundControlButtonProps {
  variant?: 'launcher' | 'shell';
}

export function SoundControlButton({ variant = 'shell' }: SoundControlButtonProps) {
  const {
    lang,
    soundMuteOnlineOrder,
    setSoundMuteOnlineOrder,
    soundMuteNewOrder,
    setSoundMuteNewOrder,
    soundMuteReady,
    setSoundMuteReady,
  } = useCafe();

  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 56,
    left: 16,
    width: 356,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  const enabledCount =
    (soundMuteOnlineOrder ? 0 : 1) + (soundMuteNewOrder ? 0 : 1) + (soundMuteReady ? 0 : 1);
  const allMuted = enabledCount === 0;
  const someMuted = enabledCount > 0 && enabledCount < 3;

  const updatePopoverPosition = () => {
    const el = btnRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const popWidth = Math.min(360, Math.max(280, window.innerWidth - 24));
    const maxLeft = Math.max(12, window.innerWidth - popWidth - 12);
    const desiredLeft = rect.right - popWidth;
    const left = Math.max(12, Math.min(maxLeft, Math.round(desiredLeft)));
    const top = Math.max(12, Math.min(window.innerHeight - 180, Math.round(rect.bottom + 8)));
    setPos({ top, left, width: popWidth });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();
    const onResizeOrScroll = () => updatePopoverPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (popRef.current?.contains(target) || btnRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleTestOnline = () => {
    void unlockSoundAudio().then(() => {
      playOnlineOrderSound(lang, undefined, { force: true });
    });
  };

  const handleTestKitchen = () => {
    void unlockSoundAudio().then(() => {
      playNewOrderSound(lang, undefined, { force: true });
    });
  };

  const handleTestReady = () => {
    void unlockSoundAudio().then(() => {
      playOrderReadySound(lang, undefined, { force: true });
    });
  };

  const buttonClass =
    variant === 'launcher'
      ? `relative w-9 h-9 rounded-xl border inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
          allMuted
            ? 'bg-black/35 border-white/20 text-white/75 hover:bg-black/45'
            : someMuted
              ? 'bg-amber-400/95 border-amber-300 text-[#1A241E] hover:bg-amber-300'
              : 'bg-black/25 hover:bg-black/35 border-white/20 text-white'
        }`
      : `relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl border inline-flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
          allMuted
            ? 'border-[#DFD8CA] bg-white text-[#526056] hover:bg-[#FAF7F2]'
            : someMuted
              ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100/70'
              : 'border-[#AED8BC] bg-[#EAF7EE] text-[#14532D] hover:bg-[#DCF0E2]'
        }`;

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popRef}
            style={{ top: `${pos.top}px`, left: `${pos.left}px`, width: `${pos.width}px` }}
            className="fixed z-[9999] max-h-[calc(100vh-24px)] overflow-y-auto bg-white border border-[#DFD8CA] rounded-2xl shadow-2xl text-[#1A241E] no-print"
          >
            <div className="px-4 py-3 bg-gradient-to-r from-[#FAF7F2] to-[#F1F6F2] border-b border-[#E5DFD3] flex items-center justify-between gap-2 sticky top-0 z-10">
              <div className="flex items-center gap-2 min-w-0">
                <BellRing className="w-4 h-4 text-[#14532D] shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#1A241E] truncate">
                    {lang === 'lo' ? 'ຕັ້ງຄ່າສຽງແຈ້ງເຕືອນແຍກ 3 ລາຍການ' : '3 Separate Alert Sound Controls'}
                  </div>
                  <div className="text-[10.5px] text-[#526056] truncate">
                    {lang === 'lo'
                      ? 'ແຍກສຽງ ແລະ ປຸ່ມເປີດ-ປິດຂອງໃຜລາວ ພ້ອມທົດສອບໄດ້ທັນທີ'
                      : 'Distinct sound & individual toggle for each alert'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-[#526056] hover:bg-[#E5DFD3]/60 cursor-pointer shrink-0"
                aria-label={lang === 'lo' ? 'ປິດ' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2.5">
              {/* 1. Online Order / Table Booking Alert */}
              <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {lang === 'lo' ? '1. ສຽງເຕືອນຈາກອອນລາຍ' : '1. Online Order Alert'}
                    </div>
                    <div className="text-[11px] text-[#526056]">
                      {lang === 'lo'
                        ? 'ເມື່ອລູກຄ້າສັ່ງຊື້ ຫຼື ຈອງໂຕະຜ່ານໜ້າເວັບອອນລາຍ'
                        : 'When online orders or bookings arrive'}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                      soundMuteOnlineOrder
                        ? 'bg-red-100 text-red-700 border border-red-200'
                        : 'bg-sky-100 text-sky-800 border border-sky-200'
                    }`}
                  >
                    {soundMuteOnlineOrder
                      ? lang === 'lo'
                        ? 'ປິດຢູ່'
                        : 'Muted'
                      : lang === 'lo'
                        ? 'ເປີດຢູ່'
                        : 'On'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !soundMuteOnlineOrder;
                      setSoundMuteOnlineOrder(nextMuted);
                      if (!nextMuted) {
                        handleTestOnline();
                      }
                    }}
                    className={`flex-1 h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer border transition-colors ${
                      soundMuteOnlineOrder
                        ? 'bg-[#0369A1] text-white border-[#0369A1] hover:bg-[#075985]'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                    }`}
                  >
                    {soundMuteOnlineOrder ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ກົດເພື່ອເປີດສຽງ' : 'Enable Sound'}</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ກົດເພື່ອປິດສຽງ' : 'Mute Sound'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestOnline}
                    className="h-8 px-3 rounded-lg bg-white border border-sky-200 text-sky-800 hover:bg-sky-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{lang === 'lo' ? 'ທົດສອບ' : 'Test'}</span>
                  </button>
                </div>
              </div>

              {/* 2. Kitchen / KDS Incoming Ticket Alert */}
              <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {lang === 'lo' ? '2. ສຽງສັ່ງເຂົ້າຈໍຄົວ' : '2. Kitchen Incoming Alert'}
                    </div>
                    <div className="text-[11px] text-[#526056]">
                      {lang === 'lo'
                        ? 'ສຽງແຈ້ງເມື່ອມີບິນສັ່ງອາຫານ/ເຄື່ອງດື່ມສົ່ງເຂົ້າຈໍຄົວ'
                        : 'Bell when new tickets arrive at Kitchen / Bar KDS'}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                      soundMuteNewOrder
                        ? 'bg-red-100 text-red-700 border border-red-200'
                        : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {soundMuteNewOrder
                      ? lang === 'lo'
                        ? 'ປິດຢູ່'
                        : 'Muted'
                      : lang === 'lo'
                        ? 'ເປີດຢູ່'
                        : 'On'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !soundMuteNewOrder;
                      setSoundMuteNewOrder(nextMuted);
                      if (!nextMuted) {
                        handleTestKitchen();
                      }
                    }}
                    className={`flex-1 h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer border transition-colors ${
                      soundMuteNewOrder
                        ? 'bg-[#14532D] text-white border-[#14532D] hover:bg-[#166534]'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                    }`}
                  >
                    {soundMuteNewOrder ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ກົດເພື່ອເປີດສຽງ' : 'Enable Sound'}</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ກົດເພື່ອປິດສຽງ' : 'Mute Sound'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestKitchen}
                    className="h-8 px-3 rounded-lg bg-white border border-[#C7DFCE] text-[#14532D] hover:bg-[#EAF7EE] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{lang === 'lo' ? 'ທົດສອບ' : 'Test'}</span>
                  </button>
                </div>
              </div>

              {/* 3. Order Ready to Serve Alert */}
              <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1A241E]">
                      {lang === 'lo' ? '3. ສຽງແຕ່ງສຳເລັດພ້ອມເສີບ' : '3. Order Ready to Serve'}
                    </div>
                    <div className="text-[11px] text-[#526056]">
                      {lang === 'lo'
                        ? 'ກະດິ່ງແຈ້ງເມື່ອຄົວ/ບາກົດແຕ່ງສຳເລັດພ້ອມເສີບແລ້ວ'
                        : 'Service bell when kitchen/bar marks items ready'}
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${
                      soundMuteReady
                        ? 'bg-red-100 text-red-700 border border-red-200'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {soundMuteReady
                      ? lang === 'lo'
                        ? 'ປິດຢູ່'
                        : 'Muted'
                      : lang === 'lo'
                        ? 'ເປີດຢູ່'
                        : 'On'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextMuted = !soundMuteReady;
                      setSoundMuteReady(nextMuted);
                      if (!nextMuted) {
                        handleTestReady();
                      }
                    }}
                    className={`flex-1 h-8 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer border transition-colors ${
                      soundMuteReady
                        ? 'bg-[#B45309] text-white border-[#B45309] hover:bg-[#92400E]'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                    }`}
                  >
                    {soundMuteReady ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ກົດເພື່ອເປີດສຽງ' : 'Enable Sound'}</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ກົດເພື່ອປິດສຽງ' : 'Mute Sound'}</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleTestReady}
                    className="h-8 px-3 rounded-lg bg-white border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>{lang === 'lo' ? 'ທົດສອບ' : 'Test'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={
          lang === 'lo'
            ? 'ຕັ້ງຄ່າເປີດ-ປິດ & ທົດສອບສຽງແຈ້ງເຕືອນ 3 ລາຍການ'
            : 'Configure & Test 3 Alert Sounds'
        }
        title={
          lang === 'lo'
            ? 'ຕັ້ງຄ່າເປີດ-ປິດ & ທົດສອບສຽງແຈ້ງເຕືອນ 3 ລາຍການ'
            : 'Configure & Test 3 Alert Sounds'
        }
        className={buttonClass}
      >
        {allMuted ? <VolumeX className="w-4 h-4 shrink-0" /> : <Volume2 className="w-4 h-4 shrink-0" />}
        {someMuted && (
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-600" />
        )}
      </button>

      {popoverNode}
    </>
  );
}
