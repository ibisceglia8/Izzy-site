// Pulls Izzy's posts from the Izzy in Motion Substack RSS feed and writes them to posts.json,
// which both index.html and full.html read to show the newsletter as blog posts.
// Posts already in posts.json are kept even after they drop off the feed (the feed only lists recent posts).
// Run: node scripts/update-substack.mjs [feed.xml]   (Node 18+; no packages to install)
// Pass a saved feed file to test without the network.
import { writeFile, readFile } from "node:fs/promises";

const FEED = "https://izzyinmotion.substack.com/feed";
const OUT = new URL("../posts.json", import.meta.url);

// ---------- tiny XML helpers ----------
const decode = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, "\u00a0").replace(/&amp;/g, "&");
const cdata = s => { const m = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(s); return m ? m[1] : decode(s); };
function tag(xml, name) {
  const m = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">").exec(xml);
  return m ? cdata(m[1]).trim() : "";
}
const attrOf = (s, name) => { const m = new RegExp("\\s" + name + "\\s*=\\s*(\"([^\"]*)\"|'([^']*)')", "i").exec(s); return m ? decode(m[2] ?? m[3]) : null; };
const escAttr = s => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escText = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------- HTML clean-up ----------
// Keeps the writing, headings, lists, quotes, links and photos. Drops Substack's buttons,
// subscribe boxes, scripts and embeds so the post sits in the site's own design.
const KEEP = new Set(["p","h1","h2","h3","h4","h5","h6","ul","ol","li","blockquote","em","i","strong","b","u","s","a","img","figure","figcaption","br","hr","sup","sub","code","pre"]);
const DROP_ALL = new Set(["script","style","form","button","svg","iframe","noscript","input","select","textarea","video","audio","object","embed","template"]);
const DROP_CLASS = /subscription-widget|subscribe-widget|button-wrapper|image-link-expand|share-dialog|footnote-anchor-|captioned-button|digest-post-embed|embedded-post|poll-embed|tweet|youtube|instagram|install-substack|paywall/i;
const VOID = new Set(["img","br","hr","input","source","meta","link","area","base","col","wbr","param","track","embed"]);
const safeUrl = u => u && /^(https?:|mailto:)/i.test(u.trim()) ? u.trim() : null;

function galleryHtml(attrs) {
  try {
    const d = JSON.parse(attrs);
    const g = d.gallery || d;
    const imgs = (g.images || []).map(i => safeUrl(i.src)).filter(Boolean);
    if (!imgs.length) return "";
    return '<figure class="post-gallery">' + imgs.map(src => '<img src="' + escAttr(src) + '" alt="" loading="lazy">').join("") +
      (g.caption ? "<figcaption>" + escText(g.caption) + "</figcaption>" : "") + "</figure>";
  } catch { return ""; }
}

export function cleanHtml(html) {
  const out = [];
  const stack = [];        // [{name, kept, dropping}]
  let dropDepth = 0;       // >0 while inside a dropped element
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)|</g;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith("<!--")) continue;
    if (m[5] !== undefined || m[0] === "<") { if (!dropDepth) out.push(m[5] ?? "&lt;"); continue; }
    const closing = m[1] === "/", name = m[2].toLowerCase(), attrs = m[3] || "", selfClose = m[4] === "/" || VOID.has(name);
    if (closing) {
      // pop to the matching open tag
      let idx = stack.length - 1; while (idx >= 0 && stack[idx].name !== name) idx--;
      if (idx < 0) continue;
      while (stack.length > idx) {
        const t = stack.pop();
        if (t.dropping) dropDepth--;
        else if (t.kept && !dropDepth) out.push("</" + t.name + ">");
      }
      continue;
    }
    const cls = attrOf(attrs, "class") || "";
    if (!dropDepth && name === "div" && /image-gallery-embed/.test(cls)) {
      out.push(galleryHtml(attrOf(attrs, "data-attrs") || "{}"));
      if (!selfClose) { stack.push({ name, dropping: true }); dropDepth++; }
      continue;
    }
    // A YouTube video can't play inside the letter here or in the email, so link to it instead of losing it.
    const yt = !dropDepth && /youtube-wrap/.test(cls) && /^youtube2-([\w-]{6,})$/.exec(attrOf(attrs, "id") || "");
    if (yt) out.push('<p><a href="https://www.youtube.com/watch?v=' + yt[1] + '" target="_blank" rel="noopener">Watch the video on YouTube</a></p>');
    const dropping = DROP_ALL.has(name) || DROP_CLASS.test(cls);
    if (dropping) { if (!selfClose) { stack.push({ name, dropping: true }); dropDepth++; } continue; }
    if (dropDepth) { if (!selfClose) stack.push({ name }); continue; }
    const kept = KEEP.has(name);
    if (kept) {
      let a = "";
      if (name === "a") {
        const href = safeUrl(attrOf(attrs, "href"));
        if (href) a = ' href="' + escAttr(href) + '" target="_blank" rel="noopener"';
      } else if (name === "img") {
        const src = safeUrl(attrOf(attrs, "src"));
        if (!src) continue;
        const alt = attrOf(attrs, "alt") || "";
        a = ' src="' + escAttr(src) + '" alt="' + escAttr(alt) + '" loading="lazy"';
        const w = attrOf(attrs, "width"), h = attrOf(attrs, "height");
        if (w && h && /^\d+$/.test(w) && /^\d+$/.test(h)) a += ' width="' + w + '" height="' + h + '"';
      }
      out.push("<" + name + a + ">");
    }
    if (!selfClose) stack.push({ name, kept });
  }
  while (stack.length) { const t = stack.pop(); if (t.kept && !t.dropping && !dropDepth) out.push("</" + t.name + ">"); if (t.dropping) dropDepth--; }
  return out.join("")
    // Same characters whichever way the feed was read (Substack sends &#8217;, rss2json sends ’), so posts don't flip-flop between runs.
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (m, n) => { const c = n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : +n; return [38, 60, 62, 34].includes(c) ? m : String.fromCodePoint(c); })
    .replace(/&nbsp;/g, "\u00a0")
    .replace(/<a>([\s\S]*?)<\/a>/g, "$1")   // links that lost their address (footnote numbers, unsafe links) become plain text
    .replace(/<(p|h\d|figure|li|a|strong|em|b|i)(\s[^>]*)?>\s*<\/\1>/g, m => /<img/.test(m) ? m : "")
    .replace(/<a\b[^>]*>\s*(<img[^>]*>)\s*<\/a>/g, "$1")   // Substack wraps photos in links to the full-size image
    .replace(/\n{2,}/g, "\n").trim();
}

const toText = html => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
function excerpt(html, n = 220) {
  const paras = html.match(/<p>[\s\S]*?<\/p>/g) || [html];
  const t = toText(paras.join(" "));
  if (t.length <= n) return t;
  return t.slice(0, t.lastIndexOf(" ", n)).replace(/[,;:.\s]+$/, "") + "…";
}

export function parseFeed(xml) {
  const items = xml.split(/<item[\s>]/).slice(1).map(s => s.split("</item>")[0]);
  return items.map(it => {
    const link = tag(it, "link");
    const slug = (/\/p\/([^/?#]+)/.exec(link) || [])[1] || link.replace(/\W+/g, "-");
    const enc = /<enclosure\b[^>]*>/.exec(it);
    const encUrl = enc ? attrOf(enc[0], "url") : null;
    const encType = enc ? attrOf(enc[0], "type") || "" : "";
    const html = cleanHtml(tag(it, "content:encoded"));
    const firstImg = (/<img src="([^"]+)"/.exec(html) || [])[1] || null;
    const pub = new Date(tag(it, "pubDate"));
    return {
      slug,
      title: tag(it, "title"),
      subtitle: tag(it, "description"),
      date: isNaN(pub) ? null : pub.toISOString(),
      url: link,
      cover: (firstImg ? decode(firstImg) : null) || safeUrl(encUrl && encType.startsWith("image") ? encUrl : null),
      excerpt: excerpt(html),
      html
    };
  }).filter(p => p.title && p.html);
}

// Substack refuses requests from GitHub's servers, so when the feed can't be read directly
// it is read through rss2json.com, a free public RSS reader (cached up to about an hour, latest 10 posts).
const RSS2JSON = "https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(FEED);
const UA = "izzy-site-feed-bot (+GitHub Actions)";

export function parseRss2json(d) {
  if (!d || d.status !== "ok" || !Array.isArray(d.items)) throw new Error("rss2json: " + ((d && d.message) || "bad response"));
  return d.items.map(it => {
    const link = it.link || it.guid || "";
    const slug = (/\/p\/([^/?#]+)/.exec(link) || [])[1] || link.replace(/\W+/g, "-");
    const raw = it.content || it.description || "";
    const html = cleanHtml(raw);
    const desc = it.description && it.description !== it.content && !/<[a-z]/i.test(it.description) ? decode(it.description).trim() : "";
    const enc = it.enclosure && (it.enclosure.link || it.enclosure.url);
    const firstImg = (/<img src="([^"]+)"/.exec(html) || [])[1] || null;
    const pub = new Date(String(it.pubDate || "").replace(" ", "T") + (/(Z|[+-]\d\d:?\d\d)$/.test(it.pubDate || "") ? "" : "Z"));
    return {
      slug, title: decode(it.title || "").trim(), subtitle: desc,
      date: isNaN(pub) ? null : pub.toISOString(), url: link,
      cover: (firstImg ? decode(firstImg) : null) || safeUrl(enc) || safeUrl(it.thumbnail),
      excerpt: excerpt(html), html
    };
  }).filter(p => p.title && p.html);
}

async function load(file) {
  if (file) return /^\s*\{/.test(await readFile(file, "utf8")) ? parseRss2json(JSON.parse(await readFile(file, "utf8"))) : parseFeed(await readFile(file, "utf8"));
  const errors = [];
  try {
    const r = await fetch(FEED, { headers: { "user-agent": UA, accept: "application/rss+xml, application/xml, text/xml" } });
    if (!r.ok) throw new Error("feed returned " + r.status);
    const posts = parseFeed(await r.text());
    if (posts.length) return posts;
    errors.push("feed had no posts");
  } catch (e) { errors.push(e.message); }
  try {
    const r = await fetch(RSS2JSON, { headers: { "user-agent": UA, accept: "application/json" } });
    if (!r.ok) throw new Error("rss2json returned " + r.status);
    const posts = parseRss2json(await r.json());
    console.log("Read the feed through rss2json (" + errors.join("; ") + ").");
    return posts;
  } catch (e) { errors.push(e.message); }
  throw new Error("Could not read Substack: " + errors.join("; "));
}

async function main() {
  const fresh = await load(process.argv[2]);
  if (!fresh.length) throw new Error("No posts found in the feed; Substack may have changed its format.");

  let old = { posts: [] };
  try { old = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  const bySlug = new Map((old.posts || []).map(p => [p.slug, p]));
  fresh.forEach(p => bySlug.set(p.slug, p));
  const posts = [...bySlug.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const before = JSON.stringify(old.posts || []);
  if (JSON.stringify(posts) === before) { console.log("No new or changed posts (" + posts.length + " total)."); return; }
  const data = { updated: new Date().toISOString(), source: FEED, posts };
  await writeFile(OUT, JSON.stringify(data, null, 2) + "\n");
  console.log("Wrote " + posts.length + " posts: " + posts.map(p => p.title).join(" | "));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });
