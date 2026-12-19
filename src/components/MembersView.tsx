import { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Clock,
  Coins,
  Coffee,
  Crown,
  Download,
  Edit3,
  Mail,
  Phone,
  Search,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { labelMemberTier } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { Customer, MemberTier } from '../types/cafe';
import {
  calculateMemberTier,
  convertCurrency,
  formatDateTime,
  formatMoney,
  getNextTierProgress,
  makeId,
  normalizeMemberTier,
  resolveLoyaltyConfig,
} from '../utils/cafeMath';
import { buildCsvContent, downloadCsvFile } from '../utils/csvHelper';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

const TIERS: MemberTier[] = ['bronze', 'silver', 'gold', 'vip'];

function getTierCardClass(tier?: string) {
  const norm = normalizeMemberTier(tier);
  if (norm === 'vip') return 'surface-amber border-amber-300 text-amber-900';
  if (norm === 'gold') return 'surface-amber border-amber-200 text-amber-800';
  if (norm === 'silver') return 'surface-sky border-sky-200 text-sky-900';
  return 'surface-mint border-emerald-200 text-[#14532D]';
}

export function MembersView() {
  const {
    lang,
    can,
    isOwner,
    selectedBranchId,
    effectiveBranchId,
    branches,
    accessibleBranches,
    customers,
    orders,
    settings,
    saveCustomer,
    deleteCustomer,
    adjustCustomerPoints,
    seedSampleMembers,
    confirm,
    showToast,
  } = useCafe();

  const canCreate = can('members', 'create') || can('pos', 'create');
  const canEdit = can('members', 'edit') || can('pos', 'edit');
  const canDelete = isOwner || can('members', 'delete');

  const loyaltyCfg = useMemo(
    () => resolveLoyaltyConfig(settings.loyaltyConfig),
    [settings.loyaltyConfig],
  );

  const [search, setSearch] = useState('');
  const [tierFilter, setTierFilter] = useState<'all' | MemberTier>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [editingMember, setEditingMember] = useState<Customer | null>(null);
  const [pointsTarget, setPointsTarget] = useState<Customer | null>(null);
  const [pointsMode, setPointsMode] = useState<'add' | 'deduct'>('add');
  const [pointsDelta, setPointsDelta] = useState(10);
  const [pointsNote, setPointsNote] = useState('');

  const resolveCustomerTier = (c: Customer): MemberTier => {
    if (c.tier) return normalizeMemberTier(c.tier);
    const lifetime = c.lifetimePoints ?? c.points ?? 0;
    return calculateMemberTier(lifetime, loyaltyCfg);
  };

  const visibleMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => selectedBranchId === 'all' || c.branchId === selectedBranchId)
      .filter((c) => tierFilter === 'all' || resolveCustomerTier(c) === tierFilter)
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.memberCode || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q) ||
          (c.favoriteItem || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.lifetimePoints ?? b.points ?? 0) - (a.lifetimePoints ?? a.points ?? 0) || (b.totalSpent || 0) - (a.totalSpent || 0));
  }, [customers, search, selectedBranchId, tierFilter, loyaltyCfg]);

  useEffect(() => {
    if (visibleMembers.length === 0) {
      setSelectedId('');
      return;
    }
    if (!selectedId || !visibleMembers.some((m) => m.id === selectedId)) {
      setSelectedId(visibleMembers[0].id);
    }
  }, [visibleMembers, selectedId]);

  const selectedMember = useMemo(
    () => visibleMembers.find((m) => m.id === selectedId) || visibleMembers[0] || null,
    [visibleMembers, selectedId],
  );

  const memberStats = useMemo(() => {
    const scoped = customers.filter((c) => selectedBranchId === 'all' || c.branchId === selectedBranchId);
    const totalMembers = scoped.length;
    const totalPoints = scoped.reduce((s, c) => s + (c.points || 0), 0);
    const totalSpent = scoped.reduce((s, c) => s + (c.totalSpent || 0), 0);
    const vipGold = scoped.filter((c) => {
      const t = resolveCustomerTier(c);
      return t === 'vip' || t === 'gold';
    }).length;
    return { totalMembers, totalPoints, totalSpent, vipGold };
  }, [customers, selectedBranchId, loyaltyCfg]);

  const orderCountByCustomer = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      if (o.status === 'cancelled') continue;
      if (o.customerId) {
        map.set(o.customerId, (map.get(o.customerId) || 0) + 1);
      }
    }
    return map;
  }, [orders]);

  const derivedFavoriteByCustomer = useMemo(() => {
    const freqMap = new Map<string, Map<string, number>>();
    for (const o of orders) {
      if (o.status === 'cancelled' || !o.customerId) continue;
      if (!freqMap.has(o.customerId)) freqMap.set(o.customerId, new Map());
      const itemFreq = freqMap.get(o.customerId)!;
      for (const it of o.items || []) {
        if (it.voided) continue;
        const label = lang === 'lo' ? it.nameLo || it.name : it.name || it.nameLo;
        itemFreq.set(label, (itemFreq.get(label) || 0) + it.qty);
      }
    }
    const result = new Map<string, string>();
    for (const [custId, itemFreq] of freqMap.entries()) {
      let bestItem = '';
      let bestQty = 0;
      for (const [name, qty] of itemFreq.entries()) {
        if (qty > bestQty) {
          bestQty = qty;
          bestItem = name;
        }
      }
      if (bestItem) result.set(custId, bestItem);
    }
    return result;
  }, [lang, orders]);

  const openNewModal = () => {
    setEditingMember({
      id: makeId('mem'),
      branchId: effectiveBranchId,
      memberCode: `SB-${Math.floor(1000 + Math.random() * 9000)}`,
      name: '',
      phone: '',
      email: '',
      tier: 'bronze',
      points: 0,
      lifetimePoints: 0,
      visitCount: 0,
      totalSpent: 0,
      favoriteItem: '',
      note: '',
      isActive: true,
    });
  };

  const handleSaveMember = async () => {
    if (!editingMember) return;
    if (!editingMember.name.trim() || !editingMember.phone.trim()) {
      showToast(lang === 'lo' ? 'ກະລຸນາປ້ອນຊື່ ແລະ ເບີໂທສະມາຊິກ' : 'Please enter member name and phone', 'error');
      return;
    }
    const saved = await saveCustomer(editingMember);
    setSelectedId(saved.id);
    setEditingMember(null);
  };

  const handleApplyPoints = async () => {
    if (!pointsTarget || pointsDelta <= 0) return;
    const delta = pointsMode === 'add' ? Math.abs(pointsDelta) : -Math.abs(pointsDelta);
    await adjustCustomerPoints(
      pointsTarget.id,
      delta,
      pointsNote || (pointsMode === 'add' ? 'Bonus points · ໂບນັດຄະແນນ' : 'Redeem points · ແລກຄະແນນ'),
    );
    setPointsTarget(null);
    setPointsNote('');
  };

  const handleDelete = async (m: Customer) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ລຶບສະມາຊິກ' : 'Delete Member',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລຶບສະມາຊິກ "${m.name}" (${m.phone}) ອອກຈາກລະບົບບໍ່?`
          : `Delete member "${m.name}" (${m.phone})?`,
      confirmLabel: lang === 'lo' ? 'ລຶບທັນທີ' : 'Delete',
      danger: true,
    });
    if (ok) {
      await deleteCustomer(m.id);
    }
  };

  const handleExportMembersCsv = () => {
    const headers = [
      'Member Code',
      'Name',
      'Phone',
      'Email',
      'Branch',
      'Tier',
      'Available Points',
      'Lifetime Points',
      'Visits',
      `Total Spent (${settings.baseCurrency})`,
      'Favorite Item',
      'Active',
      'Note',
    ];
    const rows = visibleMembers.map((m) => {
      const br = branches.find((b) => b.id === m.branchId);
      const tier = resolveCustomerTier(m);
      const lifetimePts = Math.max(m.points || 0, m.lifetimePoints ?? m.points ?? 0);
      const visits = Math.max(m.visitCount || 0, orderCountByCustomer.get(m.id) || 0);
      const fav = m.favoriteItem || derivedFavoriteByCustomer.get(m.id) || '';
      return [
        m.memberCode || m.id,
        m.name,
        m.phone,
        m.email || '',
        br ? (lang === 'lo' ? br.nameLo : br.name) : m.branchId,
        labelMemberTier(lang, tier),
        m.points || 0,
        lifetimePts,
        visits,
        m.totalSpent || 0,
        fav,
        m.isActive !== false ? 'Yes' : 'No',
        m.note || '',
      ];
    });
    const csv = buildCsvContent(headers, rows);
    downloadCsvFile(`members-loyalty-${new Date().toISOString().slice(0, 10)}.csv`, csv);
    showToast(
      lang === 'lo'
        ? `ສົ່ງອອກ CSV ສະມາຊິກ (${rows.length} ຄົນ) ສຳເລັດ`
        : `Exported ${rows.length} members to CSV`,
      'success',
    );
  };

  const selectedDetail = useMemo(() => {
    if (!selectedMember) return null;
    const tier = resolveCustomerTier(selectedMember);
    const lifetimePts = Math.max(
      selectedMember.points || 0,
      selectedMember.lifetimePoints ?? selectedMember.points ?? 0,
    );
    const tierRule = loyaltyCfg.tiers[tier];
    const progress = getNextTierProgress(lifetimePts, loyaltyCfg);
    const visits = Math.max(selectedMember.visitCount || 0, orderCountByCustomer.get(selectedMember.id) || 0);
    const pointValueBase = convertCurrency(
      (selectedMember.points || 0) * loyaltyCfg.lakPerRedeemPoint,
      'LAK',
      settings.baseCurrency,
      settings.exchangeRates,
    );
    const favoriteItem =
      selectedMember.favoriteItem ||
      derivedFavoriteByCustomer.get(selectedMember.id) ||
      (lang === 'lo' ? 'ຍັງບໍ່ມີເມນູປະຈຳ' : 'No favorite item yet');
    const history = [...(selectedMember.pointHistory || [])].sort((a, b) => b.createdAtMs - a.createdAtMs);
    const branchObj = branches.find((b) => b.id === selectedMember.branchId);
    const nextTierThreshold = progress.nextTier ? loyaltyCfg.tiers[progress.nextTier].minPoints : lifetimePts;
    const currTierThreshold = tierRule.minPoints;
    const pctToNext = progress.nextTier
      ? Math.min(
          100,
          Math.max(
            4,
            Math.round(((lifetimePts - currTierThreshold) / Math.max(1, nextTierThreshold - currTierThreshold)) * 100),
          ),
        )
      : 100;

    return {
      tier,
      lifetimePts,
      tierRule,
      progress,
      visits,
      pointValueBase,
      favoriteItem,
      history,
      branchObj,
      pctToNext,
    };
  }, [
    branches,
    derivedFavoriteByCustomer,
    lang,
    loyaltyCfg,
    orderCountByCustomer,
    selectedMember,
    settings.baseCurrency,
    settings.exchangeRates,
  ]);

  return (
    <div className="space-y-5">
      {/* KPI Overview */}
      <div className="grid grid-cols-4 gap-2.5 xl:gap-4">
        <div className="surface-card border border-[#E5DFD3] rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 min-w-0 overflow-hidden">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] xl:text-xs font-medium text-[#526056] truncate">
              {lang === 'lo' ? 'ສະມາຊິກທັງໝົດ' : 'Total Members'}
            </div>
            <div className="mt-1 text-base sm:text-lg xl:text-2xl font-bold font-mono-num text-[#1A241E] truncate">
              {memberStats.totalMembers}
            </div>
          </div>
          <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl surface-mint border border-[#B9DEC3] flex items-center justify-center text-[#14532D] shrink-0">
            <Users className="w-4 h-4 xl:w-5 xl:h-5" />
          </div>
        </div>

        <div className="surface-amber border border-amber-200 rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 min-w-0 overflow-hidden">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] xl:text-xs font-medium text-amber-900 truncate">
              {lang === 'lo' ? 'ລະດັບ Gold & VIP' : 'Gold & VIP Tier'}
            </div>
            <div className="mt-1 text-base sm:text-lg xl:text-2xl font-bold font-mono-num text-amber-950 truncate">
              {memberStats.vipGold}
            </div>
          </div>
          <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl bg-white/80 border border-amber-200 flex items-center justify-center text-amber-700 shrink-0">
            <Crown className="w-4 h-4 xl:w-5 xl:h-5" />
          </div>
        </div>

        <div className="surface-sky border border-sky-200 rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 min-w-0 overflow-hidden">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] xl:text-xs font-medium text-sky-900 truncate">
              {lang === 'lo' ? 'ຄະແນນສະສົມລວມ' : 'Total Points Balance'}
            </div>
            <div className="mt-1 text-base sm:text-lg xl:text-2xl font-bold font-mono-num text-sky-950 truncate">
              {memberStats.totalPoints.toLocaleString('en-US')}
            </div>
          </div>
          <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl bg-white/80 border border-sky-200 flex items-center justify-center text-sky-700 shrink-0">
            <Coins className="w-4 h-4 xl:w-5 xl:h-5" />
          </div>
        </div>

        <div className="surface-mint border border-[#C7E4D0] rounded-2xl p-3 xl:p-4 flex items-center justify-between gap-2 min-w-0 overflow-hidden">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] xl:text-xs font-medium text-[#14532D] truncate">
              {lang === 'lo' ? 'ຍອດຊື້ສະສົມສະມາຊິກ' : 'Lifetime Member Spend'}
            </div>
            <div className="mt-1 text-sm sm:text-base xl:text-xl font-bold font-mono-num text-[#14532D] truncate">
              {formatMoney(memberStats.totalSpent, settings.baseCurrency)}
            </div>
          </div>
          <div className="w-8 h-8 xl:w-10 xl:h-10 rounded-xl bg-white/80 border border-[#C7E4D0] flex items-center justify-center text-[#14532D] shrink-0">
            <Award className="w-4 h-4 xl:w-5 xl:h-5" />
          </div>
        </div>
      </div>

      {/* Filter & Actions Bar */}
      <div className="surface-card border border-[#E5DFD3] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#526056] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'lo' ? 'ຄົ້ນຫາຊື່, ເບີໂທ, ລະຫັດສະມາຊິກ...' : 'Search name, phone, member code...'}
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-[#DFD8CA] bg-white/90 text-xs focus:outline-none focus:border-[#14532D]"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(['all', ...TIERS] as const).map((tier) => {
              const active = tierFilter === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  onClick={() => setTierFilter(tier)}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold border cursor-pointer ${
                    active
                      ? 'btn-primary-grad text-white border-[#14532D]'
                      : 'surface-soft border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                  }`}
                >
                  {tier === 'all' ? (lang === 'lo' ? 'ທຸກລະດັບ' : 'All Tiers') : labelMemberTier(lang, tier)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="text-[11px] font-mono-num text-[#526056] hidden xl:block">
            {loyaltyCfg.lakPerEarnPoint.toLocaleString()} ₭ = 1 {lang === 'lo' ? 'ຄະແນນ' : 'pt'} · 1{' '}
            {lang === 'lo' ? 'ຄະແນນ' : 'pt'} = {loyaltyCfg.lakPerRedeemPoint.toLocaleString()} ₭
          </div>
          <button
            type="button"
            onClick={handleExportMembersCsv}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#D8E5DB] bg-white text-[#14532D] hover:bg-emerald-50 text-xs font-semibold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{lang === 'lo' ? 'CSV Export' : 'Export CSV'}</span>
          </button>
          {canCreate && customers.length < 5 && (
            <button
              type="button"
              onClick={() => void seedSampleMembers()}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] hover:border-[#14532D] text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#14532D]" />
              <span>{lang === 'lo' ? 'ໂຫຼດສະມາຊິກຕົວຢ່າງ' : 'Load Sample Members'}</span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl btn-primary-grad text-white text-xs font-semibold cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>{lang === 'lo' ? 'ເພີ່ມສະມາຊິກໃໝ່' : 'Add Member'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Split Master-Detail Loyalty Console */}
      {visibleMembers.length === 0 ? (
        <div className="surface-card border border-[#E5DFD3] rounded-2xl py-14 px-4 text-center text-sm text-[#526056] space-y-3">
          <Award className="w-10 h-10 mx-auto opacity-40 text-[#14532D]" />
          <div>{lang === 'lo' ? 'ຍັງບໍ່ມີຂໍ້ມູນສະມາຊິກໃນລາຍການນີ້' : 'No members found'}</div>
          {canCreate && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={openNewModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#AED8BC] surface-mint text-[#14532D] text-xs font-semibold cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {lang === 'lo' ? 'ສະໝັກສະມາຊິກຄົນທຳອິດ' : 'Register First Member'}
              </button>
              <button
                type="button"
                onClick={() => void seedSampleMembers()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5DFD3] bg-[#FAF7F2] text-[#1A241E] text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#14532D]" />
                {lang === 'lo' ? 'ເພີ່ມສະມາຊິກຕົວຢ່າງ 5 ທ່ານ' : 'Load 5 Sample Members'}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-12 gap-4 items-start">
          {/* Left Master List */}
          <div className="col-span-5 surface-card border border-[#E5DFD3] rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E5DFD3] bg-[#FAF7F2] flex items-center justify-between">
              <div className="text-xs font-bold text-[#1A241E] flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#14532D]" />
                <span>{lang === 'lo' ? 'ລາຍຊື່ສະມາຊິກ' : 'Members'}</span>
              </div>
              <span className="text-xs font-mono-num text-[#526056]">
                {visibleMembers.length} {lang === 'lo' ? 'ຄົນ' : 'members'}
              </span>
            </div>

            <div className="divide-y divide-[#EFECE4] max-h-[680px] overflow-y-auto">
              {visibleMembers.map((m) => {
                const isSelected = selectedMember?.id === m.id;
                const tier = resolveCustomerTier(m);
                const visits = Math.max(m.visitCount || 0, orderCountByCustomer.get(m.id) || 0);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className={`w-full text-left px-4 py-3.5 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#F0F7F2] border-l-4 border-l-[#14532D]'
                        : 'hover:bg-[#FAF7F2]/80 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-[#1A241E] truncate">{m.name}</span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${getTierCardClass(tier)}`}>
                          {labelMemberTier(lang, tier)}
                        </span>
                      </div>
                      <div className="text-xs font-mono-num text-[#526056] truncate">
                        {m.memberCode || m.id} · {m.phone} · {visits} {lang === 'lo' ? 'ຄັ້ງ' : 'visits'}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-num text-[#14532D]">
                        {(m.points || 0).toLocaleString('en-US')} pts
                      </div>
                      <div className="text-[11px] font-mono-num text-[#526056]">
                        {formatMoney(m.totalSpent || 0, settings.baseCurrency)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Detail Panel */}
          {selectedMember && selectedDetail && (
            <div className="col-span-7 surface-card border border-[#E5DFD3] rounded-2xl p-5 space-y-5">
              {/* Top Profile Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5DFD3] pb-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-mono-num font-bold text-[#14532D]">
                    {selectedMember.memberCode || selectedMember.id}
                    {selectedDetail.branchObj && (
                      <span className="text-[#526056] font-normal">
                        {' · '}
                        {lang === 'lo' ? selectedDetail.branchObj.nameLo : selectedDetail.branchObj.name}
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-bold text-[#1A241E]">{selectedMember.name}</h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[#526056]">
                    <span className="inline-flex items-center gap-1 font-mono-num text-[#1A241E]">
                      <Phone className="w-3.5 h-3.5 text-[#14532D]" />
                      {selectedMember.phone}
                    </span>
                    {selectedMember.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-[#526056]" />
                        {selectedMember.email}
                      </span>
                    )}
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-bold ${getTierCardClass(selectedDetail.tier)}`}>
                      <Crown className="w-3 h-3" />
                      {labelMemberTier(lang, selectedDetail.tier)}
                    </span>
                  </div>
                  <div className="text-xs text-[#14532D] font-medium pt-0.5">
                    {lang === 'lo'
                      ? `ສິດທິປະໂຫຍດ: ຫຼຸດ ${selectedDetail.tierRule.discountPercent}% · ສະສົມ ×1`
                      : `Perks: ${selectedDetail.tierRule.discountPercent}% Tier Discount · Earn ×1`}
                  </div>
                </div>

                {/* Right Lifetime Progress */}
                <div className="min-w-[190px] sm:text-right space-y-1.5">
                  <div className="text-sm font-bold font-mono-num text-[#1A241E]">
                    {selectedDetail.lifetimePts.toLocaleString('en-US')} lifetime pts
                  </div>
                  <div className="w-full sm:w-52 h-2 rounded-full bg-[#EFECE4] overflow-hidden sm:ml-auto">
                    <div
                      className="h-full bg-[#14532D] rounded-full transition-all"
                      style={{ width: `${selectedDetail.pctToNext}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-[#526056]">
                    {selectedDetail.progress.nextTier
                      ? lang === 'lo'
                        ? `ອີກ ${selectedDetail.progress.pointsRemaining.toLocaleString('en-US')} ຄະແນນ ຈະເລື່ອນລະດັບເປັນ ${labelMemberTier(lang, selectedDetail.progress.nextTier)}`
                        : `${selectedDetail.progress.pointsRemaining.toLocaleString('en-US')} more pts to reach ${labelMemberTier(lang, selectedDetail.progress.nextTier)}`
                      : lang === 'lo'
                        ? 'ບັນລຸລະດັບສູງສຸດ (VIP) ແລ້ວ'
                        : 'Highest VIP tier unlocked'}
                  </div>
                </div>
              </div>

              {/* 3 Stat Cards */}
              <div className="grid grid-cols-3 gap-3">
                <div className="surface-mint border border-[#C7E4D0] rounded-xl p-3.5">
                  <div className="text-[11px] font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ຄະແນນໃຊ້ໄດ້' : 'Available Points'}
                  </div>
                  <div className="mt-1 text-xl font-bold font-mono-num text-[#14532D]">
                    {(selectedMember.points || 0).toLocaleString('en-US')}
                  </div>
                </div>

                <div className="surface-soft border border-[#E5DFD3] rounded-xl p-3.5">
                  <div className="text-[11px] font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ຈຳນວນຄັ້ງມາ' : 'Total Visits'}
                  </div>
                  <div className="mt-1 text-xl font-bold font-mono-num text-[#1A241E]">
                    {selectedDetail.visits.toLocaleString('en-US')}
                  </div>
                </div>

                <div className="surface-amber border border-amber-200 rounded-xl p-3.5">
                  <div className="text-[11px] font-semibold text-amber-900">
                    {lang === 'lo' ? 'ມູນຄ່າຄະແນນ' : 'Redeem Value'}
                  </div>
                  <div className="mt-1 text-lg sm:text-xl font-bold font-mono-num text-amber-950 truncate">
                    {formatMoney(selectedDetail.pointValueBase, settings.baseCurrency)}
                  </div>
                </div>
              </div>

              {/* Favorite Menu & Notes */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl px-4 py-3 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white border border-[#E5DFD3] flex items-center justify-center text-[#14532D] shrink-0">
                    <Coffee className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#526056]">
                      {lang === 'lo' ? 'ເມນູປະຈຳ' : 'Favorite Item'}
                    </div>
                    <div className="text-xs font-bold text-[#1A241E] truncate">{selectedDetail.favoriteItem}</div>
                  </div>
                </div>

                <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl px-4 py-3">
                  <div className="text-[11px] font-semibold text-[#526056]">
                    {lang === 'lo' ? 'ຍອດໃຊ້ຈ່າຍສະສົມ / ໝາຍເຫດ' : 'Lifetime Spend & Note'}
                  </div>
                  <div className="text-xs font-bold font-mono-num text-[#1A241E] truncate">
                    {formatMoney(selectedMember.totalSpent || 0, settings.baseCurrency)}
                    {selectedMember.note ? ` · ${selectedMember.note}` : ''}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              {(canEdit || canDelete) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setPointsTarget(selectedMember);
                        setPointsMode('add');
                        setPointsDelta(10);
                        setPointsNote('');
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl btn-primary-grad text-white text-xs font-semibold cursor-pointer shadow-xs"
                    >
                      <Coins className="w-4 h-4" />
                      <span>{lang === 'lo' ? 'ເພີ່ມ / ແລກຄະແນນ' : 'Add / Redeem Points'}</span>
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingMember({
                          ...selectedMember,
                          tier: resolveCustomerTier(selectedMember),
                        })
                      }
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#E5DFD3] bg-white text-[#1A241E] hover:border-[#14532D] text-xs font-semibold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#14532D]" />
                      <span>{lang === 'lo' ? 'ແກ້ໄຂຂໍ້ມູນ' : 'Edit Profile'}</span>
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(selectedMember)}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-red-200 bg-red-50/70 text-red-700 hover:bg-red-100 text-xs font-semibold cursor-pointer ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{lang === 'lo' ? 'ລຶບ' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              )}

              {/* Member Point History Timeline */}
              <div className="border-t border-[#E5DFD3] pt-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-[#1A241E] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#14532D]" />
                    <span>{lang === 'lo' ? 'ປະຫວັດຄະແນນສະມາຊິກ' : 'Member Point History'}</span>
                  </div>
                  <span className="text-[11px] font-mono-num text-[#526056]">
                    {selectedDetail.history.length} {lang === 'lo' ? 'ລາຍການ' : 'entries'}
                  </span>
                </div>

                {selectedDetail.history.length === 0 ? (
                  <div className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl py-6 text-center text-xs text-[#526056]">
                    {lang === 'lo' ? 'ຍັງບໍ່ມີປະຫວັດການເຄື່ອນໄຫວຄະແນນ.' : 'No point transactions recorded yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-[#EFECE4] border border-[#E5DFD3] rounded-xl overflow-hidden bg-white">
                    {selectedDetail.history.map((log) => {
                      const isPositive = log.delta >= 0;
                      return (
                        <div key={log.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1A241E] truncate">{log.description}</div>
                            <div className="text-[11px] font-mono-num text-[#526056] mt-0.5">
                              {formatDateTime(log.createdAtMs, lang)}
                              {log.reference ? ` · ${log.reference}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div
                              className={`font-mono-num font-bold ${
                                isPositive ? 'text-[#15803D]' : 'text-amber-700'
                              }`}
                            >
                              {isPositive ? `+${log.delta}` : log.delta} pts
                            </div>
                            <div className="text-[10px] font-mono-num text-[#526056]">
                              Bal: {log.balanceAfter.toLocaleString('en-US')}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Member Modal */}
      <DraggableModal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={lang === 'lo' ? 'ຂໍ້ມູນສະມາຊິກ' : 'Member Details'}
        maxWidthClass="max-w-lg"
      >
        {editingMember && (
          <div className="space-y-3.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະຫັດສະມາຊິກ' : 'Member Code'}
                </label>
                <input
                  type="text"
                  value={editingMember.memberCode || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, memberCode: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ສາຂາ' : 'Branch'}
                </label>
                <select
                  value={editingMember.branchId}
                  onChange={(e) => setEditingMember({ ...editingMember, branchId: e.target.value })}
                  disabled={accessibleBranches.length <= 1}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white disabled:opacity-75"
                >
                  {accessibleBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {lang === 'lo' ? b.nameLo : b.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຊື່-ນາມສະກຸນ *' : 'Full Name *'}
                </label>
                <input
                  type="text"
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                  placeholder={lang === 'lo' ? 'ຊື່ລູກຄ້າສະມາຊິກ' : 'Customer name'}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເບີໂທລະສັບ *' : 'Phone Number *'}
                </label>
                <input
                  type="text"
                  value={editingMember.phone}
                  onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })}
                  placeholder="020 xxxx xxxx"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ອີເມວ' : 'Email'}
                </label>
                <input
                  type="email"
                  value={editingMember.email || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
                  placeholder="member@email.com"
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ລະດັບສະມາຊິກ' : 'Membership Tier'}
                </label>
                <select
                  value={normalizeMemberTier(editingMember.tier)}
                  onChange={(e) => setEditingMember({ ...editingMember, tier: e.target.value as MemberTier })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white"
                >
                  {TIERS.map((tier) => (
                    <option key={tier} value={tier}>
                      {labelMemberTier(lang, tier)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຄະແນນໃຊ້ໄດ້' : 'Points Balance'}
                </label>
                <FormattedNumberInput
                  value={editingMember.points}
                  onValueChange={(v) => setEditingMember({ ...editingMember, points: Math.max(0, Number(v) || 0) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຈຳນວນຄັ້ງມາ' : 'Visits'}
                </label>
                <FormattedNumberInput
                  value={editingMember.visitCount ?? 0}
                  onValueChange={(v) => setEditingMember({ ...editingMember, visitCount: Math.max(0, Number(v) || 0) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white font-mono-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຍອດໃຊ້ຈ່າຍສະສົມ' : 'Total Spent'}
                </label>
                <FormattedNumberInput
                  value={editingMember.totalSpent}
                  onValueChange={(v) => setEditingMember({ ...editingMember, totalSpent: Math.max(0, Number(v) || 0) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເມນູປະຈຳ' : 'Favorite Item'}
                </label>
                <input
                  type="text"
                  value={editingMember.favoriteItem || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, favoriteItem: e.target.value })}
                  placeholder={lang === 'lo' ? 'ເຊັ່ນ: ອາເມຣິກາໂນ່ເຢັນ' : 'e.g. Iced Latte'}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ໝາຍເຫດ / ຄວາມມັກ' : 'Preferences / Note'}
                </label>
                <input
                  type="text"
                  value={editingMember.note || ''}
                  onChange={(e) => setEditingMember({ ...editingMember, note: e.target.value })}
                  placeholder={lang === 'lo' ? 'ເຊັ່ນ ບໍ່ໃສ່ນ້ຳຕານ...' : 'e.g. Less sweet, oat milk...'}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="h-9 px-4 rounded-xl border border-[#E5DFD3] bg-white text-[#526056] font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ປິດ' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleSaveMember()}
                className="h-9 px-4 rounded-xl btn-primary-grad text-white font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ບັນທຶກສະມາຊິກ' : 'Save Member'}
              </button>
            </div>
          </div>
        )}
      </DraggableModal>

      {/* Adjust Loyalty Points Modal */}
      <DraggableModal
        open={Boolean(pointsTarget)}
        onClose={() => setPointsTarget(null)}
        title={lang === 'lo' ? 'ຈັດການຄະແນນສະມາຊິກ' : 'Adjust Loyalty Points'}
        maxWidthClass="max-w-sm"
      >
        {pointsTarget && (
          <div className="space-y-3 text-xs">
            <div className="surface-mint border border-[#C7E4D0] rounded-xl p-3 flex items-center justify-between">
              <div>
                <div className="font-bold text-[#1A241E]">{pointsTarget.name}</div>
                <div className="text-[#526056] font-mono-num">{pointsTarget.phone}</div>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-[#526056]">{lang === 'lo' ? 'ຄະແນນປັດຈຸບັນ' : 'Current'}</div>
                <div className="text-base font-bold font-mono-num text-[#14532D]">{pointsTarget.points}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPointsMode('add')}
                className={`h-9 rounded-xl border font-semibold cursor-pointer ${
                  pointsMode === 'add' ? 'btn-primary-grad text-white border-[#14532D]' : 'surface-soft border-[#E5DFD3]'
                }`}
              >
                {lang === 'lo' ? '+ ເພີ່ມຄະແນນ' : '+ Add Points'}
              </button>
              <button
                type="button"
                onClick={() => setPointsMode('deduct')}
                className={`h-9 rounded-xl border font-semibold cursor-pointer ${
                  pointsMode === 'deduct' ? 'bg-amber-600 text-white border-amber-700' : 'surface-soft border-[#E5DFD3]'
                }`}
              >
                {lang === 'lo' ? '- ຫັກ / ແລກຄະແນນ' : '- Redeem Points'}
              </button>
            </div>

            <div className="flex gap-1.5">
              {[5, 10, 20, 50].map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setPointsDelta(v)}
                  className={`flex-1 h-8 rounded-lg border font-mono-num font-semibold cursor-pointer ${
                    pointsDelta === v ? 'border-[#14532D] surface-mint text-[#14532D]' : 'border-[#E5DFD3] bg-white'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>

            <div>
              <label className="block font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຈຳນວນຄະແນນ' : 'Points Amount'}
              </label>
              <FormattedNumberInput
                value={pointsDelta}
                onValueChange={(v) => setPointsDelta(Math.max(1, Number(v) || 1))}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white font-mono-num"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເຫດຜົນ' : 'Reason'}
              </label>
              <input
                type="text"
                value={pointsNote}
                onChange={(e) => setPointsNote(e.target.value)}
                placeholder={lang === 'lo' ? 'ເຊັ່ນ ແລກເຄື່ອງດື່ມຟຣີ / ໂບນັດວັນເກີດ' : 'e.g. Free drink reward / Bonus'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-white"
              />
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPointsTarget(null)}
                className="h-9 px-4 rounded-xl border border-[#E5DFD3] bg-white text-[#526056] font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleApplyPoints()}
                className="h-9 px-4 rounded-xl btn-primary-grad text-white font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ຢືນຢັນ' : 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </DraggableModal>
    </div>
  );
}
