import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { type Item, useSaveItem } from '../../lib/queries/items';
import type { Supplier } from '../../lib/queries/suppliers';
import { todayIso } from '../../lib/format';
import { ITEM_CATEGORIES } from '../../lib/itemCategories';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

const Req = () => <span className="text-[var(--red)]">*</span>;

export default function ItemModal({
  item,
  suppliers,
  existingCategories,
  onClose,
}: {
  item: Item | null;
  suppliers: Supplier[];
  existingCategories: string[];
  onClose: () => void;
}) {
  const { auth } = useAuth();
  const toast = useToast();
  const save = useSaveItem();

  const categoryOptions = [...new Set([...ITEM_CATEGORIES, ...existingCategories])].sort((a, b) => a.localeCompare(b, 'th'));

  const [name, setName] = useState(item?.name ?? '');
  const [itemType, setItemType] = useState<Item['item_type']>(item?.item_type ?? 'consumable');
  const [category, setCategory] = useState(item?.category ?? '');
  const [baseUnit, setBaseUnit] = useState(item?.base_unit ?? '');
  const [purchaseUnit, setPurchaseUnit] = useState(item?.purchase_unit ?? '');
  const [purchaseUnitQty, setPurchaseUnitQty] = useState(item?.purchase_unit_qty ?? 1);
  const [minStock, setMinStock] = useState(item?.default_min_stock_level ?? 0);

  const [initQty, setInitQty] = useState(0);
  const [initTotal, setInitTotal] = useState(0);
  const [initSupplier, setInitSupplier] = useState('');
  const [initDate, setInitDate] = useState(todayIso());

  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !category.trim() || !baseUnit.trim() || !purchaseUnit.trim()) {
      setError('กรุณากรอกข้อมูลให้ครบทุกช่องที่มีเครื่องหมาย *');
      return;
    }
    if (purchaseUnitQty <= 0) {
      setError('อัตราแปลงหน่วยต้องมากกว่า 0');
      return;
    }
    if (initDate > todayIso()) {
      setError('วันที่รับของเข้าเป็นวันที่ในอนาคตไม่ได้');
      return;
    }
    try {
      await save.mutateAsync({
        id: item?.id ?? null,
        payload: {
          name: name.trim(),
          item_type: itemType,
          category: category.trim(),
          base_unit: baseUnit.trim(),
          purchase_unit: purchaseUnit.trim(),
          purchase_unit_qty: purchaseUnitQty,
          default_min_stock_level: minStock,
        },
        initialStock: item
          ? null
          : { qty: initQty, total: initTotal, supplierId: initSupplier || null, date: initDate, performedBy: auth!.userId },
        performedBy: auth!.userId,
      });
      toast.success(item ? 'แก้ไขข้อมูลสินค้าแล้ว' : 'เพิ่มสินค้าใหม่เรียบร้อย');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <Modal title={item ? 'แก้ไขสินค้า' : 'เพิ่มสินค้าใหม่'} onClose={onClose} maxWidth={560}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="sub-panel">
          <div className="text-xs font-bold text-[var(--muted)] mb-2.5">ข้อมูลสินค้า</div>
          <label>
            <span>ชื่อสินค้า <Req /></span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="mb-0">
              <span>ประเภท <Req /></span>
              <select value={itemType} onChange={(e) => setItemType(e.target.value as Item['item_type'])}>
                <option value="consumable">สิ้นเปลือง</option>
                <option value="inventory">คงคลัง</option>
              </select>
            </label>
            <label className="mb-0">
              <span>หมวดหมู่ <Req /></span>
              <input value={category} onChange={(e) => setCategory(e.target.value)} list="item_category_datalist" placeholder="เลือกหรือพิมพ์หมวดหมู่ใหม่" />
              <datalist id="item_category_datalist">
                {categoryOptions.map((c) => <option key={c} value={c} />)}
              </datalist>
            </label>
          </div>
        </div>

        <div className="sub-panel">
          <div className="text-xs font-bold text-[var(--muted)] mb-2.5">หน่วยนับ</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <label className="mb-0">
              <span>หน่วยฐาน (เช่น ml, g, ชิ้น) <Req /></span>
              <input value={baseUnit} onChange={(e) => setBaseUnit(e.target.value)} />
            </label>
            <label className="mb-0">
              <span>หน่วยซื้อ <Req /></span>
              <input value={purchaseUnit} onChange={(e) => setPurchaseUnit(e.target.value)} />
            </label>
          </div>
          <label className="mb-0">
            <span>1 หน่วยซื้อ = กี่หน่วยฐาน <Req /></span>
            <input type="number" inputMode="decimal" min={0.001} step={0.001} className="num" value={purchaseUnitQty}
              onChange={(e) => setPurchaseUnitQty(+e.target.value)} />
          </label>
        </div>

        <div className="sub-panel">
          <div className="text-xs font-bold text-[var(--muted)] mb-2.5">การแจ้งเตือนสต๊อก (ไม่บังคับ)</div>
          <label className="mb-0">
            จุดสั่งซื้อขั้นต่ำ
            <input type="number" inputMode="numeric" min={0} className="num" value={minStock} onChange={(e) => setMinStock(+e.target.value)} />
            <span className="helper-text">ใส่ 0 = ปิดแจ้งเตือนสต๊อกต่ำสำหรับสินค้านี้</span>
          </label>
        </div>

        {!item && (
          <div className="sub-panel">
            <div className="text-xs font-bold text-[var(--muted)] mb-2.5">สต๊อกเริ่มต้น (ไม่บังคับ)</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <label className="mb-0">
                จำนวน (หน่วยซื้อ)
                <input type="number" inputMode="decimal" min={0} className="num" value={initQty} onChange={(e) => setInitQty(+e.target.value)} />
              </label>
              <label className="mb-0">
                ยอดที่จ่ายจริงทั้งหมด (฿)
                <input type="number" inputMode="decimal" min={0} className="num" value={initTotal} onChange={(e) => setInitTotal(+e.target.value)} />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="mb-0">
                Supplier
                <select value={initSupplier} onChange={(e) => setInitSupplier(e.target.value)}>
                  <option value="">- ไม่ระบุ -</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="mb-0">
                วันที่รับของเข้า
                <input type="date" max={todayIso()} value={initDate} onChange={(e) => setInitDate(e.target.value)} />
              </label>
            </div>
          </div>
        )}

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={save.isPending}>
            {save.isPending ? 'กำลังบันทึก...' : 'บันทึกสินค้า'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
