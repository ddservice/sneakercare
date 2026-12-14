import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Thai, Prompt } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

// ⚠️ Prompt ไม่ใช่ variable font — ต้องระบุ weight ที่ใช้ให้ครบทุกตัว
// ถ้าขาดตัวไหน เบราว์เซอร์จะ "ปลอม" น้ำหนักนั้นเอง (synthetic bold) ซึ่งภาษาไทยจะดูเละ
// 300/400/500/600/700 = ครบทุกน้ำหนักที่ระบบใช้จริง (font-light ถึง font-bold)
const prompt = Prompt({
  variable: "--font-prompt",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

// ── ฟอนต์สำหรับ "เอกสารที่พิมพ์ออกกระดาษ" เท่านั้น (สลิปเงินเดือน · ใบกำกับภาษี ·
//    หนังสือรับรองหัก ณ ที่จ่าย · ใบวางบิล · ตารางงาน · รายงาน) ─────────────────
// เจ้าของสั่งไว้ 2026-09-08: หน้าเว็บใช้ Prompt แต่ **เอกสารที่พิมพ์ต้องเป็น IBM Plex Sans Thai
// เหมือนเดิม** เพราะเอกสารที่ออกไปหาคนอื่น (พนักงาน/ลูกค้า/สรรพากร) มีรูปแบบที่ใช้มาตลอด
// จะได้ไม่ดูเหมือนเอกสารคนละชุดกับที่เคยส่งไปก่อนหน้า
//
// ⚠️ ถ้าจะเปลี่ยนฟอนต์หน้าเว็บอีกในอนาคต **ห้ามลบตัวนี้ทิ้งไปด้วย**
// ใช้กับ `.printable-area` ทั้งตัวอย่างบนจอและตอนพิมพ์ (สลิป / ใบกำกับ / 50 ทวิ / ใบวางบิล)
const ibmPlexSansThai = IBM_Plex_Sans_Thai({
  variable: "--font-ibm-plex",
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "DD Care Studio — ระบบบริหารงานดูแลรองเท้า กระเป๋า หมวก และแบรนด์เนม",
  description: "ระบบจัดการงานบริการ สปา ซ่อมแซม ยอดขาย บัญชี และคลังสินค้าสำหรับ DD Care Studio",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "DD Care Studio",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F7F6F2" },
    { media: "(prefers-color-scheme: dark)", color: "#111312" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      suppressHydrationWarning
      className={`${prompt.variable} ${ibmPlexSansThai.variable} h-full max-w-full overflow-x-clip antialiased`}
    >
      <body className="min-h-full max-w-full overflow-x-clip flex flex-col font-sans bg-[#F7F6F2] text-[#1C1917] antialiased selection:bg-[#14532D] selection:text-white dark:bg-[#111312] dark:text-[#F5F5F0]">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
