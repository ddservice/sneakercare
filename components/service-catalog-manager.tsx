"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, Plus, Sparkles, SlidersHorizontal } from "lucide-react";
import {
  createShopService,
  updateShopService,
  type ShopService,
} from "@/app/actions/services";
import {
  SERVICE_CATEGORIES,
  STARTER_LUXURY_SERVICES,
  categoryLabel,
} from "@/lib/service-categories";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ServiceCatalogManager({
  services,
  canManage,
}: {
  services: ShopService[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(services.length === 0);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("bag_spa");
  const [price, setPrice] = useState("");

  if (!canManage) return null;

  const existingCodes = new Set(services.map((s) => s.code.toLowerCase()));
  const missingStarters = STARTER_LUXURY_SERVICES.filter(
    (tpl) => !existingCodes.has(tpl.code.toLowerCase())
  );

  function handleCreate() {
    startTransition(async () => {
      const res = await createShopService({
        name,
        category,
        basePrice: Number(price) || 0,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("เพิ่มรายการบริการของร้านแล้ว");
      setName("");
      setPrice("");
      router.refresh();
    });
  }

  function handleSeedLuxuryPack() {
    if (missingStarters.length === 0) return;
    startTransition(async () => {
      let created = 0;
      let firstError: string | null = null;
      for (const tpl of missingStarters) {
        const res = await createShopService({
          name: tpl.name,
          category: tpl.category,
          basePrice: tpl.basePrice,
          code: tpl.code,
        });
        if (res.success) created++;
        else if (!firstError) firstError = res.error;
      }
      if (created > 0) {
        toast.success(`เพิ่มชุดบริการสปากระเป๋า / ซ่อมกระเป๋า / หมวก ${created} รายการแล้ว`);
        router.refresh();
      } else if (firstError) {
        toast.error(firstError);
      }
    });
  }

  function handleToggle(service: ShopService) {
    startTransition(async () => {
      const res = await updateShopService({
        id: service.id,
        name: service.name,
        category: service.category,
        basePrice: service.basePrice,
        isActive: !service.isActive,
      });
      if (!res.success) toast.error(res.error);
      else router.refresh();
    });
  }

  return (
    <div className="rounded-xl border border-border bg-muted/40">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-muted/70 rounded-xl"
      >
        <span className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
          จัดการรายการบริการของร้าน ({services.filter((s) => s.isActive).length}/{services.length})
        </span>
        <ChevronDown
          className={`h-4 w-4 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="space-y-3 border-t border-border p-3.5">
          <div className="grid gap-2 sm:grid-cols-12">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ชื่อบริการ เช่น สปากระเป๋า M, ซ่อมขอบยาแนว"
              className="h-9 bg-card text-xs sm:col-span-5"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground sm:col-span-4"
            >
              {SERVICE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
            <Input
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="ราคา (฿)"
              className="h-9 bg-card text-xs tabular-nums sm:col-span-3"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={pending || !name.trim()}
              onClick={handleCreate}
              className="h-8 gap-1.5 rounded-lg bg-[#14532D] text-xs text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
            >
              <Plus className="h-3.5 w-3.5" /> เพิ่มบริการ
            </Button>

            {missingStarters.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={handleSeedLuxuryPack}
                className="h-8 gap-1.5 rounded-lg border-border bg-card text-xs text-foreground hover:bg-muted"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                เพิ่มชุดสปากระเป๋า / ซ่อมกระเป๋า / หมวก แนะนำ ({missingStarters.length})
              </Button>
            )}
          </div>

          {services.length > 0 && (
            <ul className="max-h-52 space-y-1 overflow-y-auto pr-0.5 text-xs">
              {services.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-card px-2.5 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {categoryLabel(s.category)}
                    </span>
                    <span className={`truncate ${s.isActive ? "text-foreground" : "text-muted-foreground line-through"}`}>
                      {s.name}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                      ฿{s.basePrice.toLocaleString("th-TH")}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#14532D] hover:bg-muted dark:text-emerald-400"
                    disabled={pending}
                    onClick={() => handleToggle(s)}
                  >
                    {s.isActive ? "ปิดใช้งาน" : "เปิดใช้งาน"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
