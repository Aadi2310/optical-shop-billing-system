-- Support case-insensitive substring searches on bill numbers and mobile numbers.
-- The customer name trigram index is created in the initial migration.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS bills_number_trgm ON bills USING GIN (bill_number gin_trgm_ops);
CREATE INDEX IF NOT EXISTS bills_mobile_trgm ON bills USING GIN ((customer_mobile::text) gin_trgm_ops);
