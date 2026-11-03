// Previous / next hand resolution within a session's visible hand list.
// -> { prev, next, index (0-based position or -1), total } ; prev/next are hand numbers or null.
export function resolveHandNav(hands, handNumber) {
  const nums = [...new Set((hands || []).map((h) => Number(h.handNumber)).filter((n) => isFinite(n)))].sort((a, b) => a - b)
  const cur = Number(handNumber)
  const prevs = nums.filter((n) => n < cur), nexts = nums.filter((n) => n > cur)
  return { prev: prevs.length ? prevs[prevs.length - 1] : null, next: nexts.length ? nexts[0] : null, index: nums.indexOf(cur), total: nums.length }
}
