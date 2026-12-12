// Temporary: emails the newsletter to a throwaway inbox, clicks Unsubscribe, checks Brevo, cleans up.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
const KEY = process.env.KEY, FROM = ["ibisceglia8", "gmail.com"].join("@");
const src = readFileSync("scripts/send-newsletter.mjs", "utf8");
const emailHtml = new Function("SITE", src.slice(src.indexOf("const esc ="), src.indexOf("async function brevo(")) + "; return emailHtml;")("https://ibisceglia8.github.io/Izzy-site/");
const post = JSON.parse(readFileSync("posts.json", "utf8")).posts.find(p => p.slug === "welcome-to-izzy-in-motion");
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function B(method, path, body) {
  const r = await fetch("https://api.brevo.com/v3" + path, { method, headers: { "api-key": KEY, "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); if (!r.ok) throw new Error(method + " " + path + " " + r.status + " " + t.slice(0, 200)); return t ? JSON.parse(t) : {};
}
async function M(method, path, body, tok) {
  const r = await fetch("https://api.mail.tm" + path, { method, headers: { "Content-Type": "application/json", ...(tok ? { Authorization: "Bearer " + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); if (!r.ok) throw new Error("mail.tm " + path + " " + r.status + " " + t.slice(0, 200)); return t ? JSON.parse(t) : {};
}
let list, campaign, email;
try {
  const dom = (await M("GET", "/domains"))["hydra:member"][0].domain;
  email = "izzytest" + Date.now() + "@" + dom; const password = "pw" + Math.random().toString(36).slice(2) + "X9!";
  await M("POST", "/accounts", { address: email, password });
  const tok = (await M("POST", "/token", { address: email, password })).token;
  console.log("Throwaway inbox:", email);
  const folders = await B("GET", "/contacts/folders?limit=10&offset=0");
  list = (await B("POST", "/contacts/lists", { name: "TEMP unsubscribe test", folderId: folders.folders[0].id })).id;
  await B("POST", "/contacts", { email, listIds: [list], updateEnabled: true });
  campaign = (await B("POST", "/emailCampaigns", { name: "TEMP unsubscribe test", subject: post.title, sender: { name: "Izzy Bisceglia", email: FROM }, recipients: { listIds: [list] }, htmlContent: emailHtml(post) })).id;
  await B("POST", "/emailCampaigns/" + campaign + "/sendNow");
  console.log("Test email sent (campaign " + campaign + ", temporary list " + list + "). Waiting for it…");
  let msg = null;
  for (let i = 0; i < 40 && !msg; i++) { await sleep(10000); const m = (await M("GET", "/messages", null, tok))["hydra:member"]; if (m.length) msg = await M("GET", "/messages/" + m[0].id, null, tok); }
  if (!msg) throw new Error("No email arrived within ~7 minutes");
  console.log("Arrived. From:", msg.from?.name, "| Subject:", msg.subject);
  const html = [].concat(msg.html || []).join("");
  const links = [...html.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(m => [m[1].replace(/&amp;/g, "&"), m[2].replace(/<[^>]+>/g, "").trim()]);
  console.log("Links:", links.map(([u, t]) => t + " -> " + new URL(u).host).join(" | "));
  const unsub = links.find(([, t]) => /unsubscribe/i.test(t));
  if (!unsub) throw new Error("No unsubscribe link in the email");
  const b = await chromium.launch({ channel: "chrome" }); const p = await b.newPage();
  await p.goto(unsub[0], { waitUntil: "load" }); await p.waitForTimeout(8000);
  console.log("Unsubscribe page:", new URL(p.url()).host, "| title:", await p.title());
  const txt = async () => (await Promise.all(p.frames().map(f => f.evaluate(() => document.body ? document.body.innerText : "").catch(() => "")))).join(" ").replace(/\s+/g, " ").slice(0, 400);
  console.log("Unsubscribe page says:", await txt());
  await p.screenshot({ path: "unsub-1.png", fullPage: true });
  let clicked = false;
  for (const f of p.frames()) {
    const btn = f.locator('button, input[type=submit], [role=button], a').filter({ hasText: /^\s*unsubscribe\s*$/i }).first();
    const btn2 = f.locator('input[type=submit][value*="nsubscribe"]').first();
    const target = (await btn.count()) ? btn : (await btn2.count()) ? btn2 : null;
    if (target) { await target.click(); clicked = true; break; }
  }
  console.log("Clicked Unsubscribe button:", clicked);
  if (clicked) { await p.waitForTimeout(6000); console.log("After clicking:", await txt()); await p.screenshot({ path: "unsub-2.png", fullPage: true }); }
  await b.close();
  await sleep(10000);
  const c = await B("GET", "/contacts/" + encodeURIComponent(email));
  console.log("RESULT: emailBlacklisted=" + c.emailBlacklisted + " listUnsubscribed=" + JSON.stringify(c.listUnsubscribed) + " listIds=" + JSON.stringify(c.listIds));
} catch (e) { console.error("FAILED:", e.message); process.exitCode = 1; }
finally {
  for (const [m, p] of [["DELETE", email && "/contacts/" + encodeURIComponent(email)], ["DELETE", list && "/contacts/lists/" + list], ["DELETE", campaign && "/emailCampaigns/" + campaign]])
    if (p) await B(m, p).then(() => console.log("cleaned", p.split("/")[1], p.split("/")[2].slice(0, 6))).catch(e => console.log("cleanup note:", e.message));
}
