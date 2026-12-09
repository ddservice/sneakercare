import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useBranchId } from '../../lib/queries/branch';
import { useItems } from '../../lib/queries/items';
import { useSuppliers } from '../../lib/queries/suppliers';
import {
  downloadTemplate, importSalesRows, importStockRows, parseExcelFile, type ImportResult,
} from '../../lib/importExport';
import { IconArrowDownTray } from '../../components/Icons';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

type ImportType = 'sales' | 'stock';

export default function ImportExportSection() {
  const { auth } = useAuth();
  const toast = useToast();
  const branchId = useBranchId();
  const { data: items } = useItems();
  const { data: suppliers } = useSuppliers();

  const [type, setType] = useState<ImportType>('sales');
  const [rows, setRows] = useState<unknown[][] | null>(null);
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  const onFileSelected = async (file: File | undefined) => {
    setResult(null);
    setError('');
    if (!file) return;
    setFileName(file.name);
    try {
      const parsed = await parseExcelFile(file);
      if (parsed.length < 2) { setError('ไฟล์ไม่มีข้อมูลแถวรายการ'); setRows(null); return; }
      setRows(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อ่านไฟล์ไม่สำเร็จ');
      setRows(null);
    }
  };

  const runImport = async () => {
    if (!rows) return;
    if (type === 'stock' && !branchId) {
      setError('ยังโหลดข้อมูลสาขาไม่เสร็จ กรุณารอสักครู่แล้วลองใหม่');
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const recordedBy = auth?.displayName || auth?.username || 'Import Tool';
      const res = type === 'sales'
        ? await importSalesRows(rows, recordedBy)
        : await importStockRows(rows, items ?? [], suppliers ?? [], branchId!, auth?.userId ?? '');
      setResult(res);
      setRows(null);
      setFileName('');
      if (res.failCount === 0) toast.success(`นำเข้าสำเร็จครบ ${res.successCount} แถว`);
    } finally {
      setBusy(false);
    }
  };

  const previewRows = rows?.slice(1, 6) ?? [];
  const headerRow = rows?.[0] ?? [];

  return (
    <div className="card max-w-3xl">
      <h2 className="mb-1">นำเข้า / ส่งออกข้อมูล Excel</h2>
      <p className="helper-text mb-4">
        นำเข้ายอดขายจะเขียนทับวันที่ซ้ำเสมอ (upsert) — ส่วนนำเข้าคลังสินค้าต้องมีชื่อสินค้า (และ Supplier ถ้าระบุ) ตรงกับที่มีในระบบ
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end mb-4">
        <label className="mb-0">
          ประเภทข้อมูล
          <select value={type} onChange={(e) => { setType(e.target.value as ImportType); setRows(null); setResult(null); }}>
            <option value="sales">ยอดขายรายวัน</option>
            <option value="stock">รับของเข้าคลัง</option>
          </select>
        </label>
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={() => downloadTemplate(type)}>
          <IconArrowDownTray width={16} height={16} />
          <span>ดาวน์โหลดไฟล์ตัวอย่าง (.xlsx)</span>
        </button>
      </div>

      <label>
        เลือกไฟล์ (.xlsx / .xls / .csv)
        <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => onFileSelected(e.target.files?.[0])} />
      </label>

      {error && <StatusBanner kind="err">{error}</StatusBanner>}

      {rows && (
        <div className="sub-panel mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-sm font-semibold truncate">{fileName}</span>
            <span className="badge badge-blue num">พบ {rows.length - 1} แถว (ตัวอย่าง 5 แถวแรก)</span>
          </div>
          <div className="table-scroll bg-[var(--surface)] rounded-lg border border-[var(--border)]">
            <table className="data-table">
              <thead>
                <tr>{(headerRow as unknown[]).map((h, i) => <th key={i}>{String(h ?? '')}</th>)}</tr>
              </thead>
              <tbody>
                {previewRows.map((r, i) => (
                  <tr key={i}>{(r as unknown[]).map((c, j) => <td key={j} className="text-xs">{c === undefined ? '' : String(c)}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-primary w-full sm:w-auto mt-4" onClick={runImport} disabled={busy}>
            {busy ? 'กำลังนำเข้า...' : `ยืนยันนำเข้าทั้ง ${rows.length - 1} แถว`}
          </button>
        </div>
      )}

      {result && (
        <div className="mt-4">
          <StatusBanner kind={result.failCount > 0 ? 'warn' : 'ok'}>
            <div>
              <div className="font-semibold num">สำเร็จ {result.successCount} แถว · ล้มเหลว {result.failCount} แถว</div>
              {result.errors.length > 0 && (
                <ul className="text-xs mt-2 pl-4 list-disc space-y-0.5">
                  {result.errors.map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
            </div>
          </StatusBanner>
        </div>
      )}
    </div>
  );
}
