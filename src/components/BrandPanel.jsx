import { Briefcase, Target, ChartPie, Files } from 'lucide-react'
import Logo from './Logo'
import PortfolioIllustration from './PortfolioIllustration'
import './BrandPanel.css'

const FEATURES = [
  { label: 'Portfolio Management', icon: Briefcase },
  { label: 'Investor Profiling', icon: Target },
  { label: 'Portfolio Analysis', icon: ChartPie },
  { label: 'Document Management', icon: Files },
]

function BrandPanel() {
  return (
    <section className="brand-panel" aria-label="About FinPortfolio">
      <Logo variant="light" />

      <div className="brand-body">
        <h1 className="brand-heading">Financial Portfolio Management</h1>
        <p className="brand-description">
          Plan, manage and analyze your portfolio with intelligent financial insights.
        </p>
        <div className="brand-illustration">
          <PortfolioIllustration />
        </div>
      </div>

      <ul className="feature-list">
        {FEATURES.map(({ label, icon: Icon }) => (
          <li className="feature-item" key={label}>
            <span className="feature-icon">
              <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="feature-label">{label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default BrandPanel
