import { useState } from 'react';
import { usePurgeMonthData, type PurgeCategory as Category } from '../../lib/queries/dataPurge';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

const CAT_LABEL: Record<Category, string> = {
  all: 'ยอดขาย + ค่าใช้จ่ายรายเดือน ทั้งหมด',
  sales: 'ยอดขายรองเท้าเท่านั้น (sc_sales)',
  opex: 'ค่าใช้จ่ายรายเดือนเท่านั้น (sc_opex)',
};

export default function DataPurgeSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const [monthInput, setMonthInput] = useState('');
  const [category, setCategory] = useState<Category>('all');
  const [error, setError] = useState<string | null>(null);
  const purge = usePurgeMonthData();

  const submit = async () => {
    setError(null);
    if (!monthInput) { setError('กรุณาระบุเดือนที่ต้องการลบ'); return; }
    if (!/^(0[1-9]|1[0-2])\/\d{4}$/.test(monthInput)) {
      setError('รูปแบบเดือนไม่ถูกต้อง กรุณาใช้รูปแบบ MM/YYYY เช่น 06/2026');
      return;
    }
    const ok = await confirm({
      title: `ลบข้อมูลเดือน ${monthInput} ถาวร?`,
      message: `ประเภทที่จะลบ: "${CAT_LABEL[category]}" — ข้อมูลจะถูกลบอย่างถาวรและไม่สามารถกู้คืนได้`,
      confirmLabel: 'ลบข้อมูลถาวร',
      danger: true,
    });
    if (!ok) return;

    try {
      await purge.mutateAsync({ monthInput, category });
      toast.success(`ลบข้อมูลเดือน ${monthInput} เรียบร้อย`);
      setMonthInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบข้อมูลไม่สำเร็จ');
    }
  };

  return (
    <div className="card max-w-xl">
      <h2 className="mb-3">ทำความสะอาดข้อมูล (Data Purge)</h2>
      <StatusBanner kind="err">
        การลบข้อมูลไม่สามารถย้อนกลับได้ — ใช้เฉพาะกรณีข้อมูลผิดพลาดทั้งเดือนจริงๆ เท่านั้น
      </StatusBanner>
      <StatusBanner kind="info">
        เครื่องมือนี้ไม่ลบข้อมูลคลังสินค้า (inv_stock_transactions) เพราะเป็น append-only ledger — หากสต๊อกผิด ให้แก้ไขที่แท็บ "ประวัติซื้อเข้า" แทน
      </StatusBanner>

      <div className="mt-4">
        <label>
          เดือนที่ต้องการลบ (MM/YYYY)
          <input value={monthInput} className="num" onChange={(e) => setMonthInput(e.target.value)} placeholder="เช่น 06/2026" />
        </label>
        <label>
          ประเภทข้อมูล
          <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
            {(Object.keys(CAT_LABEL) as Category[]).map((c) => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
          </select>
        </label>
      </div>

      {error && <StatusBanner kind="err">{error}</StatusBanner>}

      <button type="button" className="btn btn-danger w-full sm:w-auto mt-1" onClick={submit} disabled={purge.isPending}>
        {purge.isPending ? 'กำลังลบ...' : 'ลบข้อมูลเดือนที่เลือก'}
      </button>
    </div>
  );
}
