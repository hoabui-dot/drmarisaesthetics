# ============================================
# Multi-Stage Dockerfile for Strapi CMS v5
# ============================================
#
# Optimized for production deployment.
# Uses multi-stage builds for minimal image size.
# ============================================

# ============================================
# Stage 1: Build
# ============================================
FROM node:22-alpine AS build

# Install native dependencies required by Strapi plugins
RUN apk add --no-cache \
    build-base \
    gcc \
    autoconf \
    automake \
    zlib-dev \
    libpng-dev \
    vips-dev

ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}
ARG PUBLIC_URL
ENV PUBLIC_URL=${PUBLIC_URL}
ARG STRAPI_ADMIN_BACKEND_URL
ENV STRAPI_ADMIN_BACKEND_URL=${STRAPI_ADMIN_BACKEND_URL}

WORKDIR /opt/

# Copy package files
COPY package.json package-lock.json ./
# patch-package runs during npm ci, so make the Better Blocks patch available
# before dependencies are installed and the Strapi admin is built.
COPY patches ./patches
RUN for attempt in 1 2 3; do \
      if npm_config_fetch_retries=5 \
        npm_config_fetch_retry_factor=2 \
        npm_config_fetch_retry_mintimeout=20000 \
        npm_config_fetch_retry_maxtimeout=120000 \
        npm_config_fetch_timeout=600000 \
        npm ci --legacy-peer-deps; then \
        exit 0; \
      fi; \
      if [ "$attempt" -eq 3 ]; then \
        echo "npm ci failed after ${attempt} attempts" >&2; \
        exit 1; \
      fi; \
      echo "npm ci network/install attempt ${attempt} failed; retrying..." >&2; \
      sleep "$((attempt * 5))"; \
    done

WORKDIR /opt/app
# Copy source code
COPY . .

# Build the Strapi admin and server
RUN npm run build

# ============================================
# Stage 2: Production Runtime
# ============================================
FROM node:22-alpine

# Install native runtime dependencies
RUN apk add --no-cache \
    build-base \
    gcc \
    autoconf \
    automake \
    zlib-dev \
    libpng-dev \
    vips-dev \
    postgresql17-client \
    su-exec

# Database and full backups invoke pg_dump at runtime.
RUN pg_dump --version

ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}

WORKDIR /opt/app

# Copy necessary files from the build stage
COPY --chown=node:node --from=build /opt/node_modules ./node_modules
COPY --chown=node:node --from=build /opt/app ./
# Keep the local booking-reports plugin's server entrypoints explicit in the
# runtime image. Its admin bundle is compiled into /opt/app/build above; Strapi
# still resolves the plugin package metadata and server API from src/plugins at
# startup. The package dependencies (recharts and lucide-react) are installed
# from package-lock.json in the build stage and copied with node_modules.
COPY --chown=node:node --from=build /opt/app/src/plugins/booking-reports/package.json ./src/plugins/booking-reports/package.json
COPY --chown=node:node --from=build /opt/app/src/plugins/booking-reports/strapi-server.js ./src/plugins/booking-reports/strapi-server.js
COPY --chown=root:root docker-entrypoint.sh /usr/local/bin/strapi-entrypoint
RUN chmod 755 /usr/local/bin/strapi-entrypoint

ENV PATH=/opt/node_modules/.bin:$PATH

ENTRYPOINT ["/usr/local/bin/strapi-entrypoint"]

# Expose port
EXPOSE 22345

# Start Strapi
CMD ["npm", "run", "start"]
