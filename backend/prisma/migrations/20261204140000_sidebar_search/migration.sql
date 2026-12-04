BEGIN;

-- Keep the indexed expression identical to the one used by sidebar search.
CREATE FUNCTION sidebar_search_text(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT lower(translate(value, 'يكى_-‌', 'یکی   ')) $$;

CREATE INDEX "User_sidebar_username_trgm_idx" ON "User"
USING GIN (sidebar_search_text("username") gin_trgm_ops)
WHERE "deletedAt" IS NULL AND "disabledAt" IS NULL;

CREATE INDEX "Profile_sidebar_name_trgm_idx" ON "Profile"
USING GIN (sidebar_search_text(trim(coalesce("firstname", '') || ' ' || coalesce("lastname", ''))) gin_trgm_ops);

CREATE INDEX "Message_sidebar_content_trgm_idx" ON "Message"
USING GIN (sidebar_search_text("content") gin_trgm_ops) WHERE "kind" = 'TEXT';

COMMIT;
