"use client";

import { useState, useTransition, useRef, useMemo, useEffect } from "react";
import QRCode from "qrcode";
import { newRequestId } from "@/lib/idempotency";
import {
  createServiceOrder,
  updateOrderStatus,
  uploadOrderPhoto,
  removeOrderPhoto,
} from "@/app/actions/pos";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Pagination } from "@/components/pagination";
import { rangeLabel, type PageInfo } from "@/lib/pagination";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errors";
import { localYmd } from "@/lib/local-date";
import { ServiceCatalogManager } from "@/components/service-catalog-manager";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import type { ShopService } from "@/app/actions/services";
import {
  ITEM_TYPES,
  categoryLabel,
  encodeItemModel,
  getItemTypeConfig,
  parseItemModel,
  type ItemTypeKey,
} from "@/lib/service-categories";
import {
  Sparkles,
  Plus,
  Trash2,
  Phone,
  User,
  Footprints,
  ShoppingBag,
  Crown,
  Tag,
  Clock,
  CheckCircle2,
  Receipt,
  Search,
  Calendar,
  Banknote,
  Smartphone,
  CreditCard,
  Hourglass,
  PackageCheck,
  Camera,
  Share2,
  Copy,
  Check,
  ExternalLink,
  X,
  Loader2,
} from "lucide-react";

export type OrderItem = {
  id: string;
  order_no: string;
  public_token: string | null;
  customer_name: string;
  customer_phone: string;
  shoe_brand: string | null;
  shoe_model: string | null;
  shoe_color: string | null;
  shoe_size: string;
  status: "received" | "in_progress" | "ready" | "delivered" | "cancelled";
  payment_method: "cash" | "transfer" | "credit" | "unpaid";
  gross_amount: number;
  discount_amount: number;
  net_amount: number;
  received_at: string;
  notes: string | null;
  before_photos: string[];
  after_photos: string[];
};

const MAX_PHOTOS_PER_STAGE = 6;

async function compressOrderPhoto(file: File): Promise<File> {
  if (typeof window === "undefined") return file;
  const maxSide = 1000;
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

const LEGACY_T1_SERVICES: ShopService[] = [
  { id: "pkg_s", name: "Package S — ทำความสะอาดพื้นฐาน", category: "package", code: "pkg_s", basePrice: 200, isActive: true },
  { id: "pkg_m", name: "Package M — ทำความสะอาดมาตรฐาน", category: "package", code: "pkg_m", basePrice: 400, isActive: true },
  { id: "pkg_l", name: "Package L — สปาแบบพรีเมียม", category: "package", code: "pkg_l", basePrice: 600, isActive: true },
  { id: "pkg_xl", name: "Package XL — บูรณะฟูลเซ็ตครบวงจร", category: "package", code: "pkg_xl", basePrice: 800, isActive: true },
  { id: "bag_spa_s", name: "สปากระเป๋า Size S / Mini", category: "bag_spa", code: "bag_spa_s", basePrice: 1200, isActive: true },
  { id: "bag_spa_m", name: "สปากระเป๋า Size M", category: "bag_spa", code: "bag_spa_m", basePrice: 1800, isActive: true },
  { id: "bag_repair_edge", name: "ซ่อมขอบยาแนว / เก็บสีมุมกระเป๋า", category: "bag_repair", code: "bag_repair_edge", basePrice: 1500, isActive: true },
  { id: "hat_spa", name: "สปาหมวก + ดัดทรง + ขจัดคราบเหงื่อ", category: "hat_care", code: "hat_spa", basePrice: 350, isActive: true },
  { id: "slg_spa", name: "สปาเครื่องหนัง / แบรนด์เนมขนาดเล็ก", category: "brandname", code: "slg_spa", basePrice: 800, isActive: true },
  { id: "opt_express", name: "บริการเสริม: ซักด่วน", category: "addon", code: "opt_express", basePrice: 100, isActive: true },
  { id: "opt_unyellow", name: "บริการเสริม: แก้เหลือง", category: "addon", code: "opt_unyellow", basePrice: 150, isActive: true },
  { id: "opt_deepclean", name: "บริการเสริม: ซักละเอียด + ฆ่าเชื้อ", category: "addon", code: "opt_deepclean", basePrice: 100, isActive: true },
  { id: "opt_waterproof", name: "บริการเสริม: เคลือบสเปรย์กันน้ำนาโน", category: "addon", code: "opt_waterproof", basePrice: 100, isActive: true },
  { id: "opt_repair", name: "บริการเสริม: ซ่อมพื้น / ติดกาว", category: "addon", code: "opt_repair", basePrice: 200, isActive: true },
  { id: "opt_repaint", name: "บริการเสริม: ทำสี / Repaint", category: "addon", code: "opt_repaint", basePrice: 350, isActive: true },
];

const ITEM_TYPE_ICONS: Record<ItemTypeKey, React.ElementType> = {
  shoes: Footprints,
  bag: ShoppingBag,
  hat: Tag,
  brandname: Crown,
};

const STATUS_CONFIG = {
  received: {
    label: "รับงานแล้ว",
    color: "bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/50",
  },
  in_progress: {
    label: "กำลังดำเนินการ",
    color: "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50",
  },
  ready: {
    label: "พร้อมส่งมอบ",
    color: "bg-[#EEF5F0] text-[#14532D] border-[#D5E6DA] dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/50",
  },
  delivered: {
    label: "ส่งมอบแล้ว",
    color: "bg-muted text-muted-foreground border-border",
  },
  cancelled: {
    label: "ยกเลิก",
    color: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50",
  },
};

const PAYMENT_LABEL: Record<OrderItem["payment_method"], string> = {
  cash: "เงินสด",
  transfer: "โอนเงิน",
  credit: "บัตรเครดิต",
  unpaid: "จ่ายตอนรับ",
};

type PaymentMethod = "cash" | "transfer" | "credit" | "unpaid";

export function PosClient({
  initialOrders,
  pageInfo,
  services,
  canManageServices,
  allowLegacyCatalog = false,
}: {
  initialOrders: OrderItem[];
  pageInfo: PageInfo;
  services: ShopService[];
  canManageServices: boolean;
  allowLegacyCatalog?: boolean;
}) {
  const orderRequestId = useRef(newRequestId());
  const orderForm = useRef<HTMLFormElement>(null);
  const allowFormReset = useRef(false);

  const catalog = useMemo(() => {
    const source = services.length > 0 ? services : allowLegacyCatalog ? LEGACY_T1_SERVICES : [];
    return source
      .filter((s) => s.isActive)
      .map((s) => ({
        id: s.id,
        name: s.name,
        price: s.basePrice,
        category: s.category,
      }));
  }, [services, allowLegacyCatalog]);

  const [orders, setOrders] = useState<OrderItem[]>(initialOrders);
  const [itemType, setItemType] = useState<ItemTypeKey>("shoes");
  const [selectedBrand, setSelectedBrand] = useState("Nike");
  const [customBrand, setCustomBrand] = useState("");
  const [selectedSize, setSelectedSize] = useState("8");
  const [serviceCatFilter, setServiceCatFilter] = useState<string>("all");

  const [selectedServices, setSelectedServices] = useState<{ id: string; name: string; price: number }[]>(() =>
    catalog.slice(0, 1)
  );
  const [discount, setDiscount] = useState<number>(0);
  const [customServiceName, setCustomServiceName] = useState("");
  const [customServicePrice, setCustomServicePrice] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isPending, startTransition] = useTransition();
  const [receivedDate, setReceivedDate] = useState(() => localYmd());
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    orderId: string;
    orderNo: string;
    stage: "before" | "after";
    url: string;
  } | null>(null);
  const [shareOrder, setShareOrder] = useState<OrderItem | null>(null);
  const [shareQr, setShareQr] = useState<{ token: string; dataUrl: string } | null>(null);
  const [copiedMode, setCopiedMode] = useState<"link" | "msg" | null>(null);

  useEffect(() => {
    const token = shareOrder?.public_token;
    if (!token || typeof window === "undefined") return;
    let active = true;
    const trackUrl = `${window.location.origin}/track/${token}`;
    QRCode.toDataURL(trackUrl, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1C1B18", light: "#FFFFFF" },
    })
      .then((dataUrl) => {
        if (active) setShareQr({ token, dataUrl });
      })
      .catch(() => {
        if (active) setShareQr(null);
      });
    return () => {
      active = false;
    };
  }, [shareOrder?.public_token]);

  const shareQrUrl =
    shareQr && shareOrder?.public_token === shareQr.token ? shareQr.dataUrl : null;

  const itemCfg = getItemTypeConfig(itemType);
  const effectiveBrand = selectedBrand === "อื่นๆ" && customBrand.trim() ? customBrand.trim() : selectedBrand;

  // Categories actually present in catalog
  const availableCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const s of catalog) {
      if (!seen.has(s.category)) {
        seen.add(s.category);
        list.push(s.category);
      }
    }
    return list;
  }, [catalog]);

  const visibleCatalog = useMemo(() => {
    if (serviceCatFilter === "all") return catalog;
    if (serviceCatFilter === "recommended") {
      const matched = catalog.filter((s) => itemCfg.serviceCategories.includes(s.category));
      return matched.length > 0 ? matched : catalog;
    }
    return catalog.filter((s) => s.category === serviceCatFilter);
  }, [catalog, serviceCatFilter, itemCfg.serviceCategories]);

  function handleSelectItemType(next: ItemTypeKey) {
    setItemType(next);
    const nextCfg = getItemTypeConfig(next);
    setSelectedBrand(nextCfg.defaultBrand);
    setCustomBrand("");
    setSelectedSize(nextCfg.defaultSize);
    setServiceCatFilter("recommended");
  }

  // Price calculations
  const grossAmount = selectedServices.reduce((sum, s) => sum + s.price, 0);
  const netAmount = Math.max(0, grossAmount - discount);

  function toggleService(service: { id: string; name: string; price: number }) {
    if (selectedServices.some((s) => s.id === service.id)) {
      setSelectedServices(selectedServices.filter((s) => s.id !== service.id));
    } else {
      setSelectedServices([...selectedServices, service]);
    }
  }

  function addCustomService() {
    if (!customServiceName.trim()) return;
    const newService = {
      id: `custom-${Date.now()}`,
      name: customServiceName.trim(),
      price: Number(customServicePrice) || 0,
    };
    setSelectedServices([...selectedServices, newService]);
    setCustomServiceName("");
    setCustomServicePrice(0);
  }

  function removeService(id: string) {
    setSelectedServices(selectedServices.filter((s) => s.id !== id));
  }

  async function handleSubmitOrder(formData: FormData) {
    startTransition(async () => {
      const rawModel = String(formData.get("shoe_model") ?? "");
      const encodedModel = encodeItemModel(itemType, rawModel);

      formData.set("request_id", orderRequestId.current);
      formData.set("shoe_brand", effectiveBrand);
      formData.set("shoe_model", encodedModel);
      formData.set("shoe_size", selectedSize);
      formData.set("gross_amount", String(grossAmount));
      formData.set("discount_amount", String(discount));
      formData.set("net_amount", String(netAmount));
      formData.set("payment_method", paymentMethod);
      formData.set("received_date", receivedDate);
      if (paymentMethod === "cash") {
        formData.set("cash_amount", String(netAmount));
        formData.set("transfer_amount", "0");
      } else if (paymentMethod === "transfer") {
        formData.set("cash_amount", "0");
        formData.set("transfer_amount", String(netAmount));
      }

      selectedServices.forEach((s) => {
        formData.append("service_items", JSON.stringify(s));
      });

      const res = await createServiceOrder(undefined, formData);
      if (res?.success) {
        orderRequestId.current = newRequestId();
        allowFormReset.current = true;
        orderForm.current?.reset();
        allowFormReset.current = false;
      }
      if (res?.error) {
        toast.error(res.error);
      } else if (res?.success) {
        toast.success(
          res.postedToBooks
            ? `บันทึกรับงานและลงยอดขายแล้ว ${res.orderNo} — อย่ากรอกงานนี้ซ้ำที่ยอดขายรายวัน`
            : `บันทึกรับงานสำเร็จ ${res.orderNo} (ยังไม่ลงบัญชี จนกว่าจะเลือกชำระ)`
        );
        setSelectedServices(catalog.slice(0, 1));
        setDiscount(0);
        setCustomBrand("");
        const newOrder: OrderItem = {
          id: res.orderId!,
          order_no: res.orderNo!,
          public_token: res.publicToken ?? null,
          customer_name: String(formData.get("customer_name") ?? ""),
          customer_phone: String(formData.get("customer_phone") ?? ""),
          shoe_brand: effectiveBrand,
          shoe_model: encodedModel,
          shoe_color: String(formData.get("shoe_color") ?? ""),
          shoe_size: selectedSize,
          status: "received",
          payment_method: paymentMethod,
          gross_amount: grossAmount,
          discount_amount: discount,
          net_amount: netAmount,
          received_at: receivedDate,
          notes: String(formData.get("notes") ?? ""),
          before_photos: [],
          after_photos: [],
        };
        setOrders([newOrder, ...orders]);
      }
    });
  }

  async function handlePhotoUpload(orderId: string, stage: "before" | "after", file: File | undefined) {
    if (!file) return;
    const key = `${orderId}:${stage}`;
    setUploadingKey(key);
    try {
      const optimized = await compressOrderPhoto(file);
      const fd = new FormData();
      fd.set("order_id", orderId);
      fd.set("stage", stage);
      fd.set("file", optimized);
      const res = await uploadOrderPhoto(fd);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? stage === "before"
              ? { ...o, before_photos: res.photos }
              : { ...o, after_photos: res.photos }
            : o
        )
      );
      toast.success(stage === "before" ? "อัปโหลดรูปก่อนทำแล้ว" : "อัปโหลดรูปหลังทำแล้ว");
    } catch (err) {
      toast.error(errorMessage(err, "อัปโหลดรูปไม่สำเร็จ"));
    } finally {
      setUploadingKey(null);
    }
  }

  async function handlePhotoDelete(orderId: string, stage: "before" | "after", url: string) {
    try {
      const res = await removeOrderPhoto(orderId, stage, url);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? stage === "before"
              ? { ...o, before_photos: res.photos }
              : { ...o, after_photos: res.photos }
            : o
        )
      );
      setLightbox(null);
      toast.success("ลบรูปภาพแล้ว");
    } catch (err) {
      toast.error(errorMessage(err, "ลบรูปไม่สำเร็จ"));
    }
  }

  async function copyTracking(order: OrderItem, mode: "link" | "msg") {
    if (!order.public_token || typeof window === "undefined") return;
    const url = `${window.location.origin}/track/${order.public_token}`;
    const textToCopy =
      mode === "link"
        ? url
        : `ใบรับงานเลขที่ ${order.order_no} (${order.customer_name})\nตรวจสอบสถานะงานและภาพก่อน-หลังได้ที่ลิงก์นี้ครับ:\n${url}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedMode(mode);
      toast.success(mode === "link" ? "คัดลอกลิงก์ติดตามแล้ว" : "คัดลอกข้อความสำหรับส่งลูกค้าแล้ว");
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      toast.error("ไม่สามารถคัดลอกได้ กรุณาคัดลอกลิงก์ด้วยตนเอง");
    }
  }

  async function handleStatusChange(orderId: string, newStatus: "received" | "in_progress" | "ready" | "delivered") {
    try {
      const result = await updateOrderStatus(orderId, newStatus);
      toast.success("อัปเดตสถานะสำเร็จ");
      if (result.accountingReview) {
        toast.warning("ยกเลิกงานแล้ว แต่ยังไม่คืนเงินหรือกลับยอดขาย กรุณาบันทึกการคืนเงินจริงและส่งหลักฐานให้สำนักงานบัญชี");
      }
      setOrders(orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o)));
    } catch (err) {
      toast.error(errorMessage(err, "เกิดข้อผิดพลาด"));
    }
  }

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = filterStatus === "all" || o.status === filterStatus;
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      term === "" ||
      o.order_no.toLowerCase().includes(term) ||
      o.customer_name.toLowerCase().includes(term) ||
      o.customer_phone.includes(searchTerm) ||
      (o.shoe_brand && o.shoe_brand.toLowerCase().includes(term)) ||
      (o.shoe_model && o.shoe_model.toLowerCase().includes(term));
    return matchesStatus && matchesSearch;
  });

  const ItemIcon = ITEM_TYPE_ICONS[itemType];

  return (
    <div className="space-y-5">
      <PageHeader
        title="รับงานบริการ"
        description="รองรับงานดูแลรองเท้า สปากระเป๋า ซ่อมกระเป๋า หมวก และสินค้าแบรนด์เนม — เลือกชำระแล้วระบบลงยอดขายให้อัตโนมัติ"
      />
      <PosNav />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* ── LEFT COLUMN: POS RECEIVING FORM (7 COLS) ── */}
        <div className="lg:col-span-7">
          <Card className="border-border">
            <CardHeader className="border-b border-border bg-muted/40 pb-4">
              <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
                <ItemIcon className="h-4.5 w-4.5 text-[#14532D] dark:text-emerald-400" />
                ใบรับงานบริการใหม่
              </CardTitle>
              <CardDescription className="text-xs">
                เลือกประเภทสิ่งของ กรอกข้อมูลลูกค้า และแตะเลือกรายการบริการ
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 sm:p-6">
              <form
                ref={orderForm}
                onReset={(event) => {
                  if (!allowFormReset.current) event.preventDefault();
                }}
                action={handleSubmitOrder}
                className="space-y-6"
              >
                {/* 1. Customer & Date */}
                <div className="space-y-3">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground">
                    <User className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> 1. ข้อมูลลูกค้าและวันที่รับงาน
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="customer_name" className="text-xs font-medium">
                        ชื่อลูกค้า <span className="text-rose-500">*</span>
                      </Label>
                      <Input
                        id="customer_name"
                        name="customer_name"
                        placeholder="ชื่อ-นามสกุล หรือ ชื่อเล่น"
                        required
                        className="h-10 bg-background"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="customer_phone" className="text-xs font-medium">
                        เบอร์โทรศัพท์ <span className="text-rose-500">*</span>
                      </Label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="customer_phone"
                          name="customer_phone"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="0812345678"
                          required
                          className="h-10 bg-background pl-9"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="received_date" className="flex items-center gap-1.5 text-xs font-medium">
                      <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                      วันที่รับงาน <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="received_date"
                      name="received_date"
                      type="date"
                      required
                      value={receivedDate}
                      onChange={(e) => setReceivedDate(e.target.value)}
                      className="h-10 max-w-xs bg-background"
                    />
                  </div>
                </div>

                <hr className="border-border" />

                {/* 2. Item Category & Details */}
                <div className="space-y-4">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground">
                    <ItemIcon className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> 2. ประเภทและรายละเอียดสิ่งของ
                  </h4>

                  {/* Quick Item-Type Switcher */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {ITEM_TYPES.map((cfg) => {
                      const Icon = ITEM_TYPE_ICONS[cfg.key];
                      const active = itemType === cfg.key;
                      return (
                        <button
                          key={cfg.key}
                          type="button"
                          onClick={() => handleSelectItemType(cfg.key)}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                            active
                              ? "border-[#14532D] bg-[#14532D] text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{cfg.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick Brand Pills */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">{itemCfg.brandLabel}</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {itemCfg.popularBrands.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setSelectedBrand(b)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            selectedBrand === b
                              ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                    {selectedBrand === "อื่นๆ" && (
                      <Input
                        value={customBrand}
                        onChange={(e) => setCustomBrand(e.target.value)}
                        placeholder="ระบุชื่อแบรนด์..."
                        className="mt-1.5 h-9 max-w-xs bg-background text-xs"
                      />
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="shoe_model" className="text-xs font-medium">
                        {itemCfg.modelLabel}
                      </Label>
                      <Input
                        id="shoe_model"
                        name="shoe_model"
                        placeholder={itemCfg.modelPlaceholder}
                        className="h-10 bg-background"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="shoe_color" className="text-xs font-medium">
                        สี / วัสดุ
                      </Label>
                      <Input
                        id="shoe_color"
                        name="shoe_color"
                        placeholder={itemCfg.colorPlaceholder}
                        className="h-10 bg-background"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">{itemCfg.sizeLabel}</Label>
                      <div className="grid grid-cols-4 gap-1">
                        {itemCfg.sizes.map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setSelectedSize(s)}
                            className={`rounded-md py-1.5 text-center text-[11px] font-semibold transition-colors ${
                              selectedSize === s
                                ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                                : "border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <hr className="border-border" />

                {/* 3. Service Selection */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground">
                      <Sparkles className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> 3. เลือกรายการบริการ
                    </h4>
                  </div>

                  <ServiceCatalogManager services={services} canManage={canManageServices} />

                  {/* Category Filter Pills */}
                  {availableCategories.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setServiceCatFilter("all")}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          serviceCatFilter === "all"
                            ? "bg-foreground text-background"
                            : "border border-border bg-background text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        ทั้งหมด ({catalog.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setServiceCatFilter("recommended")}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          serviceCatFilter === "recommended"
                            ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                            : "border border-border bg-background text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        เหมาะกับ{itemCfg.shortLabel}
                      </button>
                      {availableCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setServiceCatFilter(cat)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            serviceCatFilter === cat
                              ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border border-border bg-background text-muted-foreground hover:bg-muted"
                          }`}
                        >
                          {categoryLabel(cat)}
                        </button>
                      ))}
                    </div>
                  )}

                  {catalog.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border bg-muted/30 p-4 text-center text-xs text-muted-foreground">
                      ยังไม่มีบริการของกิจการนี้ — กดจัดการรายการบริการด้านบนเพื่อเพิ่มหรือใช้ชุดบริการแนะนำได้เลย
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {visibleCatalog.map((s) => {
                        const isSelected = selectedServices.some((item) => item.id === s.id);
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleService(s)}
                            className={`flex items-center justify-between gap-2 rounded-xl border p-3 text-left transition-all ${
                              isSelected
                                ? "border-[#14532D] bg-[#EEF5F0]/80 ring-1 ring-[#14532D]/30 dark:border-emerald-500 dark:bg-emerald-950/40 dark:ring-emerald-500/30"
                                : "border-border bg-background hover:border-[#14532D]/40 hover:bg-muted/40"
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  {categoryLabel(s.category)}
                                </span>
                              </div>
                              <div className="text-xs font-semibold text-foreground">{s.name}</div>
                              <div className="text-xs font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                                ฿{s.price.toLocaleString()}
                              </div>
                            </div>
                            <div
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                                isSelected
                                  ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                                  : "border-border bg-card"
                              }`}
                            >
                              {isSelected && <CheckCircle2 className="h-3.5 w-3.5" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Add Custom Service */}
                  <div className="flex flex-wrap gap-2 pt-1 sm:flex-nowrap">
                    <Input
                      placeholder="เพิ่มรายการอื่น (เช่น ซ่อมสายกระเป๋า, เปลี่ยนเชือก, อบโอโซน)"
                      value={customServiceName}
                      onChange={(e) => setCustomServiceName(e.target.value)}
                      className="h-9 flex-1 bg-background text-xs"
                    />
                    <div className="flex w-full gap-2 sm:w-auto">
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder="ราคา (฿)"
                        value={customServicePrice || ""}
                        onChange={(e) => setCustomServicePrice(Number(e.target.value))}
                        className="h-9 flex-1 bg-background text-xs tabular-nums sm:w-28 sm:flex-none"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={addCustomService}
                        className="h-9 shrink-0 gap-1 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" /> เพิ่ม
                      </Button>
                    </div>
                  </div>

                  {/* Selected Service Chips */}
                  {selectedServices.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {selectedServices.map((s) => (
                        <span
                          key={s.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-[#D5E6DA] bg-[#EEF5F0] py-1 pl-2.5 pr-1.5 text-[11px] font-semibold text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                        >
                          {s.name} · ฿{s.price.toLocaleString()}
                          <button
                            type="button"
                            onClick={() => removeService(s.id)}
                            aria-label={`เอา ${s.name} ออกจากบิล`}
                            className="flex h-4 w-4 items-center justify-center rounded-full hover:bg-[#14532D]/15 dark:hover:bg-emerald-800"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <hr className="border-border" />

                {/* 4. Payment and Totals Summary */}
                <div className="space-y-4 rounded-xl border border-border bg-muted/40 p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label className="text-xs font-medium text-muted-foreground">ยอดรวมบริการ</Label>
                      <div className="mt-0.5 text-lg font-semibold tabular-nums text-foreground">
                        ฿{grossAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="discount" className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        ส่วนลดรวม (บาท)
                      </Label>
                      <Input
                        id="discount"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        value={discount || ""}
                        onChange={(e) => setDiscount(Number(e.target.value))}
                        placeholder="0"
                        className="mt-0.5 h-9 bg-card text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                        ยอดสุทธิที่ต้องชำระ
                      </Label>
                      <div className="mt-0.5 text-xl font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                        ฿{netAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>

                  {/* Payment Method Selector */}
                  <div className="space-y-2 border-t border-border pt-3">
                    <Label className="text-xs font-semibold">วิธีชำระเงิน</Label>
                    <p className="text-[11px] leading-5 text-muted-foreground">
                      เงินสด / โอน / บัตร = ลงบัญชีทันที · จ่ายตอนรับ = ยังไม่นับรายได้
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        { id: "cash", label: "เงินสด", icon: Banknote },
                        { id: "transfer", label: "โอนเงิน", icon: Smartphone },
                        { id: "credit", label: "บัตรเครดิต", icon: CreditCard },
                        { id: "unpaid", label: "จ่ายตอนรับ", icon: Hourglass },
                      ].map((m) => {
                        const Icon = m.icon;
                        const active = paymentMethod === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setPaymentMethod(m.id as PaymentMethod)}
                            className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                              active
                                ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="notes" className="text-xs font-medium">
                      หมายเหตุ / ตำหนิเดิม / วันนัดรับ
                    </Label>
                    <Input
                      id="notes"
                      name="notes"
                      placeholder="เช่น มีรอยถลอกมุมซ้าย, ขอนัดรับวันเสาร์..."
                      className="h-9 bg-card text-xs"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isPending || selectedServices.length === 0}
                  className="h-11 w-full gap-2 rounded-xl bg-[#14532D] text-sm font-semibold text-white shadow-xs hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610] dark:hover:bg-emerald-400"
                >
                  <Receipt className="h-4 w-4" />
                  {isPending ? "กำลังบันทึกใบรับงาน..." : `บันทึกรับงาน${itemCfg.shortLabel} (฿${netAmount.toLocaleString()})`}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* ── RIGHT COLUMN: ORDERS TRACKING & LIST (5 COLS) ── */}
        <div className="space-y-4 lg:col-span-5">
          <Card className="border-border">
            <CardHeader className="border-b border-border pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold">
                  <Clock className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                  คิวงานในระบบ ({filteredOrders.length})
                </CardTitle>
                <div className="text-xs text-muted-foreground">{rangeLabel(pageInfo)}</div>
              </div>

              {/* Filters & Search */}
              <div className="flex flex-col gap-2.5 pt-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="ค้นหาชื่อ, เบอร์โทร, แบรนด์, เลขที่ใบงาน..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-9 bg-background pl-8 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "all", label: "ทั้งหมด" },
                    { id: "received", label: "รับงาน" },
                    { id: "in_progress", label: "กำลังทำ" },
                    { id: "ready", label: "พร้อมรับ" },
                    { id: "delivered", label: "ส่งมอบแล้ว" },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setFilterStatus(st.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        filterStatus === st.id
                          ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>

            <CardContent className="max-h-[720px] divide-y divide-border overflow-y-auto p-0">
              {filteredOrders.length === 0 ? (
                <div className="p-10 text-center text-sm text-muted-foreground">
                  <ShoppingBag className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/40" />
                  ยังไม่มีรายการงานที่ตรงกับเงื่อนไข
                </div>
              ) : (
                filteredOrders.map((order) => {
                  const cfg = STATUS_CONFIG[order.status] || STATUS_CONFIG.received;
                  const parsed = parseItemModel(order.shoe_model);
                  const RowIcon = ITEM_TYPE_ICONS[parsed.itemType];

                  return (
                    <div
                      key={order.id}
                      className="space-y-2.5 p-4 transition-colors hover:bg-muted/35"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                              {order.order_no}
                            </span>
                            <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${cfg.color}`}>
                              {cfg.label}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-sm font-semibold text-foreground">
                            {order.customer_name}{" "}
                            <span className="text-xs font-normal text-muted-foreground">
                              ({order.customer_phone})
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-semibold tabular-nums text-foreground">
                            ฿{order.net_amount.toLocaleString()}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {PAYMENT_LABEL[order.payment_method] ?? order.payment_method}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-2 text-xs text-muted-foreground">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-card px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                            <RowIcon className="h-3 w-3 text-[#14532D] dark:text-emerald-400" />
                            {parsed.typeLabel}
                          </span>
                          <span className="truncate text-foreground/90">
                            {order.shoe_brand} {parsed.cleanModel}
                            {order.shoe_size ? ` (${order.shoe_size})` : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] tabular-nums">
                          {new Date(order.received_at).toLocaleDateString("th-TH")}
                        </span>
                      </div>

                      {order.notes && (
                        <div className="rounded-lg border border-amber-200/70 bg-amber-50/60 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/25 dark:text-amber-200">
                          หมายเหตุ: {order.notes}
                        </div>
                      )}

                      {/* Before / After Photos Strip */}
                      <div className="space-y-1.5 rounded-lg border border-border/70 bg-muted/25 px-2.5 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                            <Camera className="h-3 w-3 text-[#14532D] dark:text-emerald-400" />
                            รูปก่อน ({order.before_photos.length}) · หลัง ({order.after_photos.length})
                          </span>
                          {canManageServices && (
                            <div className="flex items-center gap-1.5">
                              {order.before_photos.length < MAX_PHOTOS_PER_STAGE && (
                                <label className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted">
                                  {uploadingKey === `${order.id}:before` ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Plus className="h-3 w-3" />
                                  )}
                                  ก่อนทำ
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={uploadingKey !== null}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = "";
                                      void handlePhotoUpload(order.id, "before", f);
                                    }}
                                  />
                                </label>
                              )}
                              {order.after_photos.length < MAX_PHOTOS_PER_STAGE && (
                                <label className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-[#D5E6DA] bg-[#EEF5F0] px-2 text-[11px] font-medium text-[#14532D] transition-colors hover:bg-[#DFECE3] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  {uploadingKey === `${order.id}:after` ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Plus className="h-3 w-3" />
                                  )}
                                  หลังทำ
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    disabled={uploadingKey !== null}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = "";
                                      void handlePhotoUpload(order.id, "after", f);
                                    }}
                                  />
                                </label>
                              )}
                            </div>
                          )}
                        </div>

                        {(order.before_photos.length > 0 || order.after_photos.length > 0) && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {order.before_photos.map((url, idx) => (
                              <button
                                key={url}
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    orderId: order.id,
                                    orderNo: order.order_no,
                                    stage: "before",
                                    url,
                                  })
                                }
                                title={`รูปก่อนทำ ${idx + 1}`}
                                className="relative h-11 w-11 overflow-hidden rounded-md border border-border bg-card"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={url} alt={`ก่อนทำ ${idx + 1}`} className="h-full w-full object-cover" />
                                <span className="absolute bottom-0 left-0 right-0 bg-black/60 text-center text-[9px] font-medium text-white">
                                  ก่อน
                                </span>
                              </button>
                            ))}
                            {order.after_photos.map((url, idx) => (
                              <button
                                key={url}
                                type="button"
                                onClick={() =>
                                  setLightbox({
                                    orderId: order.id,
                                    orderNo: order.order_no,
                                    stage: "after",
                                    url,
                                  })
                                }
                                title={`รูปหลังทำ ${idx + 1}`}
                                className="relative h-11 w-11 overflow-hidden rounded-md border border-[#14532D]/40 bg-card"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={url} alt={`หลังทำ ${idx + 1}`} className="h-full w-full object-cover" />
                                <span className="absolute bottom-0 left-0 right-0 bg-[#14532D]/85 text-center text-[9px] font-medium text-white">
                                  หลัง
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Status Action Buttons + Share Tracking Link */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                        {order.status === "received" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleStatusChange(order.id, "in_progress")}
                            className="h-8 border-amber-300 bg-amber-50 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                          >
                            เริ่มดำเนินการ
                          </Button>
                        )}
                        {order.status === "in_progress" && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleStatusChange(order.id, "ready")}
                            className="h-8 border-[#D5E6DA] bg-[#EEF5F0] text-xs font-medium text-[#14532D] hover:bg-[#DFECE3] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> เสร็จแล้ว (พร้อมรับ)
                          </Button>
                        )}
                        {order.status === "ready" && (
                          <Button
                            size="sm"
                            onClick={() => handleStatusChange(order.id, "delivered")}
                            className="h-8 bg-[#14532D] text-xs font-medium text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                          >
                            <PackageCheck className="mr-1 h-3.5 w-3.5" /> ส่งมอบให้ลูกค้าแล้ว
                          </Button>
                        )}
                        </div>
                        {order.public_token && (
                          <Button
                            size="sm"
                            variant="outline"
                            type="button"
                            onClick={() => setShareOrder(order)}
                            className="h-8 gap-1 text-xs"
                          >
                            <Share2 className="h-3.5 w-3.5" /> ลิงก์ติดตาม
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>

            <div className="border-t border-border px-4 py-3">
              <Pagination info={pageInfo} basePath="/pos" />
              {(pageInfo.total ?? 0) > pageInfo.pageSize && (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
                  ช่องค้นหาและปุ่มกรองสถานะด้านบนกรองเฉพาะรายการในหน้านี้
                </p>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* ── Lightbox Modal for Before / After Photo ── */}
      {lightbox && (
        <ModalBackdrop onClose={() => setLightbox(null)}>
          <div className="my-auto w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div className="text-sm font-semibold text-foreground">
                {lightbox.orderNo} · {lightbox.stage === "before" ? "รูปก่อนดำเนินการ" : "รูปหลังดำเนินการ"}
              </div>
              <div className="flex items-center gap-1.5">
                {canManageServices && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handlePhotoDelete(lightbox.orderId, lightbox.stage, lightbox.url)}
                    className="h-8 gap-1 border-rose-200 text-xs text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> ลบรูป
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="ปิดหน้าต่างรูปภาพ"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="bg-zinc-950 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightbox.url}
                alt="ภาพประกอบใบรับงาน"
                className="mx-auto max-h-[70vh] w-auto rounded-lg object-contain"
              />
            </div>
          </div>
        </ModalBackdrop>
      )}

      {/* ── Share Tracking Link & QR Modal ── */}
      {shareOrder && shareOrder.public_token && (
        <ModalBackdrop onClose={() => setShareOrder(null)}>
          <div className="my-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">ลิงก์ติดตามงานสำหรับลูกค้า</h3>
                <p className="text-xs text-muted-foreground">
                  {shareOrder.order_no} · {shareOrder.customer_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOrder(null)}
                aria-label="ปิดหน้าต่างแชร์ลิงก์"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-center">
              {shareQrUrl && (
                <div className="mx-auto inline-block rounded-xl border border-border bg-white p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shareQrUrl} alt="QR ลิงก์ติดตามสถานะ" className="h-44 w-44" />
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                ให้ลูกค้าสแกน QR หน้าเคาน์เตอร์ หรือคัดลอกลิงก์ส่งใน LINE — แสดงเฉพาะสถานะงาน รูปก่อน-หลัง และยอดชำระ (ไม่แสดงเบอร์โทรหรือข้อมูลภายใน)
              </p>
              <div className="space-y-2">
                <Button
                  type="button"
                  onClick={() => copyTracking(shareOrder, "msg")}
                  className="h-10 w-full gap-1.5 bg-[#14532D] text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  {copiedMode === "msg" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  คัดลอกข้อความ + ลิงก์ส่งใน LINE
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => copyTracking(shareOrder, "link")}
                    className="h-9 gap-1.5 text-xs"
                  >
                    {copiedMode === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    คัดลอกลิงก์
                  </Button>
                  <a
                    href={`/track/${shareOrder.public_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> เปิดดูหน้าจริง
                  </a>
                </div>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
