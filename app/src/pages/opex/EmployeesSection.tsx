import { useEffect, useState } from 'react';
import { type Employee, useEmployees, useSaveEmployees } from '../../lib/queries/employees';
import { IconPlus, IconTrash } from '../../components/Icons';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

const emptyRow = (): Employee => ({
  name: '', nickname: '', salary: 12000, position: 'ช่างดูแลรองเท้า / กระเป๋า', bank: 'กสิกรไทย', account: '', status: 'Active',
  sso_exempt: false,
});

export default function EmployeesSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, isLoading } = useEmployees();
  const save = useSaveEmployees();
  const [rows, setRows] = useState<Employee[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data) setRows(data.length ? data : [emptyRow()]);
  }, [data]);

  const updateRow = (idx: number, patch: Partial<Employee>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };
  const removeRow = async (idx: number) => {
    const emp = rows[idx];
    const ok = await confirm({
      title: 'ยืนยันลบพนักงาน',
      message: `ต้องการลบ "${emp.name || `พนักงานคนที่ ${idx + 1}`}" ออกจากรายชื่อหรือไม่? (จะมีผลหลังกดบันทึกรายชื่อ)`,
      confirmLabel: 'ลบออก',
      danger: true,
    });
    if (!ok) return;
    setRows((prev) => prev.filter((_, i) => i !== idx));
  };
  const addRow = () => setRows((prev) => [...prev, emptyRow()]);

  const submit = async () => {
    setError(null);
    const list = rows.filter((r) => r.name.trim());
    try {
      await save.mutateAsync(list);
      toast.success('อัปเดตรายชื่อพนักงานเรียบร้อย');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  if (isLoading) return <div className="card"><SkeletonRows rows={5} /></div>;

  return (
    <div className="card">
      <div className="card-head">
        <h2>รายชื่อพนักงาน</h2>
        <button type="button" className="btn btn-soft btn-sm" onClick={addRow}>
          <IconPlus width={15} height={15} />
          <span>เพิ่มพนักงาน</span>
        </button>
      </div>

      <div className="flex flex-col gap-4 mb-5">
        {rows.map((r, i) => (
          <div key={i} className="sub-panel">
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--border)]">
              <span className="font-semibold text-sm">
                {r.name.trim() || `พนักงานคนที่ ${i + 1}`}
                {r.nickname && <span className="text-[var(--muted)] font-normal"> ({r.nickname})</span>}
              </span>
              <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => removeRow(i)}>
                <IconTrash width={14} height={14} />
                <span>ลบ</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <label className="mb-0">
                ชื่อจริง (ใช้ในสลิปเงินเดือน)
                <input value={r.name} onChange={(e) => updateRow(i, { name: e.target.value })} />
              </label>
              <label className="mb-0">
                ชื่อเล่น
                <input value={r.nickname} onChange={(e) => updateRow(i, { nickname: e.target.value })} />
              </label>
              <label className="mb-0">
                ตำแหน่ง
                <input value={r.position} onChange={(e) => updateRow(i, { position: e.target.value })} />
              </label>
              <label className="mb-0">
                เงินเดือนฐาน (฿)
                <input type="number" inputMode="decimal" min={0} className="num" value={r.salary} onChange={(e) => updateRow(i, { salary: +e.target.value || 0 })} />
              </label>
              <label className="mb-0">
                ธนาคาร
                <input value={r.bank} onChange={(e) => updateRow(i, { bank: e.target.value })} />
              </label>
              <label className="mb-0">
                เลขบัญชี
                <input value={r.account} className="num" onChange={(e) => updateRow(i, { account: e.target.value })} />
              </label>
              <label className="mb-0">
                สถานะ
                <select value={r.status} onChange={(e) => updateRow(i, { status: e.target.value as Employee['status'] })}>
                  <option value="Active">Active (ทำงานอยู่)</option>
                  <option value="Inactive">Inactive (ลาออก/พักงาน)</option>
                </select>
              </label>
            </div>

            <label className="flex-row items-center gap-2 mt-3 mb-0 text-sm text-[var(--text)] font-normal cursor-pointer">
              <input
                type="checkbox"
                checked={r.sso_exempt}
                onChange={(e) => updateRow(i, { sso_exempt: e.target.checked })}
              />
              อยู่ระหว่างทดลองงาน — ยังไม่หักประกันสังคม
            </label>
          </div>
        ))}
      </div>

      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
        {save.isPending ? 'กำลังบันทึก...' : 'บันทึกรายชื่อพนักงาน'}
      </button>
    </div>
  );
}
