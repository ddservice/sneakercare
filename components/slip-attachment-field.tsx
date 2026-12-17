"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, ExternalLink, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toDisplayAssetUrl } from "@/lib/private-assets";

async function compressSlipImage(file: File): Promise<File> {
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

    let blob = await toBlob("image/webp", 0.8);
    let mime = "image/webp";
    let ext = "webp";
    if (!blob || blob.size === 0 || blob.type !== "image/webp") {
      blob = await toBlob("image/jpeg", 0.82);
      mime = "image/jpeg";
      ext = "jpg";
    }
    if (!blob) return file;
    return new File([blob], `slip-${Date.now()}.${ext}`, { type: mime });
  } catch {
    return file;
  }
}

export function SlipAttachmentField({
  value,
  onChange,
  onUpload,
  label = "แนบรูปสลิป / ใบเสร็จ (ไม่บังคับ)",
  disabled = false,
}: {
  value: string;
  onChange: (nextUrl: string) => void;
  onUpload: (formData: FormData) => Promise<{ success: true; url: string } | { success: false; error: string }>;
  label?: string;
  disabled?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const displayUrl = toDisplayAssetUrl(value);

  async function handlePicked(fileList: FileList | null) {
    const picked = fileList?.[0];
    if (!picked) return;
    setUploading(true);
    try {
      const optimized = await compressSlipImage(picked);
      const fd = new FormData();
      fd.set("file", optimized);
      const res = await onUpload(fd);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      onChange(res.url);
      toast.success("แนบรูปสลิป / ใบเสร็จแล้ว");
    } catch {
      toast.error("อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setUploading(false);
      if (galleryRef.current) galleryRef.current.value = "";
      if (cameraRef.current) cameraRef.current.value = "";
    }
  }

  return (
    <div className="space-y-1.5">
      <span className="block text-xs font-medium text-muted-foreground">{label}</span>
      <input
        ref={galleryRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => handlePicked(e.target.files)}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => handlePicked(e.target.files)}
      />
      <div className="flex flex-wrap items-center gap-2">
        {displayUrl && (
          <a
            href={displayUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group relative h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-muted"
            title="คลิกเปิดดูรูปเต็ม"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={displayUrl} alt="สลิป/ใบเสร็จ" className="h-full w-full object-cover" />
          </a>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => galleryRef.current?.click()}
          className="h-9 gap-1.5 text-xs"
        >
          {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
          {value ? "เปลี่ยนรูป" : "เลือกรูปสลิป"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          onClick={() => cameraRef.current?.click()}
          className="h-9 gap-1.5 text-xs"
        >
          <Camera className="h-3.5 w-3.5" />
          ถ่ายรูป
        </Button>
        {displayUrl && (
          <>
            <a
              href={displayUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#14532D] hover:bg-muted dark:text-emerald-400"
            >
              <ExternalLink className="h-3.5 w-3.5" /> เปิดดู
            </a>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled || uploading}
              onClick={() => onChange("")}
              className="h-9 gap-1 px-2 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" /> ลบ
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
