import { useState } from 'react';
import { CheckCircle2, Printer } from 'lucide-react';
import { labelExpenseCategory, labelOrderType, labelPayrollStatus, labelStation, labelTableName } from '../constants/i18n';
import { useCafe } from '../context/CafeContext';
import { formatDateDMY, formatDateTime, formatMoney } from '../utils/cafeMath';
import { DraggableModal } from './DraggableModal';

export function PrintModal() {
  const { printModal, setPrintModal, settings, branches, lang } = useCafe();
  const [completing, setCompleting] = useState(false);
  if (!printModal) return null;

  const branch =
    printModal.branch ||
    branches.find(
      (b) =>
        b.id ===
        (printModal.order?.branchId ||
          printModal.ticket?.branchId ||
          printModal.payroll?.branchId ||
          printModal.expense?.branchId),
    );
  const bizName = lang === 'lo' ? settings.businessNameLo || settings.businessName : settings.businessName;
  const branchName = lang === 'lo' ? branch?.nameLo || branch?.name : branch?.name || branch?.nameLo;
  const receiptWidth = settings.printerConfig?.receiptWidth === '58mm' ? '58mm' : '80mm';
  const thermalWidthClass = receiptWidth === '58mm' ? 'max-w-[215px] print:max-w-[54mm] text-[11px]' : 'max-w-[300px] print:max-w-[76mm]';

  const handleConfirmComplete = async (withPrint: boolean) => {
    if (withPrint) {
      window.print();
    }
    if (!printModal.onCompleteReceipt) return;
    setCompleting(true);
    try {
      await printModal.onCompleteReceipt();
      setPrintModal(null);
    } finally {
      setCompleting(false);
    }
  };

  return (
    <DraggableModal
      open={Boolean(printModal)}
      onClose={() => setPrintModal(null)}
      maxWidthClass="max-w-md"
      zIndexClass="z-[75]"
      title={printModal.title}
      headerActions={
        <div className="flex items-center gap-1.5 no-print">
          <button
            type="button"
            disabled={completing}
            onClick={() => (printModal.onCompleteReceipt ? void handleConfirmComplete(true) : window.print())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#14532D] text-white text-xs font-semibold hover:bg-[#166534] cursor-pointer disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" />
            {printModal.onCompleteReceipt
              ? lang === 'lo'
                ? 'ພິມ & ສຳເລັດບິນ'
                : 'Print & Finish'
              : lang === 'lo'
                ? 'ພິມອອກ'
                : 'Print'}
          </button>
          {printModal.onCompleteReceipt && (
            <button
              type="button"
              disabled={completing}
              onClick={() => void handleConfirmComplete(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 text-[#14532D] text-xs font-bold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {printModal.completeReceiptLabel ||
                (lang === 'lo' ? 'ອອກບິນຮັບເງິນແລ້ວ' : 'Receipt Issued')}
            </button>
          )}
        </div>
      }
    >
      <div className="print-only-container font-mono-num text-xs text-black space-y-3">
        {/* Thermal Receipt or Pre-payment Statement */}
        {(printModal.kind === 'receipt' || printModal.kind === 'statement') && printModal.order && (
          <div className={`${thermalWidthClass} mx-auto space-y-2.5`}>
            <div className="text-center border-b border-dashed border-neutral-400 pb-2">
              <div className="text-sm font-bold">{bizName}</div>
              <div className="text-[11px]">{branchName}</div>
              {branch?.phone && (
                <div className="text-[11px]">
                  {lang === 'lo' ? 'ໂທ:' : 'Tel:'} {branch.phone}
                </div>
              )}
              {printModal.kind === 'statement' && (
                <div className="mt-1 inline-block px-2 py-0.5 border border-black rounded text-[11px] font-bold uppercase tracking-wide">
                  {lang === 'lo'
                    ? 'ໃບບິນຕົວຢ່າງ · ກວດກ່ອນຊຳລະ (ຍັງບໍ່ແມ່ນໃບຮັບເງິນ)'
                    : 'PRE-PAYMENT CHECK (NOT A RECEIPT)'}
                </div>
              )}
              {printModal.order.status === 'cancelled' && (
                <div className="mt-1 inline-block px-2 py-0.5 border border-red-600 text-red-700 rounded text-[11px] font-bold uppercase">
                  {lang === 'lo' ? 'ບິນຖືກຍົກເລີກ (VOIDED)' : 'VOIDED BILL'}
                </div>
              )}
            </div>

            <div className="flex justify-between text-[11px]">
              <span>#{printModal.order.orderNumber}</span>
              <span>{new Date(printModal.order.createdAtMs).toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-[11px] border-b border-dashed border-neutral-400 pb-2">
              <span>
                {printModal.order.tableName
                  ? labelTableName(lang, printModal.order.tableName)
                  : labelOrderType(lang, printModal.order.orderType)}
              </span>
              <span>{printModal.order.currency}</span>
            </div>

            {printModal.order.paymentStatus === 'credit' && (
              <div className="text-[11px] border border-dashed border-neutral-500 rounded px-2 py-1 space-y-0.5">
                <div className="font-bold">
                  {lang === 'lo' ? '📋 ບິນຕິດໜີ້ / ຈ່າຍພາຍຫຼັງ' : '📋 CREDIT / PAY LATER BILL'}
                </div>
                <div>
                  {lang === 'lo' ? 'ລູກຄ້າ:' : 'Customer:'} {printModal.order.creditCustomerName || printModal.order.customerName || '—'}
                  {printModal.order.creditCustomerPhone ? ` (${printModal.order.creditCustomerPhone})` : ''}
                </div>
                {printModal.order.creditDueDate && (
                  <div>
                    {lang === 'lo' ? 'ກຳນົດຊຳລະ:' : 'Due Date:'} {formatDateDMY(printModal.order.creditDueDate)}
                  </div>
                )}
                {printModal.order.creditNote && (
                  <div className="text-[10px] text-neutral-600">{printModal.order.creditNote}</div>
                )}
              </div>
            )}

            {printModal.order.paidByTableName && (
              <div className="text-[11px] font-bold text-center border border-dashed border-neutral-500 rounded px-2 py-1">
                {lang === 'lo'
                  ? `🎁 ກິນຟຣີ · ຈ່າຍໂດຍ: ${labelTableName(lang, printModal.order.paidByTableName)}`
                  : `🎁 Sponsored · Paid by: ${labelTableName(lang, printModal.order.paidByTableName)}`}
              </div>
            )}

            <div className="space-y-1.5 border-b border-dashed border-neutral-400 pb-2">
              {printModal.order.items
                .filter((i) => !i.voided)
                .map((item) => (
                  <div key={item.lineId}>
                    <div className="flex justify-between">
                      <span>
                        {item.qty}x {lang === 'lo' ? item.nameLo : item.name}
                        {item.isAddOn ? ` (${lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'Add-on'})` : ''}
                      </span>
                      <span>
                        {formatMoney(item.qty * (item.unitPrice + item.modifierDelta), printModal.order!.currency)}
                      </span>
                    </div>
                    {item.modifiers.length > 0 && (
                      <div className="text-[10px] text-neutral-600 pl-3">
                        + {item.modifiers.map((m) => m.optionName).join(', ')}
                      </div>
                    )}
                    {item.giftedToTableNames && item.giftedToTableNames.length > 0 && (
                      <div className="text-[10px] font-semibold pl-3">
                        🎁 {lang === 'lo' ? 'ມອບໃຫ້:' : 'Gift to:'} {item.giftedToTableNames.join(', ')}
                      </div>
                    )}
                    {item.note && <div className="text-[10px] text-neutral-600 pl-3">* {item.note}</div>}
                  </div>
                ))}
            </div>

            {(() => {
              const ord = printModal.order!;
              const promoDisc = ord.promoDiscountAmount || 0;
              const manualDisc = Math.max(0, (ord.discountAmount || 0) - promoDisc);
              const totalBeforeManual = ord.netTotal + manualDisc;
              return (
                <div className="space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span>{lang === 'lo' ? 'ລວມຍ່ອຍ' : 'Subtotal'}</span>
                    <span>{formatMoney(ord.subtotal, ord.currency)}</span>
                  </div>
                  {promoDisc > 0 && (
                    <div className="flex justify-between">
                      <span>
                        {lang === 'lo' ? 'ສ່ວນຫຼຸດໂປຣໂມຊັ້ນ' : 'Promo Discount'}
                        {ord.promotionName ? ` (${ord.promotionName})` : ''}
                      </span>
                      <span>-{formatMoney(promoDisc, ord.currency)}</span>
                    </div>
                  )}
                  {ord.serviceChargeAmount > 0 && (
                    <div className="flex justify-between">
                      <span>{lang === 'lo' ? 'ຄ່າບໍລິການ' : 'Service Charge'}</span>
                      <span>{formatMoney(ord.serviceChargeAmount, ord.currency)}</span>
                    </div>
                  )}
                  {ord.taxAmount > 0 && (
                    <div className="flex justify-between">
                      <span>{lang === 'lo' ? 'ອາກອນ VAT' : 'VAT / Tax'}</span>
                      <span>{formatMoney(ord.taxAmount, ord.currency)}</span>
                    </div>
                  )}
                  {manualDisc > 0 && (
                    <>
                      <div className="flex justify-between border-t border-dashed border-neutral-300 pt-1">
                        <span>{lang === 'lo' ? 'ລວມຍອດສຸດທິ' : 'Total (Incl. Tax)'}</span>
                        <span>{formatMoney(totalBeforeManual, ord.currency)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{lang === 'lo' ? 'ສ່ວນຫຼຸດເພີ່ມເຕີມ' : 'Extra Discount'}</span>
                        <span>-{formatMoney(manualDisc, ord.currency)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-sm font-bold border-t border-neutral-400 pt-1">
                    <span>{lang === 'lo' ? 'ຍອດຈ່າຍຈິງ' : 'Net Payable'}</span>
                    <span>{formatMoney(ord.netTotal, ord.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{lang === 'lo' ? 'ຮັບເງິນແລ້ວ' : 'Paid'}</span>
                    <span>{formatMoney(ord.paidAmount, ord.currency)}</span>
                  </div>
                  {ord.dueAmount > 0 && (
                    <div className="flex justify-between font-bold">
                      <span>{lang === 'lo' ? 'ຍອດຄ້າງ' : 'Balance Due'}</span>
                      <span>{formatMoney(ord.dueAmount, ord.currency)}</span>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="text-center border-t border-dashed border-neutral-400 pt-2 text-[10px]">
              {settings.receiptFooter}
            </div>
          </div>
        )}

        {/* Kitchen / Bar Ticket */}
        {printModal.kind === 'kitchen_ticket' && printModal.ticket && (
          <div className={`${thermalWidthClass} mx-auto space-y-2.5`}>
            <div className="text-center border-b-2 border-black pb-2">
              <div className="text-base font-bold uppercase">
                {lang === 'lo'
                  ? `ໃບອໍເດີ · ${labelStation(lang, printModal.ticket.station)}`
                  : `${labelStation(lang, printModal.ticket.station)} TICKET`}
                {printModal.ticket.items.some((i) => i.isAddOn)
                  ? ` · ${lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'ADD-ON'}`
                  : ''}
              </div>
              <div className="text-xs">
                {printModal.ticket.ticketNumber} · {printModal.ticket.orderNumber}
              </div>
            </div>
            <div className="flex justify-between font-bold text-sm border-b border-dashed border-neutral-400 pb-2">
              <span>{labelTableName(lang, printModal.ticket.tableName)}</span>
              <span>{new Date(printModal.ticket.createdAtMs).toLocaleTimeString()}</span>
            </div>
            <div className="space-y-2">
              {printModal.ticket.items.map((it, idx) => (
                <div key={idx} className="border-b border-neutral-200 pb-1.5">
                  <div className="text-sm font-bold">
                    {it.qty}x {lang === 'lo' ? it.nameLo || it.name : it.name}
                    {it.isAddOn ? ` [${lang === 'lo' ? 'ສັ່ງເພີ່ມ' : 'ADD-ON'}]` : ''}
                  </div>
                  {it.modifiersText && <div className="text-xs pl-3">+ {it.modifiersText}</div>}
                  {it.note && (
                    <div className="text-xs pl-3 font-semibold">
                      {lang === 'lo' ? 'ໝາຍເຫດ:' : 'NOTE:'} {it.note}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Payslip */}
        {printModal.kind === 'payslip' && printModal.payroll && (
          <div className="space-y-3 p-2">
            <div className="text-center border-b border-neutral-400 pb-2">
              <div className="text-sm font-bold">
                {bizName} — {lang === 'lo' ? 'ໃບເບີກເງິນເດືອນ' : 'PAYSLIP'}
              </div>
              <div className="text-xs">
                {branchName} · {lang === 'lo' ? 'ງວດເດືອນ:' : 'Period:'} {printModal.payroll.period}
                {printModal.payroll.paidDate ? ` · ${lang === 'lo' ? 'ວັນທີຈ່າຍ:' : 'Date:'} ${formatDateDMY(printModal.payroll.paidDate)}` : ''}
              </div>
            </div>
            <div className="flex justify-between text-xs">
              <span>
                {lang === 'lo' ? 'ພະນັກງານ:' : 'Employee:'} {printModal.payroll.employeeName}
              </span>
              <span>
                {lang === 'lo' ? 'ສະຖານະ:' : 'Status:'} {labelPayrollStatus(lang, printModal.payroll.status)}
              </span>
            </div>
            <div className="space-y-1 border-t border-b border-neutral-300 py-2">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ເງິນເດືອນພື້ນຖານ' : 'Base Salary'}</span>
                <span>{formatMoney(printModal.payroll.baseSalary, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>
                  {lang === 'lo' ? 'ຄ່າລ່ວງເວລາ (OT)' : 'OT Pay'}
                  {printModal.payroll.otHours ? ` (${printModal.payroll.otHours} ${lang === 'lo' ? 'ຊມ' : 'hrs'})` : ''}
                </span>
                <span>+{formatMoney(printModal.payroll.otPay, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ໂບນັດ' : 'Bonus'}</span>
                <span>+{formatMoney(printModal.payroll.bonus, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຫັກເງິນລ່ວງໜ້າ' : 'Advance Deducted'}</span>
                <span>-{formatMoney(printModal.payroll.advanceDeducted, settings.baseCurrency)}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຫັກອື່ນໆ' : 'Other Deductions'}</span>
                <span>-{formatMoney(printModal.payroll.otherDeductions, settings.baseCurrency)}</span>
              </div>
            </div>
            <div className="flex justify-between text-sm font-bold">
              <span>{lang === 'lo' ? 'ຮັບສຸດທິ' : 'Net Pay'}</span>
              <span>{formatMoney(printModal.payroll.netPay, settings.baseCurrency)}</span>
            </div>
          </div>
        )}

        {/* Expense Voucher / Receipt */}
        {printModal.kind === 'expense_receipt' && printModal.expense && (
          <div className="max-w-[320px] mx-auto space-y-2.5 p-1">
            <div className="text-center border-b border-dashed border-neutral-400 pb-2">
              <div className="text-sm font-bold">{bizName}</div>
              <div className="text-[11px] font-bold uppercase tracking-wide mt-0.5">
                {lang === 'lo' ? 'ໃບບິນບັນທຶກລາຍຈ່າຍ' : 'EXPENSE VOUCHER'}
              </div>
              {branchName && <div className="text-[11px]">{branchName}</div>}
              {branch?.phone && (
                <div className="text-[11px]">
                  {lang === 'lo' ? 'ໂທ:' : 'Tel:'} {branch.phone}
                </div>
              )}
            </div>

            <div className="space-y-1 text-[11px] border-b border-dashed border-neutral-400 pb-2">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ລະຫັດບິນ:' : 'Voucher ID:'}</span>
                <span className="font-bold">{printModal.expense.id}</span>
              </div>
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ວັນທີຈ່າຍຈິງ:' : 'Paid Date:'}</span>
                <span>
                  {printModal.expense.paidDate
                    ? formatDateDMY(printModal.expense.paidDate)
                    : formatDateTime(printModal.expense.createdAtMs, lang)}
                </span>
              </div>
              {printModal.expense.expenseMonth && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ຈ່າຍຂອງເດືອນ:' : 'Billing Month:'}</span>
                  <span className="font-bold">{printModal.expense.expenseMonth}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ໝວດໝູ່:' : 'Category:'}</span>
                <span className="font-bold">{labelExpenseCategory(lang, printModal.expense.category)}</span>
              </div>
              {printModal.accountName && (
                <div className="flex justify-between">
                  <span>{lang === 'lo' ? 'ຈ່າຍຈາກບັນຊີ:' : 'Paid Account:'}</span>
                  <span>{printModal.accountName}</span>
                </div>
              )}
            </div>

            <div className="space-y-1 border-b border-dashed border-neutral-400 pb-2">
              <div className="text-[11px] text-neutral-600">
                {lang === 'lo' ? 'ລາຍລະອຽດລາຍຈ່າຍ:' : 'Description:'}
              </div>
              <div className="text-xs font-bold">{printModal.expense.description}</div>
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>{lang === 'lo' ? 'ຈຳນວນເງິນທີ່ຈ່າຍ:' : 'Paid Amount:'}</span>
                <span className="font-bold">
                  {formatMoney(printModal.expense.amount, printModal.expense.currency)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold border-t border-neutral-400 pt-1">
                <span>{lang === 'lo' ? 'ມູນຄ່າລວມ (' + settings.baseCurrency + ')' : 'Total (' + settings.baseCurrency + ')'}</span>
                <span>{formatMoney(printModal.expense.baseAmount, settings.baseCurrency)}</span>
              </div>
            </div>

            <div className="pt-4 grid grid-cols-2 gap-4 text-center text-[10px] text-neutral-600">
              <div className="border-t border-neutral-400 pt-1">
                {lang === 'lo' ? 'ຜູ້ບັນທຶກ / ຜູ້ຈ່າຍ' : 'Prepared By'}
              </div>
              <div className="border-t border-neutral-400 pt-1">
                {lang === 'lo' ? 'ຜູ້ອະນຸມັດ' : 'Approved By'}
              </div>
            </div>
          </div>
        )}
      </div>
    </DraggableModal>
  );
}
