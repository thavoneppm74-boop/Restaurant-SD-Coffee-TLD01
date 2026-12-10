import React, { useEffect, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { useCafe } from '../context/CafeContext';
import { formatFirestoreErrorMessage } from '../lib/firebase';
import { DraggableModal } from './DraggableModal';

interface PinVerifyModalProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onSuccess: (pinUsed: string) => void | Promise<void>;
}

export function PinVerifyModal({
  open,
  title,
  description,
  confirmLabel,
  onCancel,
  onSuccess,
}: PinVerifyModalProps) {
  const { lang, settings, isOwner, showToast } = useCafe();
  const [pinInput, setPinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const configuredPin = (settings.managerPin || '').replace(/\D/g, '').trim();

  useEffect(() => {
    if (open) {
      setPinInput('');
      setErrorMsg('');
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const enteredPin = pinInput.replace(/\D/g, '').trim();
    if (configuredPin && enteredPin !== configuredPin) {
      setErrorMsg(lang === 'lo' ? 'ລະຫັດ PIN ບໍ່ຖືກຕ້ອງ ກະລຸນາລອງໃໝ່' : 'Incorrect Manager PIN');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      await onSuccess(enteredPin || (isOwner ? 'owner-override' : 'staff-authorized'));
    } catch (err) {
      const msg = formatFirestoreErrorMessage(err, lang);
      const friendly = lang === 'lo' ? `ດຳເນີນການບໍ່ສຳເລັດ: ${msg}` : `Action failed: ${msg}`;
      setErrorMsg(friendly);
      showToast(friendly, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DraggableModal
      open={open}
      onClose={onCancel}
      maxWidthClass="max-w-sm"
      zIndexClass="z-[90]"
      title={title}
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
          <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold">
              {lang === 'lo' ? 'ຕ້ອງຢືນຢັນລະຫັດ PIN ຜູ້ຈັດການ' : 'Manager PIN Authorization Required'}
            </div>
            {description && <p className="text-[11px] text-amber-900">{description}</p>}
            {!configuredPin && (
              <p className="text-[11px] text-[#14532D] font-semibold">
                {lang === 'lo'
                  ? 'ຍັງບໍ່ໄດ້ຕັ້ງ PIN — ສາມາດຢືນຢັນໄດ້ທັນທີ ຫຼື ໄປຕັ້ງ PIN ໃນໜ້າຕັ້ງຄ່າ.'
                  : 'No PIN set yet — You can authorize directly or set a PIN in Settings.'}
              </p>
            )}
          </div>
        </div>

        {configuredPin && (
          <div>
            <label className="block text-xs font-semibold text-[#526056] mb-1">
              {lang === 'lo' ? 'ໃສ່ລະຫັດ PIN (4-8 ຕົວເລກ)' : 'Enter Manager PIN (4-8 digits)'}
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={8}
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/\D/g, ''));
                setErrorMsg('');
              }}
              placeholder="••••"
              className="w-full h-11 px-3 rounded-xl border border-[#DFD8CA] text-center text-lg font-mono-num tracking-[0.35em] focus:outline-none focus:border-[#14532D]"
            />
          </div>
        )}

        {errorMsg && (
          <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 break-words">
            {errorMsg}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl border border-[#E5DFD3] text-xs font-semibold text-[#526056] hover:bg-[#FAF7F2] cursor-pointer disabled:opacity-50"
          >
            {lang === 'lo' ? 'ຍົກເລີກ' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold hover:bg-[#166534] cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {submitting
                ? lang === 'lo'
                  ? 'ກຳລັງບັນທຶກ...'
                  : 'Saving...'
                : confirmLabel || (lang === 'lo' ? 'ຢືນຢັນ PIN' : 'Authorize')}
            </span>
          </button>
        </div>
      </form>
    </DraggableModal>
  );
}
