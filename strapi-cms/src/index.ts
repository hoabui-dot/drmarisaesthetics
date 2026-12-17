import { randomUUID } from 'node:crypto'
import { errors } from '@strapi/utils'

const { ValidationError } = errors

function parseAdminPermissionProperties(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return value }
}

function getPermissionFields(value: unknown): string[] {
  const parsed = parseAdminPermissionProperties(value)
  if (Array.isArray(parsed)) return parsed.filter((field): field is string => typeof field === 'string')
  if (!parsed || typeof parsed !== 'object') return []
  const properties = parsed as Record<string, unknown>
  if (Array.isArray(properties.fields)) return properties.fields.filter((field): field is string => typeof field === 'string')
  return []
}

function normalisePermissionProperties(value: unknown): Record<string, unknown> {
  const parsed = parseAdminPermissionProperties(value)
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? parsed as Record<string, unknown>
    : {}
}

async function ensureContentManagerFieldPermissions(strapi: any) {
  const requirements: Record<string, string[]> = {
    'api::website-setting.website-setting': [
      'hospital_locations',
      'hospital_locations.location_key', 'hospital_locations.name', 'hospital_locations.address',
      'hospital_locations.latitude', 'hospital_locations.longitude',
      'hospital_locations.maps_place_url',
      'blog_categories', 'blog_categories.category_id', 'blog_categories.label', 'blog_categories.icon',
      'service_categories', 'service_categories.category_id', 'service_categories.label', 'service_categories.icon',
    ],
    'api::blog.blog': ['blog_category_id'],
    'api::service.service': ['service_category_id'],
  }
  const actions = [
    'plugin::content-manager.explorer.create',
    'plugin::content-manager.explorer.read',
    'plugin::content-manager.explorer.update',
  ]

  for (const [subject, requiredFields] of Object.entries(requirements)) {
    const permissions = await strapi.db.connection('admin_permissions')
      .where({ subject })
      .whereIn('action', actions)
      .select(['id', 'action', 'properties'])
    const removedWebsiteSettingFields = subject === 'api::website-setting.website-setting'
      ? new Set(['hospital_locations.zoom', 'hospital_locations.maps_search_query', 'hospital_locations.maps_embed_url'])
      : new Set<string>()
    const completeFields = [...new Set([
      ...requiredFields,
      ...permissions.flatMap((permission: any) => getPermissionFields(permission.properties))
        .filter((field: string) => !removedWebsiteSettingFields.has(field)),
    ])]

    for (const permission of permissions) {
      const properties = normalisePermissionProperties(permission.properties)
      const nextProperties = { ...properties, fields: completeFields }
      if (JSON.stringify(properties) === JSON.stringify(nextProperties)) continue
      await strapi.db.connection('admin_permissions')
        .where({ id: permission.id })
        .update({ properties: nextProperties })
      strapi.log.info(`[Bootstrap] Repaired Content Manager field permissions for ${subject} (${permission.action}).`)
    }
  }
}

async function ensureServiceEditLayout(strapi: any) {
  const uid = 'api::service.service'
  const contentType = strapi.contentTypes?.[uid]
  const contentTypeService = strapi.plugin('content-manager')?.service('content-types')
  if (!contentType || !contentTypeService) return

  try {
    const configuration = await contentTypeService.findConfiguration(contentType)
    const rows = configuration?.layouts?.edit
    if (!Array.isArray(rows)) return

    const categoryRowIndex = rows.findIndex((row: any[]) =>
      Array.isArray(row) && row.some((field: any) => field?.name === 'service_category_id'),
    )
    const blocksRowIndex = rows.findIndex((row: any[]) =>
      Array.isArray(row) && row.some((field: any) => field?.name === 'contentBetterBlocks'),
    )
    if (categoryRowIndex === -1 || blocksRowIndex === -1 || categoryRowIndex < blocksRowIndex) return

    const categoryField = rows[categoryRowIndex].find((field: any) => field?.name === 'service_category_id')
    if (!categoryField) return

    const nextRows = rows
      .map((row: any[]) => row.filter((field: any) => field !== categoryField))
      .filter((row: any[]) => row.length > 0)
    const nextBlocksRowIndex = nextRows.findIndex((row: any[]) =>
      row.some((field: any) => field?.name === 'contentBetterBlocks'),
    )
    if (nextBlocksRowIndex === -1) return

    nextRows.splice(nextBlocksRowIndex, 0, [categoryField])
    await contentTypeService.updateConfiguration(contentType, {
      ...configuration,
      layouts: { ...configuration.layouts, edit: nextRows },
    })
    strapi.log.info('[Bootstrap] Service Category moved before Content Better Blocks in Service editor.')
  } catch (error: any) {
    strapi.log.warn(`[Bootstrap] Could not update Service editor layout: ${error?.message || 'unknown error'}`)
  }
}

const WEBSITE_SETTING_UID = 'api::website-setting.website-setting'
const CATEGORY_FIELDS = ['blog_categories', 'service_categories'] as const
// Root-level blog category routes use /{category}/{article}. These static
// route families already own their second path segment in the frontend.
const RESERVED_BLOG_CATEGORY_ROUTE_NAMES = new Set(['api', 'news', 'our-team', 'services'])
const WEBSITE_CATEGORY_DEBUG_HEADER = 'x-website-category-debug-id'

type WebsiteCategory = {
  id?: string | number
  category_id?: string | null
  label?: string | null
  route_name?: string | null
  [key: string]: unknown
}
type WebsiteCategoriesData = Partial<Record<(typeof CATEGORY_FIELDS)[number], WebsiteCategory[]>>

function summarizeWebsiteCategories(value: unknown) {
  const data = value && typeof value === 'object' ? value as Record<string, unknown> : undefined

  return Object.fromEntries(CATEGORY_FIELDS.map((field) => {
    if (!data || !Object.prototype.hasOwnProperty.call(data, field)) return [field, { state: 'omitted' }]
    const categories = data[field]
    if (categories === null) return [field, { state: 'null' }]
    if (!Array.isArray(categories)) return [field, { state: 'not-array', type: typeof categories }]

    return [field, {
      state: 'array',
      count: categories.length,
      items: categories.map((item: any) => ({
        componentId: item?.id ?? null,
        categoryId: item?.category_id ?? null,
        label: item?.label ?? null,
        ...(field === 'blog_categories' ? { routeName: item?.route_name ?? null } : {}),
        hasIcon: Boolean(item?.icon),
        hasTemporaryKey: typeof item?.__temp_key__ === 'string',
      })),
    }]
  }))
}

function normalizeBlogCategoryRoute(value: string) {
  return value.trim().toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function ensureWebsiteCategories(data: WebsiteCategoriesData | undefined, existing?: WebsiteCategoriesData) {
  if (!data) return

  for (const field of CATEGORY_FIELDS) {
    const categories = data[field]
    if (!Array.isArray(categories)) continue

    const previousCategories = Array.isArray(existing?.[field]) ? existing[field] : []
    const previousByComponentId = new Map(previousCategories
      .filter((category) => category?.id != null)
      .map((category) => [String(category.id), category]))
    const previousByCategoryId = new Map(previousCategories
      .filter((category) => category?.category_id)
      .map((category) => [String(category.category_id), category]))
    const usedIds = new Set<string>()
    const usedRouteNames = new Set<string>()

    data[field] = categories.flatMap((category) => {
      if (!category || typeof category !== 'object') return []
      const submittedId = typeof category.category_id === 'string' ? category.category_id.trim() : ''
      const previous = (category.id != null ? previousByComponentId.get(String(category.id)) : undefined)
        || (submittedId ? previousByCategoryId.get(submittedId) : undefined)
      const label = typeof category.label === 'string' && category.label.trim()
        ? category.label.trim()
        : typeof previous?.label === 'string' ? previous.label.trim() : ''
      const submittedRoute = typeof category.route_name === 'string' ? category.route_name.trim() : ''
      const previousRoute = typeof previous?.route_name === 'string' ? previous.route_name.trim() : ''
      const hasCategoryData = Boolean(
        label || submittedRoute || previousRoute || submittedId || previous?.category_id || category.icon,
      )

      // Repeatable component editors can submit one blank placeholder row.
      // Drop only truly empty rows; a partially completed category is invalid.
      if (!hasCategoryData) return []
      if (!label) throw new ValidationError(`${field === 'blog_categories' ? 'Blog' : 'Service'} category needs a label.`)

      const id = submittedId || previous?.category_id || randomUUID()
      // IDs are internal stable keys. If a malformed payload repeats an ID,
      // repair only the duplicate item instead of linking two labels together.
      const uniqueId = usedIds.has(id) ? randomUUID() : id
      usedIds.add(uniqueId)

      if (field === 'blog_categories') {
        const routeName = normalizeBlogCategoryRoute(submittedRoute || previousRoute || label)
        if (!routeName) throw new ValidationError(`Blog category "${label}" needs a usable route name or label.`)
        if (RESERVED_BLOG_CATEGORY_ROUTE_NAMES.has(routeName)) {
          throw new ValidationError(`Blog category route name "${routeName}" is reserved by an existing website route.`)
        }
        if (usedRouteNames.has(routeName)) throw new ValidationError(`Blog category route name "${routeName}" must be unique.`)
        usedRouteNames.add(routeName)
        return [{ ...category, label, category_id: uniqueId, route_name: routeName }]
      }

      return [{ ...category, label, category_id: uniqueId }]
    })
  }
}

async function getWebsiteCategories(strapi: any, documentId: string, status: string | undefined) {
  if (!documentId) return undefined
  return strapi.documents(WEBSITE_SETTING_UID).findOne({
    documentId,
    status: status === 'published' ? 'published' : 'draft',
    populate: { blog_categories: true, service_categories: true },
  })
}

async function triggerWebsiteSettingRevalidation(strapi: any, documentId: string, correlationId: string) {
  const frontendUrl = process.env.NEXTJS_URL
  const webhookSecret = process.env.STRAPI_WEBHOOK_SECRET
  if (!frontendUrl || !webhookSecret) {
    strapi.log.warn(`[WebsiteCategoryDebug:${correlationId}] Revalidation skipped: NEXTJS_URL or STRAPI_WEBHOOK_SECRET is missing.`)
    return
  }

  try {
    const response = await fetch(new URL('/api/revalidate', frontendUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-strapi-secret': webhookSecret,
      },
      body: JSON.stringify({
        event: 'entry.publish',
        model: 'website-setting',
        entry: { documentId },
      }),
      signal: AbortSignal.timeout(4000),
    })
    const result: any = await response.json().catch(() => null)

    if (!response.ok || result?.revalidated !== true) {
      strapi.log.warn(`[WebsiteCategoryDebug:${correlationId}] Frontend revalidation was not accepted (status ${response.status}).`)
      return
    }

    if (process.env.NODE_ENV === 'development') {
      strapi.log.info(`[WebsiteCategoryDebug:${correlationId}] Frontend revalidation completed for /news and /services.`)
    }
  } catch (error: any) {
    // Publishing must still succeed when the frontend is temporarily unavailable.
    strapi.log.warn(`[WebsiteCategoryDebug:${correlationId}] Frontend revalidation failed: ${error?.message || 'Unknown error'}`)
  }
}

function registerWebsiteCategoryMiddleware(strapi: any) {
  strapi.documents.use(async (context: any, next: () => Promise<unknown>) => {
    if (context.uid !== WEBSITE_SETTING_UID || !['create', 'update', 'publish'].includes(context.action)) {
      return next()
    }

    const params = context.params || {}
    const data = params.data as WebsiteCategoriesData | undefined
    const isDevelopment = process.env.NODE_ENV === 'development'
    const requestContext = strapi.requestContext?.get?.()
    const correlationId = requestContext?.get?.(WEBSITE_CATEGORY_DEBUG_HEADER) || randomUUID()
    const logDebug = (stage: string, details: Record<string, unknown>) => {
      if (!isDevelopment) return
      strapi.log.info(`[WebsiteCategoryDebug:${correlationId}] ${stage} ${JSON.stringify(details)}`)
    }

    logDebug('received', {
      action: context.action,
      documentId: params.documentId || null,
      status: params.status || null,
      categories: summarizeWebsiteCategories(data),
    })

    let existing: any
    try {
      existing = context.action === 'update'
        ? await getWebsiteCategories(strapi, params.documentId, params.status)
        : undefined
      if (context.action === 'update') {
        logDebug('existing-draft', { categories: summarizeWebsiteCategories(existing) })
      }
    } catch (error: any) {
      logDebug('existing-read-failed', { name: error?.name || 'Error', message: error?.message || 'Unknown error' })
      throw error
    }

    const oldCategoryIds = Object.fromEntries(CATEGORY_FIELDS.map((field) => [
      field,
      (Array.isArray(existing?.[field]) ? existing[field] : [])
        .map((category) => category.category_id)
        .filter((id): id is string => typeof id === 'string' && Boolean(id)),
    ])) as Record<(typeof CATEGORY_FIELDS)[number], string[]>

    // Normalize before Strapi converts component input into database pivot
    // records. Do not repeat this work in content-type lifecycle hooks: Strapi
    // 5 invokes those hooks after component conversion, where the array only
    // contains { id, __pivot } records and filtering it would orphan components.
    try {
      if (context.action === 'create' || context.action === 'update') {
        ensureWebsiteCategories(data, existing || undefined)
        logDebug('normalized', { categories: summarizeWebsiteCategories(data) })
      }

      const result: any = await next()
      logDebug('document-service-result', {
        documentId: result?.documentId || params.documentId || null,
        categories: summarizeWebsiteCategories(result),
      })

      const documentId = result?.documentId || params.documentId
      if (isDevelopment && documentId) {
        try {
          const draft = await getWebsiteCategories(strapi, documentId, 'draft')
          const published = context.action === 'publish'
            ? await getWebsiteCategories(strapi, documentId, 'published')
            : undefined
          logDebug('persisted-readback', {
            documentId,
            draft: summarizeWebsiteCategories(draft),
            ...(context.action === 'publish' ? { published: summarizeWebsiteCategories(published) } : {}),
          })
        } catch (error: any) {
          // Diagnostics must not change the result of a save or publish action.
          logDebug('persisted-readback-failed', {
            documentId,
            name: error?.name || 'Error',
            message: error?.message || 'Unknown error',
          })
        }
      }

      if ((context.action === 'create' || context.action === 'update') && existing && data) {
        for (const [field, assignmentField, uid] of [
          ['blog_categories', 'blog_category_id', 'api::blog.blog'],
          ['service_categories', 'service_category_id', 'api::service.service'],
        ] as const) {
          if (!Array.isArray(data[field])) continue
          const retained = new Set(data[field].map((category) => category.category_id).filter(Boolean))
          const removed = oldCategoryIds[field].filter((id) => !retained.has(id))
          if (removed.length) {
            await strapi.db.query(uid).updateMany({
              where: { [assignmentField]: { $in: removed } },
              data: { [assignmentField]: null },
            })
          }
        }
      }

      if (context.action === 'publish' && documentId) {
        await triggerWebsiteSettingRevalidation(strapi, documentId, correlationId)
      }

      return result
    } catch (error: any) {
      logDebug('failed', {
        action: context.action,
        documentId: params.documentId || null,
        name: error?.name || 'Error',
        message: error?.message || 'Unknown error',
      })
      throw error
    }
  })
}

export default {
  /**
   * Register only framework/plugin compatibility routes.
   * CMS content is never created or seeded here.
   */
  register({ strapi }) {
    registerWebsiteCategoryMiddleware(strapi)

    strapi.customFields.register({
      name: "service-navigation-order",
      type: "integer",
      inputSize: { default: 6, isResizable: true },
    });
    strapi.customFields.register({
      name: "result-category-id",
      type: "string",
    });
    strapi.customFields.register({
      name: "result-category-select",
      type: "string",
    });
    strapi.customFields.register({
      name: "result-category-multi-select",
      type: "json",
    });
    strapi.customFields.register({
      name: "homepage-result-case-order",
      type: "json",
    });
    strapi.customFields.register({
      name: "website-category-id",
      type: "string",
    });

    // These SEO records are intentionally hidden from the Content Manager
    // navigation because they are edited through the SEO Manager plugin.
    // Strapi's default Content Manager permission registry only exposes
    // visible content types, which otherwise causes authenticated SEO
    // Manager requests to fail with 403 (including for Super Admin).
    // Extend the official Admin role permission reset hook so the hidden
    // types remain manageable through standard Content Manager endpoints and
    // can also be granted explicitly to other Admin roles.
    const roleService = strapi.service("admin::role");
    const seoContentTypes = [
      "api::seo-manager-settings.seo-manager-settings",
      "api::robots-settings.robots-settings",
      "api::redirect.redirect",
      "api::canonical-rule.canonical-rule",
      "api::site-verification.site-verification",
      "api::tracking-integration.tracking-integration",
    ];
    const permissionHook = roleService?.hooks?.willResetSuperAdminPermissions;

    if (permissionHook && !permissionHook.__seoManagerHiddenTypesRegistered) {
      permissionHook.register(async (permissions) => {
        const permissionService = strapi.service("admin::permission");
        const contentTypeService = strapi.service("admin::content-type");
        const contentTypeActions = permissionService.actionProvider
          .values()
          .filter((action) => action.section === "contentTypes");

        for (const action of contentTypeActions) {
          action.subjects = Array.from(
            new Set([...action.subjects, ...seoContentTypes]),
          );
        }

        const hiddenTypeActions = contentTypeActions.flatMap((action) =>
          seoContentTypes.map((subject) => ({ ...action, subjects: [subject] })),
        );
        const hiddenTypePermissions = contentTypeService.getPermissionsWithNestedFields(
          hiddenTypeActions,
        );

        return [...permissions, ...hiddenTypePermissions];
      });
      permissionHook.__seoManagerHiddenTypesRegistered = true;
    }
  },

  /**
   * Infrastructure-only bootstrap.
   *
   * Restart, rebuild, deploy and application boot must never mutate,
   * publish, replace or delete editor-owned Strapi content. Initial content
   * belongs in an explicit, reviewed migration or the Content Manager.
   */
  async bootstrap({ strapi }) {
    console.log("--- Bootstrap: infrastructure-only mode ---");
    try {
      await ensureContentManagerFieldPermissions(strapi)
      await ensureServiceEditLayout(strapi)

      // Permissions are infrastructure configuration. They are only created
      // when absent and never change any content value or publication state.
      const publicRole = await strapi
        .query("plugin::users-permissions.role")
        .findOne({ where: { type: "public" } });

      if (publicRole) {
        const publicReadActions = [
          "api::redirect.redirect.find",
          "api::homepage.homepage.find",
          "api::about-page.about-page.find",
          "api::our-team.our-team.find",
          "api::deep-plane-facelift-specialist.deep-plane-facelift-specialist.find",
          "api::result.result.find",
          "api::seo-manager-settings.seo-manager-settings.find",
          "api::robots-settings.robots-settings.find",
          "api::canonical-rule.canonical-rule.find",
          "api::blog.blog.find",
          "api::service.service.find",
          "api::website-setting.website-setting.find",
          "api::treatments-page.treatments-page.find",
          "api::contact-page.contact-page.find",
        ];

        for (const action of publicReadActions) {
          const permission = await strapi
            .query("plugin::users-permissions.permission")
            .findOne({ where: { role: publicRole.id, action } });

          if (!permission) {
            await strapi.query("plugin::users-permissions.permission").create({
              data: { role: publicRole.id, action },
            });
            console.log(`[BOOTSTRAP] Added missing public read permission: ${action}`);
          }
        }
      }

      console.log("[BOOTSTRAP] No CMS content seed executed; existing data preserved.");
    } catch (error: any) {
      console.error("[BOOTSTRAP] Infrastructure setup error:", error.message);
      if (error.details) {
        console.error("[BOOTSTRAP] Details:", JSON.stringify(error.details, null, 2));
      }
    }
    console.log("--- Bootstrap end ---");
  },
};
