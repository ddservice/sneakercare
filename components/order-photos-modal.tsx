"use client";

import { useRef, useState } from "react";
import { uploadOrderPhoto, removeOrderPhoto } from "@/app/actions/pos";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";
import { Camera, ImagePlus, Loader2, Trash2, X, ZoomIn } from "lucide-react";

export const MAX_PHOTOS_PER_STAGE = 8;

/**
 * ย่อรูปถ่ายจากมือถือ/กล้องในฝั่งเครื่องก่อนอัปโหลด:
 * ด้านยาวสูงสุด 1,200 px · WebP (หรือ JPEG) คุณภาพ 82% → ~120-220 KB ต่อรูป
 * คมชัดพอสำหรับตรวจคราบ/ตำหนิ และอัปโหลดไวบน 4G/5G โดยไม่ชนเพดาน 1 MB
 */
async function compressOrderPhoto(file: File): Promise<File> {
  if (typeof window === "undefined") return file;
  const maxSide = 1200;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const toBlob = (mime: string, quality: number) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    let blob = await toBlob("image/webp", 0.82);
    let mime = "image/webp";
    let ext = "webp";
    if (!blob || blob.size === 0 || blob.type !== "image/webp") {
      blob = await toBlob("image/jpeg", 0.82);
      mime = "image/jpeg";
      ext = "jpg";
    }
    if (!blob) return file;
    return new File([blob], `order-${Date.now()}.${ext}`, { type: mime });
  } catch {
    return file;
  }
}

export type OrderPhotoTarget = {
  id: string;
  order_no: string;
  customer_name: string;
  before_photos: string[];
  after_photos: string[];
};

export function OrderPhotosModal({
  order,
  initialStage = "before",
  canEdit,
  onClose,
  onPhotosChange,
}: {
  order: OrderPhotoTarget;
  initialStage?: "before" | "after";
  canEdit: boolean;
  onClose: () => void;
  onPhotosChange: (orderId: string, stage: "before" | "after", photos: string[]) => void;
}) {
  const [stage, setStage] = useState<"before" | "after">(initialStage);
  const [beforePhotos, setBeforePhotos] = useState<string[]>(order.before_photos);
  const [afterPhotos, setAfterPhotos] = useState<string[]>(order.after_photos);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const activePhotos = stage === "before" ? beforePhotos : afterPhotos;
  const remainingSlots = Math.max(0, MAX_PHOTOS_PER_STAGE - activePhotos.length);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    if (remainingSlots <= 0) {
      toast.error(`แนบครบ ${MAX_PHOTOS_PER_STAGE} รูปแล้วในขั้นตอนนี้`);
      return;
    }

    const picked = Array.from(fileList).slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      toast.info(`เลือกเกินจำนวนที่เหลือ — กำลังอัปโหลด ${picked.length} รูปแรก`);
    }

    let latestPhotos = activePhotos;
    let uploadedCount = 0;

    for (let i = 0; i < picked.length; i++) {
      setUploadProgress({ current: i + 1, total: picked.length });
      try {
        const optimized = await compressOrderPhoto(picked[i]);
        const fd = new FormData();
        fd.set("order_id", order.id);
        fd.set("stage", stage);
        fd.set("file", optimized);
        const res = await uploadOrderPhoto(fd);
        if (!res.success) {
          toast.error(res.error);
          break;
        }
        latestPhotos = res.photos;
        uploadedCount += 1;
        if (stage === "before") setBeforePhotos(res.photos);
        else setAfterPhotos(res.photos);
        onPhotosChange(order.id, stage, res.photos);
      } catch (err) {
        toast.error(errorMessage(err, "อัปโหลดรูปไม่สำเร็จ"));
        break;
      }
    }

    setUploadProgress(null);
    if (uploadedCount > 0) {
      toast.success(
        `อัปโหลดรูป${stage === "before" ? "ก่อนทำ" : "หลังทำ"}สำเร็จ ${uploadedCount} รูป (ย่อขนาดอัตโนมัติ)`
      );
    }
    if (latestPhotos.length >= MAX_PHOTOS_PER_STAGE && picked.length < fileList.length) {
      toast.info(`ครบสูงสุด ${MAX_PHOTOS_PER_STAGE} รูปต่อขั้นตอนแล้ว`);
    }
  }

  async function handleDelete(url: string) {
    setDeletingUrl(url);
    try {
      const res = await removeOrderPhoto(order.id, stage, url);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      if (stage === "before") setBeforePhotos(res.photos);
      else setAfterPhotos(res.photos);
      onPhotosChange(order.id, stage, res.photos);
      if (zoomUrl === url) setZoomUrl(null);
      toast.success("ลบรูปภาพแล้ว");
    } catch (err) {
      toast.error(errorMessage(err, "ลบรูปไม่สำเร็จ"));
    } finally {
      setDeletingUrl(null);
    }
  }

  return (
    <ModalBackdrop onClose={onClose}>
      <div className="my-auto w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-foreground">รูปภาพงาน (ก่อน / หลัง)</h3>
            <p className="truncate text-xs text-muted-foreground">
              {order.order_no} · {order.customer_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรูปภาพ"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Before / After Segmented Tabs */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => {
                setStage("before");
                setZoomUrl(null);
              }}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
                stage === "before"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              ก่อนทำ ({beforePhotos.length}/{MAX_PHOTOS_PER_STAGE})
            </button>
            <button
              type="button"
              onClick={() => {
                setStage("after");
                setZoomUrl(null);
              }}
              className={`flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
                stage === "after"
                  ? "bg-[#14532D] text-white shadow-xs dark:bg-emerald-500 dark:text-[#0C1610]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              หลังทำ ({afterPhotos.length}/{MAX_PHOTOS_PER_STAGE})
            </button>
          </div>

          {/* Upload Actions: Camera + Multi-File Gallery (44px+ touch targets) */}
          {canEdit && (
            <div className="space-y-2">
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={uploadProgress !== null}
                onChange={(e) => {
                  const files = e.target.files;
                  void handleFiles(files).finally(() => {
                    if (cameraInputRef.current) cameraInputRef.current.value = "";
                  });
                }}
              />
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={uploadProgress !== null}
                onChange={(e) => {
                  const files = e.target.files;
                  void handleFiles(files).finally(() => {
                    if (galleryInputRef.current) galleryInputRef.current.value = "";
                  });
                }}
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  disabled={uploadProgress !== null || remainingSlots <= 0}
                  onClick={() => cameraInputRef.current?.click()}
                  className="h-11 gap-2 rounded-xl bg-[#14532D] text-sm font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  {uploadProgress ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Camera className="h-4 w-4" />
                  )}
                  ถ่ายรูปจากกล้อง
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploadProgress !== null || remainingSlots <= 0}
                  onClick={() => galleryInputRef.current?.click()}
                  className="h-11 gap-2 rounded-xl text-sm font-semibold"
                >
                  <ImagePlus className="h-4 w-4" />
                  เลือกรูปหลายรูป ({remainingSlots} ที่ว่าง)
                </Button>
              </div>

              {uploadProgress ? (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-[#D5E6DA] bg-[#EEF5F0] px-3 py-2 text-xs font-medium text-[#14532D] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  กำลังย่อขนาดและอัปโหลดรูปที่ {uploadProgress.current} จาก {uploadProgress.total}...
                </div>
              ) : (
                <p className="text-center text-[11px] text-muted-foreground">
                  ระบบย่อรูปให้อัตโนมัติ (สูงสุด 1,200 px · ~150 KB/รูป) โหลดไวบนมือถือและแสดงบนลิงก์ติดตามลูกค้าทันที
                </p>
              )}
            </div>
          )}

          {/* Zoomed Image Preview */}
          {zoomUrl && (
            <div className="overflow-hidden rounded-xl border border-border bg-zinc-950">
              <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 text-xs text-zinc-200">
                <span>รูป{stage === "before" ? "ก่อนทำ" : "หลังทำ"}</span>
                <div className="flex items-center gap-2">
                  {canEdit && (
                    <button
                      type="button"
                      disabled={deletingUrl === zoomUrl}
                      onClick={() => void handleDelete(zoomUrl)}
                      className="inline-flex items-center gap-1 rounded-md bg-rose-600/90 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-600"
                    >
                      <Trash2 className="h-3 w-3" /> ลบรูปนี้
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setZoomUrl(null)}
                    className="rounded-md bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700"
                  >
                    ย่อลง
                  </button>
                </div>
              </div>
              <div className="p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={zoomUrl}
                  alt="ภาพขยาย"
                  className="mx-auto max-h-[42vh] w-auto rounded-lg object-contain"
                />
              </div>
            </div>
          )}

          {/* Photo Grid */}
          {activePhotos.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/25 px-4 py-8 text-center text-xs text-muted-foreground">
              ยังไม่มีรูป{stage === "before" ? "ก่อนทำ" : "หลังทำ"} — กดถ่ายรูปจากกล้องหรือเลือกรูปหลายรูปด้านบนได้เลย
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
              {activePhotos.map((url, idx) => (
                <div
                  key={url}
                  className={`group relative aspect-square overflow-hidden rounded-xl border bg-muted/40 ${
                    zoomUrl === url ? "border-[#14532D] ring-2 ring-[#14532D]/30" : "border-border"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setZoomUrl(zoomUrl === url ? null : url)}
                    className="h-full w-full"
                    title="แตะเพื่อขยายดู"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`รูป${stage === "before" ? "ก่อนทำ" : "หลังทำ"} ${idx + 1}`}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute right-1.5 bottom-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/55 text-white opacity-80 group-hover:opacity-100">
                      <ZoomIn className="h-3.5 w-3.5" />
                    </span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={deletingUrl === url}
                      onClick={() => void handleDelete(url)}
                      aria-label="ลบรูปภาพ"
                      className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-black/65 text-white hover:bg-rose-600"
                    >
                      {deletingUrl === url ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalBackdrop>
  );
}
