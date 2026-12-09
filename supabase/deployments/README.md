# Verified production archive — updated 2026-12-03

`current/` contains the exact source files read back from 16 active Supabase Edge Functions (including the fixed, internal subtitle pilot). `manifest.json` records deployed versions, gateway JWT flags, import-map settings and SHA-256 hashes of each file. Source bytes were preserved; no credentials or runtime database rows were exported.

These snapshots are the authority for the deployed backend. The modular files under `supabase/functions/` include development sources and regression-test entrypoints; some hotfixes were assembled directly into production bundles. Do not bulk-deploy those modular entrypoints as a production restore. Reconcile and test the relevant snapshot before making a future release.

`applied-migrations/` preserves the migration statements recorded since the November 23 Git baseline, in original version order. They are historical records, not an instruction to rerun migrations on the existing database. Existing earlier schema and hardening SQL remain elsewhere under `supabase/`. Runtime settings, charges, usage history, jobs, secrets, storage assets and migration-free operational changes are not database backups and are not included.

For recovery, first provision the earlier schema, inspect the ordered migration records and their prerequisites, supply secrets through the secret manager, then deploy only the intended verified bundle with its manifest settings and import paths. The `radin-ai-costs` bundle retains a sibling `_shared` directory because its original entrypoint imports it. No automatic deployment or production database write is part of this archive.

GitHub Pages publishes only root HTML/CSS/JS. Backend snapshots, tests, SQL, bot code and documentation are excluded from the site artifact. Public repository contents remain readable through GitHub.

Run `node scripts/prepare-instagram-safe-footer-release.mjs /tmp/newsroom-safe-footer-release` from the repository root to prepare the Instagram safe-footer release in a new directory. The script starts from the archived versions and validates their checksums. The generated manifest records the base versions, gateway settings, and output checksums for release verification. The Cloudinary image `newsroom/radin-safe-footer-v2` must be available before using these bundles.
