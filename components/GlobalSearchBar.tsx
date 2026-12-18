import { useEffect, useMemo, useRef, useState } from 'react';
import {
  PackageCheck,
  CalendarClock,
  Search,
  FileText,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueProduct,
  PromissoryNote,
} from '../types/finance';
import { buildGlobalSearchResults, GlobalSearchTab } from '../lib/globalSearch';

interface GlobalSearchBarProps {
  clients: BoutiqueClient[];
  notes: PromissoryNote[];
  products: BoutiqueProduct[];
  appointments: BoutiqueAppointment[];
  consignments: BoutiqueConsignment[];
  onNavigateTab: (tab: GlobalSearchTab) => void;
}

export function GlobalSearchBar({
  clients,
  notes,
  products,
  appointments,
  consignments,
  onNavigateTab,
}: GlobalSearchBarProps) {
  const [queryText, setQueryText] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      } else if (e.key === 'Escape') {
        setOpen(false);
        inputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const results = useMemo(
    () => buildGlobalSearchResults(queryText, { clients, notes, products, appointments, consignments }),
    [queryText, clients, notes, products, appointments, consignments]
  );

  return (
    <div className="relative w-full min-w-0 max-w-[min(16rem,42vw)]">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          ref={inputRef}
          type="text"
          value={queryText}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQueryText(e.target.value);
            setOpen(true);
          }}
          placeholder="Buscar cliente, peça, nota, consignado... (Ctrl+K)"
          className="w-full pl-8 pr-7 py-1.5 text-xs bg-[#18181B] border border-zinc-800 focus:border-red-600 rounded-lg text-zinc-100 placeholder-zinc-500 focus:outline-none"
        />
        {queryText && (
          <button
            type="button"
            onClick={() => {
              setQueryText('');
              setOpen(false);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && queryText.trim().length > 0 && (
        <div className="absolute left-0 right-0 mt-1.5 bg-[#111114] border border-zinc-800 rounded-xl shadow-2xl z-50 overflow-hidden">
          {results.length === 0 ? (
            <div className="p-3 text-xs text-zinc-500">Nenhum resultado para &ldquo;{queryText}&rdquo;.</div>
          ) : (
            <div className="divide-y divide-zinc-800/80 max-h-80 overflow-y-auto">
              {results.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    onNavigateTab(r.tab);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2.5 hover:bg-zinc-900 flex items-center gap-2.5"
                >
                  {r.icon === 'client' && <Users className="w-3.5 h-3.5 text-red-400 shrink-0" />}
                  {r.icon === 'note' && <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                  {r.icon === 'product' && <ShoppingBag className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  {r.icon === 'appointment' && <CalendarClock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />}
                  {r.icon === 'consignment' && <PackageCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">{r.title}</div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {r.type} · {r.subtitle}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
