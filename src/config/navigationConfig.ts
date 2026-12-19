export interface NavItem {
  id: string;
  label: string;
  ownerOnly?: boolean;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

// Menu oficial v9.4 — aba "Atendimentos VIP" removida definitivamente
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'PAINEL EXECUTIVO',
    items: [
      { id: 'overview', label: 'Visão Geral' },
      { id: 'sales_receipts', label: 'Vendas & Recebimentos' },
      { id: 'annual_reports', label: 'Relatórios Anuais', ownerOnly: true },
    ],
  },
  {
    title: 'CLIENTES & ATENDIMENTO',
    items: [
      { id: 'customers', label: 'Registro Geral Clientes' },
      { id: 'lookbook', label: 'Lookbook & Mídia' },
      { id: 'lgpd_terms', label: 'Termos & LGPD' },
    ],
  },
  {
    title: 'PENDÊNCIAS & CREDIÁRIO',
    items: [
      { id: 'promissories', label: 'Promissórias & Compras' },
      { id: 'consigned', label: 'Consignado' },
      { id: 'alerts', label: 'Alertas 30–45d' },
    ],
  },
];
