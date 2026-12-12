import './Panel.css'

// A white card with a title row. Every dashboard section is built with this.
// `tag` is a small label; `action` is an optional button (or other element) shown in its place.
function Panel({ title, subtitle, tag, action, children }) {
  return (
    <section className="panel" aria-label={title}>
      <header className="panel-header">
        <div>
          <h2 className="panel-title">{title}</h2>
          {subtitle && <p className="panel-subtitle">{subtitle}</p>}
        </div>
        {action ?? (tag && <span className="panel-tag">{tag}</span>)}
      </header>
      {children}
    </section>
  )
}

export default Panel
