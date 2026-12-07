#!/usr/bin/env node

/**
 * Two-phase production migration from hospital image URLs to Strapi Media.
 *
 * IMPORTANT: production About Page already contains the reviewed image URLs.
 * This script reads those exact current production values; do not substitute
 * repository/demo URLs. Run --prepare --write against the OLD schema to
 * download those URLs and upload the files to Strapi Media Library. Then
 * deploy the schema with exterior_image/interior_image Media fields and run
 * --apply --write --publish. The manifest links each upload to its original
 * HIU/CIH exterior/interior slot. This is explicit operator work, never a
 * Docker build, migration startup hook, or automatic seed.
 */
const { createHash } = require('node:crypto')
const { readFile, writeFile } = require('node:fs/promises')
const path = require('node:path')

const STRAPI_URL = (process.env.STRAPI_URL || '').replace(/\/$/, '')
const TOKEN = process.env.STRAPI_API_TOKEN || ''
const MANIFEST_PATH = path.resolve(process.env.HOSPITAL_MEDIA_MANIFEST || 'about-hospital-media-manifest.json')
const PREPARE = process.argv.includes('--prepare')
const APPLY = process.argv.includes('--apply')
const WRITE = process.argv.includes('--write')
const PUBLISH = process.argv.includes('--publish')
const APPROVED = process.env.ALLOW_PRODUCTION_WRITE === 'YES'
const MAX_BYTES = 20 * 1024 * 1024
const COMPONENT = 'about.hospital-environments'
const IMAGE_FIELDS = [
  { source: 'exterior_image_url', target: 'exterior_image', alt: 'exterior_image_alt' },
  { source: 'interior_image_url', target: 'interior_image', alt: 'interior_image_alt' },
]

if (PREPARE === APPLY) throw new Error('Choose exactly one mode: --prepare or --apply.')
if (!STRAPI_URL) throw new Error('STRAPI_URL is intentionally unset; provide the authorized production Strapi HTTPS URL.')
const target = new URL(STRAPI_URL)
if (target.protocol !== 'https:') throw new Error('Production STRAPI_URL must use HTTPS.')
if (!TOKEN) throw new Error('STRAPI_API_TOKEN is intentionally unset; provide a scoped token at runtime.')
if (WRITE && !APPROVED) throw new Error('Production writes require ALLOW_PRODUCTION_WRITE=YES.')
if (APPLY && WRITE && !PUBLISH) throw new Error('Use --publish with --apply --write to update public hospital images and verify them.')

async function request(endpoint, options = {}) {
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData
  const response = await fetch(`${STRAPI_URL}${endpoint}`, {
    ...options,
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      Authorization: `Bearer ${TOKEN}`,
      ...(options.headers || {}),
    },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${endpoint}: ${response.status} ${JSON.stringify(body)}`)
  return body
}

function serialize(value) {
  if (Array.isArray(value)) return value.map(serialize)
  if (!value || typeof value !== 'object') return value
  const media = Array.isArray(value.data) ? value.data[0] : value.data
  const entity = media && typeof media === 'object' ? media : value
  const attributes = entity.attributes && typeof entity.attributes === 'object' ? entity.attributes : entity
  if (entity.id && (attributes.url || attributes.mime)) return entity.id
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !['documentId', 'createdAt', 'updatedAt', 'publishedAt', 'createdBy', 'updatedBy', 'localizations'].includes(key))
    .map(([key, item]) => [key, serialize(item)]))
}

async function getAboutDraft() {
  const response = await request('/api/about-page?status=draft&populate=*')
  const document = response.data
  if (!document?.documentId || !Array.isArray(document.sections)) throw new Error('Production About Page draft/dynamic zone was not found.')
  const sections = document.sections
  const section = sections.find((item) => item.__component === COMPONENT)
  if (!section || !Array.isArray(section.hospitals)) throw new Error('Production About Page hospital-environments records were not found.')
  const hospitals = ['HIU', 'CIH'].map((code) => section.hospitals.find((hospital) => hospital.abbreviation === code))
  if (hospitals.some((hospital) => !hospital)) throw new Error('Both current production hospital records (HIU and CIH) are required; refusing partial migration.')
  return { document, sections, section, hospitals }
}

async function downloadImage(url) {
  const parsed = new URL(url)
  if (parsed.protocol !== 'https:') throw new Error(`Image source must be HTTPS: ${url}`)
  const response = await fetch(parsed, { redirect: 'follow' })
  if (!response.ok) throw new Error(`Could not download current production image URL (${response.status}): ${url}`)
  const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!mime.startsWith('image/')) throw new Error(`Production image URL did not return image content (${mime || 'unknown'}): ${url}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error(`Image must be 1 byte–20 MiB: ${url}`)
  return { bytes, mime, sha256: createHash('sha256').update(bytes).digest('hex') }
}

function extensionFor(mime) {
  return ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' })[mime] || 'img'
}

async function uploadImage(code, field, url, alt, existingManifest) {
  const downloaded = await downloadImage(url)
  const prior = existingManifest?.images?.find((entry) => entry.hospital === code && entry.field === field && entry.sha256 === downloaded.sha256)
  if (prior?.mediaId) return { ...prior, sourceUrl: url }

  const filename = `drmaris-${code.toLowerCase()}-${field.replace('_image_url', '')}-${downloaded.sha256.slice(0, 12)}.${extensionFor(downloaded.mime)}`
  const form = new FormData()
  form.append('files', new Blob([downloaded.bytes], { type: downloaded.mime }), filename)
  form.append('fileInfo', JSON.stringify({ name: filename, alternativeText: alt || `${code} hospital ${field.includes('exterior') ? 'exterior' : 'interior'}` }))
  const uploaded = await request('/api/upload', { method: 'POST', body: form })
  const media = Array.isArray(uploaded) ? uploaded[0] : null
  if (!media?.id) throw new Error(`Strapi upload did not return a media ID for ${code} ${field}.`)
  return { hospital: code, field, sourceUrl: url, sha256: downloaded.sha256, mediaId: media.id, filename }
}

async function prepare() {
  const { section, hospitals } = await getAboutDraft()
  const existingManifest = await readFile(MANIFEST_PATH, 'utf8').then(JSON.parse).catch(() => null)
  if (existingManifest && existingManifest.productionOrigin !== target.origin) {
    throw new Error(`Existing manifest target ${existingManifest.productionOrigin} does not match ${target.origin}; choose a new HOSPITAL_MEDIA_MANIFEST path.`)
  }
  const planned = []
  for (const hospital of hospitals) {
    for (const field of IMAGE_FIELDS) {
      const sourceUrl = hospital[field.source]
      if (typeof sourceUrl !== 'string' || !sourceUrl.startsWith('https://')) {
        throw new Error(`Production ${hospital.abbreviation}.${field.source} is missing/invalid. The production URL is the source of truth; do not replace it with a sample URL.`)
      }
      planned.push({ hospital: hospital.abbreviation, field: field.source, sourceUrl, alt: hospital[field.alt] || '' })
    }
  }
  if (!WRITE) {
    console.log(JSON.stringify({ mode: 'PREPARE DRY RUN', target: target.origin, manifest: MANIFEST_PATH, note: 'These exact current production CMS URLs will be uploaded; no repository image URLs are used.', images: planned.map(({ hospital, field, sourceUrl }) => ({ hospital, field, sourceUrl })) }, null, 2))
    return
  }
  const images = []
  for (const entry of planned) images.push(await uploadImage(entry.hospital, entry.field, entry.sourceUrl, entry.alt, existingManifest))
  const manifest = {
    generatedAt: new Date().toISOString(),
    productionOrigin: target.origin,
    instructions: 'Created from current production CMS image URL fields. Apply only to matching hospital/field slots.',
    images,
  }
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, { mode: 0o600 })
  console.log(JSON.stringify({ mode: 'PREPARED', manifest: MANIFEST_PATH, uploaded: images.map(({ hospital, field, mediaId, filename }) => ({ hospital, field, mediaId, filename })) }, null, 2))
}

async function apply() {
  let manifest
  try { manifest = JSON.parse(await readFile(MANIFEST_PATH, 'utf8')) } catch { throw new Error(`Migration manifest missing or unreadable: ${MANIFEST_PATH}. Run --prepare --write against current production first.`) }
  if (manifest.productionOrigin !== target.origin) throw new Error(`Manifest target ${manifest.productionOrigin} does not match ${target.origin}.`)
  const lookup = new Map(manifest.images.map((item) => [`${item.hospital}:${item.field}`, item]))
  const { document, sections, section, hospitals } = await getAboutDraft()
  const serialized = sections.map(serialize)
  const targetSection = serialized.find((item) => item.__component === COMPONENT)
  for (const hospital of hospitals) {
    const targetHospital = targetSection.hospitals.find((item) => item.abbreviation === hospital.abbreviation)
    if (!targetHospital) throw new Error(`Serialized About section lost ${hospital.abbreviation}.`)
    for (const field of IMAGE_FIELDS) {
      const image = lookup.get(`${hospital.abbreviation}:${field.source}`)
      if (!image?.mediaId) throw new Error(`Manifest is missing ${hospital.abbreviation} ${field.source}.`)
      const existingRef = targetHospital[field.target]
      if (existingRef && String(existingRef) !== String(image.mediaId)) throw new Error(`Existing ${hospital.abbreviation}.${field.target} conflicts with the prepared media ID; refusing overwrite.`)
      targetHospital[field.target] = image.mediaId
    }
  }
  console.log(JSON.stringify({ mode: WRITE ? 'APPLY + PUBLISH' : 'APPLY DRY RUN', target: target.origin, aboutDocumentId: document.documentId, hospitals: hospitals.map((hospital) => ({ abbreviation: hospital.abbreviation, images: IMAGE_FIELDS.map((field) => ({ field: field.target, mediaId: lookup.get(`${hospital.abbreviation}:${field.source}`)?.mediaId })) })), note: 'Media IDs are assigned to the matching hospital image fields; unrelated About sections remain unchanged.' }, null, 2))
  if (!WRITE) return

  await request('/api/about-page?status=draft', { method: 'PUT', body: JSON.stringify({ data: { sections: serialized } }) })
  await request('/api/about-page?status=published', { method: 'PUT', body: JSON.stringify({ data: { publishedAt: new Date().toISOString() } }) })
  const verified = await request('/api/about-page?populate=*')
  const verifiedSection = verified.data?.sections?.find((item) => item.__component === COMPONENT)
  for (const code of ['HIU', 'CIH']) {
    const hospital = verifiedSection?.hospitals?.find((item) => item.abbreviation === code)
    for (const field of IMAGE_FIELDS) {
      const relation = hospital?.[field.target]
      const expectedId = lookup.get(`${code}:${field.source}`)?.mediaId
      const actualId = relation?.id || relation?.data?.id
      if (String(actualId) !== String(expectedId)) throw new Error(`Published verification failed: ${code}.${field.target} is not attached to the expected Strapi media.`)
    }
  }
  console.log(JSON.stringify({ result: 'migrated-and-published', hospitals: ['HIU', 'CIH'], mediaSlotsVerified: 4 }, null, 2))
}

;(APPLY ? apply() : prepare()).catch((error) => {
  console.error(`[about-hospital-media-migration] ${error.message}`)
  process.exitCode = 1
})
