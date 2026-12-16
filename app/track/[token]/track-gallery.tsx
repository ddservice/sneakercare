"use client";

import { useState } from "react";
import { ModalBackdrop } from "@/components/modal-shell";
import { X, Camera, Check, Copy } from "lucide-react";

export function TrackPhotoGallery({
  beforePhotos,
  afterPhotos,
}: {
  beforePhotos: string[];
  afterPhotos: string[];
}) {
  const [preview, setPreview] = useState<{ url: string; label: string } | null>(null);

  if (beforePhotos.length === 0 && afterPhotos.length === 0) return null;

  return (
    <section className="rounded-2xl border border-[#E6E2D8] bg-white p-5 shadow-xs">
      <div className="mb-3 flex items-center gap-2">
        <Camera className="h-4 w-4 text-[#14532D]" />
        <h2 className="text-sm font-semibold text-[#1C1B18]">ภาพบันทึกงาน (ก่อน / หลัง)</h2>
      </div>

      <div className="space-y-4">
        {beforePhotos.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-[#6B675E]">
              ก่อนดำเนินการ ({beforePhotos.length} รูป)
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {beforePhotos.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setPreview({ url, label: `ก่อนดำเนินการ · รูปที่ ${idx + 1}` })}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-[#E6E2D8] bg-[#F7F6F2] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`ภาพก่อนดำเนินการ ${idx + 1}`}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {afterPhotos.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-[#14532D]">
              หลังดำเนินการเสร็จสิ้น ({afterPhotos.length} รูป)
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {afterPhotos.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => setPreview({ url, label: `หลังดำเนินการ · รูปที่ ${idx + 1}` })}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-[#D5E6DA] bg-[#EEF5F0] focus:outline-none focus:ring-2 focus:ring-[#14532D]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`ภาพหลังดำเนินการ ${idx + 1}`}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {preview && (
        <ModalBackdrop onClose={() => setPreview(null)}>
          <div className="my-auto w-full max-w-xl overflow-hidden rounded-2xl border border-[#E6E2D8] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E6E2D8] px-4 py-3">
              <span className="text-sm font-semibold text-[#1C1B18]">{preview.label}</span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="ปิดรูปภาพ"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#6B675E] hover:bg-[#F7F6F2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-[#1C1B18] p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={preview.url}
                alt={preview.label}
                className="mx-auto max-h-[72vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </ModalBackdrop>
      )}
    </section>
  );
}

export function CopyPromptPayButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard fallback ignored silently
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E6E2D8] bg-[#F7F6F2] px-3 text-xs font-medium text-[#1C1B18] transition-colors hover:bg-[#ECE8DD]"
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-[#14532D]" /> คัดลอกแล้ว
        </>
      ) : (
        <>
          <Copy className="h-3.5 w-3.5 text-[#6B675E]" /> คัดลอกพร้อมเพย์
        </>
      )}
    </button>
  );
}
