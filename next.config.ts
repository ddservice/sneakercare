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
          { key: "X-Content-Type-Options",  value: "nosniff" },
          { key: "X-Frame-Options",          value: "SAMEORIGIN" },
          { key: "X-XSS-Protection",         value: "1; mode=block" },
          { key: "Referrer-Policy",           value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy",        value: "camera=(), microphone=(), geolocation=()" },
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
