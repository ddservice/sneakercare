import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { canManageStock } from '../lib/types';
import { useUiVisible } from '../lib/queries/uiPermissions';
import { useTheme } from '../lib/useTheme';
import Modal from './ui/Modal';
import {
  IconBrandMark,
  IconLogout,
  IconMoon,
  IconMore,
  IconOpex,
  IconOverview,
  IconSales,
  IconSettings,
  IconStats,
  IconStock,
  IconSun,
} from './Icons';

const ALL_TABS = [
  { path: '/', label: 'ภาพรวม', shortLabel: 'ภาพรวม', Icon: IconOverview, managerOnly: false },
  { path: '/sales', label: 'งานบริการ / ยอดขาย', shortLabel: 'ยอดขาย', Icon: IconSales, managerOnly: false },
  { path: '/stock', label: 'คลังสินค้า', shortLabel: 'คลัง', Icon: IconStock, managerOnly: false },
  { path: '/opex', label: 'ค่าใช้จ่าย & พนักงาน', shortLabel: 'รายจ่าย', Icon: IconOpex, managerOnly: true },
  { path: '/stats', label: 'สถิติและรายงาน', shortLabel: 'สถิติ', Icon: IconStats, managerOnly: false },
  { path: '/settings', label: 'ตั้งค่าระบบ', shortLabel: 'ตั้งค่า', Icon: IconSettings, managerOnly: true },
];

export default function Layout() {
  const { auth, logout } = useAuth();
  const canSee = useUiVisible();
  const navigate = useNavigate();
  const location = useLocation();
  const { theme, toggle: toggleTheme } = useTheme();
  const [moreOpen, setMoreOpen] = useState(false);

  const isManager = canManageStock(auth?.role);
  const canSeeSettings = canSee('tab_settings', isManager);
  const visibleTabs = ALL_TABS.filter((t) => {
    if (t.path === '/settings') return canSeeSettings;
    return !t.managerOnly || isManager;
  });

  // Mobile bottom nav: ถ้ามี >4 แท็บ แสดง 4 แท็บหลัก + ปุ่ม "เพิ่มเติม"
  const hasOverflow = visibleTabs.length > 4;
  const primaryMobileTabs = hasOverflow ? visibleTabs.slice(0, 4) : visibleTabs;
  const overflowMobileTabs = hasOverflow ? visibleTabs.slice(4) : [];
  const overflowActive = overflowMobileTabs.some((t) => location.pathname === t.path);

  const currentTab = visibleTabs.find((t) =>
    t.path === '/' ? location.pathname === '/' : location.pathname.startsWith(t.path),
  );

  const roleLabel = auth?.role === 'admin' ? 'Admin' : auth?.role === 'co-admin' ? 'Co-Admin' : 'Manager';
  const roleClass = auth?.role === 'admin' ? ' admin' : auth?.role === 'co-admin' ? ' co-admin' : '';

  const doLogout = async () => {
    setMoreOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      {/* Desktop Fixed Sidebar (>= 1024px) */}
      <aside className="app-sidebar" aria-label="เมนูหลัก">
        <div className="flex items-center gap-2.5 px-2 pb-5 mb-2 border-b border-[var(--border)]">
          <IconBrandMark width={30} height={30} className="text-[var(--primary)] shrink-0" />
          <div className="min-w-0">
            <div className="font-bold text-[15px] leading-tight tracking-tight truncate">DD Care Studio</div>
            <div className="text-[11px] text-[var(--muted)] truncate">รองเท้า · กระเป๋า · แบรนด์เนม</div>
          </div>
        </div>

        <nav className="flex flex-col gap-1 flex-1 overflow-y-auto py-1">
          {visibleTabs.map((t) => (
            <NavLink
              key={t.path}
              to={t.path}
              end={t.path === '/'}
              className={({ isActive }) => `sidebar-nav-link${isActive ? ' active' : ''}`}
            >
              <t.Icon width={18} height={18} className="shrink-0" />
              <span className="truncate">{t.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="pt-3 mt-3 border-t border-[var(--border)] flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 px-2">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{auth?.displayName}</div>
              <span className={`role-chip mt-1${roleClass}`}>{roleLabel}</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-icon shrink-0"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
              title={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
            >
              {theme === 'dark' ? <IconSun width={17} height={17} /> : <IconMoon width={17} height={17} />}
            </button>
          </div>
          <button type="button" className="btn btn-ghost btn-sm w-full justify-start text-[var(--muted)]" onClick={doLogout}>
            <IconLogout width={16} height={16} />
            <span>ออกจากระบบ</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="app-main-wrap">
        {/* Mobile & Tablet Sticky Header (< 1024px) */}
        <header className="mobile-topbar">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconBrandMark width={28} height={28} className="text-[var(--primary)] shrink-0" />
            <div className="min-w-0">
              <div className="font-bold text-[15px] leading-tight truncate">{currentTab?.label || 'DD Care Studio'}</div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'}
            >
              {theme === 'dark' ? <IconSun width={18} height={18} /> : <IconMoon width={18} height={18} />}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setMoreOpen(true)}
              aria-label="ข้อมูลบัญชีและเมนูเพิ่มเติม"
            >
              <span className="max-w-[92px] truncate">{auth?.displayName}</span>
            </button>
          </div>
        </header>

        <main className="app-content">
          <Outlet />
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (< 1024px) */}
      <nav className="mobile-bottom-nav" aria-label="แถบนำทางหลัก">
        {primaryMobileTabs.map((t) => (
          <NavLink
            key={t.path}
            to={t.path}
            end={t.path === '/'}
            className={({ isActive }) => `bottom-nav-item${isActive ? ' active' : ''}`}
          >
            <span className="bottom-nav-pill">
              <t.Icon width={20} height={20} />
            </span>
            <span>{t.shortLabel}</span>
          </NavLink>
        ))}
        {overflowMobileTabs.length > 0 && (
          <button
            type="button"
            className={`bottom-nav-item${overflowActive || moreOpen ? ' active' : ''}`}
            onClick={() => setMoreOpen(true)}
            aria-label="เมนูเพิ่มเติม"
          >
            <span className="bottom-nav-pill">
              <IconMore width={20} height={20} />
            </span>
            <span>เพิ่มเติม</span>
          </button>
        )}
      </nav>

      {/* Mobile Account & Overflow Sheet */}
      {moreOpen && (
        <Modal title="เมนูและบัญชีผู้ใช้" onClose={() => setMoreOpen(false)}>
          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[var(--surface-alt)] border border-[var(--border)] mb-4">
            <div className="min-w-0">
              <div className="font-semibold text-[15px] truncate">{auth?.displayName}</div>
              <div className="text-xs text-[var(--muted)] truncate">@{auth?.username}</div>
            </div>
            <span className={`role-chip${roleClass}`}>{roleLabel}</span>
          </div>

          {overflowMobileTabs.length > 0 && (
            <div className="flex flex-col gap-1.5 mb-4">
              {overflowMobileTabs.map((t) => (
                <button
                  key={t.path}
                  type="button"
                  className={`btn w-full justify-start ${location.pathname === t.path ? 'btn-soft' : 'btn-secondary'}`}
                  onClick={() => {
                    setMoreOpen(false);
                    navigate(t.path);
                  }}
                >
                  <t.Icon width={18} height={18} />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              className="btn btn-secondary w-full justify-start"
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <IconSun width={18} height={18} /> : <IconMoon width={18} height={18} />}
              <span>{theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}</span>
            </button>
            <button
              type="button"
              className="btn btn-danger-soft w-full justify-start"
              onClick={doLogout}
            >
              <IconLogout width={18} height={18} />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
