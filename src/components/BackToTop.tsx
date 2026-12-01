"use client";

import { useEffect, useState } from "react";
import InterfaceIcon from "./InterfaceIcon";

export default function BackToTop() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight);
    window.addEventListener("scroll", update, { passive: true });
    update();
    return () => window.removeEventListener("scroll", update);
  }, []);

  return <a className="back-to-top" href="#site-top" hidden={!visible} aria-label="Наверх">
    <InterfaceIcon name="up" />
  </a>;
}
