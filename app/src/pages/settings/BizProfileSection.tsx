import { useEffect, useState } from 'react';
import { useBizSettings, useSaveSettings } from '../../lib/queries/settings';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function BizProfileSection() {
  const toast = useToast();
  const { data, isLoading } = useBizSettings();
  const save = useSaveSettings();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [logoError, setLogoError] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setName(data.name); setPhone(data.phone); setAddress(data.address);
    setTaxId(data.tax_id); setLogoUrl(data.logo_url);
  }, [data]);

  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync({ name, phone, address, tax_id: taxId, logo_url: logoUrl });
      toast.success('บันทึกโปรไฟล์ร้านค้าเรียบร้อย');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  if (isLoading) return <div className="card"><SkeletonRows rows={5} /></div>;

  return (
    <div className="card max-w-2xl">
      <h2 className="mb-4">โปรไฟล์ร้านค้า</h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label>
          ชื่อร้าน
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          เบอร์โทร
          <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </label>
      </div>
      <label>
        ที่อยู่ร้าน
        <input value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <label>
        เลขประจำตัวผู้เสียภาษี
        <input value={taxId} className="num" onChange={(e) => setTaxId(e.target.value)} />
      </label>
      <label>
        URL โลโก้ร้าน (ใช้บนสลิปเงินเดือน)
        <input value={logoUrl} onChange={(e) => { setLogoUrl(e.target.value); setLogoError(false); }} />
      </label>
      {logoUrl.startsWith('http') && (
        logoError ? (
          <StatusBanner kind="err">โหลดรูปโลโก้ไม่สำเร็จ กรุณาตรวจสอบ URL อีกครั้ง</StatusBanner>
        ) : (
          <div className="sub-panel inline-block mb-4">
            <img src={logoUrl} alt="โลโก้ร้าน" className="h-16 object-contain" onError={() => setLogoError(true)} />
          </div>
        )
      )}
      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <div>
        <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกโปรไฟล์ร้าน'}
        </button>
      </div>
    </div>
  );
}
