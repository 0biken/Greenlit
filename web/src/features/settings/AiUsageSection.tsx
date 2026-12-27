import { useAiUsage } from '../../api/queries'
import { ErrorState, SkeletonRows } from '../../design/states'

export function AiUsageSection({ orgName }: { orgName: string }) {
  const usage = useAiUsage()

  if (usage.isPending) {
    return (
      <section aria-labelledby="ai-usage-h">
        <h2 id="ai-usage-h" className="overline dash-h">
          AI usage &amp; allowance
        </h2>
        <SkeletonRows rows={3} />
      </section>
    )
  }

  if (usage.isError) {
    return (
      <section aria-labelledby="ai-usage-h">
        <h2 id="ai-usage-h" className="overline dash-h">
          AI usage &amp; allowance
        </h2>
        <ErrorState message="Couldn't load AI usage." onRetry={() => usage.refetch()} />
      </section>
    )
  }

  const u = usage.data
  const pct = u.allowance > 0 ? Math.min(100, Math.round((u.used / u.allowance) * 100)) : 0
  const resets = new Date(u.resets_on).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <section aria-labelledby="ai-usage-h">
      <h2 id="ai-usage-h" className="overline dash-h">
        AI usage &amp; allowance
      </h2>
      <div className="settings-form">
        <p>
          <strong>{orgName}</strong> has used{' '}
          <span className="mono">
            {u.used.toLocaleString()} / {u.allowance.toLocaleString()}
          </span>{' '}
          AI credits this month ({pct}%). Allowance resets on <strong>{resets}</strong>.
        </p>
        <div
          className="settings-meter"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Monthly AI credit usage"
        >
          <div className="settings-meter-fill" style={{ width: `${pct}%` }} />
        </div>
        <dl className="settings-kv">
          <div>
            <dt className="overline">Credits remaining</dt>
            <dd className="mono">{u.left.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="overline">Credit size</dt>
            <dd className="mono">{u.tokens_per_credit.toLocaleString()} tokens / credit</dd>
          </div>
          <div>
            <dt className="overline">Rate limit</dt>
            <dd className="mono">60 AI jobs / hour</dd>
          </div>
        </dl>

        {u.by_feature.length ? (
          <div>
            <h3 className="overline dash-h">This month by feature</h3>
            <ul className="ledger settings-list">
              {u.by_feature.map((row) => (
                <li key={row.feature} className="ledger-row">
                  <span className="ledger-margin mono">{row.credits} cr</span>
                  <span className="ledger-body settings-member-row">
                    <span className="settings-member-name mono">{row.feature}</span>
                    <span className="faint small mono">
                      {row.calls} {row.calls === 1 ? 'call' : 'calls'} · {(row.tokens_in + row.tokens_out).toLocaleString()} tok
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="faint small">No AI calls recorded this month yet.</p>
        )}
      </div>
    </section>
  )
}
