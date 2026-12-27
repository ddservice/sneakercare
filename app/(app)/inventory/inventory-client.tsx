"use client";

import { Fragment, useRef, useState, useTransition, useMemo } from "react";
import {
  updateInventoryItem,
  createInventoryItem,
  deleteInventoryItem,
  toggleItemAlertMute,
  uploadInventoryThumbnail,
} from "@/app/actions/inventory";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import {
  PackagePlus,
  Calculator,
  AlertTriangle,
  Search,
  Edit2,
  Trash2,
  X,
  Check,
  Download,
  Bell,
  BellOff,
  ArrowUpFromLine,
  ArrowDownToLine,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Layers,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ImagePlus,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import { ModalBackdrop } from "@/components/modal-shell";
import { InventoryShell } from "@/components/inventory-shell";
import {
  LastStockCountBanner,
  type LastStockCountInfo,
} from "@/components/last-stock-count-banner";
import { isDepositCategory, skuPrefixFor, suggestNextSku } from "@/lib/inventory-sku";
import type { ModulePermissionMap, Role } from "@/lib/permissions";

export type InventoryRow = {
  id: string;
  item_id: string;
  sku?: string | null;
  image_url?: string | null;
  item_condition?: "new" | "used";
  paid_by?: string | null;
  name: string;
  item_type: string;
  category: string;
  base_unit: string;
  purchase_unit: string;
  purchase_unit_qty?: number;
  current_qty: number;
  min_stock_level: number;
  avg_unit_cost: number;
  total_value: number;
  is_low_stock: boolean;
  is_active: boolean;
  /** ปิดแจ้งเตือนสต๊อกต่ำเฉพาะรายการนี้ — เช่น ครุภัณฑ์ ของตกแต่ง หรือของที่ตั้งใจสั่งทีละน้อย */
  alert_muted: boolean;
  /** วันที่-เวลาที่เพิ่มรายการเข้าระบบ (ISO timestamp) */
  created_at?: string | null;
};

const SUGGESTED_CATEGORIES = [
  "น้ำยา/เคมีภัณฑ์ซัก",
  "อุปกรณ์ซักและถนอม",
  "ครุภัณฑ์/เครื่องใช้ไฟฟ้า",
  "งานตกแต่ง/ก่อสร้างร้าน",
  "เงินมัดจำ/ประกันสถานที่",
  "บรรจุภัณฑ์",
  "ทั่วไป",
];

type SortKey = "sku" | "created_at" | "name" | "category" | "qty" | "min" | "unit_cost" | "total_value" | "status";
type SortDir = "asc" | "desc";
type GroupMode = "none" | "category" | "status";

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

function formatShortThaiDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  // ใช้เวลาไทย (UTC+7) ป้องกันวันที่เหลื่อมช่วงตี 0–7 โมง
  const bkk = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const day = bkk.getUTCDate();
  const mon = THAI_MONTHS_SHORT[bkk.getUTCMonth()] ?? "";
  const yr = (bkk.getUTCFullYear() + 543) % 100;
  return `${day} ${mon} ${String(yr).padStart(2, "0")}`;
}

function itemStatusRank(item: InventoryRow): number {
  if (item.min_stock_level <= 0) return 3; // ไม่ต้องเติม
  if (item.is_low_stock && !item.alert_muted) return 0; // ใกล้หมด (ต้องเติม)
  if (item.is_low_stock && item.alert_muted) return 1; // ใกล้หมด (ปิดแจ้งเตือน)
  return 2; // ปกติ
}

function itemStatusGroup(item: InventoryRow): { key: string; label: string; dot: string; order: number } {
  if (item.min_stock_level <= 0) {
    return { key: "no_min", label: "ไม่ต้องเติม (ไม่มีขั้นต่ำ)", dot: "bg-stone-400 dark:bg-stone-500", order: 2 };
  }
  if (item.is_low_stock) {
    return { key: "low", label: "ใกล้หมด / ต้องสั่งเพิ่ม", dot: "bg-rose-600 dark:bg-rose-400", order: 0 };
  }
  return { key: "ok", label: "สต๊อกปกติ", dot: "bg-emerald-600 dark:bg-emerald-400", order: 1 };
}

function formatMoney(n: number) {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatQty(n: number) {
  return n.toLocaleString("th-TH", { maximumFractionDigits: 3 });
}

function itemTypeLabel(t: string) {
  return t === "consumable" ? "วัสดุสิ้นเปลือง" : "ครุภัณฑ์/คงคลัง";
}

/** ย่อรูปภาพจากมือถือ/คอมให้เป็น Thumbnail ขนาดกะทัดรัด (สูงสุด 360px, ~15-45 KB) ก่อนอัปโหลด */
async function createThumbnailFile(file: File): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพได้"));
      el.src = url;
    });
    const maxDim = 360;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    const webp = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/webp", 0.82)
    );
    if (webp && webp.type === "image/webp") {
      return new File([webp], "thumb.webp", { type: "image/webp" });
    }
    const jpeg = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.84)
    );
    if (jpeg) {
      return new File([jpeg], "thumb.jpg", { type: "image/jpeg" });
    }
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type CategoryTone = {
  dot: string;
  bar: string;
  pill: string;
};

/** โทนสีมาตรฐานแยกหมวดสินค้า (เรียบ คม สบายตา ทั้ง Light และ Dark Mode) */
function getCategoryTone(category: string, itemType?: string): CategoryTone {
  const c = (category || "").toLowerCase();
  if (c.includes("น้ำยา") || c.includes("เคมี") || c.includes("ทำความสะอาด")) {
    return {
      dot: "bg-emerald-600 dark:bg-emerald-400",
      bar: "border-l-[3px] border-l-emerald-600 dark:border-l-emerald-500",
      pill: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
    };
  }
  if (c.includes("อุปกรณ์") || c.includes("ถนอม") || c.includes("แปรง") || c.includes("บรรจุ")) {
    return {
      dot: "bg-sky-600 dark:bg-sky-400",
      bar: "border-l-[3px] border-l-sky-600 dark:border-l-sky-500",
      pill: "bg-sky-50 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300",
    };
  }
  if (c.includes("ครุภัณฑ์") || c.includes("ไฟฟ้า") || c.includes("เครื่อง")) {
    return {
      dot: "bg-amber-600 dark:bg-amber-400",
      bar: "border-l-[3px] border-l-amber-600 dark:border-l-amber-500",
      pill: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
    };
  }
  if (isDepositCategory(c)) {
    return {
      dot: "bg-indigo-600 dark:bg-indigo-400",
      bar: "border-l-[3px] border-l-indigo-600 dark:border-l-indigo-500",
      pill: "bg-indigo-50 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300",
    };
  }
  if (c.includes("ตกแต่ง") || c.includes("ก่อสร้าง") || c.includes("เฟอร์นิเจอร์")) {
    return {
      dot: "bg-violet-600 dark:bg-violet-400",
      bar: "border-l-[3px] border-l-violet-600 dark:border-l-violet-500",
      pill: "bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-300",
    };
  }
  if (itemType === "consumable") {
    return {
      dot: "bg-teal-600 dark:bg-teal-400",
      bar: "border-l-[3px] border-l-teal-600 dark:border-l-teal-500",
      pill: "bg-teal-50 text-teal-800 dark:bg-teal-950/50 dark:text-teal-300",
    };
  }
  return {
    dot: "bg-stone-400 dark:bg-stone-500",
    bar: "border-l-[3px] border-l-stone-300 dark:border-l-stone-600",
    pill: "bg-muted text-muted-foreground",
  };
}

export function InventoryClient({
  initialItems,
  isCostVisible,
  canEdit,
  role,
  permissions,
  lastStockCount = null,
}: {
  initialItems: InventoryRow[];
  isCostVisible: boolean;
  canEdit: boolean;
  role: Role;
  permissions?: ModulePermissionMap;
  lastStockCount?: LastStockCountInfo | null;
}) {
  const [items, setItems] = useState<InventoryRow[]>(initialItems);
  const [isPending, startTransition] = useTransition();

  // Search, Filter, Sort & Group State
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [payerFilter, setPayerFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "consumable" | "inventory">("all");
  const [conditionFilter, setConditionFilter] = useState<"all" | "new" | "used">("all");
  const [filterLowStockOnly, setFilterLowStockOnly] = useState(false);
  const [filterOutOfStockOnly, setFilterOutOfStockOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("sku");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [groupMode, setGroupMode] = useState<GroupMode>("none");
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const [showCategorySummary, setShowCategorySummary] = useState(false);
  const [previewItem, setPreviewItem] = useState<InventoryRow | null>(null);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const editFileRef = useRef<HTMLInputElement>(null);
  const createFileRef = useRef<HTMLInputElement>(null);

  // Edit Modal State
  const [editingItem, setEditingItem] = useState<InventoryRow | null>(null);
  const [editSku, setEditSku] = useState("");
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editItemType, setEditItemType] = useState<"consumable" | "inventory">("consumable");
  const [editCondition, setEditCondition] = useState<"new" | "used">("new");
  const [editImageUrl, setEditImageUrl] = useState<string>("");
  const [editPaidBy, setEditPaidBy] = useState<string>("");
  const [editUnit, setEditUnit] = useState("");
  const [editPurchaseUnit, setEditPurchaseUnit] = useState("");
  const [editPurchaseQty, setEditPurchaseQty] = useState("1");
  const [editQty, setEditQty] = useState("0");
  const [editCost, setEditCost] = useState("0");
  const [editMin, setEditMin] = useState("1");
  const [editNoMin, setEditNoMin] = useState<boolean>(false);
  const [editMuted, setEditMuted] = useState<boolean>(false);

  // Create Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newSku, setNewSku] = useState("");
  const [skuManual, setSkuManual] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState("น้ำยา/เคมีภัณฑ์ซัก");
  const [newItemType, setNewItemType] = useState<"consumable" | "inventory">("consumable");
  const [newCondition, setNewCondition] = useState<"new" | "used">("new");
  const [newImageUrl, setNewImageUrl] = useState<string>("");
  const [newPaidBy, setNewPaidBy] = useState<string>("");
  const [newUnit, setNewUnit] = useState("ขวด");
  const [newPurchaseUnit, setNewPurchaseUnit] = useState("");
  const [newPurchaseQty, setNewPurchaseQty] = useState("1");
  const [newQty, setNewQty] = useState("0");
  const [newCost, setNewCost] = useState("0");
  const [newMin, setNewMin] = useState("2");
  const [newNoMin, setNewNoMin] = useState<boolean>(false);
  const [newMuted, setNewMuted] = useState(false);

  function computeAutoSku(category: string, itemType: "consumable" | "inventory") {
    return suggestNextSku(
      items.map((i) => i.sku),
      category,
      itemType
    );
  }

  function handleOpenCreate() {
    const defaultCategory = "น้ำยา/เคมีภัณฑ์ซัก";
    const defaultType: "consumable" | "inventory" = "consumable";
    setNewCategory(defaultCategory);
    setNewItemType(defaultType);
    setNewCondition("new");
    setNewImageUrl("");
    const firstPayer = items.find((i) => i.paid_by && i.paid_by.trim())?.paid_by?.trim() || "";
    setNewPaidBy(firstPayer);
    setNewUnit("ขวด");
    setNewPurchaseUnit("");
    setNewPurchaseQty("1");
    setNewQty("0");
    setNewCost("0");
    setNewMin("2");
    setNewNoMin(false);
    setNewMuted(false);
    setNewName("");
    setSkuManual(false);
    setNewSku(computeAutoSku(defaultCategory, defaultType));
    setIsCreateOpen(true);
  }

  async function handleThumbnailSelect(mode: "create" | "edit", rawFile: File | undefined) {
    if (!rawFile) return;
    if (rawFile.size > 12 * 1024 * 1024) {
      toast.error("ขนาดรูปต้นฉบับต้องไม่เกิน 12 MB");
      return;
    }
    setUploadingThumb(true);
    try {
      const thumb = await createThumbnailFile(rawFile);
      const fd = new FormData();
      fd.set("file", thumb);
      const res = await uploadInventoryThumbnail(fd);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      if (mode === "edit") setEditImageUrl(res.url);
      else setNewImageUrl(res.url);
      toast.success("ย่อและแนบรูป Thumbnail เรียบร้อย");
    } catch {
      toast.error("ไม่สามารถประมวลผลรูปภาพได้");
    } finally {
      setUploadingThumb(false);
    }
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.category) set.add(i.category);
    });
    return Array.from(set);
  }, [items]);

  const datalistCategories = useMemo(() => {
    return Array.from(new Set([...categories, ...SUGGESTED_CATEGORIES]));
  }, [categories]);

  // Summary by Category (models Sheet 3: สรุปต้นทุนตามหมวดหมู่)
  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { category: string; count: number; totalUnits: number; totalValue: number }>();
    for (const item of items) {
      const cat = item.category || "ทั่วไป";
      const cur = map.get(cat) ?? { category: cat, count: 0, totalUnits: 0, totalValue: 0 };
      cur.count += 1;
      cur.totalUnits += item.current_qty || 0;
      cur.totalValue += item.total_value || 0;
      map.set(cat, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.totalValue - a.totalValue || b.count - a.count);
  }, [items]);

  const payerBreakdown = useMemo(() => {
    const map = new Map<string, { payer: string; count: number; totalValue: number }>();
    for (const item of items) {
      const p = (item.paid_by ?? "").trim();
      if (!p) continue;
      const cur = map.get(p) ?? { payer: p, count: 0, totalValue: 0 };
      cur.count += 1;
      cur.totalValue += item.total_value || 0;
      map.set(p, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.totalValue - a.totalValue || b.count - a.count);
  }, [items]);

  const datalistPayers = useMemo(() => {
    return Array.from(new Set([...payerBreakdown.map((p) => p.payer), "บัญชีร้าน"]));
  }, [payerBreakdown]);

  const filteredItems = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return items.filter((item) => {
      const matchSearch =
        !q ||
        item.name.toLowerCase().includes(q) ||
        (item.sku && item.sku.toLowerCase().includes(q)) ||
        (item.category && item.category.toLowerCase().includes(q)) ||
        (item.paid_by && item.paid_by.toLowerCase().includes(q));
      const matchCat = categoryFilter === "all" || item.category === categoryFilter;
      const matchPayer = payerFilter === "all" || (item.paid_by ?? "").trim() === payerFilter;
      const matchType = typeFilter === "all" || item.item_type === typeFilter;
      const itemCond = item.item_condition === "used" ? "used" : "new";
      const matchCond = conditionFilter === "all" || itemCond === conditionFilter;
      const matchLow = !filterLowStockOnly || (item.is_low_stock && !item.alert_muted);
      const matchOut = !filterOutOfStockOnly || item.current_qty <= 0;
      return matchSearch && matchCat && matchPayer && matchType && matchCond && matchLow && matchOut;
    });
  }, [items, searchTerm, categoryFilter, payerFilter, typeFilter, conditionFilter, filterLowStockOnly, filterOutOfStockOnly]);

  const sortedItems = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filteredItems].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case "sku":
          cmp = (a.sku || "ZZZ").localeCompare(b.sku || "ZZZ", "en", { numeric: true, sensitivity: "base" });
          break;
        case "name":
          cmp = a.name.localeCompare(b.name, "th");
          break;
        case "category":
          cmp = (a.category || "ทั่วไป").localeCompare(b.category || "ทั่วไป", "th");
          break;
        case "qty":
          cmp = a.current_qty - b.current_qty;
          break;
        case "min":
          cmp = a.min_stock_level - b.min_stock_level;
          break;
        case "unit_cost":
          cmp = a.avg_unit_cost - b.avg_unit_cost;
          break;
        case "total_value":
          cmp = a.total_value - b.total_value;
          break;
        case "status":
          cmp = itemStatusRank(a) - itemStatusRank(b);
          break;
        case "created_at": {
          const ta = a.created_at ? Date.parse(a.created_at) : 0;
          const tb = b.created_at ? Date.parse(b.created_at) : 0;
          cmp = (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
          break;
        }
      }
      if (cmp !== 0) return cmp * dir;
      const skuTie = (a.sku || "ZZZ").localeCompare(b.sku || "ZZZ", "en", { numeric: true, sensitivity: "base" });
      if (skuTie !== 0) return skuTie;
      return a.name.localeCompare(b.name, "th");
    });
  }, [filteredItems, sortKey, sortDir]);

  const groupedSections = useMemo(() => {
    if (groupMode === "none") return null;
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        dot: string;
        order: number;
        items: InventoryRow[];
        totalUnits: number;
        totalValue: number;
      }
    >();

    for (const item of sortedItems) {
      if (groupMode === "category") {
        const cat = item.category || "ทั่วไป";
        const tone = getCategoryTone(cat, item.item_type);
        const cur = map.get(cat) ?? {
          key: cat,
          label: cat,
          dot: tone.dot,
          order: 0,
          items: [],
          totalUnits: 0,
          totalValue: 0,
        };
        cur.items.push(item);
        cur.totalUnits += item.current_qty || 0;
        cur.totalValue += item.total_value || 0;
        map.set(cat, cur);
      } else {
        const st = itemStatusGroup(item);
        const cur = map.get(st.key) ?? {
          key: st.key,
          label: st.label,
          dot: st.dot,
          order: st.order,
          items: [],
          totalUnits: 0,
          totalValue: 0,
        };
        cur.items.push(item);
        cur.totalUnits += item.current_qty || 0;
        cur.totalValue += item.total_value || 0;
        map.set(st.key, cur);
      }
    }

    const list = Array.from(map.values());
    if (groupMode === "status") {
      return list.sort((a, b) => a.order - b.order);
    }
    return list.sort((a, b) =>
      isCostVisible
        ? b.totalValue - a.totalValue || b.items.length - a.items.length
        : b.items.length - a.items.length || a.label.localeCompare(b.label, "th")
    );
  }, [sortedItems, groupMode, isCostVisible]);

  function handleSort(col: SortKey) {
    if (sortKey === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(col);
      setSortDir(col === "total_value" || col === "unit_cost" ? "desc" : "asc");
    }
  }

  function toggleGroupCollapsed(key: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllGroups() {
    if (!groupedSections) return;
    if (collapsedGroups.size >= groupedSections.length) {
      setCollapsedGroups(new Set());
    } else {
      setCollapsedGroups(new Set(groupedSections.map((g) => g.key)));
    }
  }

  // Summary Metrics
  const lowStockCount = items.filter((i) => i.is_low_stock && !i.alert_muted).length;
  const outOfStockCount = items.filter((i) => i.current_qty <= 0).length;
  const usedCount = items.filter((i) => i.item_condition === "used").length;
  const totalUnits = items.reduce((acc, row) => acc + (row.current_qty || 0), 0);
  const totalValuation = items.reduce((acc, row) => acc + (row.total_value || 0), 0);
  const filteredUnits = sortedItems.reduce((acc, row) => acc + (row.current_qty || 0), 0);
  const filteredValuation = sortedItems.reduce((acc, row) => acc + (row.total_value || 0), 0);
  const consumableCount = items.filter((i) => i.item_type === "consumable").length;
  const assetCount = items.filter((i) => i.item_type !== "consumable").length;
  const depositValuation = items
    .filter((i) => isDepositCategory(i.category))
    .reduce((acc, row) => acc + (row.total_value || 0), 0);
  const capexValuation = items
    .filter((i) => i.item_type !== "consumable" && !isDepositCategory(i.category))
    .reduce((acc, row) => acc + (row.total_value || 0), 0);
  const capexCount = items.filter(
    (i) => i.item_type !== "consumable" && !isDepositCategory(i.category)
  ).length;
  const consumableValuation = items
    .filter((i) => i.item_type === "consumable")
    .reduce((acc, row) => acc + (row.total_value || 0), 0);
  const hasActiveFilters = Boolean(
    filterLowStockOnly ||
      filterOutOfStockOnly ||
      categoryFilter !== "all" ||
      payerFilter !== "all" ||
      typeFilter !== "all" ||
      conditionFilter !== "all" ||
      searchTerm.trim()
  );

  function resetAllFilters() {
    setFilterLowStockOnly(false);
    setFilterOutOfStockOnly(false);
    setCategoryFilter("all");
    setPayerFilter("all");
    setTypeFilter("all");
    setConditionFilter("all");
    setSearchTerm("");
  }

  function handleOpenEdit(item: InventoryRow) {
    setEditingItem(item);
    setEditSku(item.sku || "");
    setEditName(item.name);
    setEditCategory(item.category || "ทั่วไป");
    setEditItemType(item.item_type === "consumable" ? "consumable" : "inventory");
    setEditCondition(item.item_condition === "used" ? "used" : "new");
    setEditImageUrl(item.image_url || "");
    setEditPaidBy(item.paid_by || "");
    setEditUnit(item.base_unit || "ชิ้น");
    setEditPurchaseUnit(item.purchase_unit || item.base_unit || "ชิ้น");
    setEditPurchaseQty(String(item.purchase_unit_qty ?? 1));
    setEditQty(String(item.current_qty));
    setEditCost(String(item.avg_unit_cost));
    setEditMin(String(item.min_stock_level));
    setEditNoMin(item.min_stock_level <= 0);
    setEditMuted(item.alert_muted);
  }

  function handleToggleMute(item: InventoryRow) {
    const nextMuted = !item.alert_muted;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, alert_muted: nextMuted } : i)));
    startTransition(async () => {
      const res = await toggleItemAlertMute(item.item_id, nextMuted);
      if (res.success) {
        toast.success(
          nextMuted
            ? `ปิดแจ้งเตือนสต๊อกต่ำของ "${item.name}" แล้ว`
            : `เปิดแจ้งเตือนสต๊อกต่ำของ "${item.name}" อีกครั้ง`
        );
      } else {
        setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, alert_muted: item.alert_muted } : i)));
        toast.error(res.error || "เปลี่ยนสถานะการแจ้งเตือนไม่สำเร็จ");
      }
    });
  }

  function handleCloseEdit() {
    setEditingItem(null);
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingItem) return;
    if (!editName.trim()) {
      toast.error("กรุณาระบุชื่อสินค้า");
      return;
    }

    const parsedQty = Number(editQty) || 0;
    const parsedCost = Number(editCost) || 0;
    const parsedMin = editNoMin ? 0 : Math.max(0, Number(editMin) || 0);
    const effectiveMuted = editNoMin ? true : editMuted;
    const parsedPurchaseQty = Math.max(0.001, Number(editPurchaseQty) || 1);
    const cleanSku = editSku.trim() ? editSku.trim().toUpperCase() : null;

    startTransition(async () => {
      const res = await updateInventoryItem({
        id: editingItem.id,
        sku: cleanSku,
        name: editName.trim(),
        category: editCategory.trim() || "ทั่วไป",
        item_type: editItemType,
        item_condition: editCondition,
        image_url: editImageUrl.trim() || null,
        ...(isCostVisible ? { paid_by: editPaidBy.trim() || null } : {}),
        base_unit: editUnit.trim() || "ชิ้น",
        purchase_unit: editPurchaseUnit.trim() || editUnit.trim() || "ชิ้น",
        purchase_unit_qty: parsedPurchaseQty,
        current_qty: parsedQty,
        ...(isCostVisible ? { avg_unit_cost: parsedCost } : {}),
        min_stock_level: parsedMin,
        alert_muted: effectiveMuted,
      });

      if (!res.success) {
        toast.error(res.error || "เกิดข้อผิดพลาดในการแก้ไข");
        return;
      }

      toast.success(`แก้ไขข้อมูล "${editName.trim()}" เรียบร้อย`);
      setItems((prev) =>
        prev.map((i) =>
          i.id === editingItem.id
            ? {
                ...i,
                sku: cleanSku,
                name: editName.trim(),
                category: editCategory.trim() || "ทั่วไป",
                item_type: editItemType,
                item_condition: editCondition,
                image_url: editImageUrl.trim() || null,
                paid_by: isCostVisible ? (editPaidBy.trim() || null) : i.paid_by,
                base_unit: editUnit.trim() || "ชิ้น",
                purchase_unit: editPurchaseUnit.trim() || editUnit.trim() || "ชิ้น",
                purchase_unit_qty: parsedPurchaseQty,
                current_qty: parsedQty,
                avg_unit_cost: isCostVisible ? parsedCost : i.avg_unit_cost,
                min_stock_level: parsedMin,
                total_value: parsedQty * (isCostVisible ? parsedCost : i.avg_unit_cost),
                is_low_stock: parsedMin > 0 && parsedQty <= parsedMin,
                alert_muted: effectiveMuted,
              }
            : i
        )
      );
      handleCloseEdit();
    });
  }

  function handleSaveCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      toast.error("กรุณาระบุชื่อสินค้า");
      return;
    }

    const parsedQty = Number(newQty) || 0;
    const parsedCost = Number(newCost) || 0;
    const parsedMin = newNoMin ? 0 : Math.max(0, Number(newMin) || 0);
    const effectiveMuted = newNoMin ? true : newMuted;
    const parsedPurchaseQty = Math.max(0.001, Number(newPurchaseQty) || 1);
    const cleanSku = newSku.trim() ? newSku.trim().toUpperCase() : null;

    startTransition(async () => {
      const res = await createInventoryItem({
        sku: cleanSku,
        name: newName.trim(),
        category: newCategory.trim() || "ทั่วไป",
        item_type: newItemType,
        item_condition: newCondition,
        image_url: newImageUrl.trim() || null,
        ...(isCostVisible ? { paid_by: newPaidBy.trim() || null } : {}),
        base_unit: newUnit.trim() || "ชิ้น",
        purchase_unit: newPurchaseUnit.trim() || newUnit.trim() || "ชิ้น",
        purchase_unit_qty: parsedPurchaseQty,
        current_qty: parsedQty,
        ...(isCostVisible ? { avg_unit_cost: parsedCost } : {}),
        min_stock_level: parsedMin,
        alert_muted: effectiveMuted,
      });

      if (res.success && res.item?.id) {
        const newItemId = res.item.id;
        const savedSku = res.item.sku ?? cleanSku;
        toast.success(`เพิ่มรายการ "${newName.trim()}" (${savedSku || "ไม่มีรหัส"}) เรียบร้อย`);
        setItems((prev) => [
          {
            id: newItemId,
            item_id: newItemId,
            sku: savedSku,
            name: newName.trim(),
            category: newCategory.trim() || "ทั่วไป",
            item_type: newItemType,
            item_condition: newCondition,
            image_url: newImageUrl.trim() || null,
            paid_by: isCostVisible ? (newPaidBy.trim() || null) : null,
            base_unit: newUnit.trim() || "ชิ้น",
            purchase_unit: newPurchaseUnit.trim() || newUnit.trim() || "ชิ้น",
            purchase_unit_qty: parsedPurchaseQty,
            current_qty: parsedQty,
            min_stock_level: parsedMin,
            avg_unit_cost: isCostVisible ? parsedCost : 0,
            total_value: parsedQty * (isCostVisible ? parsedCost : 0),
            is_low_stock: parsedMin > 0 && parsedQty <= parsedMin,
            is_active: true,
            alert_muted: effectiveMuted,
            created_at: new Date().toISOString(),
          },
          ...prev,
        ]);
        setIsCreateOpen(false);
        setNewSku("");
        setNewName("");
        setNewQty("0");
        setNewCost("0");
        setNewNoMin(false);
      } else {
        toast.error(res.error || "เกิดข้อผิดพลาดในการสร้างสินค้า");
      }
    });
  }

  function handleDeleteItem(item: InventoryRow) {
    if (!confirm(`คุณต้องการลบ/ปิดการใช้งาน "${item.name}" ใช่หรือไม่?`)) return;

    startTransition(async () => {
      const res = await deleteInventoryItem(item.id);
      if (res.success) {
        toast.success(`ลบรายการ "${item.name}" เรียบร้อย`);
        setItems((prev) => prev.filter((i) => i.id !== item.id));
      } else {
        toast.error("ไม่สามารถลบรายการได้");
      }
    });
  }

  function exportToExcel() {
    const isFiltered = sortedItems.length !== items.length;
    const stockSheet = sortedItems.map((i, idx) => {
      const row: Record<string, string | number> = {
        ลำดับ: idx + 1,
        รหัสสินค้า: i.sku || "-",
        หมวดหมู่: i.category || "ทั่วไป",
        ประเภท: itemTypeLabel(i.item_type),
        สภาพ: i.item_condition === "used" ? "มือสอง" : "มือหนึ่ง",
        รายการสินค้า: i.name,
        หน่วยนับ: i.base_unit,
        จำนวนคงเหลือ: i.current_qty,
        จุดสั่งซื้อขั้นต่ำ: i.min_stock_level <= 0 ? "ไม่มีขั้นต่ำ" : i.min_stock_level,
        สถานะ: i.min_stock_level <= 0 ? "ไม่ต้องเติม" : i.is_low_stock ? (i.alert_muted ? "ปิดแจ้งเตือน" : "ใกล้หมด") : "ปกติ",
      };
      if (isCostVisible) {
        row["ผู้จ่าย"] = i.paid_by || "-";
        row["ต้นทุนเฉลี่ย/หน่วย (บาท)"] = i.avg_unit_cost;
        row["มูลค่าคงเหลือ (บาท)"] = Number(i.total_value.toFixed(2));
      }
      row["วันที่เพิ่มเข้าระบบ"] = formatShortThaiDate(i.created_at) || "-";
      return row;
    });

    const sheets: { name: string; rows: Record<string, string | number>[] }[] = [
      { name: "ทะเบียนสต๊อกและต้นทุน", rows: stockSheet },
    ];

    if (isCostVisible && categoryBreakdown.length > 0) {
      sheets.push({
        name: "สรุปต้นทุนตามหมวดหมู่",
        rows: categoryBreakdown.map((c) => ({
          หมวดหมู่: c.category,
          จำนวนรายการ: c.count,
          จำนวนหน่วยรวม: c.totalUnits,
          "มูลค่าสต๊อกสุทธิ (บาท)": Number(c.totalValue.toFixed(2)),
          "สัดส่วน (%)": totalValuation > 0 ? Number(((c.totalValue / totalValuation) * 100).toFixed(1)) : 0,
        })),
      });
    }

    downloadJsonWorkbook(`DD-Care_Inventory_${new Date().toISOString().slice(0, 10)}.xlsx`, sheets);
    toast.success(
      isFiltered
        ? `ดาวน์โหลดไฟล์ Excel (${sortedItems.length} รายการตามตัวกรอง) เรียบร้อย`
        : `ดาวน์โหลดไฟล์ Excel (${sortedItems.length} รายการ) เรียบร้อย`
    );
  }

  function renderSortHeader(col: SortKey, label: string, align: "left" | "right" | "center" = "left") {
    const active = sortKey === col;
    const justify =
      align === "right" ? "justify-end" : align === "center" ? "justify-center" : "justify-start";
    return (
      <button
        type="button"
        onClick={() => handleSort(col)}
        className={`group inline-flex w-full items-center gap-1 whitespace-nowrap font-semibold transition-colors hover:text-foreground ${justify} ${
          active ? "text-foreground" : "text-muted-foreground"
        }`}
      >
        <span>{label}</span>
        {active ? (
          sortDir === "asc" ? (
            <ArrowUp className="h-3 w-3 shrink-0 text-[#14532D] dark:text-emerald-400" />
          ) : (
            <ArrowDown className="h-3 w-3 shrink-0 text-[#14532D] dark:text-emerald-400" />
          )
        ) : (
          <ArrowUpDown className="h-3 w-3 shrink-0 opacity-35 transition-opacity group-hover:opacity-80" />
        )}
      </button>
    );
  }

  function renderMobileCard(item: InventoryRow) {
    const tone = getCategoryTone(item.category, item.item_type);
    const noMin = item.min_stock_level <= 0;
    return (
      <div
        key={item.id}
        className={`space-y-2.5 p-4 transition-colors ${
          item.is_low_stock && !item.alert_muted ? "bg-rose-50/45 dark:bg-rose-950/20" : ""
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 items-start gap-2.5">
            {item.image_url && (
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40"
                title="ดูรูปขนาดใหญ่"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail จาก Supabase Storage */}
                <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
              </button>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {item.sku && (
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                    {item.sku}
                  </span>
                )}
                <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${tone.pill}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                  {item.category || "ทั่วไป"}
                </span>
                {item.item_condition === "used" && (
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                    มือสอง
                  </span>
                )}
              </div>
              <div className="mt-1 text-sm font-semibold leading-snug text-foreground">{item.name}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                {itemTypeLabel(item.item_type)} · {noMin ? "ไม่มีขั้นต่ำ" : `ขั้นต่ำ ${formatQty(item.min_stock_level)} ${item.base_unit}`}
                {isCostVisible && item.paid_by ? ` · ผู้จ่าย: ${item.paid_by}` : ""}
                {item.created_at ? ` · เพิ่ม ${formatShortThaiDate(item.created_at)}` : ""}
              </div>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div
              className={`text-base font-semibold tabular-nums ${
                item.is_low_stock && !item.alert_muted
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-foreground"
              }`}
            >
              {formatQty(item.current_qty)}{" "}
              <span className="text-xs font-normal text-muted-foreground">{item.base_unit}</span>
            </div>
            <div className="mt-0.5 flex items-center justify-end gap-1">
              {noMin ? (
                <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  ไม่ต้องเติม
                </span>
              ) : item.is_low_stock ? (
                <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                  ใกล้หมด
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full bg-[#EEF5F0] px-2 py-0.5 text-[11px] font-medium text-[#14532D] dark:bg-emerald-950/50 dark:text-emerald-300">
                  ปกติ
                </span>
              )}
              {!noMin && item.alert_muted && (
                <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground">
                  <BellOff className="h-3 w-3" />
                </span>
              )}
            </div>
          </div>
        </div>

        {isCostVisible && (
          <div className="flex items-center justify-between rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
            <span>
              เฉลี่ย ฿{formatMoney(item.avg_unit_cost)}/{item.base_unit}
            </span>
            <span className="font-semibold text-foreground">รวม ฿{formatMoney(item.total_value)}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            {canEdit && (
              <Link href={`/stock-in?item=${encodeURIComponent(item.item_id)}`}>
                <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                  <ArrowDownToLine className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> รับเข้า
                </Button>
              </Link>
            )}
            <Link href="/stock-out">
              <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
                <ArrowUpFromLine className="h-3.5 w-3.5" /> เบิกใช้
              </Button>
            </Link>
          </div>
          {canEdit && (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleToggleMute(item)}
                className={`h-9 w-9 p-0 ${item.alert_muted ? "text-amber-600" : "text-muted-foreground"}`}
                title={item.alert_muted ? "เปิดแจ้งเตือน" : "ปิดแจ้งเตือน"}
              >
                {item.alert_muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleOpenEdit(item)}
                className="h-9 gap-1 px-3 text-xs"
              >
                <Edit2 className="h-3.5 w-3.5" /> แก้ไข
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleDeleteItem(item)}
                className="h-9 w-9 p-0 text-muted-foreground hover:text-rose-600"
                title="ลบรายการ"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderDesktopRow(item: InventoryRow) {
    const tone = getCategoryTone(item.category, item.item_type);
    const noMin = item.min_stock_level <= 0;
    return (
      <tr
        key={item.id}
        className={`transition-colors hover:bg-muted/35 ${
          item.is_low_stock && !item.alert_muted ? "bg-rose-50/45 dark:bg-rose-950/20" : ""
        }`}
      >
        <td className="py-3 pr-4 pl-4">
          <div className="flex items-start gap-2.5">
            {item.image_url && (
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40 transition-opacity hover:opacity-85"
                title="คลิกดูรูปขนาดใหญ่"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail จาก Supabase Storage */}
                <img src={item.image_url} alt={item.name} className="h-full w-full object-cover" />
              </button>
            )}
            {item.sku && (
              <span className="mt-0.5 shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                {item.sku}
              </span>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-foreground">{item.name}</span>
                {item.item_condition === "used" && (
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                    มือสอง
                  </span>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground">
                หน่วย: {item.base_unit} · {itemTypeLabel(item.item_type)}
                {isCostVisible && item.paid_by ? ` · ผู้จ่าย: ${item.paid_by}` : ""}
                {item.created_at ? ` · เพิ่ม ${formatShortThaiDate(item.created_at)}` : ""}
              </div>
            </div>
          </div>
        </td>
        <td className="px-3 py-2.5 whitespace-nowrap">
          <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${tone.pill}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
            {item.category || "ทั่วไป"}
          </span>
        </td>
        <td
          className={`px-3 py-3 text-right whitespace-nowrap tabular-nums ${
            item.is_low_stock && !item.alert_muted
              ? "font-semibold text-rose-600 dark:text-rose-400"
              : "font-medium text-foreground"
          }`}
        >
          <div>{formatQty(item.current_qty)}</div>
          <div className="text-[10px] font-normal text-muted-foreground lg:hidden">
            {noMin ? "ไม่มีขั้นต่ำ" : `ขั้นต่ำ ${formatQty(item.min_stock_level)}`}
          </div>
        </td>
        <td className="hidden px-3 py-3 text-right whitespace-nowrap tabular-nums text-muted-foreground lg:table-cell">
          {noMin ? "—" : formatQty(item.min_stock_level)}
        </td>
        {isCostVisible && (
          <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-muted-foreground">
            {formatMoney(item.avg_unit_cost)}
          </td>
        )}
        {isCostVisible && (
          <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums font-medium text-foreground">
            {formatMoney(item.total_value)}
          </td>
        )}
        <td className="px-3 py-2.5 text-center whitespace-nowrap">
          {noMin ? (
            <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              ไม่ต้องเติม
            </span>
          ) : item.is_low_stock ? (
            <span className="inline-flex items-center rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300">
              ใกล้หมด
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full bg-[#EEF5F0] px-2 py-0.5 text-xs font-medium text-[#14532D] dark:bg-emerald-950/50 dark:text-emerald-300">
              ปกติ
            </span>
          )}
          {!noMin && item.alert_muted && (
            <span className="mt-0.5 flex items-center justify-center gap-0.5 text-[10px] text-muted-foreground">
              <BellOff className="h-3 w-3" /> ปิดแจ้ง
            </span>
          )}
        </td>
        <td className="px-4 py-2.5 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-0.5">
            {canEdit && (
              <Link
                href={`/stock-in?item=${encodeURIComponent(item.item_id)}`}
                title="รับสินค้านี้เข้าคลัง"
                className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#14532D] transition-colors hover:bg-[#EEF5F0] dark:text-emerald-400 dark:hover:bg-emerald-950/50"
              >
                <ArrowDownToLine className="h-4 w-4" />
              </Link>
            )}
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleToggleMute(item)}
                className={`h-8 w-8 p-0 ${
                  item.alert_muted ? "text-amber-600 hover:bg-amber-50" : "text-muted-foreground"
                }`}
                title={
                  item.alert_muted
                    ? "เปิดแจ้งเตือนสต๊อกต่ำอีกครั้ง"
                    : "ปิดแจ้งเตือนสต๊อกต่ำ (เช่น ครุภัณฑ์/ตกแต่ง หรือของที่สั่งทีละน้อย)"
                }
              >
                {item.alert_muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              </Button>
            )}
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleOpenEdit(item)}
                className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <Edit2 className="h-3.5 w-3.5" /> แก้ไข
              </Button>
            )}
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleDeleteItem(item)}
                className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600"
                title="ลบรายการ"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        </td>
      </tr>
    );
  }

  return (
    <InventoryShell
      title="คลังสินค้าและต้นทุน"
      description={
        isCostVisible
          ? "ทะเบียนสต๊อกคงเหลือ ต้นทุนเฉลี่ยต่อหน่วย และสรุปต้นทุนแยกตามหมวดหมู่ของสาขาที่เลือก"
          : "ดูยอดคงเหลือและจุดสั่งซื้อขั้นต่ำของสาขาที่เลือก"
      }
      role={role}
      permissions={permissions}
      actions={
        <>
          {canEdit && (
            <Button onClick={handleOpenCreate} className="h-9 gap-1.5 text-sm">
              <PackagePlus className="h-4 w-4" /> เพิ่มรายการ
            </Button>
          )}
          {role === "super_admin" && (
            <Link href="/admin/finance-plan">
              <Button variant="outline" className="h-9 gap-1.5 text-sm">
                <Calculator className="h-4 w-4 text-[#14532D] dark:text-emerald-400" /> แผนลงทุน &amp; หุ้นส่วน
              </Button>
            </Link>
          )}
          <Button variant="outline" onClick={exportToExcel} className="h-9 gap-1.5 text-sm">
            <Download className="h-4 w-4" /> ส่งออก Excel
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <LastStockCountBanner lastCount={lastStockCount} showActionLink />
        {/* ══ SURFACE 1: EXECUTIVE OVERVIEW + PROPORTIONAL CATEGORY BAR ══ */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          <div
            className={`grid divide-y divide-border/80 sm:divide-y-0 sm:divide-x ${
              isCostVisible ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-2"
            }`}
          >
            {isCostVisible ? (
              <>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className={`col-span-2 px-4 py-3.5 text-left transition-colors sm:col-span-1 sm:px-5 sm:py-4 ${
                    !hasActiveFilters ? "bg-[#EEF5F0]/45 dark:bg-emerald-950/20" : "hover:bg-muted/35"
                  }`}
                >
                  <p className="text-xs font-medium text-muted-foreground">มูลค่ารวมสุทธิ</p>
                  <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl">
                    ฿{formatMoney(totalValuation)}
                  </p>
                  <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                    {items.length} รายการ · {formatQty(totalUnits)} หน่วย
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterLowStockOnly(false);
                    setCategoryFilter("all");
                    setTypeFilter((t) => (t === "inventory" ? "all" : "inventory"));
                  }}
                  className={`px-4 py-3.5 text-left transition-colors sm:px-5 sm:py-4 ${
                    typeFilter === "inventory" ? "bg-[#EEF5F0]/45 dark:bg-emerald-950/20" : "hover:bg-muted/35"
                  }`}
                >
                  <p className="text-xs font-medium text-muted-foreground">งบลงทุน / ครุภัณฑ์</p>
                  <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-foreground sm:text-xl">
                    ฿{formatMoney(capexValuation)}
                  </p>
                  <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                    {capexCount} รายการ
                    {depositValuation > 0 && ` · มัดจำ ฿${Math.round(depositValuation).toLocaleString("th-TH")}`}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFilterLowStockOnly(false);
                    setCategoryFilter("all");
                    setTypeFilter((t) => (t === "consumable" ? "all" : "consumable"));
                  }}
                  className={`border-l border-border/80 px-4 py-3.5 text-left transition-colors sm:border-l-0 sm:px-5 sm:py-4 ${
                    typeFilter === "consumable" ? "bg-[#EEF5F0]/45 dark:bg-emerald-950/20" : "hover:bg-muted/35"
                  }`}
                >
                  <p className="text-xs font-medium text-muted-foreground">สต๊อกหมุนเวียน / น้ำยา</p>
                  <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-foreground sm:text-xl">
                    ฿{formatMoney(consumableValuation)}
                  </p>
                  <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                    {consumableCount} รายการ
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const nextState = !filterLowStockOnly;
                    setFilterLowStockOnly(nextState);
                    if (nextState) {
                      setCategoryFilter("all");
                      setTypeFilter("all");
                      setSearchTerm("");
                    }
                  }}
                  className={`col-span-2 border-t border-border/80 px-4 py-3.5 text-left transition-colors sm:col-span-1 sm:border-t-0 sm:px-5 sm:py-4 ${
                    filterLowStockOnly ? "bg-rose-50/70 dark:bg-rose-950/25" : "hover:bg-muted/35"
                  }`}
                >
                  <p className="text-xs font-medium text-muted-foreground">สต๊อกใกล้หมด</p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span
                      className={`text-lg font-bold tracking-tight tabular-nums sm:text-xl ${
                        lowStockCount > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-[#14532D] dark:text-emerald-400"
                      }`}
                    >
                      {lowStockCount}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">
                      {lowStockCount > 0 ? "รายการต้องเติม" : "ปกติทั้งหมด"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {lowStockCount > 0 ? "แตะเพื่อกรองรายการที่ต้องสั่งซื้อ" : "ทุกหมวดอยู่ในเกณฑ์ปกติ"}
                  </p>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className={`px-4 py-3.5 text-left transition-colors sm:px-5 sm:py-4 ${
                    !hasActiveFilters ? "bg-[#EEF5F0]/45 dark:bg-emerald-950/20" : "hover:bg-muted/35"
                  }`}
                >
                  <p className="text-xs font-medium text-muted-foreground">รายการทั้งหมด</p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-xl font-bold tabular-nums text-foreground">{items.length}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">({formatQty(totalUnits)} หน่วย)</span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextState = !filterLowStockOnly;
                    setFilterLowStockOnly(nextState);
                    if (nextState) {
                      setCategoryFilter("all");
                      setTypeFilter("all");
                      setSearchTerm("");
                    }
                  }}
                  className={`px-4 py-3.5 text-left transition-colors sm:px-5 sm:py-4 ${
                    filterLowStockOnly ? "bg-rose-50/70 dark:bg-rose-950/25" : "hover:bg-muted/35"
                  }`}
                >
                  <p className="text-xs font-medium text-muted-foreground">สต๊อกใกล้หมด</p>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span
                      className={`text-xl font-bold tabular-nums ${
                        lowStockCount > 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-[#14532D] dark:text-emerald-400"
                      }`}
                    >
                      {lowStockCount}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {lowStockCount > 0 ? "รายการต้องเติม" : "ปกติทั้งหมด"}
                    </span>
                  </div>
                </button>
              </>
            )}
          </div>

          {/* Proportional Cost Bar + Wrapped Interactive Category Legend (Zero Horizontal Scrollbar!) */}
          {isCostVisible && categoryBreakdown.length > 1 && (
            <div className="space-y-3 border-t border-border/80 bg-muted/20 px-4 py-3 sm:px-5">
              {/* 6px Segmented Bar */}
              <div className="flex h-2 w-full overflow-hidden rounded-full bg-muted/80">
                {categoryBreakdown.map((cat) => {
                  const pct = totalValuation > 0 ? (cat.totalValue / totalValuation) * 100 : 0;
                  if (pct <= 0) return null;
                  const tone = getCategoryTone(cat.category);
                  const active = categoryFilter === "all" || categoryFilter === cat.category;
                  return (
                    <button
                      key={cat.category}
                      type="button"
                      title={`${cat.category}: ฿${formatMoney(cat.totalValue)} (${pct.toFixed(1)}%)`}
                      onClick={() => {
                        setFilterLowStockOnly(false);
                        setCategoryFilter(categoryFilter === cat.category ? "all" : cat.category);
                      }}
                      style={{ width: `${Math.max(pct, 1.5)}%` }}
                      className={`${tone.dot} h-full transition-opacity first:rounded-l-full last:rounded-r-full ${
                        active ? "opacity-90 hover:opacity-100" : "opacity-25 hover:opacity-55"
                      }`}
                    />
                  );
                })}
              </div>

              {/* Wrapped Interactive Legend Pills */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterLowStockOnly(false);
                      setCategoryFilter("all");
                    }}
                    className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      categoryFilter === "all" && !filterLowStockOnly
                        ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                        : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                    }`}
                  >
                    ทุกหมวด ({items.length})
                  </button>
                  {categoryBreakdown.map((cat) => {
                    const pct = totalValuation > 0 ? Math.round((cat.totalValue / totalValuation) * 100) : 0;
                    const active = categoryFilter === cat.category;
                    const tone = getCategoryTone(cat.category);
                    return (
                      <button
                        key={cat.category}
                        type="button"
                        onClick={() => {
                          setFilterLowStockOnly(false);
                          setCategoryFilter(active ? "all" : cat.category);
                        }}
                        className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                          active
                            ? "border-[#14532D] bg-[#EEF5F0] text-[#14532D] ring-1 ring-[#14532D]/20 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground"
                        }`}
                      >
                        <span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />
                        <span className="text-foreground">{cat.category}</span>
                        <span className="text-muted-foreground">
                          ฿{Math.round(cat.totalValue).toLocaleString("th-TH")}
                        </span>
                        <span className="text-[11px] opacity-65">{pct}%</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => setShowCategorySummary((v) => !v)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                >
                  <Layers className="h-3.5 w-3.5" />
                  {showCategorySummary ? "ซ่อนตารางสรุป" : "ตารางสรุปหมวด"}
                  {showCategorySummary ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>

              {showCategorySummary && (
                <div className="overflow-x-auto rounded-xl border border-border bg-card">
                  <table className="w-full min-w-[440px] text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-border bg-muted/40 text-left text-muted-foreground">
                        <th className="px-3.5 py-2 font-medium">หมวดหมู่</th>
                        <th className="px-3 py-2 text-right font-medium">รายการ</th>
                        <th className="px-3 py-2 text-right font-medium">หน่วยรวม</th>
                        <th className="px-3 py-2 text-right font-medium">มูลค่าสุทธิ</th>
                        <th className="px-3.5 py-2 text-right font-medium">สัดส่วน</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {categoryBreakdown.map((cat) => {
                        const pct = totalValuation > 0 ? (cat.totalValue / totalValuation) * 100 : 0;
                        const active = categoryFilter === cat.category;
                        return (
                          <tr
                            key={cat.category}
                            onClick={() => {
                              setFilterLowStockOnly(false);
                              setCategoryFilter(active ? "all" : cat.category);
                            }}
                            className={`cursor-pointer transition-colors hover:bg-muted/40 ${
                              active ? "bg-[#EEF5F0]/60 dark:bg-emerald-950/30" : ""
                            }`}
                          >
                            <td className="px-3.5 py-2 font-medium text-foreground">
                              <span className="inline-flex items-center gap-2">
                                <span className={`h-2 w-2 shrink-0 rounded-full ${getCategoryTone(cat.category).dot}`} />
                                {cat.category}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{cat.count}</td>
                            <td className="px-3 py-2 text-right text-muted-foreground">{formatQty(cat.totalUnits)}</td>
                            <td className="px-3 py-2 text-right font-medium text-foreground">฿{formatMoney(cat.totalValue)}</td>
                            <td className="px-3.5 py-2 text-right text-muted-foreground">{pct.toFixed(1)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Payer Breakdown Strip (สรุปยอดแยกตามผู้จ่าย เช่น เอ็ม / หุ้นส่วน / บัญชีร้าน) */}
          {isCostVisible && payerBreakdown.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-border/75 bg-card px-4 py-2.5 text-xs sm:px-5">
              <span className="mr-1 font-medium text-muted-foreground">สรุปตามผู้จ่าย:</span>
              <button
                type="button"
                onClick={() => setPayerFilter("all")}
                className={`inline-flex min-h-[28px] items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                  payerFilter === "all"
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                ทั้งหมด
              </button>
              {payerBreakdown.map((p) => {
                const active = payerFilter === p.payer;
                return (
                  <button
                    key={p.payer}
                    type="button"
                    onClick={() => setPayerFilter(active ? "all" : p.payer)}
                    className={`inline-flex min-h-[28px] items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium tabular-nums transition-colors ${
                      active
                        ? "border-[#14532D] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "border-border bg-background text-foreground hover:bg-muted/50"
                    }`}
                  >
                    <span>{p.payer}</span>
                    <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                      ฿{formatMoney(p.totalValue)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">({p.count})</span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* ══ SURFACE 2: UNIFIED MODERN POS DATA TABLE CARD ══ */}
        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
          {/* Card Header Bar 1: Segmented Type Tabs + Quick Chips + Search */}
          <div className="flex flex-col gap-3 border-b border-border px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {/* Segmented Type Control (replaces ugly native <select>) */}
              <div className="inline-flex max-w-full overflow-x-auto rounded-lg border border-border bg-muted/45 p-0.5 scrollbar-none">
                {(
                  [
                    { id: "all", label: "ทั้งหมด", count: items.length },
                    { id: "consumable", label: "วัสดุ/น้ำยา", count: consumableCount },
                    { id: "inventory", label: "ครุภัณฑ์/ตกแต่ง", count: assetCount },
                  ] as const
                ).map((tab) => {
                  const active = typeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTypeFilter(tab.id)}
                      className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-all ${
                        active
                          ? "bg-card text-foreground shadow-[0_1px_2px_rgba(28,25,23,0.08)]"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                          active ? "bg-muted text-foreground" : "text-muted-foreground/80"
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Non-cost staff category dropdown (only shown when category legend above is hidden) */}
              {!isCostVisible && categories.length > 1 && (
                <div className="relative">
                  <select
                    aria-label="กรองตามหมวดหมู่"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="h-9 appearance-none rounded-lg border border-border bg-background pr-8 pl-3 text-xs font-medium text-foreground focus:border-[#14532D] focus:outline-none"
                  >
                    <option value="all">ทุกหมวดหมู่</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                </div>
              )}

              {usedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setConditionFilter((c) => (c === "used" ? "all" : "used"))}
                  className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    conditionFilter === "used"
                      ? "border-amber-600 bg-amber-600 text-white"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  มือสอง ({usedCount})
                </button>
              )}

              {outOfStockCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterOutOfStockOnly((v) => !v)}
                  className={`inline-flex h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    filterOutOfStockOnly
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  หมด ({outOfStockCount})
                </button>
              )}

              {lowStockCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextState = !filterLowStockOnly;
                    setFilterLowStockOnly(nextState);
                    if (nextState) {
                      setCategoryFilter("all");
                      setTypeFilter("all");
                      setSearchTerm("");
                    }
                  }}
                  className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                    filterLowStockOnly
                      ? "border-rose-600 bg-rose-600 text-white"
                      : "border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100/70 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                  }`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  ใกล้หมด ({lowStockCount})
                </button>
              )}
            </div>

            {/* Clean Search Input with Instant Clear */}
            <div className="relative w-full lg:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="ค้นหา SKU, ชื่อสินค้า, หมวดหมู่..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-9 bg-background pr-8 pl-9 text-sm"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  aria-label="ล้างคำค้นหา"
                  className="absolute top-1/2 right-2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Card Header Bar 2: Active Count + Group By + Custom-Styled Sort */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/80 bg-muted/25 px-4 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2 tabular-nums text-muted-foreground">
              <span>
                แสดง <strong className="font-semibold text-foreground">{sortedItems.length}</strong> จาก{" "}
                {items.length} รายการ
                {isCostVisible && (
                  <>
                    {" "}
                    · <strong className="font-semibold text-foreground">฿{formatMoney(filteredValuation)}</strong>
                  </>
                )}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <X className="h-3 w-3" /> ล้างตัวกรอง
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5">
                <span className="hidden text-[11px] text-muted-foreground sm:inline">จัดกลุ่ม:</span>
                <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
                  {(
                    [
                      { id: "none", label: "ปกติ" },
                      { id: "category", label: "หมวดหมู่" },
                      { id: "status", label: "สถานะ" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setGroupMode(opt.id);
                        setCollapsedGroups(new Set());
                      }}
                      className={`h-7 rounded-md px-2 text-[11px] font-medium transition-colors ${
                        groupMode === opt.id
                          ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {groupedSections && groupedSections.length > 1 && (
                  <button
                    type="button"
                    onClick={toggleAllGroups}
                    className="text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  >
                    {collapsedGroups.size >= groupedSections.length ? "กางทั้งหมด" : "พับทั้งหมด"}
                  </button>
                )}
              </div>

              <div className="inline-flex items-center gap-1">
                <div className="relative">
                  <select
                    aria-label="เรียงรายการตาม"
                    value={sortKey}
                    onChange={(e) => {
                      const next = e.target.value as SortKey;
                      setSortKey(next);
                      setSortDir(
                        next === "created_at" || next === "total_value" || next === "unit_cost"
                          ? "desc"
                          : "asc"
                      );
                    }}
                    className="h-8 appearance-none rounded-lg border border-border bg-card pr-7 pl-2.5 text-xs font-medium text-foreground focus:border-[#14532D] focus:outline-none"
                  >
                    <option value="sku">เรียง: รหัส SKU</option>
                    <option value="created_at">เรียง: วันที่เพิ่มเข้าระบบ</option>
                    <option value="name">เรียง: ชื่อ (ก–ฮ)</option>
                    <option value="category">เรียง: หมวดหมู่</option>
                    <option value="qty">เรียง: คงเหลือ</option>
                    <option value="min">เรียง: ขั้นต่ำ</option>
                    {isCostVisible && <option value="unit_cost">เรียง: ต้นทุน/หน่วย</option>}
                    {isCostVisible && <option value="total_value">เรียง: มูลค่ารวม</option>}
                    <option value="status">เรียง: สถานะ</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                </div>
                <button
                  type="button"
                  onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))}
                  title={sortDir === "asc" ? "น้อยไปมาก (กดเพื่อสลับ)" : "มากไปน้อย (กดเพื่อสลับ)"}
                  aria-label="สลับทิศทางการเรียง"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:text-foreground"
                >
                  {sortDir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDown className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Mobile Card View (< md) */}
          <div className="divide-y divide-border md:hidden">
            {groupedSections ? (
              groupedSections.map((group) => {
                const isCollapsed = collapsedGroups.has(group.key);
                return (
                  <div key={group.key}>
                    <button
                      type="button"
                      onClick={() => toggleGroupCollapsed(group.key)}
                      className="flex w-full items-center justify-between gap-2 bg-muted/55 px-3.5 py-2.5 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {isCollapsed ? (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                        )}
                        <span className={`h-2 w-2 shrink-0 rounded-full ${group.dot}`} />
                        <span className="truncate text-xs font-semibold text-foreground">{group.label}</span>
                        <span className="rounded-full bg-background px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                          {group.items.length}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                        {isCostVisible
                          ? `฿${formatMoney(group.totalValue)}`
                          : `${formatQty(group.totalUnits)} หน่วย`}
                      </span>
                    </button>
                    {!isCollapsed && (
                      <div className="divide-y divide-border">
                        {group.items.map((item) => renderMobileCard(item))}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              sortedItems.map((item) => renderMobileCard(item))
            )}

            {sortedItems.length === 0 && (
              <div className="px-4 py-12 text-center text-sm text-muted-foreground">
                ไม่พบรายการที่ตรงกับคำค้นหา
              </div>
            )}

            {sortedItems.length > 0 && (
              <div className="flex items-center justify-between bg-muted/50 px-4 py-2.5 text-xs tabular-nums">
                <span className="font-semibold text-foreground">
                  รวม {sortedItems.length} รายการ ({formatQty(filteredUnits)} หน่วย)
                </span>
                {isCostVisible && (
                  <span className="font-bold text-[#14532D] dark:text-emerald-400">
                    ฿{formatMoney(filteredValuation)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 border-b border-border bg-muted/85 backdrop-blur-xs">
                <tr className="text-left text-[11px] font-semibold tracking-wide text-muted-foreground">
                  <th className="min-w-[200px] px-3.5 py-2.5 whitespace-nowrap">
                    <div className="flex items-center gap-2.5">
                      {renderSortHeader("sku", "รหัส", "left")}
                      <span className="text-border">/</span>
                      {renderSortHeader("name", "ชื่อสินค้า", "left")}
                    </div>
                  </th>
                  <th className="w-[155px] px-2.5 py-2.5 whitespace-nowrap">
                    {renderSortHeader("category", "หมวดหมู่", "left")}
                  </th>
                  <th className="w-[82px] px-2.5 py-2.5 text-right whitespace-nowrap">
                    {renderSortHeader("qty", "คงเหลือ", "right")}
                  </th>
                  <th className="hidden w-[70px] px-2.5 py-2.5 text-right whitespace-nowrap lg:table-cell">
                    {renderSortHeader("min", "ขั้นต่ำ", "right")}
                  </th>
                  {isCostVisible && (
                    <th className="w-[104px] px-2.5 py-2.5 text-right whitespace-nowrap">
                      {renderSortHeader("unit_cost", "ต้นทุน/หน่วย", "right")}
                    </th>
                  )}
                  {isCostVisible && (
                    <th className="w-[110px] px-2.5 py-2.5 text-right whitespace-nowrap">
                      {renderSortHeader("total_value", "มูลค่ารวม", "right")}
                    </th>
                  )}
                  <th className="w-[92px] px-2.5 py-2.5 text-center whitespace-nowrap">
                    {renderSortHeader("status", "สถานะ", "center")}
                  </th>
                  <th className="w-[132px] px-3.5 py-2.5 text-right whitespace-nowrap font-semibold">
                    จัดการ
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {groupedSections
                  ? groupedSections.map((group) => {
                      const isCollapsed = collapsedGroups.has(group.key);
                      return (
                        <Fragment key={group.key}>
                          <tr
                            onClick={() => toggleGroupCollapsed(group.key)}
                            className="cursor-pointer bg-muted/50 transition-colors hover:bg-muted/75"
                          >
                            <td colSpan={2} className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                {isCollapsed ? (
                                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                                ) : (
                                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                )}
                                <span className={`h-2 w-2 rounded-full ${group.dot}`} />
                                <span className="text-xs font-semibold text-foreground">{group.label}</span>
                                <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
                                  {group.items.length} รายการ
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap text-xs font-semibold tabular-nums text-foreground">
                              {formatQty(group.totalUnits)}
                            </td>
                            <td className="hidden px-3 py-2.5 text-right text-xs text-muted-foreground lg:table-cell">—</td>
                            {isCostVisible && <td className="px-3 py-2.5" />}
                            {isCostVisible && (
                              <td className="px-3 py-2.5 text-right whitespace-nowrap text-xs font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                                ฿{formatMoney(group.totalValue)}
                              </td>
                            )}
                            <td colSpan={2} className="px-4 py-2.5 text-right text-[11px] text-muted-foreground">
                              {isCollapsed ? "คลิกเพื่อกาง" : "คลิกเพื่อพับ"}
                            </td>
                          </tr>
                          {!isCollapsed && group.items.map((item) => renderDesktopRow(item))}
                        </Fragment>
                      );
                    })
                  : sortedItems.map((item) => renderDesktopRow(item))}

                {sortedItems.length === 0 && (
                  <tr>
                    <td colSpan={isCostVisible ? 8 : 6} className="px-4 py-12 text-center text-muted-foreground">
                      ไม่พบรายการที่ตรงกับคำค้นหา
                    </td>
                  </tr>
                )}
              </tbody>
              {sortedItems.length > 0 && (
                <tfoot className="border-t-2 border-border bg-muted/55 text-xs font-semibold">
                  <tr>
                    <td colSpan={2} className="px-4 py-3 text-foreground">
                      รวมตามที่แสดง ({sortedItems.length.toLocaleString("th-TH")} รายการ)
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-foreground">
                      {formatQty(filteredUnits)}
                    </td>
                    <td className="hidden px-3 py-3 text-right text-muted-foreground lg:table-cell">—</td>
                    {isCostVisible && <td className="px-3 py-3 text-right text-muted-foreground">—</td>}
                    {isCostVisible && (
                      <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-sm font-bold text-[#14532D] dark:text-emerald-400">
                        ฿{formatMoney(filteredValuation)}
                      </td>
                    )}
                    <td colSpan={2} className="px-4 py-3 text-right text-[11px] font-normal text-muted-foreground">
                      {isCostVisible ? "มูลค่าสุทธิจากต้นทุนเฉลี่ย" : ""}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      </div>

      <datalist id="inventory-category-suggestions">
        {datalistCategories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>

      {/* Edit Modal */}
      {editingItem && (
        <ModalBackdrop
          onClose={() => handleCloseEdit()}
          dismissOnBackdrop={false}
          className="bg-black/50 backdrop-blur-xs"
        >
          <div className="my-auto w-full max-w-lg space-y-5 rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-foreground">แก้ไขรายการสินค้า / ต้นทุน</h3>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {editingItem.sku ? `${editingItem.sku} · ` : ""}
                  {editingItem.name}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseEdit}
                className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Thumbnail Upload + Condition Row */}
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-card">
                  {editImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnail สินค้า
                    <img src={editImageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-muted-foreground/50" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={editFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleThumbnailSelect("edit", e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingThumb}
                      onClick={() => editFileRef.current?.click()}
                      className="h-8 gap-1.5 bg-card text-xs"
                    >
                      {uploadingThumb ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังย่อรูป...
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-3.5 w-3.5" /> {editImageUrl ? "เปลี่ยนรูป" : "แนบรูป / ถ่ายรูป"}
                        </>
                      )}
                    </Button>
                    {editImageUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditImageUrl("")}
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-rose-600"
                      >
                        ลบรูป
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">ย่อเป็นภาพ Thumbnail อัตโนมัติ โหลดไวไม่เปลืองพื้นที่</p>
                </div>
                <div className="shrink-0 space-y-1">
                  <span className="block text-[11px] font-medium text-muted-foreground">สภาพ</span>
                  <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-[11px]">
                    {(
                      [
                        { value: "new", label: "มือหนึ่ง" },
                        { value: "used", label: "มือสอง" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEditCondition(opt.value)}
                        className={`h-7 rounded-md px-2.5 font-medium transition-colors ${
                          editCondition === opt.value
                            ? opt.value === "used"
                              ? "bg-amber-600 text-white"
                              : "bg-[#14532D] text-white dark:bg-emerald-600"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">รหัสสินค้า (SKU)</Label>
                  <Input
                    type="text"
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value)}
                    placeholder="เช่น STK-001"
                    className="h-10 font-mono text-sm uppercase"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium text-muted-foreground">
                    ประเภทคลัง
                  </Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { value: "consumable", label: "วัสดุสิ้นเปลือง/น้ำยา" },
                        { value: "inventory", label: "ครุภัณฑ์/ตกแต่ง" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setEditItemType(opt.value)}
                        className={`h-10 rounded-lg border px-2 text-xs font-medium transition-colors ${
                          editItemType === opt.value
                            ? "border-[#14532D] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  ชื่อรายการสินค้า <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-10 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">หมวดหมู่</Label>
                  <Input
                    type="text"
                    list="inventory-category-suggestions"
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="h-10 text-sm"
                    placeholder="เลือกหรือพิมพ์หมวดหมู่"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    หน่วยนับฐาน <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="h-10 text-sm"
                    placeholder="ขวด, ใบ, เครื่อง"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">หน่วยที่สั่งซื้อ</Label>
                  <Input
                    type="text"
                    value={editPurchaseUnit}
                    onChange={(e) => setEditPurchaseUnit(e.target.value)}
                    className="h-10 text-sm"
                    placeholder="แพ็ก, ลัง, ชิ้น"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">จำนวนหน่วยฐานต่อแพ็ก</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.001"
                    value={editPurchaseQty}
                    onChange={(e) => setEditPurchaseQty(e.target.value)}
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
              </div>

              {isCostVisible && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">ผู้จ่าย (Payer)</Label>
                  <Input
                    type="text"
                    maxLength={80}
                    list="inventory-payer-suggestions"
                    value={editPaidBy}
                    onChange={(e) => setEditPaidBy(e.target.value)}
                    placeholder="เช่น เอ็ม, บัญชีร้าน"
                    className="h-10 text-sm"
                  />
                </div>
              )}

              <div className={`grid gap-3 ${isCostVisible ? "grid-cols-3" : "grid-cols-2"}`}>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    คงเหลือ <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="h-10 text-sm tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">จุดสั่งซื้อขั้นต่ำ</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    disabled={editNoMin}
                    placeholder={editNoMin ? "ไม่มีขั้นต่ำ" : "เช่น 2"}
                    value={editNoMin ? "" : editMin}
                    onChange={(e) => setEditMin(e.target.value)}
                    className="h-10 text-sm tabular-nums disabled:bg-muted/60"
                  />
                </div>
                {isCostVisible && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-muted-foreground">ต้นทุน/หน่วย (฿)</Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={editCost}
                      onChange={(e) => setEditCost(e.target.value)}
                      className="h-10 text-sm tabular-nums"
                    />
                  </div>
                )}
              </div>

              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition-colors ${
                  editNoMin
                    ? "border-[#14532D]/40 bg-[#EEF5F0]/70 text-[#14532D] dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : "border-border bg-muted/40 text-foreground hover:bg-muted/70"
                }`}
              >
                <input
                  type="checkbox"
                  checked={editNoMin}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setEditNoMin(checked);
                    if (checked) {
                      setEditMin("0");
                      setEditMuted(true);
                    } else {
                      if (Number(editMin) <= 0) setEditMin("1");
                      setEditMuted(false);
                    }
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-[#14532D]"
                />
                <span>
                  <span className="block text-xs font-semibold">
                    ไม่มีขั้นต่ำต้องซื้อเพิ่ม (เช่น โต๊ะ ประตู ครุภัณฑ์ ของตกแต่ง)
                  </span>
                  <span className="mt-0.5 block text-[11px] opacity-80">
                    รายการนี้จะแสดงสถานะ &ldquo;ไม่ต้องเติม&rdquo; ไม่ขึ้นสีแดงใกล้หมด และไม่ส่งแจ้งเตือนสต๊อกต่ำ
                  </span>
                </span>
              </label>

              {!editNoMin && (
                <label
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition-colors ${
                    editMuted
                      ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                      : "border-border bg-muted/40 text-muted-foreground hover:bg-muted/70"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={editMuted}
                    onChange={(e) => setEditMuted(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-border accent-amber-600"
                  />
                  <span>
                    <span className="flex items-center gap-1 text-xs font-medium">
                      {editMuted ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}
                      ปิดแจ้งเตือน Telegram ชั่วคราวสำหรับรายการนี้
                    </span>
                    <span className="mt-0.5 block text-[11px] opacity-80">
                      ยังแสดงขั้นต่ำและสถานะใกล้หมดในตาราง แต่ไม่ส่งแจ้งเตือนเข้าแชท
                    </span>
                  </span>
                </label>
              )}

              <p className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                หากเปลี่ยนจำนวนคงเหลือ ระบบจะบันทึกเป็นรายการปรับปรุงสต๊อกในประวัติคลังให้อัตโนมัติ
              </p>

              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" onClick={handleCloseEdit} className="h-10">
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={isPending} className="h-10 gap-1.5">
                  {isPending ? (
                    "กำลังบันทึก..."
                  ) : (
                    <>
                      <Check className="h-4 w-4" /> บันทึกการแก้ไข
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {/* Create Modal */}
      {isCreateOpen && (
        <ModalBackdrop
          onClose={() => setIsCreateOpen(false)}
          dismissOnBackdrop={false}
          className="bg-black/50 backdrop-blur-xs"
        >
          <div className="my-auto w-full max-w-lg space-y-5 rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-foreground">เพิ่มรายการสินค้าใหม่</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">บันทึกเข้าแคตตาล็อกของสาขาที่เลือก</p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCreate} className="space-y-4">
              {/* Thumbnail Upload + Condition Row */}
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-card">
                  {newImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- thumbnail สินค้า
                    <img src={newImageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-muted-foreground/50" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={createFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleThumbnailSelect("create", e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingThumb}
                      onClick={() => createFileRef.current?.click()}
                      className="h-8 gap-1.5 bg-card text-xs"
                    >
                      {uploadingThumb ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังย่อรูป...
                        </>
                      ) : (
                        <>
                          <ImagePlus className="h-3.5 w-3.5" /> {newImageUrl ? "เปลี่ยนรูป" : "แนบรูป / ถ่ายรูป"}
                        </>
                      )}
                    </Button>
                    {newImageUrl && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setNewImageUrl("")}
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-rose-600"
                      >
                        ลบรูป
                      </Button>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground">ย่อเป็นภาพ Thumbnail อัตโนมัติ (ไม่บังคับ)</p>
                </div>
                <div className="shrink-0 space-y-1">
                  <span className="block text-[11px] font-medium text-muted-foreground">สภาพ</span>
                  <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-[11px]">
                    {(
                      [
                        { value: "new", label: "มือหนึ่ง" },
                        { value: "used", label: "มือสอง" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setNewCondition(opt.value)}
                        className={`h-7 rounded-md px-2.5 font-medium transition-colors ${
                          newCondition === opt.value
                            ? opt.value === "used"
                              ? "bg-amber-600 text-white"
                              : "bg-[#14532D] text-white dark:bg-emerald-600"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <Label className="text-xs font-medium text-muted-foreground">
                      รหัสสินค้า ({skuPrefixFor(newCategory, newItemType)})
                    </Label>
                    {skuManual && (
                      <button
                        type="button"
                        onClick={() => {
                          setSkuManual(false);
                          setNewSku(computeAutoSku(newCategory, newItemType));
                        }}
                        className="text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400"
                      >
                        รันอัตโนมัติ
                      </button>
                    )}
                  </div>
                  <Input
                    type="text"
                    value={newSku}
                    onChange={(e) => {
                      setSkuManual(true);
                      setNewSku(e.target.value);
                    }}
                    placeholder={computeAutoSku(newCategory, newItemType)}
                    className="h-10 font-mono text-sm uppercase"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium text-muted-foreground">ประเภทคลัง</Label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { value: "consumable", label: "วัสดุสิ้นเปลือง/น้ำยา" },
                        { value: "inventory", label: "ครุภัณฑ์/ตกแต่ง" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setNewItemType(opt.value);
                          let nextCat = newCategory;
                          if (opt.value === "inventory") {
                            setNewNoMin(true);
                            setNewMin("0");
                            setNewMuted(true);
                            if (skuPrefixFor(newCategory, "consumable") === "STK") {
                              nextCat = "ครุภัณฑ์/เครื่องใช้ไฟฟ้า";
                              setNewCategory(nextCat);
                            }
                          } else {
                            setNewNoMin(false);
                            if (Number(newMin) <= 0) setNewMin("2");
                            setNewMuted(false);
                            if (skuPrefixFor(newCategory, "inventory") !== "STK") {
                              nextCat = "น้ำยา/เคมีภัณฑ์ซัก";
                              setNewCategory(nextCat);
                            }
                          }
                          if (!skuManual) {
                            setNewSku(computeAutoSku(nextCat, opt.value));
                          }
                        }}
                        className={`h-10 rounded-lg border px-2 text-xs font-medium transition-colors ${
                          newItemType === opt.value
                            ? "border-[#14532D] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">
                  ชื่อรายการสินค้า <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="text"
                  placeholder="เช่น น้ำยาขจัดคราบ 500 มล."
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="h-10 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">หมวดหมู่</Label>
                  <Input
                    type="text"
                    list="inventory-category-suggestions"
                    value={newCategory}
                    onChange={(e) => {
                      const val = e.target.value;
                      setNewCategory(val);
                      const inferredPrefix = skuPrefixFor(val, newItemType);
                      const isNonStockPrefix =
                        inferredPrefix === "EQP" || inferredPrefix === "DEC" || inferredPrefix === "DEP";
                      const nextType: "consumable" | "inventory" = isNonStockPrefix
                        ? "inventory"
                        : newItemType;
                      if (isNonStockPrefix) {
                        setNewItemType("inventory");
                        setNewNoMin(true);
                        setNewMin("0");
                        setNewMuted(true);
                      } else if (
                        val.includes("น้ำยา") ||
                        val.includes("เคมี") ||
                        val.includes("อุปกรณ์ซัก") ||
                        val.includes("บรรจุภัณฑ์")
                      ) {
                        setNewItemType("consumable");
                      }
                      if (!skuManual) {
                        setNewSku(computeAutoSku(val, nextType));
                      }
                    }}
                    className="h-10 text-sm"
                    placeholder="เลือกหรือพิมพ์หมวดหมู่"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">
                    หน่วยนับฐาน <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    className="h-10 text-sm"
                    placeholder="ขวด, ใบ, เครื่อง"
                    required
                  />
                </div>
              </div>

              {/* Quick 1-tap category presets (syncs SKU prefix + type + no-minimum automatically) */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { label: "น้ำยา/เคมีภัณฑ์ซัก", type: "consumable", unit: "ขวด", noMin: false },
                    { label: "อุปกรณ์ซักและถนอม", type: "consumable", unit: "ชิ้น", noMin: false },
                    { label: "ครุภัณฑ์/เครื่องใช้ไฟฟ้า", type: "inventory", unit: "เครื่อง", noMin: true },
                    { label: "งานตกแต่ง/ก่อสร้างร้าน", type: "inventory", unit: "ชิ้น", noMin: true },
                    { label: "เงินมัดจำ/ประกันสถานที่", type: "inventory", unit: "สัญญา", noMin: true },
                  ] as const
                ).map((preset) => {
                  const tone = getCategoryTone(preset.label, preset.type);
                  const active = newCategory === preset.label;
                  const prefix = skuPrefixFor(preset.label, preset.type);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setNewCategory(preset.label);
                        setNewItemType(preset.type);
                        setNewNoMin(preset.noMin);
                        setNewMin(preset.noMin ? "0" : "2");
                        setNewMuted(preset.noMin);
                        setNewUnit(preset.unit);
                        if (!skuManual) {
                          setNewSku(computeAutoSku(preset.label, preset.type));
                        }
                      }}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors ${
                        active
                          ? "border-foreground/40 bg-foreground/5 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                      <span>{preset.label}</span>
                      <span className="font-mono text-[10px] opacity-65">{prefix}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">หน่วยที่สั่งซื้อ</Label>
                  <Input
                    type="text"
                    value={newPurchaseUnit}
                    onChange={(e) => setNewPurchaseUnit(e.target.value)}
                    className="h-10 text-sm"
                    placeholder="เว้นว่าง = ใช้หน่วยฐาน"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">จำนวนหน่วยฐานต่อแพ็ก</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0.001"
                    value={newPurchaseQty}
                    onChange={(e) => setNewPurchaseQty(e.target.value)}
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
              </div>

              {isCostVisible && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">ผู้จ่าย (Payer)</Label>
                  <Input
                    type="text"
                    maxLength={80}
                    list="inventory-payer-suggestions"
                    value={newPaidBy}
                    onChange={(e) => setNewPaidBy(e.target.value)}
                    placeholder="เช่น เอ็ม, บัญชีร้าน"
                    className="h-10 text-sm"
                  />
                </div>
              )}

              <div className={`grid gap-3 ${isCostVisible ? "grid-cols-3" : "grid-cols-2"}`}>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">ยอดยกมาเริ่มต้น</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">จุดสั่งซื้อขั้นต่ำ</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    disabled={newNoMin}
                    placeholder={newNoMin ? "ไม่มีขั้นต่ำ" : "เช่น 2"}
                    value={newNoMin ? "" : newMin}
                    onChange={(e) => setNewMin(e.target.value)}
                    className="h-10 text-sm tabular-nums disabled:bg-muted/60"
                  />
                </div>
                {isCostVisible && (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-muted-foreground">ต้นทุน/หน่วย (฿)</Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="any"
                      value={newCost}
                      onChange={(e) => setNewCost(e.target.value)}
                      className="h-10 text-sm tabular-nums"
                    />
                  </div>
                )}
              </div>

              <label
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm transition-colors ${
                  newNoMin
                    ? "border-[#14532D]/40 bg-[#EEF5F0]/70 text-[#14532D] dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                    : "border-border bg-muted/40 text-foreground hover:bg-muted/70"
                }`}
              >
                <input
                  type="checkbox"
                  checked={newNoMin}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setNewNoMin(checked);
                    if (checked) {
                      setNewMin("0");
                      setNewMuted(true);
                    } else {
                      if (Number(newMin) <= 0) setNewMin("1");
                      setNewMuted(false);
                    }
                  }}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-[#14532D]"
                />
                <span>
                  <span className="block text-xs font-semibold">
                    ไม่มีขั้นต่ำต้องซื้อเพิ่ม (เช่น โต๊ะ ประตู ครุภัณฑ์ ของตกแต่ง)
                  </span>
                  <span className="mt-0.5 block text-[11px] opacity-80">
                    ไม่ต้องนับสต๊อกใกล้หมดและไม่ส่งแจ้งเตือนเติมของ
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)} className="h-10">
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={isPending} className="h-10 gap-1.5">
                  {isPending ? (
                    "กำลังบันทึก..."
                  ) : (
                    <>
                      <Check className="h-4 w-4" /> เพิ่มสินค้า
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {/* Thumbnail Lightbox Modal */}
      {previewItem && previewItem.image_url && (
        <ModalBackdrop
          onClose={() => setPreviewItem(null)}
          className="bg-black/65 backdrop-blur-xs"
        >
          <div className="my-auto w-full max-w-sm space-y-3 rounded-2xl border border-border bg-card p-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  {previewItem.sku && (
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium">
                      {previewItem.sku}
                    </span>
                  )}
                  {previewItem.item_condition === "used" && (
                    <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300">
                      มือสอง
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm font-semibold text-foreground">{previewItem.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-hidden rounded-xl border border-border bg-muted/30">
              {/* eslint-disable-next-line @next/next/no-img-element -- ภาพขยายจาก Thumbnail */}
              <img
                src={previewItem.image_url}
                alt={previewItem.name}
                className="max-h-80 w-full object-contain"
              />
            </div>
          </div>
        </ModalBackdrop>
      )}
      <datalist id="inventory-payer-suggestions">
        {datalistPayers.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </InventoryShell>
  );
}
