import { PageSkeleton } from "@/components/page-skeleton";

export default function ExpensesLoading() {
  return <PageSkeleton cards={3} rows={6} />;
}
