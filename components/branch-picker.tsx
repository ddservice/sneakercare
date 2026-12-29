"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, Loader2 } from "lucide-react";
import { setActiveBranch } from "@/app/actions/branch";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
} from "@/components/ui/select";

const ALL = "all";

export type BranchOption = { id: string; name: string; tenantName?: string };

/** จุดสีประจำสาขาแบบมาตรฐาน ช่วยให้แยกออกทันทีบนมือถือว่ากำลังทำงานอยู่สาขา/บริษัทไหน */
function branchIdentityTone(branch: BranchOption | null | undefined): {
  dot: string;
  pill: string;
  triggerBorder: string;
} {
  if (!branch) {
    return {
      dot: "bg-foreground/60",
      pill: "bg-muted text-foreground",
      triggerBorder: "border-border",
    };
  }
  const name = branch.name.toLowerCase();
  if (name.includes("กู่เต้า") || branch.id === "f9b21a0f-7f7d-475a-938d-1b81bda3ff14") {
    return {
      dot: "bg-[#1D4ED8] dark:bg-blue-400",
      pill: "bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-300",
      triggerBorder: "border-blue-300/80 dark:border-blue-800/70",
    };
  }
  if (name.includes("luxsu") || branch.id === "22438284-67ab-47bd-9f14-5a3c0f226d5d") {
    return {
      dot: "bg-[#B45309] dark:bg-amber-400",
      pill: "bg-amber-50 text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300",
      triggerBorder: "border-amber-300/80 dark:border-amber-800/70",
    };
  }
  return {
    dot: "bg-[#14532D] dark:bg-emerald-400",
    pill: "bg-[#EEF5F0] text-[#14532D] dark:bg-emerald-950/70 dark:text-emerald-300",
    triggerBorder: "border-[#14532D]/35 dark:border-emerald-800/70",
  };
}

function groupByTenant(branches: BranchOption[]) {
  const order: string[] = [];
  const map = new Map<string, BranchOption[]>();
  for (const branch of branches) {
    const key = branch.tenantName ?? "";
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(branch);
  }
  return order.map((tenantName) => ({ tenantName, branches: map.get(tenantName)! }));
}

function cleanShortSublabel(branch: BranchOption, duplicateNames: Set<string>): string | null {
  if (!branch.tenantName) return null;
  const nameNorm = branch.name.trim().toLowerCase();
  const tenantNorm = branch.tenantName.trim().toLowerCase();
  // ไม่แสดงซ้ำเมื่อชื่อกิจการเหมือนหรือเป็นส่วนหนึ่งของชื่อสาขาอยู่แล้ว
  if (nameNorm === tenantNorm || nameNorm.includes(tenantNorm)) return null;
  if (duplicateNames.has(nameNorm)) return branch.tenantName;
  // แสดงเฉพาะข้อความสั้นกระชับสำหรับสาขาหลักเดิม เพื่อไม่ให้ชื่อยาวล้นหรือดูรก
  if (tenantNorm.includes("ธุรกิจเดิม")) return "สาขาหลัก";
  return null;
}

export function BranchPicker({
  branches,
  selectedBranchId,
  fullWidth = false,
  compact = false,
  align = "end",
  allowAll = true,
}: {
  branches: BranchOption[];
  selectedBranchId: string | null;
  fullWidth?: boolean;
  compact?: boolean;
  align?: "start" | "center" | "end";
  allowAll?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [currentId, setCurrentId] = useState(selectedBranchId ?? ALL);
  const [prevSelected, setPrevSelected] = useState(selectedBranchId);

  if (selectedBranchId !== prevSelected) {
    setPrevSelected(selectedBranchId);
    setCurrentId(selectedBranchId ?? ALL);
  }

  const selected = currentId === ALL ? null : branches.find((b) => b.id === currentId);
  const selectedTone = branchIdentityTone(selected);
  const groups = groupByTenant(branches);
  // แสดงหัวข้อแยกกลุ่มกิจการเฉพาะเมื่อมีอย่างน้อย 1 กิจการที่มีมากกว่า 1 สาขา
  const showTenantGroups = groups.some((g) => g.tenantName && g.branches.length > 1);

  const nameCounts = new Map<string, number>();
  for (const b of branches) {
    const key = b.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const duplicateNames = new Set(
    [...nameCounts.entries()].filter(([, count]) => count > 1).map(([key]) => key)
  );

  function handleChange(value: string | null) {
    if (value == null || value === currentId) return;
    setCurrentId(value);
    startTransition(async () => {
      await setActiveBranch(value === ALL ? "" : value);
      router.refresh();
    });
  }

  return (
    <Select value={currentId} onValueChange={handleChange} disabled={pending} modal={false}>
      <SelectTrigger
        aria-label="สาขาที่กำลังดู"
        className={
          fullWidth
            ? `h-10 w-full max-w-none gap-2 rounded-lg border ${selectedTone.triggerBorder} bg-background px-2.5 text-[13px] font-medium text-foreground shadow-none hover:bg-muted/70 data-[size=default]:h-10`
            : compact
              ? `h-9 max-w-[11.25rem] sm:max-w-[14rem] gap-1.5 rounded-lg border ${selectedTone.triggerBorder} bg-background px-2 text-[13px] font-medium text-foreground shadow-none hover:bg-muted/70 data-[size=default]:h-9`
              : `h-9 max-w-[13.5rem] gap-2 rounded-lg border ${selectedTone.triggerBorder} bg-background px-2.5 text-[13px] font-medium text-foreground shadow-none hover:bg-muted/70 data-[size=default]:h-9 xl:max-w-[15.5rem]`
        }
      >
        <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md ${selectedTone.pill}`}>
          {pending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : selected ? (
            <span className={`h-2.5 w-2.5 rounded-full ${selectedTone.dot}`} />
          ) : (
            <Building2 className="h-3.5 w-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1 truncate text-left text-[13px] font-semibold text-foreground">
          {selected ? selected.name : "ทุกสาขา"}
        </span>
      </SelectTrigger>

      <SelectContent
        align={align}
        sideOffset={6}
        alignItemWithTrigger={false}
        className="w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border bg-popover p-1.5 shadow-lg ring-0"
      >
        {allowAll && (
          <>
            <SelectGroup className="p-0">
              <SelectItem
                value={ALL}
                className="cursor-pointer rounded-lg py-2 pr-8 pl-2.5 text-[13px] font-medium text-foreground data-[highlighted]:bg-muted"
              >
                <span className="flex min-w-0 flex-1 items-center gap-2.5">
                  <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate font-medium">ทุกสาขา</span>
                  <span className="ml-auto shrink-0 text-[11px] font-normal text-muted-foreground">
                    ภาพรวม
                  </span>
                </span>
              </SelectItem>
            </SelectGroup>
            <SelectSeparator className="my-1.5 bg-border" />
          </>
        )}

        {showTenantGroups ? (
          groups.map((group) => (
            <SelectGroup key={group.tenantName || "branches"} className="p-0">
              <SelectLabel className="px-2.5 pt-1.5 pb-1 text-[11px] font-medium text-muted-foreground">
                {group.tenantName || "สาขา"}
              </SelectLabel>
              {group.branches.map((branch) => {
                const isSelected = currentId === branch.id;
                const bTone = branchIdentityTone(branch);
                return (
                  <SelectItem
                    key={branch.id}
                    value={branch.id}
                    className={`cursor-pointer rounded-lg py-2 pr-8 pl-2.5 text-[13px] font-medium transition-colors data-[highlighted]:bg-muted ${
                      isSelected
                        ? "bg-muted font-semibold text-foreground"
                        : "text-foreground"
                    }`}
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${bTone.dot}`} />
                      <span className="truncate">{branch.name}</span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectGroup>
          ))
        ) : (
          <SelectGroup className="p-0">
            <SelectLabel className="px-2.5 pt-0.5 pb-1 text-[11px] font-medium text-muted-foreground">
              เลือกสาขา
            </SelectLabel>
            {branches.map((branch) => {
              const isSelected = currentId === branch.id;
              const bTone = branchIdentityTone(branch);
              const badge = cleanShortSublabel(branch, duplicateNames);
              return (
                <SelectItem
                  key={branch.id}
                  value={branch.id}
                  className={`cursor-pointer rounded-lg py-2 pr-8 pl-2.5 text-[13px] font-medium transition-colors data-[highlighted]:bg-muted ${
                    isSelected
                      ? "bg-muted font-semibold text-foreground"
                      : "text-foreground"
                  }`}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${bTone.dot}`} />
                    <span className="truncate">{branch.name}</span>
                    {badge ? (
                      <span className="ml-auto shrink-0 text-[11px] font-normal text-muted-foreground">
                        {badge}
                      </span>
                    ) : null}
                  </span>
                </SelectItem>
              );
            })}
          </SelectGroup>
        )}
      </SelectContent>
    </Select>
  );
}
