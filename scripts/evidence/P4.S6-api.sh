# shellcheck shell=bash
# The API part of scripts/evidence/P4.S6.sh, sourced after the sign-ins and the catalogue (lib/p3-s4-*.sh): the spam rule
# endpoints (schema, list, create, rejected drafts, update, reorder, delete, backtest, a second business) and what rules
# do to a storefront submit (a velocity hold on the third submit, a quantity hold, a flagged order read through the
# codOrders GraphQL query). Defines functions the driver calls in order: seed_orders, rules_api, effects_api. Uses the
# driver's helpers and variables (owner, second_owner, demo, second, *_store, ar_variant, out, work, api, site).
# shortcut: the REST and relay helpers below repeat P4.S5-api.sh's, which runs its whole flow when sourced; move both
# into lib/ when a third spam session needs them.

IP_PREFIX=192.0.2
RELAY_UA='Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
NORMAL_FORM_MS=31000 FAST_FORM_MS=2000

# --- helpers -------------------------------------------------------------------------------------------------------
shown_headers() { # shown_headers <session|-> <channel|-> <content-type|->
  local -a shown=()
  [[ "$3" != - ]] && shown+=("$3")
  [[ "$1" != - ]] && shown+=("Authorization: Bearer [REDACTED]")
  [[ "$2" != - ]] && shown+=("vendure-token: [REDACTED]")
  ((${#shown[@]} == 0)) || printf '%s\n' "${shown[@]}"
}
rest() { # rest <method> <path> <body|-> <session> <channel> -> $status, $work/h, $work/b
  local -a args=(-sS -X "$1" -D "$work/h" -o "$work/b" --max-time 30 -H "Authorization: Bearer $4" -H "vendure-token: $5")
  [[ "$1" != GET ]] && args+=(-H "$json") # every write says JSON, a bodiless one too (CSRF guard, D4981)
  [[ "$3" != - ]] && args+=(--data "$3")
  LAST_SESSION=$4 LAST_CHANNEL=$5
  status=$(curl "${args[@]}" -w '%{http_code}' "$api$2") || status=000
  [[ "$status" != 000 ]] || fail "no HTTP answer from $api$2"
}
emit_rest() { # emit_rest <file> <title> <method> <path> <shown-body|->
  local type=-
  [[ "$3" != GET ]] && type=$json
  SHOWN_HEADERS=$(shown_headers "$LAST_SESSION" "$LAST_CHANNEL" "$type") SHOWN_BODY=$5 TITLE=$2 METHOD=$3 URL="$api$4" \
    node scripts/evidence/transcript.mjs "$work/h" "$work/b" "$1"
}
expect_rest_code() { expect_status "$1" "$2"; assert_js "$1" "b.code==='$3'" "$work/b"; }

SUBMITS=0
# submit_qty <host> <store-id> <variant> <device-number> <name> <phone> <quantity> <form-ms> -> $status, $work/b:
# the buyer's quote and the order through the storefront relay, signed as the edge would (a Turnstile token the stub passes).
submit_qty() {
  local host=$1 store=$2 variant=$3 device=$4 name=$5 phone=$6 quantity=$7 form_ms=$8 token quote ip body
  SUBMITS=$((SUBMITS + 1))
  ip="$IP_PREFIX.$((SUBMITS % 250 + 1))"
  token=$(printf 'EVIDENCE-TS-PASS-%04d' $((8000 + SUBMITS)))
  turnstile_tokens+=("$token")
  stub_answer "$(pass_answer "$store")"
  site_call POST /api/store/cart-quote "$host" \
    "$(vars "{lines:[{variantId:'$variant',quantity:$quantity}],destination:{provinceCode:'$ALGIERS',townOns:'$desk_town',stopdesk:false},phone:'+213${phone#0}'}")" \
    "Origin: http://$host" "$json" "CF-Connecting-IP: $ip" "User-Agent: $RELAY_UA"
  expect_status "quote for submit $SUBMITS" 200
  quote=$(js 'b.quoteToken' "$work/b")
  quote_tokens+=("$quote")
  body=$(vars "{quoteToken:'$quote',stopdesk:false,codes:[],deviceId:'$(device_id "$device")',pageMs:42000,formMs:$form_ms,overweightFeeShown:0,turnstileToken:'$token',orderClient:{name:'$name',phone:'$phone',provinceCode:'$ALGIERS',townOns:'$desk_town',address:'Rue de test 1'},orderItems:[{variantId:'$variant',quantity:$quantity}]}")
  site_call POST /api/store/orders "$host" "$body" "Origin: http://$host" "$json" "CF-Connecting-IP: $ip" "User-Agent: $RELAY_UA"
}
placed() { # placed <label> <device> <name> <phone> <quantity> [form-ms]: a submit the store places (201 with its number)
  submit_qty "$DEMO_HOST" "$demo_store" "$ar_variant" "$2" "$3" "$4" "$5" "${6:-$NORMAL_FORM_MS}"
  expect_status "$1" 201
  assert_js "$1" '/^#[0-9]{8}$/.test(b.track)' "$work/b"
}
held() { # held <label> <device> <name> <phone> <quantity>: a submit a rule holds (201, track null)
  submit_qty "$DEMO_HOST" "$demo_store" "$ar_variant" "$2" "$3" "$4" "$5" "$NORMAL_FORM_MS"
  expect_status "$1" 201
  assert_js "$1" 'b.track===null' "$work/b"
}
rule_body() { # rule_body <name> <enabled> <action> <conditions-json>
  N=$1 E=$2 A=$3 C=$4 node -e 'const e=process.env; console.log(JSON.stringify({name:e.N,enabled:e.E==="true",action:e.A,conditions:JSON.parse(e.C)}))'
}

# --- seed: recent orders for the quality hints ----------------------------------------------------------------------
# Eight clean orders before any rule exists; three of them are five pieces or more, so the builder's rule matches 3 of 8 (a count under 3 is hidden, D4614).
seed_orders() {
  reset_limits
  placed "seed 1" 81 'Amina Benali' 0555010001 1
  placed "seed 2" 82 'Yacine Haddad' 0555010002 1
  placed "seed 3" 83 'Samia Kaci' 0666010003 2
  placed "seed 4" 84 'Karim Messaoudi' 0777010004 1
  placed "seed 5" 85 'Lila Cherif' 0555010005 5
  placed "seed 6" 86 'Omar Brahimi' 0666010006 6
  placed "seed 7" 87 'Nadia Saidi' 0555010007 7
  placed "seed 8" 88 'Fares Bouzid' 0777010008 1
  SEEDED=8
}

# --- spam-rules.md ---------------------------------------------------------------------------------------------------
rules_api() {
  local f="$out/api/spam-rules.md" spam_conditions flag_conditions accept_conditions velocity_conditions eleven prefix
  spam_conditions='[{"field":"wilaya","op":"in_list","value":[16]},{"field":"quantity","op":"gte","value":5}]'
  flag_conditions='[{"field":"fill_time","op":"lte","value":3}]'
  accept_conditions='[{"field":"phone","op":"in_list","value":["0555123456"]}]'
  begin "$f" "GET /spam/rules/schema, GET, POST, PUT and DELETE /spam/rules, PUT /spam/rules/order" "A store's spam rules (D4600): at most 25 per store, each a name, on or off, one action (\`spam\` = To Spam, \`flag\` = Flag as suspicious, \`accept\` = Always accept) and up to 10 conditions that must all hold. Reads need \`orders.spam.view\`, writes \`orders.spam.manage\`; \`?storeId=\` names the store, else the request's active store. \`GET /spam/rules/schema\` serves the fields, ops, value types, limits and the ready-made rules the builder renders from (D4601); a field the engine cannot weigh yet carries \`available: false\` and is refused on save. A refused draft answers 400 \`spam.invalid-input\` with the \`issues\` (path, stable code, params), never the values."
  rest GET /spam/rules/schema - "$owner" "$demo"; expect_status "schema" 200
  assert_js "schema" 'b.limits.maxRules===25&&b.limits.maxConditions===10&&b.schema.fields.some((x)=>x.id==="wilaya"&&x.available)&&b.schema.fields.some((x)=>x.id==="product"&&!x.available)&&b.templates.length===6' "$work/b"
  emit_rest "$f" "The schema the builder renders from: groups, fields with their ops and value types, limits, and the ready-made rules" GET /spam/rules/schema -
  rest GET /spam/rules - "$owner" "$demo"; expect_status "rules empty" 200
  assert_js "rules empty" 'Array.isArray(b)&&b.length===0' "$work/b"
  emit_rest "$f" "The store's rules before any is added: empty" GET /spam/rules -
  FLAG_BODY=$(rule_body 'Form filled in seconds' true flag "$flag_conditions")
  rest POST /spam/rules "$FLAG_BODY" "$owner" "$demo"; expect_status "create flag rule" 201
  assert_js "create flag rule" 'b.position===0&&b.action==="flag"&&b.enabled===true' "$work/b"
  RULE_FLAG=$(js 'b.id' "$work/b"); remember RULE_FLAG "$RULE_FLAG"
  emit_rest "$f" "Create a rule: Flag as suspicious when the form was filled in 3 seconds or less (201, position 0)" POST /spam/rules "$FLAG_BODY"
  SPAM_BODY=$(rule_body 'Big quantity in one wilaya' true spam "$spam_conditions")
  rest POST /spam/rules "$SPAM_BODY" "$owner" "$demo"; expect_status "create spam rule" 201
  assert_js "create spam rule" 'b.position===1&&b.action==="spam"&&b.conditions.length===2' "$work/b"
  RULE_SPAM=$(js 'b.id' "$work/b"); remember RULE_SPAM "$RULE_SPAM"
  emit_rest "$f" "Create a rule: To Spam when the wilaya is 16 AND the quantity is 5 or more (two conditions, position 1)" POST /spam/rules "$SPAM_BODY"
  ACCEPT_BODY=$(rule_body 'Our own number' true accept "$accept_conditions")
  rest POST /spam/rules "$ACCEPT_BODY" "$owner" "$demo"; expect_status "create accept rule" 201
  assert_js "create accept rule" 'b.position===2&&b.action==="accept"' "$work/b"
  RULE_ACCEPT=$(js 'b.id' "$work/b"); remember RULE_ACCEPT "$RULE_ACCEPT"
  emit_rest "$f" "Create a rule: Always accept orders from one number (position 2)" POST /spam/rules "$ACCEPT_BODY"
  eleven=$(node -e 'console.log(JSON.stringify({name:"Too many conditions",enabled:true,action:"flag",conditions:Array.from({length:11},()=>({field:"fill_time",op:"lte",value:5}))}))')
  rest POST /spam/rules "$eleven" "$owner" "$demo"; expect_rest_code "eleven conditions" 400 spam.invalid-input
  assert_js "eleven conditions" 'b.issues[0].code==="spam.rule.too-many-conditions"&&b.issues[0].params.max===10' "$work/b"
  emit_rest "$f" "An eleventh condition is refused: 400, spam.rule.too-many-conditions (max 10), nothing saved" POST /spam/rules "$eleven"
  prefix=$(rule_body 'Short prefix' true flag '[{"field":"phone","op":"starts_with","value":["055"]}]')
  rest POST /spam/rules "$prefix" "$owner" "$demo"; expect_rest_code "short prefix" 400 spam.invalid-input
  assert_js "short prefix" 'b.issues[0].code==="spam.rule.value-too-short"&&b.issues[0].path==="conditions.0.value"&&b.issues[0].params.min===4' "$work/b"
  emit_rest "$f" "A phone prefix of 3 digits is refused: 400, spam.rule.value-too-short (min 4) on conditions.0.value" POST /spam/rules "$prefix"
  ACCEPT_OFF=$(rule_body 'Our own number' false accept "$accept_conditions")
  rest PUT "/spam/rules/$RULE_ACCEPT" "$ACCEPT_OFF" "$owner" "$demo"; expect_status "update accept off" 200
  assert_js "update accept off" 'b.enabled===false&&b.position===2' "$work/b"
  emit_rest "$f" "Update: switch the Always accept rule off (it keeps its place)" PUT "/spam/rules/$RULE_ACCEPT" "$ACCEPT_OFF"
  # The rules were created flag, spam, accept; the merchant wants the spam rule first.
  ORDER_BODY="{\"ids\":[\"$RULE_SPAM\",\"$RULE_FLAG\",\"$RULE_ACCEPT\"]}"
  rest PUT /spam/rules/order "$ORDER_BODY" "$owner" "$demo"; expect_status "reorder" 200
  assert_js "reorder" "b.map((r)=>r.id).join()==='$RULE_SPAM,$RULE_FLAG,$RULE_ACCEPT'&&b.map((r)=>r.position).join()==='0,1,2'" "$work/b"
  emit_rest "$f" "Reorder: To Spam first, then Flag, then Always accept" PUT /spam/rules/order "$ORDER_BODY"
  rest GET /spam/rules - "$owner" "$demo"; expect_status "rules listed" 200
  assert_js "rules listed" "b.length===3&&b[0].id==='$RULE_SPAM'&&b[2].enabled===false" "$work/b"
  emit_rest "$f" "The store's rules in evaluation order" GET /spam/rules -
  rest GET /spam/rules - "$second_owner" "$second"; expect_status "other business list" 200
  assert_js "other business list" 'b.length===0' "$work/b"
  emit_rest "$f" "The other business's owner: none of the first business's rules" GET /spam/rules -
  rest PUT "/spam/rules/$RULE_SPAM" "$SPAM_BODY" "$second_owner" "$second"; expect_status "foreign update" 404
  emit_rest "$f" "The other business's owner updating a rule of the first business: 404, the rule is unchanged" PUT "/spam/rules/$RULE_SPAM" "$SPAM_BODY"
  rest DELETE "/spam/rules/$RULE_SPAM" - "$second_owner" "$second"; expect_status "foreign delete" 404
  emit_rest "$f" "The other business's owner deleting it: 404" DELETE "/spam/rules/$RULE_SPAM" -

  f="$out/api/spam-rules-backtest.md"
  velocity_conditions='[{"field":"device_orders","op":"gte","value":{"count":3,"window":"24h"}},{"field":"wilaya","op":"in_list","value":[16]}]'
  begin "$f" "POST /spam/rules/backtest" "How a draft would have judged the store's recent orders (D4606); it saves nothing. Needs \`orders.spam.view\`. The answer carries counts and hint codes (the dashboard translates them), never prose. \"Kept\" means confirmed or scheduled and \"lost\" cancelled or returned; pending orders are left out. A condition about the device or the in-app browser cannot be replayed on a past order: its index is listed in \`skippedConditions\` and the \`partial\` hint says the result covers the others. Fewer than 30 orders is \`thin\`."
  rest POST /spam/rules/backtest "$SPAM_BODY" "$owner" "$demo"; expect_status "backtest" 200
  assert_js "backtest" "b.sampleSize===$SEEDED&&b.matched===3&&b.skippedConditions.length===0&&b.hints.some((h)=>h.code==='thin')" "$work/b"
  emit_rest "$f" "The saved rule's draft over the $SEEDED recent orders: 3 match (the 5, 6 and 7 pieces); too few orders to judge" POST /spam/rules/backtest "$SPAM_BODY"
  rest POST /spam/rules/backtest "$(rule_body 'Six pieces or more' true spam '[{"field":"quantity","op":"gte","value":6}]')" "$owner" "$demo"; expect_status "backtest few" 200
  assert_js "backtest few" "b.sampleSize===$SEEDED&&b.matched===null&&b.decided===null&&b.keptShare===null&&b.hints.some((h)=>h.code==='few-matched')" "$work/b"
  emit_rest "$f" "Only 2 orders would match (fewer than 3): the counts are hidden (null) and the hint few-matched says why, so no single buyer can be picked out" POST /spam/rules/backtest "$(rule_body 'Six pieces or more' true spam '[{"field":"quantity","op":"gte","value":6}]')"
  rest POST /spam/rules/backtest "$(rule_body 'Device and wilaya' true spam "$velocity_conditions")" "$owner" "$demo"; expect_status "backtest partial" 200
  assert_js "backtest partial" 'b.skippedConditions.join()==="0"&&b.hints.some((h)=>h.code==="partial")' "$work/b"
  emit_rest "$f" "A draft with a device condition: that condition cannot be replayed (skippedConditions [0], hint partial)" POST /spam/rules/backtest "$(rule_body 'Device and wilaya' true spam "$velocity_conditions")"
  rest POST /spam/rules/backtest "$prefix" "$owner" "$demo"; expect_rest_code "backtest invalid" 400 spam.invalid-input
  emit_rest "$f" "An invalid draft is refused the same way as a save: 400" POST /spam/rules/backtest "$prefix"
  rest POST /spam/rules/backtest "$SPAM_BODY" "$second_owner" "$second"; expect_status "backtest other business" 200
  assert_js "backtest other business" 'b.sampleSize===0&&b.matched===0' "$work/b"
  emit_rest "$f" "The other business's owner: no orders to replay (sampleSize 0)" POST /spam/rules/backtest "$SPAM_BODY"
}

# --- spam-rules-effects.md ---------------------------------------------------------------------------------------------
Q_CODORDERS='query ($first: Int) { codOrders(first: $first) { items { orderNumber status customerName itemCount riskLevel riskReasons } } }'
effects_api() {
  local f="$out/api/spam-rules-effects.md" velocity_body
  reset_limits
  begin "$f" "What rules do to a storefront submit" "The spam engine weighs a verified submit with the store's rules in list order, skipping the ones switched off (D4603): To Spam holds the order (201 with \`track\` null, a \`RULE\` reason carrying the rule id), Flag as suspicious lets it through and marks the placed order (\`riskLevel\` \`suspicious\`, \`riskReasons\` \`RULE:<ruleId>\`), Always accept skips the built-in reasons. A rule on the device's order count sees the submit being weighed, so a threshold of 3 holds the third."
  velocity_body=$(rule_body 'Many orders from one device' true spam '[{"field":"device_orders","op":"gte","value":{"count":3,"window":"24h"}}]')
  rest POST /spam/rules "$velocity_body" "$owner" "$demo"; expect_status "create velocity rule" 201
  RULE_VELOCITY=$(js 'b.id' "$work/b"); remember RULE_VELOCITY "$RULE_VELOCITY"
  emit_rest "$f" "A temporary rule: To Spam when the device has 3 orders or more in 24 hours (position 3)" POST /spam/rules "$velocity_body"
  placed "velocity 1" 90 'Rachid Amrani' 0555020001 1
  placed "velocity 2" 90 'Rachid Amrani' 0555020001 1
  emit_site "$f" "The device's second order is placed: 201 with its number" POST /api/store/orders
  held "velocity 3" 90 'Rachid Amrani' 0555020001 1
  emit_site "$f" "The device's third order is held by the rule: 201, track null, no number" POST /api/store/orders
  rest GET /spam/held - "$owner" "$demo"; expect_status "held after velocity" 200
  assert_js "held after velocity" "b.items.length===1&&b.items[0].reasons.some((r)=>r.code==='RULE'&&r.params.ruleId==='$RULE_VELOCITY')" "$work/b"
  emit_rest "$f" "The held list: one hold, reason RULE naming the rule" GET /spam/held -
  rest DELETE "/spam/rules/$RULE_VELOCITY" - "$owner" "$demo"; expect_status "delete velocity rule" 204
  emit_rest "$f" "Delete the temporary rule: 204, the other rules keep their order" DELETE "/spam/rules/$RULE_VELOCITY" -
  rest GET /spam/rules - "$owner" "$demo"
  assert_js "rules after delete" "b.length===3&&b.map((r)=>r.position).join()==='0,1,2'" "$work/b"
  emit_rest "$f" "The store's rules after the delete" GET /spam/rules -
  held "quantity hold" 91 'Hakim Larbi' 0777020002 5
  emit_site "$f" "Five pieces to wilaya 16 meets the first rule: held, 201, track null" POST /api/store/orders
  placed "flagged" 92 'Soraya Mebarki' 0666020003 1 "$FAST_FORM_MS"
  emit_site "$f" "A form filled in 2 seconds meets the Flag rule: the order is placed, 201 with its number" POST /api/store/orders
  gql "$Q_CODORDERS" '{"first":20}' "$owner" "$demo"; expect_ok "codOrders"
  assert_js "codOrders flagged" "(()=>{const f=b.data.codOrders.items.filter((i)=>i.riskLevel==='suspicious');return f.length===1&&f[0].customerName==='Soraya Mebarki'&&f[0].riskReasons.join()==='RULE:$RULE_FLAG'})()" "$work/b"
  assert_js "codOrders others" "b.data.codOrders.items.filter((i)=>i.riskLevel===null).every((i)=>i.riskReasons.length===0)&&b.data.codOrders.items.length===$((SEEDED + 3))" "$work/b"
  emit_gql "$f" "codOrders: the flagged order reads riskLevel suspicious and the rule that flagged it; every other order reads null and []" "$demo"
  # Two test orders from one device and one from another: the built-in holds beside the two rule holds, for the held screens.
  held "test hold 1" 93 test 0555555555 1
  held "test hold 2" 93 test 0666666666 1
  held "test hold 3" 94 test 0777777777 1
  rest GET /spam/held - "$owner" "$demo"
  assert_js "held mix" "b.items.length===5&&b.items.filter((i)=>i.reasons.some((r)=>r.code==='RULE')).length===2&&b.items.filter((i)=>i.reasons.some((r)=>r.code==='TEST_ORDER')).length===3" "$work/b"
  reset_limits
}
