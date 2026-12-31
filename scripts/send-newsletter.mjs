// Emails each new Izzy in Motion letter to the website's email subscribers through Brevo.
// Runs after update-substack.mjs in the "Import Substack posts" workflow.
//
// Needs the repo secret BREVO_API_KEY. Without it the script does nothing.
// Optional repo variables: BREVO_LIST_ID (the Brevo contact list to send to, default 2, Brevo's
// first list) and NEWSLETTER_FROM (the sender address, which must be verified in Brevo).
//
// newsletter-sent.json remembers which letters were already emailed. The first run with a key
// only records the letters that exist then, so old letters are never sent out.
// Run: node scripts/send-newsletter.mjs            (DRY_RUN=1 prints what it would send)
import { readFile, writeFile } from "node:fs/promises";

const POSTS = new URL("../posts.json", import.meta.url);
const SENT = new URL("../newsletter-sent.json", import.meta.url);
const SITE = "https://izzybisceglia.com/";
const KEY = (process.env.BREVO_API_KEY || "").trim();
const LIST = Number(process.env.BREVO_LIST_ID || 2);
const FROM = process.env.NEWSLETTER_FROM || "izzy@izzybisceglia.com";
const DRY = process.env.DRY_RUN === "1";

if (!KEY && !DRY) { console.log("No BREVO_API_KEY secret yet: not sending email."); process.exit(0); }

// Health check on every run with a key: the key works, the list exists, the sender is verified.
// Logs only yes/no and counts, never addresses, because the Actions log is public.
async function brevoGet(path) {
  const r = await fetch("https://api.brevo.com/v3" + path, { headers: { "api-key": KEY, "Accept": "application/json" } });
  const text = await r.text();
  if (!r.ok) throw new Error("GET " + path + " failed (" + r.status + "): " + text.slice(0, 200));
  return JSON.parse(text);
}
if (KEY) {
  try {
    const acct = await brevoGet("/account");
    console.log("Brevo key works. Plan: " + (acct.plan || []).map(p => p.type + (p.credits != null ? " (" + p.credits + " credits)" : "")).join(", "));
  } catch (e) {
    const kind = KEY.startsWith("xsmtpsib-") ? "an SMTP key (Brevo needs an API key, which starts with xkeysib-)"
      : KEY.trim().startsWith("xkeysib-") ? "an API key (xkeysib-)" : "not a Brevo API key (it should start with xkeysib-)";
    console.error("Brevo key check failed: " + e.message);
    console.error("The saved secret looks like " + kind + "; length " + KEY.length + (process.env.BREVO_API_KEY !== KEY ? ", with spaces or a line break at the ends (now trimmed)" : "") + ".");
    process.exit(1);
  }
  try {
    const list = await brevoGet("/contacts/lists/" + LIST);
    console.log("Contact list " + LIST + " found: " + (list.uniqueSubscribers ?? list.totalSubscribers ?? "?") + " contact(s).");
  } catch (e) { console.error("Contact list " + LIST + " not found. Set the repo variable BREVO_LIST_ID. " + e.message); }
  try {
    const s = await brevoGet("/senders");
    const me = (s.senders || []).find(x => (x.email || "").toLowerCase() === FROM.toLowerCase());
    console.log("Sender address is " + (me ? (me.active ? "verified" : "added but NOT verified yet") : "NOT added in Brevo yet") + ".");
  } catch (e) { console.error("Sender check failed: " + e.message); }
}

// The newest Brevo campaigns. Used so a letter Brevo already sent is never sent twice, even if
// saving newsletter-sent.json failed, and a draft whose send failed is reused, not duplicated.
let campaigns = [];
if (KEY) {
  try {
    campaigns = (await brevoGet("/emailCampaigns?limit=50&sort=desc&excludeHtmlContent=true")).campaigns || [];
    console.log("Campaign lookup works: " + campaigns.length + " recent campaign(s).");
  } catch (e) { console.error("Campaign lookup failed: " + e.message); }
}

const posts = (JSON.parse(await readFile(POSTS, "utf8")).posts || []).filter(p => p.slug && p.html);
let sent = null;
try { sent = JSON.parse(await readFile(SENT, "utf8")); } catch { /* first run */ }

if (!sent) {
  sent = { note: "Letters already emailed to subscribers (or that existed before email sending started).", sent: posts.map(p => p.slug) };
  await writeFile(SENT, JSON.stringify(sent, null, 2) + "\n");
  console.log("First run: recorded " + posts.length + " existing letter(s) as already sent. New letters will be emailed from now on.");
  process.exit(0);
}

const fresh = posts.filter(p => !sent.sent.includes(p.slug)).sort((a, b) => new Date(a.date) - new Date(b.date));
if (!fresh.length) { console.log("No new letters to email."); process.exit(0); }

const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function emailHtml(p) {
  const link = SITE + "#post/" + encodeURIComponent(p.slug);
  return `<!doctype html><html><body style="margin:0;background:#F6F3EC">
<div style="max-width:620px;margin:0 auto;padding:28px 20px;font-family:Georgia,'Times New Roman',serif;color:#1D201B;font-size:17px;line-height:1.6">
<p style="font-family:Helvetica,Arial,sans-serif;font-size:12px;letter-spacing:.16em;text-transform:uppercase;color:#5F665A;margin:0 0 12px">Izzy in Motion</p>
<h1 style="font-weight:500;font-size:30px;line-height:1.2;margin:0 0 8px">${esc(p.title)}</h1>
${p.subtitle ? `<p style="color:#5F665A;margin:0 0 20px">${esc(p.subtitle)}</p>` : ""}
${p.cover && !p.html.includes(p.cover.split("/").pop()) ? `<img src="${esc(p.cover)}" alt="" style="width:100%;height:auto;border-radius:4px;margin:0 0 20px">` : ""}
<div>${p.html.replace(/<img /g, '<img style="max-width:100%;height:auto" ')}</div>
<p style="margin:28px 0 0"><a href="${link}" style="color:#4F5E47">Read this letter on the website</a></p>
<p style="font-family:Helvetica,Arial,sans-serif;font-size:12px;color:#5F665A;margin:28px 0 0">You're getting this because you signed up on Izzy Bisceglia's website. <a href="{{ unsubscribe }}" style="color:#5F665A">Unsubscribe</a></p>
</div></body></html>`;
}

async function brevo(path, body) {
  const r = await fetch("https://api.brevo.com/v3" + path, {
    method: "POST",
    headers: { "api-key": KEY, "Content-Type": "application/json", "Accept": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(path + " failed (" + r.status + "): " + text.slice(0, 300));
  return text ? JSON.parse(text) : {};
}

let failed = false;
for (const p of fresh) {
  const campaign = {
    name: "Izzy in Motion: " + p.title + " (" + p.slug + ")",
    subject: p.title,
    ...(p.subtitle ? { previewText: p.subtitle } : {}),
    sender: { name: "Izzy Bisceglia", email: FROM },
    replyTo: FROM,
    recipients: { listIds: [LIST] },
    htmlContent: emailHtml(p),
  };
  if (DRY) { console.log("[dry run] would email list " + LIST + ": " + p.title + " (" + campaign.htmlContent.length + " bytes)"); continue; }
  try {
    const same = campaigns.filter(c => c.name === campaign.name);
    if (same.some(c => ["sent", "queued", "in_process", "inProcess"].includes(c.status))) {
      console.log("Already sent by Brevo, not sending again: " + p.title);
      sent.sent.push(p.slug);
      await writeFile(SENT, JSON.stringify(sent, null, 2) + "\n");
      continue;
    }
    const draft = same.find(c => c.status === "draft");
    const id = draft ? draft.id : (await brevo("/emailCampaigns", campaign)).id;
    await brevo("/emailCampaigns/" + id + "/sendNow", {});
    sent.sent.push(p.slug);
    await writeFile(SENT, JSON.stringify(sent, null, 2) + "\n");  // saved after each letter, so a later failure can't cause a resend
    console.log("Emailed: " + p.title);
  } catch (e) {
    failed = true;
    console.error("Could not email " + p.title + ": " + e.message);
  }
}
if (failed) process.exit(1);
