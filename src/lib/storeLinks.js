// Single source of truth for store listings + per-placement attribution.
// Plain ESM with no browser APIs: also imported by scripts/prerender.mjs.
export const APP_STORE_URL = 'https://apps.apple.com/us/app/final-table/id6760188970'
export const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.finaltable.app'

// App Store campaign token (`ct`) is limited to 40 characters. No provider
// token (`pt`) exists for this app yet; add `&pt=<id>` here when it does.
export function appStoreUrlFor(campaign) {
  return `${APP_STORE_URL}?ct=${encodeURIComponent(String(campaign).slice(0, 40))}`
}

// Google Play install referrer carries the UTM set through the install.
export function playStoreUrlFor(campaign, { source = 'blog', medium = 'badge' } = {}) {
  const referrer = `utm_source=${source}&utm_medium=${medium}&utm_campaign=${campaign}`
  return `${PLAY_STORE_URL}&referrer=${encodeURIComponent(referrer)}`
}
