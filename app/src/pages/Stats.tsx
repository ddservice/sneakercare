import { useState } from 'react';
import { useSales } from '../lib/queries/sales';
import { useBizSettings } from '../lib/queries/settings';
import {
  SERVICE_CATEGORIES,
  SERVICE_CATEGORY_MAP,
  summarizeSalesByCategory,
} from '../lib/serviceCatalog';
import { fc0, fc2, firstOfMonthIso, todayIso } from '../lib/format';
import BreakdownBars, { type BarDatum } from './stats/BreakdownBars';
import DailyTrendChart, { type DailyTrendDatum } from './stats/DailyTrendChart';
import MaterialAnalysisTable from './stats/MaterialAnalysisTable';
import { SkeletonCards } from '../components/Skeleton';
import { PageHeader, StatTile } from '../components/ui/Primitives';

const SIZE_COLOR = { s: 'var(--chart-1)', m: 'var(--chart-2)', l: 'var(--chart-5)', xl: 'var(--chart-4)' };
const EMP_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-5)', 'var(--chart-4)', 'var(--chart-3)', 'var(--chart-6)'];

export default function Stats() {
  const [from, setFrom] = useState(firstOfMonthIso());
  const [to, setTo] = useState(todayIso());
  const { data: sales, isLoading } = useSales(from, to);
  const { data: biz } = useBizSettings();
  const SIZE_PRICE = { s: biz?.price_s ?? 200, m: biz?.price_m ?? 400, l: biz?.price_l ?? 600, xl: biz?.price_xl ?? 800 };

  const rows = sales ?? [];
  const totalIncome = rows.reduce((s, r) => s + r.total_revenue, 0);
  const totalS = rows.reduce((s, r) => s + r.size_s, 0);
  const totalM = rows.reduce((s, r) => s + r.size_m, 0);
  const totalL = rows.reduce((s, r) => s + r.size_l, 0);
  const totalXl = rows.reduce((s, r) => s + r.size_xl, 0);
  const totalPairs = totalS + totalM + totalL + totalXl;

  const catSummary = summarizeSalesByCategory(rows);
  const luxuryPieces = catSummary.totalItems - totalPairs;
  const uniqueDays = new Set(rows.map((r) => r.date)).size || 1;
  const avgDaily = totalIncome / uniqueDays;
  const avgPerItem = catSummary.totalItems > 0 ? totalIncome / catSummary.totalItems : 0;

  const categoryRevenueData: BarDatum[] = [
    ...(catSummary.shoes.revenue > 0
      ? [{
          label: 'สปา / ซักรองเท้า',
          value: catSummary.shoes.revenue,
          sublabel: `${fc0(catSummary.shoes.revenue)} ฿ · ${fc0(catSummary.shoes.count)} คู่`,
          color: 'var(--chart-1)',
        }]
      : []),
    ...SERVICE_CATEGORIES.map((c) => {
      const item = catSummary[c.key];
      return {
        label: c.label,
        value: item.revenue,
        sublabel: `${fc0(item.revenue)} ฿ · ${fc0(item.count)} ชิ้น`,
        color: c.chartColor,
      };
    }).filter((b) => b.value > 0),
  ];

  const topServicesData: BarDatum[] = catSummary.topServices.map((svc) => ({
    label: svc.name,
    value: svc.revenue,
    sublabel: `${fc0(svc.count)} ชิ้น · ${fc0(svc.revenue)} ฿`,
    color: SERVICE_CATEGORY_MAP[svc.category].chartColor,
  }));

  const sizeData: BarDatum[] = (['s', 'm', 'l', 'xl'] as const).map((sz) => {
    const qty = { s: totalS, m: totalM, l: totalL, xl: totalXl }[sz];
    return { label: `Size ${sz.toUpperCase()} (${SIZE_PRICE[sz]} ฿)`, value: qty, sublabel: `${fc0(qty)} คู่`, color: SIZE_COLOR[sz] };
  });

  const empMap = new Map<string, { pairs: number; income: number }>();
  rows.forEach((r) => {
    const key = r.recorded_by || '';
    if (!key) return;
    const cur = empMap.get(key) || { pairs: 0, income: 0 };
    cur.pairs += r.size_s + r.size_m + r.size_l + r.size_xl;
    cur.income += r.total_revenue;
    empMap.set(key, cur);
  });
  const empData: BarDatum[] = [...empMap.entries()]
    .sort((a, b) => b[1].income - a[1].income)
    .map(([name, d], i) => ({
      label: name,
      value: d.income,
      sublabel: `${fc0(d.income)} ฿${d.pairs > 0 ? ` · ${fc0(d.pairs)} คู่` : ''}`,
      color: EMP_COLORS[i % EMP_COLORS.length],
    }));

  const payMap = new Map<string, number>();
  rows.forEach((r) => {
    const transferAmt = r.cash_amount || 0;
    const cashAmt = r.transfer_amount || 0;
    const pm = transferAmt > 0 && cashAmt > 0 ? 'โอน+สด' : transferAmt > 0 ? 'โอน' : cashAmt > 0 ? 'สด' : 'อื่นๆ';
    payMap.set(pm, (payMap.get(pm) || 0) + r.total_revenue);
  });
  const totalPay = [...payMap.values()].reduce((a, b) => a + b, 0) || 1;
  const payColor: Record<string, string> = { สด: 'var(--chart-1)', โอน: 'var(--chart-2)', 'โอน+สด': 'var(--chart-5)' };
  const payData: BarDatum[] = [...payMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([pm, amt]) => ({ label: pm, value: amt, sublabel: `${fc0(amt)} ฿ · ${Math.round((amt / totalPay) * 100)}%`, color: payColor[pm] || 'var(--chart-3)' }));

  const dayMap = new Map<string, number>();
  rows.forEach((r) => { dayMap.set(r.date, (dayMap.get(r.date) || 0) + r.total_revenue); });
  const dayData: DailyTrendDatum[] = [...dayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, amount]) => ({ date, amount }));

  return (
    <div>
      <PageHeader
        title="สถิติและรายงาน"
        subtitle="วิเคราะห์รายรับแยกหมวดบริการ (รองเท้า · กระเป๋า · หมวก · แบรนด์เนม) และวัสดุคลัง"
        actions={
          <div className="date-range">
            <input type="date" aria-label="วันที่เริ่มต้น" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span>ถึง</span>
            <input type="date" aria-label="วันที่สิ้นสุด" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        }
      />

      {isLoading ? (
        <SkeletonCards count={4} />
      ) : (
        <div className="stat-grid">
          <StatTile label="รายได้รวม" value={`${fc0(totalIncome)} ฿`} accent />
          <StatTile
            label="จำนวนงานบริการรวม"
            value={`${fc0(catSummary.totalItems)} ชิ้น`}
            note={`รองเท้า ${fc0(totalPairs)} คู่ · กระเป๋า/หมวก/อื่นๆ ${fc0(luxuryPieces)} ชิ้น`}
          />
          <StatTile label="เฉลี่ยต่อวัน" value={`${fc0(avgDaily)} ฿`} />
          <StatTile label="เฉลี่ยต่อชิ้นงาน" value={`${fc2(avgPerItem)} ฿`} />
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 section-gap">
        <div className="card">
          <h2 className="mb-4">รายรับแยกตามหมวดบริการ</h2>
          <BreakdownBars data={categoryRevenueData} emptyText="ไม่มีข้อมูลในช่วงที่เลือก" />
        </div>

        <div className="card">
          <h2 className="mb-4">บริการสปากระเป๋า / ซ่อม / หมวก ยอดนิยม</h2>
          <BreakdownBars data={topServicesData} emptyText="ยังไม่มีรายการสปากระเป๋า ซ่อม หรือหมวกในช่วงนี้" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 section-gap">
        <div className="card">
          <h2 className="mb-4">รองเท้าแยกตามไซส์</h2>
          <BreakdownBars data={sizeData} emptyText="ไม่มีข้อมูลรองเท้าในช่วงที่เลือก" />
        </div>

        <div className="card">
          <h2 className="mb-4">ยอดขายรายพนักงาน</h2>
          <BreakdownBars data={empData} emptyText="ไม่มีข้อมูลพนักงาน" />
        </div>

        <div className="card md:col-span-2 lg:col-span-1">
          <h2 className="mb-4">ช่องทางชำระเงิน</h2>
          <BreakdownBars data={payData} emptyText="ไม่มีข้อมูล" />
        </div>
      </div>

      <div className="card section-gap">
        <h2 className="mb-3">แนวโน้มยอดขายรายวัน</h2>
        <DailyTrendChart data={dayData} emptyText="ไม่มีข้อมูลในช่วงที่เลือก" />
      </div>

      <div className="card section-gap">
        <h2 className="mb-3">วิเคราะห์วัสดุสิ้นเปลือง</h2>
        <MaterialAnalysisTable />
      </div>
    </div>
  );
}
