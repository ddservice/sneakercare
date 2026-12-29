-- 0073_performance_indexes.sql
-- ดัชนีแบบ Composite & Partial สำหรับคิวรี่ที่ถูกเรียกบ่อยที่สุด (กระดิ่งแจ้งเตือน, คิวงาน, ปิดกะ, รายจ่าย, Dashboard)
-- ทุกคำสั่งใช้ IF NOT EXISTS เพื่อให้รันซ้ำได้อย่างปลอดภัย (idempotent)

-- 1) งานซักที่ยังไม่ส่งมอบและมีกำหนดส่ง (กระดิ่งแจ้งเตือน + คิวงาน)
CREATE INDEX IF NOT EXISTS idx_service_orders_branch_due_active
  ON public.service_orders (branch_id, due_date)
  WHERE status NOT IN ('delivered', 'cancelled') AND due_date IS NOT NULL;

-- 2) รายการรับงานล่าสุดตามสาขา (คิวงาน + ตรวจส่วนลดผิดปกติ 7 วัน)
CREATE INDEX IF NOT EXISTS idx_service_orders_branch_received_at
  ON public.service_orders (branch_id, received_at DESC);

-- 3) รายการปรับสต๊อกที่รออนุมัติ (กระดิ่งผู้บริหาร + หน้า /adjustments)
CREATE INDEX IF NOT EXISTS idx_inv_stock_txns_branch_pending
  ON public.inv_stock_transactions (branch_id, created_at)
  WHERE status = 'pending_approval';

-- 4) รายการโอนเงินทุนเข้า-ออกตามสาขาและวันที่ (หน้า /inventory/ledger + กระดิ่งผู้บริหาร)
CREATE INDEX IF NOT EXISTS idx_inv_capital_movements_branch_date
  ON public.inv_capital_movements (branch_id, movement_date DESC);

-- 5) ปิดกะเงินสดตามสาขาและวันที่ (หน้า /pos/shift-close + ตรวจเงินสดขาด)
CREATE INDEX IF NOT EXISTS idx_sc_cash_shifts_branch_date
  ON public.sc_cash_shifts (branch_id, shift_date DESC);

-- 6) รายจ่ายตามกิจการและวันที่ (หน้า /expenses + Dashboard + CFO Forecast)
CREATE INDEX IF NOT EXISTS idx_sc_expense_entries_tenant_date
  ON public.sc_expense_entries (tenant_id, entry_date DESC);

-- 7) ยอดขายและยอดรับเงินตามกิจการและวันที่ (Dashboard + Monthly Sheet + Forecast)
CREATE INDEX IF NOT EXISTS idx_sc_sales_tenant_date
  ON public.sc_sales (tenant_id, date DESC);

CREATE INDEX IF NOT EXISTS idx_sc_payments_tenant_received
  ON public.sc_payments (tenant_id, received_date DESC);
