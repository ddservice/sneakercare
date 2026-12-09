import { useEffect, useState } from 'react';
import { ROOMS_COUNT, type RoomConfig, useRoomsConfig, useSaveRoomsConfig } from '../../lib/queries/rooms';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

export default function RoomsConfigSection() {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, isLoading } = useRoomsConfig();
  const save = useSaveRoomsConfig();
  const [rooms, setRooms] = useState<RoomConfig[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (data) setRooms(data); }, [data]);

  const submit = async () => {
    setError(null);
    const isExisting = rooms.some((r) => r.tenant || r.rent > 0);
    if (isExisting) {
      const ok = await confirm({
        title: 'ยืนยันแก้ไขข้อมูลห้องเช่า',
        message: 'หากเปลี่ยนค่าเช่าหรือชื่อห้อง จะมีผลกับการคำนวณรายรับเดือนนี้ทันที ต้องการบันทึกต่อหรือไม่?',
        confirmLabel: 'บันทึกการแก้ไข',
      });
      if (!ok) return;
    }
    try {
      await save.mutateAsync(rooms);
      toast.success('บันทึกข้อมูลห้องเช่าเรียบร้อย');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  if (isLoading) return <div className="card"><SkeletonRows rows={4} /></div>;

  return (
    <div className="card max-w-2xl">
      <h2 className="mb-4">ตั้งค่าห้องเช่า</h2>
      <div className="flex flex-col gap-3.5 mb-4">
        {Array.from({ length: ROOMS_COUNT }).map((_, i) => {
          const r = rooms[i];
          if (!r) return null;
          return (
            <div key={i} className="sub-panel">
              <div className="text-xs font-bold text-[var(--muted)] mb-3">ห้องที่ {i + 1}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="mb-0">
                  ชื่อห้อง
                  <input value={r.name} onChange={(e) => setRooms((prev) => prev.map((x, idx) => (idx === i ? { ...x, name: e.target.value } : x)))} />
                </label>
                <label className="mb-0">
                  ชื่อผู้เช่า
                  <input value={r.tenant} onChange={(e) => setRooms((prev) => prev.map((x, idx) => (idx === i ? { ...x, tenant: e.target.value } : x)))} />
                </label>
                <label className="mb-0">
                  ค่าเช่า/เดือน (฿)
                  <input type="number" inputMode="decimal" min={0} className="num" value={r.rent} onChange={(e) => setRooms((prev) => prev.map((x, idx) => (idx === i ? { ...x, rent: +e.target.value || 0 } : x)))} />
                </label>
                <label className="mb-0">
                  อัตราค่าไฟ (฿/หน่วย)
                  <input type="number" inputMode="decimal" min={0} step={0.01} className="num" value={r.elec_rate} onChange={(e) => setRooms((prev) => prev.map((x, idx) => (idx === i ? { ...x, elec_rate: +e.target.value || 0 } : x)))} />
                </label>
              </div>
            </div>
          );
        })}
      </div>
      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
        {save.isPending ? 'กำลังบันทึก...' : 'บันทึกข้อมูลห้องเช่า'}
      </button>
    </div>
  );
}
