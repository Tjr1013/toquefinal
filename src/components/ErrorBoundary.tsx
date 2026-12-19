import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  sectionLabel?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado ao carregar o painel.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(
      `[ErrorBoundary${this.props.sectionLabel ? ` · ${this.props.sectionLabel}` : ''}]`,
      error,
      info.componentStack
    );
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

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

      const isSection = Boolean(this.props.sectionLabel);
      return (
        <div
          className={
            isSection
              ? 'w-full rounded-2xl border border-red-500/40 bg-[#111114] p-6 text-zinc-100 shadow-2xl'
              : 'min-h-screen bg-[#09090B] flex items-center justify-center p-6 text-zinc-100'
          }
        >
          <div
            className={
              isSection
                ? 'max-w-xl space-y-4'
                : 'max-w-md w-full bg-[#111114] border border-zinc-800 rounded-2xl p-6 shadow-2xl space-y-4'
            }
          >
            <div className="w-11 h-11 rounded-xl bg-red-950/60 border border-red-800/60 flex items-center justify-center text-red-500">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-white">
                {isSection
                  ? `Não foi possível renderizar "${this.props.sectionLabel}"`
                  : 'Falha ao processar solicitação'}
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">{friendly}</p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {isSection && (
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  Tentar novamente
                </button>
              )}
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
        </div>
      );
    }

    return this.props.children;
  }
}
