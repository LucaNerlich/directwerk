-- #1493: reactivation must distinguish a cancelled invitation from an accepted member.
-- Kept at V90 (not V88): V89 had already been deployed before this migration merged, so
-- Flyway rejected V88 as out of order. IF NOT EXISTS keeps a re-run after a history repair safe.
ALTER TABLE tenant_memberships ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;

-- Rows whose invitation token was consumed were accepted, even if later deactivated.
UPDATE tenant_memberships m
SET accepted_at = t.used_at
FROM (
    SELECT tenant_membership_id, MAX(used_at) AS used_at
    FROM invitation_tokens
    WHERE used_at IS NOT NULL AND tenant_membership_id IS NOT NULL
    GROUP BY tenant_membership_id
) t
WHERE m.id = t.tenant_membership_id
  AND m.accepted_at IS NULL;

-- Any still-active row was accepted (seeds, legacy rows without a retained token).
UPDATE tenant_memberships
SET accepted_at = COALESCE(invited_at, created_at, NOW())
WHERE accepted_at IS NULL
  AND status = 'ACTIVE';
