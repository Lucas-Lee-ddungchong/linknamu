import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt as scryptCb, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as views from "./views.js";

const ROOT = dirname(fileURLToPath(import.meta.url));
const scrypt = promisify(scryptCb);

const SESSION_DAYS = 30;
const MAX_FORM = 20 * 1024;
const MAX_PHOTO = 2 * 1024 * 1024;
const MAX_LINKS = 50;
const RESERVED = new Set(["login", "signup", "logout", "dashboard", "go", "photo", "static", "admin", "api"]);

const STATIC = {
  "/static/style.css": ["style.css", "text/css; charset=utf-8"],
  "/static/theme.js": ["theme.js", "text/javascript; charset=utf-8"],
  "/static/dashboard.js": ["dashboard.js", "text/javascript; charset=utf-8"],
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      photo BLOB,
      photo_type TEXT,
      photo_version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      position INTEGER NOT NULL,
      clicks INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS links_user ON links(user_id, position);
  `);
  return db;
}

async function hashPassword(password, salt = randomBytes(16)) {
  return `${salt.toString("hex")}:${(await scrypt(password, salt, 64)).toString("hex")}`;
}

async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const actual = await scrypt(password, Buffer.from(salt, "hex"), 64);
  return timingSafeEqual(actual, Buffer.from(hash, "hex"));
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, "보낸 내용이 너무 큽니다.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function requiredText(form, key, label, max) {
  const value = (form.get(key) ?? "").trim();
  if (!value) throw new HttpError(400, `${label}을(를) 입력해 주세요.`);
  if (value.length > max) throw new HttpError(400, `${label}은(는) ${max}자까지 쓸 수 있습니다.`);
  return value;
}

// http/https만 허용해 javascript: 같은 위험한 주소를 막는다
function parseLinkUrl(form) {
  let raw = requiredText(form, "url", "주소", 2000);
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, "올바른 주소가 아닙니다.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new HttpError(400, "http 또는 https 주소만 등록할 수 있습니다.");
  }
  return url.href;
}

function imageType(buf) {
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.toString("latin1", 0, 4) === "RIFF" && buf.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export function createApp({ dbPath, secureCookie = false }) {
  const db = openDb(dbPath);
  const sql = {
    userByName: db.prepare("SELECT * FROM users WHERE username = ?"),
    userBySession: db.prepare(
      "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?"),
    addUser: db.prepare("INSERT INTO users (username, password, name) VALUES (?, ?, ?)"),
    saveProfile: db.prepare("UPDATE users SET name = ?, bio = ? WHERE id = ?"),
    savePhoto: db.prepare("UPDATE users SET photo = ?, photo_type = ?, photo_version = photo_version + 1 WHERE id = ?"),
    addSession: db.prepare("INSERT INTO sessions VALUES (?, ?, ?)"),
    dropSession: db.prepare("DELETE FROM sessions WHERE token_hash = ?"),
    dropExpired: db.prepare("DELETE FROM sessions WHERE expires_at <= ?"),
    links: db.prepare("SELECT * FROM links WHERE user_id = ? ORDER BY position, id"),
    addLink: db.prepare(
      "INSERT INTO links (user_id, title, url, position) VALUES (?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM links WHERE user_id = ?))"),
    saveLink: db.prepare("UPDATE links SET title = ?, url = ? WHERE id = ? AND user_id = ?"),
    dropLink: db.prepare("DELETE FROM links WHERE id = ? AND user_id = ?"),
    moveLink: db.prepare("UPDATE links SET position = ? WHERE id = ?"),
    click: db.prepare("UPDATE links SET clicks = clicks + 1 WHERE id = ? RETURNING url"),
    linkUrl: db.prepare("SELECT url FROM links WHERE id = ?"),
  };

  // 같은 IP와 아이디로 15분에 10번까지만 로그인 실패 허용
  const failures = new Map();
  const recentFailures = (key) => {
    const entry = failures.get(key);
    if (entry && entry.until > Date.now()) return entry;
    failures.delete(key);
    return { count: 0, until: Date.now() + 15 * 60_000 };
  };

  const cookie = (value, maxAge) =>
    `sid=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookie ? "; Secure" : ""}`;
  const sessionToken = (req) => /(?:^|;\s*)sid=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie ?? "")?.[1];

  function startSession(userId) {
    const token = randomBytes(32).toString("hex");
    sql.dropExpired.run(Date.now());
    sql.addSession.run(sha256(token), userId, Date.now() + SESSION_DAYS * 86_400_000);
    return cookie(token, SESSION_DAYS * 86_400);
  }

  const html = (res, status, body) => {
    res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(body);
  };
  const redirect = (res, location, headers = {}) => {
    res.writeHead(303, { Location: location, "Cache-Control": "no-store", ...headers });
    res.end();
  };

  async function signup(req, res) {
    const form = new URLSearchParams((await readBody(req, MAX_FORM)).toString());
    const username = (form.get("username") ?? "").trim().toLowerCase();
    try {
      const name = requiredText(form, "name", "이름", 40);
      const password = form.get("password") ?? "";
      if (!/^[a-z0-9_-]{3,20}$/.test(username)) {
        throw new HttpError(400, "아이디는 영문 소문자, 숫자, -, _로 3~20자여야 합니다.");
      }
      if (password.length < 8 || password.length > 200) throw new HttpError(400, "비밀번호는 8자 이상이어야 합니다.");
      const hash = await hashPassword(password);
      if (RESERVED.has(username) || sql.userByName.get(username)) {
        throw new HttpError(409, "이미 사용 중이거나 쓸 수 없는 아이디입니다.");
      }
      const { lastInsertRowid } = sql.addUser.run(username, hash, name);
      redirect(res, "/dashboard", { "Set-Cookie": startSession(lastInsertRowid) });
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      html(res, error.status, views.signup({ error: error.message, username, name: form.get("name") ?? "" }));
    }
  }

  async function login(req, res) {
    const form = new URLSearchParams((await readBody(req, MAX_FORM)).toString());
    const username = (form.get("username") ?? "").trim().toLowerCase();
    const key = `${req.socket.remoteAddress}|${username}`;
    const entry = recentFailures(key);
    if (entry.count >= 10) {
      return html(res, 429, views.login({ error: "로그인 시도가 너무 많습니다. 15분 뒤에 다시 해주세요.", username }));
    }
    entry.count++;
    failures.set(key, entry);
    const user = sql.userByName.get(username);
    if (!user || !(await checkPassword((form.get("password") ?? "").slice(0, 200), user.password))) {
      return html(res, 401, views.login({ error: "아이디 또는 비밀번호가 맞지 않습니다.", username }));
    }
    failures.delete(key);
    redirect(res, "/dashboard", { "Set-Cookie": startSession(user.id) });
  }

  async function dashboardPost(req, res, path, user) {
    if (path === "/dashboard/photo") {
      const photo = await readBody(req, MAX_PHOTO);
      const type = imageType(photo);
      if (!type) throw new HttpError(400, "JPG, PNG, WebP 사진만 올릴 수 있습니다.");
      sql.savePhoto.run(photo, type, user.id);
      res.writeHead(204).end();
      return;
    }

    const form = new URLSearchParams((await readBody(req, MAX_FORM)).toString());
    const linkAction = /^\/dashboard\/links\/(\d{1,15})\/(edit|delete|up|down)$/.exec(path);
    try {
      if (path === "/dashboard/profile") {
        const bio = (form.get("bio") ?? "").trim();
        if (bio.length > 100) throw new HttpError(400, "한 줄 소개는 100자까지 쓸 수 있습니다.");
        sql.saveProfile.run(requiredText(form, "name", "이름", 40), bio, user.id);
      } else if (path === "/dashboard/photo/delete") {
        sql.savePhoto.run(null, null, user.id);
      } else if (path === "/dashboard/links") {
        if (sql.links.all(user.id).length >= MAX_LINKS) {
          throw new HttpError(400, `링크는 ${MAX_LINKS}개까지 등록할 수 있습니다.`);
        }
        sql.addLink.run(user.id, requiredText(form, "title", "제목", 60), parseLinkUrl(form), user.id);
      } else if (linkAction) {
        const id = Number(linkAction[1]);
        const links = sql.links.all(user.id);
        const index = links.findIndex((link) => link.id === id);
        if (index < 0) throw new HttpError(404, "링크를 찾을 수 없습니다.");
        const action = linkAction[2];
        if (action === "edit") {
          sql.saveLink.run(requiredText(form, "title", "제목", 60), parseLinkUrl(form), id, user.id);
        } else if (action === "delete") {
          sql.dropLink.run(id, user.id);
        } else {
          const other = links[index + (action === "up" ? -1 : 1)];
          if (other) {
            sql.moveLink.run(other.position, id);
            sql.moveLink.run(links[index].position, other.id);
          }
        }
      } else {
        throw new HttpError(404, "페이지를 찾을 수 없습니다.");
      }
    } catch (error) {
      if (!(error instanceof HttpError) || error.status === 404) throw error;
      return html(res, error.status, views.dashboard({ user, links: sql.links.all(user.id), error: error.message, host: req.headers.host }));
    }
    redirect(res, "/dashboard");
  }

  async function handle(req, res) {
    const path = new URL(req.url, "http://localhost").pathname;
    const isGet = req.method === "GET" || req.method === "HEAD";
    const token = sessionToken(req);
    const user = token ? sql.userBySession.get(sha256(token), Date.now()) : undefined;

    if (!isGet) {
      if (req.method !== "POST") throw new HttpError(405, "지원하지 않는 요청입니다.");
      // 다른 사이트에서 보낸 폼 요청 차단
      const { origin, host } = req.headers;
      if (origin && (!URL.canParse(origin) || new URL(origin).host !== host)) {
        throw new HttpError(403, "허용되지 않은 요청입니다.");
      }
      if (path === "/signup") return signup(req, res);
      if (path === "/login") return login(req, res);
      if (path === "/logout") {
        if (token) sql.dropSession.run(sha256(token));
        return redirect(res, "/", { "Set-Cookie": cookie("", 0) });
      }
      if (path.startsWith("/dashboard")) {
        if (!user) {
          if (path === "/dashboard/photo") throw new HttpError(401, "다시 로그인해 주세요.");
          return redirect(res, "/login");
        }
        return dashboardPost(req, res, path, user);
      }
      throw new HttpError(404, "페이지를 찾을 수 없습니다.");
    }

    if (STATIC[path]) {
      const [file, type] = STATIC[path];
      res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-cache" });
      return res.end(readFileSync(join(ROOT, "public", file)));
    }
    if (path === "/") return html(res, 200, views.home({ user }));
    if (path === "/signup") return user ? redirect(res, "/dashboard") : html(res, 200, views.signup({}));
    if (path === "/login") return user ? redirect(res, "/dashboard") : html(res, 200, views.login({}));
    if (path === "/dashboard") {
      if (!user) return redirect(res, "/login");
      return html(res, 200, views.dashboard({ user, links: sql.links.all(user.id), host: req.headers.host }));
    }

    const go = /^\/go\/(\d{1,15})$/.exec(path);
    if (go) {
      // 미리 불러오기와 HEAD 요청은 실제 클릭이 아니므로 세지 않는다
      const purpose = `${req.headers["sec-purpose"] ?? ""}${req.headers.purpose ?? ""}`;
      const counts = req.method === "GET" && !purpose.includes("prefetch");
      const link = (counts ? sql.click : sql.linkUrl).get(Number(go[1]));
      if (!link) throw new HttpError(404, "링크를 찾을 수 없습니다.");
      return redirect(res, link.url);
    }

    const page = /^\/(photo\/)?([a-z0-9_-]{3,20})$/i.exec(path);
    const owner = page && sql.userByName.get(page[2].toLowerCase());
    if (!owner) throw new HttpError(404, "페이지를 찾을 수 없습니다.");
    if (page[1]) {
      if (!owner.photo) throw new HttpError(404, "사진이 없습니다.");
      res.writeHead(200, { "Content-Type": owner.photo_type, "Cache-Control": "public, max-age=86400" });
      return res.end(owner.photo);
    }
    html(res, 200, views.profile({ owner, links: sql.links.all(owner.id) }));
  }

  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'self' https://cdn.jsdelivr.net; font-src https://cdn.jsdelivr.net; img-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    try {
      await handle(req, res);
    } catch (error) {
      const known = error instanceof HttpError;
      if (!known) console.error(error);
      if (res.headersSent) return res.destroy();
      if (error.status === 413) res.setHeader("Connection", "close");
      html(res, known ? error.status : 500, views.message(known ? error.message : "문제가 생겼습니다. 잠시 뒤에 다시 해주세요."));
    }
  });
  server.on("close", () => db.close());
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dbPath = process.env.DB_PATH ?? join(ROOT, "data", "linknamu.db");
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "127.0.0.1";
  mkdirSync(dirname(dbPath), { recursive: true });
  createApp({ dbPath, secureCookie: process.env.SECURE_COOKIE === "1" }).listen(port, host, () => {
    console.log(`링크나무 실행 중: http://localhost:${port}`);
  });
}
