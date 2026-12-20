# shellcheck shell=bash
# The API part of scripts/evidence/P4.S1.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): every REST
# endpoint order-ops adds in P4.S1 (settings, order actions, timeline and comments, duplicate and pre-confirm), called
# as the demo store's owner with the Admin session, plus one call of the other business's owner. Uses the driver's
# helpers and variables (owner, second_owner, demo, second, demo_store, out, work, api, ar_variant).

ORDER_IP=192.0.2.61
LAST_SESSION=- LAST_CHANNEL=-

rest() { # rest <method> <path> <body|-> <session> <channel> -> $status, $work/h, $work/b
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 60 -H "Authorization: Bearer $4" -H "vendure-token: $5")
  [[ "$1" != GET ]] && args+=(-H "$json") # every write says JSON, a bodiless one too (CSRF guard, D4981)
  [[ "$3" != - ]] && args+=(--data "$3")
  LAST_SESSION=$4 LAST_CHANNEL=$5
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$2"
}
emit_rest() { # emit_rest <file> <title> <method> <path> <body|->: the last `rest` call, its session and channel redacted
  local headers="Authorization: Bearer [REDACTED]"$'\nvendure-token: [REDACTED]'
  [[ "$3" != GET ]] && headers+=$'\n'"$json"
  SHOWN_HEADERS=$headers SHOWN_BODY=$5 TITLE=$2 METHOD=$3 URL="$api$4" KEEP_HEADERS=date \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
# step <file> <title> <method> <path> <body|-> <status> [assert-js]: one call as the current actor, checked, then written.
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
# A mismatch is recorded in MISMATCHES and the run goes on, so one run shows every wrong assertion; the driver fails at the end.
MISMATCHES=()
step() {
  rest "$3" "$4" "$5" "$ACTOR_SESSION" "$ACTOR_CHANNEL"
  if [[ "$status" != "$6" ]]; then
    MISMATCHES+=("$2: HTTP $status, wanted $6: $(command head -c 300 "$work/b")")
  elif [[ -n "${7:-}" && "$6" != 204 && "$(js "$7" "$work/b")" != true ]]; then
    MISMATCHES+=("$2: '$7' is not true for $(command head -c 300 "$work/b")")
  fi
  emit_rest "$1" "$2" "$3" "$4" "$5"
}

# place_order <device-number> -> ORDER_ID: one pending order of the Arabic store through the api's intake, signed (its
# own address and quote bucket each time), then its public id read from the owner's codOrders page.
Q_COD_IDS='query ($first: Int) { codOrders(first: $first) { items { id orderNumber } } }'
place_order() {
  local token track
  reset_limits
  token=$(direct_token "$ORDER_IP"); quote_tokens+=("$token")
  api_post /store/orders "$demo_store" "$(draft "$token" "$1" 1)" "$ORDER_IP"; expect_status "place order $1" 201
  track=$(js 'b.track' "$work/b")
  [[ "$track" =~ ^#?[0-9]+$ ]] || fail "order $1 was held (no number): $(command head -c 300 "$work/b")"
  gql "$Q_COD_IDS" '{"first":100}' "$owner" "$demo"; expect_ok "codOrders ids"
  ORDER_ID=$(TRACK=$track js 'b.data.codOrders.items.find((i)=>String(i.orderNumber).replace("#","")===process.env.TRACK.replace("#","")).id' "$work/b")
  [[ -n "$ORDER_ID" && "$ORDER_ID" != undefined ]] || fail "order $track is not in codOrders"
}
tomorrow() { node -e 'console.log(new Date(Date.now() + 86400000).toISOString())'; }

settings_orders=() # the ids of the orders the sections below act on
for device in 101 102 103 104 105 106 107 108; do place_order "$device"; settings_orders+=("$ORDER_ID"); done
o_confirm=${settings_orders[0]} o_cancel=${settings_orders[1]} o_policy=${settings_orders[2]} o_status=${settings_orders[3]}
o_schedule=${settings_orders[4]} o_trust=${settings_orders[5]} o_spam=${settings_orders[6]} o_copy=${settings_orders[7]}

# --- cancel-reasons.md -------------------------------------------------------------------------------------------
f="$out/api/cancel-reasons.md"
begin "$f" "Cancel reasons: /cancel-reasons" "A business's reasons for cancelling an order (D4113): reads need \`orders.view\`, writes \`store.settings.edit\`. \`POST /cancel-reasons/suggested\` adds the seven suggested reasons once and answers the list; a name is unique per business (409 \`order-ops.name-taken\`); \`DELETE\` archives, never deletes, so past orders keep the reason. Every row carries its order count."
step "$f" "A new business has no cancel reasons: 200, an empty list" GET /cancel-reasons - 200 'Array.isArray(b)&&b.length===0'
step "$f" "Use suggested reasons: 200 with the seven rows (the last one asks for a note)" POST /cancel-reasons/suggested - 200 'b.length===7&&b[6].askForNote===true&&b.every((r)=>r.archived===false)'
reasons_json=$(command cat "$work/b")
step "$f" "Asking again changes nothing: the same seven rows" POST /cancel-reasons/suggested - 200 'b.length===7'
step "$f" "Add a reason of the business's own: 201" POST /cancel-reasons '{"name":"Wrong address","color":"pink","askForNote":true}' 201 'b.name==="Wrong address"&&b.askForNote===true'
temp_reason=$(js 'b.id' "$work/b")
step "$f" "The same name again: 409 name-taken" POST /cancel-reasons '{"name":"Wrong address","color":"pink"}' 409 'b.code==="order-ops.name-taken"'
step "$f" "Edit the reason's colour and note switch: 200" PATCH "/cancel-reasons/$temp_reason" '{"color":"purple","askForNote":false}' 200 'b.color==="purple"&&b.askForNote===false'
step "$f" "An empty edit: 400 invalid-input" PATCH "/cancel-reasons/$temp_reason" '{}' 400 'b.code==="order-ops.invalid-input"'
step "$f" "Archive it: 200, the row stays, archived" DELETE "/cancel-reasons/$temp_reason" - 200 'b.archived===true'
step "$f" "The list: eight rows, the archived one included, each with its order count" GET /cancel-reasons - 200 'b.length===8&&b.every((r)=>typeof r.orderCount==="number")'
reason_other=$(REASONS="$reasons_json" node -e 'console.log(JSON.parse(process.env.REASONS).find((r)=>r.askForNote).id)')
reason_plain=$(REASONS="$reasons_json" node -e 'console.log(JSON.parse(process.env.REASONS).find((r)=>!r.askForNote).id)')

# --- order-settings.md -------------------------------------------------------------------------------------------
f="$out/api/order-settings.md"
begin "$f" "Order settings: /order-settings" "The business's two switches: \`requireCancelReason\` (the cancel policy) and \`useLabelStatuses\` (coloured Tracking labels). Reads need \`orders.view\`, the replace \`store.settings.edit\`. The defaults answer before the first save."
step "$f" "Before the first save: the defaults, both off" GET /order-settings - 200 'b.requireCancelReason===false&&b.useLabelStatuses===false'
step "$f" "A body off the contract: 400 invalid-input" PUT /order-settings '{"requireCancelReason":true}' 400 'b.code==="order-ops.invalid-input"'

# --- custom-status.md --------------------------------------------------------------------------------------------
f="$out/api/custom-status.md"
begin "$f" "Custom statuses: /custom-status" "A business's own statuses, of two kinds: an \`order\` status a merchant sets from the Orders page, and a \`label\`, a coloured Tracking label buyers never see. Colour is one of nine names. A name is unique per kind and business (409), and never an API status name (\`pending\`, \`confirmed\`, …)."
step "$f" "No custom statuses yet: 200, an empty list" GET /custom-status - 200 'Array.isArray(b)&&b.length===0'
step "$f" "An order status: 201" POST /custom-status '{"name":"No answer twice","description":"Called twice, nobody picked up","color":"amber"}' 201 'b.kind==="order"&&b.color==="amber"'
status_id=$(js 'b.id' "$work/b")
step "$f" "A Tracking label: 201" POST /custom-status '{"name":"Fragile","color":"red","kind":"label"}' 201 'b.kind==="label"'
label_id=$(js 'b.id' "$work/b")
step "$f" "The same name and kind again: 409 name-taken" POST /custom-status '{"name":"Fragile","color":"blue","kind":"label"}' 409 'b.code==="order-ops.name-taken"'
step "$f" "An API status name: 400 invalid-input" POST /custom-status '{"name":"confirmed","color":"green"}' 400 'b.code==="order-ops.invalid-input"'
step "$f" "Edit a status's colour: 200" PATCH "/custom-status/$label_id" '{"color":"orange"}' 200 'b.color==="orange"'
step "$f" "The list: both rows" GET /custom-status - 200 'b.length===2'
step "$f" "Turn on both switches: 200" PUT /order-settings '{"requireCancelReason":true,"useLabelStatuses":true}' 200 'b.requireCancelReason===true&&b.useLabelStatuses===true'
step "$f" "Read back: both on" GET /order-settings - 200 'b.requireCancelReason===true&&b.useLabelStatuses===true'

# --- order-actions.md --------------------------------------------------------------------------------------------
f="$out/api/order-actions.md"
begin "$f" "Order actions: /orders/…" "The merchant's actions on an order, by its public id (ADR 0003), each answering the order as it now stands. \`confirm\` is idempotent; \`cancel\` takes \`{cancelReasonId?, note?}\` and the business's cancel policy decides what is required (422 otherwise); \`PATCH /orders/:id\` restores (\`pending\`), confirms, cancels or sets a custom order status by name; \`schedule\` books a callback; \`trust-device\` and \`mark-spam\` are staff flags. The business's switch \`requireCancelReason\` is on for the refusals, the restore and the status calls, and off for the one cancel that needs nothing, as the transcript shows (the switch is written in \`custom-status.md\` and in this file)."
step "$f" "Confirm a pending order: 200, confirmed" POST "/orders/confirm/$o_confirm" - 200 'b.status==="confirmed"&&Array.isArray(b.warnings)'
confirm_answer=$(js 'JSON.stringify(b)' "$work/b")
step "$f" "Confirm it again: the same answer, no second transition" POST "/orders/confirm/$o_confirm" - 200 'b.status==="confirmed"'
[[ "$(js 'JSON.stringify(b)' "$work/b")" == "$confirm_answer" ]] || fail "the second confirm answered another order"
step "$f" "An order id nobody has: 404 order-not-found" POST /orders/confirm/999999999999999999 - 404 'b.code==="order-ops.order-not-found"'
# The policy switch is on from the custom-status section above.
step "$f" "With the cancel policy on, a cancel without a reason: 422 cancel-reason-required" POST "/orders/cancel/$o_cancel" '{}' 422 'b.code==="order-ops.cancel-reason-required"'
step "$f" "A reason that asks for a note, sent without one: 422 cancel-note-required" POST "/orders/cancel/$o_cancel" "$(vars "{cancelReasonId:'$reason_other'}")" 422 'b.code==="order-ops.cancel-note-required"'
step "$f" "That reason with its note: 200, canceled, the reason recorded" POST "/orders/cancel/$o_cancel" "$(vars "{cancelReasonId:'$reason_other',note:'The buyer asked for another address'}")" 200 "b.status==='canceled'&&b.cancelReasonId==='$reason_other'"
step "$f" "Restore the canceled order: PATCH status pending, 200" PATCH "/orders/$o_cancel" '{"status":"pending"}' 200 'b.status==="pending"'
step "$f" "Turn the policy off: 200" PUT /order-settings '{"requireCancelReason":false,"useLabelStatuses":true}' 200 'b.requireCancelReason===false'
step "$f" "With the policy off a cancel needs nothing: 200, canceled, no reason" POST "/orders/cancel/$o_policy" '{}' 200 'b.status==="canceled"&&b.cancelReasonId===null'
step "$f" "Turn the policy back on: 200" PUT /order-settings '{"requireCancelReason":true,"useLabelStatuses":true}' 200 'b.requireCancelReason===true'
step "$f" "PATCH with a custom order status by name: 200, the status and its colour on the order" PATCH "/orders/$o_status" '{"status":"No answer twice"}' 200 'b.status==="pending"&&b.customStatus.name==="No answer twice"&&b.customStatus.color==="amber"'
step "$f" "PATCH with a Tracking label name: 422 (a label is not an order status)" PATCH "/orders/$o_status" '{"status":"Fragile"}' 422
step "$f" "Schedule a callback in the past: 400 invalid-input" POST "/orders/schedule/$o_schedule" '{"scheduleDate":"2020-01-01T00:00:00Z"}' 400 'b.code==="order-ops.invalid-input"'
schedule_at=$(tomorrow)
step "$f" "Schedule a callback tomorrow: 200, scheduled" POST "/orders/schedule/$o_schedule" "$(vars "{scheduleDate:'$schedule_at'}")" 200 'b.status==="scheduled"&&typeof b.scheduledAt==="string"'
step "$f" "Trust the order's device: 200" POST "/orders/$o_trust/trust-device" - 200 "b.id==='$o_trust'"
step "$f" "Trust it again: 200, the same answer" POST "/orders/$o_trust/trust-device" - 200 "b.id==='$o_trust'"
step "$f" "Mark a pending order as spam: 200, isSpam" POST "/orders/$o_spam/mark-spam" - 200 'b.isSpam===true&&b.status==="pending"'
step "$f" "Mark a confirmed order as spam: 409 order-not-pending" POST "/orders/$o_confirm/mark-spam" - 409 'b.code==="order-ops.order-not-pending"'
step "$f" "An unknown status name: 422 order-status-unknown" PATCH "/orders/$o_spam" '{"status":"dispatched"}' 422 'b.code==="order-ops.order-status-unknown"'

# --- order-timeline-comments.md ----------------------------------------------------------------------------------
f="$out/api/order-timeline-comments.md"
begin "$f" "Timeline and comments: /orders/:id/timeline and /orders/:id/comments" "An order's status history with the time spent in each stage and its events (staff only), and the staff comments on it: \`orders.view\` reads, \`orders.comment\` adds, \`orders.comments.delete\` removes (soft delete, 204)."
step "$f" "The timeline of the confirmed order: its stages and events" GET "/orders/$o_confirm/timeline" - 200 'Array.isArray(b.statusHistory)&&b.statusHistory.length>=2&&Array.isArray(b.events)'
step "$f" "No comments yet: 200, an empty list" GET "/orders/$o_confirm/comments" - 200 'Array.isArray(b)&&b.length===0'
step "$f" "Add a comment: 201 (the author is the signed-in administrator)" POST "/orders/$o_confirm/comments" '{"body":"Buyer asked to be called after 5 pm"}' 201 'b.body==="Buyer asked to be called after 5 pm"'
comment_id=$(js 'b.id' "$work/b")
step "$f" "An empty comment: 400 invalid-input" POST "/orders/$o_confirm/comments" '{"body":"   "}' 400 'b.code==="order-ops.invalid-input"'
step "$f" "The comments: one" GET "/orders/$o_confirm/comments" - 200 'b.length===1'
step "$f" "Delete the comment: 204, no body" DELETE "/orders/$o_confirm/comments/$comment_id" - 204
step "$f" "Delete it again: 404 comment-not-found" DELETE "/orders/$o_confirm/comments/$comment_id" - 404 'b.code==="order-ops.comment-not-found"'
step "$f" "The comments after the delete: none" GET "/orders/$o_confirm/comments" - 200 'b.length===0'

# --- order-duplicate.md ------------------------------------------------------------------------------------------
f="$out/api/order-duplicate.md"
begin "$f" "Duplicate and pre-confirm: /orders/:id/duplicate-prefill, /duplicate, /pre-confirm" "\`duplicate-prefill\` reads an order's buyer and cart and re-prices the cart at today's prices (\`original.total\` as placed, \`calculated\` now) and writes nothing; \`duplicate\` places the buyer and lines sent as a new pending order in the same store at the server's calculated total, never a sent price (D4110); \`pre-confirm\` shows what a confirm would meet now (warnings, or a block) without moving the order. They need \`orders.create\` and \`orders.confirm\`."
step "$f" "The prefill of an order: its buyer, its cart, the total as placed and the total at today's prices" GET "/orders/$o_copy/duplicate-prefill" - 200 'b.items.length===1&&b.original.total>0&&typeof b.calculated==="object"&&b.deliveryAgentId===null'
duplicate_body=$(node -e 'const b=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(JSON.stringify({orderClient:b.client,orderItems:b.items.map(({variantId,quantity})=>({variantId,quantity}))}))' "$work/b")
step "$f" "Duplicate it with the prefill as the form returns it: 201, a new pending order with its own number" POST "/orders/$o_copy/duplicate" "$duplicate_body" 201 "b.status==='pending'&&b.id!=='$o_copy'&&typeof b.orderNumber==='string'"
step "$f" "A body with a price on a line: 400 invalid-input (the server prices)" POST "/orders/$o_copy/duplicate" "$(node -e 'const b=JSON.parse(process.argv[1]); b.orderItems[0].price=1; console.log(JSON.stringify(b))' "$duplicate_body")" 400 'b.code==="order-ops.invalid-input"'
step "$f" "Pre-confirm of a pending order: 200, warnings (none here), nothing blocked" GET "/orders/$o_copy/pre-confirm" - 200 'Array.isArray(b.warnings)'

# --- order-isolation.md ------------------------------------------------------------------------------------------
f="$out/api/order-isolation.md"
begin "$f" "Another business's owner (ADR 0002)" "The second business's owner signs in with their own session and channel and names the Arabic store's order and ids. Every answer is the same 404 an unknown id gets, nothing of the order is read or changed, and their own settings lists show nothing of the first business."
ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second
step "$f" "Confirm the other business's order: 404 order-not-found" POST "/orders/confirm/$o_trust" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "Read its timeline: 404 order-not-found" GET "/orders/$o_trust/timeline" - 404 'b.code==="order-ops.order-not-found"'
step "$f" "Edit one of its cancel reasons: 404 cancel-reason-unknown" PATCH "/cancel-reasons/$reason_plain" '{"name":"Taken over"}' 404 'b.code==="order-ops.cancel-reason-unknown"'
step "$f" "Own cancel reasons: an empty list, none of the first business's seven" GET /cancel-reasons - 200 'b.length===0'
step "$f" "Own order settings: the defaults, not the first business's switches" GET /order-settings - 200 'b.requireCancelReason===false&&b.useLabelStatuses===false'
ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo
step "$f" "The first business's owner reads the same order's timeline as usual" GET "/orders/$o_trust/timeline" - 200 'Array.isArray(b.statusHistory)'
