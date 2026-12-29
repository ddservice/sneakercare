import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Deploy บน VPS สร้างที่ NEXT_DIST_DIR (.next-new) เพื่อไม่ย้าย .next ที่กำลังเสิร์ฟ
  distDir: process.env.NEXT_DIST_DIR || ".next",

  // รองรับการอัปโหลดโลโก้ ลายเซ็น และตราประทับร้านผ่าน Server Action (จำกัดไฟล์จริงไม่เกิน 2 MB)
  experimental: {
    serverActions: {
      bodySizeLimit: "3mb",
    },
  },

  // ── Compression ──
  compress: true,

  // ── Remove X-Powered-By header (minor security hardening) ──
  poweredByHeader: false,

  // ── Security & Cache Headers ──
  async headers() {
    return [
      {
        // Security headers for all routes
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          { key: "X-Content-Type-Options",    value: "nosniff" },
          { key: "X-Frame-Options",            value: "SAMEORIGIN" },
          { key: "Referrer-Policy",            value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy",         value: "camera=(self), microphone=(), geolocation=()" },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "img-src 'self' data: blob: https:",
              "font-src 'self' data: https://fonts.gstatic.com",
              "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
            ].join("; "),
          },
        ],
      },
      {
        // Long-lived cache for hashed static assets (JS/CSS bundles)
        source: "/_next/static/(.*)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        // Service Worker & manifest must always revalidate on deploy
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.json",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
        ],
      },
      {
        // Medium cache for public images
        source: "/images/(.*)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=3600" },
        ],
      },
    ];
  },
};

export default nextConfig;
