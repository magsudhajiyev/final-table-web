import { useSyncExternalStore } from 'react'

// Mirror of the app's Currency table (lib/models/currency.dart).
// suffix=true -> "12 zł"; otherwise "$12".
export const CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real' },
  { code: 'PLN', symbol: 'zł', name: 'Polish Zloty', suffix: true },
  { code: 'RUB', symbol: '₽', name: 'Russian Ruble', suffix: true },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'CNY', symbol: '¥', name: 'Chinese Yuan' },
  { code: 'KRW', symbol: '₩', name: 'Korean Won' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish Krona', suffix: true },
  { code: 'MXN', symbol: 'MX$', name: 'Mexican Peso' },
  { code: 'TRY', symbol: '₺', name: 'Turkish Lira', suffix: true },
  { code: 'CZK', symbol: 'Kč', name: 'Czech Koruna', suffix: true },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone', suffix: true },
  { code: 'DKK', symbol: 'kr', name: 'Danish Krone', suffix: true },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', suffix: true },
  { code: 'ILS', symbol: '₪', name: 'Israeli Shekel' },
  { code: 'UAH', symbol: '₴', name: 'Ukrainian Hryvnia' },
  { code: 'RON', symbol: 'lei', name: 'Romanian Leu', suffix: true },
  { code: 'ARS', symbol: 'ARS', name: 'Argentine Peso' },
]

export const DEFAULT_CODE = 'USD'

export function currencyByCode(code) {
  return CURRENCIES.find((c) => c.code === code) || null
}

// The app is the only source: users/{uid}.currency, else USD.
// Unknown codes are ignored.
export function resolveCurrencyCode(userDocCode) {
  return currencyByCode(userDocCode) ? userDocCode : DEFAULT_CODE
}

// Wrap a compact number with the symbol, honouring its position.
export function withSymbol(text, cur) {
  return cur.suffix ? `${text} ${cur.symbol}` : `${cur.symbol}${text}`
}

let current = currencyByCode(DEFAULT_CODE)
const listeners = new Set()

export function getCurrency() { return current }

// Returns true when the active currency changed.
export function setCurrencyCode(code) {
  const next = currencyByCode(code)
  if (!next) return false
  if (next.code === current.code) return false
  current = next
  listeners.forEach((l) => l())
  return true
}

export function useCurrency() {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb) }, getCurrency, getCurrency)
}
