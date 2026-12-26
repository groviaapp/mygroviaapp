export interface CurrencyOption {
  code?: string;
  alpha3Code?: string;
  name?: string;
  symbol?: string;
  symbolNative?: string;
  exchangeRate?: number;
  isDefault?: boolean;
}

const KNOWN_SYMBOLS: Record<string, string> = {
  NGN: '₦',
  USD: '$',
  EUR: '€',
  GBP: '£',
  GHS: '₵',
  KES: 'KSh',
  ZAR: 'R',
  CAD: 'C$',
  AUD: 'A$',
  RUB: '₽',
  JPY: '¥',
  CNY: '¥',
  INR: '₹',
  AED: 'د.إ',
  SAR: '﷼',
  TRY: '₺',
};

/**
 * Default units per 1 USD (e.g. 1 USD = 1550 NGN).
 * Overridden whenever a Currency document in MongoDB defines a positive `exchangeRate`.
 */
export const DEFAULT_EXCHANGE_RATES_PER_USD: Record<string, number> = {
  USD: 1,
  NGN: 1550,
  EUR: 0.92,
  GBP: 0.79,
  GHS: 15.5,
  KES: 129,
  ZAR: 18.5,
  CAD: 1.39,
  AUD: 1.54,
  RUB: 96,
  JPY: 154,
  CNY: 7.25,
  INR: 84.5,
  AED: 3.67,
  SAR: 3.75,
  TRY: 34.5,
};

export function normalizeCurrencyCode(currencyCode?: string | null, fallback = 'USD'): string {
  const clean = (currencyCode || fallback || 'USD').trim().toUpperCase();
  return clean || 'USD';
}

export function roundCurrencyAmount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Returns how many units of `currencyCode` equal 1 USD.
 * For example, USD -> 1, NGN -> 1550 (meaning ₦1,550 = $1).
 */
export function getExchangeRatePerUsd(
  currencyCode?: string | null,
  currencies?: CurrencyOption[] | null
): number {
  const code = normalizeCurrencyCode(currencyCode);
  if (code === 'USD') return 1;

  const found = currencies?.find(
    (c) => (c.code || c.alpha3Code || '').toUpperCase() === code
  );
  const configured = Number(found?.exchangeRate);
  if (Number.isFinite(configured) && configured > 0) {
    // Guard against legacy uninitialized NGN docs that defaulted to 1 in schema before backfill
    if (code === 'NGN' && configured === 1) {
      return DEFAULT_EXCHANGE_RATES_PER_USD.NGN;
    }
    return configured;
  }

  return DEFAULT_EXCHANGE_RATES_PER_USD[code] ?? 1;
}

/**
 * Converts an amount accurately between any two ISO currencies using their USD-anchored rates.
 * Example: convertCurrency(15500, 'NGN', 'USD') === 10
 *          convertCurrency(10, 'USD', 'NGN') === 15500
 */
export function convertCurrency(
  amount: number | string | null | undefined,
  fromCode?: string | null,
  toCode?: string | null,
  currencies?: CurrencyOption[] | null
): number {
  const numeric = typeof amount === 'string' ? parseFloat(amount) : Number(amount ?? 0);
  if (!Number.isFinite(numeric) || numeric === 0) return 0;

  const from = normalizeCurrencyCode(fromCode);
  const to = normalizeCurrencyCode(toCode);
  if (from === to) return roundCurrencyAmount(numeric);

  const fromRate = getExchangeRatePerUsd(from, currencies);
  const toRate = getExchangeRatePerUsd(to, currencies);
  const amountInUsd = numeric / fromRate;
  return roundCurrencyAmount(amountInUsd * toRate);
}

export function getCurrencySymbol(
  currencyCode?: string | null,
  currencies?: CurrencyOption[] | null
): string {
  const code = normalizeCurrencyCode(currencyCode);
  const found = currencies?.find(
    (c) => (c.code || c.alpha3Code || '').toUpperCase() === code
  );
  if (found?.symbolNative) return found.symbolNative;
  if (found?.symbol) return found.symbol;
  return KNOWN_SYMBOLS[code] || code;
}

export function formatCurrency(
  amount: number | string | null | undefined,
  currencyCode?: string | null,
  currencies?: CurrencyOption[] | null,
  locale = 'en',
  options?: { minimumFractionDigits?: number; maximumFractionDigits?: number }
): string {
  const numeric = typeof amount === 'string' ? parseFloat(amount) : Number(amount ?? 0);
  const safeVal = Number.isFinite(numeric) ? numeric : 0;
  const code = normalizeCurrencyCode(currencyCode);

  const symbol = getCurrencySymbol(code, currencies);
  const isZeroDecimalHint = code === 'NGN' || code === 'JPY';
  const minFrac = options?.minimumFractionDigits ?? (isZeroDecimalHint && Number.isInteger(safeVal) ? 0 : 2);
  const maxFrac = options?.maximumFractionDigits ?? 2;

  try {
    const formattedNumber = new Intl.NumberFormat(locale || 'en', {
      minimumFractionDigits: minFrac,
      maximumFractionDigits: maxFrac,
    }).format(safeVal);
    return symbol.length <= 2 ? `${symbol}${formattedNumber}` : `${symbol} ${formattedNumber}`;
  } catch {
    return symbol.length <= 2
      ? `${symbol}${safeVal.toFixed(maxFrac)}`
      : `${symbol} ${safeVal.toFixed(maxFrac)}`;
  }
}
