# -*- coding: utf-8 -*-
"""Builds Sources/.../Resources/presets.js — run from the project root:

    python3 tools/build_presets.py Sources/OutboxStudio/Resources/presets.js

Builds presets.js — four starter emails rebuilt from printed newsletter designs.

Every picture is a placehold.co placeholder on purpose: the pre-send check
flags placehold.co, so "Check before sending" lists each one a person still
has to swap for their own.
"""
import json, io, sys

SANS = "Arial, 'Helvetica Neue', Helvetica, sans-serif"
SERIF = "Georgia, 'Times New Roman', Times, serif"
TREB = "'Trebuchet MS', 'Lucida Grande', Tahoma, sans-serif"

def sp(text, color="#333333", size=16, weight=400, align="left", font=SANS,
       ls="normal", lh=1.5, extra=""):
    """The eb-style wrapper every text/header element carries."""
    return ('<span class="eb-style" style="display:block;color:%s;text-align:%s;'
            'font-size:%dpx;font-weight:%s;letter-spacing:%s;line-height:%s;'
            'font-family:%s;%s">%s</span>'
            % (color, align, size, weight, ls, lh, font, extra, text))

def paras(*items, **kw):
    """Body copy: each item its own <p>, with a gap between them."""
    gap = kw.get("gap", 14)
    out = []
    for i, t in enumerate(items):
        mb = 0 if i == len(items) - 1 else gap
        out.append('<p style="margin: 0 0 %dpx;">%s</p>' % (mb, t))
    return "".join(out)

def pad(el, padding):
    if padding is None:
        el["paddingMode"] = "uniform"
    elif isinstance(padding, (int, float)):
        el["paddingMode"] = "uniform"
        el["padding"] = padding
    else:
        el["paddingMode"] = "sides"
        el["padding"] = padding
    return el

def header(text, padding=None, **kw):
    return pad({"type": "header", "text": sp(text, **kw), "hideOn": "none"}, padding)

def body(html, padding=None, **kw):
    return pad({"type": "text", "text": sp(html, **kw), "hideOn": "none"}, padding)

def image(w, h, bg, fg, label, width=0, radius=0, align="center",
          alt="Replace me", padding=None, full_mobile=True):
    src = "https://placehold.co/%dx%d/%s/%s?text=%s" % (w, h, bg, fg, label.replace(" ", "+"))
    return pad({"type": "image", "src": src, "alt": alt, "title": "", "width": width,
                "align": align, "href": "", "radius": radius, "fullMobile": full_mobile,
                "hideOn": "none"}, padding)

def cta(text, bg, fg="#ffffff", radius=0, align="center", padding=10, href="#", **kw):
    e = {"type": "cta", "text": text, "href": href, "bgColor": bg, "textColor": fg,
         "align": align, "radius": radius, "hideOn": "none"}
    e.update(kw)
    return pad(e, padding)

def divider(color, padding=6):
    return pad({"type": "divider", "color": color, "hideOn": "none"}, padding)

def spacer(h):
    return {"type": "spacer", "height": h, "hideOn": "none", "paddingMode": "uniform"}

def col(width, elements, bg="", padding=8, radius=0, border=None):
    c = {"config": {"width": width, "bgColor": bg, "padding": padding,
                    "borderStyle": "none", "borderWidth": 0, "borderColor": "#000000",
                    "cornerRadius": radius},
         "elements": elements}
    if border:
        c["config"].update(border)
    return c

def row(cols, bg="", content_bg="transparent", gap=0, radius=0, content_padding=0,
        stack=True, valign="top"):
    return {"config": {"valign": valign, "stackMobile": stack, "stackOrder": "normal",
                       "hideOn": "none", "gap": gap, "bgColor": bg,
                       "contentBgColor": content_bg, "contentBgImage": "",
                       "borderStyle": "none", "borderWidth": 0, "borderColor": "#000000",
                       "cornerRadius": radius, "contentPadding": content_padding},
            "columns": cols}

def doc(body_bg, content_bg, link, width=680, font=""):
    return {"bodyBgColor": body_bg, "bodyBgImage": "", "contentWidth": width,
            "contentAlign": "center", "contentBgColor": content_bg,
            "defaultFont": font, "linkColor": link, "language": "en"}

LOREM1 = ("Swap this for your own words. A short opening paragraph works best — "
          "say what happened, who it mattered to, and what you want people to do next.")
LOREM2 = ("Keep paragraphs short. Most people read email on a phone, so three or four "
          "lines per block is plenty before a picture or a heading gives their eyes a rest.")
LOREM3 = ("Add a link to the full story on your site, and people who want the detail "
          "can go and find it.")

T = {}

# ======================================================================
# 1. CORPORATE BOLD — purple/magenta, two-tone masthead, sidebar card
# ======================================================================
# Colours sampled from the printed page.
PUR, MAG, MAG_DK = "#6d399c", "#9c3969", "#7d2d53"
T["corporate-bold"] = {
    "name": "Corporate Bold",
    "document": doc("#f4f1f7", "#ffffff", PUR, 680),
    "rows": [
        # masthead: narrow brand panel + big title block
        row([
            col(2, [
                header("Salford<br>&amp; Co.", color="#ffffff", size=22, weight=700,
                       align="left", font=SANS, lh=1.2, padding="22 8 22 18"),
            ], bg=PUR, padding=0),
            col(10, [
                header("Business", color="#ffffff", size=17, weight=400, align="left",
                       font=SANS, padding="32 20 0 28"),
                header("Vol. 09", color="#ffffff", size=15, weight=400, align="right",
                       font=SANS, padding="0 20 0 28"),
                header("NEWSLETTER", color="#ffffff", size=60, weight=700, align="left",
                       font=SANS, lh=1.0, ls="-1.5px", padding="6 20 44 28"),
            ], bg=MAG, padding=0),
        ], bg=MAG),

        # sidebar card + lead story
        row([
            col(5, [
                header("Trending Now", color="#ffffff", size=22, weight=700,
                       font=SANS, padding="26 28 8 28"),
                body(paras(LOREM1), color="#f6e7f0", size=15, lh=1.6,
                     padding="0 28 22 28"),
                header("Smart Moves", color="#ffffff", size=22, weight=700,
                       font=SANS, padding="10 28 8 28"),
                body(paras(LOREM2), color="#f6e7f0", size=15, lh=1.6,
                     padding="0 28 22 28"),
                header("Inside Story", color="#ffffff", size=22, weight=700,
                       font=SANS, padding="10 28 8 28"),
                body(paras(LOREM3), color="#f6e7f0", size=15, lh=1.6,
                     padding="0 28 28 28"),
            ], bg=MAG, padding=0, radius=18),
            col(7, [
                image(640, 400, "ffe5da", "7d2d53", "Your photo", radius=10,
                      alt="Replace with your own photo", padding="16 0 16 26"),
                header("Trending Now", color="#2b2b33", size=22, weight=700,
                       font=SANS, padding="0 0 8 26"),
                body(paras(LOREM1, LOREM2), color="#2f2f2f", size=15, lh=1.6,
                     padding="0 0 18 26"),
                header("Action Step", color="#2b2b33", size=22, weight=700,
                       font=SANS, padding="0 0 8 26"),
                body(paras(LOREM3), color="#2f2f2f", size=15, lh=1.6,
                     padding="0 0 10 26"),
            ], padding=0),
        ], content_padding=16),

        # two short columns
        row([
            col(6, [
                header("Tools &amp; Resources", color="#2b2b33", size=21, weight=700,
                       font=SANS, padding="6 10 6 26"),
                body(paras(LOREM3), color="#2f2f2f", size=14, lh=1.6,
                     padding="0 10 14 26"),
            ]),
            col(6, [
                header("Quote of the Week", color="#2b2b33", size=21, weight=700,
                       font=SANS, padding="6 16 6 10"),
                body(paras("&ldquo;Put the line you want people to remember here.&rdquo;"),
                     color="#2f2f2f", size=14, lh=1.6, padding="0 16 14 10"),
            ]),
        ]),

        # footer pill
        row([
            col(12, [
                header("Our Website:", color="#e4d4f0", size=13, weight=700, align="left",
                       font=SANS, ls="1px", padding="16 16 2 26"),
                header("www.yoursite.com", color="#ffffff", size=18, weight=700,
                       align="left", font=SANS, padding="0 16 18 26"),
            ], bg=PUR, padding=0, radius=18),
        ], content_padding=16),
        row([col(12, [spacer(18)])]),
    ],
}

# ======================================================================
# 2. CHARITY PRESS — green, newspaper masthead, rules top and bottom
# ======================================================================
# One ink throughout, sampled from the printed page: the headline, every
# rule, the bar under the photo and the bottom band are all this green.
GRN = "#044c34"
T["charity-press"] = {
    "name": "Charity Press",
    "document": doc("#ffffff", "#ffffff", GRN, 680),
    "rows": [
        row([col(12, [spacer(18), divider(GRN, 0)], padding=0)], content_padding=20),
        row([
            col(4, [header("Issue #10", color="#111111", size=16, weight=700, font=SANS,
                           padding="20 4 20 0")]),
            col(4, [header("Your Charity", color="#111111", size=16, weight=700,
                           align="center", font=SANS, padding="20 4 20 4")]),
            col(4, [header("5 July 2035", color="#111111", size=16, weight=700,
                           align="right", font=SANS, padding="20 0 20 4")]),
        ], content_padding=20, stack=False),
        row([col(12, [divider(GRN, 0)], padding=0)], content_padding=20),
        row([col(12, [
            header("MAKING A DIFFERENCE TOGETHER", color=GRN, size=50, weight=700,
                   align="center", font=SANS, lh=1.0, ls="-1px", padding="2 0 24 0"),
            divider(GRN, 0),
            header("CELEBRATING IMPACTFUL INITIATIVES AND COMMUNITY SUPPORT",
                   color="#111111", size=17, weight=700, align="left", font=SANS,
                   ls="0.5px", padding="22 0 20 0"),
        ], padding=0)], content_padding=20),
        row([col(12, [
            image(1200, 455, "d7e2db", "044c34", "Lead photo",
                  alt="Replace with your lead photo", padding="0 0 16 0"),
        ], padding=0)], content_padding=20),
        row([
            col(5, [
                header("Brief overview of your mission and vision", color=GRN, size=22,
                       weight=700, font=SANS, lh=1.15, padding="0 12 10 0"),
                body(paras(LOREM1, LOREM2), color="#1a1a1a", size=15, lh=1.7,
                     padding="0 12 12 0"),
            ], padding=0),
            col(7, [
                image(560, 484, "d7e2db", "044c34", "Photo",
                      alt="Replace with your photo", padding="0 0 26 0"),
            ], padding=0),
        ], content_padding=20),
        # The bar under the photo is a green table cell, not a coloured span:
        # Outlook's Word engine won't paint a background on an inline span.
        row([
            col(5, [spacer(24)], padding=0),
            col(7, [spacer(24)], bg=GRN, padding=0),
        ], content_padding=20, stack=False),
        row([col(12, [
            body(paras(LOREM3), color="#1a1a1a", size=15, lh=1.7, padding="26 0 26 0"),
            divider(GRN, 0),
        ], padding=0)], content_padding=20),
        row([
            col(4, [header("+1 (234) 567-890", color="#1a1a1a", size=13, weight=400,
                           font=SANS, padding="20 4 20 0")]),
            col(4, [header("hello@yoursite.com", color="#1a1a1a", size=13, weight=400,
                           align="center", font=SANS, padding="20 4 20 4")]),
            col(4, [header("123 Anywhere St., Any City", color="#1a1a1a", size=13,
                           weight=400, align="right", font=SANS, padding="20 0 20 4")]),
        ], content_padding=20, stack=False),
        row([col(12, [divider(GRN, 0)], padding=0)], content_padding=20),
        row([col(12, [spacer(24)], bg=GRN, padding=0)]),
    ],
}

# ======================================================================
# 3. MODERN AGENCY — cream/tan/brown, big serif wordmark, stat blocks
# ======================================================================
CREAM, TAN, BRN, INK = "#fffbf2", "#bb8b64", "#594946", "#1a1a1a"
CHIP = ('<span style="background-color:#bb8b64;color:#ffffff;'
        'padding:3px 8px;">&nbsp;%s&nbsp;</span>')
T["modern-agency"] = {
    "name": "Modern Agency",
    "document": doc(CREAM, CREAM, BRN, 680),
    "rows": [
        # thin top line: name, rule, dot
        row([
            col(4, [header("Dynamic Agency", color=INK, size=15, weight=400, font=SANS,
                           padding="20 4 6 0")]),
            col(7, [divider(INK, "30 4 0 4")]),
            col(1, [header("&#9679;", color=TAN, size=22, weight=400, align="right",
                           font=SANS, padding="20 0 0 4")]),
        ], content_padding=20),

        # wordmark, with the roundup stacked beside it
        row([
            col(8, [header("Newsletter", color=BRN, size=84, weight=400, font=SERIF,
                           lh=1.0, ls="-2px", padding="0 0 8 0")], padding=0),
            col(4, [
                header("Weekly<br>Business<br>Roundup", color=INK, size=13, weight=400,
                       align="right", font=SANS, lh=1.4, padding="26 0 0 8"),
                header("Since 2020", color=INK, size=13, weight=400, align="right",
                       font=SANS, padding="34 0 14 8"),
            ], padding=0),
        ], content_padding=20, valign="top"),

        # photo + intro panel
        row([
            col(7, [image(700, 540, "e2d5c5", "594946", "Your photo",
                          alt="Replace with your photo", padding="0 8 0 0")], padding=0),
            col(5, [
                header("A quick overview of this week&rsquo;s progress, results and news",
                       color="#ffffff", size=19, weight=400, font=SANS, lh=1.35,
                       padding="18 16 10 16"),
                body(paras(LOREM1), color="#fbf3e9", size=14, lh=1.55,
                     padding="0 16 18 16"),
            ], bg=TAN, padding=0),
        ], content_padding=20),
        row([col(12, [spacer(18)])]),

        # section heading + first stat beside a photo on an offset tan block
        row([
            col(6, [
                header("Weekly Performance &nbsp;&rarr;", color=INK, size=34, weight=400,
                       font=SANS, lh=1.1, padding="0 10 14 0"),
                header("25% Sales Growth", color=INK, size=17, weight=700, font=SANS,
                       padding="0 10 6 0"),
                body(paras(LOREM2), color="#3d3d3d", size=14, lh=1.55, padding="0 10 14 0"),
            ], padding=0),
            col(6, [image(560, 620, "e2d5c5", "594946", "Photo",
                          alt="Replace with your photo", padding="0 0 14 14")],
                bg=TAN, padding=0),
        ], content_padding=20),

        # the pair of stats, side by side under the photo
        row([
            col(6, [
                header("12 New Clients", color=INK, size=17, weight=700, font=SANS,
                       padding="14 10 6 0"),
                body(paras(LOREM3), color="#3d3d3d", size=14, lh=1.55, padding="0 10 8 0"),
            ], padding=0),
            col(6, [
                header("6 Projects Shipped", color=INK, size=17, weight=700, font=SANS,
                       padding="14 0 6 10"),
                body(paras(LOREM3), color="#3d3d3d", size=14, lh=1.55, padding="0 0 8 10"),
            ], padding=0),
        ], content_padding=20),

        # quote panel + event panel
        row([
            col(6, [
                body(paras(LOREM1), color="#ffffff", size=14, lh=1.55,
                     padding="16 16 16 16"),
            ], bg=TAN, padding=0),
            col(6, [
                header("Event Details:", color="#ffffff", size=20, weight=700, font=SANS,
                       padding="16 16 10 16"),
                body(paras("<strong>Date:</strong> " + CHIP % "02 May, 2027",
                           "<strong>Time:</strong> " + CHIP % "8:30am",
                           "<strong>Location:</strong> " + CHIP % "123 Anywhere St., Any City",
                           gap=10),
                     color="#ffffff", size=14, lh=1.9, padding="0 16 18 16"),
            ], bg=BRN, padding=0),
        ], gap=12, content_padding=20),

        # footer panel beside a photo
        row([
            col(6, [
                header("Read More Updates", color="#ffffff", size=20, weight=700,
                       font=SANS, padding="16 16 10 16"),
                body(paras("Our Email<br>hello@yoursite.com",
                           "Our Website<br>www.yoursite.com", gap=12),
                     color="#fbf3e9", size=14, lh=1.5, padding="0 16 18 16"),
            ], bg=TAN, padding=0),
            col(6, [image(560, 620, "e2d5c5", "594946", "Photo",
                          alt="Replace with your photo", padding="0 0 0 12")], padding=0),
        ], gap=12, content_padding=20),
        row([col(12, [spacer(18)])]),
    ],
}

# ======================================================================
# 4. EDITORIAL SOFT — ivory/gold, serif display, centred feature + buttons
# ======================================================================
IVORY, GOLD, SOFT = "#fffbf2", "#bb8b64", "#000000"
T["editorial-soft"] = {
    "name": "Editorial Soft",
    "document": doc(IVORY, IVORY, GOLD, 680),
    "rows": [
        row([
            col(7, [header("REALLY GREAT SITE", color=SOFT, size=20, weight=700,
                           font=SANS, ls="2px", padding="18 4 14 0")]),
            col(5, [header("#1 &nbsp;|&nbsp; OCT 2023", color=SOFT, size=20, weight=700,
                           align="right", font=SANS, ls="2px", padding="18 0 14 4")]),
        ], content_padding=44),
        row([col(12, [divider(SOFT, 0)], padding=0)], content_padding=0),
        row([col(12, [
            header("WELCOME TO OUR", color=SOFT, size=14, weight=700, align="center",
                   font=SANS, ls="3px", padding="26 0 6 0"),
            header("Weekly Newsletter", color=SOFT, size=54, weight=400, align="center",
                   font=SERIF, lh=1.1, padding="0 0 4 0"),
            header("we&rsquo;re so glad you&rsquo;re here!", color="#594946", size=19,
                   weight=400, align="center", font=SERIF, padding="0 0 6 0",
                   extra="font-style:italic;"),
        ], padding=0)], content_padding=44),
        row([col(12, [divider(SOFT, 0)], padding=0)], content_padding=0),
        row([
            col(5, [image(520, 908, "efe3d5", "8a7a60", "Your photo",
                          alt="Replace with your photo", padding="26 10 20 0")], padding=0),
            col(7, [
                header("HEY, HOW ARE YOU?", color=SOFT, size=14, weight=700, font=SANS,
                       ls="2px", padding="26 0 4 10"),
                header("A Studio Update", color=SOFT, size=36, weight=400, font=SERIF,
                       lh=1.15, padding="0 0 10 10"),
                body(paras(LOREM1, LOREM2, LOREM3, gap=8), color="#000000", size=15, lh=1.5,
                     padding="0 0 20 10"),
            ], padding=0),
        ], content_padding=44),
        row([col(12, [divider(SOFT, 0)], padding=0)], content_padding=0),
        row([
            col(8, [
                header("New Team Member Alert", color=SOFT, size=34, weight=400,
                       font=SERIF, lh=1.15, padding="24 10 6 0"),
                header("THIS IS OLIVIA, OUR NEW MANAGER!", color=SOFT, size=13, weight=700,
                       font=SANS, ls="2px", padding="0 10 10 0"),
                body(paras(LOREM2), color="#000000", size=15, lh=1.5, padding="0 10 20 0"),
            ], padding=0),
            col(4, [image(460, 460, "efe3d5", "8a7a60", "Photo",
                          alt="Replace with your photo", padding="24 0 20 10")], padding=0),
        ], content_padding=44),
        row([col(12, [
            image(1200, 496, "efe3d5", "8a7a60", "Feature photo",
                  alt="Replace with your feature photo", padding="8 0 16 0"),
            header("Our Latest Client Project", color=SOFT, size=36, weight=400,
                   align="center", font=SERIF, lh=1.15, padding="0 0 6 0"),
            header("WE ABSOLUTELY LOVED WORKING WITH THIS CLIENT!", color=SOFT, size=14,
                   weight=700, align="center", font=SANS, ls="2px", padding="0 0 10 0"),
            body(paras(LOREM1), color="#000000", size=15, lh=1.5, align="center",
                 padding="0 20 16 20"),
            cta("SEE FULL CASE STUDY", GOLD, padding="0 0 4 0"),
        ], padding=0)], content_padding=44),
        row([col(12, [divider(SOFT, 0)], padding=0)], content_padding=0),
        row([
            col(6, [
                image(540, 306, "efe3d5", "8a7a60", "Photo",
                      alt="Replace with your photo", padding="22 10 14 0"),
                header("Coming Up", color=SOFT, size=34, weight=400, align="center",
                       font=SERIF, padding="0 10 4 0"),
                header("X2 WORKSHOPS", color=SOFT, size=12, weight=700, align="center",
                       font=SANS, ls="2px", padding="0 10 8 0"),
                body(paras(LOREM3), color="#000000", size=14, lh=1.5, align="center",
                     padding="0 10 12 0"),
                cta("FIND OUT MORE", GOLD, padding="0 10 22 0"),
            ], padding=0),
            col(6, [
                image(540, 306, "efe3d5", "8a7a60", "Photo",
                      alt="Replace with your photo", padding="22 0 14 10"),
                header("Free Resource", color=SOFT, size=34, weight=400, align="center",
                       font=SERIF, padding="0 0 4 10"),
                header("LEARN HOW TO DO IT YOURSELF", color=SOFT, size=12, weight=700,
                       align="center", font=SANS, ls="2px", padding="0 0 8 10"),
                body(paras(LOREM3), color="#000000", size=14, lh=1.5, align="center",
                     padding="0 0 12 10"),
                cta("INSTANT DOWNLOAD", GOLD, padding="0 0 22 10"),
            ], padding=0),
        ], content_padding=44),
    ],
}

out = io.open(sys.argv[1], "w", encoding="utf-8")
out.write("""// Starter emails that ship with the app, rebuilt from printed newsletter
// designs. Keyed by id; each has { name, document, rows } — the same shape
// templates.js uses, and merged into the same place the Templates menu reads.
//
// Every picture is a placehold.co placeholder on purpose: "Check before
// sending" flags that host, so each one a person still has to swap shows up
// in the list instead of going out as a grey box.
//
// Generated by build_presets.py — edit that, not this.
window.EB_TEMPLATES = Object.assign(window.EB_TEMPLATES || {}, {
""")
for i, (k, v) in enumerate(T.items()):
    out.write('  "%s": %s%s\n' % (k, json.dumps(v, ensure_ascii=False),
                                  "," if i < len(T) - 1 else ""))
out.write("});\n")
out.close()
print("wrote %s with %d presets: %s" % (sys.argv[1], len(T), ", ".join(T)))
