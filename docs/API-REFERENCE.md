# Cogito API Reference

## Admin funnel, supply-demand, and support SLA analytics (3 November 2026)

`admin.getDashboardAnalytics` keeps its existing input and response fields and adds three read-only projections: `funnel` (one cohort of students created in the period, with booked, completed, and paid steps restricted to that cohort), `supplyDemand` (top 8 booked categories with approved/published tutor counts), and `operationalSla` (current open/due-soon/breached support-ticket snapshot with `asOf`). Percentages are computed in the dashboard and stay at or below 100%. Supply matching uses the booking topic's parent category name against tutor child-subject parents, case-insensitively; unmatched categories report zero tutors instead of a guessed mapping. No migration, table, provider call, or booking-escalation change is involved, and the reads are bounded SQL aggregates.

## Admin support inbox and admin roster (3 November 2026)

### `support.adminListTickets`

- **RPC path:** `/rpc/admin/support/tickets/list`
- **Input:** `{ status?, limit?, offset? }`; status is `open`, `in_progress`, `resolved` or `closed`.
- **Output:** `{ items, total, limit, offset }`. Items are ordered by SLA deadline, then creation time, and add `reporterName`, `reporterEmail` and `bookingNumber` to the stored ticket fields.
- **Description:** Admin inbox read. The booking queue SLA is separate; it derives from booking override metadata, not support tickets.

### `admin.listAdmins`, `admin.grantAdmin`, `admin.revokeAdmin`

- **RPC paths:** `/rpc/admin/admins/list`, `/rpc/admin/admins/grant`, `/rpc/admin/admins/revoke`.
- **Auth:** Super admin. The session must be an admin whose email is `cogitoacademy.id@gmail.com` or `itcogitoacademy01@gmail.com`.
- **Inputs:** list takes no input; grant takes `{ email }`; revoke takes `{ userId }`.
- **Outputs:** list returns `{ id, name, email, role, isSuperAdmin, createdAt }[]`; grant and revoke return the updated user row.
- **Rules:** Grant promotes an existing account only and returns `USER_NOT_FOUND` when no account uses that email. Revoke demotes an admin to student. Both write `user_role_changed` audit events and keep the last-admin guard. Super-admin accounts cannot be demoted (`SUPER_ADMIN_PROTECTED`). `admin.setRole` also rejects super-admin targets. No account creation, suspension or session revocation is added.

## Single-language class content (1 November 2026)

Academy class draft inputs and admin/public outputs have one content value per field: class `titleEn`, `descriptionEn`; session `titleEn`, `curriculumEn`. Removed `titleId`, `descriptionId`, and session `curriculumId` are no longer part of these contracts or database tables. Existing Zod unknown-key stripping applies to obsolete input properties. No locale-specific class read fallback is used.

## Compact class detail controls (1 November 2026)

Moving the minimum check to Administration and opening session changes in dialogs changes no RPC contracts. Schedule and tutor updates still submit their expected session version and required reason; cancellation retains its preview, quote version, request key and confirmation.

## Academy class action confirmation UI (1 November 2026)

Class/session cancellation still use their existing preview and confirm RPCs, quote versions and request keys. Reschedule, tutor replacement, meeting retry and minimum decision RPC contracts are unchanged; reasons are collected after the admin chooses an action.

## Shared detail data (1 November 2026)

`admin/getAcademyClass` remains admin-only with `{json: {id}}` input. Its sessions now include `tutorAbsence` (matching current tutor and assignment version, or null) and `tutorLateNoticeCount` on each absence history entry, using the same enrichment as `admin/listAcademyClasses`. The count covers the tutor's late notices across classes. Public `classes/get` remains a redacted catalog response; no admin fields or management procedures are exposed to students. Booking detail consolidation adds no RPC or input changes.

## Public class session status (1 November 2026)

Public `classes/list` and `classes/get` responses now include `endAt` and `state` on each session. The class detail page uses these fields to show an `Upcoming`, `In progress`, `Completed`, or `Cancelled` badge in the curriculum and schedule accordion. The badge sits at the end of the trigger row, directly before the expand indicator. No new procedure or input is added.

## Reason entry UI (1 November 2026)

Request/response contracts and reason requirements are unchanged. UI markers reflect existing validation: required reasons show a red asterisk; optional reasons show `(optional)`. In particular, `adminContent/create`, `update` and `remove` still require a reason for `resource` entries in the service even though their shared input schema permits omission for calendar entries. Invite-decline/withdrawal reasons remain optional. Moving inline input into a dialog/drawer does not submit an RPC; the existing action submits the saved reason in the normal `{json: input}` envelope.

## Integrated release branch validation (30 October 2026)

Merged remote `8daf883d` into the latest local V3 snapshot, retaining final Q04/Q15 decisions, plaintext reports, fee-event-only payouts and migrations 0079–0082. Remote pending half-plan checkout cancellation and strict Istanbul coverage collection are integrated. Local safe API units pass 3,203 tests / 7,881 assertions across 210 files (only verification-gate and role-scope-drift reset suites excluded); collector tests pass 18 / 189. Four typecheck tasks, lint baseline, web build and bounded server build pass. Initial server bundling exhausted memory; bounded retry passed. No database reset/migration or provider calls were performed. Hosted 100% coverage and release/UAT/OPS01 acceptance remain open; prior hosted evidence below is historical.

## Q15 business insights implementation — 30 October 2026

Dashboard analytics separates top-up receipts (IDR), delivered services (Marks/session counts), current future commitments (funded/unfunded Marks and seat-sessions), and earned tutor costs (IDR allocated paid/unpaid as of now). Marks are never converted into estimated booking IDR value or profit. The endpoint remains admin-only /rpc/admin/getDashboardAnalytics with the normal JSON envelope.

The response adds operationsSummary.delivered/upcoming/tutorFees/asOf and source-quality counts unavailablePrivateRates/unavailablePaymentDates. businessSummary exposes grossReceiptsIdr/netReceiptsIdr/refundedIdr. Cash receipts use providerSuccessAt and include subsequently REFUNDED successful purchases in gross; recorded refunds use their own event dates. Missing payment success dates are excluded from dated totals with an explicit dashboard notice, never guessed from updatedAt.

Delivery is counted from authoritative completion deductions for completed sessions; cancellation/no-show penalties are not counted as delivered service. Upcoming commitments are a current snapshot independent of selected-period filters. Tutor paid/unpaid measures the current payment allocation of fees earned during the selected period; paid is gross honorarium allocation, not bank net transfer or transfer cashflow during the period. Missing future private rates are excluded from amount totals with a visible notice.

The dashboard reuses existing Selia patterns and presents new operational facts in semantic sections. No migration, seed or provider call is required by analytics reads. Live acceptance fixtures must be scoped and cleaned up; no reset is required. Verification is recorded in the active readiness plan.

## Readiness acceptance follow-up — 30 October 2026

Real dev pricing activation passed with original pointer restoration and temporary fixture cleanup (`bun run verify:pricing-activation`; tmp/v3-only-dev/pricing-activation-live.json). The booking unit suite now uses explicit subjects, V3 revisions/snapshots and fee-event payout expectations: 319 tests passed; no compatibility runtime was restored. Friend-code query fixtures now include the current friends-list joins.

Class enrollment integration supports an explicit non-resetting dev acceptance mode: CLASS_ENROLLMENT_DEV_ACCEPTANCE=true, NODE_ENV=development, exact loopback:6767/cogito-app, reset flags absent, and zero existing Academy classes/enrollments. Normal mode still requires test loopback:6769/cogito-test. Never combine it with reset-oriented Academy suites. Private env copies must disable external payment/email delivery and be removed after the run. Scoped fixture cleanup preserves unrelated bookings. The suite uses controlled providers for race tests; real Google acceptance remains the separate verify:academy-meet harness with event cleanup.

45 PostgreSQL enrollment tests passed (362 assertions): full/half/single, installment/expiry, cancellation/refund/races, minimum/postponement, reports, class fee and payout preparation, plus a masterclass 5-Mark enrollment→report→single Rp250,000 earned fee journey. Cleanup left zero Academy fixtures and preserved four private bookings. Evidence: tmp/v3-only-dev/enrollment-acceptance.json and enrollment-acceptance.log. Payment checkout/webhooks, email delivery, recorded class payout transfer and browser acceptance remain separate gates.

REQ-CLASS-05 tutor absence/same-time replacement and Q04 ordinary session rescheduling are implemented. The Q04 deadline is min(notification +24 hours, new start); only the changed undelivered session is eligible for Marks return. See the admin reschedule and student changed-session quote/confirm RPCs below.

## Live Academy publish verification — 30 October 2026

Run `bun run verify:academy-meet` from the repository root for explicit live acceptance against authorized development `localhost:6767/cogito-app`. The script refuses other DB targets, reads Google OAuth credentials from apps/server/.env, creates temporary online masterclass/cohort drafts, publishes through the real Academy service and database with real Google Meet, and verifies custom fees, stale-version rejection, published-edit rejection and no duplicate meeting work. Google attendee notifications are disabled; payment/email providers are not exercised.

A finally block deletes Google events by stable session identity (including after partial creation), then deletes only the created class fixtures and their scoped notifications/audits; session/meeting rows cascade. Cleanup failure fails the command and retains fixture identities in tmp/v3-only-dev/academy-meet-live.json for follow-up. This explicit provider check is separate from fast mocked unit/synthetic suites. It does not reset or reseed the database.

Live result: masterclass Rp250,000 and cohort Rp500,000 both published with matching session snapshots and real Meet URLs; repeat processing created nothing; stale publish and edits after publication were rejected. Google events and all temporary DB fixtures were removed. Evidence: tmp/v3-only-dev/academy-meet-live.json. This verifies the service/database/provider journey, not browser UI or joining a call.

## Per-class tutor fee — 30 October 2026

Admin sets the agreed flat IDR tutor fee per class. New cohort/masterclass forms start at Rp400,000/Rp300,000; these are editable defaults, not publication limits. Draft save accepts a positive whole IDR amount up to Rp2,000,000,000 and copies it to each session. Publication validates that session fees match the class fee. Published pricing remains governed by existing draft/lifecycle restrictions; no global Economy setting or data migration is added.

## Admin pricing activation — 30 October 2026

Admin-only `POST /rpc/admin/activateV3EconomySettings` accepts `{json:{version,expectedActiveRevision,reason}}`. It activates only the latest saved revision, checks the previously observed active revision, validates saved pricing/catalog slugs, and writes the pointer plus audit in one transaction. Draft saving and activation share the revision advisory lock; catalog changes are locked too. Stale input returns a conflict. Existing quotes/bookings remain pinned. Economy UI requires an activation reason and distinguishes saved drafts from active pricing. No migration or automatic activation is needed; review and explicitly activate the saved pricing in admin settings.

## V3 frontend cleanup — 30 October 2026

Admin getV3EconomySettings now returns activeRevision (number or null) separately from the latest revision. Frontend top-up uses getTopUpCatalog, quote and purchase-from-quote choices only; it no longer calls the retired package purchase path. Saving a pricing revision remains draft-only; no admin activation endpoint exists yet.

## V3 report and settings cleanup — 30 October 2026

This completes the report-provenance, payout-source and old settings cleanup left by the pricing cutover. Admin `getEconomySettings` and `updateEconomySettings` are removed from router, handler, service and request schema. Use `getV3EconomySettings`, `previewV3EconomySettings` and `saveV3EconomySettings`; saving a draft still does not activate it.

Report text is canonical plaintext on writes and reads. Entity-decoding and legacy-version PDF detection are removed. History statuses are `submitted`/`corrected`, with `admin`/`tutor` actors only. A correction requires the existing report version's history event; missing provenance returns a conflict instead of synthesizing an unknown legacy actor. Admin history UI shows the recorded role/actor. PDF exports retain normal continuation pages for long content, without a legacy flag or label.

Payout allocations accept only `fee_event` and require a non-null `tutor_session_fee_id`. Migration 0079_v3_report_and_payout_contracts validates these rules without rewriting or deleting existing financial/report history. Invalid old rows cause migration failure and require explicit cleanup. Unused repository reads for old report-format detection, uncategorized tutor fallback and aggregate payout cutoff were removed.

Migration 0079 was applied to authorized dev `localhost:6767/cogito-app` without another reset. Preflight found zero invalid history/allocation rows. Real PostgreSQL tests rejected both legacy report values, both legacy payout source types and null fee IDs. A current admin correction and request replay preserved report identity, literal entity text, ledger and fee rows. An invalid-provenance fixture was rejected without new history/fees and then removed. Current report listing/PDF export passed. A new V3 quote-to-payment-to-booking-to-report-to-fee-to-payout service journey also passed after 0079, using stub payments/manual meetings and a local simulated transfer record only.

Evidence: `tmp/v3-only-dev/cleanup-verification.json` and `current-report.pdf`. Focused tests and server/E2E typechecks are recorded in the current handoff; full legacy-oriented suites and browser/provider acceptance were not run. Web typecheck remains blocked by the existing Accordion callback mismatch in academy-class-page.tsx. No test or production database was reset or migrated in this cleanup.

## V3-only pricing cutover — 30 October 2026

Current pricing behavior supersedes earlier activation-null compatibility notes:

- New booking requests require an explicit `subjectId` and an active V3 revision. Missing configuration blocks creation before wallet holds; tutor `prices`/`baseRatesIdr` and old economy settings are never fallback inputs.
- Discovery exposes competition-derived V3 prices only. With no active revision it exposes no prices, including for the seven canonical categories.
- Booking repricing reads the booking's pinned immutable V3 revision, independently of the current activation pointer. Old snapshot formats are rejected by pricing and on-demand fee creation.
- The old package-code purchase entry point always rejects; purchases use V3 quotes and an explicit package/custom/recommended choice. Webhook, quote and report replay protections remain.
- Tutor payout aggregation reads immutable session fee events and source allocations only. Booking-snapshot fallback and historical aggregate cutoffs no longer determine payable earnings.
- `/admin-economy` presents the rate card and price preview in one column; current prices are the primary column and a saved newer version appears beside them with a clear label. The obsolete Cogito take schedule panel has been removed. The old take-schedule APIs have since been removed by the report/settings cleanup below.
- The temporary runtime filter for migration-0027 catalog IDs is removed: migration 0078 handles obsolete rows and fresh migrations insert no catalog data. Seed supplies the seven current parents and 34 children.

Dev execution was explicitly authorized for `localhost:6767/cogito-app`, NODE_ENV=development. Its public/drizzle schemas were reset and migrations through 0078 applied. Before seed, catalog/package/old-economy row counts were all zero. Seed created canonical catalog, PRD packages and active revision 1; rerunning seed preserved existing records. No test/payout-test/production database was reset.

Verified with real dev PostgreSQL service calls: 140-Mark custom quote recommends 150 Marks/Rp975000; stub payment replay credits once; a newly created solo booking reaches tutor acceptance, report, one fee event, payout preview, one allocation and simulated transfer-record replay. A partial group reprices N3 to N2 (21 to 25 Marks each for the seeded Essay category) from revision 1 even while the active pointer is temporarily null; reconfirmation and tutor acceptance succeed. Fixture timestamps were advanced in SQL to exercise report completion. Payment/email/Meet providers used stub/manual behavior; the payout transfer was a local record labelled DEV-SIMULATION-NO-BANK-TRANSFER, with no bank operation.

Evidence: `tmp/v3-only-dev/verification.json`, `verify.ts`, and `verify-group.ts`. Focused V3/discovery/fee tests and selected booking tests passed; server typecheck passed. Web typecheck remains blocked by the unrelated Accordion callback type mismatch in academy-class-page.tsx. Full legacy-oriented test suites and browser/provider acceptance were not run. The later report/settings cleanup removes the legacy history/actor values, allocation source enum values and old settings APIs. Unused pricing utility methods remain separate from this cleanup.

## Competition types presentation (26 October 2026)

No catalog API contract or server authorization changes. The new directory/drawer UI still uses `admin.listCompetitionCatalog`, `getCompetitionCatalogEntry`, `createCompetitionParent`, `createCompetitionSpecialization`, `updateCompetitionCatalogEntry`, `moveCompetitionSpecialization`, impact preview, archive/restore and delete. Search sends the existing includeArchived/query input; status filtering is client-side. Updates/moves/lifecycle actions preserve expectedVersion and reason. No new endpoint or migration.

## Admin KOL campaign frontend (26 October 2026)

The existing `adminReferral.createKolCampaign` and `adminReferral.listKolCampaigns` are exposed on `/admin-referrals`. RPC paths are `/rpc/adminReferral/createKolCampaign` and `/rpc/adminReferral/listKolCampaigns`, with the existing `{ "json": input }` envelope. Optional partner metadata was added on 11 November 2026 (see the partner contract below). Creation uses name (1–100), code (4–32 alphanumeric, normalized uppercase), optional activation (server defaults now), expiry after activation, attribution window (1–365, default 90), flat IDR (0–100,000,000) and percentBps (0–10,000); at least one commission component must be positive for KOL campaigns, while internal campaigns may use zero. UI percentage accepts at most two decimal places and converts to integer bps; date/time inputs represent WIB (+07:00). Creation has no automatic retry because it has no idempotency key.

## Referral session cache correction (24 October 2026)

Live dev submits returned 200 and persisted pending=false, but Better Auth Redis
sessions retained pending=true even with disableCookieCache. GET get-session
now refreshes role/email verification/referral pending from DB using the same
helper as RPC context, preserving auth cookies and marking the response no-store.
No referral attribution or reward is reapplied; existing saved choices are retained.
Two focused response tests cover stale pending and anonymous sessions.

## Google referral error feedback (24 October 2026)

Failed Google referral saves show a Selia error toast and retain the inline
message/input. The existing synthetic browser workflow checks toast visibility.
RPC and attribution rules remain unchanged.

## Google referral keyboard submission (24 October 2026)

Referral code entry uses native form submission: Enter applies a nonblank code.
Blank or in-flight submission is ignored; no-code remains an explicit button.
The existing Google referral synthetic workflow covers Enter and blank input.
No RPC contract or referral business-rule change.

## Google referral callback handoff (24 October 2026)

No RPC contract change. `POST /rpc/referral/saveGoogleChoice` still receives
`{"json":{"code":"FRIEND ABC123"}}` (or code=null for explicit no-code), with
oRPC response envelope. Invalid choice retains pending; successful choice clears
it transactionally. Browser `/auth/callback?redirect=/faq` routes a pending new
Google student through `/referral-choice?redirect=/faq`, then resumes the validated
local destination. Guards use `/api/auth/get-session?disableCookieCache=true`.
Synthetic browser responses validate wiring only, not server transaction behavior.

## Real dev class-to-PDF checkpoint (24 October 2026)

On source `94df801b92b779643068c8f823e107d00c2b02b9`, a bounded live
HTTP/real PostgreSQL acceptance passed against explicitly validated loopback
`6767/cogito-app`, using dedicated `journey-1792843607328` fixtures. Verified
identities/password hashes and a published tutor profile were inserted directly;
actual Better Auth password login issued sessions for admin/tutor/two students.
Admin draft/publication, audited admin wallet correction (+100 Marks), student
masterclass enrollment (20-Mark hold), assigned-tutor report and identical replay,
student report visibility, and authenticated student/admin PDF download passed.
Persistence shows one 20-Mark deduction, funded/spent allocation 20/20, report
version 1, completed session, one Rp300,000 earned-fee event and final wallet
80 total/available, zero held. No payout or provider settlement was executed.
Student publication denied 403; student report submission denied 404; outsider
report list excludes this session; cross-student/tutor PDF denied 403 and anonymous
PDF denied 401. PDF private/no-store header, signature, all three feedback texts
and one-page visual rendering passed. No business response was mocked.

Controlled-time boundary: after future publication/enrollment, only the dedicated
session timestamps were moved to now minus two/one hours. This is not a wall-clock
session journey. No reset, seed command, migration, API restart, external send,
payment/Meet call or existing-user balance modification was performed. Browser
login initially hit 429, then succeeded after the limit window; preview snapshot
attempts timed out. API acceptance is not full click-through browser acceptance.

Class `87dcbb4c-255b-4626-aa2a-1684884c90b0`; session
`354e79d8-e245-42b5-994e-183bff3d6856`; enrollment
`6b5c6934-c01a-48f6-b87d-64b6f13556fb`. Retain fixture financial history for
inspection; do not delete ledger, allocation, report or earned-fee records. Any
future financial reversal must use an approved audited correction, never deletion.
Local evidence/PDF/render remain ignored under this checkout's
`tmp/dev-journey/`; private login/session files must never be committed or shared.
Production, real provider delivery, full browser journey and client UAT remain gates.

## KB/calendar local dev activation (24 October 2026)

Owner-authorized local dev cutover completed on localhost:6767/cogito-app.
Migration 0075 applied after a local custom-format pg_dump; existing 34 bookings
and 91 ledger entries were unchanged. Imported 3 KB resources and 63 calendar
events from the preserved published snapshot, with explicit core-category mapping
to active parent catalog IDs. One empty education-level placeholder was omitted
from a derived import manifest; original snapshot and normalization evidence remain
local. All 66 imported identities/hashes reconcile and qualify for unchanged replay;
all three local private PDFs match SHA-256. No source documents/PDFs are committed.

Local ignored env now uses KB_SOURCE=database, CC_SOURCE=database and
CONTENT_ADMIN_ENABLED=true. KB_PRIVATE_DIR points to a separate ignored local
directory outside public uploads. API restarted; health returns 200, anonymous
protected file access 401 and the corresponding public upload path 404.
This establishes local storage denial only, not production R2 privacy. Production
is untouched. Backup restore rehearsal, real client UAT and production cutover
remain outstanding. Rollback: disable authoring, set both sources to sanity and
restart API; retain additive tables and imported files for reconciliation.

## KB/calendar integration acceptance (24 October 2026)

Migration 0075 was applied only to guarded localhost:6769/cogito-test.
Existing booking/ledger counts remained unchanged. Three PostgreSQL cases
(8 assertions) passed: concurrent version conflict, atomic audit rollback and
category/imported-record deletion protection. No reset/seed or dev/prod migration,
content import, provider upload or activation was performed. Sanity remains the
default and authoring remains disabled. This supersedes earlier test-unrun notes.

The PDF upload RPC alone has a bounded 5 MiB base64-envelope budget, shared
by declared-length and streamed-body guards; other RPCs retain 1 MiB.
Private bucket denial, real import reconciliation, redirects, activation/rollback
and client UAT remain outstanding.

Integrated checks: 34 focused Bun tests / 95 assertions, 3 guarded PostgreSQL
cases / 8 assertions, 6 Python audit tests, all 4 serial typecheck tasks and
4 synthetic Edge cases passed. Browser initial cold navigation timed out at
30 seconds; explicit 60-second-budget rerun passed in 14.8 seconds. Browser
coverage is mocked UI/wire evidence, not real admin/provider acceptance.

## Account email presentation approval (24 October 2026)

Verification OTP, signup welcome and reset-password builder contracts retain
their existing required inputs with optional `headerUrl`. All use the shared
Cogito Academy banner/header/footer layout, without the orange header rule.
Subjects now use the full Cogito Academy name. Server sender callbacks provide
the absolute public header URL from CORS_ORIGIN. No endpoint, OTP expiry or
authentication behavior changed; no new email send was performed for this update.

## Admin referral usage (24 October 2026)

`POST /rpc/adminReferral/listUsage` is admin-only. Body:
`{"json":{"search":"","kind":"all","page":0,"limit":25}}`.
Search is trimmed/literal (max 120); kind is all/friend/kol/none; page is zero-based
0..100000 and limit 1..100 (default 25). Response uses the standard oRPC envelope
and contains items, page, limit, summary `{signups,codesUsed,welcomeMarks,friendMarks}`.
Summary covers all matching saved choices, not just this page. Marks totals use
linked ledgers. Items include student/referrer identity, code/campaign, chosen-at
WIB-rendered timestamp, settings/terms, welcome ledger, friend completion/decision/
semester/cap/ledger and KOL decision/payment/commission/refund/time evidence.
Commission is a decision amount, not cash paid; settlement remains in existing
KOL reconciliation procedures. No mutation, export or unused-code inventory.

## Login focus refresh (24 October 2026)

No API change: anonymous session reads still return null and background session
refresh remains enabled. The public login UI keeps its forms mounted while that
request is pending, preserving local drafts across tab/window focus changes.

## Student report PDF presentation (24 October 2026)

`POST /reports/student/pdf` retains its existing private access contract and 204
empty response. Its PDF now uses the supplied branded banner and compact inline
two-column metadata, with Session focus, Positive observations and Points of
improvement labels. Additional class/session metadata and continuation pages are
retained. Wrapped bullet lines align with the first text character and dense
lists paginate without inline compaction. No request, eligibility, response type
or summary contract changed.

## KB/calendar authoring (24 October 2026)

Admin-only procedure keys below use `/rpc/adminContent/<key>` and the standard
`{"json": input}` envelope. Authoring defaults disabled; disabled requests fail
before touching new tables/storage. The app editors live at `/knowledge-bank` and `/calendar`; `/admin-content` redirects admins to `/knowledge-bank`.

| Key          | Input                                                   | Result                                                                                                                    |
| ------------ | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `list`       | `kind: resource/event`                                  | Admin records including ID, source identity, version, active/order and editable values; no storage key/URL or source hash |
| `categories` | none                                                    | Catalog ID/name/parent/active for category choices                                                                        |
| `create`     | `entry: {kind, values}`, `reason` (3..600 chars)        | ID/version, immediately live                                                                                              |
| `update`     | create input + `id`, `expectedVersion` positive integer | ID/new version; stale/missing => CONFLICT, reload/review                                                                  |
| `remove`     | `kind`, `id`, `expectedVersion`, `reason`               | Deleted ID; imported identities require archive instead                                                                   |
| `uploadPdf`  | `fileName`, canonical `base64`                          | `fileId`, filename, byte count; PDF signature and 5 MiB maximum checked; no public URL/key                                |

Resource values: required title/category/fileId; nullable description; isActive;
nonnegative sortOrder. Event values: required title/startDate/endDate; nullable
description/location/scale/organizer/registrationDeadline/registrationLink/
socialMediaLink; categoryIds, educationLevels, isActive, sortOrder. Text is one
language-neutral value per field. ISO timestamps require timezone; end >= start;
links must be HTTP(S) without credentials. New categories must be active catalog
parents; existing archived categories may be retained on edits.

`content.listCompetitions` remains authenticated. `content.listStudentResources`
retains its wallet gate and metadata-only projection. DB mode returns the stable
`category` ID plus `categoryName` resolved from the parent competition, so the
student card and filter show a readable label. File route/IDs are unchanged:
`/content/knowledge-bank/:resourceId/file` independently authenticates, checks
role + 35-Mark/admin-grant eligibility, and returns private/no-store PDF bytes.
DB mode includes no Sanity URL, storage key or raw source fields in these DTOs.

## Earlier KB/calendar preparation boundary (superseded above)

The single-input KB/calendar decision introduces no new runtime endpoint yet.
Existing `content.listCompetitions` and `content.listStudentResources` procedure
keys and protected `/content/knowledge-bank/:resourceId/file` route remain.
Future KB/calendar authoring uses one language-neutral title/description/location
value, without locale input or required English. Migration tooling emits local
dry-run JSON only; it is not an import API or an authorization change.

## Short FRIEND codes (24 October 2026)

`POST /rpc/referral/getMine` retains its response shape. An existing code is returned
unchanged; first allocation returns `[A-Z]{3}[0-9]{3}`, including leading zeros.
A full identity prefix returns HTTP 409 with a contact-support message. Input
normalization remains trim + uppercase, accepting legacy 4–32 alphanumeric codes
for email signup, Google choice and KOL campaigns. No signup payload or invitation
contract changes; RPC request/response envelopes remain unchanged.

Adjustment idempotency compares the original expected obligation as well as amount/reason; a changed precondition with the same operation ID returns KOL_SETTLEMENT_CONFLICT. CSV financial integers remain numeric, while textual formula prefixes are neutralized.

## KOL external settlement source (23 October 2026)

All four procedures are admin-only, under `/rpc/adminReferral/`. Request bodies
use `{"json": input}` and results use the existing JSON envelope.

| Procedure             | Input                                                                                                                                                       | Output                                                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `getKolSettlement`    | `decisionId` UUID                                                                                                                                           | Decision, ordered immutable entries, calculated/adjustment/obligation/transferred/outstanding/overpayment IDR and status |
| `recordKolTransfer`   | `decisionId`, globally unique `operationId` UUID, positive whole `amountIdr` (max 1e9), `paidAt` ISO timestamp not in future, nonempty `reference` (max600) | Current settlement readback                                                                                              |
| `adjustKolCommission` | `decisionId`, `operationId`, nonzero signed whole `amountIdr` (absolute max1e9), `expectedObligationIdr`, required `reason` (3..600)                        | Current settlement readback                                                                                              |
| `exportKolMonthly`    | `month` YYYY-MM (2000..2099)                                                                                                                                | `filename`, UTF-8 BOM `csv`                                                                                              |

Same operation/payload/actor retries return current readback without another entry
or audit. Reusing a key with changed financial fields or another actor/decision
conflicts. Stale adjustment obligation conflicts; void/unresolved commission and
negative resulting obligation reject adjustment. `KOL_SETTLEMENT_CONFLICT` maps
to CONFLICT; `KOL_SETTLEMENT_INVALID` maps to BAD_REQUEST. No transfer edit/delete,
wallet mutation or saved-choice correction endpoint is added.

Export selects decisions with provider success (or unresolved decision creation),
actual transfer date or adjustment recording in the selected half-open WIB month.
A repeatable-read snapshot returns current lifetime totals, not historical closing
balances. `summary` rows contain one total per decision; `transfer`/`adjustment`
detail rows repeat those totals and show only the month's entries. Sum summary
rows only. Includes campaign/code/student/purchase/refund state, cash reference,
reason, actor and timestamps; dates are labeled UTC. Formula-like cells are
neutralized. More than 5000 selected decisions fails explicitly, never truncates.
Earlier transfer-deferred notes refer to the preceding decision-only checkpoint.

## Referral/KOL synthetic browser contract evidence

The DB-free browser suite submits `POST /rpc/referral/saveGoogleChoice` with
`{"json":{"code":"FRIEND-CODE"}}` or `{"json":{"code":null}}` and mocks
`/rpc/adminReferral/listKolCommissions` results in the `{"json":...,"meta":[]}`
envelope. It checks initial `{limit:50}` and exact next-cursor forwarding.
This is client wiring evidence, not endpoint authorization or persistence proof;
no endpoint behavior changes in this test-only slice.

## AUTH-02 and referral source contract (22 October 2026)

Deployment prerequisite: additive migration `0071_referral_registration_rewards`
is applied only to guarded loopback test 6769/cogito-test. Parent web/server
typechecks and focused financial PostgreSQL regressions pass; development and
production migration plus authenticated OAuth browser acceptance remain pending.

The existing admin completion-report endpoint also accepts an ended solo
student no-show when delivery is explicitly confirmed and an audit reason is
provided. It requires an existing student-specific no-show charge, reuses it
without another deduction, and keeps request-key replay/version correction
semantics. Ordinary tutor completion does not gain this terminal-state permission.

Email signup `POST /api/auth/sign-up/email` accepts the existing OTP fields plus
optional `referralCode`. A valid code saves the immutable friend/KOL choice and
welcome credit inside the account/proof transaction; an omitted/empty code saves
`kind: "none"` and gives no welcome credit. Invalid referral input rolls the
whole signup transaction back and leaves the proof available for a valid retry.

Runtime RPC paths below use procedure-key casing, not `.route({ path })`
metadata. RPC request bodies use the `{"json": input}` envelope.

- `POST /rpc/referral/saveGoogleChoice` — authenticated pending Google student;
  input `{ code: string | null }`. Saves the single choice, welcome credit, and
  clears the pending flag atomically. A saved choice is idempotent; accounts
  that are not pending cannot add attribution. No OTP is sent by this flow.
- `POST /rpc/referral/getMine` — verified student, no input. Returns
  `{ code, settings: { welcomeMarks, friendRewardMarks }, semester: { key,
startsAt, endsAt, earnedMarks, capMarks, remainingMarks } }`. Dates serialize
  as ISO timestamps; semester boundaries are Jan–Jun and Jul–Dec in WIB.
- `POST /rpc/adminReferral/getSettings` — admin, no input; returns the active
  versioned welcome/reward/cap settings.
- `POST /rpc/adminReferral/updateSettings` — admin; input
  `{ expectedVersion, welcomeMarks, friendRewardMarks, semesterCapMarks,
reason }`; creates an audited settings revision.
- `POST /rpc/adminReferral/createKolCampaign` — admin; input
  `{ name, code, welcomeMarks, activationAt?, expiresAt, attributionWindowDays,
flatAmountIdr, percentBps, campaignType?, partnerName?, bankName?, bankAccountNumber?, bankAccountHolderName?, notes? }`. Expiry must follow activation, codes are
  globally unique. `welcomeMarks` is a required integer from 0 to 100,000 credited to the code user at signup. KOL campaigns require a positive commission component; internal campaigns may have zero commission.
- `POST /rpc/adminReferral/listKolCampaigns` — admin, no input; returns
  campaign dates, code, attribution window, saved terms, `pausedAt` and
  `retiredAt`.
- `POST /rpc/adminReferral/setKolCampaignPaused` — admin; input
  `{ id, paused, reason }`. Pausing stores `pausedAt` and stops new sign-ups
  only; existing referral choices keep their attribution window. Resuming
  clears `pausedAt`. The action is audited and idempotent.
- `POST /rpc/adminReferral/extendKolCampaign` — admin; input
  `{ id, expiresAt, reason }`. Extends only the campaign expiry. The new expiry
  must be later than the current expiry and in the future. Commission,
  attribution, code, welcome Marks and existing referral-choice snapshots are
  unchanged. The action is audited and rejects retired campaigns.
- `POST /rpc/adminReferral/retireKolCampaign` — admin; input `{ id, reason }`.
  Sets `retiredAt`, stops new sign-ups and preserves choices, attribution and
  commission history. Idempotent; retired campaigns cannot be extended or
  paused/resumed. The code remains reserved by the global unique constraint.

`POST /rpc/adminReferral/listKolCommissions` — admin; input
`{ limit?: 1..100 (default 50), cursor?: string }`; returns
`{ items, nextCursor }`. Pages use stable `createdAt DESC, id DESC` keyset
ordering, so rows with unresolved provider times remain reachable. Each item
includes campaign/code, referred student, current persisted payment status and
decision status snapshot, provider success time/state, partial-refund
reconciliation state/amount, base IDR purchase amount, saved terms, and
calculated commission. An unresolved row has no provider time and zero
commission. A partial refund retains the historical calculation and sets
`refundReconciliationState: "partial_refund"`; it requires manual
reconciliation and is not treated as a final valid amount. Invalid cursors are
rejected with `REFERRAL_INVALID_CURSOR`. Dates serialize as ISO timestamps.
This is a read-only decision list, not a transfer report.

The KOL first-purchase decision source slice uses the earliest verified provider
success time. Midtrans success webhooks are rechecked with the authenticated
status API because its webhook signature does not cover the time fields. A late
earlier callback updates the current decision and appends an immutable
before/after audit event; exact replay is idempotent and stable payment ID
breaks equal-time ties. Midtrans confirms card `capture` as successful, but its
status API documents `transaction_time` as transaction initiation and exposes no
`capture_time`. The payment still credits Marks, but its KOL decision is held at
zero as unresolved. Non-card settlement uses authenticated `settlement_time`.
A full refund keeps its purchase reserved as the first event and voids
commission to zero, even when it arrives before the local paid callback; no
Marks are credited in that case. A refund without exact original success time
is likewise unresolved; later purchases remain held until an authenticated exact
time resolves it with audit. Confirmed Midtrans status must include an IDR gross
amount/currency and is checked against the saved purchase amount using the
existing channel-fee tolerance. This slice has no manual time-entry control.
User decision recorded 23 October 2026. Migration 0072 is applied only to
loopback 6769/cogito-test; PostgreSQL acceptance passes 15 / 180. Transfer records,
partial-refund proration/accounting, overpayment handling, CSV, settled-transfer
corrections, and reversal adjustments remain deferred. Midtrans `refund` and
`partial_refund` both normalize to provider status `REFUNDED`; partial-refund
facts are stored separately from local payment status. If authenticated
`partial_refund` is the first success evidence, local status advances to
`SETTLED` and saved package Marks are credited exactly once. The cumulative
provider refund amount is kept on one reconciliation row per transaction and
only moves upward; the partial cash refund does not prorate or reverse Marks.
The KOL decision remains flagged for manual reconciliation. Provider refund
identity, cumulative amount, and success time used for webhook dedupe come from
the authenticated status API, not unsigned webhook-only fields. A later full
refund can still run the existing one-time wallet reversal.

## Report PDF metadata follow-up (22 October 2026)

The private report summary/download contract is unchanged. Academy `Topic` in
the PDF uses the scheduled session title and `Session` its sequence number;
curriculum text is not exported as metadata. Eligibility has parent PostgreSQL
coverage (1 test / 16 assertions); HTTP authorization/header checks remain
covered separately. Placeholder branding remains provisional.

The admin report selector passes `role: "student"` to `admin.searchUsers`,
which applies the optional role filter before the result limit. Callers that omit
`role` retain the general admin search behavior.

## Classes presentation (22 October 2026)

The UI reuses `classes/list`, `classes/get`, `classes/getMyEnrollments`,
`classes/listSessionReports` and existing admin class procedures. Catalog search
and class-type filtering run on the loaded catalog; no new endpoint or request
shape is added. Studio tabs and Manage class only group existing controls.
Student-only catalog/detail access and current private-report authorization remain.

## On-demand report acceptance (22 October 2026)

PR #305 admin report submission/correction is verified with 11 guarded DB tests
(106 assertions), 31 feedback/service tests (112 assertions), and one real-RPC
Chromium journey (52.3s). The browser verifies assigned-tutor authorship, versioned
history, consumption of only the owned booking hold, and no repeat settlement
on correction. Migration 0070 is applied to local test/dev; production is separate.
The endpoint and service contracts below are unchanged by these fixture repairs.

## Private student report export (22 October 2026)

These are authenticated Elysia HTTP routes, not oRPC procedures. Both accept a
direct JSON body (`{ "studentId"?: string }`), not the oRPC `json` envelope. A
student may omit `studentId` and exports only their own reports; a supplied ID
must match the signed-in student. Admins must select a student ID. Tutors and
other roles are denied. Student IDs stay in the POST body, not the URL; summary
returns count/date metadata only, never the student name or report text. Both
routes are limited to 10 requests per minute and return
`Cache-Control: private, no-store`.

### `POST /reports/student/summary`

- **Auth:** Signed-in student (self only) or admin (selected student required).
- **Input:** `{ studentId? }`.
- **Output:** `{ reportCount, periodStart, generatedAt, timezone: "Asia/Jakarta" }`;
  date values are ISO timestamps.
- **Rules:** Counts eligible reports in the read-only repeatable-read snapshot.
  Eligibility is based on the scheduled WIB date from the same calendar day
  three months before generation through the generation instant, inclusive. An
  unknown/non-student target returns 404; missing admin selection returns 400;
  unauthorized roles/targets return 403.

### `POST /reports/student/pdf`

- **Auth:** Same as the summary route.
- **Input:** `{ studentId?, reportIds: string[] }`. Select 1-100 distinct source-qualified IDs from `/reports/student/list` (`private:<UUID>` or `class:<UUID>`). All IDs are revalidated against this student and the current export window; unavailable selections return 409 without a partial PDF.
- **Output:** `application/pdf` attachment with generic filename
  `student-session-reports.pdf`; returns 204 when there are no eligible reports.
- **Rules:** Newest scheduled report first with report ID as a stable tie-break.
  Private solo/group reports require the exact student's chargeable feedback
  entitlement, including Q06 no-show ledger cases; a delivered series child
  remains eligible after parent cancellation. Cohort/masterclass reports require
  the selected student's funded, charged session allocation. The PDF carries
  the live student name, session/tutor/class metadata, all three feedback
  sections, WIB generation date and page numbering. The bundled font and
  placeholder Cogito header need no runtime remote assets.

## Ongoing experience UI (22 October 2026)

The explicit ongoing checkbox continues to send `experiences[].endYear: null`
through tutor profile updates. Completed experiences retain an integer end
year. No new field or endpoint is introduced. The adjacent section-title/info
alignment repair is also presentation-only.

## Compact tutor profile status (22 October 2026)

The profile header uses the existing `onboardingStatus`, `profileEditStatus`
and review notes from `/rpc/tutor/getMyProfile`. No endpoint, input or response
contract changes accompany removal of the duplicate status card.

## Tutor profile render repair (22 October 2026)

The tutor tax-section text repair changes no endpoint, input, or output.
`/rpc/tutor/getMyProfile` retains its existing contract; the failure was a UI
field-context exception after profile loading.

## UI control migration note (22 October 2026)

Admin tax default/override fields are entered as percentages in the UI. The
client converts 2.55% to integer 255 for the existing `*RateBps`/`rateBps` fields;
the API still validates integer basis points in 0..10000. Empty tutor override
still sends null to restore the configured default. No endpoint changed.

The Selia numeric/date-time control repair adds no endpoint or wire-format change.
Numeric inputs still pass through each caller's existing conversion and schema
validation. CrossBrowserDateTimeInput returns a local YYYY-MM-DDTHH:mm string;
Academy, lifecycle and payout callers retain their existing conversion before
sending the API timestamp. The UI control does not infer or change timezones.
DatePicker's default year navigation now extends 100 years forward so future
dates can be selected; it changes no accepted API range.

## T06 parent integration and local verification (2026-10-21)

T06 is integrated into local `f/release-v3` through `cda99280`; `main` is
unchanged. After restarting Docker, the parent applied additive migration 0069
to guarded loopback `6769/cogito-test` with the normal migration runner and no
reset flags. The non-reset enrollment/lifecycle/report suite passed 41 tests /
319 expectations (exit 0), including payment-first and cancellation-first lock
orders, stale-lease requeue, and durable generation recovery after event deletion.
A second run from the integrated root checkout also passed 41 / 319 in 12.68s.

Development `6767/cogito-app` is migrated through 0069 using the normal runner:
journal id 90, timestamp `1792593114908`, SQL SHA-256
`a6a442562692e34cea132cbd4bb20de6561906fb45ad9441add19dbf8b8c2617`.
Migration 0068 is journal id 89, timestamp `1792584327849`, hash
`cffb34e94821c878f2d897f59b1800395c7bc6ceefc44dc8cd9546db7116b173`.
Dev ledger count 89 and booking count 34 were unchanged across migration; no dev
reset or seed ran. Root workspace dependency junctions were repaired to resolve
root packages rather than a saved feature worktree, then local API/web restarted.
API port 3001 health reports database/Redis/scheduler healthy; web port 3000
returns 200. These checks do not exercise live Google Calendar or payments.

Browser acceptance: the integrated enrollment and whole-class cancellation
journeys passed in the two-case run. The new lifecycle journey initially found
missing admin storage state, then an ambiguous text locator; it now signs in
using the per-run credentials and matches the postponed badge exactly. Its
focused rerun passed (1 Chromium test, 32.4s; exit 0), covering session
cancellation, one-time postponement and exact fee-free withdrawal. Integrated
root web and E2E typechecks passed (exit 0). Focused provider 52/196,
cancellation 8/16 and reset-guard 6/40 checks passed earlier. Browser logs also
exposed a duplicate class-card React key during list refresh. The fix is
integrated through `ede98094`; its focused regression passes 2 tests / 4
expectations and the integrated lifecycle Chromium rerun passes (35.1s, exit 0)
with zero duplicate-key warnings.
Ordinary rescheduling policy, broader V3 acceptance and previously recorded
API/web full-compiler limitations remain open.

## Test database reset safety (2026-10-21)

The API test helper separates a recognized local test connection from consent
to truncate and reseed it. `resetDatabase()` always rejects ports 6767/6768;
only exact `cogito-test:6769` or `cogito-test-payout:6770` targets can pass
when `TEST_DATABASE_ALLOW_RESET` is exactly `true` and
`TEST_DATABASE_RESET_TARGET` exactly equals `DATABASE_URL`. URL validation
rejects remote hosts, query/hash overrides, encoded credentials, malformed
URLs and non-PostgreSQL protocols without including credentials in errors.
Neither the test preload nor `apps/server/.env.test.example` opts into resets
or supplies a default database URL.

On 2026-10-21, `academy-class.test.ts` reached `resetDatabase()` with
`cogito-test` on 6767. The helper truncated its tables with `CASCADE` before
fixture setup failed on missing `tax_legal_name`. The separate development
`cogito-app` database on 6767 was read back intact and was not truncated; no
test-data recovery or reseed has been verified. The T05 per-run E2E student identity remains a separate fixture
path and was not changed by this API helper guard.

Admin class cancellation RPCs: `/rpc/classes/previewAdminCancellation` accepts
`{"json":{"classId":"uuid","expectedVersion":1,"reason":"audited reason"}}`.
`/rpc/classes/confirmAdminCancellation` adds requestKey (UUID) and quoteVersion.
Both require admin authentication. Response includes classId, expectedVersion,
feeMarks (zero), returnMarks, retainedMarks, cancelledSessionIds,
releasedAllocationIds and quoteVersion. Confirmation rechecks amounts and class
version under locks; same request/quote replay returns its saved receipt.
Student `/rpc/classes/getMyEnrollments` also returns the owner's historical
enrollments after parent cancellation, with no sellable sessions. Unrelated
students cannot discover a non-published class through this history read.

Student class cancellation RPCs: `POST /rpc/classes/quoteCancellation` accepts
`{"json":{"enrollmentId":"uuid","sessionId":"optional owned session UUID"}}`.
Omit sessionId for withdrawal. `POST /rpc/classes/confirmCancellation` adds
`requestKey` (UUID) and `quoteVersion` from the preview. Responses use the normal
JSON envelope and include feeRateBps, feeMarks, returnMarks, retainedMarks,
per-allocation deadlines and unpaid allocation IDs. Quotes are ownership-scoped;
stale quotes return conflict. Replaying the same request/quote returns its saved
receipt without another wallet mutation. Only active enrollments qualify.
Individual cancellation applies to funded future scheduled seats at least 24h
before start, inclusive; unpaid-half removal uses withdrawal.

Admin one-session cancellation uses the procedure-key RPCs
`/rpc/classes/previewAdminSessionCancellation` and
`/rpc/classes/confirmAdminSessionCancellation` (the HTTP body is wrapped in
`{"json": ...}`). Preview input is `{ classId, sessionId,
expectedClassVersion, expectedSessionVersion, reason }`; confirmation adds a
stable UUID `requestKey` and the preview's SHA-256 `quoteVersion`. The output
quotes `feeMarks: 0`, exact `returnMarks`, released allocation IDs and the
class/session versions. Confirmation cancels only one future scheduled session,
returns only that session's unspent funded Marks and updates/cancels its unpaid
installment obligation. The enrollment's original price/session snapshot stays
unchanged. If cancellation removes the last reserved first-installment session
of a pending checkout, confirmation also cancels that enrollment and its unpaid
installments and releases its remaining unfunded reservations. Second-installment
reservations alone do not keep a checkout pending. Ongoing, completed, reported, past and otherwise held delivery seats
are not cancellable or released by this procedure. Student and assigned tutor
notification outboxes commit with the audit and financial rows; the durable
meeting worker retries calendar deletion.

The admin minimum lifecycle uses `/rpc/classes/getAdminMinimumCheck`,
`/rpc/classes/previewAdminMinimumDecision` and
`/rpc/classes/confirmAdminMinimumDecision`. Check input is `{ classId }`; its
output includes class version, minimum/check dates, eligibility, unique active
full/half student count, shortfall, postponement count and any free-exit
deadline. Eligibility begins at the saved `minimumCheckAt`, once, for a
published unresolved cohort. It counts unique active full/half-plan students
with at least one funded, unspent allocation on a scheduled session, excluding
single-session buyers, expired checkouts, cancelled enrollments and plans with a
defaulted installment.
Decision input is `{ classId, expectedClassVersion, decision: "continue" |
"postpone", reason, replacementStarts }`; confirmation also requires a stable
UUID `requestKey` and the preview's exact `quoteVersion`. Continue resolves the
check without changing the schedule. One postponement is allowed; include each
scheduled session exactly once with its current `expectedSessionVersion` and
replacement `startAt`. Every replacement must begin strictly after the
authoritative 72-hour deadline. Session identity/order/duration and enrollment
funding/rate snapshots remain fixed; class and session versions advance, and
unpaid installment due dates/reminders follow the replacement schedule.

After postponement, `/rpc/classes/quoteCancellation` and
`/rpc/classes/confirmCancellation` expose `freeExit` and `freeExitUntil` for a
whole-enrollment withdrawal. The fee is zero through the exact inclusive
deadline, the remaining eligible funded balances are returned, and any unpaid
second installment is cancelled without an automatic debit. For ordinary
schedule changes, Q04 grants an exit until min(notification +24 hours, new start)
for only the affected undelivered session. See the versioned reschedule and
changed-session quote/confirm procedures; delivered sessions are not refunded.

Class-session Calendar sync is internal worker behavior and adds no RPC input or
output fields. It updates the saved external event ID through OAuth or
service-account transport while preserving event metadata. Provider 503 and
other transient failures retain the event ID for retry. Provider 404/410 clears
the tombstoned identity and atomically advances a persisted creation generation
before the next insert; an accepted-but-response-lost retry uses the same
generation key. A stale provider completion durably queues the latest session
version while retaining a newer lease and cancellation work. Migration 0069 adds
`academy_class_meeting.creation_generation` with a positive-value constraint.
The 0069 migration is not applied by this worktree; the prior 0068 test readback
remains recorded, and parent dev integration/full release acceptance are
pending.

Postponed cohorts remain available through the public class list/detail read
model so students can review the replacement schedule.
`classes.createEnrollment` accepts only published classes, so postponed cohorts
cannot accept new enrollments; an existing owner can still read their own
enrollment state and use the approved withdrawal flow.

T03 parent acceptance: selected-source prepare/record/void/reconcile procedures
passed the real isolated Postgres acceptance suite on 6770. Exact-net and repeat
transfer behavior are exercised against actual database transactions. Browser
presentation coverage uses mocked payout RPC responses; it is not API acceptance.

Local signup OTP test fixtures remain test-only and loopback-only for exact
`cogito-test` on ports 6767/6768/6769. This connection allowlist does not grant
reset permission: API `resetDatabase()` rejects 6767/6768 and requires explicit
consent plus the exact URL for 6769 or 6770. Port 6769 is the disposable parent
verification target; this adds no production route or proof bypass.

The Playwright global setup adds no API route. It accepts loopback test targets through its own E2E guard. Each T05 run seeds a fresh student identity, so prior enrollment, cancellation, ledger, quote, and payment history remains intact. This E2E seed path is distinct from the API helper's broad `resetDatabase()` consent check.

Enrollment confirmation revalidates checkout expiry after transaction locks and
requires all reserved sessions to remain scheduled in the future before any
Marks hold. A session that started during checkout requires a fresh enrollment;
an expired checkout returns the existing expired outcome. Second-installment
deadline checks also use time read after transaction locks.

Enrollment schema milestone (2026-10-21): additive migration `0064` stores
enrollment snapshots, installment state, per-session seat/funding allocations,
and immutable top-up attempts. T05 registers authenticated enrollment
procedures below; public `classes.list/get` remain published-class reads.

## Competition catalog CRUD — working branch (2026-10-18)

T00A / REQ-COMP-01..07 implementation is in progress; verification is recorded in
TASKS. Admin-only procedure keys below use `/rpc/admin/<key>` and the standard
`{"json": <input>}` envelope. Existing discovery subject reads remain public.

| Procedure key                                                       | Input / behavior                                                                                                                                           |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listCompetitionCatalog`                                            | `{query?,includeArchived?}`; searchable entries, default includes inactive                                                                                 |
| `getCompetitionCatalogEntry`                                        | `{id}`; entry, parent and children                                                                                                                         |
| `previewCompetitionCatalogImpact`                                   | `{id}`; entry, child count and reference counts; mutation rechecks                                                                                         |
| `createCompetitionParent`                                           | `{slug,name,nameId?,description?,descriptionId?,sortOrder?,lightTextColor,lightBackgroundColor,darkTextColor,darkBackgroundColor,reason}`; inactive parent |
| `createCompetitionSpecialization`                                   | `{parentId,slug,name,nameId?,description?,descriptionId?,sortOrder?,reason}`; child of a root only; palette fields rejected                                |
| `updateCompetitionCatalogEntry`                                     | `{id,expectedVersion,reason,...editableFields}`; labels/descriptions/order, never slug/level                                                               |
| `moveCompetitionSpecialization`                                     | `{id,parentId,expectedVersion,reason}`; unused child only                                                                                                  |
| `archiveCompetitionCatalogEntry` / `restoreCompetitionCatalogEntry` | `{id,expectedVersion,reason}`; lifecycle with impact response; restore requires parent/rate readiness                                                      |
| `deleteCompetitionCatalogEntry`                                     | `{id,expectedVersion,reason}`; unused entry only, root must have no children                                                                               |

`name`/`description` are English; `nameId`/`descriptionId` are optional Indonesian.
S05 palette contract (integration in progress): parent creation additionally
requires `lightTextColor`, `lightBackgroundColor`, `darkTextColor` and
`darkBackgroundColor`, all validated normalized opaque numeric `oklch(L C H)`.
Parent updates can patch individual colors; omitted values remain unchanged.
Child inputs reject palette fields and reads inherit a `parentColors` object.
These safe color values can be projected to published content/current labels;
they do not change financial snapshots or expose private catalog references.
Reason is mandatory for writes. Missing entries return NOT_FOUND; stale versions,
duplicate slug, referenced delete/move and unavailable restore return CONFLICT.
Unknown fields are rejected; supplied slug/hierarchy edits cannot bypass the
dedicated operations. New roots remain draft until dynamic pricing integration;
the current readiness check recognizes existing slug-keyed configured rates.
These routes do not activate customer V3 pricing. PostgreSQL integration checks
verify the shared transaction lock serializes assignment against delete and
booking `sessionTopic` creation against archive in either order. A booking that
commits first is counted in archive impact and keeps its stored category and
specialization IDs/slugs; an archive that commits first makes the queued booking
fail with `BOOKING_NOT_EDITABLE`. A stale concurrent edit returns `CONFLICT`
after the first edit increments the row version. Exact local evidence and the
remaining T00A release gates are tracked in TASKS. A focused Chromium browser
journey also verifies the archive/restore and move UI against these procedures;
the RPC keys, input envelopes and response contract are unchanged.

## V3 quoted top-ups (2026-10-18)

Authenticated RPCs use `{"json": <input>}` and the standard JSON response envelope.

| Path                                   | Input                                | Result                                                                                                                      |
| -------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `/rpc/payment/getTopUpCatalog`         | None                                 | `active`, revision or null, packages (code/label/Marks/IDR), surcharge and 900-second quote TTL                             |
| `/rpc/payment/createTopUpQuote`        | `{requestKey:UUID,marks:1..1000000}` | Owned quote ID, pinned revision, requested Marks/custom IDR, exact package or null, recommended package or null, ISO expiry |
| `/rpc/payment/createPurchaseFromQuote` | `{quoteId:UUID,choice:"package"      | "custom"                                                                                                                    | "recommended"}` | Payment ID/reference/URL/status/recoveryRequired plus pinned quote choice and purchase label |

Same student/request key replays the original offer; different Marks conflict.
Amounts beyond PostgreSQL integer capacity fail BAD_REQUEST before persistence.
The first payment requires an unexpired offer. Existing payment retries survive
offer expiry but cannot switch choice. Foreign/missing offers are NOT_FOUND;
expired/changed-choice/inactive offers return CONFLICT. Test-provider purchase
restrictions also apply to quoted checkout. No activation endpoint is exposed.
`getPurchase` additionally returns nullable quoteId/quoteChoice/purchaseLabel and
providerIntentState. Existing `createPurchase` keeps its legacy path while V3 is
inactive; active V3 requires quoted checkout for new sales.

V3 booking creation requires a server-resolvable supported competition topic.
Unresolvable/unsupported topics fail BAD_REQUEST; unavailable historical V3
revision fails CONFLICT before wallet writes. Active V3 group-series creation
prices at target headcount and pins that revision. When invitations resolve to a
partial group, repricing uses the booking's pinned revision at confirmed
headcount, updates each survivor's remaining scheduled-session hold and the
booking/scheduled-session snapshots before reconfirmation. With no active V3
pointer, legacy group-series pricing remains in force; target-size-one solo
series is unchanged. Historical untagged snapshots remain readable.

## V3 completion-feedback validation (2026-10-18)

Existing `/rpc/booking/completeSession` keeps its bookingId/sessionId/feedback
shape. Each of discussion/strengths/improvements must contain nonempty normalized
text with at most 600 Unicode code points in total, including one LF between
nonempty bullet lines. Normalize CRLF/CR, remove UI `• ` prefixes, trim edges
and discard empty lines before counting. An emoji outside the BMP counts as one
code point, not two UTF-16 units. Invalid submissions fail before settlement.
Direct service overlength raises domain `REPORT_TOO_LONG`, mapped to BAD_REQUEST;
missing/empty fields retain the existing completion-feedback-required error.
Technical request guards cap each raw string at 10000 UTF-16 units and each
raw field array at 600 entries. They are not a per-bullet business allowance.
Historical report responses remain readable without applying new write limits.

## V3 draft economy settings (2026-10-18)

Admin-only RPCs, with the standard `json` request envelope:

| Runtime path                          | Input                             | Output                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/rpc/admin/getV3EconomySettings`     | None                              | Latest `{version,values,status:"draft",createdAt,createdBy,reason,activeRevision,activeValues,competitions}`; `activeValues` is the currently active revision config or `null`, so the UI can show active pricing beside a newer saved draft; `competitions` lists current catalog parents with `{id,slug,name,isActive,rateConfigured,rate}`, excluding superseded migration 0027 seed rows; virtual defaults at revision 0 before first save |
| `/rpc/admin/previewV3EconomySettings` | `{values,exactMarks?}`            | `{status:"draft",sessions,topUp:quoteOrNull}`; one row per configured parent × modality × headcount 1–6; no writes                                                                                                                                                                                                                                                                                                                             |
| `/rpc/admin/saveV3EconomySettings`    | `{expectedVersion,values,reason}` | New immutable draft revision; stale version returns `CONFLICT`                                                                                                                                                                                                                                                                                                                                                                                 |

`values` contains packages (`code,marks,priceIdr`), exactSurchargeIdr,
competitionRates (a map from parent competition slug to `soloMarks/soloFeeIdr`),
onlineAdditionalMarks/onlineAdditionalFeeIdr, offlineBaseAdditionalMarks,
offlineAdditionalMarks/offlineBaseAdditionalFeeIdr/offlineAdditionalFeeIdr.
Packages require unique codes, ascending Marks/prices and decreasing unit rates.
All seven canonical migration 0029 parent rates are required; any additional key must
match an existing catalog parent. Missing additional rates remain blank in the
editor and are omitted from a saved revision until both values are entered.
Specializations inherit their parent's rate and cannot own a separate rate.
Unknown or child slugs fail validation. Group fees must fit the supported IDR
bound. Reason is trimmed, required, max 2000 characters. Exact preview input is
1–1,000,000 Marks. Anonymous/student/tutor access is denied; malformed payloads
fail validation. Migration 0054 is required.

Catalog, Economy editor and booking/discovery APIs use stable parent slugs, so
new competition types do not require a code enum. A parent without a saved rate
is not priced. The draft rate revision does not activate customer pricing: with
the activation pointer unset, the seven legacy paths remain compatible and new
parent slugs are rejected instead of falling back to tutor base rates. Only an
explicitly active revision prices new bookings/discovery; existing V3 booking
snapshots continue to resolve their pinned immutable revision.

Pricing exports `calculateV3SessionPrice` and `calculateV3TopUpPrice`, accepting
an optional validated configuration. Session output separates total, rounded
per-student/collected Marks and tutor fee IDR. Top-up output preserves requested
Marks, amount IDR, exact package code and advisory recommendation. These are
calculations, not payable quotes. Customer booking and discovery pricing now
read the active revision when the nullable activation pointer is set; the
pointer remains unset in this work, so no live customer price changed. Apart
from the admin draft RPCs above, SPEC's V3 API inventory remains proposed.

## SnapCN video tooling (2026-10-18)

`apps/video` is local Remotion authoring/render tooling. It adds no HTTP/RPC
endpoint, authentication rule, request/response contract, or backend dependency.
Its `CogitoIntro` composition is registered at 1280×720, 30 fps, 90 frames.

Last updated: 2026-10-18

## Student dashboard balance CTA fit (2026-10-02)

The compact dashboard CTA adjustment is frontend-only. **Find a tutor** remains
a labeled link to `/tutors`; the dashboard's secondary icon-only cash-plus link
keeps the accessible name **Top up** and links to `/balance`. No RPC path,
request envelope, response shape, authentication rule, schema, or persistence
contract changed.

## Role-based dashboard analytics (2026-09-25)

Student and tutor dashboards reuse the protected `booking.listMine` aggregate
read for action, upcoming, completed, and problem counts. Counts are exact for
the viewer's accessible bookings and are not limited to the first page. Student
achievement cards use `achievement.stats`; tutor availability cards use
`tutor.listAvailability`. The admin dashboard adds queue counts from existing
admin booking, tutor-review, and achievement-review reads. No new RPC endpoint
was added. Balance readiness remains a presentation decision from the existing
`wallet.get` available/held/total snapshot; it does not estimate future booking
affordability.

Booking date labels render `Asia/Jakarta` as `WIB` instead of the browser's
`GMT+7` short timezone label. Other IANA timezones retain the native Intl short
label. Shared empty states use the existing Selia token system and remain
presentation-only; the dashed-border experiment was reverted.

## Temporary Knowledge Bank access grants (2026-09-18)

Admins can grant a specific student temporary Knowledge Bank access by email
from `/admin-knowledge-bank`. The grant bypasses the student 35-Mark threshold
until `expiresAt`; the eligibility check evaluates the timestamp on every
request, so the student automatically needs the normal minimum Marks again
after expiry. Admins can edit the expiry/note or remove the grant. Removing the
live row does not remove its audit-log history. The web create dialog uses the
admin-only `admin.searchUsers` identity lookup to select the student before
sending the email to `adminKnowledgeBank.create`; its calendar and minute time
controls are browser-independent, and new grants default to 23:59 thirty days
out in the operator's local timezone. The table containment and narrow-screen
horizontal scrolling are frontend-only and do not change any RPC contract.

## Offline Calendar room metadata (2026-09-18)

When `room.assign` or `room.relocate` syncs an offline booking to Google
Calendar, the event description begins with `Site: {room.location}` and
`Room: {room.name}`. The existing booking metadata follows those two lines.
This is provider-side metadata only; no RPC input, output, or response envelope
changed.

## Competition Calendar agenda list (2026-09-18)

The authenticated 30-day agenda now renders a flat list: each overlapping
competition appears once, including multi-day competitions, ordered by its
first event date. The displayed event date remains the full competition range.
This is frontend-only; `content.listCompetitions` keeps the same path, input,
output, authentication, and response envelope.

## Achievement summary UI note (2026-09-09)

The student achievement summary was compacted into one three-column card and
the page component typo was corrected. Achievement RPC paths, inputs, response
envelopes, and outputs are unchanged.

## Dashboard greeting presentation (2026-09-08)

Student, tutor, and admin dashboard greetings are selected entirely in the web
client from role, browser-local hour, and already-fetched dashboard counts. No
RPC endpoint, request envelope, response shape, or persistence contract
changed. The admin account name is intentionally ignored for greeting copy and
rendered as `Admin`.

## Booking-detail action presentation (2026-09-08)

All available booking actions now render in the shared detail header below the
status badge. Lifecycle context replaces the generic state description when a
response or explanation is needed, and the old sticky-rail Booking actions card
is removed. Per-session series rescheduling remains on its target session row.
No RPC input, output, or route contract changed; this note supersedes older
frontend placement descriptions below.

> **Competition color note (2026-09-08):** Competition colors remain presentation-only and are derived in the web client from each category's existing `coreCategory`. Competition-field badges use the solid academy treatment with white foregrounds except for Business Plan's dark foreground; calendar event surfaces retain the soft treatment. No RPC input or output shape changed.

## Server-backed table pagination (2026-09-04)

All database-backed web tables now request bounded pages from the API. The
offset-backed achievement and room procedures accept `limit` and `offset`; the
admin booking queue and wallet ledger use their existing cursor contracts; and
the admin tutor tables retain their existing offset contract. Manage Tutors
keeps independent invitation/profile pagination, while the dedicated
`/admin-tutor-payouts` workspace requests ten tutor profiles per page and loads
the pending payout summary for each visible tutor. Table UIs request one
sentinel row (`pageSize + 1`) where needed to determine `hasNext`, render only
the requested page size, keep the current page visible while fetching, and
reset the page when filters or the selected wallet change. Fixed schedule and
pricing reference tables are intentionally not paginated because they render a
small, finite configuration matrix rather than a database collection.

## Tutor discovery filter viewport containment (2026-09-04)

The student `/tutors` filter stack now uses shrinkable, viewport-bounded
containers, and shared Selia select positioners/popups cap at Base UI's
`--available-width` boundary so category/specialization options do not get
clipped at narrow widths. This is a presentation-only fix;
`tutors.listSubjects` and `tutors.listPublished` keep the same RPC paths,
request envelope, inputs, outputs, and authentication.

## Student dashboard balance widget (2026-09-04)

The student dashboard now presents the existing `wallet.get` total, held, and
available values in a compact balance widget. Knowledge Bank access is derived
from the existing 35-total-Mark rule on the Balance page, which reuses the same
widget beside its access card on desktop. Existing routes are reused; no RPC
path, input, response, schema, or persistence contract changed.
The widget's Balance-page CTA is presentation-only: **Find a tutor** links to
`/tutors`, while the dashboard variant retains **Top up** to `/balance`.

## Card title info preview (2026-09-04)

The admin Booking activity explanation now opens from the shared Selia
`CardInfoPreview` popover trigger beside its card title. Booking-detail cards
and their admin extensions, plus explanatory headers on dashboard, admin, tutor,
profile, notification, and wallet surfaces use the same pattern instead of
standalone header descriptions. Sign-in and sign-up use title-only headers. This frontend-only change
adds no RPC path and changes no request envelope, response shape, schema, or
persistence contract.

## Competition Calendar empty months (2026-09-04)

The month-view presentation keeps its standard calendar grid when the selected
month has no returned events, so month navigation and date cells remain usable.
This is a frontend-only behavior change; `content.listCompetitions` keeps the
same input, output, authentication, and response envelope. When no published
competitions are returned, the page-level empty state keeps its calendar glyph
in the Cogito orange accent.

## Sidebar booking-action badge (2026-09-04)

The authenticated sidebar reuses `booking.listMine` with `view: "action"` to
show the role-visible count beside `/bookings`. The action view includes
pending booking decisions and tutor-owned scheduled sessions whose end time
has passed and still require `completeSession`; series bookings use ended child
sessions. It caps the display at `99+` when another cursor remains. No new RPC
path, request input, response output, schema, or persistence contract was
added.

## Sidebar logo contrast (2026-09-04)

The authenticated sidebar keeps the branded logo colors in light mode and
renders the complete logo white in dark mode. This is frontend-only
presentation behavior; no RPC path, request envelope, response shape, schema,
or persistence contract changed.

## Sidebar navigation order (2026-09-04)

The authenticated shell reorders existing role-specific sidebar links so the
primary journey comes first for each role: students see `Dashboard`, `Tutors`,
`My Bookings`, `Balance`, and `Achievements`; tutors see `Dashboard`, `Bookings`,
`Availability`, and `Tutor Profile`; admins see `Dashboard`, `Operations`,
`Bookings`, `Tutors`, `Economy`, and `Achievements`. Resources and the footer
account menu are unchanged, as are all RPC paths, request envelopes, response
shapes, authentication rules, schemas, and persistence contracts.

## Production UI and E2E audit (2026-09-04)

The UI/E2E hardening in this audit does not add or change an API endpoint,
procedure key, request input, response output, authentication rule, schema, or
persistence contract. Browser coverage continues to use the existing slash
RPC paths and the `{"json": <input>}` request envelope, with responses shaped as
`{"json": <data>, "meta": [...]}`.

The 2026-09-05 CI browser-install correction is tooling-only: Chromium is
installed from `packages/e2e` so its revision matches the locked Playwright
package. No endpoint, RPC path, input, output, or authentication contract
changes.

The 2026-09-02 local pre-push lint-gate alignment changes developer tooling
only. It does not change any RPC path, request envelope, response shape,
authentication rule, or API behavior.

## Profile and tutor-onboarding validation (2026-08-31)

Profile and tutor-onboarding field validation is client-side presentation logic.
Selia field parts remain nested under their `Field` roots, including checkbox
copy and section-level errors, so validation renders inline without a runtime
exception. No RPC path, request envelope, response shape, schema, or persistence
contract changed.

The tutor profile editor uses the authenticated shell's page-level vertical
scroll container, matching the student profile and avoiding a nested form
scrollbar. Direct shell children do not flex-shrink, so the tutor page wrapper
and onboarding content share one natural height. Category fieldsets use their
own content height and the action bar
stays in normal document flow without adding trailing scroll space. This is
presentation-only; no RPC path, request envelope, response shape, schema, or
persistence contract changed.

The tutor onboarding editor uses a shared responsive label/description-left,
control-right layout for profile, teaching setup, payout, evidence, education,
achievement, and experience fields. Teaching setup and payout are presented as
one full-width sequence, teaching-capacity selectors and base-honorarium
steppers fill their control column, profile-photo editing lives inside Public
profile, and specialization choices use one vertical list. Dynamic entry delete
actions use a dedicated right-aligned row.
This is presentation-only; no RPC path, request envelope, response shape,
schema, or persistence contract changed.

All roles use Better Auth `user.name` as the canonical visible name. Tutor
onboarding sends a changed single **Name** field as the transport-only
`displayName` input to `tutor.updateMyProfile`, allowing the service to update
`user.name` and its audit entry atomically; it does not persist a second
`tutorProfile.displayName` value. Discovery keeps its compatible `displayName`
response key but projects that value from `user.name`. The legacy
tutor-profile column remains accepted for compatibility and is not used as a
separate visible-name source by new web UI.

## Tutor Terms of Service acceptance (2026-09-02)

The tutor profile action area presents one bilingual consent checkbox labeled
**I agree to the Tutor Terms of Service**. The adjacent **Read terms** action
opens the Indonesian/English document in a read-only dialog. Saving a draft
remains available without accepting the terms; the tutor must check the
agreement box before the client sends `tutor.submitForReview`, and the
review-submit actions remain disabled until that box is checked.

Acceptance is enforced server-side and recorded once on `tutor_profile` with
`termsOfServiceAcceptedAt` and `termsOfServiceVersion` (`2026-09`). The
acceptance write and the `pending_review` status transition share the same
transaction. Subsequent submissions, including `changes_requested` revisions,
do not need to send the acceptance again. The acceptance metadata is excluded
from public tutor-discovery projections. After acceptance, the profile action
area keeps the consent checkbox checked and disabled while **Review Tutor
Terms** reopens the current document in the same read-only dialog. The consent
row and action buttons stack and wrap on narrow viewports so the terms control
never forces horizontal overflow.

## Tutor profile drawers (2026-08-31)

The student tutor-discovery drawer opens as a swipe-down bottom sheet below the `sm` breakpoint and a right-side drawer at `sm` and above. Its header/action regions stay outside the scroll container while `Drawer.Content` owns the single vertical scroll region for long profile content. The admin tutor review page keeps its review actions visible in the page layout while its content remains usable at narrow widths. This is client-side presentation only; no RPC path, request envelope, response shape, schema, or persistence contract changed.

The create-booking surface at `/tutors/:tutorId/book` reuses that same drawer
through a **View tutor profile** action beside the booking heading. Closing it
returns to the still-mounted booking form, and the drawer shows **Back to
booking** instead of a duplicate booking CTA. This is presentation-only and
does not add an RPC path or change the `tutors.getProfile` contract.

## Stable collection transitions (2026-08-28)

The admin tutor tables, tutor discovery list, and admin booking queue retain
their previous successful collection while the next query is loading;
pagination scrolls to the selected table card by DOM ID. Achievement and room
tables use the server-backed contracts documented below, while the admin
booking queue and wallet ledger use cursor pagination. No URL search parameter
is added for table pagination.

Booking-list UI note: `/bookings` uses Needs action, Upcoming, Series, History, and All tabs. Admins default to All; students and tutors default to Upcoming unless the URL specifies another view. The selected tab is sent to `booking.listMine` as `view`, so every cursor page is filtered server-side and the returned role-scoped facet counts are exact. URL-backed Recommended, Soonest, and Latest sorting remains client-side within loaded filtered pages. Changing tabs immediately updates the selected control and shows the content loader while the new first page loads; **Load more bookings** appends the selected view's next cursor.

Booking-card timing note: list rows already include the booking `deadlineAt` column. The web client uses it for pending response countdowns and uses scheduled start/end times for Today, Starts in, Starting soon, and In progress labels. It never derives response windows from `createdAt` and does not infer an Expired lifecycle state before the server transitions it.
The list presentation places the timing chip after financial metadata with a divider; dashboard reuse hides the financial metadata. This remains presentation-only.

## Overview

All oRPC endpoints use **POST** method. Auth is via session cookies (Better Auth). Base path: `/rpc/{namespace}/{method}` — the path segments are the oRPC procedure keys (e.g. `POST /rpc/auth/me`, `POST /rpc/payment/createPurchase`; not the dotted identifiers used as section headers below). Request bodies must be wrapped in the `{"json": <input>}` protocol envelope. Responses are wrapped as `{"json": <data>, "meta": [...]}`. The protected Knowledge Bank file proxy is the documented exception and uses `GET`.

In production, API and frontend use separate hosts: `https://api.cogitoacademy.id` serves `/rpc`, `/api/auth`, `/health`, and `/webhooks`; `https://app.cogitoacademy.id` serves the SPA. The apex `https://cogitoacademy.id` remains the company profile and is not an API host.

The public `/health` result depends on the server's database and Redis boot
checks. When the API is linked to Coolify's bundled private PostgreSQL, set
`DB_SSL_ENABLED=false` in the API environment because that database does not
serve TLS. `DB_SSL_REJECT_UNAUTHORIZED` is only relevant when database TLS is
enabled.

Email/password sign-in and sign-up use Better Auth endpoints under `/api/auth`. The server's sign-up password-policy preflight returns 400 for malformed JSON instead of allowing a parser exception to become a 500. Public email/password signup requests a six-digit OTP before account creation, then attempts a separate welcome/onboarding email after proof-backed creation commits; existing-account verification resends and other OTP types remain verification-only. The detailed request contracts are documented below. The web client validates the email forms on the client and surfaces invalid fields with Selia's inline error state and danger outline, waits for the successful auth response and a fresh session read before entering an authenticated route, and the authenticated route guard also reads the non-cookie-cached session so role-based redirects do not briefly fall back to `/login`. If that fresh session has `emailVerified !== true`, the web client requests an email-verification OTP and routes the user to `/verify-email` before the normal role/return-path destination; this also covers legacy accounts created before verification was introduced. The validated destination is preserved after verification. This changes no successful request or response shape.

Google sign-in starts through Better Auth on the API and uses `GET /api/auth/callback/google` as the provider callback (`BETTER_AUTH_URL`), then redirects the browser to the frontend callback route supplied by the web client (`https://app.cogitoacademy.id/auth/callback`). The web client supplies `callbackURL` for an existing account and `newUserCallbackURL` for a newly-created account; both carry the validated return path, so PostHog can capture `account_signed_in` or `account_created` only after the callback identifies the user. The Google provider explicitly sends `prompt=consent`, so the Google OAuth permission screen is shown even when the account has authorized the client before. Sign-in requests Google's identity scopes only; the broader Calendar scope used by the server-side Meet integration remains a separate operator OAuth flow. In production, session cookies remain `SameSite=Strict`; Better Auth's short-lived signed OAuth state cookie is scoped to `SameSite=Lax` so a top-level `GET` callback from Google can return it for state verification. The state cookie remains `Secure`/`HttpOnly`, and the database-backed state record plus signed cookie must both validate before a session is created. This changes no endpoint input or output shape.

PostHog browser analytics is client-only. When configured, the web client captures the documented auth, booking, tutor-onboarding, lifecycle, and session-completion events, browser exceptions, and explicit `cogito-web` Logs records. The public project token and host are compile-time web values; production image builds receive them through the CD workflow. The Playwright web server uses Vite `test` mode and the disabled client when those values are absent, so analytics configuration cannot block seeded browser tests. No PostHog event changes an RPC request, response, schema, or persistence contract.

Server bootstrap outside test mode also reconciles `ADMIN_EMAILS` plus the fixed
super-admin addresses before serving traffic (default:
`itcogitoacademy01@gmail.com`). Matching addresses are compared
case-insensitively and promoted to `admin`; existing admins are never demoted. A
matching account created after boot is promoted by the Better Auth signup hook.
This is operational role initialization, not a new RPC or
auth request/response field; other admins can still be managed through the
existing admin role-management flow.

The web dashboard mostly composes existing procedures: the shared booking list uses protected `booking.listMine` for student, tutor, and admin visibility (with admin seeing all bookings), while tutor discovery remains student-only (`tutors.listPublished`) and tutor/admin dashboards compose their remaining role-specific procedures. The admin dashboard's Business insights section additionally calls the admin-only `admin.getDashboardAnalytics` aggregate procedure for 7/30/90-day WIB metrics and a live booking-state portfolio. Student and tutor next-lesson sections derive the nearest future non-terminal, non-pending item client-side and reuse the booking-list card; the tutor dashboard's above-the-fold ordering of welcome/setup, review requests, and next lesson is presentation-only. Student and tutor welcome cards also share one frontend visual component with role-specific copy and links. The booking status switcher is a page-local semantic button tablist using Selia color and elevation tokens, without the shared sliding indicator. On narrow screens, sorting appears in the wrapping header action row and the rounded tab strip directly precedes the content while its inner list remains horizontally scrollable. On larger screens, sorting remains beside the tabs. These are presentation-only details except for the documented admin analytics read.

The authenticated `/guide` (`How Cogito Works`) route is frontend-only. Its typed journey content is bundled with the web app, is role-filtered in the route UI, and adds no RPC procedure, request input, response output, or persistence contract. The responsive Selia hero, sticky desktop/horizontal mobile chapter index, collapsible step cards, and bold timing callouts are presentation-only. Student content covers account verification, referral welcome, contact privacy, Marks top-up and ledger, tutor discovery, private solo/group/series booking, cohort and masterclass enrollment, installments, cancellation, reports, referrals, achievements, and Knowledge Bank access. Tutor content covers invitation claim, profile review, availability, payout identity, private booking decisions, class assignments, absence notices, three-field reports, earnings, and payout history. Admin content covers dashboard analytics, booking overrides, rooms, support tickets, tutor onboarding, class studio and lifecycle, payments and refunds, tutor payouts, economy activation, referrals and KOL settlement, achievement moderation, report correction, competition catalog, Knowledge Bank and calendar content, FAQ, activities, blog, admin access, and audit history. The callouts restate existing 7-day, 12-hour, 24-hour, 15-minute, 20% cancellation, 3-day postponement, 600-character report, meeting-retry, 35-Mark unlock, and support-SLA rules.

The global route pending loader is also presentation-only. It composes the local Selia `Spinner` with a token-based loading ring and label for route, onboarding, and auth loading states, adding no RPC procedure, request input, response output, or persistence contract.

The authenticated shell's Light/Dark/System theme menu and its `D` keyboard shortcut are frontend-only. Pressing `D` outside editable fields toggles the rendered light/dark mode through `next-themes`; it adds no RPC procedure, request input, response output, or persistence contract.

The shared empty-state presentation is also frontend-only. Empty collections, filtered no-match results, and embedded no-data sections are rendered by `apps/web/src/components/empty-state.tsx` with density and tone variants; this changes no RPC procedure, request input, response output, or persistence contract.

The browser-native control refactor is presentation-only: Selia `Textarea`, `NumberField`, `DatePicker`, and minute-level time controls do not add or change an RPC procedure, input schema, output shape, or persistence contract. This includes the Tutor Payouts custom report range, whose start/end values still map to the existing ISO date filters. Shared text-entry controls use an explicit 16px font size below the `lg` breakpoint to prevent mobile focus zoom, then use the tokenized `text-base` size from `lg` upward. The availability range separator is visual only; time suggestions may render wider than their compact input, and modality triggers preserve their icon-label row without changing the weekly range payload. Portal-based date and select popups render above dialog layers so modal forms remain interactive.

## Authenticated Editorial Content (`content.*`)

Sanity is queried only by the API server. The browser receives normalized content through protected procedures; Knowledge Bank asset URLs are intentionally omitted from list responses.

### `content.listCompetitions`

- **Auth:** Protected
- **Input:** None
- **Output:** `[{ id, title, description, location, categories: [{ id, name, coreCategory }], educationLevels, startDate, endDate, scale, organizer, registrationDeadline, registrationLink, socialMediaLink }]`
- **Description:** Returns published competition calendar entries with English projections for every authenticated role. The app route is `GET /calendar` in the SPA; the read-only UI presents the data in month and flat 30-day agenda-list views and opens a responsive details drawer with an upper-right close control, without changing this API contract. The agenda list includes each competition overlapping the selected period once and orders entries by first event date. The route uses a contained viewport layout so the calendar body handles vertical scrolling and the month grid handles horizontal scrolling. Month-view multi-day events retain a stable vertical lane within each week, with lanes reused only after an event ends. The month view keeps the normal grid visible when the selected month has no events; the page-level empty state still applies when no competitions are returned at all and keeps its calendar glyph in the Cogito orange accent.

### `content.listStudentResources`

- **Auth:** Protected (student, tutor, or admin)
- **Input:** None
- **Output:** `{ items: [{ id, title, description, category }], access: { eligible, balance, threshold, overrideExpiresAt? } }`
- **Description:** Returns published Knowledge Bank metadata for the authenticated `/knowledge-bank` app route. Students must meet the 35-Mark total-balance threshold (held Marks count toward eligibility), unless they have an active admin grant; below both conditions, `items` is empty and the access state explains the lock. Tutors and admins are eligible regardless of wallet balance. `overrideExpiresAt` is returned only while a student grant is active. `category` remains the Sanity slug in the API response; the web UI maps known slugs and title-cases hyphenated or underscored slugs for display while retaining the raw value for filtering. Preview presentation is frontend-only: an unsandboxed native PDF iframe opens in a bottom drawer on mobile and a right-side drawer on desktop.

### `GET /content/knowledge-bank/:resourceId/file`

- **Auth:** Student with current total balance at or above the threshold or an active admin grant, Tutor, or Admin
- **Input:** `resourceId` path parameter
- **Output:** Streamed Sanity file, normally `application/pdf`
- **Description:** Revalidates the student/tutor/admin role and Knowledge Bank eligibility, resolves the asset server-side, and streams it with `Cache-Control: private, no-store`. Its CSP permits framing only from configured app origin for the PDF preview; the production web CSP also allows the API origin in `frame-src`, while other API routes remain non-frameable. Tutors and admins bypass the student wallet threshold; students with an unexpired admin grant bypass it until the stored expiry timestamp. This is an Elysia file route, not an oRPC procedure.

### Verification

Backend test/coverage results may be reused on frontend-only PR follow-ups
when the merged-tree fingerprint matches a successful CI proof in the same PR.
The stable `Test + Coverage` check links the original run; missing proof, lookup
errors or manual dispatch run the full suite. This changes CI execution only;
RPC paths/envelopes and coverage thresholds are unchanged. See `RUNBOOK.md`.

CI runs one lcov-producing API integration/unit suite together with the env,
auth, and database package tests, followed by the server suite in a separate
process because its webhook test uses `mock.module`. The previous duplicate
uninstrumented API pass is intentionally omitted. Pull-request typecheck and
build jobs use Turbo `--affected` with full history; manual runs use the full
graph. The coverage gate requires 100% coverage for `packages/api` lines,
overall lines, functions, and branches; a file set with no instrumented
branches is reported as 100% for that metric. Coverage is reported from the
same lcov artifact used by `.github/scripts/coverage-comment.ts`, and a
coverage test-command failure is propagated after the comment/gate step. Its
PR output uses blank-line-separated Markdown blocks so GitHub renders the
summary and per-file sections as tables.

### Auth Levels

| Level       | Description                                           |
| ----------- | ----------------------------------------------------- |
| `public`    | No auth required                                      |
| `protected` | Requires authenticated session                        |
| `student`   | Requires authenticated session with `role: "student"` |
| `admin`     | Requires authenticated session with `role: "admin"`   |
| `tutor`     | Requires authenticated session with `role: "tutor"`   |

---

## System

### `healthCheck`

- **Auth:** Public
- **Input:** None
- **Output:** `"OK"`
- **Description:** Returns OK if server is running

### `GET /health`

Production CD verifies this endpoint's `version` against the target commit after invoking the configured Coolify deployment webhook. The CI/CD implementation is restored to its last known successful `bb1ccb9a` state; the VPS runner does not pull application images itself.

- **Auth:** Public
- **Input:** None
- **Output:** `{ status: "ok" | "degraded" | "error", checks: { database, redis, scheduler?, dlq }, dlqDepth, timestamp, version }`
- **Description:** Readiness + alerting probe. `database` (SELECT 1 <1s),
  `redis` (ping <1s), and `scheduler` (Redis reachability — the BullMQ
  jobs ride the same Redis) feed the overall status (`degraded`→503,
  `error`→503). `checks.dlq` + `dlqDepth` are **alert-only** and never flip
  the overall status. `dlqDepth` counts **fresh** DLQ failures only: entries
  in the `cogito:dlq` ledger whose `failedAt` (epoch ms, stamped at push
  time since 2026-08-31) is within the freshness window — `DLQ_FRESH_WINDOW_MS`
  (24h default, overridable via the `DLQ_FRESH_WINDOW_HOURS` env var, invalid
  values fall back to 24h). Ledger entries without `failedAt` (the
  pre-2026-08-31 ledger) and non-JSON entries are treated as stale and never
  count, so a stale list no longer trips the monitor forever; the full
  ledger stays in Redis for inspection. `dlqDepth === -1` means depth could
  not be determined (Redis unreachable during the check). `version` is the
  deployed image sha (`GIT_SHA`, `"dev"` when unset) and the CD pipeline
  polls until it matches the merged commit.

### `GET /metrics`

- **Auth:** Bearer `METRICS_TOKEN` (`Authorization: Bearer <token>`).
  Missing/incorrect token → `401 Unauthorized`; unset `METRICS_TOKEN` → `404`.
- **Output:** Prometheus text exposition (`Content-Type: text/plain; version=0.0.4`)
- **Description:** Scraped by Prometheus every 15s (Bearer from the vault).
  Emits `http_requests_total{path,method,status,instance}` (counter),
  `http_request_duration_ms_bucket/sum/count{path,method,status,instance,le}`
  (histogram, ms buckets `5…10000` + `+Inf`), `dlq_fresh_depth{instance}`
  (gauge — fresh DLQ failures within the freshness window, `-1` when unknown),
  and `breaker_state{name,instance}` (gauge — `0`=closed, `1`=half-open,
  `2`=open per Redis-backed circuit breaker), and `app_info{version,instance}`
  (gauge — always `1`, `version` is the deployed `GIT_SHA` or `"dev"`).
  Every series carries
  `instance="single"`: the endpoint reports this process only; aggregating
  across replicas is an explicit multi-replica follow-up, not solved here.

---

## Auth (`auth.*`)

### `auth.me`

- **Auth:** Protected
- **Input:** None
- **Output:** `{ user, profile, tutorProfile?, wallet }`
- **Description:** Returns current user with profile and wallet (lazily creates wallet)

The auth endpoints do not grandfather existing users by changing `emailVerified`. The web sign-in handoff applies the same verification requirement to new and legacy unverified users; the OTP is requested through Better Auth's `/api/auth/email-otp/send-verification-otp` endpoint and completed through `/api/auth/email-otp/verify-email`.

The default web post-login destination is role- and onboarding-aware. A tutor
without a profile, or with `draft`/`changes_requested` onboarding status, goes
to `/profile`; a tutor whose onboarding has moved into review, approval,
publication, or suspension goes to `/dashboard`. Admins and students default to
`/dashboard`. A validated `redirect` query remains an explicit return path.
Email/password and Google sign-in carry the selected destination through
`/verify-email` when email verification is still required. This is frontend
routing behavior and does not add an RPC or persistence contract.

### `auth.getProfile`

- **Auth:** Protected
- **Input:** None
- **Output:** `StudentProfileRow`
- **Errors:** `NOT_FOUND` when the authenticated student has not created a profile row yet
- **Description:** Returns only the authenticated student's profile. The student `/profile` page uses this focused procedure and treats `NOT_FOUND` as an empty editable profile; the aggregate `auth.me` procedure remains available for role-aware surfaces that need wallet data.

### `auth.updateProfile`

- **Auth:** Protected
- **Input:** `{ phoneNumber?, schoolName?, gradeLevel?, parentName?, parentPhone?, parentEmail?, allowContactRequests? }`
- **Output:** `{ user, profile }`
- **Description:** Creates or updates the authenticated user's student profile fields
- **Account identity:** The student profile page also uses Better Auth `updateUser` to update the signed-in user's `name` and optional `image`; email remains read-only on this surface. The student UI selects a JPG/PNG/WebP file, crops it to a square in the browser through a circular drag/zoom editor, uploads the resulting JPEG through `upload.createUploadUrl`, and sends the returned `publicUrl` to Better Auth only when the account details are saved.

### `auth.searchStudents`

- **Auth:** Student (`studentProcedure` — tutors/admins get FORBIDDEN, F16)
- **Input:** `{ query, limit? }` (`query` 2–100 chars, `limit` 1–10 default 5)
- **Output:** `[{ id, name, image }]` — up to 10 students matching a name or email, excluding the requester
- **Description:** Student-only debounced lookup used by the group-booking invite UI. Email is accepted as a server-side search key but is never included in the result; the UI shows only the student's name and photo.

### `auth.deleteAccount`

- **Auth:** Student (`studentProcedure`; tutors/admins get FORBIDDEN)
- **Input:** `{ confirmEmail }` — must match the account's stored email
- **Output:** `{ deleted: true }`
- **Errors:** `BAD_REQUEST` for a mismatched email; `CONFLICT` when the account has bookings, payments, ledger/Marks history, academy enrollments, a saved friend/KOL referral choice, outbound referral activity, referral rewards, referral-semester usage, or Knowledge Bank grants it created; `FORBIDDEN` for non-student accounts
- **Description:** Permanently deletes a clean student account. The service locks the user row, re-checks the blocker set inside the transaction, removes the user's own unused friend referral code (a `restrict` FK), deletes the user row (auth, profile, wallet, notifications, and content rows cascade), and writes an `account_deleted` audit event. It then revokes every Better Auth session for the user from Redis and the database. The email becomes available for a new signup. Accounts with any financial, learning, or referral history are refused; the generic error deliberately does not enumerate which records exist, and there is no admin or support deletion path. Uploaded storage objects (for example, a profile photo) are not deleted by this flow yet.

---

## Contact (`contact.*`)

Contact exchange is deliberately a one-way, consent-based flow. It is available
only between eligible student participants of the same completed group booking;
tutors, admins, outsiders, absent participants, and incomplete bookings cannot
use these procedures. There is no direct-chat surface in this flow.

### `contact.listForBooking`

- **Auth:** Student
- **Input:** `{ bookingId }`
- **Output:** `{ bookingId, items: [{ userId, name, image, canRequest, request }] }`
- **Description:** Lists the other eligible student participants with a safe identity projection. `request` is `null` until a request exists; its projection contains `{ id, direction, status, message, emailShared, email, createdAt, respondedAt }`. `email` is always `null` for incoming requests and pending/declined requests. It is populated only for the requester after the recipient explicitly chooses `accept_share_email`. Phone numbers and chat messages are not exposed.

### `contact.request`

- **Auth:** Student
- **Input:** `{ bookingId, recipientId, message? }` (`message` max 200 characters)
- **Output:** `{ bookingId, userId, request }`
- **Description:** Creates one request to an eligible peer from a completed shared booking. The recipient's `allowContactRequests` profile setting is checked server-side. The recipient receives an in-app notification containing only the requester's name, optional note, and request/booking IDs; no email is copied to notification metadata, notification bodies, or email dispatch.
- **Errors:** `NOT_FOUND` when the booking or viewer is not available, `BAD_REQUEST` when the booking is incomplete, the peer is not eligible, or the recipient has opted out, `CONFLICT` when a request already exists

### `contact.respond`

- **Auth:** Student (the request recipient only)
- **Input:** `{ requestId, decision }`, where `decision` is `accept_share_email`, `accept_without_email`, or `decline`
- **Output:** `{ bookingId, userId, request }`
- **Description:** Applies the recipient's explicit decision. `accept_share_email` reveals the recipient's account email only to the original requester on a later contact read; `accept_without_email` records acceptance without disclosure; `decline` rejects the request. The recipient's response never returns their email through the incoming request projection.
- **Errors:** `FORBIDDEN` when a non-recipient responds, `NOT_FOUND` for an unknown/unavailable request, `BAD_REQUEST` when the booking is no longer completed or a participant is no longer eligible, `CONFLICT` for an already-answered request

---

## Password Reset (Better Auth — `/api/auth/*`)

Not part of the oRPC namespace. Mounted under `/api/auth` on the Elysia server.

### `POST /api/auth/request-password-reset`

- **Auth:** Public
- **Input:** `{ email, redirectTo? }`
- **Output:** `200 { status: true }` — identical for known and unknown emails (no enumeration)
- **Description:** Sends a reset email (category `auth`, via `setAuthEmailSender`). Link = `{BETTER_AUTH_URL}/reset-password/{token}?callbackURL={redirectTo}`. Rate-limited (10/min per IP, same limiter as other auth endpoints). Token valid 1 hour.

### `GET /api/auth/reset-password/{token}`

- **Auth:** Public
- **Description:** Validates token, redirects to `callbackURL?token=<token>` or `callbackURL?error=INVALID_TOKEN`.

### `POST /api/auth/reset-password`

- **Auth:** Public
- **Input:** `{ newPassword, token }`
- **Description:** Sets new password. Revokes all existing sessions (`revokeSessionsOnPasswordReset: true`). Used tokens are invalidated (replay fails).

### Frontend routes

- `/forgot-password` — email request form (always shows success state after submit)
- `/reset-password` — token entry + new password form; renders invalid/expired state on `error=INVALID_TOKEN`

## Pre-account email signup verification (REQ-AUTH-01)

These Better Auth HTTP endpoints are mounted on the API under `/api/auth`; they
are not oRPC procedures. A public account is created only after the signup OTP
is valid for the submitted email and signup attempt.
The custom signup, OTP-send, and outcome POST routes require an allowed browser
`Origin` or `Referer` under the configured frontend-origin policy. Better
Auth's email-OTP plugin has `disableSignUp: true`; its sign-in OTP routes cannot
send a code to or create an unknown account.

### `POST /api/auth/sign-up/email-otp`

- **Auth:** Public
- **Input:** `{ email, signupAttemptId }`, where `signupAttemptId` is a client-generated UUID
- **Output:** `200 { ok: true, signupAttemptId, resendAfterSeconds: 60 }`
- **Errors:** `400` for an invalid email or attempt ID; `403` for a missing or untrusted browser origin; `429` during the 60-second per-email cooldown (includes `Retry-After` and `retryAfterSeconds`, plus the attempt ID only when it matches the caller's submitted ID); `502` when the mail provider fails
- **Behavior:** Commits the proof and cooldown in a short transaction, then sends a six-digit code that expires in five minutes outside the transaction and email lock. If delivery fails, the server deletes only the proof row created by that request and returns an inline error. Resend after the cooldown replaces the stored proof and invalidates the previous code. Three incorrect submissions exhaust the attempt. The OTP is stored as an HMAC digest in the existing Better Auth `verification` table. Auth routes share a 10-request/minute/IP bucket across canonical, percent-encoded, repeatedly encoded, case-varied, and trailing-slash path forms. The browser stores only its per-address attempt ID in session storage; changing email clears the visible code and proof state, and returning to that address can recover the same attempt through its cooldown response.

### `POST /api/auth/sign-up/email`

- **Auth:** Public; the normal email/password sign-in and session response is preserved
- **Input:** `{ name, email, password, signupAttemptId, otp }`
- **Output:** The Better Auth signup response with the newly created user and session on success
- **Errors:** `400` without proof or with an incorrect/expired code; `403` for a missing or untrusted browser origin; `409` for an existing account or already-completed attempt; `429` after three incorrect codes; otherwise the underlying Better Auth create error
- **Behavior:** Raw signup without both proof fields fails. Account creation, proof consumption, and the attempt outcome record commit in one PostgreSQL transaction; a failed create rolls back and leaves the proof usable until expiry or resend. Concurrent requests for the same email/attempt can create at most one account and one welcome-email attempt. After commit, the browser establishes the returned session as with existing sign-in flows.

### `POST /api/auth/sign-up/email-outcome`

- **Auth:** Public
- **Input:** `{ email, signupAttemptId }`
- **Output:** `{ created: boolean }`
- **Errors:** `403` for a missing or untrusted browser origin
- **Behavior:** Returns `true` only for the completed attempt bound to the exact normalized email. The result record expires after 24 hours; a cooldown response never discloses a different caller's attempt ID. The web client checks this endpoint after a network-uncertain signup response and asks the user to sign in if the account committed without a browser session; it does not replay signup.

### Local test-only OTP capture

`GET /api/__test/auth/signup-otp?email=...` exists only when `NODE_ENV=test`
and the server is connected to loopback PostgreSQL database `cogito-test` on
port `6767` or `6768`. It also requires a loopback request peer and loopback
Host. The route reads an in-memory test capture; test signup mail is suppressed.
It is not registered for production or ordinary development and must not be
used to retrieve production OTPs.

---

## Admin (`admin.*`)

### `admin.getDashboardAnalytics`

- **Auth:** Admin
- **Input:** either `{ period?: "7d" | "30d" | "90d" }` (default `"30d"`) or `{ dateFrom: "YYYY-MM-DD", dateTo: "YYYY-MM-DD" }`; custom dates are inclusive WIB days, cannot be combined with `period`, are capped at 366 days, and reject impossible calendar dates
- **Output:** `{ period, periodStart, periodEnd, summary, businessSummary, bookingTrend, userTrend, stateBreakdown, modalityBreakdown, categoryBreakdown }`
- **Description:** Returns admin Business insights. Selected ranges use WIB calendar boundaries. Booking demand counts/trends use request creation dates and all states; no legacy pricing-engine breakdown is returned. `businessSummary.grossReceiptsIdr`, `refundedIdr` and `netReceiptsIdr` measure successful top-up receipts by `providerSuccessAt` and recorded refunds by their own creation date. A later full refund does not erase original gross receipts. `operationsSummary.delivered` measures settled service Marks and sessions/seat-sessions by scheduled delivery date, excluding cancellation penalties. `operationsSummary.upcoming` is a current confirmed-future snapshot split into funded/unfunded Marks and seat-sessions. `operationsSummary.tutorFees` reports earned IDR in the selected period and its current active paid/unpaid gross allocation. `asOf` timestamps snapshot facts; `unavailablePrivateRates` and `unavailablePaymentDates` identify excluded incomplete sources. No Marks-to-IDR value or profit is inferred. Accounts/wallet ownership and lifetime paid conversion are current snapshots; MAU/drop-off use auth-session activity. `stateBreakdown` is the live all-bookings state mix; missing trend days are zero-filled.
- **Funnel:** `funnel = { registeredStudents, bookedStudents, completedStudents, paidStudents }` contains raw counts for one period cohort, not lifetime totals. The cohort is the set of student accounts created in the selected WIB window. Registered is the cohort size; booked counts cohort members with a booking created in the window; completed counts cohort members whose booking is `completed`; paid counts cohort members with `providerSuccessAt` in the window and status `PAID`, `SETTLED`, or `REFUNDED`. The UI derives percentages against registered students and shows `—` when the base is zero. Later steps are subsets, so each percentage stays at or below 100%.
- **Supply vs demand:** `supplyDemand = [{ category, bookings, activeTutors }]` is the top 8 categories by bookings created in the period. `category` uses `booking.sessionTopic.categoryName` with an `Other` fallback. `activeTutors` counts approved/published tutor profiles whose selected child subject belongs to a parent `subject_category` with the same name, case-insensitive. Unmatched names return 0 so the UI can flag "No published tutor"; no taxonomy mapping is inferred.
- **Support SLA:** `operationalSla = { openTickets, breachedTickets, dueSoonTickets, asOf }` is a current snapshot independent of the period filter. It counts `support_ticket` rows with status `open` or `in_progress`; breached means `slaDeadline < now`, due soon means the deadline is within the next 4 hours. Booking escalation remains a separate queue and is not reimplemented here.

### `admin.listUsers`

- **Auth:** Admin
- **Input:** `{ limit?, offset?, query?, role? }` (`limit` default 50; `query` is trimmed and matches name, email, or user ID; `role` may be `student`, `tutor`, or `admin`)
- **Output:** `{ users: User[], total, limit, offset }`; each user also includes a nullable `studentProfile` object with `phoneNumber`, `schoolName`, `gradeLevel`, `parentName`, `parentPhone`, `parentEmail`, and `allowContactRequests`
- **Description:** Paginated user list for admin support workflows. Search and role filters narrow both the page and the `total`; the admin `/admin-students` directory requests `role: "student"` and uses the joined contact details to follow up with students.

### `admin.searchUsers`

- **RPC path:** `/rpc/admin/users/search`
- **Auth:** Admin
- **Input:** `{ query, limit?, role? }` (`query` is trimmed and must contain at least 2 characters; `limit` defaults to 10 and is capped at 20; `role` may be `student`, `tutor`, or `admin`)
- **Output:** `UserSearchResult[]` where each result is `{ id, name, email, image, role }`
- **Description:** Case-insensitive partial lookup for admin support workflows. Matches `name`, `email`, or `id`; exact email/ID matches are ranked first. Wildcard characters are treated literally. When supplied, `role` is filtered by the database before `limit`; without it, all roles remain eligible. The wallet lookup UI uses the selected result's `id` with `admin.getWallet` and `admin.listLedgerEntries`; the Knowledge Bank access form keeps its existing client-side student filter and uses the selected email for a grant.

### `admin.setRole`

- **Auth:** Admin
- **Input:** `{ userId, role, expectedRole }`
- **Output:** `{ user }`
- **Errors:** `USER_NOT_FOUND` (404), `LAST_ADMIN` (409), `OPTIMISTIC_LOCK` (409)
- **Description:** Changes user role; prevents removing last admin; optimistic lock via `expectedRole`

### `admin.getWallet`

- **Auth:** Admin
- **Input:** `{ userId }`
- **Output:** `{ id, totalBalance, heldBalance, availableBalance }`
- **Errors:** `WALLET_NOT_FOUND` (404)
- **Description:** Returns any user's Marks wallet (G9)

### `admin.listLedgerEntries`

- **Auth:** Admin
- **Input:** `{ walletId?|userId?, limit?, cursor?, bookingId?, entryType?, dateFrom?, dateTo? }` (`entryType` one of credit/hold/release/deduct/compensate_credit/compensate_deduct)
- **Output:** `{ items: LedgerEntry[], nextCursor }`
- **Errors:** `INVALID_LEDGER_FILTER` (400) — walletId and userId are mutually exclusive; exactly one required
- **Description:** Paginated ledger for any wallet, filterable by type, date range, or booking

### `admin.listPayments`

- **RPC path:** `/rpc/admin/payment/list`
- **Auth:** Admin
- **Input:** `{ limit?, cursor?, status?, userId?, query?, dateFrom?, dateTo? }` (`limit` 1–100, default 50; `status` one of `PENDING`/`PAID`/`SETTLED`/`FAILED`/`EXPIRED`/`REFUNDED`; `query` is trimmed, 2–100 characters, and matches user name, user email, or provider reference case-insensitively with `%`, `_`, and `\` treated literally; `dateFrom`/`dateTo` are ISO datetimes filtered against payment creation time)
- **Output:** `{ items: PaymentListItem[], nextCursor, total }`; each item is `{ id, userId, userName, userEmail, amountIdr, marks, status, provider, providerReference, purchaseLabel, createdAt, providerSuccessAt, providerRefundKind, providerRefundAmountIdr }`
- **Errors:** `INVALID_PAYMENT_FILTER` (400) — invalid ISO datetime or `dateFrom` after `dateTo`; `INVALID_PAYMENT_CURSOR` (400) — malformed cursor
- **Description:** Newest-first payment list ordered by `createdAt` and `id` descending. The composite cursor is `<createdAt ISO>~<id>`; `nextCursor` is returned only when another page exists. `total` counts every row matching the filters and ignores the cursor. Reads `payment_record` joined with `user` and makes no provider call. The admin Payments page uses the existing `adminBooking.adminRefund` procedure for its refund action.

### `admin.getTutorPayouts`

- **Auth:** Admin
- **Input:** `{ tutorId, dateFrom?, dateTo? }`
- **Output:** `{ completedSessions, totalMarks, cogitoTake, tutorPayout, tutorPayoutIdr }` (`tutorPayoutIdr` sums persisted fee-event honoraria plus the legacy snapshot fallback for sources without a fee event)
- **Errors:** `INVALID_LEDGER_FILTER` (400) — invalid date
- **Description:** Internal tutor payout summary. Persisted `tutor_session_fee` events are authoritative for recorded deliveries; legacy payout-eligible booking/session snapshots without an event, including explicit no-show eligibility, use the compatibility adapter. Event keys prevent fee-event/legacy double counting, including a completed series child whose parent is still scheduled. With no date filters this is all-time; use `admin.getPendingTutorPayouts` for the amount after the latest paid cutoff. New fee events use `earnedAt` for that cutoff, while legacy sources retain the existing completion-time/scheduled-time fallback. Payout report rows remain aggregate transfer headers; `admin.getTutorPayoutAllocations` returns the session-level sources recorded for new paid batches. Historical batches are not backfilled. `totalMarks` reports the internal split basis (`priceSnapshot.baseline`), so `totalMarks === cogitoTake + tutorPayout`; per-student rounding surpluses (`actualMarksPooled ≥ baseline`) are not included.

### `admin.getTutorPayoutReport`

- **HTTP:** `POST /rpc/admin/getTutorPayoutReport`
- **Auth:** Admin
- **Input:** `{ dateFrom?, dateTo? }` (ISO datetimes; both are optional)
- **Output:** `TutorPayoutReportRow[]`; rows include payout status, covered-session count, gross, saved tax status/rate/source/withholding, transfer fee, calculated net, actual amount/reference/proof, transfer-recorded actor/time, and reconciliation fields. New paid/void rows use saved tax and bank snapshots. Legacy aggregate rows retain nullable snapshots and never fall back to current identity/bank data; admin history labels absent coverage and tax snapshots as unavailable instead of showing numeric zero. The web workspace and monthly CSV render saved enum snapshots through human labels, so raw values such as `nik_only` or `default_nik_npwp` never appear.
- **Description:** Returns paid and void transfer history in the requested Asia/Jakarta date window plus each tutor's current unpaid summary. Current unpaid sessions remain visible outside the selected history window. NIK/NPWP and bank details are admin-only fields; this procedure requires the admin role.

### `admin.getPendingTutorPayouts`

- **Auth:** Admin
- **Input:** `{ tutorId }`
- **Output:** `{ completedSessions, totalMarks, cogitoTake, tutorPayout, tutorPayoutIdr, items, lastPaidAt }`; each `items[]` entry includes `{ sourceKey, sourceType, tutorSessionFeeId, bookingId, bookingNumber, bookingSessionId, bookingType, deliveryStatus, scheduledStartAt, earnedAt, grossHonorariumIdr, priceSnapshot }`.
- **Description:** Returns unpaid fee-event sources and the legacy compatibility summary. New source-based payouts are excluded through their per-session allocations; the historical cutoff applies only to true allocationless aggregate rows, including older T02 rows identified by their allocation records even when preview fields are NULL. Sources on a void payout with reconciliation required stay unavailable after its allocations are released. An allocationless legacy payout voided with transfer reconciliation required retains its cutoff until audited resolution, after which the prior paid legacy cutoff still applies. A prepared batch reserves its exact sources. Existing published tutors can continue teaching while tax identity is incomplete, but a new batch cannot be prepared until legal name and a 16-digit NIK are present.

### `admin.getTutorPayoutAllocations`

- **HTTP:** `POST /rpc/admin/getTutorPayoutAllocations`
- **Auth:** Admin
- **Input:** `{ payoutId }` (UUID string)
- **Output:** `{ detailsAvailable, items }`; each item includes the persisted fee/source identity, booking/session, delivery status, gross snapshot, and whether the allocation remains active or was released with a reason.
- **Description:** Returns the saved per-session allocations for a prepared, paid, or void payout. Historical aggregate-only rows return no items; the admin and tutor history views identify unavailable coverage and tax snapshots without inferring or fabricating historical detail.

### `admin.previewTutorPayout` and `admin.prepareTutorPayout`

- **HTTP:** `POST /rpc/admin/previewTutorPayout` and `POST /rpc/admin/prepareTutorPayout`
- **Auth:** Admin
- **Preview input:** `{ tutorId, sourceKeys }`; output includes a SHA-256 `previewVersion`, exact selected sources, current profile/config versions, tax snapshot, one transfer fee, saved destination fields, and net.
- **Prepare input:** `{ tutorId, sourceKeys, previewVersion, operationId }`; output is the immutable prepared payout header. `operationId` is a UUID idempotency key.
- **Description:** Preparation revalidates fee sources, tutor profile, bank destination, tax configuration and preview version in a transaction. It reserves the selected sources atomically; active allocations and tutor locks prevent two admins from reserving the same source. Tax is rounded to whole IDR from basis points; exact bank name `BCA` has no fee and other banks incur Rp2,500 once per batch. Negative net is rejected.

### `admin.recordTutorPayoutTransfer`

- **HTTP:** `POST /rpc/admin/recordTutorPayoutTransfer`
- **Auth:** Admin
- **Input:** `{ payoutId, previewVersion, actualAmountIdr, paidAt, reference?, proofUrl? }`; `proofUrl` must be HTTP(S).
- **Output:** Saved payout mutation result with actual amount/date/reference/proof and transfer-recorded actor/time.
- **Errors:** `PAYOUT_PREVIEW_STALE`, `PAYOUT_AMOUNT_MISMATCH`, `TUTOR_PAYOUT_STATE_INVALID`.
- **Description:** Records only an externally performed transfer. The actual amount must exactly equal the saved net. Current profile/rate/fee sources are revalidated before commit. Repeating the complete normalized transfer input for an already-paid row returns its saved result; conflicting replays are rejected without another audit or notification. The payout, audit, tutor notification and email outbox row commit together; this procedure does not execute a bank transfer.

### `admin.voidTutorPayout` and `admin.resolveTutorPayoutReconciliation`

- **HTTP:** `POST /rpc/admin/voidTutorPayout` and `POST /rpc/admin/resolveTutorPayoutReconciliation`
- **Auth:** Admin
- **Input:** `{ payoutId, reason }` for either procedure.
- **Output:** Saved payout mutation result.
- **Description:** Voiding preserves the payout, allocation and any external-transfer evidence while recording actor/time/reason. Allocations are released. If transfer evidence exists, the source fees stay blocked from repayment until an audited reconciliation resolution is recorded.

### Tutor tax defaults and overrides

- **HTTP:** `POST /rpc/admin/getTutorTaxConfig`, `/rpc/admin/updateTutorTaxConfig`, `/rpc/admin/setTutorTaxRateOverride`
- **Auth:** Admin
- **Inputs:** Update defaults with `{ expectedVersion, nikNpwpRateBps, nikOnlyRateBps, missingRateBps, reason }`; set/clear a tutor override with `{ tutorId, rateBps, reason }` (`rateBps: null` clears it).
- **Output:** Current versioned defaults or `{ tutorId, taxRateOverrideBps }`.
- **Description:** Defaults start at 250 bps (2.50%) for NIK+NPWP, 300 bps for NIK-only and missing identity. Admin changes and tutor-specific overrides require a reason and are audited. These configurable defaults are not legal validation; tax-adviser confirmation remains OPS01.

### Removed take-schedule procedures

`admin.getEconomySettings` and `admin.updateEconomySettings` are no longer registered. Use the V3 get/preview/save procedures described above. No compatibility alias is provided.

### `admin.listAcademyClasses`, `admin.getAcademyClass`, `admin.saveAcademyClassDraft`

- **RPC paths:** `/rpc/admin/listAcademyClasses`, `/rpc/admin/getAcademyClass`, `/rpc/admin/saveAcademyClassDraft`
- **Auth:** Admin
- **Inputs:** list `{ state?: "draft" | "published" | "postponed" | "cancelled" | "completed" }`; get `{ id }`; save uses a `kind`-discriminated class payload. Both kinds require `competitionId`, English `titleEn`/`descriptionEn`, `tutorFeeIdr`, `sessions[]`, and an audit `reason`. Cohort adds `minimumEnrollment`, `minimumCheckAt`, `fullRateMarks`, `halfRateMarks`, and `singleRateMarks`; masterclass adds `masterclassRateMarks` and must contain exactly one session. Each session has optional stable `id`, `capacity`, English title, optional Indonesian title/curriculum, ISO `startAt`/`endAt`, `mode` (`online` or `in_person`), `tutorId`, and `roomId` only for in-person delivery. Updates additionally require class `id` and `expectedVersion`.
- **Output:** Admin class/session rows with competition, tutor, and managed-room labels. Save returns the saved class and ordered sessions.
- **Admin view refresh:** The page combines separate published and postponed list results by class ID and keeps the highest-version record while those query snapshots refresh. This client-side rule does not change either RPC's input or output.
- **Rules:** New rows are drafts only. Competition must be active; each tutor must have a published profile that supports the mode; in-person sessions require an active room large enough for that session. Cohorts require English curriculum text, a minimum-check date before the first session, and non-overlapping sessions; masterclasses have exactly one session. Draft updates preserve submitted session IDs and use optimistic version checks; only drafts are editable. Create/update writes an audit entry with actor, reason, and before/after snapshot. Drafts are not public and do not reserve rooms.
- **Rate defaults:** Cohort full/half/single prices default to 20/22/25 Marks per session; tutor fee defaults to Rp400,000 per session in either delivery mode and is editable per class. Masterclasses default to 5 Marks and Rp300,000 tutor fee, also editable per class. Publication requires each session's fee snapshot to match the class fee; reassignment does not change it.
- **Errors:** `ACADEMY_CLASS_NOT_FOUND` (404); `ACADEMY_CLASS_VERSION_CONFLICT` and `ACADEMY_CLASS_STATE_CONFLICT` (409); invalid schedule/reference/class data (400).

### `admin.rescheduleClassSession`

- **RPC path:** `/rpc/admin/rescheduleClassSession`
- **Auth:** Admin
- **Input:** `{ sessionId, expectedVersion, startAt, endAt, reason }`; timestamps are ISO values and the session version must match.
- **Output:** Refreshed admin class/session rows.
- **Rules:** Changes one future scheduled session in a published/postponed class. Tutor, room, mode, capacity, and session fee stay fixed. Started, reported, earned, or completed sessions, no-op changes, conflicts, inactive/undersized rooms, a cohort first session at/before its minimum check, and starts that truncate an existing minimum-enrollment 72-hour exit are rejected. The transaction increments session/schedule versions, stores server notification/deadline timestamps, snapshots eligible funded/unfunded allocations, updates a pending installment due date tied to the session, queues the existing Meet job, writes audit, and notifies affected students/current tutor in-app. Meet provider work runs after commit through the durable retry job.

### `admin.reportTutorAbsence`, `admin.replaceAbsentClassTutor`

- **RPC paths:** `/rpc/admin/reportTutorAbsence` (tutor role), `/rpc/admin/replaceAbsentClassTutor` (admin role).
- **Inputs:** Notice `{ sessionId, requestKey, reason }`; replacement `{ sessionId, expectedVersion, replacementTutorId, reason }`.
- **Output:** Notice record with server `reportedAt`, scheduled-start snapshot and `late`; replacement returns the refreshed admin class/session.
- **Rules:** A tutor may report only for the current assignment on a scheduled session in a published/postponed class, including after scheduled end if the session is not completed. Same request key/reason replays idempotently for that assignment. `late` is strictly less than 24 hours before scheduled start; exact 24 hours is on time. Notices retain assignment-version history. Admin same-time replacement may recover with or without a notice; it validates published tutor, mode, capacity and schedule conflicts, rejects report/earned-fee sessions, and changes neither schedule, class fee, nor student allocations. It increments session version, requeues the existing stable meeting event, replaces its tutor attendee and notifies current tutors/students in-app. It creates no new exit window; an existing ordinary-reschedule window stays tied to its schedule-change version.

### `admin.publishAcademyClass`, `admin.retryAcademyClassMeetings`

- **RPC paths:** `/rpc/admin/publishAcademyClass`, `/rpc/admin/retryAcademyClassMeetings`
- **Auth:** Admin
- **Inputs:** Publish `{ id, expectedVersion, reason }`; retry `{ id, reason }`.
- **Output:** Updated admin class/session rows, including per-online-session meeting status for admin reads.
- **Publish rules:** Publication locks and version-checks the draft, then takes the competition-catalog lock, sorted tutor locks, and sorted room locks before rereading current references under row locks. It revalidates active competition ancestry, published tutor assignment and delivery mode, approved flat tutor fee, future schedule, managed room capacity, and overlap against active bookings and other published classes. Catalog archive, tutor status changes, and room update/deactivation coordinate through the matching locks. One online-session meeting job is inserted with publication and audit writes in the same transaction; in-person sessions use managed rooms and do not create Meet work. Assigned tutors receive one deduplicated schedule notification each.
- **Meeting retry rules:** Provider work runs after publication commits and uses durable per-session jobs, a lease, exponential retries, and stable Google event IDs. If Google accepted an event but has not generated its Meet URL, the job remains failed/retryable with that event ID; retry fetches the same event rather than inserting another. A manual fallback is not reported ready. Repeated/concurrent publication cannot add duplicate jobs or notifications. Admin retry queues failed jobs; scheduled retries continue automatically. Test mode injects a controlled local adapter and never calls Google.
- **Enrollment:** Student checkout is a separate T05 API/UI slice described below; class publishing remains an admin-only operation.

### `classes.list`, `classes.get`

- **RPC paths:** `/rpc/classes/list`, `/rpc/classes/get`
- **Auth:** Public read
- **Inputs:** `list` has no input; `get` accepts `{ id }`.
- **Output:** Published class catalog fields, current published cohort/masterclass rates, competition and parent names, ordered sessions, schedule/mode/curriculum, session lifecycle state, and tutor display name. The DTO excludes tutor IDs/account data, IDR tutor fees/payout/tax data, meeting/room details, audit/version fields, and student roster data.
- **Rules:** The list filters to `published`; detail returns not found for missing or unpublished classes. Enrollment data is never included in this public read contract.

### `classes.getAdminClassEnrollments`, `classes.getAdminClassEnrollmentSummaries`

- **RPC paths:** `/rpc/classes/getAdminClassEnrollments`, `/rpc/classes/getAdminClassEnrollmentSummaries`
- **Auth:** Admin
- **Inputs:** `getAdminClassEnrollments` requires `{ classId }`; `getAdminClassEnrollmentSummaries` takes no input.
- **Output:** `getAdminClassEnrollments` returns the class kind, aggregate capacity and `seatsBooked`, distinct `activeStudents` and `pendingCheckouts`, per-session `bookedSeats`/`fundedSeats`, and one row per enrollment with student name/email, plan, state, session count, total/funded/spent Marks, held session IDs, registration time, and nullable checkout expiry. `getAdminClassEnrollmentSummaries` returns the same aggregate counts plus `capacity` for every class.
- **Counting rules:** Held seats are allocations in `checkout_reserved`, `unfunded_reserved`, or `funded` for `active` or `checkout_pending` enrollments; released allocations and expired/cancelled enrollments do not count toward seats. Active and pending student counts come from enrollment state, so a student whose seat was released remains visible as an active registration. Expired and cancelled enrollments stay in the roster for support history. This is an admin-only read model; it adds no student-facing field or mutation.

### `classes.getMyEnrollments`, `classes.createEnrollment`

- **RPC paths:** `/rpc/classes/getMyEnrollments`, `/rpc/classes/createEnrollment`
- **Auth:** `getMyEnrollments` requires the signed-in student role. `createEnrollment` requires a verified student. Tutors, admins and other students cannot read or mutate another student's enrollment.
- **Inputs:** Read `{ classId }`. Create `{ classId, requestKey, plan: "full" | "half" | "single" | "masterclass", sessionId? }`; `requestKey` is a UUID scoped to the student. A single plan requires one eligible `sessionId`; other plans select the eligible sessions on the server.
- **Output:** Read returns `{ classId, eligibleSessions, enrollments }`, scoped to the caller. Each eligible session reports `seatsAvailable` and `alreadyEntitled`; each enrollment returns its plan/state, immutable quote totals, installment summaries and per-session allocation balances. Allocation rows include nullable `scheduleChangeVersion`, `scheduleChangeNotifiedAt`, and `scheduleChangeExitUntil` only while that active allocation's session is scheduled and the current window applies. Create returns the same enrollment summary plus `outcome: "confirmed" | "checkout_pending" | "already_exists"`, wallet `availableMarks` and `shortfallMarks`.
- **Rules:** Create uses current published rates and snapshots selected future scheduled session IDs and per-session rates. Cohort full holds every selected session at the full rate; half splits remaining count with ceil/floor, charging the first half now and reserving the second half without Marks until its due session; single reserves one selected session. A masterclass requires its one scheduled session. A pending checkout reserves all selected seats for 15 minutes. The request key makes retries return the original enrollment without another hold. Active entitlements cannot be switched to another plan; after a missed half deadline, rejoin is a new quote for future sessions only.

### `classes.quoteChangedSessionCancellation`, `classes.confirmChangedSessionCancellation`

- **RPC paths:** `/rpc/classes/quoteChangedSessionCancellation`, `/rpc/classes/confirmChangedSessionCancellation`
- **Auth:** Signed-in student; enrollment ownership is checked in the service.
- **Inputs:** Quote `{ enrollmentId, sessionId, scheduleChangeVersion }`; confirmation adds `{ requestKey, quoteVersion }`.
- **Output:** `{ enrollmentId, sessionId, scheduleChangeVersion, notifiedAt, exitUntil, refundableMarks, fundingState, quoteVersion }`.
- **Rules:** Confirmation must occur strictly before `min(notifiedAt +24 hours, new session start)`, for the exact change version and allocation snapshotted as active at notification. The transaction rechecks version, deadline, session delivery/report/earned state and amount, and stores one idempotent receipt. Funded remaining Marks return through a per-allocation ledger event; an unfunded reservation returns zero Marks and only reduces/releases its own unpaid installment slice. Other sessions/installments, cash, and earned fees are untouched. A later actual schedule change opens a new window for then-active allocations; a same-time tutor replacement does not.

### `classes.completeCheckout`, `classes.paySecondInstallment`

- **RPC paths:** `/rpc/classes/completeCheckout`, `/rpc/classes/paySecondInstallment`
- **Auth:** Verified student; both operations verify enrollment ownership in the service.
- **Inputs:** `{ enrollmentId }`.
- **Output:** `{ enrollment, outcome, availableMarks, shortfallMarks }`; checkout/payment outcomes are `funded`, `checkout_pending`, `defaulted`, `expired` or `insufficient`.
- **Rules:** Checkout holds the first installment from the current wallet inside the seat-allocation transaction. Insufficient balance leaves the checkout pending and returns the shortfall without a partial hold. The second installment uses the saved rate and due session; duplicate calls after funding are no-ops. At the due session start, an unpaid installment defaults and releases only its unfunded future reservations; missed sessions are not charged. Reminder jobs are idempotent and skip historical notices for late joiners.

### `classes.createTopUpQuote`, `classes.purchaseTopUp`

- **RPC paths:** `/rpc/classes/createTopUpQuote`, `/rpc/classes/purchaseTopUp`
- **Auth:** Verified student; both operations verify ownership of the associated enrollment/installment or attempt.
- **Inputs:** Quote `{ enrollmentId, ordinal: 1 | 2, requestKey }`; purchase `{ attemptId, choice: "package" | "custom" | "recommended" }`.
- **Output:** Quote returns the existing V3 top-up quote fields plus a stable `attemptId`, immutable requested shortfall Marks, quote ID, revision and expiry. Purchase returns payment ID, nullable checkout URL, status and recovery state.
- **Rules:** An attempt is keyed to one installment and request key; its shortfall amount and payment quote identity cannot be replaced on retry. The student's top-up completion credits the wallet through the existing payment flow. It does not extend an expired class seat reservation or promise re-enrollment.

### `classes.submitSessionReport`

- **RPC path:** `/rpc/classes/submitSessionReport` (oRPC procedure key `classes.submitSessionReport`)
- **OpenAPI route:** `/classes/sessions/report/submit`
- **Auth:** Signed-in tutor or admin. A tutor must be the session's assigned delivery tutor; an admin must provide `adminReason`.
- **Input:** `{ classId, sessionId, expectedVersion, requestKey, deliveryConfirmed: true, feedback: { discussion, strengths, improvements }, adminReason? }`. Both IDs and `requestKey` are UUIDs. Each feedback field uses the shared normalized bullet input and is limited to 600 Unicode code points.
- **Output:** `{ id, sessionId, version, discussion, strengths, improvements, createdAt, updatedAt }`.
- **Rules:** Submit the first report only for a scheduled session after `endAt`, with `expectedVersion: 0`. A retained past session on a cancelled class may still be reported; a cancelled session cannot. The transaction saves the report and immutable revision, deducts only each funded allocation's remaining Marks, creates the fixed session tutor fee only when at least one funded allocation is chargeable, completes the session, and writes audit/notifications atomically. A zero-chargeable-seat report has no earned-fee event. Corrections require the current report version, append a revision and audit record, and never repeat deductions or fees. Admin correction requires a reason and notifies the tutor. Reusing a request key with different content or submitting a stale version returns a conflict; an identical replay has no economic effect.

### `classes.listSessionReports`

- **RPC path:** `/rpc/classes/listSessionReports` (oRPC procedure key `classes.listSessionReports`)
- **OpenAPI route:** `/classes/sessions/reports/list`
- **Auth:** Signed-in admin, tutor, or student. Tutors see assigned sessions; students see only sessions where they hold a funded seat; admins can list all class sessions. Tutor results exclude draft sessions, so pre-publication assignments stay hidden until the class is published.
- **Input:** `{ classId?, includeUnreported? }`. Students normally receive only sessions with a report; `includeUnreported: true` also returns their funded scheduled sessions for enrollment-guarded meeting access. The class detail uses this flag; the report workspace does not.
- **Output:** Ordered session rows containing class/session titles and IDs, class kind, class description, curriculum, sequence, schedule, mode, state, and a nullable report with its version and three feedback fields. `meeting` (`{ status, meetingUrl }`, URL only once created) and `room` (`{ name, location }`) are returned to every role for sessions the caller may access, including a funded student seat. A student without a funded allocation receives no row.
  `settlement` is `{ deductedMarks, tutorFeeIdr, settled }` for tutors/admins and `null` for students; before submission it previews the remaining funded-Mark deduction and fee, and after settlement it reflects persisted values.
- **Privacy:** The DTO contains no student identity/roster. A released/unfunded seat does not grant session or meeting access; funded students retain access to a report after settlement spends the allocation. Admins can read all sessions.
- **Reminder behavior:** For an ended, still-scheduled cohort or masterclass session with no report, the existing scheduler sends a deduplicated action notification and email to the assigned tutor at `endAt` and once per 24 elapsed hours while the report remains pending. Catch-up queues only the current due period. A cancelled parent class remains eligible for a retained past session while that session is still scheduled; a cancelled/completed session, completed class, or submitted report stops reminders. The private action link opens `/class-reports`; the reminder does not change delivery or financial state, and no-show expiry alone does not complete a session. The same one-minute scheduler also runs the solo/group/series report-reminder worker: one identity per solo/group booking or series child, assigned-tutor-only notification and email, due at session end and every 24 elapsed hours, with current-period catch-up and a 100-candidate pass limit. Booking and child locks recheck tutor, schedule, report and state before the atomic notification/outbox write. A volatile keyset cursor rotates past failed candidates and resets on process restart; only the pagination key normalizes timestamps to milliseconds; SQL eligibility, current-period selection, and locked schedule fingerprints retain full stored timestamp precision. Separate scheduler counters are `bookingReportRemindersQueued` and `bookingReportRemindersFailed`. The existing global report scan runs in the shared one-minute job alongside second-installment reminders; its `reportRemindersQueued`/`reportRemindersFailed` counters remain separate from installment `remindersQueued`.

## Admin Audit Log (`admin.listAuditLogs`)

Read-only access to recorded audit entries. There is no mutation endpoint, and
the audit writer is unchanged.

### `admin.listAuditLogs`

- **RPC path:** `/rpc/admin/audit/list`
- **Auth:** Admin
- **Input:** `{ limit?: 1..100 = 50, cursor?, action?, targetType?, targetId?, actorId?, dateFrom?, dateTo? }`; text filters are trimmed and limited to 100 characters, and `dateFrom`/`dateTo` are ISO datetimes with an offset
- **Output:** `{ items: Array<{ id, actorId, actorName, actorEmail, actorType, action, targetType, targetId, beforeState, afterState, details, createdAt }>, nextCursor: string | null }`
- **Errors:** `INVALID_AUDIT_DATE_RANGE` (400) when `dateFrom` is after `dateTo`; `INVALID_AUDIT_CURSOR` (400) for a malformed cursor
- **Description:** Lists audit entries newest first by `createdAt` then `id`. `action` and `targetType` are case-insensitive partial matches with `%`, `_`, and `\` treated literally; `targetId` and `actorId` are exact matches. Actor name and email come from a left join, so both are `null` after the user account is deleted. `nextCursor` uses the form `"<createdAt ISO>~<id>"` and appears only when another page exists. The admin page is `/admin-audit`.

---

## Admin Knowledge Bank Access (`adminKnowledgeBank.*`)

All routes are admin-only. Each student has at most one live grant; the expiry
is checked at read time rather than by a scheduled cleanup job.

### `adminKnowledgeBank.list`

- **RPC path:** `/rpc/admin/knowledge-bank/access/list`
- **Auth:** Admin
- **Input:** `{ search?, status?: "all" | "active" | "expired" }`
- **Output:** `KnowledgeBankAccessView[]`, where each item is `{ id, userId, studentName, studentEmail, expiresAt, note, createdAt, updatedAt, status }`
- **Description:** Lists temporary student grants, optionally filtering by student name/email and active/expired status. The admin page is `/admin-knowledge-bank`.

### `adminKnowledgeBank.create`

- **RPC path:** `/rpc/admin/knowledge-bank/access/create`
- **Auth:** Admin
- **Input:** `{ email, expiresAt, note? }`; `expiresAt` is an ISO datetime in the future and `note` is limited to 500 characters
- **Output:** `KnowledgeBankAccessView`
- **Errors:** `STUDENT_NOT_FOUND` (404), `TARGET_USER_NOT_STUDENT` (400), `KNOWLEDGE_BANK_ACCESS_GRANT_ALREADY_EXISTS` (409), `INVALID_KNOWLEDGE_BANK_ACCESS_EXPIRY` (400)
- **Description:** Finds the account case-insensitively by email and creates a temporary Knowledge Bank exception only for a student. The admin web form normally supplies this email from a selected `admin.searchUsers` result. Creation is audit-logged.

### `adminKnowledgeBank.update`

- **RPC path:** `/rpc/admin/knowledge-bank/access/update`
- **Auth:** Admin
- **Input:** `{ id, expiresAt, note? }`; `expiresAt` must remain in the future
- **Output:** `KnowledgeBankAccessView`
- **Errors:** `KNOWLEDGE_BANK_ACCESS_GRANT_NOT_FOUND` (404), `INVALID_KNOWLEDGE_BANK_ACCESS_EXPIRY` (400)
- **Description:** Changes the expiry and note while keeping the student identity fixed. The before/after values are audit-logged.

### `adminKnowledgeBank.remove`

- **RPC path:** `/rpc/admin/knowledge-bank/access/remove`
- **Auth:** Admin
- **Input:** `{ id }`
- **Output:** `null`
- **Errors:** `KNOWLEDGE_BANK_ACCESS_GRANT_NOT_FOUND` (404)
- **Description:** Removes the live exception immediately. The removal is audit-logged so the historical decision remains available to operators.

---

## Admin Mark Packages (`adminMarkPackage.*`)

All routes are admin-only. Package `code` is the stable business key used by
`payment.createPurchase`; it cannot be changed after creation.

### `adminMarkPackage.list`

- **RPC path:** `/rpc/admin/mark-packages/list`
- **Auth:** Admin
- **Input:** None
- **Output:** `MarkPackage[]` (includes inactive packages)
- **Description:** Lists the full mark-package catalog for administration, ordered by Marks and code.

### `adminMarkPackage.create`

- **RPC path:** `/rpc/admin/mark-packages/create`
- **Auth:** Admin
- **Input:** `{ code, name, marks, priceIdr, isActive? }`; `code` is a lowercase slug and `isActive` defaults to `true`
- **Output:** `MarkPackage`
- **Errors:** `MARK_PACKAGE_CODE_CONFLICT` (409)
- **Description:** Creates a package with an application-generated UUID id. The package is immediately available for purchase when active.

### `adminMarkPackage.update`

- **RPC path:** `/rpc/admin/mark-packages/update`
- **Auth:** Admin
- **Input:** `{ id, name, marks, priceIdr }`
- **Output:** `MarkPackage`
- **Errors:** `MARK_PACKAGE_NOT_FOUND` (404)
- **Description:** Updates display name, Marks, and IDR price. The package code remains immutable so existing purchase clients and payment records remain valid.

### `adminMarkPackage.setActive`

- **RPC path:** `/rpc/admin/mark-packages/set-active`
- **Auth:** Admin
- **Input:** `{ id, isActive }`
- **Output:** `MarkPackage`
- **Errors:** `MARK_PACKAGE_NOT_FOUND` (404)
- **Description:** Activates or deactivates a package without deleting it. Inactive packages are omitted from `wallet.listPackages`; an unchanged active state is a no-op.

---

## Admin Tutor (`adminTutor.*`)

### `adminTutor.inspectInvitee`

- **Auth:** Admin
- **Input:** `{ email }`
- **Output:** `{ exists, email, name, role, providers, hasGoogle, hasPassword }`
- **Description:** Checks whether an invite email already belongs to a Better Auth user and reports linked authentication providers for clear admin guidance

### `adminTutor.createInvite`

- **Auth:** Admin
- **Input:** `{ email, displayName, internalNotes? }`
- **Output:** `{ invite }`
- **Description:** Creates a tutor invite with a unique token and sends the branded tutor-onboarding email with an account-email reminder, UTC expiry, primary claim CTA, and fallback URL

### `adminTutor.listInvites`

- **Auth:** Admin
- **Input:** `{ status?, limit?, offset? }` (`limit` default 50)
- **Output:** `{ items: Invite[], total, limit, offset }`
- **Frontend note:** The Manage Tutors invitation table requests three rows per page and renders `invited` as warning, `accepted` as success, and terminal `expired`/`revoked` statuses as danger; unknown values use the neutral secondary fallback. The tutor-profile table requests five rows per page.

### `adminTutor.resendInvite`

- **Auth:** Admin
- **Input:** `{ inviteId }`
- **Output:** `{ invite }`
- **Description:** Regenerates token and expiry for manual copy (invalidates the previous token); does not send email

### `adminTutor.sendInviteAgain`

- **Auth:** Admin
- **Input:** `{ inviteId }`
- **Output:** Invite row with a new one-time plaintext token and `emailDelivery` (`sent`/`skipped`/`failed`)
- **Description:** Explicitly rotates the invite link and sends the replacement through Resend

### `adminTutor.revokeInvite`

- **Auth:** Admin
- **Input:** `{ inviteId }`
- **Output:** `{ invite }`

### `adminTutor.listTutorProfiles`

- **Auth:** Admin
- **Input:** `{ status?, limit?, offset? }` (`limit` default 50)
- **Output:** `{ items: TutorProfile[], total, limit, offset }`
- **Description:** The Manage Tutors review UI resolves pending `subjectIds` through the active specialization taxonomy and displays category/specialization labels; the procedure continues to return the pending change payload unchanged. The focused review card derives presentation-only added/changed/removed/filled/empty states from current and pending values, exposes summary counts plus search/status filters, and renders expandable current/proposed rows while keeping `profileImageUrl` in the separate photo comparison. The separate `/admin-tutor-payouts` workspace reuses the profile list for payout-account readiness and operational transfer review.

### `adminTutor.listTutorProfileHistory`

- **Auth:** Admin
- **Input:** `{ tutorProfileId }`
- **Output:** Up to 50 newest audit entries for the tutor profile, including action, actor, timestamps, complete profile `beforeState`/`afterState` snapshots, `details.changedFields`, and photo workflow details
- **Description:** Returns complete profile-change and moderation history shown on the admin tutor review page. Each changed tutor save records one full profile snapshot pair; `details.changedFields` lists changed leaf paths. Revisions to pending proposals compare against the previous proposal; approval records include the complete post-promotion snapshot. Admin-uploaded edited assets are applied to canonical `user.image` only by an approve/publish action; requesting changes never changes the current public photo.

### `adminTutor.reviewTutorProfile`

- **Auth:** Admin
- **Input:** `{ tutorProfileId, action, adminNote?, profileImageUrl? }` (`action` one of request_changes/approve_unpublished/publish/unpublish/suspend/approve_edits/request_edit_changes; `profileImageUrl`, when present, must be an HTTP(S) URL or a generated `/uploads/...` storage path of at most 2048 characters)
- **Output:** `{ profile }`
- **Errors:** `TUTOR_PROFILE_NOT_FOUND` (404), `INVALID_INVITE_ACTION` (400) when the action is not allowed from the profile's current onboarding status (F25 state machine: publish only from `pending_review`/`changes_requested`/`approved_unpublished`; unpublish/suspend/approve_edits/request_edit_changes only from `published`; request_changes only from `pending_review`/`changes_requested`), `TUTOR_PROFILE_OPTIMISTIC_LOCK` (409) if another moderator changed the profile first

### `adminTutor.updateTutorAchievements`

- **RPC path:** `/rpc/adminTutor/updateTutorAchievements`
- **Auth:** Admin
- **Input:** `{ tutorProfileId, version, education, achievements, experiences? }`; `education` accepts up to 2 `{ university, degree }` entries and `achievements` accepts up to 5 `{ competitionName, year, awards }` entries, with awards as one or more full titles
- **Output:** Updated `TutorProfile` row
- **Errors:** `TUTOR_PROFILE_NOT_FOUND` (404), `OPTIMISTIC_LOCK` (409) when `version` no longer matches
- **Description:** `experiences` accepts up to 5 `{ role, organization, startYear, endYear, description }` entries (null end year means ongoing); omission preserves experiences, and `[]` clears them. Lets an admin normalize education, competition, and work experience copy during profile review. The update increments the profile version, records an audit event, and mirrors matching pending achievement fields when a published tutor has a pending edit proposal.

---

## Tutor (`tutor.*`)

### `tutor.getMyProfile`

- **Auth:** Tutor
- **Input:** None
- **Output:** `{ profile: { ..., v3FeeProjection: null | { revision, competitions: [{ slug, name, rates: [{ headcount, online, offline }] }] } } }`
- **Description:** Returns the authenticated tutor's profile. `v3FeeProjection` is `null` while the V3 activation pointer is unset. With an active revision, it contains the active IDR honorarium for online and offline sessions at headcounts 1–6, limited to the tutor's assigned parent competitions. The web app presents this tutor-owned profile editor at `/profile`; the legacy `/onboarding` URL redirects there. This route change does not alter the RPC path.

### `tutor.getMyProfileHistory`

- **Auth:** Tutor
- **Input:** None
- **Output:** Up to 50 newest audit entries for the authenticated tutor profile, including action, actor identity (`id` and display name only), actor type, timestamps, complete profile `beforeState`/`afterState` snapshots, and photo/review workflow details; account email is not returned
- **Description:** Returns tutor profile audit history for audit-capable surfaces. Each changed save includes complete profile snapshots plus `details.changedFields`; the focused tutor photo editor no longer embeds this history. Published photo replacements remain proposals until an admin approves them.

### `tutor.updateMyProfile`

- **Auth:** Tutor
- **Input:** `{ version, displayName?, shortBio?, affiliation?, achievementProofUrls?, experienceProofUrls?, profileImageUrl?, education?, achievements?, experiences?, subjectIds?, modality?, baseRatesIdr?, onlineMaxClassSize?, offlineMaxClassSize?, bankName?, bankAccountNumber?, bankAccountHolderName?, bankAccountOpeningCity?, bankAccountOwnership?: "self" | "trusted_person", bankTransferDisclaimerAccepted?, prices? }`. `displayName` is a trimmed 1–255 character canonical account name and is audited with the profile save. `affiliation` is a trimmed string of 1–255 characters when supplied. `achievements` accepts up to 5 `{ competitionName, year, awards }` entries. `experiences` accepts up to 5 `{ role, organization, startYear, endYear, description }` entries; `endYear` may be null for ongoing work. Draft saves may omit affiliation.
- **Output:** `{ profile, subjects: [{ id, slug, name, description?, isSelectable, parent: { id, slug, name } }] }`
- **Errors:** `OPTIMISTIC_LOCK` (409) on version mismatch, `INVALID_TUTOR_PRICING` (400) on floor-price violation or changed legacy rates while V3 is active, `INVALID_TUTOR_SUBJECT_SELECTION` (400) when ids are not active specializations or exceed 7; tutor domain validation errors include field-specific data such as `missingFields`, `pricingError`, or `subjectIds` where available
- **Description:** Updates the tutor profile with optimistic locking and records a full profile audit snapshot pair when state changes. With the activation pointer unset, legacy `baseRatesIdr` writes remain available and V3 projection is `null`. With an active V3 revision, the editor shows read-only IDR fee tables derived from the active revision and rejects changed `baseRatesIdr` or legacy `prices`; unchanged legacy values in stale client payloads are ignored. Admin profile-edit approval also discards a queued legacy `baseRatesIdr` proposal. Existing booking snapshots remain authoritative. The tutor editor presents one combined Education, Achievements, and Experiences section plus one profile-image field; each experience stores a role, organization, start/end years, and a brief description. Affiliation stores a study program/university or professional role/organization and is required on review. Short bios are limited to 50 whitespace-delimited words (and 2,000 characters). Year values are plain integers, and an end year must be on or after its start year. Award titles normalize to the structured `awards` array. `achievementProofUrls` and `experienceProofUrls` accept bounded HTTP(S) URLs; `profileImageUrl` accepts bounded HTTP(S) URLs or a generated local `/uploads/...` storage path. The tutor-facing proof guidance recommends one Google Drive folder with the “Anyone with the link can view” setting. `profileImageUrl` is the canonical tutor profile image: draft/changes-requested updates write it to the account image, while published changes wait in `pendingProfileChanges` until admin review. `subjectIds` is the normalized specialization selection. Payout-account fields remain private. Trust-sensitive structured profile changes wait in `pendingProfileChanges`. The web editor exposes separate **Save draft**/**Save profile changes** and **Submit for review** actions: saving permits incomplete required top-level fields while still highlighting malformed values, while submission applies the complete required-field gate. Both client-side and API-side validation errors are shown beside the affected field and in the form summary.

- **Consistency:** Profile, canonical account-name, subject, photo, and audit writes share one database transaction. Reverting the final pending proposal clears both `pendingProfileChanges` and `profileEditStatus`.

`onlineMaxClassSize` and `offlineMaxClassSize` take effect immediately for new
booking requests; size 1 means private-only for that modality. Existing
bookings retain their stored target size and price snapshot.

Structured tutor experience fields use `experiences`. Years are plain integers; `endYear` may be `null` and cannot precede `startYear`.

### `tutor.submitForReview`

The web tutor profile editor groups Education, Achievements, and Experiences into one combined section with one public preview; review also requires affiliation and enforces the one-time Terms of Service acceptance described above.

- **Auth:** Tutor
- **Input:** `{ acceptTerms?: boolean }`
- **Output:** `{ profile }`
- **Errors:** `TUTOR_PROFILE_INCOMPLETE` (400) when required profile fields are missing; `INVALID_TUTOR_PRICING` (400) when a legacy base honorarium is invalid while V3 is inactive; `INVALID_TUTOR_SUBJECT_SELECTION` (400) when specialization ids are invalid; `TUTOR_TERMS_NOT_ACCEPTED` (400) when the profile has never accepted the current terms and `acceptTerms` is not `true`
- **Description:** Submits a draft profile for admin review. Affiliation, at least one achievement, and at least one experience are required. The service reads the active V3 pointer and profile inside the status-update transaction: when V3 is active, legacy `baseRatesIdr`/`prices` are neither required nor validated; when the pointer is null, the existing legacy pricing requirement remains. Incomplete and pricing errors identify fields for UI highlighting. First successful submission requires `acceptTerms: true`; later submissions may send `{}`.

### `tutor.listAvailability`

- **Auth:** Tutor
- **Input:** None
- **Output:** `{ items: AvailabilitySlot[] }`
- **Description:** Lists the tutor's active future availability slots

### `tutor.upsertAvailability`

- **Auth:** Tutor
- **Input:** `{ id?, startDate, endDate, modality, isRecurring?, recurrenceRule?, isActive? }`
- **Output:** `{ slot }`
- **Errors:** `AVAILABILITY_SLOT_OVERLAP` (409)
- **Description:** Creates or updates a single availability window

### `tutor.createDateOverrides`

- **RPC path:** `/rpc/tutor/createDateOverrides`
- **Auth:** Tutor
- **Input:** `{ slots: [{ startDate, endDate, modality }] }` (1–56 future, non-overlapping one-off windows; `modality` is `online`, `offline`, or `both`)
- **Output:** `AvailabilitySlot[]`
- **Errors:** `AVAILABILITY_SLOT_OVERLAP` (409) when the submitted batch overlaps itself or an existing one-off window
- **Description:** Atomically creates multiple date-specific availability windows, including same-day windows whose start time is still in the future. Conflicting recurring occurrences are soft-deactivated; any one-off conflict rolls back the complete batch.

### `tutor.createWeeklyAvailability`

- **Auth:** Tutor
- **Input:** `{ startDate, endDate, repeatUntil, modality }`
- **Output:** `{ slots: AvailabilitySlot[] }`
- **Errors:** `WEEKLY_AVAILABILITY_RANGE` (400) if > 53 occurrences, `AVAILABILITY_SLOT_OVERLAP` (409)
- **Description:** Materializes weekly windows from `startDate` through `repeatUntil`

### `tutor.replaceWeeklyAvailability`

- **RPC path:** `/rpc/tutor/replaceWeeklyAvailability`
- **Auth:** Tutor
- **Input:** `{ effectiveFrom, repeatUntil, ranges: [{ dayOfWeek, startTime, endTime, modality }] }` (`dayOfWeek` 0–6, times use 24-hour `HH:mm`, max 21 weekly ranges, range up to 52 weeks)
- **Output:** `AvailabilitySlot[]`
- **Errors:** `AVAILABILITY_SLOT_OVERLAP` (409) for overlapping weekly ranges
- **Description:** Atomically deactivates future recurring windows from `effectiveFrom` and regenerates them through the inclusive `repeatUntil` date from weekly hours. The tutor web form exposes these values as Start date and End date pickers that constrain each other and enforce the existing 52-week limit. One-off date overrides are preserved and take priority over conflicting generated occurrences.

### `tutor.deleteAvailability`

- **Auth:** Tutor
- **Input:** `{ id }`
- **Output:** None (void)
- **Description:** Deactivates (soft-deletes) an availability slot. The tutor calendar preview asks for confirmation before calling this unchanged procedure.

### `tutor.getMyPayouts`

- **Auth:** Tutor
- **Input:** `{ dateFrom?, dateTo? }`
- **Output:** `{ completedSessions, totalMarks, cogitoTake, tutorPayout, tutorPayoutIdr }` (internal split fields remain for compatibility; the tutor UI renders only `tutorPayoutIdr`)
- **Errors:** `INVALID_DATE_RANGE` (400)
- **Description:** Compatibility summary for the authenticated tutor's unpaid honorarium. Fee events are authoritative and excluded by active per-session allocations; only legacy booking/session snapshot sources use the cutoff from historical aggregate payouts. Weekly processing is an operational cadence, not a calendar reset. The detailed tax and transfer breakdown is returned by `tutor.getMyPayoutFinance`.

### `tutor.getMyPayoutFinance`

- **HTTP:** `POST /rpc/tutor/getMyPayoutFinance` with the standard `{"json": {}}` body.
- **Auth:** Tutor; the tutor ID is taken from the authenticated session, not client input.
- **Input:** None.
- **Output:** `{ pending, history }`. `pending` contains own unpaid session count, gross, tax status/rate/source/withholding, one transfer fee, estimated net, and account/tax profile completion flags. `history` contains only the requesting tutor's saved payout snapshots and covered allocations, including booking number, session type, and scheduled date for each allocation.
- **Description:** Returns own finance data for the dashboard and does not include NIK, NPWP, bank account details, or another tutor's finance. Tutor tax identity remains available only from the authenticated tutor's own profile; admin payout reports require admin authorization.

---

## Public Content (`publicContent.*`)

### `publicContent.tutors.list`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/tutors/list` with the standard `{"json": {}}` request body
- **Input:** `{}` (strict empty object)
- **Output:** `Tutor[]`; each item has exactly `id`, `name`, `profileImageUrl`, `shortBio`, `affiliation`, `education`, `achievements`, `experiences`, `subjects`, and `modality`. `education` items contain `{ university, degree }`; achievements contain `{ competitionName, year, awards }`; experiences contain `{ role, organization, startYear, endYear, description }`; subjects contain `{ id, slug, name, nameId, parent: { id, slug, name, nameId, lightTextColor, lightBackgroundColor, darkTextColor, darkBackgroundColor } }`. Indonesian names and palette values are nullable where the catalog schema permits them; child specializations inherit the parent palette through `parent`.
- **Description:** Reads only profiles whose `onboardingStatus` is `published`, using positive selected-column allowlists and an explicit public DTO mapper. Assigned catalog children and parents must both be active; inactive catalog types are omitted, and activity flags are not returned. `id` is the app tutor-profile ID; `profileImageUrl` comes from the canonical account image; subject IDs/slugs come from the app competition catalog. `modality` describes online/offline teaching format and is not a physical location. No location, Sanity ID, `userId`, price/rate, payout, tax, terms, or review fields are returned. Empty data returns `{"json": [], "meta": [...]}`. Database and mapping failures stay errors and are not translated to an empty list.
- **Consumer:** The marketing site's Next server can call this route without forwarding an app user session. Browser CORS is not enabled by this API slice.

### `publicContent.calendar.list`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/calendar/list` with `{"json":{"locale":"id"}}`
- **Input:** `{ locale?: "en" | "id" }`; defaults to `en`. The locale is accepted for marketing-contract compatibility but does not change the current response: the app calendar stores one English value per field.
- **Output:** `PublicCompetition[]`, each item has exactly `id`, `title`, `description`, `location`, `startDate`, `endDate`, `categories`, `educationLevels`, `scale`, `organizer`, `registrationDeadline`, `registrationLink`, and `socialMediaLink`. Category items are `{ id, slug, name, parentColors }`; `parentColors` is `{ lightTextColor, lightBackgroundColor, darkTextColor, darkBackgroundColor }` when all four palette values exist, otherwise `null`.
- **Description:** Reads `calendar_event` from PostgreSQL and returns only `isActive = true` events ordered by `startDate` ascending, then ID. Categories come from `calendar_event_category` joined to `subject_category`, ordered by catalog sort order then ID. Source hashes, versions, audit timestamps, sort/active flags, Knowledge Bank rows, and all other private fields are never selected or returned. Rate-limited by path to 300 requests per minute per IP. An empty calendar returns `{"json": [], "meta": [...]}`; database or mapping failures remain RPC errors.
- **Consumer:** The marketing calendar at `cogitoacademy/website` calls this route server-side for its calendar pages. No app session is forwarded. Browser CORS is not enabled by this API slice.

### `publicContent.faq.list`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/faq/list` with `{"json":{"locale":"en","surface":"full"}}`
- **Input:** `{ locale?: "en" | "id", surface?: "full" | "landing" }`; both default to `en` and `full`
- **Output:** `Faq[]`, each item `{ id, question, answer, questionRich, answerRich, category, sortOrder }`; the legacy answer blocks remain `{ type: "paragraph", text }` or `{ type: "list", style: "ordered" | "unordered", items }`. Rich documents are `{ type: "doc", blocks }` with paragraphs of text runs (`bold?`, `italic?`, safe `href?`) or ordered/unordered lists of text-run arrays. `category` is one of `about`, `programs`, `tutors`, `accounts`, `marks`, `payments`, `progress`, `offline`, or `tutor-join`.
- **Description:** Returns active entries in saved display order (`sortOrder` ascending, then creation time, then ID). `sortOrder` remains in the DTO and is assigned the zero-based display position. The `landing` surface also requires `showOnLanding = true`. Indonesian question and answer fields independently fall back to English when missing; rich and plain projections use the same locale fallback. Rich fields are additive; older consumers can ignore them, and the marketing adapter accepts their absence from an older API and renders the legacy text instead. Links allow `http:`, `https:`, `mailto:`, same-origin paths, and anchors. Public output still omits inactive/landing flags, version, and all admin-only fields. Reads are request-time; API and database failures remain errors rather than empty results. The marketing site calls this procedure server-side with `cache: no-store`, requires the `json` field, accepts `meta` when absent or an array (the configured API may omit empty metadata), validates rich entries, and renders failures separately from a valid empty list.

### `adminFaq.list`

- **Auth:** Admin
- **HTTP request:** `POST /rpc/adminFaq/list` with `{"json":{}}`
- **Input:** `{}` (strict empty object)
- **Output:** All `AdminFaqDto` entries ordered by saved display order, then creation time and ID. Each item includes `id`, `questionEn`, `questionId`, legacy `answerEn`/`answerId` projections, `questionEnRich`, `questionIdRich`, `answerEnRich`, `answerIdRich`, `category`, `isActive`, `showOnLanding`, `version`, and ISO `modifiedAt`.

### `adminFaq.create`

- **Auth:** Admin
- **HTTP request:** `POST /rpc/adminFaq/create` with the standard `{"json": <input>}` envelope
- **Input:** `{ questionEnRich, questionIdRich?, answerEnRich, answerIdRich?, category?, isActive?, showOnLanding? }`. English rich question and answer are required; Indonesian documents are optional or `null`. A document is `{ type: "doc", blocks }`; blocks are paragraphs of text runs (`bold?`, `italic?`, safe `href?`) or ordered/unordered lists of text-run arrays. Questions are limited to 500 plain-text characters; documents to 50 blocks. Links allow `http:`, `https:`, `mailto:`, same-origin paths, and anchors; unsafe protocols and raw HTML are rejected. `category` defaults to `about`; the allowed keys are fixed. Active defaults to true and landing visibility to false.
- **Output:** The created `AdminFaqDto`, initially at version 1 with `modifiedAt`. The service also derives the legacy plain-text question and answer fields used by the public DTO.
- **Errors:** `BAD_REQUEST` when selecting the new entry would exceed the six-active-FAQ landing limit.

### `adminFaq.update`

The admin controls on `/faq` use the existing admin procedures; student/tutor
views continue to use `publicContent.faq.list`. Saving refreshes both query
families and persists the category selector.

- **Auth:** Admin
- **HTTP request:** `POST /rpc/adminFaq/update` with the standard `{"json": <input>}` envelope
- **Input:** The create fields plus `{ id, expectedVersion }`
- **Output:** The updated `AdminFaqDto` with its version incremented
- **Errors:** Wire codes are `NOT_FOUND` (404) when the ID does not exist, `CONFLICT` (409) when `expectedVersion` is stale, and `BAD_REQUEST` when selecting the entry would exceed the six-active-FAQ landing limit. The underlying FAQ domain error names are not exposed as the oRPC error code.
- **Description:** Updates are compare-and-swap writes. Deactivation hides the entry publicly and clears landing selection while retaining it for admin editing; there is no destructive delete procedure. Create uses the same six-active-entry landing limit.

## Blog (`publicContent.blog.*` and `adminBlog.*`)

Blog content is app-managed. PostgreSQL is the only source; Sanity is not involved. Each article stores shared fields once and one version per locale, and each version publishes independently. Slugs are immutable after the first publish.

### `publicContent.blog.list`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/blog/list` with `{"json":{"locale":"id","limit":12}}`
- **Input:** `{ locale: "id" | "en", cursor?: string, page?: 1..1000, limit?: 1..24 }`; `limit` defaults to 12. Use `page` for numbered marketing pages; use `cursor` for cursor navigation.
- **Output:** `{ rows: PublicBlogCardDto[], nextCursor: string | null }`
- **Description:** Returns published, non-archived versions for the locale ordered by `publishedAt` descending, then version ID. Cursor is opaque base64url. Cards contain `id`, `slug`, `title`, `excerpt` (meta description), `hero`, localized `category` and nullable `subcategory`, `tutorName`, `publishedAt`, `updatedAt`, and `readingMinutes`. Hero is `{ url, width, height, alt }` or `null`. Drafts and archived articles never appear.

### `publicContent.blog.get`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/blog/get` with `{"json":{"locale":"id","slug":"..."}}`
- **Output:** A `PublicBlogArticleDto`: the card fields plus `lead`, `seoTitle`, `metaDescription`, `keyFacts`, `body`, `faq`, `gallery`, `media`, `related`, and `alternate`.
- **Description:** Returns one published version by locale and slug. `body` is a structured block array: `heading`, `paragraph`, `list`, `quote`, `callout`, `table`, `image`, or `embed`. Runs contain `{ text, bold?, italic?, href? }` and no HTML. A table has an optional `header` and `rows`, each row an array of cells, each cell an array of runs. `media` maps media IDs used in the body to `{ id, url, filename, contentType, width, height, byteSize }`. `gallery` items are `{ url, width, height, alt }` with locale alt text. `related` reuses the card projection and keeps the editor's order. When fewer than three are chosen, the newest published articles from the same subcategory fill the remaining slots. `alternate` is `{ locale, slug }` for the sibling locale only when that sibling is published; otherwise it is `null`.
- **Errors:** `NOT_FOUND` when no published version matches.

### `publicContent.blog.categories`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/blog/categories` with `{"json":{"locale":"id"}}`
- **Output:** `PublicBlogCategoryDto[]`, each `{ id, parentId, slug, title, intro, articleCount }`
- **Description:** Returns active categories ordered by `sortOrder`. `articleCount` counts published versions in the requested locale for articles whose root category matches; it does not count subcategory-only matches. Titles, slugs, and intros are locale-selected.

### `publicContent.blog.sitemap`

- **Auth:** Public; no session cookie is required
- **HTTP request:** `POST /rpc/publicContent/blog/sitemap` with `{"json":{}}`
- **Output:** `PublicBlogSitemapEntry[]`, each `{ articleId, locale, slug, updatedAt, alternate }`, capped at 5,000 rows
- **Description:** Lists every published, non-archived version ordered by `updatedAt` descending. `alternate` is populated only when the sibling locale version is also published. Rate limits: 120 requests per minute for list/get/categories and 12 per minute for the sitemap.

### `adminBlog.list` and `adminBlog.get`

- **Auth:** Admin
- **HTTP requests:** `POST /rpc/adminBlog/list` and `POST /rpc/adminBlog/get` with the standard `{"json": <input>}` envelope
- **Input:** `list` takes `{ status?, locale?, cursor?, limit? }`; `get` takes `{ articleId }`
- **Output:** `list` returns `{ rows: AdminBlogListRowDto[], nextCursor }` with both locale titles and statuses. `get` returns `AdminBlogArticleDto`, including shared fields, per-language hero media, gallery with alt text, tutor references, related IDs, internal notes, consent record, article version, both versions, and archive state.
- **Description:** Admin reads include drafts. Internal notes and media identifiers never appear in public responses.

### `adminBlog.createArticle` and `adminBlog.updateArticle`

- **Auth:** Admin
- **Input:** `createArticle` takes `{ categoryId, subcategoryId?, featuredTutorId?, reviewedByTutorId?, internalNotes?, consentRecorded?, consentRecordedAt?, consentNotes? }`. `updateArticle` adds `{ articleId, expectedVersion }`.
- **Output:** `{ articleId, version }` with the shared version incremented by updates
- **Errors:** `NOT_FOUND` for unknown category or tutor, `BAD_REQUEST` when the subcategory does not belong to the category, when `consentRecorded` is true without `consentRecordedAt`, or when a media ID is unregistered, `CONFLICT` for a stale `expectedVersion` or an archived article.

### `adminBlog.saveVersion`

- **Auth:** Admin
- **Input:** `{ articleId, locale, expectedVersion, slug, title, seoTitle, metaDescription, lead, mainKeyword?, secondaryKeywords?, keyFacts, body, faq, heroMediaId?, heroAlt? }`
- **Output:** `AdminBlogVersionDto` with computed `readingMinutes`, `heroMediaId`, `heroMedia`, and the incremented version
- **Description:** Creates the locale version when it does not exist (`expectedVersion` must be 0) or updates it with compare-and-swap. `heroMediaId` is per locale; omit it to keep the existing cover, send `null` to clear it. Body embeds must be public Instagram reel/post/TV or TikTok video URLs; the URL is normalized to the `www` host. Links must use `http` or `https`. Tables allow up to 8 columns and 50 rows with equal row widths; a body allows up to 150 blocks.
- **Errors:** `CONFLICT` for a duplicate slug, a stale version, or an attempt to rename a slug after the first publish; `BAD_REQUEST` for an unregistered body image or hero image.

### `adminBlog.publishVersion` and `adminBlog.unpublishVersion`

- **Auth:** Admin
- **Input:** `{ articleId, locale, expectedVersion }`
- **Output:** The updated `AdminBlogVersionDto`
- **Errors:** `BAD_REQUEST` with `data.missingFields` listing every missing field when publish requirements are not met; `NOT_FOUND` when the version does not exist; `CONFLICT` with `data.actualVersion` when `expectedVersion` is stale, or without data when the article is archived.
- **Description:** Publish requires title, SEO title, slug, meta description, lead, a non-empty body, the language version's hero media ID, hero alt text for the locale, at least one key fact, and locale alt text for every gallery image. The first publish stamps `publishedAt`; later publishes keep it. Both transitions write an audit record.

### `adminBlog.archiveArticle`, `adminBlog.replaceRelated`, and `adminBlog.replaceGallery`

- **Auth:** Admin
- **Input:** `archiveArticle` takes `{ articleId, expectedVersion }`. `replaceRelated` takes `{ articleId, expectedVersion, relatedArticleIds }`, up to 3 unique IDs. `replaceGallery` takes `{ articleId, expectedVersion, images: [{ mediaId, altId, altEn }] }`.
- **Output:** `{ articleId }`
- **Description:** Archive stamps `archivedAt` and sets every locale version to `archived`; archived articles stop serving publicly and reject edits. Related and gallery replacement are transactional and replace the full ordered set. Gallery alt text is required per locale at publish time, not at save time.

### `adminBlog.registerMedia`, `adminBlog.tutors`, and `adminBlog.categories.*`

- **Auth:** Admin
- **Input:** `registerMedia` takes `{ storageKey, filename, contentType, width?, height?, byteSize? }`. `tutors` takes `{}`. `categories.list` takes `{}`; `categories.create` and `categories.update` take bilingual titles, slugs, optional intros, parent ID, and active state; `categories.reorder` takes `{ ids }`.
- **Output:** `registerMedia` returns `BlogMediaDto` with the resolved public URL. `tutors` returns `{ id, name }[]`. Category procedures return `AdminBlogCategoryDto[]` or `{ id, version }`.
- **Description:** Media must be uploaded through the caller's own upload prefix (`<userId>/...`), which prevents registering another admin's object. Categories support one nesting level. Deactivating a category is rejected while any published article still uses it as root or subcategory. Optimistic versions guard category updates.

## Tutor Discovery (`tutors.*`)

### `tutors.listSubjects`

- **Auth:** Public
- **Input:** None
- **Output:** `{ items: [{ id, slug, name, description?, children: [{ id, slug, name, description? }] }] }`
- **Description:** Returns the seven active competition categories and their 34 selectable specializations used by tutor onboarding and student filters, including Law Debate under Debate. The UIs submit specialization/category IDs for persistence or filtering but display category and specialization names to users. The compatibility procedure and response keys retain `subject`/`subjects` naming.

### `tutors.listPublished`

- **Auth:** Student
- **Input:** `{ search?, expertise?, categoryId?, subjectId?, categoryIds?, subjectIds?, modality?, limit?, offset? }` (`limit` default 20, max 50)
- **Output:** `{ items: TutorProfile[] }`; each profile includes published `user.image`, nullable `affiliation`, `education`, `achievements`, `experiences`, normalized `subjects`, class-size limits, and computed modality prices.
- **Description:** `categoryId`/`subjectId` remain supported for single-value clients. `categoryIds` and `subjectIds` accept up to 50 unique values. Search matches normalized specialization names. Results expose nullable `affiliation` plus canonical `education`, `achievements`, and `experiences` arrays. Marks prices derive from active economy config; tutor IDR base honoraria stay private.

### `tutors.getProfile`

- **Auth:** Student
- **Input:** `{ tutorId }`
- **Output:** `{ profile }` with `onlineMaxClassSize`, `offlineMaxClassSize`, and computed capacity-limited `pricesByModality` Marks maps
- **Description:** Returns the published tutor profile and future availability slots for the booking form, including the published image plus canonical education, achievements, and experiences. Marks prices use the active economy config for new IDR profiles; older pricing maps remain readable.

---

## Invite (`invite.*`)

### `invite.verify`

- **Auth:** Public
- **Input:** `{ token }`
- **Output:** `{ invite }`
- **Description:** Returns invite details without claiming

### `invite.claim`

- **Auth:** Protected
- **Input:** `{ token }`
- **Output:** `{ profile }`
- **Errors:** `INVITE_NOT_FOUND` (404), `INVITE_EMAIL_MISMATCH` (400), `PROFILE_ALREADY_EXISTS` (409)
- **Description:** Claims the invite using the signed-in user's email and creates a tutor profile in `onboarding` status

---

## Achievement (`achievement.*`)

### `achievement.listApproved`

- **RPC path:** `/rpc/achievement/listApproved`
- **Auth:** Public
- **Input:** None
- **Output:** `AchievementPublic[]` — the HTTP response uses the standard oRPC wrapper `{ "json": <array>, "meta": [...] }`. Each record contains `id`, `eventName`, `category`, `award`, `level`, optional `issuer`, `awardingDate`, `location`, `description`, `subjects`, `documentationUrl`, `createdAt`, and `displayName`.
- **Description:** Returns approved and visible achievements for the public `cogito-acad` homepage preview and `/[locale]/achievements` archive. The projection intentionally excludes `userId` and private verification `evidenceUrl`; rejected, pending, and hidden achievements are never exposed. Results are ordered by awarding date, then creation date, and capped at 100 records.

### `achievement.list`

- **Auth:** Protected
- **Input:** `{ category?, status?, limit?, offset? }` (`category` is one of `competition`/`award`/`certificate`/`leadership`/`publication`/`other`; `status` is one of `draft`/`pending`/`pending_review`/`approved`/`rejected`/`archived`; `limit` defaults to 50 and is capped at 100; `offset` defaults to 0)
- **Output:** `Achievement[]` for the requested page
- **Description:** Returns the authenticated user's achievements from a bounded database query. A `status` of `pending` includes both `pending` and legacy `pending_review` rows. The student `/achievements` page uses this contract for server-side category/status filtering and offset pagination, while aggregate cards use `achievement.stats`.

### `achievement.stats`

- **Auth:** Protected
- **Input:** None
- **Output:** `{ total, approved, pending, rejected, archived }`
- **Description:** Returns aggregate status counts for the authenticated user's achievements. `pending` combines `pending` and `pending_review`.

### `achievement.create`

The create/edit/correction form is presented as a bottom drawer on mobile and a right-side drawer from the `sm` breakpoint. This is client-side presentation only and does not change RPC inputs, outputs, or persistence.

- **Auth:** Student (`studentProcedure` — tutors/admins get FORBIDDEN, F17; FR-18 is student-facing)
- **Input:** `{ eventName, category, award, level, awardingDate?, location?, description?, subjects?, evidenceUrl?, documentationUrl? }`
- **Output:** `{ achievement }`
- **Description:** Submits a new achievement in `pending` status. Students provide the private verification `evidenceUrl` and, optionally, the public awarding photo in `documentationUrl`; both must be HTTP(S) URLs of at most 2048 characters. The awarding photo is uploaded through the protected Upload Module and becomes public only after an admin approves the record.

### `achievement.update`

- **Auth:** Student (`studentProcedure` — tutors/admins get FORBIDDEN, F17)
- **Input:** `{ id, version, data: { eventName?, category?, award?, level?, awardingDate?, location?, description?, subjects?, evidenceUrl?, documentationUrl? } }`
- **Output:** `{ achievement }`
- **Description:** Updates a pending achievement; optimistic locking via `version`. Students can add, replace, or clear the public awarding photo while the submission is pending.

### `achievement.delete`

- **Auth:** Student (`studentProcedure` — tutors/admins get FORBIDDEN, F17)
- **Input:** `{ id, version }`
- **Output:** `{ deleted }`
- **Description:** Deletes a pending achievement; optimistic locking via `version`

### `achievement.adminList`

- **Auth:** Admin
- **Input:** `{ status?, deleted?, limit?, offset? }` (`limit` default 50; `deleted` defaults to `false`)
- **Output:** `Achievement[]` for the requested page
- **Description:** Returns a server-paginated moderation page. `status: "pending"` includes both `pending` and `pending_review` rows. Soft-deleted rows are excluded unless `deleted: true`. The admin `/admin-achievements` page uses a `limit + 1` sentinel to detect the next page; aggregate status cards use `achievement.adminStats`.

### `achievement.adminStats`

- **Auth:** Admin
- **Input:** None
- **Output:** `{ total, approved, pending, rejected, archived }`
- **Description:** Returns aggregate status counts across active achievement submissions. Soft-deleted rows are excluded. `pending` combines `pending` and `pending_review`.

### `achievement.adminUpdate`

- **RPC path:** `/rpc/admin/achievements/update`
- **Auth:** Admin
- **Input:** `{ id, version, data: { eventName?, category?, award?, level?, issuer?, visibility?, awardingDate?, location?, description?, subjects?, evidenceUrl?, documentationUrl? } }`; nullable optional fields can be cleared
- **Output:** `{ achievement }`
- **Description:** Corrects a pending or legacy `pending_review` achievement before moderation. Admins can correct the submission fields and set or clear the public awarding photo. The admin editor uploads that image through the protected Upload Module (WebP-normalized) and saves its HTTP(S) URL; existing external URLs remain valid. The update uses optimistic compare-and-swap via `version`, records an `achievement_admin_updated` audit event with before/after content, and leaves the status unchanged so approval/rejection remains a separate action. A stale version returns `OPTIMISTIC_LOCK` (409); non-pending records return `ACHIEVEMENT_NOT_EDITABLE`.

### `achievement.adminSetDocumentation`

- **RPC path:** `/rpc/admin/achievements/documentation`
- **Auth:** Admin
- **Input:** `{ achievementId, version, documentationUrl }` (`documentationUrl` may be `null` to clear it)
- **Output:** `{ achievement }`
- **Description:** Attaches or replaces the public awarding photo at any review status, including already-approved records. This narrow action exists so admins can publish a photo without reopening the reviewed achievement content. It uses optimistic compare-and-swap via `version`, records an `achievement_documentation_updated` audit event with before/after photo URLs, and does not change status. A stale version returns `OPTIMISTIC_LOCK` (409); a soft-deleted or missing record returns `ACHIEVEMENT_NOT_FOUND` (404).

### `achievement.adminDelete`

- **RPC path:** `/rpc/admin/achievements/delete`
- **Auth:** Admin
- **Input:** `{ achievementId }`
- **Output:** `Achievement`
- **Description:** Soft-deletes an achievement and records `achievement_deleted`. The row mutation and audit record commit atomically.

### `achievement.adminRestore`

- **RPC path:** `/rpc/admin/achievements/restore`
- **Auth:** Admin
- **Input:** `{ achievementId }`
- **Output:** `Achievement`
- **Description:** Restores a soft-deleted achievement and records `achievement_restored`. The row mutation and audit record commit atomically.

### `achievement.adminReview`

- **Auth:** Admin
- **Input:** `{ achievementId, status, adminNote? }` (`status` one of `approved`/`rejected`/`archived`)
- **Output:** `{ achievement }`
- **Description:** Moderation action per the transition table (F12): `pending`/`pending_review` → `approved`/`rejected`/`archived`; `approved`/`rejected` → `archived` (hide from public surfacing); `archived` → `approved`/`rejected` (restore). Other transitions throw `ACHIEVEMENT_NOT_EDITABLE`. The row is updated with optimistic compare-and-swap semantics; a concurrent moderation decision returns `OPTIMISTIC_LOCK` (409) and emits no duplicate notification/audit. Owner is notified and an `achievement_{status}` audit record is written after a successful update.

---

## Wallet (`wallet.*`)

### `wallet.get`

- **Auth:** Protected
- **Input:** None
- **Output:** `{ id, totalBalance, heldBalance, availableBalance }`
- **Description:** Returns the authenticated user's wallet (lazily created)

### `wallet.listLedger`

- **Auth:** Protected
- **Input:** `{ cursor?, limit?, bookingId?, eventKey? }`
- **Output:** `{ items: LedgerEntry[], nextCursor }`

### `wallet.listPackages`

- **Auth:** Protected
- **Input:** None
- **Output:** `{ packages: MarkPackage[] }`
- **Description:** Returns active purchasable Mark packages. The default catalog comes from the server seed (`bun run --cwd apps/server seed:prod` in production, `seed:canonical` for canonical-only or CI, `seed` for UAT/dev, or `seed-packages`); migration `0041_seed_mark_packages.sql` is a no-op journal slot. Values are Starter Pack 50 Marks / Rp350,000; Learner Pack 150 Marks / Rp975,000; Explorer Pack 250 Marks / Rp1,500,000; Pioneer Pack 500 Marks / Rp2,750,000. Admins can manage later catalog changes through `adminMarkPackage.*`.

### `wallet.knowledgeBankEligible`

- **Auth:** Protected (student, tutor, or admin)
- **Input:** None
- **Output:** `{ eligible, balance, threshold }`
- **Description:** Checks Knowledge Bank access without changing the wallet. Students must meet the 35-Mark threshold, and eligibility plus `balance` use the **total balance** (held Marks count, per PRD DL-16 / U13). Tutors and admins are eligible regardless of wallet balance; `balance` is still returned when a wallet exists and is `0` when no wallet exists. No Marks are deducted.

> Note: `hold`/`release`/`deduct`/`credit`/`compensate` are service-layer methods only — they are not exposed over RPC; other modules call them via consumer-driven ports.

---

## Payment (`payment.*`)

### `payment.getConfig`

- **HTTP:** `POST /rpc/payment/getConfig`
- **Auth:** Protected
- **Input:** None
- **Output:** `{ testMode: boolean }`
- **Description:** Returns the public payment-environment flag used by the
  Balance page. `testMode` is true when the active provider is configured with
  `MIDTRANS_MODE=test`; no provider credentials or allowlist values are exposed.

### `payment.createPurchase`

- **Auth:** Verified Student (`verifiedStudentProcedure` — student role **and** `emailVerified: true`; unverified students get `FORBIDDEN` "Email verification required")
- **Input:** `{ packageCode }`
- **Output:** `{ paymentId, providerReference, checkoutUrl, canSimulate }`
- **Errors:** `PACKAGE_NOT_FOUND` (404), `PAYMENT_TEST_MODE_RESTRICTED` (403), `PAYMENT_PROVIDER_ERROR` (503)
- **Description:** Creates a purchase intent with the payment provider. Before reusing a current PENDING intent, the service checks its authoritative provider status when status lookup is available. A remotely expired/failed attempt is reconciled and replaced with a new payment record, while a genuinely pending attempt is reused so retries do not mint duplicate checkouts. After any terminal outcome (`PAID`, `SETTLED`, `FAILED`, `EXPIRED`, or `REFUNDED`), the endpoint creates a new payment record and provider reference, retaining the prior attempt as history. A provider-confirmed paid status credits the wallet through the idempotent confirmation path. If provider lookup is unavailable, the existing PENDING intent is reused rather than risking a duplicate charge.

### Midtrans (Snap) environment selection

- `PAYMENT_PROVIDER=midtrans` selects the Midtrans Snap provider. `MIDTRANS_MODE` is required and must be `test` (Sandbox) or `live` (Production); the Server Key, created in the matching Midtrans dashboard mode, selects the actual environment. `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, and `MIDTRANS_MERCHANT_ID` are required (fail-loud env guard).
- In production/staging, `MIDTRANS_MODE=test` also requires `PAYMENT_TEST_ALLOWED_EMAILS`; only approved verified student emails can call `payment.createPurchase`.
- `checkoutUrl` carries the Snap `redirect_url` (hosted payment page). After the drawer confirmation, the Balance page navigates directly to it.
- `canSimulate` is **always false** in Midtrans mode: the Midtrans Sandbox has no simulation endpoint. Sandbox test payments use the Snap test cards (`4811 1111 1111 1114`, CVV `123`, OTP `112233`). `payment.simulatePurchase` returns `PAYMENT_SIMULATION_UNAVAILABLE` (403) in Midtrans mode.
- `order_id` is the payment UUID (unique per repurchase attempt); webhooks and status lookups resolve it back to the stored provider reference.
- Rejections surface as `PAYMENT_TEST_MODE_RESTRICTED`, visible on the Important Logs board payment gate panel.

### `payment.simulatePurchase`

- Input: `{ paymentId: string (UUID) }`
- Output: `{ status: "PENDING", message: string }`
- Auth: verified student, approved Test Mode email, and ownership of a pending payment.
- Midtrans mode always returns `PAYMENT_SIMULATION_UNAVAILABLE` because Sandbox has no simulation endpoint. The endpoint remains for compatibility with clients that already know the procedure.

### `payment.getPurchase`

- **Auth:** Protected
- **Input:** `{ paymentId }`
- **Output:** `{ id, status, provider, providerReference, amountIdr, marks, receiptUrl, failureReason, createdAt }`
- **Errors:** `PAYMENT_NOT_FOUND` (404)
- **Description:** Returns the payment record if owned by the requesting user

### `POST /webhooks/payments/:provider` (external)

- **Auth:** Public (non-oRPC route)
- **Input:** Raw body; Midtrans verifies body `signature_key`, stub verifies `x-webhook-signature`; timestamp validation is skipped for Midtrans because its body signature is the authenticity check.
- **Output:** `{ ok: true }`
- **Errors:** 401 signature failure, 408 stale timestamp (> 5 min when applicable), 403 IP not allowlisted, 500 processing failure
- **Description:** Provider webhook; verifies signature, validates any applicable timestamp, then atomically claims a SHA-256 lifecycle key containing normalized state plus bounded authenticated refund/success-time evidence (released on transient processing failure), calls `payment.confirmFromWebhook`, and updates payment status. Every repeat purchase uses a separate payment row and provider reference, so late events from an earlier attempt cannot change the newer attempt's state or suppress its wallet credit. A full refund received before local success marks the payment REFUNDED without crediting Marks and records the KOL first-event reservation in the same transaction. An authenticated partial-refund status proves the underlying purchase succeeded: if local success is still pending, the payment advances to SETTLED and its package Marks are credited once; the cumulative refund amount is saved for manual reconciliation without prorating or reversing Marks. If provider success time is unavailable, the admin decision is held at zero and later purchases cannot take first place. For full refunds after credit, it reads the wallet through the transaction (`wallet.getByUserId(tx, ...)`, N4) and reverses credited Marks from the **total balance** (`held + available`): held Marks are released (`refund.{id}.release`) then the full payment Marks are reversed via `compensate_deduct` (`refund.{id}.reverse`) when total ≥ marks; if Marks were already spent (`totalBalance < marks`, H4), the payment is still marked REFUNDED and a `refund_webhook_reconciliation` audit + `refund_record` row are written for admin (no reversal, no throw, no 500/retry loop — P2.7/H4, M1/N4 wave-6b)

### Midtrans (Snap) webhook (`POST /webhooks/payments/midtrans`)

- **Signature:** the `signature_key` is **inside the JSON body** — `SHA512(order_id + status_code + gross_amount + signatureKey)` where `signatureKey` is `MIDTRANS_WEBHOOK_SIGNATURE_KEY` or, when unset, the Server Key. There is no signature header; the route passes an empty header value and the provider verifies the body. As defense-in-depth, a signed notification whose `merchant_id` does not match `MIDTRANS_MERCHANT_ID` is rejected (401).
- **Payload fields:** `order_id` (our payment UUID), `transaction_id`, `transaction_status`, `status_code`, `gross_amount`, `fraud_status`, `status_message`, `payment_type`, `merchant_id`.
- **Status mapping:** Provider `capture`→PAID (with `fraud_status=accept`; `challenge`→PENDING, `deny`→FAILED), `settlement`→SETTLED, `pending`/`authorize`→PENDING, `deny`/`cancel`/`failure`→FAILED, `expire`→EXPIRED, and both `refund`/`partial_refund`→provider status REFUNDED. Successful/refund notifications are rechecked using the authenticated status API. A partial refund proves the charge succeeded; when it arrives before local success, the app persists SETTLED and credits saved Marks exactly once while keeping the cumulative refund amount for manual reconciliation. Full refund before local success records REFUNDED without a Marks credit. Non-card settlement uses `settlement_time`; card `transaction_time` is transaction initiation, not a documented capture time, and the status API exposes no `capture_time`. Therefore the card payment still credits Marks but its KOL decision is held at zero as unresolved. No signed-webhook timestamp or local callback time is used. A refund without recoverable original success time is likewise retained as an unresolved zero-commission first-event reservation.
- **Reference resolution:** `order_id` is the payment UUID (Snap `order_id` max 50 chars, `[A-Za-z0-9._~-]` — the provider reference contains colons and can exceed 50 chars). The provider resolves the UUID back to the stored `providerReference` via a DB lookup; when unresolvable it falls back to the `order_id` and the service's DB reference fallback.
- **Idempotency:** webhook claims hash the provider, transaction/reference, normalized status, refund kind, cumulative refund amount, authenticated refund-history fingerprint, and verified success time. Exact evidence replay dedupes; a larger cumulative partial refund, partial-to-full transition, or newly available success time is re-evaluated without repeating wallet credit/reversal.

### Provider refunds

- `adminRefund` never calls the payment provider — admin refunds are in-app Marks credits only (PRD §677: purchased Marks are never convertible to rupiah). `refund_record.amount_idr` is `0` and `provider_event_id` is `NULL` for admin refunds. The provider `refund()` port remains available for a future payment-error-only cash-refund flow, but `adminRefund` must never invoke it.

---

## Booking (`booking.*`)

### `booking.createSolo`

- **Auth:** Verified Student (`verifiedStudentProcedure` — student role with a verified email; unverified → `FORBIDDEN`)
- **Input:** `{ tutorId, subjectId?, availabilitySlotId, modality, scheduledStartAt, timezone?, learningGoal }` (`subjectId` selects one active specialization offered by the tutor and is snapshotted as the session topic; legacy callers may omit it and the sole tutor specialization is selected automatically; `learningGoal` carries Session Notes and accepts up to 2,000 characters including reference links; duration is server-fixed to 90 minutes). The web form may group `subjectId` and `learningGoal` into one Session details fieldset and present `modality` with Selia Tabs; this presentation does not change the RPC input.
- **Output:** `{ booking }`
- **Errors:** `BOOKING_NOT_FOUND` (404), `BOOKING_NOT_EDITABLE` (400), `BOOKING_CONFLICT` (409), `INSUFFICIENT_MARKS` (400)
- **Description:** Creates a solo booking and holds Marks; idempotency via `idempotency-key` header
- **Frontend note:** The student form places modality and the summary in a desktop right rail. Availability remains a card grid; each selected slot reveals its own adjacent start-time editor when width permits and stacks it below on narrow screens. Desktop and mobile summaries state participant scope separately from single/series cadence, list concrete series dates, and distinguish the student's price from the balance reserved by the applicable hold rule. Monetary values use `CogitoMarks`, and displayed booking dates use the shared compact formatter. Mobile uses a compact sticky bottom preview plus review drawer. The drawer submission targets the same form and does not change this RPC contract.

### `booking.get`

- **Auth:** Protected
- **Input:** `{ bookingId }`
- **Output:** `{ booking, participants, history, meetingStatus, meetingUrl }` — access-checked for the proposer, tutor, participants, or admin; participant/tutor/proposer user objects are limited to `id`, `name`, `image`, and `role` (never account email), and history entries include `fromState`, `toState`, `actorType`, `reason`, and `createdAt`
- **Errors:** `BOOKING_NOT_FOUND` (404)
- **Description:** `meetingStatus` is `ready` only when a URL exists, `pending` while the booking is awaiting the tutor/participants or a tutor/admin fallback link, and `failed` when automatic Google Meet creation needs another retry. If tutor acceptance encounters a provider failure, the booking remains `confirmed` until retry or manual-link recovery; clients must not treat that state as `scheduled`.
- **Frontend note:** Booking activity presents the destination state as the primary badge and uses transition-specific icons for participant, scheduling, room, and terminal events. The detail page composes schedule, format/access, and participant profile/name/status information in the overview, places role-appropriate primary actions (including per-session reschedule for series via `sessionId` and completion when eligible) directly below the status badge, shows `Total honorarium (N sessions)` for tutor-viewed series bookings, keeps contextual actions above Marks or in the main flow, and shows a live response-window notice for deadline-bound states. The API contract is unchanged.

**UI behavior note:** The booking detail surface uses compact accessible Selia `IconInfoSquareRounded` popover triggers for online-link explanations, retry/manual setup status, available meeting-room access, missing offline-room details, and tutor completion timing. Available links no longer render a `Ready` badge or standalone CTA; the popover contains the meeting-room action. The trigger supports hover, keyboard focus, click, and touch; the overview merges the date and hours into one `Date & time` field, places Format & access beside it in a responsive two-column grid that stacks on narrow screens, and keeps the desktop overview/activity flow independent from the sticky Actions/Marks rail so rail height does not add a blank row before Activity. Admin details embed room management and per-participant wallet/ledger data in the overview, use a single-column participant list, place review context in the right rail, and render state history with the shared activity timeline. Narrow layouts keep actions/Marks before Activity. This does not change the `booking.get` response contract.

### `booking.listMine`

**Frontend title parity:** Booking list rows and the booking-detail header use
the same presentation formatter as Calendar/Meet:
`Cogito - {Competition} | {Tutor} x {Student}`, with `& Friends` for
group/group-series bookings. This does not add a response field or change the
RPC contract.

- **Auth:** Protected
- **Input:** `{ cursor?, limit?, states?, view? }`, where `view` is `action | upcoming | recurring | history | all`
- **Output:** `{ items: Booking[], nextCursor, counts: { action, upcoming, recurring, history, completed, problem, all } }`
- **Description:** Shared role-aware booking list. Students see bookings where they are proposer or participant, tutors see bookings assigned to them, and admins see all bookings. `states` can narrow results for server consumers; `view` applies the booking-list tab semantics server-side before cursor pagination. The `action` view includes pending booking decisions for all roles and, for tutors only, `scheduled` single/group bookings whose `scheduledEndAt` has passed plus series bookings with at least one ended scheduled child session. Those completion tasks are excluded from the tutor's `upcoming` and `history` facets until completed. `completed` counts bookings in `completed`; `problem` counts `cancelled`, `late_cancelled`, `no_show`, and `expired`. Counts are exact role-scoped facets across all accessible bookings, not only the current page. The web requests 20 items at a time and follows `nextCursor` for **Load more bookings**. Related user projections contain display identity only (`id`, `name`, `image`, `role`); internal meeting attendee email arrays are never part of this response. The web row presents Marks with the Cogito mark icon and keeps status explanations in the status-badge tooltip. Dashboards reuse the same read model for their next-lesson card; no dashboard-specific endpoint is required.

### `booking.cancel`

- **Auth:** Student
- **Input:** `{ bookingId, cancellationReason }` (`cancellationReason` is trimmed, required, and limited to 500 characters)
- **Output:** `{ booking }`
- **Description:** Cancels a booking before its scheduled start. Cancelling at least 24 hours before `scheduledStartAt` returns held Marks minus a rounded 20% fee; a cancellation inside 24 hours becomes `late_cancelled` and forfeits all held Marks. At or after `scheduledStartAt`, the procedure rejects with `BOOKING_CANCELLATION_DEADLINE_PASSED` so the live booking remains available for tutor completion. Session-delivery or attendance problems after start go through support/admin review.

### `booking.acceptReschedule`

- **Auth:** Protected; required tutor or active student voter
- **Input:** `{ bookingId, proposalId? }`
- **Output:** `{ booking }`
- **Description:** Records one acceptance on the active, unexpired proposal. Partial acceptance does not change the schedule; before unanimous tutor + active-student acceptance applies the proposed 90-minute time, the server serializes the booking/tutor decision and rechecks tutor overlap plus series-session ownership/state/sibling overlap. A stale, expired, or newly conflicting target is rejected without changing the schedule. Successful acceptance restores the booking state that was active before the proposal and best-effort updates its Google Calendar event in place; online updates notify all attendees and preserve conference data. For an offline booking-level proposal, the active room assignment is moved with the booking when available; a room conflict or missing assignment returns the booking to `awaiting_admin_room_approval`.

### `booking.getRescheduleAvailability`

- **RPC path:** `/rpc/booking/getRescheduleAvailability`
- **Auth:** Protected; booking tutor, proposer, or participant
- **Input:** `{ bookingId }`
- **Output:** `AvailabilitySlot[]`
- **Description:** Returns active tutor availability for the booking-scoped reschedule picker. Access is checked against the booking rather than tutor discovery visibility. Frontend scheduling surfaces may group these unchanged window records by local date and derive valid 15-minute session starts that leave room for the fixed 90-minute duration; presentation grouping such as Morning/Afternoon/Evening does not change the selected source `availabilitySlotId` used by proposal/booking inputs.
- **Rate limit:** This protected read is intentionally excluded from the booking mutation limiter; repeated picker refreshes do not consume the 30/minute booking-action budget.
- **Reschedule invariant:** `/rpc/booking/proposeReschedule` and `/rpc/tutorActions/proposeReschedule` reject a proposed start in the same minute as the active booking/target-session start or the pending proposal for that same target with `BOOKING_NOT_EDITABLE`. Proposal replacement is serialized, and only one pending proposal may exist per booking.

### `booking.rejectReschedule`

- **Auth:** Protected; required tutor or active student voter
- **Input:** `{ bookingId, proposalId? }`
- **Output:** `{ booking }`
- **Description:** Rejects the active, unexpired proposal under the same booking-level decision lock, preserves the original schedule, and restores the booking state that was active before the proposal. Expired/stale decisions are rejected and left for the expiry worker. Offline booking-level proposals also restore the confirmed room assignment to the original window; a conflict or missing assignment falls back to `awaiting_admin_room_approval`.

### `booking.proposeReschedule`

- **Auth:** Student (booking proposer)
- **Input:** `{ bookingId, sessionId?, availabilitySlotId?, proposedStartAt, proposedEndAt?, reason }` (`reason` is trimmed, required, and limited to 2,000 characters)
- **Output:** `{ booking }`
- **Description:** Proposes a new fixed 90-minute time for one booking session; the booking proposer may use the route in the eligible pre-terminal states, including `confirmed` and `scheduled`. Student proposals require the current session and the proposed slot to be at least 24 hours away; otherwise the API rejects the mutation as not editable. Rescheduling does not charge the cancellation fee. Proposals expire after 24 hours and require tutor plus all active-student approval. Force-majeure exceptions are handled through support/admin operations and an auditable admin override, not by bypassing this route. The booking-detail frontend collects this unchanged input in a bottom drawer on mobile and a right-side drawer on desktop.

### `booking.cancelSession`

- **Auth:** Student (proposer)
- **Input:** `{ sessionId }`
- **Output:** `{ booking }`
- **Errors:** `BOOKING_CANCELLATION_DEADLINE_PASSED` (400) after start; `BOOKING_STATE_TRANSITION` (409) if a concurrent action already moved the child; `BOOKING_PARTICIPANT_NOT_FOUND` (404) if the proposer hold row is missing
- **Description:** Student cancels an individual series session before that session starts; at least 24 hours before start returns the session hold minus a rounded 20% fee, while inside 24 hours the cancellation forfeits it (per-session penalty, #46). The booking, child session, and proposer hold are re-read under locks; the child moves to `cancelled` only from `scheduled`. If delivery completion wins a race, cancellation is rejected without a second wallet/hold change or overwriting the report. Cancellation shares the booking reschedule lock. At/after the session start it rejects with `BOOKING_CANCELLATION_DEADLINE_PASSED`. Group-series sessions cannot be cancelled (no opt-out).

### `booking.addSessionNote`

- **Auth:** Protected (tutor or student party)
- **Input:** `{ bookingId, content }` (`content` max 10,000 chars, sanitized)
- **Output:** `{ note }`
- **Description:** Adds a note to a completed session for protected API clients. The completed-booking web UI no longer exposes this mutation; the API sanitizer remains authoritative before persistence.

### `booking.getSessionNotes`

- **Auth:** Protected (tutor or student party)
- **Input:** `{ bookingId }`
- **Output:** `{ items: SessionNote[] }`
- **Description:** Returns all legacy notes for the completed booking so protected API clients can read the shared session record. The procedure remains available for API compatibility; the web client no longer queries or renders a Session notes card.

### `booking.createGroup`

- **Auth:** Verified Student (`verifiedStudentProcedure` — student role with a verified email; unverified → `FORBIDDEN`)
- **Input:** `{ tutorId, subjectId?, availabilitySlotId, modality, targetGroupSize, inviteeUserIds, scheduledStartAt, timezone?, learningGoal, requestedRoomId? }` (`subjectId` selects an active tutor specialization; `learningGoal` carries Session Notes including reference links; `targetGroupSize` 2–6, `inviteeUserIds` 1–5; duration is fixed to 90 minutes)
- **Output:** `{ booking }`
- **Errors:** `BOOKING_TUTOR_CAPACITY` (400) when `targetGroupSize` exceeds the tutor's maximum for the requested modality
- **Description:** Creates a group booking, holds the target headcount total from the proposer, invites participants, and releases the excess hold as invitees confirm; idempotency via `idempotency-key` header

### `booking.createSeries`

- **Auth:** Verified Student (`verifiedStudentProcedure`; unverified → `FORBIDDEN`)
- **Input:** `{ tutorId, subjectId?, availabilitySlotId, modality, sessions: [{ availabilitySlotId, scheduledStartAt }], timezone?, learningGoal }` (`subjectId` selects an active tutor specialization; `learningGoal` carries Session Notes including reference links; 2–4 fixed 90-minute sessions). Multiple non-overlapping sessions may reference the same availability slot when each concrete start fits that window; `assertNoIntraSeriesOverlap` rejects overlapping 90-minute sessions.
- **Output:** `{ booking }`
- **Errors:** `BOOKING_SERIES_SIZE` (400) if sessions < 2 or > 4
- **Description:** Creates a multi-session solo series booking

### `booking.createGroupSeries`

- **Auth:** Verified Student (`verifiedStudentProcedure` — unverified → `FORBIDDEN`)
- **Input:** `{ tutorId, subjectId?, availabilitySlotId, modality, sessions: [...], targetGroupSize, inviteeUserIds, timezone?, learningGoal }` (`subjectId` selects an active tutor specialization; `learningGoal` carries Session Notes/reference links; `targetGroupSize` 2–6, `inviteeUserIds` 1–5, sessions 2–4)
- **Output:** `{ booking }`
- **Errors:** `BOOKING_SERIES_SIZE` (400), `BOOKING_TUTOR_CAPACITY` (400) when the target exceeds the tutor's modality limit, `USER_NOT_FOUND` (400) for unknown invitees
- **Description:** Creates a group series with upfront per-participant holds for all sessions (FR-20, #46). When V3 is active, it requires a supported selected topic, prices at target headcount and pins the revision on the booking and sessions. A partial group is repriced from that pinned revision at confirmed headcount; each participant holds the per-session Marks times remaining scheduled sessions. With activation null, existing legacy pricing is preserved. Invitees accept/decline the full-series package via `booking.confirmInvite`/`booking.declineInvite`.

### `booking.confirmInvite`

- **Auth:** Student (invitee)
- **Input:** `{ bookingId }`
- **Output:** `{ confirmedHeadcount, targetGroupSize }`
- **Description:** Invitee confirms participation and holds Marks

### `booking.declineInvite`

- **Auth:** Student (invitee)
- **Input:** `{ bookingId, reason? }`
- **Output:** `{ declined: true }`
- **Description:** Locks the parent booking before changing the invitation and resolving remaining responses, preventing concurrent final invite decisions from racing. Declines one pending group or group-series invitation. When no pending invitees remain, the parent resolves immediately: fewer than two confirmed participants expires the booking and releases holds; a viable partial group enters `awaiting_reconfirmation` with a fresh response window; a full group enters `awaiting_tutor_review`. For active V3 group-series, a partial group is recalculated at its confirmed headcount from the pinned revision, and participant holds plus booking/scheduled-session snapshots are adjusted before reconfirmation.

### `booking.withdrawInvite`

- **Auth:** Student (booking proposer)
- **Input:** `{ bookingId, inviteeUserId, reason? }`
- **Output:** `{ withdrawn: true, inviteeUserId }`
- **Description:** Locks the parent booking before changing the invitation and resolving remaining responses, preventing concurrent final invite decisions from racing. Withdraws one pending group or group-series invitation before confirmation. The target participant is marked `withdrawn_pre_h2`, confirmed headcount is unchanged, and the invitee receives a booking notification. When no pending invitees remain, the same parent resolution as `booking.declineInvite` runs; undersized bookings release remaining holds and expire, while viable partial groups enter reconfirmation. Active V3 group-series repricing uses confirmed headcount and the booking's pinned revision.

### `booking.reconfirm`

- **Auth:** Student (participant)
- **Input:** `{ bookingId, accept }`
- **Output:** `{ reconfirmed: boolean }`
- **Description:** Participant accepts or rejects the repriced offer. For active V3 group-series, a headcount change during reconfirmation triggers a fresh pinned-revision calculation and reissues reconfirmation; the booking reaches tutor review only when every confirmed participant accepts the current snapshot.

### `booking.withdraw`

- **Auth:** Student (participant)
- **Input:** `{ bookingId, reason? }`
- **Output:** `{ withdrawn: true, late: boolean }`
- **Description:** Participant withdraws before the scheduled start; at least 24 hours before start returns held Marks minus a rounded 20% fee, while a withdrawal inside 24 hours forfeits them. At/after `scheduledStartAt`, the procedure rejects with `BOOKING_CANCELLATION_DEADLINE_PASSED`. Group-series bookings (`type: "series"` with `targetGroupSize > 1`) are rejected with `CONFLICT` (`BOOKING_SERIES_NO_OPT_OUT`) — no opt-out from the series (U4)

### `booking.listSessions`

- **Auth:** Protected
- **Input:** `{ bookingId }`
- **Output:** `{ sessions: BookingSession[] }`
- **Errors:** `BOOKING_NOT_EDITABLE` if not a series

---

## Tutor Actions (`tutorActions.*`)

### `tutorActions.listBookings`

- **RPC path:** `/rpc/tutorActions/listBookings`
- **Auth:** Tutor
- **Input:** `{ cursor?, limit?, states? }`
- **Output:** `{ items: Booking[], nextCursor }`
- **Description:** Returns bookings assigned to the signed-in tutor

### `tutorActions.proposeReschedule`

- **RPC path:** `/rpc/tutorActions/proposeReschedule`
- **Auth:** Tutor
- **Input:** `{ bookingId, sessionId?, availabilitySlotId?, proposedStartAt, proposedEndAt?, reason }` (`reason` is trimmed, required, and limited to 2,000 characters)
- **Output:** `{ booking }`
- **Description:** Tutor proposes a new fixed 90-minute time for one session; tutor proposals may be outside the original availability window and require every active student's acceptance

### `tutorActions.acceptBooking`

- **RPC path:** `/rpc/tutorActions/acceptBooking`
- **Auth:** Tutor
- **Input:** `{ bookingId }`
- **Output:** `{ booking, isOffline }`
- **Description:** Tutor accepts a booking; online attempts to create the meeting immediately and moves to `scheduled` on success. Calendar titles use `Cogito - {Competition} | {Tutor} x {Student}` or append `& Friends` for groups. Descriptions include tutor/students, the snapshotted Session Topic, Session Notes/reference links, and `/bookings/{bookingId}`. Provider failure leaves the booking `confirmed` for retry/manual fallback; offline goes `awaiting_admin_room_approval`.
- **Frontend note:** The tutor booking-detail flow presents a responsive confirmation summary before calling this unchanged procedure; the dialog does not change the input, output, or transition rules.

### `tutorActions.setMeetingLink`

- **RPC path:** `/rpc/tutorActions/setMeetingLink`
- **Auth:** Tutor (assigned tutor only)
- **Input:** `{ bookingId, url }` (`url` must be an `http://` or `https://` URL, max 2048 chars)
- **Output:** `{ bookingId, meetingUrl, status }`
- **Errors:** `BOOKING_NOT_FOUND` (404), `BOOKING_NOT_OWNED` (403), `BOOKING_NOT_EDITABLE` (400) for offline, terminal, or not-yet-confirmed/scheduled bookings
- **Description:** Records a manual meeting URL when automatic Google Meet setup is unavailable. Only the assigned tutor can use it, and only for an online booking in `CONFIRMED` or `SCHEDULED`; it updates the active meeting-attempt row, notifies confirmed participants, and writes a `tutor_set_meeting_link` audit record.

### `tutorActions.declineBooking`

- **RPC path:** `/rpc/tutorActions/declineBooking`
- **Auth:** Tutor
- **Input:** `{ bookingId, reason }` (`reason` is trimmed, required, and limited to 500 characters)
- **Output:** `{ booking }`
- **Description:** Tutor declines a booking and releases held Marks

### `tutorActions.completeSession`

- **RPC path:** `/rpc/tutorActions/completeSession`
- **Auth:** Tutor
- **Input:** `{ bookingId, sessionId?, feedback: { discussion: string[], strengths: string[], improvements: string[] }, requestKey? }` (`sessionId` required for series child sessions; each normalized nonempty field is limited to 600 Unicode code points including separators; `requestKey` is an optional UUID for identical retry replay)
- **Output:** `{ booking }`
- **Description:** Marks a scheduled session completed and deducts held Marks. Requires session discussion, strengths observed, and areas for improvement; saves one `session_completion_feedback` row atomically (per booking for solo/group, per session for series). In the same transaction it appends one `tutor_session_fee` event for the completed delivery (booking identity for solo/group; child-session identity for series), including the pinned price snapshot and gross IDR honorarium. For a series session with a prior participant no-show ledger entry, completion skips that already-charged allocation and preserves future holds; a no-show without this completion report earns no tutor fee. Malformed V3 honoraria fail before settlement writes. Concurrent completion is serialized so only one report, deduction, and fee is recorded. A series parent completes after every child is completed or cancelled, then releases residual participant holds. This is an earned-fee fact, not a payout; the RPC output is unchanged. Missing/empty feedback returns `BOOKING_COMPLETION_FEEDBACK_REQUIRED` (400).
- **Frontend note:** Cancel uses Selia confirmation dialog; complete uses `CompleteSessionDialog` for three textarea-backed tutor feedback sections (each line is a bullet and Enter adds another). Booking detail shows read-only Student notes with Session feedback directly beneath it in the same Session overview block after completion. Mutation feedback is emitted through the global toast layer and does not change this RPC contract.

### `booking.listCompletionFeedback`

- **RPC path:** `/rpc/booking/listCompletionFeedback`
- **Auth:** Protected (assigned tutor/admin may read; students need booking access plus a chargeable delivered seat)
- **Input:** `{ bookingId }`
- **Output:** `SessionCompletionFeedback[]` (`{ id, bookingId, sessionId|null, authorId, discussion[], strengths[], improvements[], version, createdAt }`)
- **Description:** Lists required completion feedback for payout review. A student sees a row only when that booking/session is completed and their wallet has the matching per-student/per-session charge event, including chargeable group-series no-shows. Pending, withdrawn, unpaid, and unfunded seats do not receive the report; a delivered series child remains readable after its parent is cancelled. New feedback is returned as canonical plaintext; rows known to predate version history are decoded from the legacy HTML-escaped form once, without backfill or truncation.

### `booking.submitAdminCompletionReport`

- **RPC path:** `/rpc/booking/submitAdminCompletionReport`
- **Auth:** Admin
- **Input:** `{ bookingId, sessionId?, feedback: { discussion[], strengths[], improvements[] }, deliveryConfirmed: true, reason, expectedVersion?, requestKey }` (`sessionId` is required for a series child; each feedback field and the trimmed audit reason are limited to 600 Unicode code points; `expectedVersion` is required to correct an existing report; `requestKey` is a required UUID)
- **Output:** Immutable report-history event (`{ id, feedbackId, bookingId, sessionId|null, version, status, actorId, actorRole, reason, deliveryConfirmed, discussion[], strengths[], improvements[], createdAt }`)
- **Description:** On the existing booking-detail admin surface, records or corrects a report for the assigned tutor after delivery confirmation and with an audited reason. Initial submission uses the tutor-completion locks and transaction, retaining the assigned tutor fee and participant funding identities; an already-completed legacy booking/session with no report receives its report without settling again. Corrections require the current version and change report text/version/history only; they do not repeat wallet deductions, fees, referrals, or rewards. The request UUID is serialized globally before booking/tutor locks across admin and tutor completion. Identical key/payload replay returns its saved event; use on another booking or with changed payload, and stale versions, conflict with HTTP 409. The transaction appends a tutor notification.

### `booking.listCompletionFeedbackHistory`

- **RPC path:** `/rpc/booking/listCompletionFeedbackHistory`
- **Auth:** Admin
- **Input:** `{ bookingId }`
- **Output:** Immutable report-history events without private idempotency payloads
- **Description:** Lists submitted/corrected versions and legacy snapshots, including actor, delivery confirmation, reason, full text snapshot, and timestamp. Known legacy escaped snapshots are decoded once on output; submitted/corrected text is already canonical plaintext. Existing reports retain their original IDs, stored text, and creation times; missing historical actor facts remain unknown. History cascades with its booking or current feedback row, so the text-only session ID does not guarantee retention after hard deletion.

### `tutorActions.markAttendance`

- **RPC path:** `/rpc/tutorActions/markAttendance`
- **Auth:** Tutor
- **Input:** `{ bookingId, attendance }` (`attendance` one of `present`/`late`)
- **Output:** `{ bookingId, attendanceState }`
- **Description:** Marks tutor attendance; only allowed within ±15 minutes of the scheduled start (`BookingNotEditableError` otherwise, so tutors can't pre-mark to dodge lateness). There is no auto-cancel: an unmarked session is instead surfaced to the admin queue via `adminBooking.listBookings({ category: "tutor_lateness_pending" })`.

### `tutorActions.markParticipantNoShow`

- **RPC path:** `/rpc/tutorActions/markParticipantNoShow`
- **Session ownership invariant:** For a series booking, `sessionId` must be a child of the supplied `bookingId`; a session from another series is rejected before any wallet deduction or attendance mutation.
- **Auth:** Tutor
- **Input:** `{ bookingId, participantUserId, sessionId? }` (`sessionId` required for series child sessions)
- **Output:** `{ bookingId, participantUserId, sessionId, forfeitedMarks }`
- **Errors:** `BOOKING_NOT_FOUND` (404), `BOOKING_NOT_EDITABLE` (400) before start+15 min, if a report already exists, or for a repeated series no-show; `BOOKING_STATE_TRANSITION` (409) if not `scheduled`
- **Description:** Marks a participant as no-show 15 minutes after the session starts (U5/TC-30); their session hold is forfeited. A solo booking transitions to `no_show`; a group booking stays live and only the target's hold is forfeited (C1); a series session keeps its state so other participants are unaffected. A series no-show is keyed to that participant and child session, and a repeated mark is rejected. Its ledger entry prevents a later delivery report from charging that allocation twice; the entry alone does not earn a tutor fee.

---

## Room (`room.*`)

### `room.list`

- **Auth:** Protected
- **Input:** Optional `{ limit, offset }` (`limit` 1–100; `offset` ≥ 0)
- **Output:** `Room[]` — active rooms
- **Description:** Lists active rooms for offline scheduling. The admin room catalog supplies `limit` and `offset` for server-side pagination; callers that omit the input retain the unbounded selector-compatible list.

### `room.listPendingApprovals`

- **Auth:** Admin
- **Input:** Optional `{ limit, offset }` (`limit` 1–100; `offset` ≥ 0; omitted input defaults to the legacy 50-row query)
- **Output:** `PendingRoomApproval[]`
- **Description:** Lists offline bookings in `awaiting_admin_room_approval`, ordered by session start, using a bounded database query when pagination input is supplied. Each item includes booking timing/participant summary and the optional requested room; bookings whose requested room was unavailable are included with `requestedRoomId: null`.

### `room.create`

- **Auth:** Admin
- **Input:** `{ name, location, capacity }`
- **Output:** `{ room }`
- **Frontend:** Admin → Operations → Room approvals → Active rooms → Add room. The form trims name/location, validates a positive whole-number capacity, and refreshes the active-room list after creation.

### `room.update`

- **Auth:** Admin
- **Input:** `{ id, name, location, capacity }`
- **Output:** `{ room }`
- **Description:** Updates an active or inactive room's name, location, and learner capacity. The admin Room approvals catalog uses this to edit room details and refreshes active-room selectors after success.

### `room.deactivate`

- **Auth:** Admin
- **Input:** `{ id }`
- **Output:** `{ room }`
- **Description:** Soft-deactivates a room so it is removed from new offline-booking selectors while historical room assignments remain intact. Repeating the request for an already inactive room is idempotent.

### `room.assign`

- **Auth:** Admin
- **Input:** `{ bookingId, roomId, startAt, endAt }`
- **Output:** `{ roomBooking }`
- **Description:** Confirms a room for an offline booking and transitions the booking `AWAITING_ADMIN_ROOM_APPROVAL → SCHEDULED`; it may also assign a new room to an already `SCHEDULED` offline booking after its prior room was removed. The room must be active and its capacity must cover the booking's target group size; an undersized room returns a validation error. Any prior requested room row is marked relocated before the confirmed row is inserted. After commit, it best-effort creates or refreshes a normal Google Calendar event with the room/location, a description headed by `Site: {room.location}` and `Room: {room.name}`, and no Meet conference; provider failure never rolls back scheduling, and repeated sync reuses the live event. A scheduled booking with an active room must use relocation instead. Notifies tutor + confirmed students (G14, #46). The admin UI invokes this from the Room approvals queue or the booking detail room controls; `bookingId` and `roomId` remain internal identifiers in the RPC input.

### `room.checkAvailability`

- **Auth:** Protected
- **Input:** `{ roomId, startAt, endAt }`
- **Output:** `{ available: boolean }`
- **Description:** Returns whether a room is free for a time slot. Booking creation performs its own capacity/overlap request inside the booking transaction; this read-only check remains available for admin room controls.

### `room.relocate`

The successful mutation also best-effort updates the existing offline Calendar event's room/location, description heading, and schedule after commit. It never adds conference data or a Meet URL.

- **Auth:** Admin
- **Input:** `{ bookingId, roomId, startAt, endAt }`
- **Output:** `{ roomBooking }`
- **Description:** Moves a booking to a different room, freeing the previous one. The destination room must be active, at least as large as the booking's target group size, and free for the slot; otherwise the move is rejected. The admin UI invokes this from the booking detail Offline room card after the operator selects the booking contextually.

### `room.cancelBooking`

- **Auth:** Admin
- **Input:** `{ bookingId }`
- **Output:** `{ cancelled: true }`
- **Description:** Cancels a booking's room assignment. While the booking is awaiting room approval, this releases its holds and transitions it to `cancelled`; it also handles pending approvals that have no room-booking row because the requested room was unavailable. The UI confirms this destructive action before sending the mutation.

---

## Notification (`notification.*`)

### `notification.list`

- **Auth:** Protected
- **Input:** `{ unreadOnly?, limit?, cursor? }`
- **Output:** `{ items: Notification[], nextCursor }`
- **Description:** Includes in-app contact-request notifications when applicable. These notifications contain request metadata and human-readable names only; contact email is never stored in the notification body or metadata. Retired economy rate-change notifications are excluded from the inbox.

### `notification.getUnreadCount`

- **Auth:** Protected
- **Input:** None
- **Output:** `{ count }`
- **Description:** Returns the number of unread notifications for the user

### `notification.markAsRead`

- **Auth:** Protected
- **Input:** `{ id }`
- **Output:** `{ notification }`

### `notification.updateReadStatus`

- **Auth:** Protected
- **Input:** `{ ids: string[], isRead: boolean }` — `ids` contains 1–100 notification IDs
- **Output:** `{ success: true }`
- **Description:** Updates the read state for selected notifications owned by the authenticated user; `isRead: false` marks them unread

### `notification.markAllAsRead`

- **Auth:** Protected
- **Input:** None
- **Output:** `{ count }`

---

## Admin Booking (`adminBooking.*`)

### `adminBooking.applyOverride`

- **Auth:** Admin
- **Input:** `{ bookingId, category, reason, affectedParticipants?, marksAction?, userNote?, internalNote? }` (`category` one of tutor_no_show/medical_emergency/technical_failure/admin_correction/student_no_show/force_cancel). Omit `affectedParticipants` and `marksAction` to use the automatic category policy (the web client always does this): `student_no_show` forfeits student holds and preserves tutor payout eligibility; every other category returns student holds and withholds tutor payout. Explicit legacy values remain accepted for backwards compatibility (`marksAction`: release_holds/compensate_credit/compensate_deduct).
- **Output:** `{ booking }` — the updated booking; resolved financial policy is recorded in `overrideMeta`
- **Errors:** `BOOKING_NOT_FOUND` (404), terminal-state override rejected (`TERMINAL_STATE_OVERRIDE`, 409 — message names the final status, e.g. "This booking is already completed and can no longer be overridden. Final bookings are locked — check state history or use a wallet correction if Marks need fixing.")
- **Description:** Force state transition bypassing the state machine; optionally adjusts held Marks per participant; records audit log + state history + participant notification
- **Frontend note:** The admin override form reads the booking roster through protected `booking.get` and presents a read-only student/tutor impact roster in a bottom drawer on mobile and a right-side drawer on desktop. The independently scrolling body keeps Preview/Override actions available in the fixed footer. The web client omits `affectedParticipants` and `marksAction`, so the selected category determines all wallet, payout, and notification effects automatically. Its review card presents booking-state, named wallet-balance, and tutor-payout outcomes before apply.

### `adminBooking.previewOverride`

- **Auth:** Admin
- **Input:** Same as `applyOverride`
- **Output:** `{ bookingId, currentState, projectedState, affectedParticipants, marksAction, tutorPayoutEligible, perParticipantImpact }` — no persistence. `affectedParticipants` includes students and tutor for notifications; `perParticipantImpact` contains student wallet movements.
- **Errors:** Same terminal-state rejection as `applyOverride` (`TERMINAL_STATE_OVERRIDE`, 409)
- **Description:** Returns the projected booking state and per-participant wallet impact before applying

### `adminBooking.listBookings`

- **Auth:** Admin
- **Input:** `{ bookingId?, search?, limit?, cursor?, category?, urgency?, escalated? }` (`search` accepts an exact human-readable booking number such as `12` or `#12`; `category` one of tutor_no_show/medical_emergency/technical_failure/admin_correction/student_no_show/force_cancel/tutor_lateness_pending — `tutor_lateness_pending` lists sessions flagged by the lateness sweep for admin review)
- **Output:** `{ items: (Booking & { bookingNumber: number, reportedAt: string | null, slaDeadline: string | null, escalated: boolean })[], nextCursor }`
- **Description:** Paginated booking list sorted by urgency. Every booking has an immutable global `bookingNumber` used as the short `#N` reference; the UUID `id` remains the internal route/relationship key. Supplying `search` filters to that exact booking number. Supplying `bookingId` performs the exact admin lookup used by `/admin-operations/bookings/:bookingId`, returning zero or one item so the detail page remains refresh-safe. For override reports, `reportedAt` comes from `overrideMeta.overriddenAt`, `slaDeadline` applies OQ-04 (30 minutes Mon–Sat 09:00–21:00 WIB, otherwise 4 hours), and `escalated` is computed against that business-hours deadline.

### `adminBooking.getBookingStateHistory`

- **Auth:** Admin
- **Input:** `{ bookingId }`
- **Output:** `{ items: BookingStateHistory[] }`
- **Description:** Returns full state transition history for a booking. The admin-only booking detail page uses this procedure to render the chronological review timeline.

### `adminBooking.adminRefund`

- **Auth:** Admin
- **Input:** `{ paymentId, reason }`
- **Output:** `{ correction }`
- **Description:** Issues a compensating ledger entry for a payment error. **In-app Marks credit only (N1, PRD §677):** credits the payer's wallet with the spend-adjusted refundable Marks, marks the payment REFUNDED, and writes a `refund_record` with `amount_idr = 0` and no `provider_event_id`. The payment provider is **never** called (purchased Marks are not convertible back to rupiah; no cash moves). **Per-payment FIFO attribution (F11):** spend is attributed to the user's credit-state payments oldest-first (`listCreditStatePaymentsForUser`), so refunding a payment whose own Marks were spent rejects with `REFUND_SPEND_EXHAUSTED`, while an unspent payment refunds its full remaining Marks (capped at the wallet's current available balance) — a refund never credits Marks that belonged to a different, already-spent payment. Errors: `BOOKING_NOT_FOUND` (404) for unknown payment/wallet, `INVALID_REFUND_STATE` (400) unless the payment is PAID/SETTLED, `REFUND_SPEND_EXHAUSTED` for fully-spent payments.

### `adminBooking.setMeetingLink`

- **RPC path:** `/rpc/adminBooking/setMeetingLink`
- **Auth:** Admin
- **Input:** `{ bookingId, url }` (`url` must be an `http://` or `https://` URL, max 2048 chars)
- **Output:** `{ bookingId, meetingUrl, status }`
- **Errors:** `BOOKING_NOT_FOUND` (404), `BOOKING_NOT_EDITABLE` (400) unless the booking is online and `SCHEDULED`/`CONFIRMED`
- **Description:** Records or replaces a manual meeting URL on an online booking as fallback when Google Meet generation failed or is disabled (U1/FR-21); only `SCHEDULED`/`CONFIRMED` bookings are editable. It updates the newest meeting-attempt row so the booking detail reads the active link, notifies confirmed participants, and writes an `admin_set_meeting_link` audit record.

### `adminBooking.cancelSeriesSession`

- **RPC path:** `/rpc/adminBooking/cancelSeriesSession`
- **Auth:** Admin
- **Input:** `{ sessionId, marksAction, amount? }` (`marksAction` one of `release`/`forfeit`/`partial`; `amount` required when `partial`, max 1000)
- **Output:** `{ sessionId, currentState: "cancelled", marksAction, affectedParticipants }`
- **Errors:** `BOOKING_NOT_FOUND` (404), `BOOKING_STATE_TRANSITION` (409) if the session is not `scheduled`
- **Description:** Cancels a single scheduled series session; the booking, child, and participant holds are locked and refreshed before settling, then the child transition is conditional on `scheduled` (U6/TC-31). The parent hold is recalculated from remaining confirmed/reconfirmed participant holds, excluding pending invitees. Solo series therefore reflect the proposer hold; group series reflect each confirmed participant's package. The booking reschedule lock serializes cancellation with proposal acceptance. It records audit + participant notifications; a concurrent completion that wins leaves settlement untouched and the cancel is rejected.

---

## Refund (`refund.*`)

### `refund.createCorrection`

- **Auth:** Admin
- **Input:** `{ walletId, amount, type, reason, bookingId? }` (`type` one of `compensate_credit`/`compensate_deduct`, `amount` > 0)
- **Output:** `{ walletId, type, amount }`
- **Errors:** `WALLET_NOT_FOUND` (404)
- **Description:** Admin-only: creates a compensating ledger entry for wallet corrections; records a `refund_record` + audit log

### `refund.listCorrections`

- **Auth:** Admin
- **Input:** `{ walletId, limit?, cursor? }`
- **Output:** `{ items: LedgerEntry[], nextCursor }` — only `compensate_credit`/`compensate_deduct` entries

---

## Support (`support.*`)

### `support.createTicket`

- **Auth:** Protected
- **Input:** `{ category, bookingId?, description }` (`category` one of tutor_late/tutor_no_show/technical/payment/other; `description` max 2,000 chars)
- **Output:** `{ ticket }`
- **Errors:** `SUPPORT_BOOKING_ACCESS` (400) — lateness categories require the reporter to be a participant; `LATENESS_REPORT_TOO_EARLY` (400) — booking must have started > 15 min ago
- **Description:** Reports a tutoring lateness/no-show or another issue; lateness/no-show categories require an associated booking started > 15 minutes ago

### `support.listTickets`

- **Auth:** Protected
- **Input:** `{ status?, limit? }`
- **Output:** `{ items: Ticket[] }`
- **Description:** Returns the authenticated user's support tickets

### `support.adminListTickets`

- **Auth:** Admin
- **Input:** `{ status?, limit?, offset? }` (`limit` default 50)
- **Output:** `{ items: Ticket[], total, limit, offset }`
- **Description:** Returns all support tickets sorted by SLA urgency (earliest deadline first)

### `support.adminResolveTicket`

- **Auth:** Admin
- **Input:** `{ ticketId, resolution }` (`resolution` max 2,000 chars)
- **Output:** `{ ticket }`
- **Errors:** `SUPPORT_TICKET_NOT_FOUND` (404), `SUPPORT_TICKET_ALREADY_RESOLVED` (409)
- **Description:** Resolves a ticket, assigns the admin, notifies the reporter, and records an audit log

> SLA auto-escalation: the `escalate-support-tickets` scheduler job (15 min) marks open tickets past `slaDeadline` as `in_progress` + escalated (OQ-04 in-app part, #46), with `whatsappTarget: "+62881011990195"` in the escalation notification metadata for the future adapter. The web support actions confirm `+62 881-0119-90195` before opening WhatsApp in a new tab.

---

## Upload (`upload.*`)

### `upload.createUploadUrl`

- **Auth:** Protected (F19 — intentionally NOT student-only: any authenticated role may mint a bounded upload URL; the tutor proof-file path needs it)
- **Input:** `{ filename, contentType, contentLength }` (`contentType` one of `image/png`/`image/jpeg`/`image/webp`/`image/gif` — photo flows are image-only, `application/pdf` is rejected; `filename` max 255 chars, no `..`/leading `/`; `contentLength` is an integer from 1 byte through 5 MB)
- **Output:** `{ uploadUrl, key, publicUrl, contentType, maxBytes, method, fields }` (`maxBytes` 5 MB; `method: "PUT"` for R2 and `"POST"` for local mode; `fields` is `{}` for both current backends)
- **Errors:** `INVALID_CONTENT_TYPE` (400), `INVALID_FILENAME` (400); local-mode `POST /uploads/*` returns 415 when the body bytes are not a recognized image (magic-byte sniff) and 413 when over the size limit
- **Description:** Returns a Cloudflare R2 presigned PUT URL whose key, content type, and declared content length are signed, or a local URL (dev, authenticated `POST /uploads/*`) for uploading a file. Browser clients using R2 require bucket CORS for the frontend origin. Uploaded objects are referenced by `key`/`publicUrl` (e.g. private achievement `evidenceUrl`, public achievement `documentationUrl`, activity cover, blog media, or user avatar). Local files are served via `GET /uploads/*` when `R2_PUBLIC_URL` is unset. The nightly `infra/r2-upload-audit.sh` HEADs bucket objects and alerts on ContentType vs key-class mismatches

## Tutor payout profile fields (2026-10-21)

`/rpc/tutor/updateMyProfile` accepts private bank-account fields and tax-profile strings (`taxLegalName`, 16-digit `nik`, optional `npwp`) inside the standard `{"json": <input>}` envelope. NIK/NPWP remain strings so leading zeroes are preserved. `/rpc/tutor/getMyProfile` returns those fields only to the authenticated tutor; public tutor discovery and `/rpc/tutor/getMyPayoutFinance` omit them. Existing published tutors may keep teaching with an incomplete tax profile; legal name and NIK are required before a new payout is prepared. `/rpc/tutor/submitForReview` does not require tax identity.

Only exact bank name `BCA` is fee-free; all other bank names incur Rp2,500 once per batch. `/rpc/tutor/getMyPayouts` with no date filters returns own honorarium compatibility summary; `/rpc/tutor/getMyPayoutFinance` returns the own gross/rate/tax/fee/net/session/history view. Admins use `/rpc/admin/getPendingTutorPayouts`, `/rpc/admin/previewTutorPayout`, `/rpc/admin/prepareTutorPayout`, and `/rpc/admin/recordTutorPayoutTransfer` for the versioned two-step external transfer workflow. Admin APIs also provide audited tax defaults/overrides, reasoned void, and reconciliation resolution. No RPC executes a bank transfer.

Numeric Marks fields returned by wallet, booking, pricing, and analytics procedures remain numbers. The web client presents those values with the shared `CogitoMarks` symbol component; this is presentation-only and does not change RPC inputs or outputs.

The 2026-09-08 Invite Tutor card height and Invitations pagination alignment corrections are presentation-only; tutor invitation RPC paths, envelopes, inputs, and outputs are unchanged.

## Sidebar section presentation (2026-10-23)

Role sidebar sections collapse independently in local mounted UI state. No RPC
input/output, HTTP path, access rule, or persistence contract changes; the
existing `booking/listMine` action-count query remains unchanged.

### KOL responsive polish checkpoint

KOL responsive checkpoint (2026-10-25): frontend layout only; no endpoint, input, response, envelope or error-contract change. Existing synthetic settlement wire tests still pass. This is not live API or authorization evidence.

### Economy/payout responsive verification (25 October 2026)

No procedure, input, response, authorization or submit/retry identity changes. `playwright.finance-layout.config.ts` uses synthetic session/RPC responses on mock origin 3357, with no API process. Its layout checks do not verify API validation, accounting or replay behavior.

### Canonical KB/calendar editor pages (25 October 2026)

Existing `adminContent.list/categories/create/update/remove/uploadPdf` contracts, version checks, reason requirements and server-side admin authorization are unchanged. `/knowledge-bank` and `/calendar` expose their corresponding editor only to admin sessions; student/tutor readers do not request adminContent procedures. `/admin-content` redirects admins to `/knowledge-bank`, and other roles to `/dashboard`. Reader caches for `content.listStudentResources` and `content.listCompetitions` are invalidated after their corresponding save/delete.

## Activities marketing consumer (2026-10-26)

Marketing `/[locale]/activities` uses anonymous `POST /rpc/classes/list` with
`{"json": {}}` and validates the `{"json": [...]}` response. Existing public
class fields are unchanged; list/get now additionally allowlist nullable
`titleId` and `descriptionId`. Website Indonesian uses a nonblank Indonesian
value, otherwise English; the English app retains its current copy. Published
and postponed classes are accepted; drafts remain private. No tutor identity,
payout, roster or meeting fields are added. This slice adds no Activities/Other
API: Others continues to read published legacy Sanity events until its separate
DB/admin-authoring cutover. Class CTA links use the app `/classes/:id` route.

The Activities class-row layout does not render class covers or placeholders;
this presentation follow-up does not change the public class API contract.

The compact Activities class-row text omits description display only; the
public title/description API and enrollment links remain unchanged.

### Academy capacity policy (2026-10-29)

`admin.saveAcademyClassDraft` and `admin.publishAcademyClass` do not compare session capacity with tutor `onlineMaxClassSize` or `offlineMaxClassSize`. Admin sets Academy capacity; managed-room limits still apply. Endpoint inputs and outputs are unchanged.

Public classes list/get competition and parent projections include lightTextColor, lightBackgroundColor, darkTextColor and darkBackgroundColor (nullable).

<!-- Student referral dashboard, 2026-10-29 -->

Student referrals: `/rpc/referral/getMine` now includes `friends` scoped to the authenticated referrer (name, signup date, first completed paid session date, credited Marks). The page shows a semester sidebar and invited-friends table with account-created/completed-session states; zero credited Marks remains visible when no reward was granted. No migration or environment changes required.

### Tutor honorarium in booking detail (2026-10-29)

Admin responses from /rpc/booking/get include tutorFees (id, bookingSessionId, grossHonorariumIdr, scheduledStartAt, payoutStatus); non-admin responses omit tutorFees. Fees are scoped to the booking and its tutor.

Academy class scheduling (2026-10-29): the admin session form accepts start date/time and duration in minutes (default 60). Editing derives duration from existing timestamps; saving computes endAt as startAt plus duration. The API and stored startAt/endAt contract remain unchanged; no migration or environment change is required.

Academic class references (2026-10-30): academy_class.class_number is a database-generated serial with a unique constraint (migration 0076_academy_class_number). Admin class reads, public catalog responses and class session report rows expose classNumber. Session Reports displays/searches CLS-{classNumber}; UUIDs remain the relational identifiers. Applying 0076 and restarting API processes is required before running this schema. Migration has not been applied by this change.

Tutor pricing (V3 only): Cogito admins own all honorarium rates. Tutor profile updates reject changed `prices` or `baseRatesIdr` even before an economy revision is active. Tutor onboarding does not require legacy rates; without active pricing, the UI shows an admin-configuration message instead of editable inputs. Configure pricing through admin economy settings before new sales.

## Referral UI refresh (30 October 2026)

Student invitation and semester summary still consume `/rpc/referral/getMine`; admin Activity and usage drawer consume `/rpc/adminReferral/listUsage`. KOL campaign procedures are unchanged. No request or response contract changes.

### `POST /reports/student/list` (30 October 2026)

- **Auth:** Student (self only) or admin (studentId required). Anonymous 401; tutor/other student 403; admin without selection 400; unknown student 404.
- **Input:** `{ studentId? }`.
- **Output:** `{ studentName, generatedAt, periodStart, timezone, reports }`. Each report includes source-qualified `id`, searchable `reference`, `title`, `type` (private/cohort/masterclass), scheduledStartAt, metadata and feedback sections. Only eligible recorded reports in the existing three-calendar-month window are returned.
- **Privacy:** private/no-store; existing reportExport rate limiting applies.
- **PDF selection errors:** empty/missing/duplicate/malformed/more than 100 IDs return 422; stale or ineligible IDs return 409.

### Unified session reporting catalog

`POST /rpc/booking/listReportSessions` accepts `{"json": {}}`. Admins receive ended private solo/group bookings and series children; tutors receive only their assigned bookings. Other roles are denied. Output rows include `id`, `bookingId`, nullable `sessionId`, `reference` (`BKG-number[-Sposition]`), title, bookingType, startAt/endAt, mode, reportId/reportVersion, canRecord and canEdit. This is read-only; submission still uses `tutorActions.completeSession` or `booking.submitAdminCompletionReport`, with existing authorization and settlement checks.

## Others article API (2026-10-30)

`POST /rpc/publicContent/activities/list`, body `{"json":{"locale":"en"}}`
(or `id`), returns `{json:[{id,title,description,imageUrl,location,startAt,
status,body}]}`. Published only; no author/version/internal locale fields.
`imageUrl` is `null` when no cover is set.
Indonesian falls back to English independently per field; `status` is upcoming
or completed based on the single `startAt` date and time. Dates are ISO
instants, shown as WIB by clients. Admin-only `/rpc/adminActivities/list`,
`/save`, `/remove`. Save requires `titleEn`, optional nullable `titleId`,
`descriptionEn`, nullable `descriptionId`, nullable HTTP(S) `coverUrl`, `location`, ISO
`startAt`, rich `bodyEn`, nullable `bodyId`, and `state`
(draft/published/cancelled/postponed). Updates require `id` and
`expectedVersion`; remove requires both. Conflicts return CONFLICT without
overwriting. Rich body uses existing safe FAQ doc format and rejects unsafe
links. The Activities admin editor accepts one language per article and stores
it in the `En` fields with Indonesian fields null; public reads therefore show
the same saved article for either locale. There is no registrationLink input.
The admin editor uploads an optional cover image through the protected Upload
Module and saves its HTTP(S) public URL; pasted external cover URLs remain
accepted, and replacing or removing a cover does not delete the uploaded object.

Competition catalog listing and V3 economy parent reads exclude superseded
migration 0027 seed records. RPC shapes are unchanged; catalog list results omit
those superseded rows.

### KB/calendar management controls (2026-10-30)

Admin resource and event lists use tables. Calendar education levels are `sd`, `smp`, `sma`, `mahasiswa`; scale is `international` or `national`, validated by the authoring API. Dates use the shared date picker in WIB, preserving existing times. Manual order is hidden; new entries default to zero and edits retain stored order. Resource categories render verbatim. Admin-only `/rpc/adminContent/previewPdf` accepts `{ "json": { "fileId": "..." } }` and returns a base64 PDF plus its filename, including archived/unattached files; authoring must be enabled. The browser renders a temporary PDF blob and revokes its URL when closed/replaced. Web CSP permits blob frames; deploy the updated nginx configuration with the web app. No database migration is required.

KB/calendar management refinement: compact rows, shared TablePagination (10 records per page over the loaded admin collection), search resets pagination, no active/archive filter or manual reload control. Existing TanStack Query refresh and mutation invalidation remain. Calendar create/update/delete accept an omitted reason and generate an operation-specific audit reason; Knowledge Bank changes still require a reason. Deploy matching API and web changes together; no environment or database migration changes.

### Booking exact top-up (2026-10-30)

Private booking summaries now quote the current Marks shortfall using the existing payment quote and purchase RPCs. A drawer confirms the exact IDR price and opens hosted payment in a separate tab so booking selections remain available. Returning to the booking tab refreshes the wallet; Check balance also refreshes it. Continue booking becomes available when the wallet has sufficient available Marks. Booking submission still validates current availability and price; payment does not reserve a slot. Same-tab redirect restoration and automatic booking submission are not implemented. Provider/browser acceptance remains pending.

Classes exact top-up now uses a confirmation drawer and opens hosted payment in a separate tab. Returning refreshes wallet and enrollment state. Check balance and Continue class checkout allow explicit refresh and return to the existing installment funding controls. Payment still does not extend seat reservation expiry; funding continues through existing server validation. Browser/provider acceptance is pending.

Migration 0078_remove_superseded_competition_seeds removes only the seven parent and 21 specialization seed IDs from migration 0027. It aborts atomically if pending tutor selections, booking snapshots/topics, economy revisions or foreign-key references still use them; clean up those references explicitly before retrying. Canonical migration 0029 rows and audit history remain. Migration authored but not applied or database-tested.

Seed competition taxonomy: seed.ts now inserts the seven canonical parent competitions and 34 specializations (including Law Debate), with migration-0056 parent palettes, before assigning review tutor subjects. Missing rows are inserted by slug in one transaction; existing catalog edits and archive status are preserved. Seed code updated only; database seed not executed.

Initial data ownership (2026-10-30): migration 0027/0028 retain schema creation only; 0029/0041/0047 retain no-op journal slots. Competition taxonomy (7 parents, 34 specializations including Law Debate), Marks packages and default economy config are inserted only by apps/server/src/seed/seed.ts. Non-test seed preserves existing config/catalog values; test seed retains its explicit economy reset. Existing databases are not retroactively changed by editing these migrations; 0078 remains the cleanup for obsolete 0027 seeds. Migration 0056/0057 palette backfills remain for existing rows; they create no records. For a fresh database, run schema migrations then the server seed. No migration or seed was executed for this change.

V3 seed alignment (2026-10-30): server seed and standalone seed-packages derive package defaults from DEFAULT_V3_ECONOMY_CONFIG (50/350000, 150/975000, 250/1500000, 500/2750000). After canonical taxonomy and review admin creation, server seed transactionally initializes and activates a new PRD-default V3 revision only when no revision is active; it preserves and validates an existing active revision and does not activate an unrelated saved draft. Review tutor seed no longer writes legacy prices/baseRatesIdr and clears those fields on its existing demo profile. New presentation bookings use an assigned active specialization, active V3 revision, V3 snapshots and quote-derived Marks holds. Existing legacy presentation bookings cause an explicit reset-required error. This supersedes earlier notes describing seedEconomyConfig and legacy seed pricing. Runtime compatibility removal is still pending. No database migrate, seed or reset was executed. Focused package-default test passed (1 test, 4 assertions); server typecheck remains blocked by the existing unused MODALITY import in tutor.service.ts; live seeding is unverified.

FAQ ordering: admin FAQ entries support drag ordering (or ArrowUp/ArrowDown on Move). POST `/rpc/adminFaq/reorder` accepts `{"json":{"ids":["faq-id"]}}` and returns the ordered admin list. Order is persisted in the existing sortOrder column and shared by full/landing public lists across locales. New entries append after the largest saved position; ties use creation time then ID. No database migration or environment change is required.

## Admin meeting retry

`POST /rpc/adminBooking/retryMeeting` accepts `{"json":{"bookingId":"..."}}`. Admin only. It retries Google Meet creation for one confirmed online booking with a recorded failed Google Meet attempt, audits the action, and returns `{bookingId, scheduled}`. A failed retry leaves the booking confirmed for another attempt or manual-link setup.

Referral page (1 November 2026): displays signup-to-reward flow, configured welcome/referrer rewards, semester cap progress, code/message copy, and one Referrals table covering users and reward history with separate status and completion-date columns. API contracts, reward rules and operations are unchanged.

Admin Referrals tabs (2026-11-01): this navigation change adds no RPC inputs or outputs. Activity uses `/rpc/adminReferral/listUsage`, Campaigns uses `listKolCampaigns` / `createKolCampaign`, and Commissions uses the existing KOL decisions, monthly CSV and settlement procedures under `/rpc/adminReferral/`. Request/response envelopes and financial rules are unchanged. `view` is a web route search parameter, not an RPC field.

### Blog rich text authoring (2 November 2026)

Blog admin article responses include `bodyMedia: BlogMediaDto[]` for image and embed-poster references in either language body. Body runs preserve whitespace around formatted text.

`adminBlog.createArticle` accepts `{}` and stores a nullable category for drafts. Admin article `category` and list `categoryId` can be null. `adminBlog.updateArticle` accepts null category for unpublished drafts; publishing requires categoryId. Category create accepts parentId for one-level subcategories. Partial shared-detail updates preserve omitted cover, people and notes fields.

POST `/rpc/adminBlog/categories/delete` accepts `{"json":{"categoryId":"...","expectedVersion":1}}` and returns the deleted id in the standard envelope. Admin-only. Deletes only categories without article references (including drafts/archived articles) or child categories. Stale versions return VERSION_CONFLICT; referenced categories return BLOG_CATEGORY_INVALID.

adminBlog.createArticle/updateArticle accept optional nullable featuredTutorName and reviewedByName (trimmed, max 200 characters). Admin get returns both manual fields; public cards tutorName falls back to the manual featured name. Public article get adds reviewerName, preferring the linked reviewer name then the manual value. Manual names do not create tutor accounts or profile links.

### Specific login errors (7 November 2026)

Email sign-in maps Better Auth INVALID_EMAIL_OR_PASSWORD failures after credential validation to USER_NOT_FOUND, INVALID_PASSWORD, or GOOGLE_SIGN_IN_REQUIRED (Google account without a usable password). Linked Google accounts with passwords use password validation. Other failures remain unchanged. This intentionally exposes email registration/provider status on failed login; existing auth rate limits still apply. No migration or environment change.

### Explicit Google signup (7 November 2026)

Google disables implicit signup. Only the signup form sends requestSignUp: true. Google callback errors return to /login and show a dismissible persistent toast; signup_disabled provides guidance to choose another account or sign up, and other errors show retry guidance. The error is removed from the URL after display while preserving the return destination. Google prompts for account selection and consent. No migration or new environment setting.

## November 2026 student signup consent

`POST /api/auth/sign-up/email` additionally requires `consent` with `termsAccepted: true`, `termsVersion: "2026-11"`, and `ageGroup: "adult" | "minor"`. For minors, `guardianName`, `guardianRelationship` (`father`, `mother`, or `guardian`), and `guardianAccepted: true` are required. It is recorded atomically with signup and referral selection. `POST /rpc/referral/saveGoogleChoice` uses the standard `{ "json": { "code": null, "consent": ... } }` envelope and records the same consent before clearing the new Google student's pending referral choice. Tutor `submitForReview` accepts `acceptTerms: true` and `termsVersion: "2026-11"` for a new acceptance; stale versions cannot satisfy the current gate.

## Office server-to-server API

These endpoints use ordinary JSON, independent of the oRPC `{json: input}` envelope. They are present in `/openapi.json`, have no CORS response headers, and return `Cache-Control: no-store`. Keys are compared through fixed-length SHA-256 digests with timing-safe comparison and never logged.

- `GET /office/snapshot`: `Authorization: Bearer <OFFICE_READ_KEY>`; 401 for missing/wrong/unset key, 120 authenticated calls/hour across replicas. Redis caches the snapshot for 120 seconds. Includes system, queues/items, accounts, 7d/30d/90d/thisMonth periods, upcoming sessions, tutors, classes, referrals, calendar, student-facing pricing, taxonomy, content, admin counts and latest 200 audit records. Unavailable facts are null. All calendar-day reporting uses WIB. No tutor fee rate cards or private identity fields are projected.
- `POST /office/actions/:name`: separate OFFICE_WRITE_KEY, 60 authenticated calls/hour; 403 unless OFFICE_WRITES_ENABLED is exactly `true`. Body `{dryRun:boolean,idempotencyKey:UUID,officeItemId:string,requestedBy:string,approvedBy:string,input:object}`. Maximum HTTP body 1 MiB. Response `{ok:true,dryRun,id,appUrl,result}` or `{ok:false,code,message}`. Replays within seven days return the first committed result. No delete or financial/approval/admin capabilities exist.

Action names: `referrals.createKolCampaign`, `referrals.retireKolCampaign`, `calendar.saveDraft`, `calendar.publish`, `blog.saveDraft`, `blog.publish`, `activities.saveDraft`, `activities.publish`, `faq.saveDraft`, `faq.publish`, `knowledge.addDraft`. Draft updates accept optional `id`; publish takes `id` (blog also `lang`). Campaign create uses existing admin KOL fields; retirement keeps attribution and commission history. Blog takes lang/title/body/category (root or subcategory ID), optional subcategory/slug/coverImageUrl/coverDescription/mainKeyword/secondaryKeywords and supported SEO fields; the cover is saved on the specified language version. Activities title/shortDescription/location/dateTime/body/coverImageUrl; FAQ question/answer/category/onLanding; knowledge title/description/category/fileUrl. Calendar uses existing competition fields. The implementation schemas remain the validation authority.

Assets must originate at `https://office.cogitoacademy.id/`; redirects are refused. Knowledge PDFs are bounded at 20 MiB, validated as PDF and saved unpublished; publishing stays in app. Calendar/KB authoring requires the existing database-content activation configuration. Office action audits store actor `office`, requestedBy, approvedBy and officeItemId privately, while the snapshot audit projection exposes only actor class and target metadata.

Events use `{id,type,occurredAt,data}` with `X-Cogito-Timestamp` Unix seconds and `X-Cogito-Signature: sha256=<hex HMAC-SHA256(secret,timestamp+'.'+rawBody)>`. Payloads contain only allowlisted IDs, refs, states, counts, amounts and app links. Receivers must deduplicate event IDs and verify timestamp freshness.

Office PR #364 review corrections: attribution capture remains bounded raw first/last touch internally; snapshot exports only approved sources (direct, instagram, facebook, google, whatsapp, school, event, friend, other) and campaign labels from operator-approved `OFFICE_CAMPAIGN_LABELS`; unmatched identifiers collapse to empty (the default map approves only test) and unknown sources to other. Client campaign values match exactly (case-sensitive) and are never used as display labels. Manual source overrides retain precedence; campaign still uses first touch. FAQ accepts 20,000 characters and splits into runs of at most 5,000. Private PDF ingestion uses pdf-lib parsing with pages, rejects encrypted/malformed documents; this is structural validation, not malware scanning. Overdue events deduplicate by session reminder identity from the first observed overdue day (day >= 1), never read updates. Payout service operations contain one payout with allocated sessions: each transition exports count=1 and that operation amount, never historical totals. Office DB acceptance suites run in isolated guarded coverage partitions to prevent BullMQ mock leakage. No production migrations were applied during this repair.

Invitation signup: `/login?redirect=/invite?token=...` preserves the tutor invitation when switching to signup. New invitees use email OTP signup with the invited email fixed; Google signup and referral input are omitted in this flow. `POST /api/auth/sign-up/email` accepts optional `tutorInviteToken`. Only a matching, unexpired, invited token (SHA-256 lookup, row locked during signup) bypasses student consent storage. Invalid invitation tokens return 400. The invitation is claimed separately after login; tutor consent remains required in onboarding. No schema/env changes. Test with a fresh invite, its matching inbox OTP, then Claim Invitation and complete tutor onboarding; expired/revoked/wrong-email tokens must fail. Live invitation/inbox acceptance remains unverified.

## Referral campaign partners (11 November 2026)

`POST /rpc/adminReferral/createKolCampaign` accepts optional `campaignType` (`internal` or `kol`, omitted means `kol`), nullable optional `partnerName`, `bankName`, `bankAccountNumber`, `bankAccountHolderName` (trimmed strings, max 100 each), and `notes` (max 600). Names are free text; no partner directory is required. Blank metadata is persisted as null. Account numbers remain strings, including leading zeroes. `internal` campaigns permit zero commission; `kol` requires a positive flat or percentage component. Existing date, code, attribution and numeric limits still apply.

Create/list campaign responses and `listKolCommissions.items` include these six metadata fields. `getKolSettlement` adds `campaign: { name, campaignType, partnerName, bankName, bankAccountNumber, bankAccountHolderName, notes } | null`. `listUsage.items` adds `campaignType` and `partnerName`; search also matches partner names. All these procedures remain admin-only; student referral responses do not include bank details. Request/response envelopes remain `{ "json": input }` and `{ "json": data, "meta": [...] }`.

Monthly reconciliation CSV adds Campaign type, Partner / KOL, Bank, Bank account number, Bank account holder and Campaign notes on summary and entry rows. Selection remains based on purchase/settlement activity in the WIB month, not a complete inventory of all campaigns. CSV account values are quoted strings; import the account column as text in spreadsheet software to preserve leading zeroes. Formula neutralization remains enabled for free text.

### Office environment provisioning

Office deployment note: OFFICE_READ_KEY and OFFICE_WRITE_KEY are backend credentials; OFFICE_WEBHOOK_SECRET signs outgoing events. The production vault sets OFFICE_WRITES_ENABLED=true; write routes still require OFFICE_WRITE_KEY and their normal validation. Adding vault configuration does not install Office endpoints in a deployment that lacks the Office implementation.

### Office integration contract (13 November 2026)

Office server-to-server contract: GET /office/snapshot now includes referenceData.competitions and referenceData.blogCategories ({id,label,parentId}), referenceData.faqCategories and referenceData.campaigns ({id,label}). Existing taxonomy and analytics fields retain their shape. POST /office/actions/:name still accepts the same eleven names and the ordinary JSON envelope {dryRun,idempotencyKey,officeItemId,requestedBy,approvedBy,input}; this is not an oRPC json wrapper. KOL result and replay omit partner/bank/notes fields. Action URLs now use real app routes; blog links carry the article ID. GET /openapi.json includes concrete action paths with runtime-derived input schemas and typed results; production/staging documentation access remains disabled. A portable Office-only specification is checked in at docs/office-openapi.json (regenerate with bun scripts/export-office-openapi.ts); request/response examples are in client/OFFICE-INTEGRATION-HANDOVER.md.

## Campaign signup Marks (14 November 2026)

`POST /rpc/adminReferral/createKolCampaign` requires `welcomeMarks`: integer 0–100,000, alongside the existing campaign fields, in the `{ "json": <input> }` envelope. Creation and `/rpc/adminReferral/listKolCampaigns` return `welcomeMarks`. Office `referrals.createKolCampaign` uses the same required input. Saved campaign reward terms remain immutable; 0 disables the signup credit for that campaign.

### Campaign expiry extension and retirement (1 December 2026)

`POST /rpc/adminReferral/extendKolCampaign` accepts `{ id, expiresAt, reason }` in the `{ "json": <input> }` envelope. `expiresAt` is coerced to a date and must be later than the campaign's current expiry and later than the server time. The service updates only `expiresAt`; it does not change `code`, `welcomeMarks`, `flatAmountIdr`, `percentBps`, `attributionWindowDays` or any saved `referral_choice` snapshot. The action requires a 3–600 character reason and writes `kol_referral_campaign_extended` audit evidence. Retired campaigns are rejected.

`POST /rpc/adminReferral/retireKolCampaign` accepts `{ id, reason }`. It sets `retiredAt`, stops new signups through the existing campaign-active policy and preserves attribution, commissions and saved choices. Repeated retirement returns the existing row without another audit write. The action writes `kol_referral_campaign_retired` with the before/after `retiredAt` and reason. Retired campaigns cannot be extended or paused/resumed. The campaign code remains globally reserved; a new campaign cannot reuse it.

`listKolCampaigns` continues to return retired rows with `retiredAt`, and the Campaigns table shows Active, Scheduled, Paused, Expired or Retired status. No migration is required.

### Transactional email branding (15 November 2026)

Tutor invitations and queued notifications use the welcome email layout and inline header image. Shared email buttons use white text. The shared layout has no footer. Resend attaches the bundled header when HTML references its CID, including non-auth categories. API payloads and dispatch eligibility are unchanged; no environment change is required.

### Admin tutor introduction editing

POST /rpc/adminTutor/updateTutorIntroduction (admin only): envelope {"json":{"tutorProfileId":"...","version":0,"affiliation":"Headline","shortBio":"Brief description"}}. Returns the updated profile in the RPC json envelope. Headline max 255 characters; description max 2000 characters and 50 words. Stale versions reject.
