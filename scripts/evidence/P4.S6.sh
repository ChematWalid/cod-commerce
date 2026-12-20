#!/usr/bin/env bash
# Proof-of-working evidence for P4.S6 (CLAUDE.md §3a.14; plan P4.S6 Task 7): runs the real compose stack under its own
# project (cod-evidence, host ports +20000, lib/p3-s4-stack.sh) with the order intake live and Turnstile on against the
# local siteverify stub, seeds the demo businesses, gives the Arabic and English stores a checkout product, places seven
# recent orders, and records:
#   - api/spam-rules.md: schema, list, create (three valid, an eleventh condition refused, a 3-digit phone prefix refused),
#     update, reorder, delete, a second business; api/spam-rules-backtest.md: the quality hints;
#   - api/spam-rules-effects.md: the third submit of a device held by a velocity rule, a quantity rule hold, a flagged order
#     read through the codOrders GraphQL query;
# screenshots Settings -> Spam protection with the rules block (empty, then three rules), the rule builder (built by hand with
# its hints result, from a template, a server refusal on a row, the unsaved-changes bar) and the held list with the RULE
# chip, Arabic (RTL) and English, desktop 1280 and phone 375; then tears the project down. Never touches `cod` or `cod-verify`.
#
#   flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S6.sh
#   EV_SKIP_BUILD=1 flock -w 3600 /tmp/cod-heavy-jobs.lock timeout 5400 bash scripts/evidence/P4.S6.sh
#
# Host side it needs `cp .env.example .env`, `pnpm install --frozen-lockfile`, the built shared package
# (`pnpm --filter @cod/shared build`), Playwright's Chromium and the internet (the challenge page loads Cloudflare's widget
# script; the TEST site key always passes). Build in a detached worktree of the commit to prove: the image is built from the
# working tree (napkin: never edit a tracked file while a run is going). The README's "What was seen" part is
# scripts/evidence/P4.S6-seen.md, appended when it exists.
#
# Data is synthetic. Store, business, channel and rule ids are placeholders after their use is asserted; quote and Turnstile
# tokens, passwords, session tokens and signatures are never written.
set -euo pipefail
cd "$(dirname "$0")/../.."
# shellcheck source=../lib/wait-http.sh
. scripts/lib/wait-http.sh
# shellcheck source=lib/p3-s4-stack.sh
. scripts/evidence/lib/p3-s4-stack.sh
# shellcheck source=lib/p3-s4-http.sh
. scripts/evidence/lib/p3-s4-http.sh
# shellcheck source=lib/p3-s4-catalog.sh
. scripts/evidence/lib/p3-s4-catalog.sh
# shellcheck source=lib/p3-s4-checks.sh
. scripts/evidence/lib/p3-s4-checks.sh

export EV_SESSION=P4.S6 EV_STUB_SCRIPT=scripts/evidence/P3.S4a-siteverify-stub.mjs
# spam-rules, spam-rules-backtest, spam-rules-effects.
TRANSCRIPT_COUNT=3
# empty: 1 screen; rules: list, built, template, error, unsaved, held, held list selected, by device = 8; each x {ar, en} x {desktop, mobile}; the held list with a row selected and the By device view add 2 more per language and width.
SCREEN_COUNT=36
ev_stack_env

# The image of HEAD, built once and reused (design.sh's pattern): a loaded host exceeds the stack lib's 25-minute limit.
build_image() {
  ev_image_commit
  if ! docker image inspect "$built_tag" >/dev/null 2>&1; then
    timeout "${EV_BUILD_TIMEOUT_SECONDS:-5400}" docker compose build migrate
    docker tag "$APP_IMAGE" "$built_tag"
  fi
  export EV_SKIP_BUILD=1
}

trap on_exit EXIT
build_image
ev_stack_up
rm -rf "$out/api" "$out/screens"
mkdir -p "$out/api" "$out/screens"
ev_signins
ev_catalog

# shellcheck source=P4.S6-api.sh
. scripts/evidence/P4.S6-api.sh

run_screens() { # run_screens empty|rules
  reset_limits
  timeout 2400 node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/evidence/P4.S6-screens.mjs "$1" "$api/dashboard" "$work/shots" \
    >>"$work/shots.txt" 2> >(command tee -a "$work/screens.log" >&2)
}
mkdir -p "$work/shots"
seed_orders
run_screens empty
rules_api
effects_api
run_screens rules

transcripts=$(command ls "$out"/api/*.md | command wc -l)
((transcripts == TRANSCRIPT_COUNT)) || fail "$transcripts transcripts, wanted $TRANSCRIPT_COUNT"
command cp "$work"/shots/*.png "$out/screens/"
shot_count=$(command ls "$out"/screens/*.png | command wc -l)
((shot_count == SCREEN_COUNT)) || fail "$shot_count screenshots, wanted $SCREEN_COUNT"

{
  command cat <<README
# Evidence for P4.S6 (spam rule builder)

Transcripts and screenshots from a live stack (CLAUDE.md §3a.14), produced by \`scripts/evidence/P4.S6.sh\` (with
\`P4.S6-api.sh\`, \`P4.S6-screens.mjs\`, the shared \`scripts/evidence/lib/p3-s4-*\` and the stub \`P3.S4a-siteverify-stub.mjs\`);
nothing here is hand-written except the "What was seen" notes. Data is synthetic: the demo seed's businesses and stores
(\`$DEMO_HOST\` Arabic and \`$EN_HOST\` English of the first business, \`$SECOND_HOST\` of the second), one checkout product
in each of the first two, made-up buyers, fixed synthetic device ids and documentation addresses (RFC 5737). The rules'
names are written in English for both display languages: a rule's name is the merchant's own text.

- Image \`cod-platform:local\` (tagged \`$built_tag\`), from a tree with no uncommitted change outside docs, the evidence
  folders and the test folders, last image-relevant commit \`$image_commit\`; the running storefront's
  \`NEXT_DEPLOYMENT_ID\` is \`$deployment_id\`.
- Compose project \`cod-evidence\`: api, worker, storefront (host port $STOREFRONT_HOST_PORT, \`APP_ENV=$APP_ENV\`). Turnstile is on and
  checked at the local siteverify stub with Cloudflare's published TEST keys. The stores run the default protection level.

## API transcripts

Ids and channel tokens are placeholders (\`<STORE_DEMO>\`, \`<RULE_SPAM>\`, …); every assertion ran on the real values.

| File | Shows |
| --- | --- |
| [\`api/spam-rules.md\`](api/spam-rules.md) | \`GET /spam/rules/schema\`; \`GET /spam/rules\` empty; three rules created (201); an eleventh condition refused (400, \`spam.rule.too-many-conditions\`); a 3-digit phone prefix refused (400, \`spam.rule.value-too-short\`); update; \`PUT /spam/rules/order\`; the other business's list (empty) and its update and delete of a foreign rule (404) |
| [\`api/spam-rules-backtest.md\`](api/spam-rules-backtest.md) | \`POST /spam/rules/backtest\`: counts and hint codes for a saved rule's draft over $SEEDED recent orders, a draft with a device condition (\`skippedConditions\`, \`partial\`), an invalid draft (400), the other business (no orders) |
| [\`api/spam-rules-effects.md\`](api/spam-rules-effects.md) | A velocity rule holding a device's third submit (not its second), the held list's \`RULE\` reason, the rule deleted (204), a quantity rule hold, a Flag rule marking a placed order, and the \`codOrders\` GraphQL read (\`riskLevel\` \`suspicious\`, \`riskReasons\` \`RULE:<id>\`) |

## Screenshots

\`screens/<name>.png\`, at most 300 KB each, $shot_count files, desktop 1280 × 800 and mobile 375 × 812 (touch),
\`reducedMotion: reduce\`, each \`-{ar,en}-{desktop,mobile}\`:

- \`dash-rules-empty\`: Settings, Spam protection, the rules block with no rule (the empty sentence, New rule, ready-made rules);
- \`dash-rules-list\`: the same with three rules (To Spam, Flag as suspicious, a switched-off Always accept): switch, Up, Down, Edit, Delete;
- \`dash-rule-built\`: the builder with a rule built by hand (wilaya 16 AND quantity 5 or more, To Spam) after "Check against recent orders";
- \`dash-rule-template\`: the builder opened from a ready-made rule;
- \`dash-rule-error\`: a refusal of the server on a condition row (a 3-digit phone prefix);
- \`dash-rule-unsaved\`: a saved rule edited, with the bar of unsaved changes;
- \`dash-held-rule\`: the held list with the \`RULE\` reason chip.
- \`dash-held-list\` and \`dash-held-devices\`: the held orders screen (List with one row selected, so the bulk bar shows; By device), five holds
  (two by rules, three test orders). Same names as P4.S5's, which are the "before": [\`../P4.S5/screens/dash-held-list-*\`](../P4.S5/screens)
  and [\`../P4.S5/screens/dash-held-devices-*\`](../P4.S5/screens), each \`-{ar,en}-{desktop,mobile}\` (P4.S5 mobile is 390 px wide, these 375).

## Browser assertions in \`scripts/evidence/P4.S6-screens.mjs\`

$(command sed -E 's/^/- /' <(command grep -v -e '^shot ' -e '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u))

## Findings printed by the run (not failures)

$(command grep -h '^EVIDENCE FINDING' "$work/screens.log" | LC_ALL=C sort -u | command sed -E 's/^EVIDENCE FINDING: /- /' || true)

README
  [[ -f scripts/evidence/P4.S6-seen.md ]] && command cat scripts/evidence/P4.S6-seen.md
} >"$out/README.md"

ev_final_checks
mkdir -p "$SCREENSHOTS_COPY_DIR"
command cp -f "$out"/screens/*.png "$SCREENSHOTS_COPY_DIR"/
echo "EVIDENCE-OK"
