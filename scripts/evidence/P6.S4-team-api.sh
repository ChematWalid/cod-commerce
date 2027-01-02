# shellcheck shell=bash

PAID_MEMBER=noview@demo.example.test
STAFF_MANAGER=collectionsview@demo.example.test
TEAM_EDITOR=settingsview@demo.example.test
PAYROLL_CLERK=orders@demo.example.test
FIRST_SALARY=45000
SALARY=47300

as_member() { ACTOR_SESSION=$1 ACTOR_CHANNEL=$demo; }

give_role() { # give_role <seeded role> <new name> <keys as a JSON array>
  local id
  id=$(js "b.data.businessRoles.find((r)=>r.name==='$1').id" "$work/roles.json")
  gql 'mutation ($id: String!, $input: UpdateBusinessRoleInput!) { updateBusinessRole(id: $id, input: $input) { id } }' \
    "$(vars "{id:'$id',input:{name:'$2',grants:$3}}")" "$owner" "$demo"
  expect_ok "grant $2"
}

team_setup() {
  gql 'query { businessRoles { id name } }' '{}' "$owner" "$demo"; expect_ok roles
  command cp "$work/b" "$work/roles.json"
  give_role 'Demo collections viewer' 'Staff manager' "['team.members.view','team.roles.view','team.members.invite','team.members.edit','team.salaries.edit']"
  give_role 'Demo settings viewer' 'Team editor' "['team.members.view','team.roles.view','team.members.invite','team.members.edit']"
  give_role 'Demo orders clerk' 'Payroll clerk' "['team.members.view','team.salaries.edit','team.salaries.pay']"
  login "$STAFF_MANAGER"; staff_manager=$LAST_TOKEN
  login "$TEAM_EDITOR"; team_editor=$LAST_TOKEN
  login "$PAYROLL_CLERK"; payroll_clerk=$LAST_TOKEN
  rest GET '/employees?tab=all' - "$owner" "$demo"; expect_status members 200
  paid_member=$(js "b.items.find((m)=>m.email==='$PAID_MEMBER').id" "$work/b"); remember_id MEMBER "$paid_member"
  printf '{"channelToken":"%s","member":"%s","salary":%s}' "$demo" "$PAID_MEMBER" "$SALARY" >"$work/team-facts.json"
}

team_api() {
  local d="$out/api" member="/employees/$paid_member" list='/employees?tab=all&search=noview' payment
  local pay='{"idempotencyKey":"january-salary"}'

  begin "$d/member-salary.md" "PATCH /employees/:id, the salary" "Setting a salary needs \`team.salaries.edit\`; the answer shows it only with \`team.salaries.view\`."
  as_member "$owner"
  step "$d/member-salary.md" "The owner sets it and sees it: 200" PATCH "$member" "{\"baseSalary\":$FIRST_SALARY}" 200 "b.baseSalary===$FIRST_SALARY"
  as_member "$team_editor"
  step "$d/member-salary.md" "With \`team.members.edit\` only: 403" PATCH "$member" "{\"baseSalary\":$SALARY}" 403 'b.code==="team.forbidden"'
  as_member "$staff_manager"
  step "$d/member-salary.md" "With \`team.salaries.edit\` and not \`.view\`: 200, no salary in the answer" PATCH "$member" "{\"baseSalary\":$SALARY}" 200 '!("baseSalary" in b)'

  begin "$d/members-list.md" "GET /employees" "The salary is in the answer only with \`team.salaries.view\`."
  as_member "$owner"
  step "$d/members-list.md" "With \`team.salaries.view\`" GET "$list" - 200 "b.items.length===1&&b.items[0].baseSalary===$SALARY"
  as_member "$team_editor"
  step "$d/members-list.md" "Without it: the field is absent" GET "$list" - 200 'b.items.length===1&&!("baseSalary" in b.items[0])'

  begin "$d/pay-salary.md" "POST /employees/:id/pay" "Paying needs \`team.salaries.pay\` on every store; the answer holds the amount only with \`team.salaries.view\`."
  as_member "$team_editor"
  step "$d/pay-salary.md" "With \`team.members.edit\` only: 403" POST "$member/pay" "$pay" 403
  as_member "$owner"
  json='Content-Type: text/plain' step "$d/pay-salary.md" "The owner, as a form on another site could send it: 415" POST "$member/pay" "$pay" 415 'b.code==="request.json-required"'
  as_member "$payroll_clerk"
  step "$d/pay-salary.md" "With \`team.salaries.pay\` and not \`.view\`: 200, no amount" POST "$member/pay" "$pay" 200 '!("amount" in b)'
  payment=$(js 'b.id' "$work/b"); remember_id PAYMENT "$payment"
  as_member "$owner"
  step "$d/pay-salary.md" "The owner sends the same key: the same payment, with its amount" POST "$member/pay" "$pay" 200 "b.id===\"$payment\"&&b.amount===$SALARY"
}
