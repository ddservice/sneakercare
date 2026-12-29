import { NextRequest, NextResponse } from "next/server";
import { isNextRedirectError, requireProfile } from "@/lib/auth";
import { getActiveBranches } from "@/lib/branch";
import { canView } from "@/lib/permissions";
import { isValidPrivateAssetPath, PRIVATE_ASSETS_BUCKET } from "@/lib/private-assets";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

function contentTypeFromPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

/**
 * เสิร์ฟไฟล์ส่วนตัว (สลิปโอนเงิน, ใบเสร็จซื้อเข้า, ลายเซ็น, ตราประทับ) จาก bucket `shop-private`
 * บังคับล็อกอิน + ตรวจสิทธิ์ tenant/สาขา + ตรวจสิทธิ์เมนูรายโมดูลทุกครั้ง
 */
export async function GET(request: NextRequest) {
  let profile;
  try {
    profile = await requireProfile();
  } catch (err) {
    if (isNextRedirectError(err)) {
      return new NextResponse("Unauthorized", { status: 401 });
    }
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const rawPath = (request.nextUrl.searchParams.get("path") ?? "").trim();
  if (!isValidPrivateAssetPath(rawPath)) {
    return new NextResponse("Invalid path", { status: 400 });
  }

  const segments = rawPath.split("/");
  const targetTenantId = segments[0];
  const category = segments[1];
  const subFolder = segments[2] ?? "";

  if (profile.role !== "super_admin" && profile.tenant_id !== targetTenantId) {
    const branches = await getActiveBranches();
    const allowedTenants = new Set(branches.map((b) => b.tenant_id).filter(Boolean));
    if (!allowedTenants.has(targetTenantId)) {
      return new NextResponse("Forbidden", { status: 403 });
    }
  }

  let permitted = false;
  if (profile.role === "super_admin") {
    permitted = true;
  } else if (category === "slips" && subFolder === "purchases") {
    permitted =
      canView(profile.role, "stock-in", profile.module_permissions) ||
      canView(profile.role, "purchase-history", profile.module_permissions);
  } else if (category === "slips" && subFolder === "expenses") {
    permitted = canView(profile.role, "expenses", profile.module_permissions);
  } else if (category === "slips" && subFolder === "petty-cash") {
    permitted =
      canView(profile.role, "pos", profile.module_permissions) ||
      canView(profile.role, "expenses", profile.module_permissions);
  } else if (category === "slips" && subFolder === "capital") {
    permitted =
      profile.role === "admin" &&
      canView(profile.role, "inventory", profile.module_permissions);
  } else if (category === "assets") {
    // ลายเซ็นผู้มีอำนาจและตราประทับบริษัท (50 ทวิ / ใบกำกับ) ห้ามพนักงานหน้าร้าน (staff) ดาวน์โหลด
    if (subFolder === "signature" || subFolder === "stamp") {
      permitted =
        profile.role === "admin" ||
        canView(profile.role, "settings", profile.module_permissions) ||
        canView(profile.role, "tax-filing", profile.module_permissions) ||
        canView(profile.role, "invoicing", profile.module_permissions);
    } else {
      permitted =
        canView(profile.role, "settings", profile.module_permissions) ||
        canView(profile.role, "tax-filing", profile.module_permissions) ||
        canView(profile.role, "invoicing", profile.module_permissions) ||
        canView(profile.role, "pos", profile.module_permissions);
    }
  }

  if (!permitted) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.storage.from(PRIVATE_ASSETS_BUCKET).download(rawPath);
  if (error || !data) {
    return new NextResponse("Not found", { status: 404 });
  }

  const buffer = await data.arrayBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": contentTypeFromPath(rawPath),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=60",
      "Content-Disposition": "inline",
    },
  });
}
