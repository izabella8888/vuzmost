import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { pageUser } from "@/server/account/sessions";
import BackToTop from "@/components/BackToTop";
import SiteHeader from "@/components/SiteHeader";
import "./globals.css";

export const metadata: Metadata = {
  title: "ВузМост — перевод в другой университет",
  description: "Учебный прототип команды UniVerse для предварительного сопоставления учебных планов.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const signedIn = Boolean(await pageUser().catch(() => null));
  return <html lang="ru"><body><SiteHeader signedIn={signedIn} />{children}<BackToTop /><footer className="site-footer"><Link href="/"><strong>ВузМост</strong></Link><span>Сохраняем знания. Открываем возможности.</span><span>UniVerse · учебный проект · 2026</span></footer></body></html>;
}
