'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { downloadCsv, toCsv } from '@/lib/dashboard/csv';
import {
  FORM_STEP_LABELS,
  formStepColumns,
  funnelBySource,
  type FunnelRow,
} from '@/lib/dashboard/form-steps';
import { FORM_STEPS } from '@/lib/giving/form-steps';
import { useDashboardQuery } from '../dashboard-api-provider';
import { EmptyState, Field, Input, LoadingRows, Panel, td, th } from '../ui';
import { FormSpeed } from './form-speed';

const day = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return day(d);
};
const percent = (part: number, whole: number) =>
  whole ? `${Math.round((part / whole) * 100)}%` : '–';

/**
 * The donation form's step counter: how many people completed each step (amount → details →
 * payment shown → paid) by utm_source, for a date range (UTC days, last 7 days by default), and
 * the CSV export the marketing team asked for weekly. Live payments only unless test ones are
 * included.
 */
export function FormStepsView() {
  const today = day(new Date());
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [withTest, setWithTest] = useState(false);
  const { data, loading, error } = useDashboardQuery(
    (a) => a.formSteps.list(`${from}T00:00:00Z`, `${addDays(to, 1)}T00:00:00Z`),
    [from, to],
  );
  const rows = (data ?? []).filter((r) => withTest || r.livemode);
  const funnel = funnelBySource(rows);

  return (
    <div className="space-y-6">
      <Panel>
        <div className="flex flex-wrap items-end gap-4 p-5">
          <Field label="From">
            <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To">
            <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 pb-3 text-sm text-neutral-600">
            <input
              type="checkbox"
              checked={withTest}
              onChange={(e) => setWithTest(e.target.checked)}
              className="size-4 accent-primary-500"
            />
            Include test payments
          </label>
          <Button
            size="sm"
            className="ml-auto"
            disabled={!rows.length}
            onClick={() =>
              downloadCsv(`donation-form-steps_${from}_${to}.csv`, toCsv(rows, formStepColumns))
            }
          >
            Download CSV ({rows.length} rows)
          </Button>
        </div>
      </Panel>

      <Panel title="Steps completed by utm_source">
        {error && <p className="p-5 text-sm text-error-700">{error.message}</p>}
        {loading && !data ? (
          <LoadingRows />
        ) : rows.length === 0 ? (
          <EmptyState>No donation form steps in these dates.</EmptyState>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left">
              <thead>
                <tr>
                  <th className={th}>utm_source</th>
                  {FORM_STEPS.map((s) => (
                    <th key={s} className={`${th} text-right`}>
                      {FORM_STEP_LABELS[s]}
                    </th>
                  ))}
                  <th className={`${th} text-right`}>Amount → paid</th>
                </tr>
              </thead>
              <tbody>
                {funnel.map((r) => (
                  <FunnelLine key={r.source} row={r} total={r.source === 'All'} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <FormSpeed
        from={`${from}T00:00:00Z`}
        to={`${addDays(to, 1)}T00:00:00Z`}
        withTest={withTest}
      />
      <p className="text-sm text-neutral-500">
        Dates and hours are UTC. Each row of the CSV is one step completed: no names, emails, IP
        addresses or cookies. &ldquo;session&rdquo; is a random number for one visit to the form, so
        a visit&apos;s steps can be followed.
      </p>
    </div>
  );
}

function FunnelLine({ row, total }: { row: FunnelRow; total: boolean }) {
  const cell = `${td} text-right font-ui tabular-nums ${total ? 'font-semibold text-primary-900' : ''}`;
  return (
    <tr className={total ? 'bg-primary-50' : undefined}>
      <td className={`${td} ${total ? 'font-semibold text-primary-900' : ''}`}>{row.source}</td>
      {FORM_STEPS.map((s) => (
        <td key={s} className={cell}>
          {row.counts[s]}
        </td>
      ))}
      <td className={cell}>{percent(row.counts.paid, row.counts.amount_completed)}</td>
    </tr>
  );
}
