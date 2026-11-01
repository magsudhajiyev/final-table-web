// Markdown -> HTML pipeline shared by the React blog (src/lib/blog.js) and the
// static prerender (scripts/prerender.mjs), so both emit identical markup.
// Plain ESM, no browser APIs.
import { marked } from 'marked'
import { appStoreUrlFor, playStoreUrlFor } from './storeLinks.js'

const escAttr = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// External links open in a new tab; images become <figure>s. marked v12+
// passes token objects; older versions pass positional args.
marked.use({
  renderer: {
    link(href, title, text) {
      if (href && typeof href === 'object') {
        title = href.title
        text = href.text ?? ''
        href = href.href
      }
      const isExternal = /^https?:\/\//i.test(href) && !href.includes('finaltable.io')
      const titleAttr = title ? ` title="${title}"` : ''
      return isExternal
        ? `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`
        : `<a href="${href}"${titleAttr}>${text}</a>`
    },
    image(href, title, text) {
      if (href && typeof href === 'object') {
        title = href.title
        text = href.text ?? ''
        href = href.href
      }
      const img = `<img src="${escAttr(href)}" alt="${escAttr(text)}" loading="lazy" decoding="async">`
      const cap = title ? `<figcaption>${escAttr(title)}</figcaption>` : ''
      return `<figure class="blog-figure">${img}${cap}</figure>`
    },
  },
})

// ── App download badges ────────────────────────────────────────────────────
export function badgeRowHtml(slug, placement) {
  const goal = (g) => `data-fast-goal="${g}" data-fast-goal-placement="${placement}"`
  const a = (cls, href, label, goalName, img, alt) =>
    `<a class="blog-badge ${cls}" href="${escAttr(href)}" target="_blank" rel="noopener noreferrer" aria-label="${label}" ${goal(goalName)}>` +
    `<img src="${img}" alt="${alt}" width="132" height="44" loading="lazy" decoding="async"></a>`
  return (
    `<div class="blog-badges" data-placement="${placement}">` +
    a('blog-badge-ios', appStoreUrlFor(`blog-${slug}`), 'Download on the App Store', 'click_app_store', '/store_appstore.svg', 'Download Final Table on the App Store') +
    a('blog-badge-android', playStoreUrlFor(slug), 'Get it on Google Play', 'click_play_store', '/store_googleplay.svg', 'Get Final Table on Google Play') +
    `</div>`
  )
}

function introCtaHtml(slug) {
  return (
    `<aside class="blog-app-cta" aria-label="Get the Final Table app">` +
    `<span class="blog-app-cta-label">Track your own stats with the Final Table app</span>` +
    badgeRowHtml(slug, 'blog_intro') +
    `</aside>`
  )
}

// ── Text helpers ───────────────────────────────────────────────────────────
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
}
export function htmlToText(html) {
  return decode(
    html
      .replace(/<figure[\s\S]*?<\/figure>/gi, ' ')
      .replace(/<aside[\s\S]*?<\/aside>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim()
}

// ── FAQ extraction ─────────────────────────────────────────────────────────
// H2 "Frequently asked questions" / "FAQ" + H3 questions -> [{q, a}].
export function extractFaq(html) {
  const parts = html.split(/(?=<h[23][\s>])/i)
  const start = parts.findIndex(
    (p) => /^<h2[\s>]/i.test(p) && /^(frequently asked questions|faqs?)\b/i.test(htmlToText(p.split(/<\/h2>/i)[0]))
  )
  if (start < 0) return []
  const faq = []
  for (const p of parts.slice(start + 1)) {
    if (/^<h2[\s>]/i.test(p)) break
    const m = /^<h3[^>]*>([\s\S]*?)<\/h3>([\s\S]*)$/i.exec(p)
    if (!m) continue
    const q = htmlToText(m[1])
    const a = htmlToText(m[2])
    if (q && a) faq.push({ q, a })
  }
  return faq
}

export function faqJsonLd(faq) {
  if (!faq.length) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  }
}

// ── Post rendering ─────────────────────────────────────────────────────────
// Returns the article HTML (badges after the intro paragraph), plus the
// derived FAQ list and word count.
export function renderPost(content, slug) {
  let html = marked.parse(content).replace(/<p>(<figure[\s\S]*?<\/figure>)<\/p>/g, '$1')
  const text = htmlToText(html)
  const faq = extractFaq(html)
  html = html.replace('</p>', `</p>${introCtaHtml(slug)}`)
  return { html, faq, wordCount: text ? text.split(' ').length : 0 }
}
