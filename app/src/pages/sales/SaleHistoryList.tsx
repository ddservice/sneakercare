import { useMemo, useState, type ReactNode } from 'react';
import { type SaleRow, useSalePayments, useSales } from '../../lib/queries/sales';
import {
  inferServiceCategory,
  lineQty,
  parseExtraItems,
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_MAP,
  type SaleExtraLine,
} from '../../lib/serviceCatalog';
import { fc, firstOfMonthIso, todayIso } from '../../lib/format';
import CollectPaymentModal from './CollectPaymentModal';
import SortableHeader from '../../components/SortableHeader';
import { IconSearch } from '../../components/Icons';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState } from '../../components/ui/Primitives';

function statusFor(sale: SaleRow, extraReceived: number) {
  const pStatus = sale.payment_status || 'ชำระครบ';
  const totalReceived = (pStatus === 'ชำระครบ' ? sale.total_revenue : sale.amount_paid) + extraReceived;
  const outstanding = Math.max(sale.total_revenue - totalReceived, 0);
  return { pStatus, totalReceived, outstanding };
}

function summarizeExtras(extras: SaleExtraLine[]) {
  const byCat = new Map<string, number>();
  for (const l of extras) {
    const cat = l.category ?? inferServiceCategory(l.name);
    byCat.set(cat, (byCat.get(cat) || 0) + lineQty(l));
  }
  return SERVICE_CATEGORIES.filter((c) => (byCat.get(c.key) || 0) > 0).map((c) => ({
    meta: c,
    count: byCat.get(c.key) || 0,
  }));
}

type SortKey = 'date' | 'items' | 'total' | 'status';

export default function SaleHistoryList() {
  const [from, setFrom] = useState(firstOfMonthIso());
  const [to, setTo] = useState(todayIso());
  const { data: sales, isLoading } = useSales(from, to);
  const { data: payments } = useSalePayments(from, to);
  const [collectTarget, setCollectTarget] = useState<{ date: string; outstanding: number; extra: number } | null>(null);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) { setSortDir((d) => (d === 'asc' ? 'desc' : 'asc')); return; }
    setSortKey(key);
    setSortDir('desc');
  };

  const allRows = sales ?? [];
  const totalPairs = allRows.reduce((s, r) => s + r.size_s + r.size_m + r.size_l + r.size_xl, 0);
  const totalExtraPieces = allRows.reduce((s, r) => s + parseExtraItems(r.extra_items).reduce((acc, l) => acc + lineQty(l), 0), 0);
  const totalIncome = allRows.reduce((s, r) => s + r.total_revenue, 0);
  const totalOutstanding = allRows.reduce((s, r) => {
    const extraReceived = payments?.byDate.get(r.date) || 0;
    return s + statusFor(r, extraReceived).outstanding;
  }, 0);

  const rows = useMemo(() => {
    const list = sales ?? [];
    const q = search.trim().toLowerCase();
    const withDerived = list.map((r) => {
      const extraReceived = payments?.byDate.get(r.date) || 0;
      const { pStatus, totalReceived, outstanding } = statusFor(r, extraReceived);
      const pairs = r.size_s + r.size_m + r.size_l + r.size_xl;
      const extras = parseExtraItems(r.extra_items);
      const extraCount = extras.reduce((s, l) => s + lineQty(l), 0);
      const catBadges = summarizeExtras(extras);
      // DB columns are historically swapped: cash_amount = UI transfer, transfer_amount = UI cash
      const transferAmt = r.cash_amount || 0;
      const cashAmt = r.transfer_amount || 0;
      return {
        r, extraReceived, pStatus, totalReceived, outstanding,
        pairs, extras, extraCount, totalPieces: pairs + extraCount,
        catBadges, transferAmt, cashAmt,
      };
    });
    const filtered = !q ? withDerived : withDerived.filter((x) =>
      x.r.date.includes(q) ||
      (x.r.recorded_by ?? '').toLowerCase().includes(q) ||
      x.pStatus.toLowerCase().includes(q) ||
      x.extras.some((l) => l.name.toLowerCase().includes(q) || SERVICE_CATEGORY_MAP[l.category ?? 'brandname'].label.toLowerCase().includes(q)),
    );
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'date') cmp = a.r.date.localeCompare(b.r.date);
      else if (sortKey === 'items') cmp = a.totalPieces - b.totalPieces;
      else if (sortKey === 'total') cmp = a.r.total_revenue - b.r.total_revenue;
      else if (sortKey === 'status') cmp = a.pStatus.localeCompare(b.pStatus);
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [sales, payments, search, sortKey, sortDir]);

  const renderBadge = (outstanding: number, pStatus: string): ReactNode => {
    if (outstanding <= 0 || pStatus === 'ชำระครบ') return <span className="badge badge-green">ชำระครบ</span>;
    return <span className="badge badge-amber">{pStatus === 'ค้างชำระ' ? 'ค้างชำระ' : 'ชำระบางส่วน'}</span>;
  };

  return (
    <div className="card section-gap">
      <div className="card-head">
        <div>
          <h2>ประวัติบันทึกรายรับประจำวัน</h2>
          {allRows.length > 0 && (
            <p className="helper-text num mt-0.5">
              {allRows.length} วัน · รองเท้า {totalPairs.toLocaleString('th-TH')} คู่
              {totalExtraPieces > 0 && ` · กระเป๋า/หมวก/อื่นๆ ${totalExtraPieces.toLocaleString('th-TH')} ชิ้น`}
              {' · '}รวม {fc(totalIncome)} ฿
              {totalOutstanding > 0 && (
                <span className="text-[var(--red)] font-semibold"> · ค้าง {fc(totalOutstanding)} ฿</span>
              )}
            </p>
          )}
        </div>
        <div className="date-range">
          <input type="date" aria-label="จากวันที่" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span>ถึง</span>
          <input type="date" aria-label="ถึงวันที่" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : !allRows.length ? (
        <EmptyState title="ยังไม่มีประวัติยอดขายในช่วงนี้" hint="ลองเลือกช่วงวันที่อื่น หรือบันทึกยอดขายใหม่ด้านบน" />
      ) : (
        <>
          <div className="search-field mb-4">
            <IconSearch />
            <input placeholder="ค้นหา วันที่ / ชื่อบริการ / ผู้บันทึก / สถานะ" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>

          {rows.length === 0 ? (
            <EmptyState title="ไม่พบรายการที่ตรงกับคำค้นหา" />
          ) : (
            <>
              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <SortableHeader label="วันที่ / ผู้บันทึก" sortKey="date" active={sortKey === 'date'} dir={sortDir} onClick={toggleSort} />
                      <SortableHeader label="รายการงานบริการ" sortKey="items" active={sortKey === 'items'} dir={sortDir} onClick={toggleSort} />
                      <th>ช่องทางชำระ</th>
                      <SortableHeader label="ยอดรวม" sortKey="total" active={sortKey === 'total'} dir={sortDir} onClick={toggleSort} />
                      <SortableHeader label="สถานะ" sortKey="status" active={sortKey === 'status'} dir={sortDir} onClick={toggleSort} />
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ r, extraReceived, pStatus, totalReceived, outstanding, pairs, extras, catBadges, transferAmt, cashAmt }) => (
                      <tr key={r.date}>
                        <td>
                          <div className="font-semibold num">{r.date}</div>
                          {r.recorded_by && <div className="text-xs text-[var(--muted)]">{r.recorded_by}</div>}
                        </td>
                        <td>
                          {pairs > 0 && (
                            <div className="text-sm num">
                              <span className="font-semibold">รองเท้า {pairs} คู่</span>
                              <span className="text-xs text-[var(--muted)] ml-1.5">
                                (S:{r.size_s} M:{r.size_m} L:{r.size_l} XL:{r.size_xl})
                              </span>
                            </div>
                          )}
                          {catBadges.length > 0 && (
                            <div className="flex items-center gap-1 flex-wrap mt-1">
                              {catBadges.map(({ meta, count }) => (
                                <span key={meta.key} className={`badge ${meta.badgeClass} num`}>
                                  {meta.shortLabel} {count}
                                </span>
                              ))}
                            </div>
                          )}
                          {extras.length > 0 && (
                            <div className="text-xs text-[var(--muted)] mt-1 max-w-xs truncate" title={extras.map((e) => `${e.name} x${lineQty(e)}`).join(', ')}>
                              {extras.map((e) => `${e.name}${lineQty(e) > 1 ? ` ×${lineQty(e)}` : ''}`).join(' · ')}
                            </div>
                          )}
                        </td>
                        <td className="num">
                          <div className="flex flex-col gap-1">
                            {transferAmt > 0 && (
                              <div className="flex items-center gap-1.5 text-xs">
                                <span className="badge badge-blue">โอน</span>
                                <span>{fc(transferAmt)} ฿</span>
                              </div>
                            )}
                            {cashAmt > 0 && (
                              <div className="flex items-center gap-1.5 text-xs">
                                <span className="badge badge-amber">สด</span>
                                <span>{fc(cashAmt)} ฿</span>
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="num">
                          {r.discount > 0 && (
                            <div className="text-xs text-[var(--muted)] line-through">{fc(r.grand_total)} ฿</div>
                          )}
                          <div className="font-semibold">{fc(r.total_revenue)} ฿</div>
                          {(pStatus !== 'ชำระครบ' || extraReceived > 0) && (
                            <div className="text-xs text-[var(--muted)]">รับแล้ว {fc(totalReceived)} ฿</div>
                          )}
                        </td>
                        <td>
                          <div className="flex items-center gap-2 flex-wrap">
                            {renderBadge(outstanding, pStatus)}
                            {outstanding > 0 && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm num"
                                onClick={() => setCollectTarget({ date: r.date, outstanding, extra: extraReceived })}
                              >
                                รับชำระ ({fc(outstanding)} ฿)
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards (< 768px) */}
              <div className="md:hidden mobile-list">
                {rows.map(({ r, extraReceived, pStatus, totalReceived, outstanding, pairs, extras, catBadges, transferAmt, cashAmt }) => (
                  <div key={r.date} className="mobile-row-card">
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <div className="font-bold num text-[15px]">{r.date}</div>
                        {r.recorded_by && <div className="text-xs text-[var(--muted)]">โดย {r.recorded_by}</div>}
                      </div>
                      {renderBadge(outstanding, pStatus)}
                    </div>

                    <div className="flex items-start justify-between gap-2 py-2 border-y border-[var(--border)]">
                      <div className="min-w-0 flex-1">
                        {pairs > 0 && (
                          <>
                            <div className="text-sm font-semibold num">รองเท้า {pairs} คู่</div>
                            <div className="text-xs text-[var(--muted)] num">
                              S:{r.size_s} · M:{r.size_m} · L:{r.size_l} · XL:{r.size_xl}
                            </div>
                          </>
                        )}
                        {catBadges.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap mt-1.5">
                            {catBadges.map(({ meta, count }) => (
                              <span key={meta.key} className={`badge ${meta.badgeClass} num`}>
                                {meta.shortLabel} {count}
                              </span>
                            ))}
                          </div>
                        )}
                        {extras.length > 0 && (
                          <div className="text-xs text-[var(--muted)] mt-1">
                            {extras.map((e) => `${e.name}${lineQty(e) > 1 ? ` ×${lineQty(e)}` : ''}`).join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="text-right shrink-0 num">
                        {r.discount > 0 && (
                          <div className="text-xs text-[var(--muted)] line-through">{fc(r.grand_total)} ฿</div>
                        )}
                        <div className="text-base font-bold">{fc(r.total_revenue)} ฿</div>
                        {(pStatus !== 'ชำระครบ' || extraReceived > 0) && (
                          <div className="text-xs text-[var(--muted)]">รับแล้ว {fc(totalReceived)} ฿</div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap mt-2.5 text-xs num">
                      {transferAmt > 0 && <span className="badge badge-blue">โอน {fc(transferAmt)} ฿</span>}
                      {cashAmt > 0 && <span className="badge badge-amber">สด {fc(cashAmt)} ฿</span>}
                    </div>

                    {outstanding > 0 && (
                      <button
                        type="button"
                        className="btn btn-soft w-full mt-3 num"
                        onClick={() => setCollectTarget({ date: r.date, outstanding, extra: extraReceived })}
                      >
                        รับชำระเพิ่ม ({fc(outstanding)} ฿)
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {collectTarget && (
        <CollectPaymentModal
          saleDate={collectTarget.date}
          outstanding={collectTarget.outstanding}
          alreadyReceived={collectTarget.extra}
          onClose={() => setCollectTarget(null)}
        />
      )}
    </div>
  );
}
