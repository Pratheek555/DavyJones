import { timingSafeEqual } from "node:crypto";

export const adminChallenge = {
  "WWW-Authenticate": 'Basic realm="Davy Jones admin", charset="UTF-8"',
  "Cache-Control": "private, no-store",
};

export function adminAllowed(
  header: string | null | undefined,
  secret?: string,
) {
  if (!secret?.trim()) return false;
  const expected = Buffer.from(
    "Basic " + Buffer.from("admin:" + secret).toString("base64"),
  );
  const actual = Buffer.from(header ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function adminLogin(configured: boolean, failed = false) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Agent desk · Sign in</title>
<style>
*{box-sizing:border-box}body{background:#f6f3eb;color:#172025;margin:0;display:grid;min-height:100svh;place-items:center;font:16px/1.5 system-ui,sans-serif}
main{width:min(400px,92vw);background:#fffdf7;border:1px solid #c9c4b8;border-top:4px solid #d5362a;padding:32px}
small{font:600 12px monospace;text-transform:uppercase;letter-spacing:.1em;color:#8e3028}h1{margin:4px 0 24px;letter-spacing:-.04em;font-size:36px}
input,button{display:block;width:100%;border:1px solid #aaa698;border-radius:5px;padding:12px;font:inherit;margin:5px 0 16px}
button{background:#172025;color:white;font-weight:700;cursor:pointer;margin:24px 0 0}label{font-weight:600;font-size:14px}p{font-size:14px}p[role=alert]{color:#982b20}
</style></head><body><main><small>Davy Jones · Admin access</small><h1>Agent desk</h1>
${
  configured
    ? `<form action="/admin/login" method="post">
${failed ? '<p role="alert">Incorrect username or password. Try again.</p>' : ""}
<label>Username<input name="username" autocomplete="username" value="admin" required></label>
<label>Password<input type="password" name="password" autocomplete="current-password" autofocus required></label>
<button>Sign in</button></form>`
    : "<p>Set ADMIN_SECRET on the server and restart it to enable the desk.</p>"
}
</main></body></html>`;
}
