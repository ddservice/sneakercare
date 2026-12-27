"use client";

import { useState, useTransition } from "react";
import {
  clearActiveCashier,
  deleteCashierPin,
  upsertCashierPin,
  verifyCashierPin,
  type CashierPinOption,
} from "@/app/actions/cashier-pins";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { KeyRound, Plus, Settings2, Trash2, UserCheck, X } from "lucide-react";

export function CashierPinBar({
  branchId,
  cashiers: initialCashiers,
  activeCashier,
  fallbackUserName,
  isAdmin,
  onCashierChange,
}: {
  branchId: string | null;
  cashiers: CashierPinOption[];
  activeCashier: string | null;
  fallbackUserName: string;
  isAdmin: boolean;
  onCashierChange: (name: string | null) => void;
}) {
  const [cashiers, setCashiers] = useState<CashierPinOption[]>(initialCashiers);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [selectedCashierId, setSelectedCashierId] = useState<string>(initialCashiers[0]?.id ?? "");
  const [pinInput, setPinInput] = useState("");
  const [newName, setNewName] = useState("");
  const [newPin, setNewPin] = useState("");
  const [isPending, startTransition] = useTransition();

  if (!branchId) return null;

  const displayCashier = activeCashier || fallbackUserName;

  function handleVerifyPin(e: React.FormEvent) {
    e.preventDefault();
    if (!branchId || !selectedCashierId) {
      toast.error("กรุณาเลือกชื่อพนักงาน");
      return;
    }
    startTransition(async () => {
      const res = await verifyCashierPin({
        branchId,
        cashierId: selectedCashierId,
        pin: pinInput.trim(),
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      onCashierChange(res.displayName);
      setPinInput("");
      setSwitchOpen(false);
      toast.success(`เปลี่ยนผู้รับเงินเป็น ${res.displayName} แล้ว`);
    });
  }

  function handleClear() {
    startTransition(async () => {
      await clearActiveCashier();
      onCashierChange(null);
      setSwitchOpen(false);
      toast.success(`กลับไปใช้ชื่อบัญชี ${fallbackUserName}`);
    });
  }

  function handleUpsert(e: React.FormEvent) {
    e.preventDefault();
    if (!branchId) return;
    startTransition(async () => {
      const res = await upsertCashierPin({
        branchId,
        displayName: newName.trim(),
        pin: newPin.trim(),
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setCashiers((prev) => {
        const idx = prev.findIndex((c) => c.id === res.cashier.id);
        if (idx >= 0) return prev.map((c) => (c.id === res.cashier.id ? res.cashier : c));
        return [...prev, res.cashier].sort((a, b) => a.displayName.localeCompare(b.displayName));
      });
      if (!selectedCashierId) setSelectedCashierId(res.cashier.id);
      setNewName("");
      setNewPin("");
      toast.success(`บันทึก PIN ของ ${res.cashier.displayName} เรียบร้อยแล้ว`);
    });
  }

  function handleDelete(c: CashierPinOption) {
    if (!branchId) return;
    if (!confirm(`ลบ PIN พนักงาน "${c.displayName}" ใช่หรือไม่?`)) return;
    startTransition(async () => {
      const res = await deleteCashierPin(c.id, branchId);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setCashiers((prev) => prev.filter((item) => item.id !== c.id));
      toast.success(`ลบ ${c.displayName} แล้ว`);
    });
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <UserCheck className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
          <span className="text-muted-foreground">พนักงานหน้าเคาน์เตอร์:</span>
          <span className="rounded-md bg-[#EEF5F0] px-2 py-0.5 font-semibold text-[#14532D] dark:bg-emerald-950/60 dark:text-emerald-300">
            {displayCashier}
          </span>
          {activeCashier && (
            <span className="text-[11px] text-muted-foreground">(สลับด้วย PIN)</span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {cashiers.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (!selectedCashierId && cashiers[0]) setSelectedCashierId(cashiers[0].id);
                setPinInput("");
                setSwitchOpen(true);
              }}
              className="h-8 gap-1.5 px-2.5 text-xs font-medium"
            >
              <KeyRound className="h-3.5 w-3.5" /> สลับคน (PIN)
            </Button>
          )}
          {isAdmin && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setManageOpen(true)}
              className="h-8 gap-1 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <Settings2 className="h-3.5 w-3.5" /> ตั้งค่า PIN ({cashiers.length})
            </Button>
          )}
        </div>
      </div>

      {/* ── Switch Cashier PIN Modal ── */}
      {switchOpen && (
        <ModalBackdrop onClose={() => setSwitchOpen(false)} labelledBy="cashier-switch-title">
          <div className="my-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <h3 id="cashier-switch-title" className="text-sm font-semibold text-foreground">
                สลับพนักงานรับเงิน (PIN)
              </h3>
              <button
                type="button"
                onClick={() => setSwitchOpen(false)}
                aria-label="ปิด"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleVerifyPin} className="space-y-4 p-4 text-xs">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">เลือกชื่อพนักงาน</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  {cashiers.map((c) => {
                    const active = selectedCashierId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedCashierId(c.id)}
                        className={`h-10 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                          active
                            ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                            : "border-border bg-background text-foreground hover:bg-muted"
                        }`}
                      >
                        {c.displayName}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cashier_pin_input" className="text-xs font-medium">
                  รหัส PIN 4–6 หลัก
                </Label>
                <Input
                  id="cashier_pin_input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={6}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ""))}
                  placeholder="••••"
                  className="h-11 bg-background text-center font-mono text-lg tracking-widest"
                  required
                />
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                {activeCashier ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isPending}
                    onClick={handleClear}
                    className="h-9 text-xs text-muted-foreground"
                  >
                    ใช้บัญชีหลัก
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="submit"
                  disabled={isPending || pinInput.length < 4}
                  className="h-9 bg-[#14532D] px-5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  {isPending ? "กำลังตรวจ..." : "ยืนยันสลับคน"}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {/* ── Manage Cashier PINs Modal (Admin Only) ── */}
      {manageOpen && isAdmin && (
        <ModalBackdrop onClose={() => setManageOpen(false)} labelledBy="cashier-manage-title">
          <div className="my-auto w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <h3 id="cashier-manage-title" className="text-sm font-semibold text-foreground">
                  ตั้งค่า PIN พนักงานหน้าเคาน์เตอร์
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  สลับชื่อผู้รับเงินบน POS และปิดกะได้ทันทีโดยไม่ต้องออกจากระบบ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                aria-label="ปิด"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <form onSubmit={handleUpsert} className="grid grid-cols-12 gap-2">
                <div className="col-span-6">
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="ชื่อเล่น (เช่น มิ้ว, เชียง, เจ)"
                    className="h-9 bg-background text-xs"
                    required
                  />
                </div>
                <div className="col-span-4">
                  <Input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ""))}
                    placeholder="PIN 4 หลัก"
                    className="h-9 bg-background font-mono text-xs"
                    required
                  />
                </div>
                <div className="col-span-2">
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="h-9 w-full bg-[#14532D] p-0 text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                    title="เพิ่ม / รีเซ็ต PIN"
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </form>

              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                {cashiers.length === 0 ? (
                  <div className="p-6 text-center text-muted-foreground">
                    ยังไม่มีรายชื่อ PIN พนักงาน — เพิ่มชื่อเล่นและ PIN 4 หลักด้านบนได้เลย
                  </div>
                ) : (
                  cashiers.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3.5 py-2.5">
                      <span className="font-semibold text-foreground">{c.displayName}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleDelete(c)}
                        className="h-7 w-7 p-0 text-muted-foreground hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </>
  );
}
