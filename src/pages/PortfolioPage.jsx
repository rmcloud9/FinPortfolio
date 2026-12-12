import { useEffect, useMemo, useState } from 'react'
import { Wallet, Banknote, TrendingUp, Plus, CircleCheck, Briefcase, X } from 'lucide-react'
import DashboardLayout from '../components/dashboard/DashboardLayout'
import SummaryCard from '../components/dashboard/SummaryCard'
import AssetAllocationChart from '../components/dashboard/AssetAllocationChart'
import Panel from '../components/dashboard/Panel'
import Modal from '../components/Modal'
import FormError from '../components/FormError'
import InvestmentForm from '../components/portfolio/InvestmentForm'
import InvestmentTable from '../components/portfolio/InvestmentTable'
import DeleteInvestmentConfirm from '../components/portfolio/DeleteInvestmentConfirm'
import { useInvestments } from '../hooks/useInvestments'
import { calculatePortfolioSummary } from '../utils/portfolioCalculations'
import { formatCurrency, formatPercent } from '../utils/formatters'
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

  // The green "Investment added." message disappears by itself after a few seconds
  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(''), 6000)
    return () => clearTimeout(timer)
  }, [notice])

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

  const { count, totalInvested, portfolioValue, totalReturns, returnPercent, allocation } = summary
  const returnTone = totalReturns > 0 ? 'positive' : totalReturns < 0 ? 'negative' : 'neutral'

  const summaryCards = [
    {
      label: 'Total Portfolio Value',
      icon: Wallet,
      value: formatCurrency(portfolioValue),
      detail: count === 0 ? 'No investments yet' : `Across ${count} investment${count === 1 ? '' : 's'}`,
    },
    {
      label: 'Total Invested Amount',
      icon: Banknote,
      value: formatCurrency(totalInvested),
      detail: 'Capital you have invested',
    },
    {
      label: 'Total Returns',
      icon: TrendingUp,
      value: formatCurrency(totalReturns),
      badge: formatPercent(returnPercent),
      badgeTone: returnTone,
      detail: 'Portfolio value minus invested amount',
    },
  ]

  const addButton = (
    <button type="button" className="portfolio-add-button" onClick={openAddForm}>
      <Plus size={18} aria-hidden="true" />
      Add Investment
    </button>
  )

  let content
  if (isLoading) {
    content = (
      <Panel title="Your portfolio">
        <p className="portfolio-status" role="status">
          Loading your portfolio…
        </p>
      </Panel>
    )
  } else if (loadError) {
    content = (
      <Panel title="Your portfolio">
        <FormError message={loadError} />
        <button type="button" className="portfolio-retry-button" onClick={reload}>
          Try again
        </button>
      </Panel>
    )
  } else {
    content = (
      <>
        <section className="summary-grid summary-grid--three" aria-label="Portfolio summary">
          {summaryCards.map((card) => (
            <SummaryCard key={card.label} {...card} />
          ))}
        </section>

        <div className="portfolio-row">
          {portfolioValue > 0 ? (
            <AssetAllocationChart allocation={allocation} totalValue={portfolioValue} tag={null} />
          ) : (
            <Panel title="Asset Allocation" subtitle="Distribution across investment categories">
              <p className="portfolio-status">
                {count === 0
                  ? 'Add your first investment to see how your portfolio is spread across the five asset classes.'
                  : 'The allocation cannot be shown while the total current value is ₹0.'}
              </p>
            </Panel>
          )}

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
      </>
    )
  }

  return (
    <DashboardLayout
      title="My Portfolio"
      description="Manage your investments and see how your portfolio is doing."
    >
      {notice && (
        <div className="portfolio-notice" role="status">
          <CircleCheck size={18} aria-hidden="true" />
          <p>{notice}</p>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss message">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {content}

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
