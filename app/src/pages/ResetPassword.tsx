import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { IconBrandMark } from '../components/Icons';
import { StatusBanner } from '../components/ui/Primitives';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setReady(true);
    });
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) setReady(true);
    });
    return () => subscription.unsubscribe();
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) { setStatus({ text: 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร', ok: false }); return; }
    if (password !== confirm) { setStatus({ text: 'รหัสผ่านไม่ตรงกัน', ok: false }); return; }
    setBusy(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setStatus({ text: 'ตั้งรหัสผ่านใหม่สำเร็จ กำลังพาไปหน้าเข้าสู่ระบบ...', ok: true });
      await supabase.auth.signOut();
      setTimeout(() => navigate('/login', { replace: true }), 2000);
    } catch (err) {
      setStatus({ text: 'ข้อผิดพลาด: ' + (err instanceof Error ? err.message : 'ไม่สำเร็จ'), ok: false });
    } finally {
      setBusy(false);
    }
  };

  if (!ready) {
    return (
      <div className="login-screen">
        <div className="login-card">
          <div className="flex items-center gap-2.5 mb-4">
            <IconBrandMark width={32} height={32} className="text-[var(--primary)]" />
            <h1 className="text-lg">ตั้งรหัสผ่านใหม่</h1>
          </div>
          <p className="helper-text">
            กำลังตรวจสอบลิงก์... ถ้าค้างนานเกินไป ลิงก์อาจหมดอายุหรือเปิดมาไม่ถูกทาง กรุณาขอลิงก์ใหม่จากหน้าเข้าสู่ระบบ
          </p>
          <button type="button" className="btn btn-secondary w-full mt-4" onClick={() => navigate('/login')}>
            กลับไปหน้าเข้าสู่ระบบ
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div className="flex items-center gap-2.5 mb-5">
          <IconBrandMark width={32} height={32} className="text-[var(--primary)]" />
          <h1 className="text-lg">ตั้งรหัสผ่านใหม่</h1>
        </div>
        <label>
          รหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </label>
        <label>
          ยืนยันรหัสผ่านใหม่
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {status && <StatusBanner kind={status.ok ? 'ok' : 'err'}>{status.text}</StatusBanner>}
        <button type="submit" className="btn btn-primary w-full mt-2" disabled={busy}>
          {busy ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่'}
        </button>
      </form>
    </div>
  );
}
