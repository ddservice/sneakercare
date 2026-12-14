"use client";

import { useEffect, useState } from "react";
import { Download, Share, Smartphone } from "lucide-react";
import { useIsMounted } from "@/lib/use-is-mounted";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function detectStandalone(): boolean {
  if (typeof window === "undefined") return true;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && (navigator as { standalone?: boolean }).standalone === true)
  );
}

function detectIos(): boolean {
  if (typeof window === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !("MSStream" in window);
}

/**
 * ปุ่มติดตั้งแอปลงหน้าจอมือถือแบบไม่เกะกะ (วางไว้ท้าย Drawer มือถือ)
 * - Android/Chrome: กดติดตั้งได้ทันทีผ่าน beforeinstallprompt
 * - iPhone/iPad Safari: แสดงคำแนะนำสั้นๆ 2 ขั้นตอน
 * - ซ่อนอัตโนมัติเมื่อเปิดผ่านแอปที่ติดตั้งแล้ว (standalone)
 */
export function PwaInstallCard() {
  const mounted = useIsMounted();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedNow, setInstalledNow] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalledNow(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!mounted || installedNow || detectStandalone()) return null;
  const isIos = detectIos();
  if (!deferredPrompt && !isIos) return null;

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
      setInstalledNow(true);
    }
  }

  return (
    <div className="border-t border-border p-3">
      {deferredPrompt ? (
        <button
          type="button"
          onClick={handleInstall}
          className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-muted/60 px-3 py-2.5 text-left transition-colors hover:bg-muted"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14532D] text-white dark:bg-emerald-600">
            <Download className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold text-foreground">
              ติดตั้งแอปลงหน้าจอมือถือ
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">
              เปิดใช้งานเต็มจอเร็วขึ้นเหมือนแอป
            </span>
          </span>
        </button>
      ) : (
        <div className="rounded-xl border border-border bg-muted/50 p-3">
          <button
            type="button"
            onClick={() => setShowIosGuide((v) => !v)}
            className="flex w-full items-center gap-2.5 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14532D] text-white dark:bg-emerald-600">
              <Smartphone className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-foreground">
                เพิ่มลงหน้าจอโฮม (iPhone)
              </span>
              <span className="block text-[11px] text-muted-foreground">
                แตะเพื่อดูวิธีติดตั้งใน 2 ขั้นตอน
              </span>
            </span>
          </button>
          {showIosGuide && (
            <ol className="mt-2.5 space-y-1 border-t border-border pt-2 text-[11px] leading-relaxed text-muted-foreground">
              <li className="flex items-center gap-1.5">
                1. แตะปุ่มแชร์ <Share className="inline h-3 w-3 text-foreground" /> ด้านล่างของ Safari
              </li>
              <li>2. เลือก &ldquo;เพิ่มไปยังหน้าจอโฮม&rdquo; (Add to Home Screen)</li>
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
