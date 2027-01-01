// ⚠️ ไฟล์นี้ generate จากฐานข้อมูล production โดยตรง — อย่าแก้ส่วน `Database` ด้วยมือ
//
// สร้างด้วย (รันบน VPS ที่มี SUPABASE_DB_URL อยู่แล้ว):
//   npx supabase@latest gen types typescript --db-url "$SUPABASE_DB_URL" \
//     --schema public --schema extension_layer
//
// ⚠️ ก่อนหน้านี้ (จนถึง 2026-09-06) ไฟล์นี้เขียนมือและมีแค่ตารางฝั่งคลังสินค้า ทำให้โค้ดทั้งโปรเจกต์
// ต้องใช้รูปแบบ `(supabase.from("sc_x" as any) as any)` เพื่อเข้าถึงตาราง sc_* ซึ่งปิดตาการตรวจของ
// TypeScript ทั้งหมด — เป็นต้นเหตุจริงของบั๊ก 2 ตัวที่กว่าจะรู้ก็สายไปแล้ว:
//   • lib/audit.ts เขียน log ลงคอลัมน์ที่ไม่มีอยู่จริง ระบบ audit จึงไม่ทำงานเลยหลายเดือน
//   • ปุ่มบันทึก Telegram Bot Token เรียก RPC ผิดชื่อ (`fn_set_integration_secret` แทน
//     `inv_fn_set_integration_secret`) พังเงียบจนต้องใช้ตอนฉุกเฉินถึงเพิ่งรู้
// ตอนนี้ types ครบทั้ง sc_*, inv_*, view และ RPC ทุกตัวแล้ว — ให้ค่อยๆ ถอด `as any` ออกจากโค้ด
// และ **ห้ามเพิ่ม `as any` ใหม่** ถ้า type ไม่ตรงแปลว่าโค้ดผิด ไม่ใช่ type ผิด
//
// หมายเหตุ: @supabase/postgrest-js กำหนดให้ทุก Table/View ต้องมี `Relationships: []` เสมอ
// ไม่งั้น type ทั้งชุดจะ resolve เป็น `never` (ตัว generator ใส่ให้อยู่แล้ว)

// ── ชนิดข้อมูลที่เขียนมือ (ไม่ได้มาจาก generator) ────────────────────────
// เป็น union ที่ใช้ทั่วแอปเพื่อความอ่านง่าย ต้องคงไว้ ตัว generator ไม่สร้างให้เพราะฐานข้อมูล
// เก็บคอลัมน์พวกนี้เป็น text ธรรมดา ไม่ใช่ enum จริง
// "super_admin" เพิ่มเข้า enum จริงบน DB ผ่าน migration 0029 (ยังไม่ apply ขึ้น production
// ณ ตอนที่เขียนบรรทัดนี้ — เมื่อ apply แล้วรัน `npm run gen:types` จะได้ค่านี้มาจาก generator เอง
// แต่ใส่ไว้ล่วงหน้าที่นี่ก่อนเพราะ UserRole เป็น type ที่เขียนมือของไฟล์นี้อยู่แล้ว ไม่ใช่ generated)
export type UserRole = "admin" | "co_admin" | "staff" | "super_admin";
export type ItemType = "inventory" | "consumable";
export type StockTxnType =
  | "stock_in"
  | "stock_out"
  | "adjustment_increase"
  | "adjustment_decrease"
  | "waste";
export type StockTxnStatus = "approved" | "pending_approval" | "rejected";
export type AuditAction = "INSERT" | "UPDATE" | "DELETE";

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "extension_layer": {
          Tables: {
            "ext_ai_embeddings": {
                  Row: {
                    "content_chunk": string,"embedding": string | null,"entity_id": string | null,"id": string,"source_entity": string | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "content_chunk": string,"embedding"?: string | null,"entity_id"?: string | null,"id"?: string,"source_entity"?: string | null,"updated_at"?: string | null
                  }
                  Update: {
                    "content_chunk"?: string,"embedding"?: string | null,"entity_id"?: string | null,"id"?: string,"source_entity"?: string | null,"updated_at"?: string | null
                  }
                  Relationships: [

                  ]
                },"ext_billing_references": {
                  Row: {
                    "balance_due": number,"billing_note_id": string | null,"created_at": string | null,"id": string,"paid_amount": number | null,"ref_date": string,"ref_doc_id": string | null,"ref_doc_number": string,"ref_doc_type": string,"tenant_id": string,"total_amount": number
                  }
                  ComputedFields: never
                  Insert: {
                    "balance_due": number,"billing_note_id"?: string | null,"created_at"?: string | null,"id"?: string,"paid_amount"?: number | null,"ref_date": string,"ref_doc_id"?: string | null,"ref_doc_number": string,"ref_doc_type": string,"tenant_id"?: string,"total_amount": number
                  }
                  Update: {
                    "balance_due"?: number,"billing_note_id"?: string | null,"created_at"?: string | null,"id"?: string,"paid_amount"?: number | null,"ref_date"?: string,"ref_doc_id"?: string | null,"ref_doc_number"?: string,"ref_doc_type"?: string,"tenant_id"?: string,"total_amount"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_billing_references_billing_note_id_fkey"
      columns: ["billing_note_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ext_billing_references_ref_doc_id_fkey"
      columns: ["ref_doc_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_branch_stocks": {
                  Row: {
                    "branch_id": string,"item_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"item_id": string,"quantity"?: number
                  }
                  Update: {
                    "branch_id"?: string,"item_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_branch_stocks_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "ext_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ext_branch_stocks_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "ext_inventory_items"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_branches": {
                  Row: {
                    "address": string | null,"branch_code": string,"id": string,"is_active": boolean | null,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"branch_code": string,"id"?: string,"is_active"?: boolean | null,"name": string
                  }
                  Update: {
                    "address"?: string | null,"branch_code"?: string,"id"?: string,"is_active"?: boolean | null,"name"?: string
                  }
                  Relationships: [

                  ]
                },"ext_chart_of_accounts": {
                  Row: {
                    "account_category": string,"account_code": string,"account_name_th": string,"default_wht_rate": number | null,"id": string,"is_active": boolean | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_category": string,"account_code": string,"account_name_th": string,"default_wht_rate"?: number | null,"id"?: string,"is_active"?: boolean | null
                  }
                  Update: {
                    "account_category"?: string,"account_code"?: string,"account_name_th"?: string,"default_wht_rate"?: number | null,"id"?: string,"is_active"?: boolean | null
                  }
                  Relationships: [

                  ]
                },"ext_contacts": {
                  Row: {
                    "address": string | null,"branch_code": string | null,"company_name": string,"created_at": string | null,"email": string | null,"id": string,"legacy_contact_id": string | null,"phone": string | null,"tax_id": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"branch_code"?: string | null,"company_name": string,"created_at"?: string | null,"email"?: string | null,"id"?: string,"legacy_contact_id"?: string | null,"phone"?: string | null,"tax_id"?: string | null,"tenant_id"?: string
                  }
                  Update: {
                    "address"?: string | null,"branch_code"?: string | null,"company_name"?: string,"created_at"?: string | null,"email"?: string | null,"id"?: string,"legacy_contact_id"?: string | null,"phone"?: string | null,"tax_id"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [

                  ]
                },"ext_document_items": {
                  Row: {
                    "discount": number | null,"document_id": string | null,"id": string,"item_id": string | null,"item_name": string,"quantity": number,"sort_order": number | null,"tenant_id": string,"total_line_amount": number,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "discount"?: number | null,"document_id"?: string | null,"id"?: string,"item_id"?: string | null,"item_name": string,"quantity"?: number,"sort_order"?: number | null,"tenant_id"?: string,"total_line_amount": number,"unit_price"?: number
                  }
                  Update: {
                    "discount"?: number | null,"document_id"?: string | null,"id"?: string,"item_id"?: string | null,"item_name"?: string,"quantity"?: number,"sort_order"?: number | null,"tenant_id"?: string,"total_line_amount"?: number,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_document_items_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ext_document_items_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "ext_inventory_items"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_documents": {
                  Row: {
                    "branch_id": string | null,"contact_id": string | null,"created_at": string | null,"credit_term_days": number | null,"discount_amount": number | null,"doc_number": string,"doc_type": string,"due_date": string | null,"grand_total": number,"id": string,"issue_date": string,"notes": string | null,"payment_details": string | null,"promptpay_payload": string | null,"ref_parent_doc_id": string | null,"ref_parent_doc_number": string | null,"share_token": string | null,"status": string,"subtotal_amount": number,"tenant_id": string,"vat_amount": number | null,"vat_rate": number | null,"wht_amount": number | null,"wht_rate": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"contact_id"?: string | null,"created_at"?: string | null,"credit_term_days"?: number | null,"discount_amount"?: number | null,"doc_number": string,"doc_type": string,"due_date"?: string | null,"grand_total"?: number,"id"?: string,"issue_date"?: string,"notes"?: string | null,"payment_details"?: string | null,"promptpay_payload"?: string | null,"ref_parent_doc_id"?: string | null,"ref_parent_doc_number"?: string | null,"share_token"?: string | null,"status"?: string,"subtotal_amount"?: number,"tenant_id"?: string,"vat_amount"?: number | null,"vat_rate"?: number | null,"wht_amount"?: number | null,"wht_rate"?: number | null
                  }
                  Update: {
                    "branch_id"?: string | null,"contact_id"?: string | null,"created_at"?: string | null,"credit_term_days"?: number | null,"discount_amount"?: number | null,"doc_number"?: string,"doc_type"?: string,"due_date"?: string | null,"grand_total"?: number,"id"?: string,"issue_date"?: string,"notes"?: string | null,"payment_details"?: string | null,"promptpay_payload"?: string | null,"ref_parent_doc_id"?: string | null,"ref_parent_doc_number"?: string | null,"share_token"?: string | null,"status"?: string,"subtotal_amount"?: number,"tenant_id"?: string,"vat_amount"?: number | null,"vat_rate"?: number | null,"wht_amount"?: number | null,"wht_rate"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_documents_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "ext_contacts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "ext_documents_ref_parent_doc_id_fkey"
      columns: ["ref_parent_doc_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_etax_logs": {
                  Row: {
                    "created_at": string | null,"doc_type_code": string,"document_id": string | null,"id": string,"pdf_a3_url": string | null,"rd_error_message": string | null,"rd_status": string | null,"rd_transaction_id": string | null,"recipient_email": string | null,"signed_at": string | null,"signed_xml_hash": string | null,"submission_mode": string,"xml_payload": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string | null,"doc_type_code": string,"document_id"?: string | null,"id"?: string,"pdf_a3_url"?: string | null,"rd_error_message"?: string | null,"rd_status"?: string | null,"rd_transaction_id"?: string | null,"recipient_email"?: string | null,"signed_at"?: string | null,"signed_xml_hash"?: string | null,"submission_mode": string,"xml_payload": string
                  }
                  Update: {
                    "created_at"?: string | null,"doc_type_code"?: string,"document_id"?: string | null,"id"?: string,"pdf_a3_url"?: string | null,"rd_error_message"?: string | null,"rd_status"?: string | null,"rd_transaction_id"?: string | null,"recipient_email"?: string | null,"signed_at"?: string | null,"signed_xml_hash"?: string | null,"submission_mode"?: string,"xml_payload"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_etax_logs_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_inventory_items": {
                  Row: {
                    "cost_price": number | null,"created_at": string | null,"id": string,"min_stock_alert": number | null,"name": string,"selling_price": number | null,"sku": string,"unit": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_price"?: number | null,"created_at"?: string | null,"id"?: string,"min_stock_alert"?: number | null,"name": string,"selling_price"?: number | null,"sku": string,"unit"?: string | null
                  }
                  Update: {
                    "cost_price"?: number | null,"created_at"?: string | null,"id"?: string,"min_stock_alert"?: number | null,"name"?: string,"selling_price"?: number | null,"sku"?: string,"unit"?: string | null
                  }
                  Relationships: [

                  ]
                },"ext_line_accounts": {
                  Row: {
                    "account_type": string,"contact_id": string | null,"created_at": string | null,"display_name": string | null,"id": string,"is_verified": boolean | null,"line_user_id": string,"picture_url": string | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account_type": string,"contact_id"?: string | null,"created_at"?: string | null,"display_name"?: string | null,"id"?: string,"is_verified"?: boolean | null,"line_user_id": string,"picture_url"?: string | null,"updated_at"?: string | null
                  }
                  Update: {
                    "account_type"?: string,"contact_id"?: string | null,"created_at"?: string | null,"display_name"?: string | null,"id"?: string,"is_verified"?: boolean | null,"line_user_id"?: string,"picture_url"?: string | null,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_line_accounts_contact_id_fkey"
      columns: ["contact_id"]
isOneToOne: false
      referencedRelation: "ext_contacts"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_line_notifications_log": {
                  Row: {
                    "id": string,"line_message_id": string | null,"line_user_id": string,"notification_type": string,"payload": Json | null,"reference_document_id": string | null,"sent_at": string | null,"status": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"line_message_id"?: string | null,"line_user_id": string,"notification_type": string,"payload"?: Json | null,"reference_document_id"?: string | null,"sent_at"?: string | null,"status"?: string | null
                  }
                  Update: {
                    "id"?: string,"line_message_id"?: string | null,"line_user_id"?: string,"notification_type"?: string,"payload"?: Json | null,"reference_document_id"?: string | null,"sent_at"?: string | null,"status"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_line_notifications_log_reference_document_id_fkey"
      columns: ["reference_document_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_numbering_sequences": {
                  Row: {
                    "current_sequence": number,"doc_type": string,"id": string,"prefix": string,"tenant_id": string,"year_month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "current_sequence"?: number,"doc_type": string,"id"?: string,"prefix": string,"tenant_id"?: string,"year_month": string
                  }
                  Update: {
                    "current_sequence"?: number,"doc_type"?: string,"id"?: string,"prefix"?: string,"tenant_id"?: string,"year_month"?: string
                  }
                  Relationships: [

                  ]
                },"ext_slip_verifications": {
                  Row: {
                    "amount": number,"bank_trans_ref": string,"document_id": string | null,"id": string,"raw_payload": Json | null,"receiving_bank": string | null,"sending_bank": string | null,"slip_image_url": string | null,"trans_date": string,"verification_status": string | null,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"bank_trans_ref": string,"document_id"?: string | null,"id"?: string,"raw_payload"?: Json | null,"receiving_bank"?: string | null,"sending_bank"?: string | null,"slip_image_url"?: string | null,"trans_date": string,"verification_status"?: string | null,"verified_at"?: string | null
                  }
                  Update: {
                    "amount"?: number,"bank_trans_ref"?: string,"document_id"?: string | null,"id"?: string,"raw_payload"?: Json | null,"receiving_bank"?: string | null,"sending_bank"?: string | null,"slip_image_url"?: string | null,"trans_date"?: string,"verification_status"?: string | null,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_slip_verifications_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    }
                  ]
                },"ext_staged_expenses": {
                  Row: {
                    "approval_status": string | null,"created_at": string | null,"extracted_date": string | null,"extracted_tax_id": string | null,"extracted_vendor_name": string | null,"id": string,"raw_ocr_payload": Json | null,"receipt_image_url": string,"subtotal": number | null,"suggested_account_code": string | null,"tenant_id": string,"total_amount": number,"vat_amount": number | null,"wht_amount": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "approval_status"?: string | null,"created_at"?: string | null,"extracted_date"?: string | null,"extracted_tax_id"?: string | null,"extracted_vendor_name"?: string | null,"id"?: string,"raw_ocr_payload"?: Json | null,"receipt_image_url": string,"subtotal"?: number | null,"suggested_account_code"?: string | null,"tenant_id"?: string,"total_amount": number,"vat_amount"?: number | null,"wht_amount"?: number | null
                  }
                  Update: {
                    "approval_status"?: string | null,"created_at"?: string | null,"extracted_date"?: string | null,"extracted_tax_id"?: string | null,"extracted_vendor_name"?: string | null,"id"?: string,"raw_ocr_payload"?: Json | null,"receipt_image_url"?: string,"subtotal"?: number | null,"suggested_account_code"?: string | null,"tenant_id"?: string,"total_amount"?: number,"vat_amount"?: number | null,"wht_amount"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_staged_expenses_suggested_account_code_fkey"
      columns: ["suggested_account_code"]
isOneToOne: false
      referencedRelation: "ext_chart_of_accounts"
      referencedColumns: ["account_code"]
    }
                  ]
                },"ext_vat_transactions": {
                  Row: {
                    "base_amount": number,"created_at": string | null,"id": string,"invoice_date": string,"invoice_number": string,"is_claimable": boolean | null,"partner_branch_code": string | null,"partner_name": string,"partner_tax_id": string,"tax_period_month": number,"tax_period_year": number,"vat_amount": number,"vat_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_amount"?: number,"created_at"?: string | null,"id"?: string,"invoice_date": string,"invoice_number": string,"is_claimable"?: boolean | null,"partner_branch_code"?: string | null,"partner_name": string,"partner_tax_id": string,"tax_period_month": number,"tax_period_year": number,"vat_amount"?: number,"vat_type": string
                  }
                  Update: {
                    "base_amount"?: number,"created_at"?: string | null,"id"?: string,"invoice_date"?: string,"invoice_number"?: string,"is_claimable"?: boolean | null,"partner_branch_code"?: string | null,"partner_name"?: string,"partner_tax_id"?: string,"tax_period_month"?: number,"tax_period_year"?: number,"vat_amount"?: number,"vat_type"?: string
                  }
                  Relationships: [

                  ]
                },"ext_wht_records": {
                  Row: {
                    "base_amount": number,"certificate_number": string,"created_at": string | null,"document_id": string | null,"filing_status": string | null,"form_type": string,"id": string,"income_type_code": string,"payment_date": string,"pdf_certificate_url": string | null,"tax_amount": number,"tax_period_month": number,"tax_period_year": number,"vendor_address": string | null,"vendor_name": string,"vendor_tax_id": string,"wht_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "base_amount"?: number,"certificate_number": string,"created_at"?: string | null,"document_id"?: string | null,"filing_status"?: string | null,"form_type": string,"id"?: string,"income_type_code": string,"payment_date": string,"pdf_certificate_url"?: string | null,"tax_amount"?: number,"tax_period_month": number,"tax_period_year": number,"vendor_address"?: string | null,"vendor_name": string,"vendor_tax_id": string,"wht_rate"?: number
                  }
                  Update: {
                    "base_amount"?: number,"certificate_number"?: string,"created_at"?: string | null,"document_id"?: string | null,"filing_status"?: string | null,"form_type"?: string,"id"?: string,"income_type_code"?: string,"payment_date"?: string,"pdf_certificate_url"?: string | null,"tax_amount"?: number,"tax_period_month"?: number,"tax_period_year"?: number,"vendor_address"?: string | null,"vendor_name"?: string,"vendor_tax_id"?: string,"wht_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "ext_wht_records_document_id_fkey"
      columns: ["document_id"]
isOneToOne: false
      referencedRelation: "ext_documents"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "fn_generate_document_number":
{ Args: { "p_date_str": string,"p_doc_type": string,"p_prefix": string,"p_tenant_id": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "customers": {
                  Row: {
                    "created_at": string,"customer_tag": string | null,"id": string,"legacy_last_visit": string | null,"legacy_spent": number,"legacy_visits": number,"name": string,"phone": string,"preferred_lang": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"customer_tag"?: string | null,"id"?: string,"legacy_last_visit"?: string | null,"legacy_spent"?: number,"legacy_visits"?: number,"name": string,"phone": string,"preferred_lang"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"customer_tag"?: string | null,"id"?: string,"legacy_last_visit"?: string | null,"legacy_spent"?: number,"legacy_visits"?: number,"name"?: string,"phone"?: string,"preferred_lang"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "customers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount": number,"branch_id": string | null,"category": string,"created_at": string,"created_by": string | null,"expense_date": string,"id": string,"note": string | null,"tenant_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number,"branch_id"?: string | null,"category": string,"created_at"?: string,"created_by"?: string | null,"expense_date"?: string,"id"?: string,"note"?: string | null,"tenant_id"?: string,"title": string
                  }
                  Update: {
                    "amount"?: number,"branch_id"?: string | null,"category"?: string,"created_at"?: string,"created_by"?: string | null,"expense_date"?: string,"id"?: string,"note"?: string | null,"tenant_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_audit_logs": {
                  Row: {
                    "action": Database["public"]['Enums']["inv_audit_action"],"after_data": Json | null,"before_data": Json | null,"id": number,"performed_at": string,"performed_by": string | null,"reason": string | null,"record_id": string,"table_name": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["inv_audit_action"],"after_data"?: Json | null,"before_data"?: Json | null,"id"?: never,"performed_at"?: string,"performed_by"?: string | null,"reason"?: string | null,"record_id": string,"table_name": string,"tenant_id"?: string
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["inv_audit_action"],"after_data"?: Json | null,"before_data"?: Json | null,"id"?: never,"performed_at"?: string,"performed_by"?: string | null,"reason"?: string | null,"record_id"?: string,"table_name"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_audit_logs_performed_by_profiles_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_audit_logs_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_branches": {
                  Row: {
                    "address": string | null,"close_time": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"open_time": string,"phone": string | null,"telegram_chat_id": string | null,"tenant_id": string,"vat_registered": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"close_time"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"open_time"?: string,"phone"?: string | null,"telegram_chat_id"?: string | null,"tenant_id"?: string,"vat_registered"?: boolean
                  }
                  Update: {
                    "address"?: string | null,"close_time"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"open_time"?: string,"phone"?: string | null,"telegram_chat_id"?: string | null,"tenant_id"?: string,"vat_registered"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_branches_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_integration_secrets": {
                  Row: {
                    "key": string,"tenant_id": string,"updated_at": string,"updated_by": string | null,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"value": string
                  }
                  Update: {
                    "key"?: string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_integration_secrets_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_integration_secrets_updated_by_profiles_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_item_stock": {
                  Row: {
                    "alert_muted": boolean,"avg_unit_cost": number,"branch_id": string,"current_qty": number,"id": string,"item_id": string,"min_stock_level": number,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "alert_muted"?: boolean,"avg_unit_cost"?: number,"branch_id": string,"current_qty"?: number,"id"?: string,"item_id": string,"min_stock_level"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "alert_muted"?: boolean,"avg_unit_cost"?: number,"branch_id"?: string,"current_qty"?: number,"id"?: string,"item_id"?: string,"min_stock_level"?: number,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_items": {
                  Row: {
                    "base_unit": string,"category": string,"created_at": string,"default_min_stock_level": number,"id": string,"image_url": string | null,"is_active": boolean,"item_condition": string,"item_type": Database["public"]['Enums']["inv_item_type"],"name": string,"paid_by": string | null,"purchase_unit": string,"purchase_unit_qty": number,"sku": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "base_unit": string,"category": string,"created_at"?: string,"default_min_stock_level"?: number,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"item_condition"?: string,"item_type": Database["public"]['Enums']["inv_item_type"],"name": string,"paid_by"?: string | null,"purchase_unit": string,"purchase_unit_qty"?: number,"sku"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Update: {
                    "base_unit"?: string,"category"?: string,"created_at"?: string,"default_min_stock_level"?: number,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"item_condition"?: string,"item_type"?: Database["public"]['Enums']["inv_item_type"],"name"?: string,"paid_by"?: string | null,"purchase_unit"?: string,"purchase_unit_qty"?: number,"sku"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_items_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_notification_log": {
                  Row: {
                    "branch_id": string,"channel": string,"id": string,"item_id": string,"message": string,"sent_at": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"channel": string,"id"?: string,"item_id": string,"message": string,"sent_at"?: string,"tenant_id"?: string
                  }
                  Update: {
                    "branch_id"?: string,"channel"?: string,"id"?: string,"item_id"?: string,"message"?: string,"sent_at"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_notification_log_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_notification_log_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_notification_log_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_notification_log_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_notification_log_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_notification_log_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_notification_log_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_notification_log_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_notification_log_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_capital_movements": {
                  Row: {
                    "amount": number,"branch_id": string,"category": string,"counterparty": string,"created_at": string,"created_by": string,"created_by_name": string,"direction": string,"for_partner": string | null,"funding_source": string,"id": string,"movement_date": string,"note": string,"slip_url": string | null,"tenant_id": string,"title": string,"updated_at": string,"via_account": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"branch_id": string,"category": string,"counterparty": string,"created_at"?: string,"created_by": string,"created_by_name"?: string,"direction": string,"for_partner"?: string | null,"funding_source"?: string,"id"?: string,"movement_date": string,"note"?: string,"slip_url"?: string | null,"tenant_id": string,"title": string,"updated_at"?: string,"via_account"?: string | null
                  }
                  Update: {
                    "amount"?: number,"branch_id"?: string,"category"?: string,"counterparty"?: string,"created_at"?: string,"created_by"?: string,"created_by_name"?: string,"direction"?: string,"for_partner"?: string | null,"funding_source"?: string,"id"?: string,"movement_date"?: string,"note"?: string,"slip_url"?: string | null,"tenant_id"?: string,"title"?: string,"updated_at"?: string,"via_account"?: string | null
                  }
                  Relationships: []
                },"sc_cash_shift_outs": {
                  Row: {
                    "amount": number,"branch_id": string,"category_key": string,"created_at": string,"created_by": string | null,"created_by_name": string,"expense_entry_id": number | null,"id": string,"opex_id": number | null,"out_date": string,"shift_id": string | null,"slip_url": string | null,"tenant_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"branch_id": string,"category_key": string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string,"expense_entry_id"?: number | null,"id"?: string,"opex_id"?: number | null,"out_date": string,"shift_id"?: string | null,"slip_url"?: string | null,"tenant_id": string,"title": string
                  }
                  Update: {
                    "amount"?: number,"branch_id"?: string,"category_key"?: string,"created_at"?: string,"created_by"?: string | null,"created_by_name"?: string,"expense_entry_id"?: number | null,"id"?: string,"opex_id"?: number | null,"out_date"?: string,"shift_id"?: string | null,"slip_url"?: string | null,"tenant_id"?: string,"title"?: string
                  }
                  Relationships: []
                },"sc_cashier_pins": {
                  Row: {
                    "branch_id": string,"created_at": string,"created_by": string | null,"display_name": string,"id": string,"is_active": boolean,"pin_hash": string,"profile_id": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"created_at"?: string,"created_by"?: string | null,"display_name": string,"id"?: string,"is_active"?: boolean,"pin_hash": string,"profile_id"?: string | null,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "branch_id"?: string,"created_at"?: string,"created_by"?: string | null,"display_name"?: string,"id"?: string,"is_active"?: boolean,"pin_hash"?: string,"profile_id"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },"inv_stock_count_sessions": {
                  Row: {
                    "adjusted_count": number,"branch_id": string,"counted_at": string,"created_at": string,"id": string,"matched_count": number,"note": string,"pending_approval_count": number,"performed_by": string,"performed_by_name": string,"scope": string,"summary_items": Json,"tenant_id": string,"total_items_checked": number
                  }
                  ComputedFields: never
                  Insert: {
                    "adjusted_count"?: number,"branch_id": string,"counted_at"?: string,"created_at"?: string,"id"?: string,"matched_count"?: number,"note"?: string,"pending_approval_count"?: number,"performed_by": string,"performed_by_name"?: string,"scope"?: string,"summary_items"?: Json,"tenant_id": string,"total_items_checked": number
                  }
                  Update: {
                    "adjusted_count"?: number,"branch_id"?: string,"counted_at"?: string,"created_at"?: string,"id"?: string,"matched_count"?: number,"note"?: string,"pending_approval_count"?: number,"performed_by"?: string,"performed_by_name"?: string,"scope"?: string,"summary_items"?: Json,"tenant_id"?: string,"total_items_checked"?: number
                  }
                  Relationships: []
                },"sc_verified_slips": {
                  Row: {
                    "amount": number,"branch_id": string,"created_at": string,"expected_amount": number | null,"id": string,"order_id": string | null,"provider": string,"raw_summary": Json,"receiver_account": string | null,"receiver_name": string | null,"receiving_bank": string | null,"sender_name": string | null,"sending_bank": string | null,"tenant_id": string,"trans_date": string | null,"trans_ref": string,"trans_time": string | null,"verified_by": string | null,"verified_by_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"branch_id": string,"created_at"?: string,"expected_amount"?: number | null,"id"?: string,"order_id"?: string | null,"provider": string,"raw_summary"?: Json,"receiver_account"?: string | null,"receiver_name"?: string | null,"receiving_bank"?: string | null,"sender_name"?: string | null,"sending_bank"?: string | null,"tenant_id": string,"trans_date"?: string | null,"trans_ref": string,"trans_time"?: string | null,"verified_by"?: string | null,"verified_by_name"?: string
                  }
                  Update: {
                    "amount"?: number,"branch_id"?: string,"created_at"?: string,"expected_amount"?: number | null,"id"?: string,"order_id"?: string | null,"provider"?: string,"raw_summary"?: Json,"receiver_account"?: string | null,"receiver_name"?: string | null,"receiving_bank"?: string | null,"sender_name"?: string | null,"sending_bank"?: string | null,"tenant_id"?: string,"trans_date"?: string | null,"trans_ref"?: string,"trans_time"?: string | null,"verified_by"?: string | null,"verified_by_name"?: string
                  }
                  Relationships: []
                },"inv_formula_stockout_runs": {
                  Row: {
                    "branch_id": string,"created_at": string,"from_date": string,"id": string,"items_count": number,"lines": Json,"note": string,"orders_count": number,"performed_by": string,"performed_by_name": string,"tenant_id": string,"to_date": string,"total_qty": number
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"created_at"?: string,"from_date": string,"id"?: string,"items_count"?: number,"lines"?: Json,"note"?: string,"orders_count"?: number,"performed_by": string,"performed_by_name"?: string,"tenant_id": string,"to_date": string,"total_qty"?: number
                  }
                  Update: {
                    "branch_id"?: string,"created_at"?: string,"from_date"?: string,"id"?: string,"items_count"?: number,"lines"?: Json,"note"?: string,"orders_count"?: number,"performed_by": string,"performed_by_name"?: string,"tenant_id"?: string,"to_date"?: string,"total_qty"?: number
                  }
                  Relationships: []
                },"inv_purchase_receipts": {
                  Row: {
                    "base_quantity": number,"base_unit": string,"branch_id": string,"created_at": string,"discount_amount": number,"goods_amount": number,"id": string,"item_id": string,"item_name": string,"pack_count": number,"paid_amount": number,"paid_by": string | null,"payload": NonNullable<Json>,"performed_by": string,"purchase_date": string,"purchase_unit": string,"receipt_url": string | null,"reference_note": string,"request_id": string,"shipping_amount": number,"stock_transaction_id": string,"supplier_name": string,"tenant_id": string,"units_per_pack": number
                  }
                  ComputedFields: never
                  Insert: {
                    "base_quantity": number,"base_unit": string,"branch_id": string,"created_at"?: string,"discount_amount": number,"goods_amount": number,"id"?: string,"item_id": string,"item_name": string,"pack_count": number,"paid_amount": number,"paid_by"?: string | null,"payload": NonNullable<Json>,"performed_by": string,"purchase_date": string,"purchase_unit": string,"receipt_url"?: string | null,"reference_note"?: string,"request_id": string,"shipping_amount": number,"stock_transaction_id": string,"supplier_name": string,"tenant_id": string,"units_per_pack": number
                  }
                  Update: {
                    "base_quantity"?: number,"base_unit"?: string,"branch_id"?: string,"created_at"?: string,"discount_amount"?: number,"goods_amount"?: number,"id"?: string,"item_id"?: string,"item_name"?: string,"pack_count"?: number,"paid_amount"?: number,"paid_by"?: string | null,"payload"?: NonNullable<Json>,"performed_by"?: string,"purchase_date"?: string,"purchase_unit"?: string,"receipt_url"?: string | null,"reference_note"?: string,"request_id"?: string,"shipping_amount"?: number,"stock_transaction_id"?: string,"supplier_name"?: string,"tenant_id"?: string,"units_per_pack"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_purchase_receipts_performed_by_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_purchase_receipts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_purchase_receipts_txn_fk"
      columns: ["stock_transaction_id"]
isOneToOne: true
      referencedRelation: "inv_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_purchase_receipts_txn_fk"
      columns: ["stock_transaction_id"]
isOneToOne: true
      referencedRelation: "stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_purchase_receipts_txn_fk"
      columns: ["stock_transaction_id"]
isOneToOne: true
      referencedRelation: "v_stock_transactions"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_stock_transactions": {
                  Row: {
                    "approved_by": string | null,"branch_id": string,"corrects_txn_id": string | null,"created_at": string,"id": string,"item_id": string,"performed_by": string,"quantity_delta": number,"reason": string | null,"reference_note": string | null,"reference_type": string | null,"status": Database["public"]['Enums']["inv_txn_status"],"supplier_id": string | null,"tenant_id": string,"total_cost": number | null,"transaction_date": string,"txn_type": Database["public"]['Enums']["inv_txn_type"],"unit_cost_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by"?: string | null,"branch_id": string,"corrects_txn_id"?: string | null,"created_at"?: string,"id"?: string,"item_id": string,"performed_by": string,"quantity_delta": number,"reason"?: string | null,"reference_note"?: string | null,"reference_type"?: string | null,"status"?: Database["public"]['Enums']["inv_txn_status"],"supplier_id"?: string | null,"tenant_id"?: string,"total_cost"?: never,"transaction_date"?: string,"txn_type": Database["public"]['Enums']["inv_txn_type"],"unit_cost_snapshot"?: number
                  }
                  Update: {
                    "approved_by"?: string | null,"branch_id"?: string,"corrects_txn_id"?: string | null,"created_at"?: string,"id"?: string,"item_id"?: string,"performed_by"?: string,"quantity_delta"?: number,"reason"?: string | null,"reference_note"?: string | null,"reference_type"?: string | null,"status"?: Database["public"]['Enums']["inv_txn_status"],"supplier_id"?: string | null,"tenant_id"?: string,"total_cost"?: never,"transaction_date"?: string,"txn_type"?: Database["public"]['Enums']["inv_txn_type"],"unit_cost_snapshot"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_stock_transactions_approved_by_profiles_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "inv_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "v_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_performed_by_profiles_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "inv_suppliers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_suppliers": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"note": string | null,"phone": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"note"?: string | null,"phone"?: string | null,"tenant_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"note"?: string | null,"phone"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "inv_suppliers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "branch_id": string | null,"created_at": string,"display_name": string | null,"fullname": string | null,"id": string,"is_active": boolean,"nickname": string | null,"role": string | null,"tenant_id": string | null,"updated_at": string,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"created_at"?: string,"display_name"?: string | null,"fullname"?: string | null,"id": string,"is_active"?: boolean,"nickname"?: string | null,"role"?: string | null,"tenant_id"?: string | null,"updated_at"?: string,"username": string
                  }
                  Update: {
                    "branch_id"?: string | null,"created_at"?: string,"display_name"?: string | null,"fullname"?: string | null,"id"?: string,"is_active"?: boolean,"nickname"?: string | null,"role"?: string | null,"tenant_id"?: string | null,"updated_at"?: string,"username"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_name": string,"browser": string | null,"created_at": string,"detail": Json | null,"device": string | null,"entity": string,"entity_id": string | null,"id": number,"ip_address": string | null,"page_path": string | null,"tenant_id": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_name"?: string,"browser"?: string | null,"created_at"?: string,"detail"?: Json | null,"device"?: string | null,"entity": string,"entity_id"?: string | null,"id"?: never,"ip_address"?: string | null,"page_path"?: string | null,"tenant_id"?: string,"user_agent"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_name"?: string,"browser"?: string | null,"created_at"?: string,"detail"?: Json | null,"device"?: string | null,"entity"?: string,"entity_id"?: string | null,"id"?: never,"ip_address"?: string | null,"page_path"?: string | null,"tenant_id"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_audit_logs_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_employees": {
                  Row: {
                    "account": string | null,"bank": string | null,"bonus_per_pair": number,"comm_rate": number | null,"daily_wage": number,"default_day_off": number | null,"default_shift": string,"employment_type": string,"id": number,"id_card_no": string | null,"last_updated": string | null,"name": string,"nickname": string | null,"position": string | null,"salary": number | null,"sso_exempt": boolean,"status": string | null,"tenant_id": string,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "account"?: string | null,"bank"?: string | null,"bonus_per_pair"?: number,"comm_rate"?: number | null,"daily_wage"?: number,"default_day_off"?: number | null,"default_shift"?: string,"employment_type"?: string,"id"?: number,"id_card_no"?: string | null,"last_updated"?: string | null,"name": string,"nickname"?: string | null,"position"?: string | null,"salary"?: number | null,"sso_exempt"?: boolean,"status"?: string | null,"tenant_id"?: string,"updated_at"?: string | null
                  }
                  Update: {
                    "account"?: string | null,"bank"?: string | null,"bonus_per_pair"?: number,"comm_rate"?: number | null,"daily_wage"?: number,"default_day_off"?: number | null,"default_shift"?: string,"employment_type"?: string,"id"?: number,"id_card_no"?: string | null,"last_updated"?: string | null,"name"?: string,"nickname"?: string | null,"position"?: string | null,"salary"?: number | null,"sso_exempt"?: boolean,"status"?: string | null,"tenant_id"?: string,"updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_employees_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_expense_categories": {
                  Row: {
                    "created_at": string,"is_active": boolean,"key": string,"label": string,"short_label": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"is_active"?: boolean,"key": string,"label": string,"short_label": string,"sort_order"?: number
                  }
                  Update: {
                    "created_at"?: string,"is_active"?: boolean,"key"?: string,"label"?: string,"short_label"?: string,"sort_order"?: number
                  }
                  Relationships: [

                  ]
                },"sc_expense_entries": {
                  Row: {
                    "amount": number,"branch_id": string | null,"category": string,"created_at": string,"created_by": string | null,"entry_date": string,"id": number,"legacy_opex_id": number | null,"legacy_ref": string | null,"note": string | null,"paid_by": string | null,"pay_method": string,"receipt_url": string | null,"stock_txn_id": string | null,"tenant_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"branch_id"?: string | null,"category": string,"created_at"?: string,"created_by"?: string | null,"entry_date": string,"id"?: number,"legacy_opex_id"?: number | null,"legacy_ref"?: string | null,"note"?: string | null,"paid_by"?: string | null,"pay_method"?: string,"receipt_url"?: string | null,"stock_txn_id"?: string | null,"tenant_id"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"branch_id"?: string | null,"category"?: string,"created_at"?: string,"created_by"?: string | null,"entry_date"?: string,"id"?: number,"legacy_opex_id"?: number | null,"legacy_ref"?: string | null,"note"?: string | null,"paid_by"?: string | null,"pay_method"?: string,"receipt_url"?: string | null,"stock_txn_id"?: string | null,"tenant_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_expense_entries_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_expense_entries_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_expense_entries_category_fkey"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "sc_expense_categories"
      referencedColumns: ["key"]
    },{
      foreignKeyName: "sc_expense_entries_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_expense_entries_stock_txn_id_fkey"
      columns: ["stock_txn_id"]
isOneToOne: false
      referencedRelation: "inv_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_expense_entries_stock_txn_id_fkey"
      columns: ["stock_txn_id"]
isOneToOne: false
      referencedRelation: "stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_expense_entries_stock_txn_id_fkey"
      columns: ["stock_txn_id"]
isOneToOne: false
      referencedRelation: "v_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_expense_entries_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_expenses": {
                  Row: {
                    "amount": number | null,"category": string | null,"created_at": string | null,"date": string,"id": number,"last_updated": string | null,"name": string,"pay_method": string | null,"recorded_by": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"category"?: string | null,"created_at"?: string | null,"date": string,"id"?: number,"last_updated"?: string | null,"name": string,"pay_method"?: string | null,"recorded_by"?: string | null,"tenant_id"?: string
                  }
                  Update: {
                    "amount"?: number | null,"category"?: string | null,"created_at"?: string | null,"date"?: string,"id"?: number,"last_updated"?: string | null,"name"?: string,"pay_method"?: string | null,"recorded_by"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_expenses_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_opex": {
                  Row: {
                    "amount": number | null,"category": string | null,"created_at": string | null,"id": number,"key": string | null,"last_updated": string | null,"month": string,"name": string | null,"pay_method": string | null,"recorded_by": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"category"?: string | null,"created_at"?: string | null,"id"?: number,"key"?: string | null,"last_updated"?: string | null,"month": string,"name"?: string | null,"pay_method"?: string | null,"recorded_by"?: string | null,"tenant_id"?: string
                  }
                  Update: {
                    "amount"?: number | null,"category"?: string | null,"created_at"?: string | null,"id"?: number,"key"?: string | null,"last_updated"?: string | null,"month"?: string,"name"?: string | null,"pay_method"?: string | null,"recorded_by"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_opex_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_opex_history": {
                  Row: {
                    "change_note": string | null,"id": number,"items": NonNullable<Json>,"month": string,"saved_at": string | null,"saved_by": string | null,"tenant_id": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "change_note"?: string | null,"id"?: number,"items": NonNullable<Json>,"month": string,"saved_at"?: string | null,"saved_by"?: string | null,"tenant_id"?: string,"version"?: number
                  }
                  Update: {
                    "change_note"?: string | null,"id"?: number,"items"?: NonNullable<Json>,"month"?: string,"saved_at"?: string | null,"saved_by"?: string | null,"tenant_id"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_opex_history_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_payments": {
                  Row: {
                    "amount": number | null,"client_request_id": string | null,"created_at": string | null,"id": number,"notes": string | null,"pay_method": string | null,"received_date": string,"recorded_by": string | null,"sale_date": string,"sale_id": number | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount"?: number | null,"client_request_id"?: string | null,"created_at"?: string | null,"id"?: number,"notes"?: string | null,"pay_method"?: string | null,"received_date"?: string,"recorded_by"?: string | null,"sale_date": string,"sale_id"?: number | null,"tenant_id"?: string
                  }
                  Update: {
                    "amount"?: number | null,"client_request_id"?: string | null,"created_at"?: string | null,"id"?: number,"notes"?: string | null,"pay_method"?: string | null,"received_date"?: string,"recorded_by"?: string | null,"sale_date"?: string,"sale_id"?: number | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_payments_sale_id_fkey"
      columns: ["sale_id"]
isOneToOne: false
      referencedRelation: "sc_sales"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_payments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_payslip_deductions": {
                  Row: {
                    "amount": number,"created_at": string,"detail": string | null,"id": number,"kind": string | null,"legacy_ref": string | null,"minutes": number | null,"name": string,"payslip_id": number,"rate": number | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"detail"?: string | null,"id"?: number,"kind"?: string | null,"legacy_ref"?: string | null,"minutes"?: number | null,"name": string,"payslip_id": number,"rate"?: number | null,"tenant_id"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"detail"?: string | null,"id"?: number,"kind"?: string | null,"legacy_ref"?: string | null,"minutes"?: number | null,"name"?: string,"payslip_id"?: number,"rate"?: number | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_payslip_deductions_payslip_id_fkey"
      columns: ["payslip_id"]
isOneToOne: false
      referencedRelation: "sc_payslips"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_payslip_deductions_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_payslips": {
                  Row: {
                    "base_salary": number,"branch_id": string | null,"commission_pct": number,"created_at": string,"created_by": string | null,"days_worked": number,"deduction_total": number,"diligence": number,"employee_name": string,"id": number,"legacy_ref": string | null,"month": string,"net_pay": number,"ot": number,"tenant_id": string,"updated_at": string,"wht": number
                  }
                  ComputedFields: never
                  Insert: {
                    "base_salary"?: number,"branch_id"?: string | null,"commission_pct"?: number,"created_at"?: string,"created_by"?: string | null,"days_worked"?: number,"deduction_total"?: number,"diligence"?: number,"employee_name": string,"id"?: number,"legacy_ref"?: string | null,"month": string,"net_pay"?: number,"ot"?: number,"tenant_id"?: string,"updated_at"?: string,"wht"?: number
                  }
                  Update: {
                    "base_salary"?: number,"branch_id"?: string | null,"commission_pct"?: number,"created_at"?: string,"created_by"?: string | null,"days_worked"?: number,"deduction_total"?: number,"diligence"?: number,"employee_name"?: string,"id"?: number,"legacy_ref"?: string | null,"month"?: string,"net_pay"?: number,"ot"?: number,"tenant_id"?: string,"updated_at"?: string,"wht"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_payslips_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_payslips_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_payslips_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_payslips_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_receipt_posts": {
                  Row: {
                    "approved_by": string | null,"created_at": string,"fingerprint": string,"purchase_amount": number,"receipt_id": string,"request_id": string,"tenant_id": string,"vat_credit": number
                  }
                  ComputedFields: never
                  Insert: {
                    "approved_by"?: string | null,"created_at"?: string,"fingerprint": string,"purchase_amount"?: number,"receipt_id": string,"request_id": string,"tenant_id": string,"vat_credit"?: number
                  }
                  Update: {
                    "approved_by"?: string | null,"created_at"?: string,"fingerprint"?: string,"purchase_amount"?: number,"receipt_id"?: string,"request_id"?: string,"tenant_id"?: string,"vat_credit"?: number
                  }
                  Relationships: [

                  ]
                },"sc_rental_records": {
                  Row: {
                    "branch_id": string | null,"created_at": string,"curr_meter": number,"id": number,"income_amount": number,"legacy_ref": string | null,"month": string,"prev_meter": number,"rent_amount": number,"room_index": number,"room_name": string | null,"tenant_id": string,"tenant_name": string | null,"tenant_tax_id": string | null,"updated_at": string,"wht_rate": number,"wht_withheld": number
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"created_at"?: string,"curr_meter"?: number,"id"?: number,"income_amount"?: number,"legacy_ref"?: string | null,"month": string,"prev_meter"?: number,"rent_amount"?: number,"room_index": number,"room_name"?: string | null,"tenant_id"?: string,"tenant_name"?: string | null,"tenant_tax_id"?: string | null,"updated_at"?: string,"wht_rate"?: number,"wht_withheld"?: number
                  }
                  Update: {
                    "branch_id"?: string | null,"created_at"?: string,"curr_meter"?: number,"id"?: number,"income_amount"?: number,"legacy_ref"?: string | null,"month"?: string,"prev_meter"?: number,"rent_amount"?: number,"room_index"?: number,"room_name"?: string | null,"tenant_id"?: string,"tenant_name"?: string | null,"tenant_tax_id"?: string | null,"updated_at"?: string,"wht_rate"?: number,"wht_withheld"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_rental_records_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_rental_records_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_rental_records_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_cash_shifts": {
                  Row: {
                    "actual_cash": number,"branch_id": string,"cash_out": number,"closed_by": string | null,"closed_by_name": string | null,"created_at": string,"expected_cash": number,"id": string,"note": string | null,"opening_float": number,"shift_date": string,"system_cash_sales": number,"system_transfer_sales": number,"tenant_id": string,"variance": number
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_cash"?: number,"branch_id": string,"cash_out"?: number,"closed_by"?: string | null,"closed_by_name"?: string | null,"created_at"?: string,"expected_cash"?: number,"id"?: string,"note"?: string | null,"opening_float"?: number,"shift_date": string,"system_cash_sales"?: number,"system_transfer_sales"?: number,"tenant_id": string,"variance"?: number
                  }
                  Update: {
                    "actual_cash"?: number,"branch_id"?: string,"cash_out"?: number,"closed_by"?: string | null,"closed_by_name"?: string | null,"created_at"?: string,"expected_cash"?: number,"id"?: string,"note"?: string | null,"opening_float"?: number,"shift_date"?: string,"system_cash_sales"?: number,"system_transfer_sales"?: number,"tenant_id"?: string,"variance"?: number
                  }
                  Relationships: []
                },"sc_sales": {
                  Row: {
                    "amount_paid": number | null,"cash_amount": number | null,"client_request_id": string | null,"created_at": string | null,"date": string,"discount": number | null,"extra_items": string | null,"grand_total": number | null,"id": number,"last_updated": string | null,"payment_status": string | null,"recorded_by": string | null,"service_order_id": string | null,"size_l": number | null,"size_m": number | null,"size_s": number | null,"size_xl": number | null,"tenant_id": string,"total_revenue": number | null,"transfer_amount": number | null,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paid"?: number | null,"cash_amount"?: number | null,"client_request_id"?: string | null,"created_at"?: string | null,"date": string,"discount"?: number | null,"extra_items"?: string | null,"grand_total"?: number | null,"id"?: number,"last_updated"?: string | null,"payment_status"?: string | null,"recorded_by"?: string | null,"service_order_id"?: string | null,"size_l"?: number | null,"size_m"?: number | null,"size_s"?: number | null,"size_xl"?: number | null,"tenant_id"?: string,"total_revenue"?: number | null,"transfer_amount"?: number | null,"version"?: number
                  }
                  Update: {
                    "amount_paid"?: number | null,"cash_amount"?: number | null,"client_request_id"?: string | null,"created_at"?: string | null,"date"?: string,"discount"?: number | null,"extra_items"?: string | null,"grand_total"?: number | null,"id"?: number,"last_updated"?: string | null,"payment_status"?: string | null,"recorded_by"?: string | null,"service_order_id"?: string | null,"size_l"?: number | null,"size_m"?: number | null,"size_s"?: number | null,"size_xl"?: number | null,"tenant_id"?: string,"total_revenue"?: number | null,"transfer_amount"?: number | null,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_sales_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_settings": {
                  Row: {
                    "key": string,"tenant_id": string | null,"updated_at": string | null,"value": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"tenant_id"?: string | null,"updated_at"?: string | null,"value"?: string | null
                  }
                  Update: {
                    "key"?: string,"tenant_id"?: string | null,"updated_at"?: string | null,"value"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_settings_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_staff_daily_stats": {
                  Row: {
                    "attendance_status": string,"created_at": string,"created_by": string | null,"employee_name": string,"id": number,"late_minutes": number | null,"note": string | null,"ot_hours": number | null,"pairs_handled": number | null,"stat_date": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attendance_status"?: string,"created_at"?: string,"created_by"?: string | null,"employee_name": string,"id"?: number,"late_minutes"?: number | null,"note"?: string | null,"ot_hours"?: number | null,"pairs_handled"?: number | null,"stat_date": string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "attendance_status"?: string,"created_at"?: string,"created_by"?: string | null,"employee_name"?: string,"id"?: number,"late_minutes"?: number | null,"note"?: string | null,"ot_hours"?: number | null,"pairs_handled"?: number | null,"stat_date"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_staff_daily_stats_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_staff_daily_stats_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_users": {
                  Row: {
                    "branch_id": string | null,"created_at": string | null,"fullname": string | null,"id": number,"nickname": string | null,"role": string | null,"user_id": string | null,"username": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"created_at"?: string | null,"fullname"?: string | null,"id"?: number,"nickname"?: string | null,"role"?: string | null,"user_id"?: string | null,"username": string
                  }
                  Update: {
                    "branch_id"?: string | null,"created_at"?: string | null,"fullname"?: string | null,"id"?: number,"nickname"?: string | null,"role"?: string | null,"user_id"?: string | null,"username"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_users_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_users_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_wht_certificates": {
                  Row: {
                    "base_amount": number,"certificate_number": string,"condition_code": string,"created_at": string,"created_by": string | null,"direction": string,"form_type": string,"gross_amount": number,"id": string,"income_type_code": string,"income_type_label": string,"legacy_opex_id": number | null,"net_payment": number,"note": string | null,"payee_id": string | null,"payment_date": string,"rental_record_id": number | null,"tax_amount": number,"tenant_id": string,"vat_amount": number,"wht_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "base_amount": number,"certificate_number": string,"condition_code"?: string,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"form_type": string,"gross_amount": number,"id"?: string,"income_type_code"?: string,"income_type_label"?: string,"legacy_opex_id"?: number | null,"net_payment": number,"note"?: string | null,"payee_id"?: string | null,"payment_date": string,"rental_record_id"?: number | null,"tax_amount": number,"tenant_id": string,"vat_amount"?: number,"wht_rate": number
                  }
                  Update: {
                    "base_amount"?: number,"certificate_number"?: string,"condition_code"?: string,"created_at"?: string,"created_by"?: string | null,"direction"?: string,"form_type"?: string,"gross_amount"?: number,"id"?: string,"income_type_code"?: string,"income_type_label"?: string,"legacy_opex_id"?: number | null,"net_payment"?: number,"note"?: string | null,"payee_id"?: string | null,"payment_date"?: string,"rental_record_id"?: number | null,"tax_amount"?: number,"tenant_id"?: string,"vat_amount"?: number,"wht_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_wht_certificates_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_wht_certificates_payee_id_fkey"
      columns: ["payee_id"]
isOneToOne: false
      referencedRelation: "sc_wht_payees"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sc_wht_certificates_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_wht_payees": {
                  Row: {
                    "address": string | null,"created_at": string,"id": string,"is_active": boolean,"kind": string,"name": string,"tax_id": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"kind": string,"name": string,"tax_id": string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"kind"?: string,"name"?: string,"tax_id"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sc_wht_payees_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"service_order_items": {
                  Row: {
                    "created_at": string,"id": string,"order_id": string,"price": number,"quantity": number,"service_id": string | null,"service_name": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"order_id": string,"price"?: number,"quantity"?: number,"service_id"?: string | null,"service_name": string,"tenant_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"order_id"?: string,"price"?: number,"quantity"?: number,"service_id"?: string | null,"service_name"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "service_orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_order_items_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_order_items_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"sc_dropoff_partners": {
                  Row: {
                    "branch_id": string | null,"commission_rate": number,"commission_type": string,"contact_name": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"note": string,"phone": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"commission_rate"?: number,"commission_type"?: string,"contact_name"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name": string,"note"?: string,"phone"?: string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "branch_id"?: string | null,"commission_rate"?: number,"commission_type"?: string,"contact_name"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name"?: string,"note"?: string,"phone"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: []
                },"sc_dropoff_payouts": {
                  Row: {
                    "branch_id": string | null,"commission_amount": number,"created_at": string,"created_by": string,"gross_sales": number,"id": string,"note": string,"opex_id": number | null,"order_count": number,"paid_date": string,"partner_id": string,"pay_method": string,"period_ym": string,"slip_url": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id"?: string | null,"commission_amount": number,"created_at"?: string,"created_by": string,"gross_sales"?: number,"id"?: string,"note"?: string,"opex_id"?: number | null,"order_count"?: number,"paid_date": string,"partner_id": string,"pay_method"?: string,"period_ym": string,"slip_url"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "branch_id"?: string | null,"commission_amount"?: number,"created_at"?: string,"created_by"?: string,"gross_sales"?: number,"id"?: string,"note"?: string,"opex_id"?: number | null,"order_count"?: number,"paid_date"?: string,"partner_id": string,"pay_method"?: string,"period_ym": string,"slip_url"?: string | null,"tenant_id": string
                  }
                  Relationships: []
                },"service_orders": {
                  Row: {
                    "after_photos": Json,"amount_paid": number,"before_photos": Json,"branch_id": string | null,"cash_amount": number,"cashier_name": string | null,"completed_at": string | null,"created_at": string,"created_by": string | null,"customer_id": string | null,"customer_name": string,"customer_phone": string,"delivered_at": string | null,"discount_amount": number,"dropoff_commission_amount": number,"dropoff_commission_rate": number | null,"dropoff_partner_id": string | null,"dropoff_partner_name": string | null,"due_date": string | null,"id": string,"net_amount": number,"note": string | null,"order_no": string,"paid_at": string | null,"payment_method": string,"payment_status": string,"public_token": string,"receipt_history": Json,"receipt_no": string | null,"received_at": string,"shoe_brand": string | null,"shoe_color": string | null,"shoe_model": string | null,"shoe_size": string | null,"status": string,"tenant_id": string,"total_amount": number,"transfer_amount": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after_photos"?: Json,"amount_paid"?: number,"before_photos"?: Json,"branch_id"?: string | null,"cash_amount"?: number,"cashier_name"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"customer_name": string,"customer_phone": string,"delivered_at"?: string | null,"discount_amount"?: number,"dropoff_commission_amount"?: number,"dropoff_commission_rate"?: number | null,"dropoff_partner_id"?: string | null,"dropoff_partner_name"?: string | null,"due_date"?: string | null,"id"?: string,"net_amount"?: number,"note"?: string | null,"order_no": string,"paid_at"?: string | null,"payment_method"?: string,"payment_status"?: string,"public_token"?: string,"receipt_history"?: Json,"receipt_no"?: string | null,"received_at"?: string,"shoe_brand"?: string | null,"shoe_color"?: string | null,"shoe_model"?: string | null,"shoe_size"?: string | null,"status"?: string,"tenant_id"?: string,"total_amount"?: number,"transfer_amount"?: number,"updated_at"?: string
                  }
                  Update: {
                    "after_photos"?: Json,"amount_paid"?: number,"before_photos"?: Json,"branch_id"?: string | null,"cash_amount"?: number,"cashier_name"?: string | null,"completed_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_id"?: string | null,"customer_name"?: string,"customer_phone"?: string,"delivered_at"?: string | null,"discount_amount"?: number,"dropoff_commission_amount"?: number,"dropoff_commission_rate"?: number | null,"dropoff_partner_id"?: string | null,"dropoff_partner_name"?: string | null,"due_date"?: string | null,"id"?: string,"net_amount"?: number,"note"?: string | null,"order_no"?: string,"paid_at"?: string | null,"payment_method"?: string,"payment_status"?: string,"public_token"?: string,"receipt_history"?: Json,"receipt_no"?: string | null,"received_at"?: string,"shoe_brand"?: string | null,"shoe_color"?: string | null,"shoe_model"?: string | null,"shoe_size"?: string | null,"status"?: string,"tenant_id"?: string,"total_amount"?: number,"transfer_amount"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_orders_customer_id_fkey"
      columns: ["customer_id"]
isOneToOne: false
      referencedRelation: "customers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_orders_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"services": {
                  Row: {
                    "badge_text": string | null,"base_price": number,"category": string,"code": string,"color_key": string | null,"created_at": string,"estimated_days": number,"id": string,"image_url": string | null,"is_active": boolean,"is_express": boolean,"name": string,"sort_order": number,"staff_commission_amount": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "badge_text"?: string | null,"base_price"?: number,"category": string,"code": string,"color_key"?: string | null,"created_at"?: string,"estimated_days"?: number,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"is_express"?: boolean,"name": string,"sort_order"?: number,"staff_commission_amount"?: number,"tenant_id"?: string
                  }
                  Update: {
                    "badge_text"?: string | null,"base_price"?: number,"category"?: string,"code"?: string,"color_key"?: string | null,"created_at"?: string,"estimated_days"?: number,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"is_express"?: boolean,"name"?: string,"sort_order"?: number,"staff_commission_amount"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenants": {
                  Row: {
                    "address": string | null,"created_at": string,"id": string,"is_active": boolean,"legal_name": string | null,"name": string,"phone": string | null,"promptpay_id": string | null,"tax_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"legal_name"?: string | null,"name": string,"phone"?: string | null,"promptpay_id"?: string | null,"tax_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string | null,"created_at"?: string,"id"?: string,"is_active"?: boolean,"legal_name"?: string | null,"name"?: string,"phone"?: string | null,"promptpay_id"?: string | null,"tax_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                },"user_branch_access": {
                  Row: {
                    "branch_id": string,"created_at": string,"granted_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "branch_id": string,"created_at"?: string,"granted_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "branch_id"?: string,"created_at"?: string,"granted_by"?: string | null,"user_id"?: string
                  }
                  Relationships: []
                },"user_module_permissions": {
                  Row: {
                    "can_view": boolean,"can_write": boolean,"granted_by": string | null,"module_key": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "can_view"?: boolean,"can_write"?: boolean,"granted_by"?: string | null,"module_key": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "can_view"?: boolean,"can_write"?: boolean,"granted_by"?: string | null,"module_key"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: []
                },"ui_permissions": {
                  Row: {
                    "feature_key": string,"role": string,"updated_at": string,"updated_by": string | null,"visible": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "feature_key": string,"role": string,"updated_at"?: string,"updated_by"?: string | null,"visible"?: boolean
                  }
                  Update: {
                    "feature_key"?: string,"role"?: string,"updated_at"?: string,"updated_by"?: string | null,"visible"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "ui_permissions_updated_by_profiles_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "audit_logs": {
                  Row: {
                    "action": Database["public"]['Enums']["inv_audit_action"],"after_data": Json | null,"before_data": Json | null,"id": number,"performed_at": string,"performed_by": string | null,"reason": string | null,"record_id": string,"table_name": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "action"?: Database["public"]['Enums']["inv_audit_action"] | null,"after_data"?: Json | null,"before_data"?: Json | null,"id"?: number | null,"performed_at"?: string | null,"performed_by"?: string | null,"reason"?: string | null,"record_id"?: string | null,"table_name"?: string | null,"tenant_id"?: string | null
                         }
                        Update: {
                           "action"?: Database["public"]['Enums']["inv_audit_action"] | null,"after_data"?: Json | null,"before_data"?: Json | null,"id"?: number | null,"performed_at"?: string | null,"performed_by"?: string | null,"reason"?: string | null,"record_id"?: string | null,"table_name"?: string | null,"tenant_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_audit_logs_performed_by_profiles_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_audit_logs_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"branches": {
                  Row: {
                    "address": string | null,"close_time": string,"created_at": string,"id": string,"is_active": boolean,"name": string,"open_time": string,"phone": string | null,"telegram_chat_id": string | null,"tenant_id": string,"vat_registered": boolean
                  }
                  ComputedFields: never
                  Insert: {
                           "address"?: string | null,"close_time"?: string | null,"created_at"?: string | null,"id"?: string | null,"is_active"?: boolean | null,"name"?: string | null,"open_time"?: string | null,"phone"?: string | null,"telegram_chat_id"?: string | null,"tenant_id"?: string | null,"vat_registered"?: boolean | null
                         }
                        Update: {
                           "address"?: string | null,"close_time"?: string | null,"created_at"?: string | null,"id"?: string | null,"is_active"?: boolean | null,"name"?: string | null,"open_time"?: string | null,"phone"?: string | null,"telegram_chat_id"?: string | null,"tenant_id"?: string | null,"vat_registered"?: boolean | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_branches_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_secrets": {
                  Row: {
                    "key": string,"tenant_id": string,"updated_at": string,"updated_by": string | null,"value": string
                  }
                  ComputedFields: never
                  Insert: {
                           "key"?: string | null,"tenant_id"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null,"value"?: string | null
                         }
                        Update: {
                           "key"?: string | null,"tenant_id"?: string | null,"updated_at"?: string | null,"updated_by"?: string | null,"value"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_integration_secrets_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_integration_secrets_updated_by_profiles_fkey"
      columns: ["updated_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_v_inventory_value": {
                  Row: {
                    "branch_id": string,"branch_name": string,"item_type": Database["public"]['Enums']["inv_item_type"],"total_value": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_v_item_stock": {
                  Row: {
                    "alert_muted": boolean,"branch_id": string,"current_qty": number,"id": string,"item_id": string,"min_stock_level": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    }
                  ]
                },"inv_v_low_stock": {
                  Row: {
                    "base_unit": string,"branch_id": string,"branch_name": string,"category": string,"current_qty": number,"item_id": string,"item_type": Database["public"]['Enums']["inv_item_type"],"min_stock_level": number,"name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_v_monthly_cogs": {
                  Row: {
                    "branch_id": string,"cogs": number | null,"month": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"inv_v_top_consumed_items_30d": {
                  Row: {
                    "base_unit": string,"branch_id": string,"item_id": string,"name": string,"total_cost_used": number | null,"total_qty_used": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"item_stock": {
                  Row: {
                    "alert_muted": boolean,"avg_unit_cost": number,"branch_id": string,"current_qty": number,"id": string,"item_id": string,"min_stock_level": number,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "alert_muted"?: boolean | null,"avg_unit_cost"?: number | null,"branch_id"?: string | null,"current_qty"?: number | null,"id"?: string | null,"item_id"?: string | null,"min_stock_level"?: number | null,"tenant_id"?: string | null,"updated_at"?: string | null
                         }
                        Update: {
                           "alert_muted"?: boolean | null,"avg_unit_cost"?: number | null,"branch_id"?: string | null,"current_qty"?: number | null,"id"?: string | null,"item_id"?: string | null,"min_stock_level"?: number | null,"tenant_id"?: string | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"items": {
                  Row: {
                    "base_unit": string,"category": string,"created_at": string,"default_min_stock_level": number,"id": string,"image_url": string | null,"is_active": boolean,"item_condition": string,"item_type": Database["public"]['Enums']["inv_item_type"],"name": string,"paid_by": string | null,"purchase_unit": string,"purchase_unit_qty": number,"sku": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                           "base_unit"?: string | null,"category"?: string | null,"created_at"?: string | null,"default_min_stock_level"?: number | null,"id"?: string | null,"image_url"?: string | null,"is_active"?: boolean | null,"item_condition"?: string | null,"item_type"?: Database["public"]['Enums']["inv_item_type"] | null,"name"?: string | null,"paid_by"?: string | null,"purchase_unit"?: string | null,"purchase_unit_qty"?: number | null,"sku"?: string | null,"tenant_id"?: string | null,"updated_at"?: string | null
                         }
                        Update: {
                           "base_unit"?: string | null,"category"?: string | null,"created_at"?: string | null,"default_min_stock_level"?: number | null,"id"?: string | null,"image_url"?: string | null,"is_active"?: boolean | null,"item_condition"?: string | null,"item_type"?: Database["public"]['Enums']["inv_item_type"] | null,"name"?: string | null,"paid_by"?: string | null,"purchase_unit"?: string | null,"purchase_unit_qty"?: number | null,"sku"?: string | null,"tenant_id"?: string | null,"updated_at"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_items_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"stock_transactions": {
                  Row: {
                    "approved_by": string | null,"branch_id": string,"corrects_txn_id": string | null,"created_at": string,"id": string,"item_id": string,"performed_by": string,"quantity_delta": number,"reason": string | null,"reference_note": string | null,"reference_type": string | null,"status": Database["public"]['Enums']["inv_txn_status"],"supplier_id": string | null,"tenant_id": string,"total_cost": number | null,"transaction_date": string,"txn_type": Database["public"]['Enums']["inv_txn_type"],"unit_cost_snapshot": number
                  }
                  ComputedFields: never
                  Insert: {
                           "approved_by"?: string | null,"branch_id"?: string | null,"corrects_txn_id"?: string | null,"created_at"?: string | null,"id"?: string | null,"item_id"?: string | null,"performed_by"?: string | null,"quantity_delta"?: number | null,"reason"?: string | null,"reference_note"?: string | null,"reference_type"?: string | null,"status"?: Database["public"]['Enums']["inv_txn_status"] | null,"supplier_id"?: string | null,"tenant_id"?: string | null,"total_cost"?: number | null,"transaction_date"?: string | null,"txn_type"?: Database["public"]['Enums']["inv_txn_type"] | null,"unit_cost_snapshot"?: number | null
                         }
                        Update: {
                           "approved_by"?: string | null,"branch_id"?: string | null,"corrects_txn_id"?: string | null,"created_at"?: string | null,"id"?: string | null,"item_id"?: string | null,"performed_by"?: string | null,"quantity_delta"?: number | null,"reason"?: string | null,"reference_note"?: string | null,"reference_type"?: string | null,"status"?: Database["public"]['Enums']["inv_txn_status"] | null,"supplier_id"?: string | null,"tenant_id"?: string | null,"total_cost"?: number | null,"transaction_date"?: string | null,"txn_type"?: Database["public"]['Enums']["inv_txn_type"] | null,"unit_cost_snapshot"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_stock_transactions_approved_by_profiles_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "inv_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "v_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_performed_by_profiles_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "inv_suppliers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_supplier_id_fkey"
      columns: ["supplier_id"]
isOneToOne: false
      referencedRelation: "suppliers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"suppliers": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name": string,"note": string | null,"phone": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                           "created_at"?: string | null,"id"?: string | null,"is_active"?: boolean | null,"name"?: string | null,"note"?: string | null,"phone"?: string | null,"tenant_id"?: string | null
                         }
                        Update: {
                           "created_at"?: string | null,"id"?: string | null,"is_active"?: boolean | null,"name"?: string | null,"note"?: string | null,"phone"?: string | null,"tenant_id"?: string | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "inv_suppliers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"v_inventory_value": {
                  Row: {
                    "branch_id": string,"branch_name": string,"item_type": Database["public"]['Enums']["inv_item_type"],"total_value": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"v_item_stock": {
                  Row: {
                    "alert_muted": boolean,"branch_id": string,"current_qty": number,"id": string,"item_id": string,"min_stock_level": number,"updated_at": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_item_stock_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    }
                  ]
                },"v_low_stock": {
                  Row: {
                    "base_unit": string,"branch_id": string,"branch_name": string,"category": string,"current_qty": number,"item_id": string,"item_type": Database["public"]['Enums']["inv_item_type"],"min_stock_level": number,"name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_item_stock_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                },"v_stock_transactions": {
                  Row: {
                    "approved_by": string | null,"branch_id": string,"branch_name": string,"corrects_txn_id": string | null,"created_at": string,"id": string,"item_id": string,"item_name": string,"performed_by": string,"performed_by_name": string | null,"quantity_delta": number,"reason": string | null,"reference_note": string | null,"reference_type": string | null,"status": Database["public"]['Enums']["inv_txn_status"],"transaction_date": string,"txn_type": Database["public"]['Enums']["inv_txn_type"]
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_stock_transactions_approved_by_profiles_fkey"
      columns: ["approved_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "inv_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_corrects_txn_id_fkey"
      columns: ["corrects_txn_id"]
isOneToOne: false
      referencedRelation: "v_stock_transactions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "inv_v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_low_stock"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "v_top_consumed_items_30d"
      referencedColumns: ["item_id"]
    },{
      foreignKeyName: "inv_stock_transactions_performed_by_profiles_fkey"
      columns: ["performed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"v_top_consumed_items_30d": {
                  Row: {
                    "base_unit": string,"branch_id": string,"item_id": string,"name": string,"total_cost_used": number | null,"total_qty_used": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "branches"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "inv_stock_transactions_branch_id_fkey"
      columns: ["branch_id"]
isOneToOne: false
      referencedRelation: "inv_branches"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "fn_consume_stock_outflow":
{ Args: { "p_branch_id": string,"p_delta": number,"p_item_id": string }; Returns: undefined
                           },
"fn_current_tenant":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"fn_integration_secret_status":
{ Args: { "p_key": string }; Returns: {
              "is_set": boolean,"updated_at": string,"value_suffix": string
            }[]
                           },
"fn_sc_is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"inv_fn_approve_adjustment":
{ Args: { "p_approve": boolean,"p_txn_id": string }; Returns: undefined
                           },
"inv_fn_current_branch":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"inv_fn_current_role":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"inv_fn_integration_secret_status":
{ Args: { "p_key": string }; Returns: {
              "is_set": boolean,"updated_at": string,"value_suffix": string
            }[]
                           },
"inv_fn_purchase_actor":
{ Args: { "p_branch_id": string }; Returns: string
                           },
"inv_fn_purchase_history":
{ Args: { "p_branch_id": string,"p_from": string,"p_to": string }; Returns: Json
                           },
"inv_fn_purchase_uid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"inv_fn_receive_purchase":
{ Args: { "p_branch_id": string,"p_data": Json,"p_request_id": string }; Returns: string
                           },
"inv_fn_update_purchase_receipt":
{ Args: { "p_receipt_id": string,"p_data": Json }; Returns: Json
                           },
"inv_fn_delete_purchase_receipt":
{ Args: { "p_receipt_id": string,"p_reason"?: string }; Returns: Json
                           },
"inv_fn_set_alert_muted":
{ Args: { "p_branch_id": string,"p_item_id": string,"p_muted": boolean }; Returns: undefined
                           },
"inv_fn_set_integration_secret":
{ Args: { "p_key": string,"p_value": string }; Returns: undefined
                           },
"inv_fn_set_min_stock_level":
{ Args: { "p_branch_id": string,"p_item_id": string,"p_new_min": number }; Returns: undefined
                           },
"rrs_accountant_packet":
{ Args: { "p_actor": string,"p_month": string,"p_tenant": string }; Returns: Json
                           },
"rrs_create_document":
{ Args: { "p_actor": string,"p_data": Json,"p_request": string,"p_tenant": string }; Returns: Json
                           },
"rrs_create_service_order":
{ Args: { "p_actor": string,"p_data": Json,"p_request": string,"p_tenant": string }; Returns: Json
                           },
"rrs_delete_payment":
{ Args: { "p_actor": string,"p_id": number,"p_tenant": string }; Returns: Json
                           },
"rrs_delete_sale":
{ Args: { "p_actor": string,"p_id": number,"p_tenant": string,"p_version": number }; Returns: Json
                           },
"rrs_document_lifecycle":
{ Args: { "p_action": string,"p_actor": string,"p_id": string,"p_reason": string,"p_tenant": string }; Returns: Json
                           },
"rrs_issue_document":
{ Args: { "p_actor": string,"p_id": string,"p_tenant": string }; Returns: Json
                           },
"rrs_read_sales":
{ Args: { "p_actor": string,"p_limit": number,"p_tenant": string }; Returns: Json
                           },
"rrs_record_payment":
{ Args: { "p_actor": string,"p_data": Json,"p_request": string,"p_tenant": string }; Returns: Json
                           },
"rrs_save_sale":
{ Args: { "p_actor": string,"p_data": Json,"p_request": string,"p_tenant": string }; Returns: Json
                           },
"rrs_set_order_status":
{ Args: { "p_actor": string,"p_id": string,"p_status": string,"p_tenant": string }; Returns: Json
                           },
"rrs_set_period":
{ Args: { "p_closed": boolean,"p_period": string,"p_tenant": string }; Returns: Json
                           },
"sc_fn_guard_live_feature":
{ Args: { "p_feature": string }; Returns: undefined
                           },
"sc_fn_post_receipt":
{ Args: { "p_approved_by": string,"p_fingerprint": string,"p_purchase_amount": number,"p_receipt_id": string,"p_request_id": string,"p_tenant_id": string,"p_vat_credit": number }; Returns: {
              "purchase_amount": number,"replay": boolean,"vat_credit": number
            }[]
                           },
"sc_get_my_role":
{ Args: Record<PropertyKey, never>; Returns: string
                           }
          }
          Enums: {
            "inv_audit_action": "INSERT"|"UPDATE"|"DELETE","inv_item_type": "inventory"|"consumable","inv_txn_status": "approved"|"pending_approval"|"rejected","inv_txn_type": "stock_in"|"stock_out"|"adjustment_increase"|"adjustment_decrease"|"waste"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "extension_layer": {
          Enums: {

          }
        },"public": {
          Enums: {
            "inv_audit_action": ["INSERT", "UPDATE", "DELETE"],"inv_item_type": ["inventory", "consumable"],"inv_txn_status": ["approved", "pending_approval", "rejected"],"inv_txn_type": ["stock_in", "stock_out", "adjustment_increase", "adjustment_decrease", "waste"]
          }
        }
} as const
