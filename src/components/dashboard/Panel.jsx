import './Panel.css'

// A white card with a title row. Every dashboard section is built with this.
function Panel({ title, subtitle, tag, children }) {
  return (
    <section className="panel" aria-label={title}>
      <header className="panel-header">
        <div>
          <h2 className="panel-title">{title}</h2>
          {subtitle && <p className="panel-subtitle">{subtitle}</p>}
        </div>
        {tag && <span className="panel-tag">{tag}</span>}
      </header>
      {children}
    </section>
  )
}

export default Panel
