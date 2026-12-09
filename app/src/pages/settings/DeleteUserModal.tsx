import { useState } from 'react';
import { useDeleteUserProfile, type UserRow } from '../../lib/queries/userMgmt';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

/** ยืนยันแบบพิมพ์ username ตรงเป๊ะก่อนลบ — กันกดลบผิดพลาดแบบเหตุการณ์ milo (2026-07-11) */
export default function DeleteUserModal({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const toast = useToast();
  const del = useDeleteUserProfile();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');

  const match = typed.trim() === user.username;

  const confirmDelete = async () => {
    setError('');
    try {
      await del.mutateAsync(user.username);
      toast.success(`ลบโปรไฟล์ "${user.username}" สำเร็จ (อย่าลืมลบ Auth User ใน Supabase Dashboard เพิ่ม)`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบไม่สำเร็จ');
    }
  };

  return (
    <Modal title="ลบผู้ใช้งานระบบ" onClose={onClose}>
      <StatusBanner kind="warn">
        การลบโปรไฟล์ไม่สามารถย้อนกลับได้ และต้องไปลบ Auth User ใน Supabase Dashboard เพิ่มด้วย มิฉะนั้นยังล็อกอินได้
      </StatusBanner>
      <p className="text-sm text-[var(--muted)] leading-relaxed mt-0 mb-3">
        พิมพ์ชื่อผู้ใช้ <strong className="text-[var(--text)]">{user.username}</strong> ให้ตรงเพื่อยืนยันการลบ
      </p>
      <label>
        Username
        <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={user.username} autoFocus />
      </label>
      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn btn-danger w-full sm:w-auto" disabled={!match || del.isPending} onClick={confirmDelete}>
          {del.isPending ? 'กำลังลบ...' : 'ยืนยันลบผู้ใช้'}
        </button>
      </div>
    </Modal>
  );
}
