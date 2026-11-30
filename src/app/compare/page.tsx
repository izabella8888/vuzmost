import CatalogSelection from "@/components/CatalogSelection";
import { parseTargetUniversity } from "@/server/moscow-catalog";
import styles from "../interior.module.css";

export const metadata = { title: "Сравнение программ — ВузМост" };
export default async function ComparePage({ searchParams }: PageProps<"/compare">) {
  const targetUniversity = parseTargetUniversity((await searchParams).targetUniversity);
  return <main id="main-content" className={styles.page}>
    <div className={styles.compareHeading}><h1>Сравнение программ</h1></div>
    <CatalogSelection key={targetUniversity} initialTargetUniversityId={targetUniversity} />
    <p className={styles.disclaimer}>Предварительная оценка помогает подготовиться к разговору с вузом. Окончательное решение о перезачёте принимает университет.</p>
  </main>;
}
