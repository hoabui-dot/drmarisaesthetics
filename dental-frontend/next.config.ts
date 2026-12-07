import type { NextConfig } from "next";
import path from "path";

const strapiPublicUrl = process.env.NEXT_PUBLIC_STRAPI_URL ?? "";

const nextConfig: NextConfig = {
  // Enable standalone output for Docker
  output: "standalone",

  // Keep metadata in the initial HTML <head> for Google verification and
  // inspection crawlers. Next.js streams metadata for ordinary browsers,
  // which can append dynamically generated metadata after </head>. Retain
  // Next's built-in HTML-limited bot list and add Google's verification UAs.
  htmlLimitedBots:
    /Google-Site-Verification|Googlebot|Google-InspectionTool|Mediapartners-Google|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti/i,

  // Webpack configuration to help resolve modules in Docker
  webpack: (config) => {
    config.resolve.modules = [
      path.resolve(__dirname, "node_modules"),
      "node_modules",
    ];
    return config;
  },

  // Security & performance headers
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // ── Content Security Policy ──────────────────────────────────────
          // unsafe-eval is required by Three.js / React Three Fiber for GLSL
          // shader compilation. Restrict all other sources strictly.
          {
            key: "Content-Security-Policy",
            value: [
              `default-src 'self'`,
              // Scripts: self + inline (Next.js) + unsafe-eval (Three.js/WebGL) + Google reCAPTCHA
              `script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/ https://www.googletagmanager.com https://www.google-analytics.com https://connect.facebook.net https://images.dmca.com https://bzrcdn.openai.com`,
              // Styles: self + inline (Tailwind / CSS-in-JS)
              `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`,
              // Fonts
              `font-src 'self' https://fonts.gstatic.com`,
              // Images: self + Strapi uploads + data URIs + blob (Next.js image opt)
              `img-src 'self' data: blob: ${strapiPublicUrl} https://*.trycloudflare.com https://*.unsplash.com https://*.s3.amazonaws.com https://upload.wikimedia.org https://isofhcare-backup.s3-ap-southeast-1.amazonaws.com https://cdn.medpro.vn https://hiuhospital.com https://aih.com.vn https://api.dicebear.com https://cdn-icons-png.flaticon.com https://nhakhoaquoctesg.vn https://lh3.googleusercontent.com https://i.ytimg.com https://www.facebook.com https://images.dmca.com https://bzr.openai.com`,
              // API connections: self + Strapi + Google reCAPTCHA
              `connect-src 'self' ${strapiPublicUrl} https://*.trycloudflare.com https://www.google.com https://www.googletagmanager.com https://www.google-analytics.com https://analytics.google.com https://stats.g.doubleclick.net https://www.facebook.com https://connect.facebook.net https://bzr.openai.com https://bzrcdn.openai.com https://maps.googleapis.com https://maps.gstatic.com`,
              // Media: self + Strapi
              `media-src 'self' ${strapiPublicUrl} https://*.trycloudflare.com`,
              // Workers: self + blob (Next.js)
              `worker-src 'self' blob:`,
              // Frames: Google Maps + Google reCAPTCHA
              `frame-src 'self' https://maps.google.com https://www.google.com https://www.youtube.com https://www.youtube-nocookie.com https://www.googletagmanager.com https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/`,
              // Objects: none
              `object-src 'none'`,
            ]
              .filter(Boolean)
              .join("; "),
          },
          // ── Other security headers ────────────────────────────────────────
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },

  // Image optimization
  images: {
    remotePatterns: [
      // Parse NEXT_PUBLIC_STRAPI_URL from environment
      ...(strapiPublicUrl
        ? (() => {
            try {
              const url = new URL(strapiPublicUrl);
              return [
                {
                  protocol: url.protocol.replace(":", "") as "http" | "https",
                  hostname: url.hostname,
                  ...(url.port ? { port: url.port } : {}),
                },
              ];
            } catch {
              return [];
            }
          })()
        : []),
      // Cloudflare tunnel domain
      {
        protocol: "https",
        hostname: "*.trycloudflare.com",
      },
      // Fallback for local development
      {
        protocol: "http",
        hostname: "localhost",
        port: "1337",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "1234",
      },
      {
        protocol: "http",
        hostname: "strapi",
        port: "1337",
      },
      {
        protocol: "http",
        hostname: "smilux-strapi",
        port: "1337",
      },
      // Unsplash images (for placeholder/demo images)
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      // S3 and other cloud storage
      {
        protocol: "https",
        hostname: "*.s3.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "upload.wikimedia.org",
      },
      {
        protocol: "https",
        hostname: "suckhoedoisong.qltns.mediacdn.vn",
      },
      {
        protocol: "https",
        hostname: "encrypted-tbn0.gstatic.com",
      },
      {
        protocol: "https",
        hostname: "isofhcare-backup.s3-ap-southeast-1.amazonaws.com",
      },
      {
        protocol: "https",
        hostname: "cdn.medpro.vn",
      },
      {
        protocol: "https",
        hostname: "hiuhospital.com",
      },
      {
        protocol: "https",
        hostname: "aih.com.vn",
      },
      // Dicebear avatars
      {
        protocol: "https",
        hostname: "api.dicebear.com",
      },
      // Flaticon images
      {
        protocol: "https",
        hostname: "cdn-icons-png.flaticon.com",
      },
      // Legacy icon from external domain (referenced in nav CMS data)
      {
        protocol: "https",
        hostname: "nhakhoaquoctesg.vn",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
};

export default nextConfig;
