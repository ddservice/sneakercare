-- ════════════════════════════════════════════════════════════════════════
--  0071_capital_funding_source.sql
--  แยกแหล่งเงินบน inv_capital_movements ระหว่าง บัญชีธนาคารบริษัท (bank)
--  และ เงินสดของบริษัท (cash) เพื่อไม่ให้ยอดเงินสดปนกับยอดคงเหลือบัญชีธนาคาร
-- ════════════════════════════════════════════════════════════════════════

alter table public.inv_capital_movements
  add column if not exists funding_source text not null default 'bank'
  check (funding_source in ('bank', 'cash'));

notify pgrst, 'reload schema';
