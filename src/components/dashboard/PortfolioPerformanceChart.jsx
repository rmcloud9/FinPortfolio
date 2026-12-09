import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts'
import Panel from './Panel'
import { formatCurrency, formatLakhs } from '../../utils/formatters'
import './PortfolioPerformanceChart.css'

const AXIS_STEP = 20000
const TICK_STYLE = { fill: '#5f6e66', fontSize: 12 }

function PerformanceTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const { fullMonth, value } = payload[0].payload

  return (
    <div className="chart-tooltip">
      <strong>{fullMonth}</strong>
      <span>{formatCurrency(value)}</span>
    </div>
  )
}

// Line chart of portfolio value over time. Props: history: [{ month, fullMonth, value }]
function PortfolioPerformanceChart({ history }) {
  // Pick tidy y-axis bounds (multiples of 20,000) so the line is not squashed
  const values = history.map((point) => point.value)
  const lower = Math.floor((Math.min(...values) - 5000) / AXIS_STEP) * AXIS_STEP
  const upper = Math.ceil((Math.max(...values) + 5000) / AXIS_STEP) * AXIS_STEP

  return (
    <Panel
      title="Portfolio Performance"
      subtitle="Portfolio value over the last six months"
      tag="Illustrative data"
    >
      <div
        className="performance-chart"
        role="img"
        aria-label="Line chart of portfolio value from July to December"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={history} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e4e9e3" strokeDasharray="3 3" />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tick={TICK_STYLE} tickMargin={10} />
            <YAxis
              domain={[lower, upper]}
              tickCount={5}
              tickFormatter={formatLakhs}
              tickLine={false}
              axisLine={false}
              tick={TICK_STYLE}
              width={52}
            />
            <Tooltip content={<PerformanceTooltip />} cursor={{ stroke: '#dcebe3', strokeWidth: 2 }} />
            <Line
              type="monotone"
              dataKey="value"
              stroke="#187a58"
              strokeWidth={2.5}
              dot={{ r: 3.5, fill: '#ffffff', stroke: '#187a58', strokeWidth: 2 }}
              activeDot={{ r: 5, fill: '#187a58', stroke: '#ffffff', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

export default PortfolioPerformanceChart
