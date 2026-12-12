# Architecture Decision Records and Decision Log

Added in PM-03. This folder holds the team's architecture decision records (ADRs) and the client decision log.

## What an ADR Is

An ADR is a short document that records one significant decision: the context, the options considered, the choice and its consequences. It explains later why the code is the way it is.

Write an ADR when a decision:

- picks a framework, library, vendor or hosted service (for example the admin web framework or the POS integration);
- is hard or expensive to undo; or
- the client has to approve (for example how personal data is retained).

Small decisions that only affect one file go in a code comment or in the doc that owns the topic (see [Keeping Docs Current](../README.md#keeping-docs-current)).

Decisions made before this log existed are summarised in [ARCHITECTURE.md](../ARCHITECTURE.md#summary-of-key-decisions). New significant decisions are ADRs.

## How to Write One

1. Copy [0000-template.md](./0000-template.md) to `NNNN-short-title.md`, using the next free number in the index below (for example `0004-image-storage.md`). If another open PR takes the same number first, renumber yours when you rebase.
2. Fill in every section. Set the status to **Proposed**.
3. Add a row to the index below in the same PR.
4. Open the PR with the ticket's Jira key, as for any other change. Reviewers discuss the decision on the PR.
5. An ADR may be merged as **Proposed**, for example while it waits for the client. When the decision is made, set the status to **Accepted** (or **Rejected**) in a follow-up PR, and update the index. If the client approver had to sign off, add a row to the [client decision log](#client-decision-log) in the same PR.
6. Do not rewrite an accepted ADR. To change a decision, write a new ADR, and set the old one's status to **Superseded by NNNN**.

## Index

| No. | Decision | Status | Ticket |
|---|---|---|---|
| 0000 | [Template](./0000-template.md) | n/a | PM-03 |
| 0001 | [Admin web framework](./0001-admin-web-framework.md) | Proposed, ADM-05 | ADM-05 |
| _TBD_ | _Title TBD_ | Not yet written | POS-01 |
| _TBD_ | _Title TBD_ | Not yet written | LEGAL-05 |

The 0001 link works once the ADM-05 pull request is merged. The POS-01 and LEGAL-05 ADRs get their numbers, titles and links when their PRs are opened.

## Client Decision Log

This is the only record of client decisions. Add a row whenever the restaurant owner (the single client approver, see [PROCESS.md](../PROCESS.md#team-and-roles)) approves or rejects something: a design, a change request, an ADR that needs sign-off, a UAT result or a store listing. Never edit or delete a row; record a later change of mind as a new row.

This repo is public. Write the approver as a role (for example "Owner"), not a name, and keep costs and the written approval itself (email, signed document) in Jira. The Reference column points to it.

| Date | Decision | Approver | Reference |
|---|---|---|---|
| | | | _ADR number, CR number or Jira key_ |
