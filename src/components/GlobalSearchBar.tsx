import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  FileText,
  Search,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import {
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueProduct,
  PromissoryNote,
} from '../types/finance';
import { formatCurrencyBRL, formatDateBR } from '../lib/financeEngine';

interface GlobalSearchBarProps {
  clients: BoutiqueClient[];
  notes: PromissoryNote[];
  products: BoutiqueProduct[];
  appointments: BoutiqueAppointment[];
  onNavigateTab: (tab: 'clients' | 'notes' | 'catalog' | 'appointments') => void;
}

export function GlobalSearchBar({
  clients,
  notes,
  products,
  appointments,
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

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const out: {
      id: string;
      type: string;
      title: string;
      subtitle: string;
      tab: 'clients' | 'notes' | 'catalog' | 'appointments';
      icon: 'client' | 'note' | 'product' | 'apt';
    }[] = [];

    clients
      .filter((c) => c.name.toLowerCase().includes(q) || c.recordCode.toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((c) =>
        out.push({
          id: `c-${c.id}`,
          type: 'Cliente',
          title: c.name,
          subtitle: `${c.recordCode} · Tam ${c.preferredSize}`,
          tab: 'clients',
          icon: 'client',
        })
      );

    notes
      .filter((n) => n.clientName.toLowerCase().includes(q) || n.notes.toLowerCase().includes(q))
      .slice(0, 4)
      .forEach((n) =>
        out.push({
          id: `n-${n.id}`,
          type: 'Promissória',
          title: `${n.clientName} (${formatCurrencyBRL(n.totalAmount)})`,
          subtitle: `Abertura ${formatDateBR(n.openingDate)} · ${n.installmentsCount}x`,
          tab: 'notes',
          icon: 'note',
        })
      );

    products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          p.category.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((p) =>
        out.push({
          id: `p-${p.id}`,
          type: 'Peça',
          title: p.name,
          subtitle: `${p.sku} · Tam ${p.size} · ${formatCurrencyBRL(p.salePrice)}`,
          tab: 'catalog',
          icon: 'product',
        })
      );

    appointments
      .filter((a) => a.clientName.toLowerCase().includes(q) || a.sellerName.toLowerCase().includes(q))
      .slice(0, 3)
      .forEach((a) =>
        out.push({
          id: `a-${a.id}`,
          type: 'Atendimento',
          title: `${a.clientName} — ${a.serviceType}`,
          subtitle: `${formatDateBR(a.date)} ${a.startTime} · ${a.sellerName}`,
          tab: 'appointments',
          icon: 'apt',
        })
      );

    return out;
  }, [queryText, clients, notes, products, appointments]);

  return (
    <div className="relative w-full max-w-xs hidden md:block">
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
          placeholder="Buscar cliente, peça, nota... (Ctrl+K)"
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
                  {r.icon === 'apt' && <CalendarClock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />}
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
