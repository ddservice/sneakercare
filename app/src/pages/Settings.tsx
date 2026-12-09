import { lazy, Suspense, useState } from 'react';
import { useAuth } from '../lib/AuthContext';
import { canManageStock, isAdmin } from '../lib/types';
import { useUiVisible } from '../lib/queries/uiPermissions';
import SubTabs, { type SubTabDef } from '../components/SubTabs';
import { PageHeader, StatusBanner } from '../components/ui/Primitives';
import { SkeletonRows } from '../components/Skeleton';
import {
  IconBell, IconFile, IconHome, IconOpex, IconShield, IconStats, IconTrash, IconUsers,
} from '../components/Icons';
import BizProfileSection from './settings/BizProfileSection';
import SizePricesSection from './settings/SizePricesSection';
import TelegramSection from './settings/TelegramSection';
import RoomsConfigSection from './settings/RoomsConfigSection';
import RolePermissionsSection from './settings/RolePermissionsSection';
import DataPurgeSection from './settings/DataPurgeSection';
import UserManagementSection from './settings/UserManagementSection';

const ImportExportSection = lazy(() => import('./settings/ImportExportSection'));

type TabKey = 'biz' | 'prices' | 'telegram' | 'rooms' | 'purge' | 'import' | 'roles' | 'users';

export default function Settings() {
  const { auth } = useAuth();
  const canSee = useUiVisible();
  const isManager = canManageStock(auth?.role);
  const admin = isAdmin(auth?.role);
  const [tab, setTab] = useState<TabKey>('biz');

  const allowSettingsTab = canSee('tab_settings', isManager);
  if (!allowSettingsTab) {
    return (
      <div>
        <PageHeader title="ตั้งค่าระบบ" />
        <StatusBanner kind="info">บัญชีของคุณไม่มีสิทธิ์เข้าถึงหน้าตั้งค่าระบบ</StatusBanner>
      </div>
    );
  }

  const showTelegram = canSee('inv_card_settings', isManager);
  const showImport = canSee('card_data_import', isManager);
  const showPurge = canSee('card_data_purge', isManager);

  const tabs: SubTabDef<TabKey>[] = [
    { key: 'biz', label: 'ข้อมูลร้าน', Icon: IconHome },
    { key: 'prices', label: 'บริการ & ราคา', Icon: IconStats },
    ...(showTelegram ? [{ key: 'telegram' as const, label: 'Telegram', Icon: IconBell }] : []),
    { key: 'rooms', label: 'ห้องเช่า', Icon: IconOpex },
    ...(showImport ? [{ key: 'import' as const, label: 'นำเข้า Excel', Icon: IconFile }] : []),
    ...(showPurge ? [{ key: 'purge' as const, label: 'ล้างข้อมูล', Icon: IconTrash }] : []),
    // สองส่วนนี้ต้อง admin-only แบบ hardcode เสมอ ห้ามผ่านระบบ checkbox ui_permissions เด็ดขาด
    ...(admin ? [{ key: 'roles' as const, label: 'สิทธิ์เมนู', Icon: IconShield }] : []),
    ...(admin ? [{ key: 'users' as const, label: 'ผู้ใช้งาน', Icon: IconUsers }] : []),
  ];

  const activeTab = tabs.some((t) => t.key === tab) ? tab : 'biz';

  return (
    <div>
      <PageHeader
        title="ตั้งค่าระบบ"
        subtitle="จัดการโปรไฟล์ร้าน บริการและราคา การแจ้งเตือน และสิทธิ์การเข้าถึง"
      />
      <SubTabs tabs={tabs} active={activeTab} onChange={setTab} />
      {activeTab === 'biz' && <BizProfileSection />}
      {activeTab === 'prices' && <SizePricesSection />}
      {activeTab === 'telegram' && showTelegram && <TelegramSection />}
      {activeTab === 'rooms' && <RoomsConfigSection />}
      {activeTab === 'purge' && showPurge && <DataPurgeSection />}
      {activeTab === 'import' && showImport && (
        <Suspense fallback={<div className="card"><SkeletonRows rows={4} /></div>}>
          <ImportExportSection />
        </Suspense>
      )}
      {activeTab === 'roles' && admin && <RolePermissionsSection />}
      {activeTab === 'users' && admin && <UserManagementSection />}
    </div>
  );
}
