import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface ListPaginationBarProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

export const ListPaginationBar: React.FC<ListPaginationBarProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = 'registros',
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);

  if (totalItems <= pageSize && totalPages <= 1) {
    return (
      <div className="px-4 py-2.5 border-t border-zinc-800 bg-[#141418] flex items-center justify-between text-[11px] text-zinc-400">
        <span>
          Exibindo <strong className="font-mono text-zinc-200">{totalItems}</strong> {itemLabel}
        </span>
      </div>
    );
  }

  const pages: number[] = [];
  const startPage = Math.max(1, safePage - 2);
  const endPage = Math.min(totalPages, startPage + 4);
  for (let p = startPage; p <= endPage; p += 1) {
    pages.push(p);
  }

  return (
    <div className="px-4 py-3 border-t border-zinc-800 bg-[#141418] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
      <div className="text-zinc-400">
        Mostrando{' '}
        <strong className="font-mono text-white">
          {startIdx}–{endIdx}
        </strong>{' '}
        de <strong className="font-mono text-amber-400">{totalItems}</strong> {itemLabel}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#18181B] text-zinc-300 hover:border-amber-500/50 disabled:opacity-40 transition-colors"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Anterior
        </button>

        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`w-8 h-8 rounded-lg font-mono text-xs font-semibold transition-colors ${
              p === safePage
                ? 'bg-red-600 text-white border border-amber-400/50'
                : 'bg-[#18181B] border border-zinc-800 text-zinc-300 hover:border-zinc-600'
            }`}
          >
            {p}
          </button>
        ))}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-[#18181B] text-zinc-300 hover:border-amber-500/50 disabled:opacity-40 transition-colors"
        >
          Próxima
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
