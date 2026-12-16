import Link from 'next/link';
import { requireProfile, requireModuleView } from '@/lib/auth';
import { canView } from '@/lib/permissions';
import { getSelectedBranchId } from '@/lib/branch';
import { createClient } from '@/lib/supabase/server';
import { bangkokToday, type PurchaseReceipt } from '@/lib/purchase-receipts';
import { purchaseRpcError } from '@/lib/purchase-rpc-error';
import { InventoryShell } from '@/components/inventory-shell';
import { NeedBranchEmpty } from '@/components/need-branch-empty';
import { PurchasePrices } from './purchase-prices';

export default async function PurchasePricesPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const profile = await requireProfile();
  requireModuleView(profile, 'purchase-history');
  const canStockIn = canView(profile.role, 'stock-in', profile.module_permissions);
  const branchId = await getSelectedBranchId(profile);
  if (!branchId) return <InventoryShell title="ราคาซื้อ / ร้านค้า" role={profile.role} permissions={profile.module_permissions}><NeedBranchEmpty title="เลือกสาขาเพื่อดูราคาซื้อ" description="แสดงเฉพาะประวัติซื้อของสาขาที่เลือก" /></InventoryShell>;
  const params = await searchParams;
  const today = bangkokToday();
  const from = params.from || new Date(Date.parse(`${today}T00:00:00Z`) - 365*86400000).toISOString().slice(0,10);
  const to = params.to || today;
  const valid = [from,to].every(d=>/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d)
    && from <= to && (Date.parse(to)-Date.parse(from))/86400000 <= 366;
  const db = await createClient();
  const result = valid ? await db.rpc('inv_fn_purchase_history', { p_branch_id:branchId,p_from:from,p_to:to }) : null;
  const error = !valid ? 'เลือกช่วงวันที่จริง เรียงจากเก่าไปใหม่ และไม่เกิน 1 ปี' : result?.error ? purchaseRpcError(result.error) : null;
  const rows = Array.isArray(result?.data) ? result.data as unknown as PurchaseReceipt[] : [];
  return <InventoryShell title="ประวัติซื้อ / ต้นทุน" description="ทะเบียนสั่งซื้อ เปรียบเทียบราคาร้านค้า และต้นทุนสุทธิรวมค่าส่งและส่วนลด" role={profile.role} permissions={profile.module_permissions} actions={canStockIn ? <Link href="/stock-in" className="inline-flex min-h-10 items-center rounded-lg bg-[#14532D] px-3.5 text-sm font-medium text-white hover:bg-[#14532D]/90 dark:bg-emerald-600 dark:hover:bg-emerald-500">+ รับสินค้าเข้าคลัง</Link> : undefined}>
    <form className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
      <label className="space-y-1 text-xs font-medium text-muted-foreground">ตั้งแต่วันที่<input aria-label="ตั้งแต่วันที่" name="from" type="date" required defaultValue={from} className="block h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground" /></label>
      <label className="space-y-1 text-xs font-medium text-muted-foreground">ถึงวันที่<input aria-label="ถึงวันที่" name="to" type="date" required defaultValue={to} className="block h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground" /></label>
      <button type="submit" className="h-10 rounded-lg bg-foreground px-4 text-sm font-medium text-background hover:opacity-90">ดูช่วงนี้</button>
    </form>
    {error ? <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">{error}</p> : rows.length > 5000 ? <p role="alert" className="rounded-xl border p-4 text-sm">ช่วงนี้มีมากกว่า 5,000 รายการ กรุณาลดช่วงวันที่เพื่อให้สถิติครบถ้วน</p> : <PurchasePrices rows={rows} isSuperAdmin={profile.role === 'super_admin'} />}
  </InventoryShell>;
}
