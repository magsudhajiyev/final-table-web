// Static prerender of /blog and every published post. Runs after `vite build`
// (see package.json "build"): clones dist/index.html per route, swaps in the
// route's <head> metadata + JSON-LD, and bakes the article HTML into #root so
// crawlers that don't run JS (Bing, GPTBot, ClaudeBot, social scrapers) see
// real content and a correct canonical. React's createRoot replaces #root's
// children on mount, so the client render is unaffected (no hydration).
// Also writes dist/blog/rss.xml. Publish rule mirrors src/lib/blog.js and
// scripts/gen-sitemap.mjs: skip `_*`, README.md, and future-dated posts.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { renderPost, faqJsonLd, badgeRowHtml } from '../src/lib/blogShared.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const SITE = 'https://www.finaltable.io'

function parseFrontmatter(raw) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw)
  if (!m) return { data: {}, content: raw }
  const data = {}
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_]+):\s*(.*)$/.exec(line)
    if (!kv) continue
    const val = kv[2].trim()
    data[kv[1]] =
      val.startsWith('[') && val.endsWith(']')
        ? val.slice(1, -1).split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
        : val.replace(/^["']|["']$/g, '')
  }
  return { data, content: m[2] }
}

function loadPosts() {
  const dir = join(root, 'content', 'blog')
  const now = Date.now()
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_') && f.toLowerCase() !== 'readme.md')
    .map((f) => {
      const { data, content } = parseFrontmatter(readFileSync(join(dir, f), 'utf8'))
      const slug = data.slug || f.replace(/\.md$/, '')
      return {
        slug,
        title: data.title || f,
        description: data.description || '',
        date: data.date ? new Date(data.date) : new Date(0),
        updated: data.updated ? new Date(data.updated) : null,
        author: data.author || 'Final Table',
        image: data.image || '/og-image-v2.png',
        readingMinutes: data.readingMinutes || Math.max(1, Math.round(content.split(/\s+/).length / 200)),
        keywords: data.keywords || [],
        ...renderPost(content, slug),
      }
    })
    .filter((p) => p.date.getTime() <= now)
    .sort((a, b) => b.date - a.date)
}

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const abs = (p) => (/^https?:\/\//.test(p) ? p : SITE + p)
// JSON inside <script>: neutralise "</script" and U+2028/9.
const ld = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c')

// Replace the content/href of an existing head tag matched by `re`.
function setAttr(html, re, attr, value) {
  return html.replace(re, (tag) => tag.replace(new RegExp(`${attr}="[^"]*"`), `${attr}="${esc(value)}"`))
}

function render(template, { title, description, canonical, image, type, extraHead = '', body }) {
  let h = template
  h = h.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
  h = setAttr(h, /<meta name="description"[^>]*>/, 'content', description)
  h = setAttr(h, /<link rel="canonical"[^>]*>/, 'href', canonical)
  h = setAttr(h, /<meta property="og:type"[^>]*>/, 'content', type)
  h = setAttr(h, /<meta property="og:url"[^>]*>/, 'content', canonical)
  h = setAttr(h, /<meta property="og:title"[^>]*>/, 'content', title)
  h = setAttr(h, /<meta property="og:description"[^>]*>/, 'content', description)
  h = setAttr(h, /<meta property="og:image"[^>]*>/, 'content', image)
  h = setAttr(h, /<meta name="twitter:title"[^>]*>/, 'content', title)
  h = setAttr(h, /<meta name="twitter:description"[^>]*>/, 'content', description)
  h = setAttr(h, /<meta name="twitter:image"[^>]*>/, 'content', image)
  // Drop landing-only head bits: hero image preloads + MobileApplication JSON-LD.
  h = h.replace(/\s*<link rel="preload" as="image"[^>]*>/g, '')
  h = h.replace(/\s*<script type="application\/ld\+json">[\s\S]*?<\/script>/, '')
  h = h.replace('</head>', `${extraHead}\n</head>`)
  return h.replace('<div id="root"></div>', `<div id="root">${body}</div>`)
}

const RSS_LINK = `    <link rel="alternate" type="application/rss+xml" title="Final Table Blog" href="${SITE}/blog/rss.xml">`
const meta = (p, c) => `    <meta property="${p}" content="${esc(c)}">`
const jsonLd = (id, obj) => `    <script type="application/ld+json" id="${id}">${ld(obj)}</script>`
const crumb = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })),
})

function write(route, html) {
  const dir = join(dist, route)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), html)
}

function postPage(template, p, posts) {
  const canonical = `${SITE}/blog/${p.slug}`
  const title = `${p.title} — Final Table`
  const image = abs(p.image)
  const modified = (p.updated || p.date).toISOString()
  const related = posts.filter((x) => x.slug !== p.slug).slice(0, 3)
  const extraHead = [
    RSS_LINK,
    meta('article:published_time', p.date.toISOString()),
    meta('article:modified_time', modified),
    meta('article:section', 'Poker'),
    ...p.keywords.map((k) => meta('article:tag', k)),
    `    <meta name="robots" content="max-image-preview:large">`,
    `    <meta name="twitter:card" content="summary_large_image">`,
    jsonLd('blog-jsonld', {
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: p.title,
      description: p.description,
      image,
      inLanguage: 'en',
      wordCount: p.wordCount,
      keywords: p.keywords.join(', '),
      datePublished: p.date.toISOString(),
      dateModified: modified,
      author: { '@type': 'Organization', name: 'Final Table', url: SITE },
      publisher: { '@type': 'Organization', name: 'Final Table', logo: { '@type': 'ImageObject', url: `${SITE}/logo.png` } },
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonical },
    }),
    jsonLd('blog-breadcrumb-jsonld', crumb([['Home', `${SITE}/`], ['Blog', `${SITE}/blog`], [p.title, canonical]])),
    ...(p.faq.length ? [jsonLd('blog-faq-jsonld', faqJsonLd(p.faq))] : []),
  ].join('\n')
  const body =
    `<main class="blog-article"><nav aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/blog">Blog</a></nav>` +
    `<article><h1>${esc(p.title)}</h1><p>${esc(p.description)}</p>` +
    `<p><time datetime="${p.date.toISOString()}">${p.date.toISOString().slice(0, 10)}</time> · ${p.readingMinutes} min read</p>` +
    `<div class="blog-body">${p.html}</div></article>` +
    `<section class="blog-app-cta blog-app-cta-end"><h2>Track your own poker stats</h2>` +
    `<p>Log hands at the table and see VPIP, PFR and more. Free on iOS and Android.</p>${badgeRowHtml(p.slug, 'blog_end')}</section>` +
    (related.length
      ? `<section><h2>Read next</h2><ul>${related.map((r) => `<li><a href="/blog/${r.slug}">${esc(r.title)}</a></li>`).join('')}</ul></section>`
      : '') +
    `</main>`
  return render(template, { title, description: p.description, canonical, image, type: 'article', extraHead, body })
}

function indexPage(template, posts) {
  const canonical = `${SITE}/blog`
  const title = 'Poker Strategy & Stats Blog — Final Table'
  const description =
    'Guides on poker stats, ranges, and live-game strategy from the team behind Final Table — the live poker tracker.'
  const extraHead = [RSS_LINK, jsonLd('blog-breadcrumb-jsonld', crumb([['Home', `${SITE}/`], ['Blog', canonical]]))].join('\n')
  const body =
    `<main class="blog-list"><h1>Poker stats, ranges, and how to actually study your game</h1>` +
    `<ul>${posts.map((p) => `<li><a href="/blog/${p.slug}"><h2>${esc(p.title)}</h2></a><p>${esc(p.description)}</p></li>`).join('')}</ul></main>`
  return render(template, { title, description, canonical, image: `${SITE}/og-image-v2.png`, type: 'website', extraHead, body })
}

function rss(posts) {
  const items = posts
    .map(
      (p) =>
        `    <item>\n      <title>${esc(p.title)}</title>\n      <link>${SITE}/blog/${p.slug}</link>\n      <guid isPermaLink="true">${SITE}/blog/${p.slug}</guid>\n      <pubDate>${p.date.toUTCString()}</pubDate>\n      <description>${esc(p.description)}</description>\n    </item>`
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n    <title>Final Table Blog</title>\n    <link>${SITE}/blog</link>\n    <description>Poker stats, ranges, and live-game strategy from the team behind Final Table.</description>\n    <language>en-us</language>\n    <atom:link href="${SITE}/blog/rss.xml" rel="self" type="application/rss+xml"/>\n${items}\n  </channel>\n</rss>\n`
}

if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/index.html missing — run vite build first')
const template = readFileSync(join(dist, 'index.html'), 'utf8')
const posts = loadPosts()
write('blog', indexPage(template, posts))
for (const p of posts) write(`blog/${p.slug}`, postPage(template, p, posts))
writeFileSync(join(dist, 'blog', 'rss.xml'), rss(posts))
console.log(`prerender: /blog + ${posts.length} posts + rss.xml`)
