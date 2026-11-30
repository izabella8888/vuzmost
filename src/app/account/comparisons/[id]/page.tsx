import { notFound, redirect } from "next/navigation";
import AccountFrame from "@/components/account/AccountFrame";
import ComparisonResults from "@/components/ComparisonResults";
import { pageUser } from "@/server/account/sessions";
import { readComparison } from "@/server/account/comparisons";

export default async function SavedComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser();
  if (!user) redirect("/login");
  const entry = readComparison(user.id, (await params).id);
  if (!entry) notFound();
  return <AccountFrame><ComparisonResults result={entry.result} context={entry.context} /></AccountFrame>;
}
