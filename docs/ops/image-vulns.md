# Role image vulnerabilities (Trivy triage)

The role image (`Dockerfile`, runtime stage on `node:24.22.1-bookworm-slim`) is scanned by the pinned Trivy of
`scripts/ops/tool.sh` (`aquasec/trivy:0.67.2`, D3503): locally by `scripts/ops/image-check.sh`, in CI by `image.yml`
(D3521). `image.yml` fails on a HIGH or CRITICAL finding **that has a fix** (`--ignore-unfixed`); everything without a
fix is listed here with a reason, and tracked in an issue until it is gone.

Reproduce:

```sh
scripts/ops/tool.sh trivy image --scanners vuln --severity HIGH,CRITICAL cod-platform:image-check
```

## Counts

| Image | CRITICAL | HIGH | With a fix |
|---|---|---|---|
| First P3.S5a build (commit 033d8693, 2026-11-27) | 3 | 96 | yes (node-pkg, gobinary, Debian apt/PAM) |
| After 178027d7, 3f23ccfd, 370cdb5f (scan 2026-11-28, Trivy DB of that day) | 1 | 34 | **0** |

What the fixes removed (178027d7):

- **npm, corepack shims and yarn** from the Node base image (`/usr/local/lib/node_modules`, `/opt/yarn-v*`): their
  bundled `undici` and `brace-expansion` were the only node-pkg findings. The image runs `node` only.
- **esbuild Go binaries** under `apps/server/node_modules/.pnpm/*esbuild*/bin/esbuild`: build tooling that the prod
  tree still pulls in through `@vendure/dashboard` (vite, `@lingui/cli`); they carried every gobinary finding (Go
  stdlib CVEs) and nothing runs them.
- **Debian point-release fixes** published after the base digest (apt, PAM and others): `apt-get upgrade` in the
  runtime stage, so each image build picks up new Debian fixes.

The application tree (`node_modules` of the server and the storefront) has no HIGH or CRITICAL finding left.

## Remaining findings (all Debian 12 base packages, no fix published)

Tracked in **#314** (move the runtime to a distroless or Debian 13 base; after P3). Debian status as Trivy reports it.

| Package(s) | CVE | Severity | Debian status | Why it is accepted for now |
|---|---|---|---|---|
| zlib1g | CVE-2023-45853 | CRITICAL | will_not_fix | The bug is in minizip's `zipOpenNewFileInZip4_6`, which Debian does not ship in zlib1g and nothing in the image calls. Node uses its own bundled zlib. |
| zlib1g | CVE-2026-85091 | HIGH | affected | `gz_vacate()` is in the gzFile API; the app never opens gz files through the system zlib (Node bundles zlib). |
| util-linux, util-linux-extra, mount, bsdutils, libblkid1, libmount1, libsmartcols1, libuuid1 | CVE-2026-53613, CVE-2026-53615, CVE-2026-78410 | HIGH | affected | `mount`, partition parsing and bind-mount options. The containers run as uid 1000 without capabilities and never mount or read partition tables. |
| libtinfo6, ncurses-base, ncurses-bin | CVE-2025-69720 | HIGH | affected | Terminal handling; the containers have no TTY and run no curses program. |
| libsystemd0, libudev1 | CVE-2026-16742 | HIGH | fix_deferred | systemd-homed privilege escalation; no systemd runs in the container, only the libraries are present. |
| libzstd1 | CVE-2026-124851 | HIGH | affected | Information disclosure in the system zstd; Node bundles its own zstd and nothing else in the image uses it. |
| gzip | CVE-2026-41992 | HIGH | fix_deferred | LZH decompression in the `gzip` binary; nothing in the image runs `gzip` on untrusted input. |
| libacl1 | CVE-2026-54369 | HIGH | fix_deferred | Symlink traversal through libacl calls made by privileged tools; the app makes none, and runs unprivileged. |
| perl-base | CVE-2026-9538 | HIGH | fix_deferred | Archive::Tar denial of service; nothing in the image runs Perl at all. |

Every one of these needs code the app does not run, as a user (uid 1000) it does not have. They stay listed because
they are on every report and would hide a new, real finding.

## When this page changes

- A new finding **with a fix**: `image.yml` fails; fix it in the image (base digest bump, `apt-get upgrade`, a
  dependency bump or removing the binary) rather than adding an ignore.
- A new finding **without a fix**: add it to the table with the reason, or to #314 if it belongs to the base.
- After #314 lands: replace the table with the new counts.
