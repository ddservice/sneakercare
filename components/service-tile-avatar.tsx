"use client";

import {
  getServiceColorStyle,
  resolveServiceBadge,
  type ServiceColorKey,
} from "@/lib/service-tiles";

export type ServiceTileVisual = {
  name: string;
  code?: string;
  category: string;
  imageUrl?: string | null;
  badgeText?: string | null;
  colorKey?: ServiceColorKey | null;
};

/**
 * ช่องสี่เหลี่ยมภาพ/ตัวย่อประจำปุ่มบริการหน้า POS
 * - มีรูป: แสดง thumbnail จริงแบบเต็มกรอบสี่เหลี่ยมมน
 * - ไม่มีรูป: แสดงป้ายอักษรย่อ (S / M / L / XL / ด่วน ฯลฯ) บนพื้นสีสุภาพประจำหมวด
 */
export function ServiceTileAvatar({
  service,
  size = "md",
}: {
  service: ServiceTileVisual;
  size?: "sm" | "md";
}) {
  const colorStyle = getServiceColorStyle(service);
  const badge = resolveServiceBadge(service);
  const boxClass = size === "sm" ? "h-10 w-10 rounded-lg" : "h-12 w-12 rounded-xl";

  if (service.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={service.imageUrl}
        alt={service.name}
        loading="lazy"
        className={`${boxClass} shrink-0 border border-border/70 bg-muted object-cover`}
      />
    );
  }

  const len = badge.length;
  const isAscii = /^[A-Za-z0-9+\-/.]+$/.test(badge);
  let fontClass: string;
  if (size === "sm") {
    fontClass =
      len <= 2 && isAscii
        ? "text-sm font-extrabold tracking-tight"
        : len <= 3
          ? "text-[11px] font-bold"
          : "text-[10px] font-bold leading-tight";
  } else {
    fontClass =
      len <= 2 && isAscii
        ? "text-lg font-extrabold tracking-tight"
        : len <= 3 && isAscii
          ? "text-sm font-extrabold tracking-tight"
          : len <= 3
            ? "text-[13px] font-bold leading-tight"
            : "text-[11px] font-bold leading-tight";
  }

  return (
    <div
      aria-hidden="true"
      className={`${boxClass} ${colorStyle.tileClass} flex shrink-0 select-none items-center justify-center border px-1 text-center`}
    >
      <span className={`${fontClass} truncate`}>{badge}</span>
    </div>
  );
}
