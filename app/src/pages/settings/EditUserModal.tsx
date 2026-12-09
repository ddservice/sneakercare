import { useState, type FormEvent } from 'react';
import type { Role } from '../../lib/types';
import { useUpdateUser, type UserRow } from '../../lib/queries/userMgmt';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function EditUserModal({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const toast = useToast();
  const update = useUpdateUser();
  const [fullname, setFullname] = useState(user.fullname || '');
  const [nickname, setNickname] = useState(user.nickname || '');
  const [role, setRole] = useState<Role>(user.role || 'manager');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullname.trim() || !nickname.trim()) { setError('กรุณากรอกชื่อ-นามสกุล และชื่อเรียกให้ครบ'); return; }
    try {
      await update.mutateAsync({ username: user.username, fullname: fullname.trim(), nickname: nickname.trim(), role });
      toast.success(`อัปเดตข้อมูล "${user.username}" แล้ว`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปเดตไม่สำเร็จ');
    }
  };

  return (
    <Modal title={`แก้ไขผู้ใช้ "${user.username}"`} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          ชื่อ-นามสกุล
          <input value={fullname} onChange={(e) => setFullname(e.target.value)} autoFocus />
        </label>
        <label>
          ชื่อเรียก
          <input value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </label>
        <label>
          สิทธิ์
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="manager">Manager (กรอกเฉพาะข้อมูลประจำวัน)</option>
            <option value="co-admin">Co-Admin (สิทธิ์เต็ม ยกเว้นจัดการผู้ใช้และสิทธิ์)</option>
            <option value="admin">Admin (สิทธิ์สูงสุดทั้งหมด)</option>
            {role === 'staff' && <option value="staff">Staff (ค่าเก่า — แนะนำเปลี่ยนเป็น Manager)</option>}
          </select>
        </label>
        {error && <StatusBanner kind="err">{error}</StatusBanner>}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={update.isPending}>
            {update.isPending ? 'กำลังบันทึก...' : 'บันทึก'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
