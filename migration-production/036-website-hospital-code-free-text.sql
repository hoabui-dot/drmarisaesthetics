-- Hospital codes are editor-defined identifiers, not a fixed HIU/CIH enum.
-- Remove any enum check generated for the old schema and store the code as text.

BEGIN;

DO $$
DECLARE
  constraint_row RECORD;
BEGIN
  FOR constraint_row IN
    SELECT con.conname
    FROM pg_constraint AS con
    JOIN pg_class AS tbl ON tbl.oid = con.conrelid
    JOIN pg_namespace AS ns ON ns.oid = tbl.relnamespace
    WHERE ns.nspname = 'public'
      AND tbl.relname = 'components_website_setting_hospital_locations'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%location_key%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.components_website_setting_hospital_locations DROP CONSTRAINT %I',
      constraint_row.conname
    );
  END LOOP;
END $$;

ALTER TABLE IF EXISTS public.components_website_setting_hospital_locations
  ALTER COLUMN location_key TYPE varchar(255)
  USING location_key::text;

COMMIT;
