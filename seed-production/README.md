# Production content seed scripts

This folder contains explicit, reviewed scripts for writing production CMS
content. These scripts are never called by Docker builds, Strapi bootstrap,
application startup, or schema migrations.

## About Us hospital environments

Script: `seed-about-us-hospital-environments.js`

Hospital exterior/interior image migration:
`migrate-about-hospital-images-to-media.js`. Production already contains the
reviewed image URLs in the About Page CMS records. The migration must read and
upload those exact live values; do not use local seed sample URLs or substitute
another asset.

### Migrate existing production image URLs into Strapi Media

This is a two-phase content migration because the old production schema stores
image URLs while the new schema stores Media relations.

1. With the current production Strapi schema still serving
   `exterior_image_url` and `interior_image_url`, run a dry run:

   ```sh
   STRAPI_URL="<verified-production-strapi-url>" \
   STRAPI_API_TOKEN="<scoped-token>" \
   node seed-production/migrate-about-hospital-images-to-media.js --prepare
   ```

   Confirm the four printed source URLs are the current production values for
   HIU and CIH. This phase does not upload or change page content.

2. Upload those exact source files into Strapi Media Library and store their
   IDs in a local, permission-restricted manifest:

   ```sh
   STRAPI_URL="<verified-production-strapi-url>" \
   STRAPI_API_TOKEN="<scoped-token>" \
   ALLOW_PRODUCTION_WRITE=YES \
   HOSPITAL_MEDIA_MANIFEST="/secure/path/about-hospital-media-manifest.json" \
   node seed-production/migrate-about-hospital-images-to-media.js --prepare --write
   ```

3. Deploy the Strapi schema with required Media fields `exterior_image` and
   `interior_image`. Do not run migration `040` yet.

4. Apply the saved Media IDs to the same HIU/CIH exterior/interior slots and
   publish. The manifest must target the same production origin:

   ```sh
   STRAPI_URL="<verified-production-strapi-url>" \
   STRAPI_API_TOKEN="<scoped-token>" \
   ALLOW_PRODUCTION_WRITE=YES \
   HOSPITAL_MEDIA_MANIFEST="/secure/path/about-hospital-media-manifest.json" \
   node seed-production/migrate-about-hospital-images-to-media.js --apply --write --publish
   ```

5. Verify all four published image relations in Content Manager and only then
   apply `migration-production/040-about-hospital-images-to-media.sql` to drop
   the obsolete URL columns. Keep the manifest outside the repository.

The migration is explicit and guarded. It preserves each current production
image in its corresponding hospital/slot, accepts only HTTPS image responses,
and never runs from Docker, bootstrap, or application startup.

The script inserts or replaces the `about.hospital-environments` dynamic-zone
section immediately after `about.assessment` (OUR APPROACH), while preserving
all other About Page sections. It writes the draft and publishes it only when
both `--write` and `--publish` are supplied.

### Required production review/configuration

The repository intentionally does not contain production URLs or API tokens.
The About hospital section stores directions links; map previews use the
facility coordinates already maintained in Website Settings. Before a
production run, the operator/AI doing that deployment must:

1. Obtain the correct HTTPS Strapi production base URL and a least-privilege
   API token from the authorized operator. Supply them only as environment
   variables; never commit secrets or paste them into this README.
2. Verify hospital names, current addresses, public wording, image rights,
   image attribution, and the clinic/hospital relationship disclaimer.
3. Review the complete dry-run output against the production About Page and
   confirm the schema including `maps_directions_url` is deployed. Directions
   use the verified facility coordinates (not ambiguous address/name search);
   map previews use the coordinates in Website Settings.

### Safe execution

Dry run (read-only; use the actual authorized production values locally):

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
node seed-production/seed-about-us-hospital-environments.js
```

Only after the content and links have been approved, publish explicitly:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
ALLOW_PRODUCTION_WRITE=YES \
PRODUCTION_CONTENT_REVIEWED=YES \
node seed-production/seed-about-us-hospital-environments.js --write --publish
```

The script rejects HTTP targets, missing credentials, unreviewed content, and
writes without both explicit flags. It validates the coordinate-based
directions URLs against Google Maps HTTPS hosts and verifies that exactly two
hospital entries and directions URLs were saved after publishing.

## Contact dual-hospital location explorer

Script: `seed-contact-dual-hospital-explorer.js`

The Contact section uses the hospital records already maintained in the About
Page `about.hospital-environments` section as its single source of truth. This
seed updates the verified HIU/CIH names, addresses, official websites, and
directions links there; it updates the Contact `contact.map-section`
heading/copy and moves that section above FAQ if necessary. Existing hospital
images and all unrelated About/Contact blocks are preserved. It does not create
or invent hospital imagery, coordinates, clinical claims, or map pins. The
Contact map reads canonical coordinates from Website Settings. About records
retain `maps_directions_url` for their address action; the unused About-level
`maps_embed_url` is removed by migration `038` and is no longer required by
this seed.

The supplied official references are:

- HIU: `https://hiuhospital.com/lien-he`
- CIH: `https://cih.com.vn/`
- CIH exterior image reference/license: `https://commons.wikimedia.org/wiki/File:City_International_Hospital_Vietnam.jpg`

Before a production write, verify the current address, image asset/rights, and
official wording against those sources. The About seed creates the image/map
records required by this Contact seed. Directions use verified facility
coordinates in the Google Maps URL, avoiding ambiguous HIU name/address search;
the public-facing address remains English text from the approved seed data.

Production host and token are intentionally not stored in this repository.
The future operator/AI must receive the authorized HTTPS `STRAPI_URL` and a
least-privilege `STRAPI_API_TOKEN` from the production owner and pass them only
through the environment. Unknown production values remain blank; do not guess
or commit them.

Dry run:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
node seed-production/seed-contact-dual-hospital-explorer.js
```

After reviewing the target, addresses, images, and full dry-run output, write
and publish explicitly:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
ALLOW_PRODUCTION_WRITE=YES \
PRODUCTION_CONTENT_REVIEWED=YES \
node seed-production/seed-contact-dual-hospital-explorer.js --write --publish
```

Run this only after the About hospital-environments seed is published. The
script requires HTTPS, both write-approval flags, `--write`, and `--publish`.
It verifies the published About records, generated coordinate-based directions
links, Contact copy, and placement before FAQ. Take a database backup before
writing; recover content from the CMS/database backup if editorial values need
to be rolled back.

## Consolidate Website Settings hospital locations

Script: `migrate-website-setting-hospital-locations.js`

This content migration normalizes the HIU display address to English and adds
or updates both canonical HIU and CIH entries under `hospital_locations`. If
HIU is absent, it creates the reviewed canonical record from the verified
facility identity, coordinates, and Maps URLs already recorded in this script;
it does not infer these values from a search result. It writes a Google-generated address-specific CIH
embed query using its verified street address, which resolves to the hospital
building and its place preview. CIH's street address is confirmed on
[the official CIH website](https://cih.com.vn/).
Deploy the updated Strapi schema first so the component accepts map fields.

The compact dual-hospital footer reads these same two Website Settings entries;
it does not use a separate footer address seed or duplicate hospital fields.
The script refuses to write if the existing HIU record has no reviewed name or
address, and post-write verification confirms both English display addresses
plus preservation of HIU coordinates and its verified place URL.
The HIU record uses verified coordinates `10.8424391,106.7115029` to generate
its map pin, disambiguating the hospital from Hong Bang International
University. Its `maps_place_url` is the verified hospital place page and is
used as the click-through destination. CIH uses verified coordinates
`10.7410166,106.609125`. No Google Maps embed URL or search-query field is
stored in Website Settings. Review both map previews before
writing.
Review the HIU/CIH addresses and map URLs in the dry run before writing. Existing
HIU component metadata is preserved where possible; the canonical English
address and verified map identifiers are normalized consistently.

Dry run:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
node seed-production/migrate-website-setting-hospital-locations.js
```

Write and publish only after verifying the output and backing up production:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
ALLOW_PRODUCTION_WRITE=YES \
PRODUCTION_CONTENT_REVIEWED=YES \
node seed-production/migrate-website-setting-hospital-locations.js --write --publish
```

Verify both HIU and CIH in published Website Settings before applying
`migration-production/031-consolidate-website-hospital-locations.sql`, which
then removes the old `address`, map coordinates, and secondary-location fields.
The script is intentionally excluded from build/startup paths.

## Recommended production seed order

After applying the required structural migrations and deploying the matching
Strapi schema, run the content seeds in this order:

1. `migrate-website-setting-hospital-locations.js` — creates/normalizes the
   canonical HIU/CIH Website Settings records.
2. `seed-about-us-hospital-environments.js` — adds the two About hospital
   records, including their verified directions URLs and required imagery,
   while preserving other About sections. The order of hospital items in
   Strapi controls their display order, and each hospital name is also used as
   its tab label.
3. `seed-contact-dual-hospital-explorer.js` — updates Contact and its canonical
   About records; it requires the About section from step 2.
4. `seed-treatments-overview-hospital-image.js` is independent and may be run
   separately after its own schema migration.
5. `seed-homepage-cih-hospital-section.js` adds/updates the CIH section after
   the existing Homepage hospital section. It is independent of the About and
   Contact seeds, but requires the Homepage component schema to be deployed.

For each script, inspect the dry-run output first. A missing prerequisite is a
workflow/order issue, not a reason to bypass the script's production write
guards. Never write or publish until the production content has been reviewed.

## Homepage CIH hospital section

Script: `seed-homepage-cih-hospital-section.js`

The Homepage schema already contains
`homepage.hospital-based-surgery-secondary-section`, so no SQL migration is
required. The seed preserves the original `homepage.hospital-based-surgery-section`
and every other section, then inserts or updates exactly one CIH section
immediately after it. It writes a dedicated CIH title and conservative,
non-ownership copy; existing Homepage sections and their media are not replaced.

The section uses the City International Hospital exterior image previously
referenced in the Treatments/About seeds: the direct Wikimedia Commons file
under CC0 1.0. On an approved write, the script reuses the named image in the
Strapi Media Library if present; otherwise it downloads that exact HTTPS asset
from `upload.wikimedia.org`, validates JPEG type/size, uploads it, and assigns
the same media item to desktop and mobile image fields. No unrelated hospital
or stock image is used.

Dry-run, after the Homepage schema and frontend version are deployed:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
node seed-production/seed-homepage-cih-hospital-section.js
```

After reviewing the existing section title, insertion position, copy, image
source/license, and dry-run report, write and publish explicitly:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
ALLOW_PRODUCTION_WRITE=YES \
PRODUCTION_CONTENT_REVIEWED=YES \
HOMEPAGE_CIH_IMAGE_REVIEWED=YES \
node seed-production/seed-homepage-cih-hospital-section.js --write --publish
```

The write requires all approval flags and verifies one published secondary
section immediately after the original, with the CC0 image assigned to both
responsive image fields. It is not run by Docker build/startup or Strapi
bootstrap.

## Dr. Cuong consultation hospital showcase

The left panel in `/our-team/dr-cuong` now reuses the two existing hospital
chapters in About Page for exterior images, and `Website Settings → Hospital
map locations` for the canonical English names, addresses, and verified place
links. No new content type or field is introduced. The consultation form and
its submission flow are unchanged.

Before production rollout, ensure the About Page hospital-environments
section contains exactly one HIU and one CIH record with exterior and interior
Strapi Media relations and reviewed alt text. Run the image migration described
above before `seed-about-us-hospital-environments.js`; the content seed
preserves uploaded media IDs and never writes sample image URLs. Review image
rights and the full dry-run output, and supply verified Google Maps directions
links as described in that script's section above. The HIU display address in
the seed is aligned with Website Settings. Apply structural migrations 026–031 only if they have
not already been applied for the existing hospital section/Website Settings
schema; this showcase itself requires no additional SQL migration.

## Treatments Overview hospital image stack

`seed-treatments-overview-hospital-image.js` adds a second image to the
existing `section_key=overview` entry on Treatments Page. The current primary
CMS media image is preserved as image one (HIU); the seed sets only the new
`secondary_image_url` and `secondary_image_alt` fields for image two (CIH).
It preserves every other section and refuses to write if the Overview or its
primary image is missing.

The second image is the direct Wikimedia Commons file
`https://upload.wikimedia.org/wikipedia/commons/8/8e/City_International_Hospital_Vietnam.jpg`,
not the Commons HTML page. The file page identifies City International
Hospital and dedicates the work under CC0 1.0. Keep the image source/license
noted in editorial records if the asset is later downloaded or replaced.

Apply `migration-production/034-treatments-overview-secondary-hospital-image.sql`
after backing up production and deploying the matching schema. Then inspect
the dry-run output:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
node seed-production/seed-treatments-overview-hospital-image.js
```

Only after review, run the explicit write/publish operation:

```sh
STRAPI_URL="<verified-production-strapi-url>" \
STRAPI_API_TOKEN="<scoped-token>" \
ALLOW_PRODUCTION_WRITE=YES \
TREATMENTS_IMAGE_REVIEWED=YES \
node seed-production/seed-treatments-overview-hospital-image.js --write --publish
```

The script verifies the published values and does not run during Docker build,
container startup, or Strapi bootstrap.

## General rules for future production seeds

- Keep production credentials and environment-specific URLs out of source
  control. Leave unknown values unset and explain where an authorized operator
  must supply them.
- Default to dry-run; require an explicit write flag and verify the result via
  the CMS API.
- Preserve unrelated records and sections. Never replace an entire content
  document from a partial seed payload.
- Do not invent addresses, coordinates, Maps links, image rights, or clinical
  claims. Use blank required values and fail closed until verified.
- Keep structural database changes in `migration-production/`; keep explicit
  content writes here. Never seed business content from a Dockerfile or
  Strapi bootstrap.
- Document the target content type, changed fields, required permissions,
  dry-run command, write command, rollback/recovery considerations, and
  post-write verification in this README.
