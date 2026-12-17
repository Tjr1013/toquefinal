import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BellRing,
  Calculator,
  CalendarRange,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  KeyRound,
  Lock,
  Mail,
  MessageCircle,
  Palette,
  ScanBarcode,
  ShieldCheck,
  ShoppingBag,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  calculateBoutiquePiecePricing,
  formatCurrencyBRL,
  formatPercent,
} from '../lib/financeEngine';
import { MAX_BOUTIQUE_SELLERS, ThemeVariant } from '../types/finance';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  onOperatorSignIn: (params: {
    email: string;
    password: string;
    pin: string;
  }) => Promise<void>;
  loading: boolean;
  error: string | null;
}

type ShowcaseKey = 'clientes' | 'estoque' | 'promissorias' | 'dashboards';

const SHOWCASE_MODULES: Record<
  ShowcaseKey,
  {
    eyebrow: string;
    title: string;
    description: string;
    highlights: string[];
  }
> = {
  clientes: {
    eyebrow: 'Módulo 01 · Clientes, Score & Dossiê 360°',
    title: 'Do cadastro com medidas e score de relacionamento ao histórico completo de crediário.',
    description:
      'Centralize CPF/CNPJ validado, manequim, histórico de medidas corporais, limite de crediário, pontuação 0–1000 por relacionamento com a loja e fichas de atendimento em um dossiê unificado com PDF.',
    highlights: [
      'Score de Relacionamento & Crédito (0–1000) com faixa VIP e limite recomendado por cliente',
      'Dossiê 360° reunindo promissórias, atendimentos personalizados e disparos WhatsApp',
      'Controle de limite de crédito utilizado versus saldo disponível por cliente',
    ],
  },
  estoque: {
    eyebrow: 'Módulo 02 · Catálogo, Código de Barras & Estoque',
    title: 'Leia códigos de barras pela câmera ou leitor USB e precifique com margem real.',
    description:
      'Gerencie coleções por SKU, tamanho, cor e código de barras EAN-13, calcule o markup considerando despesas fixas, comissão, taxas de cartão e dê baixa automática no PDV.',
    highlights: [
      'Leitor de código de barras integrado via webcam ou leitor USB/Bluetooth no balcão',
      'Alertas automáticos de peças esgotadas ou abaixo do estoque mínimo com custo de reposição',
      'Emissão rápida no PDV à vista, no cartão ou gerando nota promissória parcelada',
    ],
  },
  promissorias: {
    eyebrow: 'Módulo 03 · Notas Promissórias & Alertas 30–45 Dias',
    title: 'Controle abertura, vencimentos e cobrança automática na janela crítica.',
    description:
      'Administre cada nota com data de abertura, quantidade e vencimento das parcelas, juros mensais automáticos e fila prioritária de alertas para títulos entre 30 e 45 dias de atraso.',
    highlights: [
      'Painel de Risco de Inadimplência com pontuação de 0 a 100 por cliente',
      'Mensagens prontas de cobrança e confirmação enviadas com um clique pelo WhatsApp',
      'Baixa parcial ou integral com lançamento automático no fluxo de contas e caixa',
    ],
  },
  dashboards: {
    eyebrow: 'Módulo 04 · Conta Mestre, Auditoria & Backup AES-256',
    title: 'Somente a Conta Mestre libera vendedoras (máx. 5) e audita quem adicionou ou excluiu cada dado.',
    description:
      'Transfira planilhas Excel direto para qualquer aba, gere relatórios anuais de 12 meses, diagnostique a saúde de segurança e exporte trilha global de auditoria e cofre criptografado com selo SHA-256.',
    highlights: [
      'Conta Mestre com senha e PIN exclusivo que cadastra, aprova ou bloqueia até 5 vendedoras',
      'Livro-razão global de ações registrando quem criou, editou, baixou ou excluiu cada item',
      'Exportação oficial em PDF com assinatura SHA-256 e cofre criptografado AES-256-GCM',
    ],
  },
};

export function AuthGate({ onSignIn, onOperatorSignIn, loading, error }: AuthGateProps) {
  const [landingTheme, setLandingTheme] = useState<ThemeVariant>('branco_ouro_rubi');
  const [activeShowcase, setActiveShowcase] = useState<ShowcaseKey>('clientes');
  const [heroImgError, setHeroImgError] = useState(false);

  // Login Conta Mestre / Vendedora Autorizada
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginPin, setLoginPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localAuthBusy, setLocalAuthBusy] = useState(false);

  // Simulador interativo de precificação para loja de roupas
  const [simPieceCost, setSimPieceCost] = useState(145);
  const [simMonthlyFixed, setSimMonthlyFixed] = useState(16500);
  const [simSellers, setSimSellers] = useState(3);
  const [simStoreHours, setSimStoreHours] = useState(176);
  const [simCommissionPct, setSimCommissionPct] = useState(4);
  const [simCardAndTaxPct, setSimCardAndTaxPct] = useState(9.2);
  const [simDesiredMarginPct, setSimDesiredMarginPct] = useState(32);

  const isLight = landingTheme === 'branco_ouro_rubi';

  const simResults = useMemo(() => {
    const monthlyVolumeEstimate = Math.max(40, simSellers * 65);
    const allocatedOverheadPerPiece = simMonthlyFixed / monthlyVolumeEstimate;
    const hourCost = simMonthlyFixed / Math.max(1, simStoreHours);
    const pricing = calculateBoutiquePiecePricing({
      costPrice: simPieceCost,
      packagingAndTags: 4.5,
      allocatedStoreOverhead: allocatedOverheadPerPiece,
      taxPercent: Math.max(0, simCardAndTaxPct - 3.2),
      cardFeePercent: 3.2,
      commissionPercent: simCommissionPct,
      desiredMarginPercent: simDesiredMarginPct,
    });
    const contributionPerPiece = Math.max(
      1,
      pricing.suggestedSalePrice -
        simPieceCost -
        4.5 -
        pricing.taxValue -
        pricing.cardFeeValue -
        pricing.commissionValue
    );
    const breakEvenPieces = Math.ceil(simMonthlyFixed / contributionPerPiece);
    const breakEvenRevenue = breakEvenPieces * pricing.suggestedSalePrice;
    return {
      ...pricing,
      hourCost,
      breakEvenPieces,
      breakEvenRevenue,
    };
  }, [
    simPieceCost,
    simMonthlyFixed,
    simSellers,
    simStoreHours,
    simCommissionPct,
    simCardAndTaxPct,
    simDesiredMarginPct,
  ]);

  const currentShowcase = SHOWCASE_MODULES[activeShowcase];

  const handleOperatorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalAuthBusy(true);
    try {
      await onOperatorSignIn({
        email: loginEmail,
        password: loginPassword,
        pin: loginPin,
      });
    } finally {
      setLocalAuthBusy(false);
    }
  };

  const scrollToLoginPanel = () => {
    const el = document.getElementById('acesso-boutique');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-200 ${
        isLight ? 'bg-[#FAF9F6] text-zinc-900' : 'bg-[#09090B] text-zinc-100'
      }`}
    >
      {/* Top Bar */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-xs transition-colors ${
          isLight ? 'bg-white/95 border-[#E6DFC8]' : 'bg-[#111114]/95 border-zinc-800'
        }`}
      >
        <div className="max-w-7xl mx-auto px-5 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            className={`font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 ${
              isLight ? 'text-zinc-950' : 'text-white'
            }`}
          >
            Gestão Toque Final
          </a>

          <nav
            className={`hidden md:flex items-center gap-6 text-sm font-medium ${
              isLight ? 'text-zinc-600' : 'text-zinc-300'
            }`}
          >
            <a href="#acesso-boutique" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Acesso Mestre
            </a>
            <a href="#simulador" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Simulador
            </a>
            <a href="#modulos" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Módulos
            </a>
            <a href="#crediario" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Crediário
            </a>
            <a href="#seguranca" className="hover:underline underline-offset-4 whitespace-nowrap shrink-0">
              Auditoria
            </a>
          </nav>

          <button
            type="button"
            onClick={scrollToLoginPanel}
            disabled={loading || localAuthBusy}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Entrar na Loja
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split + Master/Seller Access Gate */}
        <section
          id="inicio"
          className={`border-b ${
            isLight
              ? 'border-[#E6DFC8] bg-gradient-to-b from-white via-[#FAF7EE] to-[#FAF9F6]'
              : 'border-zinc-800 bg-gradient-to-b from-[#09090B] via-[#111114] to-[#09090B]'
          }`}
        >
          <div className="max-w-7xl mx-auto px-5 py-10 lg:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p
                    className={`text-xs font-semibold tracking-wider ${
                      isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'
                    }`}
                  >
                    Toque Final Boutique · Governança, Crediário &amp; Estoque
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setLandingTheme((prev) =>
                        prev === 'branco_ouro_rubi' ? 'obsidian_rubi_ouro' : 'branco_ouro_rubi'
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                      isLight
                        ? 'bg-white border-[#D4AF37]/60 text-zinc-800 hover:bg-[#FEF9E7]'
                        : 'bg-[#18181B] border-amber-500/40 text-amber-300 hover:border-amber-400'
                    }`}
                  >
                    <Palette className="w-3.5 h-3.5" />
                    <span>{isLight ? 'Ver tema Preto & Rubi' : 'Ver tema Branco & Dourado'}</span>
                  </button>
                </div>

                <h1
                  className={`font-display text-[clamp(2rem,3.4vw,3.1rem)] font-extrabold tracking-tight leading-[1.1] max-w-2xl text-balance ${
                    isLight ? 'text-zinc-950' : 'text-white'
                  }`}
                >
                  Domine o crediário, o estoque e a auditoria da sua boutique com controle mestre.
                </h1>

                <p
                  className={`text-sm sm:text-base leading-relaxed max-w-xl ${
                    isLight ? 'text-zinc-600' : 'text-zinc-300'
                  }`}
                >
                  Gerencie clientes com Score de Relacionamento (0–1000), fichas de medidas, código de barras,
                  notas promissórias 30–45 dias, até {MAX_BOUTIQUE_SELLERS} vendedoras liberadas pela Conta Mestre
                  e trilha completa de auditoria de quem criou, alterou ou excluiu cada registro.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <a
                    href="#simulador"
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 ${
                      isLight
                        ? 'bg-[#FEF9E7] text-zinc-900 border-[#D4AF37] hover:bg-[#FBF3D5]'
                        : 'bg-[#18181B] text-amber-300 border-amber-500/50 hover:border-amber-400'
                    }`}
                  >
                    <Calculator className="w-4 h-4" />
                    <span>Simular Preço de Peça</span>
                  </a>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      isLight ? 'text-zinc-600' : 'text-zinc-400'
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    Acesso restrito a Conta Mestre e Vendedoras liberadas (máx. {MAX_BOUTIQUE_SELLERS})
                  </span>
                </div>
              </div>

              {/* Compact Quantitative Strip */}
              <div
                className={`pt-4 border-t grid grid-cols-3 gap-4 text-xs ${
                  isLight ? 'border-[#E6DFC8]' : 'border-zinc-800'
                }`}
              >
                <div>
                  <span className="font-mono tabular-nums text-lg font-bold text-red-600 block">
                    0–1000
                  </span>
                  <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>
                    Score de relacionamento por cliente
                  </span>
                </div>
                <div>
                  <span
                    className={`font-mono tabular-nums text-lg font-bold block ${
                      isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'
                    }`}
                  >
                    Máx. {MAX_BOUTIQUE_SELLERS}
                  </span>
                  <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>
                    Vendedoras liberadas pela Conta Mestre
                  </span>
                </div>
                <div>
                  <span
                    className={`font-mono tabular-nums text-lg font-bold block ${
                      isLight ? 'text-zinc-900' : 'text-white'
                    }`}
                  >
                    SHA-256
                  </span>
                  <span className={isLight ? 'text-zinc-600' : 'text-zinc-400'}>
                    Auditoria global, cofre AES-256 &amp; PDFs
                  </span>
                </div>
              </div>
            </div>

            {/* Right Column: Master / Approved Seller Login Gate */}
            <div className="lg:col-span-6" id="acesso-boutique">
              <div
                className={`rounded-2xl border p-6 shadow-xl space-y-5 ${
                  isLight
                    ? 'bg-white border-[#D4AF37]/70'
                    : 'bg-[#111114] border-amber-500/40'
                }`}
              >
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-zinc-800/30">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-red-600">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Portal Autenticado Toque Final Boutique</span>
                    </div>
                    <h2
                      className={`font-display text-lg font-bold mt-1 ${
                        isLight ? 'text-zinc-950' : 'text-white'
                      }`}
                    >
                      Entrar com Conta Mestre ou Vendedora Liberada
                    </h2>
                    <p className={`text-xs mt-0.5 ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                      Vendedoras só conseguem entrar após cadastro e aprovação explícita da Conta Mestre.
                    </p>
                  </div>
                  <UserCheck className="w-6 h-6 text-[#D4AF37] shrink-0" />
                </div>

                {error && (
                  <div className="p-3 bg-red-950/90 border border-red-700 rounded-xl flex items-start gap-2.5 text-xs text-red-100">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                    <span>{error}</span>
                  </div>
                )}

                <form onSubmit={handleOperatorSubmit} className="space-y-3.5">
                  <div>
                    <label
                      className={`block text-xs font-semibold mb-1 ${
                        isLight ? 'text-zinc-700' : 'text-zinc-300'
                      }`}
                    >
                      E-mail da Conta Mestre ou Vendedora *
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="email@boutique.com"
                        className={`w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border ${
                          isLight
                            ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950'
                            : 'bg-[#18181B] border-zinc-700 text-white'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        className={`block text-xs font-semibold mb-1 ${
                          isLight ? 'text-zinc-700' : 'text-zinc-300'
                        }`}
                      >
                        Senha *
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          placeholder="••••••••"
                          className={`w-full pl-3 pr-9 py-2.5 text-sm rounded-xl border ${
                            isLight
                              ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950'
                              : 'bg-[#18181B] border-zinc-700 text-white'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        className={`block text-xs font-semibold mb-1 ${
                          isLight ? 'text-zinc-700' : 'text-zinc-300'
                        }`}
                      >
                        PIN de Segurança
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-[#D4AF37] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          value={loginPin}
                          onChange={(e) => setLoginPin(e.target.value)}
                          placeholder="PIN mestre ou vendedora"
                          className={`w-full pl-9 pr-3 py-2.5 text-sm font-mono rounded-xl border ${
                            isLight
                              ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950'
                              : 'bg-[#18181B] border-zinc-700 text-white'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || localAuthBusy}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>{localAuthBusy ? 'Validando Credenciais...' : 'Entrar com E-mail, Senha & PIN'}</span>
                  </button>
                </form>

                <div className="relative flex items-center py-1">
                  <div className={`flex-grow border-t ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`} />
                  <span className={`px-3 text-[11px] uppercase tracking-wider ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                    ou sincronização em nuvem
                  </span>
                  <div className={`flex-grow border-t ${isLight ? 'border-zinc-200' : 'border-zinc-800'}`} />
                </div>

                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={loading || localAuthBusy}
                  className={`w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                    isLight
                      ? 'bg-[#FAF9F6] text-zinc-900 border-zinc-300 hover:border-amber-500'
                      : 'bg-[#18181B] text-zinc-100 border-zinc-700 hover:border-amber-400'
                  }`}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                  <span>{loading ? 'Conectando...' : 'Conectar Nuvem Google (Conta Mestre ou Autorizada)'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Seção 1: Simulador Interativo de Precificação de Moda */}
        <section
          id="simulador"
          className={`max-w-7xl mx-auto px-5 py-14 border-b ${
            isLight ? 'border-[#E6DFC8]' : 'border-zinc-800'
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8">
            <div className="space-y-2 max-w-2xl">
              <p
                className={`text-xs font-semibold tracking-wider ${
                  isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'
                }`}
              >
                01. Simulador de Markup &amp; Ponto de Equilíbrio
              </p>
              <h2
                className={`font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance ${
                  isLight ? 'text-zinc-950' : 'text-white'
                }`}
              >
                Calcule o preço ideal da peça antes de etiquetar o cabide.
              </h2>
              <p className={`text-sm ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                Simule despesas fixas da loja, comissão de vendedora, taxas de cartão e margem líquida
                desejada para proteger o caixa da boutique.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div
              className={`lg:col-span-7 rounded-2xl border p-6 space-y-5 ${
                isLight ? 'bg-white border-[#E6DFC8]' : 'bg-[#111114] border-zinc-800'
              }`}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Custo de Compra da Peça (R$)
                  </label>
                  <input
                    type="number"
                    min={10}
                    step={5}
                    value={simPieceCost}
                    onChange={(e) => setSimPieceCost(Math.max(1, Number(e.target.value) || 0))}
                    className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                      isLight ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950' : 'bg-[#18181B] border-zinc-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Despesas Fixas Mensais da Loja (R$)
                  </label>
                  <input
                    type="number"
                    min={500}
                    step={500}
                    value={simMonthlyFixed}
                    onChange={(e) => setSimMonthlyFixed(Math.max(0, Number(e.target.value) || 0))}
                    className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                      isLight ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950' : 'bg-[#18181B] border-zinc-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Vendedoras Ativas (Máx. {MAX_BOUTIQUE_SELLERS})
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={MAX_BOUTIQUE_SELLERS}
                    value={simSellers}
                    onChange={(e) =>
                      setSimSellers(Math.min(MAX_BOUTIQUE_SELLERS, Math.max(1, Number(e.target.value) || 1)))
                    }
                    className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                      isLight ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950' : 'bg-[#18181B] border-zinc-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Horas de Loja / Mês
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={360}
                    value={simStoreHours}
                    onChange={(e) => setSimStoreHours(Math.max(20, Number(e.target.value) || 176))}
                    className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                      isLight ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950' : 'bg-[#18181B] border-zinc-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Comissão Vendedora (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    step={0.5}
                    value={simCommissionPct}
                    onChange={(e) => setSimCommissionPct(Math.max(0, Number(e.target.value) || 0))}
                    className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                      isLight ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950' : 'bg-[#18181B] border-zinc-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isLight ? 'text-zinc-700' : 'text-zinc-300'}`}>
                    Impostos + Taxa Cartão (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step={0.2}
                    value={simCardAndTaxPct}
                    onChange={(e) => setSimCardAndTaxPct(Math.max(0, Number(e.target.value) || 0))}
                    className={`w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border ${
                      isLight ? 'bg-[#FAF9F6] border-zinc-300 text-zinc-950' : 'bg-[#18181B] border-zinc-700 text-white'
                    }`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                  <span className={isLight ? 'text-zinc-700' : 'text-zinc-300'}>
                    Margem Líquida Alvo na Peça
                  </span>
                  <span className="font-mono tabular-nums text-red-600 font-bold">
                    {simDesiredMarginPct}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={60}
                  value={simDesiredMarginPct}
                  onChange={(e) => setSimDesiredMarginPct(Number(e.target.value))}
                  className="w-full accent-red-600 cursor-pointer"
                />
              </div>
            </div>

            <div
              className={`lg:col-span-5 rounded-2xl border p-6 flex flex-col justify-between space-y-5 ${
                isLight ? 'bg-white border-[#D4AF37]/60' : 'bg-[#111114] border-amber-500/40'
              }`}
            >
              <div className="space-y-2">
                <p className={`text-xs font-semibold ${isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'}`}>
                  Preço de Etiqueta Recomendado
                </p>
                <p className={`font-mono tabular-nums text-4xl font-extrabold ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                  {formatCurrencyBRL(simResults.suggestedSalePrice)}
                </p>
                <p className={`text-xs ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                  Markup de{' '}
                  <strong className="font-mono tabular-nums">
                    {simResults.markupFactor.toFixed(2)}x ({formatPercent(simResults.markupPercent)})
                  </strong>{' '}
                  sobre o custo de compra da peça.
                </p>
              </div>

              <div className={`grid grid-cols-2 gap-3 pt-4 border-t text-xs ${isLight ? 'border-[#E6DFC8]' : 'border-zinc-800'}`}>
                <div>
                  <span className={isLight ? 'text-zinc-500' : 'text-zinc-400'}>Lucro Líquido / Peça</span>
                  <p className="font-mono tabular-nums text-base font-bold text-emerald-600 mt-0.5">
                    {formatCurrencyBRL(simResults.netProfitPerPiece)}
                  </p>
                </div>
                <div>
                  <span className={isLight ? 'text-zinc-500' : 'text-zinc-400'}>Custo Hora-Loja</span>
                  <p className={`font-mono tabular-nums text-base font-bold mt-0.5 ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                    {formatCurrencyBRL(simResults.hourCost)}/h
                  </p>
                </div>
                <div>
                  <span className={isLight ? 'text-zinc-500' : 'text-zinc-400'}>Ponto de Equilíbrio (Peças)</span>
                  <p className="font-mono tabular-nums text-base font-bold text-red-600 mt-0.5">
                    {simResults.breakEvenPieces} peças/mês
                  </p>
                </div>
                <div>
                  <span className={isLight ? 'text-zinc-500' : 'text-zinc-400'}>Meta Mínima (Caixa)</span>
                  <p className={`font-mono tabular-nums text-base font-bold mt-0.5 ${isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'}`}>
                    {formatCurrencyBRL(simResults.breakEvenRevenue)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={scrollToLoginPanel}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer"
              >
                <span>Aplicar no Catálogo da Minha Boutique</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Seção 2: Vitrine dos 4 Módulos */}
        <section
          id="modulos"
          className={`max-w-7xl mx-auto px-5 py-14 border-b ${
            isLight ? 'border-[#E6DFC8]' : 'border-zinc-800'
          }`}
        >
          <div className="space-y-2 mb-6">
            <p className={`text-xs font-semibold tracking-wider ${isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'}`}>
              02. Ecossistema Completo da Loja de Roupas
            </p>
            <h2 className={`font-display text-2xl sm:text-3xl font-bold tracking-tight ${isLight ? 'text-zinc-950' : 'text-white'}`}>
              Cada rotina da Toque Final Boutique conectada em tempo real.
            </h2>
          </div>

          <div
            className={`flex flex-wrap gap-1.5 p-1.5 rounded-xl border mb-6 ${
              isLight ? 'bg-white border-[#E6DFC8]' : 'bg-[#111114] border-zinc-800'
            }`}
          >
            {(
              [
                { id: 'clientes', label: '01. Clientes, Score & Dossiê', icon: <Users className="w-3.5 h-3.5" /> },
                { id: 'estoque', label: '02. Estoque & Barras', icon: <ScanBarcode className="w-3.5 h-3.5" /> },
                { id: 'promissorias', label: '03. Promissórias 30–45d', icon: <BellRing className="w-3.5 h-3.5" /> },
                { id: 'dashboards', label: '04. Conta Mestre & Auditoria', icon: <BarChart3 className="w-3.5 h-3.5" /> },
              ] as { id: ShowcaseKey; label: string; icon: React.ReactNode }[]
            ).map((tab) => {
              const active = activeShowcase === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveShowcase(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-red-600 text-white'
                      : isLight
                        ? 'text-zinc-700 hover:bg-zinc-100'
                        : 'text-zinc-300 hover:bg-[#18181B]'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div
              className={`lg:col-span-7 rounded-2xl border p-6 sm:p-8 flex flex-col justify-between space-y-6 ${
                isLight ? 'bg-white border-[#E6DFC8]' : 'bg-[#111114] border-zinc-800'
              }`}
            >
              <div className="space-y-3">
                <p className={`text-xs font-semibold ${isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'}`}>
                  {currentShowcase.eyebrow}
                </p>
                <h3 className={`font-display text-xl sm:text-2xl font-bold leading-snug ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                  {currentShowcase.title}
                </h3>
                <p className={`text-sm leading-relaxed ${isLight ? 'text-zinc-600' : 'text-zinc-300'}`}>
                  {currentShowcase.description}
                </p>
              </div>

              <ul className="space-y-2.5 text-sm">
                {currentShowcase.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className={isLight ? 'text-zinc-700' : 'text-zinc-200'}>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={scrollToLoginPanel}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors cursor-pointer"
                >
                  <span>Entrar e Acessar Módulo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div
                className={`h-full min-h-[280px] rounded-2xl overflow-hidden border relative ${
                  isLight ? 'border-[#D4AF37]/50 bg-white' : 'border-zinc-800 bg-[#111114]'
                }`}
              >
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/boutique_hero_showroom_1797457513191.jpg"
                    alt="Showroom da Toque Final Boutique"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[280px] flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#18181B] to-zinc-900">
                    <ShoppingBag className="w-10 h-10 text-[#D4AF37] mb-2" />
                    <p className="text-sm font-semibold text-white">Toque Final Boutique</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent text-white">
                  <p className="text-xs font-semibold text-[#F3D372]">Atendimento por Vendedora &amp; Agenda .ics</p>
                  <p className="text-xs text-zinc-200 mt-0.5">
                    Filtro por vendedora no topo, lembretes no WhatsApp e metas individuais de comissão.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Seção 3: 3 Pilares */}
        <section className="max-w-7xl mx-auto px-5 py-14 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div
            id="crediario"
            className={`rounded-xl border p-6 flex flex-col justify-between space-y-4 ${
              isLight ? 'bg-white border-[#E6DFC8]' : 'bg-[#111114] border-zinc-800'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-600">
                <BellRing className="w-4 h-4" />
                <span>Crediário, Score &amp; Alertas 30–45 Dias</span>
              </div>
              <h3 className={`font-display text-lg font-bold ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                Score 0–1000 e risco de inadimplência
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                Acompanhe o envelhecimento completo da carteira, pontuação individual de relacionamento por
                cliente e disparo direto de cobrança amigável pelo WhatsApp com histórico registrado.
              </p>
            </div>
            <button
              type="button"
              onClick={scrollToLoginPanel}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
            >
              <span>Abrir Painel de Promissórias</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            id="financeiro"
            className={`rounded-xl border p-6 flex flex-col justify-between space-y-4 ${
              isLight ? 'bg-white border-[#E6DFC8]' : 'bg-[#111114] border-zinc-800'
            }`}
          >
            <div className="space-y-2.5">
              <div className={`flex items-center gap-2 text-xs font-semibold ${isLight ? 'text-[#8C6A10]' : 'text-[#F3D372]'}`}>
                <CalendarRange className="w-4 h-4" />
                <span>Relatórios Anuais, Metas &amp; DRE</span>
              </div>
              <h3 className={`font-display text-lg font-bold ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                Metas diárias, projeção 3 meses e exportação PDF
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                Acompanhe faturamento mês a mês (MoM%), saldo consolidado por conta bancária,
                despesas fixas versus variáveis e gere relatórios executivos prontos em PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={scrollToLoginPanel}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
            >
              <span>Acessar Dashboards Financeiros</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            id="seguranca"
            className={`rounded-xl border p-6 flex flex-col justify-between space-y-4 ${
              isLight ? 'bg-white border-[#E6DFC8]' : 'bg-[#111114] border-zinc-800'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600">
                <Lock className="w-4 h-4" />
                <span>Conta Mestre, Auditoria Global &amp; Cofre</span>
              </div>
              <h3 className={`font-display text-lg font-bold ${isLight ? 'text-zinc-950' : 'text-white'}`}>
                Liberação de acessos e trilha quem-fez-o-quê
              </h3>
              <p className={`text-xs leading-relaxed ${isLight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                Apenas a Conta Mestre cadastra e aprova vendedoras (até {MAX_BOUTIQUE_SELLERS}), audita
                cada adição ou exclusão em tempo real e emite relatórios técnicos com selo SHA-256.
              </p>
            </div>
            <button
              type="button"
              onClick={scrollToLoginPanel}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:underline cursor-pointer"
            >
              <span>Acessar Governança Mestre</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className={`border-t ${
          isLight ? 'border-[#E6DFC8] bg-white text-zinc-600' : 'border-zinc-800 bg-[#111114] text-zinc-400'
        }`}
      >
        <div className="max-w-7xl mx-auto px-5 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <span className={`font-display font-bold ${isLight ? 'text-zinc-950' : 'text-white'}`}>
              Gestão Toque Final
            </span>
            <span aria-hidden="true">·</span>
            <span>Toque Final Boutique — Crediário, Estoque &amp; Inteligência Comercial</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Dados protegidos em nuvem
            </span>
            <span className="inline-flex items-center gap-1">
              <FileSpreadsheet className="w-3.5 h-3.5 text-amber-500" />
              Planilhas Excel
            </span>
            <span className="inline-flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-red-500" />
              Relatórios PDF
            </span>
            <span className="inline-flex items-center gap-1">
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
              WhatsApp Hub
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
