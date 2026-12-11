-- Add unique, trimmed-uppercase event_code column to events safely for populated databases.
ALTER TABLE "events"
  ADD COLUMN "event_code" TEXT;

UPDATE "events"
SET "event_code" = CASE "id"::text
  WHEN '11111111-1111-4111-8111-111111111101' THEN 'ARCH-2027'
  WHEN '11111111-1111-4111-8111-111111111102' THEN 'SYNTH-2027'
  WHEN '11111111-1111-4111-8111-111111111103' THEN 'TDD-2027'
  WHEN '11111111-1111-4111-8111-111111111104' THEN 'DERBY-2027'
  ELSE UPPER('EVT-' || SUBSTRING(REPLACE("id"::text, '-', ''), 21, 12))
END
WHERE "event_code" IS NULL;

ALTER TABLE "events"
  ALTER COLUMN "event_code" SET NOT NULL;

CREATE UNIQUE INDEX "events_event_code_key" ON "events"("event_code");

ALTER TABLE "events"
  ADD CONSTRAINT "events_event_code_format"
  CHECK ("event_code" = UPPER(BTRIM("event_code")) AND char_length("event_code") >= 3 AND char_length("event_code") <= 32);
