ALTER TABLE "User" ADD COLUMN "emailChangeHash" TEXT, ADD COLUMN "emailChangeExpiresAt" TIMESTAMP(3);

-- Match the allowlist used for new and legacy user audit snapshots.
UPDATE "AuditLog" SET
  "before" = (SELECT jsonb_object_agg(key, value) FROM jsonb_each(CASE WHEN jsonb_typeof("before") = 'object' THEN "before" ELSE '{}'::jsonb END) WHERE key IN ('id','name','email','role','status')),
  "after" = (SELECT jsonb_object_agg(key, value) FROM jsonb_each(CASE WHEN jsonb_typeof("after") = 'object' THEN "after" ELSE '{}'::jsonb END) WHERE key IN ('id','name','email','role','status'))
WHERE "entityType" = 'User' AND ("before" IS NOT NULL OR "after" IS NOT NULL);

UPDATE "AuditLog" SET "before" = "before" - 'webhooks', "after" = "after" - 'webhooks'
WHERE "entityType" = 'BrandSetting' AND ("before" ? 'webhooks' OR "after" ? 'webhooks');
