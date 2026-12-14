import { cn } from "@/lib/utils";

/**
 * โลโก้โมโนแกรมของ DD Care Studio — ออกแบบให้แทนงานดูแลครบวงจร
 * (รองเท้า · สปากระเป๋า · ซ่อมกระเป๋า · หมวก · แบรนด์เนม) แทนไอคอนรองเท้าอย่างเดียว
 */
export function BrandMark({
  size = "md",
  className,
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims =
    size === "sm"
      ? "h-7 w-7 rounded-lg text-[11px]"
      : size === "lg"
        ? "h-11 w-11 rounded-xl text-base"
        : "h-8 w-8 rounded-lg text-xs";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center bg-[#14532D] font-semibold tracking-tight text-[#F7F6F2] shadow-xs ring-1 ring-inset ring-white/15 dark:bg-emerald-600 dark:text-white",
        dims,
        className
      )}
    >
      <span className="font-heading leading-none tracking-[-0.04em]">DD</span>
      <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border-2 border-white bg-amber-500 dark:border-[#151816]" />
    </span>
  );
}
