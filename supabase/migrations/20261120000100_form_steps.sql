-- Donation form step counter (marketing team, November 2026): one row each time someone completes
-- a step of the donation form, to see where people drop off, split by ad source. No names,
-- emails, IP addresses, cookies or donor ids: only the hour, the step, the cause, the UTM source
-- and content, one-off / weekly / monthly, Gift Aid, and a random number that lives only while
-- the form is open (`journey`), so a visit's steps can be followed.
--
-- Written only by the server with the secret key (`POST /api/giving/step` for the first three
-- steps, the Stripe webhook for `paid`); staff read it in the dashboard (Form steps) and export
-- it as CSV.
create table public.form_steps (
  id bigint generated always as identity primary key,
  -- Truncated to the hour.
  hour timestamptz not null,
  step text not null check (step in ('amount_completed', 'details_completed', 'payment_shown', 'paid')),
  cause text not null check (char_length(cause) <= 100),
  utm_source text check (char_length(utm_source) <= 100),
  utm_content text check (char_length(utm_content) <= 100),
  frequency text check (frequency in ('one-off', 'weekly', 'monthly', 'daily')),
  -- Unknown at the amount step.
  gift_aid boolean,
  journey text check (char_length(journey) <= 64),
  -- `paid` rows: the Checkout Session or invoice, so a Stripe retry isn't counted twice.
  ref text unique,
  livemode boolean not null default true
);

create index form_steps_hour_idx on public.form_steps (hour);

alter table public.form_steps enable row level security;

create policy "Staff read form steps" on public.form_steps
  for select to authenticated using ((select private.is_staff()));
