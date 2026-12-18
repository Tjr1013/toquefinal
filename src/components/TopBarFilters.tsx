import React from 'react';
import { Crown, Lock, Moon, Settings2, Sun, UserCheck, Users } from 'lucide-react';
import { ThemeVariant, UserRoleMode } from '../types/finance';
import { ALL_SELLERS_FILTER, getRoleDisplayLabel } from '../lib/rbac';

interface TopBarFiltersProps {
  sellersList: string[];
  sellerFilter: string;
  activeRole: UserRoleMode;
  canAccessAllSellersFilter: boolean;
  canSwitchRole: boolean;
  isMasterSession: boolean;
  operatorLabel?: string;
  themeMode: ThemeVariant;
  pinEnabled: boolean;
  onChangeSellerFilter: (value: string) => void;
  onChangeRole: (role: UserRoleMode) => void;
  onToggleTheme: () => void;
  onLockScreen: () => void;
  onOpenSettings: () => void;
}

const ROLE_OPTIONS: { value: UserRoleMode; label: string }[] = [
  { value: 'dono_gestor', label: 'Proprietária' },
  { value: 'gerente', label: 'Gerente' },
  { value: 'vendedora', label: 'Vendedora' },
  { value: 'caixa', label: 'Caixa' },
];

export const TopBarFilters: React.FC<TopBarFiltersProps> = ({
  sellersList,
  sellerFilter,
  activeRole,
  canAccessAllSellersFilter,
  canSwitchRole,
  isMasterSession,
  operatorLabel,
  themeMode,
  pinEnabled,
  onChangeSellerFilter,
  onChangeRole,
  onToggleTheme,
  onLockScreen,
  onOpenSettings,
}) => {
  const isFiltered = canAccessAllSellersFilter && sellerFilter !== ALL_SELLERS_FILTER;

  return (
    <div className="bg-[#111114]/95 border-b border-zinc-800 px-5 py-2 flex flex-wrap items-center justify-between gap-2.5 text-xs">
      {/* Left: Vendedora Filter */}
      <div className="flex flex-wrap items-center gap-2">
        {canAccessAllSellersFilter ? (
          <div className="flex items-center gap-1.5 bg-[#18181B] border border-zinc-800 rounded-lg px-2.5 py-1.5">
            <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="text-zinc-400 hidden sm:inline">Vendedora:</span>
            <select
              value={sellerFilter}
              onChange={(e) => onChangeSellerFilter(e.target.value)}
              aria-label="Filtrar por Vendedora"
              className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
            >
              <option value={ALL_SELLERS_FILTER}>Todas Vendedoras</option>
              {sellersList.map((seller) => (
                <option key={seller} value={seller}>
                  {seller}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#18181B] border border-zinc-800 text-[11px] text-zinc-300">
            <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            Minha carteira: <strong className="text-white">{operatorLabel || 'Operadora atual'}</strong>
          </span>
        )}

        {isFiltered && (
          <button
            type="button"
            onClick={() => onChangeSellerFilter(ALL_SELLERS_FILTER)}
            className="px-2.5 py-1 text-[11px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 rounded-lg whitespace-nowrap"
          >
            Limpar Filtro
          </button>
        )}

        {operatorLabel && (
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#18181B] border border-zinc-800 text-[11px] text-zinc-300">
            {isMasterSession ? (
              <Crown className="w-3 h-3 text-amber-400" />
            ) : (
              <UserCheck className="w-3 h-3 text-emerald-400" />
            )}
            <span className="font-semibold text-white">{operatorLabel}</span>
            <span className="text-zinc-500">· {getRoleDisplayLabel(activeRole)}</span>
          </span>
        )}
      </div>

      {/* Right: Role Simulator (Master only) + Theme + PIN Lock + Settings */}
      <div className="flex flex-wrap items-center gap-2">
        {canSwitchRole ? (
          <div className="inline-flex items-center p-0.5 bg-[#18181B] border border-zinc-800 rounded-lg">
            {ROLE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChangeRole(opt.value)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  activeRole === opt.value
                    ? opt.value === 'dono_gestor'
                      ? 'bg-red-600 text-white'
                      : 'bg-amber-500 text-black font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {opt.value === 'dono_gestor' && <Crown className="w-3 h-3 text-amber-300" />}
                {opt.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-300">
            <UserCheck className="w-3 h-3" />
            {getRoleDisplayLabel(activeRole)}
          </span>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          title={
            themeMode === 'obsidian_rubi_ouro'
              ? 'Mudar para Tema Branco, Dourado & Rubi'
              : 'Mudar para Tema Preto, Rubi & Dourado'
          }
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-[#18181B] border border-amber-500/40 hover:border-amber-400 rounded-lg text-zinc-200 transition-colors whitespace-nowrap"
        >
          {themeMode === 'obsidian_rubi_ouro' ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">Branco &amp; Ouro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden md:inline">Preto &amp; Rubi</span>
            </>
          )}
        </button>

        {pinEnabled && (
          <button
            type="button"
            onClick={onLockScreen}
            title="Bloquear balcão com PIN"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#18181B] border border-zinc-800 hover:border-red-500 rounded-lg text-zinc-300 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5 text-red-400" />
            <span className="hidden xl:inline">Bloquear</span>
          </button>
        )}

        {activeRole === 'dono_gestor' && (
          <button
            type="button"
            onClick={onOpenSettings}
            title="Configurações da Boutique"
            className="p-1.5 bg-[#18181B] border border-zinc-800 hover:border-amber-400/60 rounded-lg text-zinc-300"
          >
            <Settings2 className="w-3.5 h-3.5 text-amber-400" />
          </button>
        )}
      </div>
    </div>
  );
};
