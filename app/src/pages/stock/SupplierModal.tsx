import { useState, type FormEvent } from 'react';
import { type Supplier, useSaveSupplier } from '../../lib/queries/suppliers';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function SupplierModal({
  supplier,
  onClose,
  onSaved,
}: {
  supplier: Supplier | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(supplier?.name ?? '');
  const [phone, setPhone] = useState(supplier?.phone ?? '');
  const [note, setNote] = useState(supplier?.note ?? '');
  const [error, setError] = useState('');
  const save = useSaveSupplier();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('กรุณากรอกชื่อ Supplier'); return; }
    try {
      const saved = await save.mutateAsync({
        id: supplier?.id ?? null,
        payload: { name: name.trim(), phone: phone.trim() || null, note: note.trim() || null },
      });
      const newId = supplier?.id ?? (saved as { id: string } | null)?.id;
      if (!supplier && newId && onSaved) onSaved(newId);
      toast.success(supplier ? 'แก้ไข Supplier แล้ว' : 'เพิ่ม Supplier ใหม่เรียบร้อย');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <Modal title={supplier ? 'แก้ไข Supplier' : 'เพิ่ม Supplier ใหม่'} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          ชื่อ Supplier
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label>
          เบอร์โทร
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
        <label>
          หมายเหตุ
          <textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && <StatusBanner kind="err">{error}</StatusBanner>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={save.isPending}>
            {save.isPending ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
