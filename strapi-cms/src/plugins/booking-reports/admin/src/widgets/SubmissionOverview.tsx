import React, { useEffect, useState } from 'react'
import { Box, Button, Flex, Typography } from '@strapi/design-system'
import { useFetchClient } from '@strapi/admin/strapi-admin'
import { useIntl } from 'react-intl'
import { Link } from 'react-router-dom'
import { ArrowRight, ClipboardList, Globe2, Inbox, Mail } from 'lucide-react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { BookingReport } from '../types'
import { PLUGIN_ID } from '../pluginId'
import './submission-overview.css'

export const SubmissionOverview = () => {
  const { get } = useFetchClient()
  const { formatMessage } = useIntl()
  const [report, setReport] = useState<BookingReport | null>(null)

  useEffect(() => {
    let active = true
    get('/booking-reports/reports/summary')
      .then((response: { data?: { data?: BookingReport } }) => {
        if (active) setReport(response.data?.data || null)
      })
      .catch(() => { if (active) setReport(null) })
    return () => { active = false }
  }, [get])

  const msg = (id: string, fallback: string) => formatMessage({ id: `${PLUGIN_ID}.${id}`, defaultMessage: fallback })
  const number = (value?: number) => new Intl.NumberFormat().format(value || 0)

  return (
    <Box padding={5} background="neutral0" hasRadius shadow="tableShadow" className="submission-overview">
      <header className="submission-overview__header">
        <Typography variant="delta" tag="h2">{msg('widget.title', 'Submission overview')}</Typography>
        <Typography variant="pi" textColor="neutral600">{report?.period.month || '—'} · Asia/Ho_Chi_Minh</Typography>
      </header>
      <div className="submission-overview__layout">
        <section className="submission-overview__left" aria-label={msg('widget.metrics', 'Submission metrics')}>
          <Metric icon={<Inbox />} label={msg('widget.metric.monthSubmissions', 'Submissions this month')} value={number(report?.metrics.submissionsThisMonth)} tone="blue" />
          <Metric icon={<ClipboardList />} label={msg('widget.metric.allSubmissions', 'Total submissions')} value={number(report?.metrics.totalSubmissions)} tone="violet" />
          <Metric icon={<Mail />} label={msg('widget.metric.newsletters', 'Newsletter signups this month')} value={number(report?.metrics.newsletterSignupsThisMonth)} tone="green" />
          <Button as={Link} to={`/plugins/${PLUGIN_ID}`} variant="secondary" size="M" className="submission-overview__button">
            <span><ArrowRight size={16} aria-hidden="true" />{msg('viewReport', 'View full report')}</span>
          </Button>
        </section>
        <section className="submission-overview__right" aria-labelledby="submission-overview-country-title">
          <Flex alignItems="center" gap={2} className="submission-overview__chart-title"><Globe2 size={18} aria-hidden="true" /><Typography variant="sigma" tag="h3" id="submission-overview-country-title">{msg('chart.countries', 'Submissions by country this month')}</Typography></Flex>
          <div className="submission-overview__chart">
        <ResponsiveContainer>
          <BarChart data={report?.charts.submissionsByCountryThisMonth || []} layout="vertical" margin={{ left: 8, right: 20 }}>
            <XAxis type="number" allowDecimals={false} />
            <YAxis type="category" dataKey="name" width={130} />
            <Tooltip />
            <Bar dataKey="value" fill="#4945ff" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
        </section>
      </div>
    </Box>
  )
}

function Metric({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) {
  return <Box padding={4} background="neutral0" hasRadius className={`submission-overview__metric submission-overview__metric--${tone}`}>
    <span className="submission-overview__metric-icon" aria-hidden="true">{icon}</span>
    <Typography variant="pi" textColor="neutral600">{label}</Typography>
    <Typography variant="alpha" tag="p">{value}</Typography>
  </Box>
}
