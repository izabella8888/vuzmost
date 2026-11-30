import { notFound, redirect } from "next/navigation";
import AccountFrame from "@/components/account/AccountFrame";
import ComparisonResults from "@/components/ComparisonResults";
import { pageUser } from "@/server/account/sessions";
import { readComparison } from "@/server/account/comparisons";
import { readProgram, withCatalog } from "@/server/catalog";

export default async function SavedComparisonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await pageUser();
  if (!user) redirect("/login");
  const entry = readComparison(user.id, (await params).id);
  if (!entry) notFound();
  const links = withCatalog((database) => ({
    sourceUrl: readProgram(database, entry.sourceProgramId)?.program.sourceUrl,
    targetUrl: readProgram(database, entry.targetProgramId)?.program.sourceUrl,
  }));
  const context = links instanceof Response ? entry.context : { ...entry.context, ...links };
  return <AccountFrame><ComparisonResults result={entry.result} context={context} /></AccountFrame>;
}
