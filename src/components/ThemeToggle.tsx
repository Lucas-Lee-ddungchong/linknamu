"use client";

import { useEffect, useState } from "react";

type Theme = "light" | "dark";

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // 저장이 막힌 브라우저에서도 전환은 동작한다
    }
    setTheme(next);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      className="min-h-11 rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:border-accent"
    >
      {theme === "dark" ? "밝은 화면" : "어두운 화면"}
    </button>
  );
}
