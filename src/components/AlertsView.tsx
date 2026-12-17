import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Copy,
  Download,
  MessageCircle,
  SlidersHorizontal,
} from 'lucide-react';
import { FinancialAccount, InstallmentComputed } from '../types/finance';
import { buildWhatsappLink, formatCurrencyBRL, formatDateBR, todayISO } from '../lib/financeEngine';
import { exportAlertsToExcel } from '../lib/excelEngine';
import { buildCollectionMessage } from '../lib/firestoreService';
import {
  getBrowserNotificationPermission,
  requestBrowserNotificationPermission,
  triggerBoutiqueNotification,
} from '../lib/browserNotifications';

interface AlertsViewProps {
  installments: InstallmentComputed[];
  accounts: FinancialAccount[];
  alertMinDays: number;
  alertMaxDays: number;
  defaultInterestRate: number;
  monthlyRevenueGoal: number;
  businessName: string;
  onUpdateAlertWindow: (data: {
    businessName: string;
    defaultInterestRate: number;
    alertMinDays: number;
    alertMaxDays: number;
    monthlyRevenueGoal: number;
  }) => Promise<void>;
  onQuickPay: (
    inst: InstallmentComputed,
    allNoteInsts: InstallmentComputed[],
    paidAmount: number,
    paidDate: string,
    accountId: string
  ) => Promise<void>;
  onLogWhatsapp: (input: {
    clientName: string;
    clientWhatsapp: string;
    category: 'cobranca_30_45';
    message: string;
    relatedId: string;
  }) => Promise<void>;
}

type AlertScope = 'alerta_30_45' | 'critico_45_plus' | 'atraso_1_29' | 'todos_atrasos';

export const AlertsView: React.FC<AlertsViewProps> = ({
  installments,
  accounts,
  alertMinDays,
  alertMaxDays,
  defaultInterestRate,
  monthlyRevenueGoal,
  businessName,
  onUpdateAlertWindow,
  onQuickPay,
  onLogWhatsapp,
}) => {
  const [scope, setScope] = useState<AlertScope>('alerta_30_45');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(false);

  const [minDaysInput, setMinDaysInput] = useState(String(alertMinDays));
  const [maxDaysInput, setMaxDaysInput] = useState(String(alertMaxDays));
  const [rateInput, setRateInput] = useState(String(defaultInterestRate));
  const [goalInput, setGoalInput] = useState(String(monthlyRevenueGoal || 45000));
  const [bizInput, setBizInput] = useState(businessName);
  const [savingConfig, setSavingConfig] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() =>
    getBrowserNotificationPermission()
  );
  const [notifFeedback, setNotifFeedback] = useState<string | null>(null);

  const installmentsByNote = useMemo(() => {
    const map = new Map<string, InstallmentComputed[]>();
    installments.forEach((i) => {
      const arr = map.get(i.noteId) ?? [];
      arr.push(i);
      map.set(i.noteId, arr);
    });
    return map;
  }, [installments]);

  const overdueList = useMemo(() => {
    return installments
      .filter((i) => i.noteStatus !== 'cancelada' && i.daysOverdue > 0 && i.remainingAmount > 0)
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
  }, [installments]);

  const alerts30to45 = useMemo(
    () => overdueList.filter((i) => i.agingBucket === 'alerta_30_45'),
    [overdueList]
  );
  const criticalOver45 = useMemo(
    () => overdueList.filter((i) => i.agingBucket === 'critico_45_plus'),
    [overdueList]
  );
  const early1to29 = useMemo(
    () => overdueList.filter((i) => i.agingBucket === 'atraso_1_29'),
    [overdueList]
  );

  const displayedList = useMemo(() => {
    if (scope === 'alerta_30_45') return alerts30to45;
    if (scope === 'critico_45_plus') return criticalOver45;
    if (scope === 'atraso_1_29') return early1to29;
    return overdueList;
  }, [scope, alerts30to45, criticalOver45, early1to29, overdueList]);

  const handleCopy = (inst: InstallmentComputed) => {
    void navigator.clipboard.writeText(buildCollectionMessage(inst));
    setCopiedId(inst.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const minD = Math.max(1, Math.min(365, Math.round(Number(minDaysInput) || 30)));
    const maxD = Math.max(minD, Math.min(365, Math.round(Number(maxDaysInput) || 45)));
    setSavingConfig(true);
    try {
      await onUpdateAlertWindow({
        businessName: bizInput.trim() || 'Toque Final Boutique',
        defaultInterestRate: Math.max(0, Math.min(100, Number(rateInput) || 0)),
        alertMinDays: minD,
        alertMaxDays: maxD,
        monthlyRevenueGoal: Math.max(0, Number(goalInput.replace(',', '.')) || 45000),
      });
      setShowConfig(false);
    } finally {
      setSavingConfig(false);
    }
  };

  const sumAmount = (list: InstallmentComputed[]) =>
    list.reduce((acc, item) => acc + item.remainingAmount, 0);

  return (
    <div className="space-y-6">
      {/* Alert Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-red-950/35 border border-red-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-semibold text-red-400">
            <span>Janela Crítica ({alertMinDays} a {alertMaxDays} dias)</span>
            <span className="font-mono tabular-nums">{alerts30to45.length} títulos</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-500 mt-2">
            {formatCurrencyBRL(sumAmount(alerts30to45))}
          </p>
          <p className="text-xs text-red-200/80 mt-1.5">
            Prioridade de cobrança ativa antes de atingir {alertMaxDays + 1} dias.
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>Acima de {alertMaxDays} dias (Cobrança Severa)</span>
            <span className="font-mono tabular-nums text-red-400 font-semibold">{criticalOver45.length} títulos</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {formatCurrencyBRL(sumAmount(criticalOver45))}
          </p>
          <p className="text-xs text-zinc-500 mt-1.5">
            Juros acumulados: <span className="font-mono tabular-nums text-zinc-300">{formatCurrencyBRL(criticalOver45.reduce((s, i) => s + i.accruedInterest, 0))}</span>
          </p>
        </div>

        <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
            <span>Atraso Preventivo (1 a {Math.max(1, alertMinDays - 1)} dias)</span>
            <span className="font-mono tabular-nums text-amber-400 font-semibold">{early1to29.length} títulos</span>
          </div>
          <p className="font-mono tabular-nums text-2xl font-bold text-white mt-2">
            {formatCurrencyBRL(sumAmount(early1to29))}
          </p>
          <p className="text-xs text-zinc-500 mt-1.5">
            Lembrete amigável evita entrada na faixa de {alertMinDays}–{alertMaxDays} dias.
          </p>
        </div>
      </div>

      {/* Filter & Actions Toolbar */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#18181B] border border-zinc-800 rounded-lg">
          {(
            [
              { id: 'alerta_30_45', label: `Alerta ${alertMinDays}–${alertMaxDays}d (${alerts30to45.length})` },
              { id: 'critico_45_plus', label: `Acima ${alertMaxDays}d (${criticalOver45.length})` },
              { id: 'atraso_1_29', label: `1–${Math.max(1, alertMinDays - 1)}d (${early1to29.length})` },
              { id: 'todos_atrasos', label: `Todos em Atraso (${overdueList.length})` },
            ] as { id: AlertScope; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                scope === tab.id
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {notifPermission !== 'unsupported' && (
            <button
              type="button"
              onClick={async () => {
                const perm = await requestBrowserNotificationPermission();
                setNotifPermission(perm);
                if (perm === 'granted') {
                  triggerBoutiqueNotification(
                    `Alertas ${businessName}`,
                    `${alerts30to45.length} parcela(s) entre ${alertMinDays} e ${alertMaxDays} dias (${formatCurrencyBRL(sumAmount(alerts30to45))}).`
                  );
                  setNotifFeedback('Notificações do navegador ativadas e alerta enviado!');
                } else {
                  setNotifFeedback('Permissão de notificação negada ou bloqueada pelo navegador.');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg whitespace-nowrap shrink-0"
            >
              <BellRing className="w-3.5 h-3.5" />
              {notifPermission === 'granted' ? 'Disparar Notificação' : 'Ativar Alertas Desktop'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-lg whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-red-400" />
            Regra &amp; Meta ({alertMinDays}–{alertMaxDays}d)
          </button>
          <button
            type="button"
            onClick={() => exportAlertsToExcel(displayedList)}
            disabled={displayedList.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar Alertas Excel
          </button>
        </div>
      </div>

      {notifFeedback && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-lg px-4 py-2.5 text-xs text-amber-200 flex items-center justify-between">
          <span>{notifFeedback}</span>
          <button type="button" onClick={() => setNotifFeedback(null)} className="underline">
            Fechar
          </button>
        </div>
      )}

      {/* Alert Window & Goal Config Form */}
      {showConfig && (
        <form
          onSubmit={handleSaveConfig}
          className="bg-[#111114] border border-zinc-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4 items-end"
        >
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium text-zinc-400 mb-1">Nome da Loja</label>
            <input
              type="text"
              maxLength={120}
              value={bizInput}
              onChange={(e) => setBizInput(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Início Alerta (dias)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={minDaysInput}
              onChange={(e) => setMinDaysInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Fim Janela (dias)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={maxDaysInput}
              onChange={(e) => setMaxDaysInput(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-400 mb-1">Juros (%/mês) / Meta</label>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.1"
                min={0}
                max={100}
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                title="Juros mensal (%)"
                className="w-20 px-2 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
              <input
                type="number"
                step="500"
                min={0}
                value={goalInput}
                onChange={(e) => setGoalInput(e.target.value)}
                title="Meta mensal (R$)"
                className="w-full px-2 py-2 text-xs font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={savingConfig}
              className="w-full px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
            >
              {savingConfig ? 'Salvando...' : 'Aplicar'}
            </button>
          </div>
        </form>
      )}

      {/* Alerts Table */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-3 px-4">Cliente &amp; Contato</th>
                <th className="py-3 px-4">Abertura Nota</th>
                <th className="py-3 px-4">Parcela</th>
                <th className="py-3 px-4">Vencimento</th>
                <th className="py-3 px-4 text-right">Dias Atraso</th>
                <th className="py-3 px-4 text-right">Valor Original</th>
                <th className="py-3 px-4 text-right">Juros Est.</th>
                <th className="py-3 px-4 text-right">Total Atualizado</th>
                <th className="py-3 px-4 text-right">Ações Rápidas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-sm">
              {displayedList.map((item) => {
                const msg = buildCollectionMessage(item);
                return (
                  <tr key={item.id} className="hover:bg-zinc-900/50">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-white">{item.clientName}</div>
                      <div className="text-xs text-zinc-500">
                        {item.clientPhone || item.clientDocument || 'Sem telefone cadastrado'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-300">
                      {formatDateBR(item.openingDate)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-300">
                      {item.installmentNumber}/{item.totalInstallments}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-zinc-300">
                      {formatDateBR(item.dueDate)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`inline-flex items-center gap-1 font-mono tabular-nums text-xs font-semibold ${
                          item.agingBucket === 'alerta_30_45'
                            ? 'text-red-400'
                            : item.agingBucket === 'critico_45_plus'
                              ? 'text-red-500'
                              : 'text-amber-400'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {item.daysOverdue} dias
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-zinc-200">
                      {formatCurrencyBRL(item.remainingAmount)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right text-zinc-400">
                      {formatCurrencyBRL(item.accruedInterest)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right font-semibold text-white">
                      {formatCurrencyBRL(item.updatedAmountDue)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-zinc-500 rounded-md whitespace-nowrap"
                        >
                          <Copy className="w-3 h-3 text-red-400" />
                          {copiedId === item.id ? 'Copiado' : 'Copiar'}
                        </button>
                        <a
                          href={buildWhatsappLink(item.clientPhone, msg)}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() =>
                            void onLogWhatsapp({
                              clientName: item.clientName,
                              clientWhatsapp: item.clientPhone,
                              category: 'cobranca_30_45',
                              message: msg,
                              relatedId: item.id,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-600 rounded-md whitespace-nowrap"
                        >
                          <MessageCircle className="w-3 h-3" />
                          WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            void onQuickPay(
                              item,
                              installmentsByNote.get(item.noteId) ?? [item],
                              item.remainingAmount,
                              todayISO(),
                              accounts[0]?.id ?? ''
                            )
                          }
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md whitespace-nowrap"
                        >
                          Quitar
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {displayedList.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center">
                    <div className="inline-flex items-center gap-2 text-xs text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4" />
                      Nenhuma parcela encontrada nesta faixa de atraso.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
