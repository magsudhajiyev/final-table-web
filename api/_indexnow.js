// Shared IndexNow constants + submit logic. The key is PUBLIC by design:
// IndexNow verifies ownership by fetching https://<host>/<key>.txt (see
// public/<key>.txt). `_`-prefixed, so Vercel does not deploy it as a function
// (Hobby plan caps a deployment at 12 functions).
export const INDEXNOW_KEY = 'a21d72524e444cde8dd9e7949e7672fe'
export const INDEXNOW_HOST = 'www.finaltable.io'
export const INDEXNOW_KEY_LOCATION = `https://${INDEXNOW_HOST}/${INDEXNOW_KEY}.txt`

export function urlsModifiedOn(xml, day) {
  const urls = []
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([^<]+)<\/loc>/.exec(m[1])?.[1]
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(m[1])?.[1]
    if (loc && lastmod === day) urls.push(loc)
  }
  return urls
}

// Pings IndexNow (Bing, Yandex and the engines behind ChatGPT search) with
// every URL whose sitemap <lastmod> is today (UTC). Reads the LIVE sitemap.xml
// rather than content/blog: serverless functions don't bundle the content
// dir, and the sitemap already applies the "published, not future-dated" rule.
// Returns [httpStatus, body].
export async function submitTodaysUrls() {
  const today = new Date().toISOString().slice(0, 10)
  const smResp = await fetch(`https://${INDEXNOW_HOST}/sitemap.xml`)
  if (!smResp.ok) {
    return [502, { error: `sitemap.xml responded ${smResp.status}` }]
  }
  const urlList = urlsModifiedOn(await smResp.text(), today)
  if (urlList.length === 0) return [200, { submitted: [], day: today }]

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
    return [502, { error: `IndexNow responded ${resp.status}`, urlList }]
  }
  return [200, { submitted: urlList, status: resp.status, day: today }]
}
