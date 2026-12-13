import { useMemo, useState } from 'react'
import { Plus, Briefcase } from 'lucide-react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import DataState from '../components/dashboard/DataState'
import PortfolioSummaryCards from '../components/dashboard/PortfolioSummaryCards'
import PortfolioAllocation from '../components/dashboard/PortfolioAllocation'
import Panel from '../components/dashboard/Panel'
import Modal from '../components/Modal'
import Notice from '../components/Notice'
import InvestmentForm from '../components/portfolio/InvestmentForm'
import InvestmentTable from '../components/portfolio/InvestmentTable'
import DeleteInvestmentConfirm from '../components/portfolio/DeleteInvestmentConfirm'
import { useInvestments } from '../hooks/useInvestments'
import { calculatePortfolioSummary } from '../utils/portfolioCalculations'
import './PortfolioPage.css'

// My Portfolio: summary cards, asset allocation and the list of the user's own investments.
// Every number comes from the investments saved in the database for the logged-in user.
function PortfolioPage() {
  const { investments, isLoading, loadError, reload, addInvestment, updateInvestment, removeInvestment } =
    useInvestments()

  // Which pop-up is open: null, { type: 'form', investment: null | {...} } or { type: 'delete', investment }
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')

  // Recalculated only when the list of investments changes
  const summary = useMemo(() => calculatePortfolioSummary(investments), [investments])

  const closeDialog = () => setDialog(null)
  const openAddForm = () => setDialog({ type: 'form', investment: null })

  // The functions below throw on failure, so the form / confirm box can show the error and stay open
  const handleSave = async (payload) => {
    if (dialog?.investment) {
      await updateInvestment(dialog.investment.id, payload)
      setNotice('Investment updated.')
    } else {
      await addInvestment(payload)
      setNotice('Investment added.')
    }
    closeDialog()
  }

  const handleDelete = async () => {
    await removeInvestment(dialog.investment.id)
    setNotice('Investment deleted.')
    closeDialog()
  }

  const { count } = summary

  const addButton = (
    <button type="button" className="portfolio-add-button" onClick={openAddForm}>
      <Plus size={18} aria-hidden="true" />
      Add Investment
    </button>
  )

  return (
    <DashboardLayout
      title="My Portfolio"
      description="Manage your investments and see how your portfolio is doing."
    >
      <Notice message={notice} onDismiss={() => setNotice('')} />

      <DataState isLoading={isLoading} error={loadError} onRetry={reload}>
        <PortfolioSummaryCards summary={summary} />

        <div className="portfolio-row">
          <PortfolioAllocation summary={summary} />

          <Panel
            title="My Investments"
            subtitle={count === 0 ? 'Nothing added yet' : `${count} investment${count === 1 ? '' : 's'}, newest first`}
            action={addButton}
          >
            {count === 0 ? (
              <div className="portfolio-empty">
                <span className="portfolio-empty-icon">
                  <Briefcase size={24} aria-hidden="true" />
                </span>
                <h3>No investments yet</h3>
                <p>
                  Add the stocks, bonds, mutual funds, fixed deposits and real estate you hold, and your
                  totals and allocation will appear here.
                </p>
              </div>
            ) : (
              <InvestmentTable
                investments={investments}
                onEdit={(investment) => setDialog({ type: 'form', investment })}
                onDelete={(investment) => setDialog({ type: 'delete', investment })}
              />
            )}
          </Panel>
        </div>
      </DataState>

      <Modal
        isOpen={dialog?.type === 'form'}
        onClose={closeDialog}
        title={dialog?.investment ? 'Edit Investment' : 'Add Investment'}
      >
        <InvestmentForm investment={dialog?.investment ?? null} onSubmit={handleSave} onCancel={closeDialog} />
      </Modal>

      <Modal isOpen={dialog?.type === 'delete'} onClose={closeDialog} title="Delete investment?">
        {dialog?.type === 'delete' && (
          <DeleteInvestmentConfirm investment={dialog.investment} onConfirm={handleDelete} onCancel={closeDialog} />
        )}
      </Modal>
    </DashboardLayout>
  )
}

export default PortfolioPage
