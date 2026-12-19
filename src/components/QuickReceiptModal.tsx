import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  DollarSign,
  FileText,
  PackageCheck,
  Receipt,
  X,
} from 'lucide-react';
import {
  BoutiqueClient,
  BoutiqueConsignment,
  FinancialAccount,
  InstallmentComputed,
  SalePaymentMethod,
} from '../types/finance';
import { formatCurrencyBRL, formatDateBR, todayISO } from '../lib/financeEngine';

export type QuickReceiptMode = 'parcela' | 'consignado' | 'avulso';

export interface QuickReceiptPayload {
  mode: QuickReceiptMode;
  amountReceived: number;
  interestOrPenalty: number;
  discount: number;
  paymentMethod: Exclude<SalePaymentMethod, 'promissoria'>;
  accountId: string;
  paidDate: string;
  sellerName: string;
  receiptRef: string;
  notes: string;
  // For parcela
  installment?: InstallmentComputed;
  // For consignado
  consignment?: BoutiqueConsignment;
  // For avulso
  counterparty?: string;
  category?: string;
}

export interface QuickReceiptFormProps {
  installments: InstallmentComputed[];
  consignments: BoutiqueConsignment[];
  clients: BoutiqueClient[];
  accounts: FinancialAccount[];
  sellersList: string[];
  activeSellerDefault?: string;
  onSubmitReceipt: (payload: QuickReceiptPayload) => Promise<void>;
  onSuccess?: (summary: { label: string; netAmount: number }) => void;
  onCancel?: () => void;
}

const RECEIPT_PAYMENT_METHODS: { value: Exclude<SalePaymentMethod, 'promissoria'>; label: string }[] = [
  { value: 'pix', label: 'PIX' },
  { value: 'avista', label: 'Dinheiro' },
  { value: 'cartao_debito', label: 'Cartão Débito' },
  { value: 'cartao', label: 'Cartão Crédito' },
  { value: 'credito_loja', label: 'Crédito em Loja' },
  { value: 'gift_card', label: 'Gift Card' },
];

export const QuickReceiptForm: React.FC<QuickReceiptFormProps> = ({
  installments,
  consignments,
  clients,
  accounts,
  sellersList,
  activeSellerDefault,
  onSubmitReceipt,
  onSuccess,
  onCancel,
}) => {
  const [mode, setMode] = useState<QuickReceiptMode>('parcela');
  const [selectedInstallmentId, setSelectedInstallmentId] = useState('');
  const [selectedConsignmentId, setSelectedConsignmentId] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [category, setCategory] = useState('Recebimento Avulso Boutique');
  const [amountInput, setAmountInput] = useState('');
  const [interestInput, setInterestInput] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<Exclude<SalePaymentMethod, 'promissoria'>>('pix');
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [paidDate, setPaidDate] = useState(todayISO());
  const [sellerName, setSellerName] = useState(activeSellerDefault || sellersList[0] || '');
  const [receiptRef, setReceiptRef] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const openInstallments = useMemo(
    () =>
      installments
        .filter((i) => i.status !== 'pago' && i.remainingAmount > 0.01)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [installments]
  );

  const openConsignments = useMemo(
    () =>
      consignments.filter(
        (c) =>
          c.status === 'em_aberto' ||
          c.status === 'devolvido_parcial' ||
          c.status === 'atrasado'
      ),
    [consignments]
  );

  const selectedInstallment = useMemo(
    () => openInstallments.find((i) => i.id === selectedInstallmentId) || null,
    [openInstallments, selectedInstallmentId]
  );

  const selectedConsignment = useMemo(
    () => openConsignments.find((c) => c.id === selectedConsignmentId) || null,
    [openConsignments, selectedConsignmentId]
  );

  const baseAmount = Math.max(0, Number(amountInput.replace(',', '.')) || 0);
  const interestBRL = Math.max(0, Number(interestInput.replace(',', '.')) || 0);
  const discountBRL = Math.max(0, Number(discountInput.replace(',', '.')) || 0);
  const netReceivedBRL = Number(Math.max(0, baseAmount + interestBRL - discountBRL).toFixed(2));

  const handleSelectInstallment = (id: string) => {
    setSelectedInstallmentId(id);
    const inst = openInstallments.find((i) => i.id === id);
    if (inst) {
      setAmountInput(String(inst.remainingAmount.toFixed(2)));
      setInterestInput(inst.accruedInterest > 0 ? String(inst.accruedInterest.toFixed(2)) : '');
      setDiscountInput('');
      if (inst.sellerName) setSellerName(inst.sellerName);
    }
  };

  const handleSelectConsignment = (id: string) => {
    setSelectedConsignmentId(id);
    const cons = openConsignments.find((c) => c.id === id);
    if (cons) {
      const remaining = Math.max(0, cons.totalValue - cons.convertedValue);
      setAmountInput(String(remaining.toFixed(2)));
      setInterestInput('');
      setDiscountInput('');
      if (cons.sellerName) setSellerName(cons.sellerName);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (mode === 'parcela' && !selectedInstallment) {
      setError('Selecione uma parcela/promissória pendente para dar baixa.');
      return;
    }
    if (mode === 'consignado' && !selectedConsignment) {
      setError('Selecione um consignado em aberto para registrar o recebimento.');
      return;
    }
    if (mode === 'avulso' && !counterparty.trim()) {
      setError('Informe a cliente ou pagador do recebimento avulso.');
      return;
    }
    if (netReceivedBRL <= 0) {
      setError('Informe um valor líquido de recebimento maior que zero.');
      return;
    }

    setSaving(true);
    try {
      await onSubmitReceipt({
        mode,
        amountReceived: baseAmount,
        interestOrPenalty: interestBRL,
        discount: discountBRL,
        paymentMethod,
        accountId: accountId || accounts[0]?.id || '',
        paidDate: paidDate || todayISO(),
        sellerName,
        receiptRef: receiptRef.trim(),
        notes: notes.trim(),
        installment: mode === 'parcela' ? selectedInstallment || undefined : undefined,
        consignment: mode === 'consignado' ? selectedConsignment || undefined : undefined,
        counterparty: mode === 'avulso' ? counterparty.trim() : undefined,
        category: mode === 'avulso' ? category.trim() || 'Recebimento Avulso Boutique' : undefined,
      });

      const label =
        mode === 'parcela'
          ? `Parcela ${selectedInstallment?.installmentNumber}/${selectedInstallment?.totalInstallments} (${selectedInstallment?.clientName})`
          : mode === 'consignado'
            ? `Consignado ${selectedConsignment?.consignmentCode} (${selectedConsignment?.clientName})`
            : counterparty.trim();
      setSuccessMsg(`Recebimento de ${formatCurrencyBRL(netReceivedBRL)} (${label}) registrado com auditoria.`);
      setAmountInput('');
      setInterestInput('');
      setDiscountInput('');
      setReceiptRef('');
      setNotes('');
      setSelectedInstallmentId('');
      setSelectedConsignmentId('');
      setCounterparty('');
      onSuccess?.({ label, netAmount: netReceivedBRL });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao registrar recebimento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Mode Switch */}
      <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#0F0F12] border border-zinc-800">
        {(
          [
            { id: 'parcela', label: 'Promissória / Parcela', icon: FileText },
            { id: 'consignado', label: 'Consignado', icon: PackageCheck },
            { id: 'avulso', label: 'Recebimento Avulso', icon: Receipt },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mode === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setError(null);
              }}
              className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                active
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-[#18181B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mode Specific Target */}
      {mode === 'parcela' && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Parcela / Promissória em Aberto ({openInstallments.length})
          </label>
          <select
            value={selectedInstallmentId}
            onChange={(e) => handleSelectInstallment(e.target.value)}
            className="w-full px-3 py-2.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          >
            <option value="">Selecione uma parcela para baixar...</option>
            {openInstallments.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.clientName} · {inst.installmentNumber}/{inst.totalInstallments} · Venc.{' '}
                {formatDateBR(inst.dueDate)} · Aberto {formatCurrencyBRL(inst.remainingAmount)}
                {inst.daysOverdue > 0 ? ` (${inst.daysOverdue}d atraso)` : ''}
              </option>
            ))}
          </select>
          {selectedInstallment && (
            <p className="text-[11px] text-amber-300/90">
              Saldo principal: {formatCurrencyBRL(selectedInstallment.remainingAmount)}
              {selectedInstallment.accruedInterest > 0
                ? ` · Juros sugeridos: ${formatCurrencyBRL(selectedInstallment.accruedInterest)}`
                : ''}{' '}
              · Vendedora: {selectedInstallment.sellerName || 'Geral'}
            </p>
          )}
        </div>
      )}

      {mode === 'consignado' && (
        <div className="space-y-1.5">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Consignado em Aberto ({openConsignments.length})
          </label>
          <select
            value={selectedConsignmentId}
            onChange={(e) => handleSelectConsignment(e.target.value)}
            className="w-full px-3 py-2.5 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
          >
            <option value="">Selecione um consignado...</option>
            {openConsignments.map((c) => (
              <option key={c.id} value={c.id}>
                {c.consignmentCode} · {c.clientName} · Restante{' '}
                {formatCurrencyBRL(Math.max(0, c.totalValue - c.convertedValue))} (ret.{' '}
                {formatDateBR(c.returnDueDate)})
              </option>
            ))}
          </select>
          {selectedConsignment && (
            <p className="text-[11px] text-zinc-400">
              Itens: {selectedConsignment.itemsSummary} · Já convertido:{' '}
              {formatCurrencyBRL(selectedConsignment.convertedValue)}
            </p>
          )}
        </div>
      )}

      {mode === 'avulso' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Cliente / Pagador
            </label>
            <input
              type="text"
              list="quick-receipt-clients"
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="Nome da cliente ou origem"
              className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
            />
            <datalist id="quick-receipt-clients">
              {clients.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Categoria
            </label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white focus:border-amber-400/60 focus:outline-none"
            />
          </div>
        </div>
      )}

      {/* Amounts */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Valor Principal (R$)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            placeholder="0,00"
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono focus:border-amber-400/60 focus:outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Juros / Multa (R$)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={interestInput}
            onChange={(e) => setInterestInput(e.target.value)}
            placeholder="0,00"
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono focus:border-amber-400/60 focus:outline-none"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Desconto (R$)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={discountInput}
            onChange={(e) => setDiscountInput(e.target.value)}
            placeholder="0,00"
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white font-mono focus:border-amber-400/60 focus:outline-none"
          />
        </div>
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-3.5 py-2 flex flex-col justify-center">
          <span className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
            Líquido Recebido
          </span>
          <span className="text-lg font-mono font-bold text-white">
            {formatCurrencyBRL(netReceivedBRL)}
          </span>
        </div>
      </div>

      {/* Payment Meta */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Forma de Pagamento
          </label>
          <select
            value={paymentMethod}
            onChange={(e) =>
              setPaymentMethod(e.target.value as Exclude<SalePaymentMethod, 'promissoria'>)
            }
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          >
            {RECEIPT_PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Conta / Caixa
          </label>
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Data do Recebimento
          </label>
          <input
            type="date"
            value={paidDate}
            onChange={(e) => setPaidDate(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Vendedora / Responsável
          </label>
          <select
            value={sellerName}
            onChange={(e) => setSellerName(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          >
            {sellersList.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Nº Comprovante / NSU
          </label>
          <input
            type="text"
            value={receiptRef}
            onChange={(e) => setReceiptRef(e.target.value)}
            placeholder="Ex: PIX-89412 ou Comprovante Cartão"
            className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Observação
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ex: Pago parcialmente, cliente retorna sexta-feira..."
            className="w-full px-3 py-2 text-xs bg-[#18181B] border border-zinc-800 rounded-lg text-white"
          />
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-2.5 pt-1">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-zinc-300 bg-zinc-800 hover:bg-zinc-700 rounded-lg"
          >
            Fechar
          </button>
        )}
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-black bg-amber-500 hover:bg-amber-400 disabled:opacity-50 rounded-lg transition-colors"
        >
          <CheckCircle2 className="w-4 h-4" />
          {saving ? 'Registrando Recebimento...' : 'Confirmar Recebimento & Auditar'}
        </button>
      </div>
    </form>
  );
};

interface QuickReceiptModalProps extends QuickReceiptFormProps {
  isOpen: boolean;
  onClose: () => void;
}

export const QuickReceiptModal: React.FC<QuickReceiptModalProps> = ({
  isOpen,
  onClose,
  ...formProps
}) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="w-full max-w-3xl bg-[#111114] border border-amber-500/40 rounded-2xl shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        <div className="px-5 py-4 border-b border-zinc-800 bg-gradient-to-r from-[#18181B] via-[#111114] to-amber-950/30 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500 border border-amber-300/60 flex items-center justify-center">
              <DollarSign className="w-4 h-4 text-black" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-white">+ Novo Recebimento</h2>
              <p className="text-[11px] text-amber-300/90">
                Baixa de promissória, parcela, consignado ou entrada avulsa com trilha auditável
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
            aria-label="Fechar modal de recebimento"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">
          <QuickReceiptForm {...formProps} onCancel={onClose} />
        </div>
      </div>
    </div>
  );
};
