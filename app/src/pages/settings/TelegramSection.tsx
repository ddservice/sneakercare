import { useEffect, useState } from 'react';
import { useSaveTelegramSettings, useTelegramSettings } from '../../lib/queries/telegram';
import { SkeletonRows } from '../../components/Skeleton';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function TelegramSection() {
  const toast = useToast();
  const { data, isLoading } = useTelegramSettings();
  const save = useSaveTelegramSettings();
  const [token, setToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data) setChatId(data.chatId);
  }, [data]);

  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync({ token, chatId });
      toast.success('บันทึกการตั้งค่า Telegram เรียบร้อย');
      setToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <div className="card max-w-xl">
      <h2 className="mb-3">แจ้งเตือนสต๊อกต่ำผ่าน Telegram</h2>
      {isLoading ? (
        <SkeletonRows rows={3} />
      ) : (
        <StatusBanner kind={data?.status.is_set ? 'ok' : 'warn'}>
          {data?.status.is_set
            ? `เชื่อมต่อ Bot Token แล้ว (ลงท้าย ****${data.status.value_suffix}) · อัปเดตล่าสุด ${data.status.updated_at ? new Date(data.status.updated_at).toLocaleString('th-TH') : '-'}`
            : 'ยังไม่ได้ตั้งค่า Bot Token'}
        </StatusBanner>
      )}
      <label>
        Bot Token (กรอกเฉพาะตอนต้องการเปลี่ยน — เว้นว่างไว้ถ้าไม่เปลี่ยน)
        <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ค่าเดิมถูกเก็บแบบ write-only ไม่แสดงกลับมา" />
      </label>
      <label>
        Chat ID กลุ่มแจ้งเตือน
        <input value={chatId} className="num" onChange={(e) => setChatId(e.target.value)} />
      </label>
      {error && <StatusBanner kind="err">{error}</StatusBanner>}
      <button type="button" className="btn btn-primary w-full sm:w-auto mt-1" onClick={submit} disabled={save.isPending}>
        {save.isPending ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า Telegram'}
      </button>
    </div>
  );
}
