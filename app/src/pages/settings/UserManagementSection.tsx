import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import type { Role } from '../../lib/types';
import { useCreateUser, useUsers, type UserRow } from '../../lib/queries/userMgmt';
import EditUserModal from './EditUserModal';
import DeleteUserModal from './DeleteUserModal';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState, StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', 'co-admin': 'Co-Admin' };

export default function UserManagementSection() {
  const { auth } = useAuth();
  const toast = useToast();
  const { data: users, isLoading } = useUsers();
  const createUser = useCreateUser();

  const [editing, setEditing] = useState<UserRow | null>(null);
  const [deleting, setDeleting] = useState<UserRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [username, setUsername] = useState('');
  const [fullname, setFullname] = useState('');
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('manager');

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username || !fullname || !nickname || !password) {
      setError('กรุณากรอกข้อมูลให้ครบถ้วน');
      return;
    }
    if (password.length < 6) {
      setError('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
      return;
    }
    try {
      await createUser.mutateAsync({ username, fullname, nickname, password, role });
      toast.success(`สร้างบัญชี "${username}" เรียบร้อย`);
      setUsername(''); setFullname(''); setNickname(''); setPassword(''); setRole('manager');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'สร้างไม่สำเร็จ');
    }
  };

  const resetPassword = (u: string) => {
    toast.info(`กรุณา Reset Password ของ "${u}" ใน Supabase Dashboard → Authentication → Users`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="card">
        <div className="card-head">
          <h2>ผู้ใช้งานในระบบ</h2>
          {users && <span className="text-xs text-[var(--muted)] num">{users.length} บัญชี</span>}
        </div>

        {isLoading ? (
          <SkeletonRows rows={4} />
        ) : !users?.length ? (
          <EmptyState title="ไม่พบข้อมูลผู้ใช้งาน" />
        ) : (
          <>
            <div className="hidden md:block table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Username</th>
                    <th>ชื่อ-นามสกุล</th>
                    <th>ชื่อเรียก</th>
                    <th>สิทธิ์</th>
                    <th style={{ textAlign: 'right' }}>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.username}>
                      <td className="font-semibold">{u.username}</td>
                      <td>{u.fullname || '-'}</td>
                      <td>{u.nickname || '-'}</td>
                      <td>
                        <span className={'role-chip' + (u.role === 'admin' ? ' admin' : u.role === 'co-admin' ? ' co-admin' : '')}>
                          {ROLE_LABEL[u.role] || 'Manager'}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(u)}>แก้ไข</button>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => resetPassword(u.username)}>รีเซ็ตรหัส</button>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            onClick={() => setDeleting(u)}
                            disabled={u.username === auth?.username}
                          >
                            ลบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden mobile-list">
              {users.map((u) => (
                <div key={u.username} className="mobile-row-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[15px]">{u.fullname || u.username}</div>
                      <div className="text-xs text-[var(--muted)] mt-0.5">
                        @{u.username}{u.nickname ? ` · ${u.nickname}` : ''}
                      </div>
                    </div>
                    <span className={'role-chip shrink-0' + (u.role === 'admin' ? ' admin' : u.role === 'co-admin' ? ' co-admin' : '')}>
                      {ROLE_LABEL[u.role] || 'Manager'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 mt-3 pt-2.5 border-t border-[var(--border)]">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(u)}>แก้ไข</button>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => resetPassword(u.username)}>รีเซ็ตรหัส</button>
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      onClick={() => setDeleting(u)}
                      disabled={u.username === auth?.username}
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="card max-w-2xl">
        <h2 className="mb-4">เพิ่มผู้ใช้ใหม่</h2>
        <form onSubmit={submitCreate}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label>
              Username
              <input value={username} onChange={(e) => setUsername(e.target.value)} />
            </label>
            <label>
              รหัสผ่าน (อย่างน้อย 6 ตัวอักษร)
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label>
              ชื่อ-นามสกุล
              <input value={fullname} onChange={(e) => setFullname(e.target.value)} />
            </label>
            <label>
              ชื่อเรียก
              <input value={nickname} onChange={(e) => setNickname(e.target.value)} />
            </label>
          </div>
          <label>
            ระดับสิทธิ์
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="manager">Manager (กรอกเฉพาะข้อมูลประจำวัน)</option>
              <option value="co-admin">Co-Admin (สิทธิ์เต็ม ยกเว้นจัดการผู้ใช้และสิทธิ์)</option>
              <option value="admin">Admin (สิทธิ์สูงสุดทั้งหมด)</option>
            </select>
          </label>
          {error && <StatusBanner kind="err">{error}</StatusBanner>}
          <button type="submit" className="btn btn-primary w-full sm:w-auto mt-1" disabled={createUser.isPending}>
            {createUser.isPending ? 'กำลังสร้าง...' : 'สร้างผู้ใช้ใหม่'}
          </button>
        </form>
      </div>

      {editing && <EditUserModal user={editing} onClose={() => setEditing(null)} />}
      {deleting && <DeleteUserModal user={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
