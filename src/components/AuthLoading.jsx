import Logo from './Logo'
import './AuthLoading.css'

// Shown while we ask the backend whether the visitor is logged in,
// so the wrong page (login or dashboard) never flashes on screen.
function AuthLoading() {
  return (
    <div className="auth-loading" role="status">
      <Logo variant="dark" />
      <p>Checking your session…</p>
    </div>
  )
}

export default AuthLoading
