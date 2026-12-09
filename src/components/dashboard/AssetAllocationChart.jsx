import { PieChart, Pie, Tooltip, ResponsiveContainer } from 'recharts'
import Panel from './Panel'
import { CATEGORY_COLORS, FALLBACK_CATEGORY_COLOR } from './categoryColors'
import { formatCurrency } from '../../utils/formatters'
import './AssetAllocationChart.css'

function AllocationTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const { name, percent, amount } = payload[0].payload

  return (
    <div className="chart-tooltip">
      <strong>{name}</strong>
      <span>
        {percent}% · {formatCurrency(amount)}
      </span>
    </div>
  )
}

// Donut chart plus a legend. Props:
//   allocation: [{ name, percent }]   totalValue: number
function AssetAllocationChart({ allocation, totalValue }) {
  // Add a colour and the rupee amount to every category
  const items = allocation.map((item) => ({
    ...item,
    fill: CATEGORY_COLORS[item.name] ?? FALLBACK_CATEGORY_COLOR,
    amount: Math.round((totalValue * item.percent) / 100),
  }))

  const summary = items.map((item) => `${item.name} ${item.percent}%`).join(', ')

  return (
    <Panel
      title="Asset Allocation"
      subtitle="Distribution across investment categories"
      tag="Illustrative data"
    >
      <div className="allocation-chart" role="img" aria-label={`Asset allocation: ${summary}`}>
        <ResponsiveContainer width="100%" height={220}>
          <PieChart>
            <Pie
              data={items}
              dataKey="percent"
              nameKey="name"
              innerRadius={68}
              outerRadius={98}
              paddingAngle={2}
              startAngle={90}
              endAngle={-270}
              stroke="none"
              isAnimationActive={false}
            />
            <Tooltip content={<AllocationTooltip />} />
          </PieChart>
        </ResponsiveContainer>

        {/* The total sits in the hole of the donut */}
        <div className="allocation-center">
          <span className="allocation-center-label">Total value</span>
          <span className="allocation-center-value">{formatCurrency(totalValue)}</span>
        </div>
      </div>

      <ul className="allocation-legend">
        {items.map((item) => (
          <li className="allocation-legend-item" key={item.name}>
            <span className="allocation-dot" style={{ backgroundColor: item.fill }} aria-hidden="true" />
            <span className="allocation-name">{item.name}</span>
            <span className="allocation-amount">{formatCurrency(item.amount)}</span>
            <span className="allocation-percent">{item.percent}%</span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

export default AssetAllocationChart
