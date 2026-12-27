## สถานะล่าสุด 2026-12-27 — จุดฝากรับ (Drop-off Partner) + คอมซักด่วน (`0068`) + คัดลอกรายจ่ายประจำเดือน + หน้าสรุป Monthly P&L แผ่นเดียว

- **Migration `0068_dropoff_partners_and_express_commission.sql`:** สร้างตาราง `public.sc_dropoff_partners` (รองรับ 3 รูปแบบ: `% ยอดขาย` เช่น Lion Fitness 5%, `เหมาจ่าย/เดือน` เช่น Wash Happens ฿200, และ `บาท/บิล`) และ `public.sc_dropoff_payouts` (ประวัติจ่ายค่าคอมรายเดือนพร้อมสลิป Private Bucket + ลิงก์ลง `/expenses`) พร้อมคอลัมน์ `dropoff_partner_id/name/rate/amount` บน `service_orders` และ `is_express` / `staff_commission_amount` บน `services`
- **จุดฝากรับ & ซักด่วน (`/pos`, `/pos/partners`, `app/actions/partners.ts`, `lib/dropoff-partners.ts`, `components/service-catalog-manager.tsx`):**
  - แถบเลือกจุดฝากรับ 1 แตะบนหน้า POS (`/pos`), แท็บ **`จุดฝากรับ`** ใน `PosNav`, หน้าสรุปรายเดือน `/pos/partners` แสดงยอดขาย/ค่าคอมรายเจ้า + ยอดงานซักด่วนประจำเดือน + ปุ่มบันทึกจ่ายค่าคอมลง `/expenses` อัตโนมัติ + เตือนหัก ณ ที่จ่าย 3% เมื่อยอด `>= ฿1,000` + ส่งออก Excel 2 ชีต
- **คัดลอกรายจ่ายประจำจากเดือนก่อน (`components/copy-prev-expenses-modal.tsx`, `app/actions/expenses.ts`):** ปุ่ม **"คัดลอกเดือนก่อน"** บน `/expenses` ดึงค่าเช่า (พร้อม WHT/คู่ค้า), น้ำ-ไฟ-เน็ต, ประกันสังคม, บรอดแคสไลน์ และค่าเช่าห้องพักจากเดือนก่อน มาให้ปรับยอดแล้วบันทึกทีเดียว พร้อมกันซ้ำ
- **สรุปรายรับ-รายจ่ายประจำเดือนแบบแผ่นเดียว (`/expenses/monthly-sheet`, `lib/monthly-pnl.ts`):** รวมตารางรายวัน S/M/L/XL + โอน/สด + ดำเนินการ + รายรับค่าเช่าห้อง + ค่าแรง + Drop-off + ซักด่วน + ภาษี WHT + Waterfall แยกชัดระหว่าง **กำไรจากการดำเนินงาน** กับ **ส่วนแบ่ง/คืนทุนหุ้นส่วน** พร้อมพิมพ์ A4 และส่งออก Excel 2 ชีต

## สถานะก่อนหน้า 2026-12-25 — สมุดเงินทุน / โอนเข้า-ออกบัญชีบริษัท (`/inventory/ledger`, Migration `0067`) เชื่อมยอดกับ `/admin/finance-plan`

- **Migration `0067_capital_movements.sql`:** สร้างตาราง `public.inv_capital_movements` (ปิด direct client DML, RLS select เฉพาะ `admin` ที่มีสิทธิ์สาขาและ `super_admin`) เก็บรายการโอนเข้า-ออกบัญชีบริษัท (`capital_in`, `reimburse_partner`, `intercompany_pay`, `operating_pay`, `other_in`, `other_out`), `counterparty`, `for_partner` (สำหรับหักลดยอดสำรองจ่ายของหุ้นส่วนเมื่อจ่ายให้บริษัทเกี่ยวข้องกันเช่น `บจก. ดีดีเซอร์วิส2015`), และ `slip_url` (ไม่บังคับ, เก็บใน private bucket `shop-private/{tenantId}/slips/capital/...`)
- **หน้าใหม่ `/inventory/ledger` (`app/(app)/inventory/ledger/`, `app/actions/capital.ts`, `lib/capital-ledger.ts`, `components/inventory-shell.tsx`):**
  - แสดงแท็บ **เงินทุน / โอนเข้า-ออก** ใน `InventoryShell` สำหรับ `admin` และ `super_admin` (ซ่อนจาก `staff`/`co_admin`) แยกจาก `/admin/finance-plan` ที่จำกัดเฉพาะ `super_admin`
  - แสดง 4 KPI หลัก (โอนเข้า, โอนออก, คงเหลือใน บช. บริษัท, สำรองจ่ายคงค้างรอเบิกคืน), ตารางสรุปสถานะรายคนเชื่อมจากคลังสินค้า, ตาราง/การ์ดรายการโอนพร้อมปุ่ม **ดูสลิป**, Modal เพิ่ม/แก้ไขพร้อมแนบสลิปแบบไม่บังคับ และส่งออก Excel 2 ชีต
- **เชื่อมตัวเลขเข้า `/admin/finance-plan` (`app/(app)/admin/finance-plan/`):** ดึงยอดโอนเข้า-ออกจริงจาก `inv_capital_movements` มาหักลบให้เห็น **"เหลือโอนเข้าบริษัท"**, **"เหลือเบิกคืน"** และ **"ส่วนต่างสุทธิคงเหลือจริง"** อัตโนมัติ

## สถานะก่อนหน้า 2026-12-25 — รองรับหัก ณ ที่จ่ายแบบ "ออกภาษีแทนตลอดไป (Gross-up 5/95)" (`0066`) + คืนเมนู `/tax-filing` โหมด 50 ทวิ / ภ.ง.ด.3 ให้สาขาไม่จด VAT

- **Migration `0066_wht_condition_code.sql`:** เพิ่มคอลัมน์ `condition_code text not null default '1' check (condition_code in ('1','2','3','4'))` บน `public.sc_wht_certificates` และอัปเดต RPC `public.rrs_create_expense` ให้รองรับ `wht_condition = '2'` (คำนวณฐาน Gross-up `input_amt × 100 / (100 - wr)` และภาษี `base - input_amt` อัตโนมัติ เช่น โอนสุทธิ 4,500 → ฐาน 4,736.84 / ภาษี 236.84)
- **สูตรกลาง & ไฟล์ยื่นสรรพากร (`lib/wht.ts`, `lib/finance-validation.ts`, `lib/expense-command.ts`, `lib/smartacc/tax-reports.ts`):** รองรับ `condition: "2"` ใน `settleWht`, ส่งรหัสเงื่อนไข `2` ในไฟล์ e-Filing ภ.ง.ด.3 / ภ.ง.ด.53 ของกรมสรรพากรอัตโนมัติ
- **หน้าบันทึกค่าใช้จ่าย & พิมพ์ 50 ทวิ (`app/(app)/expenses/expenses-client.tsx`, `app/actions/wht.ts`, `app/actions/expenses.ts`, `app/actions/smartacc-documents.ts`):** เพิ่มปุ่มสลับ **`(1) หักจากยอดโอน`** vs **`(2) ออกภาษีแทนตลอดไป`** พร้อมแสดงฐาน Gross-up / ภาษี / ยอดโอนสุทธิแบบเรียลไทม์ และติ๊กช่อง `(2) ออกให้ตลอดไป` บนใบ **50 ทวิ** อัตโนมัติตอนกดพิมพ์
- **เมนู `/tax-filing` สำหรับสาขาไม่จด VAT (`app/(app)/layout.tsx`, `app/(app)/tax-filing/tax-filing-client.tsx`):** คืนเมนู `/tax-filing` กลับมาให้สาขาไม่จด VAT (ยังคงซ่อน `/invoicing`) โดยเปิดแท็บเริ่มต้นเป็น **หนังสือรับรอง 50 ทวิ** และซ่อนส่วน VAT / ภ.พ.30 / e-Tax XML เพื่อแสดงเฉพาะ **50 ทวิ** และ **ไฟล์ ภ.ง.ด.3 / ภ.ง.ด.53**

## สถานะก่อนหน้า 2026-12-17 — PromptPay QR ล็อกยอด + ข้อมูลบัญชีบริษัท + ปิดช่องโหว่รอบ A

- **PromptPay QR & ข้อมูลบัญชีธนาคาร (`/settings`, `/pos`, `/pos/queue`, `/track/[token]`):**
  - เพิ่มฟิลด์ `bankName`, `bankBranch`, `bankAccountNo`, `bankAccountName` ใน [app/actions/shop-settings.ts](file:///z:/independentz/Web/sneakercare/app/actions/shop-settings.ts) และหน้า [shop-profile-form.tsx](file:///z:/independentz/Web/sneakercare/app/(app)/settings/shop-profile-form.tsx) (เก็บใน `sc_settings` ไม่ต้องเพิ่ม migration) พร้อมบันทึกข้อมูล **บริษัท ซักเกิบ กรุ๊ป จำกัด** (เลขนิติบุคคล/PromptPay `0505569027861`, ธ.กสิกรไทย สาขาบิ๊กซี เชียงใหม่ 2 (แยกศาลเด็ก), `244-1-93541-5`) ให้ **SneakerCare สาขาวัดกู่เต้า**
  - เพิ่ม `components/promptpay-qr-card.tsx` (`PromptPayQrCard` + `PromptPayQrModal`) ใช้ `generatePromptPayPayload` + `qrcode` พร้อมปุ่ม **คัดลอกเลขบัญชี** และ **บันทึกรูป QR PNG** (มีหัว PromptPay, ยอดล็อก, ชื่อบัญชี, เลขบัญชี, เลขอ้างอิง สำหรับส่งให้ลูกค้าทาง LINE) ต่อเข้า `/pos` (เมื่อเลือกโอนเงิน), `/pos/queue` (ในหน้าต่างรับชำระตอนรับของ) และแสดงรายละเอียดบัญชีใน `/track/[token]`
- **ปิดช่องโหว่รอบ A:**
  - **ปิดกะเงินสดคำนวณฝั่งเซิร์ฟเวอร์ + แจ้งเตือน Telegram (`lib/cash-shift-totals.ts`, `lib/telegram-notify.ts`, `app/actions/cash-shifts.ts`):** `createCashShiftClose` เลิกเชื่อ `systemCashSales`/`systemTransferSales` ที่เบราว์เซอร์ส่งมา เปลี่ยนเป็นคำนวณใหม่จาก `sc_sales` + `sc_payments` ฝั่งเซิร์ฟเวอร์ทุกครั้ง พร้อมส่งสรุปปิดกะ (และเตือนเมื่อเงินขาด/เกิน) เข้ากลุ่ม Telegram ของสาขา
  - **Private Bucket สำหรับสลิป ลายเซ็น และตราประทับ (`lib/private-assets.ts`, `app/api/files/private/route.ts`, `lib/slip-upload.ts`, `app/actions/shop-settings.ts`):** ย้ายสลิปโอนเงิน (`slips/*`), ลายเซ็น และตราประทับ (`assets/*`) ไปเก็บใน bucket ส่วนตัว `shop-private` (`public: false`) ใช้ `crypto.randomUUID()` แทน `Math.random()` และตัด `image/svg+xml` ออก (รองรับเฉพาะ PNG/JPG/WebP) โดยยังคงเก็บ canonical `https://...` URL เพื่อให้ผ่านกฎ migration `0065` และเสิร์ฟผ่าน route `/api/files/private?path=...` ที่บังคับล็อกอิน + ตรวจสิทธิ์ tenant/สาขา + สิทธิ์รายโมดูลทุกครั้ง
  - **Rate-limit หน้าล็อกอิน & ป้องกัน wildcard (`app/actions/auth.ts`):** เพิ่ม Dual rate-limit ทั้ง `(IP + username)` (5 ครั้ง/5 นาที) และ `(IP)` (20 ครั้ง/5 นาที) พร้อมล้าง/จำกัดขนาด Map อัตโนมัติ และ escape `%`/`_` ใน `.ilike`
  - **ลบเลขบัญชี/บัตรประชาชน hardcode (`app/actions/expenses.ts`):** ถอด `idCardNo` และ `accountNo` ที่ฝังในบล็อก `staffMap` ของสาขาหลักออก (อ่านจาก `sc_employees` / ฐานข้อมูลตามปกติ โดยไม่กระทบยอดคำนวณเงินเดือนเดิม)

## สถานะก่อนหน้า 2026-12-17 — ซ่อนเมนูที่ไม่จำเป็นตามสถานะ VAT + แนบสลิป/ใบเสร็จ (`0065`) + ช่องผู้จ่ายใน `/expenses`

- **ชุดที่ 1 — เคลียร์ระบบให้โล่ง (Navigation Cleanup):**
  - `app/(app)/layout.tsx`: ตรวจสถานะจด VAT ของสาขาที่เลือกผ่าน `resolveBranchVat` — เมื่อเลือกสาขาที่ **ยังไม่จด VAT** ระบบจะซ่อนเมนู `/tax-filing` (ยื่นภาษี) และ `/invoicing` (ออกใบกำกับภาษี) อัตโนมัติ และจะกลับมาแสดงทันทีเมื่อสลับเป็นสาขาที่จด VAT หรือดูภาพรวมทุกสาขา
  - `app/(app)/admin/items/page.tsx`: ปลดระวางหน้าจัดการรายการซ้ำซ้อนโดยเปลี่ยนเป็น server redirect ไปยัง `/inventory`
  - `components/pos-nav.tsx` และหน้าใน `app/(app)/pos/**`: ซ่อนแท็บเก่า `ยอดสรุปรายวัน` (`/pos/daily-entry`) สำหรับสาขาใหม่ทั้งหมด (คงแสดงเฉพาะ SneakerCare สาขาหลัก `00000000-0000-0000-0000-000000000001`)
- **ชุดที่ 2 — คุมบัญชีให้สมบูรณ์ (Migration `0065_receipt_slip_attachments.sql`):**
  - เพิ่มคอลัมน์ `receipt_url text` บน `public.inv_purchase_receipts` และ `public.sc_expense_entries` พร้อมอัปเดต RPC `inv_fn_receive_purchase` และ `inv_fn_update_purchase_receipt` ให้รับ/ตรวจ `receipt_url` (`^https://`, สูงสุด 500 ตัวอักษร)
  - เพิ่มตัวช่วยอัปโหลด `lib/slip-upload.ts` (ตรวจ magic bytes, เก็บใน `shop-assets/{tenantId}/slips/{purchases|expenses}/...`) และคอมโพเนนต์ `components/slip-attachment-field.tsx` (รองรับถ่ายรูปจากกล้อง/เลือกจากคลัง ย่ออัตโนมัติที่ `1200px` WebP/JPEG ~100–180 KB)
  - **`/stock-in` และ `/stock-in/prices`:** เพิ่มช่องแนบสลิปตอนรับของเข้า, แก้ไข/แนบสลิปในหน้าต่างแก้ไขสำหรับ Super Admin, ลิงก์ "ดูสลิป / ใบเสร็จ" ทั้งบนมือถือและเดสก์ท็อป และคอลัมน์ `ลิงก์สลิป_ใบเสร็จ` ใน Excel
  - **`/expenses`:** เพิ่มช่อง **ผู้จ่าย / สำรองจ่าย (`paid_by`)** และ **แนบรูปสลิป / ใบเสร็จ (`receipt_url`)** พร้อมป้ายผู้จ่ายและปุ่ม **"ดูสลิป"** บนการ์ดมือถือและตารางเดสก์ท็อป (action `uploadExpenseSlip` ตรวจสิทธิ์ `requireModuleWrite(profile, "expenses")`)

## สถานะก่อนหน้า 2026-12-17 — หน้าแผนลงทุน จุดคุ้มทุน & สรุปหุ้นส่วน (`/admin/finance-plan`, เฉพาะ Super Admin)

- **เส้นทางใหม่ `app/(app)/admin/finance-plan/`:** บังคับสิทธิ์ `profile.role === "super_admin"` ทั้งฝั่งเซิร์ฟเวอร์ (ดีดออกหากไม่ใช่ `super_admin`) และฝั่งเมนู (`SettingsNav` + ปุ่มลัดใน `/inventory` แสดงเฉพาะ `super_admin`)
  - ดึงยอด CapEx, เงินประกันสถานที่ (ได้คืน), สต๊อกหมุนเวียน และยอดสำรองจ่ายรายผู้จ่าย (`paid_by`) จากสาขาที่เลือกแบบเรียลไทม์
  - **เครื่องคำนวณจุดคุ้มทุน & คืนทุน:** ปรับค่าเช่า น้ำ-ไฟ เงินเดือน ค่าทำบัญชี อัตรากำไรขั้นต้น ราคาเฉลี่ย/คู่ เป้าคู่/วัน และดูเกจเทียบเพดานจด VAT 1.8 ล้านบาท/ปี (บันทึกสมมติฐานรายสาขาลง `localStorage` ไม่กระทบข้อมูลบัญชีจริง)
  - **สรุปหุ้นส่วน & แผนโอนเงินบัญชีนิติบุคคล:** ปรับทุนจดทะเบียนและสัดส่วนหุ้น สลับดูวิธี **"โอนเต็ม → เบิกคืน (แนะนำ)"** vs **"ส่วนต่างสุทธิ"** คำนวณเงินสดหมุนเวียนคงเหลือ (Runway) และเช็กลิสต์ภาษีหัก ณ ที่จ่าย 5%/3%
  - **ส่งออก Excel 3 ชีตสำหรับสำนักงานบัญชี** (สรุปแผนลงทุน, สรุปหุ้นส่วนและเบิกคืน, รายการต้นทุนทั้งหมดพร้อมชื่อผู้จ่ายและเลขอ้างอิง)

## สถานะก่อนหน้า 2026-12-16 — ระบบระบุ "ผู้จ่าย (paid_by)" (`0064`) + ปรับดีไซน์หน้าคลังสินค้า Modern POS

- **Migration `0064_payer_tracking.sql`:** เพิ่มคอลัมน์ `paid_by text` บน `public.inv_items` (และอัปเดต view `public.items` `security_invoker = on`), `public.inv_purchase_receipts` (อัปเดต RPC `inv_fn_receive_purchase` และ `inv_fn_update_purchase_receipt`), และ `public.sc_expense_entries` พร้อมกำหนดค่าเริ่มต้น `paid_by = 'เอ็ม'` ให้รายการเดิมทั้งหมดของ **SneakerCare สาขาวัดกู่เต้า**
- **UI & สรุปยอดตามผู้จ่าย (`/inventory`, `/stock-in`, `/stock-in/prices`):** รองรับกรอก/แก้ไขชื่อผู้จ่าย (พร้อม autocomplete), แสดงป้ายผู้จ่ายบนการ์ด/ตารางและส่งออก Excel, และแสดงแถบสรุปยอดรวมแยกตามผู้จ่ายแบบคลิกกรองได้
- **ปรับปรุง UX/UI คลังสินค้า (`107b2e9`):** แก้ global scrollbar และเพิ่ม `.scrollbar-none` ใน `app/globals.css`, ปรับแท็บ `InventoryShell` เป็น pill-in-rail, และรวม `/inventory` เป็น Executive Overview Card (พร้อม Proportional Cost Bar + Wrapped Category Legend) + Unified Responsive Data Table Card (มือถือ/แท็บเล็ต/เดสก์ท็อป)

## สถานะก่อนหน้า 2026-12-16 — แยกสิทธิ์เมนู "ประวัติซื้อ / ต้นทุนรวม" (`purchase-history`) ออกจาก "รับของเข้าคลัง" (`stock-in`) (`0063`)

- **Migration `0063_split_purchase_history_permission.sql`:** ขยาย CHECK constraint ของ `public.user_module_permissions.module_key` ให้รองรับ `'purchase-history'` พร้อมคงกฎ fail-closed (ผู้ใช้ที่เคยถูกซ่อน `'stock-in'` จะถูกซ่อน `'purchase-history'` ต่อเนื่องด้วย)
- **สิทธิ์และ UI (`lib/permissions.ts`, `components/inventory-shell.tsx`, `app/(app)/stock-in/prices/page.tsx`, `app/(app)/stock-in/page.tsx`, `app/(app)/stock-in/stock-in-form.tsx`, `app/(app)/admin/users/user-forms.tsx`):** Super Admin สามารถตั้งให้ผู้ใช้ **รับของเข้าคลัง (`/stock-in`) ได้ แต่ซ่อนแท็บ/ลิงก์และบล็อกหน้า "ประวัติซื้อ / ต้นทุนรวม" (`/stock-in/prices`)** แยกกันอย่างอิสระที่ `/admin/users` → **กำหนดเมนู**

## สถานะก่อนหน้า 2026-12-16 — ปุ่มบริการ POS แบบ Hybrid Tile (รูปภาพ / ป้าย S·M·L·XL / สีสุภาพ 8 โทน / แก้ไขและจัดลำดับได้) (`0062`)

- **Migration `0062_service_visual_tiles.sql`:** เพิ่มคอลัมน์ `image_url`, `badge_text` (สูงสุด 8 ตัวอักษร), `color_key` (8 โทนสี POS สุภาพ), และ `sort_order` (ค่าเริ่มต้น 100 พร้อมจัดลำดับเริ่มต้นให้ `S → M → L → XL` และหมวดหลักเรียงเป็นระเบียบ) บน `public.services` พร้อม index `(tenant_id, sort_order, name)`
- **ระบบปุ่ม POS (`lib/service-tiles.ts`, `components/service-tile-avatar.tsx`, `app/(app)/pos/pos-client.tsx`):**
  - แสดงแถบสีสุภาพด้านซ้าย 4px + กล่องสี่เหลี่ยม `48×48px` (แสดงรูปจริงหากอัปโหลดไว้ หรือแสดงป้ายอักษรย่อตัวหนา `S / M / L / XL / ด่วน / กันน้ำ` อัตโนมัติเมื่อยังไม่มีรูป) และเรียงลำดับ `S → M → L → XL` ไม่ให้ `L` ขึ้นก่อน `S`
- **หน้าจัดการและแก้ไขบริการ (`components/service-catalog-manager.tsx`, `app/actions/services.ts`):**
  - เปลี่ยนเป็น Modal พร้อมตัวอย่างปุ่มแบบเรียลไทม์ รองรับ **แก้ไขรายการเดิม** (ชื่อ ราคา หมวด ตัวย่อ สี ลำดับ รูป) และอัปโหลด/ถ่ายรูปปุ่มบริการ (ย่อครอบสี่เหลี่ยมจัตุรัสฝั่งเครื่องเป็น `320×320px` WebP/JPEG ~20–40 KB เก็บที่ `shop-assets/{tenantId}/services/...`)

## สถานะก่อนหน้า 2026-12-16 — หัวบิลแยกตามช่องทาง (`TR` โอน / `CA` เงินสด / `CR` บัตร), ใบเสร็จรับเงินทางการ A4 & 58mm, รับชำระบิลค้างจ่าย และปิดกะนับเงินสด (`0061`)

- **Migration `0061_receipt_prefixes_settle_and_shifts.sql`:**
  - เพิ่ม `receipt_no` (unique ต่อ tenant) และ `paid_at` บน `public.service_orders` พร้อมตัวรันเลขแบบ Atomic `rrs_private.receipt_counters` แยกตามช่องทาง: **เงินโอน `TR-YYYYMMDD-0001`**, **เงินสด `CA-YYYYMMDD-0001`**, **บัตรเครดิต `CR-YYYYMMDD-0001`** (ส่วนบิลค้างจ่ายใช้ `SC-...` จนกว่ารับเงินจริง)
  - เพิ่ม RPC `public.rrs_settle_service_order` (service_role only, idempotent, lock `FOR UPDATE`) สำหรับรับชำระบิล "จ่ายตอนรับ" จากหน้า `/pos/queue` พร้อมออกเลข `TR`/`CA`/`CR` และลงยอดขาย `sc_sales` ในธุรกรรมเดียว
  - เพิ่มตาราง `public.sc_cash_shifts` (ปิด direct client DML, RLS select ตามสาขา, เพิ่มตรวจใน `release-security-smoke.sql`) สำหรับบันทึกการปิดกะนับเงินสดปลายวันที่ `/pos/shift-close`
- **ใบเสร็จรับเงินทางการ (`components/pos-receipt-print.tsx`):** ยกระดับฟอร์ม A4 เป็นใบเสร็จรับเงินทางการ (สลับ **ต้นฉบับ / สำเนา**, กรอกเลขผู้เสียภาษี/ที่อยู่ลูกค้าเพิ่มได้ตอนพิมพ์, แยก VAT 7% เฉพาะสาขาที่จด VAT, ตัวอักษรบาท, ช่องติ๊กช่องทางชำระ CA/TR/CR, ลายเซ็น + ตราประทับร้าน + QR ติดตามงาน) และแสดงหัวบิล `TR`/`CA`/`CR` บนสลิปความร้อน `58mm`, แท็กติดของ, และหน้าติดตามลูกค้า `/track/[token]`
- **หน้าปิดกะนับเงินสด (`/pos/shift-close`):** ดึงยอดรับเงินสด (CA) และเงินโอน (TR) จาก `sc_sales` + `sc_payments` ของวันที่เลือก มีตัวช่วยนับธนบัตร/เหรียญ คำนวณยอดขาด-เกินด้วยเลขสตางค์ (`lib/money.ts`) และเก็บประวัติปิดกะย้อนหลัง

## สถานะก่อนหน้า 2026-12-16 — ระบบ POS โฉมใหม่ + คิวงานเรียงตามวันนัดรับ (`0060`) + ถ่าย/อัปหลายรูป Before-After + พิมพ์ 58mm/แท็ก/A4 + ชุดสิทธิ์เมนูด่วน

- **Migration `0060_service_order_due_date.sql`:** เพิ่มคอลัมน์ `due_date date` และ index `service_orders_tenant_status_due_idx` บน `public.service_orders` (ไม่แตะ RPC การเงิน `rrs_create_service_order`; เพิ่ม `updateOrderDueDate` และขยายเพดานรูป Before/After เป็น 8 รูป/ฝั่งใน `app/actions/pos.ts`)
- **หน้า `/pos` (รับงาน POS เต็มรูปแบบ):** แยกหน้าคิดเงินรับงานออกจากคิวงาน — ฝั่งซ้ายปุ่มแตะเลือกบริการขนาดใหญ่พร้อมปุ่ม `+/-`, ฝั่งขวาใบรับงานพร้อมแนะนำลูกค้าเดิม 1 แตะ, ปุ่มลัดวันนัดรับ (`พรุ่งนี้ / 3 / 5 / 7 วัน / ไม่ระบุ`), แถบตะกร้าลอยด้านล่างบนมือถือ, และหน้าต่างหลังรับงานสำหรับพิมพ์ 58mm / แท็ก / A4, ถ่ายรูปก่อนทำ, หรือส่ง QR ติดตาม
- **หน้าใหม่ `/pos/queue` (คิวงานตามวันนัดรับ):** แถบสรุปความเร่งด่วน 4 กลุ่มแบบคลิกกรองได้ พร้อมแถบสีซ้าย 4px และเรียงอัตโนมัติ (**แดง ≤ 1 วัน** เลยกำหนด/วันนี้/พรุ่งนี้ → **เหลือง 2 วัน** → **เขียว ≥ 3 วัน** → ไม่ระบุวัน), แก้วันนัดรับทีหลังได้, และหน้าต่าง **รูปภาพ Before/After (`OrderPhotosModal`)** แยกปุ่ม `ถ่ายรูปจากกล้อง` (`capture="environment"`) กับ `เลือกรูปหลายรูป` (`multiple`) พร้อมย่อรูปอัตโนมัติ (`1,200 px` WebP/JPEG ~120–220 KB)
- **พิมพ์ใบเสร็จครบ 3 รูปแบบ (`PosReceiptPrintModal`):** `สลิปความร้อน 58mm` (มี QR ติดตามงาน + รองรับลิ้นชักเก็บเงินเด้งออกอัตโนมัติผ่านไดรเวอร์เครื่องพิมพ์ 58mm), `แท็กติดของ 58mm` สำหรับหนีบ/สอดงานช่าง, และ `ใบเสร็จเต็มรูปแบบ A4` (คง `.printable-area` / `#print-portal-root` เดิมครบถ้วน)
- **ชุดสิทธิ์เมนูด่วนใน `/admin/users`:** เพิ่มปุ่ม 1 คลิก (`หน้าร้าน POS เท่านั้น` · `ผู้จัดการสาขา (ไม่จด VAT)` · `เปิดครบตามบทบาท`) ควบคู่การเปิด-ปิดทีละเมนู

## สถานะก่อนหน้า 2026-12-16 — รูปก่อน-หลังและลิงก์ติดตามงานลูกค้า (`0059`), เปรียบเทียบรายสาขา, ติดตามคืนทุน CapEx, ลูกค้าประจำ และเชื่อมค่าใช้จ่ายตอนรับของเข้า

- **POS รูปก่อน/หลัง + หน้าติดตามงานสาธารณะ (`/track/[token]`) (`0059_service_order_photos_and_tracking.sql`):**
  - เพิ่มคอลัมน์ `public_token` (UUID สุ่มเดาไม่ได้ + unique index), `before_photos`, `after_photos` (JSONB array + check constraint) บน `public.service_orders`
  - พนักงานแนบรูปก่อนทำ / หลังทำได้โดยตรงในการ์ดใบงานที่ `/pos` (ย่อขนาดฝั่ง client `< 250 KB` WebP/JPEG อัปโหลดเข้า Supabase Storage `shop-assets/{tenantId}/orders/{orderId}/...`) พร้อมปุ่ม **ลิงก์ติดตาม** แสดง QR สแกนหน้าเคาน์เตอร์และคัดลอกข้อความ+ลิงก์ส่ง LINE
  - เปิดเส้นทางสาธารณะ `/track/[token]` (ยกเว้น auth ใน `lib/supabase/middleware.ts`, `robots: noindex`) แสดงเฉพาะข้อมูลที่ปลอดภัยสำหรับลูกค้า: โลโก้/ชื่อ/เบอร์โทรร้าน, สถานะงาน 4 ขั้นตอน, รายการบริการ, ภาพก่อน-หลัง และ PromptPay QR (สร้างจาก `qrcode` + `lib/smartacc/promptpay.ts` เฉพาะบิลที่ยังไม่ชำระและมีเลขพร้อมเพย์) โดยไม่เปิดเผยเบอร์โทรลูกค้า หมายเหตุภายใน หรือข้อมูลต้นทุน
- **เปรียบเทียบรายสาขา (Multi-Branch Executive Comparison) + ติดตามงบลงทุนและคืนทุน (CapEx & Payback) ใน `/dashboard`:**
  - เมื่อเลือก **"ทุกสาขา"** (เฉพาะ role ที่เห็นต้นทุน `canSeeCost`) แสดงตารางเปรียบเทียบรายสาขาแบบ Side-by-Side (รายรับ ค่าใช้จ่าย กำไรสุทธิ อัตรากำไร % จำนวนคู่/ชิ้น สต๊อกใกล้หมด มูลค่าทรัพย์สิน/สต๊อก) คำนวณจาก `planDashboardBooks` เดียวกัน พร้อมปุ่ม **ดูสาขานี้** สลับสาขาในคลิกเดียว
  - แยกสรุป **งบลงทุนเปิดร้าน (CapEx — `item_type = 'inventory'`)** ออกจาก **สต๊อกหมุนเวียน (`consumable`)** ด้วยเลขสตางค์ (`lib/money.ts`) และแสดงแถบความคืบหน้าการคืนทุนเทียบกำไรสุทธิสะสม (ไม่ส่งข้อมูลต้นทุนให้ `staff`)
- **ทะเบียนลูกค้าประจำ (`/pos/customers`):** เพิ่มแท็บ **ลูกค้าประจำ** ใน `PosNav` สรุปยอดใช้บริการสะสม จำนวนครั้ง วันที่มาล่าสุด เบอร์โทรแตะโทรออก (`tel:`) และประวัติใบงานพร้อมลิงก์ติดตาม
- **เชื่อม `/stock-in` → `/expenses` แบบเลือกได้ (Opt-in):** เพิ่มตัวเลือกที่ไม่ติ๊กโดยค่าเริ่มต้น *"ลงบันทึกเป็นค่าใช้จ่ายซื้อวัสดุในเดือนนี้ด้วย"* (เฉพาะผู้ที่มีสิทธิ์เขียน `/expenses`) เรียก `rrs_create_expense` หมวด `supplies_cogs` ด้วย idempotency key `stock-in-exp:{requestId}` ไม่ลงซ้ำเมื่อกดย้ำ
- **ผลตรวจ VPS (อ่านอย่างเดียว):** Node `v26.13.1`, พอร์ตสาธารณะเหลือเฉพาะ `22/80/443` (`3003` อยู่ loopback `127.0.0.1`), และ `PasswordAuthentication no` ถูกตั้งครบทั้ง `sshd_config`, `60-cloudimg-settings.conf` และ `99-ddservice-harden.conf` แล้ว

## สถานะก่อนหน้า 2026-12-16 — ระบบกำหนดสิทธิ์รายเมนูต่อผู้ใช้โดย Super Admin (`0057_user_module_permissions.sql`) + โลโก้ร้าน / อัปโหลดรูปคลังและสภาพมือสอง (`0058`)

- เพิ่ม migration `0057_user_module_permissions.sql` (`public.user_module_permissions` พร้อม RLS fail-closed ปิด INSERT/UPDATE/DELETE จาก `authenticated`/`anon` และ constraint `not can_write or can_view`): Super Admin กำหนดสิทธิ์รายเมนูต่อผู้ใช้ได้ที่ `/admin/users` (ปุ่ม **กำหนดเมนู**) แยกระดับ `ซ่อน / ดูอย่างเดียว / ดู + แก้ไข` ภายใต้เพดานสิทธิ์ของบทบาท บังคับทั้งแถบเมนู (`MainNav`, `MobileNav`, `MobileBottomNav`, `SettingsNav`, `InventoryShell`) และฝั่งเซิร์ฟเวอร์ (`requireModuleView` / `requireModuleWrite` พร้อม fallback redirect ไม่วนซ้ำ)
- ปรับปรุง `BranchPicker` (บรรทัดเดียว ไม่ซ้ำชื่อ ไม่ตัดขอบ), แถบหัวเว็บ (`h-9 rounded-lg` เสมอกัน), แถบสรุปคลังสินค้า, แถบสีแยกหมวดหมู่ (`3px` accent bar + จุดสี), และตัวเลือก **ไม่มีขั้นต่ำต้องซื้อเพิ่ม** (`ไม่ต้องเติม`, ไม่นับสต๊อกใกล้หมด/ไม่ส่งแจ้งเตือน) รวมถึงระบบวันหยุดร้านรายสาขาใน `/roster` และ `/dashboard`

## สถานะก่อนหน้า 2026-12-15 — ทะเบียนต้นทุนและสต๊อก POS (`0056`) + นำเข้าต้นทุนสาขา `SneakerCare สาขาวัดกู่เต้า`

- เพิ่ม migration `0056_purchase_management_and_branch_access.sql`: เปลี่ยน unique SKU ของ `inv_items` เป็นแบบแยกต่อกิจการ `(tenant_id, lower(btrim(sku)))`, ผูก `inv_fn_purchase_actor` กับสิทธิ์รายสาขา `fn_user_can_access_branch` (จาก `0055`), เพิ่ม `item_sku`/`item_category`/`item_type` ใน `inv_fn_purchase_history`, และเพิ่ม RPC `inv_fn_update_purchase_receipt` / `inv_fn_delete_purchase_receipt` ให้เฉพาะ `super_admin` แก้ไขหรือลบบิลซื้อพร้อมปรับยอดสต๊อก ต้นทุนถัวเฉลี่ย และเขียน Audit Log อัตโนมัติ (คงกฎห้าม direct `UPDATE`/`DELETE` บน `inv_purchase_receipts` ไว้เช่นเดิม)
- ยกระดับหน้า `/inventory` และ `/stock-in/prices` เป็นรูปแบบ POS / ระบบคลังสินค้ามาตรฐานรองรับมือถือเต็มรูปแบบ: เพิ่มรหัสสินค้า (SKU), แถบสรุปต้นทุนแยกตามหมวดหมู่แบบคลิกกรองได้, แท็บแยกประเภท (`วัสดุสิ้นเปลือง/น้ำยา` vs `ครุภัณฑ์/ตกแต่ง`), ทะเบียนบิลซื้อทั้งหมดพร้อมค้นหา/กรองสถานะจัดส่ง/ส่งออก Excel, และ Modal ให้ `super_admin` แก้ไขได้ทุกฟิลด์ (ทั้งสินค้า สต๊อก ต้นทุนเฉลี่ย และบิลซื้อรายใบ)
- นำเข้าข้อมูลต้นทุนเปิดร้านจริงของ **`SneakerCare สาขาวัดกู่เต้า`** จาก Excel ครบ 74 รายการ / 56 คำสั่งซื้อ (1,254 หน่วย · ราคาป้าย ฿45,235.00 · ยอดจ่ายสุทธิจริง ฿33,427.00 · ประหยัดส่วนลด ฿11,808.00 ไม่รวมบิลคืนเงิน 1 รายการ) แยกหมวดครุภัณฑ์/ตกแต่ง (`alert_muted = true`, `min_stock = 0`) และวัสดุสิ้นเปลือง/น้ำยาอย่างเป็นระบบ

## สถานะก่อนหน้า 2026-12-15 — ระบบสิทธิ์รายสาขาโดย Super Admin (`0055_user_branch_access.sql`) + สาขา `SneakerCare สาขาวัดกู่เต้า`

- เพิ่ม migration `0055_user_branch_access.sql` (`public.user_branch_access`, `fn_user_can_access_branch`, `fn_user_can_access_tenant`, `fn_can_access_branch`, `fn_can_access_tenant`, อัปเดต `rrs_private.service_actor`, `assert_actor`, `assert_inventory_scope`, `rrs_read_sales`, `rrs_set_order_status`, RLS policies และ `inv_v_item_stock` / `inv_v_low_stock`): ปิด direct INSERT/UPDATE/DELETE จาก `authenticated`/`anon`, แก้ไขได้เฉพาะ `super_admin` ผ่าน `updateUserBranchAccess` ใน `app/actions/users.ts` และหน้า `/admin/users` (ปุ่ม **กำหนดสาขา**)
- ผู้ใช้ที่ไม่มีแถวใน `user_branch_access` ใช้สิทธิ์เดิมตาม `profiles.tenant_id`/`branch_id` ทุกประการ; เมื่อ `super_admin` ติ๊กเลือกสาขาให้ผู้ใช้ใดแล้ว ระบบจะแสดง `BranchPicker` และแยกข้อมูลทุกหน้าตาม `tenant_id`/`branch_id` ของสาขาที่เลือก (และบังคับสิทธิ์ซ้ำที่ Postgres RLS + atomic RPC)
- สร้างกิจการ+สาขาแยกอิสระ **`SneakerCare สาขาวัดกู่เต้า`** (แยกยอดขาย/ค่าใช้จ่าย/กำไร/เงินเดือน/คลังสินค้า 100% จากสาขาเดิม) — ค่าเริ่มต้นเห็นเฉพาะ `super_admin` จนกว่าจะติ๊กอนุญาตให้บัญชีอื่นที่ `/admin/users`

## สถานะก่อนหน้า 2026-12-14 — รีแบรนด์ DD Care Studio + Craft Atelier UX/UI + PWA + Mobile-First + Multi-Category POS

- รีแบรนด์หน้าจอ UI เป็น **DD Care Studio** (ไม่แตะชื่อบริษัท/เลขผู้เสียภาษีใน `tenants` / `sc_settings` บนเอกสารภาษีและสลิปเงินเดือน; `.printable-area` คงฟอนต์ `IBM Plex Sans Thai` และ `#print-portal-root` เดิมครบถ้วน)
- ปรับระบบดีไซน์เป็น **Craft Atelier** (`app/globals.css`, `app/(app)/layout.tsx`, `app/login/page.tsx`, `components/brand-mark.tsx`, `components/main-nav.tsx`, `components/mobile-nav.tsx`, `components/mobile-bottom-nav.tsx`) — โทน Warm Stone + Deep Forest Green (Dark Mode Warm Charcoal), เพิ่มแถบนำทางล่างสำหรับมือถือ (`MobileBottomNav`), แก้ช่องเลือกเดือน (`type="month"`) ที่ไอคอนปฏิทินทับปีบน `/dashboard` และ `/pos/daily-entry`, เพิ่มมุมมองการ์ดมือถือสำหรับ `/dashboard`, `/inventory`, `/expenses`, และประวัติฝั่งขวาของ `/pos/daily-entry`, และเพิ่มมุมมอง "วันนี้ & 7 วันข้างหน้า" บนมือถือสำหรับ `/roster` (คงงานพิมพ์ A4 `.printable-area` เดิมครบถ้วน)
- เพิ่ม **PWA แบบเบาและปลอดภัยต่อการเงิน** (ไม่เพิ่ม dependency): `public/sw.js` (แคชเฉพาะ `/_next/static/*` และไอคอน ไม่แคชหน้า/API การเงิน), `public/offline.html`, `public/manifest.json` พร้อม shortcuts, `components/pwa-provider.tsx` (แจ้งเน็ตหลุด), `components/pwa-install-card.tsx` (ปุ่มติดตั้ง Android + คู่มือ iOS ใน Drawer), `next.config.ts` header `no-cache` สำหรับ `/sw.js`, และ Mobile Ergonomics (`font-size: 16px` กัน iOS auto-zoom, `touch-action: manipulation`, `inputMode` แป้นตัวเลข)
- เพิ่มหมวดงานดูแลครบวงจรใน `lib/service-categories.ts`, `components/service-catalog-manager.tsx`, `app/(app)/pos/pos-client.tsx` และ `app/(app)/pos/daily-entry/daily-entry-client.tsx` รองรับ **รองเท้า · สปากระเป๋า · ซ่อมกระเป๋า · หมวก · แบรนด์เนม/อื่นๆ** พร้อมปุ่มกรองหมวด, แบรนด์/ขนาดเฉพาะหมวด, ปุ่มสร้างชุดบริการแนะนำ 1 คลิก, และ Quick-Tap ในยอดขายรายวัน (ไม่แก้ schema หรือ RPC การเงินเดิม)
- ผ่าน `typecheck`, `lint`, `next build --webpack`, `test:ui-contracts`, `test:modals`, `test:guards`, `test:dashboard`, `test:checkout`, `test:money`, `test:docs`, `test:expenses`, `test:vat`, `test:wht` ครบถ้วน

## สถานะก่อนหน้า 2026-11-05 — deploy0053/0054 แล้ว

- โค้ดแอปรุ่น `b1999f2934f656732797ed845e22bf2b8f83c8e1` deployสำเร็จที่ https://sneakercare.ddserviceth.com; รอบอัปเดตเอกสารนี้ไม่เปลี่ยนโค้ดแอป
- Production: Next.js16.4.5 / Node26.13.0, PM2 online และ /login ตอบ200; หน้า /expenses, /stock-in, /reports ส่งผู้ที่ยังไม่ล็อกอินไป /login
- ฐานข้อมูลติดตั้ง0053/0054แล้ว: migration ledger7รายการและ checksum ตรงไฟล์, owner roles NOLOGIN/NOBYPASSRLS; ปิด client DML ของค่าใช้จ่ายและ WHT แล้ว
- 0053: ปิดช่อง actor throttle เมื่อคำขอพร้อมกัน; 0054: เพิ่ม/ลบค่าใช้จ่าย custom และ rental WHT แบบ atomic, เลข WHTไม่ซ้ำ, stable expense retry, ป้องกันลบค่าใช้จ่ายที่มีหลักฐานภาษี
- ตรวจครบ25/25, production-build browser fixtureผ่าน, hosted smoke rollbackไม่มีข้อมูลทดสอบคงอยู่, backupก่อนdeployผ่าน; CIผ่าน https://github.com/ddservice/sneakercare/actions/runs/41961483267
- งานค้าง: monthly payroll/rental create บางเส้นทางยังเป็น legacy multi-write; VPSยังมีความเสี่ยงจากแอปอื่น/บัญชีruntimeร่วม, SSH password และพอร์ตบริการ ตาม docs/security-vps-2026-11-05.md
- ขอบเขตบัญชี: บริหารร้านและส่งสำนักงานบัญชี ไม่ใช่ full GL หรือการรับรองแบบภาษีครบชุด; ต้องให้ผู้ทำบัญชีตรวจเอกสารก่อนยื่น
- อ่าน HANDOFF.md ส่วนบนก่อนทำต่อ; migrationเก่า append-only ห้ามแก้ไฟล์ที่ applyแล้ว. ปล่อยโค้ดด้วย `npm run deploy`; ใช้ `--with-database` เมื่อมี migrationใหม่ที่ผ่านการตรวจแล้ว

# DD-Management (RRS)

ผลตรวจ VPS วันที่2026-11-05ก่อนแก้ไขอยู่ใน `docs/security-vps-2026-11-05.md`; ช่อง actor throttle และ direct expense writes แก้และdeployด้วย0053/0054แล้ว ส่วนความเสี่ยงระดับVPSยังคงเป็นงานแยก. ยึดสถานะล่าสุดด้านบนและหัว HANDOFF แทนข้อความประวัติรุ่นเก่าด้านล่าง

## รอบล่าสุด 2026-11-04 — security / รับซื้อ / ส่งสำนักงานบัญชี

- Next.js / eslint-config-next `16.4.5`, React `19.3.1`; Node.js LTS `26.13.0` ที่ `.nvmrc` / CI / package engines เครื่องนี้ติดตั้ง portable เฉพาะโปรเจกต์ VPS / PM2 ของแอปใช้26.13.0แล้ว
- `/stock-in` รับซื้อแยกครั้ง: ร้าน วันที่ แพ็ก จำนวนต่อแพ็ก ค่าส่ง ส่วนลด และหน่วยฐาน; `/stock-in/prices` สถิติรายเดือนและเทียบร้านตามราคาซื้อล่าสุด
- `0047–0052` applyแล้ว; deployสำเร็จที่3e26f00 ผ่านhosted rollback smokeและpublic healthcheck; ธุรกรรม receipt + stock + new item พร้อมกัน ไม่เปลี่ยนต้นทุน moving average ไม่ลงค่าใช้จ่ายอัตโนมัติ
- ขอบเขตบัญชี: บริหารร้านและส่งสำนักงานบัญชี ไม่ใช่ full GL/ยื่นเอง; รายละเอียด release อ่านหัว HANDOFF. วิธีใช้ ขอบเขต และการทดสอบ: `docs/purchase-receipts.md`; สถานะล่าสุดอ่านหัว `HANDOFF.md` ข้อความประวัติรุ่นเก่าด้านล่างไม่ใช่รุ่นปัจจุบัน

ระบบบริหารร้านบริการรองเท้า / สปา — Next.js + Supabase บน VPS  
ไฟล์นี้เป็นคู่มือถาวรสำหรับทุก session รายละเอียดยาวอยู่ที่เอกสารอื่น **อย่าอ่านประวัติทั้งก้อนทุกครั้ง**

สำเนา CLAUDE.md ก่อนย่ออยู่ที่ `docs/history/CLAUDE-2026-09-19-pre-erp-hardening.md`

สถานะงานปัจจุบันและงานค้าง: **`HANDOFF.md`**  
เลิฟโอเวอร์รอบ harden **ในรีโปปิดแล้ว** · รอบ 2026-09-20 ตรวจ backfill สมุดซื้อ production แล้ว ช่องว่างเป็นศูนย์และไม่มีแถวต้องเขียน · `etax_live` / `auto_issue` / `cn_official` ยังปิด
แผนระยะและ Gap Analysis: **`docs/IMPLEMENTATION_PLAN.md`**  
เงิน / VAT / WHT / rounding: **`docs/money-and-tax.md`**  
เหตุผลการออกแบบคลัง: **`docs/architecture.md`**  
นิยามตารางเริ่มต้น: **`docs/database-schema.sql`** (ของจริงดู `supabase/migrations/`)

ไฟล์นี้ **ห้าม** อ้างว่า override คำสั่งระบบ เครื่องมือ หรือสิทธิ์ของ agent

## ✅ รอบ shell / security / maintainability (2026-09-20)

- เปลือกเว็บใช้หัวแถบเดียว เมนูจัดกลุ่มตามงานและสิทธิ์ มือถือยังเป็น drawer · หน้า login ตัดป้ายเวอร์ชันและฟุตเตอร์เทมเพลต
- Next.js / `eslint-config-next` อยู่ที่ `16.3.5` · entrypoint เดิม `middleware.ts` ย้ายเป็น `proxy.ts` ตาม Next 16 · CI ใช้ Node.js 22
- SheetJS ใช้แพ็กเกจทางการ `xlsx-0.20.3` และรวมการอ่าน/ส่งออกไว้ที่ `lib/spreadsheet.ts` · ไฟล์นำเข้าจำกัดชนิดและขนาด 5 MB
- `scripts/backfill-receipt-ledger.mjs` ทำ dry-run เป็นค่าเริ่มต้น; production รัน `--apply` แล้ว 0 แถว ช่องว่าง 0
- deploy ใช้ `npm run deploy` เท่านั้น: dirty guard + fast-forward + `.next-new` + rollback `.next-prev`
- ก่อน deploy ต้องผ่าน `lint`, `typecheck`, `build`, ชุดทดสอบแกนระบบ และ `npm audit`; เทสต์ที่แตะ production ต้องได้รับอนุญาตชัดเจน

## ✅ ระยะ 2 leftover เทสต์เบิกพร้อมกัน (2026-09-19)

- **`scripts/test-stock-concurrency.mjs`:** ของเหลือ 1 ชิ้น สองคำสั่ง `-1` พร้อมกัน — สำเร็จได้หนึ่งรายการ อีกคำสั่งโดน `สต๊อกไม่พอ` · ยอดสุดท้ายเป็น 0 · ของเหลือ 2 ชิ้น สองคำสั่งผ่านทั้งคู่
- **`0044` มี `FOR UPDATE`** ล็อกแถวสต๊อกก่อนเช็คยอด
- **PGlite คิวคำสั่งในเอนจินเดียว** — ไม่ใช่สอง session ของ Postgres จริง
- เทสต์: `npm run test:stock-concurrency` (รวมใน `test:migration` หลัง 0044)

## ✅ ระยะ 3 สะพานรับงาน → ยอดขาย (2026-09-19)

- **`lib/checkout.ts`:** จ่ายตอนรับ = ยังไม่ลงบัญชี · เงินสด/โอน/บัตร = แผนขายหนึ่งแถว · คีย์กันซ้ำ = `service_orders.id` · บัตรลงช่องโอน
- **`createServiceOrder`:** หลังสร้างใบรับงาน เรียก `saveDailySale()` ตามแผน · กดซ้ำได้แถวขายเดียวเพราะ unique `client_request_id` (0044)
- **หน้าจอ:** `/pos` และยอดขายรายวันบอกไม่ให้กรอกงานที่ชำระแล้วซ้ำ
- **ยังไม่ตัดสต๊อกอัตโนมัติ** — มีสูตรหน่วยฐานที่ `/settings` (version / วันที่มีผล / อนุมัติ) แต่ `LIVE_AUTO_ISSUE_ALLOWED = false` · เบิกที่ `/stock-out`
- **`0045`:** คอลัมน์ `sc_sales.service_order_id` **apply production แล้ว 2026-09-19** · `/pos` ที่ชำระแล้วเขียนทั้ง `client_request_id` และ `service_order_id` · ยอดขายรายวันไม่ใส่คอลัมน์นี้ · ไม่แตะแถวขายเก่า
- แอประยะ 3–6 **deploy production แล้ว 2026-09-19** (`b265646`) — `/pos` ที่ชำระแล้วเขียน `service_order_id`
- เทสต์: `npm run test:checkout` · `scripts/test-migration-0045.mjs` · `npm run test:idempotency` · `npm run test:guards`
- **ไม่แตะสูตร dashboard / Excel** — ยังรวมแค่ `sc_sales` + `sc_payments`

## ✅ ระยะ 4 ลบ vs ยกเลิกเอกสาร (2026-09-19)

- **`lib/smartacc/lifecycle.ts`:** ร่าง QA/DO/INV/BL ที่ไม่มีคนอ้าง = ลบได้ · ใบกำกับ/ใบเสร็จ/แปลงแล้ว/ชำระแล้ว/ถูกอ้าง = ห้ามลบ ใช้ยกเลิก
- **`voidSmartAccDocument`:** ตั้งสถานะ `VOID` เก็บเลขที่ · เหตุผลต่อท้ายหมายเหตุ · **ไม่แตะ `sc_sales`**
- **หน้าเอกสาร:** ปุ่มลบเฉพาะที่ลบได้ · ปุ่มยกเลิก + แถบ «ยกเลิกแล้ว» ตอนพิมพ์ · รายงานภาษีไม่ดึงใบที่ยกเลิก
- เทสต์: `npm run test:docs` · `npm run test:guards`

## ✅ ระยะ 4 ใบลดหนี้ / เพิ่มหนี้ชั้นเอกสาร (2026-09-19)

- **`lib/smartacc/correction.ts`:** ต้นทางได้แค่ INV / TAX / REC ที่ยังไม่ยกเลิก · ลดหนี้หลายใบรวมไม่เกินต้นทาง + ใบเพิ่มหนี้ · ออก CN/DN แล้วต้นทางไม่ถูกตั้ง `CONVERTED`
- **สร้างเอกสาร:** ตรวจเพดานยอดก่อนออกเลข · ประวัติมีปุ่มใบลดหนี้/เพิ่มหนี้
- **ไม่แตะ `sc_sales` และไม่คืนสต๊อก** — แยกลดราคา/ชดเชยค่าบริการ กับรับคืนของ (`lib/correction-effects.ts`) · ยังไม่มี GL จึงห้ามอ้างว่ากลับบัญชีครบ
- เทสต์: `npm run test:docs` · `npm run test:vat`

## ✅ ระยะ 4 snapshot ผู้ขายบนเอกสาร (2026-09-19)

- **`lib/smartacc/snapshot.ts`:** เก็บชื่อ ที่อยู่ เลขผู้เสียภาษี โทร ผู้ลงนาม สาขา ตอนสร้างเอกสาร (ฝังใน `notes` ไม่ต้องมีคอลัมน์ใหม่)
- **พิมพ์:** หัวบิลใช้ภาพตอนออก ถ้าไม่มี (ใบเก่า) ค่อยใช้ร้านปัจจุบัน · โลโก้/ลายเซ็นยังเป็นไฟล์จากตั้งค่า
- เทสต์: `npm run test:docs` (รวม snapshot)

## ✅ ระยะ 4 ร่างไม่กินเลขทางการ (2026-09-19)

- **`lib/smartacc/issue.ts`:** QA/DO/INV/BL สร้างเป็น `DRAFT-วันที่-สุ่ม` · TAX/REC กินเลขตอนสร้าง · **CN/DN เป็นร่าง** จนกว่าจะเชื่อมผลต่อยอดขาย/ลูกหนี้/ภาษี (`CORRECTION_OFFICIAL_ISSUE_ALLOWED = false`)
- **`issueSmartAccDocument`:** เปลี่ยนเลขร่างเป็นเลข RPC ในก้าวเดียว · กดซ้ำได้เลขเดิม
- **ลบได้เฉพาะเลขร่าง** — ใบที่มีเลขทางการแล้วใช้ยกเลิก
- เทสต์: `npm run test:docs` (รวม issue)

## ✅ ระยะ 5 กระดาษทำงานภาษี (2026-09-19)

- **`lib/tax-recon.ts`:** เทียบยอดขาย `sc_sales` กับเอกสารที่ออกแล้ว (ไม่นับ VOID / เลขร่าง / แปลงแล้ว) หักใบลดหนี้ บวกใบเพิ่มหนี้ · ภาษีขายสุทธิหัก VAT ใบลดหนี้ · **`readyToFile` เป็น false เสมอ**
- **`lib/pp30-paper.ts`:** กระดาษทำงาน ภ.พ.30 ช่อง 1–12 ตามแบบกรมสรรพากร · สมุดขาย = ใบกำกับ + ใบเพิ่มหนี้ − ใบลดหนี้ · ช่อง 2–3 และ 10 เป็น 0 · **ยังไม่ใช่แบบยื่น**
- **`/tax-filing`:** การ์ดกระดาษทำงาน + รายการที่ยังบล็อกการยื่น
- เทสต์: `npm run test:tax-recon`
- **ภาษีซื้อ (2026-09-19):** นับจากใบหัก ณ ที่จ่ายฝั่งร้านที่มี VAT + ใบเสร็จที่กรอกเอง/`staging` ที่อนุมัติและยืนยันเครดิต · **ไม่นับ OCR ที่ยังไม่ตรวจ** · ยังไม่ใช่สมุดซื้อเต็ม · `readyToFile` ยังเป็น false
- **ปิดงวด (2026-09-19):** `sc_settings.closed_periods` · ค่าเริ่มต้นไม่ปิดงวดใด · ปิดแล้วห้ามแก้ `sc_sales` / `sc_payments` / `sc_opex` / สมุดซื้อที่กรอกเอง · ปิด/เปิดที่ `/tax-filing` (admin) · **ปิดแล้วก็ยังไม่พร้อมยื่น**
- **ยังไม่มี:** e-Tax ส่งจริง (มีคิว sandbox) · ภ.พ.30 ยื่นจากแอป (มีกระดาษทำงาน + บันทึกหลักฐานการยื่นภายนอก) · OCR ในแอป (รับวางผลภายนอกเข้า staging) · GL/journal

## ✅ ระยะ 6 สูตรภาพรวมล็อกแหล่งรายได้ (2026-09-19)

- **`lib/dashboard-books.ts`:** เกณฑ์เริ่มต้นเงินเข้าจริง · นับแค่ `sc_sales` + `sc_payments` (+ ค่าเช่าห้อง) · **ห้ามนับ `service_orders`**
- แถวขายที่มี `client_request_id` = ใบรับงานที่ชำระแล้ว (อยู่ใน `sc_sales` แล้ว ไม่นับซ้ำ)
- หน้า `/dashboard` ใช้สูตรนี้ตัวเดียว · โชว์แยกแหล่งใบรับงาน vs ยอดขายรายวัน
- ดึงขาย/รายจ่าย/รับชำระย้อน 14 เดือน (นับเดือนปัจจุบัน) ไม่ดึงทั้งตาราง
- **ไม่สลับค่าเริ่มต้นเกณฑ์** · ไม่แตะยอด Excel ที่ล็อกไว้
- เทสต์: `npm run test:dashboard`

## ✅ leftover 2026-09-20 ลงสมุดซื้อ + harden deploy/typecheck (โค้ดในรีโป)

- **ลงสมุดใบเสร็จ:** แหล่งหลัก = `sc_receipt_posts` ผ่าน `sc_fn_post_receipt` · JSON ใน `sc_settings` เป็นคิว/ภาพฉาย · อ่านแล้ว merge จากตาราง · CAS/ภาษีซื้อพังหลัง RPC แล้วยังถือว่าลงสมุด ห้าม rollback ตาราง · กดซ้ำ = replay
- **typecheck:** `npm run typecheck` ใช้ `tsconfig.typecheck.json` ไม่ดึง `.next` (ไฟล์ generate ของ Next ชนกันเองเมื่อ `LayoutSlotMap["/"] = never`)
- **deploy script:** build ที่ `.next-new` ไม่ย้าย `.next` ระหว่าง compile · dirty/untracked หรือ VPS ahead หยุด · start ไม่ผ่านคืน `.next-prev` + commit เดิม
- **เทสต์สอง connection:** `scripts/test-receipt-pg.mjs` (embedded Postgres ถ้าไม่มี `TEST_DATABASE_URL`) แข่งลงใบเดียวกันได้หนึ่งแถว — คนละเรื่องกับ `test:stock-concurrency` ที่ยังเป็น PGlite เอนจินเดียว
- โค้ดอยู่ที่ `origin/master` และ VPS รันเปลือกใหม่นี้ตั้งแต่ `bd18b27` · **ยังไม่ backfill แถว JSON เก่า**
- เทสต์: `npm run test:receipts` · `npm run test:ui-contracts` · `npm run test:e2e-routes` (local/staging เท่านั้น)

## สถาปัตยกรรมที่ใช้งานจริง (ตรวจจากโค้ด 2026-09-20)

| ชั้น | ของจริง |
|---|---|
| แอป | Next.js App Router + TypeScript + Tailwind + shadcn — พอร์ต 3003 หลัง Nginx |
| ฐานข้อมูล | Supabase PostgreSQL โปรเจกต์เดียว `SneakerCareDB` (`mdlxogfkpwejnqpzhmoy`) |
| Hosting | VPS PM2 process `sneakercare` — **ไม่ใช้ Vercel** |
| คลัง | `inv_*` + view alias (`items`, `branches`, `item_stock`, …) ต้นทุนถัวเฉลี่ยเคลื่อนที่ใน trigger |
| การเงินร้าน | `sc_sales` / `sc_payments` / `sc_opex` — **คนละสายกับคลัง** |
| เอกสารขาย | `extension_layer.ext_*` (SmartAcc) — QA/DO/INV/BL เริ่มที่เลข `DRAFT-` · TAX/REC กินเลขตอนสร้าง · CN/DN เป็นร่างจนกว่าจะเชื่อมยอดขาย/ลูกหนี้/ภาษี · สถานะ `DRAFT` / `CONVERTED` / `PAID` / `VOID` |
| หลายกิจการ | `tenants` + `tenant_id` · สาขา = `inv_branches` |
| สิทธิ์ | `profiles.role` เป็นแหล่งเดียว · RLS + `requireModuleView/Write` · service_role ต้องกรอง `tenantFilter()` เอง |
| แจ้งเตือนสต๊อก | Telegram ผ่าน RPC เขียนอย่างเดียว · cron จริงคือ `inv-low-stock-alert` |

มี **สองเส้นทาง POS:**

1. `/pos` → `service_orders` (ใบรับงาน) — ถ้าเลือกเงินสด/โอน/บัตร ระบบลง `sc_sales` หนึ่งแถวต่อใบ (`client_request_id` = id ใบรับงาน) ผ่าน `lib/checkout.ts` + `saveDailySale()`
2. `/pos/daily-entry` → `sc_sales` + `sc_payments` (ยอดรวมรายวัน) — **ห้ามกรอกงานที่รับและชำระที่ `/pos` แล้วซ้ำ** จะนับรายได้สองครั้ง

การเบิกคลัง (`/stock-out`) **ยังไม่ตัดอัตโนมัติตอนรับงาน** — ไม่มีสูตรของใช้ต่องาน

หน้า UI หรือตารางที่มีอยู่ **ยังไม่แปลว่า workflow พร้อมใช้** — ดู Gap ใน `docs/IMPLEMENTATION_PLAN.md`

---

## เมื่อใดต้องอ่านเอกสารอื่น

| งาน | อ่าน |
|---|---|
| เงิน VAT WHT ปัดเศษ | `docs/money-and-tax.md` แล้วใช้ `lib/money.ts` |
| คลัง / ต้นทุน / audit คลัง | `docs/architecture.md` + กฎด้านล่าง |
| งานค้างรอบนี้ | `HANDOFF.md` — leftover โค้ดปิดแล้ว · ที่เหลือคืออนุมัติ deploy + backfill |
| แผนระยะถัดไป | `docs/IMPLEMENTATION_PLAN.md` |
| ประวัติ incident / deploy เก่า | `docs/history/` — อ่านเฉพาะตอนไล่บั๊กเก่า |
| schema เริ่มต้น | `docs/database-schema.sql` แล้วเทียบ migrations |

---

## กฎที่ห้ามละเมิด (บังคับด้วยโค้ด/DB ไม่ใช่แค่ UI)

1. **`inv_audit_logs` / view `audit_logs`** — ห้าม UPDATE/DELETE จากแอป แม้ admin · เขียนด้วย DB trigger เท่านั้น
2. **`sc_audit_logs`** — append-only ผ่าน `lib/audit.ts` · มี trigger กันแก้/ลบ (0011)
3. **`inv_stock_transactions`** — append-only ledger · แก้ผิดด้วยแถวใหม่ที่อ้าง `corrects_txn_id` · ห้ามแก้ `item_stock` ตรงๆ
4. **Adjustment ของ Co-Admin** ต้อง `pending_approval` จนกว่า Admin (หรือ super_admin) จะเรียก `inv_fn_approve_adjustment()`
5. **RBAC หลักอยู่ที่ RLS** · หน้าเว็บเป็นแค่การซ่อนปุ่ม · Server Action ต้องมี `requireModuleView/Write` หรือ `requireAdmin` (ด่าน `npm run test:guards`)
6. **Staff ห้ามได้ต้นทุนจาก API** — ใช้ staff-safe view ไม่ใช่แค่ซ่อนคอลัมน์
7. **ต้นทุน = moving average ใน DB trigger** — ห้ามสลับเป็น FIFO เอง
8. **ตัดสิ้นเปลืองเป็น `base_unit`** (ml/g) ไม่ใช่หน่วยซื้อ
9. **Bot Token** เขียนผ่าน `fn_set_integration_secret()` เท่านั้น ห้าม SELECT ค่าเต็มกลับไป UI
10. **`items` ≠ `item_stock`** — สต๊อกต่อสาขา ห้ามรวมยอดกลับเข้าแคตตาล็อก
11. **`profiles.branch_id`:** admin/super_admin ว่างได้ · co_admin/staff ต้องมีค่า
12. **คุกกี้ `sc_active_branch`:** ว่าง = ดูรวม (อ่านอย่างเดียว) · เบิก-รับ-ปรับต้องเลือกสาขา
13. **เชิญผู้ใช้ที่ `/admin/users` เท่านั้น** · `createAdminClient` ห้าม import จาก Client Component
14. **WHT ไม่ใช่รายจ่าย** — ห้ามลง `sc_opex` ซ้ำกับยอดเต็ม · สูตรที่ `lib/wht.ts` `settleWht()`
15. **เงินใหม่ต้องผ่าน `lib/money.ts`** (สตางค์ + สตริงทศนิยม) — ห้าม `parseFloat` คำนวณยอดในโมดูลใหม่
16. **ห้ามเพิ่ม `as any`** — type ไม่ตรงแปลว่าโค้ดผิด
17. **ทุก VIEW ใน public ที่ไม่มีตรรกะสิทธิ์ในตัว** ต้อง `security_invoker = on` หลัง `CREATE OR REPLACE`
    - **ข้อยกเว้นเจตนา (`0021`):** `inv_v_item_stock` / `inv_v_low_stock` เป็น staff-safe (ไม่มีคอลัมน์ต้นทุน + WHERE กรองสาขา/role) จึงเป็น SECURITY DEFINER — Advisor ขึ้น CRITICAL ตามจริง **ห้ามสลับเป็น invoker** เพราะ RLS ของ `inv_item_stock` กัน staff แล้วหน้าคลังจะเป็น 0
    - Multiple Permissive Policies บน `inv_stock_transactions` (insert แยก admin/co-admin/staff) และ select+ALL บนสาขา/สินค้า/ผู้ขายเป็นแบบแยกสิทธิ์ ไม่ใช่ประตูหลัง
    - `public.vector` และ Leaked Password Protection เป็นค่าแพลตฟอร์ม Auth/extension ไม่แก้ด้วย migration แอป
18. **ห้ามแก้ไฟล์ migration ที่ apply แล้ว** — เพิ่มไฟล์ลำดับถัดไปเท่านั้น
19. **`legacy/sneakercare_dashboard.html`** ยังเป็นหน้าการเงินที่เคยใช้จริง — ห้ามลบแถบเตือน "ประมาณการ"
20. **ฟอนต์:** จอ = Prompt · กระดาษ/`.printable-area` = IBM Plex Sans Thai — ห้ามลบ `ibmPlexSansThai` จาก `app/layout.tsx`
21. **`dev`/`build` คง `--webpack`** (network drive / UNC)
22. **ห้ามใส่ secrets หรือข้อมูลส่วนบุคคลลงเอกสาร / git**
23. **e-Tax:** ห้ามป้าย «ส่งสำเร็จ» จาก XML/PDF หรือ HTTP 200 — ต้องมีหลักฐานรับจากช่องทางที่เลือก · ช่องทาง live ปิดฝั่งเซิร์ฟเวอร์
24. **ภ.พ.30:** «เตรียมข้อมูลแล้ว» ≠ «ยื่นแล้ว» · แอปไม่ยื่นที่เว็บสรรพากร · ยื่นแล้วต้องมีผู้ยื่น วันยื่น และหลักฐาน
25. **สมุดซื้อ:** ใบเสร็จเข้า staging ก่อน · ห้ามเดายอด/ประเภท · ยอดซื้อ ≠ สิทธิใช้ภาษีซื้อ · ลงสมุดหลังอนุมัติและมีคีย์กันซ้ำ
26. **ตัดสต๊อกอัตโนมัติปิด** จนกว่าจะมีสูตรหน่วยฐานที่อนุมัติ จุดตัด และธุรกรรมกันซ้ำ — ห้ามเดาปริมาณจากชื่อบริการ · `LIVE_AUTO_ISSUE_ALLOWED=false` ฝั่งเซิร์ฟเวอร์
27. **ใบลดหนี้:** ลดมูลค่า/VAT แยกจากรับคืนของ · ไม่มี GL แล้วห้ามอ้างว่ากลับบัญชีครบ · ห้ามแก้ ledger เดิมและห้ามกลับซ้ำ · ออกเลขทางการไม่ได้จนกว่าจะเชื่อมยอดขาย/ลูกหนี้/ภาษี
28. **สมุดซื้อหลาย connection** unique ที่ตาราง `sc_receipt_posts` (`0046` apply แล้ว 2026-09-20) · แหล่งหลัก = `sc_fn_post_receipt` · JSON ใน `sc_settings` เป็นคิว/ภาพฉาย (CAS) · `sc_fn_guard_live_feature` บล็อก `etax_live` / `auto_issue` / `cn_official` ที่ DB · แอปเส้นนี้ขึ้น VPS แล้วตั้งแต่ `bd18b27` · **ยังไม่ backfill** แถว JSON เก่า

---

## มติ 2026-09-19 (จากหลักฐานใน repo — ยังไม่ย้ายข้อมูล)

| หัวข้อ | มติ | หลักฐาน | ยังห้ามทำ |
|---|---|---|---|
| สาขา vs นิติบุคคล | **tenant = กิจการในระบบ** (เช่น SneakerCare กับ LUXSU) · **สาขา ≠ นิติบุคคลโดยอัตโนมัติ** · ช่องจด VAT ต่อสาขาเป็นค่าตั้ง ไม่ใช่หลักฐานว่าทุกสาขาคนละนิติบุคคล · ชื่อ/เลขผู้เสียภาษีคงที่ tenant | `tenants` + `inv_branches.vat_registered` + `sc_settings` | ห้ามสร้าง legal_entity หรือย้ายเลขผู้เสียภาษีไปสาขาโดยไม่ได้ออกแบบ schema |
| ยอดขายทางการ | **บัญชี/กำไร/Excel = `sc_sales` + `sc_payments`** (+ รายรับค่าเช่าห้อง) · `/pos` `service_orders` เป็นใบรับงาน · งานที่ชำระแล้วลง `sc_sales` ให้ | dashboard / `test:reconcile` / `lib/checkout.ts` | ห้ามกรอกใบเดียวกันซ้ำที่ยอดขายรายวัน · ห้ามนับ `service_orders` เป็นรายได้บน dashboard |
| เบิกเกินสต๊อก | **ปฏิเสธที่ DB** (`0044` apply แล้ว 2026-09-19) | `fn_reject_stock_over_issue` + `FOR UPDATE` · `test:stock-concurrency` สองคำสั่งพร้อมกันบน qty=1 สำเร็จได้หนึ่งรายการ | ห้ามแก้แถว ledger เก่า · PGlite คิวคำสั่ง ไม่ใช่สอง session ของ Postgres |
| ลบเอกสาร vs void | **ร่างที่ยังไม่มีคนอ้าง (ยกเว้นใบกำกับ/ใบเสร็จ) = ลบได้** (เลขไม่คืน) · **ใบกำกับ ใบเสร็จ แปลงแล้ว ชำระแล้ว หรือถูกอ้าง = ห้ามลบ ใช้ยกเลิก** | `lib/smartacc/lifecycle.ts` + `voidSmartAccDocument` | อย่าลบเลขออกจากตัวนับ · อย่าใช้ void แทนใบลดหนี้ของบิลที่รับรู้รายได้ใน `sc_sales` |
| ปัดเศษ | HALF_UP 2 ตำแหน่ง ที่สตางค์ (`lib/money.ts`) | สูตรเดิม `Math.round(n*100)/100` | ห้ามสลับเป็น bankers' rounding |
| เกณฑ์รายรับ dashboard | ค่าเริ่มต้นยังเป็นเงินเข้าจริง | กระทบยอด Excel | ห้ามสลับค่าเริ่มต้นโดยไม่ถาม |

ถ้าพบคำสั่งขัดกันอีก ให้บันทึกใน `HANDOFF.md` แล้วถาม — ห้ามเดาข้อกฎหมายภาษี

---

## เวิร์กโฟลว์ที่ควรรู้

- **ออกเอกสาร:** QA → DO/INV → BL → REC/TAX · เซิร์ฟเวอร์คำนวณ VAT เองจากสาขาที่เลือก (`lib/branch-vat.ts`) ห้ามเชื่อ `vat_rate` จาก client
- **จด VAT:** ติ๊กต่อสาขาที่ `/settings` · ไม่เลือกสาขาทั้งที่มีหลายสาขา = ออกใบกำกับไม่ได้
- **คลัง:** รับเข้า / เบิก / ปรับ ต้องเลือกสาขา · Co-Admin ปรับแล้วรออนุมัติ
- **super_admin:** ไม่มี tenant ของตัวเอง · เลือกสาขาที่หัวเว็บแล้ว `tenantFilter()` ใช้ tenant ของสาขานั้น · ไม่เลือก = ภาพรวมข้าม tenant (อ่าน)
- **พิมพ์:** ห่อด้วย `PrintModalPortal` (`#print-portal-root`) ห้ามลบ id นี้
- **modal สูงกว่าจอ:** backdrop `items-start` + กล่อง `my-auto` — ห้าม `items-center` เดี่ยวๆ

---

## คำสั่งทดสอบ (อ่าน `package.json` ก่อนรัน — ห้ามแต่งผลเพื่อให้ผ่าน)

| คำสั่ง | ใช้เมื่อ |
|---|---|
| `npm run test:money` | สูตรเงินกลาง |
| `npm run test:checkout` | แผนลงบัญชีจากใบรับงาน (ห้ามนับซ้ำ) |
| `npm run test:docs` | ลบ/ยกเลิกเอกสาร · เพดานใบลดหนี้ · แยกเงินกับรับคืนของ |
| `npm run test:vat` / `test:wht` | VAT เอกสาร / WHT |
| `npm run test:tax-recon` | กระดาษทำงานภาษี + ภ.พ.30 เตรียม/ยื่น (ยังไม่พร้อมยื่น) |
| `npm run test:etax` | คิว e-Tax sandbox — XML/HTTP ไม่ใช่ส่งสำเร็จ |
| `npm run test:receipts` | คิวใบเสร็จ · แยกเครดิต VAT · ห้ามเดาแล้วลงสมุด · สอง connection Postgres จริง (`test-receipt-pg` / embedded-postgres ถ้าไม่มี `TEST_DATABASE_URL`) |
| `npm run test:usage` | สูตรของใช้ต่องาน · ตัดอัตโนมัติยังปิด |
| `npm run test:ui-contracts` | สิทธิ์โมดูล + ปิดเส้นทาง live ฝั่งเซิร์ฟเวอร์ — **ไม่ใช่คลิกเบราว์เซอร์** |
| `npm run test:e2e-routes` | GET หน้าหลักโดยไม่มีคุกกี้ต้องเด้ง login — รันเมื่อตั้ง `E2E_BASE_URL` เป็น local/staging เท่านั้น |
| `npm run test:period-close` | ปิดงวด — งวดเปิดแก้ได้ งวดปิดห้ามแก้ |
| `npm run test:dashboard` | สูตรภาพรวม — เงินเข้าจริง · ไม่นับใบรับงานซ้ำ |
| `npm run test:guards` | Server Action มีการ์ดสิทธิ์ |
| `npm run test:stock-concurrency` | สองคำสั่งเบิก qty=1 พร้อมกัน — สำเร็จได้หนึ่งรายการ ยอดไม่ติดลบ (PGlite คิวคำสั่ง) |
| `npm run test:migration` | SQL รันซ้ำได้บน PGlite (รวม concurrency หลัง 0044) |
| `npm run test:expenses` / `test:reports` / `test:tax` / `test:roster` | สูตรหน้างานนั้น |
| `npm run test:legacy` | แถบประมาณการในระบบเดิม |
| `npm run check:money` | ค่าเงินนอกช่วงในตารางเงิน (แตะ production — อย่ารันถ้าไม่ได้รับอนุญาต) |
| `npm run test:staff` / `test:multi-tenant` | แตะ production จริง — **อย่ารันในรอบ harden โดยไม่ได้รับอนุญาต** |
| `npm run typecheck` / `lint` / `build` | ตรวจโค้ด (`typecheck` ใช้ `tsconfig.typecheck.json` ไม่ดึง `.next`) |

เพิ่มเทสต์คู่กับโค้ดที่แก้ **อย่า** เปลี่ยน assertion เพื่อให้ผ่าน

---

## สิ่งที่ยังไม่มีในโค้ด (อย่าเขียนในเอกสารว่ามีแล้ว)

`0044` อยู่บน production แล้ว (2026-09-19): ปฏิเสธเบิกเกินที่ DB · unique `client_request_id` ของขาย/รับชำระ · `test:stock-concurrency` ผ่านบน PGlite (ยังไม่ใช่สอง session ของ Postgres จริง)  

**ระยะ 3 (2026-09-19 แอปบน production · `0045` apply แล้ว):** `/pos` ที่ชำระแล้วลง `sc_sales` หนึ่งแถวต่อใบ · คีย์กันซ้ำ = `service_orders.id` · `service_order_id` สำหรับรายงาน (ยอดขายรายวันไม่ใส่) · คลังยังเบิกมือที่ `/stock-out`

**`0046` apply production แล้ว 2026-09-20** ผ่าน SSH+psql — มี `sc_receipt_posts` (unique ใบ/คีย์กันซ้ำ) · `sc_fn_post_receipt` · `sc_fn_guard_live_feature` · RLS เปิด · แอปบน VPS ตั้งแต่ `bd18b27` ลงสมุดผ่าน RPC เป็นแหล่งหลัก JSON ใน `sc_settings` เป็นคิว/ภาพฉาย — **ยังไม่ backfill แถว JSON เก่า**

ยังไม่มีทั้งระบบ: ลิ้นชักเงินสด · ตัดสต๊อกอัตโนมัติตอนรับงาน (มีหน้าสูตรแล้วเส้นตัดจริงยังปิด) · ใบลดหนี้ที่กลับรายการ `sc_sales` หรือคืนสต๊อก · VAT effective date · GL/journal · e-Tax ส่งจริง (มีคิว sandbox) · ภ.พ.30 ยื่นจากแอป (บันทึกการยื่นภายนอกได้) · OCR ในแอป / สมุดซื้ออัตโนมัติจากทุกใบโดยไม่ตรวจ

รายละเอียดและเกณฑ์รับงานอยู่ใน `docs/IMPLEMENTATION_PLAN.md`

---

## การทำงานของ agent ในรอบ harden นี้

รอบ 2026-09-20 leftover **โค้ดในรีโปปิดแล้ว** และ **deploy แอปแล้ว** ตั้งแต่ `bd18b27` · `0046` apply แล้ว · **ยังไม่ backfill** JSON เก่า  
ยังไม่อนุญาตถ้าไม่ได้สั่งรอบนั้น: เขียน/ลบข้อมูลร้านจริง · สร้างบิลหรือเก็บเงินจริง · ส่งเอกสารให้ลูกค้า · rotate credentials · เปลี่ยนนโยบายภาษี/ต้นทุนหรือย้ายข้อมูลย้อนหลัง · เปิด e-Tax live / ตัดสต๊อกอัตโนมัติ / ออกเลข CN ทางการ
