import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ScanBarcode, Search, VideoOff, X } from 'lucide-react';
import { BoutiqueProduct } from '../types/finance';
import { formatCurrencyBRL } from '../lib/financeEngine';

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export function playScanBeep(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.11);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.11);
  } catch {
    // Ignore audio context restriction
  }
}

export function useGlobalBarcodeWedge(
  enabled: boolean,
  onBarcodeScanned: (code: string) => void
): void {
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const callbackRef = useRef(onBarcodeScanned);
  callbackRef.current = onBarcodeScanned;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (isInput) return;

      const now = Date.now();
      if (e.key === 'Enter') {
        const code = bufferRef.current.trim();
        bufferRef.current = '';
        if (code.length >= 6) {
          e.preventDefault();
          playScanBeep();
          callbackRef.current(code);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (now - lastKeyTimeRef.current > 80) {
          bufferRef.current = e.key;
        } else {
          bufferRef.current += e.key;
        }
        lastKeyTimeRef.current = now;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}

interface BarcodeScannerModalProps {
  open: boolean;
  mode: 'lookup' | 'assign';
  products?: BoutiqueProduct[];
  onClose: () => void;
  onDetectedCode: (code: string, matchedProduct?: BoutiqueProduct) => void;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  mode,
  products = [],
  onClose,
  onDetectedCode,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const supportsBarcodeDetector =
    typeof window !== 'undefined' && typeof window.BarcodeDetector === 'function';

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualCode('');
      setCameraError(null);
      setLastScanned('');
    }
  }, [open]);

  useEffect(() => {
    if (!open || !cameraActive) return;
    let cancelled = false;
    let rafId = 0;

    const startScanning = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (!window.BarcodeDetector) {
          setCameraError(
            'Navegador sem leitor nativo BarcodeDetector. Use o leitor USB/Bluetooth ou digite o código EAN abaixo.'
          );
          return;
        }

        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'],
        });

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const results = await detector.detect(videoRef.current);
              const hit = results.find((r) => r.rawValue && r.rawValue.trim().length >= 4);
              if (hit?.rawValue) {
                const code = hit.rawValue.trim();
                playScanBeep();
                setLastScanned(code);
                const match = products.find(
                  (p) =>
                    (p.barcode && p.barcode.toLowerCase() === code.toLowerCase()) ||
                    p.sku.toLowerCase() === code.toLowerCase()
                );
                stopCamera();
                onDetectedCode(code, match);
                return;
              }
            }
          } catch {
            // Continue frame loop
          }
          rafId = requestAnimationFrame(() => {
            void tick();
          });
        };

        rafId = requestAnimationFrame(() => {
          void tick();
        });
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `Câmera indisponível (${err.message}). Utilize o leitor USB ou digite o código.`
            : 'Não foi possível acessar a câmera.'
        );
        setCameraActive(false);
      }
    };

    void startScanning();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopCamera();
    };
  }, [open, cameraActive, products, onDetectedCode]);

  if (!open) return null;

  const trimmed = manualCode.trim().toLowerCase();
  const matchedList =
    trimmed.length >= 2
      ? products.filter(
          (p) =>
            (p.barcode && p.barcode.toLowerCase().includes(trimmed)) ||
            p.sku.toLowerCase().includes(trimmed) ||
            p.name.toLowerCase().includes(trimmed)
        )
      : [];

  const handleSubmitCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    playScanBeep();
    const exactMatch = products.find(
      (p) =>
        (p.barcode && p.barcode.toLowerCase() === clean.toLowerCase()) ||
        p.sku.toLowerCase() === clean.toLowerCase()
    );
    setLastScanned(clean);
    onDetectedCode(clean, exactMatch);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#111114] border border-amber-500/40 rounded-2xl w-full max-w-lg p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-red-600/20 border border-amber-400/40 flex items-center justify-center">
              <ScanBarcode className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-white">
                {mode === 'assign'
                  ? 'Capturar Código de Barras da Peça'
                  : 'Leitor de Código de Barras — PDV Boutique'}
              </h3>
              <p className="text-xs text-zinc-400">
                Compatível com leitor USB/Bluetooth, câmera EAN-13 ou busca rápida por SKU
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 text-zinc-400 hover:text-white rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Manual / USB Wedge Scanner Input */}
        <form onSubmit={handleSubmitCode} className="space-y-2">
          <label className="block text-xs font-medium text-zinc-300">
            Bipar com leitor USB/Bluetooth ou digitar EAN-13 / SKU
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Ex: 7898600100011 ou TF-VES-01"
                className="w-full pl-9 pr-3 py-2.5 text-sm font-mono bg-[#18181B] border border-zinc-700 focus:border-amber-400 rounded-lg text-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap"
            >
              {mode === 'assign' ? 'Aplicar Código' : 'Localizar'}
            </button>
          </div>
        </form>

        {/* Camera Barcode Scanner */}
        <div className="bg-[#18181B] border border-zinc-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Camera className="w-4 h-4 text-amber-400" />
              <span>Leitura por Câmera (EAN-13 / Code 128)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCameraError(null);
                setCameraActive((v) => !v);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                cameraActive
                  ? 'bg-zinc-800 text-zinc-200 border border-zinc-700'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30'
              }`}
            >
              {cameraActive ? 'Desligar Câmera' : 'Ativar Câmera'}
            </button>
          </div>

          {!supportsBarcodeDetector && (
            <p className="text-[11px] text-zinc-400">
              Dica: leitores de código de barras USB ou Bluetooth funcionam instantaneamente no campo acima sem precisar de câmera.
            </p>
          )}

          {cameraError && (
            <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-800/60 text-xs text-red-300 flex items-center gap-2">
              <VideoOff className="w-4 h-4 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {cameraActive && (
            <div className="relative overflow-hidden rounded-lg border border-amber-500/40 bg-black aspect-video">
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-red-500/80 shadow-[0_0_12px_rgba(220,38,38,0.9)]" />
            </div>
          )}

          {lastScanned && (
            <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-700/50 text-xs text-emerald-300 flex items-center gap-2 font-mono">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Código lido: {lastScanned}
            </div>
          )}
        </div>

        {/* Live Match List in Lookup Mode */}
        {mode === 'lookup' && matchedList.length > 0 && (
          <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800 max-h-48 overflow-y-auto bg-[#18181B]">
            {matchedList.slice(0, 6).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  playScanBeep();
                  onDetectedCode(p.barcode || p.sku, p);
                }}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-zinc-900/60 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">{p.name}</div>
                  <div className="text-[11px] font-mono text-zinc-400">
                    EAN: {p.barcode || '—'} · SKU: {p.sku} · Tam {p.size} · Estoque: {p.stockQty}
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-amber-400 shrink-0">
                  {formatCurrencyBRL(p.salePrice)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
