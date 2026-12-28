# shellcheck shell=bash

SHEET_TYPE='text/csv'
SHEET_HEADER='variant_id,sku,quantity,low_quantity,price'

send_sheet() {
  local file="$work/sheet.csv" size
  printf '%s\n' "$SHEET_HEADER" "$@" >"$file"
  size=$(command stat -c %s "$file")
  step "$out/api/import-upload.md" "$SHEET_TITLE" POST /inventory/imports \
    "{\"format\":\"csv\",\"size\":$size,\"contentType\":\"$SHEET_TYPE\"}" 200 \
    'b.method==="PUT"&&b.uploadUrl.includes("/uploads/b/")&&b.uploadUrl.includes("/stock/")'
  SHEET_ID=$(js 'b.importId' "$work/b")
  status=$(curl -sS -X PUT -H "Content-Type: $SHEET_TYPE" --data-binary "@$file" -o "$work/put" --max-time 60 \
    -w '%{http_code}' "$(js 'b.uploadUrl' "$work/b")") || status=000
  expect_status "PUT the stock sheet" 200
}

preview_sheet() {
  step "$out/api/import-preview.md" "$1" POST "/inventory/imports/$SHEET_ID/preview" - 200 "$2"
  SHEET_CONFIRM=$(js 'JSON.stringify({etag:b.etag,seen:Object.fromEntries(b.changes.map((c)=>[c.variantId,c.version]))})' "$work/b")
}

confirm_sheet() {
  step "$out/api/import-confirm.md" "$1" POST "/inventory/imports/$SHEET_ID/confirm" "$SHEET_CONFIRM" "$2" "$3"
}

stock_export_api() {
  local f="$out/api/export.md"
  as_owner
  reset_limits
  begin "$f" "GET /inventory/export" "The active store's counted stock as a file (\`format=csv\` or \`xlsx\`), at most 10,000 rows. Needs \`inventory.stock.export\` and \`inventory.stock.view\`; the price column also \`inventory.buy-prices\`."
  step "$f" "As CSV" GET '/inventory/export?format=csv' - 200
  command grep -q '^variant_id,sku,name,quantity,low_quantity,price' <(command tr -d '\357\273\277\r' <"$work/b") ||
    MISMATCHES+=("the export has no header with a price")
  as_member inventory.stock.export inventory.stock.view
  step "$f" "Without inventory.buy-prices: no price column" GET '/inventory/export?format=csv' - 200
  command grep -q 'price' "$work/b" && MISMATCHES+=("the export shows prices to a member without the key")
  as_member inventory.stock.export
  step "$f" "Without inventory.stock.view: 403" GET '/inventory/export?format=csv' - 403
}

stock_import_api() {
  as_owner
  reset_limits
  begin "$out/api/import-upload.md" "POST /inventory/imports" "Where to PUT a stock sheet: a signed link into the private bucket. Every step needs \`inventory.stock.import\` and \`inventory.stock.view\`."
  begin "$out/api/import-preview.md" "POST /inventory/imports/:id/preview" "What a sheet would change, and the rows it leaves out. Writes nothing."
  begin "$out/api/import-confirm.md" "POST /inventory/imports/:id/confirm" "Sets the counts, prices and low-stock levels the member saw in the preview. A row whose stock moved since is left alone. One request applies up to 100 changes; while \`nextAfter\` is a number, the next one sends it as \`after\`."
  SHEET_TITLE='A sheet with one good row and one formula'
  send_sheet "$cap,,7,2,800" "$shirt,,=1+1,,"
  preview_sheet "One change, one row left out" \
    'b.changes.length===1&&b.changes[0].next.quantity===7&&b.problems[0].problem==="not-a-whole-number"'
  confirm_sheet "Applied" 200 'b.appliedCount===1&&b.problems.length===1&&b.nextAfter===null'
  confirm_sheet "Confirmed again: the file is gone, 404" 404 'b.code==="inventory.sheet-not-found"'
  SHEET_TITLE='A sheet whose stock moves before it is confirmed'
  send_sheet "$cap,,20,,"
  preview_sheet "Seven now, twenty next" 'b.changes[0].now.quantity===7&&b.changes[0].next.quantity===20'
  rest POST /inventory/batch "{\"inventories\":[{\"variantId\":\"$cap\",\"quantity\":1}]}" "$owner" "$demo" "$(new_key)"
  expect_status "one more cap" 200
  confirm_sheet "Left alone, because one unit came in after the preview" 200 \
    'b.appliedCount===0&&b.problems[0].problem==="stock-moved"'
}

stock_import_refusals() {
  SHEET_TITLE='A sheet another business and a member without prices then ask for'
  send_sheet "$cap,,9,,1"
  as_other_business
  step "$out/api/import-preview.md" "Another business: 404" POST "/inventory/imports/$SHEET_ID/preview" - 404
  step "$out/api/import-confirm.md" "Another business: 404" POST "/inventory/imports/$SHEET_ID/confirm" "$SHEET_CONFIRM" 404
  as_member inventory.stock.import inventory.stock.view
  step "$out/api/import-preview.md" "A price column without inventory.buy-prices: 403" \
    POST "/inventory/imports/$SHEET_ID/preview" - 403 'b.code==="inventory.sheet-price-forbidden"'
  as_member inventory.stock.view
  step "$out/api/import-upload.md" "Without inventory.stock.import: 403" POST /inventory/imports \
    "{\"format\":\"csv\",\"size\":10,\"contentType\":\"$SHEET_TYPE\"}" 403
}

stock_sheet_evidence() {
  stock_export_api
  stock_import_api
  stock_import_refusals
}
