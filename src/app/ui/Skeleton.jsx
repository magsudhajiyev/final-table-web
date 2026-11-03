// Shimmer placeholders shaped like the real layout (animation is CSS
// transform-only and is disabled under prefers-reduced-motion).
export function Skeleton({ w = '100%', h = 14, r = 8, style }) {
  return <span className="fa-skel" style={{ width: w, height: h, borderRadius: r, ...style }} aria-hidden="true" />
}

export function SkeletonRow() {
  return (
    <div className="fa-row fa-skel-row" aria-hidden="true">
      <Skeleton w="55%" h={16} />
      <Skeleton w={56} h={16} />
      <Skeleton w="75%" h={12} />
    </div>
  )
}

export function SkeletonList({ count = 5 }) {
  return <div className="fa-list" role="status" aria-busy="true">{Array.from({ length: count }, (_, i) => <SkeletonRow key={i} />)}</div>
}

export function SkeletonCard({ lines = 5 }) {
  return (
    <div className="fa-card" role="status" aria-busy="true" aria-hidden="true">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="fa-stat"><Skeleton w="35%" /><Skeleton w={64} /></div>
      ))}
    </div>
  )
}

export function SkeletonChart() {
  return <Skeleton h={180} r={12} />
}
