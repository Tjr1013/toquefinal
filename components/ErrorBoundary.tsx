import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado ao carregar o painel.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Ocorreu uma falha de permissão ou conexão ao sincronizar seus dados.';
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed?.error) {
          friendly = `Erro de acesso (${parsed.operationType || 'leitura'}): ${parsed.error}`;
        }
      } catch {
        friendly = this.state.errorMessage;
      }

      return (
        <div className="min-h-screen bg-[#09090B] flex items-center justify-center p-6 text-zinc-100">
          <div className="max-w-md w-full bg-[#111114] border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="w-11 h-11 rounded-xl bg-red-950/60 border border-red-800/60 flex items-center justify-center text-red-500">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-white">
                Falha ao processar solicitação
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Recarregar Gestão Toque Final
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
