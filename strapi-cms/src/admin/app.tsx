import './seo-help.css'
import './website-settings.css'
import englishTranslations from './i18n/en.json'
import vietnameseTranslations from './i18n/vi.json'
import type { StrapiApp } from '@strapi/admin/strapi-admin'

const SERVICE_NAVIGATION_ORDER_FIELD = 'service-navigation-order'
const RESULT_CATEGORY_ID_FIELD = 'result-category-id'
const RESULT_CATEGORY_MULTI_SELECT_FIELD = 'result-category-multi-select'
const HOMEPAGE_RESULT_CASE_ORDER_FIELD = 'homepage-result-case-order'
const WEBSITE_CATEGORY_ID_FIELD = 'website-category-id'
const LIST_VIEW_COLUMNS_HOOK = 'Admin/CM/pages/ListView/inject-column-in-table'
const EDIT_VIEW_LAYOUT_HOOK = 'Admin/CM/pages/EditView/mutate-edit-view-layout'
const SERVICE_UID = 'api::service.service'
const BOOKING_SUBMISSION_UID = 'api::booking-submission.booking-submission'
const WEBSITE_SETTINGS_UID = 'api::website-setting.website-setting'
const WEBSITE_SETTINGS_FULL_WIDTH_FIELDS = new Set([
  'hospital_locations', 'header_navigation', 'footer_link_groups', 'contact_methods',
  'social_links', 'global_cta', 'booking_form', 'blog_categories', 'service_categories',
])

type WebsiteSettingsSection = {
  key: string
  fields: string[]
  title: { en: string; vi: string }
}

const WEBSITE_SETTINGS_SECTIONS: WebsiteSettingsSection[] = [
  { key: 'identity', fields: ['site_name', 'logo', 'default_open_graph_image'], title: { en: 'Website identity & SEO', vi: 'Nhận diện website & SEO' } },
  { key: 'contact', fields: ['phone_primary', 'opening_hours'], title: { en: 'Clinic contact details', vi: 'Thông tin liên hệ phòng khám' } },
  { key: 'locations', fields: ['hospital_locations'], title: { en: 'Hospital locations', vi: 'Địa điểm bệnh viện' } },
  { key: 'navigation', fields: ['header_navigation'], title: { en: 'Header navigation', vi: 'Điều hướng Header' } },
  { key: 'contact-methods', fields: ['contact_methods'], title: { en: 'Contact methods', vi: 'Phương thức liên hệ' } },
  { key: 'social', fields: ['social_links'], title: { en: 'Social links', vi: 'Liên kết mạng xã hội' } },
  { key: 'footer', fields: ['footer_description', 'footer_link_groups', 'footer_copyright_text', 'footer_tagline'], title: { en: 'Footer content', vi: 'Nội dung Footer' } },
  { key: 'cta', fields: ['global_cta'], title: { en: 'Global call to action', vi: 'CTA toàn cục' } },
  { key: 'booking', fields: ['booking_form'], title: { en: 'Booking form', vi: 'Biểu mẫu đặt lịch' } },
  { key: 'categories', fields: ['blog_categories', 'service_categories'], title: { en: 'Blog & service categories', vi: 'Danh mục bài viết & dịch vụ' } },
]

let websiteSettingsAdditionalFields: string[] = []

const getWebsiteSettingsSections = (): WebsiteSettingsSection[] => [
  ...WEBSITE_SETTINGS_SECTIONS,
  ...(websiteSettingsAdditionalFields.length > 0
    ? [{
        key: 'additional',
        fields: websiteSettingsAdditionalFields,
        title: { en: 'Other website settings', vi: 'Cài đặt website khác' },
      }]
    : []),
]

type EditViewLayoutPayload = {
  layout?: { layout?: unknown[][]; [key: string]: unknown } | unknown[][]
  model?: string
  [key: string]: unknown
}

const isWebsiteSettingsEditView = (model?: string) => model === WEBSITE_SETTINGS_UID || (
  typeof window !== 'undefined' && decodeURIComponent(window.location.pathname).includes(`/content-manager/single-types/${WEBSITE_SETTINGS_UID}`)
)

const organizeWebsiteSettingsLayout = (payload: EditViewLayoutPayload) => {
  if (!isWebsiteSettingsEditView(payload.model) || !payload.layout) return payload
  const editLayout = payload.layout
  const panels = Array.isArray(editLayout) ? editLayout : editLayout.layout
  if (!Array.isArray(panels)) return payload

  const fieldsByName = new Map<string, any>()
  panels.flat(2).forEach((field: any) => {
    if (field && typeof field.name === 'string') fieldsByName.set(field.name, field)
  })
  const cloneFieldWithSize = (field: any, size: 6 | 12, name: string) => ({
    ...field,
    size,
    ...(['blog_categories', 'service_categories'].includes(name)
      ? { mainField: { name: 'label' } }
      : {}),
  })
  const fullWidth = (name: string, field: any) => WEBSITE_SETTINGS_FULL_WIDTH_FIELDS.has(name) || ['component', 'dynamiczone', 'blocks'].includes(field?.type)
  const isMedia = (name: string, field: any) => name === 'logo' || name.endsWith('_image') || field?.type === 'media'
  const buildRows = (names: string[]) => {
    const rows: unknown[][] = []
    let compact: unknown[] = []
    const flush = () => { if (compact.length) rows.push(compact); compact = [] }
    ;[...names].sort((a, b) => Number(isMedia(b, fieldsByName.get(b))) - Number(isMedia(a, fieldsByName.get(a)))).forEach((name) => {
      const field = fieldsByName.get(name)
      if (!field) return
      if (fullWidth(name, field)) { flush(); rows.push([cloneFieldWithSize(field, 12, name)]); return }
      compact.push(cloneFieldWithSize(field, 6, name))
      if (compact.length === 2) flush()
    })
    flush()
    return rows
  }
  const assigned = new Set(WEBSITE_SETTINGS_SECTIONS.flatMap((section) => section.fields))
  websiteSettingsAdditionalFields = [...fieldsByName.keys()].filter((name) => !assigned.has(name))
  const layout = getWebsiteSettingsSections()
    .map((section) => buildRows(section.fields))
    .filter((panel) => panel.length)

  return { ...payload, layout: Array.isArray(editLayout) ? layout : { ...editLayout, layout } }
}

const optimizeContentManagerEditLayout = (payload: EditViewLayoutPayload) => {
  if (!payload.layout || isWebsiteSettingsEditView(payload.model)) return payload
  const editLayout = payload.layout
  const panels = Array.isArray(editLayout) ? editLayout : editLayout.layout
  if (!Array.isArray(panels)) return payload

  const normalizeField = (field: unknown) => {
    if (!field || typeof field !== 'object' || !('type' in field)) return field
    const item = field as Record<string, unknown>
    const type = item.type
    const name = typeof item.name === 'string' ? item.name : ''
    const fullWidth = type === 'component' || type === 'dynamiczone' || type === 'blocks'
      || type === 'json' || type === 'richtext' || type === 'text'
      || /content|sections|body|description|message|structured_data/i.test(name)
    return { ...item, size: fullWidth ? 12 : 6 }
  }

  const layout = panels.map((panel) => panel.map((row) => row.map(normalizeField)))
  return { ...payload, layout: Array.isArray(editLayout) ? layout : { ...editLayout, layout } }
}

const moveServiceCategoryBeforeBetterBlocks = (payload: EditViewLayoutPayload) => {
  const isServiceEditView = payload.model === SERVICE_UID || (
    typeof window !== 'undefined' &&
    decodeURIComponent(window.location.pathname).includes(`/content-manager/collection-types/${SERVICE_UID}`)
  )
  if (!isServiceEditView || !payload.layout) return payload

  const editLayout = payload.layout
  const rows = (Array.isArray(editLayout) ? editLayout : editLayout.layout) as unknown[][]
  if (!Array.isArray(rows) || rows.some((row) => !Array.isArray(row))) return payload

  let categoryField: unknown
  rows.flat().forEach((field: unknown) => {
    if (
      !categoryField &&
      field &&
      typeof field === 'object' &&
      'name' in field &&
      field.name === 'service_category_id'
    ) categoryField = field
  })
  if (!categoryField) return payload

  const withoutCategory = rows
    .map((row) => row.filter((field) => field !== categoryField))
    .filter((row) => row.length > 0)

  let inserted = false
  const nextRows: unknown[][] = []
  withoutCategory.forEach((row) => {
    if (!inserted && row.some((field) => (
      field &&
      typeof field === 'object' &&
      'name' in field &&
      field.name === 'contentBetterBlocks'
    ))) {
      nextRows.push([categoryField])
      inserted = true
    }
    nextRows.push(row)
  })

  if (!inserted) return payload
  return {
    ...payload,
    layout: Array.isArray(editLayout) ? nextRows : { ...editLayout, layout: nextRows },
  }
}

const WEBSITE_SETTINGS_CM_PATH = `/content-manager/single-types/${WEBSITE_SETTINGS_UID}`
const WEBSITE_CATEGORY_DEBUG_HEADER = 'x-website-category-debug-id'
const WEBSITE_CATEGORY_DEBUG_FIELDS = ['blog_categories', 'service_categories'] as const

const isWebsiteSettingsRequest = (url: string) => url.includes(WEBSITE_SETTINGS_CM_PATH)

const summarizeWebsiteCategoryPayload = (payload: unknown) => {
  if (payload && typeof payload === 'object' && '__website_category_debug_parse_error__' in payload) {
    return { payloadState: 'unparseable' }
  }

  let root: any = payload
  for (let depth = 0; depth < 4 && root && typeof root === 'object'; depth += 1) {
    if (WEBSITE_CATEGORY_DEBUG_FIELDS.some((field) => Object.prototype.hasOwnProperty.call(root, field))) break
    if (root.attributes && typeof root.attributes === 'object') { root = root.attributes; continue }
    if (root.data && typeof root.data === 'object') { root = root.data; continue }
    break
  }

  return Object.fromEntries(WEBSITE_CATEGORY_DEBUG_FIELDS.map((field) => {
    if (!root || typeof root !== 'object' || !Object.prototype.hasOwnProperty.call(root, field)) {
      return [field, { state: 'omitted' }]
    }
    const categories = root[field]
    if (categories === null) return [field, { state: 'null' }]
    if (!Array.isArray(categories)) return [field, { state: 'not-array', type: typeof categories }]

    return [field, {
      state: 'array',
      count: categories.length,
      items: categories.map((category: any) => ({
        componentId: category?.id ?? null,
        categoryId: category?.category_id ?? null,
        label: category?.label ?? null,
        ...(field === 'blog_categories' ? { routeName: category?.route_name ?? null } : {}),
        hasIcon: Boolean(category?.icon),
        hasTemporaryKey: typeof category?.__temp_key__ === 'string',
      })),
    }]
  }))
}

const parseRequestBody = async (input: RequestInfo | URL, init?: RequestInit): Promise<unknown> => {
  try {
    if (typeof init?.body === 'string') return JSON.parse(init.body)
    if (input instanceof Request) {
      const text = await input.clone().text()
      return text ? JSON.parse(text) : null
    }
    return null
  } catch {
    return { __website_category_debug_parse_error__: true }
  }
}

const hideWebsiteCategoryIdInputs = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const pathname = decodeURIComponent(window.location.pathname)
  if (!pathname.includes('website-setting')) return

  if (!document.getElementById('smilux-hidden-category-id-style')) {
    const style = document.createElement('style')
    style.id = 'smilux-hidden-category-id-style'
    style.textContent = '.smilux-hidden-category-id-field{display:none!important}'
    document.head.append(style)
  }

  const candidates = Array.from(document.querySelectorAll<HTMLElement>(
    '[name*="category_id"], [data-strapi-field*="category_id"], [data-field-name*="category_id"], [data-field*="category_id"]',
  ))
  const labels = Array.from(document.querySelectorAll<HTMLElement>('label,[aria-label]'))
    .filter((element) => /category[ _-]?id/i.test(`${element.textContent || ''} ${element.getAttribute('aria-label') || ''}`))
  candidates.push(...labels)

  candidates.forEach((candidate) => {
    let field = candidate.closest<HTMLElement>(
      '[data-strapi-field*="category_id"], [data-field-name*="category_id"], [data-field*="category_id"]',
    )
    if (!field) {
      let parent = candidate.parentElement
      while (parent && parent !== document.body) {
        const controls = parent.querySelectorAll('input,textarea,select,[role="combobox"]')
        const hasCategoryLabel = /category[ _-]?id/i.test(parent.textContent || '')
        if (controls.length === 1 && hasCategoryLabel) {
          field = parent
          break
        }
        parent = parent.parentElement
      }
    }
    if (field && !field.classList.contains('smilux-hidden-category-id-field')) {
      field.classList.add('smilux-hidden-category-id-field')
      field.setAttribute('aria-hidden', 'true')
    }
  })
}

const startWebsiteCategoryIdInputHider = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) return
  const adminWindow = window as typeof window & { __smiluxWebsiteCategoryIdHider?: boolean }
  if (adminWindow.__smiluxWebsiteCategoryIdHider) return
  adminWindow.__smiluxWebsiteCategoryIdHider = true

  let scheduled = false
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    const run = () => {
      scheduled = false
      hideWebsiteCategoryIdInputs()
    }
    if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(run)
    else window.setTimeout(run, 0)
  }
  const observer = new MutationObserver(schedule)
  observer.observe(document.body, { childList: true, subtree: true })
  window.addEventListener('popstate', schedule)
  schedule()
}

const websiteSettingsLocale = (): 'en' | 'vi' => {
  if (typeof document !== 'undefined' && document.documentElement.lang.toLowerCase().startsWith('vi')) return 'vi'
  try {
    const localeKey = Object.keys(localStorage).find((key) => /locale|language/i.test(key))
    if (localeKey && (localStorage.getItem(localeKey) || '').toLowerCase().startsWith('vi')) return 'vi'
  } catch { /* localStorage may be unavailable */ }
  return 'en'
}

const getWebsiteSettingsFieldLabels = (name: string) => {
  const key = `content-manager.content-types.${WEBSITE_SETTINGS_UID}.${name}`
  const english = englishTranslations as Record<string, string>
  const vietnamese = vietnameseTranslations as Record<string, string>
  return [english[key], vietnamese[key], name.replaceAll('_', ' ')]
    .filter((label): label is string => typeof label === 'string' && label.trim().length > 0)
}

const normalizeWebsiteSettingsFieldLabel = (label: string) => label
  .replace(/\*/g, '')
  .replace(/\s+/g, ' ')
  .trim()
  .toLocaleLowerCase()

const findWebsiteSettingsField = (name: string, root: ParentNode = document.querySelector('form') || document) => {
  const escaped = name.replace(/["\\]/g, '\\$&')
  const exact = root.querySelector<HTMLElement>([
    `[name="${escaped}"]`, `[name$="[${escaped}]"]`, `[name$=".${escaped}"]`,
    `[data-strapi-field="${escaped}"]`, `[data-field-name="${escaped}"]`, `[data-field="${escaped}"]`, `[data-name="${escaped}"]`,
    `#${escaped}`, `[id$="-${escaped}"]`, `[id$=".${escaped}"]`,
  ].join(','))
  if (exact) return exact.closest<HTMLElement>('[data-strapi-field],[data-field-name],[data-name],[role="group"]') || exact

  const labelForField = root.querySelector<HTMLElement>(`label[for="${escaped}"]`)
  if (labelForField) return labelForField

  // Strapi may append a component path to generated IDs. Match a complete
  // field-name suffix only; broad text searches can otherwise select a parent
  // card that contains unrelated fields.
  const generatedField = Array.from(root.querySelectorAll<HTMLElement>('[id]')).find((element) =>
    element.id === name || element.id.endsWith(`-${name}`) || element.id.endsWith(`.${name}`),
  )
  if (generatedField) return generatedField

  const translatedLabels = getWebsiteSettingsFieldLabels(name)
    .map(normalizeWebsiteSettingsFieldLabel)
  const comparisonLabels = new Set(translatedLabels.flatMap((label) => [
    label,
    // Ratio recommendations are appended to upload labels in the CMS. Strip
    // that suffix for DOMs that render the helper text separately.
    label.replace(/\s*\([^)]*\)\s*$/, ''),
  ]))
  const candidates = root.querySelectorAll<HTMLElement>(
    'label,legend,h2,h3,h4,[data-strapi-field],[data-field-name],[data-field],[data-name],[id]',
  )
  return Array.from(candidates).find((element) => {
    const text = normalizeWebsiteSettingsFieldLabel(element.textContent || '')
      .replace(/\s*\(\d+\)\s*$/, '')
      .replace(/[:：]\s*$/, '')
      .trim()
    return comparisonLabels.has(text)
      || [...comparisonLabels].some((label) => label.length > 0 && text.startsWith(`${label} `))
  }) || null
}

const isWebsiteSettingsSurface = (element: HTMLElement) => {
  const style = window.getComputedStyle(element)
  return Number.parseFloat(style.borderRadius) > 0 && (
    (style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent') || style.boxShadow !== 'none'
  )
}

const findWebsiteSettingsCard = (fieldNames: string[], allFieldNames: string[]) => {
  const form = document.querySelector<HTMLFormElement>('form')
  if (!form || fieldNames.length === 0 || allFieldNames.length === 0) return null

  // The status tabs may mount asynchronously, and both Draft and Published
  // layouts can briefly coexist. Only inspect a complete, active form panel;
  // partial anchors can otherwise make several accordions claim the same
  // outer Strapi card during a direct page load.
  const tabPanels = Array.from(form.querySelectorAll<HTMLElement>('[role="tabpanel"]'))
  const activeTabPanels = tabPanels.filter((tabPanel) => {
    const state = tabPanel.getAttribute('data-state')
    return state ? state === 'active' : !tabPanel.hidden && tabPanel.getAttribute('aria-hidden') !== 'true'
  })
  const roots: ParentNode[] = activeTabPanels.length > 0 ? activeTabPanels : [form]
  const targetFields = new Set(fieldNames)

  for (const root of roots) {
    const allAnchors = allFieldNames.map((name) => findWebsiteSettingsField(name, root))
    // Wait for every field to mount before assigning any accordion. Resolving
    // only the current section is not sufficient: missing sibling anchors can
    // make a shared parent look like this section's own card.
    if (allAnchors.some((anchor) => !anchor)) continue

    const anchors = fieldNames.map((name) => findWebsiteSettingsField(name, root))
    if (anchors.some((anchor) => !anchor)) continue
    const validAnchors = anchors as HTMLElement[]
    if (validAnchors.some((anchor) => anchor.closest('form') !== form)) continue

    const otherAnchors = allFieldNames
      .filter((name) => !targetFields.has(name))
      .map((name) => findWebsiteSettingsField(name, root)) as HTMLElement[]
    const chains = validAnchors.map((anchor) => {
      const chain: HTMLElement[] = []
      let node: HTMLElement | null = anchor
      while (node && node !== form && root instanceof HTMLElement && root.contains(node)) {
        if (isWebsiteSettingsSurface(node)) chain.push(node)
        node = node.parentElement
      }
      return chain
    })

    // FormLayout gives each logical section its own surface. Reject shared
    // ancestors and cards that contain fields from another section so the
    // visual section title cannot be attached to the wrong group.
    const candidates = (chains[0] || []).filter((candidate) =>
      validAnchors.every((anchor) => candidate.contains(anchor))
        && otherAnchors.every((anchor) => !candidate.contains(anchor))
        && !candidate.querySelector('aside[aria-labelledby="additional-information"]'),
    )
    if (candidates.length > 0) return candidates[candidates.length - 1]
  }

  return null
}

const markImageRatioRecommendationLabels = () => {
  const ratioRecommendation = /recommended\s+ratio|t[ỉỷ]\s+lệ\s+khuyến\s+nghị/i
  document.querySelectorAll<HTMLElement>('label, legend').forEach((element) => {
    if (ratioRecommendation.test(element.textContent || '')) {
      element.classList.add('drmaris-ratio-recommendation-label')
    }
  })
}

const hideContentManagerPreviewPanel = () => {
  if (typeof window === 'undefined' || !window.location.pathname.includes('/content-manager/')) return
  const form = document.querySelector<HTMLFormElement>('form')
  if (!form) return

  form.querySelectorAll<HTMLElement>('aside[aria-labelledby="additional-information"]').forEach((panel) => {
    const heading = panel.querySelector('h2')?.textContent?.trim().toLocaleLowerCase() || ''
    if (heading.includes('preview') || heading.includes('xem trước')) {
      // A class-only annotation keeps the optional Preview panel hidden without
      // changing the React tree that owns the ActionsPanel and form state.
      panel.classList.add('drmaris-cm-preview-panel')
    }
  })
}

const enhanceWebsiteSettingsCards = () => {
  if (!isWebsiteSettingsEditView()) return

  const locale = websiteSettingsLocale()
  const sections = getWebsiteSettingsSections()
  const allFieldNames = [...new Set(sections.flatMap((section) => section.fields))]
  const assignedPanels = new Set<HTMLElement>()

  sections.forEach((section) => {
    const panel = findWebsiteSettingsCard(section.fields, allFieldNames)
    if (!panel || assignedPanels.has(panel)) return
    assignedPanels.add(panel)

    const title = section.title[locale]
    if (panel.dataset.drmarisSettingsSection !== section.key) {
      panel.dataset.drmarisSettingsSection = section.key
      panel.classList.add('drmaris-settings-section')
    }
    if (panel.dataset.drmarisSettingsTitle !== title) {
      panel.dataset.drmarisSettingsTitle = title
    }
  })
}

const startWebsiteSettingsAdminObserver = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const appWindow = window as typeof window & { __drmarisWebsiteSettingsAdminObserver?: boolean }
  if (appWindow.__drmarisWebsiteSettingsAdminObserver) return
  if (!document.body) { window.setTimeout(startWebsiteSettingsAdminObserver, 50); return }
  appWindow.__drmarisWebsiteSettingsAdminObserver = true

  let scheduled = false
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    window.requestAnimationFrame(() => {
      scheduled = false
      try {
        markImageRatioRecommendationLabels()
        hideContentManagerPreviewPanel()
        enhanceWebsiteSettingsCards()
      } catch (error) {
        console.error('[DrMaris Admin] Website Settings layout enhancement failed', error)
      }
    })
  }

  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
  window.addEventListener('popstate', schedule)
  window.addEventListener('resize', schedule)
  schedule()
  ;[100, 400, 1000, 2000].forEach((delay) => window.setTimeout(schedule, delay))
}

const hideWebtoolsAdminNavigation = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const anchors = document.querySelectorAll<HTMLAnchorElement>('a[href]')
  anchors.forEach((anchor) => {
    let pathname = ''
    try { pathname = new URL(anchor.href, window.location.origin).pathname } catch { return }
    if (!pathname.replace(/\/+$/, '').endsWith('/plugins/webtools')) return

    // Hide only the navigation entry. Keep the plugin route and server-side
    // URL alias functionality available to the CMS.
    const menuEntry = anchor.closest('li,[role="menuitem"]') || anchor
    menuEntry.setAttribute('hidden', '')
    menuEntry.setAttribute('aria-hidden', 'true')
  })
}

const startWebtoolsAdminNavigationHider = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const appWindow = window as typeof window & { __drmarisWebtoolsNavigationHider?: boolean }
  if (appWindow.__drmarisWebtoolsNavigationHider) return
  if (!document.body) { window.setTimeout(startWebtoolsAdminNavigationHider, 50); return }
  appWindow.__drmarisWebtoolsNavigationHider = true

  let scheduled = false
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    window.requestAnimationFrame(() => {
      scheduled = false
      hideWebtoolsAdminNavigation()
    })
  }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true })
  window.addEventListener('popstate', schedule)
  schedule()
}

const readResponsePayload = async (response: Response): Promise<unknown> => {
  const cloned = response.clone()
  const contentType = cloned.headers.get('content-type') || ''

  try {
    if (contentType.includes('application/json')) return await cloned.json()
    return null
  } catch {
    return null
  }
}

type ClipboardWithFallback = Clipboard & {
  __smiluxClipboardFallbackInstalled?: boolean
}

const copyWithExecCommand = (text: string) => {
  const textarea = document.createElement('textarea')
  const activeElement = document.activeElement as HTMLElement | null

  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '-9999px'
  textarea.style.opacity = '0'
  textarea.style.pointerEvents = 'none'

  document.body.appendChild(textarea)
  textarea.focus()
  textarea.select()
  textarea.setSelectionRange(0, textarea.value.length)

  let copied = false
  try {
    copied = document.execCommand('copy')
  } finally {
    textarea.remove()
    activeElement?.focus?.({ preventScroll: true })
  }

  return copied
}

const installClipboardFallback = () => {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return

  const navigatorWithClipboard = navigator as Navigator & {
    clipboard?: ClipboardWithFallback
  }
  const clipboard = navigatorWithClipboard.clipboard

  if (clipboard?.__smiluxClipboardFallbackInstalled) return

  const nativeWriteText = clipboard?.writeText?.bind(clipboard)
  const writeText = async (text: string) => {
    if (typeof text !== 'string') {
      throw new TypeError('Clipboard text must be a string')
    }

    try {
      if (nativeWriteText) {
        await nativeWriteText(text)
        return
      }
    } catch (error) {
      console.warn('[Smilux Admin] Native clipboard unavailable; using document fallback', error)
    }

    if (!copyWithExecCommand(text)) {
      throw new Error('Clipboard fallback failed')
    }
  }

  const fallbackClipboard = (clipboard || {}) as ClipboardWithFallback
  Object.defineProperty(fallbackClipboard, 'writeText', {
    configurable: true,
    value: writeText,
  })
  Object.defineProperty(fallbackClipboard, '__smiluxClipboardFallbackInstalled', {
    configurable: true,
    value: true,
  })

  if (!clipboard) {
    Object.defineProperty(navigatorWithClipboard, 'clipboard', {
      configurable: true,
      value: fallbackClipboard,
    })
  }
}

const formatAdminDateTime = (value: unknown) => {
  if (!value) return '-'

  const date = new Date(String(value))
  if (Number.isNaN(date.getTime())) return '-'

  const parts = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]))

  return `${values.hour}:${values.minute} ${values.day}/${values.month}/${values.year}`
}

const formatAdminPhone = (value: unknown) => {
  const phone = String(value || '').replace(/[^\d+]/g, '')
  if (!phone) return '—'
  // Form submissions are stored as E.164. Keep the stored value canonical and
  // format only the list cell, matching the readable grouping used in Smilux.
  const dialLength = phone.startsWith('+84') ? 3 : phone.startsWith('+1') ? 2 : 3
  const dialCode = phone.slice(0, dialLength)
  const subscriber = phone.slice(dialLength)
  const groups = subscriber.match(/\d{1,3}/g) || []
  return [dialCode, ...groups].join(' ')
}

const getContentTypeUid = (payload: any) => {
  const contentType = payload?.contentType
  return typeof contentType === 'string' ? contentType : contentType?.uid || payload?.uid || payload?.contentTypeUid
}

const isBookingSubmissionList = (payload: any) => {
  if (typeof window !== 'undefined') {
    const pathname = decodeURIComponent(window.location.pathname)
    if (pathname.includes(`/content-manager/collection-types/${BOOKING_SUBMISSION_UID}`)) return true
  }
  const uid = getContentTypeUid(payload)
  if (uid) return uid === BOOKING_SUBMISSION_UID
  const names = (payload?.displayedHeaders || payload?.headers || []).map((header: any) => header?.name)
  return names.includes('submission_type') && names.includes('booking_status')
}

const submissionBadge = (value: unknown, colors: { background: string; text: string }) => {
  const label = String(value || '—')
  return <span style={{ display: 'inline-block', padding: '3px 8px', border: `1px solid ${colors.text}33`, borderRadius: 4, background: colors.background, color: colors.text, fontSize: 14, fontWeight: 600 }}>{label}</span>
}

const formatSubmissionType = (value: unknown) => {
  const colors: Record<string, { background: string; text: string }> = {
    booking: { background: '#EAF4FF', text: '#175CD3' },
    promotion: { background: '#FFF7E6', text: '#B54708' },
    newsletter: { background: '#ECFDF3', text: '#027A48' },
  }
  return submissionBadge(value, colors[String(value)] || { background: '#F2F4F7', text: '#475467' })
}

const formatBookingStatus = (value: unknown) => {
  const colors: Record<string, { background: string; text: string }> = {
    new: { background: '#EAF4FF', text: '#175CD3' },
    contacted: { background: '#FFF7E6', text: '#B54708' },
    scheduled: { background: '#F4F3FF', text: '#6941C6' },
    completed: { background: '#ECFDF3', text: '#027A48' },
    cancelled: { background: '#FEF3F2', text: '#B42318' },
  }
  return submissionBadge(value, colors[String(value)] || { background: '#F2F4F7', text: '#475467' })
}

const configureBookingSubmissionHeaders = (payload: any) => {
  const headers = Array.isArray(payload?.displayedHeaders) ? payload.displayedHeaders : []
  const configuredHeaders = Array.isArray(payload?.layout?.layout) ? payload.layout.layout.flat(2) : []
  const headerByName = new Map(
    [...configuredHeaders, ...headers]
      .filter((header: any) => header && typeof header.name === 'string')
      .map((header: any) => [header.name, header]),
  )
  const fallback = (name: string, label: string) => headerByName.get(name) || {
    name,
    attribute: { type: name === 'createdAt' ? 'datetime' : 'string' },
    mainField: { name, type: name === 'createdAt' ? 'datetime' : 'string' },
    fieldSchema: { name, type: name === 'createdAt' ? 'datetime' : 'string' },
    searchable: false,
    sortable: true,
    label,
  }
  const known = [
    { name: 'full_name', label: 'Full Name' },
    { name: 'submission_type', label: 'Submission Type' },
    { name: 'submission_source', label: 'Submitted From' },
    { name: 'phone_number', label: 'Contact Information' },
    { name: 'country', label: 'Country' },
    { name: 'createdAt', label: 'Created At' },
    { name: 'booking_status', label: 'Status' },
  ]
  const displayedHeaders = known.map(({ name, label }) => {
    const header = fallback(name, label)
    const next = { ...header, label }
    if (name === 'phone_number') next.cellFormatter = (row: any) => <div style={{ whiteSpace: 'pre-line', lineHeight: 1.45 }}>{[formatAdminPhone(row?.phone_number), row?.email ? String(row.email) : ''].filter(Boolean).join('\n')}</div>
    if (name === 'submission_type') next.cellFormatter = (row: any) => formatSubmissionType(row?.submission_type)
    if (name === 'submission_source') next.cellFormatter = (row: any) => {
      const source = String(row?.submission_source || '')
      const labels: Record<string, string> = {
        homepage: 'Homepage', about_us: 'About Us', contact: 'Contact', booking_modal: 'Booking Modal',
        service_detail: 'Service Detail', promotion_popup: 'Promotion Popup', blog_newsletter: 'Blog Newsletter',
      }
      return labels[source] || source.replace(/_/g, ' ') || '—'
    }
    if (name === 'createdAt') next.cellFormatter = (row: any) => <span style={{ whiteSpace: 'nowrap' }}>{formatAdminDateTime(row?.createdAt)}</span>
    if (name === 'booking_status') next.cellFormatter = (row: any) => formatBookingStatus(row?.booking_status)
    return next
  })
  return { ...payload, displayedHeaders }
}

export default {
  // Admin interface languages are independent from content locales. Register
  // both explicitly so English is available in Profile → Experience and
  // custom field labels do not fall back to raw translation keys.
  config: {
    locales: ['en', 'vi'],
    translations: {
      en: englishTranslations,
      vi: vietnameseTranslations,
    },
  },

  register(app: StrapiApp) {
    app.customFields.register({
      name: SERVICE_NAVIGATION_ORDER_FIELD,
      type: 'integer',
      intlLabel: {
        id: 'custom-field.service-navigation-order.label',
        defaultMessage: 'Header Menu Order',
      },
      intlDescription: {
        id: 'custom-field.service-navigation-order.description',
        defaultMessage: 'Choose the position of this service in the header Services menu.',
      },
      components: {
        Input: async () => import('./ServiceNavigationOrderInput'),
      },
    })

    app.customFields.register({
      name: RESULT_CATEGORY_ID_FIELD,
      type: 'string',
      intlLabel: {
        id: 'custom-field.result-category-id.label',
        defaultMessage: 'Category ID',
      },
      intlDescription: {
        id: 'custom-field.result-category-id.description',
        defaultMessage: 'Generated automatically from the category definition.',
      },
      components: {
        Input: async () => import('./ResultCategoryInput'),
      },
    })

    app.customFields.register({
      name: RESULT_CATEGORY_MULTI_SELECT_FIELD,
      type: 'json',
      intlLabel: {
        id: 'custom-field.result-category-multi-select.label',
        defaultMessage: 'Result categories',
      },
      intlDescription: {
        id: 'custom-field.result-category-multi-select.description',
        defaultMessage: 'Optionally select one or more categories for this case.',
      },
      components: {
        Input: async () => import('./ResultCategoryInput'),
      },
    })

    app.customFields.register({
      name: HOMEPAGE_RESULT_CASE_ORDER_FIELD,
      type: 'json',
      intlLabel: {
        id: 'custom-field.homepage-result-case-order.label',
        defaultMessage: 'Homepage patient cases',
      },
      intlDescription: {
        id: 'custom-field.homepage-result-case-order.description',
        defaultMessage: 'Choose up to six cases from Patient Results. Reorder selected cases to control their display order on the homepage.',
      },
      components: {
        Input: async () => import('./HomepageResultCaseOrderInput'),
      },
    })

    app.customFields.register({
      name: WEBSITE_CATEGORY_ID_FIELD,
      type: 'string',
      intlLabel: {
        id: 'custom-field.website-category-id.label',
        defaultMessage: 'Website category',
      },
      intlDescription: {
        id: 'custom-field.website-category-id.description',
        defaultMessage: 'Choose a category managed in Website Settings.',
      },
      components: {
        Input: async () => import('./WebsiteCategoryInput'),
      },
    })

    app.registerHook(LIST_VIEW_COLUMNS_HOOK, (payload: any) => ({
      ...(isBookingSubmissionList(payload) ? configureBookingSubmissionHeaders(payload) : payload),
      ...(isBookingSubmissionList(payload) ? {} : {
        displayedHeaders: (payload.displayedHeaders || []).map((header: any) =>
          header.name === 'updatedAt'
            ? { ...header, cellFormatter: (row: { updatedAt?: string }) => formatAdminDateTime(row.updatedAt) }
            : header,
        ),
      }),
    }))

    app.registerHook(EDIT_VIEW_LAYOUT_HOOK, (payload: EditViewLayoutPayload) => (
      organizeWebsiteSettingsLayout(
        optimizeContentManagerEditLayout(moveServiceCategoryBeforeBetterBlocks(payload)),
      )
    ))
  },

  bootstrap(_app: StrapiApp) {
    if (typeof window === 'undefined') return

    // Keep the native edit-view panel and form DOM intact. The Content Manager
    // owns the ActionsPanel and dirty-state lifecycle; custom admin code only
    // annotates Website Settings layout cards and must not inject/reparent nodes.

    installClipboardFallback()
    startWebsiteCategoryIdInputHider()
    startWebsiteSettingsAdminObserver()
    startWebtoolsAdminNavigationHider()

    const debugWindow = window as typeof window & { __smiluxAdminFetchDebug?: boolean }
    if (debugWindow.__smiluxAdminFetchDebug) return
    debugWindow.__smiluxAdminFetchDebug = true

    // Category diagnostics are intentionally limited to the local Strapi
    // runtime. Do not log CMS payloads in production Admin sessions.
    if (window.location.port !== '22345') return

    const nativeFetch = window.fetch.bind(window)

    window.fetch = async (input, init) => {
      const request = input instanceof Request ? input : undefined
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      const method = (init?.method || request?.method || 'GET').toUpperCase()
      const isCategoryRequest = isWebsiteSettingsRequest(url)
      if (!isCategoryRequest) return nativeFetch(input, init)

      const isMutation = ['POST', 'PUT', 'PATCH'].includes(method)
      const correlationId = `wc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      const endpoint = new URL(url, window.location.origin).pathname
      const requestPayload = isMutation ? await parseRequestBody(input, init) : null
      let fetchInit = init

      if (isMutation) {
        const headers = new Headers(input instanceof Request ? input.headers : undefined)
        new Headers(init?.headers).forEach((value, key) => headers.set(key, value))
        headers.set(WEBSITE_CATEGORY_DEBUG_HEADER, correlationId)
        fetchInit = { ...init, headers }
      }

      console.info('[WebsiteCategoryDebug:Admin]', {
        stage: 'request',
        correlationId,
        method,
        endpoint,
        categories: isMutation ? summarizeWebsiteCategoryPayload(requestPayload) : 'not-applicable',
      })

      let response: Response
      try {
        response = await nativeFetch(input, fetchInit)
      } catch (error) {
        console.error('[WebsiteCategoryDebug:Admin]', {
          stage: 'network-error',
          correlationId,
          method,
          endpoint,
          errorName: error instanceof Error ? error.name : 'UnknownError',
          errorMessage: error instanceof Error ? error.message : String(error),
        })
        throw error
      }

      const responsePayload = await readResponsePayload(response)
      const log = response.ok ? console.info : console.error
      log('[WebsiteCategoryDebug:Admin]', {
        stage: 'response',
        correlationId,
        method,
        endpoint,
        status: response.status,
        statusText: response.statusText,
        hasError: Boolean(responsePayload && typeof responsePayload === 'object' && 'error' in responsePayload),
        categories: summarizeWebsiteCategoryPayload(responsePayload),
      })

      return response
    }

    window.addEventListener('unhandledrejection', (event) => {
      console.error('[Smilux Admin] unhandled promise rejection', {
        reason: event.reason,
        currentUrl: window.location.href,
      })
    })
  },
}
