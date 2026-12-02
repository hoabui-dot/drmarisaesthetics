# Retired: frontend-host `/admin` proxy

This document described a previous shared-origin strategy and is retained
only as a pointer for historical references. Do not deploy its Nginx snippets
or build arguments.

The current production origins are:

```text
https://drmarisaesthetics.com       -> Next.js frontend :2234
https://admin.drmarisaesthetics.com -> Strapi Admin/API :22345
```

Use [`admin-subdomain-strapi.md`](./admin-subdomain-strapi.md) for the active
deployment model and Nginx configuration. Frontend media uses the same-origin
`/api/strapi-media/uploads/...` proxy; do not rewrite Strapi Admin responses
to the frontend host.
