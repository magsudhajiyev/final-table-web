export default function StatRow({ label, value, tone = '' }) {
  return (
    <div className="fa-stat">
      <span className="fa-stat-label">{label}</span>
      <span className={`fa-num ${tone}`}>{value}</span>
    </div>
  )
}
