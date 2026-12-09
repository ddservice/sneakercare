import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSales } from '../lib/queries/sales';
import { useOpexSummaryInRange } from '../lib/queries/opexSummary';
import { useMaterialCostInRange } from '../lib/queries/materialCost';
import { useOverviewPayments } from '../lib/queries/overviewPayments';
import { computeOverviewTotals } from '../lib/overviewCalc';
import { SERVICE_CATEGORIES, summarizeSalesByCategory } from '../lib/serviceCatalog';
import { fc, fc0, firstOfMonthIso, todayIso } from '../lib/format';
import BreakdownBars, { type BarDatum } from './stats/BreakdownBars';
import { SkeletonCards } from '../components/Skeleton';
import { PageHeader, StatTile } from '../components/ui/Primitives';
import { IconPlus, IconStock } from '../components/Icons';

function prevMonthRange() {
  const now = new Date();
  const y = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const m = now.getMonth() === 0 ? 12 : now.getMonth();
  const mm = String(m).padStart(2, '0');
  const lastDay = new Date(y, m, 0).getDate();
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(lastDay).padStart(2, '0')}` };
}

export default function Overview() {
  const navigate = useNavigate();
  const [from, setFrom] = useState(firstOfMonthIso());
  const [to, setTo] = useState(todayIso());

  const { data: sales, isLoading: salesLoading } = useSales(from, to);
  const { data: opex, isLoading: opexLoading } = useOpexSummaryInRange(from, to);
  const { data: materialCost, isLoading: matLoading } = useMaterialCostInRange(from, to);
  const { data: payments, isLoading: paymentsLoading } = useOverviewPayments(from, to);

  const isLoading = salesLoading || opexLoading || matLoading || paymentsLoading;
  const rows = sales ?? [];
  const opexSummary = opex ?? { opexFixedAmt: 0, staffSalaryAmt: 0, taxAmt: 0, rentalIncomeAmt: 0 };
  const stockInAmt = materialCost ?? 0;
  const byDateAll = payments?.byDateAll ?? new Map<string, number>();
  const inRangeTotal = payments?.inRangeTotal ?? 0;

  const { totalRevenue, totalOutstanding, grandExpenses, netProfit } = computeOverviewTotals(
    rows, opexSummary, stockInAmt, byDateAll, inRangeTotal,
  );

  const catSummary = summarizeSalesByCategory(rows);
  const luxuryCount = catSummary.totalItems - catSummary.shoes.count;

  const revenueBars: BarDatum[] = [
    ...(catSummary.shoes.revenue > 0
      ? [{
          label: 'สปา / ซักรองเท้า',
          value: catSummary.shoes.revenue,
          sublabel: `${fc(catSummary.shoes.revenue)} ฿ · ${fc0(catSummary.shoes.count)} คู่`,
          color: 'var(--chart-1)',
        }]
      : []),
    ...SERVICE_CATEGORIES.map((c) => {
      const item = catSummary[c.key];
      return {
        label: c.label,
        value: item.revenue,
        sublabel: `${fc(item.revenue)} ฿ · ${fc0(item.count)} ชิ้น`,
        color: c.chartColor,
      };
    }).filter((b) => b.value > 0),
    ...(opexSummary.rentalIncomeAmt > 0
      ? [{
          label: 'รายรับห้องเช่า',
          value: opexSummary.rentalIncomeAmt,
          sublabel: `${fc(opexSummary.rentalIncomeAmt)} ฿`,
          color: 'var(--chart-6)',
        }]
      : []),
  ];

  const expenseBars: BarDatum[] = [
    { label: 'ต้นทุนวัสดุคลัง', value: stockInAmt, sublabel: `${fc(stockInAmt)} ฿`, color: 'var(--chart-3)' },
    { label: 'ค่าดำเนินการร้าน', value: opexSummary.opexFixedAmt, sublabel: `${fc(opexSummary.opexFixedAmt)} ฿`, color: 'var(--chart-2)' },
    { label: 'ค่าแรงพนักงาน', value: opexSummary.staffSalaryAmt, sublabel: `${fc(opexSummary.staffSalaryAmt)} ฿`, color: 'var(--chart-5)' },
    { label: 'ภาษี + ประกันสังคม', value: opexSummary.taxAmt, sublabel: `${fc(opexSummary.taxAmt)} ฿`, color: 'var(--red)' },
  ].filter((b) => b.value > 0);

  const isThisMonth = from === firstOfMonthIso() && to === todayIso();
  const prev = prevMonthRange();
  const isPrevMonth = from === prev.from && to === prev.to;

  return (
    <div>
      <PageHeader
        title="ภาพรวม DD Care Studio"
        subtitle="สรุปรายรับทุกหมวดบริการ ค่าใช้จ่าย และกระแสเงินสด"
        actions={
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                className={`btn btn-sm ${isThisMonth ? 'btn-soft' : 'btn-secondary'}`}
                onClick={() => { setFrom(firstOfMonthIso()); setTo(todayIso()); }}
              >
                เดือนนี้
              </button>
              <button
                type="button"
                className={`btn btn-sm ${isPrevMonth ? 'btn-soft' : 'btn-secondary'}`}
                onClick={() => { setFrom(prev.from); setTo(prev.to); }}
              >
                เดือนก่อน
              </button>
            </div>
            <div className="date-range">
              <input type="date" aria-label="วันที่เริ่มต้น" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span>ถึง</span>
              <input type="date" aria-label="วันที่สิ้นสุด" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
        }
      />

      {/* Quick Actions Bar */}
      <div className="flex items-center gap-2 flex-wrap mb-4">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/sales')}>
          <IconPlus width={15} height={15} />
          <span>บันทึกยอดขายวันนี้</span>
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate('/stock')}>
          <IconStock width={15} height={15} />
          <span>ตรวจ / เบิกคลังสินค้า</span>
        </button>
      </div>

      {isLoading ? (
        <SkeletonCards count={4} />
      ) : (
        <div className="stat-grid">
          <StatTile
            label="กำไรสุทธิ (เงินสดรับจริง)"
            value={`${fc(netProfit)} ฿`}
            note="คำนวณจากเงินที่ได้รับจริงในช่วงนี้"
            tone={netProfit >= 0 ? 'positive' : 'negative'}
            accent={netProfit >= 0}
          />
          <StatTile
            label="รายรับรวมสุทธิ"
            value={`${fc(totalRevenue)} ฿`}
            note={`รองเท้า ${fc0(catSummary.shoes.count)} คู่ · สปา/ซ่อม/หมวก ${fc0(luxuryCount)} ชิ้น`}
          />
          <StatTile
            label="ค่าใช้จ่ายรวม"
            value={`${fc(grandExpenses)} ฿`}
            note={grandExpenses > 0 ? `${expenseBars.length} หมวดหมู่` : 'ยังไม่มีค่าใช้จ่าย'}
          />
          {totalOutstanding > 0 ? (
            <StatTile
              label="ยอดค้างชำระ (AR)"
              value={`${fc(totalOutstanding)} ฿`}
              note="รอรับชำระเมื่อลูกค้ามารับงาน"
              tone="negative"
            />
          ) : (
            <StatTile
              label="ปริมาณงานทั้งหมด"
              value={`${fc0(catSummary.totalItems)} ชิ้น`}
              note={rows.length > 0 ? `เฉลี่ย ${fc0(catSummary.totalItems / rows.length)} ชิ้น/วันที่มีรายการ` : 'ยังไม่มีรายการในช่วงนี้'}
            />
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 section-gap">
        <div className="card">
          <div className="card-head">
            <h2>รายรับแยกตามหมวดบริการ</h2>
            {totalRevenue > 0 && (
              <span className="text-sm font-semibold num text-[var(--muted)]">
                รวม {fc(totalRevenue)} ฿
              </span>
            )}
          </div>
          <BreakdownBars data={revenueBars} emptyText="ยังไม่มีรายรับในช่วงวันที่ที่เลือก" />
        </div>

        <div className="card">
          <div className="card-head">
            <h2>ค่าใช้จ่ายแยกตามหมวดหมู่</h2>
            {grandExpenses > 0 && (
              <span className="text-sm font-semibold num text-[var(--muted)]">
                รวม {fc(grandExpenses)} ฿
              </span>
            )}
          </div>
          <BreakdownBars data={expenseBars} emptyText="ยังไม่มีค่าใช้จ่ายในช่วงวันที่ที่เลือก" />
        </div>
      </div>
    </div>
  );
}
