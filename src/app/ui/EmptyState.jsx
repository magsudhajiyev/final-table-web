export default function EmptyState({ title, body, children }) {
  return (
    <div className="fa-empty">
      <h3>{title}</h3>
      {body && <p>{body}</p>}
      {children}
    </div>
  )
}
