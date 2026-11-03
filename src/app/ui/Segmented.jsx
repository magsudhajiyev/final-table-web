import { motion } from 'framer-motion'

// Pill segmented control with a sliding indicator. `name` namespaces layoutId.
export default function Segmented({ name, options, value, onChange, label }) {
  return (
    <div className="fa-seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} role="tab" aria-selected={value === o.value} className={`fa-seg-btn${value === o.value ? ' fa-on' : ''}`} onClick={() => onChange(o.value)}>
          {value === o.value && <motion.span layoutId={`fa-seg-${name}`} className="fa-seg-pill" transition={{ type: 'spring', stiffness: 520, damping: 42 }} />}
          <span className="fa-seg-label">{o.label}</span>
        </button>
      ))}
    </div>
  )
}
