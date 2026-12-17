import { todayISO } from './financeEngine';

export interface ParsedWhatsappBooking {
  clientName: string;
  clientWhatsapp: string;
  date: string;
  startTime: string;
  serviceType: string;
  sellerName: string;
  roomLabel: string;
  estimatedValue: number;
  notes: string;
  confidence: 'alta' | 'media' | 'baixa';
}

export interface BoutiqueMessagePreset {
  id: string;
  label: string;
  category: 'cobranca_30_45' | 'lembrete_provador' | 'colecao_nova' | 'pos_venda';
  template: string;
}

export const BOUTIQUE_WHATSAPP_PRESETS: BoutiqueMessagePreset[] = [
  {
    id: 'cobranca_amigavel_30_45',
    label: 'Cobrança Educada (30–45 Dias)',
    category: 'cobranca_30_45',
    template:
      'Olá, {cliente}! Aqui é da {loja}. Consta em aberto a parcela {parcela} da sua nota promissória aberta em {abertura}, vencida em {vencimento} ({atraso} dias de atraso), no valor atualizado de {valor}. Podemos confirmar o pagamento ou renegociar hoje?',
  },
  {
    id: 'atendimento_vip_confirmacao',
    label: 'Confirmação de Atendimento VIP',
    category: 'lembrete_provador',
    template:
      'Olá, {cliente}! Tudo bem? Passando para confirmar seu atendimento na {loja} em {data} às {hora} com a consultora {vendedora} ({servico}). Podemos confirmar sua presença?',
  },
  {
    id: 'lancamento_colecao',
    label: 'Convite Nova Coleção & VIP',
    category: 'colecao_nova',
    template:
      'Olá, {cliente}! Acabaram de chegar peças exclusivas na {loja} selecionadas no seu manequim e estilo. Quer reservar um horário com nossa consultora esta semana?',
  },
  {
    id: 'pos_venda_estilo',
    label: 'Pós-Venda & Fidelização',
    category: 'pos_venda',
    template:
      'Olá, {cliente}! Esperamos que tenha amado suas novas peças da {loja}! Qualquer ajuste de costura ou sugestão de combinação, nossa equipe está à disposição.',
  },
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addDays(baseIso: string, delta: number): string {
  const dt = new Date(`${baseIso}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return todayISO();
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

export function parseInboundWhatsappMessage(
  rawText: string,
  options?: {
    defaultSeller?: string;
    defaultRoom?: string;
  }
): ParsedWhatsappBooking {
  const text = rawText.trim();
  const lower = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  const today = todayISO();

  // 1. Phone extraction (Brazilian 10-13 digits)
  const phoneMatch = text.match(/(?:\+?55\s*)?(?:\(?\d{2}\)?[\s.-]*)?(?:9\s*)?\d{4}[\s.-]?\d{4}/);
  const digits = phoneMatch ? phoneMatch[0].replace(/\D/g, '') : '';
  const clientWhatsapp = digits.length >= 8 ? digits : '';

  // 2. Date extraction
  let date = today;
  const dateBrMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
  if (dateBrMatch) {
    const d = Number(dateBrMatch[1]);
    const m = Number(dateBrMatch[2]);
    let y = dateBrMatch[3] ? Number(dateBrMatch[3]) : new Date().getFullYear();
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      date = `${y}-${pad2(m)}-${pad2(d)}`;
    }
  } else if (lower.includes('amanha')) {
    date = addDays(today, 1);
  } else if (lower.includes('depois de amanha')) {
    date = addDays(today, 2);
  } else {
    const weekdays: Record<string, number> = {
      domingo: 0,
      segunda: 1,
      terca: 2,
      quarta: 3,
      quinta: 4,
      sexta: 5,
      sabado: 6,
    };
    for (const [label, targetDow] of Object.entries(weekdays)) {
      if (lower.includes(label)) {
        const now = new Date(`${today}T12:00:00`);
        const currentDow = now.getDay();
        let diff = targetDow - currentDow;
        if (diff <= 0) diff += 7;
        date = addDays(today, diff);
        break;
      }
    }
  }

  // 3. Time extraction
  let startTime = '15:00';
  const timeMatch = text.match(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/i);
  if (timeMatch) {
    const h = Math.min(22, Math.max(8, Number(timeMatch[1])));
    const m = timeMatch[2] ? Math.min(59, Number(timeMatch[2])) : 0;
    startTime = `${pad2(h)}:${pad2(m)}`;
  }

  // 4. Value extraction
  let estimatedValue = 450;
  const valMatch = text.match(/R\$\s*([\d.,]+)/i);
  if (valMatch) {
    const parsedVal = Number(valMatch[1].replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(parsedVal) && parsedVal > 0) {
      estimatedValue = parsedVal;
    }
  }

  // 5. Client Name extraction
  let clientName = '';
  const namePatterns = [
    /(?:me chamo|sou a|sou o|aqui e|aqui é|meu nome e|meu nome é|cliente:?)\s+([A-ZÀ-Ÿa-zà-ÿ]{2,}(?:\s+[A-ZÀ-Ÿa-zà-ÿ]{2,}){0,2})/i,
    /^([A-ZÀ-Ÿ][a-zà-ÿ]+(?:\s+[A-ZÀ-Ÿ][a-zà-ÿ]+)?)\s*[-:]/,
  ];
  for (const rx of namePatterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      clientName = m[1].trim();
      break;
    }
  }
  if (!clientName) {
    clientName = 'Cliente WhatsApp';
  }

  // 6. Service / Piece detection
  const clothingKeywords = [
    'blazer',
    'vestido',
    'alfaiataria',
    'calca',
    'calça',
    'saia',
    'conjunto',
    'camisa',
    'trench',
    'casaco',
    'jaqueta',
    'macacao',
    'macacão',
    'festa',
    'look',
    'provador',
    'ajuste',
  ];
  const matchedKeywords = clothingKeywords.filter((kw) => lower.includes(kw));
  const serviceType =
    matchedKeywords.length > 0
      ? `Consultoria · ${matchedKeywords.slice(0, 2).join(' / ').toUpperCase()}`
      : 'Atendimento & Consultoria de Estilo';

  let confidence: 'alta' | 'media' | 'baixa' = 'baixa';
  const signals =
    (clientName !== 'Cliente WhatsApp' ? 1 : 0) +
    (clientWhatsapp ? 1 : 0) +
    (timeMatch ? 1 : 0) +
    (dateBrMatch || lower.includes('amanha') || date !== today ? 1 : 0);
  if (signals >= 3) confidence = 'alta';
  else if (signals >= 2) confidence = 'media';

  return {
    clientName,
    clientWhatsapp,
    date,
    startTime,
    serviceType,
    sellerName: options?.defaultSeller || 'Amanda Ribeiro',
    roomLabel: options?.defaultRoom || 'Balcão Principal',
    estimatedValue,
    notes: `Extraído do WhatsApp: "${text.slice(0, 180)}"`,
    confidence,
  };
}
