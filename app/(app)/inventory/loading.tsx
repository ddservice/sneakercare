import { PageSkeleton } from "@/components/page-skeleton";

export default function InventoryLoading() {
  return <PageSkeleton cards={4} rows={6} />;
}
