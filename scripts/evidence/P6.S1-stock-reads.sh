# shellcheck shell=bash

stock_list_api() {
  local f="$out/api/list.md" first
  as_owner
  reset_limits
  begin "$f" "GET /inventory" "The counted products, newest first, with their counted variants inside. Needs \`inventory.stock.view\`; a price also \`inventory.buy-prices\` on the product's store. Without \`storeIds\`: every store where the member may see stock."
  step "$f" "The first page of two" GET '/inventory?limit=2' - 200 \
    'b.items.length===2&&b.pageInfo.hasNextPage&&!b.pageInfo.hasPreviousPage&&b.items[0].variants.every((v)=>"price" in v&&"atCarrier" in v)'
  first=$(js 'JSON.stringify(b.items)' "$work/b")
  step "$f" "The next page" GET "/inventory?limit=2&after=$(js 'b.pageInfo.endCursor' "$work/b")" - 200 \
    'b.items.length>0&&b.pageInfo.hasPreviousPage'
  step "$f" "Back to the first page" GET "/inventory?limit=2&before=$(js 'b.pageInfo.startCursor' "$work/b")" - 200 \
    '!b.pageInfo.hasPreviousPage&&b.pageInfo.hasNextPage'
  [[ "$(js 'JSON.stringify(b.items)' "$work/b")" == "$first" ]] || MISMATCHES+=("the stock list does not go back to its first page")
  step "$f" "Both ways at once: 422" GET '/inventory?after=9&before=3' - 422 'b.code==="inventory.invalid-input"'
  step "$f" "What is sold out" GET '/inventory?status=out' - 200 \
    'b.items.length>0&&b.items.every((p)=>p.variants.every((v)=>v.isOut))'
  step "$f" "Search by a part of the title" GET '/inventory?q=SHIRT' - 200 \
    "b.items.some((p)=>p.variants.some((v)=>v.variantId==='$shirt'))"
  step "$f" "A status it does not know: 422" GET '/inventory?status=plenty' - 422 'b.code==="inventory.invalid-input"'
  step "$f" "A store of another business: 403, as for one that does not exist" GET "/inventory?storeIds=$second_store" - 403 \
    'b.code==="inventory.store-stock-forbidden"'
  as_other_business
  step "$f" "Another business sees its own stock only" GET /inventory - 200 'b.items.length===0'
}

stock_summary_api() {
  local f="$out/api/summary.md"
  as_owner
  reset_limits
  begin "$f" "GET /inventory/summary" "Units on the shelf, sellable, at carriers and damaged, with their value at buy price, and how many variants are low or out. Needs \`inventory.stock.view\`, on every store when no store is named; values also need \`inventory.buy-prices\` on every store counted."
  step "$f" "The whole business" GET /inventory/summary - 200 \
    'b.onShelf.units>0&&typeof b.onShelf.value==="string"&&"unitsWithoutPrice" in b.onShelf&&b.outCount>0'
  step "$f" "One store" GET "/inventory/summary?storeIds=$demo_store" - 200 'b.onShelf.units>0'
}

stock_history_api() {
  local f="$out/api/history.md" first
  as_owner
  reset_limits
  begin "$f" "GET /inventory/history" "Every movement, newest first. Needs \`inventory.stock.view\`; prices also \`inventory.buy-prices\`; the order is named only to a member who may see it."
  step "$f" "Of one variant" GET "/inventory/history?variantId=$shirt" - 200 \
    'b.items.length>2&&b.items.some((e)=>e.kind==="price"&&e.quantity===null)&&b.items.every((e)=>"price" in e)'
  step "$f" "Of goods that were already paid for" GET "/inventory/history?variantId=$owned" - 200 \
    'b.items.length===3&&b.items.every((e)=>e.isAlreadyPaid===true&&e.price===700)'
  step "$f" "A page" GET '/inventory/history?limit=2' - 200 'b.items.length===2&&b.pageInfo.hasNextPage&&!b.pageInfo.hasPreviousPage'
  first=$(js 'JSON.stringify(b.items)' "$work/b")
  step "$f" "The next page" GET "/inventory/history?limit=2&after=$(js 'b.pageInfo.endCursor' "$work/b")" - 200 'b.items.length===2'
  step "$f" "Back to the page before" GET "/inventory/history?limit=2&before=$(js 'b.pageInfo.startCursor' "$work/b")" - 200 \
    '!b.pageInfo.hasPreviousPage&&b.pageInfo.hasNextPage'
  [[ "$(js 'JSON.stringify(b.items)' "$work/b")" == "$first" ]] || MISMATCHES+=("the stock history does not go back to its first page")
  step "$f" "Corrections that took units off" GET '/inventory/history?reasons=correction&direction=out' - 200 \
    'b.items.length>0&&b.items.every((e)=>e.reason==="correction"&&e.direction==="out")'
  as_other_business
  step "$f" "Another business names the variant: nothing" GET "/inventory/history?variantId=$shirt" - 200 'b.items.length===0'
}

stock_reads_by_a_member() {
  local hidden='!/"(price|previousPrice|isAlreadyPaid|value|unitsWithoutPrice)":/.test(JSON.stringify(b))'
  local title='A member without inventory.buy-prices: no price, value or count of units without a price'
  as_member inventory.stock.view
  step "$out/api/list.md" "$title" GET /inventory - 200 "$hidden"
  step "$out/api/summary.md" "$title" GET "/inventory/summary?storeIds=$demo_store" - 200 "$hidden"
  step "$out/api/history.md" "$title" GET /inventory/history - 200 "$hidden"
  title='A member without inventory.stock.view: 403'
  as_member inventory.stock.add inventory.buy-prices
  step "$out/api/list.md" "$title" GET /inventory - 403
  step "$out/api/summary.md" "$title" GET /inventory/summary - 403
  step "$out/api/history.md" "$title" GET /inventory/history - 403
}

stock_reads_evidence() {
  stock_list_api
  stock_summary_api
  stock_history_api
  stock_reads_by_a_member
}
