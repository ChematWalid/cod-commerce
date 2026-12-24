# Evidence for the stale price refusal (issue 711)

Three screenshots in `screens/`, taken by `apps/server/tests/browser/delivery-pricing-stale.browser.test.ts` against a
live stack in browser run 51573000386 (commit `13bc7856`). Run `browser.yml` on a branch to take them again: they are in
the artifact of the part that runs the file. Data is synthetic.

- `pricing-stale-option-en-desktop.png`: the option save, refused; the typed name is still there.
- `pricing-stale-communes-en-desktop.png`: the commune save, with the notice above its button.
- `pricing-stale-option-ar-phone.png`: Arabic on a phone, aligned to the right, no sideways scroll.

All three were opened. No API endpoint changed, so there is no transcript.
