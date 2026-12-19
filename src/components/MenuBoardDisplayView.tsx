import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Coffee, Maximize2, Minimize2, UtensilsCrossed, X } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { convertCurrency, formatMoney, sortProductsByCategoryAndOrder } from '../utils/cafeMath';
import type { ShareScreenKey } from '../utils/displayLinks';
import { BrandLogo } from './BrandLogo';

export function MenuBoardDisplayView({
  inDetachedWindow = false,
  detachedKey = 'menu_board',
}: {
  inDetachedWindow?: boolean;
  detachedKey?: ShareScreenKey;
} = {}) {
  const {
    lang,
    setLang,
    displayCurrency,
    setDisplayCurrency,
    settings,
    categories,
    products,
    effectiveBranchId,
    exitDisplayScreen,
    closeDetachedWindow,
  } = useCafe();

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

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

  const sortedCategories = useMemo(
    () =>
      [...categories]
        .filter((c) => c.isActive !== false)
        .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999)),
    [categories],
  );

  const visibleProducts = useMemo(() => {
    const active = products.filter((p) => {
      if (p.isArchived || !p.isActive) return false;
      const ov = p.branchOverrides?.[effectiveBranchId];
      if (ov && ov.isActive === false) return false;
      if (selectedCat !== 'all' && p.categoryId !== selectedCat) return false;
      return true;
    });
    return sortProductsByCategoryAndOrder(active, categories);
  }, [categories, effectiveBranchId, products, selectedCat]);

  const storeTitle = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;

  return (
    <div
      ref={containerRef}
      className="min-h-screen bg-gradient-to-br from-[#FFF9EE] via-[#F7F1E3] to-[#ECF5EE] text-[#1A241E] flex flex-col"
    >
      <header className="px-5 py-3.5 bg-gradient-to-r from-[#14532D] via-[#166534] to-[#15803D] text-white shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BrandLogo size="md" bare />
          <div>
            <div className="text-lg sm:text-xl font-extrabold flex items-center gap-2">
              <UtensilsCrossed className="w-5 h-5 text-amber-300" />
              <span>{lang === 'lo' ? `ເມນູອາຫານ & ເຄື່ອງດື່ມ · ${storeTitle}` : `Menu Board · ${storeTitle}`}</span>
            </div>
            <div className="text-xs text-emerald-100">
              {lang === 'lo' ? 'ລາຄາອັບເດດຕາມໜ້າຮ້ານສົດ' : 'Live In-Store Menu & Prices'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={displayCurrency}
            onChange={(e) => setDisplayCurrency(e.target.value as typeof displayCurrency)}
            className="h-9 px-2.5 rounded-xl bg-white text-[#14532D] text-xs font-extrabold cursor-pointer"
          >
            <option value="LAK">LAK (₭)</option>
            <option value="THB">THB (฿)</option>
            <option value="USD">USD ($)</option>
          </select>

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
            className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
          >
            {inDetachedWindow ? <X className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4" />}
            <span>{lang === 'lo' ? 'ປິດ' : 'Close'}</span>
          </button>
        </div>
      </header>

      <div className="px-5 pt-4 pb-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCat('all')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer transition-all ${
            selectedCat === 'all'
              ? 'bg-[#14532D] text-white shadow-sm'
              : 'bg-white border border-[#DFD8CA] text-[#1A241E] hover:border-[#14532D]'
          }`}
        >
          {lang === 'lo' ? `ທັງໝົດ (${products.filter((p) => !p.isArchived && p.isActive).length})` : 'All Menus'}
        </button>
        {sortedCategories.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setSelectedCat(c.id)}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-extrabold cursor-pointer transition-all ${
              selectedCat === c.id
                ? 'bg-[#14532D] text-white shadow-sm'
                : 'bg-white border border-[#DFD8CA] text-[#1A241E] hover:border-[#14532D]'
            }`}
          >
            {lang === 'lo' ? c.nameLo || c.name : c.name}
          </button>
        ))}
      </div>

      <div className="p-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
        {visibleProducts.map((p) => {
          const ov = p.branchOverrides?.[effectiveBranchId];
          const basePrice = ov?.price !== undefined ? ov.price : p.price;
          const priceDisp = convertCurrency(basePrice, settings.baseCurrency, displayCurrency, settings.exchangeRates);
          const cat = categories.find((c) => c.id === p.categoryId);
          return (
            <div
              key={p.id}
              className="rounded-2xl bg-white border border-[#E5DFD3] shadow-sm overflow-hidden flex flex-col justify-between"
            >
              <div className="aspect-[4/3] bg-[#F4F1EA] relative overflow-hidden">
                {p.imageUrl ? (
                  <img
                    src={p.imageUrl}
                    alt={lang === 'lo' ? p.nameLo : p.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#14532D]/35">
                    <Coffee className="w-12 h-12" />
                  </div>
                )}
                {cat && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/55 backdrop-blur-xs text-white text-[10px] font-bold">
                    {lang === 'lo' ? cat.nameLo || cat.name : cat.name}
                  </span>
                )}
              </div>
              <div className="p-3 space-y-1">
                <div className="text-sm sm:text-base font-extrabold text-[#1A241E] leading-snug line-clamp-2">
                  {lang === 'lo' ? p.nameLo || p.name : p.name}
                </div>
                {p.description && (
                  <div className="text-[11px] text-[#526056] line-clamp-2">{p.description}</div>
                )}
                <div className="pt-1 text-base sm:text-lg font-extrabold font-mono-num text-[#14532D]">
                  {formatMoney(priceDisp, displayCurrency)}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
