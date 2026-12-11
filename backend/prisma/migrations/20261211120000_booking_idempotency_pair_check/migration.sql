-- Enforce paired nullability for idempotency_key and request_hash:
-- both must be NULL together or both populated together.
ALTER TABLE "bookings"
ADD CONSTRAINT "bookings_idempotency_pair"
CHECK ((idempotency_key IS NULL) = (request_hash IS NULL));
