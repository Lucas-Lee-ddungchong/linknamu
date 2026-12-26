const esc = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const layout = (title, body, { description = "", script = "" } = {}) => `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  ${description ? `<meta name="description" content="${esc(description)}">` : ""}
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <link rel="stylesheet" href="/static/style.css">
  <script src="/static/theme.js"></script>
  ${script ? `<script src="${script}" defer></script>` : ""}
</head>
<body>
${body}
</body>
</html>`;

const themeButton = `<button class="btn small" type="button" data-theme-toggle>어두운 화면</button>`;

const header = (right = "") => `<header class="top">
  <a class="brand" href="/">링크나무</a>
  <div class="row">${right}${themeButton}</div>
</header>`;

const alert = (error) => (error ? `<p class="alert" role="alert">${esc(error)}</p>` : "");

const avatar = (user) =>
  user.photo
    ? `<img class="avatar" src="/photo/${user.username}?v=${user.photo_version}" alt="${esc(user.name)} 프로필 사진" width="96" height="96">`
    : `<div class="avatar" aria-hidden="true">${esc([...user.name][0])}</div>`;

export const home = ({ user }) => layout("링크나무", `${header(user ? "" : `<a class="btn small" href="/login">로그인</a>`)}
<main class="hero">
  <h1>내 모든 링크를<br>한 페이지에</h1>
  <p>SNS, 블로그, 포트폴리오를 한곳에 모으고 URL 하나로 공유하세요.</p>
  <a class="btn primary" href="${user ? "/dashboard" : "/signup"}">${user ? "내 페이지 관리" : "내 페이지 만들기"}</a>
</main>`, { description: "내 모든 링크를 한 페이지에 모아두고, 하나의 URL로 공유하는 서비스" });

export const signup = ({ error, username = "", name = "" }) => layout("회원가입 | 링크나무", `${header()}
<main class="narrow">
  <h1>내 페이지 만들기</h1>
  ${alert(error)}
  <form class="stack" method="post" action="/signup">
    <label>이름<input name="name" value="${esc(name)}" maxlength="40" autocomplete="name" required></label>
    <label>아이디<input name="username" value="${esc(username)}" minlength="3" maxlength="20" autocapitalize="none" autocomplete="username" required>
      <span class="hint">페이지 주소가 됩니다. 영문, 숫자, -, _로 3~20자</span></label>
    <label>비밀번호<input name="password" type="password" minlength="8" maxlength="200" autocomplete="new-password" required>
      <span class="hint">8자 이상</span></label>
    <button class="btn primary">가입하기</button>
  </form>
  <p class="hint">이미 계정이 있나요? <a href="/login">로그인</a></p>
</main>`);

export const login = ({ error, username = "" }) => layout("로그인 | 링크나무", `${header()}
<main class="narrow">
  <h1>로그인</h1>
  ${alert(error)}
  <form class="stack" method="post" action="/login">
    <label>아이디<input name="username" value="${esc(username)}" autocapitalize="none" autocomplete="username" required></label>
    <label>비밀번호<input name="password" type="password" autocomplete="current-password" required></label>
    <button class="btn primary">로그인</button>
  </form>
  <p class="hint">처음이신가요? <a href="/signup">내 페이지 만들기</a></p>
</main>`);

const linkEditor = (link, index, all) => `<li class="panel">
  <div class="link-head">
    <div class="link-text"><strong>${esc(link.title)}</strong><span class="hint">${esc(link.url)}</span></div>
    <span class="count"><b>${link.clicks.toLocaleString("ko-KR")}</b> 클릭</span>
  </div>
  <div class="row">
    <form method="post" action="/dashboard/links/${link.id}/up"><button class="btn small" aria-label="${esc(link.title)} 위로" ${index === 0 ? "disabled" : ""}>위로</button></form>
    <form method="post" action="/dashboard/links/${link.id}/down"><button class="btn small" aria-label="${esc(link.title)} 아래로" ${index === all.length - 1 ? "disabled" : ""}>아래로</button></form>
    <form method="post" action="/dashboard/links/${link.id}/delete" data-confirm="이 링크와 클릭 기록을 삭제할까요?"><button class="btn small danger" aria-label="${esc(link.title)} 삭제">삭제</button></form>
  </div>
  <details>
    <summary>수정</summary>
    <form class="stack" method="post" action="/dashboard/links/${link.id}/edit">
      <label>제목<input name="title" value="${esc(link.title)}" maxlength="60" required></label>
      <label>주소<input name="url" value="${esc(link.url)}" maxlength="2000" inputmode="url" required></label>
      <button class="btn">저장</button>
    </form>
  </details>
</li>`;

export const dashboard = ({ user, links, error, host }) => layout("내 페이지 관리 | 링크나무", `${header(`<form method="post" action="/logout"><button class="btn small">로그아웃</button></form>`)}
<main class="wide">
  <h1>내 페이지 관리</h1>
  ${alert(error)}
  <section class="panel share">
    <a href="/${user.username}" target="_blank">${esc(host)}/${user.username}</a>
    <button class="btn small" type="button" data-copy="/${user.username}">주소 복사</button>
  </section>

  <section>
    <h2>프로필</h2>
    <div class="panel">
      <div class="photo-row">
        ${avatar(user)}
        <div>
          <div class="row">
            <label class="btn small file">사진 선택<input type="file" id="photo" accept="image/jpeg,image/png,image/webp"></label>
            ${user.photo ? `<form method="post" action="/dashboard/photo/delete"><button class="btn small danger">사진 삭제</button></form>` : ""}
          </div>
          <p class="hint" id="photo-status" role="status">JPG, PNG, WebP</p>
        </div>
      </div>
      <form class="stack" method="post" action="/dashboard/profile">
        <label>이름<input name="name" value="${esc(user.name)}" maxlength="40" required></label>
        <label>한 줄 소개<input name="bio" value="${esc(user.bio)}" maxlength="100"></label>
        <button class="btn">프로필 저장</button>
      </form>
    </div>
  </section>

  <section>
    <h2>링크</h2>
    <form class="panel stack" method="post" action="/dashboard/links">
      <label>제목<input name="title" maxlength="60" placeholder="내 블로그" required></label>
      <label>주소<input name="url" maxlength="2000" inputmode="url" placeholder="https://" required></label>
      <button class="btn primary">링크 추가</button>
    </form>
    ${links.length
      ? `<p class="hint total">전체 ${links.reduce((sum, link) => sum + link.clicks, 0).toLocaleString("ko-KR")} 클릭</p><ul class="links">${links.map(linkEditor).join("")}</ul>`
      : `<p class="hint total">아직 링크가 없습니다. 첫 링크를 추가해 보세요.</p>`}
  </section>
</main>`, { script: "/static/dashboard.js" });

export const profile = ({ owner, links }) => layout(`${owner.name} | 링크나무`, `<div class="corner">${themeButton}</div>
<main class="profile">
  ${avatar(owner)}
  <h1>${esc(owner.name)}</h1>
  ${owner.bio ? `<p class="bio">${esc(owner.bio)}</p>` : ""}
  ${links.length
    ? `<ul class="links">${links.map((link) => `<li><a class="card" href="/go/${link.id}" target="_blank" rel="noopener nofollow">
      <strong>${esc(link.title)}</strong><span class="hint">${esc(new URL(link.url).hostname.replace(/^www\./, ""))}</span></a></li>`).join("")}</ul>`
    : `<p class="hint">아직 등록된 링크가 없습니다.</p>`}
  <footer><a href="/">링크나무로 만들었어요</a></footer>
</main>`, { description: owner.bio });

export const message = (text) => layout("링크나무", `${header()}
<main class="narrow"><h1>${esc(text)}</h1><p><a href="/">처음으로 돌아가기</a></p></main>`);
