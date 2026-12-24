import { useState } from 'react'
import { Info } from 'lucide-react'
import Panel from '../dashboard/Panel'
import AssetAllocationChart from '../dashboard/AssetAllocationChart'
import { allocationForChart } from '../../utils/analysisPresentation'
import './AiAnalysis.css'

const BASES = {
  byCurrentValue: { button: 'Current value', subtitle: 'By current value, as you recorded it', totalLabel: 'Total value' },
  byInvestedAmount: { button: 'Invested amount', subtitle: 'By the amount you invested', totalLabel: 'Total invested' },
}

// The donut chart and breakdown, from the backend's allocation figures. The user can switch between the
// two bases because they differ: invested amount is what went in, current value is what it is recorded at now.
// An allocation that leaves some investments out is labelled as partial, never as the whole portfolio.
function AnalysisAllocation({ portfolio }) {
  const current = allocationForChart(portfolio, 'byCurrentValue')
  const invested = allocationForChart(portfolio, 'byInvestedAmount')
  const [chosen, setChosen] = useState('byCurrentValue')

  if (!current && !invested) {
    return (
      <Panel title="Asset Allocation" subtitle="Distribution across investment categories">
        <p className="allocation-empty">An allocation cannot be shown because the recorded amounts are not available.</p>
      </Panel>
    )
  }

  // If the chosen basis has no data, fall back to the other one
  const basis = (chosen === 'byCurrentValue' ? current : invested) ? chosen : chosen === 'byCurrentValue' ? 'byInvestedAmount' : 'byCurrentValue'
  const data = basis === 'byCurrentValue' ? current : invested
  const text = BASES[basis]
  const isPartial = !data.complete

  const toggle =
    current && invested ? (
      <div className="ai-toggle" role="group" aria-label="Allocation basis">
        {Object.entries(BASES).map(([key, item]) => (
          <button key={key} type="button" className="ai-toggle-button" aria-pressed={basis === key} onClick={() => setChosen(key)}>
            {item.button}
          </button>
        ))}
      </div>
    ) : null

  // The corner of the card: a "Partial" label (when some investments are left out) and the basis toggle
  const cornerItems =
    isPartial || toggle ? (
      <div className="ai-allocation-corner">
        {isPartial && <span className="ai-chip ai-chip--caution">Partial</span>}
        {toggle}
      </div>
    ) : undefined

  return (
    <div className="ai-allocation">
      <AssetAllocationChart
        allocation={data.rows}
        totalValue={data.total}
        tag={null}
        action={cornerItems}
        subtitle={isPartial ? `${text.subtitle} (partial)` : text.subtitle}
        totalLabel={text.totalLabel}
      />
      {isPartial && (
        <p className="ai-note ai-note--inline">
          <Info size={16} aria-hidden="true" />
          <span>
            This covers only the investments that have the needed amounts. It is not the whole portfolio, so the shares
            may not reflect your full allocation.
          </span>
        </p>
      )}
    </div>
  )
}

export default AnalysisAllocation
