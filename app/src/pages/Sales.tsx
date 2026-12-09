import { PageHeader } from '../components/ui/Primitives';
import SaleEntryForm from './sales/SaleEntryForm';
import SaleHistoryList from './sales/SaleHistoryList';

export default function Sales() {
  return (
    <div>
      <PageHeader
        title="งานบริการและยอดขาย"
        subtitle="บันทึกรองเท้า สปากระเป๋า ซ่อมกระเป๋า หมวก แบรนด์เนม และติดตามการรับชำระ"
      />
      <SaleEntryForm />
      <SaleHistoryList />
    </div>
  );
}
