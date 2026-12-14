import { AuthGate } from "./auth-gate";
import { BrandMark } from "@/components/brand-mark";

export default function LoginPage() {
  return (
    <main className="flex min-h-svh w-full flex-col items-center justify-center bg-[#F7F6F2] p-5 text-[#1C1917] dark:bg-[#111312] dark:text-[#F5F5F0]">
      <div className="w-full max-w-sm">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandMark size="lg" className="mb-3.5" />
          <p className="text-base font-semibold tracking-tight text-foreground">
            DD Care Studio
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            ระบบบริหารงานดูแลรองเท้า สปากระเป๋า หมวก และแบรนด์เนม
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6 shadow-[0_4px_20px_rgba(28,25,23,0.05)] sm:p-7">
          <div className="mb-6 space-y-1">
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              เข้าสู่ระบบ
            </h1>
            <p className="text-xs text-muted-foreground">
              ลงชื่อเข้าใช้ด้วยบัญชีพนักงานหรือผู้ดูแลร้าน
            </p>
          </div>
          <AuthGate />
        </div>
      </div>
    </main>
  );
}
