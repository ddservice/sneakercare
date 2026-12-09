import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { EMAIL_DOMAIN, useAuth } from '../lib/AuthContext';
import { supabase } from '../lib/supabase';
import { IconBrandMark } from '../components/Icons';
import { StatusBanner } from '../components/ui/Primitives';

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [username, setUsername] = useState('');
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim()) { setStatus({ text: 'กรุณากรอกชื่อผู้ใช้', ok: false }); return; }
    setBusy(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(username.trim() + EMAIL_DOMAIN, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setStatus({ text: 'ถ้าชื่อผู้ใช้นี้มีในระบบ จะมีอีเมลลิงก์ตั้งรหัสผ่านใหม่ส่งไปแล้ว', ok: true });
    } catch (err) {
      setStatus({ text: 'ข้อผิดพลาด: ' + (err instanceof Error ? err.message : 'ส่งไม่สำเร็จ'), ok: false });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="login-card" onSubmit={submit}>
      <div className="flex items-center gap-2.5 mb-5">
        <IconBrandMark width={32} height={32} className="text-[var(--primary)]" />
        <div>
          <h1 className="text-lg">ลืมรหัสผ่าน</h1>
          <p className="helper-text">ระบุชื่อผู้ใช้เพื่อรับลิงก์ตั้งรหัสผ่านใหม่</p>
        </div>
      </div>

      <label>
        ชื่อผู้ใช้
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus />
      </label>

      {status && <StatusBanner kind={status.ok ? 'ok' : 'err'}>{status.text}</StatusBanner>}

      <div className="flex flex-col gap-2 mt-4">
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? 'กำลังส่ง...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
        </button>
        <button type="button" onClick={onBack} className="btn btn-ghost w-full">
          กลับไปหน้าเข้าสู่ระบบ
        </button>
      </div>
    </form>
  );
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showForgot, setShowForgot] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      setError('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await login(username, password);
      navigate('/', { replace: true });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'เชื่อมต่อไม่ได้';
      setError(message.includes('Invalid') ? 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' : message);
    } finally {
      setBusy(false);
    }
  };

  if (showForgot) {
    return (
      <div className="login-screen">
        <ForgotPasswordForm onBack={() => setShowForgot(false)} />
      </div>
    );
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={submit}>
        <div className="flex items-center gap-3 mb-6">
          <IconBrandMark width={36} height={36} className="text-[var(--primary)] shrink-0" />
          <div>
            <h1 className="text-xl leading-tight">DD Care Studio</h1>
            <p className="helper-text">ศูนย์ดูแลรองเท้า กระเป๋า และแบรนด์เนม</p>
          </div>
        </div>

        <label>
          ชื่อผู้ใช้
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoFocus
          />
        </label>
        <label>
          รหัสผ่าน
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <div className="flex flex-col gap-2 mt-4">
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy ? 'กำลังตรวจสอบ...' : 'เข้าสู่ระบบ'}
          </button>
          <button
            type="button"
            onClick={() => setShowForgot(true)}
            className="btn btn-ghost btn-sm w-full"
          >
            ลืมรหัสผ่าน?
          </button>
        </div>
      </form>
    </div>
  );
}
