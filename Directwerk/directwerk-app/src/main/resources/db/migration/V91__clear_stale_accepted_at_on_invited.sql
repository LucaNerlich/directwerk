-- #1552 follow-up: V90 backfilled accepted_at from any used invitation token regardless of
-- current status, so a re-invited membership still stored as INVITED could keep a stale
-- accepted_at and bypass reactivation's never-accepted guard. Clear it for pending invites.
UPDATE tenant_memberships
SET accepted_at = NULL
WHERE status = 'INVITED'
  AND accepted_at IS NOT NULL;
