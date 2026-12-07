export type BookingReport = {
  generatedAt: string
  timezone: string
  period: { start: string; end: string; month: string }
  metrics: {
    submissionsThisMonth: number
    totalSubmissions: number
    newsletterSignupsThisMonth: number
    missingContactDetailsThisMonth: number
    needsFollowUpThisMonth: number
    missingCountryThisMonth: number
  }
  charts: {
    submissionsByDay: Array<{ day: number; submissions: number }>
    submissionsByCountryThisMonth: Array<{ name: string; value: number }>
    submissionsByTypeThisMonth: Array<{ name: string; value: number }>
    submissionsBySourceThisMonth: Array<{ name: string; value: number }>
    submissionsByStatusThisMonth: Array<{ name: string; value: number }>
  }
}
