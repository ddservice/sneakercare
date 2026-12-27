"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  PackagePlus,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  createShopService,
  updateShopService,
  uploadServiceThumbnail,
  type ShopService,
} from "@/app/actions/services";
import {
  SERVICE_CATEGORIES,
  STARTER_LUXURY_SERVICES,
  categoryLabel,
} from "@/lib/service-categories";
import {
  SERVICE_COLOR_KEYS,
  SERVICE_COLOR_PALETTE,
  getServiceColorStyle,
  resolveServiceBadge,
  type ServiceColorKey,
} from "@/lib/service-tiles";
import { ServiceTileAvatar } from "@/components/service-tile-avatar";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * ย่อและครอบรูปตัวอย่างบริการเป็นสี่เหลี่ยมจัตุรัส 320x320px (WebP ~20-40 KB)
 * ให้โหลดเร็วทันทีบน POS ทั้งมือถือและแท็บเล็ต
 */
async function compressServiceSquareThumb(file: File): Promise<File> {
  if (typeof window === "undefined") return file;
  const target = 320;
  try {
    const bitmap = await createImageBitmap(file);
    const minSide = Math.min(bitmap.width, bitmap.height);
    const sx = Math.floor((bitmap.width - minSide) / 2);
    const sy = Math.floor((bitmap.height - minSide) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, target, target);
    bitmap.close();

    const toBlob = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let blob = await toBlob("image/webp", 0.82);
    let mime = "image/webp";
    let ext = "webp";
    if (!blob || blob.size === 0 || blob.type !== "image/webp") {
      blob = await toBlob("image/jpeg", 0.84);
      mime = "image/jpeg";
      ext = "jpg";
    }
    if (!blob) return file;
    return new File([blob], `service-${Date.now()}.${ext}`, { type: mime });
  } catch {
    return file;
  }
}

export function ServiceCatalogManager({
  services,
  canManage,
}: {
  services: ShopService[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  // Form state (shared between Create & Edit mode)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingIsActive, setEditingIsActive] = useState(true);
  const [editingCode, setEditingCode] = useState<string | undefined>(undefined);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("package");
  const [price, setPrice] = useState("");
  const [badgeText, setBadgeText] = useState("");
  const [colorKey, setColorKey] = useState<ServiceColorKey | null>(null);
  const [sortOrder, setSortOrder] = useState("100");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isExpress, setIsExpress] = useState(false);
  const [staffCommissionAmount, setStaffCommissionAmount] = useState("50");
  const [uploadingImage, setUploadingImage] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  if (!canManage) return null;

  const activeCount = services.filter((s) => s.isActive).length;
  const existingCodes = new Set(services.map((s) => s.code.toLowerCase()));
  const missingStarters = STARTER_LUXURY_SERVICES.filter(
    (tpl) => !existingCodes.has(tpl.code.toLowerCase())
  );

  function resetForm() {
    setEditingId(null);
    setEditingIsActive(true);
    setEditingCode(undefined);
    setName("");
    setCategory("package");
    setPrice("");
    setBadgeText("");
    setColorKey(null);
    setSortOrder("100");
    setImageUrl(null);
    setIsExpress(false);
    setStaffCommissionAmount("50");
  }

  function startEdit(service: ShopService) {
    setEditingId(service.id);
    setEditingIsActive(service.isActive);
    setEditingCode(service.code);
    setName(service.name);
    setCategory(service.category);
    setPrice(String(service.basePrice));
    setBadgeText(service.badgeText ?? "");
    setColorKey(service.colorKey ?? null);
    setSortOrder(String(service.sortOrder ?? 100));
    setImageUrl(service.imageUrl ?? null);
    setIsExpress(Boolean(service.isExpress));
    setStaffCommissionAmount(String(service.staffCommissionAmount || 50));
  }

  async function handleImagePicked(fileList: FileList | null) {
    const picked = fileList?.[0];
    if (!picked) return;
    setUploadingImage(true);
    try {
      const optimized = await compressServiceSquareThumb(picked);
      const fd = new FormData();
      fd.set("file", optimized);
      const res = await uploadServiceThumbnail(fd);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setImageUrl(res.url);
      toast.success("อัปโหลดรูปปุ่มบริการแล้ว");
    } catch {
      toast.error("อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setUploadingImage(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("กรุณาระบุชื่อบริการ");
      return;
    }

    const numericPrice = Math.max(0, Number(price) || 0);
    const numericSort = Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 100;
    const numericStaffComm = isExpress ? Math.max(0, Number(staffCommissionAmount) || 0) : 0;

    startTransition(async () => {
      if (editingId) {
        const res = await updateShopService({
          id: editingId,
          name,
          category,
          basePrice: numericPrice,
          isActive: editingIsActive,
          imageUrl,
          badgeText: badgeText.trim() || null,
          colorKey,
          sortOrder: numericSort,
          isExpress,
          staffCommissionAmount: numericStaffComm,
        });
        if (!res.success) {
          toast.error(res.error);
          return;
        }
        toast.success("อัปเดตรายการบริการแล้ว");
        resetForm();
        router.refresh();
      } else {
        const res = await createShopService({
          name,
          category,
          basePrice: numericPrice,
          imageUrl,
          badgeText: badgeText.trim() || null,
          colorKey,
          sortOrder: numericSort,
          isExpress,
          staffCommissionAmount: numericStaffComm,
        });
        if (!res.success) {
          toast.error(res.error);
          return;
        }
        toast.success("เพิ่มรายการบริการของร้านแล้ว");
        resetForm();
        router.refresh();
      }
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

  const previewService = {
    name: name.trim() || "ตัวอย่างรายการบริการ",
    code: editingCode,
    category,
    imageUrl,
    badgeText: badgeText.trim() || null,
    colorKey,
  };
  const previewColor = getServiceColorStyle(previewService);
  const autoBadgeHint = resolveServiceBadge({
    name: name.trim() || "Package S",
    code: editingCode,
  });

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-8 gap-1.5 rounded-lg border-border bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
        จัดการบริการ ({activeCount}/{services.length})
      </Button>

      {open && (
        <ModalBackdrop
          onClose={() => {
            setOpen(false);
            resetForm();
          }}
          labelledBy="service-catalog-modal-title"
        >
          <div className="my-auto flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3 sm:px-5">
              <div>
                <h2 id="service-catalog-modal-title" className="text-base font-bold text-foreground">
                  จัดการรายการบริการหน้าร้าน POS
                </h2>
                <p className="text-xs text-muted-foreground">
                  เพิ่ม แก้ไข ตั้งสีปุ่ม ตัวย่อ (S/M/L/XL) อัปโหลดรูป และจัดลำดับการแสดงผล
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  resetForm();
                }}
                aria-label="ปิดหน้าต่างจัดการบริการ"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-5">
              {/* Create / Edit Form */}
              <form
                onSubmit={handleSave}
                className="space-y-4 rounded-xl border border-border bg-muted/25 p-3.5 sm:p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-foreground">
                    {editingId ? "แก้ไขรายการบริการ" : "เพิ่มรายการบริการใหม่"}
                  </span>
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="text-xs font-medium text-muted-foreground underline hover:text-foreground"
                    >
                      ยกเลิกการแก้ไข (กลับไปเพิ่มใหม่)
                    </button>
                  )}
                </div>

                {/* Live POS Tile Preview */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-muted-foreground">
                    ตัวอย่างหน้าตาปุ่มบนหน้า POS
                  </div>
                  <div className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-border bg-background py-2.5 pl-4 pr-3">
                    <span
                      aria-hidden="true"
                      className={`absolute inset-y-0 left-0 w-1 ${previewColor.barClass}`}
                    />
                    <ServiceTileAvatar service={previewService} />
                    <div className="min-w-0 flex-1">
                      <div className={`text-[10px] font-semibold ${previewColor.tagClass}`}>
                        {categoryLabel(category)}
                      </div>
                      <div className="truncate text-sm font-semibold text-foreground">
                        {name.trim() || "Package S — ทำความสะอาดพื้นฐาน"}
                      </div>
                      <div className="text-sm font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                        ฿{(Number(price) || 0).toLocaleString("th-TH")}
                      </div>
                    </div>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
                      <Plus className="h-4 w-4" />
                    </span>
                  </div>
                </div>

                {/* Row 1: Name, Category, Price */}
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="space-y-1 sm:col-span-5">
                    <Label htmlFor="svc-name" className="text-xs">
                      ชื่อบริการ *
                    </Label>
                    <Input
                      id="svc-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="เช่น Package S, สปากระเป๋า M"
                      className="h-9 bg-background text-sm"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-4">
                    <Label htmlFor="svc-cat" className="text-xs">
                      หมวดหมู่
                    </Label>
                    <select
                      id="svc-cat"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                    >
                      {SERVICE_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1 sm:col-span-3">
                    <Label htmlFor="svc-price" className="text-xs">
                      ราคา (฿)
                    </Label>
                    <Input
                      id="svc-price"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      placeholder="0"
                      className="h-9 bg-background text-sm tabular-nums"
                    />
                  </div>
                </div>

                {/* Express Wash / Staff Commission Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/30 px-3 py-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
                    <input
                      type="checkbox"
                      checked={isExpress}
                      onChange={(e) => setIsExpress(e.target.checked)}
                      className="h-4 w-4 rounded border-border accent-[#14532D]"
                    />
                    <span>นับเป็นงานซักด่วน (รวมยอดค่าคอมซักด่วนรายเดือนอัตโนมัติ)</span>
                  </label>
                  {isExpress && (
                    <div className="flex items-center gap-1.5">
                      <Label htmlFor="svc-express-comm" className="text-xs text-muted-foreground">
                        ค่าคอม/ชิ้น (฿)
                      </Label>
                      <Input
                        id="svc-express-comm"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={staffCommissionAmount}
                        onChange={(e) => setStaffCommissionAmount(e.target.value)}
                        className="h-8 w-24 bg-background text-xs tabular-nums"
                      />
                    </div>
                  )}
                </div>

                {/* Row 2: Badge Text + Sort Order + Image Upload */}
                <div className="grid gap-3 sm:grid-cols-12">
                  <div className="space-y-1 sm:col-span-4">
                    <Label htmlFor="svc-badge" className="text-xs">
                      ตัวย่อบนปุ่ม (ถ้าไม่มีรูป)
                    </Label>
                    <Input
                      id="svc-badge"
                      value={badgeText}
                      maxLength={6}
                      onChange={(e) => setBadgeText(e.target.value)}
                      placeholder={`อัตโนมัติ (${autoBadgeHint})`}
                      className="h-9 bg-background text-sm"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-3">
                    <Label htmlFor="svc-sort" className="text-xs">
                      ลำดับ (น้อยขึ้นก่อน)
                    </Label>
                    <Input
                      id="svc-sort"
                      type="number"
                      min={0}
                      max={9999}
                      value={sortOrder}
                      onChange={(e) => setSortOrder(e.target.value)}
                      placeholder="100"
                      className="h-9 bg-background text-sm tabular-nums"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-5">
                    <Label className="text-xs">รูปปุ่มบริการ (ไม่บังคับ)</Label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handleImagePicked(e.target.files)}
                      />
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => handleImagePicked(e.target.files)}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingImage}
                        onClick={() => galleryInputRef.current?.click()}
                        className="h-9 gap-1.5 text-xs"
                      >
                        {uploadingImage ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ImagePlus className="h-3.5 w-3.5" />
                        )}
                        เลือกรูป
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingImage}
                        onClick={() => cameraInputRef.current?.click()}
                        className="h-9 gap-1.5 text-xs"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        ถ่ายรูป
                      </Button>
                      {imageUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setImageUrl(null)}
                          className="h-9 gap-1 px-2 text-xs text-red-700 hover:bg-red-50 hover:text-red-800 dark:text-red-400 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          ลบรูป
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Row 3: Muted POS Color Picker */}
                <div className="space-y-1.5">
                  <Label className="text-xs">สีแยกประเภทปุ่ม (โทนสุภาพ POS)</Label>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setColorKey(null)}
                      className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        colorKey === null
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      อัตโนมัติ
                    </button>
                    {SERVICE_COLOR_KEYS.map((key) => {
                      const c = SERVICE_COLOR_PALETTE[key];
                      const active = colorKey === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setColorKey(key)}
                          title={c.label}
                          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors ${
                            active
                              ? "border-foreground bg-card text-foreground ring-1 ring-foreground/25"
                              : "border-border bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <span
                            className="flex h-4 w-4 items-center justify-center rounded-full"
                            style={{ backgroundColor: c.swatchHex }}
                          >
                            {active && <Check className="h-2.5 w-2.5 text-white" />}
                          </span>
                          <span className="hidden sm:inline">{c.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Form Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={pending || uploadingImage || !name.trim()}
                    className="h-9 gap-1.5 rounded-lg bg-[#14532D] px-4 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                  >
                    {pending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : editingId ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    {editingId ? "บันทึกการแก้ไข" : "เพิ่มรายการบริการ"}
                  </Button>

                  {!editingId && missingStarters.length > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={handleSeedLuxuryPack}
                      className="h-9 gap-1.5 rounded-lg border-border bg-background text-xs text-foreground hover:bg-muted"
                    >
                      <PackagePlus className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                      เพิ่มชุดสปากระเป๋า / ซ่อม / หมวก ({missingStarters.length})
                    </Button>
                  )}
                </div>
              </form>

              {/* Existing Services List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                  <span>รายการบริการทั้งหมด ({services.length})</span>
                  <span className="text-[11px] font-normal text-muted-foreground">
                    แตะ &quot;แก้ไข&quot; เพื่อเปลี่ยนรูป สี ตัวย่อ หรือราคา
                  </span>
                </div>

                {services.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    ยังไม่มีรายการบริการในกิจการนี้ — กรอกฟอร์มด้านบนหรือกดเพิ่มชุดแนะนำได้เลย
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {services.map((s) => {
                      const style = getServiceColorStyle(s);
                      const isBeingEdited = editingId === s.id;
                      return (
                        <li
                          key={s.id}
                          className={`relative flex items-center justify-between gap-2.5 overflow-hidden rounded-xl border py-2 pl-3.5 pr-2.5 transition-colors ${
                            isBeingEdited
                              ? "border-[#14532D] bg-[#EEF5F0]/70 dark:border-emerald-500 dark:bg-emerald-950/35"
                              : "border-border/80 bg-background"
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`absolute inset-y-0 left-0 w-1 ${style.barClass}`}
                          />
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <ServiceTileAvatar service={s} size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={`text-[10px] font-semibold ${style.tagClass}`}>
                                  {categoryLabel(s.category)}
                                </span>
                                <span className="text-[10px] tabular-nums text-muted-foreground">
                                  · ลำดับ {s.sortOrder ?? 100}
                                </span>
                              </div>
                              <div
                                className={`truncate text-xs font-semibold ${
                                  s.isActive
                                    ? "text-foreground"
                                    : "text-muted-foreground line-through"
                                }`}
                              >
                                {s.name}
                              </div>
                            </div>
                            <span className="shrink-0 text-xs font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                              ฿{s.basePrice.toLocaleString("th-TH")}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(s)}
                              className="flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2 text-[11px] font-medium text-foreground hover:bg-muted"
                            >
                              <Pencil className="h-3 w-3" />
                              แก้ไข
                            </button>
                            <button
                              type="button"
                              disabled={pending}
                              onClick={() => handleToggle(s)}
                              className="h-8 rounded-lg px-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              {s.isActive ? "ปิด" : "เปิด"}
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </>
  );
}
