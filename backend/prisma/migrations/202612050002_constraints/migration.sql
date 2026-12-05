BEGIN;
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Package" ADD CHECK ("lengthM" = 20000);
ALTER TABLE "Layer" ADD CHECK (position BETWEEN 1 AND 6);
ALTER TABLE "User" ADD CHECK (role <> 'CONTRACTOR' OR "organisationId" IS NOT NULL),
  ADD CHECK (email = lower(trim(email)) AND email <> '');
ALTER TABLE "RfiCounter" ADD CHECK ("lastNo" > 0);
ALTER TABLE "MonthlyPlan" ADD CHECK (extract(day FROM month) = 1 AND "plannedKm" BETWEEN 0 AND 20);

CREATE FUNCTION valid_requested_ranges(ranges jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT AS $$
DECLARE
  item jsonb;
  piece int4range;
  pieces int4range[] := '{}';
BEGIN
  IF jsonb_typeof(ranges) <> 'array' THEN RETURN false; END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(ranges) LOOP
    IF jsonb_typeof(item->'startM') IS DISTINCT FROM 'number'
      OR jsonb_typeof(item->'endM') IS DISTINCT FROM 'number'
      OR (item->>'startM') !~ '^[0-9]{1,5}$'
      OR (item->>'endM') !~ '^[0-9]{1,5}$' THEN RETURN false; END IF;
    IF (item->>'startM')::int >= (item->>'endM')::int
      OR (item->>'endM')::int > 20000 THEN RETURN false; END IF;
    piece := int4range((item->>'startM')::int, (item->>'endM')::int, '[)');
    IF piece && ANY(pieces) THEN RETURN false; END IF;
    pieces := array_append(pieces, piece);
  END LOOP;
  RETURN cardinality(pieces) > 0;
END $$;

ALTER TABLE "RfiRevision"
  ADD CHECK ("revisionNo" >= 0 AND version >= 0),
  ADD CHECK (valid_requested_ranges("requestedRanges")),
  ADD CHECK ((status <> 'DRAFT') = ("submittedAt" IS NOT NULL)),
  ADD CHECK ((status NOT IN ('DRAFT','SUBMITTED')) = ("scheduledAt" IS NOT NULL)),
  ADD CHECK ((status NOT IN ('DRAFT','SUBMITTED','SCHEDULED')) = ("inspectedAt" IS NOT NULL)),
  ADD CHECK ((status IN ('APPROVED','REJECTED','PARTLY_APPROVED')) = ("decidedAt" IS NOT NULL)),
  ADD CHECK ("scheduledAt" >= "submittedAt" AND "inspectedAt" >= "scheduledAt" AND "decidedAt" >= "inspectedAt"),
  ADD CHECK (status NOT IN ('REJECTED','PARTLY_APPROVED') OR length(trim(coalesce("decisionReason", ''))) > 0);

ALTER TABLE "Segment"
  ADD CHECK (0 <= "startM" AND "startM" < "endM" AND "endM" <= 20000),
  ADD CHECK ((state = 'APPROVED') = ("approvedAt" IS NOT NULL)),
  ADD CONSTRAINT segment_no_active_overlap EXCLUDE USING gist
    ("packageId" WITH =, "layerId" WITH =, int4range("startM", "endM", '[)') WITH &&)
    WHERE (state IN ('PENDING', 'APPROVED'));

CREATE FUNCTION reject_audit_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only' USING ERRCODE = '55000';
END $$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON "AuditLog"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_change();
COMMIT;
