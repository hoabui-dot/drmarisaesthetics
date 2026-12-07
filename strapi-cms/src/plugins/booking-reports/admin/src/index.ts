import { ChartNoAxesCombined } from 'lucide-react'
import { PLUGIN_ID } from './pluginId'

const prefixTranslations = (translations: Record<string, string>) =>
  Object.entries(translations).reduce<Record<string, string>>((result, [key, value]) => {
    result[`${PLUGIN_ID}.${key}`] = value
    return result
  }, {})

export default {
  register(app: any) {
    app.addMenuLink({
      to: `plugins/${PLUGIN_ID}`,
      icon: ChartNoAxesCombined,
      intlLabel: { id: `${PLUGIN_ID}.menu`, defaultMessage: 'Submission Reports' },
      Component: () => import('./pages/ReportsPage'),
      permissions: [{ action: 'plugin::booking-reports.read', subject: null }],
    })
    if (app.widgets?.register) {
      app.widgets.register({
        id: 'submission-overview',
        pluginId: PLUGIN_ID,
        icon: ChartNoAxesCombined,
        title: { id: `${PLUGIN_ID}.widget.title`, defaultMessage: 'Submission overview' },
        component: () => import('./widgets/SubmissionOverview').then((module) => module.SubmissionOverview),
        permissions: [{ action: 'plugin::booking-reports.read', subject: null }],
      })
    }
    app.registerPlugin({ id: PLUGIN_ID, name: 'Submission Reports' })
  },
  async registerTrads({ locales }: { locales: string[] }) {
    return Promise.all(locales.map(async (locale) => {
      try {
        const translations = await import(`./translations/${locale}.json`)
        return { data: prefixTranslations(translations.default), locale }
      } catch {
        const fallback = await import('./translations/en.json')
        return { data: prefixTranslations(fallback.default), locale }
      }
    }))
  },
}
