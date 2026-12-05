# Assignment decisions

The assignment PDF, page 2 and Assignment 4 on pages 7–8, agrees with the requested setup. The PDF allows a choice of stack. AGENTS.md supplies the project-specific choices.

- **Health.** Treat health as readiness. A successful SQL query returns HTTP 200. A failed query returns 503 so a running process with a broken database connection is visible.
- **Local setup.** Use Node 24, PostgreSQL 16 and API port 3000 in Compose. The application and test databases run in separate containers. The Compose password is a public local-demo value. PostgreSQL is accessible only inside the Compose network.
- **Open RFIs.** The PDF leaves “open” undefined. Follow AGENTS.md and begin blocking overlaps and checking lower-layer coverage at submission. Drafts may overlap.
- **Concurrent actions.** The PDF covers all simultaneous engineer actions. The conditional approval update and panel test in AGENTS.md are one instance. Apply the same status and version check to scheduling and inspecting when implementing the workflow.
- **Timing.** Use submission as the start of the 48-hour inspection clock. Use the even monthly spread in AGENTS.md for days behind. The PDF leaves both calculations open.
- **Demo users and progress.** Read “one user per role” as a minimum, since the same instructions require two engineers. The 0.3 km in the panel scenario is WMM progress after the partial approval. Its starting value is zero.
- **Variant and final delivery.** I chose Variant A (curing time). Rodic has not assigned me a variant. Sample data at startup, the panel scenario, full README, recording and slides are final-submission requirements.

## Schema and access

- Package and layer IDs on revisions let PostgreSQL check that every segment has the same package and layer as its parent RFI. Monthly plans use the first day of a UTC month. RFI numbers have a separate atomic counter for each package and layer.
- All four roles need membership to read a package. Only member admins and project managers can read its roster. Contractors in the same organisation share RFI visibility. Out-of-scope reads use 404 so the response does not disclose whether another organisation's record exists.
- Demo records represent snapshots. Their inspection milestones are relative to the first seed run. An audit marker and transaction lock make repeat runs preserve subsequent edits and the original timestamps.
- The local API generates a random signing key at startup unless JWT_SECRET is configured. Tokens expire after one hour. Production requires an explicit key.

## Domain logic

- Chainage text uses canonical km+mmm, from `0+000` through `20+000`, with exactly three metre digits. Whitespace and padded kilometres are invalid.
- Union length is measured in metres. Set operations return sorted pieces and join touching ranges. An approval may cross the shared endpoint of two touching requests. A gap between requests must remain outside the approval.

## B4 workflow

- Mutations address a specific revision number and require its last observed version. A contractor can edit the description and requested ranges of a draft. The package and layer are fixed when its stable number is allocated.
- Scheduling defaults to the current time. An explicit appointment must be on or after submission. The engineer may record the inspection once the scheduled time arrives, consistent with the database timestamp constraint.
- A submission conflict exposes the conflicting number and intersection required by the assignment. List, detail and edit continue to enforce organisation isolation.

## B6 dashboard and administration

- Package-wide reports are available to member project managers, engineers and admins. Only member project managers replace plans. Contractors can read the history of RFIs belonging to their organisation.
- Plan uploads use raw UTF-8 CSV with the header `month,layer,km`. Each included UTC month replaces that entire month for the package. Omitted layers in a replaced month have zero planned km. Other months retain their plans.
- Monthly series show cumulative month-end targets and actual km through the earlier of month-end and the reporting instant. Future months have a null actual. Days behind counts completed 24-hour periods since the linear plan first reached today's actual metres. With zero progress the clock starts at the first positive plan month.
- A strip piece carries all covering non-draft RFI ids so a click can show its history, even when a higher-precedence status sets its colour. Both stuck-work cutoffs are strict.
- Admins provision 20 km packages, replace membership, create or update users and configure the six existing layer positions. Package codes and layer names are stable. Embankment and BC anchor the order. A new package includes its creator. Account lists and audit values omit passwords and hashes.

## B7 review

- Historical reports include approvals through the end of the specified UTC day, capped at now. Weekly reports are downloadable on demand for a Monday–Sunday UTC week, with the current week reported through now.
- Layer reordering must preserve approved predecessor coverage for existing pending and approved work. Account updates require a fresh login. Existing version-zero tokens remain valid until the first account change or token expiry.

## Variant A

- Waiting hours are global settings keyed by the lower layer's database ID. The migration installs defaults for existing layers, and a fresh seed installs them when creating the catalogue. Reseeding preserves configured values.
- Curing uses elapsed hours from each approved segment's timestamp. The injected workflow clock supplies one instant for the submit check and the recorded submission. Equality at the deadline passes. If different stretches finish at different times, each blocked piece gets its own UTC deadline. A stretch without approval has no calculable deadline.

## F1 shell and login

- The browser opens the frontend on port 3001. Next.js calls the existing API over the internal Compose network and gets the current role from authenticated `GET /auth/me`. The localhost demo uses an HTTP-only, same-site cookie. Set `COOKIE_SECURE=true` when serving the frontend over HTTPS.
- The shell gives each role one read-only destination alongside assigned packages. The engineer view includes submitted, scheduled and inspected revisions. F1 uses the existing demo data and login credentials.

## F2 RFI screens

- Engineers land on the inspection queue. The “All RFIs and history” option includes completed work and correction drafts in their package.
- Entered inspection times use the browser's local time zone. Leaving the field empty schedules the inspection for the backend's current time.

## F3 dashboard


- The dashboard follows the API's package membership and role rules. Project managers, engineers and administrators can read it. Project managers upload plans. The chart displays one selected layer at a time and the days-behind table shows all layers together.

## Email registration

- Email is the sign-in identifier. Registration creates a contractor in a separate organisation and starts with zero package memberships. Administrators manage role, organisation and package assignments through the existing admin screens.
