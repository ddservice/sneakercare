import { useEffect, useState } from 'react';
import { UI_PERM_FEATURES, useSaveUiPermissions, useUiPermissions, type PermRole } from '../../lib/queries/uiPermissions';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

type Grid = Record<string, { coAdmin: boolean; manager: boolean }>;

function Switch({
  checked,
  label,
  disabled,
  onChange,
}: {
  checked: boolean;
  label: string;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className="toggle-switch"
      onClick={onChange}
    >
      <span className="toggle-thumb" />
    </button>
  );
}

export default function RolePermissionsSection() {
  const toast = useToast();
  const { data, isLoading } = useUiPermissions();
  const save = useSaveUiPermissions();
  const [grid, setGrid] = useState<Grid>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const next: Grid = {};
    UI_PERM_FEATURES.forEach((f) => {
      next[f.key] = { coAdmin: data.get(`co-admin:${f.key}`) ?? false, manager: data.get(`manager:${f.key}`) ?? false };
    });
    setGrid(next);
  }, [data]);

  const toggle = (key: string, role: 'coAdmin' | 'manager') => {
    setGrid((prev) => ({ ...prev, [key]: { ...prev[key], [role]: !prev[key]?.[role] } }));
  };

  const submit = async () => {
    setError(null);
    const rows: { role: PermRole; feature_key: string; visible: boolean }[] = [];
    UI_PERM_FEATURES.forEach((f) => {
      rows.push({ role: 'co-admin', feature_key: f.key, visible: !!grid[f.key]?.coAdmin });
      rows.push({ role: 'manager', feature_key: f.key, visible: !!grid[f.key]?.manager });
    });
    try {
      await save.mutateAsync(rows);
      toast.success('บันทึกสิทธิ์การมองเห็นเมนูเรียบร้อย');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  if (isLoading) return <div className="card"><SkeletonRows rows={6} /></div>;

  return (
    <div className="card max-w-3xl">
      <h2 className="mb-1">สิทธิ์การมองเห็นเมนู (Role Permissions)</h2>
      <p className="helper-text mb-4">
        Admin เห็นทุกเมนูเสมอ — ตารางนี้ควบคุมการแสดงเมนูของ Co-Admin และ Manager ส่วนสิทธิ์อ่าน/เขียนจริงบังคับด้วย RLS ที่ฐานข้อมูล
      </p>

      {/* Desktop Table */}
      <div className="hidden sm:block table-scroll mb-4">
        <table className="data-table">
          <thead>
            <tr>
              <th>เมนู / ฟีเจอร์</th>
              <th style={{ width: 120, textAlign: 'center' }}>Co-Admin</th>
              <th style={{ width: 120, textAlign: 'center' }}>Manager</th>
            </tr>
          </thead>
          <tbody>
            {UI_PERM_FEATURES.map((f) => {
              const lockedAdmin = f.key === 'card_user_mgmt';
              return (
                <tr key={f.key}>
                  <td>
                    <span className="font-medium">{f.label}</span>
                    {lockedAdmin && <span className="badge badge-amber ml-2">เฉพาะ Admin</span>}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <Switch
                      checked={!lockedAdmin && !!grid[f.key]?.coAdmin}
                      label={`${f.label} สำหรับ Co-Admin`}
                      disabled={lockedAdmin}
                      onChange={() => toggle(f.key, 'coAdmin')}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <Switch
                      checked={!lockedAdmin && !!grid[f.key]?.manager}
                      label={`${f.label} สำหรับ Manager`}
                      disabled={lockedAdmin}
                      onChange={() => toggle(f.key, 'manager')}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="sm:hidden mobile-list mb-4">
        {UI_PERM_FEATURES.map((f) => {
          const lockedAdmin = f.key === 'card_user_mgmt';
          return (
            <div key={f.key} className="mobile-row-card">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="font-semibold text-sm">{f.label}</span>
                {lockedAdmin && <span className="badge badge-amber">เฉพาะ Admin</span>}
              </div>
              <div className="flex items-center justify-between gap-4 pt-2 border-t border-[var(--border)]">
                <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                  <span>Co-Admin</span>
                  <Switch
                    checked={!lockedAdmin && !!grid[f.key]?.coAdmin}
                    label={`${f.label} สำหรับ Co-Admin`}
                    disabled={lockedAdmin}
                    onChange={() => toggle(f.key, 'coAdmin')}
                  />
                </div>
                <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                  <span>Manager</span>
                  <Switch
                    checked={!lockedAdmin && !!grid[f.key]?.manager}
                    label={`${f.label} สำหรับ Manager`}
                    disabled={lockedAdmin}
                    onChange={() => toggle(f.key, 'manager')}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
        {save.isPending ? 'กำลังบันทึก...' : 'บันทึกสิทธิ์'}
      </button>
    </div>
  );
}
