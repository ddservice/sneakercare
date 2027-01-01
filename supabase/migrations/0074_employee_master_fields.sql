-- 0074_employee_master_fields.sql
-- ยกระดับ public.sc_employees ให้เป็น Single Source of Truth ของข้อมูลพนักงาน
-- ลดการเดาประเภทการจ้างจากชื่อตำแหน่ง/เงินเดือน และเก็บเลขบัตรประชาชน 13 หลักในตารางหลัก

ALTER TABLE public.sc_employees
  ADD COLUMN IF NOT EXISTS employment_type TEXT NOT NULL DEFAULT 'monthly'
    CHECK (employment_type IN ('monthly', 'probation_daily'));

ALTER TABLE public.sc_employees
  ADD COLUMN IF NOT EXISTS daily_wage NUMERIC(12,2) NOT NULL DEFAULT 350;

ALTER TABLE public.sc_employees
  ADD COLUMN IF NOT EXISTS id_card_no TEXT;

-- 1) Backfill ค่าเริ่มต้นของพนักงานรายวันเดิม (ก่อนยึดจาก JSON โปรไฟล์)
UPDATE public.sc_employees
SET
  employment_type = 'probation_daily',
  daily_wage = CASE
    WHEN salary IS NOT NULL AND salary > 0 AND salary < 1000 THEN salary
    ELSE COALESCE(NULLIF(daily_wage, 0), 350)
  END
WHERE (position ILIKE '%ทดลองงาน%' OR (salary IS NOT NULL AND salary > 0 AND salary < 1000));

-- 2) Backfill ข้อมูลจริงจาก empd_profile_* ล่าสุดใน sc_opex (สำหรับทุกกิจการที่ key ตรงกับชื่อหรือชื่อเล่น)
WITH latest_profiles AS (
  SELECT DISTINCT ON (tenant_id, key)
    tenant_id,
    key,
    name::jsonb AS profile_json
  FROM public.sc_opex
  WHERE key LIKE 'empd_profile_%'
    AND name IS NOT NULL
    AND left(trim(name), 1) = '{'
  ORDER BY tenant_id, key, id DESC
)
UPDATE public.sc_employees e
SET
  employment_type = CASE
    WHEN lp.profile_json->>'employmentType' IN ('monthly', 'probation_daily')
      THEN lp.profile_json->>'employmentType'
    ELSE e.employment_type
  END,
  daily_wage = CASE
    WHEN COALESCE(NULLIF(lp.profile_json->>'dailyWage', ''), '0')::numeric > 0
      THEN (lp.profile_json->>'dailyWage')::numeric
    ELSE e.daily_wage
  END,
  id_card_no = COALESCE(
    NULLIF(regexp_replace(COALESCE(lp.profile_json->>'idCardNo', ''), '[^0-9]', '', 'g'), ''),
    e.id_card_no
  ),
  sso_exempt = CASE
    WHEN lp.profile_json ? 'ssoExempt' THEN COALESCE((lp.profile_json->>'ssoExempt')::boolean, e.sso_exempt)
    ELSE e.sso_exempt
  END,
  bank = COALESCE(NULLIF(trim(COALESCE(lp.profile_json->>'bankName', '')), ''), e.bank),
  account = COALESCE(NULLIF(trim(COALESCE(lp.profile_json->>'accountNo', '')), ''), e.account)
FROM latest_profiles lp
WHERE lp.tenant_id = e.tenant_id
  AND (
    lp.key = 'empd_profile_' || e.name
    OR (e.nickname IS NOT NULL AND trim(e.nickname) <> '' AND lp.key = 'empd_profile_' || trim(e.nickname))
  );
