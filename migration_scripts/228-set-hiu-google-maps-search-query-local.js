#!/usr/bin/env node

// Retired: Website Settings no longer stores maps_search_query. The current
// structural cleanup is migration-production/035-remove-website-hospital-map-search-query.sql.
console.error('This one-off local seed is retired because maps_search_query was removed. Do not rerun it.')
process.exitCode = 1
