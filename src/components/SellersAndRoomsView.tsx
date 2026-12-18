import React, { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  Award,
  FileSpreadsheet,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  BoutiqueSeller,
  MAX_BOUTIQUE_SELLERS,
  SaleReturnExchange,
  SaleTransactionRecord,
  SellerPerformancePoint,
  SellerStaffRole,
} from '../types/finance';
import { formatCurrencyBRL, formatPercent } from '../lib/financeEngine';

interface SellersAndRoomsViewProps {
  sellers: BoutiqueSeller[];
  sellerPerformance: SellerPerformancePoint[];
  returnExchanges?: SaleReturnExchange[];
  salesRecords?: SaleTransactionRecord[];
  canManageSellers: boolean;
  onCreateSeller: (input: Omit<BoutiqueSeller, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onUpdateSeller: (sellerId: string, input: Omit<BoutiqueSeller, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteSeller: (sellerId: string) => Promise<void>;
  onOpenExcelImport: () => void;
  onOpenAccessManager?: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#111114',
  border: '1px solid #3f3f46',
  borderRadius: '8px',
  color: '#f4f4f5',
  fontSize: '12px',
};

const ROLE_LABELS: Record<SellerStaffRole, string> = {
  dono_gestor: 'Dono / Gestor',
  gerente: 'Gerente de Loja',
  vendedora: 'Vendedora / Consultora',
  caixa: 'Operação de Caixa',
};

export const SellersAndRoomsView: React.FC<SellersAndRoomsViewProps> = ({
  sellers,
  sellerPerformance,
  returnExchanges = [],
  salesRecords = [],
  canManageSellers,
  onCreateSeller,
  onUpdateSeller,
  onDeleteSeller,
  onOpenExcelImport,
  onOpenAccessManager,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [editingSeller, setEditingSeller] = useState<BoutiqueSeller | null>(null);
  const [name, setName] = useState('');
  const [role, setRole] = useState<SellerStaffRole>('vendedora');
  const [commissionPercent, setCommissionPercent] = useState('6');
  const [monthlyGoal, setMonthlyGoal] = useState('18000');
  const [whatsapp, setWhatsapp] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const reachedSellerCap = sellers.length >= MAX_BOUTIQUE_SELLERS;

  const openCreate = () => {
    if (reachedSellerCap) return;
    setEditingSeller(null);
    setName('');
    setRole('vendedora');
    setCommissionPercent('6');
    setMonthlyGoal('18000');
    setWhatsapp('');
    setActive(true);
    setFormError(null);
    setShowModal(true);
  };

  const openEdit = (s: BoutiqueSeller) => {
    setEditingSeller(s);
    setName(s.name);
    setRole(s.role);
    setCommissionPercent(String(s.commissionPercent));
    setMonthlyGoal(String(s.monthlyGoal));
    setWhatsapp(s.whatsapp);
    setActive(s.active);
    setFormError(null);
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        role,
        commissionPercent: Math.max(0, Math.min(100, Number(commissionPercent.replace(',', '.')) || 0)),
        monthlyGoal: Math.max(0, Number(monthlyGoal.replace(',', '.')) || 0),
        roomAssigned: 'Balcão Principal',
        whatsapp: whatsapp.trim(),
        active,
      };
      if (editingSeller) {
        await onUpdateSeller(editingSeller.id, payload);
      } else {
        await onCreateSeller(payload);
      }
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Não foi possível salvar a vendedora.');
    } finally {
      setSaving(false);
    }
  };

  const chartData = sellerPerformance.map((sp) => ({
    sellerName: sp.sellerName,
    realizado: Math.max(sp.realizedSalesRevenue, sp.estimatedRevenue),
    meta: sp.monthlyGoal,
  }));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <Award className="w-4 h-4" />
            <span>Equipe Comercial · Limite {sellers.length} / {MAX_BOUTIQUE_SELLERS} Vendedoras</span>
          </div>
          <h2 className="font-display text-lg font-bold text-white mt-0.5">
            Metas por Vendedora, Ranking &amp; Comissionamento
          </h2>
          <p className="text-xs text-zinc-400">
            Acompanhe vendas, promissórias emitidas, comissões e metas para até {MAX_BOUTIQUE_SELLERS} vendedoras cadastradas
          </p>
        </div>

        {canManageSellers && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {onOpenAccessManager && (
              <button
                type="button"
                onClick={onOpenAccessManager}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-300 bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Liberar Logins (Conta Mestre)
              </button>
            )}
            <button
              type="button"
              onClick={onOpenExcelImport}
              disabled={reachedSellerCap}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-zinc-200 bg-[#18181B] border border-zinc-700 hover:border-amber-400 disabled:opacity-45 rounded-lg"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-400" />
              Importar Equipe
            </button>
            <button
              type="button"
              onClick={openCreate}
              disabled={reachedSellerCap}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-45 rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              {reachedSellerCap ? `Limite ${MAX_BOUTIQUE_SELLERS}/${MAX_BOUTIQUE_SELLERS}` : 'Nova Vendedora'}
            </button>
          </div>
        )}
      </div>

      {reachedSellerCap && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-200">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            A equipe atingiu o limite máximo de <strong>{MAX_BOUTIQUE_SELLERS} vendedoras</strong> permitidas.
            Para cadastrar uma nova consultora, exclua ou edite um cadastro existente.
          </span>
        </div>
      )}

      {/* Sellers Goal Comparison Chart */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl p-5">
        <div className="mb-4">
          <h3 className="font-display text-base font-semibold text-white">
            Desempenho vs Meta Mensal por Vendedora
          </h3>
          <p className="text-xs text-zinc-400">
            Comparativo entre vendas realizadas/promissórias emitidas e a meta individual configurada
          </p>
        </div>
        <div className="h-64 w-full">
          {chartData.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
                <XAxis dataKey="sellerName" tick={{ fontSize: 12, fill: '#a1a1aa' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#a1a1aa' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip formatter={(v) => formatCurrencyBRL(Number(v ?? 0))} contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="realizado" name="Vendas & Crediário" fill="#DC2626" radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="meta" name="Meta Mensal" fill="#D4AF37" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500">
              Cadastre vendedoras ou registre vendas para acompanhar o ranking individual.
            </div>
          )}
        </div>
      </section>

      {/* Sellers Performance Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {sellerPerformance.map((sp) => {
          const volume = Math.max(sp.realizedSalesRevenue, sp.estimatedRevenue);
          return (
            <div key={sp.sellerName} className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm font-bold text-white">{sp.sellerName}</h4>
                  <p className="text-[11px] text-zinc-400">
                    {sp.completedAppointments}/{sp.totalAppointments} atendimentos concluídos · Comissão{' '}
                    <span className="font-mono text-amber-400">{sp.commissionPercent}%</span>
                  </p>
                </div>
                <span className="font-mono text-xs font-bold text-emerald-400">
                  {formatPercent(sp.goalAttainmentPct)}
                </span>
              </div>

              <div className="h-2 bg-[#18181B] rounded-full overflow-hidden border border-zinc-800">
                <div
                  className={`h-full rounded-full ${
                    sp.goalAttainmentPct >= 80
                      ? 'bg-emerald-500'
                      : sp.goalAttainmentPct >= 40
                        ? 'bg-amber-400'
                        : 'bg-red-600'
                  }`}
                  style={{ width: `${Math.min(100, sp.goalAttainmentPct)}%` }}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-[#18181B] rounded-lg p-2.5">
                  <span className="text-zinc-500 block">Volume Vendas/Notas</span>
                  <span className="font-mono font-bold text-white">{formatCurrencyBRL(volume)}</span>
                </div>
                <div className="bg-[#18181B] rounded-lg p-2.5">
                  <span className="text-zinc-500 block">Comissão Estimada</span>
                  <span className="font-mono font-bold text-amber-400">{formatCurrencyBRL(sp.commissionValue)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Simulador Transparente de Comissões (Deduzindo Trocas & Devoluções) */}
      <section className="bg-[#111114] border border-amber-500/35 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              Simulador Transparente de Comissões (Líquido de Devoluções)
            </h3>
            <p className="text-xs text-zinc-400">
              Concilia vendas diretas, notas emitidas e estornos/devoluções antes do repasse mensal.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-300">
            {salesRecords.length} venda(s) PDV · {returnExchanges.length} troca(s)/devolução(ões)
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-2.5 px-4">Consultora</th>
                <th className="py-2.5 px-4 text-right">Volume Bruto</th>
                <th className="py-2.5 px-4 text-right">Taxa (%)</th>
                <th className="py-2.5 px-4 text-right">Comissão Bruta</th>
                <th className="py-2.5 px-4 text-right">Estorno Devoluções</th>
                <th className="py-2.5 px-4 text-right">Repasse Líquido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 font-mono tabular-nums">
              {sellerPerformance.map((sp) => {
                const volume = Math.max(sp.realizedSalesRevenue, sp.estimatedRevenue);
                const sellerDeduction = returnExchanges
                  .filter(
                    (r) => r.sellerName.trim().toLowerCase() === sp.sellerName.trim().toLowerCase()
                  )
                  .reduce((sum, r) => sum + r.commissionDeductedBRL, 0);
                const netCommission = Math.max(0, sp.commissionValue - sellerDeduction);
                return (
                  <tr key={`sim-${sp.sellerName}`} className="hover:bg-zinc-900/50">
                    <td className="py-2.5 px-4 font-sans font-semibold text-white">{sp.sellerName}</td>
                    <td className="py-2.5 px-4 text-right text-zinc-300">{formatCurrencyBRL(volume)}</td>
                    <td className="py-2.5 px-4 text-right text-amber-300">{sp.commissionPercent}%</td>
                    <td className="py-2.5 px-4 text-right text-white">{formatCurrencyBRL(sp.commissionValue)}</td>
                    <td className="py-2.5 px-4 text-right text-red-400">
                      -{formatCurrencyBRL(sellerDeduction)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-bold text-emerald-400">
                      {formatCurrencyBRL(netCommission)}
                    </td>
                  </tr>
                );
              })}
              {sellerPerformance.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center font-sans text-zinc-500">
                    Sem dados de comissionamento disponíveis no período.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Staff Directory Table */}
      <section className="bg-[#111114] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400" />
            <h3 className="font-display text-base font-semibold text-white">
              Equipe Comercial Cadastrada ({sellers.length} / {MAX_BOUTIQUE_SELLERS})
            </h3>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-800 bg-[#141418] text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <th className="py-3 px-4">Profissional</th>
                <th className="py-3 px-4">Função</th>
                <th className="py-3 px-4 text-right">Comissão</th>
                <th className="py-3 px-4 text-right">Meta Mensal</th>
                <th className="py-3 px-4 text-center">Status</th>
                {canManageSellers && <th className="py-3 px-4 text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70">
              {sellers.map((s) => (
                <tr key={s.id} className="hover:bg-zinc-900/50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-white text-sm">{s.name}</div>
                    <div className="text-zinc-500">{s.whatsapp || 'Sem WhatsApp'}</div>
                  </td>
                  <td className="py-3 px-4 text-zinc-300">{ROLE_LABELS[s.role]}</td>
                  <td className="py-3 px-4 font-mono text-right text-amber-400 font-semibold">
                    {s.commissionPercent}%
                  </td>
                  <td className="py-3 px-4 font-mono text-right text-white">
                    {formatCurrencyBRL(s.monthlyGoal)}
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        s.active ? 'bg-emerald-950/50 text-emerald-400' : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {s.active ? 'Ativa' : 'Inativa'}
                    </span>
                  </td>
                  {canManageSellers && (
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="p-1 text-zinc-400 hover:text-white"
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteId === s.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              void onDeleteSeller(s.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold bg-red-600 text-white rounded"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(s.id)}
                            className="p-1 text-zinc-500 hover:text-red-400"
                            title="Remover"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {sellers.length === 0 && (
                <tr>
                  <td colSpan={canManageSellers ? 6 : 5} className="py-8 text-center text-zinc-500">
                    Nenhuma vendedora cadastrada ainda.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal: Create / Edit Seller */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-zinc-800 rounded-2xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <h3 className="font-display text-base font-semibold text-white">
                {editingSeller ? 'Editar Vendedora / Consultora' : `Cadastrar Vendedora (${sellers.length}/${MAX_BOUTIQUE_SELLERS})`}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-zinc-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="p-2.5 rounded-lg bg-red-950/70 border border-red-700 text-xs text-red-200">
                  {formError}
                </div>
              )}
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Nome Completo *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Amanda Ribeiro"
                  className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Função</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as SellerStaffRole)}
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  >
                    <option value="vendedora">Vendedora / Consultora</option>
                    <option value="gerente">Gerente de Loja</option>
                    <option value="dono_gestor">Dono / Gestor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">WhatsApp</label>
                  <input
                    type="text"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3 py-2 text-sm bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Comissão (%)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={100}
                    value={commissionPercent}
                    onChange={(e) => setCommissionPercent(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Meta Mensal (R$)</label>
                  <input
                    type="number"
                    step="500"
                    min={0}
                    value={monthlyGoal}
                    onChange={(e) => setMonthlyGoal(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#18181B] border border-zinc-800 rounded-lg text-white"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="accent-red-600"
                />
                Profissional ativa nas escalas e comissionamento
              </label>

              <div className="flex justify-end gap-3 pt-3 border-t border-zinc-800">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 text-xs bg-zinc-800 text-zinc-300 rounded-lg">
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg"
                >
                  {saving ? 'Salvando...' : 'Salvar Vendedora'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
