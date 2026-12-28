# shellcheck shell=bash
# The closing checks of the P3.S4 evidence scripts (from P3.S4b on; P3.S4a.sh carries the same inline): placeholders in
# every transcript, intact status lines, PNG sizes, no raw secret, token, signature, store or business id, and no banned
# name. Sourced after lib/p3-s4-http.sh; `ev_final_checks` reads secret_values, session_tokens, cookies, quote_tokens,
# turnstile_tokens, the channel tokens (demo, en, second) and the store and business ids the sign-ins remembered.

MAX_PNG_BYTES=$((300 * 1024))

ev_final_checks() {
  local t f secret id
  local -a written=("$out/api")
  [[ ! -d "$out/ops" ]] || written+=("$out/ops")
  for t in "$out"/api/*.md "$out"/ops/*.md; do [[ ! -e "$t" ]] || normalise_file "$t"; done # a session with screens only has none
  if command grep -rqE '^HTTP/1\.1 [^0-9]' "${written[@]}"; then fail "a placeholder corrupted a status line"; fi
  if command grep -rqE '^HTTP/1\.1 [0-9]{3}[^ 0-9]' "${written[@]}"; then fail "a placeholder corrupted a status line"; fi
  for f in "$out"/screens/*.png; do
    (($(command stat -c %s "$f") <= MAX_PNG_BYTES)) || fail "$f is over 300 KB"
  done
  ((${#session_tokens[@]} >= 2)) || fail "the redaction check would be vacuous"
  ((${#quote_tokens[@]} >= ${EV_MIN_QUOTE_TOKENS:-2})) || fail "the quote-token redaction check would be vacuous"
  for secret in "${secret_values[@]}" "$TURNSTILE_SECRET_KEY" "${turnstile_tokens[@]}" "$AUTH_TOKEN_SECRET" "$DEMO_OWNER_PASSWORD" \
    "$SUPERADMIN_PASSWORD" "${session_tokens[@]}" "${cookies[@]}" "${quote_tokens[@]}" "$demo" "$second" "$en"; do
    if command grep -rqaF -- "$secret" "${written[@]}" "$out/README.md"; then fail "a raw secret or token appears in $out"; fi
  done
  for id in "$demo_store" "$second_store" "$en_store" "$demo_business" "$second_business"; do
    if command grep -rqaF -- "$id" "${written[@]}" "$out/README.md"; then fail "a raw business or store id appears in $out"; fi
  done
  if command grep -rqiE 'x-internal-sig: [^[]' "${written[@]}"; then fail "a signature appears in $out"; fi
  if command grep -rqE 'X-Amz-(Signature|Credential)=[^[]' "${written[@]}"; then fail "a signed link appears in $out"; fi
  if command grep -rqE '"(quoteToken|turnstileToken|password)": "[^[]' "${written[@]}"; then fail "a token or password appears in $out"; fi
  node --input-type=module -e '
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { findBrandingViolations } from "./packages/config/gates/branding.ts";
const [dir, ...written] = process.argv.slice(1);
const files = [join(dir, "README.md"), ...written.flatMap((d) => readdirSync(d).map((n) => join(d, n)))];
const bad = findBrandingViolations(files.map((path) => ({ path, content: readFileSync(path, "utf8") })));
if (bad.length > 0) { console.error(bad.join("\n")); process.exit(1); }' "$out" "${written[@]}" || fail "a banned name appears in $out"
}
