# ADR-0019: Engineering and design rules (ponytail, DESIGN.md, napkin)

**Date**: 2026-11-29
**Status**: Accepted (2026-11-29, user decision)
**Deciders**: user

## Context

- P0–P3 shipped with many parallel Claude sessions, each writing code its own way. CLAUDE.md §3a fixes the structure (layers, file size, tests) but says nothing against code nobody asked for.
- The UI has no shared visual system yet. The dashboard and the storefront each pick their own spacing, colours and states, and P8 is about to build a theme builder on top of whatever is there.
- Sessions repeat the same environment mistakes (shell aliases, the wrong Node version, slow commands on the data drive) because nothing carries a lesson from one session to the next.
- On 2026-11-29 the user installed three skills, `ponytail`, `awesome-design-md` and `napkin`, and asked that all work from P4 on follow them. The user picked Shopify as the design reference.

## Decision

Every session from P4 on, and every lane, reviewer and fixer session, follows the rules below. Items marked *(derived)* are not new user decisions. They apply existing rules: deferred findings become issues, the post-phase audit, CLAUDE.md §3a.14 and §3a.17, and ADR 0002.

### 1. Ponytail: the smallest complete change
- Make the smallest change that fully solves the task. Finish every part it touches: callers, tests, fixtures, config.
- Reuse what the repo already has before writing anything new: a plugin, a service, a component or a `packages/shared` contract. After that, use the platform or an installed dependency.
- No speculative abstractions, options, wrappers or "for later" code.
- Deletion beats addition. A smaller diff that works beats a bigger one.
- A shortcut with a known limit becomes a GitHub issue and a line in the handoff. *(Amended 2026-12-28 by the user; until then it was a `shortcut:` code comment.)*
- *(derived)* Never cut validation at trust boundaries, tenant isolation, error handling that prevents data loss, security, accessibility, or anything the brief asks for.
- Run `/ponytail-review` on every PR before it merges. *(derived)* Fix what it finds, or file a GitHub issue for each finding you defer.
- Run `/ponytail-audit` at the end of every phase, before the `phase/Pn → main` PR. *(derived)* Must-fix findings are fixed in that phase; every other finding becomes a GitHub issue.

### 2. Design: DESIGN.md is the visual source of truth
- All UI follows root `DESIGN.md`. That covers the merchant dashboard, the storefront, the theme presets and future mobile clients.
- `DESIGN.md` is a Shopify-inspired system written with the `awesome-design-md` skill. Our own branding still applies (CLAUDE.md §3a.18, ADR 0007), so we borrow the structure and feel, never Shopify's name, logo or copy.
- The system lives in data, not in components (presentation data only: business rules stay in plugins, ADR 0017). Colours, type, spacing, radii, shadows and motion are theme tokens. Screens read tokens and never hard-code a value that a token covers. This follows the data-over-constants rule; theme presets (P8) are token sets.
- UX must be flexible:
  - mobile-first;
  - the languages of ADR 0005, right-to-left for Arabic: the dashboard in Arabic and English, the storefront in Arabic, French and English;
  - real loading, empty and error states on every screen that fetches data;
  - WCAG 2.2 AA (contrast, focus, keyboard, target size, labels).
- UI work loads the `awesome-design-md` skill and reads `DESIGN.md` before it starts. Until `DESIGN.md` is on the branch, a UI session reuses the existing tokens (`packages/shared/src/storefront/theme/schema.ts` and the dashboard theme). It invents no new values and notes the gap in its handoff.
- Every PR that touches UI includes screenshots at mobile and desktop widths. *(derived)* They follow CLAUDE.md §3a.14 (desktop, mobile, Arabic RTL and English, in `docs/evidence/<session-id>/`), and the reviewer checks them against `DESIGN.md` (§3a.17).

### 3. Napkin: one runbook of lessons
- Every session loads the `napkin` skill and reads `.claude/napkin.md` before it works.
- The napkin is a curated runbook, not a diary. Each entry is a recurring gotcha with a date and a "Do instead" line, and each category holds at most 10 entries.
- The napkin is committed. A session that learns something reusable updates it in its own PR. On a merge conflict, keep both sides' entries and curate again.

### 4. The user's own rules, next to the skills
The skills sit alongside these rules and never replace them:
- **One thing per unit.** Each component, module or function does only one thing (CLAUDE.md §3a.3).
- **Component libraries are app-wide or not at all** (user, 2026-11-29):
  - "A component library, once adopted, is used everywhere (admin + storefront), not in one-off places. Adopt one only as an app-wide decision. If the full adoption isn't needed now, defer it to an issue rather than adopting it partially."
  - The app-wide adoption is deferred until the app is finished "or the time is right". It is a roadmap item after P8. The same rule covers data libraries: #432 adopts TanStack Query in the storefront, matching the admin. Until then, every phase uses what the repo already has.
- **Data over constants** (user, 2026-11-27). The product serves one country, Algeria. Anything that may change outside our control lives in the database, a seed converged on `migrate`, or a platform setting, never in a code constant. That covers administrative divisions, prices and carrier rates, currency and money format, phone and address formats, legal texts and limits, carrier lists and theme tokens.
- **Frontends hold no business rules** (ADR 0017, CLAUDE.md §3a.16).
- **Phase-branch workflow** (ADR 0018).
- **Every deferred finding becomes a complete GitHub issue the same day**, never only a note in a handoff.
- **No AI attribution** in commits, PR titles or PR bodies (CLAUDE.md §4).

### 5. Where a skill and a user rule pull apart (user decisions, 2026-11-29)
Deciders: user. Settled:
1. **Splitting.** The user's rule decides *when* to split a unit: when it has two reasons to change, or when it passes the ~40-line function or ~300-line file limit. Ponytail decides *how*: no wrapper or layer that has only one caller.
2. **Data over constants.** The user's categories always live in data: divisions, prices, currency, formats, legal texts, carriers, and theme tokens. Ponytail's "keep values in the form the platform gives you" applies to every other value.
3. **Tests.** The user's test rules win: tests first, integration tests per endpoint, two-business isolation tests and §3a.14 evidence. Ponytail only blocks tests beyond those rules.
4. **Comments.** *(Amended 2026-12-28 by the user; replaces "TSDoc stays on public functions and endpoints".)* Code carries no comments: "if you need a comment, it means the code isn't self documenting". Allowed are one line of doc text on what one plugin offers another (its public entry, `packages/shared`) and what a tool needs, such as a lint exception with its reason. Reasons go in the decisions log or an ADR, rules in tests. Code older than this is cleaned after P6 (issue 774), then a lint rule enforces it.

Settled without a conflict:
- The plugin layers and ports (§3a.1, §3a.7) are the structure ponytail says to keep.
- The component library rule (section 4) replaces ponytail's dependency rule for UI libraries.
- Shopify gives the structure and feel, never its name, logo or copy.

**Any new conflict between a skill and a user rule not settled above is escalated to the user; agents never pick a side.**

### 6. Observability in every part (amendment)
**Status**: Accepted (2026-12-20, standing user authorization; user request 2026-12-04)

Every part of every phase ships its observability in the same PR, following the P3.S5a baseline and ADR 0015:
- structured JSON logs with an `event` name on every failure and important state change, with no PII (phones, names and addresses masked or absent);
- OTel counters and histograms for the business flow, with low-cardinality labels only (no business, store, order or phone ids), each listed in `packages/config/tests/ops-metrics.ts` and asserted by a unit test;
- spans on slow or critical paths;
- a Prometheus alert in `ops/alerts/rules.yml` with a promtool test and a `docs/ops/runbook.md` entry wherever a signal should page or notify;
- panels in a Grafana dashboard under `ops/grafana/dashboards/`.

Every session's acceptance criteria carry an "Observability shipped" line (P5–P10 roadmap files), and every phase end runs an observability gap audit next to `/ponytail-audit`.

### How the rules are enforced
- CLAUDE.md §3b "Required skills and rules" names the skills every session loads (this PR), and §3b.7 the observability rule (amendment, 2026-12-20).
- Every session's acceptance criteria in `docs/roadmap/P4-*.md` through `P10-*.md` gain three lines: "ponytail-review clean", "UI matches DESIGN.md (screenshots at mobile and desktop widths)" and "napkin updated". Each phase's exit criteria gain `/ponytail-audit`. This lands in the roadmap PR that follows this ADR on 2026-11-29.
- The autopilot lane and coordinator brief templates (outside the repo) require the same skills.

## Alternatives considered

### Keep CLAUDE.md §3a alone
- **Pros**: no new process.
- **Cons**: §3a covers structure (layers, file size, tests) but not scope creep. It has no design system and no way to carry lessons between sessions.
- **Why not**: §3a alone does not stop speculative code, and the user asked for an explicit rule.

### A component library without DESIGN.md
- **Pros**: consistent components quickly.
- **Cons**: the values end up hard-coded in components, so P8 presets cannot change them per store.
- **Why not**: it breaks data over constants and the P8 theme model.

### Session notes in handoffs only
- **Pros**: no new file.
- **Cons**: handoffs are per session and long. Nobody rereads all of them, so gotchas repeat.
- **Why not**: one curated file is faster to apply.

## Consequences

### Positive
- Smaller PRs that are easier to review, and less code to maintain.
- One look across the dashboard, the storefront and the themes. P8 presets become token sets on a model that already exists.
- Environment and tooling mistakes stop repeating.

### Negative
- Each PR takes an extra review pass, and each phase an extra audit.
- UI PRs must capture screenshots at two widths.
- `.claude/napkin.md` can conflict between parallel PRs. The conflicts are small and resolved by hand.

### Risks
- Taken too far, minimal code could cut a safeguard. Mitigation: the "never cut" list above, and the reviewer checks it.
- `DESIGN.md` can drift from the tokens in code. Mitigation: tokens are the single source and `DESIGN.md` names them. A drift is a finding in `/ponytail-review`.

## Related
- CLAUDE.md §3a (engineering principles), §3a.14 (evidence), §3a.16 and ADR 0017 (no business rules in frontends), §3a.18 and ADR 0007 (own branding).
- ADR 0005 (i18n and RTL), ADR 0006 (storefront), ADR 0018 (phase-branch workflow).
- `docs/audits/2026-11-ponytail-design-audit.md`: the first ponytail and design audit of the code as of P3 (safe fixes only, user, 2026-11-29). It is written by a parallel audit session and may land after this ADR.
