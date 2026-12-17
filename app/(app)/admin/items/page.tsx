import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";

/**
 * ยุบรวมเข้าสู่หน้าคลังสินค้าและต้นทุน (/inventory) เพื่อไม่ให้มีหน้าจัดการสินค้าซ้ำซ้อน 2 จุด
 */
export default async function AdminItemsRedirectPage() {
  await requireProfile();
  redirect("/inventory");
}
