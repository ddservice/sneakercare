import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useRoomsConfig } from '../../lib/queries/rooms';
import { loadRoomReadings, useRentalIncomeMonth, useSaveRentalIncome, type RoomMonthReading } from '../../lib/queries/rentalIncome';
import { currentMonthValue, fc2 } from '../../lib/format';
import MonthPicker from '../../components/MonthPicker';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState, StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

const toMonthKey = (val: string) => {
  const [y, mm] = val.split('-');
  return `${mm}/${y}`;
};

export default function RentalIncomeSection() {
  const { auth } = useAuth();
  const toast = useToast();
  const [monthVal, setMonthVal] = useState(currentMonthValue());
  const monthKey = toMonthKey(monthVal);

  const { data: rooms, isLoading: roomsLoading } = useRoomsConfig();
  const { data: opexRows, isLoading: opexLoading } = useRentalIncomeMonth(monthKey);
  const save = useSaveRentalIncome();

  const [readings, setReadings] = useState<RoomMonthReading[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (rooms) setReadings(loadRoomReadings(opexRows, rooms));
  }, [rooms, opexRows]);

  const hasCfg = (rooms ?? []).some((r) => r.tenant || r.rent > 0);

  const submit = async () => {
    if (!rooms) return;
    setError(null);
    try {
      await save.mutateAsync({ monthKey, rooms, readings, recordedBy: auth?.displayName || auth?.username || 'Staff' });
      toast.success(`บันทึกรายรับห้องเช่าเดือน ${monthKey} เรียบร้อย`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  if (roomsLoading || opexLoading) return <div className="card"><SkeletonRows rows={4} /></div>;

  if (!hasCfg) {
    return (
      <div className="card">
        <EmptyState title="ยังไม่ได้ตั้งค่าห้องเช่า" hint='ไปที่แท็บ "ตั้งค่าระบบ" → "ตั้งค่าห้องเช่า" ก่อน' />
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-head">
        <h2>รายรับห้องเช่า</h2>
        <MonthPicker value={monthVal} onChange={setMonthVal} />
      </div>

      <div className="flex flex-col gap-3.5 mb-4">
        {rooms!.map((room, i) => {
          const reading = readings[i] ?? { prev: 0, curr: 0, rent: room.rent };
          const units = Math.max(reading.curr - reading.prev, 0);
          const elecCost = units * room.elec_rate;
          const total = reading.rent + elecCost;
          return (
            <div key={i} className="sub-panel">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2.5 mb-3 border-b border-[var(--border)]">
                <div>
                  <span className="font-semibold text-[15px]">{room.name}</span>
                  {room.tenant && <span className="text-xs text-[var(--muted)] ml-2">ผู้เช่า: {room.tenant}</span>}
                </div>
                <span className="font-bold num text-[var(--primary-ink)]">รวม {fc2(total)} ฿</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="mb-0">
                  ค่าเช่า/เดือน (฿)
                  <input type="number" inputMode="decimal" min={0} className="num" value={reading.rent}
                    onChange={(e) => setReadings((prev) => prev.map((r, idx) => (idx === i ? { ...r, rent: +e.target.value || 0 } : r)))} />
                </label>
                <label className="mb-0">
                  มิเตอร์ก่อนหน้า
                  <input type="number" inputMode="decimal" min={0} className="num" value={reading.prev}
                    onChange={(e) => setReadings((prev) => prev.map((r, idx) => (idx === i ? { ...r, prev: +e.target.value || 0 } : r)))} />
                </label>
                <label className="mb-0">
                  มิเตอร์ล่าสุด
                  <input type="number" inputMode="decimal" min={0} className="num" value={reading.curr}
                    onChange={(e) => setReadings((prev) => prev.map((r, idx) => (idx === i ? { ...r, curr: +e.target.value || 0 } : r)))} />
                </label>
              </div>
              <p className="helper-text num mt-2.5">
                ใช้ไฟ {units} หน่วย × {room.elec_rate} ฿ = ค่าไฟ {fc2(elecCost)} ฿
              </p>
            </div>
          );
        })}
      </div>

      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
        {save.isPending ? 'กำลังบันทึก...' : 'บันทึกรายรับห้องเช่า'}
      </button>
    </div>
  );
}
