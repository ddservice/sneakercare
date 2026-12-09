import { useState } from 'react';
import { countItemTransactions, useDeleteItem, type Item } from '../../lib/queries/items';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function DeleteItemModal({ item, onClose }: { item: Item; onClose: () => void }) {
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const del = useDeleteItem();

  const confirmDelete = async () => {
    try {
      const count = await countItemTransactions(item.id);
      if (count > 0) {
        setError(
          `ลบสินค้า "${item.name}" ไม่ได้ เพราะมีประวัติการเคลื่อนไหวสต๊อกอยู่แล้ว ${count} รายการ ` +
          `— กรุณาใช้ "ปิดใช้งาน" แทนเพื่อเก็บ audit trail ย้อนหลัง`,
        );
        return;
      }
      await del.mutateAsync(item.id);
      toast.success(`ลบสินค้า "${item.name}" ถาวรแล้ว`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบไม่สำเร็จ');
    }
  };

  const match = typed === item.name;

  return (
    <Modal title="ลบสินค้าถาวร" onClose={onClose}>
      <p className="text-sm text-[var(--muted)] leading-relaxed mt-0 mb-3">
        พิมพ์ชื่อสินค้า <strong className="text-[var(--text)]">{item.name}</strong> ให้ตรงเพื่อยืนยันการลบถาวร
        (ทำได้เฉพาะสินค้าที่ไม่เคยมีการเคลื่อนไหวสต๊อก)
      </p>
      <label>
        ชื่อสินค้า
        <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
      </label>
      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn btn-danger w-full sm:w-auto" disabled={!match || del.isPending} onClick={confirmDelete}>
          {del.isPending ? 'กำลังลบ...' : 'ลบถาวร'}
        </button>
      </div>
    </Modal>
  );
}
