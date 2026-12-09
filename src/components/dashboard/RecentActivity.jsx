import Panel from './Panel'
import { CATEGORY_COLORS, FALLBACK_CATEGORY_COLOR } from './categoryColors'
import { formatCurrency } from '../../utils/formatters'
import './RecentActivity.css'

// A list of sample activity entries. Props: activities: [{ id, description, category, date, amount }]
function RecentActivity({ activities }) {
  return (
    <Panel
      title="Recent Investment Activity"
      subtitle="Latest updates across your portfolio"
      tag="Sample activity"
    >
      <ul className="activity-list">
        {activities.map((activity) => (
          <li className="activity-item" key={activity.id}>
            <div className="activity-main">
              <p className="activity-description">{activity.description}</p>
              <p className="activity-meta">
                <span
                  className="activity-dot"
                  style={{ backgroundColor: CATEGORY_COLORS[activity.category] ?? FALLBACK_CATEGORY_COLOR }}
                  aria-hidden="true"
                />
                {activity.category}
                <span aria-hidden="true">·</span>
                {activity.date}
              </p>
            </div>
            <p className="activity-amount">
              {activity.amount === null ? (
                <span className="activity-no-amount" aria-label="No amount">—</span>
              ) : (
                formatCurrency(activity.amount)
              )}
            </p>
          </li>
        ))}
      </ul>
      <p className="activity-note">
        Sample entries for demonstration only. These are not actual transactions.
      </p>
    </Panel>
  )
}

export default RecentActivity
