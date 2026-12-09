import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { type MiscItem, OPEX_ITEMS, useOpexMonth, useSaveOpexFixed } from '../../lib/queries/opex';
import { currentMonthValue, fc2 } from '../../lib/format';
import MonthPicker from '../../components/MonthPicker';
import { IconPlus, IconTrash } from '../../components/Icons';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

const toMonthKey = (val: string) => {
  const [y, mm] = val.split('-');
  return `${mm}/${y}`;
};

type FixedState = Record<string, { amount: number; method: string }>;

export default function OpexFixedSection() {
  const { auth } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [monthVal, setMonthVal] = useState(currentMonthValue());
  const monthKey = toMonthKey(monthVal);
  const { data: opexRows, isLoading } = useOpexMonth(monthKey);
  const save = useSaveOpexFixed();

  const [fixed, setFixed] = useState<FixedState>({});
  const [miscItems, setMiscItems] = useState<MiscItem[]>([]);
  const [miscName, setMiscName] = useState('');
  const [miscAmt, setMiscAmt] = useState(0);
  const [miscItemMethod, setMiscItemMethod] = useState('บัญชีร้าน');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const next: FixedState = {};
    OPEX_ITEMS.forEach((item) => {
      const saved = opexRows?.find((o) => o.key === item.key);
      next[item.key] = { amount: saved?.amount ?? 0, method: saved?.pay_method || 'บัญชีร้าน' };
    });
    setFixed(next);
    const miscJson = opexRows?.find((o) => o.key === 'misc_items_json');
    if (miscJson) {
      try {
        const parsed = JSON.parse(miscJson.name) || [];
        setMiscItems(parsed.map((m: Partial<MiscItem>) => ({ name: m.name || '', amount: m.amount || 0, method: m.method || 'บัญชีร้าน' })));
      } catch { setMiscItems([]); }
    } else {
      setMiscItems([]);
    }
  }, [opexRows]);

  const fixedTotal = OPEX_ITEMS.reduce((s, item) => s + (fixed[item.key]?.amount || 0), 0);
  const miscTotal = miscItems.reduce((s, m) => s + m.amount, 0);
  const grandTotal = fixedTotal + miscTotal;

  const addMisc = () => {
    if (!miscName.trim() || miscAmt <= 0) {
      setError('กรุณากรอกชื่อรายการจิปาถะและจำนวนเงินมากกว่า 0');
      return;
    }
    setError(null);
    setMiscItems((prev) => [...prev, { name: miscName.trim(), amount: miscAmt, method: miscItemMethod }]);
    setMiscName(''); setMiscAmt(0);
  };
  const removeMisc = (idx: number) => setMiscItems((prev) => prev.filter((_, i) => i !== idx));
  const updateMiscMethod = (idx: number, method: string) =>
    setMiscItems((prev) => prev.map((m, i) => (i === idx ? { ...m, method } : m)));

  const submit = async () => {
    setError(null);
    const isEdit = (opexRows?.length ?? 0) > 0;
    if (isEdit) {
      const ok = await confirm({
        title: `บันทึกทับข้อมูลเดือน ${monthKey}?`,
        message: `เดือน ${monthKey} มีข้อมูลค่าใช้จ่ายบันทึกไว้แล้ว ต้องการบันทึกแก้ไขแทนข้อมูลเดิมหรือไม่?`,
        confirmLabel: 'บันทึกทับ',
      });
      if (!ok) return;
    }
    try {
      await save.mutateAsync({
        monthKey, fixed, miscItems,
        recordedBy: auth?.displayName || auth?.username || 'Staff',
        username: auth?.username || '', role: auth?.role || '',
      });
      toast.success(`บันทึกค่าใช้จ่ายเดือน ${monthKey} เรียบร้อย (${fc2(grandTotal)} ฿)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h2>ค่าใช้จ่ายดำเนินการร้าน</h2>
          <p className="helper-text">ประจำเดือน {monthKey}</p>
        </div>
        <MonthPicker value={monthVal} onChange={setMonthVal} />
      </div>

      {isLoading ? (
        <SkeletonRows rows={6} />
      ) : (
        <>
          {/* Desktop Table (>= 768px) */}
          <div className="hidden md:block table-scroll mb-5">
            <table className="data-table">
              <thead>
                <tr>
                  <th>รายการ</th>
                  <th style={{ width: 220 }}>ช่องทางชำระ</th>
                  <th style={{ width: 160, textAlign: 'right' }}>จำนวนเงิน (฿)</th>
                </tr>
              </thead>
              <tbody>
                {OPEX_ITEMS.map((item) => (
                  <tr key={item.key}>
                    <td className="font-medium">{item.name}</td>
                    <td>
                      <select
                        value={fixed[item.key]?.method || 'บัญชีร้าน'}
                        onChange={(e) => setFixed((f) => ({ ...f, [item.key]: { ...f[item.key], method: e.target.value } }))}
                      >
                        <option value="บัญชีร้าน">บัญชีร้าน (เงินโอน)</option>
                        <option value="เงินสดร้าน">เงินสดร้าน</option>
                      </select>
                    </td>
                    <td>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        className="num text-right"
                        value={fixed[item.key]?.amount || 0}
                        onChange={(e) => setFixed((f) => ({ ...f, [item.key]: { ...f[item.key], amount: +e.target.value || 0 } }))}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards (< 768px — zero horizontal scroll) */}
          <div className="md:hidden mobile-list mb-5">
            {OPEX_ITEMS.map((item) => (
              <div key={item.key} className="mobile-row-card">
                <div className="font-semibold text-sm mb-2">{item.name}</div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label={`ช่องทางชำระ ${item.name}`}
                    value={fixed[item.key]?.method || 'บัญชีร้าน'}
                    onChange={(e) => setFixed((f) => ({ ...f, [item.key]: { ...f[item.key], method: e.target.value } }))}
                  >
                    <option value="บัญชีร้าน">บัญชีร้าน (โอน)</option>
                    <option value="เงินสดร้าน">เงินสดร้าน</option>
                  </select>
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label={`จำนวนเงิน ${item.name}`}
                    min={0}
                    className="num text-right"
                    value={fixed[item.key]?.amount || 0}
                    onChange={(e) => setFixed((f) => ({ ...f, [item.key]: { ...f[item.key], amount: +e.target.value || 0 } }))}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Misc Items */}
          <div className="sub-panel mb-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="text-xs font-bold text-[var(--muted)]">ค่าใช้จ่ายจิปาถะอื่นๆ</span>
              <span className="text-xs font-semibold num text-[var(--text)]">รวม {fc2(miscTotal)} ฿</span>
            </div>

            {miscItems.length > 0 && (
              <div className="flex flex-col gap-2 mb-4">
                {miscItems.map((m, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-[var(--surface)] border border-[var(--border)] p-3 flex flex-col sm:flex-row sm:items-center gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2 flex-1 min-w-0">
                      <span className="font-medium text-sm truncate">{m.name}</span>
                      <span className="font-semibold text-sm num shrink-0">{fc2(m.amount)} ฿</span>
                    </div>
                    <div className="flex items-center gap-2 sm:w-52 shrink-0">
                      <select
                        aria-label={`ช่องทาง ${m.name}`}
                        value={m.method}
                        onChange={(e) => updateMiscMethod(i, e.target.value)}
                        className="flex-1 min-w-0"
                      >
                        <option value="บัญชีร้าน">บัญชีร้าน (โอน)</option>
                        <option value="เงินสดร้าน">เงินสดร้าน</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => removeMisc(i)}
                        aria-label={`ลบ ${m.name}`}
                        className="btn btn-danger-soft btn-icon shrink-0"
                      >
                        <IconTrash width={16} height={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-12 gap-2.5 items-end">
              <label className="col-span-12 sm:col-span-5 mb-0">
                ชื่อรายการ
                <input placeholder="เช่น ค่าซ่อมอุปกรณ์" value={miscName} onChange={(e) => setMiscName(e.target.value)} />
              </label>
              <label className="col-span-6 sm:col-span-3 mb-0">
                จำนวนเงิน (฿)
                <input type="number" inputMode="decimal" placeholder="0" min={0} className="num" value={miscAmt || ''} onChange={(e) => setMiscAmt(+e.target.value || 0)} />
              </label>
              <label className="col-span-6 sm:col-span-2 mb-0">
                ช่องทาง
                <select value={miscItemMethod} onChange={(e) => setMiscItemMethod(e.target.value)}>
                  <option value="บัญชีร้าน">โอน</option>
                  <option value="เงินสดร้าน">สด</option>
                </select>
              </label>
              <button type="button" onClick={addMisc} className="btn btn-soft col-span-12 sm:col-span-2">
                <IconPlus width={15} height={15} />
                <span>เพิ่ม</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-4 border-t border-[var(--border)]">
            <div>
              <div className="text-xs text-[var(--muted)]">รวมค่าใช้จ่ายดำเนินการเดือน {monthKey}</div>
              <div className="text-xl font-bold num text-[var(--primary-ink)]">{fc2(grandTotal)} ฿</div>
            </div>
            <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
              {save.isPending ? 'กำลังบันทึก...' : 'บันทึกค่าใช้จ่ายดำเนินการ'}
            </button>
          </div>
          {error && <StatusBanner kind="err">{error}</StatusBanner>}
        </>
      )}
    </div>
  );
}
