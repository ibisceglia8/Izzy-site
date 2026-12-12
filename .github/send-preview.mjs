// Temporary: signs Izzy up through the live site's newsletter box, then emails the Welcome letter to Izzy only.
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
const KEY = process.env.KEY, ME = ["ibisceglia8", "gmail.com"].join("@");
const src = readFileSync("scripts/send-newsletter.mjs", "utf8");
const emailHtml = new Function("SITE", src.slice(src.indexOf("const esc ="), src.indexOf("async function brevo(")) + "; return emailHtml;")("https://ibisceglia8.github.io/Izzy-site/");
const post = JSON.parse(readFileSync("posts.json", "utf8")).posts.find(p => p.slug === "welcome-to-izzy-in-motion");
async function B(method, path, body) {
  const r = await fetch("https://api.brevo.com/v3" + path, { method, headers: { "api-key": KEY, "Content-Type": "application/json", Accept: "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); if (!r.ok) throw new Error(method + " " + path.split("?")[0].replace(/[^/]*@[^/]*/, "ME") + " " + r.status + " " + t.slice(0, 200)); return t ? JSON.parse(t) : {};
}
let list;
try {
  const b = await chromium.launch({ channel: "chrome" }); const p = await b.newPage();
  p.on("response", async r => { if (r.request().method() === "POST") console.log("Site sign-up response:", r.status(), (await r.text()).slice(0, 120)); });
  await p.goto("https://ibisceglia8.github.io/Izzy-site/?v=" + Date.now() + "#newsletter", { waitUntil: "networkidle" });
  const f = p.locator("form[data-nl]:visible").first();
  await f.locator("input[type=email]").fill(ME); await f.locator("button").click(); await p.waitForTimeout(5000);
  console.log("Thanks message shown:", await f.locator(".nl-done").isVisible());
  await b.close();
  await new Promise(r => setTimeout(r, 10000));
  const c = await B("GET", "/contacts/" + encodeURIComponent(ME));
  console.log("Izzy on the main list:", (c.listIds || []).includes(2), "| blacklisted:", c.emailBlacklisted);
  const folders = await B("GET", "/contacts/folders?limit=10&offset=0");
  list = (await B("POST", "/contacts/lists", { name: "TEMP preview for Izzy", folderId: folders.folders[0].id })).id;
  await B("POST", "/contacts/lists/" + list + "/contacts/add", { emails: [ME] });
  const camp = (await B("POST", "/emailCampaigns", { name: "Preview for Izzy: " + post.title, subject: post.title, sender: { name: "Izzy Bisceglia", email: ME }, recipients: { listIds: [list] }, htmlContent: emailHtml(post) })).id;
  await B("POST", "/emailCampaigns/" + camp + "/sendNow");
  console.log("Sent the Welcome letter to Izzy only (campaign " + camp + ", temporary list " + list + ").");
  await new Promise(r => setTimeout(r, 60000));
  const st = await B("GET", "/emailCampaigns/" + camp);
  console.log("Campaign status:", st.status, "| delivered:", st.statistics?.globalStats?.delivered, "| sent:", st.statistics?.globalStats?.sent);
} catch (e) { console.error("FAILED:", e.message); process.exitCode = 1; }
finally { if (list) await B("DELETE", "/contacts/lists/" + list).then(() => console.log("Removed the temporary list.")).catch(e => console.log("cleanup:", e.message)); }
