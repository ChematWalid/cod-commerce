# shellcheck shell=bash

CLERK=orders@demo.example.test

study_body() {
  vars "{name:'$1',inputs:{buyPrice:1000,salePrice:$2,packagingCost:50,codFee:0,returnFee:200,deliveryFeeDifference:0,fixedCostsPerDay:1000,adBudgetPerDayUsd:20,adCostPerOrderUsd:2,usdRate:250,confirmationRate:60,deliveryRate:70}}"
}

as_owner() { ACTOR_SESSION=$owner ACTOR_CHANNEL=$demo; }
as_clerk() { ACTOR_SESSION=$clerk ACTOR_CHANNEL=$demo; }
as_second() { ACTOR_SESSION=$second_owner ACTOR_CHANNEL=$second; }

study_api() {
  local d="$out/api" id copy
  local key=a1b2c3d4-0001-4000-8000-000000000001 copy_key=a1b2c3d4-0002-4000-8000-000000000002
  login "$CLERK"; clerk=$LAST_TOKEN

  begin "$d/create.md" "POST /simulations" "Saves a study once per \`Idempotency-Key\` (a uuid). The results are worked out on every read, never stored."
  as_owner
  step "$d/create.md" "Saved: 201 with the results" POST /simulations "$(study_body 'Linen shirt' 3000)" 201 'b.outputs.profitPerDay===1740' "$key"
  id=$(js 'b.id' "$work/b"); remember_id STUDY "$id"
  step "$d/create.md" "The same key again: the first study, nothing new" POST /simulations "$(study_body 'Linen shirt' 3000)" 201 "b.id===\"$id\"" "$key"
  step "$d/create.md" "The same key with other values: 422" POST /simulations "$(study_body 'Linen shirt' 3500)" 422 'b.code==="simulation.idempotency-key-reused"' "$key"
  step "$d/create.md" "No key: 400" POST /simulations "$(study_body 'Linen shirt' 3000)" 400 'b.code==="simulation.idempotency-key-required"'
  step "$d/create.md" "Refused values name their fields: 400" POST /simulations "$(study_body ' ' -1)" 400 'b.fields.length===2'
  as_clerk
  step "$d/create.md" "A member without the permission: 403" POST /simulations "$(study_body 'Linen shirt' 3000)" 403

  begin "$d/defaults.md" "GET /simulations/defaults" "What a new study starts with: the default fees and the business's newest USD rate."
  as_owner
  step "$d/defaults.md" "After a saved study" GET /simulations/defaults - 200 'b.returnFee===200&&b.usdRate===250'
  as_second
  step "$d/defaults.md" "Another business starts without a rate" GET /simulations/defaults - 200 'b.usdRate===null'

  begin "$d/list.md" "GET /simulations" "The business's saved studies."
  as_owner
  step "$d/list.md" "The owner's list" GET /simulations - 200 'b.length===1'
  as_second
  step "$d/list.md" "Another business sees none of them" GET /simulations - 200 'b.length===0'
  as_clerk
  step "$d/list.md" "A member without the permission: 403" GET /simulations - 403

  begin "$d/get.md" "GET /simulations/:id" "One study with its results."
  as_owner
  step "$d/get.md" "Reopened with the same results" GET "/simulations/$id" - 200 'b.outputs.profitPerDay===1740'
  as_second
  step "$d/get.md" "Another business: 404" GET "/simulations/$id" - 404 'b.code==="simulation.not-found"'

  begin "$d/update.md" "PUT /simulations/:id" "Replaces the name and the values."
  as_second
  step "$d/update.md" "Another business: 404, nothing changes" PUT "/simulations/$id" "$(study_body 'Taken over' 1)" 404
  as_owner
  step "$d/update.md" "A dearer sale price: 200" PUT "/simulations/$id" "$(study_body 'Linen shirt' 4000)" 200 'b.outputs.profitPerDay===5940'

  begin "$d/duplicate.md" "POST /simulations/:id/duplicate" "A copy under the name the caller gives, made once per \`Idempotency-Key\`."
  as_second
  step "$d/duplicate.md" "Another business: 404" POST "/simulations/$id/duplicate" '{"name":"Copy"}' 404 '' "$copy_key"
  as_owner
  step "$d/duplicate.md" "Copied: 201" POST "/simulations/$id/duplicate" '{"name":"Copy of Linen shirt"}' 201 'b.outputs.profitPerDay===5940' "$copy_key"
  copy=$(js 'b.id' "$work/b"); remember_id STUDY_COPY "$copy"
  step "$d/duplicate.md" "The same key again: the first copy, nothing new" POST "/simulations/$id/duplicate" '{"name":"Copy of Linen shirt"}' 201 "b.id===\"$copy\"" "$copy_key"

  begin "$d/delete.md" "DELETE /simulations/:id" "Deletes a study for good."
  as_clerk
  step "$d/delete.md" "A member without the permission: 403" DELETE "/simulations/$copy" - 403
  as_owner
  for copy in "$copy" "$id"; do
    : >"$work/b"
    step "$d/delete.md" "Deleted: 204" DELETE "/simulations/$copy" - 204
  done
  : >"$work/b"
  step "$d/delete.md" "Already gone: 404" DELETE "/simulations/$id" - 404
}

grant_study_view() {
  local role id
  as_owner
  gql 'query { businessRoles { id name } }' '{}' "$owner" "$demo"; expect_ok roles
  command cp "$work/b" "$work/roles.json"
  for role in 'Demo orders clerk' 'Demo viewer'; do
    id=$(js "b.data.businessRoles.find((r)=>r.name==='$role').id" "$work/roles.json")
    gql 'mutation ($id: String!, $input: UpdateBusinessRoleInput!) { updateBusinessRole(id: $id, input: $input) { id } }' \
      "$(vars "{id:'$id',input:{grants:['finance.study.view']}}")" "$owner" "$demo"
    expect_ok "grant $role"
  done
}
