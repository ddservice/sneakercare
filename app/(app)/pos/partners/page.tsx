import { requireModuleView, requireProfile } from "@/lib/auth";
import { canWrite } from "@/lib/permissions";
import { fetchPartnerMonthlyReport } from "@/app/actions/partners";
import { PartnersClient } from "./partners-client";

export const dynamic = "force-dynamic";

function currentBangkokYm(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

export default async function DropoffPartnersPage({
  searchParams,
}: {
  searchParams: Promise<{ ym?: string }>;
}) {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const params = await searchParams;
  const ym =
    params.ym && /^\d{4}-\d{2}$/.test(params.ym) ? params.ym : currentBangkokYm();

  const report = await fetchPartnerMonthlyReport(ym);
  const canManagePartners =
    (profile.role === "admin" || profile.role === "super_admin") &&
    canWrite(profile.role, "pos", profile.module_permissions);
  const canRecordPayout =
    (profile.role === "admin" || profile.role === "super_admin") &&
    canWrite(profile.role, "expenses", profile.module_permissions);

  return (
    <PartnersClient
      initialReport={report}
      canManagePartners={canManagePartners}
      canRecordPayout={canRecordPayout}
    />
  );
}
