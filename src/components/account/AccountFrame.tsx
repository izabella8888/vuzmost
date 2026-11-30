import type { ReactNode } from "react";
import styles from "./Account.module.css";

export default function AccountFrame({ children }: { children: ReactNode }) {
  return <main id="main-content" className={styles.main}>{children}</main>;
}
