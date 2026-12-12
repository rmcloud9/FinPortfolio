import './SummaryCard.css'

// One headline number: label, icon, value, optional badge and a small detail line.
// badgeTone: 'positive' (green, default), 'negative' (red) or 'neutral' (grey)
function SummaryCard({ icon: Icon, label, value, detail, badge, badgeTone = 'positive' }) {
  return (
    <article className="summary-card">
      <div className="summary-card-top">
        <p className="summary-card-label">{label}</p>
        <span className="summary-card-icon">
          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        </span>
      </div>
      <p className="summary-card-value">
        {value}
        {badge && <span className={`summary-card-badge summary-card-badge--${badgeTone}`}>{badge}</span>}
      </p>
      <p className="summary-card-detail">{detail}</p>
    </article>
  )
}

export default SummaryCard
