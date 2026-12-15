-- Restore server-only access required by the existing event ingestion upsert.
-- No client privileges, DELETE access, or row-level policies change.
GRANT INSERT, UPDATE ON TABLE public.campus_events TO service_role;
