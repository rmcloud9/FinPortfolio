import { useState } from 'react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import DataState from '../components/dashboard/DataState'
import Notice from '../components/Notice'
import InvestorProfileForm from '../components/profile/InvestorProfileForm'
import InvestorProfileSummary from '../components/profile/InvestorProfileSummary'
import { useInvestorProfile } from '../hooks/useInvestorProfile'
import './InvestorProfilePage.css'

// Investor Profile: the first-time setup form, or the saved profile with options to edit it.
function InvestorProfilePage() {
  const { profile, isLoading, loadError, reload, saveProfile } = useInvestorProfile()

  // 'view' shows the saved profile, 'edit' the full form, 'retake' the form with fresh risk questions
  const [mode, setMode] = useState('view')
  const [notice, setNotice] = useState('')

  // Without a saved profile there is nothing to view, so the form is shown straight away
  const showForm = !profile || mode !== 'view'

  const handleSave = async (payload) => {
    const isFirstSave = !profile
    await saveProfile(payload) // throws on failure, so the form stays open and shows the error
    setMode('view')
    setNotice(isFirstSave ? 'Investor profile saved.' : 'Investor profile updated.')
    window.scrollTo({ top: 0 })
  }

  return (
    <DashboardLayout
      title="Investor Profile"
      description="Your goals and comfort with risk. Portfolio Analysis uses this profile to assess your investments."
    >
      <Notice message={notice} onDismiss={() => setNotice('')} />

      <DataState
        isLoading={isLoading}
        error={loadError}
        onRetry={reload}
        title="Investor profile"
        loadingText="Loading your investor profile…"
      >
        {showForm ? (
          <>
            {!profile && (
              <p className="profile-intro">
                Answer a few short questions so FinPortfolio knows what you are investing for and how comfortable
                you are with ups and downs. You can change your answers at any time.
              </p>
            )}
            <InvestorProfileForm
              key={mode}
              profile={profile}
              retakeRisk={mode === 'retake'}
              onSubmit={handleSave}
              onCancel={profile ? () => setMode('view') : undefined}
            />
          </>
        ) : (
          <InvestorProfileSummary
            profile={profile}
            onEdit={() => setMode('edit')}
            onRetake={() => setMode('retake')}
          />
        )}
      </DataState>
    </DashboardLayout>
  )
}

export default InvestorProfilePage
