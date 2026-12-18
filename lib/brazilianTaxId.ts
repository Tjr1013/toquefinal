export function normalizeBrazilianTaxId(raw?: string | null): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
}

function calculateCpfCheckDigit(base: string, startWeight: number): number {
  const sum = Array.from(base).reduce(
    (total, char, index) => total + Number(char) * (startWeight - index),
    0
  );
  const remainder = (sum * 10) % 11;
  return remainder === 10 ? 0 : remainder;
}

function calculateCnpjCheckDigit(base: string, weights: readonly number[]): number {
  const sum = Array.from(base).reduce(
    (total, character, index) => total + (character.charCodeAt(0) - 48) * weights[index],
    0
  );
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

export function validateBrazilianTaxId(raw?: string | null): string | null {
  const taxId = normalizeBrazilianTaxId(raw);
  if (!taxId) return null; // Optional if empty

  if (taxId.length === 11 && /^\d{11}$/.test(taxId)) {
    if (/^(\d)\1+$/.test(taxId)) {
      return 'CPF inválido: sequência repetida não permitida.';
    }
    const firstCheckDigit = calculateCpfCheckDigit(taxId.slice(0, 9), 10);
    const secondCheckDigit = calculateCpfCheckDigit(taxId.slice(0, 10), 11);
    if (
      firstCheckDigit !== Number(taxId[9]) ||
      secondCheckDigit !== Number(taxId[10])
    ) {
      return 'CPF inválido. Confira os dígitos informados.';
    }
    return null;
  }

  if (taxId.length === 14 && /^[A-Z0-9]{12}\d{2}$/.test(taxId)) {
    if (/^([A-Z0-9])\1{13}$/.test(taxId)) {
      return 'CNPJ inválido: sequência repetida não permitida.';
    }
    const firstCheckDigit = calculateCnpjCheckDigit(taxId.slice(0, 12), [
      5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    const secondCheckDigit = calculateCnpjCheckDigit(taxId.slice(0, 13), [
      6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2,
    ]);
    if (
      firstCheckDigit !== Number(taxId[12]) ||
      secondCheckDigit !== Number(taxId[13])
    ) {
      return 'CNPJ inválido. Confira os dígitos informados.';
    }
    return null;
  }

  return 'Informe um CPF (11 dígitos) ou CNPJ (14 caracteres) válido.';
}

export function formatBrazilianTaxId(raw?: string | null): string {
  const taxId = normalizeBrazilianTaxId(raw);
  if (taxId.length === 11 && /^\d{11}$/.test(taxId)) {
    return `${taxId.slice(0, 3)}.${taxId.slice(3, 6)}.${taxId.slice(6, 9)}-${taxId.slice(9, 11)}`;
  }
  if (taxId.length === 14) {
    return `${taxId.slice(0, 2)}.${taxId.slice(2, 5)}.${taxId.slice(5, 8)}/${taxId.slice(8, 12)}-${taxId.slice(12, 14)}`;
  }
  return String(raw || '').trim();
}

export function maskBrazilianTaxId(raw?: string | null): string {
  const taxId = normalizeBrazilianTaxId(raw);
  if (taxId.length === 11 && /^\d{11}$/.test(taxId)) {
    return `***.***.${taxId.slice(6, 9)}-${taxId.slice(9, 11)}`;
  }
  if (taxId.length === 14) {
    return `**.***.***/${taxId.slice(8, 12)}-${taxId.slice(12, 14)}`;
  }
  return 'Não informado';
}
