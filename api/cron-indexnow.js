// Daily Vercel cron (see vercel.json "crons", runs 07:00 UTC, two hours after
// the 05:00 cron-publish-blog rebuild): pings IndexNow (Bing, Yandex and the
// engines behind ChatGPT search) with every URL whose sitemap <lastmod> is
// today (UTC), i.e. posts that just went live or were just updated.
// Reads the LIVE sitemap.xml rather than content/blog: serverless functions
// don't bundle the content dir, and the sitemap already applies the same
// "published, not future-dated" rule as the site build.
import { INDEXNOW_KEY, INDEXNOW_HOST, INDEXNOW_KEY_LOCATION } from './_indexnow.js'

export function urlsModifiedOn(xml, day) {
  const urls = []
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(m[1])?.[1]
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(m[1])?.[1]
    if (loc && lastmod === day) urls.push(loc)
  }
  return urls
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const today = new Date().toISOString().slice(0, 10)
    const smResp = await fetch(`https://${INDEXNOW_HOST}/sitemap.xml`)
    if (!smResp.ok) {
      return res.status(502).json({ error: `sitemap.xml responded ${smResp.status}` })
    }
    const urlList = urlsModifiedOn(await smResp.text(), today)
    if (urlList.length === 0) {
      return res.status(200).json({ submitted: [], day: today })
    }

    const resp = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: INDEXNOW_HOST,
        key: INDEXNOW_KEY,
        keyLocation: INDEXNOW_KEY_LOCATION,
        urlList,
      }),
    })
    // 200/202 = accepted (202: key validation pending).
    if (resp.status !== 200 && resp.status !== 202) {
      return res.status(502).json({ error: `IndexNow responded ${resp.status}`, urlList })
    }
    return res.status(200).json({ submitted: urlList, status: resp.status, day: today })
  } catch (err) {
    console.error('cron-indexnow error:', err)
    return res.status(500).json({ error: err.message })
  }
}
