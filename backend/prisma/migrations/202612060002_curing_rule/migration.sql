BEGIN;
CREATE TABLE "CuringRule" (
  "lowerLayerId" integer PRIMARY KEY REFERENCES "Layer"(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  "waitingHours" integer NOT NULL CHECK ("waitingHours" >= 0)
);
-- Upgrade existing installations whose repeatable demo seed has already run.
INSERT INTO "CuringRule" ("lowerLayerId", "waitingHours")
SELECT id, CASE name WHEN 'GSB' THEN 24 WHEN 'DBM' THEN 72 END
FROM "Layer" WHERE name IN ('GSB', 'DBM');
COMMIT;
