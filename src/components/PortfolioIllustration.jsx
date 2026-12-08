// Lightweight inline SVG. All figures are sample data for visual purposes only.

const CHART_WIDTH = 272
const CHART_HEIGHT = 100
const GRID_LINES = [0, 33, 66, 100]
const GROWTH_SERIES = [78, 66, 70, 44, 48, 18] // y positions (lower = higher value)
const GROWTH_LABELS = ['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov']

const ALLOCATION = [
  { label: 'Equity', value: 52, color: '#dcebe3' },
  { label: 'Debt', value: 28, color: '#3fa37e' },
  { label: 'Gold', value: 12, color: '#e8b86d' },
  { label: 'Cash', value: 8, color: '#4d83a5' },
]

const DONUT_RADIUS = 34
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS
const SEGMENT_GAP = 2

const points = GROWTH_SERIES.map((y, i) => [
  (CHART_WIDTH / (GROWTH_SERIES.length - 1)) * i,
  y,
])
const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ')
const areaPath = `${linePath} L${CHART_WIDTH} ${CHART_HEIGHT} L0 ${CHART_HEIGHT} Z`
const [lastX, lastY] = points[points.length - 1]

const CARD_FILL = '#164538'
const CARD_STROKE = 'rgba(220, 235, 227, 0.14)'
const LABEL_COLOR = '#a9c4b8'

function PortfolioIllustration() {
  let offset = 0
  const segments = ALLOCATION.map((item) => {
    const length = (item.value / 100) * DONUT_CIRCUMFERENCE
    const segment = { ...item, length, offset }
    offset += length
    return segment
  })

  return (
    <svg
      className="illustration"
      viewBox="0 0 520 322"
      preserveAspectRatio="xMinYMid meet"
      role="img"
      aria-label="Sample portfolio growth chart, asset allocation and goal progress"
    >
      {/* Growth card */}
      <rect width="320" height="230" rx="14" fill={CARD_FILL} stroke={CARD_STROKE} />
      <text x="24" y="34" fontSize="12" fill={LABEL_COLOR}>Portfolio value</text>
      <text x="24" y="64" fontSize="24" fontWeight="600" fill="#ffffff">₹48,62,350</text>
      <rect x="232" y="44" width="64" height="24" rx="8" fill="rgba(232,184,109,0.14)" />
      <text x="264" y="60" fontSize="12" fontWeight="600" fill="#e8b86d" textAnchor="middle">+12.4%</text>

      <g transform="translate(24 86)">
        {GRID_LINES.map((y) => (
          <line key={y} x1="0" x2={CHART_WIDTH} y1={y} y2={y} stroke="rgba(220,235,227,0.1)" />
        ))}
        <path d={areaPath} fill="rgba(220,235,227,0.1)" />
        <path d={linePath} fill="none" stroke="#dcebe3" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={lastX} cy={lastY} r="7" fill="rgba(232,184,109,0.22)" />
        <circle cx={lastX} cy={lastY} r="3.5" fill="#e8b86d" />
        {GROWTH_LABELS.map((label, i) => (
          <text
            key={label}
            x={(CHART_WIDTH / (GROWTH_LABELS.length - 1)) * i}
            y="120"
            fontSize="11"
            fill={LABEL_COLOR}
            textAnchor={i === 0 ? 'start' : i === GROWTH_LABELS.length - 1 ? 'end' : 'middle'}
          >
            {label}
          </text>
        ))}
      </g>

      {/* Allocation card */}
      <rect x="348" width="172" height="230" rx="14" fill={CARD_FILL} stroke={CARD_STROKE} />
      <text x="368" y="34" fontSize="12" fill={LABEL_COLOR}>Allocation</text>
      <g transform="translate(434 90) rotate(-90)">
        <circle r={DONUT_RADIUS} fill="none" stroke="rgba(220,235,227,0.08)" strokeWidth="14" />
        {segments.map((s) => (
          <circle
            key={s.label}
            r={DONUT_RADIUS}
            fill="none"
            stroke={s.color}
            strokeWidth="14"
            strokeDasharray={`${s.length - SEGMENT_GAP} ${DONUT_CIRCUMFERENCE - s.length + SEGMENT_GAP}`}
            strokeDashoffset={-s.offset}
          />
        ))}
      </g>
      {segments.map((s, i) => {
        const y = 152 + i * 20
        return (
          <g key={s.label}>
            <circle cx="372" cy={y - 4} r="4" fill={s.color} />
            <text x="384" y={y} fontSize="12" fill="#dcebe3">{s.label}</text>
            <text x="504" y={y} fontSize="12" fontWeight="600" fill="#ffffff" textAnchor="end">{s.value}%</text>
          </g>
        )
      })}

      {/* Goal card with coin stack */}
      <rect y="250" width="520" height="72" rx="14" fill={CARD_FILL} stroke={CARD_STROKE} />
      <g>
        {[0, 1, 2].map((i) => (
          <ellipse key={i} cx="52" cy={300 - i * 7} rx="18" ry="6" fill="#e8b86d" stroke="#b98a45" />
        ))}
      </g>
      <text x="92" y="278" fontSize="12" fill={LABEL_COLOR}>Retirement goal</text>
      <text x="496" y="278" fontSize="12" fontWeight="600" fill="#ffffff" textAnchor="end">68%</text>
      <rect x="92" y="292" width="404" height="6" rx="3" fill="rgba(220,235,227,0.12)" />
      <rect x="92" y="292" width="275" height="6" rx="3" fill="#3fa37e" />
    </svg>
  )
}

export default PortfolioIllustration
