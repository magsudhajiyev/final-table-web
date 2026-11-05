// Plan catalogue for the web "plans" screen. Mirrors the app's paywall
// (lib/screens/paywall_screen.dart + app_en.arb): same tiers, feature lines,
// and the same FALLBACK prices (USD). The store shows the final price.
// Feature text lives in strings.js (app.plans.*); this file holds only ids.
export const PLANS = [
  { id: 'pro', prices: { monthly: '$19.99', annual: '$159.99' },
    features: ['pro1', 'pro2', 'pro3', 'pro4', 'pro5', 'proDaily', 'web'] },
  { id: 'elite', best: true, prices: { monthly: '$24.99', annual: '$189.99' },
    features: ['elite4', 'elite5', 'elite6', 'elite7', 'elite8', 'eliteDaily', 'web'] },
  { id: 'club', prices: { monthly: '$59.99', annual: '$449.99' },
    features: ['club1', 'clubMgmt', 'clubVoice', 'clubEvents', 'web'] },
]

// -> { primary: '$159.99', primaryPeriod: 'year', secondary: '$19.99', secondaryPeriod: 'month' }
export function priceLines(plan, period) {
  const annual = period === 'annual'
  return {
    primary: plan.prices[annual ? 'annual' : 'monthly'], primaryPeriod: annual ? 'year' : 'month',
    secondary: plan.prices[annual ? 'monthly' : 'annual'], secondaryPeriod: annual ? 'month' : 'year',
  }
}
