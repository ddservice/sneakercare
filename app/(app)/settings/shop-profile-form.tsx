"use client";

import { useRef, useState, useTransition } from "react";
import {
  updateShopProfile,
  uploadShopAsset,
  type ShopProfile,
} from "@/app/actions/shop-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Building2, Image as ImageIcon, Landmark, Loader2, QrCode, Save, Trash2, Upload } from "lucide-react";
import { errorMessage } from "@/lib/errors";

type AssetKind = "logo" | "signature" | "stamp";

const ASSET_META: Record<AssetKind, { label: string; field: "logoUrl" | "signatureUrl" | "stampUrl" }> = {
  logo: { label: "โลโก้ร้าน", field: "logoUrl" },
  signature: { label: "ลายเซ็นดิจิทัล", field: "signatureUrl" },
  stamp: { label: "ตราประทับบริษัท", field: "stampUrl" },
};

const MAX_UPLOAD_BYTES = 900 * 1024; // ต่ำกว่าลิมิต Nginx 1 MB เสมอ

async function optimizeImageForUpload(file: File): Promise<File> {
  if (file.size <= MAX_UPLOAD_BYTES) {
    return file;
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("อ่านไฟล์รูปไม่สำเร็จ"));
      el.src = url;
    });
    const maxDim = 900;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    const outType = file.type === "image/png" ? "image/png" : "image/webp";
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outType, 0.88)
    );
    if (!blob) return file;
    if (blob.size > MAX_UPLOAD_BYTES && outType === "image/png") {
      // ถ้า PNG พื้นใสยังเกิน 900 KB ให้แปลงเป็น WebP ซึ่งยังรองรับพื้นใสและเล็กกว่ามาก
      const webp = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/webp", 0.85)
      );
      if (webp) return new File([webp], "asset.webp", { type: "image/webp" });
    }
    const ext = outType === "image/png" ? "png" : "webp";
    return new File([blob], `asset.${ext}`, { type: outType });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ShopProfileForm({ initialProfile }: { initialProfile: ShopProfile }) {
  const [profile, setProfile] = useState<ShopProfile>(initialProfile);
  const [isPending, startTransition] = useTransition();
  const [uploadingKind, setUploadingKind] = useState<AssetKind | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const signatureInputRef = useRef<HTMLInputElement>(null);
  const stampInputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await updateShopProfile(profile);
        toast.success("บันทึกข้อมูลร้านและหัวบิลเรียบร้อยแล้ว");
      } catch (err) {
        toast.error(errorMessage(err, "เกิดข้อผิดพลาดในการบันทึก"));
      }
    });
  }

  async function handleFileUpload(kind: AssetKind, rawFile: File | undefined) {
    if (!rawFile) return;
    if (rawFile.size > 10 * 1024 * 1024) {
      toast.error("ขนาดไฟล์ต้นฉบับต้องไม่เกิน 10 MB");
      return;
    }

    setUploadingKind(kind);
    try {
      const file = await optimizeImageForUpload(rawFile);
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error("ไฟล์ยังมีขนาดใหญ่เกินไป กรุณาลดขนาดภาพให้ต่ำกว่า 900 KB");
        return;
      }
      const fd = new FormData();
      fd.set("kind", kind);
      fd.set("file", file);
      const res = await uploadShopAsset(fd);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      const field = ASSET_META[kind].field;
      setProfile((prev) => ({ ...prev, [field]: res.url }));
      toast.success(`อัปโหลด${ASSET_META[kind].label}เรียบร้อยแล้ว`);
    } catch (err) {
      toast.error(errorMessage(err, "อัปโหลดรูปภาพไม่สำเร็จ"));
    } finally {
      setUploadingKind(null);
    }
  }

  function handleClearAsset(kind: AssetKind) {
    const field = ASSET_META[kind].field;
    setProfile((prev) => ({ ...prev, [field]: "" }));
    startTransition(async () => {
      try {
        await updateShopProfile({ [field]: "" });
        toast.success(`ลบ${ASSET_META[kind].label}เรียบร้อยแล้ว`);
      } catch (err) {
        toast.error(errorMessage(err, "ลบรูปภาพไม่สำเร็จ"));
      }
    });
  }

  return (
    <Card className="border-border shadow-xs">
      <CardHeader className="border-b border-border pb-4">
        <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
          <Building2 className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
          ข้อมูลร้าน &amp; หัวบิลเอกสาร (Shop Branding &amp; Tax Profile)
        </CardTitle>
        <CardDescription className="text-xs">
          กำหนดโลโก้ ชื่อร้าน ที่อยู่ เลขผู้เสียภาษี และ PromptPay ที่จะแสดงบนหัวใบเสร็จ ใบวางบิล และใบกำกับภาษี
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Logo Upload & Preview */}
          <div className="flex flex-wrap items-center gap-5 rounded-xl border border-border bg-muted/35 p-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-white p-1.5 shadow-2xs">
              {profile.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- ใช้ในเอกสาร A4 ที่สั่งพิมพ์
                <img
                  src={profile.logoUrl}
                  alt="Shop Logo"
                  className="h-full w-full object-contain"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />
              ) : (
                <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
              )}
            </div>

            <div className="min-w-[220px] flex-1 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    void handleFileUpload("logo", e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingKind !== null}
                  onClick={() => logoInputRef.current?.click()}
                  className="h-9 gap-1.5 bg-card text-xs font-medium"
                >
                  {uploadingKind === "logo" ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> กำลังอัปโหลด...
                    </>
                  ) : (
                    <>
                      <Upload className="h-3.5 w-3.5" /> อัปโหลดโลโก้ร้าน
                    </>
                  )}
                </Button>
                {profile.logoUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isPending || uploadingKind !== null}
                    onClick={() => handleClearAsset("logo")}
                    className="h-9 gap-1 text-xs text-muted-foreground hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> ลบโลโก้
                  </Button>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-medium text-muted-foreground">
                  หรือวาง URL รูปโลโก้โดยตรง
                </Label>
                <Input
                  value={profile.logoUrl}
                  onChange={(e) => setProfile({ ...profile, logoUrl: e.target.value })}
                  placeholder="https://.../logo.png"
                  className="h-9 bg-card text-xs"
                />
              </div>
              <p className="text-[11px] text-muted-foreground">
                รองรับไฟล์ PNG, JPG, WebP, SVG ขนาดไม่เกิน 2 MB (แนะนำพื้นหลังโปร่งใสหรือสีขาว) · เก็บแยกตามกิจการ/สาขาที่เลือก
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-medium text-foreground">
                ชื่อร้าน / ชื่อบริษัท (ตามทะเบียนพาณิชย์/นิติบุคคล) <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                placeholder="เช่น บริษัท รวยรับทรัพย์168 จำกัด หรือ ชื่อร้าน/กิจการของคุณ"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-foreground">
                เลขประจำตัวผู้เสียภาษี (Tax ID 13 หลัก) <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={profile.taxId}
                onChange={(e) => setProfile({ ...profile, taxId: e.target.value })}
                placeholder="เลข 13 หลัก เช่น 0505568021002"
                className="h-9 font-mono text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-foreground">เบอร์โทรศัพท์ร้าน</Label>
              <Input
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                placeholder="เช่น 052-010-120"
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs font-medium text-foreground">
                ที่อยู่สาขา / สำนักงานใหญ่ (ที่ระบุในหัวบิลและใบกำกับภาษี) <span className="text-rose-500">*</span>
              </Label>
              <Input
                value={profile.address}
                onChange={(e) => setProfile({ ...profile, address: e.target.value })}
                placeholder="เลขที่ อาคาร ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <QrCode className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                PromptPay ID สำหรับรับเงิน (เบอร์โทร หรือ เลขผู้เสียภาษี 13 หลัก)
              </Label>
              <Input
                value={profile.promptPayId}
                onChange={(e) => setProfile({ ...profile, promptPayId: e.target.value })}
                placeholder="0505568021002 หรือ 0812345678"
                className="h-9 font-mono text-xs"
              />
              <p className="text-[11px] text-muted-foreground">
                ระบบจะนำ PromptPay ID นี้ไปสร้าง QR Code ล็อกยอดเงินอัตโนมัติในหน้า POS, คิวงาน, หน้าติดตามลูกค้า และใบแจ้งหนี้
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-4 sm:col-span-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Landmark className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                ข้อมูลบัญชีธนาคารรับเงิน (แสดงคู่กับ QR Code และใบเสร็จ)
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">ชื่อธนาคาร</Label>
                  <Input
                    value={profile.bankName}
                    onChange={(e) => setProfile({ ...profile, bankName: e.target.value })}
                    placeholder="เช่น ธนาคารกสิกรไทย"
                    className="h-9 bg-card text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">สาขาธนาคาร</Label>
                  <Input
                    value={profile.bankBranch}
                    onChange={(e) => setProfile({ ...profile, bankBranch: e.target.value })}
                    placeholder="เช่น สาขาบิ๊กซี เชียงใหม่ 2 (แยกศาลเด็ก)"
                    className="h-9 bg-card text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">เลขที่บัญชี</Label>
                  <Input
                    value={profile.bankAccountNo}
                    onChange={(e) => setProfile({ ...profile, bankAccountNo: e.target.value })}
                    placeholder="เช่น 244-1-93541-5"
                    className="h-9 bg-card font-mono text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">ชื่อบัญชี</Label>
                  <Input
                    value={profile.bankAccountName}
                    onChange={(e) => setProfile({ ...profile, bankAccountName: e.target.value })}
                    placeholder="เช่น บจก. ซักเกิบ กรุ๊ป"
                    className="h-9 bg-card text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-muted/35 p-4 sm:col-span-2">
              <p className="text-xs font-semibold text-foreground">จดทะเบียนภาษีมูลค่าเพิ่ม (VAT)</p>
              <p className="text-[11px] text-muted-foreground">
                ตั้งต่อสาขาในการ์ด “สาขาและเวลาเปิดร้าน” ด้านล่าง — แต่ละสาขาเป็นคนละนิติบุคคล
                หน้าออกเอกสารใช้สาขาที่เลือกที่หัวเว็บ
              </p>
            </div>

            {/* Signature & Stamp Upload */}
            <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-4 sm:col-span-2">
              <div className="text-xs font-semibold text-foreground">ลายเซ็นและตราประทับบนหนังสือรับรอง 50 ทวิ</div>
              <p className="text-[11px] text-muted-foreground">
                อัปโหลดภาพพื้นโปร่งใสหรือวาง URL เพื่อประทับฝั่งผู้มีหน้าที่หักภาษีอัตโนมัติตอนพิมพ์เอกสาร
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-medium text-foreground">ชื่อผู้มีอำนาจลงนาม</Label>
                  <Input
                    value={profile.signatoryName}
                    onChange={(e) => setProfile({ ...profile, signatoryName: e.target.value })}
                    placeholder="เช่น ชื่อ-นามสกุล ผู้จัดการ"
                    className="h-9 bg-card text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-medium text-foreground">ลายเซ็นดิจิทัล</Label>
                    <input
                      ref={signatureInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleFileUpload("signature", e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingKind !== null}
                      onClick={() => signatureInputRef.current?.click()}
                      className="h-7 gap-1 bg-card px-2 text-[11px]"
                    >
                      {uploadingKind === "signature" ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      อัปโหลด
                    </Button>
                  </div>
                  <Input
                    value={profile.signatureUrl}
                    onChange={(e) => setProfile({ ...profile, signatureUrl: e.target.value })}
                    placeholder="https://.../signature.png"
                    className="h-9 bg-card text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label className="text-xs font-medium text-foreground">ตราประทับบริษัท</Label>
                    <input
                      ref={stampInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleFileUpload("stamp", e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingKind !== null}
                      onClick={() => stampInputRef.current?.click()}
                      className="h-7 gap-1 bg-card px-2 text-[11px]"
                    >
                      {uploadingKind === "stamp" ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Upload className="h-3 w-3" />
                      )}
                      อัปโหลด
                    </Button>
                  </div>
                  <Input
                    value={profile.stampUrl}
                    onChange={(e) => setProfile({ ...profile, stampUrl: e.target.value })}
                    placeholder="https://.../stamp.png"
                    className="h-9 bg-card text-xs"
                  />
                </div>
              </div>

              {(profile.signatureUrl || profile.stampUrl) && (
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  {profile.signatureUrl ? (
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- ลายเซ็นสำหรับพิมพ์เอกสาร */}
                      <img
                        src={profile.signatureUrl}
                        alt="ลายเซ็น"
                        className="h-12 max-w-[160px] rounded border border-border bg-white p-1 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => handleClearAsset("signature")}
                        className="text-[11px] text-muted-foreground hover:text-rose-600"
                        title="ลบลายเซ็น"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                  {profile.stampUrl ? (
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- ตราประทับสำหรับพิมพ์เอกสาร */}
                      <img
                        src={profile.stampUrl}
                        alt="ตราประทับ"
                        className="h-16 w-16 rounded border border-border bg-white p-1 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => handleClearAsset("stamp")}
                        className="text-[11px] text-muted-foreground hover:text-rose-600"
                        title="ลบตราประทับ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button
              type="submit"
              disabled={isPending || uploadingKind !== null}
              className="h-10 gap-2 bg-[#14532D] px-6 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Save className="h-4 w-4" />
              {isPending ? "กำลังบันทึก..." : "บันทึกข้อมูลร้าน & หัวบิล"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
