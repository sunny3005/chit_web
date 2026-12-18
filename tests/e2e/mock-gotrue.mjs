// Tiny stand-in for Supabase Auth (GoTrue) so the real Next.js app can be driven
// in a browser without a Supabase project. NOT for production use.
import http from "node:http";
import { randomUUID } from "node:crypto";

const users = new Map(); // id -> {id,email,password,user_metadata}
const codes = new Map(); // email -> code
const tokens = new Map(); // access token -> user id
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");

function session(user) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, exp, role: "authenticated", email: user.email })}.sig${randomUUID()}`;
  tokens.set(access, user.id);
  return {
    access_token: access, token_type: "bearer", expires_in: 3600, expires_at: exp,
    refresh_token: `r-${user.id}`, user: publicUser(user),
  };
}
const publicUser = (u) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email,
  email_confirmed_at: new Date().toISOString(), app_metadata: {}, user_metadata: u.user_metadata,
  created_at: new Date().toISOString(),
});

const readBody = (req) => new Promise((res) => { let d = ""; req.on("data", (c) => (d += c)); req.on("end", () => res(d ? JSON.parse(d) : {})); });
const send = (res, status, body) => { res.writeHead(status, { "content-type": "application/json" }); res.end(body === undefined ? "" : JSON.stringify(body)); };
const err = (res, status, code, msg) => send(res, status, { code: status, error_code: code, msg });

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const auth = (req.headers.authorization ?? "").replace("Bearer ", "");
  const me = tokens.has(auth) ? users.get(tokens.get(auth)) : null;

  if (p === "/__code") return send(res, 200, { code: codes.get(url.searchParams.get("email")) ?? null });
  if (p === "/__reset") { users.clear(); codes.clear(); tokens.clear(); return send(res, 200, {}); }

  if (p === "/auth/v1/otp" && req.method === "POST") {
    const b = await readBody(req);
    const email = b.email.toLowerCase();
    let u = [...users.values()].find((x) => x.email === email);
    if (!u) {
      if (b.create_user === false) return err(res, 422, "otp_disabled", "Signups not allowed for otp");
      u = { id: randomUUID(), email, user_metadata: b.data ?? {} };
      users.set(u.id, u);
    }
    codes.set(email, String(100000 + Math.floor(Math.random() * 899999)));
    return send(res, 200, {});
  }
  if (p === "/auth/v1/verify" && req.method === "POST") {
    const b = await readBody(req);
    const email = b.email.toLowerCase();
    if (codes.get(email) !== b.token) return err(res, 403, "otp_expired", "Token has expired or is invalid");
    codes.delete(email);
    return send(res, 200, session([...users.values()].find((x) => x.email === email)));
  }
  if (p === "/auth/v1/token" && req.method === "POST") {
    const b = await readBody(req);
    if (url.searchParams.get("grant_type") === "refresh_token") {
      const u = users.get(String(b.refresh_token).slice(2));
      return u ? send(res, 200, session(u)) : err(res, 400, "refresh_token_not_found", "bad refresh token");
    }
    const u = [...users.values()].find((x) => x.email === b.email.toLowerCase());
    if (!u || u.password !== b.password) return err(res, 400, "invalid_credentials", "Invalid login credentials");
    return send(res, 200, session(u));
  }
  if (p === "/auth/v1/user" && req.method === "GET") return me ? send(res, 200, publicUser(me)) : err(res, 401, "bad_jwt", "invalid JWT");
  if (p === "/auth/v1/user" && req.method === "PUT") {
    if (!me) return err(res, 401, "bad_jwt", "invalid JWT");
    const b = await readBody(req);
    if (b.password && b.password === me.password) return err(res, 422, "same_password", "New password should be different from the old password.");
    if (b.password) me.password = b.password;
    return send(res, 200, publicUser(me));
  }
  if (p === "/auth/v1/logout") { tokens.delete(auth); return send(res, 204); }
  if (p.startsWith("/auth/v1/admin/users/") && req.method === "DELETE") { users.delete(p.split("/").pop()); return send(res, 200, {}); }
  return err(res, 404, "not_found", `no mock for ${req.method} ${p}`);
}).listen(54399, "127.0.0.1", () => console.log("mock gotrue on 54399"));
