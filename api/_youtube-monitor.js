// YouTube new-video monitor. Polls the public Atom feed of each channel below
// and emails the founder an alert (link + two comment drafts) for every new
// non-Short video. NOTHING is ever posted to YouTube: the founder edits the
// drafts and comments manually from their own account.
//
// Wiring: `/api/cron-publish-blog?task=youtube` (same function as the blog
// rebuild and IndexNow tasks, because the Hobby plan caps a deployment at 12
// serverless functions; this file is `_`-prefixed so it is not one). Hobby
// crons run once a day, so .github/workflows/youtube-monitor.yml curls that
// URL every 15 minutes.
//
// Setup:
//   - RESEND_API_KEY        (required) already used by the other crons
//   - ANTHROPIC_API_KEY     (optional) enables comment drafts; without it the
//                           alert still goes out with no drafts
//   - YOUTUBE_ALERT_EMAIL   (optional) comma-separated recipients, default
//                           contact@finaltable.io + magsud94@gmail.com
//   - GitHub repo secret CRON_SECRET must equal the Vercel CRON_SECRET
//   - Add a channel: append { id, name } to CHANNELS (id = the UC... channel
//     id). Its first run only records current videos and alerts nothing.
//
// Firestore: youtube_monitor/{channelId} holds per-channel state;
// youtube_videos/{videoId} is the tracking list (status, commentedAt).
import './_admin.js'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

export const CHANNELS = [
  { id: 'UCxYljUelq6VBk4m8dM-7NVA', name: 'Brad Owen' },
  { id: 'UCbrcn-_rywPrq_pbTv-qJ4Q', name: 'Frankie C Poker' },
  { id: 'UCuIV5Y3W1s2JtQxX_Aqp3Gg', name: 'Corey Eyring' },
  { id: 'UCwVqlec0MucWEEW7_IBnZAw', name: 'KmartPoker' },
  { id: 'UC0w4AA42ItXQEb9aZld87-w', name: 'Daniel Negreanu' },
  { id: 'UC9m6fb3RXf-W90fH3KkZAJw', name: 'World Series of Poker' },
  { id: 'UC1ptZErH9gJ1PDwbJObM3yw', name: 'Winamax Poker' },
  { id: 'UCToA-j1kPYHmllFVQ5k2rYg', name: 'Rampage' },
  { id: 'UCLTP4Ns4v8EsVS0DVGugQrQ', name: 'Andrew Neeme' },
  { id: 'UCWNy3kV7WanUd-Xw3R4NFcA', name: 'Lex O Poker' },
  { id: 'UCY4DrFDwxH7VaDHCsXzDE_w', name: 'Mariano' },
  { id: 'UC-1p67FDUSX3rTc2C3gOi8w', name: 'JohnnieVIBES' },
  { id: 'UCQe7wB0o_cZgv1miyYB9TMA', name: 'Hustler Casino Live' },
  { id: 'UCOPw3R-TUUNqgN2bQyidW2w', name: 'PokerGO' },
  { id: 'UCGWkDcYbDKP9r--ym28YwAQ', name: 'PokerStars' },
  { id: 'UCpcv404DxfhGYhXgyB9Aoeg', name: 'Triton Poker' },
  { id: 'UCyI7FNTudkyALBh9N7hwI9Q', name: 'Doug Polk Poker' },
  { id: 'UCOWqXBOz_hoBtaqwWN_kaQQ', name: 'Jonathan Little' },
  { id: 'UCNmJnAkKIn5ce2QLHIKk3aw', name: 'Wolfgang Poker' },
  // Live-poker vloggers
  { id: 'UCwsmVceG4i2AK6u3LicPwBA', name: 'Jaman Burton' },
  { id: 'UClHTtNkaedA5x0aWedOnauw', name: 'Ryan Depaulo' },
  { id: 'UCFk_6LoABn90_Fzp4NBjtIA', name: 'Hungry Horse Poker' },
  { id: 'UCfnDEiPDcVikMD-R1zS_lvA', name: 'Team NeverLucky' },
  { id: 'UC8ydBWZPsbA3jkoeDVZW5VA', name: 'Jeff Boski' },
  { id: 'UC-ZzxLMlzRpi6uKd7tv1CaQ', name: 'Weazel_1991' },
  { id: 'UC5HcYoQLHa4QT7_kNOyhmGw', name: 'Faraz Jaka' },
  { id: 'UCEnNWJDequu-XrfKuwGIjnA', name: 'Charlie Carrel' },
  { id: 'UCXbZOVqJf4DFzMSJH2heJmw', name: 'Lex Veldhuis' },
  // Streamed cash games
  { id: 'UCbkK3nFzsxy6FzT5kvKoVNg', name: 'Poker At The Lodge' },
  { id: 'UCnvz3nGGUioNoTf-cTOouVQ', name: 'Low Stakes At The Lodge' },
  { id: 'UCvOEO35ieBuL-KdV0fXiuag', name: 'Bally Poker Live' },
  { id: 'UCGssMuyIO3KNSFFqmBoY8jQ', name: 'Poker Night in America' },
  { id: 'UCmKwBNSy09jGicNR_wTf42Q', name: 'PokerStars Live Hippodrome' },
  { id: 'UCmJjB85zuQcX8-uuihyOnkg', name: 'Phil Hellmuth' },
  // Strategy / training
  { id: 'UC1VHy2sl-Wbp26KzPjk7N1g', name: 'Crush Live Poker' },
  { id: 'UCHyxrwq_j4vcReGKd42tWyw', name: 'Upswing Poker' },
  { id: 'UCEN-gXxV3gi049oJFRi63hA', name: 'Raise Your Edge' },
  { id: 'UCs_Zf4zS6x_jsvyBg7FrJnw', name: 'Run It Once' },
  { id: 'UCq6gexYYoioAQvOliAaeiyQ', name: 'KnowYourPoker' },
  { id: 'UCF0nyCE5n9V2nqH61UeZXsQ', name: 'Saulo Costa' },
  // Tournament streamers
  { id: 'UCQi9iHHEqiWDgW83iJN0uxw', name: 'Spraggy' },
  { id: 'UCr-rHVdIsrTK3SGI2UOGeGA', name: 'Kelvin Kerber' },
  { id: 'UCbGNlQJQxhjod8BN7DQdi_A', name: 'Matthew Staples' },
  { id: 'UCwets3DEGVYAAsfnowut1Zg', name: 'Denys Chufarin' },
  // Tours, rooms and media
  { id: 'UCEUGxpG2rkyJlCvr46PBr6g', name: 'World Poker Tour' },
  { id: 'UCJPnb9ricOOYLFSlotSfOng', name: 'GGPoker' },
  { id: 'UCwsWa65jkbHfvAblmmW_Z-Q', name: 'partypoker' },
  { id: 'UCPBIav_QqkYUI3SvV4arDSA', name: '888poker' },
  { id: 'UCSu1ww_wgD0XD66C1ESrIGQ', name: 'PokerNews' },
  { id: 'UCyPK5fZ7grAkI878YkeD4SQ', name: "King's Resort" },
]

const FEED_URL = 'https://www.youtube.com/feeds/videos.xml?channel_id='
const MAX_AGE_MS = 48 * 60 * 60 * 1000
const MAX_SEEN = 50
const DRAFT_MODEL = 'claude-sonnet-5-5'

const DRAFT_PROMPT = `You write YouTube comment drafts for the founder of Final Table, a live poker hand-tracking app. The founder will edit and post the comment manually from their own account.

Rules:
- React to the specific content of THIS video (the hand, spot, decision or story visible in the title/description).
- Add a real poker insight, or ask a genuine question that invites replies.
- 1-3 sentences, natural tone. No hashtags, no emoji spam, no links.
- Never claim to have watched beyond what the title and description say.
- Draft 1 must not mention any app.
- Draft 2 may mention Final Table once, only if it fits naturally, and must be transparent: no pretending to be a random fan, no invented personal stories or results.

Reply with ONLY JSON: {"drafts":["draft 1","draft 2"]}`

function decodeEntities(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&') // last, so "&amp;lt;" decodes to "&lt;" not "<"
}

function tagText(block, tag) {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`).exec(block)
  return m ? decodeEntities(m[1].trim()) : ''
}

// Pure: Atom feed XML -> [{ id, title, url, publishedAt, description, isShort }]
export function parseFeed(xml) {
  const videos = []
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const block = m[1]
    const id = tagText(block, 'yt:videoId')
    if (!id) continue
    const href = /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/.exec(block)?.[1]
    const url = decodeEntities(href || `https://www.youtube.com/watch?v=${id}`)
    const title = tagText(block, 'title')
    const description = tagText(block, 'media:description')
    const isShort = /#shorts/i.test(`${title} ${description}`) || url.includes('/shorts/')
    videos.push({ id, title, url, publishedAt: tagText(block, 'published'), description, isShort })
  }
  return videos
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

async function fetchWithTimeout(url, options, ms) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    return await fetch(url, { ...options, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

async function fetchChannel(channel) {
  try {
    const resp = await fetchWithTimeout(FEED_URL + channel.id, {}, 8000)
    if (!resp.ok) throw new Error(`feed responded ${resp.status}`)
    return { channel, videos: parseFeed(await resp.text()) }
  } catch (err) {
    console.error(`youtube-monitor feed failed for ${channel.name}:`, err.message)
    return { channel, videos: null }
  }
}

// Returns up to two draft strings; [] on any failure (the alert still goes out).
async function generateDrafts(channelName, video) {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) return []
  try {
    const resp = await fetchWithTimeout('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: DRAFT_MODEL,
        max_tokens: 600,
        system: DRAFT_PROMPT,
        messages: [{
          role: 'user',
          content: `Channel: ${channelName}\nTitle: ${video.title}\nDescription: ${video.description.slice(0, 2000)}`,
        }],
      }),
    }, 20000)
    if (!resp.ok) throw new Error(`Anthropic ${resp.status}`)
    const data = await resp.json()
    const text = data.content?.find(c => c.type === 'text')?.text || ''
    const json = /\{[\s\S]*\}/.exec(text)?.[0]
    const drafts = JSON.parse(json).drafts
    if (!Array.isArray(drafts)) return []
    return drafts.filter(d => typeof d === 'string' && d.trim()).slice(0, 2)
  } catch (err) {
    console.error(`youtube-monitor drafts failed for ${video.id}:`, err.message)
    return []
  }
}

function renderVideoHtml(v) {
  const drafts = v.drafts.map(d =>
    `<div style="background:#f3f3f3;border-radius:6px;padding:10px 12px;margin:8px 0;color:#333;font-size:14px;line-height:1.4">${escapeHtml(d)}</div>`
  ).join('')
  return `<div style="margin:0 0 24px">
<div style="color:#666;font-size:13px">${escapeHtml(v.channelName)}</div>
<div style="font-size:16px;font-weight:600;margin:2px 0"><a href="${escapeHtml(v.url)}" style="color:#111">${escapeHtml(v.title)}</a></div>
<div style="color:#888;font-size:12px;margin-bottom:6px">Published ${escapeHtml(v.publishedAt.replace('T', ' ').slice(0, 16))} UTC</div>
${drafts || '<div style="color:#888;font-size:13px">No drafts generated.</div>'}
</div>`
}

async function sendAlert(videos) {
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('RESEND_API_KEY not configured on server')
  const subject = videos.length === 1
    ? `🎬 New poker video: ${videos[0].channelName} — ${videos[0].title}`
    : `🎬 ${videos.length} new poker videos`
  const html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#111">
${videos.map(renderVideoHtml).join('')}
<div style="color:#888;font-size:12px">Post manually from your own account. Edit the draft so it sounds like you.</div>
</div>`
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: 'Final Table <contact@finaltable.io>',
      to: (process.env.YOUTUBE_ALERT_EMAIL || 'contact@finaltable.io,magsud94@gmail.com')
        .split(',').map(s => s.trim()).filter(Boolean),
      subject,
      html,
    }),
  })
  if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`)
}

// Creates youtube_videos/{id}; false when another run already did (dedup).
async function claimVideo(db, channel, video, drafts) {
  return db.collection('youtube_videos').doc(video.id).create({
    channelId: channel.id,
    channelName: channel.name,
    title: video.title,
    url: video.url,
    publishedAt: video.publishedAt,
    description: video.description.slice(0, 2000),
    drafts,
    status: 'new',
    commentedAt: null,
    createdAt: FieldValue.serverTimestamp(),
  }).then(() => true, (err) => {
    if (err.code === 6 /* ALREADY_EXISTS */) return false
    throw err
  })
}

// Finds new videos for one channel and persists its state. Returns the alert
// entries (empty on a channel's first run, which only records ids silently).
async function processChannel(db, { channel, videos }) {
  const ref = db.collection('youtube_monitor').doc(channel.id)
  const snap = await ref.get()
  const ids = videos.map(v => v.id)
  const fresh = []

  if (snap.exists) {
    const seen = new Set(snap.data().seenIds || [])
    const cutoff = Date.now() - MAX_AGE_MS
    for (const v of videos) {
      if (v.isShort || seen.has(v.id)) continue
      if (!(Date.parse(v.publishedAt) >= cutoff)) continue
      const drafts = await generateDrafts(channel.name, v)
      if (await claimVideo(db, channel, v, drafts)) {
        fresh.push({ channelId: channel.id, channelName: channel.name, title: v.title, url: v.url, publishedAt: v.publishedAt, drafts, id: v.id })
      }
    }
  }

  const prior = snap.exists ? (snap.data().seenIds || []) : []
  const seenIds = [...new Set([...ids, ...prior])].slice(0, MAX_SEEN)
  await ref.set({ name: channel.name, seenIds, lastCheckedAt: FieldValue.serverTimestamp() })
  return fresh
}

// Returns [httpStatus, body].
export async function checkNewVideos() {
  const db = getFirestore()
  const results = await Promise.all(CHANNELS.map(fetchChannel))
  const failedChannels = results.filter(r => !r.videos).map(r => r.channel.name)

  const alerts = []
  for (const r of results.filter(r => r.videos)) {
    try {
      alerts.push(...await processChannel(db, r))
    } catch (err) {
      console.error(`youtube-monitor state failed for ${r.channel.name}:`, err)
      failedChannels.push(r.channel.name)
    }
  }

  // If the email fails, release the claims (tracking doc + seenIds entry) so
  // the next run alerts again instead of losing the video, then return 500.
  if (alerts.length) {
    try {
      await sendAlert(alerts)
    } catch (err) {
      await Promise.all(alerts.map(a => Promise.all([
        db.collection('youtube_videos').doc(a.id).delete(),
        db.collection('youtube_monitor').doc(a.channelId)
          .update({ seenIds: FieldValue.arrayRemove(a.id) }),
      ]).catch(() => {})))
      throw err
    }
  }

  return [200, {
    checked: results.length - failedChannels.length,
    newVideos: alerts.map(a => a.id),
    failedChannels,
    emailed: alerts.length > 0,
  }]
}
