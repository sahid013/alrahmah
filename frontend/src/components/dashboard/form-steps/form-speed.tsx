'use client';

import { Button } from '@/components/ui/button';
import { downloadCsv, toCsv } from '@/lib/dashboard/csv';
import {
  formTimingColumns,
  seconds,
  SPEED_PARTS,
  summariseSpeed,
  type SpeedSummary,
} from '@/lib/dashboard/form-timings';
import type { TimingMetric, TimingPart } from '@/lib/giving/form-timing';
import { useDashboardQuery } from '../dashboard-api-provider';
import { EmptyState, LoadingRows, Panel, td, th } from '../ui';

const METRIC_LABELS: Record<TimingMetric, string> = {
  page_load: 'Donation page loading',
  payment_ready: 'Payment step appearing after Next',
};
const PART_LABELS: Record<TimingPart, string> = {
  ttfb: 'Server answered',
  fcp: 'First thing on screen',
  lcp: 'Main content drawn',
  load: 'Fully loaded',
  check: 'Security check',
  session: 'Our server + Stripe',
  form: 'Stripe draws the form',
};
const DEVICE_LABELS = { phone: 'Phones', tablet: 'Tablets', computer: 'Computers' } as const;

/**
 * Speed of the donation form as real donors saw it (`form_timings`): for each device, the typical
 * wait (half of donors waited this long or less) and the slow end (3 in 4 did), with the parts of
 * the wait, plus a CSV of every measurement. Same dates and test filter as the step counter.
 */
export function FormSpeed({ from, to, withTest }: { from: string; to: string; withTest: boolean }) {
  const { data, loading, error } = useDashboardQuery(
    (a) => a.formTimings.list(from, to),
    [from, to],
  );
  const rows = (data ?? []).filter((r) => withTest || r.livemode);
  const summary = summariseSpeed(rows);

  return (
    <Panel
      title="Speed (measured on donors' own devices)"
      actions={
        <Button
          size="sm"
          variant="outline"
          disabled={!rows.length}
          onClick={() =>
            downloadCsv(
              // `to` is the start of the day after the range.
              `donation-form-speed_${from.slice(0, 10)}_${new Date(Date.parse(to) - 86_400_000).toISOString().slice(0, 10)}.csv`,
              toCsv(rows, formTimingColumns),
            )
          }
        >
          Download CSV ({rows.length} rows)
        </Button>
      }
    >
      {error && <p className="p-5 text-sm text-error-700">{error.message}</p>}
      {loading && !data ? (
        <LoadingRows />
      ) : summary.length === 0 ? (
        <EmptyState>No speed measurements in these dates yet.</EmptyState>
      ) : (
        <div className="divide-y divide-neutral-200">
          {(['page_load', 'payment_ready'] as const).map((metric) => {
            const lines = summary.filter((s) => s.metric === metric);
            return lines.length ? <SpeedTable key={metric} metric={metric} lines={lines} /> : null;
          })}
        </div>
      )}
      <p className="border-t border-neutral-200 p-5 text-sm text-neutral-500">
        &ldquo;Typical&rdquo;: half of donors waited this long or less. &ldquo;Slow end&rdquo;: 3 in
        4 did, so 1 in 4 waited longer. The parts are typical times; for the page they count from
        the start of the visit, for the payment step each part follows the one before. Network is
        only known on Android phones and Chrome, so it isn&apos;t shown here (it&apos;s in the CSV).
        No names, emails, IP addresses or cookies are recorded.
      </p>
    </Panel>
  );
}

function SpeedTable({ metric, lines }: { metric: TimingMetric; lines: SpeedSummary[] }) {
  const parts = SPEED_PARTS[metric];
  const num = `${td} text-right font-ui tabular-nums`;
  return (
    <div className="relative overflow-x-auto p-5">
      <h3 className="mb-3 font-label text-sm tracking-wide text-primary-900 uppercase">
        {METRIC_LABELS[metric]}
      </h3>
      <table className="w-full min-w-[44rem] text-left">
        <thead>
          <tr>
            <th className={th}>Device</th>
            <th className={`${th} text-right`}>Measured</th>
            <th className={`${th} text-right`}>Typical</th>
            <th className={`${th} text-right`}>Slow end</th>
            {parts.map((p) => (
              <th key={p} className={`${th} text-right`}>
                {PART_LABELS[p]}
              </th>
            ))}
            {metric === 'payment_ready' && (
              <th className={`${th} text-right`}>Didn&apos;t appear</th>
            )}
          </tr>
        </thead>
        <tbody>
          {lines.map((s) => (
            <tr key={s.device}>
              <td className={td}>{DEVICE_LABELS[s.device]}</td>
              <td className={num}>{s.count}</td>
              <td className={`${num} font-semibold text-primary-900`}>{seconds(s.median)}</td>
              <td className={num}>{seconds(s.p75)}</td>
              {parts.map((p) => (
                <td key={p} className={num}>
                  {seconds(s.parts[p])}
                </td>
              ))}
              {metric === 'payment_ready' && <td className={num}>{notShownText(s)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function notShownText(s: SpeedSummary) {
  const { error = 0, back = 0, left = 0 } = s.notShown;
  if (!error && !back && !left) return '0';
  return [error && `${error} error`, back && `${back} went back`, left && `${left} left the page`]
    .filter(Boolean)
    .join(', ');
}
