// Daily Vercel cron (see vercel.json "crons", runs 05:00 UTC): triggers a
// fresh deploy via a Vercel Deploy Hook so scheduled blog posts (future
// `date` frontmatter) that just came due get into the regenerated
// sitemap.xml. The posts themselves appear client-side on their date without
// this; the rebuild is only for SEO. Set VERCEL_DEPLOY_HOOK_URL to a hook
// created in Project → Settings → Git → Deploy Hooks (branch main).
//
// `?task=indexnow` (07:00 UTC, two hours after the rebuild) instead submits
// today's new/updated URLs to IndexNow.
//
// `?task=youtube` (GitHub Actions, every 15 min) checks the poker YouTube
// channels for new videos and emails the founder an alert with comment drafts
// (see _youtube-monitor.js). One function serves all three tasks because the
// Hobby plan caps a deployment at 12 serverless functions.
import { submitTodaysUrls } from './_indexnow.js'
import { checkNewVideos } from './_youtube-monitor.js'

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const cronSecret = process.env.CRON_SECRET
  if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  if (req.query?.task === 'indexnow') {
    try {
      const [status, body] = await submitTodaysUrls()
      return res.status(status).json(body)
    } catch (err) {
      console.error('cron-publish-blog indexnow error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  if (req.query?.task === 'youtube') {
    try {
      const [status, body] = await checkNewVideos()
      return res.status(status).json(body)
    } catch (err) {
      console.error('cron-publish-blog youtube error:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL
  if (!hookUrl) {
    return res.status(500).json({ error: 'VERCEL_DEPLOY_HOOK_URL is not configured' })
  }

  try {
    const resp = await fetch(hookUrl, { method: 'POST' })
    if (!resp.ok) {
      return res.status(502).json({ error: `Deploy hook responded ${resp.status}` })
    }
    return res.status(200).json({ triggered: true, at: new Date().toISOString() })
  } catch (err) {
    console.error('cron-publish-blog error:', err)
    return res.status(500).json({ error: err.message })
  }
}
