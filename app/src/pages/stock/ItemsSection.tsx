import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { canManageStock } from '../../lib/types';
import { useUiVisible } from '../../lib/queries/uiPermissions';
import { type Item, useItemStock, useItems } from '../../lib/queries/items';
import { useSuppliers } from '../../lib/queries/suppliers';
import ItemModal from './ItemModal';
import DeleteItemModal from './DeleteItemModal';
import ItemsTable from './ItemsTable';
import StockStatusTable from './StockStatusTable';
import { SkeletonRows } from '../../components/Skeleton';
import { IconPlus } from '../../components/Icons';

export default function ItemsSection() {
  const { auth } = useAuth();
  const canSee = useUiVisible();
  const { data: items, isLoading: itemsLoading } = useItems();
  const { data: stock, isLoading: stockLoading } = useItemStock();
  const { data: suppliers } = useSuppliers();

  const [editModal, setEditModal] = useState<{ open: boolean; item: Item | null }>({ open: false, item: null });
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);

  const showItemsCatalog = canSee('inv_card_items', canManageStock(auth?.role));

  return (
    <>
      <div className="card">
        <div className="card-head">
          <h2>สถานะสต๊อกปัจจุบัน</h2>
          {stock && (
            <span className="text-xs font-medium text-[var(--muted)] num">{stock.length} รายการ</span>
          )}
        </div>
        {stockLoading ? <SkeletonRows rows={5} /> : <StockStatusTable stock={stock ?? []} />}
      </div>

      {showItemsCatalog && (
        <div className="card section-gap">
          <div className="card-head">
            <h2>แคตตาล็อกสินค้าในคลัง</h2>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setEditModal({ open: true, item: null })}
            >
              <IconPlus width={15} height={15} />
              <span>เพิ่มสินค้าใหม่</span>
            </button>
          </div>
          {itemsLoading ? (
            <SkeletonRows rows={5} />
          ) : (
            <ItemsTable
              items={items ?? []}
              onEdit={(item) => setEditModal({ open: true, item })}
              onDelete={(item) => setDeleteTarget(item)}
            />
          )}
        </div>
      )}

      {editModal.open && (
        <ItemModal
          item={editModal.item}
          suppliers={suppliers ?? []}
          existingCategories={[...new Set((items ?? []).map((i) => i.category).filter(Boolean))]}
          onClose={() => setEditModal({ open: false, item: null })}
        />
      )}
      {deleteTarget && <DeleteItemModal item={deleteTarget} onClose={() => setDeleteTarget(null)} />}
    </>
  );
}
