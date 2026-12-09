-- ปิดช่องว่าง audit trail 2 ตารางสุดท้ายใน public schema: sc_users และ sc_employees
-- (ดูบันทึก CLAUDE.md เหตุการณ์ 2026-07-11 ที่โปรไฟล์ของ milo หายไปโดยไม่มี audit log กู้คืนไม่ได้
-- และบันทึก 2026-08-27 ที่ระบุให้ sc_users/sc_employees เป็น 2 ตารางถัดไปหลังติด trigger ให้ sc_opex/sc_payments/sc_sales)
--
-- ใช้ inv_fn_write_audit_log() ตัวเดิมและเก็บลง inv_audit_logs เหมือนตารางอื่นทั้งหมด
-- (RLS SELECT ของ inv_audit_logs จำกัดแค่ admin/co-admin อยู่แล้ว และแก้ไข/ลบแถว audit ไม่ได้ระดับ DB)

create trigger sc_trg_audit_users
after insert or update or delete on sc_users
for each row execute function inv_fn_write_audit_log();

create trigger sc_trg_audit_employees
after insert or update or delete on sc_employees
for each row execute function inv_fn_write_audit_log();
