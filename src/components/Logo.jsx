import './Logo.css'

// variant="light" is for dark backgrounds, variant="dark" for light backgrounds
function Logo({ variant = 'dark' }) {
  return (
    <div className={`logo logo--${variant}`}>
      <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect className="logo-mark-bg" width="32" height="32" rx="8" />
        <rect className="logo-mark-bar" x="8" y="17" width="4" height="7" rx="1" />
        <rect className="logo-mark-bar" x="14" y="12" width="4" height="12" rx="1" />
        <rect x="20" y="7" width="4" height="17" rx="1" fill="#e8b86d" />
      </svg>
      <span className="logo-name">FinPortfolio</span>
    </div>
  )
}

export default Logo
