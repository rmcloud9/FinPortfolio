import AssetAllocationChart from './AssetAllocationChart'
import Panel from './Panel'

// Shows the donut chart when there is a value to split up, otherwise a short explanation.
// Used by both the Dashboard and My Portfolio.
function PortfolioAllocation({ summary }) {
  const { count, portfolioValue, allocation } = summary

  if (portfolioValue > 0) {
    return <AssetAllocationChart allocation={allocation} totalValue={portfolioValue} tag={null} />
  }

  return (
    <Panel title="Asset Allocation" subtitle="Distribution across investment categories">
      <p className="allocation-empty">
        {count === 0
          ? 'Add your first investment to see how your portfolio is spread across the five asset classes.'
          : 'The allocation cannot be shown while the total current value is ₹0.'}
      </p>
    </Panel>
  )
}

export default PortfolioAllocation
