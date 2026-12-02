# Shared economic template: delegated editing — 2026-12-02

Only the main owner may grant/revoke editing access. Owners always retain access. Active assistants default to `can_manage_economic_template=false` and may edit the shared sample only after explicit delegation. Ordinary economic rendering still uses the active shared template for all active staff; no existing design or user-brand setting was replaced.

## Bot controls

Owner command `/template_access`, or owner-only menu button «🔐 دسترسی قالب اقتصادی», lists active assistants with explicit grant/revoke buttons. Targets come from the server list; numeric input is not required. Buttons set a specific true/false state instead of blindly toggling. The shared-template menu button is shown to owners and permitted assistants. Cached old buttons and sample-upload replies are still checked server-side.

Private chat and matching actor/chat ID are mandatory. Delegated assistants cannot delegate permission. Access is read afresh, including before AI analysis and after analysis. Revocation cancels awaiting/processing/review drafts. Full assistant removal also clears template permission, so re-invitation does not restore it.

## Database

Migration `economic-template-access.sql` adds the default-deny column on the existing RLS/service-only assistant table. The grant RPC and activation RPC are service-role only, SECURITY INVOKER, with an empty search path. The `p_owner` assertion is supplied exclusively by the authenticated webhook from its server-derived owner identity, never from callback data or a client. Assistant activation additionally checks active status and the persisted permission under an actor advisory lock. Template revision compare-and-set is preserved. The owner flag supports configured owner IDs without a second divergent owner registry.

`activate_economic_template` now accepts `(p_actor,p_token,p_owner default false)`; the old two-argument function was removed. Server callers send the owner flag explicitly. Public/anonymous/authenticated roles cannot execute either management RPC. Existing assistant-removal RPC logic is preserved with the added permission reset/draft cancellation.

## Verification

23 targeted handler/render/regression tests passed. PGlite tested default denial, owner delegation, assistant activation, revocation cancellation, re-invitation without recovered privileges, stale revision protection and service-only RPCs. A live transactional smoke test granted/revoked only a synthetic assistant and rolled back; no real template activation or AI request was performed. Live verification confirmed the real active assistant remains denied by default, both public RPC access checks are false and no synthetic row remains.

Webhook v106 was deployed from a fresh production base and read back with an exact source match. Other code outside five scoped edits plus the permission module remains unchanged. No Git commit.
