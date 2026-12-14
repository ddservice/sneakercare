"use client";

import { useEffect, useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerOnlineSnapshot() {
  return true;
}

/**
 * ลงทะเบียน Service Worker (เฉพาะ production/HTTPS) และแจ้งเตือนเบาๆ
 * เมื่อมือถือของพนักงานหลุดสัญญาณเน็ต เพื่อกันกดบันทึกแล้วพลาดโดยไม่รู้ตัว
 */
export function PwaProvider() {
  const isOnline = useSyncExternalStore(
    subscribeOnline,
    getOnlineSnapshot,
    getServerOnlineSnapshot
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => {
        // ไม่รบกวนผู้ใช้ถ้าเบราว์เซอร์ปิด SW (เช่นโหมดส่วนตัวบางรุ่น)
      });
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-amber-300 bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-200 print:hidden"
    >
      <span className="inline-flex items-center justify-center gap-1.5">
        <WifiOff className="h-3.5 w-3.5 shrink-0" />
        ขาดการเชื่อมต่ออินเทอร์เน็ต — ข้อมูลที่กรอกค้างไว้ยังไม่หาย รอสัญญาณกลับมาแล้วค่อยกดบันทึก
      </span>
    </div>
  );
}
