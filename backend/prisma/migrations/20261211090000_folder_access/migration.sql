BEGIN;

ALTER TYPE "GroupAccessMode" ADD VALUE 'CODE';
ALTER TABLE "ExamFolder" ADD COLUMN "accessGroupId" TEXT;
ALTER TABLE "ExamFolder" ADD CONSTRAINT "ExamFolder_accessGroupId_fkey"
  FOREIGN KEY ("accessGroupId") REFERENCES "ExamGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "ExamFolder_accessGroupId_key" ON "ExamFolder"("accessGroupId");

-- Reuse a folder only when neither it nor the access group would gain extra papers.
UPDATE "ExamFolder" f
SET "accessGroupId" = g.id
FROM "ExamGroup" g
WHERE g."createdById" = f."createdById"
  AND EXISTS (SELECT 1 FROM "Exam" e WHERE e."folderId" = f.id AND e."groupId" = g.id)
  AND NOT EXISTS (SELECT 1 FROM "Exam" e WHERE e."folderId" = f.id AND e."groupId" IS DISTINCT FROM g.id)
  AND NOT EXISTS (SELECT 1 FROM "Exam" e WHERE e."groupId" = g.id AND e."folderId" IS DISTINCT FROM f.id);

INSERT INTO "ExamFolder" (id, name, "createdById", "createdAt", "updatedAt", "accessGroupId")
SELECT 'access-' || g.id,
  CASE WHEN count(*) OVER (PARTITION BY g."createdById", g.name) > 1
    OR EXISTS (SELECT 1 FROM "ExamFolder" f WHERE f."createdById" = g."createdById" AND f.name = g.name)
  THEN left(g.name, greatest(0, 117 - length(g.id))) || ' · ' || g.id ELSE left(g.name, 120) END,
  g."createdById", g."createdAt", g."updatedAt", g.id
FROM "ExamGroup" g
WHERE NOT EXISTS (SELECT 1 FROM "ExamFolder" f WHERE f."accessGroupId" = g.id);

UPDATE "Exam" e SET "folderId" = f.id
FROM "ExamFolder" f
WHERE e."groupId" = f."accessGroupId" AND e."folderId" IS DISTINCT FROM f.id;

-- Keep existing authorization, review, and attendance queries on the same access ID.
CREATE FUNCTION sync_exam_folder_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."folderId" IS NULL THEN
    NEW."groupId" := NULL;
  ELSE
    SELECT "accessGroupId" INTO NEW."groupId" FROM "ExamFolder" WHERE id = NEW."folderId" FOR SHARE;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER exam_uses_folder_access
BEFORE INSERT OR UPDATE OF "folderId", "groupId" ON "Exam"
FOR EACH ROW EXECUTE FUNCTION sync_exam_folder_access();

CREATE FUNCTION sync_folder_papers_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."accessGroupId" IS DISTINCT FROM OLD."accessGroupId" THEN
    UPDATE "Exam" SET "groupId" = NEW."accessGroupId" WHERE "folderId" = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER folder_access_updates_papers
AFTER UPDATE OF "accessGroupId" ON "ExamFolder"
FOR EACH ROW EXECUTE FUNCTION sync_folder_papers_access();

CREATE FUNCTION protect_restricted_exam_folder() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."accessGroupId" IS NOT NULL AND EXISTS (SELECT 1 FROM "Exam" WHERE "folderId" = OLD.id) THEN
    RAISE EXCEPTION 'Move the papers before deleting this restricted folder' USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER restricted_folder_keeps_papers_private
BEFORE DELETE ON "ExamFolder"
FOR EACH ROW EXECUTE FUNCTION protect_restricted_exam_folder();

COMMIT;
