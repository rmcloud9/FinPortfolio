import { Pencil, Trash2 } from 'lucide-react'
import { CATEGORY_COLORS, FALLBACK_CATEGORY_COLOR } from '../dashboard/categoryColors'
import { calculateReturn } from '../../utils/portfolioCalculations'
import { formatCurrency, formatSignedCurrency, formatPercent, formatDate } from '../../utils/formatters'
import './InvestmentTable.css'

// The list of investments. On narrow screens each row turns into a small card (see the CSS).
//   investments: [{ id, assetName, assetType, investedAmount, currentValue, investmentDate, quantity?, notes? }]
//   onEdit(investment) and onDelete(investment) are called by the row buttons
function InvestmentTable({ investments, onEdit, onDelete }) {
  return (
    <div className="investment-table-wrap">
      <table className="investment-table">
        <caption className="sr-only">Your investments</caption>
        <thead>
          <tr>
            <th scope="col">Investment</th>
            <th scope="col" className="is-number">Invested</th>
            <th scope="col" className="is-number">Current value</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {investments.map((investment) => {
            const { amount, percent } = calculateReturn(investment.investedAmount, investment.currentValue)
            const tone = amount > 0 ? 'positive' : amount < 0 ? 'negative' : 'neutral'

            return (
              <tr key={investment.id}>
                <td data-label="">
                  <p className="investment-name">{investment.assetName}</p>
                  <p className="investment-meta">
                    <span
                      className="investment-dot"
                      style={{ backgroundColor: CATEGORY_COLORS[investment.assetType] ?? FALLBACK_CATEGORY_COLOR }}
                      aria-hidden="true"
                    />
                    {investment.assetType}
                    <span aria-hidden="true">·</span>
                    {formatDate(investment.investmentDate)}
                    {investment.quantity != null && (
                      <>
                        <span aria-hidden="true">·</span>
                        Qty {investment.quantity}
                      </>
                    )}
                  </p>
                  {investment.notes && <p className="investment-notes">{investment.notes}</p>}
                </td>

                <td data-label="Invested" className="is-number">
                  {formatCurrency(investment.investedAmount)}
                </td>

                <td data-label="Current value" className="is-number">
                  <div>
                    <p className="investment-value">{formatCurrency(investment.currentValue)}</p>
                    <p className={`investment-return investment-return--${tone}`}>
                      {formatSignedCurrency(amount)} ({formatPercent(percent)})
                    </p>
                  </div>
                </td>

                <td data-label="" className="investment-actions-cell">
                  <div className="investment-actions">
                    <button
                      type="button"
                      className="icon-action"
                      onClick={() => onEdit(investment)}
                      aria-label={`Edit ${investment.assetName}`}
                      title="Edit"
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-action icon-action--danger"
                      onClick={() => onDelete(investment)}
                      aria-label={`Delete ${investment.assetName}`}
                      title="Delete"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default InvestmentTable
