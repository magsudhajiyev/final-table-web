// PostHog product analytics for the player dashboard (/app) and the shared-hand page.
//
// Contract (mirrors the Flutter app's analytics_service.dart):
//  - Same EU project + same identity: distinct_id = Firebase uid (= RevenueCat customer_id).
//  - Fire-and-forget, never throws, silent no-op without the key (POSTHOG_KEY, mapped to VITE_POSTHOG_KEY in vite.config.js) (dev, tests, prod until set).
//  - posthog-js is loaded lazily (dynamic import) so marketing pages do not pay for it.
//  - No PII: never send email or display name. Person props are limited to `tier` and `currency`.
//  - snake_case events prefixed `web_`, ONE canonical fire site each.
//
// Super properties on every event: platform='web', surface='dashboard' | 'shared_hand'.
//
// Event vocabulary (fire site):
//   $pageview                    PlayerApp.jsx     route change inside /app (templated path, no ids)
//   web_dashboard_opened         PlayerApp.jsx     once per load after access resolves {tier, access_granted}
//   web_access_denied            PlayerApp.jsx     plans screen shown {reason: no_tier, tier}
//   web_plans_viewed             PlayerApp.jsx     plans screen shown {check_failed}
//   web_plans_recheck            PlayerApp.jsx     "check again" pressed {result: subscribed | still_free | failed}
//   web_session_viewed           SessionDetail.jsx {game_type, hands}
//   web_hand_replay_viewed       HandReplay.jsx    {via: list | stack_chart | nav | direct}
//   web_hand_nav                 HandReplay.jsx    {direction: prev | next, via: button | key}
//   web_bb_mode_toggled          HandReplay.jsx    {unit: chips | bb}
//   web_hand_exported            ExportHandButton  {format, result: copied | fallback | quota_blocked | failed}
//   web_export_downloaded        Export.jsx        {format, count}
//   web_stack_chart_hand_clicked StackChart.jsx
//   web_leaks_viewed             Leaks.jsx         {tier}
//   web_range_grid_viewed        Range.jsx         {tier}
//   shared_hand_viewed           SharedHand.jsx    (no share id, no owner data)
//   shared_hand_get_app_clicked  SharedHand.jsx    {store: ios | android | cta}

const DEFAULT_HOST = 'https://eu.i.posthog.com'
const MAX_QUEUE = 100

const state = { enabled: null, ph: null, queue: [], identified: false, surface: 'dashboard' }

function env() {
  try { return import.meta.env || {} } catch { return {} }
}

// Runs fn against posthog now, or queues it until the lazy chunk has loaded.
function run(fn) {
  if (!state.enabled) return
  try {
    if (state.ph) fn(state.ph)
    else if (state.queue.length < MAX_QUEUE) state.queue.push(fn)
  } catch { /* analytics must never break the app */ }
}

function flush() {
  const q = state.queue
  state.queue = []
  for (const fn of q) { try { fn(state.ph) } catch { /* ignore */ } }
}

export function initAnalytics({ surface = 'dashboard' } = {}) {
  try {
    if (state.enabled === true) { state.surface = surface; run((ph) => ph.register({ platform: 'web', surface })); return }
    const e = env()
    const key = e.VITE_POSTHOG_KEY
    if (!key) { state.enabled = false; return }
    state.enabled = true
    state.surface = surface
    const host = e.VITE_POSTHOG_HOST || DEFAULT_HOST
    import('posthog-js').then((mod) => {
      const ph = mod.default || mod.posthog || mod
      ph.init(key, {
        api_host: host,
        autocapture: false,
        capture_pageview: false,
        disable_session_recording: true,
        person_profiles: 'identified_only',
        persistence: 'localStorage',
      })
      ph.register({ platform: 'web', surface: state.surface })
      state.ph = ph
      flush()
    }).catch(() => { state.enabled = false; state.queue = [] })
  } catch { state.enabled = false }
}

export function identify(uid) {
  if (!uid) return
  run((ph) => ph.identify(String(uid)))
  state.identified = true
}

export function reset() {
  if (!state.identified) return // never mint a fresh anonymous id for visitors who were not signed in
  state.identified = false
  run((ph) => ph.reset())
}

// Follows Firebase auth: identify on sign-in, reset on sign-out. Anonymous (guest) users are ignored.
export function syncIdentity(user) {
  if (user && !user.isAnonymous && user.uid) identify(user.uid)
  else reset()
}

export function setPersonProps(props) {
  run((ph) => ph.setPersonProperties(props))
}

export function capture(event, props) {
  run((ph) => ph.capture(event, props || {}))
}

export function pageview(path) {
  let url = path
  try { url = window.location.origin + path } catch { /* ignore */ }
  run((ph) => ph.capture('$pageview', { $current_url: url, $pathname: path }))
}

// How the user arrived at a hand replay (list | stack_chart | nav). Set by the click site, read once by the replay page.
let handVia = null
export function markHandVia(via) { handVia = via }
export function consumeHandVia() { const v = handVia || 'direct'; handVia = null; return v }

// Test hook.
export function _resetForTests() {
  state.enabled = null; state.ph = null; state.queue = []; state.identified = false; state.surface = 'dashboard'
  handVia = null
}
