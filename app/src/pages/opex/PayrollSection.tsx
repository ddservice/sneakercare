import { useEffect, useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useEmployees, useToggleSsoExempt, type Employee } from '../../lib/queries/employees';
import { useSales } from '../../lib/queries/sales';
import { useBizSettings } from '../../lib/queries/settings';
import {
  computeCommission, computeNet, computeSso, computeWht, emptyDraft, loadEmployeeDraft, PCT_OPTIONS,
  sumDeductions, usePayrollMonth, useSavePayroll, type DeductItem, type EmployeePayrollDraft,
} from '../../lib/queries/payroll';
import { printPayslip } from '../../lib/printPayslip';
import { currentMonthValue, fc } from '../../lib/format';
import MonthPicker from '../../components/MonthPicker';
import { IconClose, IconPlus } from '../../components/Icons';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState, StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

const toMonthKey = (val: string) => {
  const [y, mm] = val.split('-');
  return `${mm}/${y}`;
};
const monthRange = (val: string) => {
  const [y, mm] = val.split('-').map(Number);
  const from = `${y}-${String(mm).padStart(2, '0')}-01`;
  const to = new Date(y, mm, 0).toISOString().slice(0, 10);
  return { from, to };
};

const emptyDeduct = (): DeductItem => ({ type: 'ขาด', detail: '', minutes: 0, rate: 0, amount: 0 });

function DeductRow({ item, onChange, onRemove }: { item: DeductItem; onChange: (i: DeductItem) => void; onRemove: () => void }) {
  const isLate = item.type === 'มาสาย';
  return (
    <div className="rounded-lg bg-[var(--surface)] border border-[var(--border)] p-2.5 flex flex-col gap-2 mb-2">
      <div className="grid grid-cols-12 gap-2 items-center">
        <select
          className="col-span-5 sm:col-span-3"
          value={item.type}
          onChange={(e) => {
            const type = e.target.value as DeductItem['type'];
            onChange(type === 'มาสาย' ? { ...item, type } : { ...item, type, minutes: 0, rate: 0 });
          }}
        >
          <option value="ขาด">ขาด</option>
          <option value="ลา">ลา</option>
          <option value="มาสาย">มาสาย</option>
          <option value="อื่นๆ">อื่นๆ</option>
        </select>
        <input
          className="col-span-7 sm:col-span-5"
          placeholder="รายละเอียด"
          value={item.detail}
          onChange={(e) => onChange({ ...item, detail: e.target.value })}
        />
        <div className="col-span-9 sm:col-span-3 flex items-center gap-1.5">
          <input
            type="number"
            inputMode="decimal"
            min={0}
            className="num text-right"
            value={item.amount}
            onChange={(e) => onChange({ ...item, amount: +e.target.value || 0 })}
          />
          <span className="text-xs text-[var(--muted)] shrink-0">฿</span>
        </div>
        <div className="col-span-3 sm:col-span-1 flex justify-end">
          <button type="button" className="btn btn-danger-soft btn-icon" aria-label="ลบรายการหัก" onClick={onRemove}>
            <IconClose width={15} height={15} />
          </button>
        </div>
      </div>

      {isLate && (
        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <input
            type="number"
            inputMode="numeric"
            placeholder="นาที"
            min={0}
            className="num w-24"
            value={item.minutes}
            onChange={(e) => { const minutes = +e.target.value || 0; onChange({ ...item, minutes, amount: Math.round(minutes * item.rate) }); }}
          />
          <span>นาที ×</span>
          <input
            type="number"
            inputMode="decimal"
            placeholder="฿/นาที"
            min={0}
            className="num w-24"
            value={item.rate}
            onChange={(e) => { const rate = +e.target.value || 0; onChange({ ...item, rate, amount: Math.round(item.minutes * rate) }); }}
          />
          <span>฿/นาที</span>
        </div>
      )}
    </div>
  );
}

function EmployeePanel({
  emp, draft, monthSales, monthKey, onChange, onPrint,
}: {
  emp: Employee;
  draft: EmployeePayrollDraft;
  monthSales: number;
  monthKey: string;
  onChange: (d: EmployeePayrollDraft) => void;
  onPrint: () => void;
}) {
  const toggleSso = useToggleSsoExempt();
  const commAmt = computeCommission(monthSales, draft.commPct);
  const sso = computeSso(draft.baseSal, emp.sso_exempt);
  const wht = computeWht(commAmt);
  const deductTotal = sumDeductions(draft.deductItems);
  const net = computeNet(draft.baseSal, commAmt, draft.diligence, draft.ot, deductTotal, emp.sso_exempt);

  return (
    <div className="sub-panel mb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 mb-3 border-b border-[var(--border)]">
        <div>
          <h3 className="text-base">{emp.name} {emp.nickname && <span className="text-[var(--muted)] font-normal">({emp.nickname})</span>}</h3>
          <div className="text-xs text-[var(--muted)]">{emp.position} · {emp.bank || '-'} {emp.account || '-'}</div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onPrint}>
          พิมพ์สลิปเงินเดือน
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        <label className="mb-0">
          เงินเดือน (เดือนนี้)
          <input type="number" inputMode="decimal" min={0} className="num" value={draft.baseSal} onChange={(e) => onChange({ ...draft, baseSal: +e.target.value || 0 })} />
          {draft.baseSal !== emp.salary && (
            <span className="helper-text num">ฐานปกติ {fc(emp.salary)} ฿ (แก้เฉพาะเดือนนี้)</span>
          )}
        </label>
        <label className="mb-0">
          ค่าคอมมิชชัน (%)
          <select value={draft.commPct} onChange={(e) => onChange({ ...draft, commPct: +e.target.value })}>
            {PCT_OPTIONS.map((p) => <option key={p} value={p}>{p === 0 ? 'ไม่มี' : p + '%'}</option>)}
          </select>
          <span className="helper-text num">= {fc(commAmt)} ฿ (ยอดขาย {fc(monthSales)} ฿)</span>
        </label>
        <label className="mb-0">
          ค่าเบี้ยขยัน (฿)
          <input type="number" inputMode="decimal" min={0} className="num" value={draft.diligence} onChange={(e) => onChange({ ...draft, diligence: +e.target.value || 0 })} />
        </label>
        <label className="mb-0">
          ค่าโอที OT (฿)
          <input type="number" inputMode="decimal" min={0} className="num" value={draft.ot} onChange={(e) => onChange({ ...draft, ot: +e.target.value || 0 })} />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 text-xs text-[var(--muted)] num">
        <label className="flex-row items-center gap-2 mb-0 text-[var(--text)] font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={emp.sso_exempt}
            disabled={toggleSso.isPending || !emp.id}
            onChange={(e) => emp.id != null && toggleSso.mutate({ id: emp.id, ssoExempt: e.target.checked })}
          />
          ทดลองงาน (ไม่หัก ปกส.)
        </label>
        <span>ปกส. 5%: <strong className="text-[var(--text)]">{emp.sso_exempt ? 'ยกเว้น' : `${fc(sso)} ฿`}</strong></span>
        <span>หัก ณ ที่จ่าย 3%: <strong className="text-[var(--text)]">{fc(wht)} ฿</strong></span>
      </div>

      <div className="mt-2">
        {draft.deductItems.map((item, i) => (
          <DeductRow
            key={i}
            item={item}
            onChange={(next) => onChange({ ...draft, deductItems: draft.deductItems.map((d, idx) => (idx === i ? next : d)) })}
            onRemove={() => onChange({ ...draft, deductItems: draft.deductItems.filter((_, idx) => idx !== i) })}
          />
        ))}
        <div className="flex items-center justify-between flex-wrap gap-2 mt-2">
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => onChange({ ...draft, deductItems: [...draft.deductItems, emptyDeduct()] })}
          >
            <IconPlus width={14} height={14} />
            <span>เพิ่มรายการหัก</span>
          </button>
          {deductTotal > 0 && (
            <span className="text-xs font-medium text-[var(--red)] num">รวมหักเพิ่มเติม: -{fc(deductTotal)} ฿</span>
          )}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--border)] flex items-baseline justify-between gap-3">
        <span className="text-xs font-medium text-[var(--muted)]">สุทธิที่ต้องโอน (เดือน {monthKey})</span>
        <span className="text-xl font-bold num text-[var(--primary-ink)]">{fc(net)} ฿</span>
      </div>
    </div>
  );
}

export default function PayrollSection() {
  const { auth } = useAuth();
  const toast = useToast();
  const [monthVal, setMonthVal] = useState(currentMonthValue());
  const monthKey = toMonthKey(monthVal);
  const { from, to } = monthRange(monthVal);

  const { data: employees } = useEmployees();
  const { data: opexRows, isLoading } = usePayrollMonth(monthKey);
  const { data: sales } = useSales(from, to);
  const { data: biz } = useBizSettings();
  const save = useSavePayroll();

  const monthSalesTotal = (sales ?? []).reduce((s, r) => s + r.total_revenue, 0);
  const activeEmployees = (employees ?? []).filter((e) => e.status !== 'Inactive');

  const [drafts, setDrafts] = useState<Record<string, EmployeePayrollDraft>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!opexRows || !activeEmployees.length) return;
    const next: Record<string, EmployeePayrollDraft> = {};
    activeEmployees.forEach((emp) => { next[emp.name] = loadEmployeeDraft(opexRows, emp.name, emp.salary); });
    setDrafts(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opexRows, employees, monthKey]);

  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync({
        monthKey,
        employees: activeEmployees.map((emp) => {
          const d = drafts[emp.name] || emptyDraft(emp.salary);
          const commAmt = computeCommission(monthSalesTotal, d.commPct);
          return { employee: emp, baseSal: d.baseSal, commPct: d.commPct, commAmt, diligence: d.diligence, ot: d.ot, deductItems: d.deductItems };
        }),
        recordedBy: auth?.displayName || auth?.username || 'Staff',
        username: auth?.username || '', role: auth?.role || '',
      });
      toast.success(`บันทึกเงินเดือนเดือน ${monthKey} สำเร็จ`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  const doPrint = (emp: Employee) => {
    const d = drafts[emp.name] || emptyDraft(emp.salary);
    const commAmt = computeCommission(monthSalesTotal, d.commPct);
    const deductTotal = sumDeductions(d.deductItems);
    const net = computeNet(d.baseSal, commAmt, d.diligence, d.ot, deductTotal, emp.sso_exempt);
    printPayslip({
      employeeId: emp.id, employeeName: emp.name, bank: emp.bank, account: emp.account, monthKey,
      baseSal: d.baseSal, comm: commAmt, commPct: d.commPct, diligence: d.diligence, ot: d.ot,
      sso: computeSso(d.baseSal, emp.sso_exempt), wht: computeWht(commAmt), deductItems: d.deductItems, net,
      biz: biz ?? { name: 'DD Care Studio', phone: '', address: '', tax_id: '', logo_url: '', price_s: 200, price_m: 400, price_l: 600, price_xl: 800, service_catalog: [] },
      payerName: auth?.fullName || auth?.displayName || auth?.username || biz?.name || 'DD Care Studio',
    });
  };

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h2>เงินเดือนพนักงาน</h2>
          <p className="helper-text num">ยอดขายรวมเดือน {monthKey}: {fc(monthSalesTotal)} ฿</p>
        </div>
        <MonthPicker value={monthVal} onChange={setMonthVal} />
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : !activeEmployees.length ? (
        <EmptyState title="ยังไม่มีรายชื่อพนักงาน" hint='เพิ่มรายชื่อพนักงานที่แท็บ "รายชื่อพนักงาน" ก่อน' />
      ) : (
        <>
          {activeEmployees.map((emp) => (
            <EmployeePanel
              key={emp.name}
              emp={emp}
              draft={drafts[emp.name] || emptyDraft(emp.salary)}
              monthSales={monthSalesTotal}
              monthKey={monthKey}
              onChange={(d) => setDrafts((prev) => ({ ...prev, [emp.name]: d }))}
              onPrint={() => doPrint(emp)}
            />
          ))}
          {error && <StatusBanner kind="err">{error}</StatusBanner>}
          <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
            {save.isPending ? 'กำลังบันทึก...' : 'บันทึกเงินเดือนพนักงานทั้งหมด'}
          </button>
        </>
      )}
    </div>
  );
}
