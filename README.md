# Outbox Studio

A Mac app for designing HTML emails — newsletters, announcements, anything you'd paste into a mail tool. Drag rows and blocks onto a page, edit in place, and export email-safe HTML that holds up in Gmail, Outlook and Apple Mail.

No account, no subscription, no server. Your emails are files on your Mac.

![The Outbox Studio editor: blocks on the left, the email on the canvas, and the selected block's settings on the right](docs/screenshots/editor.jpg)

---

## Install

1. Download **`Outbox-Studio.zip`** from the [latest release](../../releases/latest).
2. Double-click the zip, then drag **Outbox Studio** into your Applications folder.
3. **The first time only:** right-click the app and choose **Open**, then click **Open** again in the warning.

That warning appears because the app isn't signed with a paid Apple Developer certificate. macOS shows it for any app it hasn't seen before. After the first launch it opens normally.

Requires macOS 13 (Ventura) or later. Universal — runs on Apple Silicon and Intel.

## Starter designs

Templates opens with four finished layouts, rebuilt from print newsletters:

| | |
|---|---|
| **Corporate Bold** | Two-tone masthead, sidebar card of short items, big lead story |
| **Charity Press** | Newspaper masthead, rules, panoramic lead photo, contact footer |
| **Modern Agency** | Oversized serif wordmark, tan and brown panels, stat blocks, event details |
| **Editorial Soft** | Ivory and gold, serif display type, centred feature and two call-to-action columns |

Every picture in them is a placeholder. The pre-send check treats placeholders as errors, so **Check** lists each one you still have to swap for your own.

![The Templates window, showing the four ready-made designs with the style guide panel open beside a preview](docs/screenshots/templates.jpg)

Each design carries a style guide read from the template itself — its colours, its type sizes, its page width — so you can match it as you add your own material. Click any colour to copy it.

## First run

A setup guide opens by itself and takes about two minutes:

- **Your name** — stamped on the emails you save, so a team can see who changed what. It lives on your Mac. There's no sign-up and no password.
- **Where your emails are kept** — just this Mac, or a folder you share with other people (Google Drive, iCloud Drive, Dropbox, OneDrive). Everyone pointing at the same folder sees the same emails, with a warning when someone else has one open.
- **Image hosting** — pictures in an email have to live on the web, or they show as broken boxes for everyone you send to. The guide walks you through connecting a free [Cloudinary](https://cloudinary.com) account of your own, and tests it. Skippable; everything else works without it.

The guide is always in **Help ▸ Setup Guide…**, and **Help ▸ Practice Run** walks you
through building a row, dropping a text block into it and typing in it — pointing at the
real controls while you do it yourself.

Everything the guide asks is editable later in **Settings** (⌘,): your name, your image
hosting (with a test-upload button), your shared folder, and how exports are written.

## What it does

- **Rows and blocks** — 1, 2 or 3 columns; heading, text, image, button, divider, spacer and social icons.
- **Desktop, phone and print views** — the phone layout can be adjusted on its own, and those changes ship inside the exported email as media queries.
- **Type controls** — fonts (web-safe and Google Fonts), colour, size, alignment, line spacing and paragraph spacing, per block or per highlighted paragraph.
- **Export HTML** — copy or download email-safe HTML (nested tables, inline styles, responsive stacking), with optional minifying for tools that cap message length.
- **Print PDF** — lay the same content out on US Letter, front and back, for a paper handout.
- **Import** — bring in an existing HTML email and keep its layout: sections become rows, cells become columns, and backgrounds, fonts, images and buttons carry over.
- **Media library** — upload once to your own Cloudinary account, reuse anywhere, organised in folders.
- **Pre-send check** — flags placeholder images, missing alt text, empty or broken links, leftover starter text and dates that have already passed.
- **Saved rows and templates** — keep a section or a whole email to start from next time, shared through your folder if you use one.
- **Several blocks at once** — ⌘-click adds a block to the selection, ⇧-click takes the run in between, ⌥⌘A takes a whole column; then style, move, duplicate or delete them together, or drag the whole set by any one of its grips.
- **Swap the sides of a row** — a row split into columns has a swap button that mirrors it, so picture-left / words-right becomes words-left / picture-right. Each column's width travels with what is inside it.
- **Templates window** (⇧⌘T) — the ready-made designs on one tab and your own on the other, each with a preview you can read before you commit to it, plus search.
- **Style guides** — every template carries the colours, type sizes and width it actually uses, read from the template itself rather than written by hand, so it can't drift. Your own templates get one when you save them.
- **Sending platform presets** — pick who you send through (Mailchimp, Constant Contact, Klaviyo, HubSpot, Brevo, or a church/school mail system) and the content width, size limits and pre-send checks follow it.
- **Size bar** — shows how big the email's code is against the point where Gmail starts cutting emails off (102 KB), amber as you approach it and red past it.

### On a phone

Most people read email on a phone, so the phone view is a real editing mode rather than a preview: you can change the words at that width and see the row stacking as it will arrive.

![The same email in the phone view at 393 pixels wide, with its columns stacked](docs/screenshots/phone.jpg)

Press **?** at the bottom left for every keyboard shortcut.

## Build from source

```bash
git clone https://github.com/Devsavery/outbox-studio.git
cd outbox-studio
./build.sh --install
```

Needs Xcode command line tools. `./build.sh` alone produces `dist/Outbox Studio.app` and `dist/Outbox-Studio.zip`; adding `--install` also copies it into `/Applications`.

The app is a SwiftUI shell around a `WKWebView` that hosts the editor (`Sources/OutboxStudio/Resources/editor.js`). The Swift side handles windows, files, sharing, printing and uploads; the editor handles everything on the canvas. They talk over a small set of `window.eb*` functions and `WKScriptMessageHandler` messages.

## Privacy

Nothing is sent anywhere except the pictures you upload, which go to your own Cloudinary account using your own unsigned upload preset. There is no server behind this app, no telemetry, and no account with anyone. Your emails, templates and saved rows are plain files on your Mac or in the folder you chose.

## Licence

MIT — see [LICENSE](LICENSE).
