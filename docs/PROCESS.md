# Delivery Process

Added in PM-03. This doc covers how work moves through the team: who decides what, when a Jira issue is ready to start, when it is done, and how the client asks for a change. How code gets from a branch to `main` is in [CONTRIBUTING.md](../CONTRIBUTING.md). Bugs, severity and the device matrix are in [QA.md](./QA.md).

## Team and Roles

- **Developers.** Three developers share the lead role. Nobody is the permanent lead. `.github/CODEOWNERS` names their review areas: DEV-A (mobile app and `packages/ui`), DEV-B (`supabase/`) and DEV-C (admin app and `.github`).
- **Sprint facilitator.** The facilitator role rotates every sprint. The facilitator runs the sprint ceremonies (planning, review or demo, retro), runs bug triage (see [QA.md](./QA.md#triage)) and owns the impact estimate for change requests that arrive during the sprint.
- **Client approver.** The restaurant owner is the single client approver for designs, UAT and store listings. Each of the owner's decisions is recorded in the decision log (see [Client Decisions and ADRs](#client-decisions-and-adrs)). Change requests need the owner's approval in writing (see [Change Requests](#change-requests)).

**This repo is public.** Do not put costs, prices, contract terms, client emails or anyone's personal contact details in it. Keep those in Jira and refer to them by Jira key.

Facilitator rotation. Fill in a row at each sprint planning:

| Sprint | Facilitator |
|---|---|
| 1 | _to fill in_ |
| 2 | _to fill in_ |
| 3 | _to fill in_ |

## Definition of Ready

A Jira issue can enter a sprint only when all of these are true:

- [ ] **Acceptance criteria are written** in the issue.
- [ ] **A design link is attached**, or the issue says N/A (no UI, or no design needed).
- [ ] **Dependencies are done or stubbed.** Each issue it depends on is Done, or there is an agreed stub (for example a placeholder RPC or seed data) the work can build against.
- [ ] **Client inputs are available or an agreed placeholder is in place.** For example: brand assets, loyalty rules or legal text. A placeholder must be agreed, and the issue must name what replaces it later.
- [ ] **It is estimated** in story points.

An issue that fails a check stays in the backlog. The facilitator raises missing client inputs with the owner.

## Definition of Done

An issue is done only when all of these are true. The second column says how each item is checked in this repo today.

| Item | How it is checked |
|---|---|
| **Code reviewed (1 approver)** | One approval from another developer on the PR, then squash merge (see [CONTRIBUTING.md](../CONTRIBUTING.md#workflow)). |
| **Unit/RLS tests added** | Jest tests for app and package code, run by `pnpm test`. pgTAP tests in `supabase/tests/database/` for migrations and RLS policies, run by `pnpm db:test`. CI runs both. What each layer tests, where tests go and the coverage expectations are in [TESTING.md](./TESTING.md) (link added in QA-01). |
| **AC verified on staging by someone other than the author** | There is no staging environment yet ([ARCHITECTURE.md](./ARCHITECTURE.md#environment-management); DEVOPS-01 plans one). Until it exists, a developer other than the author checks each acceptance criterion on a dev client build against the hosted Supabase dev project (or the local stack for database-only work), and says so in the PR or the Jira issue. |
| **a11y basics** | The accessibility checklist in the PR template is complete. |
| **Data inventory updated for any new data field (LEGAL-04)** | The privacy inventory check in the PR template is complete. The LEGAL-04 data inventory does not exist yet; until it does, list every new personal data field in the PR's Notes so it can be added later. |
| **Observability/analytics events where relevant** | New or changed analytics events are listed in the PR template's Analytics section. Error reporting to Sentry is not wired yet (PLAT-04), so there is nothing to check on the observability side until then. |
| **Docs/Help updated** | The docs that own the topic are updated in the same PR (see [Keeping Docs Current](./README.md#keeping-docs-current)). The app has no in-app Help yet, so for now this means the docs only. |
| **No open S1/S2** | No open S1 or S2 bug is linked to the issue (severity levels are defined in [QA.md](./QA.md#severity)). |

Existing repo rules from [CONTRIBUTING.md](../CONTRIBUTING.md) also apply. They are not part of the ticket's list, but an issue is not done without them:

- All five required CI checks are green on the PR.
- If the PR adds migrations, they have been applied to the hosted dev project with `supabase db push`.

## Client Decisions and ADRs

Architecture decisions are written as ADRs. Client decisions (date, decision, approver) are recorded in the decision log. Both live in [docs/adr/README.md](./adr/README.md). The decision log is the record of every client decision, including change-request approvals; other tables (such as the change-request register below) only track status and point to it.

## Change Requests

A change request is anything the client asks for that is not in the agreed scope baseline (see [Scope Baseline](#scope-baseline)). It follows these steps:

```mermaid
flowchart TD
  A["Client asks for a change<br/>in writing"] --> B["Facilitator opens a Jira issue<br/>and logs it in the CR register"]
  B --> C["Impact estimate within 3 business days:<br/>points, milestone, cost"]
  C --> D{"Owner approves<br/>in writing?"}
  D -->|"yes"| E["Add to the Jira backlog<br/>and the decision log"]
  D -->|"no"| F["Record the rejection<br/>in the decision log"]
```

1. **Request.** The client sends the request in writing (email, or a comment the team can link to). A verbal request is written up by the developer who heard it and sent back to the owner to confirm. The facilitator creates a Jira issue for it, attaches a filled-in [change-request template](./CHANGE-REQUEST-TEMPLATE.md) there, and adds a row to the register below.
2. **Impact estimate within 3 business days.** The sprint facilitator makes sure the team estimates the change in story points, the milestone it would move, and its cost, and sends the estimate to the owner within 3 business days of receiving the request.
3. **Written approval.** The owner approves or rejects the estimate in writing. Nothing is built before approval.
4. **Backlog.** An approved change goes into the Jira backlog. It follows the Definition of Ready like any other issue. The decision (approved or rejected) gets a row in the [decision log](./adr/README.md#client-decision-log).

### Change-Request Register

Every request gets a row here, approved or not. Costs and the client's written approval stay in the Jira issue, not in this public repo.

| CR | Jira issue | Received | Summary | Points | Milestone impact | Status |
|---|---|---|---|---|---|---|
| _CR-001_ | | | | | | |

Status is one of: Received, Estimated, Approved, Rejected. Approved and Rejected rows also have a row in the decision log, with the CR number as its reference.

### Scope Baseline

Scope creep is tracked against the baseline: the backlog agreed with the client at sprint 1 planning, as it stands in Jira (PM-01).

| | Points |
|---|---|
| Baseline (to be agreed with the owner at sprint 1 planning) | _to fill in_ |
| Approved change requests to date | _sum of approved CRs_ |
| Current scope | _baseline + approved CRs_ |

Update this table each time a change request is approved.

## Owner Actions

These parts of PM-03 cannot be done from the repo:

- Publish the Definition of Ready and Definition of Done in Jira (for example in the board's description or a pinned Jira page) and link back to this doc.
- Agree the [change-request template](./CHANGE-REQUEST-TEMPLATE.md) with the client at kickoff or the first demo, then fill in its "Agreed" line.
- Fill in the facilitator rotation and the scope baseline above.
- Keep the [ADR index](./adr/README.md#index) linked: confirm the ADM-05 ADR link works once that PR merges, and add the POS-01 and LEGAL-05 ADRs when they are written (PM-03 acceptance criterion).
