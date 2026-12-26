import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../server.js";

let server, base;

before(async () => {
  server = createApp({ dbPath: ":memory:" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

const get = (path, cookie = "", headers = {}) =>
  fetch(base + path, { redirect: "manual", headers: { cookie, ...headers } });
const post = (path, data, cookie = "", headers = {}) =>
  fetch(base + path, {
    method: "POST", redirect: "manual", headers: { cookie, ...headers },
    body: data instanceof Uint8Array ? data : new URLSearchParams(data),
  });
const join = async (username, name = "테스터") => {
  const res = await post("/signup", { username, name, password: "password123" });
  assert.equal(res.status, 303);
  return res.headers.get("set-cookie").split(";")[0];
};
const linkIds = async (username) =>
  [...(await (await get(`/${username}`)).text()).matchAll(/\/go\/(\d+)/g)].map((m) => m[1]);

test("가입, 로그아웃, 로그인", async () => {
  const cookie = await join("alice");
  assert.equal((await get("/dashboard", cookie)).status, 200);
  await post("/logout", {}, cookie);
  assert.equal((await get("/dashboard", cookie)).headers.get("location"), "/login");
  assert.equal((await post("/login", { username: "alice", password: "wrong-pass" })).status, 401);
  assert.equal((await post("/login", { username: "alice", password: "password123" })).status, 303);
});

test("중복, 예약어, 형식이 틀린 아이디는 거절", async () => {
  await join("dupe");
  const attempt = (username) => post("/signup", { username, name: "이름", password: "password123" });
  assert.equal((await attempt("dupe")).status, 409);
  assert.equal((await attempt("dashboard")).status, 409);
  assert.equal((await attempt("a b")).status, 400);
});

test("로그인 실패가 반복되면 차단", async () => {
  await join("target");
  for (let i = 0; i < 10; i++) await post("/login", { username: "target", password: "nope" });
  assert.equal((await post("/login", { username: "target", password: "password123" })).status, 429);
});

test("프로필이 공개 페이지에 표시되고 HTML은 무력화", async () => {
  const cookie = await join("bob");
  await post("/dashboard/profile", { name: "<script>x</script>", bio: "한 줄 소개입니다" }, cookie);
  const page = await (await get("/bob")).text();
  assert.match(page, /한 줄 소개입니다/);
  assert.match(page, /&lt;script&gt;x/);
  assert.doesNotMatch(page, /<script>x/);
});

test("클릭하면 이동하고 횟수가 기록됨", async () => {
  const cookie = await join("carol");
  await post("/dashboard/links", { title: "블로그", url: "example.com/blog" }, cookie);
  const [id] = await linkIds("carol");
  for (let i = 0; i < 3; i++) {
    const res = await get(`/go/${id}`);
    assert.equal(res.headers.get("location"), "https://example.com/blog");
  }
  await get(`/go/${id}`, "", { "sec-purpose": "prefetch" });
  await fetch(`${base}/go/${id}`, { method: "HEAD", redirect: "manual" });
  assert.match(await (await get("/dashboard", cookie)).text(), /<b>3<\/b> 클릭/);
  assert.equal((await get("/go/99999")).status, 404);
});

test("위험한 주소는 거절", async () => {
  const cookie = await join("dave");
  for (const url of ["javascript:alert(1)", "data:text/html,x", "https://"]) {
    assert.equal((await post("/dashboard/links", { title: "x", url }, cookie)).status, 400, url);
  }
  assert.deepEqual(await linkIds("dave"), []);
});

test("링크 순서 변경, 수정, 삭제", async () => {
  const cookie = await join("erin");
  for (const title of ["하나", "둘", "셋"]) await post("/dashboard/links", { title, url: "https://example.com" }, cookie);
  const [a, b, c] = await linkIds("erin");
  await post(`/dashboard/links/${c}/up`, {}, cookie);
  assert.deepEqual(await linkIds("erin"), [a, c, b]);
  await post(`/dashboard/links/${a}/down`, {}, cookie);
  assert.deepEqual(await linkIds("erin"), [c, a, b]);
  await post(`/dashboard/links/${a}/edit`, { title: "새 제목", url: "https://example.org" }, cookie);
  assert.match(await (await get("/erin")).text(), /새 제목/);
  await post(`/dashboard/links/${c}/delete`, {}, cookie);
  assert.deepEqual(await linkIds("erin"), [a, b]);
});

test("남의 링크는 건드릴 수 없음", async () => {
  const owner = await join("frank");
  const other = await join("grace");
  await post("/dashboard/links", { title: "원본", url: "https://example.com" }, owner);
  const [id] = await linkIds("frank");
  assert.equal((await post(`/dashboard/links/${id}/delete`, {}, other)).status, 404);
  assert.equal((await post(`/dashboard/links/${id}/edit`, { title: "해킹", url: "https://x.com" }, other)).status, 404);
  assert.match(await (await get("/frank")).text(), /원본/);
});

test("다른 사이트에서 보낸 요청은 차단", async () => {
  const cookie = await join("henry");
  const send = (origin) => post("/dashboard/profile", { name: "변경" }, cookie, { origin });
  assert.equal((await send("https://evil.example")).status, 403);
  assert.equal((await send("null")).status, 403);
  assert.equal((await send(base)).status, 303);
});

test("사진은 이미지 파일만 2MB까지", async () => {
  const cookie = await join("irene");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
  assert.equal((await post("/dashboard/photo", png, cookie)).status, 204);
  const photo = await get("/photo/irene");
  assert.equal(photo.headers.get("content-type"), "image/png");
  assert.deepEqual(new Uint8Array(await photo.arrayBuffer()), png);
  assert.equal((await post("/dashboard/photo", new TextEncoder().encode("<svg onload=x>"), cookie)).status, 400);
  const tooBig = await post("/dashboard/photo", new Uint8Array(2 * 1024 * 1024 + 1), cookie).then((r) => r.status, () => 413);
  assert.equal(tooBig, 413);
  await post("/dashboard/photo/delete", {}, cookie);
  assert.equal((await get("/photo/irene")).status, 404);
});
