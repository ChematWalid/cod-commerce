# Evidence for P3.S5b (local go-live rehearsal, D3524)

Produced by `scripts/evidence/P3.S5b.sh` from a live local run at commit `d75c34da`.
The "staging node" is a throwaway privileged `debian:12.12` container with systemd and sshd; values are the
committed `.env.example` placeholders; the SSH key was generated for the run and deleted after it.

| Step | Result | Seconds | Finished (UTC) | Note |
|---|---|---|---|---|
| target | PASS | 123 | 2026-11-28T17:38Z | debian 12.12 + systemd + sshd at 172.31.0.2 (172.31.0.0/16) |
| ansible-apply | PASS | 706 | 2026-11-28T17:50Z | cod-rehearsal-target : ok=58 changed=32 unreachable=0 failed=0 skipped=2 rescued=0 ignored=0  (as root; skipped: host-kernel, swap) |
| ansible-idempotence | PASS | 120 | 2026-11-28T17:52Z | cod-rehearsal-target : ok=53 changed=0 unreachable=0 failed=0 skipped=2 rescued=0 ignored=0  (as cod, root login closed) |
| root-closed | PASS | 0 | 2026-11-28T17:52Z | root refused, cod admitted; data tier: garage=healthy pgbouncer=healthy postgres=healthy valkey=healthy |
| registry | PASS | 75 | 2026-11-28T17:53Z | cod-platform:image-check pushed as rehearsal-1-unlabelled, rehearsal-1, rehearsal-2 (labelled service=platform) |
| deploy-unlabelled | PASS | 313 | 2026-11-28T17:59Z | refused as expected: missing the 'service' label (fixed in the Dockerfile, see handoff) |
| deploy | PASS | 226 | 2026-11-28T18:02Z | deployed rehearsal-1; pre-deploy hook ran the migrate role first |
| smoke | PASS | 121 | 2026-11-28T18:04Z | smoke passed for demo.localhost and second.localhost; each lists its own catalog |
| roll | PASS | 310 | 2026-11-28T18:09Z | rolled to rehearsal-2 in 203 s under 10 req/s: 0 5xx (k6 exit 99) |
| rollback | PASS | 201 | 2026-11-28T18:13Z | rolled back to rehearsal-1; smoke passed for both stores |

Logs: `logs/` (Ansible applies, Kamal deploy/redeploy/rollback, container lists); k6 summaries: `k6/`.
Not exercised here (they would change the laptop kernel from a privileged container): `sysctl -p`
(`host-kernel`) and the swap file (`swap`). Everything account-bound is issue #313.
