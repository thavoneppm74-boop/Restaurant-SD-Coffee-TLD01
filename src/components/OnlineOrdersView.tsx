import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  MapPin,
  Phone,
  ShoppingBag,
  Truck,
  Users,
} from 'lucide-react';
import {
  labelOnlineOrderStatus,
  labelOrderType,
  labelPaymentMethod,
  labelPaymentStatus,
  labelReservationStatus,
  labelTableName,
  labelTableZone,
} from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { OnlineOrder, OnlineOrderStatus, TableReservation } from '../types/cafe';
import { formatDateDMY, formatDateTime, formatMoney } from '../utils/cafeMath';

const FLOW: OnlineOrderStatus[] = ['received', 'confirmed', 'preparing', 'ready', 'delivering', 'completed'];

export function OnlineOrdersView() {
  const {
    lang,
    selectedBranchId,
    branches,
    orders,
    onlineOrders,
    tableReservations,
    kitchenTickets,
    settings,
  } = useCafe();
  const [filter, setFilter] = useState<'active' | 'completed' | 'all'>('active');

  const branchOrders = useMemo(
    () =>
      onlineOrders
        .filter((o) => selectedBranchId === 'all' || o.branchId === selectedBranchId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [onlineOrders, selectedBranchId],
  );

  const branchReservations = useMemo(
    () =>
      tableReservations
        .filter((r) => selectedBranchId === 'all' || r.branchId === selectedBranchId)
        .sort((a, b) => b.createdAtMs - a.createdAtMs),
    [selectedBranchId, tableReservations],
  );

  const isOrderActive = (o: OnlineOrder) =>
    o.status !== 'cancelled' && (o.status !== 'completed' || o.paymentStatus !== 'verified' || o.receiptIssued === false);

  const filterCounts = useMemo(() => {
    const activeOrders = branchOrders.filter(isOrderActive).length;
    const activeRes = branchReservations.filter((r) => r.status !== 'completed' && r.status !== 'cancelled').length;
    const doneOrders = branchOrders.filter((o) => !isOrderActive(o)).length;
    const doneRes = branchReservations.filter((r) => r.status === 'completed' || r.status === 'cancelled').length;
    return {
      active: activeOrders + activeRes,
      completed: doneOrders + doneRes,
      all: branchOrders.length + branchReservations.length,
    };
  }, [branchOrders, branchReservations]);

  const visibleOrders = useMemo(() => {
    return branchOrders.filter((o) => {
      if (filter === 'active') return isOrderActive(o);
      if (filter === 'completed') return !isOrderActive(o);
      return true;
    });
  }, [branchOrders, filter]);

  const visibleReservations = useMemo(() => {
    return branchReservations.filter((r) => {
      if (filter === 'active') return r.status !== 'completed' && r.status !== 'cancelled';
      if (filter === 'completed') return r.status === 'completed' || r.status === 'cancelled';
      return true;
    });
  }, [branchReservations, filter]);

  const renderReservationCard = (res: TableReservation) => {
    const branch = branches.find((b) => b.id === res.branchId);
    const hasPreOrder = (res.preOrderItems?.length || 0) > 0;
    const hasKdsTicket = Boolean(
      res.linkedOrderId &&
        kitchenTickets.some(
          (t) => t.status !== 'cancelled' && (t.orderId === res.linkedOrderId || t.reservationId === res.id),
        ),
    );
    const preOrderQty = (res.preOrderItems || []).reduce((s, it) => s + (it.qty || 0), 0);

    return (
      <div
        key={res.id}
        className={`rounded-2xl p-3.5 xl:p-4 space-y-2.5 xl:space-y-3 min-w-0 overflow-hidden ${
          res.status === 'pending'
            ? 'surface-amber'
            : res.status === 'confirmed' || res.status === 'seated'
              ? 'surface-sky'
              : 'surface-card'
        }`}
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#E5DFD3] pb-2.5 min-w-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-1.5">
              <span className="font-mono-num font-bold text-xs xl:text-sm text-[#14532D] truncate">
                {res.reservationNumber}
              </span>
              <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] xl:text-[11px] font-bold text-[#1A241E] truncate max-w-[150px]">
                {res.tableCode} · {labelTableName(lang, res.tableName, res.tableNameLo)}
              </span>
              <span className="text-[10px] xl:text-[11px] text-[#526056] truncate">
                {labelTableZone(lang, res.zone, res.zoneLo)}
              </span>
              {branch && (
                <span className="px-1.5 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-semibold text-[#526056] truncate max-w-[110px]">
                  {lang === 'lo' ? branch.nameLo : branch.name}
                </span>
              )}
            </div>
            <div className="text-xs font-bold text-[#1A241E] mt-1 truncate">
              {res.guestName} · <span className="font-mono-num text-[#526056]">{res.guestPhone}</span>
            </div>
            <div className="text-[10px] xl:text-[11px] text-[#526056] font-mono-num truncate">
              {lang === 'lo' ? 'ສົ່ງຄຳຂໍຈອງ:' : 'Requested:'} {formatDateTime(res.createdAtMs, lang)}
            </div>
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            {preOrderQty > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#14532D] text-white font-mono-num text-[10px] xl:text-[11px] font-bold whitespace-nowrap">
                {lang === 'lo' ? `ສັ່ງລ່ວງໜ້າ ${preOrderQty}` : `${preOrderQty} pre-order`}
              </span>
            )}
            <span
              className={`px-2 py-0.5 rounded border text-[10px] xl:text-[11px] font-bold whitespace-nowrap ${
                res.status === 'pending'
                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                  : res.status === 'confirmed'
                    ? 'bg-indigo-100 text-indigo-950 border-indigo-300'
                    : res.status === 'seated'
                      ? 'bg-emerald-100 text-[#14532D] border-emerald-300'
                      : res.status === 'cancelled'
                        ? 'bg-red-100 text-red-700 border-red-200'
                        : 'bg-[#FAF7F2] text-[#526056] border-[#E5DFD3]'
              }`}
            >
              {labelReservationStatus(lang, res.status)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#312E81] bg-white border border-[#E5DFD3] rounded-lg px-3 py-2 font-mono-num">
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-[#14532D]" />
            {formatDateDMY(res.date)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#14532D]" />
            {res.time}
          </span>
          <span className="inline-flex items-center gap-1">
            <Users className="w-3.5 h-3.5 text-[#14532D]" />
            {res.guests} {lang === 'lo' ? 'ຄົນ' : 'pax'}
          </span>
        </div>

        {hasPreOrder && res.preOrderItems && (
          <div className="bg-white border border-emerald-200 rounded-lg p-3 space-y-1.5 text-xs">
            <div className="flex items-center justify-between font-bold text-[#14532D]">
              <span>
                {lang === 'lo'
                  ? `ເມນູສັ່ງຈອງລ່ວງໜ້າ (${res.preOrderItems.length})`
                  : `Pre-ordered Items (${res.preOrderItems.length})`}
              </span>
              <span className="font-mono-num">
                {formatMoney(res.preOrderTotal || 0, res.preOrderCurrency || settings.baseCurrency)}
              </span>
            </div>
            {res.preOrderItems.map((it) => (
              <div key={it.lineId} className="flex justify-between gap-2 text-[11px]">
                <span>
                  <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                  {it.modifiers.length > 0 && (
                    <span className="text-[#526056]"> ({it.modifiers.map((m) => m.optionName).join(', ')})</span>
                  )}
                </span>
                <span className="font-mono-num text-[#526056]">
                  {formatMoney(
                    it.qty * (it.unitPrice + it.modifierDelta),
                    res.preOrderCurrency || settings.baseCurrency,
                  )}
                </span>
              </div>
            ))}
            {hasKdsTicket && (
              <div className="pt-1.5 border-t border-emerald-100 text-[11px] font-bold text-[#15803D]">
                {lang === 'lo' ? '✓ ສົ່ງເຂົ້າຄົວ / ບາແລ້ວ' : '✓ Sent to KDS'}
              </div>
            )}
          </div>
        )}

        {res.note && <div className="text-xs text-[#526056]">* {res.note}</div>}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="inline-flex items-center gap-1.5 surface-card rounded-2xl p-1.5">
          {(['active', 'completed', 'all'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`px-3 xl:px-3.5 py-2 rounded-xl text-[11px] xl:text-xs font-semibold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                filter === f ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056] hover:text-[#1A241E]'
              }`}
            >
              <span>
                {f === 'active'
                  ? lang === 'lo'
                    ? 'ກຳລັງດຳເນີນການ'
                    : 'Active'
                  : f === 'completed'
                    ? lang === 'lo'
                      ? 'ສຳເລັດ / ຍົກເລີກ'
                      : 'Completed'
                    : lang === 'lo'
                      ? 'ທັງໝົດ'
                      : 'All'}
              </span>
              {filterCounts[f] > 0 && (
                <span
                  className={`min-w-[22px] h-[20px] px-1.5 rounded-full inline-flex items-center justify-center tabular-nums text-[11px] font-bold leading-none shrink-0 ${
                    filter === f ? 'bg-white/20 text-white' : f === 'active' ? 'bg-amber-600 text-white' : 'bg-[#526056] text-white'
                  }`}
                >
                  {filterCounts[f]}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-2 px-3 xl:px-3.5 py-2 rounded-xl border border-[#C7DFCE] bg-[#F4FBF6] text-[11px] xl:text-xs font-semibold text-[#14532D] min-w-0 max-w-full">
          <Eye className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {lang === 'lo'
              ? 'ສະແດງສະຖານະຢ່າງດຽວ · ກົດຢືນຢັນ, ຮັບເງິນ & ອອກບິນໄດ້ທີ່: ຂາຍໜ້າຮ້ານ POS → ອໍເດີອອນລາຍ'
              : 'Read-only status monitor · Confirm, pay & issue bills in POS → Online Orders'}
          </span>
        </div>
      </div>

      {/* Section 1: Online Food & Drink Orders (Read-Only Status View) */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 pt-1">
          <ShoppingBag className="w-4 h-4 text-[#14532D] shrink-0" />
          <h3 className="text-sm font-bold text-[#1A241E]">
            {lang === 'lo'
              ? 'ອໍເດີສັ່ງອາຫານອອນລາຍ (ກັບບ້ານ / ຈັດສົ່ງ)'
              : 'Online Food & Drink Orders (Pickup / Delivery)'}
          </h3>
          {visibleOrders.length > 0 && (
            <span className="min-w-[22px] h-[20px] px-1.5 rounded-full inline-flex items-center justify-center bg-[#14532D] text-white text-[11px] font-bold tabular-nums leading-none shrink-0">
              {visibleOrders.length}
            </span>
          )}
        </div>

        {visibleOrders.length === 0 ? (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-8 text-center text-xs text-[#526056]">
            {lang === 'lo' ? 'ບໍ່ມີອໍເດີສັ່ງອາຫານອອນລາຍໃນໝວດນີ້.' : 'No online food orders in this filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 pt-1.5">
            {visibleOrders.map((ord) => {
              const branch = branches.find((b) => b.id === ord.branchId);
              const isDelivery = ord.orderType === 'delivery';
              const linkedPos = ord.linkedOrderId ? orders.find((o) => o.id === ord.linkedOrderId) : undefined;
              const isPaidOrVerified = ord.paymentStatus === 'verified' || linkedPos?.paymentStatus === 'paid';
              const totalOrdQty = ord.items.reduce((s, it) => s + (it.qty || 0), 0);
              const linkedTickets = ord.linkedOrderId
                ? kitchenTickets.filter((t) => t.orderId === ord.linkedOrderId && t.status !== 'cancelled')
                : [];
              const readyTicketsCount = linkedTickets.filter((t) => t.status === 'ready').length;
              const isKitchenReady =
                ord.status === 'ready' ||
                ord.status === 'delivering' ||
                ord.status === 'completed' ||
                (linkedTickets.length > 0 && readyTicketsCount === linkedTickets.length);

              return (
                <div
                  key={ord.id}
                  className={`rounded-2xl p-3.5 xl:p-5 space-y-3 xl:space-y-4 min-w-0 overflow-hidden ${
                    isDelivery ? 'surface-amber' : 'surface-sky'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5 border-b border-[#E5DFD3] pb-2.5 xl:pb-3 min-w-0">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono-num font-bold text-sm xl:text-base text-[#1A241E] truncate">
                          {ord.orderNumber}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] xl:text-[11px] font-bold whitespace-nowrap ${
                            isDelivery
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : 'bg-sky-100 text-sky-900 border-sky-300'
                          }`}
                        >
                          {isDelivery ? <Truck className="w-3 h-3" /> : <ShoppingBag className="w-3 h-3" />}
                          <span>{labelOrderType(lang, ord.orderType)}</span>
                        </span>
                        {branch && (
                          <span className="px-2 py-0.5 rounded bg-white border border-[#E5DFD3] text-[10px] font-semibold text-[#526056] truncate max-w-[120px]">
                            {lang === 'lo' ? branch.nameLo : branch.name}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] xl:text-xs text-[#526056] mt-0.5 font-mono-num truncate">
                        {formatDateTime(ord.createdAtMs, lang)}
                      </div>
                    </div>
                    <div className="text-right shrink-0 min-w-0 max-w-[44%]">
                      <div className="flex items-center justify-end gap-1.5">
                        <span className="px-2 py-0.5 rounded-full bg-[#14532D] text-white font-mono-num text-[10px] xl:text-[11px] font-bold whitespace-nowrap">
                          {lang === 'lo' ? `${totalOrdQty} ລາຍການ` : `${totalOrdQty} items`}
                        </span>
                      </div>
                      <div className="font-mono-num font-bold text-sm xl:text-base text-[#1A241E] truncate mt-0.5">
                        {formatMoney(linkedPos ? linkedPos.netTotal : ord.netTotal, linkedPos ? linkedPos.currency : ord.currency)}
                      </div>
                      <div
                        className={`text-[10px] xl:text-[11px] font-semibold inline-flex items-center justify-end gap-1 max-w-full truncate ${
                          isPaidOrVerified ? 'text-[#15803D]' : 'text-amber-700'
                        }`}
                      >
                        {!isPaidOrVerified && <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />}
                        <span className="truncate">
                          {labelPaymentMethod(lang, ord.paymentMethod)} ·{' '}
                          {labelPaymentStatus(lang, isPaidOrVerified ? 'verified' : ord.paymentStatus)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Read-only Live Status Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                        ord.status === 'cancelled'
                          ? 'bg-red-100 text-red-800 border-red-300'
                          : ord.status === 'completed' || isKitchenReady
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                            : ord.status === 'received'
                              ? 'bg-amber-100 text-amber-900 border-amber-300'
                              : 'bg-blue-100 text-blue-900 border-blue-300'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{labelOnlineOrderStatus(lang, ord.status)}</span>
                    </span>
                    {ord.status !== 'cancelled' && ord.status !== 'received' && ord.status !== 'completed' && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                          isKitchenReady
                            ? 'bg-emerald-50 text-emerald-900 border-emerald-300'
                            : 'bg-amber-50 text-amber-900 border-amber-200'
                        }`}
                      >
                        {isKitchenReady
                          ? lang === 'lo'
                            ? '✓ ຄົວແຕ່ງສຳເລັດແລ້ວ'
                            : '✓ KDS Ready'
                          : lang === 'lo'
                            ? `⏳ ຄົວກຳລັງປຸງແຕ່ງ (${readyTicketsCount}/${linkedTickets.length || 1})`
                            : `⏳ Preparing in KDS (${readyTicketsCount}/${linkedTickets.length || 1})`}
                      </span>
                    )}
                    {ord.status === 'completed' && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                          ord.receiptIssued === false
                            ? 'bg-amber-50 text-amber-900 border-amber-300'
                            : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                        }`}
                      >
                        {ord.receiptIssued === false
                          ? lang === 'lo'
                            ? 'ລໍຖ້າອອກບິນໃຫ້ລູກຄ້າ'
                            : 'Pending Customer Receipt'
                          : lang === 'lo'
                            ? '✓ ອອກບິນສຳເລັດແລ້ວ'
                            : '✓ Receipt Issued'}
                      </span>
                    )}
                  </div>

                  {/* Customer Info */}
                  <div className="text-xs text-[#526056] space-y-1">
                    <div className="font-semibold text-[#1A241E] flex items-center gap-2">
                      <span>{ord.customerName}</span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-[#526056]">
                        <Phone className="w-3 h-3" /> {ord.customerPhone}
                      </span>
                    </div>
                    {(ord.deliveryAddress || ord.deliveryVillage || ord.deliveryDistrict) && (
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#14532D]" />
                        <span>
                          {ord.deliveryAddress ||
                            [
                              ord.deliveryVillage ? `${lang === 'lo' ? 'ບ້ານ' : 'Village'} ${ord.deliveryVillage}` : '',
                              ord.deliveryDistrict ? `${lang === 'lo' ? 'ເມືອງ' : 'District'} ${ord.deliveryDistrict}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                        </span>
                      </div>
                    )}
                    {(ord.paymentReference || ord.paymentMethod !== 'cash') && (
                      <div className="font-mono-num text-[#1A241E] bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {ord.paymentReference
                            ? `${lang === 'lo' ? 'ອ້າງອີງ:' : 'Ref:'} ${ord.paymentReference}`
                            : labelPaymentMethod(lang, ord.paymentMethod)}
                        </span>
                        <span className="text-[11px] text-[#526056]">
                          {lang === 'lo' ? 'ວັນທີ/ເວລາຈ່າຍ:' : 'Paid at:'} {formatDateTime(ord.createdAtMs, lang)}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Items */}
                  <div className="bg-[#FAF7F2] rounded-lg p-3 space-y-1.5 text-xs">
                    {ord.items.map((it) => (
                      <div key={it.lineId} className="flex justify-between">
                        <span>
                          <strong className="font-mono-num">{it.qty}x</strong> {lang === 'lo' ? it.nameLo : it.name}
                          {it.modifiers.length > 0 && (
                            <span className="text-[#526056]"> ({it.modifiers.map((m) => m.optionName).join(', ')})</span>
                          )}
                        </span>
                        <span className="font-mono-num">
                          {formatMoney(it.qty * (it.unitPrice + it.modifierDelta), ord.currency)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Status Flow Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono-num text-[#526056] pt-1 border-t border-[#E5DFD3]">
                    {FLOW.map((step) => (
                      <span
                        key={step}
                        className={
                          ord.status === step
                            ? 'font-bold text-[#14532D] underline'
                            : FLOW.indexOf(ord.status) > FLOW.indexOf(step)
                              ? 'text-[#15803D]'
                              : ''
                        }
                      >
                        {labelOnlineOrderStatus(lang, step)}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Online Table Reservations & Pre-Ordered Meals (Read-Only Status View) */}
      <div className="space-y-3 pt-3 border-t border-[#E5DFD3]">
        <div className="inline-flex items-center gap-2 pt-1">
          <Calendar className="w-4 h-4 text-indigo-900 shrink-0" />
          <h3 className="text-sm font-bold text-[#1A241E]">
            {lang === 'lo'
              ? 'ການຈອງໂຕະອອນລາຍ & ອາຫານຈອງລ່ວງໜ້າ'
              : 'Online Table Reservations & Pre-orders'}
          </h3>
          {visibleReservations.length > 0 && (
            <span className="min-w-[20px] h-[18px] px-1.5 rounded-full inline-flex items-center justify-center bg-indigo-950 text-white text-[10px] font-bold font-mono-num shrink-0">
              {visibleReservations.length}
            </span>
          )}
        </div>

        {visibleReservations.length === 0 ? (
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-8 text-center text-xs text-[#526056]">
            {lang === 'lo' ? 'ບໍ່ມີລາຍການຈອງໂຕະອອນລາຍໃນໝວດນີ້.' : 'No online table reservations in this filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 pt-1.5">
            {visibleReservations.map((res) => renderReservationCard(res))}
          </div>
        )}
      </div>
    </div>
  );
}
