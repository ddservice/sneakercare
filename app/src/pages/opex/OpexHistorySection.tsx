import { useMemo, useState } from 'react';
import { useOpexHistory, type OpexHistoryRow } from '../../lib/queries/opexHistory';
import { currentMonthValue, fc2 } from '../../lib/format';
import MonthPicker from '../../components/MonthPicker';
import { IconSearch } from '../../components/Icons';
import SortableHeader from '../../components/SortableHeader';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState } from '../../components/ui/Primitives';

const sumCat = (items: { category: string; amount: number }[], cat: string) =>
  items.filter((i) => i.category === cat).reduce((s, i) => s + i.amount, 0);

interface Row extends OpexHistoryRow {
  fixedAmt: number;
  staffAmt: number;
  taxAmt: number;
  grand: number;
}

type SortKey = 'month' | 'saved_at' | 'saved_by' | 'grand';
const SORT_LABEL: Record<SortKey, string> = {
  month: 'เดือน', saved_at: 'บันทึกเมื่อ', saved_by: 'บันทึกโดย', grand: 'ยอดรวม',
};

export default function OpexHistorySection() {
  const [monthFilter, setMonthFilter] = useState('');
  const monthKey = monthFilter ? (() => { const [y, mm] = monthFilter.split('-'); return `${mm}/${y}`; })() : null;
  const { data: rawRows, isLoading } = useOpexHistory(monthKey);

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('saved_at');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) { setSortDir((d) => (d === 'asc' ? 'desc' : 'asc')); return; }
    setSortKey(key);
    setSortDir('desc');
  };

  const rows: Row[] = useMemo(() => (rawRows ?? []).map((h) => {
    const fixedAmt = sumCat(h.items, 'ค่าดำเนินการ');
    const staffAmt = sumCat(h.items, 'ค่าแรงพนักงาน');
    const taxAmt = sumCat(h.items, 'ภาษี');
    return { ...h, fixedAmt, staffAmt, taxAmt, grand: fixedAmt + staffAmt + taxAmt };
  }), [rawRows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = !q ? rows : rows.filter((h) =>
      h.month.toLowerCase().includes(q) ||
      h.saved_by.toLowerCase().includes(q) ||
      (h.change_note ?? '').toLowerCase().includes(q),
    );
    return [...list].sort((a, b) => {
      const cmp = sortKey === 'grand' ? a.grand - b.grand : String(a[sortKey]).localeCompare(String(b[sortKey]));
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [rows, search, sortKey, sortDir]);

  return (
    <div className="card">
      <div className="card-head">
        <div>
          <h2>ประวัติการแก้ไขค่าใช้จ่ายย้อนหลัง</h2>
          <p className="helper-text mt-0.5">ดูย้อนหลังอย่างเดียว — หากต้องการแก้ไขให้แก้ที่แท็บค่าใช้จ่ายคงที่หรือเงินเดือน</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          {monthFilter ? (
            <>
              <MonthPicker value={monthFilter} onChange={setMonthFilter} />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMonthFilter('')}>
                ดูทุกเดือน
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMonthFilter(currentMonthValue())}>
              กรองเฉพาะเดือน
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : !rows.length ? (
        <EmptyState title="ยังไม่มีประวัติการแก้ไข" />
      ) : (
        <>
          <div className="search-field mb-4">
            <IconSearch />
            <input placeholder="ค้นหา เดือน / ผู้บันทึก / หมายเหตุ" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {filtered.length === 0 ? (
            <EmptyState title="ไม่พบรายการที่ตรงกับคำค้นหา" />
          ) : (
            <>
              <div className="hidden md:block table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <SortableHeader label={SORT_LABEL.month} sortKey="month" active={sortKey === 'month'} dir={sortDir} onClick={toggleSort} />
                      <th>เวอร์ชัน</th>
                      <SortableHeader label={SORT_LABEL.saved_by} sortKey="saved_by" active={sortKey === 'saved_by'} dir={sortDir} onClick={toggleSort} />
                      <SortableHeader label={SORT_LABEL.saved_at} sortKey="saved_at" active={sortKey === 'saved_at'} dir={sortDir} onClick={toggleSort} />
                      <th>หมายเหตุ</th>
                      <SortableHeader label={SORT_LABEL.grand} sortKey="grand" active={sortKey === 'grand'} dir={sortDir} onClick={toggleSort} />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((h) => (
                      <tr key={h.id}>
                        <td className="font-semibold num">{h.month}</td>
                        <td><span className="badge badge-gray num">v{h.version}</span></td>
                        <td>{h.saved_by}</td>
                        <td className="text-xs text-[var(--muted)] num whitespace-nowrap">
                          {new Date(h.saved_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}
                        </td>
                        <td className="text-xs text-[var(--muted)]">{h.change_note && h.change_note !== '(ไม่มีหมายเหตุ)' ? h.change_note : '-'}</td>
                        <td className="num">
                          <div className="font-semibold">{fc2(h.grand)} ฿</div>
                          <div className="text-xs text-[var(--muted)]">
                            ดำเนินการ {fc2(h.fixedAmt)} · แรง {fc2(h.staffAmt)} · ภาษี {fc2(h.taxAmt)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden mobile-list">
                {filtered.map((h) => (
                  <div key={h.id} className="mobile-row-card">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold num">{h.month}</span>
                        <span className="badge badge-gray num">v{h.version}</span>
                      </div>
                      <span className="font-bold num">{fc2(h.grand)} ฿</span>
                    </div>
                    <div className="text-xs text-[var(--muted)] mt-1.5 num">
                      โดย {h.saved_by} · {new Date(h.saved_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}
                    </div>
                    <div className="text-xs text-[var(--muted)] mt-1.5 pt-1.5 border-t border-[var(--border)] num">
                      ดำเนินการ {fc2(h.fixedAmt)} · แรง {fc2(h.staffAmt)} · ภาษี {fc2(h.taxAmt)}
                    </div>
                    {h.change_note && h.change_note !== '(ไม่มีหมายเหตุ)' && (
                      <div className="text-xs mt-1">{h.change_note}</div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
