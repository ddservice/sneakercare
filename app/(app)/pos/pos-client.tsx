"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { newRequestId } from "@/lib/idempotency";
import { createServiceOrder } from "@/app/actions/pos";
import type { ShopService } from "@/app/actions/services";
import type { ShopProfile } from "@/app/actions/shop-settings";
import {
  formatCommissionRate,
  type DropoffPartner,
} from "@/lib/dropoff-partners";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { CashierPinBar } from "@/components/cashier-pin-bar";
import type { CashierPinOption } from "@/app/actions/cashier-pins";
import { ServiceCatalogManager } from "@/components/service-catalog-manager";
import { ServiceTileAvatar } from "@/components/service-tile-avatar";
import { getServiceColorStyle, sortServicesForPos } from "@/lib/service-tiles";
import { ModalBackdrop } from "@/components/modal-shell";
import { OrderPhotosModal } from "@/components/order-photos-modal";
import { PromptPayQrModal } from "@/components/promptpay-qr-card";
import { PosSlipVerifyButton } from "@/components/pos-slip-verify-button";
import {
  PosReceiptPrintModal,
  type PrintFormat,
  type PrintablePosOrder,
} from "@/components/pos-receipt-print";
import { toast } from "sonner";
import { localYmd } from "@/lib/local-date";
import { addDaysYmd, formatThaiFullDate } from "@/lib/order-urgency";
import {
  ITEM_TYPES,
  categoryLabel,
  encodeItemModel,
  getItemTypeConfig,
  type ItemTypeKey,
} from "@/lib/service-categories";
import {
  ArrowLeftRight,
  Banknote,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  FileText,
  Footprints,
  Handshake,
  Hourglass,
  Minus,
  Phone,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Share2,
  ShoppingBag,
  Smartphone,
  Tag,
  Trash2,
  User,
  X,
} from "lucide-react";

export type CustomerQuickOption = {
  id: string;
  name: string;
  phone: string;
  visits?: number;
  totalSpent?: number;
  customerTag?: string | null;
  preferredLang?: "th" | "en";
};

type CartService = {
  id: string;
  name: string;
  price: number;
  qty: number;
};

type PaymentMethod = "cash" | "transfer" | "credit" | "mixed" | "unpaid";

type CompletedOrderSnapshot = PrintablePosOrder & {
  before_photos: string[];
  after_photos: string[];
};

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

const DEFAULT_TURNAROUND_DAYS: Record<ItemTypeKey, number> = {
  shoes: 3,
  bag: 7,
  hat: 3,
  brandname: 5,
};

export function PosClient({
  services,
  customers,
  shopProfile,
  dropoffPartners = [],
  activeQueueCount,
  canManageServices,
  allowLegacyCatalog = false,
  branchId = null,
  cashierPins = [],
  initialActiveCashier = null,
  fallbackUserName = "Admin",
  isAdmin = false,
}: {
  services: ShopService[];
  customers: CustomerQuickOption[];
  shopProfile: ShopProfile;
  dropoffPartners?: DropoffPartner[];
  activeQueueCount: number;
  canManageServices: boolean;
  allowLegacyCatalog?: boolean;
  branchId?: string | null;
  cashierPins?: CashierPinOption[];
  initialActiveCashier?: string | null;
  fallbackUserName?: string;
  isAdmin?: boolean;
}) {
  const orderRequestId = useRef(newRequestId());
  const checkoutRef = useRef<HTMLDivElement>(null);
  const [activeCashier, setActiveCashier] = useState<string | null>(initialActiveCashier);

  const catalog = useMemo(() => {
    const source = services.length > 0 ? services : allowLegacyCatalog ? LEGACY_T1_SERVICES : [];
    return sortServicesForPos(source.filter((s) => s.isActive)).map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      price: s.basePrice,
      category: s.category,
      imageUrl: s.imageUrl ?? null,
      badgeText: s.badgeText ?? null,
      colorKey: s.colorKey ?? null,
      sortOrder: s.sortOrder ?? 100,
    }));
  }, [services, allowLegacyCatalog]);

  const [queueCount, setQueueCount] = useState(activeQueueCount);
  const [itemType, setItemType] = useState<ItemTypeKey>("shoes");
  const [serviceCatFilter, setServiceCatFilter] = useState<string>("all");
  const [cart, setCart] = useState<CartService[]>([]);

  // Custom ad-hoc service input
  const [customServiceName, setCustomServiceName] = useState("");
  const [customServicePrice, setCustomServicePrice] = useState<string>("");

  // Customer & Item Details
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [showCustomerSuggest, setShowCustomerSuggest] = useState(false);
  const [selectedBrand, setSelectedBrand] = useState("Nike");
  const [customBrand, setCustomBrand] = useState("");
  const [shoeModel, setShoeModel] = useState("");
  const [shoeColor, setShoeColor] = useState("");
  const [selectedSize, setSelectedSize] = useState("8");
  const [notes, setNotes] = useState("");
  const [dropoffPartnerId, setDropoffPartnerId] = useState("");

  // Dates & Payment
  const [receivedDate, setReceivedDate] = useState(() => localYmd());
  const [dueDate, setDueDate] = useState(() => addDaysYmd(localYmd(), 3));
  const [dueDateManual, setDueDateManual] = useState(false);
  const [discount, setDiscount] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [mixedCash, setMixedCash] = useState<string>("");
  const [mixedTransfer, setMixedTransfer] = useState<string>("");
  const [isPartialDeposit, setIsPartialDeposit] = useState(false);
  const [depositAmount, setDepositAmount] = useState<string>("");
  const [cashTendered, setCashTendered] = useState<string>("");
  const [isPending, startTransition] = useTransition();

  // Post-Checkout Modals
  const [completedOrder, setCompletedOrder] = useState<CompletedOrderSnapshot | null>(null);
  const [printState, setPrintState] = useState<{ order: PrintablePosOrder; format: PrintFormat } | null>(null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [shareQr, setShareQr] = useState<{ token: string; url: string } | null>(null);
  const [copiedMode, setCopiedMode] = useState<"link" | "msg" | null>(null);

  const itemCfg = getItemTypeConfig(itemType);
  const effectiveBrand =
    selectedBrand === "อื่นๆ" && customBrand.trim() ? customBrand.trim() : selectedBrand;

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

  // Matched returning customer (exact phone) for VIP / Repeat badge on POS
  const matchedCustomer = useMemo(() => {
    const digits = customerPhone.replace(/[^0-9]/g, "");
    if (digits.length < 7) return null;
    return customers.find((c) => c.phone.replace(/[^0-9]/g, "") === digits) ?? null;
  }, [customers, customerPhone]);

  // Customer quick suggestions
  const customerMatches = useMemo(() => {
    const qName = customerName.trim().toLowerCase();
    const qPhone = customerPhone.replace(/[^0-9]/g, "");
    if (!qName && !qPhone) return [];
    return customers
      .filter((c) => {
        const matchN = qName && c.name.toLowerCase().includes(qName);
        const matchP = qPhone && c.phone.replace(/[^0-9]/g, "").includes(qPhone);
        return Boolean(matchN || matchP);
      })
      .slice(0, 5);
  }, [customers, customerName, customerPhone]);

  // QR for completed order share modal
  useEffect(() => {
    const token = completedOrder?.public_token;
    if (!shareModalOpen || !token || typeof window === "undefined") return;
    let active = true;
    const url = `${window.location.origin}/track/${token}`;
    QRCode.toDataURL(url, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1C1B18", light: "#FFFFFF" },
    })
      .then((dataUrl) => {
        if (active) setShareQr({ token, url: dataUrl });
      })
      .catch(() => {
        if (active) setShareQr(null);
      });
    return () => {
      active = false;
    };
  }, [shareModalOpen, completedOrder?.public_token]);

  const shareQrUrl =
    shareQr && completedOrder?.public_token === shareQr.token ? shareQr.url : null;

  const totalItemCount = cart.reduce((sum, s) => sum + s.qty, 0);
  const grossAmount = cart.reduce((sum, s) => sum + s.price * s.qty, 0);
  const discountNum = Math.max(0, Number(discount) || 0);
  const netAmount = Math.max(0, grossAmount - discountNum);

  function handleSelectItemType(next: ItemTypeKey) {
    setItemType(next);
    const nextCfg = getItemTypeConfig(next);
    setSelectedBrand(nextCfg.defaultBrand);
    setCustomBrand("");
    setSelectedSize(nextCfg.defaultSize);
    setServiceCatFilter("recommended");
    if (!dueDateManual) {
      setDueDate(addDaysYmd(receivedDate, DEFAULT_TURNAROUND_DAYS[next]));
    }
  }

  function addServiceToCart(service: { id: string; name: string; price: number }) {
    setCart((prev) => {
      const existing = prev.find((i) => i.id === service.id);
      if (existing) {
        return prev.map((i) => (i.id === service.id ? { ...i, qty: i.qty + 1 } : i));
      }
      return [...prev, { ...service, qty: 1 }];
    });
    if (!dueDateManual && service.name.includes("ด่วน")) {
      setDueDate(addDaysYmd(receivedDate, 1));
    }
  }

  function adjustCartQty(id: string, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => (i.id === id ? { ...i, qty: i.qty + delta } : i))
        .filter((i) => i.qty > 0)
    );
  }

  function addCustomService() {
    if (!customServiceName.trim()) {
      toast.error("กรุณากรอกชื่อรายการบริการเพิ่มเติม");
      return;
    }
    const price = Math.max(0, Number(customServicePrice) || 0);
    setCart((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: customServiceName.trim(),
        price,
        qty: 1,
      },
    ]);
    setCustomServiceName("");
    setCustomServicePrice("");
  }

  function resetForNextCustomer() {
    setCompletedOrder(null);
    setPhotoModalOpen(false);
    setShareModalOpen(false);
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setShoeModel("");
    setShoeColor("");
    setCustomBrand("");
    setNotes("");
    setDropoffPartnerId("");
    setDiscount("");
    setPaymentMethod("cash");
    setMixedCash("");
    setMixedTransfer("");
    setIsPartialDeposit(false);
    setDepositAmount("");
    setCashTendered("");
    setDueDateManual(false);
    setDueDate(addDaysYmd(receivedDate, DEFAULT_TURNAROUND_DAYS[itemType]));
  }

  function handleSubmitOrder(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) {
      toast.error("กรุณาแตะเลือกรายการบริการอย่างน้อย 1 รายการ");
      return;
    }
    if (!customerName.trim() || !customerPhone.trim()) {
      toast.error("กรุณากรอกชื่อและเบอร์โทรลูกค้า");
      return;
    }

    startTransition(async () => {
      const encodedModel = encodeItemModel(itemType, shoeModel);
      const fd = new FormData();
      fd.set("request_id", orderRequestId.current);
      fd.set("customer_name", customerName.trim());
      fd.set("customer_phone", customerPhone.trim());
      fd.set("received_date", receivedDate);
      fd.set("due_date", dueDate);
      fd.set("shoe_brand", effectiveBrand);
      fd.set("shoe_model", encodedModel);
      fd.set("shoe_color", shoeColor.trim());
      fd.set("shoe_size", selectedSize);
      fd.set("gross_amount", String(grossAmount));
      fd.set("discount_amount", String(discountNum));
      fd.set("net_amount", String(netAmount));
      fd.set("payment_method", paymentMethod);
      if (paymentMethod === "mixed") {
        const mc = Math.max(0, Number(mixedCash) || 0);
        const mt = Math.max(0, Number(mixedTransfer) || 0);
        if (mc <= 0 || mt <= 0 || mc + mt > netAmount + 0.005) {
          toast.error("กรุณากรอกยอดเงินสดและยอดโอนให้มากกว่า 0 ทั้งคู่ และรวมไม่เกินยอดสุทธิ");
          return;
        }
        fd.set("cash_amount", String(mc));
        fd.set("transfer_amount", String(mt));
      } else if (isPartialDeposit && paymentMethod !== "unpaid") {
        const dep = Math.max(0, Number(depositAmount) || 0);
        if (dep <= 0 || dep >= netAmount) {
          toast.error("ยอดมัดจำต้องมากกว่า 0 และน้อยกว่ายอดสุทธิ");
          return;
        }
        fd.set("paid_amount", String(dep));
      }
      fd.set("notes", notes.trim());
      if (activeCashier) {
        fd.set("cashier_name", activeCashier);
      }
      if (dropoffPartnerId) {
        fd.set("dropoff_partner_id", dropoffPartnerId);
      }

      const serializedLines = cart.map((s) => ({
        id: s.id,
        name: s.qty > 1 ? `${s.name} ×${s.qty}` : s.name,
        price: s.price * s.qty,
      }));
      serializedLines.forEach((line) => {
        fd.append("service_items", JSON.stringify(line));
      });

      const res = await createServiceOrder(undefined, fd);
      if (res?.error) {
        toast.error(res.error);
        return;
      }
      if (res?.success && res.orderId && res.orderNo) {
        orderRequestId.current = newRequestId();
        setQueueCount((c) => c + 1);
        toast.success(
          res.postedToBooks
            ? `บันทึกรับงาน ${res.orderNo} และลงยอดขายเรียบร้อย`
            : `บันทึกรับงาน ${res.orderNo} (ชำระตอนรับสินค้า)`
        );
        setCompletedOrder({
          id: res.orderId,
          order_no: res.orderNo,
          receipt_no: res.receiptNo ?? null,
          paid_at: res.postedToBooks ? new Date().toISOString() : null,
          public_token: res.publicToken ?? null,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim(),
          shoe_brand: effectiveBrand,
          shoe_model: encodedModel,
          shoe_color: shoeColor.trim() || null,
          shoe_size: selectedSize,
          payment_method: paymentMethod,
          gross_amount: grossAmount,
          discount_amount: discountNum,
          net_amount: netAmount,
          received_at: receivedDate,
          due_date: res.dueDate ?? (dueDate || null),
          notes: notes.trim() || null,
          services: cart.map((s) => ({ name: s.name, price: s.price, quantity: s.qty })),
          before_photos: [],
          after_photos: [],
        });
      }
    });
  }

  async function copyTracking(mode: "link" | "msg") {
    if (!completedOrder?.public_token || typeof window === "undefined") return;
    const url = `${window.location.origin}/track/${completedOrder.public_token}`;
    const dueLine = completedOrder.due_date
      ? `\nกำหนดรับโดยประมาณ: ${formatThaiFullDate(completedOrder.due_date)}`
      : "";
    const textToCopy =
      mode === "link"
        ? url
        : `ใบรับงานเลขที่ ${completedOrder.order_no} (${completedOrder.customer_name})${dueLine}\nตรวจสอบสถานะงานและภาพก่อน-หลังได้ที่ลิงก์นี้ครับ:\n${url}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedMode(mode);
      toast.success(mode === "link" ? "คัดลอกลิงก์แล้ว" : "คัดลอกข้อความส่งลูกค้าแล้ว");
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      toast.error("ไม่สามารถคัดลอกได้ กรุณาคัดลอกด้วยตนเอง");
    }
  }

  return (
    <div className="space-y-4 pb-20 lg:pb-4">
      <PageHeader
        title="รับงานบริการ (POS)"
        description="แตะเลือกบริการ ระบุลูกค้าและวันนัดรับ — ค่อยถ่ายหรืออัปรูปก่อน-หลังที่หน้าคิวงานทีหลังได้"
        actions={
          <Link href="/pos/queue">
            <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs font-semibold">
              <ClipboardList className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
              เปิดคิวงาน ({queueCount})
            </Button>
          </Link>
        }
      />
      <PosNav activeQueueCount={queueCount} showDailyEntry={allowLegacyCatalog} />

      <CashierPinBar
        branchId={branchId}
        cashiers={cashierPins}
        activeCashier={activeCashier}
        fallbackUserName={fallbackUserName}
        isAdmin={isAdmin}
        onCashierChange={setActiveCashier}
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* ══ LEFT PANE (7 COLS): TAP-TO-ADD POS SERVICE CATALOG ══ */}
        <div className="space-y-4 lg:col-span-7">
          {/* Item Type Switcher (Big 44px+ buttons) */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ITEM_TYPES.map((cfg) => {
              const Icon = ITEM_TYPE_ICONS[cfg.key];
              const active = itemType === cfg.key;
              return (
                <button
                  key={cfg.key}
                  type="button"
                  onClick={() => handleSelectItemType(cfg.key)}
                  className={`flex h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors ${
                    active
                      ? "border-[#14532D] bg-[#14532D] text-white shadow-xs dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                      : "border-border bg-card text-foreground hover:bg-muted"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{cfg.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* Service Catalog Card */}
          <Card className="border-border">
            <CardHeader className="space-y-3 border-b border-border bg-muted/35 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold text-foreground">
                  แตะเลือกรายการบริการ ({visibleCatalog.length})
                </CardTitle>
                <ServiceCatalogManager services={services} canManage={canManageServices} />
              </div>

              {availableCategories.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setServiceCatFilter("all")}
                    className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
                      serviceCatFilter === "all"
                        ? "bg-foreground text-background"
                        : "border border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    ทั้งหมด ({catalog.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setServiceCatFilter("recommended")}
                    className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
                      serviceCatFilter === "recommended"
                        ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                        : "border border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    เหมาะกับ{itemCfg.shortLabel}
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setServiceCatFilter(cat)}
                      className={`h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
                        serviceCatFilter === cat
                          ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                          : "border border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {categoryLabel(cat)}
                    </button>
                  ))}
                </div>
              )}
            </CardHeader>

            <CardContent className="space-y-4 p-4">
              {catalog.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/25 p-6 text-center text-sm text-muted-foreground">
                  ยังไม่มีรายการบริการในกิจการนี้ — กดปุ่มจัดการรายการบริการด้านบนเพื่อเพิ่มได้เลย
                </div>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {visibleCatalog.map((s) => {
                    const inCart = cart.find((c) => c.id === s.id);
                    const colorStyle = getServiceColorStyle(s);
                    return (
                      <div
                        key={s.id}
                        className={`relative flex min-h-[82px] items-center justify-between gap-2.5 overflow-hidden rounded-xl border py-2.5 pl-3.5 pr-2.5 transition-colors ${
                          inCart
                            ? "border-[#14532D] bg-[#EEF5F0]/80 ring-1 ring-[#14532D]/25 dark:border-emerald-500 dark:bg-emerald-950/40"
                            : "border-border bg-background hover:border-[#14532D]/40 hover:bg-muted/40"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-0 left-0 w-1 ${colorStyle.barClass}`}
                        />
                        <button
                          type="button"
                          onClick={() => addServiceToCart(s)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left"
                        >
                          <ServiceTileAvatar service={s} />
                          <div className="min-w-0 flex-1">
                            <div className={`text-[10px] font-semibold ${colorStyle.tagClass}`}>
                              {categoryLabel(s.category)}
                            </div>
                            <div className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-foreground">
                              {s.name}
                            </div>
                            <div className="mt-1 text-sm font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                              ฿{s.price.toLocaleString("th-TH")}
                            </div>
                          </div>
                        </button>

                        {inCart ? (
                          <div className="flex shrink-0 items-center gap-1 rounded-lg border border-[#D5E6DA] bg-card p-1 dark:border-emerald-800">
                            <button
                              type="button"
                              onClick={() => adjustCartQty(s.id, -1)}
                              aria-label={`ลด ${s.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-foreground hover:bg-muted"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[22px] text-center text-sm font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                              {inCart.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => adjustCartQty(s.id, 1)}
                              aria-label={`เพิ่ม ${s.name}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addServiceToCart(s)}
                            aria-label={`เลือก ${s.name}`}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:border-[#14532D] hover:bg-[#14532D] hover:text-white"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Add Custom Ad-hoc Service */}
              <div className="border-t border-border pt-3">
                <p className="mb-2 text-xs font-medium text-muted-foreground">
                  เพิ่มรายการพิเศษ / ราคาประเมินหน้างาน
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    placeholder="เช่น ซ่อมสายกระเป๋า, เปลี่ยนเชือก, อบโอโซน"
                    value={customServiceName}
                    onChange={(e) => setCustomServiceName(e.target.value)}
                    className="h-10 flex-1 bg-background text-sm"
                  />
                  <div className="flex gap-2">
                    <Input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      placeholder="ราคา (฿)"
                      value={customServicePrice}
                      onChange={(e) => setCustomServicePrice(e.target.value)}
                      className="h-10 flex-1 bg-background text-sm tabular-nums sm:w-28 sm:flex-none"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={addCustomService}
                      className="h-10 shrink-0 gap-1 px-4 text-sm font-medium"
                    >
                      <Plus className="h-4 w-4" /> เพิ่ม
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ══ RIGHT PANE (5 COLS): POS TICKET & CHECKOUT ══ */}
        <div ref={checkoutRef} id="pos-checkout-panel" className="lg:col-span-5">
          <Card className="border-border lg:sticky lg:top-20">
            <CardHeader className="border-b border-border bg-muted/35 p-4">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <Receipt className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                  ใบรับงาน ({totalItemCount} รายการ)
                </CardTitle>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs font-medium text-muted-foreground hover:text-rose-600"
                  >
                    ล้างตะกร้า
                  </button>
                )}
              </div>
            </CardHeader>

            <CardContent className="p-4">
              <form onSubmit={handleSubmitOrder} className="space-y-4">
                {/* Selected Items Ticket */}
                {cart.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-muted/25 px-3 py-5 text-center text-xs text-muted-foreground">
                    แตะเลือกรายการบริการฝั่งซ้ายเพื่อเพิ่มเข้าใบรับงาน
                  </div>
                ) : (
                  <div className="divide-y divide-border rounded-xl border border-border bg-background">
                    {cart.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-sm">
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-medium text-foreground">{item.name}</div>
                          <div className="text-xs tabular-nums text-muted-foreground">
                            ฿{item.price.toLocaleString("th-TH")} × {item.qty}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="font-semibold tabular-nums text-foreground">
                            ฿{(item.price * item.qty).toLocaleString("th-TH")}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustCartQty(item.id, -item.qty)}
                            aria-label={`ลบ ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Customer Info + Autocomplete */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <User className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                    ลูกค้า
                  </div>
                  <div className="relative grid gap-2.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="customer_name" className="text-xs">
                        ชื่อลูกค้า <span className="text-rose-500">*</span>
                      </Label>
                      <Input
                        id="customer_name"
                        value={customerName}
                        onFocus={() => setShowCustomerSuggest(true)}
                        onBlur={() => setTimeout(() => setShowCustomerSuggest(false), 180)}
                        onChange={(e) => {
                          setCustomerName(e.target.value);
                          setShowCustomerSuggest(true);
                        }}
                        placeholder="ชื่อ-นามสกุล หรือ ชื่อเล่น"
                        required
                        className="h-10 bg-background"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="customer_phone" className="text-xs">
                        เบอร์โทรศัพท์ <span className="text-rose-500">*</span>
                      </Label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-muted-foreground" />
                        <Input
                          id="customer_phone"
                          type="tel"
                          inputMode="tel"
                          value={customerPhone}
                          onFocus={() => setShowCustomerSuggest(true)}
                          onBlur={() => setTimeout(() => setShowCustomerSuggest(false), 180)}
                          onChange={(e) => {
                            setCustomerPhone(e.target.value);
                            setShowCustomerSuggest(true);
                          }}
                          placeholder="0812345678"
                          required
                          className="h-10 bg-background pl-9"
                        />
                      </div>
                    </div>

                    {showCustomerSuggest && customerMatches.length > 0 && (
                      <div className="absolute right-0 left-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                        <div className="border-b border-border bg-muted/40 px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                          ลูกค้าเดิมในระบบ (แตะเพื่อกรอกอัตโนมัติ)
                        </div>
                        {customerMatches.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={(ev) => ev.preventDefault()}
                            onClick={() => {
                              setCustomerName(c.name);
                              setCustomerPhone(c.phone);
                              setShowCustomerSuggest(false);
                            }}
                            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-muted"
                          >
                            <span className="flex items-center gap-1.5 font-semibold text-foreground">
                              {c.name}
                              {(c.visits ?? 0) >= 5 && (
                                <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-white">
                                  VIP
                                </span>
                              )}
                            </span>
                            <span className="font-mono text-muted-foreground">{c.phone}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {matchedCustomer && (matchedCustomer.visits ?? 0) > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D5E6DA] bg-[#EEF5F0]/80 px-3 py-2 text-xs dark:border-emerald-800/60 dark:bg-emerald-950/35">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(matchedCustomer.visits ?? 0) >= 5 ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                            <Crown className="h-2.5 w-2.5" /> ลูกค้า VIP
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#14532D] px-2 py-0.5 text-[10px] font-semibold text-white dark:bg-emerald-500 dark:text-[#0C1610]">
                            ลูกค้าประจำ
                          </span>
                        )}
                        {matchedCustomer.preferredLang === "en" && (
                          <span className="rounded-full bg-sky-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            EN
                          </span>
                        )}
                        <span className="font-medium text-foreground">
                          เคยใช้บริการ {matchedCustomer.visits} ครั้ง
                        </span>
                      </div>
                      <span className="font-bold tabular-nums text-[#14532D] dark:text-emerald-300">
                        สะสม ฿{(matchedCustomer.totalSpent ?? 0).toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                  )}
                </div>

                {/* Drop-off Partner (Optional 1-Tap Source) */}
                {dropoffPartners.length > 0 && (
                  <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Handshake className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                        ช่องทางรับงาน / จุดฝากรับ (Drop-off)
                      </span>
                      <Link
                        href="/pos/partners"
                        className="text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400"
                      >
                        สรุปค่าคอม →
                      </Link>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDropoffPartnerId("")}
                        className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                          dropoffPartnerId === ""
                            ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                            : "border-border bg-card text-foreground hover:bg-muted"
                        }`}
                      >
                        หน้าร้านปกติ
                      </button>
                      {dropoffPartners.map((p) => {
                        const active = dropoffPartnerId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setDropoffPartnerId(p.id)}
                            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                              active
                                ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                                : "border-border bg-card text-foreground hover:bg-muted"
                            }`}
                          >
                            <span>{p.name}</span>
                            <span
                              className={`text-[10px] tabular-nums ${
                                active ? "opacity-90" : "text-muted-foreground"
                              }`}
                            >
                              ({formatCommissionRate(p.commission_type, p.commission_rate)})
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Pickup Due Date (1-Tap Turnaround Presets) */}
                <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <Label htmlFor="due_date" className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Calendar className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                      วันนัดรับสินค้า
                    </Label>
                    <span className="text-xs font-semibold text-[#14532D] dark:text-emerald-400">
                      {dueDate ? formatThaiFullDate(dueDate) : "ยังไม่ระบุ"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { days: 1, label: "พรุ่งนี้ (1 วัน)" },
                      { days: 3, label: "3 วัน" },
                      { days: 5, label: "5 วัน" },
                      { days: 7, label: "7 วัน" },
                    ].map((preset) => {
                      const target = addDaysYmd(receivedDate, preset.days);
                      const active = dueDate === target;
                      return (
                        <button
                          key={preset.days}
                          type="button"
                          onClick={() => {
                            setDueDate(target);
                            setDueDateManual(true);
                          }}
                          className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                            active
                              ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border-border bg-card text-foreground hover:bg-muted"
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setDueDate("");
                        setDueDateManual(true);
                      }}
                      className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                        dueDate === ""
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-card text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      ไม่ระบุ
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label htmlFor="received_date" className="text-[11px] text-muted-foreground">
                        วันที่รับงาน
                      </Label>
                      <Input
                        id="received_date"
                        type="date"
                        value={receivedDate}
                        onChange={(e) => {
                          const next = e.target.value;
                          setReceivedDate(next);
                          if (!dueDateManual && next) {
                            setDueDate(addDaysYmd(next, DEFAULT_TURNAROUND_DAYS[itemType]));
                          }
                        }}
                        className="h-9 bg-card text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="due_date" className="text-[11px] text-muted-foreground">
                        เลือกวันนัดรับเอง
                      </Label>
                      <Input
                        id="due_date"
                        type="date"
                        value={dueDate}
                        min={receivedDate}
                        onChange={(e) => {
                          setDueDate(e.target.value);
                          setDueDateManual(true);
                        }}
                        className="h-9 bg-card text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Compact Item Details */}
                <details className="rounded-xl border border-border bg-background" open>
                  <summary className="cursor-pointer list-none px-3 py-2.5 text-xs font-semibold text-foreground select-none hover:bg-muted/35">
                    รายละเอียด{itemCfg.shortLabel}:{" "}
                    <span className="font-normal text-muted-foreground">
                      {effectiveBrand} {shoeModel ? `· ${shoeModel}` : ""} · ไซซ์ {selectedSize}
                    </span>
                  </summary>
                  <div className="space-y-3 border-t border-border p-3">
                    <div className="flex flex-wrap gap-1.5">
                      {itemCfg.popularBrands.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setSelectedBrand(b)}
                          className={`h-8 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                            selectedBrand === b
                              ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border border-border bg-card text-muted-foreground hover:text-foreground"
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
                        className="h-9 bg-card text-xs"
                      />
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={shoeModel}
                        onChange={(e) => setShoeModel(e.target.value)}
                        placeholder={itemCfg.modelPlaceholder}
                        className="h-9 bg-card text-xs"
                      />
                      <Input
                        value={shoeColor}
                        onChange={(e) => setShoeColor(e.target.value)}
                        placeholder={itemCfg.colorPlaceholder}
                        className="h-9 bg-card text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {itemCfg.sizes.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSelectedSize(s)}
                          className={`h-8 min-w-[2.5rem] rounded-md px-2 text-xs font-semibold transition-colors ${
                            selectedSize === s
                              ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border border-border bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                    <Input
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="หมายเหตุ / ตำหนิเดิม (เช่น ขอบถลอก, พื้นเปิดเล็กน้อย)"
                      className="h-9 bg-card text-xs"
                    />
                  </div>
                </details>

                {/* Totals + Payment Method */}
                <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="pos_discount" className="text-xs text-muted-foreground">
                        ส่วนลด (บาท)
                      </Label>
                      <Input
                        id="pos_discount"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        value={discount}
                        onChange={(e) => setDiscount(e.target.value)}
                        placeholder="0"
                        className="mt-1 h-9 bg-card text-sm tabular-nums"
                      />
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-medium text-muted-foreground">ยอดสุทธิ</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                        ฿{netAmount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
                    {(
                      [
                        { id: "cash", label: "เงินสด (CA)", icon: Banknote },
                        { id: "transfer", label: "โอนเงิน (TR)", icon: Smartphone },
                        { id: "mixed", label: "สด+โอน (MX)", icon: ArrowLeftRight },
                        { id: "credit", label: "บัตรเครดิต (CR)", icon: CreditCard },
                        { id: "unpaid", label: "จ่ายตอนรับ", icon: Hourglass },
                      ] as const
                    ).map((m) => {
                      const Icon = m.icon;
                      const active = paymentMethod === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setPaymentMethod(m.id);
                            if (m.id === "mixed" && netAmount > 0 && !mixedCash && !mixedTransfer) {
                              const half = Math.floor(netAmount / 2);
                              setMixedCash(String(half));
                              setMixedTransfer(String(netAmount - half));
                            }
                            if (m.id === "unpaid") {
                              setIsPartialDeposit(false);
                              setDepositAmount("");
                            }
                          }}
                          className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                            active
                              ? m.id === "transfer"
                                ? "border-[#1D4ED8] bg-[#1D4ED8] text-white dark:border-blue-500 dark:bg-blue-500 dark:text-white"
                                : m.id === "cash"
                                  ? "border-[#B45309] bg-[#B45309] text-white dark:border-amber-500 dark:bg-amber-500 dark:text-[#0C1610]"
                                  : "border-foreground bg-foreground text-background"
                              : "border-border bg-card text-foreground hover:bg-muted"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick Cash Tendered & Change Calculator */}
                  {paymentMethod === "cash" && netAmount > 0 && (
                    <div className="space-y-2 rounded-xl border border-border bg-card p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-[11px] font-medium text-muted-foreground">รับเงินสด (ปุ่มลัด)</span>
                        <div className="flex flex-wrap gap-1">
                          {[netAmount, 500, 1000]
                            .filter((v, idx, arr) => v >= netAmount && arr.indexOf(v) === idx)
                            .map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setCashTendered(String(preset))}
                                className="h-7 rounded-md border border-border bg-muted/50 px-2 text-[11px] font-semibold tabular-nums hover:bg-muted"
                              >
                                {preset === netAmount ? "พอดี" : `฿${preset.toLocaleString()}`}
                              </button>
                            ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <Input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          step="1"
                          value={cashTendered}
                          onChange={(e) => setCashTendered(e.target.value)}
                          placeholder="รับมา (บาท)"
                          className="h-8 bg-background text-xs tabular-nums"
                        />
                        <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-2.5 font-semibold tabular-nums">
                          <span className="text-[11px] text-muted-foreground">ทอน</span>
                          <span className="text-[#14532D] dark:text-emerald-400">
                            ฿{Math.max(0, (Number(cashTendered) || 0) - (isPartialDeposit ? Number(depositAmount) || 0 : netAmount)).toLocaleString("th-TH")}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mixed Cash + Transfer Split Inputs */}
                  {paymentMethod === "mixed" && netAmount > 0 && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#14532D]/30 bg-card p-2.5 text-xs">
                      <div className="space-y-1">
                        <Label htmlFor="pos_mixed_cash" className="text-[11px] text-muted-foreground">
                          ส่วนเงินสด (บาท)
                        </Label>
                        <Input
                          id="pos_mixed_cash"
                          type="number"
                          inputMode="decimal"
                          min="1"
                          value={mixedCash}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMixedCash(val);
                            const n = Number(val);
                            if (Number.isFinite(n) && n >= 0 && n <= netAmount) {
                              setMixedTransfer(String(Math.round((netAmount - n) * 100) / 100));
                            }
                          }}
                          className="h-9 bg-background text-xs font-semibold tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pos_mixed_transfer" className="text-[11px] text-muted-foreground">
                          ส่วนโอนเงิน (บาท)
                        </Label>
                        <Input
                          id="pos_mixed_transfer"
                          type="number"
                          inputMode="decimal"
                          min="1"
                          value={mixedTransfer}
                          onChange={(e) => setMixedTransfer(e.target.value)}
                          className="h-9 bg-background text-xs font-semibold tabular-nums"
                        />
                      </div>
                    </div>
                  )}

                  {/* Optional Partial Deposit Toggle */}
                  {paymentMethod !== "unpaid" && paymentMethod !== "mixed" && netAmount > 0 && (
                    <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs">
                      <label className="flex cursor-pointer items-center justify-between gap-2">
                        <span className="font-medium text-foreground">รับมัดจำบางส่วนก่อน (ค้างจ่ายส่วนที่เหลือตอนรับ)</span>
                        <input
                          type="checkbox"
                          checked={isPartialDeposit}
                          onChange={(e) => {
                            setIsPartialDeposit(e.target.checked);
                            if (!e.target.checked) setDepositAmount("");
                          }}
                          className="h-4 w-4 accent-[#14532D]"
                        />
                      </label>
                      {isPartialDeposit && (
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <Input
                            type="number"
                            inputMode="decimal"
                            min="1"
                            max={Math.max(1, netAmount - 1)}
                            value={depositAmount}
                            onChange={(e) => setDepositAmount(e.target.value)}
                            placeholder="ยอดมัดจำวันนี้"
                            className="h-8 bg-background text-xs font-semibold tabular-nums"
                          />
                          <div className="flex items-center justify-between rounded-md bg-amber-50 px-2.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
                            <span>คงเหลือ</span>
                            <span className="tabular-nums">
                              ฿{Math.max(0, netAmount - (Number(depositAmount) || 0)).toLocaleString("th-TH")}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {(paymentMethod === "transfer" || paymentMethod === "mixed") && netAmount > 0 && (
                    <div className="mt-1 space-y-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setQrModalOpen(true)}
                        className="h-10 w-full gap-1.5 rounded-xl border-[#14532D]/30 bg-[#F7FAF8] text-xs font-semibold text-[#14532D] hover:bg-[#EEF5F0] dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300"
                      >
                        <QrCode className="h-4 w-4" />
                        แสดง QR PromptPay ล็อกยอด ฿
                        {(paymentMethod === "mixed"
                          ? Number(mixedTransfer) || 0
                          : isPartialDeposit
                            ? Number(depositAmount) || 0
                            : netAmount
                        ).toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </Button>
                      {branchId && (
                        <PosSlipVerifyButton
                          branchId={branchId}
                          expectedAmount={
                            paymentMethod === "mixed"
                              ? Number(mixedTransfer) || 0
                              : isPartialDeposit
                                ? Number(depositAmount) || 0
                                : netAmount
                          }
                        />
                      )}
                    </div>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={isPending || cart.length === 0}
                  className="h-12 w-full gap-2 rounded-xl bg-[#14532D] text-base font-bold text-white shadow-xs hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  {isPending
                    ? "กำลังบันทึกรับงาน..."
                    : `บันทึกรับงาน · ฿${netAmount.toLocaleString("th-TH")}`}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ── MOBILE FLOATING CHECKOUT BAR (< lg) ── */}
      {cart.length > 0 && (
        <div className="fixed inset-x-3 bottom-[4.5rem] z-30 lg:hidden">
          <button
            type="button"
            onClick={() => checkoutRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="flex h-12 w-full items-center justify-between rounded-xl bg-[#14532D] px-4 text-sm font-bold text-white shadow-lg dark:bg-emerald-500 dark:text-[#0C1610]"
          >
            <span>ใบรับงาน · {totalItemCount} รายการ</span>
            <span className="tabular-nums">฿{netAmount.toLocaleString("th-TH")} → ไปชำระเงิน</span>
          </button>
        </div>
      )}

      {/* ── POST-CHECKOUT ACTION MODAL (Print 58mm/Tag/A4, Photos, Tracking QR, Next) ── */}
      {completedOrder && !printState && !photoModalOpen && !shareModalOpen && (
        <ModalBackdrop onClose={resetForNextCustomer}>
          <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="border-b border-border bg-[#EEF5F0] px-5 py-4 dark:bg-emerald-950/40">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#14532D] dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" />
                    บันทึกรับงานสำเร็จ
                  </div>
                  <div className="mt-1 font-mono text-lg font-bold text-foreground">
                    {completedOrder.receipt_no || completedOrder.order_no}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {completedOrder.customer_name} · ยอดสุทธิ{" "}
                    <strong className="tabular-nums text-foreground">
                      ฿{completedOrder.net_amount.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </strong>
                    {completedOrder.due_date ? ` · นัดรับ ${formatThaiFullDate(completedOrder.due_date)}` : ""}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetForNextCustomer}
                  aria-label="ปิด"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3 p-5">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground">พิมพ์เอกสาร</p>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    onClick={() => setPrintState({ order: completedOrder, format: "slip58" })}
                    className="h-11 gap-1.5 bg-[#14532D] text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                  >
                    <Printer className="h-4 w-4" /> พิมพ์สลิป 58mm
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setPrintState({ order: completedOrder, format: "tag58" })}
                    className="h-11 gap-1.5 text-xs font-semibold"
                  >
                    <Tag className="h-4 w-4" /> แท็กติดของ 58mm
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPrintState({ order: completedOrder, format: "a4" })}
                  className="h-10 w-full gap-1.5 text-xs font-semibold"
                >
                  <FileText className="h-4 w-4" /> พิมพ์ใบเสร็จเต็มรูป A4
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPhotoModalOpen(true)}
                  className="h-11 gap-1.5 text-xs font-semibold"
                >
                  <Camera className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                  ถ่าย/อัปรูปก่อนทำ ({completedOrder.before_photos.length})
                </Button>
                {completedOrder.public_token && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShareModalOpen(true)}
                    className="h-11 gap-1.5 text-xs font-semibold"
                  >
                    <Share2 className="h-4 w-4" /> QR / ลิงก์ติดตาม
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  onClick={resetForNextCustomer}
                  className="h-11 flex-1 bg-foreground text-sm font-semibold text-background hover:bg-foreground/90"
                >
                  รับงานลูกค้าคนถัดไป
                </Button>
                <Link href="/pos/queue">
                  <Button type="button" variant="outline" className="h-11 px-3 text-xs font-semibold">
                    ไปหน้าคิวงาน
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}

      {/* ── PRINT MODAL (58mm / Tag / A4) ── */}
      {printState && (
        <PosReceiptPrintModal
          order={printState.order}
          shopProfile={shopProfile}
          initialFormat={printState.format}
          onClose={() => setPrintState(null)}
        />
      )}

      {/* ── MULTI-PHOTO MODAL (Camera + Gallery) ── */}
      {completedOrder && photoModalOpen && (
        <OrderPhotosModal
          order={completedOrder}
          initialStage="before"
          canEdit={canManageServices}
          onClose={() => setPhotoModalOpen(false)}
          onPhotosChange={(_id, stage, photos) => {
            setCompletedOrder((prev) =>
              prev
                ? stage === "before"
                  ? { ...prev, before_photos: photos }
                  : { ...prev, after_photos: photos }
                : prev
            );
          }}
        />
      )}

      {/* ── SHARE TRACKING QR MODAL ── */}
      {completedOrder && shareModalOpen && completedOrder.public_token && (
        <ModalBackdrop onClose={() => setShareModalOpen(false)}>
          <div className="my-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">ลิงก์ติดตามงานสำหรับลูกค้า</h3>
                <p className="text-xs text-muted-foreground">
                  {completedOrder.order_no} · {completedOrder.customer_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="ปิดหน้าต่างแชร์"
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
              <div className="space-y-2">
                <Button
                  type="button"
                  onClick={() => copyTracking("msg")}
                  className="h-10 w-full gap-1.5 bg-[#14532D] text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  {copiedMode === "msg" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  คัดลอกข้อความ + ลิงก์ส่งใน LINE
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => copyTracking("link")}
                    className="h-9 gap-1.5 text-xs"
                  >
                    {copiedMode === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    คัดลอกลิงก์
                  </Button>
                  <a
                    href={`/track/${completedOrder.public_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> เปิดดูหน้าจริง
                  </a>
                </div>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}

      <PromptPayQrModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        promptPayId={shopProfile.promptPayId}
        amount={netAmount}
        shopName={shopProfile.name}
        bankName={shopProfile.bankName}
        bankBranch={shopProfile.bankBranch}
        bankAccountNo={shopProfile.bankAccountNo}
        bankAccountName={shopProfile.bankAccountName}
      />
    </div>
  );
}
