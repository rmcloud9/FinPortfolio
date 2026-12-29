import { Navigate, Route, Routes } from 'react-router-dom'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import DashboardPage from './pages/DashboardPage'
import PortfolioPage from './pages/PortfolioPage'
import InvestorProfilePage from './pages/InvestorProfilePage'
import AiPortfolioAnalysisPage from './pages/AiPortfolioAnalysisPage'
import RequirementsAnalysisPage from './pages/RequirementsAnalysisPage'
import ProtectedRoute from './components/ProtectedRoute'
import PublicOnlyRoute from './components/PublicOnlyRoute'
import './App.css'

function App() {
  return (
    <Routes>
      {/* The login page is the default page */}
      <Route path="/" element={<Navigate to="/login" replace />} />

      {/* Only for visitors who are NOT logged in */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route path="/forgot-password" element={<ForgotPasswordPage />} />

      {/* Only for logged-in users */}
      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/portfolio" element={<PortfolioPage />} />
        <Route path="/investor-profile" element={<InvestorProfilePage />} />
        <Route path="/ai-portfolio-analysis" element={<AiPortfolioAnalysisPage />} />
        <Route path="/portfolio-analysis/requirements" element={<RequirementsAnalysisPage />} />
      </Route>

      {/* Any unknown address goes back to login */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

export default App
