import React, { useEffect, useState } from 'react'
import { Box, Button, Flex, Main, Typography } from '@strapi/design-system'
import { useFetchClient } from '@strapi/admin/strapi-admin'
import { useIntl } from 'react-intl'
import { Link } from 'react-router-dom'
import { ArrowRight, BarChart3, CalendarDays, ClipboardList, Inbox, Mail, PieChart as PieChartIcon } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart as RechartsPieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { BookingReport } from '../types'
import { PLUGIN_ID } from '../pluginId'
import './reports.css'

type Tab = 'statistics' | 'list'
const NATIVE_LIST = '/content-manager/collection-types/api::booking-submission.booking-submission?sort=createdAt:DESC'
const COLORS = ['#4945ff', '#328048', '#d9822b', '#cf3a4b', '#5b8def', '#8f6bd1', '#36a3a2', '#9b9ba8']
const currentMonth = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7)

export default function ReportsPage() {
  const { get } = useFetchClient()
  const { formatMessage, locale } = useIntl()
  const [report, setReport] = useState<BookingReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [tab, setTab] = useState<Tab>('statistics')
  const [month, setMonth] = useState(currentMonth)
  const [typeChartView, setTypeChartView] = useState<'pie' | 'bar'>('pie')

  const msg = (id: string, fallback: string, values?: Record<string, string | number>) => formatMessage({ id: `${PLUGIN_ID}.${id}`, defaultMessage: fallback }, values)
  const number = (value: number) => new Intl.NumberFormat().format(value)

  useEffect(() => {
    let active = true
    setLoading(true)
    get(`/booking-reports/reports/summary?month=${encodeURIComponent(month)}`)
      .then((response: { data?: { data?: BookingReport } }) => {
        if (!active) return
        setReport(response.data?.data || null)
        setError(false)
      })
      .catch(() => { if (active) setError(true) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [get, month])

  const monthLabel = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(`${month}-01T12:00:00+07:00`))
  const metricCards = report ? [
    ['metric.monthSubmissions', 'Submissions for {month}', report.metrics.submissionsThisMonth, Inbox, 'blue'],
    ['metric.newsletters', 'Newsletter signups in selected month', report.metrics.newsletterSignupsThisMonth, Mail, 'green'],
  ] as const : []

  return (
    <Main className="booking-reports-page">
      <Flex justifyContent="space-between" alignItems="flex-start" gap={4} className="booking-reports-heading">
        <div>
          <Typography variant="alpha" tag="h1">{msg('page.title', 'Submission reports')}</Typography>
          <Typography variant="epsilon" textColor="neutral600">{msg('page.description', 'Private aggregate reporting from booking and promotion form submissions.')}</Typography>
        </div>
        <Button as={Link} to={NATIVE_LIST} variant="secondary" startIcon={<ClipboardList aria-hidden="true" />}>{msg('openList', 'Open current Content Manager list')}</Button>
      </Flex>

      <div className="booking-reports-tabs" role="tablist" aria-label={msg('page.title', 'Submission reports')}>
        <button role="tab" aria-selected={tab === 'statistics'} onClick={() => setTab('statistics')}>{msg('tab.statistics', 'Statistics')}</button>
        <button role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>{msg('tab.list', 'Submission list')}</button>
      </div>

      {tab === 'list' ? (
        <Box padding={6} background="neutral0" hasRadius shadow="tableShadow" className="booking-reports-list-cta">
          <ClipboardList size={36} aria-hidden="true" />
          <Typography variant="delta" tag="h2">{msg('tab.list', 'Submission list')}</Typography>
          <Typography variant="omega" textColor="neutral600">{msg('list.description', 'Open the existing Content Manager table to review individual submissions.')}</Typography>
          <Button as={Link} to={NATIVE_LIST} size="M" variant="secondary" startIcon={<ArrowRight aria-hidden="true" />} className="booking-reports-list-button">{msg('openList', 'Open current Content Manager list')}</Button>
        </Box>
      ) : loading ? (
        <Box padding={6} background="neutral0" hasRadius><Typography>{msg('loading', 'Loading submission report…')}</Typography></Box>
      ) : error || !report ? (
        <Box padding={6} background="neutral0" hasRadius><Typography textColor="danger600">{msg('error', 'Could not load submission reports.')}</Typography></Box>
      ) : (
        <>
          <div className="booking-reports-filter">
            <label htmlFor="booking-reports-month">{msg('filter.month', 'Report month')}</label>
            <div className="booking-reports-month-input"><CalendarDays size={18} aria-hidden="true" /><input id="booking-reports-month" type="month" value={month} max={currentMonth} onChange={(event) => setMonth(event.currentTarget.value)} /></div>
            <Typography variant="pi" textColor="neutral600">{msg('period.timezone', 'Month boundaries use Ho Chi Minh City time.')}</Typography>
          </div>
          <div className="booking-reports-metrics">
            {metricCards.map(([key, fallback, value, Icon, tone]) => <Box key={key} padding={5} background="neutral0" hasRadius shadow="tableShadow" className={`booking-reports-metric booking-reports-metric--${tone}`}>
              <span className="booking-reports-metric-icon" aria-hidden="true"><Icon size={22} /></span>
              <Typography variant="pi" textColor="neutral700" className="booking-reports-metric-label">{msg(key, fallback, { month: monthLabel })}</Typography>
              <Typography variant="alpha" tag="p">{number(value)}</Typography>
            </Box>)}
          </div>
          <div className="booking-reports-charts">
            <ChartCard title={msg('chart.trend', 'Submissions by day in selected month')}>
              <ResponsiveContainer><LineChart data={report.charts.submissionsByDay} margin={{ top: 8, right: 20, bottom: 8, left: 0 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="day" tickFormatter={(day) => `${day}`} interval="preserveStartEnd" /><YAxis allowDecimals={false} /><Tooltip labelFormatter={(day) => `${msg('chart.day', 'Day')} ${day}`} /><Line type="monotone" dataKey="submissions" stroke={COLORS[0]} strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
            </ChartCard>
            <ChartCard title={msg('chart.countries', 'Submissions by country this month')}>
              <ResponsiveContainer><BarChart data={report.charts.submissionsByCountryThisMonth} layout="vertical" margin={{ left: 4, right: 24 }}><CartesianGrid strokeDasharray="3 3" horizontal={false} /><XAxis type="number" allowDecimals={false} /><YAxis type="category" dataKey="name" width={125} /><Tooltip /><Bar dataKey="value" fill={COLORS[0]} radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer>
            </ChartCard>
            <ChartCard title={msg('chart.types', 'Submissions by type in selected month')} action={<div className="booking-reports-chart-toggle" role="group" aria-label={msg('chart.view', 'Chart display')}>
              <button type="button" aria-pressed={typeChartView === 'pie'} className={typeChartView === 'pie' ? 'is-active' : ''} onClick={() => setTypeChartView('pie')} aria-label={msg('chart.pie', 'Pie chart')}><PieChartIcon size={17} aria-hidden="true" /></button>
              <button type="button" aria-pressed={typeChartView === 'bar'} className={typeChartView === 'bar' ? 'is-active' : ''} onClick={() => setTypeChartView('bar')} aria-label={msg('chart.bar', 'Bar chart')}><BarChart3 size={17} aria-hidden="true" /></button>
            </div>}>
              <ResponsiveContainer>{typeChartView === 'pie' ? <RechartsPieChart><Pie data={report.charts.submissionsByTypeThisMonth} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>{report.charts.submissionsByTypeThisMonth.map((row, index) => <Cell key={row.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip /></RechartsPieChart> : <BarChart data={report.charts.submissionsByTypeThisMonth} margin={{ top: 12, right: 12, bottom: 12, left: 0 }}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="value" fill={COLORS[0]} radius={[4, 4, 0, 0]} /></BarChart>}</ResponsiveContainer>
            </ChartCard>
          </div>
          <Typography variant="pi" textColor="neutral600" className="booking-reports-generated">{msg('generated', 'Updated {date}', { date: new Date(report.generatedAt).toLocaleString() })}</Typography>
        </>
      )}
    </Main>
  )
}

function ChartCard({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return <Box padding={5} background="neutral0" hasRadius shadow="tableShadow" className="booking-reports-chart"><div className="booking-reports-chart__header"><Typography variant="delta" tag="h2">{title}</Typography>{action}</div><div className="booking-reports-chart__body">{children}</div></Box>
}
