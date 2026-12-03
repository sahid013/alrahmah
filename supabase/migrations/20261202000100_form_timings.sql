-- Donation form speed (marketing team, December 2026): how long real donors wait, measured in
-- their own browser. One row per measurement: the page loading (`page_load`) or the payment step
-- appearing after Next on the details step (`payment_ready`). No names, emails, IP addresses,
-- cookies or ids: only the hour, the cause, phone / tablet / computer, the browser's network
-- estimate (e.g. 4g) and the times in milliseconds.
--
-- Written only by the server with the secret key (`POST /api/giving/timing`); staff read it in the
-- dashboard (Form steps → Speed) and export it as CSV.
create table public.form_timings (
  id bigint generated always as identity primary key,
  -- Truncated to the hour.
  hour timestamptz not null,
  metric text not null check (metric in ('page_load', 'payment_ready')),
  -- How a payment_ready measurement ended; page_load is always 'shown'.
  outcome text not null check (outcome in ('shown', 'error', 'back', 'left')),
  cause text not null check (char_length(cause) <= 100),
  device text not null check (device in ('phone', 'tablet', 'computer')),
  network text check (char_length(network) <= 12),
  -- page_load: until the form can be used; payment_ready: Next until the payment form shows.
  ms integer not null check (ms between 0 and 300000),
  -- page_load: ttfb, fcp, lcp, load; payment_ready: check, session, form (milliseconds).
  parts jsonb not null default '{}'::jsonb check (jsonb_typeof(parts) = 'object'),
  livemode boolean not null default true
);

create index form_timings_hour_idx on public.form_timings (hour);

alter table public.form_timings enable row level security;

create policy "Staff read form timings" on public.form_timings
  for select to authenticated using ((select private.is_staff()));
