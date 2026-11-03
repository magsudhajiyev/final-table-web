export default function GlassyCard({ children, flat = false, className = '', ...rest }) {
  return <div className={`fa-card${flat ? ' flat' : ''} ${className}`} {...rest}>{children}</div>
}
