-- Run ONLY after the explicit production content migration has copied the
-- current production exterior_image_url/interior_image_url assets into
-- Strapi Media Library and verified all four HIU/CIH image relations.
-- See seed-production/migrate-about-hospital-images-to-media.js and its README.
-- Never run this before the operator has prepared the manifest, deployed the
-- Media schema, applied it, and verified the published About Page.
BEGIN;

ALTER TABLE IF EXISTS public.components_about_hospital_chapters
  DROP COLUMN IF EXISTS exterior_image_url,
  DROP COLUMN IF EXISTS interior_image_url;

-- Preserve the editor's chosen field positions by renaming those two layout
-- entries to the replacement media fields instead of simply deleting them.
UPDATE public.strapi_core_store_settings
SET value = replace(
      replace(value, 'exterior_image_url', 'exterior_image'),
      'interior_image_url', 'interior_image'
    )
WHERE key = 'plugin_content_manager_configuration_components::about.hospital-chapter';

COMMIT;
