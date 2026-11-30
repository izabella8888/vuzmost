import AccountFrame from "@/components/account/AccountFrame";
import PasswordResetForm from "@/components/account/PasswordResetForm";
import { parseTargetUniversity } from "@/server/moscow-catalog";

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ targetUniversity?: string | string[] }> }) {
  const targetUniversity = parseTargetUniversity((await searchParams).targetUniversity);
  return <AccountFrame><PasswordResetForm targetUniversity={targetUniversity} /></AccountFrame>;
}
