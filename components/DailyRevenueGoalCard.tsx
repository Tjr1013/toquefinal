import React, { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react';
import {
  computeDailyRevenueGoal,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';

interface DailyRevenueGoalCardProps {
  monthlyGoal: number;
  realizedRevenue: number;
}

export const DailyRevenueGoalCard: React.FC<DailyRevenueGoalCardProps> = ({
  monthlyGoal,
  realizedRevenue,
}) => {
  const [includeSaturday, setIncludeSaturday] = useState(true);

  const stats = useMemo(
    () =>
      computeDailyRevenueGoal({
        monthlyGoal,
        realizedRevenue,
        includeSaturday,
      }),
    [monthlyGoal, realizedRevenue, includeSaturday]
  );

  return (
    <div className="bg-[#111114] border border-zinc-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
            Ritmo Diário da Boutique
          </span>
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2 mt-0.5">
            <CalendarDays className="w-4 h-4 text-red-500" />
            Meta Diária de Faturamento ({stats.monthLabel})
          </h3>
          <p className="text-xs text-zinc-400">
            {stats.elapsedBusinessDays} de {stats.totalBusinessDays} dias úteis decorridos ·{' '}
            {stats.remainingBusinessDays} dia(s) restante(s)
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-zinc-300 bg-[#18181B] border border-zinc-800 px-3 py-1.5 rounded-lg cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={includeSaturday}
            onChange={(e) => setIncludeSaturday(e.target.checked)}
            className="accent-amber-400"
          />
          <span>Incluir sábados no giro</span>
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-[11px] text-zinc-400">Meta / Dia Útil</span>
          <p className="font-mono tabular-nums text-base font-bold text-white mt-0.5">
            {formatCurrencyBRL(stats.dailyTarget)}
          </p>
        </div>
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-[11px] text-zinc-400">Ritmo Necessário/Dia</span>
          <p
            className={`font-mono tabular-nums text-base font-bold mt-0.5 ${
              stats.neededDailyPace <= stats.dailyTarget ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {formatCurrencyBRL(stats.neededDailyPace)}
          </p>
        </div>
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-[11px] text-zinc-400">Faltam p/ Meta</span>
          <p className="font-mono tabular-nums text-base font-bold text-amber-400 mt-0.5">
            {formatCurrencyBRL(stats.remainingToGoal)}
          </p>
        </div>
        <div className="bg-[#18181B] border border-zinc-800 rounded-lg p-3">
          <span className="text-[11px] text-zinc-400">Ritmo Atual</span>
          <p
            className={`font-mono text-sm font-bold mt-0.5 flex items-center gap-1 ${
              stats.status === 'acima'
                ? 'text-emerald-400'
                : stats.status === 'no_ritmo'
                  ? 'text-amber-400'
                  : 'text-red-400'
            }`}
          >
            {stats.status === 'acima' ? (
              <>
                <TrendingUp className="w-3.5 h-3.5" /> Acima ({formatPercent(stats.progressPct)})
              </>
            ) : stats.status === 'no_ritmo' ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" /> No ritmo ({formatPercent(stats.progressPct)})
              </>
            ) : (
              <>
                <TrendingDown className="w-3.5 h-3.5" /> Acelerar ({formatPercent(stats.progressPct)})
              </>
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
