// Browser helpers: build a Blob and trigger a file download.
// `makeFileName` / `safeFileName` are pure. The rest needs a DOM.

/** Keeps ASCII letters, digits, "_" "-" "."; everything else becomes "_". */
export function safeFileName(name) {
  const cleaned = String(name ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
  return cleaned.slice(0, 60)
}

const isoDate = (d) => d.toISOString().slice(0, 10)

/** `finaltable_<session>_<date>.<ext>`. Date defaults to today. */
export function makeFileName({ sessionName, ext, date = new Date() }) {
  const session = safeFileName(sessionName) || 'hands'
  const extension = String(ext ?? 'txt').replace(/^\./, '').replace(/[^A-Za-z0-9]/g, '') || 'txt'
  return `finaltable_${session}_${isoDate(date)}.${extension}`
}

export function buildBlob(text, mime = 'text/plain') {
  return new Blob([text], { type: `${mime};charset=utf-8` })
}

/** Starts a browser download of `text`. Returns the file name. */
export function downloadText(text, { filename, mime = 'text/plain' }) {
  const url = URL.createObjectURL(buildBlob(text, mime))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}

/**
 * Runs one entry of `formats` (see index.js) over the hands and downloads it.
 * Returns the file name, or null when the format produced nothing (no full hands).
 */
export function downloadFormat(format, hands, session = {}) {
  const text = format.fn(hands, session)
  if (!text) return null
  const filename = makeFileName({ sessionName: session.sessionName, ext: format.ext })
  return downloadText(text, { filename, mime: format.mime })
}
