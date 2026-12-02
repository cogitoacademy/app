# Referral campaign lifecycle screenshots

Captured 1 December 2026 from the real `KolCampaignsSection` and Selia components through the synthetic Vite fixture (`packages/e2e/playwright.kol-campaign-synthetic.config.ts`).

Auth session and `adminReferral.listKolCampaigns` are stubbed in the browser; no API process, database, auth, email, payment or referral write was used. Campaigns and bank details are examples.

- `01-campaign-statuses.png` — Campaigns table with Active, Expired, Paused and Retired statuses at 2300 × 1300.
- `02-campaign-actions.png` — Row action menu: Extend expiry, Pause/Resume and Retire campaign.
- `03-extend-expiry-dialog.png` — Extend expiry dialog with WIB date/time, current expiry and required reason.
- `04-retire-dialog.png` — Retire confirmation explaining that history is preserved and the code stays reserved.

The synthetic test is `captures campaign statuses, lifecycle actions and dialogs` in `packages/e2e/src/specs/kol-campaign-synthetic.spec.ts`.
