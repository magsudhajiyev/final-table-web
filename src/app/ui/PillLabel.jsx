export default function PillLabel({ children, tone = '' }) {
  return <span className={`fa-pill ${tone}`}>{children}</span>
}
