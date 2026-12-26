// 화면이 그려지기 전에 실행해 테마가 깜빡이지 않게 한다. 저장된 선택이 없으면 기기 설정을 따른다.
(() => {
  const root = document.documentElement;
  const saved = localStorage.getItem("theme");
  root.dataset.theme = saved ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  document.addEventListener("DOMContentLoaded", () => {
    const button = document.querySelector("[data-theme-toggle]");
    const label = () => {
      button.textContent = root.dataset.theme === "dark" ? "밝은 화면" : "어두운 화면";
    };
    label();
    button.addEventListener("click", () => {
      root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      localStorage.setItem("theme", root.dataset.theme);
      label();
    });
  });
})();
