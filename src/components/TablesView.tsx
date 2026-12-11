import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  LayoutGrid,
  List,
  Lock,
  Minus,
  Monitor,
  Pencil,
  Phone,
  Plus,
  Send,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  TABLE_ZONE_PRESETS,
  autoTranslateTableName,
  autoTranslateTableZone,
  getCanonicalZoneKey,
  labelReservationStatus,
  labelTableName,
  labelTableZone,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { DiningTable, OrderLineItem, Product, TableReservationStatus, TableStatus } from '../types/cafe';
import {
  formatDateDMY,
  formatDateTime,
  formatElapsedDuration,
  formatMoney,
  formatShortReservationBadge,
  formatTimeHM,
  makeId,
  parseReservationDateTimeMs,
  sortProductsByCategoryAndOrder,
  sortTablesByZoneAndNumber,
  sortZoneList,
} from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';

export function TablesView() {
  const {
    lang,
    can,
    settings,
    effectiveBranchId,
    tables,
    tableReservations,
    kitchenTickets,
    orders,
    customers,
    products,
    categories,
    modifierGroups,
    saveTable,
    deleteTable,
    createStaffTableReservation,
    updateTableReservationStatus,
    prepareReservationOrder,
    fireReservationPreOrderToKitchen,
    updateReservationAlertWindow,
    openTableInPos,
    confirm,
    showToast,
  } = useCafe();
  const canManageTables = can('tables', 'edit') || can('pos', 'create');
  const canEditTables = can('tables', 'edit');
  const canDeleteTables = can('tables', 'delete');
  const [reservationFilter, setReservationFilter] = useState<'active' | 'history'>('active');
  const [viewMode, setViewMode] = useState<'floor' | 'list'>('floor');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [editingTable, setEditingTable] = useState<DiningTable | null>(null);
  const [isNewTable, setIsNewTable] = useState(false);
  const [autoNameEn, setAutoNameEn] = useState(true);
  const [autoZoneEn, setAutoZoneEn] = useState(true);
  const [reservingTable, setReservingTable] = useState<DiningTable | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [resDate, setResDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [resTime, setResTime] = useState('18:30');
  const [resGuests, setResGuests] = useState(2);
  const [resAlertMinutes, setResAlertMinutes] = useState(60);
  const [resNote, setResNote] = useState('');
  const [resPreOrderItems, setResPreOrderItems] = useState<OrderLineItem[]>([]);
  const [resMenuSearch, setResMenuSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const openCreateTableModal = () => {
    const nextNum = branchTables.length + 1;
    setEditingTable({
      id: makeId('tbl'),
      branchId: effectiveBranchId,
      code: `T${nextNum}`,
      name: `Table ${nextNum}`,
      nameLo: `ໂຕະ ${nextNum}`,
      zone: 'Indoor Café',
      zoneLo: 'ໂຊນໃນຮ້ານ (ຫ້ອງແອ)',
      seats: 4,
      status: 'available',
      posX: 40 + (branchTables.length % 4) * 160,
      posY: 40 + Math.floor(branchTables.length / 4) * 130,
    });
    setIsNewTable(true);
    setAutoNameEn(true);
    setAutoZoneEn(true);
  };

  const openEditTableModal = (tbl: DiningTable) => {
    const resolvedNameLo = (tbl.nameLo || autoTranslateTableName(tbl.name, 'lo') || tbl.name).trim();
    const resolvedNameEn = labelTableName('en', tbl.name, tbl.nameLo);
    const resolvedZoneLo = (tbl.zoneLo || autoTranslateTableZone(tbl.zone, 'lo') || tbl.zone).trim();
    const resolvedZoneEn = labelTableZone('en', tbl.zone, tbl.zoneLo);
    setEditingTable({
      ...tbl,
      name: resolvedNameEn,
      nameLo: resolvedNameLo,
      zone: resolvedZoneEn,
      zoneLo: resolvedZoneLo,
    });
    setIsNewTable(false);
    setAutoNameEn(
      !tbl.name ||
        resolvedNameEn === autoTranslateTableName(resolvedNameLo, 'en') ||
        resolvedNameEn === tbl.name,
    );
    setAutoZoneEn(
      !tbl.zone ||
        resolvedZoneEn === autoTranslateTableZone(resolvedZoneLo, 'en'),
    );
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const resMenuCatalog = useMemo(() => {
    const q = resMenuSearch.trim().toLowerCase();
    const matched = products.filter((p) => {
      if (!p.isActive) return false;
      if (p.branchOverrides?.[effectiveBranchId]?.isActive === false) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || p.nameLo.toLowerCase().includes(q);
    });
    return sortProductsByCategoryAndOrder(matched, categories);
  }, [categories, effectiveBranchId, products, resMenuSearch]);

  const adjustStaffPreOrderQty = (prod: Product, delta: number) => {
    setResPreOrderItems((prev) => {
      const idx = prev.findIndex((i) => i.productId === prod.id);
      const branchPrice = prod.branchOverrides?.[effectiveBranchId]?.price ?? prod.price;
      if (idx === -1) {
        if (delta <= 0) return prev;
        const groups = modifierGroups.filter((g) => (prod.modifierGroupIds || []).includes(g.id));
        const defaultMods = groups
          .filter((g) => g.required && g.options[0])
          .map((g) => ({
            groupName: lang === 'lo' ? g.nameLo : g.name,
            optionName: lang === 'lo' ? g.options[0].nameLo : g.options[0].name,
            priceDelta: g.options[0].priceDelta,
          }));
        const modDelta = defaultMods.reduce((s, m) => s + m.priceDelta, 0);
        return [
          ...prev,
          {
            lineId: makeId('resline'),
            productId: prod.id,
            name: prod.name,
            nameLo: prod.nameLo,
            station: prod.station,
            qty: delta,
            unitPrice: branchPrice,
            modifierDelta: modDelta,
            modifiers: defaultMods,
            sentToKitchen: false,
            cogsPerUnit: prod.cost,
          },
        ];
      }
      const nextQty = prev[idx].qty + delta;
      if (nextQty <= 0) return prev.filter((_, i) => i !== idx);
      return prev.map((it, i) => (i === idx ? { ...it, qty: nextQty } : it));
    });
  };

  const branchTables = useMemo(
    () => sortTablesByZoneAndNumber(tables.filter((t) => t.branchId === effectiveBranchId)),
    [effectiveBranchId, tables],
  );

  const zoneOptions = useMemo(() => {
    const byKey = new Map<string, { key: string; zone: string; zoneLo?: string }>();
    for (const t of branchTables) {
      const k = getCanonicalZoneKey(t.zone, t.zoneLo);
      if (!byKey.has(k)) {
        byKey.set(k, { key: k, zone: t.zone, zoneLo: t.zoneLo });
      }
    }
    const orderedReps = sortZoneList(
      Array.from(byKey.values()).map((v) => v.zone),
      branchTables,
    );
    const seen = new Set<string>();
    const list: { key: string; zone: string; zoneLo?: string }[] = [];
    for (const z of orderedReps) {
      const t = branchTables.find((bt) => bt.zone === z);
      const k = getCanonicalZoneKey(z, t?.zoneLo);
      if (seen.has(k)) continue;
      seen.add(k);
      const entry = byKey.get(k);
      if (entry) list.push(entry);
    }
    for (const entry of byKey.values()) {
      if (!seen.has(entry.key)) {
        seen.add(entry.key);
        list.push(entry);
      }
    }
    return list;
  }, [branchTables]);

  const filtered = useMemo(
    () =>
      branchTables.filter(
        (t) => zoneFilter === 'all' || getCanonicalZoneKey(t.zone, t.zoneLo) === zoneFilter,
      ),
    [branchTables, zoneFilter],
  );

  const groupedByZone = useMemo(() => {
    const map = new Map<string, { label: string; tables: DiningTable[] }>();
    for (const tbl of filtered) {
      const k = getCanonicalZoneKey(tbl.zone, tbl.zoneLo);
      const existing = map.get(k);
      if (existing) {
        existing.tables.push(tbl);
      } else {
        map.set(k, {
          label: labelTableZone(lang, tbl.zone, tbl.zoneLo),
          tables: [tbl],
        });
      }
    }
    return Array.from(map.entries());
  }, [filtered, lang]);

  const branchReservations = useMemo(() => {
    return tableReservations
      .filter((r) => r.branchId === effectiveBranchId)
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [effectiveBranchId, tableReservations]);

  const activeReservations = useMemo(
    () => branchReservations.filter((r) => r.status === 'pending'),
    [branchReservations],
  );

  const visibleReservations = useMemo(() => {
    if (reservationFilter === 'active') return activeReservations;
    return branchReservations.filter((r) => r.status !== 'pending');
  }, [activeReservations, branchReservations, reservationFilter]);

  const isReturningCustomer = (
    ord?: { id?: string; customerId?: string; customerName?: string; customerPhone?: string },
    res?: { guestName?: string; guestPhone?: string },
  ): boolean => {
    const cid = (ord?.customerId || '').trim();
    const rawPhone = (ord?.customerPhone || res?.guestPhone || '').replace(/\s+/g, '').trim();
    const rawName = (ord?.customerName || res?.guestName || '').trim().toLowerCase();
    if (!cid && !rawPhone && !rawName) return false;

    if (
      customers.some(
        (c) =>
          (cid && c.id === cid) ||
          (rawPhone.length >= 4 && c.phone.replace(/\s+/g, '').trim() === rawPhone) ||
          (rawName.length >= 2 && c.name.trim().toLowerCase() === rawName),
      )
    ) {
      return true;
    }

    return orders.some(
      (past) =>
        past.status === 'completed' &&
        past.id !== ord?.id &&
        ((cid && past.customerId === cid) ||
          (rawPhone.length >= 4 && (past.customerPhone || '').replace(/\s+/g, '').trim() === rawPhone) ||
          (rawName.length >= 2 && (past.customerName || '').trim().toLowerCase() === rawName)),
    );
  };

  const reservationBadgeCls = (status: TableReservationStatus) => {
    switch (status) {
      case 'pending':
        return 'bg-amber-100 text-amber-800 border-amber-300';
      case 'confirmed':
        return 'bg-indigo-100 text-indigo-900 border-indigo-300';
      case 'seated':
        return 'bg-emerald-100 text-[#15803D] border-emerald-300';
      case 'completed':
        return 'bg-slate-100 text-slate-700 border-slate-300';
      case 'cancelled':
        return 'bg-red-100 text-red-700 border-red-300';
    }
  };

  const statusMeta = (status: TableStatus) => {
    switch (status) {
      case 'available':
        return {
          cls: 'border-[#15803D]/30 bg-emerald-50/70 text-[#15803D]',
          badgeCls: 'bg-emerald-100 text-[#15803D]',
          label: lang === 'lo' ? 'ຫວ່າງ' : 'Available',
        };
      case 'occupied':
        return {
          cls: 'border-amber-400 bg-amber-100/80 text-amber-950',
          badgeCls: 'bg-amber-600 text-white',
          label: lang === 'lo' ? 'ມີແຂກ' : 'Occupied',
        };
      case 'reserved':
        return {
          cls: 'border-indigo-400 bg-indigo-50/90 text-indigo-950',
          badgeCls: 'bg-indigo-950 text-white',
          label: lang === 'lo' ? 'ຈອງແລ້ວ' : 'Reserved',
        };
      case 'billing':
        return {
          cls: 'border-red-300 bg-red-50 text-red-700',
          badgeCls: 'bg-red-600 text-white',
          label: lang === 'lo' ? 'ລໍຖ້າເກັບເງິນ' : 'Billing',
        };
      case 'cleaning':
        return {
          cls: 'border-sky-300 bg-sky-50 text-sky-950',
          badgeCls: 'bg-sky-600 text-white',
          label: lang === 'lo' ? 'ກຳລັງອະນາໄມ' : 'Cleaning',
        };
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="surface-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setZoneFilter('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
              zoneFilter === 'all' ? 'btn-primary-grad text-white shadow-sm' : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
            }`}
          >
            {lang === 'lo' ? 'ທຸກໂຊນ' : 'All Zones'}
          </button>
          {zoneOptions.map((z) => (
            <button
              key={z.key}
              type="button"
              onClick={() => setZoneFilter(z.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                zoneFilter === z.key ? 'btn-primary-grad text-white shadow-sm' : 'bg-[#FAF7F2] text-[#526056] hover:text-[#1A241E]'
              }`}
            >
              {labelTableZone(lang, z.zone, z.zoneLo)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <a
            href={`/?display=tables&branch=${encodeURIComponent(effectiveBranchId)}`}
            target="_blank"
            rel="noopener noreferrer"
            title={lang === 'lo' ? 'ເປີດໜ້າຈໍໂຊໂຕະຫວ່າງໃນຮ້ານສຳລັບທີວີ/ແທັບເລັດ' : 'Open In-Store Live Table Availability TV Display'}
            className="h-9 px-3 rounded-xl border border-[#C7DFCE] bg-[#F4F9F5] text-[#14532D] text-xs font-semibold hover:bg-[#EAF7EE] inline-flex items-center gap-1.5"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{lang === 'lo' ? 'ຈໍໂຊໂຕະ (TV)' : 'Table TV Board'}</span>
          </a>

          <div className="flex items-center bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-1">
            <button
              type="button"
              onClick={() => setViewMode('floor')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                viewMode === 'floor' ? 'bg-white text-[#14532D] shadow-xs' : 'text-[#526056]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ແຜນຜັງ' : 'Floor Plan'}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                viewMode === 'list' ? 'bg-white text-[#14532D] shadow-xs' : 'text-[#526056]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ລາຍຊື່' : 'List'}</span>
            </button>
          </div>

          {canEditTables && (
            <button
              type="button"
              onClick={openCreateTableModal}
              className="h-9 px-3 rounded-xl btn-primary-grad text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{lang === 'lo' ? 'ເພີ່ມໂຕະ' : 'Add Table'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Online Table Reservations (Advance Bookings) */}
      {(branchReservations.length > 0 || activeReservations.length > 0) && (
        <div className="surface-card rounded-2xl p-4 xl:p-5 space-y-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-900 flex items-center justify-center shrink-0">
                <Bell className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-[#1A241E] truncate">
                    {lang === 'lo' ? 'ຄຳຂໍຈອງໂຕະອອນລາຍ (ຈອງລ່ວງໜ້າ)' : 'Online Table Reservations'}
                  </h2>
                  {activeReservations.filter((r) => r.status === 'pending').length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-600 text-white text-[10px] xl:text-[11px] font-bold font-mono-num whitespace-nowrap shrink-0">
                      {activeReservations.filter((r) => r.status === 'pending').length}{' '}
                      {lang === 'lo' ? 'ລໍຖ້າຢືນຢັນ' : 'Pending'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] xl:text-xs text-[#526056] truncate">
                  {lang === 'lo'
                    ? 'ສະແດງວັນທີ, ເວລາ, ຊື່, ເບີໂທ ແລະ ຈຳນວນຄົນທີ່ລູກຄ້າຈອງລ່ວງໜ້າຜ່ານໜ້າເວັບ'
                    : 'Customer advance table bookings with dining date, time, name, phone, and guest count.'}
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1.5 bg-[#FAF7F2] border border-[#E5DFD3] rounded-xl p-1">
              <button
                type="button"
                onClick={() => setReservationFilter('active')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] xl:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  reservationFilter === 'active' ? 'btn-primary-grad text-white shadow-xs' : 'text-[#526056]'
                }`}
              >
                <span>{lang === 'lo' ? 'ລໍຖ້າຢືນຢັນ' : 'Pending'}</span>
                {activeReservations.length > 0 && (
                  <span
                    className={`min-w-[22px] h-[20px] px-1.5 rounded-full inline-flex items-center justify-center tabular-nums text-[11px] font-bold leading-none shrink-0 ${
                      reservationFilter === 'active' ? 'bg-white/20 text-white' : 'bg-amber-600 text-white'
                    }`}
                  >
                    {activeReservations.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setReservationFilter('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] xl:text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  reservationFilter === 'history' ? 'btn-primary-grad text-white shadow-xs' : 'text-[#526056]'
                }`}
              >
                <span>{lang === 'lo' ? 'ປະຫວັດ / ຈັດການແລ້ວ' : 'Managed / History'}</span>
                {branchReservations.length - activeReservations.length > 0 && (
                  <span
                    className={`min-w-[22px] h-[20px] px-1.5 rounded-full inline-flex items-center justify-center tabular-nums text-[11px] font-bold leading-none shrink-0 ${
                      reservationFilter === 'history' ? 'bg-white/20 text-white' : 'bg-[#526056] text-white'
                    }`}
                  >
                    {branchReservations.length - activeReservations.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {visibleReservations.length === 0 ? (
            <div className="text-xs text-[#526056] bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-4 text-center">
              {lang === 'lo' ? 'ບໍ່ມີລາຍການຈອງໂຕະໃນໝວດນີ້' : 'No table reservations in this tab.'}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {visibleReservations.map((res) => {
                const scheduledMs = parseReservationDateTimeMs(res.date, res.time);
                const isBeforeScheduledTime = Boolean(scheduledMs && nowMs < scheduledMs);
                const minsUntilArrival = scheduledMs && scheduledMs > 0 ? Math.round((scheduledMs - nowMs) / 60000) : null;
                const leadMinutes = Math.max(5, Math.min(1440, Number(res.alertMinutesBefore ?? 60)));
                const hasPreOrder = (res.preOrderItems?.length || 0) > 0;
                const hasKdsTicket = Boolean(
                  res.linkedOrderId && kitchenTickets.some((t) => t.orderId === res.linkedOrderId && t.status !== 'cancelled'),
                );
                const isOneHourPrepAlert =
                  hasPreOrder &&
                  (res.status === 'pending' || res.status === 'confirmed') &&
                  !hasKdsTicket &&
                  minsUntilArrival !== null &&
                  minsUntilArrival <= leadMinutes;

                return (
                  <div
                    key={res.id}
                    className={`border rounded-xl p-3 xl:p-4 space-y-2.5 xl:space-y-3 min-w-0 overflow-hidden ${
                      isOneHourPrepAlert
                        ? 'border-amber-500 bg-amber-50/70 ring-1 ring-amber-300'
                        : res.status === 'pending'
                          ? 'border-amber-300 bg-amber-50/40'
                          : 'border-[#E5DFD3] bg-[#FAF7F2]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-mono-num text-xs font-bold text-[#14532D] truncate">{res.reservationNumber}</span>
                          <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] xl:text-[11px] font-bold text-[#1A241E] truncate max-w-[160px]">
                            {res.tableCode} · {labelTableName(lang, res.tableName, res.tableNameLo)}
                          </span>
                          <span className="text-[10px] xl:text-[11px] text-[#526056] truncate">{labelTableZone(lang, res.zone, res.zoneLo)}</span>
                        </div>
                        <div className="mt-1.5 text-xs xl:text-sm font-bold text-[#1A241E] flex flex-wrap items-center gap-2 min-w-0">
                          <span className="truncate">👤 {res.guestName}</span>
                          <span className="inline-flex items-center gap-1 text-[11px] xl:text-xs font-semibold text-[#526056] font-mono-num shrink-0">
                            <Phone className="w-3 h-3" />
                            {res.guestPhone}
                          </span>
                        </div>
                        <div className="text-[10px] xl:text-[11px] text-[#526056] font-mono-num mt-0.5 truncate">
                          🕒 {lang === 'lo' ? 'ສົ່ງຄຳຂໍຈອງ:' : 'Requested:'} {formatDateTime(res.createdAtMs, lang)}
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] xl:text-[11px] font-bold shrink-0 whitespace-nowrap ${reservationBadgeCls(res.status)}`}
                      >
                        {labelReservationStatus(lang, res.status)}
                      </span>
                    </div>

                    {isOneHourPrepAlert && (
                      <button
                        type="button"
                        onClick={async () => {
                          await prepareReservationOrder(res);
                          openTableInPos(res.tableId);
                        }}
                        className="w-full text-left bg-amber-500 hover:bg-amber-600 text-white rounded-lg px-3 py-1.5 text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          {lang === 'lo'
                            ? `🔔 ໃກ້ຮອດເວລາຈອງ (${minsUntilArrival && minsUntilArrival > 0 ? `ອີກ ${minsUntilArrival} ນາທີ` : 'ຮອດເວລາແລ້ວ'}) — ກົດເພື່ອກຽມບິນລ່ວງໜ້າ!`
                            : `🔔 Reservation Arrival Soon (${minsUntilArrival && minsUntilArrival > 0 ? `in ${minsUntilArrival}m` : 'Now'}) — Click to Prepare Bill!`}
                        </span>
                      </button>
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#312E81] bg-white border border-[#E5DFD3] rounded-lg px-3 py-2 font-mono-num">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-[#14532D]" />
                        {lang === 'lo' ? 'ຈະເຂົ້າມາກິນ:' : 'Dining:'} {formatDateDMY(res.date)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#14532D]" />
                        {res.time}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-[#14532D]" />
                        {res.guests} {lang === 'lo' ? 'ຄົນ' : 'guests'}
                      </span>
                    </div>

                    {hasPreOrder && res.preOrderItems && (
                      <div className="bg-white border border-emerald-200 rounded-lg p-2.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between font-bold text-[#14532D]">
                          <span>
                            {lang === 'lo'
                              ? `🍽️ ເມນູສັ່ງລ່ວງໜ້າ (${res.preOrderItems.length} ລາຍການ)`
                              : `🍽️ Pre-ordered Food (${res.preOrderItems.length})`}
                          </span>
                          <span className="font-mono-num">
                            {formatMoney(res.preOrderTotal || 0, res.preOrderCurrency || settings.baseCurrency)}
                          </span>
                        </div>
                        {res.preOrderItems.map((it) => (
                          <div key={it.lineId} className="flex justify-between text-[11px] text-[#1A241E]">
                            <span>
                              <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                            </span>
                            <span className="font-mono-num text-[#526056]">
                              {formatMoney(
                                it.qty * (it.unitPrice + it.modifierDelta),
                                res.preOrderCurrency || settings.baseCurrency,
                              )}
                            </span>
                          </div>
                        ))}
                        {(res.status === 'pending' || res.status === 'confirmed') && (
                          <div className="pt-2 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5 text-[#526056]">
                              <span>{lang === 'lo' ? 'ແຈ້ງຄົວກ່ອນ:' : 'Alert window:'}</span>
                              {canManageTables ? (
                                <select
                                  value={leadMinutes}
                                  onChange={(e) =>
                                    void updateReservationAlertWindow(res, Number(e.target.value) || 60)
                                  }
                                  className="h-7 px-1.5 rounded border border-[#E5DFD3] bg-[#FAF7F2] text-[11px] font-mono-num font-bold text-[#1A241E]"
                                >
                                  {[30, 60, 90, 120].map((m) => (
                                    <option key={m} value={m}>
                                      {m} {lang === 'lo' ? 'ນທ' : 'm'}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <strong className="font-mono-num">
                                  {leadMinutes} {lang === 'lo' ? 'ນທ' : 'm'}
                                </strong>
                              )}
                            </div>

                            {hasKdsTicket ? (
                              <span className="font-semibold text-[#15803D]">
                                {lang === 'lo' ? '✓ ສົ່ງເຂົ້າຄົວ/ບາແລ້ວ' : '✓ Sent to KDS'}
                              </span>
                            ) : (
                              <div className="flex items-center gap-2">
                                {!isOneHourPrepAlert && (
                                  <span className="text-indigo-800 font-medium">
                                    {lang === 'lo'
                                      ? '⏳ ລໍຖ້າເຖິງເວລາຈຶ່ງແຈ້ງຄົວ'
                                      : '⏳ Waiting for alert window'}
                                  </span>
                                )}
                                {canManageTables && (
                                  <button
                                    type="button"
                                    onClick={() => void fireReservationPreOrderToKitchen(res)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#14532D] text-white font-bold hover:bg-[#166534] cursor-pointer"
                                  >
                                    <Send className="w-3 h-3" />
                                    <span>{lang === 'lo' ? 'ສົ່ງເຂົ້າຄົວດຽວນີ້' : 'Send to KDS Now'}</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {res.note && (
                      <div className="text-xs text-[#526056] bg-white/80 border border-[#E5DFD3] rounded-lg px-3 py-1.5">
                        {lang === 'lo' ? 'ໝາຍເຫດ:' : 'Note:'} {res.note}
                      </div>
                    )}

                    {canManageTables && res.status !== 'completed' && res.status !== 'cancelled' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E5DFD3]">
                        {res.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => void updateTableReservationStatus(res, 'confirmed')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lang === 'lo' ? 'ຢືນຢັນຈອງ & ລັອກໂຕະ' : 'Confirm & Lock Table'}
                          </button>
                        )}
                        {(res.status === 'pending' || res.status === 'confirmed') && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await prepareReservationOrder(res);
                                openTableInPos(res.tableId);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-300 bg-indigo-50 text-indigo-950 text-xs font-semibold hover:bg-indigo-100 cursor-pointer"
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                              {lang === 'lo' ? 'ກຽມບິນສັ່ງອາຫານລ່ວງໜ້າ' : 'Prepare Pre-Order'}
                            </button>
                            <button
                              type="button"
                              disabled={isBeforeScheduledTime}
                              title={
                                isBeforeScheduledTime
                                  ? lang === 'lo'
                                    ? `ລໍຖ້າເວລາຈອງ ${formatDateDMY(res.date)} ${res.time}`
                                    : `Locked until ${formatDateDMY(res.date)} ${res.time}`
                                  : undefined
                              }
                              onClick={async () => {
                                if (isBeforeScheduledTime) return;
                                await updateTableReservationStatus(res, 'seated');
                                openTableInPos(res.tableId);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-semibold hover:bg-emerald-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                            >
                              {isBeforeScheduledTime && <Lock className="w-3 h-3" />}
                              <span>{lang === 'lo' ? 'ເຂົ້ານັ່ງ · ເປີດ POS' : 'Seat & Open POS'}</span>
                            </button>
                          </>
                        )}
                        {(res.status === 'confirmed' || res.status === 'seated') && (
                          <button
                            type="button"
                            disabled={res.status === 'confirmed' && isBeforeScheduledTime}
                            title={
                              res.status === 'confirmed' && isBeforeScheduledTime
                                ? lang === 'lo'
                                  ? `ລໍຖ້າເວລາຈອງ ${formatDateDMY(res.date)} ${res.time}`
                                  : `Locked until ${formatDateDMY(res.date)} ${res.time}`
                                : undefined
                            }
                            onClick={() => void updateTableReservationStatus(res, 'completed')}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5DFD3] bg-white text-[#1A241E] text-xs font-semibold hover:bg-[#FAF7F2] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {res.status === 'confirmed' && isBeforeScheduledTime && <Lock className="w-3 h-3" />}
                            <span>{lang === 'lo' ? 'ສຳເລັດ / ປ່ອຍໂຕະ' : 'Complete / Release'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void updateTableReservationStatus(res, 'cancelled')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer ml-auto"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Floor Plan View */}
      {viewMode === 'floor' ? (
        <div className="surface-card rounded-2xl p-6 space-y-6">
          {groupedByZone.map(([zoneKey, group]) => (
            <div key={zoneKey} className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5DFD3] pb-2">
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#526056]">
                  {group.label} ({group.tables.length})
                </h3>
              </div>
              <div className="grid grid-cols-4 gap-2.5 xl:gap-4 pt-1">
                {group.tables.map((tbl) => {
                  const meta = statusMeta(tbl.status);
                  const tblOrder = orders.find(
                    (o) =>
                      o.branchId === effectiveBranchId &&
                      o.status !== 'completed' &&
                      o.status !== 'cancelled' &&
                      (o.id === tbl.currentOrderId || o.tableId === tbl.id),
                  );
                  const receivedGiftFrom = orders
                    .filter(
                      (o) =>
                        o.branchId === effectiveBranchId &&
                        o.status !== 'completed' &&
                        o.status !== 'cancelled' &&
                        o.items.some((it) => !it.voided && it.giftedToTableIds?.includes(tbl.id)),
                    )
                    .map((o) => (o.tableName ? labelTableName(lang, o.tableName) : o.orderNumber));
                  const fallbackRes = branchReservations.find(
                    (r) =>
                      (tbl.reservation?.reservationId && r.id === tbl.reservation.reservationId) ||
                      (r.tableId === tbl.id && (r.status === 'confirmed' || r.status === 'pending')),
                  );
                  const activeTableRes =
                    tbl.reservation ||
                    (fallbackRes
                      ? {
                          reservationId: fallbackRes.id,
                          guestName: fallbackRes.guestName,
                          guestPhone: fallbackRes.guestPhone,
                          date: fallbackRes.date,
                          time: fallbackRes.time,
                          guests: fallbackRes.guests,
                          note: fallbackRes.note,
                          bookedAtMs: fallbackRes.createdAtMs,
                          alertMinutesBefore: fallbackRes.alertMinutesBefore,
                          preOrderItems: fallbackRes.preOrderItems,
                        }
                      : undefined);
                  const isReservedWithInfo = Boolean(
                    (tbl.status === 'reserved' && activeTableRes) || (fallbackRes && fallbackRes.status === 'confirmed'),
                  );
                  const resScheduledMs = parseReservationDateTimeMs(activeTableRes?.date, activeTableRes?.time);
                  const isBeforeScheduledTime = Boolean(resScheduledMs && nowMs < resScheduledMs);
                  const resMinsUntil =
                    resScheduledMs && resScheduledMs > 0 ? Math.round((resScheduledMs - nowMs) / 60000) : null;
                  const resLeadMins = Math.max(
                    5,
                    Math.min(1440, Number(activeTableRes?.alertMinutesBefore ?? fallbackRes?.alertMinutesBefore ?? 60)),
                  );
                  const resPreItems = activeTableRes?.preOrderItems || fallbackRes?.preOrderItems || [];
                  const resLinkedOrderId = fallbackRes?.linkedOrderId || tbl.currentOrderId;
                  const resHasKds = Boolean(
                    resLinkedOrderId && kitchenTickets.some((t) => t.orderId === resLinkedOrderId && t.status !== 'cancelled'),
                  );
                  const isResPrepAlert =
                    isReservedWithInfo &&
                    resPreItems.length > 0 &&
                    !resHasKds &&
                    resMinsUntil !== null &&
                    resMinsUntil <= resLeadMins;
                  const isSeatedNow = tbl.status === 'occupied' || tbl.status === 'billing';
                  const shortResBadge = formatShortReservationBadge(activeTableRes);
                  const actualGuestsCount = tbl.actualGuests || tblOrder?.guestCount || (isSeatedNow ? 1 : 0);
                  const enteredAtMs = tbl.occupiedAtMs || (isSeatedNow ? tblOrder?.createdAtMs : 0) || 0;
                  const guestCountDisplay = isReservedWithInfo && activeTableRes?.guests
                    ? activeTableRes.guests
                    : isSeatedNow
                      ? actualGuestsCount
                      : tbl.seats;

                  return (
                    <div
                      key={tbl.id}
                      className={`border rounded-xl p-2.5 xl:p-4 flex flex-col justify-between gap-2 xl:gap-3 transition-colors min-w-0 overflow-hidden ${meta.cls}`}
                    >
                      {/* Inline Bell notification banner for reserved tables */}
                      {isReservedWithInfo && (
                        <div className="flex items-center justify-end min-w-0">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-950 text-white text-[9.5px] xl:text-[11px] font-bold font-mono-num max-w-full truncate">
                            <Bell className="w-2.5 h-2.5 xl:w-3 xl:h-3 text-amber-300 shrink-0" />
                            <span className="truncate">
                              {shortResBadge
                                ? `${lang === 'lo' ? 'ຈອງ' : 'Res'} ${shortResBadge}`
                                : fallbackRes?.reservationNumber
                                  ? `${lang === 'lo' ? 'ຈອງ' : 'Res'} · ${fallbackRes.reservationNumber}`
                                  : lang === 'lo'
                                    ? 'ຈອງໂຕະລ່ວງໜ້າ'
                                    : 'Reserved'}
                            </span>
                          </span>
                        </div>
                      )}

                      <div className="flex items-start justify-between gap-1.5 min-w-0">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs xl:text-base font-bold text-[#1A241E] truncate">
                            {labelTableName(lang, tbl.name, tbl.nameLo)}
                          </div>
                          <div className="text-[10px] xl:text-xs text-[#526056] flex items-center flex-wrap gap-1 mt-0.5">
                            <span className="font-mono-num font-semibold">{tbl.code}</span>
                            <span className="hidden xl:inline">·</span>
                            <span className="hidden xl:inline truncate">{labelTableZone(lang, tbl.zone, tbl.zoneLo)}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-[#1A241E] whitespace-nowrap">
                              <Users className="w-2.5 h-2.5 xl:w-3 xl:h-3" />
                              <span className="font-mono-num">
                                {isSeatedNow
                                  ? `${guestCountDisplay}/${tbl.seats}`
                                  : lang === 'lo'
                                    ? `${tbl.seats} ຄົນ`
                                    : `${tbl.seats} seats`}
                              </span>
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className={`px-1.5 xl:px-2 py-0.5 rounded-md text-[9.5px] xl:text-[11px] font-bold shrink-0 whitespace-nowrap ${meta.badgeCls}`}>
                            {meta.label}
                          </span>
                          {canEditTables && (
                            <button
                              type="button"
                              onClick={() => openEditTableModal(tbl)}
                              title={lang === 'lo' ? 'ແກ້ໄຂໂຕະ' : 'Edit Table'}
                              className="w-6 h-6 rounded-md bg-white/90 border border-[#E5DFD3] text-[#526056] hover:text-[#14532D] hover:border-[#14532D] flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      {(isSeatedNow || tblOrder) && (
                        <div className="bg-white/90 border border-amber-300 rounded-lg px-2.5 py-2 text-[11px] space-y-1.5">
                          {isSeatedNow && enteredAtMs > 0 && (
                            <div className="flex items-center justify-between gap-2 font-mono-num text-[#1A241E]">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Clock className="w-3 h-3 text-amber-700" />
                                {lang === 'lo' ? 'ເຂົ້າໂຕະ:' : 'Entered:'} {formatTimeHM(enteredAtMs)}
                              </span>
                              <span className="text-amber-800 font-bold">
                                {formatElapsedDuration(enteredAtMs, nowMs, lang)}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#526056]">
                              {lang === 'lo' ? 'ປະເພດແຂກ:' : 'Guest Type:'}
                            </span>
                            {isReturningCustomer(tblOrder, activeTableRes) ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-[#14532D] font-bold text-[10px]">
                                ★ {lang === 'lo' ? 'ລູກຄ້າເກົ່າ' : 'Returning Guest'}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-bold text-[10px]">
                                {lang === 'lo' ? 'ລູກຄ້າໃໝ່' : 'New Guest'}
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {tblOrder?.paidByTableName && (
                        <div className="text-[11px] font-bold bg-emerald-100/90 text-[#14532D] border border-emerald-300 rounded-lg px-2.5 py-1">
                          {lang === 'lo'
                            ? `🎁 ກິນຟຣີ · ມີຜູ້ຈ່າຍ (${labelTableName(lang, tblOrder.paidByTableName)})`
                            : `🎁 Free Meal · Paid by ${labelTableName(lang, tblOrder.paidByTableName)}`}
                        </div>
                      )}

                      {receivedGiftFrom.length > 0 && (
                        <div className="text-[11px] font-semibold bg-amber-100/90 text-amber-900 border border-amber-300 rounded-lg px-2.5 py-1">
                          {lang === 'lo'
                            ? `🎁 ໄດ້ຮັບມອບເຄື່ອງດື່ມຈາກ: ${receivedGiftFrom.join(', ')}`
                            : `🎁 Gifted items from: ${receivedGiftFrom.join(', ')}`}
                        </div>
                      )}

                      {!isReservedWithInfo && (tblOrder?.customerName || tblOrder?.customerPhone) && (
                        <div className="text-[11px] font-semibold bg-white/85 rounded-lg px-2.5 py-1.5 text-[#1A241E]">
                          👤 {tblOrder.customerName || (lang === 'lo' ? 'ລູກຄ້າໂຕະ' : 'Guest')}
                          {tblOrder.customerPhone ? ` · 📞 ${tblOrder.customerPhone}` : ''}
                        </div>
                      )}

                      {isReservedWithInfo && activeTableRes && (
                        <div className="text-[10px] sm:text-[11px] bg-white/95 border border-indigo-200 rounded-lg px-2 sm:px-2.5 py-1.5 sm:py-2 text-[#1A241E] space-y-1 sm:space-y-1.5">
                          <div className="font-bold flex items-center justify-between gap-1 flex-wrap">
                            <span className="truncate">
                              👤 {activeTableRes.guestName}
                              {activeTableRes.guestPhone ? ` · 📞 ${activeTableRes.guestPhone}` : ''}
                            </span>
                          </div>
                          {(activeTableRes.bookedAtMs || fallbackRes?.createdAtMs) && (
                            <div className="text-[9px] sm:text-[10px] text-[#526056] font-mono-num">
                              🕒 {lang === 'lo' ? 'ສົ່ງຄຳຂໍ:' : 'Requested:'}{' '}
                              {formatDateTime(activeTableRes.bookedAtMs || fallbackRes!.createdAtMs, lang)}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[#312E81] font-semibold font-mono-num">
                            {activeTableRes.date && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                {lang === 'lo' ? 'ວັນທີເຂົ້າ:' : 'Arrival:'} {formatDateDMY(activeTableRes.date)}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                              {activeTableRes.time}
                            </span>
                            {activeTableRes.guests !== undefined && (
                              <span className="inline-flex items-center gap-1">
                                <Users className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                                {activeTableRes.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
                              </span>
                            )}
                          </div>
                          {isResPrepAlert && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (fallbackRes) await prepareReservationOrder(fallbackRes);
                                openTableInPos(tbl.id);
                              }}
                              className="w-full text-left bg-amber-500 hover:bg-amber-600 text-white rounded px-2 py-1 text-[9px] sm:text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>
                                {lang === 'lo'
                                  ? `🔔 ໃກ້ເວລາ (${resMinsUntil && resMinsUntil > 0 ? `ອີກ ${resMinsUntil} ນທ` : 'ຮອດແລ້ວ'}) · ກົດກຽມບິນລ່ວງໜ້າ!`
                                  : `Arrival soon · Click to Prepare Bill`}
                              </span>
                            </button>
                          )}
                          {resPreItems.length > 0 && (
                            <div className="bg-emerald-50/80 border border-emerald-200 rounded p-1.5 sm:p-2 space-y-1">
                              <div className="flex items-center justify-between text-[9px] sm:text-[10px] font-bold text-[#14532D]">
                                <span>
                                  🍽️ {lang === 'lo' ? `ສັ່ງລ່ວງໜ້າ (${resPreItems.length})` : `Pre-order (${resPreItems.length})`}
                                </span>
                                <span className="font-mono-num">
                                  {formatMoney(
                                    fallbackRes?.preOrderTotal ||
                                      resPreItems.reduce((s, it) => s + it.qty * (it.unitPrice + it.modifierDelta), 0),
                                    fallbackRes?.preOrderCurrency || settings.baseCurrency,
                                  )}
                                </span>
                              </div>
                              <div className="space-y-0.5 max-h-20 overflow-y-auto">
                                {resPreItems.map((it) => (
                                  <div key={it.lineId} className="flex justify-between text-[9px] sm:text-[10px] text-[#1A241E]">
                                    <span className="truncate">
                                      <strong className="font-mono-num">{it.qty}x</strong>{' '}
                                      {lang === 'lo' ? it.nameLo : it.name}
                                    </span>
                                  </div>
                                ))}
                              </div>
                              <div className="pt-1 border-t border-emerald-200/70 flex items-center justify-between gap-1 text-[9px] sm:text-[10px]">
                                <span className="text-[#526056]">
                                  {lang === 'lo' ? `ແຈ້ງກ່ອນ ${resLeadMins} ນທ` : `Alert ${resLeadMins}m`}
                                </span>
                                {resHasKds ? (
                                  <span className="font-bold text-[#15803D]">
                                    {lang === 'lo' ? '✓ ສົ່ງຄົວແລ້ວ' : '✓ Sent to KDS'}
                                  </span>
                                ) : (
                                  fallbackRes &&
                                  canManageTables && (
                                    <button
                                      type="button"
                                      onClick={() => void fireReservationPreOrderToKitchen(fallbackRes)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14532D] text-white font-bold cursor-pointer"
                                    >
                                      <Send className="w-2.5 h-2.5" />
                                      <span>{lang === 'lo' ? 'ສົ່ງຄົວດຽວນີ້' : 'Send KDS'}</span>
                                    </button>
                                  )
                                )}
                              </div>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              if (fallbackRes) await prepareReservationOrder(fallbackRes);
                              openTableInPos(tbl.id);
                            }}
                            className={`w-full text-left text-[9px] sm:text-[10px] font-semibold rounded px-2 py-1 flex items-center gap-1 cursor-pointer transition-colors border ${
                              isBeforeScheduledTime
                                ? 'text-amber-900 bg-amber-50 hover:bg-amber-100 border-amber-300'
                                : 'text-indigo-900 bg-indigo-50 hover:bg-indigo-100 border-indigo-200'
                            }`}
                          >
                            {isBeforeScheduledTime ? (
                              <Lock className="w-3 h-3 shrink-0 text-amber-700" />
                            ) : (
                              <ClipboardList className="w-3 h-3 shrink-0 text-indigo-700" />
                            )}
                            <span>
                              {isBeforeScheduledTime
                                ? lang === 'lo'
                                  ? `ລໍຖ້າເວລາ ${activeTableRes.date ? formatDateDMY(activeTableRes.date) : ''} ${activeTableRes.time} · ກົດເພື່ອກຽມບິນລ່ວງໜ້າ`
                                  : `Locked until ${activeTableRes.date ? formatDateDMY(activeTableRes.date) : ''} ${activeTableRes.time} · Click to prepare bill`
                                : lang === 'lo'
                                  ? `🔔 ຮອດເວລາຈອງ ${activeTableRes.time} · ກົດເພື່ອກຽມບິນສັ່ງອາຫານ`
                                  : `Arrival time ${activeTableRes.time} · Click to prepare bill`}
                            </span>
                          </button>
                          {activeTableRes.note && (
                            <div className="text-[9px] sm:text-[10px] text-[#526056] truncate">* {activeTableRes.note}</div>
                          )}
                        </div>
                      )}

                      {tbl.status === 'reserved' ? (
                        <div className="space-y-1.5 pt-2 border-t border-black/10">
                          <div className="grid grid-cols-2 gap-1 sm:gap-1.5">
                            <button
                              type="button"
                              disabled={isBeforeScheduledTime}
                              title={
                                isBeforeScheduledTime
                                  ? lang === 'lo'
                                    ? `ລໍຖ້າເວລາຈອງ ${activeTableRes?.date ? formatDateDMY(activeTableRes.date) : ''} ${activeTableRes?.time || ''}`
                                    : `Locked until scheduled time`
                                  : undefined
                              }
                              onClick={async () => {
                                if (isBeforeScheduledTime) return;
                                if (fallbackRes) {
                                  await updateTableReservationStatus(fallbackRes, 'seated');
                                } else {
                                  await saveTable({
                                    ...tbl,
                                    status: 'occupied',
                                    actualGuests: activeTableRes?.guests || tbl.seats,
                                    occupiedAtMs: tbl.occupiedAtMs || Date.now(),
                                  });
                                }
                                openTableInPos(tbl.id);
                              }}
                              className="py-1.5 px-2 rounded-lg bg-[#14532D] text-white text-[11px] font-semibold hover:bg-[#166534] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {isBeforeScheduledTime && <Lock className="w-3 h-3 shrink-0" />}
                              <span>{lang === 'lo' ? 'ເຂົ້ານັ່ງ · ເປີດ POS' : 'Seat & POS'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBeforeScheduledTime}
                              title={
                                isBeforeScheduledTime
                                  ? lang === 'lo'
                                    ? `ລໍຖ້າເວລາຈອງ ${activeTableRes?.date ? formatDateDMY(activeTableRes.date) : ''} ${activeTableRes?.time || ''}`
                                    : `Locked until scheduled time`
                                  : undefined
                              }
                              onClick={async () => {
                                if (isBeforeScheduledTime) return;
                                if (fallbackRes) {
                                  await updateTableReservationStatus(fallbackRes, 'completed');
                                } else {
                                  await saveTable({
                                    ...tbl,
                                    status: 'available',
                                    currentOrderId: '',
                                    actualGuests: 0,
                                    occupiedAtMs: 0,
                                    reservation: undefined,
                                  });
                                }
                              }}
                              className="py-1.5 px-2 rounded-lg bg-white border border-[#E5DFD3] text-[11px] font-semibold text-[#1A241E] hover:bg-[#FAF7F2] disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {isBeforeScheduledTime && <Lock className="w-3 h-3 shrink-0" />}
                              <span>{lang === 'lo' ? 'ສຳເລັດ / ປ່ອຍໂຕະ' : 'Complete'}</span>
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (fallbackRes) {
                                await updateTableReservationStatus(fallbackRes, 'cancelled');
                              } else {
                                await saveTable({
                                  ...tbl,
                                  status: 'available',
                                  currentOrderId: '',
                                  actualGuests: 0,
                                  occupiedAtMs: 0,
                                  reservation: undefined,
                                });
                              }
                            }}
                            className="w-full py-1 px-2 rounded-lg border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>{lang === 'lo' ? 'ຍົກເລີກການຈອງ' : 'Cancel Reservation'}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 pt-2 border-t border-black/10">
                          <button
                            type="button"
                            onClick={() => openTableInPos(tbl.id)}
                            className="flex-1 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer"
                          >
                            {lang === 'lo' ? 'ເບິ່ງບິນ POS' : 'View POS Bill'}
                          </button>
                          {tbl.status === 'available' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setReservingTable(tbl);
                                setGuestName('');
                                setGuestPhone('');
                                setResDate(new Date().toISOString().slice(0, 10));
                                setResTime('18:30');
                                setResGuests(tbl.seats || 2);
                                setResAlertMinutes(60);
                                setResNote('');
                                setResPreOrderItems([]);
                                setResMenuSearch('');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] cursor-pointer"
                            >
                              {lang === 'lo' ? 'ຈອງ' : 'Reserve'}
                            </button>
                          ) : tbl.status !== 'cleaning' ? (
                            <button
                              type="button"
                              onClick={() =>
                                void saveTable({
                                  ...tbl,
                                  status: 'available',
                                  currentOrderId: '',
                                  actualGuests: 0,
                                  occupiedAtMs: 0,
                                  reservation: undefined,
                                })
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] cursor-pointer"
                            >
                              {lang === 'lo' ? 'ປ່ອຍໂຕະ' : 'Release'}
                            </button>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Table List View */
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5DFD3] bg-[#FAF7F2] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລະຫັດ' : 'Code'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊື່ໂຕະ / ຂໍ້ມູນການຈອງ / ເວລາເຂົ້າໂຕະ' : 'Table / Entry Time / Reservation'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ໂຊນ' : 'Zone'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄົນເຂົ້າຈິງ / ບ່ອນນັ່ງ' : 'Guests / Seats'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((tbl) => {
                const meta = statusMeta(tbl.status);
                const tblOrder = orders.find(
                  (o) =>
                    o.branchId === effectiveBranchId &&
                    o.status !== 'completed' &&
                    o.status !== 'cancelled' &&
                    (o.id === tbl.currentOrderId || o.tableId === tbl.id),
                );
                const fallbackRes = branchReservations.find(
                  (r) =>
                    (tbl.reservation?.reservationId && r.id === tbl.reservation.reservationId) ||
                    (r.tableId === tbl.id && (r.status === 'confirmed' || r.status === 'pending')),
                );
                const contactLabel = tblOrder?.customerName || tbl.reservation?.guestName || fallbackRes?.guestName || '';
                const contactPhone = tblOrder?.customerPhone || tbl.reservation?.guestPhone || fallbackRes?.guestPhone || '';
                const resInfo = tbl.status === 'reserved' ? tbl.reservation || fallbackRes : undefined;
                const resScheduledMs = parseReservationDateTimeMs(resInfo?.date, resInfo?.time);
                const isBeforeScheduledTime = Boolean(resScheduledMs && nowMs < resScheduledMs);
                const isSeatedNow = tbl.status === 'occupied' || tbl.status === 'billing';
                const actualGuestsCount = tbl.actualGuests || tblOrder?.guestCount || (isSeatedNow ? 1 : 0);
                const enteredAtMs = tbl.occupiedAtMs || (isSeatedNow ? tblOrder?.createdAtMs : 0) || 0;
                return (
                  <tr key={tbl.id} className="border-b border-[#E5DFD3] last:border-0">
                    <td className="px-4 py-3 font-mono-num font-bold">{tbl.code}</td>
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>{labelTableName(lang, tbl.name, tbl.nameLo)}</span>
                        {resInfo && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-950 text-white text-[10px] font-bold font-mono-num">
                            <Bell className="w-2.5 h-2.5 text-amber-300" />
                            <span>
                              {fallbackRes?.reservationNumber
                                ? fallbackRes.reservationNumber
                                : lang === 'lo'
                                  ? 'ຈອງລ່ວງໜ້າ'
                                  : 'Reserved'}
                            </span>
                          </span>
                        )}
                        {isSeatedNow && enteredAtMs > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold font-mono-num">
                            <Clock className="w-2.5 h-2.5" />
                            {formatTimeHM(enteredAtMs)} · {formatElapsedDuration(enteredAtMs, nowMs, lang)}
                          </span>
                        )}
                        {(isSeatedNow || tblOrder) && (
                          isReturningCustomer(tblOrder, resInfo) ? (
                            <span className="px-2 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-[#14532D] font-bold text-[10px]">
                              ★ {lang === 'lo' ? 'ລູກຄ້າເກົ່າ' : 'Returning Guest'}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-bold text-[10px]">
                              {lang === 'lo' ? 'ລູກຄ້າໃໝ່' : 'New Guest'}
                            </span>
                          )
                        )}
                      </div>
                      {(contactLabel || contactPhone || resInfo?.date) && (
                        <div className="text-[11px] text-[#526056]">
                          {contactLabel} {contactPhone ? `· ${contactPhone}` : ''}
                          {resInfo?.date ? ` · ${formatDateDMY(resInfo.date)} ${resInfo.time}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#526056]">{labelTableZone(lang, tbl.zone, tbl.zoneLo)}</td>
                    <td className="px-4 py-3 text-right font-mono-num">
                      {isSeatedNow
                        ? `${actualGuestsCount} / ${tbl.seats}`
                        : resInfo?.guests
                          ? `${resInfo.guests} / ${tbl.seats}`
                          : tbl.seats}
                    </td>
                    <td className="px-4 py-3 font-semibold text-xs">
                      <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${meta.badgeCls}`}>{meta.label}</span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end flex-wrap gap-2">
                        {tbl.status === 'reserved' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                if (fallbackRes) await prepareReservationOrder(fallbackRes);
                                openTableInPos(tbl.id);
                              }}
                              className="text-xs font-bold text-indigo-900 hover:underline cursor-pointer"
                            >
                              {lang === 'lo' ? 'ກຽມບິນ' : 'Prep Bill'}
                            </button>
                            <button
                              type="button"
                              disabled={isBeforeScheduledTime}
                              onClick={async () => {
                                if (isBeforeScheduledTime) return;
                                if (fallbackRes) {
                                  await updateTableReservationStatus(fallbackRes, 'seated');
                                } else {
                                  await saveTable({
                                    ...tbl,
                                    status: 'occupied',
                                    actualGuests: resInfo?.guests || tbl.seats,
                                    occupiedAtMs: tbl.occupiedAtMs || Date.now(),
                                  });
                                }
                                openTableInPos(tbl.id);
                              }}
                              className="text-xs font-bold text-[#14532D] hover:underline disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              {isBeforeScheduledTime && <Lock className="w-3 h-3" />}
                              <span>{lang === 'lo' ? 'ເຂົ້ານັ່ງ' : 'Seat'}</span>
                            </button>
                          </>
                        )}
                        {canEditTables && (
                          <button
                            type="button"
                            onClick={() => openEditTableModal(tbl)}
                            className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
                          >
                            {lang === 'lo' ? 'ແກ້ໄຂ' : 'Edit'}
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
      )}

      {/* Reserve Modal (Creates full reservation record + optional pre-ordered menu items) */}
      {reservingTable && (
        <DraggableModal
          open
          onClose={() => setReservingTable(null)}
          title={`${lang === 'lo' ? 'ຈອງໂຕະ' : 'Reserve'} · ${labelTableName(lang, reservingTable.name, reservingTable.nameLo)}`}
        >
          <div className="space-y-3">
            <div className="text-[11px] text-[#526056] font-mono-num bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg px-3 py-1.5">
              🕒 {lang === 'lo' ? 'ວັນທີ-ເວລາບັນທຶກຄຳຂໍ:' : 'Recorded at:'} {formatDateTime(Date.now(), lang)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ຊື່ລູກຄ້າ *' : 'Guest Name *'}
              </label>
              <input
                type="text"
                placeholder={lang === 'lo' ? 'ຊື່ລູກຄ້າທີ່ຈອງ' : 'Guest Name'}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ເບີໂທຕິດຕໍ່ *' : 'Phone *'}
              </label>
              <input
                type="text"
                placeholder={lang === 'lo' ? 'ເບີໂທ (ຢ່າງໜ້ອຍ 4 ໂຕ)' : 'Phone'}
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ວັນທີຈະເຂົ້າມາກິນ' : 'Dining Date'}
                </label>
                <input
                  type="date"
                  value={resDate}
                  onChange={(e) => setResDate(e.target.value)}
                  className="w-full h-10 px-2 rounded-lg border border-[#E5DFD3] text-xs font-mono-num bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ເວລາເຂົ້າມາກິນ' : 'Arrival Time'}
                </label>
                <input
                  type="time"
                  value={resTime}
                  onChange={(e) => setResTime(e.target.value)}
                  className="w-full h-10 px-2 rounded-lg border border-[#E5DFD3] text-xs font-mono-num bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#526056] mb-1">
                  {lang === 'lo' ? 'ຈຳນວນຄົນ' : 'Guests'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={resGuests}
                  onChange={(e) => setResGuests(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full h-10 px-2.5 rounded-lg border border-[#E5DFD3] text-sm font-mono-num bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ແຈ້ງເຕືອນຄົວກ່ອນເວລາເຂົ້າ' : 'Kitchen Alert Lead Time'}
              </label>
              <select
                value={resAlertMinutes}
                onChange={(e) => setResAlertMinutes(Number(e.target.value) || 60)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs font-semibold bg-white"
              >
                {[
                  { m: 30, lo: '30 ນາທີ ກ່ອນເຂົ້າມາກິນ', en: '30 minutes prior' },
                  { m: 60, lo: '1 ຊົ່ວໂມງ (60 ນາທີ) ກ່ອນເຂົ້າມາກິນ', en: '1 hour (60 min) prior' },
                  { m: 90, lo: '1.5 ຊົ່ວໂມງ (90 ນາທີ) ກ່ອນເຂົ້າມາກິນ', en: '90 minutes prior' },
                  { m: 120, lo: '2 ຊົ່ວໂມງ (120 ນາທີ) ກ່ອນເຂົ້າມາກິນ', en: '2 hours (120 min) prior' },
                ].map((opt) => (
                  <option key={opt.m} value={opt.m}>
                    {lang === 'lo' ? opt.lo : opt.en}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">
                {lang === 'lo' ? 'ໝາຍເຫດ (ຖ້າມີ)' : 'Note (optional)'}
              </label>
              <input
                type="text"
                value={resNote}
                onChange={(e) => setResNote(e.target.value)}
                placeholder={lang === 'lo' ? 'ໝາຍເຫດ...' : 'Note...'}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
              />
            </div>

            <div className="border border-emerald-200 bg-emerald-50/40 rounded-xl p-3 space-y-2">
              <div className="text-xs font-bold text-[#14532D]">
                {lang === 'lo' ? '🍽️ ສັ່ງອາຫານລ່ວງໜ້າເຂົ້າບິນ (ທາງເລືອກ)' : '🍽️ Pre-order Food (Optional)'}
              </div>
              <input
                type="text"
                value={resMenuSearch}
                onChange={(e) => setResMenuSearch(e.target.value)}
                placeholder={lang === 'lo' ? 'ຄົ້ນຫາເມນູ...' : 'Search menu...'}
                className="w-full h-8 px-2.5 rounded-lg border border-[#E5DFD3] bg-white text-xs"
              />
              <div className="max-h-32 overflow-y-auto divide-y divide-[#E5DFD3] bg-white rounded-lg border border-[#E5DFD3]">
                {resMenuCatalog.slice(0, 20).map((prod) => {
                  const qty = resPreOrderItems.find((i) => i.productId === prod.id)?.qty || 0;
                  const price = prod.branchOverrides?.[effectiveBranchId]?.price ?? prod.price;
                  return (
                    <div key={prod.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <span className="font-semibold truncate">{lang === 'lo' ? prod.nameLo : prod.name}</span>
                        <span className="ml-2 font-mono-num text-[#14532D]">{formatMoney(price, settings.baseCurrency)}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {qty > 0 && (
                          <button
                            type="button"
                            onClick={() => adjustStaffPreOrderQty(prod, -1)}
                            className="w-6 h-6 rounded border border-[#E5DFD3] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                        )}
                        {qty > 0 && <span className="w-5 text-center font-mono-num font-bold">{qty}</span>}
                        <button
                          type="button"
                          onClick={() => adjustStaffPreOrderQty(prod, 1)}
                          className="w-6 h-6 rounded bg-[#14532D] text-white flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={async () => {
                if (!guestName.trim() || guestPhone.trim().length < 4) {
                  showToast(
                    lang === 'lo' ? 'ກະລຸນາໃສ່ຊື່ ແລະ ເບີໂທລູກຄ້າ (ຢ່າງໜ້ອຍ 4 ໂຕ)' : 'Please enter guest name & phone (4+ chars)',
                    'error',
                  );
                  return;
                }
                await createStaffTableReservation({
                  table: reservingTable,
                  guestName: guestName.trim(),
                  guestPhone: guestPhone.trim(),
                  date: resDate,
                  time: resTime,
                  guests: Math.max(1, resGuests),
                  alertMinutesBefore: resAlertMinutes,
                  note: resNote,
                  preOrderItems: resPreOrderItems,
                  preOrderCurrency: settings.baseCurrency,
                });
                setReservingTable(null);
                setResPreOrderItems([]);
              }}
              className="w-full h-10 rounded-xl bg-[#14532D] text-white text-sm font-bold cursor-pointer"
            >
              {lang === 'lo' ? 'ຢືນຢັນການຈອງ' : 'Confirm Reservation'}
            </button>
          </div>
        </DraggableModal>
      )}

      {/* Edit/Create Table Modal */}
      {editingTable && (
        <DraggableModal
          open
          onClose={() => setEditingTable(null)}
          title={
            isNewTable
              ? lang === 'lo'
                ? 'ເພີ່ມໂຕະໃໝ່'
                : 'Add Table'
              : lang === 'lo'
                ? 'ແກ້ໄຂຂໍ້ມູນໂຕະ'
                : 'Edit Table'
          }
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-[#526056]">
                  {lang === 'lo' ? 'ລະຫັດໂຕະ *' : 'Table Code *'}
                </label>
                <input
                  type="text"
                  value={editingTable.code}
                  placeholder="B"
                  onChange={(e) => setEditingTable({ ...editingTable, code: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#526056]">
                  {lang === 'lo' ? 'ຈຳນວນບ່ອນນັ່ງ *' : 'Seats *'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={editingTable.seats}
                  onChange={(e) => setEditingTable({ ...editingTable, seats: Math.max(1, Number(e.target.value) || 1) })}
                  className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num mt-1"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#526056]">
                {lang === 'lo' ? 'ຊື່ໂຕະ (ລາວ) *' : 'Table Name (Lao) *'}
              </label>
              <input
                type="text"
                value={editingTable.nameLo ?? ''}
                placeholder="ໂຕະ 1B"
                onChange={(e) => {
                  const val = e.target.value;
                  const prevAutoEn = autoTranslateTableName(editingTable.nameLo || '', 'en');
                  const shouldAuto = autoNameEn || !editingTable.name.trim() || editingTable.name.trim() === prevAutoEn;
                  setEditingTable((prev) =>
                    prev
                      ? {
                          ...prev,
                          nameLo: val,
                          name: shouldAuto ? autoTranslateTableName(val, 'en') : prev.name,
                        }
                      : prev,
                  );
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm mt-1"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#526056]">
                {lang === 'lo' ? 'ຊື່ໂຕະ (ອັງກິດ · ອັດຕະໂນມັດ)' : 'Table Name (English · Auto)'}
              </label>
              <input
                type="text"
                value={editingTable.name}
                placeholder="Table 1B"
                onChange={(e) => {
                  const val = e.target.value;
                  const prevAutoLo = autoTranslateTableName(editingTable.name || '', 'lo');
                  const shouldAutoLo = !(editingTable.nameLo || '').trim() || (editingTable.nameLo || '').trim() === prevAutoLo;
                  if (!val.trim()) {
                    setAutoNameEn(true);
                    setEditingTable((prev) =>
                      prev ? { ...prev, name: autoTranslateTableName(prev.nameLo || '', 'en') } : prev,
                    );
                  } else {
                    setAutoNameEn(false);
                    setEditingTable((prev) =>
                      prev
                        ? {
                            ...prev,
                            name: val,
                            nameLo: shouldAutoLo ? autoTranslateTableName(val, 'lo') : prev.nameLo,
                          }
                        : prev,
                    );
                  }
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]/60 text-sm mt-1"
              />
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-xs font-semibold text-[#526056] block">
                {lang === 'lo' ? 'ເລືອກໂຊນດ່ວນ (ຫຼື ພິມໃໝ່ດ້ານລຸ່ມ)' : 'Quick Zone Preset (or type custom below)'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TABLE_ZONE_PRESETS.map((preset) => {
                  const isActive =
                    (editingTable.zoneLo || '').trim() === preset.lo ||
                    (editingTable.zone || '').trim().toLowerCase() === preset.en.toLowerCase();
                  return (
                    <button
                      key={preset.en}
                      type="button"
                      onClick={() => {
                        setAutoZoneEn(true);
                        setEditingTable((prev) =>
                          prev ? { ...prev, zoneLo: preset.lo, zone: preset.en } : prev,
                        );
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        isActive
                          ? 'btn-primary-grad text-white border-[#14532D] shadow-xs'
                          : 'bg-[#FAF7F2] border-[#E5DFD3] text-[#1A241E] hover:border-[#14532D]'
                      }`}
                    >
                      {lang === 'lo' ? preset.lo : preset.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#526056]">
                {lang === 'lo' ? 'ຊື່ໂຊນ (ລາວ) *' : 'Zone Name (Lao) *'}
              </label>
              <input
                type="text"
                value={editingTable.zoneLo ?? ''}
                placeholder="ໂຊນໃນຮ້ານ (ຫ້ອງແອ)"
                onChange={(e) => {
                  const val = e.target.value;
                  const prevAutoEn = autoTranslateTableZone(editingTable.zoneLo || '', 'en');
                  const shouldAuto = autoZoneEn || !editingTable.zone.trim() || editingTable.zone.trim() === prevAutoEn;
                  setEditingTable((prev) =>
                    prev
                      ? {
                          ...prev,
                          zoneLo: val,
                          zone: shouldAuto ? autoTranslateTableZone(val, 'en') : prev.zone,
                        }
                      : prev,
                  );
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm mt-1"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-[#526056]">
                {lang === 'lo' ? 'ຊື່ໂຊນ (ອັງກິດ · ອັດຕະໂນມັດ)' : 'Zone Name (English · Auto)'}
              </label>
              <input
                type="text"
                value={editingTable.zone}
                placeholder="Indoor Café"
                onChange={(e) => {
                  const val = e.target.value;
                  const prevAutoLo = autoTranslateTableZone(editingTable.zone || '', 'lo');
                  const shouldAutoLo = !(editingTable.zoneLo || '').trim() || (editingTable.zoneLo || '').trim() === prevAutoLo;
                  if (!val.trim()) {
                    setAutoZoneEn(true);
                    setEditingTable((prev) =>
                      prev ? { ...prev, zone: autoTranslateTableZone(prev.zoneLo || '', 'en') } : prev,
                    );
                  } else {
                    setAutoZoneEn(false);
                    setEditingTable((prev) =>
                      prev
                        ? {
                            ...prev,
                            zone: val,
                            zoneLo: shouldAutoLo ? autoTranslateTableZone(val, 'lo') : prev.zoneLo,
                          }
                        : prev,
                    );
                  }
                }}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] bg-[#FAF7F2]/60 text-sm mt-1"
              />
            </div>

            <div className="flex items-center gap-2.5 pt-2 border-t border-[#E5DFD3]">
              {!isNewTable && canDeleteTables && (
                <button
                  type="button"
                  onClick={async () => {
                    const displayLabel = labelTableName(lang, editingTable.name, editingTable.nameLo);
                    const ok = await confirm({
                      title: lang === 'lo' ? 'ຢືນຢັນການລົບໂຕະ' : 'Confirm Delete Table',
                      message:
                        lang === 'lo'
                          ? `ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການລົບ "${displayLabel}" (${editingTable.code})?`
                          : `Are you sure you want to delete "${displayLabel}" (${editingTable.code})?`,
                      confirmLabel: lang === 'lo' ? 'ລົບໂຕະ' : 'Delete Table',
                      danger: true,
                    });
                    if (!ok) return;
                    const deleted = await deleteTable(editingTable.id);
                    if (deleted) setEditingTable(null);
                  }}
                  className="h-10 px-4 rounded-xl border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>{lang === 'lo' ? 'ລົບໂຕະ' : 'Delete Table'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const codeTrim = editingTable.code.trim();
                  const loNameTrim = (editingTable.nameLo || '').trim();
                  const enNameTrim = (editingTable.name || '').trim();
                  const loZoneTrim = (editingTable.zoneLo || '').trim();
                  const enZoneTrim = (editingTable.zone || '').trim();
                  if (!codeTrim || (!loNameTrim && !enNameTrim) || (!loZoneTrim && !enZoneTrim)) {
                    showToast(
                      lang === 'lo'
                        ? 'ກະລຸນາປ້ອນລະຫັດ, ຊື່ໂຕະ ແລະ ໂຊນໃຫ້ຄົບຖ້ວນ'
                        : 'Please enter table code, name, and zone',
                      'error',
                    );
                    return;
                  }
                  const finalNameEn = enNameTrim || autoTranslateTableName(loNameTrim, 'en') || codeTrim;
                  const finalNameLo = loNameTrim || autoTranslateTableName(finalNameEn, 'lo') || finalNameEn;
                  const finalZoneEn = enZoneTrim || autoTranslateTableZone(loZoneTrim, 'en') || 'Indoor Café';
                  const finalZoneLo = loZoneTrim || autoTranslateTableZone(finalZoneEn, 'lo') || finalZoneEn;
                  await saveTable({
                    ...editingTable,
                    code: codeTrim,
                    name: finalNameEn,
                    nameLo: finalNameLo,
                    zone: finalZoneEn,
                    zoneLo: finalZoneLo,
                    seats: Math.max(1, Math.min(40, Number(editingTable.seats) || 1)),
                  });
                  setEditingTable(null);
                  showToast(lang === 'lo' ? 'ບັນທຶກໂຕະສຳເລັດ' : 'Table saved', 'success');
                }}
                className="flex-1 h-10 rounded-xl btn-primary-grad text-white text-sm font-bold cursor-pointer shadow-sm"
              >
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </div>
        </DraggableModal>
      )}
    </div>
  );
}
