// VAULT LEDGER — where the answer arrives later.
//
// The fourth shape, and the one that breaks naive test generation hardest.
// Meridian saves synchronously. Northwind computes. Sentinel authorises. Here,
// an action SUCCEEDS AND THEN IS NOT DONE YET:
//
//   ASYNC SETTLEMENT   a transfer is accepted as `pending` and only becomes
//                      `posted` after the batch runs. Asserting the outcome
//                      immediately after submitting reads the wrong thing, and
//                      asserting too late misses the pending state entirely.
//   DERIVED BALANCE    an account's balance is the sum of its posted entries.
//                      Nobody types it. It must equal the ledger or the app is
//                      lying about money.
//   FILTERED VIEWS     the ledger paginates and filters. A filter that quietly
//                      drops rows is invisible unless a test knows the total.
//
// Faults:
//   optimisticlie   the UI shows a transfer accepted that never enters the ledger
//   neverposts      transfers stay pending forever; the batch silently skips them
//   filterdrop      filtering by type omits rows that match
//   balancedrift    the displayed balance ignores the newest posted entry
import express from "express";
import cookieParser from "cookie-parser";
import { DatabaseSync } from "node:sqlite";

const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());

const BUGS = new Set(String(process.env.DEMO_BUGS || "").split(",").map((s) => s.trim()).filter(Boolean));
const RESET_TOKEN = process.env.DEMO_RESET_TOKEN || "vault-reset";
const SESSION = "vault_session_v1";
const USERS = {
  "treasury@vault.test": { password: "vault12345", name: "Tess Treasury", role: "treasury" },
  "auditor@vault.test": { password: "audit12345", name: "Otto Auditor", role: "auditor" },
};
const b64 = (s) => Buffer.from(String(s)).toString("base64url");
const unb64 = (s) => { try { return Buffer.from(String(s || ""), "base64url").toString(); } catch { return ""; } };
const currentUser = (req) => { const e = unb64(req.cookies?.[SESSION]); return USERS[e] ? { email: e, ...USERS[e] } : null; };

let seq = 900;
const id = () => String(++seq);
const FRESH_ACC = () => [
  { id: "901", code: "OPS-1", name: "Operating", opening: 25000 },
  { id: "902", code: "PAY-1", name: "Payroll", opening: 40000 },
  { id: "903", code: "RES-1", name: "Reserve", opening: 120000 },
];
const FRESH_ENT = () => [
  { id: "910", accountId: "901", type: "credit", memo: "Client settlement", amount: 5200, status: "posted" },
  { id: "911", accountId: "901", type: "debit", memo: "Card processing fees", amount: 340, status: "posted" },
  { id: "912", accountId: "902", type: "debit", memo: "June salaries", amount: 18400, status: "posted" },
  { id: "913", accountId: "903", type: "credit", memo: "Quarterly sweep", amount: 15000, status: "posted" },
  // A deliberately SMALL credit. filterdrop silently excludes entries under
  // $1,000, so without one in the seed the fault has nothing to hide and the
  // fixture would quietly stop testing what it claims to.
  { id: "914", accountId: "902", type: "credit", memo: "Petty cash top-up", amount: 250, status: "posted" },
];
let accounts = FRESH_ACC();
let entries = FRESH_ENT();

const DB_PATH = process.env.VAULT_DB || "/data/vault.db";
let db = null;
try { db = new DatabaseSync(DB_PATH); db.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`); } catch { db = null; }
const persist = () => { if (db) try { db.prepare(`INSERT INTO kv(k,v) VALUES('v',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`).run(JSON.stringify({ seq, accounts, entries })); } catch {} };
(() => { if (!db) return; try { const r = db.prepare(`SELECT v FROM kv WHERE k='v'`).get(); if (r?.v) { const s = JSON.parse(r.v); seq = s.seq; accounts = s.accounts; entries = s.entries; } } catch {} })();

// ── derived money ────────────────────────────────────────────────────────────
// The balance is the ledger, summed. It is never stored, so it can never be
// "saved wrong" — it can only be COMPUTED wrong, which is a different bug and
// one that no form-filling test will ever provoke.
function postedFor(accId) { return entries.filter((e) => e.accountId === accId && e.status === "posted"); }
function balanceOf(acc) {
  let posted = postedFor(acc.id);
  // BALANCEDRIFT: the newest posted entry is left out of the sum. The ledger
  // below it lists that entry plainly, so the page contradicts itself — which
  // is exactly what an oracle that checks "balance equals the sum of the rows"
  // would catch, and what "did the page load" never will.
  if (BUGS.has("balancedrift") && posted.length) posted = posted.slice(0, -1);
  return posted.reduce((n, e) => n + (e.type === "credit" ? e.amount : -e.amount), acc.opening);
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => (n < 0 ? "-$" + Math.abs(n).toLocaleString("en-US") : "$" + n.toLocaleString("en-US"));
const STYLE = `body{font:15px/1.5 system-ui,sans-serif;margin:0;background:#f5f7f6;color:#16241d}
header{background:#14432f;color:#fff;padding:12px 20px;display:flex;gap:18px;align-items:center}
header a{color:#c8e2d5;text-decoration:none}header a.on{color:#fff;text-decoration:underline}
main{max-width:960px;margin:22px auto;padding:0 16px}
.card{background:#fff;border:1px solid #dde5e0;border-radius:8px;padding:18px;margin-bottom:18px}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:8px 10px;border-bottom:1px solid #edf2ef}
th{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#5c6f66}
label{display:block;margin:10px 0 4px;font-size:13px;color:#41544b}
input,select{padding:8px 10px;border:1px solid #c8d4cd;border-radius:6px;min-width:220px}
button,.btn{background:#14432f;color:#fff;border:0;border-radius:6px;padding:9px 16px;cursor:pointer;text-decoration:none;display:inline-block}
.btn.ghost{background:#fff;color:#14432f;border:1px solid #c8d4cd}
.bal{font-size:26px;font-weight:600}.pill{display:inline-block;padding:2px 10px;border-radius:12px;background:#eaf1ed;font-size:12px}
.pill.pending{background:#fdf0d5}.err{background:#fdecea;border:1px solid #f5b3ab;color:#8a1c10;padding:9px 12px;border-radius:6px;margin-bottom:12px}
.muted{color:#6b7f75;font-size:13px}`;
function layout(u, active, title, body) {
  const nav = [["/", "Dashboard"], ["/accounts", "Accounts"], ["/ledger", "Ledger"], ["/transfer", "New transfer"]];
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)} · Vault Ledger</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>${STYLE}</style></head><body>
<header><strong>Vault Ledger</strong>${nav.map(([h, l]) => `<a href="${h}" class="${active === h ? "on" : ""}">${l}</a>`).join("")}
<span style="margin-left:auto;font-size:13px">${u ? esc(u.name) : ""} · <a href="/logout">Sign out</a></span></header>
<main><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

app.get("/healthz", (_q, r) => r.type("text").send("ok"));
app.use((req, res, next) => {
  if (["/login", "/healthz", "/api/reset"].includes(req.path)) return next();
  if (!currentUser(req)) return res.redirect("/login");
  next();
});
app.get("/login", (_q, res) => res.send(`<!doctype html><html><head><meta charset="utf-8"><title>Sign in · Vault Ledger</title><style>${STYLE}</style></head><body>
<main><div class="card" style="max-width:390px;margin:60px auto"><h1>Sign in</h1><form method="post" action="/login">
<label for="email">Email</label><input id="email" name="email" type="email" value="treasury@vault.test">
<label for="password">Password</label><input id="password" name="password" type="password" value="vault12345">
<p><button type="submit">Sign in</button></p></form></div></main></body></html>`));
app.post("/login", (req, res) => {
  const u = USERS[String(req.body.email || "").toLowerCase()];
  if (!u || u.password !== req.body.password) return res.status(401).send(`<p class="err">Wrong email or password.</p><a href="/login">Back</a>`);
  res.cookie(SESSION, b64(String(req.body.email).toLowerCase()), { httpOnly: true });
  res.redirect("/");
});
app.get("/logout", (_q, res) => { res.clearCookie(SESSION); res.redirect("/login"); });

app.get("/", (req, res) => {
  const u = currentUser(req);
  const pending = entries.filter((e) => e.status === "pending").length;
  res.send(layout(u, "/", "Dashboard", `<div class="card"><table>
<tr><th>Accounts</th><td>${accounts.length}</td></tr>
<tr><th>Ledger entries</th><td>${entries.length}</td></tr>
<tr><th>Pending settlement</th><td>${pending}</td></tr>
<tr><th>Total held</th><td>${money(accounts.reduce((n, a) => n + balanceOf(a), 0))}</td></tr></table></div>
${pending ? `<div class="card"><p>${pending} transfer(s) awaiting the settlement batch.</p>
<form method="post" action="/settle"><button type="submit">Run settlement batch</button></form></div>` : ""}`));
});
app.get("/accounts", (req, res) => {
  const u = currentUser(req);
  res.send(layout(u, "/accounts", "Accounts", `<div class="card"><table>
<tr><th>Code</th><th>Name</th><th>Opening</th><th>Balance</th></tr>
${accounts.map((a) => `<tr><td><a href="/accounts/${a.id}">${esc(a.code)}</a></td><td>${esc(a.name)}</td>
<td>${money(a.opening)}</td><td>${money(balanceOf(a))}</td></tr>`).join("")}</table></div>`));
});
app.get("/accounts/:id", (req, res) => {
  const u = currentUser(req);
  const a = accounts.find((x) => x.id === req.params.id);
  if (!a) return res.status(404).send(layout(u, "/accounts", "Not found", `<div class="card">No such account.</div>`));
  const mine = entries.filter((e) => e.accountId === a.id);
  res.send(layout(u, "/accounts", `${a.code} — ${a.name}`, `<div class="card"><table>
<tr><th>Code</th><td>${esc(a.code)}</td></tr><tr><th>Name</th><td>${esc(a.name)}</td></tr>
<tr><th>Opening balance</th><td>${money(a.opening)}</td></tr>
<tr><th>Balance</th><td class="bal">${money(balanceOf(a))}</td></tr></table></div>
<div class="card"><h3>Entries</h3><table><tr><th>Memo</th><th>Type</th><th>Amount</th><th>Status</th></tr>
${mine.map((e) => `<tr><td>${esc(e.memo)}</td><td>${esc(e.type)}</td><td>${money(e.amount)}</td>
<td><span class="pill ${e.status}">${esc(e.status)}</span></td></tr>`).join("") || `<tr><td colspan="4" class="muted">No entries.</td></tr>`}</table>
<p class="muted">Balance is the opening balance plus every POSTED credit, less every posted debit. Pending entries are not counted.</p></div>`));
});
app.get("/ledger", (req, res) => {
  const u = currentUser(req);
  const type = String(req.query.type || "all");
  let rows = entries;
  if (type !== "all") {
    // FILTERDROP: the filter keeps only entries whose amount is over 1000 as
    // well, which nobody asked for. The count looks plausible and the missing
    // rows are simply absent — the failure mode of every quietly-wrong query.
    rows = BUGS.has("filterdrop") ? entries.filter((e) => e.type === type && e.amount > 1000) : entries.filter((e) => e.type === type);
  }
  res.send(layout(u, "/ledger", "Ledger", `<div class="card"><form method="get" action="/ledger">
<label for="type">Filter by type</label><select id="type" name="type">
<option value="all" ${type === "all" ? "selected" : ""}>All entries</option>
<option value="credit" ${type === "credit" ? "selected" : ""}>Credits only</option>
<option value="debit" ${type === "debit" ? "selected" : ""}>Debits only</option></select>
<p><button type="submit">Apply filter</button></p></form></div>
<div class="card"><p class="muted">Showing ${rows.length} of ${entries.length} entries.</p>
<table><tr><th>Account</th><th>Memo</th><th>Type</th><th>Amount</th><th>Status</th></tr>
${rows.map((e) => `<tr><td>${esc(accounts.find((a) => a.id === e.accountId)?.code || "?")}</td><td><a href="/ledger/${esc(e.id)}">${esc(e.memo)}</a></td>
<td>${esc(e.type)}</td><td>${money(e.amount)}</td><td><span class="pill ${e.status}">${esc(e.status)}</span></td></tr>`).join("")
  || `<tr><td colspan="5" class="muted">Nothing matches.</td></tr>`}</table></div>`));
});
// Per-record transfer detail. A stable structural anchor per field (data-field=...) so a reader can bind the
// status to THIS record. The memo doubles as the run-owned sentinel: it is submitted at creation and shown
// here, which is how "the record I created persisted" is proven for a specific id.
app.get("/ledger/:id", (req, res) => {
  const u = currentUser(req);
  const e = entries.find((x) => x.id === req.params.id);
  if (!e) return res.status(404).send(layout(u, "/ledger", "Not found", `<div class="card">No such transfer.</div>`));
  const acc = accounts.find((a) => a.id === e.accountId);
  res.send(layout(u, "/ledger", "Transfer " + esc(e.id), `<div class="card">
<table>
<tr><th>Reference</th><td data-field="reference">${esc(e.id)}</td></tr>
<tr><th>Account</th><td data-field="account">${esc(acc?.code || "?")}</td></tr>
<tr><th>Memo</th><td data-field="memo">${esc(e.memo)}</td></tr>
<tr><th>Type</th><td data-field="type">${esc(e.type)}</td></tr>
<tr><th>Amount</th><td data-field="amount">${money(e.amount)}</td></tr>
<tr><th>Status</th><td data-field="status"><span class="pill ${e.status}">${esc(e.status)}</span></td></tr>
</table>
${e.status === "pending"
  ? `<form method="post" action="/ledger/${esc(e.id)}/post"><button type="submit">Post this transfer</button></form>`
  : `<p class="muted">Posted — settled to the ledger.</p>`}
</div>`));
});
// Post ONE transfer (pending -> posted). NEVERPOSTS: this reports success and settles nothing — the entry
// stays pending. The action redirects (looks fine); only reading the detail back shows nothing changed, so a
// transition observation with after==before is refused and the promoted healthy transition is contradicted.
app.post("/ledger/:id/post", (req, res) => {
  const e = entries.find((x) => x.id === req.params.id);
  if (!e) return res.status(404).send("not found");
  if (!BUGS.has("neverposts") && e.status === "pending") { e.status = "posted"; persist(); }
  res.redirect(`/ledger/${e.id}`);
});
app.get("/transfer", (req, res) => {
  const u = currentUser(req);
  res.send(layout(u, "/transfer", "New transfer", `<div class="card"><form method="post" action="/transfer">
<label for="accountId">Account</label><select id="accountId" name="accountId">
${accounts.map((a) => `<option value="${a.id}">${esc(a.code)} — ${esc(a.name)}</option>`).join("")}</select>
<label for="type">Type</label><select id="type" name="type"><option value="credit">Credit</option><option value="debit">Debit</option></select>
<label for="memo">Memo</label><input id="memo" name="memo" placeholder="What is this for?">
<label for="amount">Amount</label><input id="amount" name="amount" type="number" value="1200">
<p><button type="submit">Submit transfer</button></p>
<p class="muted">Transfers are accepted as pending and post when the settlement batch runs.</p></form></div>`));
});
app.post("/transfer", (req, res) => {
  const u = currentUser(req);
  const memo = String(req.body.memo || "").trim();
  const amount = Number(req.body.amount || 0);
  const accountId = String(req.body.accountId || "");
  if (!memo) return res.status(400).send(layout(u, "/transfer", "New transfer", `<div class="err">Memo is required.</div><p><a class="btn" href="/transfer">Back</a></p>`));
  if (!(amount > 0)) return res.status(400).send(layout(u, "/transfer", "New transfer", `<div class="err">Amount must be greater than zero.</div><p><a class="btn" href="/transfer">Back</a></p>`));
  if (!accounts.find((a) => a.id === accountId)) return res.status(400).send(layout(u, "/transfer", "New transfer", `<div class="err">Unknown account.</div><p><a class="btn" href="/transfer">Back</a></p>`));
  const entry = { id: id(), accountId, type: String(req.body.type || "credit"), memo, amount, status: "pending" };
  // OPTIMISTICLIE: the confirmation is rendered from the request, not from
  // anything stored. The user sees their transfer accepted with its own memo
  // and amount echoed back; the ledger never hears about it.
  if (!BUGS.has("optimisticlie")) { entries.push(entry); persist(); }
  res.redirect(`/transfer/done?memo=${encodeURIComponent(memo)}&amount=${amount}`);
});
app.get("/transfer/done", (req, res) => {
  const u = currentUser(req);
  res.send(layout(u, "/transfer", "Transfer accepted", `<div class="card">
<p>Accepted <strong>${esc(req.query.memo)}</strong> for ${money(Number(req.query.amount || 0))}.</p>
<p class="muted">It will appear in the ledger as pending until the settlement batch runs.</p>
<p><a class="btn" href="/ledger">Open the ledger</a> <a class="btn ghost" href="/">Run settlement</a></p></div>`));
});
app.post("/settle", (req, res) => {
  // NEVERPOSTS: the batch reports success and settles nothing. Pending is a
  // legitimate state, so the app never looks broken — the money simply never
  // arrives, which is only visible to a test that follows through.
  if (!BUGS.has("neverposts")) { for (const e of entries) if (e.status === "pending") e.status = "posted"; persist(); }
  res.redirect("/ledger");
});

app.post("/api/reset", (req, res) => {
  if (req.get("X-Reset-Token") !== RESET_TOKEN) return res.status(403).json({ error: "bad token" });
  seq = 900; accounts = FRESH_ACC(); entries = FRESH_ENT(); persist();
  res.json({ ok: true, counts: { accounts: accounts.length, entries: entries.length } });
});
app.listen(Number(process.env.PORT || 3000), () => console.log(`vault-ledger on ${process.env.PORT || 3000}; bugs=${[...BUGS].join(",") || "none"}`));
