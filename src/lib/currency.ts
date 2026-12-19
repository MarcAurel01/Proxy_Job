export type CurrencyCode = "XOF" | "EUR" | "USD";

export const DEFAULT_CURRENCY: CurrencyCode = "XOF";

export const CURRENCY_STORAGE_KEY = "pj_currency";
export const CURRENCY_EVENT = "pj:currency-changed";

export interface CurrencyOption {
  code: CurrencyCode;
  symbol: string;
  label: string;
  shortLabel: string;
  exampleBudget: string;
  examplePrice: string;
}

export const CURRENCY_OPTIONS: ReadonlyArray<CurrencyOption> = [
  {
    code: "XOF",
    symbol: "FCFA",
    label: "Franc CFA (FCFA)",
    shortLabel: "Franc CFA",
    exampleBudget: "25000",
    examplePrice: "15000",
  },
  {
    code: "EUR",
    symbol: "€",
    label: "Euro (€)",
    shortLabel: "Euro",
    exampleBudget: "150",
    examplePrice: "120",
  },
  {
    code: "USD",
    symbol: "$",
    label: "Dollar ($)",
    shortLabel: "Dollar",
    exampleBudget: "150",
    examplePrice: "120",
  },
];

export function normalizeCurrency(raw: unknown): CurrencyCode {
  if (typeof raw !== "string") return DEFAULT_CURRENCY;
  const upper = raw.trim().toUpperCase();
  if (upper === "EUR" || upper === "EURO" || upper === "€") return "EUR";
  if (upper === "USD" || upper === "DOLLAR" || upper === "$") return "USD";
  if (upper === "XOF" || upper === "XAF" || upper === "CFA" || upper === "FCFA") return "XOF";
  return DEFAULT_CURRENCY;
}

export function getCurrencyOption(code?: unknown): CurrencyOption {
  const normalized = normalizeCurrency(code);
  return CURRENCY_OPTIONS.find((c) => c.code === normalized) ?? CURRENCY_OPTIONS[0];
}

export function currencySymbol(code?: unknown): string {
  return getCurrencyOption(code).symbol;
}

export function formatMoney(
  amount: number | string | null | undefined,
  code?: unknown
): string {
  if (amount === null || amount === undefined || amount === "") return "";
  const num = typeof amount === "number" ? amount : Number(String(amount).trim());
  if (!Number.isFinite(num) || num <= 0) return "";
  const formatted = new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  })
    .format(num)
    .replace(/[\u202f\u00a0]/g, " ");
  return `${formatted} ${currencySymbol(code)}`;
}

export function getStoredCurrency(): CurrencyCode {
  if (typeof window === "undefined") return DEFAULT_CURRENCY;
  try {
    const raw = window.localStorage.getItem(CURRENCY_STORAGE_KEY);
    if (raw) return normalizeCurrency(raw);
  } catch {
    // stockage bloqué
  }
  try {
    const raw = window.sessionStorage.getItem(CURRENCY_STORAGE_KEY);
    if (raw) return normalizeCurrency(raw);
  } catch {
    // ignoré
  }
  return DEFAULT_CURRENCY;
}

export function setStoredCurrency(code: CurrencyCode): void {
  const normalized = normalizeCurrency(code);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CURRENCY_STORAGE_KEY, normalized);
  } catch {
    // ignoré
  }
  try {
    window.sessionStorage.setItem(CURRENCY_STORAGE_KEY, normalized);
  } catch {
    // ignoré
  }
  try {
    window.dispatchEvent(new CustomEvent<CurrencyCode>(CURRENCY_EVENT, { detail: normalized }));
  } catch {
    // ignoré
  }
}
