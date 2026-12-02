# Retired: shared-origin Strapi Admin

This deployment plan is archived and must not be used. Its old demo hostname,
IP-based `proxy_redirect`, and response-rewrite workaround do not match the
current production architecture.

Production uses separate HTTPS origins:

```text
https://drmarisaesthetics.com       -> Next.js frontend :2234
https://admin.drmarisaesthetics.com -> Strapi Admin/API :22345
```

Use [`../../deployment/admin-subdomain-strapi.md`](../../deployment/admin-subdomain-strapi.md)
for environment ownership and release instructions, plus
[`nginx-drmaris-admin-subdomain.conf`](./nginx-drmaris-admin-subdomain.conf)
and [`drmaris-strapi-subdomain-proxy.conf`](./drmaris-strapi-subdomain-proxy.conf)
for the current Nginx templates. Do not configure `proxy_redirect` or
`sub_filter` to translate Strapi responses to the frontend hostname.
