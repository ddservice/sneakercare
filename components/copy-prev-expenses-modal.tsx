"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Building2, Copy, Loader2, Receipt, X } from "lucide-react";
import {
  applyCopyPreviousMonthExpenses,
  previewCopyPreviousMonthExpenses,
  type CopyPrevMonthPreview,
} from "@/app/actions/expenses";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { localYmd } from "@/lib/local-date";

type EditableExpenseRow = {
  key: string;
  checked: boolean;
  title: string;
  category: string;
  amount: string;
  payMethod: string;
  whtRate: number;
  whtCondition: "1" | "2";
  payeeId: string | null;
  payeeName: string | null;
  alreadyExists: boolean;
};

type EditableRentalRow = {
  key: string;
  checked: boolean;
  roomName: string;
  tenantName: string;
  tenantTaxId: string;
  rentAmount: string;
  whtRate: number;
  alreadyExists: boolean;
};

export function CopyPrevExpensesModal({
  targetMonthMY,
  targetMonthLabel,
  onSuccess,
  disabled,
}: {
  targetMonthMY: string;
  targetMonthLabel: string;
  onSuccess: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [preview, setPreview] = useState<CopyPrevMonthPreview | null>(null);
  const [expenseRows, setExpenseRows] = useState<EditableExpenseRow[]>([]);
  const [rentalRows, setRentalRows] = useState<EditableRentalRow[]>([]);
  const [paymentDate, setPaymentDate] = useState(() => localYmd());

  async function handleOpen() {
    if (targetMonthMY === "all") {
      toast.error("กรุณาเลือกงวดเดือนเฉพาะก่อนคัดลอกรายการประจำ");
      return;
    }
    setOpen(true);
    setLoading(true);
    try {
      const res = await previewCopyPreviousMonthExpenses(targetMonthMY);
      if (!res.success) {
        toast.error(res.error);
        setOpen(false);
        return;
      }
      setPreview(res.data);
      setExpenseRows(
        res.data.expenses.map((e) => ({
          key: `exp-${e.sourceId}`,
          checked: e.isLikelyRecurring && !e.alreadyExists,
          title: e.title,
          category: e.category,
          amount: String(e.amount),
          payMethod: e.payMethod,
          whtRate: e.whtRate,
          whtCondition: e.whtCondition,
          payeeId: e.payeeId,
          payeeName: e.payeeName,
          alreadyExists: e.alreadyExists,
        }))
      );
      setRentalRows(
        res.data.rentals.map((r) => ({
          key: `rent-${r.sourceId}`,
          checked: !r.alreadyExists,
          roomName: r.roomName,
          tenantName: r.tenantName,
          tenantTaxId: r.tenantTaxId,
          rentAmount: String(r.rentAmount),
          whtRate: r.whtRate,
          alreadyExists: r.alreadyExists,
        }))
      );
    } finally {
      setLoading(false);
    }
  }

  function handleApply() {
    const chosenExpenses = expenseRows
      .filter((r) => r.checked && (Number(r.amount) || 0) > 0)
      .map((r) => ({
        title: r.title,
        category: r.category,
        amount: Number(r.amount) || 0,
        payMethod: r.payMethod,
        whtRate: r.whtRate,
        whtCondition: r.whtCondition,
        payeeId: r.payeeId,
      }));
    const chosenRentals = rentalRows
      .filter((r) => r.checked && (Number(r.rentAmount) || 0) > 0)
      .map((r) => ({
        roomName: r.roomName,
        tenantName: r.tenantName,
        tenantTaxId: r.tenantTaxId,
        rentAmount: Number(r.rentAmount) || 0,
        whtRate: r.whtRate,
      }));

    if (chosenExpenses.length === 0 && chosenRentals.length === 0) {
      toast.error("กรุณาเลือกอย่างน้อย 1 รายการที่จะคัดลอก");
      return;
    }

    startTransition(async () => {
      const res = await applyCopyPreviousMonthExpenses({
        targetMonthMY,
        paymentDate,
        expenses: chosenExpenses,
        rentals: chosenRentals,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `คัดลอกเรียบร้อย: รายจ่าย ${res.createdExpenses} รายการ${
          res.createdRentals > 0 ? ` · ค่าเช่าห้อง ${res.createdRentals} ห้อง` : ""
        }`
      );
      setOpen(false);
      onSuccess();
    });
  }

  const selectedCount =
    expenseRows.filter((r) => r.checked).length +
    rentalRows.filter((r) => r.checked).length;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={disabled || targetMonthMY === "all"}
        onClick={handleOpen}
        className="h-9 gap-1.5 text-xs"
        title="ดึงค่าเช่า ค่าน้ำ ค่าไฟ ค่าเน็ต ประกันสังคม และค่าเช่าห้องจากเดือนก่อนมาแก้ยอดแล้วบันทึกทีเดียว"
      >
        <Copy className="h-3.5 w-3.5" />
        คัดลอกเดือนก่อน
      </Button>

      {open && (
        <ModalBackdrop onClose={() => setOpen(false)}>
          <div className="my-auto flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  คัดลอกรายจ่ายประจำจากเดือนก่อน → {targetMonthLabel}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {preview
                    ? `ดึงจากงวด ${preview.prevMonthMY} — ปรับยอดค่าน้ำ/ค่าไฟ/ค่าเช่าได้ทันทีก่อนกดบันทึก`
                    : "กำลังดึงรายการประจำจากเดือนก่อนหน้า..."}
                </p>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  กำลังโหลดรายการจากเดือนก่อน...
                </div>
              ) : expenseRows.length === 0 && rentalRows.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  ไม่พบรายการค่าใช้จ่ายหรือค่าเช่าห้องในงวด {preview?.prevMonthMY}
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
                    <Label htmlFor="copy-pay-date" className="text-xs font-medium text-foreground">
                      วันที่บันทึก / วันที่จ่ายเงิน (สำหรับงวด {targetMonthMY})
                    </Label>
                    <Input
                      id="copy-pay-date"
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="h-8 w-44 bg-background text-xs"
                    />
                  </div>

                  {expenseRows.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <Receipt className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                          ค่าใช้จ่ายเดือนก่อน ({expenseRows.length} รายการ)
                        </h4>
                        <span className="text-[11px] text-muted-foreground">
                          ระบบติ๊กรายการประจำให้อัตโนมัติ · แก้ยอดได้เลย
                        </span>
                      </div>
                      <div className="divide-y divide-border rounded-xl border border-border">
                        {expenseRows.map((row, idx) => (
                          <div
                            key={row.key}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                          >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                              <input
                                type="checkbox"
                                checked={row.checked}
                                onChange={(e) =>
                                  setExpenseRows((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, checked: e.target.checked } : item
                                    )
                                  )
                                }
                                className="mt-0.5 h-4 w-4 rounded accent-[#14532D]"
                              />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-medium text-foreground">
                                    {row.title}
                                  </span>
                                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                    {row.category}
                                  </span>
                                  {row.whtRate > 0 && (
                                    <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                                      WHT {row.whtRate}%
                                      {row.whtCondition === "2" ? " (ออกแทน)" : ""}
                                    </span>
                                  )}
                                  {row.alreadyExists && (
                                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                      มีในงวดนี้แล้ว
                                    </span>
                                  )}
                                </div>
                                {row.payeeName && (
                                  <p className="text-[11px] text-muted-foreground">
                                    ผู้รับเงิน: {row.payeeName}
                                  </p>
                                )}
                              </div>
                            </label>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-muted-foreground">฿</span>
                              <Input
                                type="number"
                                step="0.01"
                                min={0}
                                value={row.amount}
                                onChange={(e) =>
                                  setExpenseRows((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, amount: e.target.value } : item
                                    )
                                  )
                                }
                                className="h-8 w-28 text-right text-xs font-semibold tabular-nums"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {rentalRows.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                        <Building2 className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                        รายรับค่าเช่าห้องเดือนก่อน ({rentalRows.length} ห้อง)
                      </h4>
                      <div className="divide-y divide-border rounded-xl border border-border">
                        {rentalRows.map((row, idx) => (
                          <div
                            key={row.key}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                          >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={row.checked}
                                onChange={(e) =>
                                  setRentalRows((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, checked: e.target.checked } : item
                                    )
                                  )
                                }
                                className="h-4 w-4 rounded accent-[#14532D]"
                              />
                              <div className="min-w-0">
                                <span className="text-xs font-medium text-foreground">
                                  {row.roomName} — {row.tenantName}
                                </span>
                                {row.alreadyExists && (
                                  <span className="ml-1.5 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                                    มีในงวดนี้แล้ว
                                  </span>
                                )}
                              </div>
                            </label>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs text-muted-foreground">฿</span>
                              <Input
                                type="number"
                                step="0.01"
                                min={0}
                                value={row.rentAmount}
                                onChange={(e) =>
                                  setRentalRows((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, rentAmount: e.target.value } : item
                                    )
                                  )
                                }
                                className="h-8 w-28 text-right text-xs font-semibold tabular-nums"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border px-5 py-3.5">
              <span className="text-xs text-muted-foreground">
                เลือกทั้งหมด <strong className="text-foreground">{selectedCount}</strong> รายการ
              </span>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  ยกเลิก
                </Button>
                <Button
                  type="button"
                  disabled={loading || isPending || selectedCount === 0}
                  onClick={handleApply}
                  className="bg-[#14532D] text-white hover:bg-[#14532D]/90"
                >
                  {isPending ? "กำลังบันทึก..." : `บันทึก ${selectedCount} รายการ`}
                </Button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </>
  );
}
