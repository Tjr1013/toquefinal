import React, { useState } from 'react';
import { Delete, KeyRound, Lock, ShieldCheck, Unlock } from 'lucide-react';
import { hashPinCode, normalizePinInput } from '../lib/rbac';

interface PinLockOverlayProps {
  open: boolean;
  businessName: string;
  pinCodeHash: string;
  onUnlock: () => void;
  onVerifyServerMasterPin?: (pin: string) => Promise<boolean>;
  onEmergencyDisablePin?: () => Promise<void>;
}

export const PinLockOverlay: React.FC<PinLockOverlayProps> = ({
  open,
  businessName,
  pinCodeHash,
  onUnlock,
  onVerifyServerMasterPin,
  onEmergencyDisablePin,
}) => {
  const [pinValue, setPinValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  if (!open) return null;

  const verifyPin = async (rawPin: string) => {
    const clean = normalizePinInput(rawPin);
    if (clean.length < 4) {
      setError('Informe pelo menos 4 caracteres no PIN.');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const hashed = await hashPinCode(clean);
      let isMatch = Boolean(pinCodeHash) && hashed === pinCodeHash;
      if (!isMatch && onVerifyServerMasterPin) {
        try {
          isMatch = await onVerifyServerMasterPin(clean);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'PIN incorreto. Tente novamente.');
          return;
        }
      }
      if (isMatch) {
        setPinValue('');
        setError(null);
        onUnlock();
      } else {
        setError('PIN incorreto. Tente novamente.');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyPin(pinValue);
  };

  const handlePressDigit = (d: string) => {
    if (checking || pinValue.length >= 16) return;
    setError(null);
    setPinValue((prev) => `${prev}${d}`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#09090B]/95 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-[#111114] border border-amber-500/40 rounded-2xl p-6 shadow-2xl space-y-5">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-600/20 border border-amber-400/50 flex items-center justify-center">
            <Lock className="w-6 h-6 text-amber-400" />
          </div>
          <h2 className="font-display text-lg font-bold text-white">
            Bloqueio de Balcão — {businessName}
          </h2>
          <p className="text-xs text-zinc-400">
            Digite o PIN configurado neste perfil para ocultar novamente as telas abertas.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="relative">
            <KeyRound className="w-4 h-4 text-amber-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              autoFocus
              maxLength={16}
              value={pinValue}
              onChange={(e) => {
                setPinValue(e.target.value.replace(/[^a-zA-Z0-9]/g, '').slice(0, 16));
                setError(null);
              }}
              placeholder="Digite o PIN..."
              className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-[#18181B] border border-zinc-700 focus:border-amber-400 rounded-xl text-white text-center tracking-widest"
            />
          </div>

          {error && (
            <p className="text-center text-xs font-semibold text-red-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={checking || pinValue.length < 4}
            className="w-full py-2.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-xl transition-colors"
          >
            {checking ? 'Verificando...' : 'Desbloquear Painel'}
          </button>
        </form>

        {/* Quick Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => handlePressDigit(d)}
              className="h-10 rounded-xl bg-[#18181B] border border-zinc-800 hover:border-amber-400/60 text-sm font-mono font-bold text-white transition-colors"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              setPinValue('');
              setError(null);
            }}
            className="h-10 rounded-xl bg-[#18181B] border border-zinc-800 hover:border-zinc-600 text-xs font-semibold text-zinc-400"
          >
            Limpar
          </button>
          <button
            type="button"
            onClick={() => handlePressDigit('0')}
            className="h-10 rounded-xl bg-[#18181B] border border-zinc-800 hover:border-amber-400/60 text-sm font-mono font-bold text-white transition-colors"
          >
            0
          </button>
          <button
            type="button"
            onClick={() => setPinValue((prev) => prev.slice(0, -1))}
            aria-label="Apagar caractere"
            className="h-10 rounded-xl bg-[#18181B] border border-zinc-800 hover:border-zinc-600 flex items-center justify-center text-zinc-300"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>

        {onEmergencyDisablePin && (
          <div className="pt-2 border-t border-zinc-800 text-center">
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="text-[11px] text-zinc-500 hover:text-amber-400 transition-colors"
              >
                Esqueceu o PIN? Redefinir via sessão proprietária
              </button>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] text-amber-300">
                  Desativar bloqueio de PIN desta conta proprietária?
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="px-3 py-1 text-xs bg-zinc-800 text-zinc-300 rounded-lg"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmReset(false);
                      void onEmergencyDisablePin();
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold bg-red-600 text-white rounded-lg"
                  >
                    <Unlock className="w-3 h-3" />
                    Desbloquear
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
          <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
          <span>Proteção alfanumérica Toque Final</span>
        </div>
      </div>
    </div>
  );
};
