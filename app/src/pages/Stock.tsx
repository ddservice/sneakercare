import { useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { canManageStock } from '../lib/types';
import { useUiVisible } from '../lib/queries/uiPermissions';
import { useItemStock } from '../lib/queries/items';
import { usePendingAdjustments } from '../lib/queries/pending';
import SubTabs, { type SubTabDef } from '../components/SubTabs';
import { PageHeader } from '../components/ui/Primitives';
import {
  IconArrowDownTray, IconArrowUpTray, IconClock, IconEdit, IconHistory, IconStock, IconTruck,
} from '../components/Icons';
import ItemsSection from './stock/ItemsSection';
import SuppliersSection from './stock/SuppliersSection';
import StockInForm from './stock/StockInForm';
import StockOutForm from './stock/StockOutForm';
import AdjustmentForm from './stock/AdjustmentForm';
import PurchaseHistorySection from './stock/PurchaseHistorySection';
import PendingApprovalsSection from './stock/PendingApprovalsSection';
import AuditLogSection from './stock/AuditLogSection';

type TabKey = 'items' | 'in' | 'out' | 'adjust' | 'pending' | 'history' | 'suppliers' | 'audit';

export default function Stock() {
  const { auth } = useAuth();
  const canSee = useUiVisible();
  const isManager = canManageStock(auth?.role);
  const [tab, setTab] = useState<TabKey>('items');

  const showStockIn = canSee('inv_card_stock_in', isManager);
  const showAdjust = canSee('inv_card_adjustment', true);
  const showPending = canSee('inv_card_pending', isManager);
  const showHistory = canSee('inv_card_purchase_history', isManager);
  const showSuppliers = canSee('inv_card_suppliers', isManager);
  const showAudit = canSee('inv_card_audit', isManager);

  const { data: stock } = useItemStock();
  const { data: pending } = usePendingAdjustments();

  const lowStockCount = (stock ?? []).filter((s) => s.current_qty <= s.min_stock_level && !s.alert_muted).length;
  const pendingCount = showPending ? (pending?.length ?? 0) : 0;

  const tabs: SubTabDef<TabKey>[] = [
    { key: 'items', label: 'สถานะ & สินค้า', Icon: IconStock, badge: lowStockCount },
    ...(showStockIn ? [{ key: 'in' as const, label: 'รับเข้า', Icon: IconArrowDownTray }] : []),
    { key: 'out', label: 'เบิกใช้', Icon: IconArrowUpTray },
    ...(showAdjust ? [{ key: 'adjust' as const, label: 'ปรับปรุงสต๊อก', Icon: IconEdit }] : []),
    ...(showPending ? [{ key: 'pending' as const, label: 'รออนุมัติ', Icon: IconClock, badge: pendingCount }] : []),
    ...(showHistory ? [{ key: 'history' as const, label: 'ประวัติซื้อเข้า', Icon: IconHistory }] : []),
    ...(showSuppliers ? [{ key: 'suppliers' as const, label: 'ซัพพลายเออร์', Icon: IconTruck }] : []),
    ...(showAudit ? [{ key: 'audit' as const, label: 'Audit Log', Icon: IconHistory }] : []),
  ];

  const activeTab = tabs.some((t) => t.key === tab) ? tab : 'items';

  return (
    <div>
      <PageHeader
        title="คลังสินค้า"
        subtitle="ตรวจสอบยอดคงเหลือ รับของเข้า เบิกใช้งาน และประวัติเคลื่อนไหวสต๊อก"
      />
      <SubTabs tabs={tabs} active={activeTab} onChange={setTab} />
      {activeTab === 'items' && <ItemsSection />}
      {activeTab === 'in' && showStockIn && <StockInForm />}
      {activeTab === 'out' && <StockOutForm />}
      {activeTab === 'adjust' && showAdjust && <AdjustmentForm />}
      {activeTab === 'pending' && showPending && <PendingApprovalsSection />}
      {activeTab === 'history' && showHistory && <PurchaseHistorySection />}
      {activeTab === 'suppliers' && showSuppliers && <SuppliersSection />}
      {activeTab === 'audit' && showAudit && <AuditLogSection />}
    </div>
  );
}
