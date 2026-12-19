import { useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, LogOut, ShieldAlert, ShieldCheck, Wifi } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { PERMANENT_HOSTING_URL, isEmbeddedIframe, isPrivateLanHost } from '../utils/displayLinks';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

export function AuthGate() {
  const {
    accessStatus,
    firebaseUser,
    authError,
    signInWithGoogle,
    signInWithGoogleRedirect,
    logout,
    setAppSurface,
    displayMode,
    displayStation,
    exitDisplayScreen,
    localBridgeSupported,
    settings,
    lang,
    setLang,
  } = useCafe();
  const [copiedHost, setCopiedHost] = useState(false);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  if (accessStatus === 'loading') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5EBDC] via-[#FAF7F2] to-[#E4F2E8] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 max-w-sm w-full text-center shadow-sm">
          <div className="w-10 h-10 rounded-full border-2 border-[#14532D] border-t-transparent animate-spin mx-auto mb-4" />
          <p className="text-sm font-semibold text-[#1A241E]">
            {lang === 'lo' ? 'ກຳລັງກວດສອບສິດການເຂົ້າໃຊ້...' : 'Verifying staff access...'}
          </p>
          <p className="text-xs text-[#526056] mt-1">
            {lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName}
          </p>
        </div>
      </div>
    );
  }

  if (accessStatus === 'uninvited' || accessStatus === 'inactive') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#F5EBDC] via-[#FAF7F2] to-[#E4F2E8] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E5DFD3] rounded-2xl p-8 max-w-md w-full shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1A241E]">
            {accessStatus === 'inactive'
              ? lang === 'lo'
                ? 'ບັນຊີຖືກລະງັບການນຳໃຊ້'
                : 'Account Suspended'
              : lang === 'lo'
                ? 'ລໍຖ້າການກຳນົດສິດເຂົ້າໃຊ້'
                : 'Pending Staff Authorization'}
          </h1>
          <p className="text-sm text-[#526056] mt-2 leading-relaxed">
            {accessStatus === 'inactive'
              ? lang === 'lo'
                ? 'ບັນຊີຂອງທ່ານຖືກປິດການນຳໃຊ້ຊົ່ວຄາວໂດຍເຈົ້າຂອງລະບົບ.'
                : 'Your staff account has been deactivated by the business owner.'
              : lang === 'lo'
                ? 'ອີເມວຂອງທ່ານຍັງບໍ່ໄດ້ຮັບການອະນຸຍາດໃນລະບົບ. ກະລຸນາແຈ້ງເຈົ້າຂອງຮ້ານໃຫ້ເພີ່ມອີເມວນີ້ໃນໜ້າ "ຕັ້ງຄ່າ & ຄວາມປອດໄພ" ກ່ອນ.'
                : 'Your email has not been invited yet. Please ask the Owner to invite this email in Settings & Security.'}
          </p>
          <div className="mt-4 px-3.5 py-2.5 rounded-lg bg-[#FAF7F2] border border-[#E5DFD3] flex items-center gap-2.5">
            {firebaseUser?.photoURL && !avatarLoadError ? (
              <img
                src={firebaseUser.photoURL}
                alt={firebaseUser.displayName || firebaseUser.email || 'Google user'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarLoadError(true)}
                className="w-8 h-8 rounded-full object-cover border border-[#AED8BC] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-[#14532D] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {(firebaseUser?.displayName || firebaseUser?.email || 'G').trim().charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              {firebaseUser?.displayName && (
                <div className="text-xs font-semibold text-[#1A241E] truncate">{firebaseUser.displayName}</div>
              )}
              <div className="text-xs font-mono-num text-[#526056] truncate">{firebaseUser?.email}</div>
            </div>
          </div>
          {authError && (
            <div className="mt-3 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 break-words">
              {authError}
            </div>
          )}
          <div className="mt-6 flex flex-col gap-2">
            <button
              type="button"
              onClick={logout}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] text-sm font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              {lang === 'lo' ? 'ອອກຈາກລະບົບ / ປ່ຽນບັນຊີ' : 'Sign Out / Switch Account'}
            </button>
            <button
              type="button"
              onClick={() => {
                exitDisplayScreen();
                setAppSurface('online_store');
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ກັບໄປໜ້າເວັບເພດຂອງຮ້ານ' : 'Back to Restaurant Webpage'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const currentHostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isLanHost = isPrivateLanHost();
  const inIframe = isEmbeddedIframe();
  const isPopupBlockedErr = Boolean(
    authError && (authError.includes('popup-blocked') || authError.includes('cancelled-popup-request')),
  );
  const currentStaffUrl =
    typeof window !== 'undefined'
      ? (() => {
          try {
            const u = new URL(window.location.href);
            u.searchParams.delete('order');
            u.searchParams.set('mode', 'staff');
            return u.toString();
          } catch {
            return window.location.href;
          }
        })()
      : `${PERMANENT_HOSTING_URL}/?mode=staff`;
  const isKdsDisplay = displayMode === 'kds';
  const isLanDisplayWaiting = isLanHost && displayMode !== 'none';
  const cloudFallbackUrl =
    typeof window !== 'undefined'
      ? `${PERMANENT_HOSTING_URL}${window.location.search || '/?mode=staff'}`
      : `${PERMANENT_HOSTING_URL}/?mode=staff`;
  const kdsTitle =
    displayStation === 'kitchen'
      ? lang === 'lo'
        ? 'ຈໍ 3: ໜ້າຈໍຄົວ (Kitchen KDS)'
        : 'Screen 3: Kitchen Display (KDS)'
      : displayStation === 'bar_dessert' || displayStation === 'bar' || displayStation === 'dessert'
        ? lang === 'lo'
          ? 'ຈໍ 4: ບາ & ຂອງຫວານ (Bar & Dessert KDS)'
          : 'Screen 4: Bar & Dessert Display (KDS)'
        : lang === 'lo'
          ? 'ໜ້າຈໍຄົວ / ບາ (KDS Display)'
          : 'Kitchen & Bar Display (KDS)';

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#F5EBDC] via-[#FAF7F2] to-[#E4F2E8] flex items-center justify-center p-6">
      <div className="max-w-md w-full bg-white border border-[#E5DFD3] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <BrandLogo size="lg" />
            <div>
              <h1 className="text-lg font-bold text-[#1A241E]">
                {lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName}
              </h1>
              <p className="text-xs text-[#526056]">
                {lang === 'lo' ? 'ລະບົບບໍລິຫານຮ້ານອາຫານ ແລະ ຮ້ານກາເຟ' : 'Restaurant & Café Management Platform'}
              </p>
            </div>
          </div>
          <div className="inline-flex items-center rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang('lo')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                lang === 'lo' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:text-[#1A241E]'
              }`}
            >
              ລາວ
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                lang === 'en' ? 'bg-[#14532D] text-white shadow-xs' : 'text-[#526056] hover:text-[#1A241E]'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {isLanDisplayWaiting ? (
          <div className="mb-5 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3 text-xs text-[#14532D]">
            <div className="flex items-center gap-2 font-bold text-sm">
              <div className="w-4 h-4 rounded-full border-2 border-[#14532D] border-t-transparent animate-spin shrink-0" />
              <span>{isKdsDisplay ? kdsTitle : lang === 'lo' ? 'ກຳລັງເຊື່ອມຕໍ່ໜ້າຈໍໄຮ້ສາຍ (Wi-Fi / USB)...' : 'Connecting Wireless Display (Wi-Fi / USB)...'}</span>
            </div>
            <p className="text-[11.5px] text-[#285337] leading-relaxed">
              {localBridgeSupported
                ? lang === 'lo'
                  ? 'ເຊື່ອມຕໍ່ Server ຮ້ານສຳເລັດແລ້ວ — ກະລຸນາເປີດ ແລະ Login ໜ້າ POS ຢູ່ຄອມຫຼັກ (localhost:4173), ຈໍນີ້ຈະເປີດອັດຕະໂນມັດພາຍໃນ 1-2 ວິນາທີໂດຍບໍ່ຕ້ອງ Login Google.'
                  : 'Connected to Shop Local Server — keep the Main POS PC open and signed in on localhost:4173 and this screen will launch automatically within 1–2 seconds without Google Sign-In.'
                : lang === 'lo'
                  ? 'ກຳລັງຄົ້ນຫາສັນຍານ POS ຈາກຄອມຫຼັກ... ກະລຸນາກວດສອບວ່າຄອມຫຼັກເປີດຜ່ານ Start-Restaurant-and-SD-Coffee-TLD-Local.bat ຢູ່ Wi-Fi ດຽວກັນ.'
                  : 'Looking for Main POS PC on Shop Wi-Fi... Ensure Start-Restaurant-and-SD-Coffee-TLD-Local.bat is running on the same Wi-Fi.'}
            </p>
            <div className="pt-1 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534] cursor-pointer"
              >
                {lang === 'lo' ? 'ກວດສອບການເຊື່ອມຕໍ່ໃໝ່' : 'Retry Connection'}
              </button>
              <a
                href={cloudFallbackUrl}
                className="px-3 py-1.5 rounded-lg border border-[#14532D]/30 bg-white text-[#14532D] text-[11px] font-bold hover:bg-emerald-100"
              >
                {lang === 'lo' ? 'ຫຼື ເປີດຜ່ານອິນເຕີເນັດ (.firebaseapp.com)' : 'Or Open Cloud (.firebaseapp.com)'}
              </a>
            </div>
          </div>
        ) : (
          isKdsDisplay && (
            <div className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-[#14532D] space-y-1">
              <div className="font-bold">{kdsTitle}</div>
              {localBridgeSupported ? (
                <div className="flex items-start gap-2 text-[11px] text-[#285337] leading-relaxed">
                  <Wifi className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-700 animate-pulse" />
                  <span>
                    {lang === 'lo'
                      ? 'ເຊື່ອມຕໍ່ Local Server (Wi-Fi / USB) ແລ້ວ — ພຽງເປີດ ແລະ Login ໜ້າ POS ຢູ່ຄອມຫຼັກ, ຈໍນີ້ຈະເປີດອັດຕະໂນມັດພາຍໃນ 1 ວິນາທີໂດຍບໍ່ຕ້ອງ Login Google.'
                      : 'Connected to Shop Local Server (Wi-Fi / USB) — once the Main POS PC signs in, this screen opens automatically without Google login.'}
                  </span>
                </div>
              ) : (
                <div className="text-[11px] text-[#285337] leading-relaxed">
                  {lang === 'lo'
                    ? 'ສຳລັບ iPad / ແທັບເລັດຜ່ານອິນເຕີເນັດ: ກະລຸນາເຂົ້າສູ່ລະບົບດ້ວຍບັນຊີພະນັກງານ ຫຼື ເຈົ້າຂອງຮ້ານ.'
                    : 'For cloud tablets: sign in with an authorized Staff or Owner Google account.'}
                </div>
              )}
            </div>
          )
        )}

        <div className="space-y-3 text-sm text-[#526056] mb-6">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <span>
              {lang === 'lo'
                ? 'ຂາຍໜ້າຮ້ານ POS, ແຜນຜັງໂຕະ, KDS ຄົວ/ບາກາເຟ ແລະ ສັ່ງອອນລາຍ'
                : 'POS Sales, Floor Plan Tables, Kitchen & Bar KDS, and Online Ordering'}
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <span>
              {lang === 'lo'
                ? 'ສູດອາຫານ, ຫັກສາງອັດຕະໂນມັດ (FEFO/WAC), ຈັດຊື້, ການເງິນ & ເງິນເດືອນ'
                : 'Recipes, Automated FEFO/WAC Stock, Purchasing, Accounting & Payroll'}
            </span>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#14532D] shrink-0 mt-0.5" />
            <span>
              {lang === 'lo'
                ? 'ຮອງຮັບຫຼາຍສາຂາ · ຫຼາຍສະກຸນເງິນ (LAK / THB / USD) · Windows App'
                : 'Multi-Branch · Multi-Currency (LAK / THB / USD) · Windows Installable'}
            </span>
          </div>
        </div>

        {authError && (
          <div className="mb-4 px-3.5 py-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
            <div className="font-semibold break-words">{authError}</div>
            {authError.includes('unauthorized-domain') && (
              <div className="pt-2 border-t border-red-200/80 space-y-1.5 text-[11px] leading-relaxed text-red-900">
                {isLanHost ? (
                  <>
                    <div className="font-bold">
                      {lang === 'lo'
                        ? 'Google Sign-In ບໍ່ຮອງຮັບ IP ວົງແລນສ່ວນຕົວ (192.168.x.x):'
                        : 'Google Sign-In cannot run directly on private LAN/USB IPs (192.168.x.x):'}
                    </div>
                    <div>
                      {lang === 'lo'
                        ? '• ຖ້າເປັນ ຈໍ 2 (ລູກຄ້າ), ຈໍ 3 (ຄົວ), ຈໍ 4 (ບາ), ຫຼື TV ໂຕະ: ໃຫ້ Login POS ຢູ່ຄອມຫຼັກ (localhost:4173) ແລ້ວຈໍອື່ນຈະເຊື່ອມຕໍ່ Wi-Fi / USB ອັດຕະໂນມັດໂດຍບໍ່ຕ້ອງກົດ Login ຢູ່ເຄື່ອງນີ້.'
                        : '• For Screen 2/3/4/Tables TV: keep the Main POS PC logged in on localhost:4173 and tablets will sync automatically over Wi-Fi / USB.'}
                    </div>
                    <div>
                      {lang === 'lo'
                        ? '• ຫຼື ຖ້າຕ້ອງການເປີດ POS ມືຖືທີ່ຕ້ອງ Login Google: ໃຫ້ເປີດຜ່ານລິ້ງຖາວອນ '
                        : '• For Staff Mobile POS login: open the live hosting URL '}
                      <a
                        href={`${PERMANENT_HOSTING_URL}/?mode=staff`}
                        className="font-bold underline text-[#14532D]"
                      >
                        {PERMANENT_HOSTING_URL}
                      </a>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="font-bold">
                      {lang === 'lo'
                        ? 'ວິທີແກ້ໄຂ Domain ຍັງບໍ່ໄດ້ຮັບອະນຸຍາດ:'
                        : 'How to fix unauthorized domain:'}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>{lang === 'lo' ? '1. ເພີ່ມ Domain ນີ້ໃຫ້ຕົງເປະ:' : '1. Add this exact domain:'}</span>
                      <code className="px-1.5 py-0.5 rounded bg-white border border-red-200 font-mono-num font-bold select-all">
                        {currentHostname}
                      </code>
                      {currentHostname && (
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(currentHostname);
                            setCopiedHost(true);
                            setTimeout(() => setCopiedHost(false), 2000);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-red-200 text-[10px] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                        >
                          {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedHost ? (lang === 'lo' ? 'ກັອບປີ້ແລ້ວ' : 'Copied') : lang === 'lo' ? 'ກັອບປີ້' : 'Copy'}
                        </button>
                      )}
                    </div>
                    <div className="text-[10px] text-red-800">
                      {lang === 'lo'
                        ? '⚠️ ໝາຍເຫດ: ຖ້າໃຊ້ localhost ໃຫ້ໃສ່ແຕ່ຄຳວ່າ localhost ຫຼື 127.0.0.1 (ຫ້າມໃສ່ :4173, :3000 ຫຼື .com ຕໍ່ທ້າຍ).'
                        : '⚠️ Note: For local preview, add "localhost" or "127.0.0.1" (do not append :4173, :3000, or .com).'}
                    </div>
                    <div>
                      <a
                        href="https://console.firebase.google.com/project/restau-coffees-shop-tld/authentication/settings"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block font-bold underline text-[#14532D] hover:text-[#166534]"
                      >
                        {lang === 'lo' ? 'ເປີດໜ້າຕັ້ງຄ່າ Authorized domains ໃນ Firebase Console →' : 'Open Firebase Console Authorized Domains →'}
                      </a>
                    </div>
                    <div>
                      {lang === 'lo'
                        ? `2. ຫຼື ເປີດຜ່ານລິ້ງຖາວອນ ${PERMANENT_HOSTING_URL} (ຫຼັງຈາກ Download ZIP ແລະ ກົດ Install-Restaurant-and-SD-Coffee-TLD.bat ແລ້ວ).`
                        : `2. Or open ${PERMANENT_HOSTING_URL} after running Install-Restaurant-and-SD-Coffee-TLD.bat.`}
                    </div>
                  </>
                )}
              </div>
            )}
            {!authError.includes('unauthorized-domain') && typeof window !== 'undefined' && (
              <div className="pt-2 border-t border-red-200/80 space-y-2 text-[11px] text-red-900 leading-relaxed">
                {isPopupBlockedErr ? (
                  <>
                    <div className="font-bold text-red-950">
                      {lang === 'lo'
                        ? 'Browser ປິດກັ້ນໜ້າຕ່າງ Popup ເຂົ້າສູ່ລະບົບ Google:'
                        : 'Browser blocked the Google sign-in popup window:'}
                    </div>
                    <div>
                      {lang === 'lo'
                        ? '• ວິທີທີ 1 (Chrome / Edge / Safari): ກົດໄອຄອນ Pop-up blocked ຢູ່ແຈຂວາເທິງຂອງແຖບທີ່ຢູ່ Browser → ເລືອກ "Always allow pop-ups" ແລ້ວກົດເຂົ້າສູ່ລະບົບອີກຄັ້ງ.'
                        : '• Option 1: Click the Pop-up blocked icon in your browser address bar → Always allow pop-ups, then click Sign in with Google again.'}
                    </div>
                    <div>
                      {lang === 'lo'
                        ? inIframe
                          ? '• ວິທີທີ 2: ເປີດແອັບອອກໄປໜ້າ Tab ໃໝ່ເພື່ອບໍ່ໃຫ້ຕິດຂໍ້ຈຳກັດຂອງ iframe:'
                          : '• ວິທີທີ 2: ໃຊ້ວິທີເຂົ້າສູ່ລະບົບແບບ Redirect (ບໍ່ຕ້ອງເປີດ Popup) ຫຼື ເປີດໃນ Safari / Chrome:'
                        : inIframe
                          ? '• Option 2: Open this app directly in a new browser tab outside the preview frame:'
                          : '• Option 2: Sign in with full-page Redirect (no popup needed) or open in Safari / Chrome:'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <a
                        href={currentStaffUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-[11px] font-bold hover:bg-[#166534]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{lang === 'lo' ? 'ເປີດໃນ Tab ໃໝ່ (ແກ້ບັນຫາ Popup)' : 'Open in New Tab'}</span>
                      </a>
                      {!inIframe && !isLanHost && (
                        <button
                          type="button"
                          onClick={() => void signInWithGoogleRedirect()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#14532D] text-[#14532D] text-[11px] font-bold hover:bg-emerald-50 cursor-pointer"
                        >
                          <span>{lang === 'lo' ? 'ເຂົ້າລະບົບແບບ Redirect' : 'Sign in via Redirect'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(currentStaffUrl);
                          setCopiedHost(true);
                          setTimeout(() => setCopiedHost(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-[11px] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer"
                      >
                        {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedHost ? (lang === 'lo' ? 'ກັອບລິ້ງແລ້ວ' : 'Copied URL') : lang === 'lo' ? 'ກັອບລິ້ງໜ້ານີ້' : 'Copy Link'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {lang === 'lo'
                        ? 'ຖ້າເປີດຈາກກ້ອງສະແກນ QR ແລ້ວ Google ບໍ່ເດັ່ງ, ກະລຸນາກັອບລິ້ງໄປເປີດໃນ Safari / Chrome:'
                        : 'If your QR scanner in-app browser blocks Google login, open this link in Safari or Chrome:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(currentStaffUrl);
                        setCopiedHost(true);
                        setTimeout(() => setCopiedHost(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-red-200 text-[10.5px] font-bold text-[#14532D] hover:bg-emerald-50 cursor-pointer shrink-0"
                    >
                      {copiedHost ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedHost ? (lang === 'lo' ? 'ກັອບລິ້ງແລ້ວ' : 'Copied URL') : lang === 'lo' ? 'ກັອບລິ້ງໜ້ານີ້' : 'Copy Link'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!isLanDisplayWaiting && (
          <button
            type="button"
            onClick={signInWithGoogle}
            className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[#14532D] text-white text-sm font-semibold hover:bg-[#166534] transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5c1.6 0 3.1.6 4.2 1.6l3.1-3.1C17.4 1.7 14.9 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
              />
              <path
                fill="#4285F4"
                d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
              />
              <path
                fill="#FBBC05"
                d="M5.3 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.4 0 10.6 0 12.9s.6 4.5 1.6 6.5l3.7-2.8v-1.8z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
              />
            </svg>
            {lang === 'lo' ? 'ເຂົ້າສູ່ລະບົບດ້ວຍ Google' : 'Sign in with Google'}
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            exitDisplayScreen();
            setAppSurface('online_store');
          }}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-[#526056] hover:bg-[#FAF7F2] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {lang === 'lo' ? 'ກັບໄປໜ້າເວັບເພດຂອງຮ້ານ' : 'Back to Restaurant Webpage'}
        </button>

        <div className="mt-3 flex justify-center">
          <PWAInstallButton variant="compact" />
        </div>
      </div>
    </div>
  );
}
