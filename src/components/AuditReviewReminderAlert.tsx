import React from 'react';
import { ArrowUpRight, CheckCircle2, ShieldAlert } from 'lucide-react';
import { AuditReviewEvaluation } from '../lib/rbac';

interface AuditReviewReminderAlertProps {
  businessName: string;
  evaluation: AuditReviewEvaluation;
  onOpenAudit: () => void;
  onMarkReviewed: () => Promise<void>;
}

export const AuditReviewReminderAlert: React.FC<AuditReviewReminderAlertProps> = ({
  businessName,
  evaluation,
  onOpenAudit,
  onMarkReviewed,
}) => {
  const [marking, setMarking] = React.useState(false);

  if (!evaluation.isOverdue) return null;

  const hasBlocked = evaluation.blockedCount > 0;
  const headline =
    evaluation.daysSinceReview !== null
      ? `Logs de auditoria da ${businessName} sem revisão há ${evaluation.daysSinceReview} dia(s)`
      : `Revisão periódica de segurança e auditoria pendente (${evaluation.pendingReviewCount} evento(s))`;

  const handleMark = async () => {
    if (marking) return;
    setMarking(true);
    try {
      await onMarkReviewed();
    } finally {
      setMarking(false);
    }
  };

  return (
    <section
      role="alert"
      className={`rounded-xl border px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
        hasBlocked
          ? 'bg-red-950/40 border-red-700/60 text-white'
          : 'bg-[#18181B] border-amber-500/45 text-white'
      }`}
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="w-10 h-10 rounded-lg bg-[#111114] border border-zinc-800 flex items-center justify-center shrink-0 text-amber-400">
          <ShieldAlert className="w-5 h-5" />
        </div>
        <div className="space-y-1 min-w-0">
          <h3 className="font-display text-sm font-bold text-white">{headline}</h3>
          <p className="text-xs text-zinc-300">
            Recomendamos conferir os registros de alterações de crediário, exclusões e bloqueios de PIN a cada 7 dias.
            {hasBlocked ? ` Atenção: ${evaluation.blockedCount} tentativa(s) bloqueada(s).` : ''}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenAudit}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-black bg-amber-400 hover:bg-amber-300 rounded-lg"
        >
          Abrir Auditoria
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={marking}
          onClick={() => void handleMark()}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 rounded-lg"
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          {marking ? 'Confirmando...' : 'Marcar Revisado Agora'}
        </button>
      </div>
    </section>
  );
};
