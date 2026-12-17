import { useEffect, useRef } from 'react';
import { AlertTriangle, ShieldAlert, Trash2, X } from 'lucide-react';

export interface ConfirmDeleteDetailItem {
  label: string;
  value: string;
  highlight?: boolean;
}

interface ConfirmDeleteModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  entityLabel?: string;
  itemName: string;
  description: string;
  impactWarning?: string;
  details?: ConfirmDeleteDetailItem[];
  severity?: 'critical' | 'standard';
  confirmLabel?: string;
  isConfirming?: boolean;
  errorMessage?: string | null;
}

export function ConfirmDeleteModal({
  open,
  onClose,
  onConfirm,
  title,
  entityLabel = 'Registro Boutique',
  itemName,
  description,
  impactWarning,
  details = [],
  severity = 'standard',
  confirmLabel = 'Confirmar Exclusão',
  isConfirming = false,
  errorMessage = null,
}: ConfirmDeleteModalProps) {
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    cancelBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isConfirming, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-[#111114] border border-red-900/60 rounded-2xl max-w-md w-full overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-5 border-b border-zinc-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-950/60 border border-red-800/50 text-red-400 flex items-center justify-center shrink-0">
              {severity === 'critical' ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-red-400">
                {entityLabel}
              </p>
              <h3 className="font-display text-base font-bold text-white mt-0.5">{title}</h3>
            </div>
          </div>
          <button
            type="button"
            disabled={isConfirming}
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg"
            aria-label="Fechar confirmação"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-zinc-300 leading-relaxed">{description}</p>
          <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-3.5 space-y-2">
            <div className="font-semibold text-white">{itemName}</div>
            {details.map((d) => (
              <div key={d.label} className="flex items-center justify-between gap-2 text-zinc-400">
                <span>{d.label}</span>
                <span
                  className={`font-mono font-semibold ${
                    d.highlight ? 'text-red-400' : 'text-zinc-200'
                  }`}
                >
                  {d.value}
                </span>
              </div>
            ))}
          </div>

          {impactWarning && (
            <div className="bg-red-950/35 border border-red-800/40 rounded-lg p-3 text-red-300 leading-relaxed">
              {impactWarning}
            </div>
          )}

          {errorMessage && (
            <div className="bg-red-950/60 border border-red-700 rounded-lg p-2.5 text-red-200">
              {errorMessage}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              ref={cancelBtnRef}
              type="button"
              disabled={isConfirming}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={isConfirming}
              onClick={onConfirm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {isConfirming ? 'Excluindo...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
