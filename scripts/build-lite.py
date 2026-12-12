#!/usr/bin/env python3
"""Builds lite/index.html from the main index.html.

The lite site is the main site without the run club, the yoga retreat and the shop.
It keeps everything else, newsletter and Substack letters included, and shares the
main site's images, gallery, class schedule and posts.json (one folder up).

Run after changing index.html:   python3 scripts/build-lite.py
Each cut is checked; if the main page changed so a cut no longer matches, the script
stops and names it, so nothing is half removed.
"""
import pathlib, re, sys

# --artifact OUT: write a copy for the Claude artifact instead, whose files sit at the top level
# (img/, gallery/, posts.json beside index.html), so paths are left as they are.
ARTIFACT = sys.argv[sys.argv.index("--artifact") + 1] if "--artifact" in sys.argv else None

ROOT = pathlib.Path(__file__).resolve().parent.parent
s = (ROOT / "index.html").read_text()


def cut(pattern, repl="", count=1, flags=re.S):
    """Replace a regex that must match exactly `count` times."""
    global s
    found = len(re.findall(pattern, s, flags))
    if found != count:
        sys.exit(f"build-lite: expected {count} match(es), found {found}: {pattern[:90]}")
    s = re.sub(pattern, repl, s, flags=flags)


def lit(old, new="", count=1):
    cut(re.escape(old), new.replace("\\", "\\\\"), count)


# ---------- head ----------
cut(r"<title>.*?</title>", "<title>Bisceglia Performance &amp; Wellness</title>")
cut(r'(<meta property="og:url" content="[^"]*?)/?">', r'\1/lite/">')

# ---------- CSS only used by the shop and run club ----------
cut(r"\.chips\{.*?\.disclosure\{[^\n]*\n")
cut(r"\.crew\{[^\n]*\n\.crew img\{[^\n]*\n\.crew \.big\{[^\n]*\n")
cut(r"/\* shop \*/\n\.product \.ph\{[^\n]*\n\.product \.price\{[^\n]*\n")
cut(r"#made \.product \.ph\{[^\n]*\n")

# ---------- navigation ----------
cut(r'<div class="dd"><button type="button" class="dd-btn" aria-expanded="false">Classes &amp; events</button>\s*<div class="dd-menu">.*?</div></div>',
    '<a href="#classes">Classes</a>')
lit('      <a href="#shop">Shop</a>\n')

# ---------- home ----------
cut(r'      <div class="feed-head"><h2>Run club</h2>.*?</article>\n\n')
cut(r'      <div class="feed-head"><h2>Retreats</h2>.*?</article>\n\n')
cut(r'with run club friends wearing matching bracelets" loading="lazy" style="object-position:50% 40%"',
    'with friends wearing matching bracelets" loading="lazy" style="object-position:50% 75%"')
cut(r'      <section id="madeBox".*?</section>\n')

# ---------- story page ----------
cut(r'\s*<a href="#shop" class="nx-shop">.*?</a>(?=\n)')

# ---------- retreat, run club and shop pages ----------
cut(r"<!-- =+ RETREATS =+ -->.*?</section>\n\n")
cut(r"<!-- =+ RUN CLUB =+ -->.*?</section>\n\n")
cut(r"<!-- =+ SHOP =+ -->.*?\n</section>\n\n")

# ---------- contact form and footer ----------
lit("<option>Retreats or run club</option><option>Shop</option>")
cut(r'<a class="doodle foot" href="#shop" title="Izzy\'s artwork: visit the shop" aria-label="([^"]*?)\. Visit the shop">(.*?)</a>',
    r'<span class="doodle foot" role="img" title="Izzy\'s artwork" aria-label="\1">\2</span>')
lit('<li><a href="#retreats">Retreats</a></li><li><a href="#runs">Run Club</a></li><li><a href="#shop">Shop</a></li>')

# ---------- script ----------
cut(r"  const RUNS = \[.*?\n  \];\n\n")
cut(r"  const SHOP = \{.*?\n  \};\n\n")
cut(r"  // Izzy's picks\..*?const PICK_CATS=[^\n]*\n")
cut(r'  const rl=\$\("#runList"\);\n[^\n]*\n\n')
cut(r'  // "Notify me" adds the product.*?\n  \}\);\n\n  let pickCat="All";.*?const hp=\$\("#homePicks"\);.*?\n  \}\);\n\n')
cut(r'  // Home: vertically center the "Made by Izzy" box.*?forEach\(i=>i\.addEventListener\("load",alignMade\)\);\n')
cut(r"    requestAnimationFrame\(alignMade\);\n")
cut(r"    (retreats|runs|shop):\[[^\n]*\n", count=3)
cut(r',retreats:"Retreat list sign-up",runs:"Run club sign-up",shop:"Made by Izzy: first dibs"')
cut(r',retreats:"seated",runs:"warrior",shop:"branch"')
cut(r'retreats:"Retreats · Izzy Bisceglia",runs:"Run Club · Izzy Bisceglia",shop:"Shop · Izzy Bisceglia",')
lit("ART_ALT[k]+\", from Izzy's artwork. Visit the shop\"", "ART_ALT[k]+\", from Izzy's artwork\"")

# Home gallery strip: show the album's replacement photo in place of this one (lite only).
lit('GALLERY.photos.map((ph,i)=>[ph,i]).filter(',
    '// Photos swapped in the strip: the album photo (by id) is shown as the replacement photo instead.\n'
    '      const STRIP_SWAP={"7F5040FC-A7B1-4C53-8827-86CBB0A63FB5":"81D15CB5-650B-4970-80D8-0EC244C2C45C"};\n'
    '      const byGuid=g=>GALLERY.photos.findIndex(p=>p.guid===g);\n'
    '      GALLERY.photos.map((ph,i)=>{ const j=STRIP_SWAP[ph.guid]?byGuid(STRIP_SWAP[ph.guid]):-1; return j>=0?[GALLERY.photos[j],j]:[ph,i]; }).filter(')

# Consult form: the main site has the short form; the lite site keeps the longer one with the math check.
LITE_CONSULT_FORM = '    <form class="form" id="coachForm" data-form="coaching">\n      <h3 id="consultHead">Book a complimentary 60-minute consult</h3>\n      <p class="note" style="margin:-.5rem 0 0"><span class="req" aria-hidden="true">*</span> Required. Everything else is optional.</p>\n      <div class="row">\n        <label>Name <span class="req" aria-hidden="true">*</span><input id="c-name" required aria-required="true" autocomplete="name"></label>\n        <label>Email <span class="req" aria-hidden="true">*</span><input id="c-email" type="email" required aria-required="true" autocomplete="email"></label>\n      </div>\n      <div class="row">\n        <label>Phone<input id="c-phone" type="tel" autocomplete="tel"></label>\n        <label>I\'m interested in\n          <select id="c-type"><option value="" disabled selected>Choose one...</option><option>Personal training</option><option>Nutrition coaching</option><option>Both</option><option>BLean Challenge</option><option>Not sure yet</option></select>\n        </label>\n      </div>\n      <label>Best way to reach you\n        <select id="c-reach"><option value="" disabled selected>Choose one...</option><option>Email</option><option>Phone call</option><option>Text message</option></select>\n      </label>\n      <div class="row">\n        <label>Are you a Best Fitness member?\n          <select id="c-member"><option value="" disabled selected>Choose one...</option><option>Yes</option><option>No</option><option>Thinking about joining</option></select>\n        </label>\n        <label>How did you hear about me?\n          <select id="c-heard"><option value="" disabled selected>Choose one...</option><option>Instagram</option><option>Izzy in Motion newsletter</option><option>A class at Best Fitness</option><option>Best Fitness staff or website</option><option>A friend or family member</option><option>Google search</option><option>Something else</option></select>\n        </label>\n      </div>\n      <label>Anything else you\'d like me to know?<textarea id="c-more"></textarea></label>\n      <div class="captcha" data-captcha>\n        <label for="c-cap">Quick check so I know you\'re human <span class="req" aria-hidden="true">*</span></label>\n        <div class="cap-row"><span class="cap-q" aria-live="polite"></span><input id="c-cap" class="cap-a" data-skip inputmode="numeric" autocomplete="off" required aria-required="true"><button type="button" class="cap-new">New question</button></div>\n      </div>\n      <button class="btn" type="submit">Send my inquiry</button>\n      <p class="note">I reply personally, usually within two days. Or DM "TRAIN" on <a href="https://ig.me/m/_izzyinmotion_" target="_blank" rel="noopener">Instagram</a>. Training and nutrition coaching are booked and billed through Best Fitness.</p>\n    </form>'
# Team sessions (lite only): no separate request form; send coaches to the consult form with Team sessions picked.
LITE_CONSULT_FORM = LITE_CONSULT_FORM.replace('<option>BLean Challenge</option>', '<option>BLean Challenge</option><option>Team sessions</option>', 1)
lit('<a class="btn" href="#teams" data-scroll="teamForm">Request a team session</a>', '<a class="btn" href="#coaching" data-pick="Team sessions">Request a team session</a>')
cut(r'    <form class="form" id="teamForm" data-form="teams">.*?</form>',
    '    <div class="offer" style="text-align:center;padding:2.4rem 1.8rem;align-content:center">\n'
    '      <h3>Request a team session</h3>\n'
    '      <p style="color:var(--muted);font-weight:300;max-width:30rem;margin:0 auto">Book a complimentary consult and tell me about your team: your sport, roster size and what you\'d like to work on. I\'ll follow up with dates and details.</p>\n'
    '      <a class="btn" style="justify-self:center" href="#coaching" data-pick="Team sessions">Book a consult</a>\n'
    '      <p style="margin:0;font-size:.82rem;color:var(--muted)">Team sessions are booked and billed through Best Fitness.</p>\n'
    '    </div>')
lit("Ask in the form and I'll send details.", "Ask when you book a consult and I'll send details.")
lit('Ask in the <a href="#teams">team session form</a> and I\'ll send details.', 'Ask when you <a href="#coaching" data-pick="Team sessions">book a consult</a> and I\'ll send details.')
lit('Fill out the request form on the <a href="#teams">Team sessions page</a>.', '<a href="#coaching" data-pick="Team sessions">Book a consult</a> and tell me about your team.')
cut(r'    <form class="form" id="coachForm" data-form="coaching">.*?</form>', LITE_CONSULT_FORM.replace('\\', '\\\\'))
lit('const r=document.querySelector(\'#c-type input[value="\'+a.dataset.pick+\'"]\'); if(r) r.checked=true;', 'const sel=document.getElementById("c-type"); if(sel) sel.value=a.dataset.pick;')

if ARTIFACT:
    lit('<meta name="claude:viewport-fit-sides" content="cover">', '<link rel="artifact-thumbnail" href="thumb.jpg">\n<meta name="claude:search" content="A personal trainer and yoga teacher\'s website with pages for her story, weekly classes, coaching, nutrition, team sessions, a gallery, FAQ and contact form. It also carries her newsletter letters. Calm sage and cream design with large photos.">\n<meta name="claude:viewport-fit-sides" content="cover">')
    pathlib.Path(ARTIFACT).write_text(s)
    print(f"Wrote {ARTIFACT} ({len(s):,} bytes)")
    sys.exit(0)

# ---------- paths: lite lives one folder down ----------
cut(r'(src|poster|href)="img/', r'\1="../img/', count=len(re.findall(r'(src|poster|href)="img/', s)))
cut(r'(img|src|thumb):"img/', r'\1:"../img/', count=len(re.findall(r'(img|src|thumb):"img/', s)))
cut(r'"(src|thumb)":"img/', r'"\1":"../img/', count=len(re.findall(r'"(src|thumb)":"img/', s)))
cut(r"this\.src='img/", "this.src='../img/", count=len(re.findall(r"this\.src='img/", s)))
lit('fetch("izzy-schedule.json"', 'fetch("../izzy-schedule.json"')
lit('fetch("posts.json"', 'fetch("../posts.json"')
lit('fetch("gallery.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{ if(d&&d.photos&&d.photos.length){ GALLERY=d;',
    'fetch("../gallery.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{ if(d&&d.photos&&d.photos.length){ d.photos.forEach(p=>["src","thumb"].forEach(k=>{ if(p[k]&&!/^(https?:|\\.\\.\\/|\\/)/.test(p[k])) p[k]="../"+p[k]; })); GALLERY=d;')
cut(r'(const SITE_URL="[^"]*?)/?";', r'\1/lite/";')

# ---------- final check: nothing left that points at removed pages ----------
left = re.findall(r'#(runs|retreats|shop)\b|data-view="(runs|retreats|shop)"|homePicks|madeBox|runList', s)
if left:
    sys.exit(f"build-lite: leftover references: {left[:10]}")
bad = re.findall(r'(?<![./])\bimg/[\w-]+\.(?:webp|jpg|png|svg|mp4)', s)
bad = [b for b in bad if not re.search(r'\.\./' + re.escape(b), s)]
if bad:
    sys.exit(f"build-lite: image paths not pointed at ../img: {bad[:10]}")

(ROOT / "lite" / "index.html").write_text(s)
print(f"Wrote lite/index.html ({len(s):,} bytes)")
