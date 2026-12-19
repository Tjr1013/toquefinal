import React, { useEffect, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import { UserProfile } from '../types/finance';

interface BoutiqueSettingsModalProps {
  open: boolean;
  profile: UserProfile | null;
  onClose: () => void;
  onSave: (data: Partial<UserProfile>) => Promise<void>;
}

export const BoutiqueSettingsModal: React.FC<BoutiqueSettingsModalProps> = ({
  open,
  profile,
  onClose,
  onSave,
}) => {
  const [businessName, setBusinessName] = useState(profile?.businessName ?? 'Toque Final Boutique');
  const [storeWhatsappNumber, setStoreWhatsappNumber] = useState(profile?.storeWhatsappNumber ?? '');
  const [storeMonthlyHours, setStoreMonthlyHours] = useState(String(profile?.storeMonthlyHours ?? 176));
  const [monthlyRevenueGoal, setMonthlyRevenueGoal] = useState(String(profile?.monthlyRevenueGoal ?? 45000));
  const [defaultInterestRate, setDefaultInterestRate] = useState(String(profile?.defaultInterestRate ?? 2.0));
  const [alertMinDays, setAlertMinDays] = useState(String(profile?.alertMinDays ?? 30));
  const [alertMaxDays, setAlertMaxDays] = useState(String(profile?.alertMaxDays ?? 45));
  const [defaultCardFeePercent, setDefaultCardFeePercent] = useState(String(profile?.defaultCardFeePercent ?? 3.5));
  const [defaultTaxPercent, setDefaultTaxPercent] = useState(String(profile?.defaultTaxPercent ?? 6.0));
  const [defaultCommissionPercent, setDefaultCommissionPercent] = useState(String(profile?.defaultCommissionPercent ?? 5.0));
  const [defaultDesiredMarginPercent, setDefaultDesiredMarginPercent] = useState(String(profile?.defaultDesiredMarginPercent ?? 35.0));
  const [autoBackupReminderDays, setAutoBackupReminderDays] = useState(String(profile?.autoBackupReminderDays ?? 7));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBusinessName(profile?.businessName ?? 'Toque Final Boutique');
    setStoreWhatsappNumber(profile?.storeWhatsappNumber ?? '');
    setStoreMonthlyHours(String(profile?.storeMonthlyHours ?? 176));
    setMonthlyRevenueGoal(String(profile?.monthlyRevenueGoal ?? 45000));
    setDefaultInterestRate(String(profile?.defaultInterestRate ?? 2.0));
    setAlertMinDays(String(profile?.alertMinDays ?? 30));
    setAlertMaxDays(String(profile?.alertMaxDays ?? 45));
    setDefaultCardFeePercent(String(profile?.defaultCardFeePercent ?? 3.5));
    setDefaultTaxPercent(String(profile?.defaultTaxPercent ?? 6.0));
    setDefaultCommissionPercent(String(profile?.defaultCommissionPercent ?? 5.0));
    setDefaultDesiredMarginPercent(String(profile?.defaultDesiredMarginPercent ?? 35.0));
    setAutoBackupReminderDays(String(profile?.autoBackupReminderDays ?? 7));
  }, [open, profile]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        businessName: businessName.trim() || 'Toque Final Boutique',
        storeWhatsappNumber: storeWhatsappNumber.trim(),
        storeMonthlyHours: Math.max(1, Math.min(744, Number(storeMonthlyHours) || 176)),
        monthlyRevenueGoal: Math.max(100, Number(monthlyRevenueGoal) || 45000),
        defaultInterestRate: Math.max(0, Number(defaultInterestRate) || 0),
        alertMinDays: Math.max(1, Math.round(Number(alertMinDays) || 30)),
        alertMaxDays: Math.max(2, Math.round(Number(alertMaxDays) || 45)),
        defaultCardFeePercent: Math.max(0, Number(defaultCardFeePercent) || 0),
        defaultTaxPercent: Math.max(0, Number(defaultTaxPercent) || 0),
        defaultCommissionPercent: Math.max(0, Number(defaultCommissionPercent) || 0),
        defaultDesiredMarginPercent: Math.max(0, Number(defaultDesiredMarginPercent) || 35),
        autoBackupReminderDays: Math.max(1, Math.round(Number(autoBackupReminderDays) || 7)),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#111114] border border-amber-500/35 rounded-2xl w-full max-w-2xl p-6 my-8">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <Settings2 className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="font-display text-base font-bold text-white">
                Configurações Gerais da Boutique
              </h3>
              <p className="text-xs text-zinc-400">
                Parâmetros comerciais, juros de promissórias, precificação, metas e governança
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-zinc-400 hover:text-white rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Nome da Loja / Boutique</label>
              <input
                type="text"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">WhatsApp Oficial da Loja</label>
              <input
                type="text"
                value={storeWhatsappNumber}
                onChange={(e) => setStoreWhatsappNumber(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Horas Loja / Mês</label>
              <input
                type="number"
                min={1}
                max={744}
                value={storeMonthlyHours}
                onChange={(e) => setStoreMonthlyHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Meta Mensal (R$)</label>
              <input
                type="number"
                step="500"
                min={100}
                value={monthlyRevenueGoal}
                onChange={(e) => setMonthlyRevenueGoal(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Lembrete Backup / Auditoria (dias)</label>
              <input
                type="number"
                min={1}
                max={90}
                value={autoBackupReminderDays}
                onChange={(e) => setAutoBackupReminderDays(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Juros Padrão (%/mês)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={defaultInterestRate}
                onChange={(e) => setDefaultInterestRate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Alerta Início (dias)</label>
              <input
                type="number"
                min={1}
                value={alertMinDays}
                onChange={(e) => setAlertMinDays(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Alerta Limite (dias)</label>
              <input
                type="number"
                min={2}
                value={alertMaxDays}
                onChange={(e) => setAlertMaxDays(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Taxa Cartão (%)</label>
              <input
                type="number"
                step="0.5"
                value={defaultCardFeePercent}
                onChange={(e) => setDefaultCardFeePercent(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Imposto (%)</label>
              <input
                type="number"
                step="0.5"
                value={defaultTaxPercent}
                onChange={(e) => setDefaultTaxPercent(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Comissão (%)</label>
              <input
                type="number"
                step="0.5"
                value={defaultCommissionPercent}
                onChange={(e) => setDefaultCommissionPercent(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Margem Alvo (%)</label>
              <input
                type="number"
                step="1"
                value={defaultDesiredMarginPercent}
                onChange={(e) => setDefaultDesiredMarginPercent(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Salvando...' : 'Salvar Parâmetros'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
