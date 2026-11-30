import { redirect } from "next/navigation";
import { withTargetUniversity } from "@/lib/target-university";
import { parseTargetUniversity } from "@/server/moscow-catalog";
import { pageUser } from "@/server/account/sessions";
import AccountFrame from "@/components/account/AccountFrame";
import AuthForm from "@/components/account/AuthForm";

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const targetUniversity = parseTargetUniversity((await searchParams).targetUniversity);
  if (await pageUser()) redirect(targetUniversity ? withTargetUniversity("/compare", targetUniversity) : "/account");
  return <AccountFrame><AuthForm mode="register" targetUniversity={targetUniversity} /></AccountFrame>;
}
