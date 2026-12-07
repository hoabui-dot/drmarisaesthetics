#!/usr/bin/env node

/**
 * Correct only the CIH coordinates in local Website Settings.
 * The map iframe is generated from latitude/longitude. The admin-facing
 * address remains English; Website Settings no longer stores map embed URLs
 * or search queries.
 * Dry-run by default; pass --write to update local draft/published rows.
 */
const { createRequire } = require('node:module')
const { Client } = createRequire(`${process.cwd()}/strapi-cms/package.json`)('pg')

const WRITE = process.argv.includes('--write')
const CIH = {
  latitude: 10.7410166,
  longitude: 106.609125,
}

async function main() {
  const host = process.env.DATABASE_HOST || ''
  const database = process.env.DATABASE_NAME || ''
  if (!['localhost', '127.0.0.1', '::1'].includes(host) || !/(local|test)/i.test(database)) {
    throw new Error(`Local-only update refused database host/name: ${host}/${database}`)
  }

  const client = new Client({ host, port: Number(process.env.DATABASE_PORT || 5432), database, user: process.env.DATABASE_USERNAME, password: process.env.DATABASE_PASSWORD })
  await client.connect()
  try {
    await client.query('BEGIN')
    const current = await client.query(
      `SELECT setting.id AS setting_id, setting.document_id, setting.published_at,
              location.id AS component_id, location.name, location.address,
              location.latitude, location.longitude
         FROM public.website_settings setting
         JOIN public.website_settings_cmps relation
           ON relation.entity_id = setting.id
          AND relation.component_type = 'website-setting.hospital-location'
          AND relation.field = 'hospital_locations'
         JOIN public.components_website_setting_hospital_locations location
           ON location.id = relation.cmp_id
        WHERE location.location_key = 'CIH'
        ORDER BY setting.id
        FOR UPDATE OF setting, location`,
    )
    if (!current.rowCount) throw new Error('No CIH hospital_locations entry found in local Website Settings.')
    console.log(JSON.stringify({ mode: WRITE ? 'write' : 'dry-run', database, desiredCIH: CIH, existingVersions: current.rows.map(({ setting_id, document_id, published_at, component_id, name, address, latitude, longitude }) => ({ setting_id, document_id, published: Boolean(published_at), component_id, name, displayAddressUnchanged: address, latitude, longitude })) }, null, 2))
    if (!WRITE) {
      await client.query('ROLLBACK')
      return
    }

    for (const row of current.rows) {
      await client.query(
        `UPDATE public.components_website_setting_hospital_locations
            SET latitude = $2, longitude = $3
          WHERE id = $1`,
        [row.component_id, CIH.latitude, CIH.longitude],
      )
    }
    const verified = await client.query(
      `SELECT setting.id, setting.published_at, location.location_key, location.name, location.address,
              location.latitude, location.longitude
         FROM public.website_settings setting
         JOIN public.website_settings_cmps relation
           ON relation.entity_id = setting.id AND relation.component_type = 'website-setting.hospital-location' AND relation.field = 'hospital_locations'
         JOIN public.components_website_setting_hospital_locations location ON location.id = relation.cmp_id
        WHERE location.location_key = 'CIH'
        ORDER BY setting.id`,
    )
    if (verified.rowCount !== current.rowCount || verified.rows.some((row) =>
      Number(row.latitude) !== CIH.latitude || Number(row.longitude) !== CIH.longitude
    )) throw new Error('CIH coordinate post-write verification failed.')
    await client.query('COMMIT')
    console.log(JSON.stringify({ result: 'updated-CIH-only', versions: verified.rowCount, locations: verified.rows }, null, 2))
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}

main().catch((error) => { console.error(`[cih-map-fix-local] ${error.message}`); process.exitCode = 1 })
