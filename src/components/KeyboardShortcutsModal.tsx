import { Keyboard, X } from 'lucide-react';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl + K', desc: 'Abrir busca global rápida (Clientes, Notas, Peças)' },
  { keys: 'Alt + 1', desc: 'Ir para Visão Geral & Gráficos' },
  { keys: 'Alt + 2', desc: 'Ir para Clientes & Ficha de Cadastro' },
  { keys: 'Alt + 3', desc: 'Ir para Notas Promissórias (Crediário)' },
  { keys: 'Alt + 4', desc: 'Ir para Alertas 30–45 Dias' },
  { keys: 'Alt + 5', desc: 'Ir para Catálogo, PDV & Código de Barras' },
  { keys: '?', desc: 'Mostrar ou ocultar esta lista de atalhos' },
  { keys: 'Esc', desc: 'Fechar buscas ou modais abertos' },
];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#111114] border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-red-500" />
            <h3 className="font-display text-base font-bold text-white">
              Atalhos de Teclado
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              className="flex items-center justify-between gap-3 py-1.5 border-b border-zinc-800/60 last:border-0 text-xs"
            >
              <span className="text-zinc-300">{s.desc}</span>
              <kbd className="px-2 py-1 font-mono text-[11px] font-semibold bg-[#18181B] border border-zinc-700 text-red-400 rounded">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
