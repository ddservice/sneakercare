import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useSaveSale, useSales } from '../../lib/queries/sales';
import { useBizSettings } from '../../lib/queries/settings';
import { loadExtraServicesCatalog, rememberExtraService, type ExtraServiceCatalogEntry } from '../../lib/extraServicesCatalog';
import {
  DEFAULT_SERVICE_CATALOG,
  inferServiceCategory,
  lineQty,
  lineSubtotal,
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_MAP,
  type SaleExtraLine,
  type ServiceCategory,
  type ServicePreset,
} from '../../lib/serviceCatalog';
import { fc, todayIso } from '../../lib/format';
import { IconClose, IconMinus, IconPlus } from '../../components/Icons';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

type PaymentStatus = 'ชำระครบ' | 'ชำระบางส่วน' | 'ค้างชำระ';

/** สถานะการชำระคำนวณจาก "จำนวนเงินที่รับจริง" เทียบกับยอดรวมเสมอ — ไม่ให้ผู้ใช้เลือกเองแยกต่างหาก */
export function paymentStatusFor(received: number, total: number): PaymentStatus {
  if (received >= total) return 'ชำระครบ';
  if (received <= 0) return 'ค้างชำระ';
  return 'ชำระบางส่วน';
}

interface SaleDraft {
  qty: { s: number; m: number; l: number; xl: number };
  disc: { s: number; m: number; l: number; xl: number };
  extraLines: SaleExtraLine[];
  transferAmount: number;
  cashAmount: number;
  receivedAmount: number;
}

const draftKey = (date: string) => `sale_draft_${date}`;
const isEmptyDraft = (d: SaleDraft) =>
  d.qty.s === 0 && d.qty.m === 0 && d.qty.l === 0 && d.qty.xl === 0 &&
  d.extraLines.length === 0 && d.transferAmount === 0 && d.cashAmount === 0 && d.receivedAmount === 0;

export default function SaleEntryForm() {
  const { auth } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [date, setDate] = useState(todayIso());
  const { data: existingSales } = useSales(date, date);
  const { data: biz } = useBizSettings();
  const save = useSaveSale();

  const DEFAULT_PRICE = { s: biz?.price_s ?? 200, m: biz?.price_m ?? 400, l: biz?.price_l ?? 600, xl: biz?.price_xl ?? 800 };
  const serviceCatalog = biz?.service_catalog ?? DEFAULT_SERVICE_CATALOG;

  const [qty, setQty] = useState({ s: 0, m: 0, l: 0, xl: 0 });
  const [disc, setDisc] = useState({ s: 0, m: 0, l: 0, xl: 0 });
  const [showDiscounts, setShowDiscounts] = useState(false);

  const [activeCategory, setActiveCategory] = useState<ServiceCategory>('bag_spa');
  const [extraLines, setExtraLines] = useState<SaleExtraLine[]>([]);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customCategory, setCustomCategory] = useState<ServiceCategory>('bag_spa');
  const [extraName, setExtraName] = useState('');
  const [extraPrice, setExtraPrice] = useState(0);
  const [extraCatalog, setExtraCatalog] = useState<ExtraServiceCatalogEntry[]>(() => loadExtraServicesCatalog());

  const [transferAmount, setTransferAmount] = useState(0);
  const [cashAmount, setCashAmount] = useState(0);
  const [receivedAmount, setReceivedAmount] = useState(0);
  const receivedTouchedRef = useRef(false);

  const [formError, setFormError] = useState<string | null>(null);

  const hasTriedLoadRef = useRef(false);
  const skipNextSaveRef = useRef(false);

  useEffect(() => {
    if (hasTriedLoadRef.current || existingSales === undefined) return;
    hasTriedLoadRef.current = true;
    if (existingSales.length > 0) return;
    try {
      const raw = localStorage.getItem(draftKey(date));
      if (!raw) return;
      const d: SaleDraft = JSON.parse(raw);
      skipNextSaveRef.current = true;
      setQty(d.qty); setDisc(d.disc);
      setExtraLines(
        (d.extraLines || []).map((l) => ({
          name: l.name,
          price: l.price,
          qty: lineQty(l),
          category: l.category ?? inferServiceCategory(l.name),
        })),
      );
      if (d.disc.s || d.disc.m || d.disc.l || d.disc.xl) setShowDiscounts(true);
      setTransferAmount(d.transferAmount); setCashAmount(d.cashAmount);
      setReceivedAmount(d.receivedAmount);
      receivedTouchedRef.current = true;
      toast.info(`กู้คืนร่างยอดขายวันที่ ${date} ที่กรอกค้างไว้แล้ว`);
    } catch {
      // ร่างเสีย/อ่านไม่ได้ ข้ามไปเงียบๆ
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingSales, date]);

  useEffect(() => {
    if (skipNextSaveRef.current) { skipNextSaveRef.current = false; return; }
    const draft: SaleDraft = { qty, disc, extraLines, transferAmount, cashAmount, receivedAmount };
    if (isEmptyDraft(draft)) { localStorage.removeItem(draftKey(date)); return; }
    localStorage.setItem(draftKey(date), JSON.stringify(draft));
  }, [date, qty, disc, extraLines, transferAmount, cashAmount, receivedAmount]);

  const extraTotal = extraLines.reduce((s, l) => s + lineSubtotal(l), 0);
  const extraCount = extraLines.reduce((s, l) => s + lineQty(l), 0);
  const netBySize = {
    s: Math.max(qty.s * DEFAULT_PRICE.s - disc.s, 0),
    m: Math.max(qty.m * DEFAULT_PRICE.m - disc.m, 0),
    l: Math.max(qty.l * DEFAULT_PRICE.l - disc.l, 0),
    xl: Math.max(qty.xl * DEFAULT_PRICE.xl - disc.xl, 0),
  };
  const grossAmount = qty.s * DEFAULT_PRICE.s + qty.m * DEFAULT_PRICE.m + qty.l * DEFAULT_PRICE.l + qty.xl * DEFAULT_PRICE.xl + extraTotal;
  const sizeDiscountTotal = disc.s + disc.m + disc.l + disc.xl;
  const totalAmount = netBySize.s + netBySize.m + netBySize.l + netBySize.xl + extraTotal;
  const totalPairs = qty.s + qty.m + qty.l + qty.xl;
  const paymentStatus = paymentStatusFor(receivedAmount, totalAmount);
  const outstanding = Math.max(totalAmount - receivedAmount, 0);

  useEffect(() => {
    if (receivedTouchedRef.current) return;
    setReceivedAmount(totalAmount);
  }, [totalAmount]);

  const stepQty = (sz: 's' | 'm' | 'l' | 'xl', delta: number) => {
    setFormError(null);
    setQty((q) => ({ ...q, [sz]: Math.max(0, q[sz] + delta) }));
  };

  const addPresetService = (preset: ServicePreset) => {
    setFormError(null);
    setExtraLines((prev) => {
      const idx = prev.findIndex((l) => l.name === preset.name && l.price === preset.price && l.category === preset.category);
      if (idx >= 0) {
        return prev.map((l, i) => (i === idx ? { ...l, qty: lineQty(l) + 1 } : l));
      }
      return [...prev, { name: preset.name, price: preset.price, qty: 1, category: preset.category }];
    });
  };

  const updateExtraLine = (idx: number, patch: Partial<SaleExtraLine>) => {
    setExtraLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const stepExtraQty = (idx: number, delta: number) => {
    setExtraLines((prev) =>
      prev.flatMap((l, i) => {
        if (i !== idx) return [l];
        const nextQty = lineQty(l) + delta;
        return nextQty <= 0 ? [] : [{ ...l, qty: nextQty }];
      }),
    );
  };

  const removeExtraLine = (idx: number) => setExtraLines((prev) => prev.filter((_, i) => i !== idx));

  const onReceivedChange = (val: number) => {
    receivedTouchedRef.current = true;
    const clean = Math.max(0, val);
    setReceivedAmount(clean);
    setTransferAmount((t) => {
      const nextTransfer = Math.min(t, clean);
      setCashAmount(Math.max(clean - nextTransfer, 0));
      return nextTransfer;
    });
  };
  const onTransferChange = (val: number) => {
    const clean = Math.max(0, val);
    setTransferAmount(clean);
    setCashAmount(Math.max(receivedAmount - clean, 0));
  };
  const onCashChange = (val: number) => {
    const clean = Math.max(0, val);
    setCashAmount(clean);
    setTransferAmount(Math.max(receivedAmount - clean, 0));
  };

  const addCustomExtraLine = () => {
    const name = extraName.trim();
    if (!name) { setFormError('กรุณาระบุชื่อบริการ'); return; }
    if (extraPrice <= 0) { setFormError('กรุณาระบุราคาบริการ'); return; }
    setFormError(null);
    setExtraLines((prev) => [...prev, { name, price: extraPrice, qty: 1, category: customCategory }]);
    rememberExtraService(name, extraPrice);
    setExtraCatalog((prev) => (prev.some((s) => s.name === name) ? prev : [...prev, { name, price: extraPrice }]));
    setExtraName(''); setExtraPrice(0);
  };

  const onExtraNameChange = (name: string) => {
    setExtraName(name);
    const knownPrice = extraCatalog.find((s) => s.name === name.trim())?.price;
    if (knownPrice !== undefined) setExtraPrice(knownPrice);
  };

  const submit = async () => {
    setFormError(null);
    if (totalPairs === 0 && extraTotal === 0) {
      setFormError('กรุณาเลือกรายการรองเท้า หรือบริการสปา/ซ่อม อย่างน้อย 1 รายการ');
      return;
    }
    if (existingSales?.length) {
      const ok = await confirm({
        title: 'ยืนยันการบันทึกทับยอดขายเดิม',
        message: `พบข้อมูลยอดขายของวันที่ ${date} อยู่ในระบบแล้ว ต้องการบันทึกแก้ไขแทนข้อมูลเดิมหรือไม่?`,
        confirmLabel: 'บันทึกทับ',
      });
      if (!ok) return;
    }
    try {
      await save.mutateAsync({
        date,
        extraItems: extraLines.length ? JSON.stringify(extraLines) : '',
        sizeS: qty.s, sizeM: qty.m, sizeL: qty.l, sizeXl: qty.xl,
        grossAmount, discount: sizeDiscountTotal, totalAmount,
        transferAmount, cashAmount, paymentStatus, receivedAmount,
        recordedBy: auth?.displayName || auth?.username || 'Staff',
      });
      localStorage.removeItem(draftKey(date));
      toast.success(`บันทึกยอดขายวันที่ ${date} เรียบร้อย (${fc(totalAmount)} ฿)`);
      setQty({ s: 0, m: 0, l: 0, xl: 0 });
      setDisc({ s: 0, m: 0, l: 0, xl: 0 });
      setShowDiscounts(false);
      setExtraLines([]);
      setTransferAmount(0); setCashAmount(0); setReceivedAmount(0);
      receivedTouchedRef.current = false;
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const presetsInCategory = serviceCatalog.filter((p) => p.category === activeCategory);

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h2>บันทึกยอดขายประจำวัน</h2>
          {existingSales && existingSales.length > 0 && (
            <span className="badge badge-amber mt-1">วันที่ {date} มีข้อมูลบันทึกแล้ว</span>
          )}
        </div>
        <div className="w-full sm:w-44">
          <input
            type="date"
            aria-label="วันที่ขาย"
            max={todayIso()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
      </div>

      {/* Section 1: Shoe Cleaning (POS Stepper) */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h3 className="text-sm font-semibold">สปา / ซักรองเท้า</h3>
        <span className="text-xs font-medium text-[var(--muted)] num">{totalPairs} คู่</span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        {(['s', 'm', 'l', 'xl'] as const).map((sz) => {
          const active = qty[sz] > 0;
          return (
            <div
              key={sz}
              className="rounded-xl border p-3.5 transition-colors flex flex-col gap-2.5"
              style={{
                backgroundColor: active ? 'var(--primary-soft)' : 'var(--surface-alt)',
                borderColor: active ? 'var(--primary)' : 'var(--border)',
              }}
            >
              <div className="flex items-baseline justify-between gap-1">
                <span className="font-bold text-base">Size {sz.toUpperCase()}</span>
                <span className="text-xs font-medium text-[var(--muted)] num">{DEFAULT_PRICE[sz]} ฿</span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn btn-secondary btn-icon shrink-0"
                  aria-label={`ลดจำนวน Size ${sz.toUpperCase()}`}
                  onClick={() => stepQty(sz, -1)}
                  disabled={qty[sz] === 0}
                >
                  <IconMinus width={16} height={16} />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  aria-label={`จำนวนคู่ Size ${sz.toUpperCase()}`}
                  className="text-center font-bold num px-1"
                  value={qty[sz]}
                  onChange={(e) => setQty((q) => ({ ...q, [sz]: Math.max(0, +e.target.value || 0) }))}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-icon shrink-0"
                  aria-label={`เพิ่มจำนวน Size ${sz.toUpperCase()}`}
                  onClick={() => stepQty(sz, 1)}
                >
                  <IconPlus width={16} height={16} />
                </button>
              </div>

              {showDiscounts && (
                <label className="mb-0">
                  ส่วนลด (฿)
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    className="num"
                    value={disc[sz]}
                    onChange={(e) => setDisc((d) => ({ ...d, [sz]: Math.max(0, +e.target.value || 0) }))}
                  />
                </label>
              )}

              <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--border)]">
                <span className="text-[var(--muted)]">รวม</span>
                <span className="font-semibold num text-[var(--text)]">{fc(netBySize[sz])} ฿</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mb-5">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setShowDiscounts((v) => !v)}
        >
          {showDiscounts ? 'ซ่อนช่องส่วนลดรองเท้า' : '+ ระบุส่วนลดรายไซส์'}
          {sizeDiscountTotal > 0 && ` (ลด ${fc(sizeDiscountTotal)} ฿)`}
        </button>
      </div>

      {/* Section 2: Quick-Tap Luxury Service Catalog (Bags, Repair, Hats, Brandname) */}
      <div className="sub-panel mb-5">
        <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold">สปากระเป๋า · ซ่อมกระเป๋า · หมวก · แบรนด์เนม</h3>
            <p className="helper-text">แตะรายการเพื่อเพิ่มเข้าบิลทันที ปรับราคาหรือจำนวนต่อชิ้นได้</p>
          </div>
          {extraCount > 0 && (
            <span className="badge badge-green num">{extraCount} ชิ้น · {fc(extraTotal)} ฿</span>
          )}
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-3" style={{ scrollbarWidth: 'none' }}>
          {SERVICE_CATEGORIES.map((cat) => {
            const catQty = extraLines
              .filter((l) => (l.category ?? inferServiceCategory(l.name)) === cat.key)
              .reduce((s, l) => s + lineQty(l), 0);
            const active = activeCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                className={`btn btn-sm shrink-0 ${active ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setActiveCategory(cat.key);
                  setCustomCategory(cat.key);
                }}
              >
                <span>{cat.label}</span>
                {catQty > 0 && (
                  <span
                    className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[11px] font-bold num"
                    style={{
                      backgroundColor: active ? 'var(--primary-fg)' : 'var(--primary-soft)',
                      color: active ? 'var(--primary)' : 'var(--primary-ink)',
                    }}
                  >
                    {catQty}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Quick-Tap Preset Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-3">
          {presetsInCategory.map((preset) => {
            const inBillQty = extraLines
              .filter((l) => l.name === preset.name && l.category === preset.category)
              .reduce((s, l) => s + lineQty(l), 0);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => addPresetService(preset)}
                className="text-left rounded-lg border px-3 py-2.5 flex items-center justify-between gap-2 transition-colors min-h-[48px]"
                style={{
                  backgroundColor: inBillQty > 0 ? 'var(--primary-soft)' : 'var(--surface)',
                  borderColor: inBillQty > 0 ? 'var(--primary)' : 'var(--border)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-[var(--text)] leading-snug">{preset.name}</div>
                  <div className="text-xs font-semibold text-[var(--muted)] num">{fc(preset.price)} ฿</div>
                </div>
                <span
                  className="inline-flex items-center justify-center w-7 h-7 rounded-full shrink-0 text-xs font-bold num"
                  style={{
                    backgroundColor: inBillQty > 0 ? 'var(--primary)' : 'var(--surface-alt)',
                    color: inBillQty > 0 ? 'var(--primary-fg)' : 'var(--muted)',
                  }}
                >
                  {inBillQty > 0 ? inBillQty : <IconPlus width={14} height={14} />}
                </span>
              </button>
            );
          })}
        </div>

        {/* Toggle Custom Ad-hoc Item */}
        <div className="pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowCustomForm((v) => !v)}
          >
            {showCustomForm ? 'ซ่อนฟอร์มรายการกำหนดเอง' : '+ เพิ่มงานซ่อม / บริการกำหนดเอง'}
          </button>

          {showCustomForm && (
            <div className="grid grid-cols-12 gap-2 mt-2.5">
              <select
                aria-label="หมวดบริการกำหนดเอง"
                className="col-span-12 sm:col-span-3"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value as ServiceCategory)}
              >
                {SERVICE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
              <input
                className="col-span-12 sm:col-span-5"
                placeholder="ชื่อบริการ เช่น ซ่อมหูจับ LV / สปาเข็มขัด"
                value={extraName}
                onChange={(e) => onExtraNameChange(e.target.value)}
                list="extra_services_datalist"
              />
              <input
                type="number"
                inputMode="numeric"
                className="col-span-7 sm:col-span-2 num"
                placeholder="ราคา (฿)"
                min={0}
                value={extraPrice || ''}
                onChange={(e) => setExtraPrice(Math.max(0, +e.target.value || 0))}
              />
              <button type="button" className="btn btn-soft col-span-5 sm:col-span-2" onClick={addCustomExtraLine}>
                <IconPlus width={15} height={15} />
                <span>เพิ่ม</span>
              </button>
              <datalist id="extra_services_datalist">
                {extraCatalog.map((s) => <option key={s.name} value={s.name} />)}
              </datalist>
            </div>
          )}
        </div>

        {/* Selected Luxury Services in Today's Bill */}
        {extraLines.length > 0 && (
          <div className="mt-3.5 pt-3 border-t border-[var(--border)]">
            <div className="text-xs font-bold text-[var(--muted)] mb-2">รายการบริการที่เลือก ({extraCount} ชิ้น)</div>
            <div className="flex flex-col gap-2">
              {extraLines.map((l, i) => {
                const catMeta = SERVICE_CATEGORY_MAP[l.category ?? inferServiceCategory(l.name)];
                const q = lineQty(l);
                return (
                  <div
                    key={`${l.name}-${i}`}
                    className="rounded-lg bg-[var(--surface)] border border-[var(--border)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`badge ${catMeta.badgeClass}`}>{catMeta.shortLabel}</span>
                        <span className="font-semibold text-sm">{l.name}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label={`ราคาต่อชิ้น ${l.name}`}
                          min={0}
                          className="num text-right"
                          style={{ width: 92, minHeight: 38, padding: '0.25rem 0.5rem' }}
                          value={l.price}
                          onChange={(e) => updateExtraLine(i, { price: Math.max(0, +e.target.value || 0) })}
                        />
                        <span className="text-xs text-[var(--muted)]">฿</span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="btn btn-secondary btn-icon"
                          style={{ minWidth: 36, minHeight: 36 }}
                          aria-label={`ลดจำนวน ${l.name}`}
                          onClick={() => stepExtraQty(i, -1)}
                        >
                          <IconMinus width={14} height={14} />
                        </button>
                        <span className="w-7 text-center text-sm font-bold num">{q}</span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-icon"
                          style={{ minWidth: 36, minHeight: 36 }}
                          aria-label={`เพิ่มจำนวน ${l.name}`}
                          onClick={() => stepExtraQty(i, 1)}
                        >
                          <IconPlus width={14} height={14} />
                        </button>
                      </div>

                      <span className="font-bold text-sm num min-w-[74px] text-right">{fc(lineSubtotal(l))} ฿</span>

                      <button
                        type="button"
                        className="btn btn-ghost btn-icon text-[var(--red)]"
                        style={{ minWidth: 36, minHeight: 36 }}
                        aria-label={`ลบ ${l.name}`}
                        onClick={() => removeExtraLine(i)}
                      >
                        <IconClose width={15} height={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Section 3: Totals & Payment Split */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] p-4 mb-4">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 pb-3 mb-3 border-b border-[var(--border)]">
          <div>
            <div className="text-xs font-medium text-[var(--muted)]">ยอดรวมสุทธิ ({totalPairs + extraCount} ชิ้นงาน)</div>
            <div className="text-2xl font-bold num text-[var(--primary-ink)]">{fc(totalAmount)} ฿</div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {sizeDiscountTotal > 0 && (
              <span className="text-xs text-[var(--muted)] num">
                ก่อนลด {fc(grossAmount)} ฿ · ลด {fc(sizeDiscountTotal)} ฿
              </span>
            )}
            <span className={`badge ${paymentStatus === 'ชำระครบ' ? 'badge-green' : paymentStatus === 'ค้างชำระ' ? 'badge-red' : 'badge-amber'}`}>
              {paymentStatus}
              {outstanding > 0 && ` (ค้าง ${fc(outstanding)} ฿)`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="mb-0">
            รับเงินวันนี้ทั้งหมด (฿)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              className="num"
              value={receivedAmount}
              onChange={(e) => onReceivedChange(+e.target.value || 0)}
            />
          </label>
          <label className="mb-0">
            รับเงินโอน (฿)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              className="num"
              value={transferAmount}
              onChange={(e) => onTransferChange(+e.target.value || 0)}
            />
          </label>
          <label className="mb-0">
            รับเงินสด (฿)
            <input
              type="number"
              inputMode="decimal"
              min={0}
              className="num"
              value={cashAmount}
              onChange={(e) => onCashChange(+e.target.value || 0)}
            />
          </label>
        </div>

        {receivedAmount > 0 && (
          <div className="flex items-center gap-2 flex-wrap mt-3">
            <span className="text-xs text-[var(--muted)]">กรอกด่วน:</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => { setTransferAmount(receivedAmount); setCashAmount(0); }}
            >
              โอนเต็มจำนวน
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => { setCashAmount(receivedAmount); setTransferAmount(0); }}
            >
              เงินสดเต็มจำนวน
            </button>
          </div>
        )}
      </div>

      {formError && <StatusBanner kind="err">{formError}</StatusBanner>}

      <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
        {save.isPending ? 'กำลังบันทึก...' : `บันทึกยอดขาย (${fc(totalAmount)} ฿)`}
      </button>
    </div>
  );
}
