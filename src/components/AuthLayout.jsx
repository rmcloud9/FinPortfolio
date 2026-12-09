import BrandPanel from './BrandPanel'
import Logo from './Logo'
import './AuthForm.css'

// Shared split-screen shell for every authentication page:
// brand panel on the left, a white card with the page's form on the right.
function AuthLayout({ children }) {
  return (
    <main className="login-page">
      <BrandPanel />
      <section className="login-section">
        <div className="login-card">
          <div className="login-logo">
            <Logo variant="dark" />
          </div>
          {children}
        </div>
        <p className="login-footer">© 2026 FinPortfolio</p>
      </section>
    </main>
  )
}

export default AuthLayout
