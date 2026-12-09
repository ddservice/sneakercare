import { useState } from 'react';
import { type Supplier, useSuppliers, useToggleSupplierActive } from '../../lib/queries/suppliers';
import SupplierModal from './SupplierModal';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState } from '../../components/ui/Primitives';
import { IconPlus } from '../../components/Icons';

export default function SuppliersSection() {
  const { data: suppliers, isLoading } = useSuppliers();
  const toggleActive = useToggleSupplierActive();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);

  const openNew = () => { setEditing(null); setModalOpen(true); };
  const openEdit = (s: Supplier) => { setEditing(s); setModalOpen(true); };

  return (
    <div className="card">
      <div className="card-head">
        <h2>ซัพพลายเออร์ / ร้านค้าส่ง</h2>
        <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
          <IconPlus width={15} height={15} />
          <span>เพิ่ม Supplier</span>
        </button>
      </div>
      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : !suppliers?.length ? (
        <EmptyState title="ยังไม่มีข้อมูล Supplier" hint='กด "เพิ่ม Supplier" เพื่อเก็บรายชื่อร้านค้าสำหรับเทียบราคาซื้อ' />
      ) : (
        <>
          <div className="hidden md:block table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ชื่อร้านค้า / Supplier</th>
                  <th>เบอร์โทร</th>
                  <th>หมายเหตุ</th>
                  <th>สถานะ</th>
                  <th style={{ textAlign: 'right' }}>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td className="font-semibold">{s.name}</td>
                    <td className="num">{s.phone || '-'}</td>
                    <td className="text-xs text-[var(--muted)]">{s.note || '-'}</td>
                    <td>
                      <span className={'badge ' + (s.is_active ? 'badge-green' : 'badge-red')}>
                        {s.is_active ? 'ใช้งานอยู่' : 'ปิดใช้งาน'}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center justify-end gap-1.5">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(s)}>แก้ไข</button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => toggleActive.mutate({ id: s.id, nextActive: !s.is_active })}
                        >
                          {s.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="md:hidden mobile-list">
            {suppliers.map((s) => (
              <div key={s.id} className="mobile-row-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold text-[15px]">{s.name}</div>
                  <span className={'badge ' + (s.is_active ? 'badge-green' : 'badge-red')}>
                    {s.is_active ? 'ใช้งานอยู่' : 'ปิดใช้งาน'}
                  </span>
                </div>
                {s.phone && <div className="text-xs text-[var(--muted)] mt-1 num">โทร: {s.phone}</div>}
                {s.note && <div className="text-xs text-[var(--muted)] mt-1">{s.note}</div>}
                <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-[var(--border)]">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => openEdit(s)}>แก้ไข</button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => toggleActive.mutate({ id: s.id, nextActive: !s.is_active })}
                  >
                    {s.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {modalOpen && <SupplierModal supplier={editing} onClose={() => setModalOpen(false)} />}
    </div>
  );
}
