import { useEffect, useState } from 'react';
import { useBizSettings, useSaveSettings } from '../../lib/queries/settings';
import {
  DEFAULT_SERVICE_CATALOG,
  SERVICE_CATEGORIES,
  type ServiceCategory,
  type ServicePreset,
} from '../../lib/serviceCatalog';
import { IconPlus, IconTrash } from '../../components/Icons';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

export default function SizePricesSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, isLoading } = useBizSettings();
  const save = useSaveSettings();

  const [prices, setPrices] = useState({ s: 200, m: 400, l: 600, xl: 800 });
  const [catalog, setCatalog] = useState<ServicePreset[]>(DEFAULT_SERVICE_CATALOG);
  const [filterCat, setFilterCat] = useState<ServiceCategory | 'all'>('all');

  const [newCat, setNewCat] = useState<ServiceCategory>('bag_spa');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setPrices({ s: data.price_s, m: data.price_m, l: data.price_l, xl: data.price_xl });
    setCatalog(data.service_catalog);
  }, [data]);

  const submitSizes = async () => {
    setError(null);
    try {
      await save.mutateAsync({ price_s: prices.s, price_m: prices.m, price_l: prices.l, price_xl: prices.xl });
      toast.success('บันทึกราคารองเท้าต่อไซส์เรียบร้อย');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const addService = () => {
    const trimmed = newName.trim();
    if (!trimmed) { setError('กรุณากรอกชื่อบริการ'); return; }
    if (newPrice < 0) { setError('กรุณากรอกราคาที่ถูกต้อง'); return; }
    setError(null);
    setCatalog((prev) => [
      ...prev,
      { id: `svc_${Date.now()}`, category: newCat, name: trimmed, price: newPrice },
    ]);
    setNewName('');
    setNewPrice(0);
  };

  const updateItem = (id: string, patch: Partial<ServicePreset>) => {
    setCatalog((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const removeItem = (id: string) => {
    setCatalog((prev) => prev.filter((item) => item.id !== id));
  };

  const resetDefaults = async () => {
    const ok = await confirm({
      title: 'คืนค่ารายการบริการมาตรฐาน?',
      message: 'รายการบริการที่แก้ไขไว้จะถูกแทนที่ด้วยรายการมาตรฐานเริ่มต้น (จะมีผลหลังกดบันทึกแคตตาล็อก)',
      confirmLabel: 'คืนค่ามาตรฐาน',
    });
    if (!ok) return;
    setCatalog(DEFAULT_SERVICE_CATALOG);
  };

  const submitCatalog = async () => {
    setError(null);
    const cleaned = catalog
      .map((c) => ({ ...c, name: c.name.trim(), price: Math.max(Number(c.price) || 0, 0) }))
      .filter((c) => c.name.length > 0);
    if (!cleaned.length) { setError('ต้องมีรายการบริการอย่างน้อย 1 รายการ'); return; }
    try {
      await save.mutateAsync({ service_catalog_json: JSON.stringify(cleaned) });
      toast.success(`บันทึกแคตตาล็อกบริการ (${cleaned.length} รายการ) เรียบร้อย`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  if (isLoading) return <div className="card"><SkeletonRows rows={5} /></div>;

  const visibleItems = filterCat === 'all' ? catalog : catalog.filter((c) => c.category === filterCat);

  return (
    <div className="flex flex-col gap-5">
      {/* Shoe Size Prices */}
      <div className="card max-w-2xl">
        <h2 className="mb-1">ราคาสปา / ซักรองเท้าต่อไซส์ (บาท/คู่)</h2>
        <p className="helper-text mb-4">ราคาเริ่มต้นที่จะถูกนำไปคำนวณในหน้าบันทึกยอดขายประจำวัน</p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          {(['s', 'm', 'l', 'xl'] as const).map((sz) => (
            <label key={sz} className="mb-0">
              Size {sz.toUpperCase()}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                className="num"
                value={prices[sz]}
                onChange={(e) => setPrices((p) => ({ ...p, [sz]: +e.target.value || 0 }))}
              />
            </label>
          ))}
        </div>
        <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submitSizes} disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกราคารองเท้า'}
        </button>
      </div>

      {/* Luxury Service Catalog (Bags, Repair, Hats, Brandname) */}
      <div className="card">
        <div className="card-head">
          <div>
            <h2>แคตตาล็อกบริการมาตรฐาน (กระเป๋า · ซ่อม · หมวก · แบรนด์เนม)</h2>
            <p className="helper-text mt-0.5">รายการเหล่านี้จะแสดงเป็นปุ่มกดเลือกด่วนในหน้าบันทึกยอดขายทุกเครื่อง</p>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetDefaults}>
            คืนค่ามาตรฐาน
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-4" style={{ scrollbarWidth: 'none' }}>
          <button
            type="button"
            className={`btn btn-sm shrink-0 ${filterCat === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilterCat('all')}
          >
            ทั้งหมด ({catalog.length})
          </button>
          {SERVICE_CATEGORIES.map((c) => {
            const count = catalog.filter((x) => x.category === c.key).length;
            return (
              <button
                key={c.key}
                type="button"
                className={`btn btn-sm shrink-0 ${filterCat === c.key ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setFilterCat(c.key);
                  setNewCat(c.key);
                }}
              >
                {c.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Editable Service List */}
        <div className="flex flex-col gap-2.5 mb-5">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="rounded-lg bg-[var(--surface-alt)] border border-[var(--border)] p-3 grid grid-cols-12 gap-2.5 items-center"
            >
              <select
                aria-label="หมวดบริการ"
                className="col-span-12 sm:col-span-3"
                value={item.category}
                onChange={(e) => updateItem(item.id, { category: e.target.value as ServiceCategory })}
              >
                {SERVICE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
              <input
                aria-label="ชื่อบริการ"
                className="col-span-12 sm:col-span-5"
                value={item.name}
                onChange={(e) => updateItem(item.id, { name: e.target.value })}
              />
              <div className="col-span-9 sm:col-span-3 flex items-center gap-1.5">
                <input
                  type="number"
                  inputMode="numeric"
                  aria-label={`ราคา ${item.name}`}
                  min={0}
                  className="num text-right"
                  value={item.price}
                  onChange={(e) => updateItem(item.id, { price: Math.max(0, +e.target.value || 0) })}
                />
                <span className="text-xs text-[var(--muted)] shrink-0">฿</span>
              </div>
              <div className="col-span-3 sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  className="btn btn-danger-soft btn-icon"
                  aria-label={`ลบ ${item.name}`}
                  onClick={() => removeItem(item.id)}
                >
                  <IconTrash width={15} height={15} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add New Preset */}
        <div className="sub-panel mb-5">
          <div className="text-xs font-bold text-[var(--muted)] mb-2.5">เพิ่มรายการบริการใหม่</div>
          <div className="grid grid-cols-12 gap-2.5 items-end">
            <label className="col-span-12 sm:col-span-3 mb-0">
              หมวดหมู่
              <select value={newCat} onChange={(e) => setNewCat(e.target.value as ServiceCategory)}>
                {SERVICE_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </label>
            <label className="col-span-12 sm:col-span-5 mb-0">
              ชื่อบริการ
              <input
                placeholder="เช่น สปากระเป๋า Hermès / เปลี่ยนซับใน"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
            </label>
            <label className="col-span-7 sm:col-span-2 mb-0">
              ราคามาตรฐาน (฿)
              <input
                type="number"
                inputMode="numeric"
                min={0}
                className="num"
                value={newPrice || ''}
                onChange={(e) => setNewPrice(Math.max(0, +e.target.value || 0))}
              />
            </label>
            <button type="button" className="btn btn-soft col-span-5 sm:col-span-2" onClick={addService}>
              <IconPlus width={15} height={15} />
              <span>เพิ่ม</span>
            </button>
          </div>
        </div>

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submitCatalog} disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกแคตตาล็อกบริการ'}
        </button>
      </div>
    </div>
  );
}
