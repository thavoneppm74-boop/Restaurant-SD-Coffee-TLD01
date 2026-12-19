import { useEffect, useMemo, useState } from 'react';
import { CreditCard, Edit2, FileText, FolderArchive, PackageCheck, Plus, RotateCcw, Sparkles, Trash2, Truck } from 'lucide-react';
import { labelPoStatus } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import type { PurchaseOrder, PurchaseOrderItem, Supplier } from '../types/cafe';
import { formatDateDMY, formatMoney, makeId, toLocalYMD } from '../utils/cafeMath';
import { computeConsolidatedToBuyAlerts, formatBaseUnitLabel } from '../utils/inventoryAlerts';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

export function PurchasingView() {
  const {
    lang,
    can,
    isOwner,
    confirm,
    selectedBranchId,
    effectiveBranchId,
    branches,
    suppliers,
    ingredients,
    recipes,
    products,
    orders,
    purchaseOrders,
    goodsReceipts,
    accounts,
    settings,
    purchasingAutoFillRequest,
    setPurchasingAutoFillRequest,
    consolidateAllSharedIngredients,
    saveSupplier,
    archiveSupplier,
    deleteSupplierPermanent,
    createPurchaseOrder,
    updatePurchaseOrder,
    archivePurchaseOrder,
    deletePurchaseOrderPermanent,
    receivePurchaseOrder,
    payPurchaseOrder,
  } = useCafe();

  const canCreate = can('purchasing', 'create') || can('purchasing', 'edit');
  const canDelete = isOwner || can('purchasing', 'delete');
  const [tab, setTab] = useState<'pos' | 'suppliers' | 'receipts'>('pos');
  const [editingSup, setEditingSup] = useState<Supplier | null>(null);
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrder | null>(null);
  const [showArchiveModal, setShowArchiveModal] = useState(false);
  const [archiveTab, setArchiveTab] = useState<'pos' | 'suppliers'>('pos');

  // Create / Edit PO form
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poStatus, setPoStatus] = useState<PurchaseOrder['status']>('ordered');
  const [poItems, setPoItems] = useState<PurchaseOrderItem[]>([]);
  const [poNote, setPoNote] = useState('');

  // Receive Goods Modal
  const [receivingPo, setReceivingPo] = useState<PurchaseOrder | null>(null);
  const [receiveLines, setReceiveLines] = useState<
    Record<string, { qtyReceived: number; unitPrice: number; expiryDate: string }>
  >({});
  const [receiveNote, setReceiveNote] = useState('');

  // Pay Supplier Modal
  const [payingPo, setPayingPo] = useState<PurchaseOrder | null>(null);
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmount, setPayAmount] = useState(0);

  const branchFilter = (bId: string) => selectedBranchId === 'all' || bId === selectedBranchId;
  const activeSuppliers = useMemo(() => suppliers.filter((s) => !s.isArchived), [suppliers]);
  const archivedSuppliers = useMemo(
    () =>
      suppliers
        .filter((s) => Boolean(s.isArchived))
        .sort((a, b) => (b.archivedAtMs || 0) - (a.archivedAtMs || 0)),
    [suppliers],
  );
  const activeIngredients = useMemo(() => ingredients.filter((i) => !i.isArchived), [ingredients]);
  const visiblePOs = useMemo(
    () => purchaseOrders.filter((p) => !p.isArchived && branchFilter(p.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [purchaseOrders, selectedBranchId],
  );
  const archivedPOs = useMemo(
    () =>
      purchaseOrders
        .filter((p) => Boolean(p.isArchived) && branchFilter(p.branchId))
        .sort((a, b) => (b.archivedAtMs || 0) - (a.archivedAtMs || 0)),
    [purchaseOrders, selectedBranchId],
  );
  const totalArchivedCount = archivedPOs.length + archivedSuppliers.length;
  const visibleGRs = useMemo(
    () => goodsReceipts.filter((g) => branchFilter(g.branchId)).sort((a, b) => b.createdAtMs - a.createdAtMs),
    [goodsReceipts, selectedBranchId],
  );

  const consolidatedAlerts = useMemo(
    () =>
      computeConsolidatedToBuyAlerts({
        ingredients,
        recipes,
        products,
        selectedBranchId,
        branches,
        orders,
      }),
    [branches, ingredients, orders, products, recipes, selectedBranchId],
  );
  const needsUnifyCount =
    consolidatedAlerts.unlinkedRecipeIngredients.length + consolidatedAlerts.duplicateGroups.length;

  const buildConsolidatedLowStockLines = (): PurchaseOrderItem[] =>
    consolidatedAlerts.toBuyIngredients.map((item) => ({
      ingredientId: item.ingredient.id,
      ingredientName: item.ingredient.nameLo || item.ingredient.name,
      purchaseUnit: item.ingredient.purchaseUnit,
      conversionFactor: item.ingredient.conversionFactor,
      orderedQty: item.recommendedOrderQtyPurchase,
      receivedQty: 0,
      unitPrice: Math.round(item.ingredient.wacCostPerBaseUnit * item.ingredient.conversionFactor),
    }));

  const openConsolidatedLowStockPoModal = () => {
    const lowLines = buildConsolidatedLowStockLines();
    setEditingPo(null);
    setPoSupplierId(activeSuppliers[0]?.id || '');
    setPoStatus('ordered');
    if (lowLines.length > 0) {
      setPoItems(lowLines);
      setPoNote(
        lang === 'lo'
          ? `ສັ່ງຊື້ລວມຕາມຂັ້ນຕ່ຳ (${lowLines.length} ລາຍການ — ລວມທຸກເມນູ)`
          : `Consolidated min-stock replenishment (${lowLines.length} shared items)`,
      );
    } else {
      const firstIng = activeIngredients[0];
      setPoItems(
        firstIng
          ? [
              {
                ingredientId: firstIng.id,
                ingredientName: firstIng.nameLo || firstIng.name,
                purchaseUnit: firstIng.purchaseUnit,
                conversionFactor: firstIng.conversionFactor,
                orderedQty: 5,
                receivedQty: 0,
                unitPrice: Math.round(firstIng.wacCostPerBaseUnit * firstIng.conversionFactor),
              },
            ]
          : [],
      );
      setPoNote('');
    }
    setPoModalOpen(true);
  };

  const [pendingAutoFillAfterUnify, setPendingAutoFillAfterUnify] = useState(false);

  useEffect(() => {
    if (purchasingAutoFillRequest) {
      setTab('pos');
      openConsolidatedLowStockPoModal();
      setPurchasingAutoFillRequest(false);
    }
  }, [purchasingAutoFillRequest]);

  useEffect(() => {
    if (pendingAutoFillAfterUnify && needsUnifyCount === 0) {
      openConsolidatedLowStockPoModal();
      setPendingAutoFillAfterUnify(false);
    }
  }, [pendingAutoFillAfterUnify, needsUnifyCount, consolidatedAlerts]);

  const openNewPoModal = () => {
    const firstIng = activeIngredients[0];
    setEditingPo(null);
    setPoSupplierId(activeSuppliers[0]?.id || '');
    setPoStatus('ordered');
    setPoItems(
      firstIng
        ? [
            {
              ingredientId: firstIng.id,
              ingredientName: firstIng.nameLo || firstIng.name,
              purchaseUnit: firstIng.purchaseUnit,
              conversionFactor: firstIng.conversionFactor,
              orderedQty: 5,
              receivedQty: 0,
              unitPrice: Math.round(firstIng.wacCostPerBaseUnit * firstIng.conversionFactor),
            },
          ]
        : [],
    );
    setPoNote('');
    setPoModalOpen(true);
  };

  const openEditPoModal = (po: PurchaseOrder) => {
    setEditingPo(po);
    setPoSupplierId(po.supplierId);
    setPoStatus(po.status);
    setPoItems(po.items.map((it) => ({ ...it })));
    setPoNote(po.note || '');
    setPoModalOpen(true);
  };

  const handleSavePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const sup = suppliers.find((s) => s.id === poSupplierId);
    if (!sup || poItems.length === 0) return;
    const totalAmount = poItems.reduce((s, i) => s + i.orderedQty * i.unitPrice, 0);
    if (editingPo) {
      await updatePurchaseOrder({
        ...editingPo,
        supplierId: sup.id,
        supplierName: sup.name,
        items: poItems,
        totalAmount,
        status: poStatus,
        note: poNote,
      });
    } else {
      await createPurchaseOrder({
        poNumber: `PO-${Date.now().toString().slice(-6)}`,
        branchId: selectedBranchId === 'all' ? effectiveBranchId : selectedBranchId,
        supplierId: sup.id,
        supplierName: sup.name,
        items: poItems,
        totalAmount,
        receivedAmount: 0,
        paidAmount: 0,
        status: poStatus,
        note: poNote,
      });
    }
    setPoModalOpen(false);
    setEditingPo(null);
  };

  const handleArchivePo = async (po: PurchaseOrder) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ລຶບໃບສັ່ງຊື້ໄປແຟ້ມປະຫວັດ' : 'Move Purchase Order to History',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລຶບໃບສັ່ງຊື້ ${po.poNumber} ແລ້ວເກັບໄວ້ໃນແຟ້ມປະຫວັດຫຼືບໍ່?`
          : `Move ${po.poNumber} to the History Folder?`,
      confirmLabel: lang === 'lo' ? 'ລຶບໄປແຟ້ມປະຫວັດ' : 'Archive',
      danger: true,
    });
    if (!ok) return;
    await archivePurchaseOrder(po.id, true);
  };

  const handleArchiveSupplier = async (sup: Supplier) => {
    const ok = await confirm({
      title: lang === 'lo' ? 'ລຶບຜູ້ສະໜອງໄປແຟ້ມປະຫວັດ' : 'Move Supplier to History',
      message:
        lang === 'lo'
          ? `ຕ້ອງການລຶບ "${sup.name}" ແລ້ວເກັບໄວ້ໃນແຟ້ມປະຫວັດຫຼືບໍ່?`
          : `Move "${sup.name}" to the History Folder?`,
      confirmLabel: lang === 'lo' ? 'ລຶບໄປແຟ້ມປະຫວັດ' : 'Archive',
      danger: true,
    });
    if (!ok) return;
    await archiveSupplier(sup.id, true);
  };



  const openReceiveModal = (po: PurchaseOrder) => {
    const init: Record<string, { qtyReceived: number; unitPrice: number; expiryDate: string }> = {};
    for (const item of po.items) {
      const rem = Math.max(0, item.orderedQty - item.receivedQty);
      init[item.ingredientId] = { qtyReceived: rem, unitPrice: item.unitPrice, expiryDate: '' };
    }
    setReceiveLines(init);
    setReceiveNote('');
    setReceivingPo(po);
  };

  const handleReceiveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivingPo) return;
    const items = Object.entries(receiveLines)
      .map(([ingredientId, v]) => ({
        ingredientId,
        qtyReceived: Number(v.qtyReceived) || 0,
        unitPrice: Number(v.unitPrice) || 0,
        expiryDate: v.expiryDate || undefined,
      }))
      .filter((x) => x.qtyReceived > 0);
    if (items.length === 0) return;
    await receivePurchaseOrder({ poId: receivingPo.id, receivedItems: items, note: receiveNote });
    setReceivingPo(null);
  };

  const openPayModal = (po: PurchaseOrder) => {
    const branchAccs = accounts.filter((a) => a.branchId === po.branchId);
    setPayAccountId(branchAccs[0]?.id || accounts[0]?.id || '');
    setPayAmount(Math.max(0, po.receivedAmount - po.paidAmount));
    setPayingPo(po);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingPo || !payAccountId || payAmount <= 0) return;
    await payPurchaseOrder({ poId: payingPo.id, accountId: payAccountId, amount: payAmount });
    setPayingPo(null);
  };

  return (
    <div className="space-y-5">
      {/* Header Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex surface-card rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('pos')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'pos' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ໃບສັ່ງຊື້ PO (${visiblePOs.length})` : `Purchase Orders (${visiblePOs.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'suppliers' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ຜູ້ສະໜອງ (${activeSuppliers.length})` : `Suppliers (${activeSuppliers.length})`}
          </button>
          <button
            type="button"
            onClick={() => setTab('receipts')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              tab === 'receipts' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
            }`}
          >
            <PackageCheck className="w-3.5 h-3.5" />
            {lang === 'lo' ? `ໃບຮັບສິນຄ້າ GR (${visibleGRs.length})` : `Goods Receipts (${visibleGRs.length})`}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setArchiveTab(tab === 'suppliers' ? 'suppliers' : 'pos');
              setShowArchiveModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl surface-card border border-[#E5DFD3] text-xs font-semibold text-[#1A241E] hover:border-amber-600 hover:bg-amber-50/60 shadow-xs cursor-pointer transition-colors"
          >
            <FolderArchive className="w-4 h-4 text-amber-700" />
            <span>{lang === 'lo' ? 'ແຟ້ມປະຫວັດ' : 'History Folder'}</span>
            {totalArchivedCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-amber-600 text-white font-mono-num text-[10px] font-bold">
                {totalArchivedCount}
              </span>
            )}
          </button>
          {canCreate && tab !== 'suppliers' && consolidatedAlerts.totalAlertCount > 0 && (
            <button
              type="button"
              onClick={async () => {
                if (needsUnifyCount > 0) {
                  setPendingAutoFillAfterUnify(true);
                  const res = await consolidateAllSharedIngredients();
                  if (res.merged === 0 && res.created === 0 && res.recipesLinked === 0) {
                    setPendingAutoFillAfterUnify(false);
                    openConsolidatedLowStockPoModal();
                  }
                } else {
                  openConsolidatedLowStockPoModal();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-bold hover:bg-amber-100 shadow-xs cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4 text-amber-700" />
              <span>
                {lang === 'lo'
                  ? `ສັ່ງຊື້ລວມຂອງຂາດ/ຂັ້ນຕ່ຳ (${consolidatedAlerts.totalAlertCount})`
                  : `Auto-Fill Min-Stock (${consolidatedAlerts.totalAlertCount})`}
              </span>
            </button>
          )}
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                if (tab === 'suppliers') {
                  setEditingSup({ id: makeId('sup'), name: '', phone: '', email: '', address: '', balanceDue: 0, isActive: true });
                } else {
                  openNewPoModal();
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl btn-primary-grad text-white text-xs font-semibold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {tab === 'suppliers'
                ? lang === 'lo'
                  ? 'ເພີ່ມຜູ້ສະໜອງ'
                  : 'New Supplier'
                : lang === 'lo'
                  ? 'ສ້າງໃບສັ່ງຊື້ PO'
                  : 'Create Purchase Order'}
            </button>
          )}
        </div>
      </div>

      {/* Purchase Orders Table */}
      {tab === 'pos' && (
        <div className="surface-card rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເລກ PO' : 'PO #'}</th>
                  <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຜູ້ສະໜອງ / ສາຂາ' : 'Supplier / Branch'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ມູນຄ່າສັ່ງຊື້' : 'Ordered'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຮັບເຂົ້າຈິງ' : 'Received'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຈ່າຍແລ້ວ' : 'Paid'}</th>
                  <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ຄ້າງຈ່າຍ' : 'Due'}</th>
                  <th className="text-center px-4 py-3 font-semibold">{lang === 'lo' ? 'ສະຖານະ' : 'Status'}</th>
                  {(canCreate || canDelete) && <th className="text-right px-4 py-3 font-semibold" />}
                </tr>
              </thead>
              <tbody>
                {visiblePOs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#526056]">
                      {lang === 'lo' ? 'ຍັງບໍ່ມີໃບສັ່ງຊື້ PO.' : 'No purchase orders yet.'}
                    </td>
                  </tr>
                ) : (
                  visiblePOs.map((po) => {
                    const branch = branches.find((b) => b.id === po.branchId);
                    const payable = Math.max(0, po.receivedAmount - po.paidAmount);
                    return (
                      <tr key={po.id} className="border-b border-[#E5DFD3] last:border-0 hover:bg-[#FAF7F2]/60">
                        <td className="px-4 py-3 font-mono-num font-bold text-[#1A241E]">{po.poNumber}</td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">{po.supplierName}</div>
                          <div className="text-xs text-[#526056]">
                            {branch ? (lang === 'lo' ? branch.nameLo : branch.name) : po.branchId}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num">
                          {formatMoney(po.totalAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-[#14532D]">
                          {formatMoney(po.receivedAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num text-[#15803D]">
                          {formatMoney(po.paidAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono-num font-semibold text-amber-700">
                          {formatMoney(payable, settings.baseCurrency)}
                        </td>
                        <td className="px-4 py-3 text-center text-xs font-semibold font-mono-num">
                          {labelPoStatus(lang, po.status)}
                        </td>
                        {(canCreate || canDelete) && (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {canCreate && po.status !== 'received' && po.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => openReceiveModal(po)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                                >
                                  <PackageCheck className="w-3.5 h-3.5" />
                                  {lang === 'lo' ? 'ຮັບສິນຄ້າ' : 'Receive'}
                                </button>
                              )}
                              {canCreate && payable > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openPayModal(po)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  {lang === 'lo' ? 'ຈ່າຍເງິນ' : 'Pay'}
                                </button>
                              )}
                              {canCreate && (
                                <button
                                  type="button"
                                  onClick={() => openEditPoModal(po)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                                >
                                  <Edit2 className="w-3 h-3" />
                                  {lang === 'lo' ? 'ດັດແກ້' : 'Edit'}
                                </button>
                              )}
                              {(canCreate || canDelete) && (
                                <button
                                  type="button"
                                  onClick={() => void handleArchivePo(po)}
                                  title={lang === 'lo' ? 'ລຶບໄປແຟ້ມປະຫວັດ' : 'Move to history folder'}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  {lang === 'lo' ? 'ລຶບ' : 'Delete'}
                                </button>
                              )}
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Suppliers Tab */}
      {tab === 'suppliers' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ຊື່ຜູ້ສະໜອງ' : 'Supplier Name'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເບີໂທ / ທີ່ຢູ່' : 'Contact'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ໜີ້ຄ້າງຈ່າຍ' : 'Balance Due'}</th>
                {(canCreate || canDelete) && <th className="text-right px-4 py-3 font-semibold" />}
              </tr>
            </thead>
            <tbody>
              {activeSuppliers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#526056]">
                    {lang === 'lo' ? 'ຍັງບໍ່ມີຜູ້ສະໜອງ.' : 'No active suppliers yet.'}
                  </td>
                </tr>
              ) : (
                activeSuppliers.map((s) => (
                  <tr key={s.id} className="border-b border-[#E5DFD3] last:border-0">
                    <td className="px-4 py-3 font-semibold">{s.name}</td>
                    <td className="px-4 py-3 text-xs text-[#526056]">
                      {s.phone} · {s.address}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-num font-bold text-amber-700">
                      {formatMoney(s.balanceDue, settings.baseCurrency)}
                    </td>
                    {(canCreate || canDelete) && (
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canCreate && (
                            <button
                              type="button"
                              onClick={() => setEditingSup(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DFD3] text-xs font-semibold hover:bg-[#FAF7F2] cursor-pointer"
                            >
                              <Edit2 className="w-3 h-3" />
                              {lang === 'lo' ? 'ດັດແກ້' : 'Edit'}
                            </button>
                          )}
                          {(canCreate || canDelete) && (
                            <button
                              type="button"
                              onClick={() => void handleArchiveSupplier(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              {lang === 'lo' ? 'ລຶບ' : 'Delete'}
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Goods Receipts Tab */}
      {tab === 'receipts' && (
        <div className="bg-white border border-[#E5DFD3] rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-xs text-[#526056]">
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ເລກ GR' : 'GR #'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ວັນທີ' : 'Date'}</th>
                <th className="text-left px-4 py-3 font-semibold">{lang === 'lo' ? 'ລາຍການທີ່ຮັບ' : 'Items Received'}</th>
                <th className="text-right px-4 py-3 font-semibold">{lang === 'lo' ? 'ມູນຄ່າ' : 'Value'}</th>
              </tr>
            </thead>
            <tbody>
              {visibleGRs.map((gr) => (
                <tr key={gr.id} className="border-b border-[#E5DFD3] last:border-0 text-xs">
                  <td className="px-4 py-3 font-mono-num font-bold">{gr.grNumber}</td>
                  <td className="px-4 py-3 font-mono-num text-[#526056]">{new Date(gr.createdAtMs).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    {gr.items
                      .map((it) => {
                        const ing = ingredients.find((x) => x.id === it.ingredientId);
                        const nm = ing ? (lang === 'lo' ? ing.nameLo : ing.name) : it.ingredientName;
                        return `${nm} x${it.receivedQty}`;
                      })
                      .join(', ')}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num font-semibold">
                    {formatMoney(gr.totalValue, settings.baseCurrency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit PO Modal */}
      <DraggableModal
        open={poModalOpen}
        onClose={() => {
          setPoModalOpen(false);
          setEditingPo(null);
        }}
        maxWidthClass="max-w-2xl"
        title={
          editingPo
            ? lang === 'lo'
              ? `ດັດແກ້ໃບສັ່ງຊື້ (${editingPo.poNumber})`
              : `Edit Purchase Order (${editingPo.poNumber})`
            : lang === 'lo'
              ? 'ສ້າງໃບສັ່ງຊື້ PO'
              : 'Create Purchase Order'
        }
      >
        <form onSubmit={handleSavePo} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຜູ້ສະໜອງ' : 'Supplier'}</label>
              <select
                value={poSupplierId}
                disabled={Boolean(editingPo && (editingPo.receivedAmount > 0 || editingPo.paidAmount > 0))}
                onChange={(e) => setPoSupplierId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white disabled:bg-[#FAF7F2] disabled:text-[#526056]"
              >
                {activeSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                {editingPo && !activeSuppliers.some((s) => s.id === editingPo.supplierId) && (
                  <option value={editingPo.supplierId}>{editingPo.supplierName}</option>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ສະຖານະ PO' : 'Status'}</label>
              <select
                value={poStatus}
                onChange={(e) => setPoStatus(e.target.value as PurchaseOrder['status'])}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                <option value="draft">{labelPoStatus(lang, 'draft')}</option>
                <option value="ordered">{labelPoStatus(lang, 'ordered')}</option>
                {editingPo && <option value="partial_received">{labelPoStatus(lang, 'partial_received')}</option>}
                {editingPo && <option value="received">{labelPoStatus(lang, 'received')}</option>}
                <option value="cancelled">{labelPoStatus(lang, 'cancelled')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ໝາຍເຫດ' : 'Note'}</label>
              <input
                type="text"
                value={poNote}
                onChange={(e) => setPoNote(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#526056]">{lang === 'lo' ? 'ລາຍການສັ່ງຊື້ (ລວມຕາມວັດຖຸດິບ)' : 'PO Line Items (Consolidated)'}</span>
              <div className="flex items-center gap-3">
                {consolidatedAlerts.toBuyIngredients.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const lowLines = buildConsolidatedLowStockLines();
                      setPoItems((prev) => {
                        const existingIds = new Set(prev.map((p) => p.ingredientId));
                        const additions = lowLines.filter((l) => !existingIds.has(l.ingredientId));
                        return additions.length > 0 ? [...prev, ...additions] : prev;
                      });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {lang === 'lo'
                        ? `ເຕີມຂອງຂາດ/ຂັ້ນຕ່ຳ (${consolidatedAlerts.toBuyIngredients.length})`
                        : `Add Low/Min-Stock (${consolidatedAlerts.toBuyIngredients.length})`}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const first = activeIngredients[0];
                    if (!first) return;
                    setPoItems((prev) => [
                      ...prev,
                      {
                        ingredientId: first.id,
                        ingredientName: first.nameLo || first.name,
                        purchaseUnit: first.purchaseUnit,
                        conversionFactor: first.conversionFactor,
                        orderedQty: 1,
                        receivedQty: 0,
                        unitPrice: Math.round(first.wacCostPerBaseUnit * first.conversionFactor),
                      },
                    ]);
                  }}
                  className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  + {lang === 'lo' ? 'ເພີ່ມລາຍການ' : 'Add Line'}
                </button>
              </div>
            </div>
            {poItems.map((it, idx) => {
              const hasReceived = it.receivedQty > 0;
              const alertItem = consolidatedAlerts.toBuyIngredients.find((x) => x.ingredient.id === it.ingredientId);
              const unitLabel = alertItem
                ? formatBaseUnitLabel(alertItem.ingredient.baseUnit, lang, `${alertItem.ingredient.nameLo} ${alertItem.ingredient.name}`)
                : '';
              return (
                <div key={idx} className="bg-[#FAF7F2] p-2 rounded-lg space-y-1">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={it.ingredientId}
                      disabled={hasReceived}
                      onChange={(e) => {
                        const ing = ingredients.find((x) => x.id === e.target.value);
                        if (!ing) return;
                        setPoItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? {
                                  ...row,
                                  ingredientId: ing.id,
                                  ingredientName: ing.nameLo || ing.name,
                                  purchaseUnit: ing.purchaseUnit,
                                  conversionFactor: ing.conversionFactor,
                                  unitPrice: Math.round(ing.wacCostPerBaseUnit * ing.conversionFactor),
                                }
                              : row,
                          ),
                        );
                      }}
                      className="col-span-5 h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs disabled:bg-[#FAF7F2]"
                    >
                      {activeIngredients.map((ing) => (
                        <option key={ing.id} value={ing.id}>
                          {lang === 'lo' ? ing.nameLo : ing.name} ({ing.purchaseUnit})
                        </option>
                      ))}
                      {!activeIngredients.some((ing) => ing.id === it.ingredientId) && (
                        <option value={it.ingredientId}>
                          {it.ingredientName} ({it.purchaseUnit})
                        </option>
                      )}
                    </select>
                    <div className="col-span-3">
                      <FormattedNumberInput
                        min={it.receivedQty || 0}
                        value={it.orderedQty}
                        onValueChange={(v) =>
                          setPoItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, orderedQty: Math.max(r.receivedQty || 0, Number(v) || 0) } : r,
                            ),
                          )
                        }
                        className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                      />
                    </div>
                    <div className="col-span-3">
                      <FormattedNumberInput
                        value={it.unitPrice}
                        onValueChange={(v) =>
                          setPoItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unitPrice: Number(v) || 0 } : r)))
                        }
                        className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={hasReceived || poItems.length <= 1}
                      onClick={() => setPoItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-red-600 font-bold text-xs cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      ×
                    </button>
                  </div>
                  {alertItem && (
                    <div className="text-[10px] text-[#526056] font-mono-num px-1">
                      {lang === 'lo'
                        ? `ຕ້ອງຊື້ +${alertItem.toBuyBase.toLocaleString()} ${unitLabel} (ຕ້ອງການ/ມື້ ${Math.ceil(alertItem.dailyTargetBase).toLocaleString()} ${unitLabel}${alertItem.menuCount > 0 ? ` · ລວມ ${alertItem.menuCount} ເມນູ` : ''})`
                        : `Need +${alertItem.toBuyBase.toLocaleString()} ${unitLabel} (Daily ${Math.ceil(alertItem.dailyTargetBase).toLocaleString()} ${unitLabel}${alertItem.menuCount > 0 ? ` · ${alertItem.menuCount} menus` : ''})`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[#E5DFD3]">
            <div className="text-sm font-bold font-mono-num">
              {lang === 'lo' ? 'ລວມ:' : 'Total:'}{' '}
              {formatMoney(
                poItems.reduce((s, i) => s + i.orderedQty * i.unitPrice, 0),
                settings.baseCurrency,
              )}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPoModalOpen(false);
                  setEditingPo(null);
                }}
                className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold cursor-pointer"
              >
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer">
                {editingPo ? (lang === 'lo' ? 'ບັນທຶກການດັດແກ້' : 'Save Changes') : (lang === 'lo' ? 'ສ້າງ PO' : 'Create PO')}
              </button>
            </div>
          </div>
        </form>
      </DraggableModal>

      {/* Partial/Full Goods Receipt Modal */}
      <DraggableModal
        open={Boolean(receivingPo)}
        onClose={() => setReceivingPo(null)}
        maxWidthClass="max-w-xl"
        title={lang === 'lo' ? `ຮັບສິນຄ້າເຂົ້າສາງ (${receivingPo?.poNumber})` : `Receive Goods (${receivingPo?.poNumber})`}
      >
        {receivingPo && (
          <form onSubmit={handleReceiveSubmit} className="space-y-4">
            <p className="text-xs text-[#526056]">
              {lang === 'lo'
                ? 'ສາມາດຮັບສິນຄ້າບາງສ່ວນໄດ້. ລະບົບຈະເພີ່ມສາງ, ປັບຕົ້ນທຶນ WAC ແລະ ບັນທຶກໜີ້ຕາມຈຳນວນທີ່ຮັບຈິງ.'
                : 'Supports partial receiving. Stock, WAC, and supplier payable increase only by actually received quantities.'}
            </p>
            <div className="space-y-2">
              {receivingPo.items.map((item) => {
                const rem = Math.max(0, item.orderedQty - item.receivedQty);
                const state = receiveLines[item.ingredientId] || { qtyReceived: 0, unitPrice: item.unitPrice, expiryDate: '' };
                return (
                  <div key={item.ingredientId} className="bg-[#FAF7F2] border border-[#E5DFD3] rounded-lg p-3 space-y-2">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>
                        {(() => {
                          const ing = ingredients.find((x) => x.id === item.ingredientId);
                          return ing ? (lang === 'lo' ? ing.nameLo : ing.name) : item.ingredientName;
                        })()}
                      </span>
                      <span className="font-mono-num text-[#526056]">
                        {lang === 'lo' ? 'ຄ້າງຮັບ:' : 'Remaining:'} {rem} {item.purchaseUnit}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] text-[#526056]">{lang === 'lo' ? 'ຮັບຈິງ' : 'Qty Received'}</label>
                        <FormattedNumberInput
                          allowDecimal
                          max={rem}
                          value={state.qtyReceived}
                          onValueChange={(v) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [item.ingredientId]: { ...state, qtyReceived: Number(v) || 0 },
                            }))
                          }
                          className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#526056]">{lang === 'lo' ? 'ລາຄາ/ໜ່ວຍຊື້' : 'Unit Price'}</label>
                        <FormattedNumberInput
                          value={state.unitPrice}
                          onValueChange={(v) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [item.ingredientId]: { ...state, unitPrice: Number(v) || 0 },
                            }))
                          }
                          className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-[#526056]">{lang === 'lo' ? 'ໝົດອາຍຸ' : 'Expiry'}</label>
                        <input
                          type="date"
                          value={state.expiryDate}
                          onChange={(e) =>
                            setReceiveLines((prev) => ({
                              ...prev,
                              [item.ingredientId]: { ...state, expiryDate: e.target.value },
                            }))
                          }
                          className="w-full h-8 px-2 rounded border border-[#E5DFD3] bg-white text-xs"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <input
              type="text"
              value={receiveNote}
              onChange={(e) => setReceiveNote(e.target.value)}
              placeholder={lang === 'lo' ? 'ໝາຍເຫດການຮັບສິນຄ້າ...' : 'Receipt note...'}
              className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-xs"
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setReceivingPo(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ຢືນຢັນຮັບສິນຄ້າ' : 'Confirm Goods Receipt'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Pay Supplier Modal */}
      <DraggableModal
        open={Boolean(payingPo)}
        onClose={() => setPayingPo(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? `ຊຳລະໜີ້ຜູ້ສະໜອງ (${payingPo?.poNumber})` : `Pay Supplier (${payingPo?.poNumber})`}
      >
        {payingPo && (
          <form onSubmit={handlePaySubmit} className="space-y-3">
            <div className="text-xs text-[#526056]">
              {payingPo.supplierName} · {lang === 'lo' ? 'ຄ້າງຈ່າຍ:' : 'Due:'}{' '}
              <span className="font-mono-num font-bold text-amber-700">
                {formatMoney(Math.max(0, payingPo.receivedAmount - payingPo.paidAmount), settings.baseCurrency)}
              </span>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ' : 'Pay From Account'}</label>
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm bg-white"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {lang === 'lo' ? a.nameLo : a.name} ({formatMoney(a.balance, a.currency)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຈຳນວນເງິນທີ່ຈ່າຍ' : 'Payment Amount'}</label>
              <FormattedNumberInput
                value={payAmount}
                onValueChange={(v) => setPayAmount(Number(v) || 0)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setPayingPo(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກການຈ່າຍເງິນ' : 'Record Payment'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Supplier Edit Modal */}
      <DraggableModal
        open={Boolean(editingSup)}
        onClose={() => setEditingSup(null)}
        maxWidthClass="max-w-md"
        title={lang === 'lo' ? 'ຂໍ້ມູນຜູ້ສະໜອງ' : 'Supplier Details'}
      >
        {editingSup && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await saveSupplier(editingSup);
              setEditingSup(null);
            }}
            className="space-y-3"
          >
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ຊື່ຜູ້ສະໜອງ' : 'Name'}</label>
              <input
                type="text"
                required
                value={editingSup.name}
                onChange={(e) => setEditingSup({ ...editingSup, name: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ເບີໂທ' : 'Phone'}</label>
              <input
                type="text"
                value={editingSup.phone || ''}
                onChange={(e) => setEditingSup({ ...editingSup, phone: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#526056] mb-1">{lang === 'lo' ? 'ທີ່ຢູ່' : 'Address'}</label>
              <input
                type="text"
                value={editingSup.address || ''}
                onChange={(e) => setEditingSup({ ...editingSup, address: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-[#E5DFD3] text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#E5DFD3]">
              <button type="button" onClick={() => setEditingSup(null)} className="px-4 py-2 rounded-lg border border-[#E5DFD3] text-xs font-semibold">
                {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-[#14532D] text-white text-xs font-semibold">
                {lang === 'lo' ? 'ບັນທຶກ' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Archived PO & Suppliers History Modal */}
      <DraggableModal
        open={showArchiveModal}
        onClose={() => setShowArchiveModal(false)}
        maxWidthClass="max-w-2xl"
        title={lang === 'lo' ? `ແຟ້ມປະຫວັດຈັດຊື້ & ຜູ້ສະໜອງ (${totalArchivedCount})` : `Archived POs & Suppliers (${totalArchivedCount})`}
        subtitle={
          lang === 'lo'
            ? 'ລາຍການໃບສັ່ງຊື້ ແລະ ຜູ້ສະໜອງທີ່ຖືກລຶບຈະຖືກເກັບໄວ້ທີ່ນີ້ ແລະ ສາມາດກູ້ຄືນໄດ້'
            : 'Archived purchase orders and suppliers are kept here and can be restored anytime'
        }
      >
        <div className="space-y-4">
          <div className="inline-flex surface-soft rounded-xl p-1">
            <button
              type="button"
              onClick={() => setArchiveTab('pos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                archiveTab === 'pos' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
              }`}
            >
              {lang === 'lo' ? `ໃບສັ່ງຊື້ PO (${archivedPOs.length})` : `Purchase Orders (${archivedPOs.length})`}
            </button>
            <button
              type="button"
              onClick={() => setArchiveTab('suppliers')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                archiveTab === 'suppliers' ? 'btn-primary-grad text-white shadow-sm' : 'text-[#526056]'
              }`}
            >
              {lang === 'lo' ? `ຜູ້ສະໜອງ (${archivedSuppliers.length})` : `Suppliers (${archivedSuppliers.length})`}
            </button>
          </div>

          {archiveTab === 'pos' ? (
            archivedPOs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#526056] bg-[#FAF7F2] rounded-xl border border-[#E5DFD3]">
                {lang === 'lo' ? 'ຍັງບໍ່ມີໃບສັ່ງຊື້ PO ໃນແຟ້ມປະຫວັດ.' : 'No archived purchase orders.'}
              </div>
            ) : (
              <div className="border border-[#E5DFD3] rounded-xl overflow-x-auto max-h-[55vh] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-[#526056]">
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ເລກ PO / ຜູ້ສະໜອງ' : 'PO # / Supplier'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ມູນຄ່າ' : 'Total'}</th>
                      <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ວັນທີລຶບ' : 'Archived'}</th>
                      <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {archivedPOs.map((po) => (
                      <tr key={po.id} className="border-b border-[#E5DFD3] last:border-0">
                        <td className="px-3 py-2.5">
                          <div className="font-mono-num font-bold text-[#1A241E]">{po.poNumber}</div>
                          <div className="text-[#526056]">{po.supplierName}</div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono-num font-semibold">
                          {formatMoney(po.totalAmount, settings.baseCurrency)}
                        </td>
                        <td className="px-3 py-2.5 font-mono-num text-[#526056]">
                          {po.archivedAtMs ? formatDateDMY(toLocalYMD(po.archivedAtMs)) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {(canCreate || canDelete) && (
                              <button
                                type="button"
                                onClick={() => void archivePurchaseOrder(po.id, false)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] font-semibold hover:bg-emerald-100 cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{lang === 'lo' ? 'ກູ້ຄືນ' : 'Restore'}</span>
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: lang === 'lo' ? 'ຢືນຢັນລຶບຖາວອນ' : 'Permanent Delete',
                                    message: lang === 'lo' ? `ຕ້ອງການລຶບ ${po.poNumber} ຖາວອນຫຼືບໍ່?` : `Permanently delete ${po.poNumber}?`,
                                    confirmLabel: lang === 'lo' ? 'ລຶບຖາວອນ' : 'Delete Forever',
                                    danger: true,
                                  });
                                  if (ok) await deletePurchaseOrderPermanent(po.id);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 font-semibold hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{lang === 'lo' ? 'ລຶບຖາວອນ' : 'Delete'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : archivedSuppliers.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#526056] bg-[#FAF7F2] rounded-xl border border-[#E5DFD3]">
              {lang === 'lo' ? 'ຍັງບໍ່ມີຜູ້ສະໜອງໃນແຟ້ມປະຫວັດ.' : 'No archived suppliers.'}
            </div>
          ) : (
            <div className="border border-[#E5DFD3] rounded-xl overflow-x-auto max-h-[55vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#FAF7F2] border-b border-[#E5DFD3] text-[#526056]">
                    <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຜູ້ສະໜອງ' : 'Supplier'}</th>
                    <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ໜີ້ຄ້າງຈ່າຍ' : 'Balance Due'}</th>
                    <th className="text-left px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ວັນທີລຶບ' : 'Archived'}</th>
                    <th className="text-right px-3 py-2.5 font-semibold">{lang === 'lo' ? 'ຈັດການ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {archivedSuppliers.map((s) => (
                    <tr key={s.id} className="border-b border-[#E5DFD3] last:border-0">
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#1A241E]">{s.name}</div>
                        <div className="text-[#526056]">{s.phone || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-num font-semibold text-amber-700">
                        {formatMoney(s.balanceDue, settings.baseCurrency)}
                      </td>
                      <td className="px-3 py-2.5 font-mono-num text-[#526056]">
                        {s.archivedAtMs ? formatDateDMY(toLocalYMD(s.archivedAtMs)) : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {(canCreate || canDelete) && (
                            <button
                              type="button"
                              onClick={() => void archiveSupplier(s.id, false)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] font-semibold hover:bg-emerald-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ກູ້ຄືນ' : 'Restore'}</span>
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: lang === 'lo' ? 'ຢືນຢັນລຶບຖາວອນ' : 'Permanent Delete',
                                  message: lang === 'lo' ? `ຕ້ອງການລຶບ "${s.name}" ຖາວອນຫຼືບໍ່?` : `Permanently delete "${s.name}"?`,
                                  confirmLabel: lang === 'lo' ? 'ລຶບຖາວອນ' : 'Delete Forever',
                                  danger: true,
                                });
                                if (ok) await deleteSupplierPermanent(s.id);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 text-red-700 font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>{lang === 'lo' ? 'ລຶບຖາວອນ' : 'Delete'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </DraggableModal>
    </div>
  );
}
