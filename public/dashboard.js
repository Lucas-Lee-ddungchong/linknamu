for (const form of document.querySelectorAll("[data-confirm]")) {
  form.addEventListener("submit", (event) => {
    if (!confirm(form.dataset.confirm)) event.preventDefault();
  });
}

const copyButton = document.querySelector("[data-copy]");
copyButton.addEventListener("click", async () => {
  const url = location.origin + copyButton.dataset.copy;
  try {
    await navigator.clipboard.writeText(url);
    copyButton.textContent = "복사됨";
    setTimeout(() => (copyButton.textContent = "주소 복사"), 1500);
  } catch {
    prompt("아래 주소를 복사하세요.", url);
  }
});

// 사진을 정사각형 400px로 줄여서 올린다 (촬영 위치 같은 사진 속 정보도 함께 제거됨)
const input = document.querySelector("#photo");
const status = document.querySelector("#photo-status");
input.addEventListener("change", async () => {
  const file = input.files[0];
  if (!file) return;
  status.textContent = "올리는 중";
  try {
    const image = await createImageBitmap(file);
    const side = Math.min(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 400;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, 400, 400);
    context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 400, 400);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    const response = await fetch("/dashboard/photo", { method: "POST", body: blob });
    if (!response.ok) throw new Error();
    location.assign("/dashboard");
  } catch {
    status.textContent = "사진을 올리지 못했습니다. 다른 사진으로 다시 해주세요.";
    input.value = "";
  }
});
