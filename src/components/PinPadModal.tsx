import React, { useCallback, useEffect, useState } from 'react';
import { Delete, ShieldCheck, X } from 'lucide-react';
import {
  PinValidationResult,
  resolveConfiguredMasterPinHash,
  validatePin,
} from '../lib/pinValidator';

interface PinPadModalProps {
  isOpen: boolean;
  title?: string;
  pinLength?: number;
  expectedHash?: string;
  onVerifyPin?: (pin: string) => Promise<PinValidationResult>;
  onSuccess: (verifiedPin: string) => void;
  onClose?: () => void;
}

export const PinPadModal: React.FC<PinPadModalProps> = ({
  isOpen,
  title = 'PIN da Conta Mestre',
  pinLength = 6,
  expectedHash,
  onVerifyPin,
  onSuccess,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPin('');
      setError('');
      setChecking(false);
    }
  }, [isOpen]);

  const submitPin = useCallback(
    async (candidatePin: string) => {
      setChecking(true);
      try {
        const result = onVerifyPin
          ? await onVerifyPin(candidatePin)
          : await validatePin(candidatePin, resolveConfiguredMasterPinHash(expectedHash));

        if (result.ok) {
          setPin('');
          setError('');
          onSuccess(candidatePin);
        } else {
          setError(result.reason ?? 'PIN incorreto. Tente novamente.');
          setTimeout(() => setPin(''), 300);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Erro ao validar PIN neste navegador (use HTTPS).'
        );
        setPin('');
      } finally {
        setChecking(false);
      }
    },
    [expectedHash, onSuccess, onVerifyPin]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (checking) return;
      setError('');
      setPin((prev) => {
        if (prev.length >= pinLength) return prev;
        const nextPin = prev + digit;
        if (nextPin.length === pinLength) {
          void submitPin(nextPin);
        }
        return nextPin;
      });
    },
    [checking, pinLength, submitPin]
  );

  const handleBackspace = useCallback(() => {
    if (checking) return;
    setError('');
    setPin((prev) => prev.slice(0, -1));
  }, [checking]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key >= '0' && event.key <= '9') {
        event.preventDefault();
        handleDigit(event.key);
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        handleBackspace();
      } else if (event.key === 'Escape' && onClose) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleBackspace, handleDigit, isOpen, onClose]);

  if (!isOpen) return null;

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(15, 17, 21, 0.78)', backdropFilter: 'blur(8px)' }}
    >
      <div
        className="w-full max-w-xs rounded-3xl p-6 text-center shadow-2xl"
        style={{
          backgroundColor: 'var(--tf-surface, #181b21)',
          border: '1px solid rgba(200, 169, 106, 0.28)',
          color: 'var(--tf-text, #f3f1ed)',
        }}
      >
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-medium" style={{ color: '#c8a96a' }}>
            <ShieldCheck className="h-4 w-4" />
            <span>Acesso Protegido</span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 opacity-70 transition hover:opacity-100"
              aria-label="Fechar"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <h2 className="mb-5 text-base font-semibold">{title}</h2>

        <div className="mb-3 flex justify-center gap-3">
          {Array.from({ length: pinLength }).map((_, idx) => {
            const filled = idx < pin.length;
            return (
              <span
                key={idx}
                className="h-3.5 w-3.5 rounded-full transition-all duration-150"
                style={{
                  backgroundColor: filled ? '#c8a96a' : 'transparent',
                  border: `2px solid ${error ? '#9e2a2b' : filled ? '#c8a96a' : 'rgba(200, 169, 106, 0.4)'}`,
                  transform: filled ? 'scale(1.1)' : 'scale(1)',
                }}
              />
            );
          })}
        </div>

        <p className="mb-5 min-h-[20px] text-xs" style={{ color: '#d97a7c' }}>
          {checking ? 'Verificando PIN...' : error}
        </p>

        <div className="grid grid-cols-3 gap-3">
          {keys.map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => handleDigit(digit)}
              disabled={checking}
              className="flex h-16 items-center justify-center rounded-full text-2xl font-medium transition active:scale-95"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(200, 169, 106, 0.16)',
                color: '#f3f1ed',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {digit}
            </button>
          ))}

          <div />

          <button
            type="button"
            onClick={() => handleDigit('0')}
            disabled={checking}
            className="flex h-16 items-center justify-center rounded-full text-2xl font-medium transition active:scale-95"
            style={{
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(200, 169, 106, 0.16)',
              color: '#f3f1ed',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            0
          </button>

          <button
            type="button"
            onClick={handleBackspace}
            disabled={checking || pin.length === 0}
            aria-label="Apagar"
            className="flex h-16 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-30"
            style={{
              backgroundColor: 'rgba(139, 38, 53, 0.22)',
              border: '1px solid rgba(139, 38, 53, 0.45)',
              color: '#f3f1ed',
            }}
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};
