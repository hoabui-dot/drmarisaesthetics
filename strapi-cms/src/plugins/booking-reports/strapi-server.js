'use strict';

const READ_PERMISSION = 'plugin::booking-reports.read';
const TYPE_UID = 'api::booking-submission.booking-submission';
const PAGE_SIZE = 500;
const CACHE_TTL = 60_000;
let strapiInstance;
let cache = null;
let cacheAt = 0;

function normalizeEmail(value) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email || null;
}

function normalizePhone(value, country) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7) return null;
  const hasInternationalPrefix = trimmed.startsWith('+') || trimmed.startsWith('00');
  const countryKey = hasInternationalPrefix ? '' : String(country || '').trim().toLowerCase();
  return `${countryKey}:${digits}`;
}

function currentMonthKey(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}`;
}

function dayKeyFor(value) {
  if (!value) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const values = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  return `${values.year}-${values.month}-${values.day}`;
}

async function loadAll(strapi) {
  if (cache && Date.now() - cacheAt < CACHE_TTL) return cache;
  const all = [];
  let page = 1;
  let result = [];
  do {
    result = await strapi.documents(TYPE_UID).findMany({
      fields: ['createdAt', 'phone_number', 'email', 'country', 'submission_type', 'submission_source', 'booking_status'],
      sort: ['createdAt:desc'],
      pagination: { page, pageSize: PAGE_SIZE },
    });
    all.push(...result);
    if (all.length >= 100_000 && result.length === PAGE_SIZE) {
      throw new Error('Submission report reached the supported aggregation limit.');
    }
    page += 1;
  } while (result.length === PAGE_SIZE);
  cache = all;
  cacheAt = Date.now();
  return all;
}

function countBy(records, field, labelMap) {
  const counts = new Map();
  for (const row of records) {
    const value = row[field] || 'unknown';
    const label = labelMap?.[value] || String(value).replace(/_/g, ' ');
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
}

function monthRange(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const start = new Date(`${monthKey}-01T00:00:00+07:00`);
  const nextMonth = new Date(Date.UTC(year, month, 1));
  return { start, end: new Date(nextMonth.getTime() - 7 * 60 * 60 * 1000) };
}

function buildSummary(all, monthKey) {
  const { start, end } = monthRange(monthKey);
  const leads = all.filter((row) => row.submission_type === 'booking' || row.submission_type === 'promotion');
  const monthRows = leads.filter((row) => {
    const created = new Date(row.createdAt);
    return created >= start && created < end;
  });
  const newsletters = all.filter((row) => row.submission_type === 'newsletter' && new Date(row.createdAt) >= start && new Date(row.createdAt) < end);
  const [currentYear, currentMonth] = monthKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(currentYear, currentMonth, 0)).getUTCDate();
  const dailyCounts = new Map();
  for (const row of monthRows) {
    const key = dayKeyFor(row.createdAt);
    if (key) dailyCounts.set(key, (dailyCounts.get(key) || 0) + 1);
  }
  const dailyTrend = Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const key = `${monthKey}-${String(day).padStart(2, '0')}`;
    return { day, submissions: dailyCounts.get(key) || 0 };
  });
  const countries = countBy(monthRows, 'country');
  const countryChart = countries.slice(0, 8);
  if (countries.length > 8) countryChart.push({ name: 'Other countries', value: countries.slice(8).reduce((sum, item) => sum + item.value, 0) });
  return {
    generatedAt: new Date().toISOString(),
    timezone: 'Asia/Ho_Chi_Minh',
    period: { start: start.toISOString(), end: end.toISOString(), month: monthKey },
    metrics: {
      submissionsThisMonth: monthRows.length,
      totalSubmissions: leads.length,
      newsletterSignupsThisMonth: newsletters.length,
      missingContactDetailsThisMonth: monthRows.filter((row) => !normalizePhone(row.phone_number, row.country) && !normalizeEmail(row.email)).length,
      needsFollowUpThisMonth: monthRows.filter((row) => row.booking_status === 'new').length,
      missingCountryThisMonth: monthRows.filter((row) => !row.country?.trim()).length,
    },
    charts: {
      submissionsByDay: dailyTrend,
      submissionsByCountryThisMonth: countryChart,
      submissionsByTypeThisMonth: countBy(monthRows, 'submission_type'),
      submissionsBySourceThisMonth: countBy(monthRows, 'submission_source'),
      submissionsByStatusThisMonth: countBy(monthRows, 'booking_status'),
    },
  };
}

module.exports = {
  register({ strapi }) {
    strapi.admin.services.permission.actionProvider.register({
      section: 'plugins', displayName: 'View submission reports', uid: 'read',
      subCategory: 'booking-reports', pluginName: 'booking-reports',
    });
  },
  controllers: {
    reports: {
      async summary(ctx) {
        const requestedMonth = ctx.query.month || currentMonthKey();
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) || requestedMonth > currentMonthKey()) {
          return ctx.badRequest('Month must be a valid YYYY-MM value no later than the current month.');
        }
        try {
          ctx.body = { data: buildSummary(await loadAll(strapiInstance), requestedMonth) };
        } catch (error) {
          strapiInstance.log.error('[booking-reports] Failed to aggregate submissions', error);
          ctx.throw(500, 'Submission report data could not be loaded.');
        }
      },
    },
  },
  routes: {
    admin: {
      type: 'admin',
      routes: [{
        method: 'GET', path: '/reports/summary', handler: 'reports.summary',
        config: { policies: [{ name: 'admin::hasPermissions', config: { actions: [READ_PERMISSION] } }] },
      }],
    },
  },
  bootstrap({ strapi }) { strapiInstance = strapi; },
};
