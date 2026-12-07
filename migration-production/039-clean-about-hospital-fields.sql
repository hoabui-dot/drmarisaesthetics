-- Keep only fields consumed by the About/Contact frontends. Hospital card
-- position is the repeatable component order; no manual chapter number is
-- stored. The hospital name is also used as its tab label.

BEGIN;

ALTER TABLE IF EXISTS public.components_about_hospital_chapters
  DROP COLUMN IF EXISTS chapter,
  DROP COLUMN IF EXISTS short_name,
  DROP COLUMN IF EXISTS source_url,
  DROP COLUMN IF EXISTS detail_image_url,
  DROP COLUMN IF EXISTS detail_image_alt,
  ALTER COLUMN website DROP NOT NULL;

ALTER TABLE IF EXISTS public.components_about_hospital_environments
  ALTER COLUMN cta_label DROP NOT NULL;

WITH component_config AS (
  SELECT key, value::jsonb AS config,
         ARRAY['chapter', 'short_name', 'source_url', 'detail_image_url', 'detail_image_alt']::text[] AS removed_fields
  FROM public.strapi_core_store_settings
  WHERE key = 'plugin_content_manager_configuration_components::about.hospital-chapter'
), edit_rows AS (
  SELECT component_config.key,
         rows.row_order,
         jsonb_agg(fields.field ORDER BY fields.field_order)
           FILTER (WHERE NOT (fields.field->>'name' = ANY(component_config.removed_fields))) AS row_fields
  FROM component_config
  CROSS JOIN LATERAL jsonb_array_elements(
    COALESCE(component_config.config #> '{layouts,edit}', '[]'::jsonb)
  ) WITH ORDINALITY AS rows(row_data, row_order)
  CROSS JOIN LATERAL jsonb_array_elements(rows.row_data)
    WITH ORDINALITY AS fields(field, field_order)
  GROUP BY component_config.key, component_config.removed_fields, rows.row_order
), new_edit_layout AS (
  SELECT key,
         jsonb_agg(row_fields ORDER BY row_order)
           FILTER (WHERE row_fields IS NOT NULL AND row_fields <> '[]'::jsonb) AS layout
  FROM edit_rows
  GROUP BY key
)
UPDATE public.strapi_core_store_settings AS target
SET value = jsonb_set(
      jsonb_set(
        jsonb_set(component_config.config, '{layouts,edit}',
          COALESCE(new_edit_layout.layout, '[]'::jsonb), true),
        '{layouts,list}',
        COALESCE(component_config.config #> '{layouts,list}', '[]'::jsonb)
          - 'chapter' - 'short_name' - 'source_url' - 'detail_image_url' - 'detail_image_alt',
        true
      ),
      '{metadatas}',
      COALESCE(component_config.config->'metadatas', '{}'::jsonb)
        - 'chapter' - 'short_name' - 'source_url' - 'detail_image_url' - 'detail_image_alt',
      true
    )::text
FROM component_config
JOIN new_edit_layout ON new_edit_layout.key = component_config.key
WHERE target.key = component_config.key;

COMMIT;
