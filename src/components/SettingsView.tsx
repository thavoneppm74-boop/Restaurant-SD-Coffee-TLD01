import { useEffect, useState } from 'react';
import { Bell, Building2, Clock, Crown, DatabaseBackup, Download, History, Image as ImageIcon, KeyRound, Laptop, Pencil, Printer, QrCode, RotateCcw, Save, Shield, Sliders, Trash2, Upload, Users } from 'lucide-react';
import { NAV_ITEMS, ROLE_DEFAULT_PERMISSIONS, ROLE_LABELS, labelMemberTier } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Branch, CurrencyCode, LoyaltyConfig, MemberTier, ModuleKey, PermissionAction, PermissionsMap, StaffInvite, UserProfile, UserRole } from '../types/cafe';
import { makeId, resolveLoyaltyConfig } from '../utils/cafeMath';
import { translateEnglishToLao, translateLaoToEnglish } from '../utils/laoTranslator';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';
import { PWAInstallButton } from './PWAInstallButton';

const BOOTSTRAP_OWNER_EMAIL = 'msstoulidarestaucoffeeshop@gmail.com';

export function SettingsView() {
  const {
    lang,
    isOwner,
    firebaseUser,
    can,
    settings,
    branches,
    users,
    staffInvites,
    auditLogs,
    saveBusinessSettings,
    saveBranch,
    saveStaffInvite,
    deleteStaffInvite,
    updateUserProfileAdmin,
    deleteUserProfileAdmin,
    exportFullBackup,
    restoreFullBackup,
    setPrintModal,
    openScreenModal,
    showToast,
    confirm,
  } = useCafe();

  const [tab, setTab] = useState<'general' | 'loyalty' | 'branches' | 'users' | 'backup' | 'audit'>('general');

  // Business form state
  const [bizName, setBizName] = useState(settings.businessName);
  const [bizNameLo, setBizNameLo] = useState(settings.businessNameLo);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(settings.baseCurrency);
  const [rateThb, setRateThb] = useState(settings.exchangeRates.THB);
  const [rateUsd, setRateUsd] = useState(settings.exchangeRates.USD);
  const [taxRate, setTaxRate] = useState(settings.taxRate);
  const [svcRate, setSvcRate] = useState(settings.serviceChargeRate);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');
  const [receiptWidth, setReceiptWidth] = useState<'80mm' | '58mm'>(settings.printerConfig?.receiptWidth || '80mm');
  const [posAutoHideSeconds, setPosAutoHideSeconds] = useState<number>(() =>
    Math.max(0, Number(settings.posAutoHideSeconds || 0)),
  );
  const [onlineHeroImageUrl, setOnlineHeroImageUrl] = useState<string>(settings.onlineHeroImageUrl || '');
  const [managerPin, setManagerPin] = useState<string>(settings.managerPin || '');
  const [soundNewOrderEnabled, setSoundNewOrderEnabled] = useState<boolean>(
    settings.soundAlerts?.newOrderEnabled !== false,
  );
  const [soundReadyEnabled, setSoundReadyEnabled] = useState<boolean>(
    settings.soundAlerts?.readyOrderEnabled !== false,
  );
  const [loyaltyCfg, setLoyaltyCfg] = useState<LoyaltyConfig>(() => resolveLoyaltyConfig(settings.loyaltyConfig));

  useEffect(() => {
    setBizName(settings.businessName);
    setBizNameLo(settings.businessNameLo);
    setBaseCurrency(settings.baseCurrency);
    setRateThb(settings.exchangeRates.THB);
    setRateUsd(settings.exchangeRates.USD);
    setTaxRate(settings.taxRate);
    setSvcRate(settings.serviceChargeRate);
    setReceiptFooter(settings.receiptFooter || '');
    setReceiptWidth(settings.printerConfig?.receiptWidth || '80mm');
  }, [
    settings.businessName,
    settings.businessNameLo,
    settings.baseCurrency,
    settings.exchangeRates.THB,
    settings.exchangeRates.USD,
    settings.taxRate,
    settings.serviceChargeRate,
    settings.receiptFooter,
    settings.printerConfig?.receiptWidth,
  ]);

  useEffect(() => {
    setLoyaltyCfg(resolveLoyaltyConfig(settings.loyaltyConfig));
  }, [settings.loyaltyConfig]);

  useEffect(() => {
    setPosAutoHideSeconds(Math.max(0, Number(settings.posAutoHideSeconds || 0)));
  }, [settings.posAutoHideSeconds]);

  useEffect(() => {
    setOnlineHeroImageUrl(settings.onlineHeroImageUrl || '');
  }, [settings.onlineHeroImageUrl]);

  useEffect(() => {
    setManagerPin(settings.managerPin || '');
  }, [settings.managerPin]);

  useEffect(() => {
    setSoundNewOrderEnabled(settings.soundAlerts?.newOrderEnabled !== false);
    setSoundReadyEnabled(settings.soundAlerts?.readyOrderEnabled !== false);
  }, [settings.soundAlerts]);

  const handleOnlineHeroFileSelect = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 1200;
        const maxH = 560;
        const ratio = Math.min(1, maxW / img.width, maxH / img.height);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        if (dataUrl.length > 130000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        if (dataUrl.length > 145000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.45);
        }
        setOnlineHeroImageUrl(dataUrl);
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  // Branch modal
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  // Invite modal (create or edit)
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editingInviteId, setEditingInviteId] = useState<string | null>(null);
  const [invEmail, setInvEmail] = useState('');
  const [invName, setInvName] = useState('');
  const [invRole, setInvRole] = useState<UserRole>('cashier');
  const [invBranchId, setInvBranchId] = useState(branches[0]?.id || 'branch_vte');
  const [invActive, setInvActive] = useState(true);
  const [invPerms, setInvPerms] = useState<PermissionsMap>(ROLE_DEFAULT_PERMISSIONS.cashier);

  // Active User Edit modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserRole, setEditUserRole] = useState<UserRole>('cashier');
  const [editUserBranchId, setEditUserBranchId] = useState('branch_vte');
  const [editUserActive, setEditUserActive] = useState(true);
  const [editUserPerms, setEditUserPerms] = useState<PermissionsMap>(ROLE_DEFAULT_PERMISSIONS.cashier);

  const canEditStaff = isOwner || can('settings', 'edit');
  const canDeleteStaff = isOwner || can('settings', 'delete') || can('settings', 'edit');

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBusinessSettings({
      businessName: bizName,
      businessNameLo: bizNameLo,
      baseCurrency,
      exchangeRates: { LAK: 1, THB: Number(rateThb) || 650, USD: Number(rateUsd) || 22000 },
      taxRate: Number(taxRate) || 0,
      serviceChargeRate: Number(svcRate) || 0,
      receiptFooter,
      posAutoHideSeconds: Math.max(0, Math.min(86400, Math.round(Number(posAutoHideSeconds) || 0))),
      onlineHeroImageUrl: onlineHeroImageUrl.trim().slice(0, 150000),
      managerPin: managerPin.replace(/\D/g, '').slice(0, 8),
      soundAlerts: {
        newOrderEnabled: soundNewOrderEnabled,
        readyOrderEnabled: soundReadyEnabled,
      },
      printerConfig: {
        receiptWidth,
        autoPrintKitchen: settings.printerConfig?.autoPrintKitchen ?? true,
        cashDrawerPulse: settings.printerConfig?.cashDrawerPulse ?? true,
      },
    });
  };

  const handleSaveLoyalty = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveBusinessSettings({
      loyaltyConfig: resolveLoyaltyConfig(loyaltyCfg),
    });
  };

  const handleDownloadBackup = () => {
    const data = exportFullBackup();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `restaurant-sd-coffee-tld-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt) as Record<string, unknown>;
      await restoreFullBackup(parsed);
    } catch {
      showToast(lang === 'lo' ? 'ໄຟລ໌ Backup ບໍ່ຖືກຕ້ອງ' : 'Invalid JSON backup file', 'error');
    }
    e.target.value = '';
  };

  const applyPermToggle = (prev: PermissionsMap, mod: ModuleKey, act: PermissionAction): PermissionsMap => {
    const currentMod = prev[mod] || {};
    const nextVal = !currentMod[act];
    if (act === 'view' && !nextVal) {
      return {
        ...prev,
        [mod]: { view: false, create: false, edit: false, approve: false, delete: false },
      };
    }
    return {
      ...prev,
      [mod]: {
        ...currentMod,
        [act]: nextVal,
        ...(nextVal && act !== 'view' ? { view: true } : {}),
      },
    };
  };

  const togglePerm = (mod: ModuleKey, act: PermissionAction) => {
    setInvPerms((prev) => applyPermToggle(prev, mod, act));
  };

  const toggleEditUserPerm = (mod: ModuleKey, act: PermissionAction) => {
    setEditUserPerms((prev) => applyPermToggle(prev, mod, act));
  };

  const countGrantedModules = (perms?: PermissionsMap) => {
    if (!perms) return 0;
    return NAV_ITEMS.filter((m) => Boolean(perms[m.key]?.view)).length;
  };

  const buildPresetPermissions = (mode: 'all' | 'view_only' | 'none'): PermissionsMap => {
    if (mode === 'none') return {};
    const out: PermissionsMap = {};
    for (const m of NAV_ITEMS) {
      out[m.key] =
        mode === 'all'
          ? { view: true, create: true, edit: true, approve: true, delete: true }
          : { view: true };
    }
    return out;
  };

  const openNewInviteModal = () => {
    setEditingInviteId(null);
    setInvEmail('');
    setInvName('');
    setInvRole('cashier');
    setInvBranchId(branches[0]?.id || 'branch_vte');
    setInvActive(true);
    setInvPerms(ROLE_DEFAULT_PERMISSIONS.cashier);
    setInviteOpen(true);
  };

  const openEditInviteModal = (inv: StaffInvite) => {
    setEditingInviteId(inv.id);
    setInvEmail(inv.email);
    setInvName(inv.displayName);
    setInvRole(inv.role);
    setInvBranchId(inv.branchId || branches[0]?.id || 'branch_vte');
    setInvActive(inv.isActive);
    setInvPerms(inv.permissions || ROLE_DEFAULT_PERMISSIONS[inv.role]);
    setInviteOpen(true);
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditUserName(u.displayName);
    setEditUserRole(u.role);
    setEditUserBranchId(u.branchId || branches[0]?.id || 'branch_vte');
    setEditUserActive(u.isActive);
    setEditUserPerms(u.permissions || ROLE_DEFAULT_PERMISSIONS[u.role]);
  };

  const handleDeleteUser = async (u: UserProfile) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ລົບບັນຊີຜູ້ໃຊ້ງານ' : 'Delete Staff Account',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລົບບັນຊີ "${u.displayName}" (${u.email}) ອອກຈາກລະບົບແທ້ບໍ່? ຫຼັງຈາກລົບແລ້ວສາມາດເຊີນຜູ້ໃຊ້ໃໝ່ແທນໄດ້.`
          : `Permanently delete user "${u.displayName}" (${u.email})? You can invite a replacement account afterward.`,
      confirmLabel: lang === 'lo' ? 'ຢືນຢັນລົບບັນຊີ' : 'Delete Account',
      danger: true,
    });
    if (!ok) return;
    await deleteUserProfileAdmin(u.uid);
  };

  const handleDeleteInvite = async (inv: StaffInvite) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ລົບຄຳເຊີນພະນັກງານ' : 'Delete Staff Invitation',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລົບຄຳເຊີນຂອງ "${inv.displayName}" (${inv.email}) ອອກແທ້ບໍ່?`
          : `Remove staff invitation for "${inv.displayName}" (${inv.email})?`,
      confirmLabel: lang === 'lo' ? 'ຢືນຢັນລົບ' : 'Delete',
      danger: true,
    });
    if (!ok) return;
    await deleteStaffInvite(inv.id);
  };

  return (
    <div className="w-full space-y-5">
      <div className="w-full grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5 surface-card rounded-xl p-1.5">
        {(
          [
            { id: 'general', lo: 'ທົ່ວໄປ · ສະກຸນເງິນ · ເຄື່ອງພິມ', en: 'Business, Currency & Printer', icon: Sliders },
            { id: 'loyalty', lo: 'ກະຕິກາສະມາຊິກ & ສະສົມ', en: 'Loyalty & Tiers', icon: Crown },
            { id: 'branches', lo: 'ສາຂາ', en: 'Branches', icon: Building2 },
            { id: 'users', lo: 'ຜູ້ໃຊ້ ແລະ ສິດການນຳໃຊ້', en: 'Users & Permissions', icon: Users },
            { id: 'backup', lo: 'ສຳຮອງ ແລະ ກູ້ຄືນຂໍ້ມູນ', en: 'Backup & Restore', icon: DatabaseBackup },
            { id: 'audit', lo: 'ປະຫວັດການນຳໃຊ້', en: 'Audit Log', icon: History },
          ] as const
        ).map((tItem) => {
          const Icon = tItem.icon;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id as typeof tab)}
              className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold cursor-pointer transition-all text-center ${
                tab === tItem.id ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056] hover:bg-[#FAF7F2]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{lang === 'lo' ? tItem.lo : tItem.en}</span>
            </button>
          );
        })}
      </div>

      {/* General & Currency & Printer */}
      {tab === 'general' && (
        <form onSubmit={handleSaveGeneral} className="surface-card rounded-xl p-5 lg:p-6 w-full space-y-4">
          {!canEditStaff && (
            <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
              {lang === 'lo'
                ? 'ໂໝດເບິ່ງຢ່າງດຽວ: ທ່ານສາມາດກວດສອບການຕັ້ງຄ່າໄດ້ ແຕ່ບໍ່ສາມາດບັນທຶກການປ່ຽນແປງ.'
                : 'Read-only mode: you do not have Settings edit permission.'}
            </div>
          )}
          <fieldset disabled={!canEditStaff} className="space-y-4 disabled:opacity-80">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ທຸລະກິດ (ອັງກິດ)' : 'Business Name (EN)'}
              </label>
              <input
                type="text"
                value={bizName}
                onChange={(e) => {
                  const nextEn = e.target.value;
                  const prevAutoLo = translateEnglishToLao(bizName);
                  if (!bizNameLo.trim() || bizNameLo.trim() === prevAutoLo) {
                    setBizNameLo(translateEnglishToLao(nextEn));
                  }
                  setBizName(nextEn);
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ທຸລະກິດ (ລາວ)' : 'Business Name (Lao)'}
              </label>
              <input
                type="text"
                value={bizNameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  const prevAutoEn = translateLaoToEnglish(bizNameLo);
                  if (!bizName.trim() || bizName.trim() === prevAutoEn) {
                    setBizName(translateLaoToEnglish(nextLo));
                  }
                  setBizNameLo(nextLo);
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ສະກຸນເງິນຫຼັກ' : 'Base Currency'}
              </label>
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="LAK">LAK (₭)</option>
                <option value="THB">THB (฿)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອັດຕາ 1 THB (ກີບ)' : '1 THB = ? LAK'}
              </label>
              <FormattedNumberInput
                value={rateThb}
                onValueChange={(v) => setRateThb(Number(v) || 650)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອັດຕາ 1 USD (ກີບ)' : '1 USD = ? LAK'}
              </label>
              <FormattedNumberInput
                value={rateUsd}
                onValueChange={(v) => setRateUsd(Number(v) || 22000)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອາກອນ VAT (%)' : 'Tax / VAT (%)'}
              </label>
              <FormattedNumberInput
                allowDecimal
                value={taxRate}
                onValueChange={(v) => setTaxRate(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຄ່າບໍລິການ (%)' : 'Service Charge (%)'}
              </label>
              <FormattedNumberInput
                allowDecimal
                value={svcRate}
                onValueChange={(v) => setSvcRate(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຂະໜາດເຈ້ຍພິມບິນ' : 'Thermal Printer'}
              </label>
              <select
                value={receiptWidth}
                onChange={(e) => setReceiptWidth(e.target.value as '80mm' | '58mm')}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="80mm">{lang === 'lo' ? '80mm ຄວາມຮ້ອນ' : '80mm Thermal'}</option>
                <option value="58mm">{lang === 'lo' ? '58mm ຄວາມຮ້ອນ' : '58mm Thermal'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? 'ຂໍ້ຄວາມທ້າຍໃບບິນ' : 'Receipt Footer'}
            </label>
            <input
              type="text"
              value={receiptFooter}
              onChange={(e) => setReceiptFooter(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
            />
          </div>

          {/* POS Idle Auto-Hide Bill Timeout */}
          <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white border border-[#E5DFD3] flex items-center justify-center text-[#14532D] shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1A241E]">
                    {lang === 'lo'
                      ? 'ຕັ້ງເວລາຊ່ອນບິນ POS ອັດຕະໂນມັດເມື່ອບໍ່ມີການໃຊ້ງານໜ້າຈໍ (ວິນາທີ)'
                      : 'Auto-Hide POS Bill Panel on Inactivity (Seconds)'}
                  </label>
                  <p className="text-[11px] text-[#526056] mt-0.5">
                    {lang === 'lo'
                      ? 'ກຳນົດເວລາ (ວິນາທີ) ເພື່ອໃຫ້ແຖບບິນ POS ຊ່ອນອັດຕະໂນມັດເມື່ອບໍ່ມີການສຳຜັດໜ້າຈໍ. ຕັ້ງເປັນ 0 ເພື່ອປິດການຊ່ອນອັດຕະໂນມັດ.'
                      : 'Automatically collapses the POS bill panel after screen inactivity. Set to 0 to disable auto-hide.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="number"
                  min={0}
                  max={86400}
                  step={1}
                  value={posAutoHideSeconds}
                  onChange={(e) => setPosAutoHideSeconds(Math.max(0, Math.min(86400, Math.round(Number(e.target.value) || 0))))}
                  className="w-24 h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-sm font-mono-num text-right"
                />
                <span className="text-xs font-semibold text-[#526056]">
                  {lang === 'lo' ? 'ວິນາທີ' : 'sec'}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[
                { sec: 0, lo: 'ປິດ (0)', en: 'Off (0)' },
                { sec: 5, lo: '5 ວິນາທີ', en: '5 sec' },
                { sec: 10, lo: '10 ວິນາທີ', en: '10 sec' },
                { sec: 15, lo: '15 ວິນາທີ', en: '15 sec' },
                { sec: 30, lo: '30 ວິນາທີ', en: '30 sec' },
                { sec: 60, lo: '1 ນາທີ (60 ວິ)', en: '1 min (60s)' },
                { sec: 120, lo: '2 ນາທີ (120 ວິ)', en: '2 min (120s)' },
                { sec: 300, lo: '5 ນາທີ (300 ວິ)', en: '5 min (300s)' },
              ].map((preset) => {
                const active = posAutoHideSeconds === preset.sec;
                return (
                  <button
                    key={preset.sec}
                    type="button"
                    onClick={() => setPosAutoHideSeconds(preset.sec)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-white text-[#526056] border-[#E5DFD3] hover:bg-[#F3EDE2]'
                    }`}
                  >
                    {lang === 'lo' ? preset.lo : preset.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Online Storefront Hero Image Picker */}
          <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white border border-[#E5DFD3] flex items-center justify-center text-[#14532D] shrink-0">
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1A241E]">
                    {lang === 'lo'
                      ? 'ຮູບພາບໜ້າຈໍອອນລາຍ (ໜ້າເວັບສັ່ງອາຫານ & ຈອງໂຕະ)'
                      : 'Online Storefront Cover Image (Customer Webpage Banner)'}
                  </label>
                  <p className="text-[11px] text-[#526056] mt-0.5">
                    {lang === 'lo'
                      ? 'ປ່ຽນຮູບພາບໜ້າປົກເທິງສຸດຂອງໜ້າສັ່ງອອນລາຍໄດ້ໂດຍອັບໂຫຼດຮູບໃໝ່ ຫຼື ວາງລິ້ງຮູບພາບ.'
                      : 'Customize the top hero banner on the public online ordering & table booking page.'}
                  </p>
                </div>
              </div>

              {onlineHeroImageUrl && (
                <button
                  type="button"
                  onClick={() => setOnlineHeroImageUrl('')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DFD3] bg-white text-[11px] font-semibold text-[#526056] hover:text-red-700 hover:border-red-300 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{lang === 'lo' ? 'ໃຊ້ຮູບຄ່າເລີ່ມຕົ້ນ' : 'Reset Default'}</span>
                </button>
              )}
            </div>

            <div className="relative rounded-xl overflow-hidden border border-[#E5DFD3] h-32 bg-[#E9E4D8]">
              <img
                src={onlineHeroImageUrl || '/src/assets/images/hero_cafe_interior_1796122159320.jpg'}
                alt="Online storefront cover preview"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent flex items-end p-2.5">
                <span className="text-[11px] font-semibold text-white">
                  {onlineHeroImageUrl
                    ? lang === 'lo'
                      ? 'ຮູບໜ້າຈໍອອນລາຍປັດຈຸບັນ (ກຳນົດເອງ)'
                      : 'Custom storefront banner'
                    : lang === 'lo'
                      ? 'ຮູບໜ້າຈໍອອນລາຍເລີ່ມຕົ້ນ'
                      : 'Default storefront banner'}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <label className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-bold hover:bg-emerald-50 cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                <span>{lang === 'lo' ? 'ອັບໂຫຼດຮູບພາບ' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    handleOnlineHeroFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              <input
                type="text"
                value={onlineHeroImageUrl}
                onChange={(e) => setOnlineHeroImageUrl(e.target.value)}
                placeholder={
                  lang === 'lo' ? 'ຫຼື ວາງລິ້ງຮູບພາບ (https://...)' : 'Or paste image URL (https://...)'
                }
                className="flex-1 h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-xs focus:outline-none focus:border-[#14532D]"
              />
            </div>
          </div>

          {/* Manager Security PIN */}
          <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white border border-[#E5DFD3] flex items-center justify-center text-[#14532D] shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#1A241E]">
                    {lang === 'lo' ? 'ລະຫັດ PIN ຜູ້ຈັດການ (4–8 ຕົວເລກ)' : 'Manager Security PIN (4–8 digits)'}
                  </label>
                  <p className="text-[11px] text-[#526056] mt-0.5">
                    {lang === 'lo'
                      ? 'ໃຊ້ຢືນຢັນສິດກ່ອນການຍົກເລີກບິນທີ່ຊຳລະແລ້ວ (Void), ການອະນຸມັດຂາຍຕິດໜີ້, ແລະ ການປັບສ່ວນຫຼຸດພິເສດ. (ປ່ອຍວ່າງເພື່ອປິດ PIN)'
                      : 'Required before voiding paid bills, approving credit sales, or applying manual discounts. Leave blank to disable.'}
                  </p>
                </div>
              </div>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                placeholder={lang === 'lo' ? 'ເຊັ່ນ 1234' : 'e.g. 1234'}
                className="w-36 h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-sm font-mono-num tracking-widest text-center"
              />
            </div>
          </div>

          {/* Sound Alerts Settings */}
          <div className="rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white border border-[#E5DFD3] flex items-center justify-center text-[#14532D] shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ການແຈ້ງເຕືອນດ້ວຍສຽງ (Sound Alerts)' : 'Audio Notifications'}
                </div>
                <p className="text-[11px] text-[#526056] mt-0.5">
                  {lang === 'lo'
                    ? 'ເປີດ/ປິດສຽງຂໍ້ຄວາມແຈ້ງເຕືອນເລີ່ມຕົ້ນທັງຮ້ານ (ພະນັກງານຍັງສາມາດກົດປິດສຽງຊົ່ວຄາວຢູ່ແຖບດ້ານເທິງໄດ້).'
                    : 'Default store-wide alert sounds (staff can also quickly mute/unmute from the top bar).'}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold cursor-pointer">
                <span>{lang === 'lo' ? 'ສຽງແຈ້ງເມື່ອມີອໍເດີໃໝ່ເຂົ້າ' : 'New Order / Kitchen Alert Sound'}</span>
                <input
                  type="checkbox"
                  checked={soundNewOrderEnabled}
                  onChange={(e) => setSoundNewOrderEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D]"
                />
              </label>
              <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[#E5DFD3] bg-white text-xs font-semibold cursor-pointer">
                <span>{lang === 'lo' ? 'ສຽງແຈ້ງເມື່ອເມນູພ້ອມເສີບ' : 'Order Ready-to-Serve Sound'}</span>
                <input
                  type="checkbox"
                  checked={soundReadyEnabled}
                  onChange={(e) => setSoundReadyEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#14532D]"
                />
              </label>
            </div>
          </div>

          </fieldset>

          <div className="flex items-center justify-between pt-3 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() =>
                setPrintModal({
                  kind: 'kitchen_ticket',
                  title: lang === 'lo' ? 'ທົດສອບພິມໃບອໍເດີ' : 'Test Thermal Printer',
                  ticket: {
                    id: 'test',
                    ticketNumber: 'TEST-01',
                    branchId: branches[0]?.id || 'branch_vte',
                    orderId: 'test',
                    orderNumber: 'POS-TEST',
                    source: 'pos',
                    tableName: 'Table A1',
                    station: 'bar',
                    items: [{ name: 'Iced Caramel Oat Latte', nameLo: 'ລາເຕ້ຄາຣາເມລເຢັນ', qty: 1, modifiersText: 'Oat Milk' }],
                    status: 'pending',
                    printed: true,
                    createdAtMs: Date.now(),
                  },
                })
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {lang === 'lo' ? 'ທົດສອບພິມ' : 'Test Print'}
            </button>
            {canEditStaff && (
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {lang === 'lo' ? 'ບັນທຶກການຕັ້ງຄ່າ' : 'Save Settings'}
              </button>
            )}
          </div>

          {/* Share Link / QR & Install Desktop / Windows App */}
          <div className="rounded-xl border border-[#C7DFCE] bg-[#F4F9F5] p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-white border border-[#C7DFCE] flex items-center justify-center text-[#14532D] shrink-0">
                <Laptop className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#1A241E]">
                  {lang === 'lo' ? 'ແຊລິ້ງຮ້ານ, QR ຕໍ່ຫຼາຍໜ້າຈໍ & ຕິດຕັ້ງລົງ Windows' : 'Share Links, Multi-Screen QR & Install Windows App'}
                </div>
                <p className="text-[11px] text-[#526056] mt-0.5">
                  {lang === 'lo'
                    ? 'ສ້າງ QR ລູກຄ້າສັ່ງອອນລາຍ, ຕໍ່ຈໍລູກຄ້າເບິ່ງບິນ, ຈໍຄົວ, ຈໍບາ & ຂອງຫວານ, ຈໍໂຊໂຕະຫວ່າງ ຫຼື ຕິດຕັ້ງໂປຣແກຣມ POS ລົງ Windows.'
                    : 'Generate QR codes & links for Online Ordering, Customer Bill Screen, Kitchen, Bar & Dessert, Live Tables TV, or install Windows app.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => openScreenModal('customer')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#C7DFCE] bg-white text-xs font-semibold text-[#14532D] hover:bg-[#EAF7EE] cursor-pointer shadow-xs"
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>{lang === 'lo' ? 'ແຊລິ້ງ / QR ມືຖື & ຕໍ່ໜ້າຈໍແຍກ' : 'Share Links / QR & Multi-Screen'}</span>
              </button>
              <PWAInstallButton
                variant="sidebar"
                className="!w-auto !px-4 !py-2.5 !text-xs !rounded-xl"
              />
            </div>
          </div>
        </form>
      )}

      {/* Loyalty & Membership Rules Tab */}
      {tab === 'loyalty' && (
        <form onSubmit={handleSaveLoyalty} className="surface-card rounded-2xl p-5 lg:p-6 w-full space-y-5">
          <fieldset disabled={!canEditStaff} className="space-y-5 disabled:opacity-80">
          <div className="flex items-start gap-3 border-b border-[#E5DFD3] pb-4">
            <div className="w-10 h-10 rounded-xl surface-amber border border-amber-200 flex items-center justify-center text-amber-800 shrink-0">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ກະຕິກາສະມາຊິກ & ການສະສົມຄະແນນ' : 'Membership & Loyalty Rules'}
              </h2>
              <p className="text-xs text-[#526056] mt-0.5">
                {lang === 'lo'
                  ? 'ກຳນົດອັດຕາສະສົມຄະແນນ, ມູນຄ່າການແລກສ່ວນຫຼຸດ, ຄະແນນຕ້ອນຮັບ ແລະ ເງື່ອນໄຂເລື່ອນລະດັບສະມາຊິກ.'
                  : 'Configure earn rate, point redemption value, welcome bonus, and tier upgrade thresholds.'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຍອດຊື້ຕໍ່ 1 ຄະແນນ (ກີບ)' : 'LAK per 1 Earned Point'}
              </label>
              <FormattedNumberInput
                value={loyaltyCfg.lakPerEarnPoint}
                onValueChange={(v) =>
                  setLoyaltyCfg({ ...loyaltyCfg, lakPerEarnPoint: Math.max(100, Number(v) || 10000) })
                }
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ມູນຄ່າ 1 ຄະແນນ (ກີບ)' : 'Redeem Value / Point (LAK)'}
              </label>
              <FormattedNumberInput
                value={loyaltyCfg.lakPerRedeemPoint}
                onValueChange={(v) =>
                  setLoyaltyCfg({ ...loyaltyCfg, lakPerRedeemPoint: Math.max(1, Number(v) || 1000) })
                }
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ແລກຂັ້ນຕ່ຳ (ຄະແນນ)' : 'Min Redeem Points'}
              </label>
              <FormattedNumberInput
                value={loyaltyCfg.minRedeemPoints}
                onValueChange={(v) =>
                  setLoyaltyCfg({ ...loyaltyCfg, minRedeemPoints: Math.max(1, Number(v) || 10) })
                }
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໂບນັດສະມາຊິກໃໝ່ (ຄະແນນ)' : 'Welcome Bonus Points'}
              </label>
              <FormattedNumberInput
                value={loyaltyCfg.welcomeBonusPoints}
                onValueChange={(v) =>
                  setLoyaltyCfg({ ...loyaltyCfg, welcomeBonusPoints: Math.max(0, Number(v) || 0) })
                }
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white text-sm font-mono-num"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            <div className="text-xs font-bold text-[#1A241E]">
              {lang === 'lo' ? 'ເກນຄະແນນສະສົມ & ສ່ວນຫຼຸດຕາມລະດັບ' : 'Tier Thresholds & Member Discounts'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(['bronze', 'silver', 'gold', 'vip'] as MemberTier[]).map((tierKey) => {
                const rule = loyaltyCfg.tiers[tierKey];
                return (
                  <div key={tierKey} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-[#14532D]">{labelMemberTier(lang, tierKey)}</div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#526056] mb-1">
                        {lang === 'lo' ? 'ຄະແນນຂັ້ນຕ່ຳ (Lifetime)' : 'Min Lifetime Points'}
                      </label>
                      <FormattedNumberInput
                        value={rule.minPoints}
                        onValueChange={(v) =>
                          setLoyaltyCfg({
                            ...loyaltyCfg,
                            tiers: {
                              ...loyaltyCfg.tiers,
                              [tierKey]: { ...rule, minPoints: Math.max(0, Number(v) || 0) },
                            },
                          })
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#526056] mb-1">
                        {lang === 'lo' ? 'ສ່ວນຫຼຸດ (%)' : 'Discount (%)'}
                      </label>
                      <FormattedNumberInput
                        allowDecimal
                        value={rule.discountPercent}
                        onValueChange={(v) =>
                          setLoyaltyCfg({
                            ...loyaltyCfg,
                            tiers: {
                              ...loyaltyCfg.tiers,
                              [tierKey]: { ...rule, discountPercent: Math.max(0, Math.min(50, Number(v) || 0)) },
                            },
                          })
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs font-mono-num"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          </fieldset>

          {canEditStaff && (
            <div className="flex justify-end pt-3 border-t border-[#E5DFD3]">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {lang === 'lo' ? 'ບັນທຶກກະຕິກາສະມາຊິກ' : 'Save Loyalty Rules'}
              </button>
            </div>
          )}
        </form>
      )}

      {/* Branches Tab */}
      {tab === 'branches' && (
        <div className="space-y-4">
          <div className="surface-mint rounded-xl p-4 text-xs space-y-1">
            <div className="font-bold text-[#14532D]">
              {lang === 'lo'
                ? 'ຫຼັກການແຍກສາຂາ B1 / B2 / B3 (ເຄົາເຕີໃຜລາວ — ເຈົ້າຂອງເຫັນທັງໝົດ)'
                : 'Branch Isolation Guide (B1 / B2 / B3 Counters vs Owner)'}
            </div>
            <p className="text-[#526056] leading-relaxed">
              {lang === 'lo'
                ? 'ສາຂາ B1 (ຕຶກຫຼັກ), B2 (ຫຼັງທີ 2), B3 (ຫຼັງທີ 3) ແມ່ນແຍກຂໍ້ມູນຂາດຈາກກັນ: ພະນັກງານ B1 ຈະບໍ່ເຫັນຍອດຂອງ B2/B3. ໃຫ້ສ້າງບັນຊີ Google ແຍກສຳລັບເຄື່ອງເຄົາເຕີແຕ່ລະຈຸດ ແລະ ຜູກສາຂາໃຫ້ກົງກັບຈຸດນັ້ນ; ມີພຽງບັນຊີເຈົ້າຂອງຮ້ານ (Owner) ເທົ່ານັ້ນທີ່ເບິ່ງລວມທຸກສາຂາ ຫຼື ເລືອກເບິ່ງແຕ່ລະສາຂາໄດ້.'
                : 'Each branch (B1, B2, B3) is isolated: staff assigned to B1 cannot see B2 or B3. Assign a separate Google staff login to each counter branch; only the Owner account can view all branches combined or filter individually.'}
            </p>
          </div>
          {canEditStaff && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setEditingBranch({
                    id: makeId('branch'),
                    code: `BR${branches.length + 1}`,
                    name: '',
                    nameLo: '',
                    address: '',
                    phone: '',
                    openHours: '07:00 - 22:00',
                    isActive: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Building2 className="w-4 h-4" />
                {lang === 'lo' ? 'ເພີ່ມສາຂາໃໝ່' : 'New Branch'}
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {branches.map((b) => (
              <div key={b.id} className="surface-card rounded-xl p-5 flex justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono-num font-bold text-[#14532D]">{b.code}</div>
                  <div className="text-base font-bold text-[#1A241E]">{lang === 'lo' ? b.nameLo : b.name}</div>
                  <div className="text-xs text-[#526056]">{b.address}</div>
                  <div className="text-xs text-[#526056] font-mono-num">
                    {b.phone} · {b.openHours}
                  </div>
                </div>
                {canEditStaff && (
                  <button
                    type="button"
                    onClick={() => setEditingBranch(b)}
                    className="self-start px-3 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Users & Permissions Tab */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ເພື່ອປິດບໍ່ໃຫ້ເຄົາເຕີ B1, B2, B3 ເຫັນກັນ: ໃຫ້ເລືອກ "ສາຂາທີ່ຮັບຜິດຊອບ" ເປັນສາຂາດຽວ (B1 ຫຼື B2 ຫຼື B3). ມີແຕ່ຕຳແໜ່ງ ເຈົ້າຂອງຮ້ານ (Owner) ເທົ່ານັ້ນທີ່ເຫັນທຸກຈຸດລວມກັນ.'
                : 'To isolate B1, B2, and B3 counters, assign each staff account to a single branch. Only the Owner role sees all branches combined.'}
            </p>
            {canEditStaff && (
              <button
                type="button"
                onClick={openNewInviteModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
              >
                <Users className="w-4 h-4" />
                {lang === 'lo' ? 'ເຊີນພະນັກງານ' : 'Invite Staff'}
              </button>
            )}
          </div>

          <div className="surface-card rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs font-bold flex items-center justify-between">
              <span>{lang === 'lo' ? 'ບັນຊີທີ່ເຂົ້າໃຊ້ງານແລ້ວ' : 'Active Users'}</span>
              <span className="text-[11px] font-mono-num text-[#526056]">{users.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E5DFD3] text-xs text-[#526056]">
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຜູ້ໃຊ້' : 'User'}</th>
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Role'}</th>
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                    <th className="text-center px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ເປີດໃຊ້' : 'Active'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = u.uid === firebaseUser?.uid;
                    const isPrimaryOwner = u.email.trim().toLowerCase() === BOOTSTRAP_OWNER_EMAIL;
                    const rowEditAllowed = isOwner
                      ? !isPrimaryOwner || isSelf
                      : can('settings', 'edit') && u.role !== 'owner' && !isPrimaryOwner;
                    const rowInlineRoleDisabled = !canEditStaff || isSelf || isPrimaryOwner || (!isOwner && u.role === 'owner');
                    const rowDeleteAllowed =
                      !isSelf &&
                      !isPrimaryOwner &&
                      (isOwner || (canDeleteStaff && u.role !== 'owner'));

                    return (
                      <tr key={u.uid} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#1A241E] flex flex-wrap items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#14532D] text-[10px] font-bold">
                                {lang === 'lo' ? 'ທ່ານ' : 'You'}
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[10px] font-mono-num text-[#526056]">
                              {u.role === 'owner' ? NAV_ITEMS.length : countGrantedModules(u.permissions)}/{NAV_ITEMS.length}{' '}
                              {lang === 'lo' ? 'ໜ້າຈໍ' : 'modules'}
                            </span>
                          </div>
                          <div className="text-[#526056] font-mono-num">{u.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            disabled={rowInlineRoleDisabled}
                            value={u.role}
                            onChange={(e) => {
                              const r = e.target.value as UserRole;
                              void updateUserProfileAdmin(u.uid, {
                                role: r,
                                branchId: r === 'owner' ? 'all' : u.branchId,
                                permissions: ROLE_DEFAULT_PERMISSIONS[r],
                              });
                            }}
                            className="h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs disabled:opacity-60"
                          >
                            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                              <option key={r} value={r} disabled={r === 'owner' && !isOwner}>
                                {ROLE_LABELS[r][lang]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            disabled={!rowEditAllowed || u.role === 'owner'}
                            value={u.branchId}
                            onChange={(e) => void updateUserProfileAdmin(u.uid, { branchId: e.target.value })}
                            className="h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs disabled:opacity-60"
                          >
                            {isOwner && (
                              <option value="all">
                                {lang === 'lo' ? 'ທຸກສາຂາ (ກວດລວມ)' : 'All Branches (Combined)'}
                              </option>
                            )}
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {lang === 'lo' ? b.nameLo : b.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <input
                            type="checkbox"
                            disabled={rowInlineRoleDisabled}
                            checked={u.isActive}
                            onChange={(e) => void updateUserProfileAdmin(u.uid, { isActive: e.target.checked })}
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {rowEditAllowed && (
                              <button
                                type="button"
                                onClick={() => openEditUserModal(u)}
                                title={lang === 'lo' ? 'ດັດແກ້ບັນຊີ & ສິດ' : 'Edit User & Permissions'}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] hover:bg-[#FAF7F2] text-[11px] font-semibold cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5 text-[#14532D]" />
                                <span>{lang === 'lo' ? 'ດັດແກ້' : 'Edit'}</span>
                              </button>
                            )}
                            {rowDeleteAllowed && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteUser(u)}
                                title={lang === 'lo' ? 'ລົບບັນຊີຜູ້ໃຊ້' : 'Delete User'}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>{lang === 'lo' ? 'ລົບ' : 'Delete'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="surface-card rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs font-bold flex items-center justify-between">
              <span>{lang === 'lo' ? 'ຄຳເຊີນພະນັກງານ' : 'Staff Invitations'}</span>
              <span className="text-[11px] font-mono-num text-[#526056]">{staffInvites.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E5DFD3] text-xs text-[#526056]">
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຊື່ພະນັກງານ' : 'Name'}</th>
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ອີເມວ' : 'Email'}</th>
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Role'}</th>
                    <th className="text-left px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ສາຂາ' : 'Branch'}</th>
                    <th className="text-center px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                    <th className="text-right px-4 py-2.5 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {staffInvites.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-xs text-[#526056]">
                        {lang === 'lo' ? 'ຍັງບໍ່ມີຄຳເຊີນພະນັກງານ' : 'No staff invitations yet'}
                      </td>
                    </tr>
                  ) : (
                    staffInvites.map((inv) => {
                      const br = branches.find((b) => b.id === inv.branchId);
                      const invEditAllowed = isOwner || (canEditStaff && inv.role !== 'owner');
                      const invDeleteAllowed = isOwner || (canDeleteStaff && inv.role !== 'owner');
                      return (
                        <tr key={inv.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-[#1A241E] flex flex-wrap items-center gap-1.5">
                              <span>{inv.displayName}</span>
                              <span className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DFD3] text-[10px] font-mono-num text-[#526056]">
                                {inv.role === 'owner' ? NAV_ITEMS.length : countGrantedModules(inv.permissions)}/{NAV_ITEMS.length}{' '}
                                {lang === 'lo' ? 'ໜ້າຈໍ' : 'modules'}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono-num text-[#526056]">{inv.email}</td>
                          <td className="px-4 py-3">{ROLE_LABELS[inv.role]?.[lang] || inv.role}</td>
                          <td className="px-4 py-3">
                            {inv.branchId === 'all'
                              ? lang === 'lo'
                                ? 'ທຸກສາຂາ'
                                : 'All Branches'
                              : br
                                ? lang === 'lo'
                                  ? br.nameLo
                                  : br.name
                                : inv.branchId}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                inv.isActive ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-stone-100 text-stone-600 border border-stone-200'
                              }`}
                            >
                              {inv.isActive ? (lang === 'lo' ? 'ເປີດໃຊ້' : 'Active') : lang === 'lo' ? 'ປິດ' : 'Disabled'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {invEditAllowed && (
                                <button
                                  type="button"
                                  onClick={() => openEditInviteModal(inv)}
                                  title={lang === 'lo' ? 'ດັດແກ້ຄຳເຊີນ' : 'Edit Invitation'}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] hover:bg-[#FAF7F2] text-[11px] font-semibold cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#14532D]" />
                                  <span>{lang === 'lo' ? 'ດັດແກ້' : 'Edit'}</span>
                                </button>
                              )}
                              {invDeleteAllowed && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteInvite(inv)}
                                  title={lang === 'lo' ? 'ລົບຄຳເຊີນ' : 'Delete Invitation'}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{lang === 'lo' ? 'ລົບ' : 'Delete'}</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Backup & Restore */}
      {tab === 'backup' && (
        <div className="surface-card rounded-xl p-5 lg:p-6 w-full space-y-4">
          <div className="flex items-start gap-3">
            <Shield className="w-5 h-5 text-[#14532D] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-[#1A241E]">
                {lang === 'lo' ? 'ສຳຮອງຂໍ້ມູນທັງລະບົບ (JSON Backup & Restore)' : 'Full Business Snapshot Backup & Restore'}
              </h2>
              <p className="text-xs text-[#526056] mt-1">
                {lang === 'lo'
                  ? 'ດາວໂຫຼດຂໍ້ມູນສາຂາ, ເມນູ, ສູດອາຫານ, ສາງ, ໂຕະ ແລະ ບັນຊີເປັນໄຟລ໌ JSON ຫຼື ກູ້ຄືນໃນກໍລະນີສຸກເສີນ.'
                  : 'Export branches, menu, recipes, inventory, tables, and accounts as JSON, or restore from a saved snapshot.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={handleDownloadBackup}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {lang === 'lo' ? 'ດາວໂຫຼດ Backup JSON' : 'Download Backup JSON'}
            </button>

            {isOwner && (
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-xs font-semibold cursor-pointer hover:bg-[#F3EDE2]">
                <Upload className="w-4 h-4 text-[#14532D]" />
                {lang === 'lo' ? 'ກູ້ຄືນຈາກໄຟລ໌ JSON' : 'Restore from JSON'}
                <input type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
              </label>
            )}
          </div>
        </div>
      )}

      {/* Audit Log */}
      {tab === 'audit' && (
        <div className="w-full bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເວລາ' : 'Time'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຜູ້ປະຕິບັດ' : 'Actor'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ການກະທຳ' : 'Action'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລາຍລະອຽດ' : 'Details'}</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((log) => (
                  <tr key={log.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                    <td className="px-4 py-2.5 font-mono-num text-[#526056] whitespace-nowrap">{new Date(log.createdAtMs).toLocaleString()}</td>
                    <td className="px-4 py-2.5 font-mono-num whitespace-nowrap">{log.actorEmail}</td>
                    <td className="px-4 py-2.5 font-mono-num font-bold text-[#14532D] whitespace-nowrap">{log.action}</td>
                    <td className="px-4 py-2.5 text-[#526056]">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Branch Modal */}
      <DraggableModal
        open={Boolean(editingBranch)}
        onClose={() => setEditingBranch(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ຂໍ້ມູນສາຂາ' : 'Branch Details'}
      >
        {editingBranch && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await saveBranch(editingBranch);
                setEditingBranch(null);
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Failed to save branch', 'error');
              }
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະຫັດສາຂາ' : 'Code'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={editingBranch.code}
                  onChange={(e) => setEditingBranch({ ...editingBranch, code: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເວລາເປີດ-ປິດ' : 'Open Hours'}
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={editingBranch.openHours || ''}
                  onChange={(e) => setEditingBranch({ ...editingBranch, openHours: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ສາຂາ (ລາວ)' : 'Lao Name'}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={editingBranch.nameLo}
                onChange={(e) => {
                  const nextLo = e.target.value;
                  const prevAutoEn = translateLaoToEnglish(editingBranch.nameLo);
                  const shouldAuto = !editingBranch.name.trim() || editingBranch.name.trim() === prevAutoEn;
                  setEditingBranch({
                    ...editingBranch,
                    nameLo: nextLo,
                    name: shouldAuto ? translateLaoToEnglish(nextLo) : editingBranch.name,
                  });
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ສາຂາ (ອັງກິດ)' : 'English Name'}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={editingBranch.name}
                onChange={(e) => {
                  const nextEn = e.target.value;
                  const prevAutoLo = translateEnglishToLao(editingBranch.name);
                  const shouldAuto = !editingBranch.nameLo.trim() || editingBranch.nameLo.trim() === prevAutoLo;
                  setEditingBranch({
                    ...editingBranch,
                    name: nextEn,
                    nameLo: shouldAuto ? translateEnglishToLao(nextEn) : editingBranch.nameLo,
                  });
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເບີໂທ' : 'Phone'}
              </label>
              <input
                type="text"
                maxLength={40}
                value={editingBranch.phone || ''}
                onChange={(e) => setEditingBranch({ ...editingBranch, phone: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ທີ່ຢູ່' : 'Address'}
              </label>
              <input
                type="text"
                maxLength={250}
                value={editingBranch.address || ''}
                onChange={(e) => setEditingBranch({ ...editingBranch, address: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1A241E] cursor-pointer">
              <input
                type="checkbox"
                checked={editingBranch.isActive}
                onChange={(e) => setEditingBranch({ ...editingBranch, isActive: e.target.checked })}
              />
              {lang === 'lo' ? 'ເປີດໃຊ້ງານສາຂານີ້' : 'Branch Active'}
            </label>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingBranch(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Invite / Edit Staff Modal */}
      <DraggableModal
        open={inviteOpen}
        onClose={() => {
          setInviteOpen(false);
          setEditingInviteId(null);
        }}
        maxWidthClass="max-w-2xl"
        title={
          editingInviteId
            ? lang === 'lo'
              ? 'ດັດແກ້ຄຳເຊີນພະນັກງານ & ສິດລະອຽດ'
              : 'Edit Staff Invitation & Permissions'
            : lang === 'lo'
              ? 'ເຊີນພະນັກງານ & ກຳນົດສິດລະອຽດ'
              : 'Invite Staff & Configure Permissions'
        }
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cleanEmail = invEmail.trim().toLowerCase();
            if (!cleanEmail) return;
            await saveStaffInvite(
              {
                id: cleanEmail,
                email: cleanEmail,
                displayName: invName.trim() || cleanEmail,
                role: invRole,
                branchId: invRole === 'owner' ? 'all' : invBranchId,
                isActive: invActive,
                permissions: invPerms,
              },
              editingInviteId || undefined,
            );
            setInviteOpen(false);
            setEditingInviteId(null);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ອີເມວ Google' : 'Google Email'}
              </label>
              <input
                type="email"
                required
                value={invEmail}
                onChange={(e) => setInvEmail(e.target.value)}
                placeholder="staff@gmail.com"
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ສະແດງ' : 'Display Name'}
              </label>
              <input
                type="text"
                required
                value={invName}
                onChange={(e) => setInvName(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Role'}
              </label>
              <select
                value={invRole}
                onChange={(e) => {
                  const r = e.target.value as UserRole;
                  setInvRole(r);
                  setInvPerms(ROLE_DEFAULT_PERMISSIONS[r]);
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                  <option key={r} value={r} disabled={r === 'owner' && !isOwner}>
                    {ROLE_LABELS[r][lang]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ສາຂາທີ່ຮັບຜິດຊອບ' : 'Assigned Branch'}
              </label>
              <select
                disabled={invRole === 'owner'}
                value={invRole === 'owner' ? 'all' : invBranchId}
                onChange={(e) => setInvBranchId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-60"
              >
                {isOwner && (
                  <option value="all">
                    {lang === 'lo' ? 'ທຸກສາຂາ (ເຫັນຮ່ວມກັນ)' : 'All Branches (Combined)'}
                  </option>
                )}
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {lang === 'lo' ? b.nameLo : b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1A241E] cursor-pointer">
            <input
              type="checkbox"
              checked={invActive}
              onChange={(e) => setInvActive(e.target.checked)}
            />
            {lang === 'lo' ? 'ເປີດໃຊ້ງານຄຳເຊີນນີ້' : 'Invitation Active'}
          </label>

          {/* Granular Permissions Matrix */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#1A241E]">
                {lang === 'lo'
                  ? `ກຳນົດສິດລາຍໜ້າຈໍ (${countGrantedModules(invPerms)}/${NAV_ITEMS.length} ໜ້າຈໍ)`
                  : `Module Permissions (${countGrantedModules(invPerms)}/${NAV_ITEMS.length} modules)`}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setInvPerms(buildPresetPermissions('all'))}
                  className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-[#14532D] font-semibold cursor-pointer hover:bg-emerald-100"
                >
                  {lang === 'lo' ? 'ເປີດທັງໝົດ' : 'Grant All'}
                </button>
                <button
                  type="button"
                  onClick={() => setInvPerms(buildPresetPermissions('view_only'))}
                  className="px-2 py-1 rounded border border-sky-200 bg-sky-50 text-sky-900 font-semibold cursor-pointer hover:bg-sky-100"
                >
                  {lang === 'lo' ? 'ເບິ່ງຢ່າງດຽວ' : 'View Only'}
                </button>
                <button
                  type="button"
                  onClick={() => setInvPerms(ROLE_DEFAULT_PERMISSIONS[invRole])}
                  className="px-2 py-1 rounded border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] font-semibold cursor-pointer hover:bg-[#EFECE4]"
                >
                  {lang === 'lo' ? 'ຄ່າເລີ່ມຕົ້ນຕາມຕຳແໜ່ງ' : 'Role Default'}
                </button>
                <button
                  type="button"
                  onClick={() => setInvPerms(buildPresetPermissions('none'))}
                  className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 font-semibold cursor-pointer hover:bg-red-100"
                >
                  {lang === 'lo' ? 'ລ້າງທັງໝົດ' : 'Clear All'}
                </button>
              </div>
            </div>
            <div className="border border-[#E5DFD3] rounded-xl overflow-hidden max-h-60 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3]">
                    <th className="text-left px-3 py-2">{lang === 'lo' ? 'ໝວດລະບົບ' : 'Module'}</th>
                    <th className="px-2 py-2">{lang === 'lo' ? 'ເບິ່ງ' : 'View'}</th>
                    <th className="px-2 py-2">{lang === 'lo' ? 'ສ້າງ' : 'Create'}</th>
                    <th className="px-2 py-2">{lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}</th>
                    <th className="px-2 py-2">{lang === 'lo' ? 'ອະນຸມັດ' : 'Approve'}</th>
                    <th className="px-2 py-2">{lang === 'lo' ? 'ລົບ' : 'Delete'}</th>
                  </tr>
                </thead>
                <tbody>
                  {NAV_ITEMS.map((m) => (
                    <tr key={m.key} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                      <td className="px-3 py-1.5 font-medium">{lang === 'lo' ? m.lo : m.en}</td>
                      {(['view', 'create', 'edit', 'approve', 'delete'] as PermissionAction[]).map((act) => (
                        <td key={act} className="text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(invPerms[m.key]?.[act])}
                            onChange={() => togglePerm(m.key, act)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={() => {
                setInviteOpen(false);
                setEditingInviteId(null);
              }}
              className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
            >
              {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
            </button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
              {lang === 'lo' ? 'ບັນທຶກຄຳເຊີນ' : 'Save Invitation'}
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Edit Active User Modal */}
      <DraggableModal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        maxWidthClass="max-w-2xl"
        title={lang === 'lo' ? 'ດັດແກ້ບັນຊີຜູ້ໃຊ້ & ສິດລະອຽດ' : 'Edit User Account & Permissions'}
      >
        {editingUser && (() => {
          const isSelf = editingUser.uid === firebaseUser?.uid;
          const isPrimaryOwner = editingUser.email.trim().toLowerCase() === BOOTSTRAP_OWNER_EMAIL;
          const lockRoleAndStatus = isSelf || isPrimaryOwner || (!isOwner && editingUser.role === 'owner');
          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await updateUserProfileAdmin(editingUser.uid, {
                  displayName: editUserName.trim() || editingUser.displayName,
                  role: lockRoleAndStatus ? editingUser.role : editUserRole,
                  branchId: (lockRoleAndStatus ? editingUser.role : editUserRole) === 'owner' ? 'all' : editUserBranchId,
                  isActive: lockRoleAndStatus ? editingUser.isActive : editUserActive,
                  permissions: lockRoleAndStatus ? editingUser.permissions : editUserPerms,
                });
                setEditingUser(null);
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ອີເມວ Google' : 'Google Email'}
                  </label>
                  <input
                    type="email"
                    disabled
                    value={editingUser.email}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2] text-sm font-mono-num text-[#526056]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ຊື່ສະແດງ' : 'Display Name'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={editUserName}
                    onChange={(e) => setEditUserName(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ຕຳແໜ່ງ' : 'Role'}
                  </label>
                  <select
                    disabled={lockRoleAndStatus}
                    value={editUserRole}
                    onChange={(e) => {
                      const r = e.target.value as UserRole;
                      setEditUserRole(r);
                      setEditUserPerms(ROLE_DEFAULT_PERMISSIONS[r]);
                    }}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-60"
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                      <option key={r} value={r} disabled={r === 'owner' && !isOwner}>
                        {ROLE_LABELS[r][lang]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#526056] mb-1">
                    {lang === 'lo' ? 'ສາຂາທີ່ຮັບຜິດຊອບ' : 'Assigned Branch'}
                  </label>
                  <select
                    disabled={editUserRole === 'owner'}
                    value={editUserRole === 'owner' ? 'all' : editUserBranchId}
                    onChange={(e) => setEditUserBranchId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:opacity-60"
                  >
                    {isOwner && (
                      <option value="all">
                        {lang === 'lo' ? 'ທຸກສາຂາ (ເຫັນຮ່ວມກັນ)' : 'All Branches (Combined)'}
                      </option>
                    )}
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {lang === 'lo' ? b.nameLo : b.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1A241E] cursor-pointer">
                <input
                  type="checkbox"
                  disabled={lockRoleAndStatus}
                  checked={editUserActive}
                  onChange={(e) => setEditUserActive(e.target.checked)}
                />
                {lang === 'lo' ? 'ເປີດໃຊ້ງານບັນຊີນີ້' : 'Account Active'}
              </label>

              {/* Granular Permissions Matrix */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-[#1A241E]">
                    {lang === 'lo'
                      ? `ສິດການນຳໃຊ້ໜ້າຈໍ (${countGrantedModules(editUserPerms)}/${NAV_ITEMS.length} ໜ້າຈໍ)`
                      : `Module Permissions (${countGrantedModules(editUserPerms)}/${NAV_ITEMS.length} modules)`}
                  </span>
                  {!lockRoleAndStatus && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditUserPerms(buildPresetPermissions('all'))}
                        className="px-2 py-1 rounded border border-emerald-200 bg-emerald-50 text-[#14532D] font-semibold cursor-pointer hover:bg-emerald-100"
                      >
                        {lang === 'lo' ? 'ເປີດທັງໝົດ' : 'Grant All'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditUserPerms(buildPresetPermissions('view_only'))}
                        className="px-2 py-1 rounded border border-sky-200 bg-sky-50 text-sky-900 font-semibold cursor-pointer hover:bg-sky-100"
                      >
                        {lang === 'lo' ? 'ເບິ່ງຢ່າງດຽວ' : 'View Only'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditUserPerms(ROLE_DEFAULT_PERMISSIONS[editUserRole])}
                        className="px-2 py-1 rounded border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] font-semibold cursor-pointer hover:bg-[#EFECE4]"
                      >
                        {lang === 'lo' ? 'ຄ່າເລີ່ມຕົ້ນຕາມຕຳແໜ່ງ' : 'Role Default'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditUserPerms(buildPresetPermissions('none'))}
                        className="px-2 py-1 rounded border border-red-200 bg-red-50 text-red-700 font-semibold cursor-pointer hover:bg-red-100"
                      >
                        {lang === 'lo' ? 'ລ້າງທັງໝົດ' : 'Clear All'}
                      </button>
                    </div>
                  )}
                </div>
                <div className="border border-[#E5DFD3] rounded-xl overflow-hidden max-h-60 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3]">
                        <th className="text-left px-3 py-2">{lang === 'lo' ? 'ໝວດລະບົບ' : 'Module'}</th>
                        <th className="px-2 py-2">{lang === 'lo' ? 'ເບິ່ງ' : 'View'}</th>
                        <th className="px-2 py-2">{lang === 'lo' ? 'ສ້າງ' : 'Create'}</th>
                        <th className="px-2 py-2">{lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}</th>
                        <th className="px-2 py-2">{lang === 'lo' ? 'ອະນຸມັດ' : 'Approve'}</th>
                        <th className="px-2 py-2">{lang === 'lo' ? 'ລົບ' : 'Delete'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {NAV_ITEMS.map((m) => (
                        <tr key={m.key} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                          <td className="px-3 py-1.5 font-medium">{lang === 'lo' ? m.lo : m.en}</td>
                          {(['view', 'create', 'edit', 'approve', 'delete'] as PermissionAction[]).map((act) => (
                            <td key={act} className="text-center">
                              <input
                                type="checkbox"
                                disabled={lockRoleAndStatus}
                                checked={Boolean(editUserPerms[m.key]?.[act])}
                                onChange={() => toggleEditUserPerm(m.key, act)}
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
                >
                  {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
                </button>
                <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                  {lang === 'lo' ? 'ບັນທຶກການປ່ຽນແປງ' : 'Save Changes'}
                </button>
              </div>
            </form>
          );
        })()}
      </DraggableModal>
    </div>
  );
}
