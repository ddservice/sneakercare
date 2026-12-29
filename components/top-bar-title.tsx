"use client";

import { usePathname } from "next/navigation";
import { resolveTopBarTitle } from "@/lib/sidebar-sections";

export function TopBarTitle() {
  const pathname = usePathname();
  const title = resolveTopBarTitle(pathname);
  return (
    <span className="hidden truncate text-[15px] font-semibold tracking-tight text-foreground lg:inline">
      {title}
    </span>
  );
}
