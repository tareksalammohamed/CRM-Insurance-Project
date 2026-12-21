# Database and migration reconciliation

This note records the production-schema alignment performed on 2026-12-21.

## Source of truth

- `src/lib/database.types.ts` is generated from the live Supabase `public` schema.
- Domain interfaces in `src/lib/supabase.ts` and branch interfaces in `src/features/branches/types.ts` are aligned with the columns used by the application.
- Applied migration filenames are aligned to the version IDs recorded by Supabase wherever the corresponding SQL file exists in the repository.

## Assignment integrity

The live database now enforces:

- `user_branch_roles.assignment_group_id` is required and defaults to `gen_random_uuid()` for new assignments.
- A direct manager and `manager_assignment_group_id` must either both be null or both be present.
- `valid_to_month` must be later than `valid_from_month`.
- Foreign-key indexes cover `closing_period_extensions.created_by` and `updated_by`.
- `get_my_profile()` is executable only by authenticated users and service role, not anonymous clients.

The assignment migration chain is recorded locally with the exact applied Supabase versions:
`20261221104541`, `20261221110203`, `20261221110316`, `20261221132252`, `20261221132310`, `20261221135749`, `20261221140530`, `20261221141028`, and `20261221141049`, and `20261221141818`.

## Data integrity checks

The live database was checked for assignment identity gaps, manager/group mismatches, invalid assignment date ranges, overlapping versions, duplicate active primary assignments, primary target/profile mismatches, customer/policy owner or parent orphans, installment/payment orphans, and inconsistent closing allocation pairs. All returned zero rows.

No customer, policy, installment, payment, or document ownership was rewritten. No monthly closing calculation or close/reopen function was changed. The closing-related database change adds only foreign-key indexes.

## Migration-history limitation

The Supabase migration ledger contains 218 applied versions, while the repository currently contains 162 corresponding SQL files. All 162 tracked files are now version-aligned with the live ledger. There are still 56 historical ledger entries for which the original SQL source is not present in the repository.

Those 56 migrations were not replaced with fabricated no-op files. Their exact SQL must be recovered or a verified full schema baseline must be produced before treating a fresh database reset as reproducible. The live production schema itself was inspected and validated; this remaining limitation concerns historical source reconstruction, not the integrity checks on the current database.

- Automatic overdue-policy cancellation keeps the same three-month rule but is scheduled daily at 00:00 UTC (02:00 Cairo in winter / 03:00 in summer); the collection page no longer triggers the global update. This is separate from monthly closing.

## Security notes

- `get_my_profile()` is no longer exposed to anonymous clients.
- `get_email_by_phone()` remains callable by anonymous clients for the phone-login flow and is still reported by Supabase's security advisor; review its rate limiting and enumeration protections.
- Supabase Auth leaked-password protection remains disabled at the project setting level and should be enabled in Auth settings.
- Authenticated SECURITY DEFINER RPC warnings remain; they are not blanket-revoked because the application depends on the explicit RPC allowlist and per-function authorization checks.
