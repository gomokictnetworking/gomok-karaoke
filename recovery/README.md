# recovery/

Reference material recovered from the original GOMOK Karaoke build (see
`README-RECOVERY-MANIFEST.md` for full provenance). The repo root holds the
genuine Phase 1 TypeScript source; this folder holds what is being merged into it.

- `backend-js/` — the full-featured backend (all phases), recovered as compiled
  CommonJS `.js` from the v10 installer's unminified esbuild bundle.
  `server/` mirrors `apps/server/dist`, `shared/` mirrors `packages/shared/dist`.
- `migrations/` — all 11 original SQL migrations.
- `live-voting/` — the Battle of Eras judge + crowd voting feature (TypeScript).
- The v10 Windows installer (`GOMOK-Karaoke-Setup-v10.exe`, SHA-256
  `2f107e72e71f7f273152717bf9f706b1fc55dbf6bf2da5f8094ab467d68b8cf8`) is
  published as a GitHub Release asset, not committed (it exceeds GitHub's
  100 MB file limit).
