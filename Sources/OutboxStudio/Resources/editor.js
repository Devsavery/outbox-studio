(function () {
  "use strict";

  // =======================================================================
  // Constants & state
  // =======================================================================

  var canvas = document.getElementById("eb-canvas");
  var emptyHint = document.getElementById("eb-empty-hint");
  var popover = document.getElementById("eb-popover");
  var popoverLabel = document.getElementById("eb-popover-label");
  var popoverInput = document.getElementById("eb-popover-input");
  var popoverApply = document.getElementById("eb-popover-apply");
  var popoverCancel = document.getElementById("eb-popover-cancel");
  var inspectorBody = document.getElementById("eb-inspector-body");
  var inspectorTabs = document.getElementById("eb-inspector-tabs");
  var addRowBtn = document.getElementById("eb-add-row-btn");
  var addRowMenu = document.getElementById("eb-add-row-menu");

  var PLACEHOLDER_IMAGE = "https://placehold.co/600x300/e2e8f0/64748b?text=Image";
  var PLACEHOLDER_ICON = "https://placehold.co/64x64/6b7280/ffffff?text=%E2%9C%A6";

  // Email-wide settings (body background, content width). Lives on the
  // canvas element so it round-trips through template JSON like rows do.
  var DOC_DEFAULTS = {
    bodyBgColor: "#f4f4f7",
    bodyBgImage: "",
    contentWidth: 600,
    contentAlign: "center",
    contentBgColor: "#ffffff",   // default content-area color for rows that don't set their own
    defaultFont: "",             // "" = Helvetica / Arial
    linkColor: "#7c3aed",
    language: "en",
    printSize: "fit",            // print PDF: "fit" (front & back) or "actual" (as laid out in Print view)
    printLayout: "flow",         // Print view: "flow" (rows stack) or "free" (rows placed anywhere on pages)
    printPages: 2,
    platform: "generic"          // which sending platform's limits to hold the email to
  };

  var LANGUAGES = [
    ["en", "English"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["it", "Italian"],
    ["pt", "Portuguese"], ["nl", "Dutch"], ["sv", "Swedish"], ["da", "Danish"], ["nb", "Norwegian"],
    ["fi", "Finnish"], ["pl", "Polish"], ["ru", "Russian"], ["ja", "Japanese"], ["ko", "Korean"],
    ["zh", "Chinese"], ["ar", "Arabic"], ["he", "Hebrew"]
  ];

  var ROW_DEFAULTS = {
    valign: "top",
    stackMobile: true,
    stackOrder: "normal",
    hideOn: "none",
    gap: 0,
    bgColor: "",
    contentBgColor: "",   // "" = use the email's default content-area color
    contentBgImage: "",
    borderStyle: "none",
    borderWidth: 0,
    borderColor: "#000000",
    cornerRadius: 0,
    contentPadding: 0
  };

  var COLUMN_DEFAULTS = {
    width: 12,
    bgColor: "",
    padding: 20,
    borderStyle: "none",
    borderWidth: 0,
    borderColor: "#000000",
    cornerRadius: 0
  };

  var CANVAS_GUTTER = 40; // px shown on each side of the content area, so row backgrounds are visible

  var idCounter = 0;
  var currentDraggedRow = null;
  var currentDraggedElement = null;
  var popoverTarget = null;
  var activeTab = "content";
  var selection = { type: null, row: null, element: null };

  // =======================================================================
  // Small utilities
  // =======================================================================

  function toHex(c) {
    if (!c) return "";
    c = String(c).trim();
    if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(c)) return ("#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toLowerCase();
    var m = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(c);
    if (m) {
      return "#" + [m[1], m[2], m[3]].map(function (n) {
        return ("0" + parseInt(n, 10).toString(16)).slice(-2);
      }).join("");
    }
    return c;
  }

  function isTransparent(c) {
    return !c || c === "transparent" || /^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0\s*\)$/.test(c);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  // =======================================================================
  // Fonts
  //
  // Web-safe fonts need nothing. Google Fonts used anywhere in the email
  // (picked in the Content tab, or carried in from an imported template's
  // inline styles) get a <link> injected into the editor so the preview
  // is faithful, and the same <link>s go into the exported HTML.
  // =======================================================================

  var SYSTEM_FONTS = [
    { name: "Arial", stack: "Arial, 'Helvetica Neue', Helvetica, sans-serif" },
    { name: "Helvetica", stack: "Helvetica, Arial, sans-serif" },
    { name: "Georgia", stack: "Georgia, 'Times New Roman', serif" },
    { name: "Times New Roman", stack: "'Times New Roman', Times, serif" },
    { name: "Verdana", stack: "Verdana, Geneva, sans-serif" },
    { name: "Trebuchet MS", stack: "'Trebuchet MS', Helvetica, sans-serif" },
    { name: "Tahoma", stack: "Tahoma, Geneva, sans-serif" },
    { name: "Courier New", stack: "'Courier New', Courier, monospace" }
  ];

  var GOOGLE_FONTS = [
    { name: "Cabin", serif: false }, { name: "Bitter", serif: true }, { name: "Lato", serif: false },
    { name: "Roboto", serif: false }, { name: "Open Sans", serif: false }, { name: "Montserrat", serif: false },
    { name: "Poppins", serif: false }, { name: "Oswald", serif: false }, { name: "Raleway", serif: false },
    { name: "Merriweather", serif: true }, { name: "Playfair Display", serif: true }, { name: "Nunito", serif: false },
    { name: "Source Sans 3", serif: false }, { name: "PT Sans", serif: false }, { name: "Ubuntu", serif: false },
    { name: "Inter", serif: false }, { name: "Lora", serif: true }, { name: "Rubik", serif: false },
    { name: "Work Sans", serif: false }, { name: "Quicksand", serif: false }, { name: "Arvo", serif: true },
    { name: "Josefin Sans", serif: false }, { name: "Abril Fatface", serif: true }, { name: "Dancing Script", serif: false },
    { name: "Pacifico", serif: false }, { name: "Bebas Neue", serif: false }, { name: "Anton", serif: false },
    { name: "Karla", serif: false }, { name: "Libre Baskerville", serif: true }, { name: "Noto Sans", serif: false },
    { name: "Fira Sans", serif: false }, { name: "DM Sans", serif: false }, { name: "Manrope", serif: false },
    { name: "Mulish", serif: false }, { name: "Barlow", serif: false }, { name: "Cormorant Garamond", serif: true },
    { name: "Crimson Text", serif: true }, { name: "Archivo", serif: false }, { name: "Space Grotesk", serif: false },
    { name: "EB Garamond", serif: true }, { name: "Roboto Slab", serif: true }, { name: "Source Serif 4", serif: true }, { name: "Fredoka", serif: false }
  ];

  var loadedGoogleFonts = {};

  function googleFontByName(name) {
    var n = (name || "").toLowerCase();
    for (var i = 0; i < GOOGLE_FONTS.length; i++) {
      if (GOOGLE_FONTS[i].name.toLowerCase() === n) return GOOGLE_FONTS[i];
    }
    return null;
  }

  // First family name in a font-family stack, without quotes.
  function primaryFamily(stack) {
    if (!stack) return "";
    return stack.split(",")[0].replace(/["']/g, "").trim();
  }

  function fontStackFor(name) {
    for (var i = 0; i < SYSTEM_FONTS.length; i++) if (SYSTEM_FONTS[i].name === name) return SYSTEM_FONTS[i].stack;
    var g = googleFontByName(name);
    if (g) return "'" + g.name + "', " + (g.serif ? "Georgia, serif" : "Arial, sans-serif");
    return name;
  }

  function googleFontURL(name) {
    return "https://fonts.googleapis.com/css2?family=" + name.replace(/ /g, "+") + ":wght@400;700&display=swap";
  }

  // Every Google Font referenced by an inline font-family anywhere in the canvas.
  function usedGoogleFonts() {
    var found = {};
    var defaultG = googleFontByName(getDocConfig().defaultFont);
    if (defaultG) found[defaultG.name] = true;
    Array.prototype.forEach.call(canvas.querySelectorAll("[style*='font-family']"), function (el) {
      var g = googleFontByName(primaryFamily(el.style.fontFamily));
      if (g) found[g.name] = true;
    });
    return Object.keys(found);
  }

  function ensureFontsLoaded() {
    usedGoogleFonts().forEach(function (name) {
      if (loadedGoogleFonts[name]) return;
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = googleFontURL(name);
      document.head.appendChild(link);
      loadedGoogleFonts[name] = true;
    });
  }

  // Some mail systems remove <link> tags but keep a
  // <style> block, so the fonts are also requested with @import in there.
  function googleFontImportHTML() {
    var names = usedGoogleFonts();
    if (!names.length) return "";
    return "<style type=\"text/css\">\n" +
      names.map(function (n) { return "@import url('" + googleFontURL(n) + "');"; }).join("\n") +
      "\n</style>\n";
  }

  function googleFontLinksHTML() {
    var names = usedGoogleFonts();
    if (!names.length) return "";
    // Outlook (mso) chokes on web font links; the conditional comment
    // hides them from it, exactly the way the big builders do.
    return "<!--[if !mso]><!-->\n" +
      names.map(function (n) { return '<link href="' + googleFontURL(n) + '" rel="stylesheet" type="text/css">'; }).join("\n") +
      "\n<!--<![endif]-->\n";
  }

  // =======================================================================
  // Image hosting (Cloudinary)
  //
  // Uploads go straight from the editor to Cloudinary using an unsigned
  // upload preset (no secret needed). The library is Cloudinary's public
  // "resource list by tag" — every upload is tagged, and the list endpoint
  // returns everything with that tag. Config comes from the native app
  // (UserDefaults) via ebSetHostingConfig, with localStorage as a fallback.
  // =======================================================================

  // folders: names the user created that may still be empty (folders with
  // images in them are discovered from the images' IDs). currentFolder:
  // "*" = all folders, "" = no folder, otherwise a folder name.
  var hosting = { cloudName: "", uploadPreset: "", tag: "newsletter", org: { folders: {}, assign: {} }, currentFolder: "*" };
  var ALTERATIONS_FOLDER = "Alterations";
  var libraryTarget = null; // image element the library picker is choosing for
  var libraryItems = [];
  var libraryWarnings = [];

  // Folders are organised inside the app and shared with the team: `org`
  // maps an image URL to the folder it was moved to (overriding the folder in
  // its Cloudinary ID, which can't be changed without an API secret) and lists
  // folders the team created. Every entry carries a timestamp so changes from
  // different Macs merge (newest wins); the native app keeps it in a file in
  // the shared team folder.
  //   org = { folders: {name: {t, gone}}, assign: {url: {f, t}} }
  function orgData() {
    if (!hosting.org) hosting.org = { folders: {}, assign: {} };
    var o = hosting.org;
    if (!o.folders) o.folders = {};
    if (!o.assign) o.assign = {};
    if (!o.hidden) o.hidden = {};
    // Older builds kept these as plain lists/maps on the local config.
    if (Array.isArray(hosting.folders)) {
      hosting.folders.forEach(function (f) { if (f && !o.folders[f]) o.folders[f] = { t: 1, gone: false }; });
      delete hosting.folders;
    }
    if (hosting.assign) {
      Object.keys(hosting.assign).forEach(function (u) { if (!o.assign[u]) o.assign[u] = { f: hosting.assign[u], t: 1 }; });
      delete hosting.assign;
    }
    return o;
  }
  function effFolder(it) {
    var e = orgData().assign[it.url];
    return e ? e.f : it.folder;
  }
  function liveFolderNames() {
    var o = orgData();
    return Object.keys(o.folders).filter(function (n) { return !o.folders[n].gone; });
  }
  function addFolder(name) {
    orgData().folders[name] = { t: Date.now(), gone: false };
    orgChanged();
  }
  function orgChanged() {
    saveHostingConfig();
    pushOrg();
  }
  function moveItemToFolder(it, folder) {
    orgData().assign[it.url] = { f: folder, t: Date.now() };
    orgChanged();
    renderLibrary();
  }
  // Images replaced by a newer copy (re-made heading pictures) drop out of the
  // library for the whole team. The file itself stays on Cloudinary — removing
  // it needs the account's secret key — but nothing lists or uses it any more.
  function hideLibraryURL(url) {
    if (!url) return;
    orgData().hidden[url] = { h: true, t: Date.now() };
    orgChanged();
  }
  function isHiddenURL(url) {
    var e = orgData().hidden[url];
    return !!(e && e.h);
  }
  function validFolderName(name) {
    return /^[\w\- \/]+$/.test(name);
  }
  function renameFolder(oldName, newName) {
    var o = orgData(), t = Date.now();
    libraryItems.forEach(function (it) { if (effFolder(it) === oldName) o.assign[it.url] = { f: newName, t: t }; });
    Object.keys(o.assign).forEach(function (u) { if (o.assign[u].f === oldName) o.assign[u] = { f: newName, t: t }; });
    o.folders[oldName] = { t: t, gone: true };
    o.folders[newName] = { t: t, gone: false };
    if (hosting.currentFolder === oldName) hosting.currentFolder = newName;
    orgChanged();
    renderLibrary();
  }
  function deleteFolder(name) {
    var o = orgData(), t = Date.now();
    libraryItems.forEach(function (it) { if (effFolder(it) === name) o.assign[it.url] = { f: "", t: t }; });
    Object.keys(o.assign).forEach(function (u) { if (o.assign[u].f === name) o.assign[u] = { f: "", t: t }; });
    o.folders[name] = { t: t, gone: true };
    if (hosting.currentFolder === name) hosting.currentFolder = "*";
    orgChanged();
    renderLibrary();
  }

  // --- team sync (native reads/writes the shared file) ---
  var orgPushPending = false;
  function postOrg(msg) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebMediaOrg) {
        window.webkit.messageHandlers.ebMediaOrg.postMessage(JSON.stringify(msg));
        return true;
      }
    } catch (e) { /* not in the app */ }
    return false;
  }
  function pushOrg() { orgPushPending = true; postOrg({ op: "read" }); }
  window.ebSyncMediaOrg = function () { postOrg({ op: "read" }); return true; };
  function mergeOrg(remote) {
    var o = orgData(), changed = false;
    if (!remote || typeof remote !== "object") return false;
    ["folders", "assign", "hidden"].forEach(function (k) {
      var r = remote[k] || {};
      Object.keys(r).forEach(function (key) {
        if (!o[k][key] || (r[key].t || 0) > (o[k][key].t || 0)) { o[k][key] = r[key]; changed = true; }
      });
    });
    return changed;
  }
  // Called by the native app with the shared file's contents ("" if none yet).
  window.ebMediaOrgLoaded = function (json) {
    var remote = null;
    try { remote = json ? JSON.parse(json) : null; } catch (e) { /* ignore unreadable file */ }
    var changed = mergeOrg(remote);
    var o = orgData();
    // Does the shared file lack anything we have?
    var missing = false;
    ["folders", "assign", "hidden"].forEach(function (k) {
      Object.keys(o[k]).forEach(function (key) {
        var r = remote && remote[k] && remote[k][key];
        if (!r || (r.t || 0) < (o[k][key].t || 0)) missing = true;
      });
    });
    if (changed) saveHostingConfig();
    if (missing || orgPushPending) postOrg({ op: "write", data: JSON.stringify(o) });
    orgPushPending = false;
    if (changed && libraryEl && !libraryEl.hidden) renderLibrary();
    return true;
  };

  function uploadFolder() {
    return hosting.currentFolder && hosting.currentFolder !== "*" ? hosting.currentFolder : "";
  }

  function knownFolders() {
    var set = {};
    liveFolderNames().forEach(function (f) { set[f] = true; });
    libraryItems.forEach(function (it) { var f = effFolder(it); if (f) set[f] = true; });
    return Object.keys(set).sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  }

  function hostingReady() {
    return !!(hosting.cloudName && hosting.uploadPreset);
  }

  function saveHostingConfig() {
    var json = JSON.stringify(hosting);
    try { localStorage.setItem("eb.hosting", json); } catch (e) { /* ignore */ }
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebHostingConfig) {
        window.webkit.messageHandlers.ebHostingConfig.postMessage(json);
      }
    } catch (e) { /* not in the app */ }
  }

  window.ebSetHostingConfig = function (json) {
    try {
      var c = typeof json === "string" ? JSON.parse(json) : json;
      if (c && typeof c === "object") hosting = Object.assign({}, hosting, c);
    } catch (e) { /* ignore bad config */ }
    if (activeTab === "settings") renderSettingsPanel();
    return true;
  };

  try {
    var storedHosting = localStorage.getItem("eb.hosting");
    if (storedHosting) hosting = Object.assign({}, hosting, JSON.parse(storedHosting));
  } catch (e) { /* ignore */ }

  function cloudinaryUploadURL() {
    return "https://api.cloudinary.com/v1_1/" + encodeURIComponent(hosting.cloudName) + "/image/upload";
  }

  // "Library tag" may be a comma-separated list; uploads get every tag and
  // the library merges the lists.
  function hostingTags() {
    var tags = String(hosting.tag || "").split(",").map(function (t) { return t.trim(); }).filter(Boolean);
    return tags.length ? tags : ["newsletter"];
  }

  function cloudinaryListURL(tag) {
    return "https://res.cloudinary.com/" + encodeURIComponent(hosting.cloudName) + "/image/list/" +
      encodeURIComponent(tag) + ".json?_=" + Date.now();
  }

  // Cloudinary's CDN caches list responses per tag — including an old
  // "restricted" 401 from before the setting was changed. A never-requested
  // tag bypasses that cache, so a 404 there means listing is really enabled
  // and the 401 we got is just stale.
  function listingReallyEnabled() {
    return fetch(cloudinaryListURL("zz-probe-" + Date.now())).then(function (r) { return r.status === 404; }, function () { return false; });
  }

  function cloudinaryAssetURL(r, transform) {
    return "https://res.cloudinary.com/" + encodeURIComponent(hosting.cloudName) + "/image/upload/" +
      (transform ? transform + "/" : "") + "v" + r.version + "/" + r.public_id + "." + r.format;
  }

  // Resolves to the hosted image's URL. `folder` becomes a prefix on the
  // image's Cloudinary ID, which is how the library groups images.
  function uploadImageFile(file, folder) {
    if (!hostingReady()) return Promise.reject(new Error("Set up image hosting in the Settings tab first."));
    var fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", hosting.uploadPreset);
    fd.append("tags", hostingTags().join(","));
    if (folder) fd.append("folder", folder);
    return fetch(cloudinaryUploadURL(), { method: "POST", body: fd })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.error) throw new Error(j.error.message || "Upload failed");
        // Cloudinary's tag list is cached and lags behind uploads, so remember
        // what we just uploaded and show it until the list catches up.
        if (j.public_id && j.version && j.format) {
          hosting.recent = (hosting.recent || []).filter(function (r) { return r.public_id !== j.public_id; });
          hosting.recent.push({ public_id: j.public_id, version: j.version, format: j.format, width: j.width, height: j.height, created_at: j.created_at || new Date().toISOString() });
          hosting.recent = hosting.recent.slice(-100);
          saveHostingConfig();
        }
        return { url: j.secure_url, width: j.width, height: j.height };
      });
  }

  function fetchTagList(tag) {
    return fetch(cloudinaryListURL(tag)).then(function (r) {
      if (r.status === 401 || r.status === 403) {
        return listingReallyEnabled().then(function (enabled) {
          if (enabled) {
            throw new Error("Cloudinary's CDN is still serving an old \"restricted\" answer for the tag \"" + tag + "\". Your setting is correct — this clears by itself (usually within an hour). New uploads use your other tags in the meantime.");
          }
          throw new Error("Cloudinary won't list your images yet. In the Cloudinary console go to Settings → Security → \"Restricted image types\" and uncheck \"Resource list\", then Save.");
        });
      }
      if (r.status === 404) return [];
      if (!r.ok) throw new Error("Couldn't load the tag \"" + tag + "\" (HTTP " + r.status + ").");
      return r.json().then(function (j) { return j.resources || []; });
    });
  }

  // Resolves to { items: [{url, thumb, name, width, height, created}] newest
  // first (merged across all tags), warnings: [message] } — rejects only if
  // every tag failed.
  function fetchLibrary() {
    if (!hostingReady()) return Promise.reject(new Error("Set up image hosting in the Settings tab first."));
    var tags = hostingTags();
    return Promise.all(tags.map(function (tag) {
      return fetchTagList(tag).then(function (res) { return { resources: res }; }, function (err) { return { error: err.message || String(err) }; });
    })).then(function (results) {
      var seen = {};
      var items = [];
      var warnings = [];
      results.forEach(function (res) {
        if (res.error) { warnings.push(res.error); return; }
        res.resources.forEach(function (r) {
          var url = cloudinaryAssetURL(r, "");
          if (seen[url]) return;
          seen[url] = true;
          items.push({
            url: url,
            thumb: cloudinaryAssetURL(r, "c_fill,w_240,h_180,q_auto,f_auto"),
            name: r.public_id.split("/").pop(),
            folder: r.public_id.indexOf("/") !== -1 ? r.public_id.slice(0, r.public_id.lastIndexOf("/")) : "",
            width: r.width, height: r.height,
            created: r.created_at || ""
          });
        });
      });
      // Merge in our own recent uploads the cached list doesn't show yet; drop
      // the ones it has caught up on.
      var stillMissing = [];
      (hosting.recent || []).forEach(function (r) {
        var url = cloudinaryAssetURL(r, "");
        if (seen[url]) return;
        stillMissing.push(r);
        seen[url] = true;
        items.push({
          url: url,
          thumb: cloudinaryAssetURL(r, "c_fill,w_240,h_180,q_auto,f_auto"),
          name: r.public_id.split("/").pop(),
          folder: r.public_id.indexOf("/") !== -1 ? r.public_id.slice(0, r.public_id.lastIndexOf("/")) : "",
          width: r.width, height: r.height,
          created: r.created_at || ""
        });
      });
      if (stillMissing.length !== (hosting.recent || []).length) { hosting.recent = stillMissing; saveHostingConfig(); }
      if (warnings.length === results.length && !stillMissing.length) throw new Error(warnings[0]);
      items.sort(function (a, b) { return a.created < b.created ? 1 : -1; });
      return { items: items, warnings: warnings };
    });
  }

  var fileInput = document.getElementById("eb-file-input");
  var pendingFilePick = null;
  function pickImageFile(cb) {
    pendingFilePick = cb;
    fileInput.value = "";
    fileInput.click();
  }
  if (fileInput) {
    fileInput.addEventListener("change", function () {
      var f = fileInput.files && fileInput.files[0];
      var cb = pendingFilePick;
      pendingFilePick = null;
      if (f && cb) cb(f);
    });
  }

  function applyHostedImage(el, url) {
    var img = el.querySelector(".eb-editable-img");
    if (!img) return;
    img.setAttribute("src", url);
    el.dataset.width = ""; // back to auto width for a freshly chosen image
    applyImageStyles(el);
    if (selection.element === el) renderContentPanel();
  }

  function setHostingStatus(text, isError) {
    var s = document.getElementById("eb-hosting-status");
    if (!s) return;
    s.textContent = text || "";
    s.classList.toggle("eb-error", !!isError);
    s.hidden = !text;
  }

  function uploadIntoElement(el, file) {
    setHostingStatus("Uploading " + (file.name || "image") + (uploadFolder() ? " to " + uploadFolder() : "") + "…", false);
    return uploadImageFile(file, uploadFolder()).then(function (res) {
      applyHostedImage(el, res.url);
      setHostingStatus("Uploaded.", false);
      setTimeout(function () { setHostingStatus("", false); }, 2000);
    }).catch(function (err) {
      setHostingStatus(err.message || String(err), true);
    });
  }

  // ---- Library modal ----
  var libraryEl = document.getElementById("eb-library");
  var libraryGrid = document.getElementById("eb-library-grid");
  var libraryMsg = document.getElementById("eb-library-msg");

  // With an element: choosing an image replaces that block's picture.
  // Without one (Media button): choosing inserts a new Image block near the
  // current selection, or at the end of the email.
  function openLibrary(el) {
    postOrg({ op: "read" });
    libraryTarget = el || null;
    var title = document.getElementById("eb-library-title");
    if (title) title.textContent = libraryTarget ? "Choose an image for this block" : "Media Library";
    libraryEl.hidden = false;
    refreshLibrary();
  }

  function insertHostedImage(url) {
    var newEl = createElementNode("image");
    var dropZone = null;
    if (selection.type === "element" && selection.element && selection.element.parentNode) {
      selection.element.parentNode.insertBefore(newEl, selection.element.nextSibling);
    } else if (selection.type === "row" && selection.row) {
      dropZone = selection.row.querySelector(".eb-column-drop");
      dropZone.appendChild(newEl);
    } else {
      var row = createRowNode([12]);
      canvas.appendChild(row);
      updateEmptyState();
      dropZone = row.querySelector(".eb-column-drop");
      dropZone.appendChild(newEl);
    }
    refreshColumnEmptyHint(newEl.closest(".eb-column"));
    applyHostedImage(newEl, url);
    selectElement(newEl);
    newEl.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function copyText(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  window.ebOpenMediaLibrary = function () {
    if (!hostingReady()) {
      setActiveTab("settings");
      clearSelection();
      return false;
    }
    openLibrary(null);
    return true;
  };

  function closeLibrary() {
    libraryEl.hidden = true;
    libraryTarget = null;
  }

  function refreshLibrary() {
    libraryGrid.innerHTML = "";
    libraryMsg.hidden = false;
    libraryMsg.classList.remove("eb-error");
    libraryMsg.textContent = "Loading…";
    fetchLibrary().then(function (result) {
      libraryItems = result.items.filter(function (it) { return !isHiddenURL(it.url); });
      libraryWarnings = result.warnings;
      renderLibrary();
    }).catch(function (err) {
      libraryMsg.classList.add("eb-error");
      libraryMsg.textContent = err.message || String(err);
    });
  }

  // ---------------------------------------------------------------------
  // Media library UI
  // ---------------------------------------------------------------------

  var librarySearch = "";
  var librarySort = "new";
  var uploadingCount = 0;

  var draggedLibraryUrl = null;

  function folderCounts() {
    var counts = { all: libraryItems.length, none: 0, folders: {} };
    knownFolders().forEach(function (f) { counts.folders[f] = 0; });
    libraryItems.forEach(function (it) {
      var f = effFolder(it);
      if (f) counts.folders[f] = (counts.folders[f] || 0) + 1;
      else counts.none++;
    });
    return counts;
  }

  function renderFolderList() {
    var nav = document.getElementById("eb-lib-folders");
    if (!nav) return;
    var counts = folderCounts();
    nav.innerHTML = "";
    function add(value, label, count, editable) {
      var b = document.createElement("div");
      b.setAttribute("role", "button");
      b.className = "eb-lib-folder" + (hosting.currentFolder === value ? " active" : "");
      b.innerHTML = '<span class="eb-lib-folder-name">' + escapeAttr(label) + '</span>' +
        (editable ? '<span class="eb-lib-folder-tools"><span data-act="rename" title="Rename">✎</span><span data-act="delete" title="Delete folder">✕</span></span>' : "") +
        '<span class="eb-lib-folder-count">' + count + "</span>";
      b.addEventListener("click", function (e) {
        var act = e.target.closest && e.target.closest("[data-act]");
        if (act) {
          e.stopPropagation();
          if (act.getAttribute("data-act") === "rename") startRename(b, value);
          else if (act.getAttribute("data-act") === "delete") {
            if (act.dataset.confirm) deleteFolder(value);
            else {
              act.dataset.confirm = "1";
              act.textContent = "Delete? Images go to Unfiled";
              act.classList.add("confirm");
              setTimeout(function () { if (act.isConnected) { delete act.dataset.confirm; act.textContent = "✕"; act.classList.remove("confirm"); } }, 3500);
            }
          }
          return;
        }
        hosting.currentFolder = value;
        saveHostingConfig();
        renderLibrary();
      });
      if (value !== "*") {
        b.addEventListener("dragover", function (e) { e.preventDefault(); b.classList.add("drop"); });
        b.addEventListener("dragleave", function () { b.classList.remove("drop"); });
        b.addEventListener("drop", function (e) {
          e.preventDefault();
          e.stopPropagation();
          b.classList.remove("drop");
          var url = draggedLibraryUrl;
          draggedLibraryUrl = null;
          var it = libraryItems.filter(function (x) { return x.url === url; })[0];
          if (it) moveItemToFolder(it, value);
        });
      }
      nav.appendChild(b);
    }
    function startRename(row, oldName) {
      row.innerHTML = "";
      var inp = document.createElement("input");
      inp.type = "text";
      inp.className = "eb-text-input";
      inp.value = oldName;
      row.appendChild(inp);
      inp.focus();
      inp.select();
      var done = false;
      function commit() {
        if (done) return;
        done = true;
        var n = inp.value.trim().replace(/^\/+|\/+$/g, "");
        if (!n || n === oldName) { renderFolderList(); return; }
        if (!validFolderName(n)) { libraryMsg.hidden = false; libraryMsg.classList.add("eb-error"); libraryMsg.textContent = "Folder names can use letters, numbers, spaces, dashes and underscores."; renderFolderList(); return; }
        renameFolder(oldName, n);
      }
      inp.addEventListener("click", function (e) { e.stopPropagation(); });
      inp.addEventListener("blur", commit);
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") { e.preventDefault(); done = true; renderFolderList(); }
      });
    }
    add("*", "All images", counts.all, false);
    add("", "Unfiled", counts.none, false);
    knownFolders().forEach(function (f) { add(f, f, counts.folders[f] || 0, true); });
  }

  function visibleLibraryItems() {
    var all = hosting.currentFolder === "*";
    var q = librarySearch.trim().toLowerCase();
    var items = libraryItems.filter(function (it) {
      if (!all && effFolder(it) !== (hosting.currentFolder || "")) return false;
      return !q || it.name.toLowerCase().indexOf(q) !== -1 || (effFolder(it) || "").toLowerCase().indexOf(q) !== -1;
    });
    items.sort(function (a, b) {
      if (librarySort === "name") return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
      if (librarySort === "old") return a.created < b.created ? -1 : 1;
      return a.created < b.created ? 1 : -1;
    });
    return items;
  }

  function copyUrl(url, btn) {
    function done(ok) {
      var old = btn.textContent;
      btn.textContent = ok ? "Copied!" : "Failed";
      setTimeout(function () { btn.textContent = old; }, 1400);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(copyText(url)); });
    } else {
      done(copyText(url));
    }
  }

  function renderLibrary() {
    renderFolderList();
    libraryGrid.innerHTML = "";
    var all = hosting.currentFolder === "*";
    var items = visibleLibraryItems();
    var countEl = document.getElementById("eb-library-count");
    if (countEl) countEl.textContent = items.length + (items.length === 1 ? " image" : " images");

    if (libraryWarnings.length) {
      libraryMsg.hidden = false;
      libraryMsg.classList.add("eb-error");
      libraryMsg.textContent = libraryWarnings.join(" ");
    } else {
      libraryMsg.hidden = true;
    }

    for (var u = 0; u < uploadingCount; u++) {
      var ph = document.createElement("div");
      ph.className = "eb-lib-card uploading";
      ph.innerHTML = '<div class="eb-lib-thumb">Uploading…</div><div class="eb-lib-name">&nbsp;</div>';
      libraryGrid.appendChild(ph);
    }

    if (!items.length && !uploadingCount) {
      var empty = document.createElement("div");
      empty.className = "eb-lib-empty";
      empty.textContent = librarySearch
        ? "No images match \"" + librarySearch + "\"."
        : libraryItems.length
          ? "Nothing in this folder yet. Upload here, or drag images onto this window."
          : "No images tagged " + hostingTags().map(function (t) { return '"' + t + '"'; }).join(" or ") + " yet. Click Upload, or drag images onto this window.";
      libraryGrid.appendChild(empty);
      return;
    }

    items.forEach(function (item) {
      var card = document.createElement("div");
      card.className = "eb-lib-card";
      card.title = item.name;
      card.innerHTML =
        '<div class="eb-lib-thumb"><img loading="lazy" src="' + escapeAttr(item.thumb) + '" alt="">' +
          '<div class="eb-lib-actions">' +
            '<button type="button" class="primary" data-act="use">' + (libraryTarget ? "Use" : "Insert") + "</button>" +
            '<button type="button" data-act="edit">Crop / Resize</button>' +
            '<button type="button" data-act="move">Move</button>' +
            '<button type="button" data-act="copy">Copy URL</button>' +
          "</div></div>" +
        '<div class="eb-lib-name">' + escapeAttr(item.name) + "</div>" +
        '<div class="eb-lib-meta">' + (item.width ? item.width + " × " + item.height : "") +
          (all && effFolder(item) ? ' · <b>' + escapeAttr(effFolder(item)) + "</b>" : "") + "</div>";
      card.draggable = true;
      card.addEventListener("dragstart", function (e) {
        draggedLibraryUrl = item.url;
        try { e.dataTransfer.setData("text/plain", item.url); e.dataTransfer.effectAllowed = "move"; } catch (err) { /* ignore */ }
      });
      card.addEventListener("dragend", function () { draggedLibraryUrl = null; });
      function use() {
        if (libraryTarget) applyHostedImage(libraryTarget, item.url);
        else insertHostedImage(item.url);
        closeLibrary();
      }
      card.addEventListener("click", function (e) {
        var act = e.target.closest("[data-act]");
        if (!act) { use(); return; }
        e.stopPropagation();
        var kind = act.getAttribute("data-act");
        if (kind === "use") use();
        else if (kind === "copy") copyUrl(item.url, act);
        else if (kind === "move") showMoveMenu(act, item);
        else if (kind === "edit") {
          openImageEditor({
            url: item.url, name: item.name,
            onSave: function () { refreshLibrary(); }
          });
        }
      });
      libraryGrid.appendChild(card);
    });
  }

  function showMoveMenu(anchor, item) {
    var old = document.querySelector(".eb-lib-movemenu");
    if (old) old.remove();
    var menu = document.createElement("div");
    menu.className = "eb-lib-movemenu";
    var cur = effFolder(item);
    function opt(label, value) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = (cur === value ? "✓ " : "") + label;
      b.addEventListener("click", function (e) { e.stopPropagation(); menu.remove(); moveItemToFolder(item, value); });
      menu.appendChild(b);
    }
    opt("Unfiled", "");
    knownFolders().forEach(function (f) { opt(f, f); });
    document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 200)) + "px";
    menu.style.top = Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8) + "px";
    setTimeout(function () {
      document.addEventListener("click", function close() { menu.remove(); document.removeEventListener("click", close); });
    }, 0);
  }

  // Upload one or more files into the current folder, showing placeholders.
  function uploadFilesToLibrary(files, opts) {
    var list = Array.prototype.filter.call(files || [], function (f) { return /^image\//.test(f.type); });
    if (!list.length) return Promise.resolve([]);
    if (!hostingReady()) { libraryMsg.hidden = false; libraryMsg.classList.add("eb-error"); libraryMsg.textContent = "Set up image hosting in the Settings tab first."; return Promise.resolve([]); }
    var urls = [];
    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        uploadingCount++;
        renderLibrary();
        return uploadImageFile(file, uploadFolder()).then(function (res) {
          urls.push(res.url);
        }).catch(function (err) {
          libraryMsg.hidden = false;
          libraryMsg.classList.add("eb-error");
          libraryMsg.textContent = (file.name || "Image") + ": " + (err.message || err);
        }).then(function () { uploadingCount--; });
      });
    });
    return chain.then(function () {
      if (opts && opts.useFirst && urls.length) {
        if (libraryTarget) applyHostedImage(libraryTarget, urls[0]);
        else insertHostedImage(urls[0]);
        closeLibrary();
      } else {
        refreshLibrary();
      }
      return urls;
    });
  }

  if (libraryEl) {
    document.getElementById("eb-library-close").addEventListener("click", closeLibrary);
    document.getElementById("eb-library-refresh").addEventListener("click", refreshLibrary);

    document.getElementById("eb-library-search").addEventListener("input", function (e) {
      librarySearch = e.target.value;
      renderLibrary();
    });
    document.getElementById("eb-library-sort").addEventListener("change", function (e) {
      librarySort = e.target.value;
      renderLibrary();
    });
    document.getElementById("eb-library-size").addEventListener("input", function (e) {
      libraryGrid.style.setProperty("--eb-card", e.target.value + "px");
    });

    var newFolderRow = document.getElementById("eb-library-newfolder-row");
    var newFolderName = document.getElementById("eb-library-newfolder-name");
    function addFolderFromInput() {
      var name = newFolderName.value.trim().replace(/^\/+|\/+$/g, "");
      if (!name) return;
      if (!/^[\w\- \/]+$/.test(name)) { libraryMsg.hidden = false; libraryMsg.classList.add("eb-error"); libraryMsg.textContent = "Folder names can use letters, numbers, spaces, dashes and underscores."; return; }
      addFolder(name);
      hosting.currentFolder = name;
      saveHostingConfig();
      newFolderRow.hidden = true;
      newFolderName.value = "";
      renderLibrary();
    }
    document.getElementById("eb-library-newfolder").addEventListener("click", function () {
      newFolderRow.hidden = !newFolderRow.hidden;
      if (!newFolderRow.hidden) newFolderName.focus();
    });
    document.getElementById("eb-library-newfolder-add").addEventListener("click", addFolderFromInput);
    document.getElementById("eb-library-newfolder-cancel").addEventListener("click", function () { newFolderRow.hidden = true; newFolderName.value = ""; });
    newFolderName.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); addFolderFromInput(); }
      if (e.key === "Escape") { e.preventDefault(); newFolderRow.hidden = true; }
    });

    var multiInput = document.getElementById("eb-file-input-multi");
    document.getElementById("eb-library-upload").addEventListener("click", function () {
      multiInput.value = "";
      multiInput.click();
    });
    multiInput.addEventListener("change", function () {
      uploadFilesToLibrary(multiInput.files, { useFirst: false });
    });

    // Drag images from the Finder straight onto the window.
    var dropOverlay = document.getElementById("eb-library-drop");
    var dragDepth = 0;
    function hasFiles(e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1; }
    libraryEl.addEventListener("dragenter", function (e) { if (hasFiles(e)) { dragDepth++; dropOverlay.hidden = false; e.preventDefault(); } });
    libraryEl.addEventListener("dragover", function (e) { if (hasFiles(e)) e.preventDefault(); });
    libraryEl.addEventListener("dragleave", function (e) { if (hasFiles(e)) { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dropOverlay.hidden = true; } });
    libraryEl.addEventListener("drop", function (e) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      dropOverlay.hidden = true;
      uploadFilesToLibrary(e.dataTransfer.files, { useFirst: false });
    });

    libraryEl.addEventListener("click", function (e) { if (e.target === libraryEl) closeLibrary(); });
  }

  // =======================================================================
  // Image editor: crop, resize, rotate, flip — saved as a NEW image
  // =======================================================================

  var imgedEl = document.getElementById("eb-imged");
  var ied = null; // state while open

  function $i(id) { return document.getElementById(id); }

  function imgedStatus(msg, isError) {
    var s = $i("eb-imged-status");
    s.textContent = msg || "";
    s.classList.toggle("eb-error", !!isError);
  }

  function closeImageEditor() {
    imgedEl.hidden = true;
    ied = null;
  }

  // opts: { url, name, onSave(url) }
  function openImageEditor(opts) {
    if (!imgedEl) return;
    ied = {
      src: null, crop: { x: 0, y: 0, w: 1, h: 1 }, aspect: 0,
      outW: 0, outH: 0, userSized: false, lock: true, fmt: "jpeg", quality: 0.9,
      name: opts.name || "image", onSave: opts.onSave, scale: 1, busy: false, sizeTimer: null
    };
    $i("eb-imged-name").textContent = ied.name;
    imgedEl.hidden = false;
    syncImgedControls();
    imgedStatus("Loading image…", false);
    $i("eb-imged-save").disabled = true;
    var stage = $i("eb-imged-stage");
    stage.style.visibility = "hidden";

    var load = opts.file
      ? Promise.resolve(opts.file)
      : fetch(opts.url, { mode: "cors" }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.blob();
        });
    load.then(function (blob) {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(blob);
        var img = new Image();
        img.onload = function () { resolve({ img: img, blob: blob, url: url }); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode")); };
        img.src = url;
      });
    }).then(function (r) {
      if (!ied) return;
      var maxDim = 4096;
      var k = Math.min(1, maxDim / Math.max(r.img.naturalWidth, r.img.naturalHeight));
      var c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(r.img.naturalWidth * k));
      c.height = Math.max(1, Math.round(r.img.naturalHeight * k));
      c.getContext("2d").drawImage(r.img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(r.url);
      ied.src = c;
      ied.fmt = r.blob.type === "image/png" ? "png" : "jpeg";
      resetCrop();
      stage.style.visibility = "visible";
      $i("eb-imged-save").disabled = false;
      imgedStatus("", false);
      syncImgedControls();
    }).catch(function () {
      imgedStatus("This image can't be edited here — its host doesn't allow it. Upload the picture to your library first, then edit it from there.", true);
    });
  }

  function clampN(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  function resetCrop() {
    ied.crop = { x: 0, y: 0, w: ied.src.width, h: ied.src.height };
    ied.userSized = false;
    if (ied.aspect) applyAspect(ied.aspect);
    renderImgedStage();
  }

  function applyAspect(aspect) {
    var W = ied.src.width, H = ied.src.height;
    var w = W, h = W / aspect;
    if (h > H) { h = H; w = H * aspect; }
    ied.crop = { x: (W - w) / 2, y: (H - h) / 2, w: w, h: h };
  }

  function renderImgedStage() {
    if (!ied || !ied.src) return;
    var wrap = document.querySelector(".eb-imged-stagewrap");
    var maxW = Math.max(240, wrap.clientWidth - 40);
    var maxH = Math.max(240, Math.min(window.innerHeight * 0.92 - 190, 520));
    ied.scale = Math.min(maxW / ied.src.width, maxH / ied.src.height, 1);
    var dw = Math.round(ied.src.width * ied.scale), dh = Math.round(ied.src.height * ied.scale);
    var cv = $i("eb-imged-canvas");
    cv.width = dw; cv.height = dh;
    cv.getContext("2d").drawImage(ied.src, 0, 0, dw, dh);
    var stage = $i("eb-imged-stage");
    stage.style.width = dw + "px"; stage.style.height = dh + "px";
    positionCropBox();
    updateOutputSize(true);
  }

  function positionCropBox() {
    var b = $i("eb-imged-box"), c = ied.crop, k = ied.scale;
    b.style.left = (c.x * k) + "px"; b.style.top = (c.y * k) + "px";
    b.style.width = (c.w * k) + "px"; b.style.height = (c.h * k) + "px";
  }

  function updateOutputSize(fromCropChange) {
    var c = ied.crop;
    if (fromCropChange) {
      if (ied.userSized && ied.outW) ied.outW = Math.round(ied.outW);
      else ied.outW = Math.round(Math.min(c.w, 1200));
      ied.outH = Math.max(1, Math.round(ied.outW * c.h / c.w));
    }
    syncImgedControls();
    scheduleSizeEstimate();
  }

  function syncImgedControls() {
    if (!ied) return;
    var w = $i("eb-imged-w"), h = $i("eb-imged-h");
    if (document.activeElement !== w) w.value = ied.outW || "";
    if (document.activeElement !== h) h.value = ied.outH || "";
    $i("eb-imged-lock").classList.toggle("active", ied.lock);
    Array.prototype.forEach.call(document.querySelectorAll("#eb-imged-formats button"), function (b) {
      b.classList.toggle("active", b.getAttribute("data-fmt") === ied.fmt);
    });
    $i("eb-imged-qrow").hidden = ied.fmt !== "jpeg";
    $i("eb-imged-qval").textContent = Math.round(ied.quality * 100);
    $i("eb-imged-quality").value = Math.round(ied.quality * 100);
    if (ied.src) {
      var c = ied.crop;
      $i("eb-imged-info").innerHTML =
        "Original: " + ied.src.width + " × " + ied.src.height + "<br>" +
        "Crop: " + Math.round(c.w) + " × " + Math.round(c.h) + "<br>" +
        "<strong>Output: " + ied.outW + " × " + ied.outH + "</strong>" + (ied.sizeText ? " · " + ied.sizeText : "");
    }
  }

  function renderOutputCanvas() {
    var c = ied.crop;
    var out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(ied.outW));
    out.height = Math.max(1, Math.round(ied.outH));
    var ctx = out.getContext("2d");
    if (ied.fmt === "jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, out.width, out.height); }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(ied.src, c.x, c.y, c.w, c.h, 0, 0, out.width, out.height);
    return out;
  }

  function scheduleSizeEstimate() {
    if (!ied || !ied.src) return;
    clearTimeout(ied.sizeTimer);
    ied.sizeTimer = setTimeout(function () {
      if (!ied) return;
      var mime = ied.fmt === "png" ? "image/png" : "image/jpeg";
      renderOutputCanvas().toBlob(function (blob) {
        if (!ied || !blob) return;
        ied.sizeText = blob.size > 1000000 ? (blob.size / 1000000).toFixed(1) + " MB" : Math.max(1, Math.round(blob.size / 1000)) + " KB";
        syncImgedControls();
      }, mime, ied.quality);
    }, 350);
  }

  function transformSrc(kind) {
    var s = ied.src, d = document.createElement("canvas"), ctx;
    if (kind === "rotl" || kind === "rotr") {
      d.width = s.height; d.height = s.width;
      ctx = d.getContext("2d");
      ctx.translate(d.width / 2, d.height / 2);
      ctx.rotate(kind === "rotr" ? Math.PI / 2 : -Math.PI / 2);
      ctx.drawImage(s, -s.width / 2, -s.height / 2);
    } else {
      d.width = s.width; d.height = s.height;
      ctx = d.getContext("2d");
      if (kind === "fliph") { ctx.translate(d.width, 0); ctx.scale(-1, 1); }
      else { ctx.translate(0, d.height); ctx.scale(1, -1); }
      ctx.drawImage(s, 0, 0);
    }
    ied.src = d;
    resetCrop();
  }

  // ---- crop box interaction ----
  var cropDrag = null;
  var MIN_CROP = 16;

  function dragCrop(handle, start, dx, dy) {
    var W = ied.src.width, H = ied.src.height, aspect = ied.aspect;
    if (handle === "move") {
      return { x: clampN(start.x + dx, 0, W - start.w), y: clampN(start.y + dy, 0, H - start.h), w: start.w, h: start.h };
    }
    var L = start.x, T = start.y, R = start.x + start.w, B = start.y + start.h;
    var hasW = handle.indexOf("w") > -1, hasE = handle.indexOf("e") > -1;
    var hasN = handle.indexOf("n") > -1, hasS = handle.indexOf("s") > -1;
    if (hasW) L = clampN(start.x + dx, 0, R - MIN_CROP);
    if (hasE) R = clampN(R + dx, L + MIN_CROP, W);
    if (hasN) T = clampN(start.y + dy, 0, B - MIN_CROP);
    if (hasS) B = clampN(B + dy, T + MIN_CROP, H);
    if (!aspect) return { x: L, y: T, w: R - L, h: B - T };

    var w = R - L, h = B - T;
    var horizOnly = (hasW || hasE) && !hasN && !hasS;
    var vertOnly = (hasN || hasS) && !hasW && !hasE;
    if (vertOnly) w = h * aspect; else h = w / aspect;

    // Anchors: the edge/centre that stays put.
    var cx = start.x + start.w / 2, cy = start.y + start.h / 2;
    var maxW = W, maxH = H;
    if (hasW) maxW = start.x + start.w; else if (hasE) maxW = W - start.x; else maxW = 2 * Math.min(cx, W - cx);
    if (hasN) maxH = start.y + start.h; else if (hasS) maxH = H - start.y; else maxH = 2 * Math.min(cy, H - cy);
    if (w > maxW) { w = maxW; h = w / aspect; }
    if (h > maxH) { h = maxH; w = h * aspect; }
    var x = hasW ? (start.x + start.w) - w : hasE ? start.x : cx - w / 2;
    var y = hasN ? (start.y + start.h) - h : hasS ? start.y : cy - h / 2;
    return { x: clampN(x, 0, W - w), y: clampN(y, 0, H - h), w: w, h: h };
  }

  function initImgedEvents() {
    var box = $i("eb-imged-box");
    box.addEventListener("mousedown", function (e) {
      if (!ied || !ied.src || e.button !== 0) return;
      var h = e.target.getAttribute && e.target.getAttribute("data-h");
      cropDrag = { handle: h || "move", sx: e.clientX, sy: e.clientY, start: Object.assign({}, ied.crop) };
      e.preventDefault();
    });
    document.addEventListener("mousemove", function (e) {
      if (!cropDrag || !ied) return;
      var k = ied.scale || 1;
      ied.crop = dragCrop(cropDrag.handle, cropDrag.start, (e.clientX - cropDrag.sx) / k, (e.clientY - cropDrag.sy) / k);
      ied.userSized = false;
      positionCropBox();
      updateOutputSize(true);
    });
    document.addEventListener("mouseup", function () { cropDrag = null; });

    Array.prototype.forEach.call(document.querySelectorAll("#eb-imged-aspects button"), function (b) {
      b.addEventListener("click", function () {
        if (!ied || !ied.src) return;
        var v = b.getAttribute("data-aspect");
        ied.aspect = v === "free" ? 0 : v === "orig" ? ied.src.width / ied.src.height : parseFloat(v);
        Array.prototype.forEach.call(document.querySelectorAll("#eb-imged-aspects button"), function (x) { x.classList.toggle("active", x === b); });
        if (ied.aspect) { applyAspect(ied.aspect); positionCropBox(); updateOutputSize(true); }
      });
    });

    ["rotl", "rotr", "fliph", "flipv"].forEach(function (k) {
      $i("eb-imged-" + k).addEventListener("click", function () { if (ied && ied.src) transformSrc(k); });
    });

    $i("eb-imged-w").addEventListener("input", function (e) {
      if (!ied || !ied.src) return;
      var w = clampN(parseInt(e.target.value, 10) || 0, 0, 6000);
      if (!w) return;
      ied.outW = w; ied.userSized = true;
      if (ied.lock) ied.outH = Math.max(1, Math.round(w * ied.crop.h / ied.crop.w));
      syncImgedControls(); scheduleSizeEstimate();
    });
    $i("eb-imged-h").addEventListener("input", function (e) {
      if (!ied || !ied.src) return;
      var h = clampN(parseInt(e.target.value, 10) || 0, 0, 6000);
      if (!h) return;
      ied.outH = h; ied.userSized = true;
      if (ied.lock) ied.outW = Math.max(1, Math.round(h * ied.crop.w / ied.crop.h));
      syncImgedControls(); scheduleSizeEstimate();
    });
    $i("eb-imged-lock").addEventListener("click", function () {
      if (!ied) return;
      ied.lock = !ied.lock;
      if (ied.lock && ied.src) ied.outH = Math.max(1, Math.round(ied.outW * ied.crop.h / ied.crop.w));
      syncImgedControls(); scheduleSizeEstimate();
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-maxw]"), function (b) {
      b.addEventListener("click", function () {
        if (!ied || !ied.src) return;
        var mw = parseInt(b.getAttribute("data-maxw"), 10);
        ied.outW = mw ? Math.round(mw) : Math.round(ied.crop.w);
        ied.outH = Math.max(1, Math.round(ied.outW * ied.crop.h / ied.crop.w));
        ied.userSized = true;
        syncImgedControls(); scheduleSizeEstimate();
      });
    });
    Array.prototype.forEach.call(document.querySelectorAll("#eb-imged-formats button"), function (b) {
      b.addEventListener("click", function () { if (!ied) return; ied.fmt = b.getAttribute("data-fmt"); syncImgedControls(); scheduleSizeEstimate(); });
    });
    $i("eb-imged-quality").addEventListener("input", function (e) {
      if (!ied) return; ied.quality = clampN(parseInt(e.target.value, 10) / 100, 0.5, 1); syncImgedControls(); scheduleSizeEstimate();
    });

    $i("eb-imged-reset").addEventListener("click", function () {
      if (!ied || !ied.src) return;
      ied.aspect = 0;
      Array.prototype.forEach.call(document.querySelectorAll("#eb-imged-aspects button"), function (x) { x.classList.toggle("active", x.getAttribute("data-aspect") === "free"); });
      resetCrop();
    });
    $i("eb-imged-cancel").addEventListener("click", closeImageEditor);
    $i("eb-imged-close").addEventListener("click", closeImageEditor);
    imgedEl.addEventListener("click", function (e) { if (e.target === imgedEl) closeImageEditor(); });
    window.addEventListener("resize", function () { if (ied && ied.src) renderImgedStage(); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && ied) { e.stopPropagation(); closeImageEditor(); }
    }, true);

    $i("eb-imged-save").addEventListener("click", function () {
      if (!ied || !ied.src || ied.busy) return;
      if (!hostingReady()) { imgedStatus("Set up image hosting in the Settings tab first.", true); return; }
      ied.busy = true;
      $i("eb-imged-save").disabled = true;
      imgedStatus("Saving…", false);
      var mime = ied.fmt === "png" ? "image/png" : "image/jpeg";
      var base = String(ied.name || "image").replace(/\.[A-Za-z0-9]+$/, "").replace(/-edit(ed)?(-\d+)?$/, "");
      var fname = base + "-edit-" + Date.now().toString(36).slice(-4) + (ied.fmt === "png" ? ".png" : ".jpg");
      renderOutputCanvas().toBlob(function (blob) {
        if (!blob) { imgedStatus("Couldn't render the image.", true); ied.busy = false; $i("eb-imged-save").disabled = false; return; }
        var file = new File([blob], fname, { type: mime });
        uploadImageFile(file, ALTERATIONS_FOLDER).then(function (res) {
          if (liveFolderNames().indexOf(ALTERATIONS_FOLDER) === -1) addFolder(ALTERATIONS_FOLDER);
          var cb = ied && ied.onSave;
          closeImageEditor();
          if (cb) cb(res.url);
        }).catch(function (err) {
          if (!ied) return;
          imgedStatus(err.message || String(err), true);
          ied.busy = false;
          $i("eb-imged-save").disabled = false;
        });
      }, mime, ied.quality);
    });
  }
  if (imgedEl) initImgedEvents();

  var railMediaBtn = document.getElementById("eb-rail-media");
  if (railMediaBtn) railMediaBtn.addEventListener("click", function () { window.ebOpenMediaLibrary(); });

  // Image files dragged in from the Finder: replace the image they're
  // dropped on, or create a new Image block in that column.
  function droppedImageFile(e) {
    var files = e.dataTransfer && e.dataTransfer.files;
    if (!files || !files.length) return null;
    var f = files[0];
    return f && /^image\//.test(f.type) ? f : null;
  }

  function handleImageFileDrop(file, dropZone, targetEl) {
    if (!hostingReady()) {
      selectElement(targetEl || dropZone.querySelector(".eb-element") || dropZone.closest(".eb-column"));
      setHostingStatus("Set up image hosting in the Settings tab to upload dropped images.", true);
      return;
    }
    var el = targetEl;
    if (!el) {
      el = createElementNode("image");
      dropZone.appendChild(el);
      refreshColumnEmptyHint(dropZone.closest(".eb-column"));
    }
    selectElement(el);
    uploadIntoElement(el, file);
  }

  // =======================================================================
  // Document (email-wide) config
  // =======================================================================

  function getDocConfig() {
    try { return Object.assign({}, DOC_DEFAULTS, JSON.parse(canvas.dataset.doc || "{}")); } catch (e) { return Object.assign({}, DOC_DEFAULTS); }
  }
  function setDocConfig(cfg) {
    canvas.dataset.doc = JSON.stringify(Object.assign({}, DOC_DEFAULTS, cfg));
    applyDocStyles();
  }
  function docFontStack() {
    var d = getDocConfig();
    return d.defaultFont ? fontStackFor(d.defaultFont) : "Helvetica, Arial, sans-serif";
  }

  function applyDocStyles() {
    var cfg = getDocConfig();
    canvas.style.backgroundColor = cfg.bodyBgColor || DOC_DEFAULTS.bodyBgColor;
    canvas.style.backgroundImage = cfg.bodyBgImage ? "url('" + cfg.bodyBgImage.replace(/'/g, "%27") + "')" : "";
    canvas.style.backgroundSize = "cover";
    canvas.style.backgroundPosition = "center top";
    canvas.style.maxWidth = (cfg.contentWidth + CANVAS_GUTTER * 2) + "px";
    if (window.ebRefreshDevice) window.ebRefreshDevice();
    if (window.ebZoomRefresh) window.ebZoomRefresh();
    canvas.style.setProperty("--eb-content-width", cfg.contentWidth + "px");
    canvas.style.setProperty("--eb-default-font", docFontStack());
    canvas.style.setProperty("--eb-link-color", cfg.linkColor || DOC_DEFAULTS.linkColor);
    canvas.classList.toggle("eb-align-left", cfg.contentAlign === "left");
    // Rows without their own content-area color follow the email default.
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-row"), applyRowStyles);
    ensureFontsLoaded();
  }

  // =======================================================================
  // Row / column config helpers
  // =======================================================================

  function getRowConfig(row) {
    try { return JSON.parse(row.dataset.config || "{}"); } catch (e) { return {}; }
  }
  function setRowConfig(row, cfg) {
    row.dataset.config = JSON.stringify(cfg);
    applyRowStyles(row);
  }
  function getColConfig(col) {
    try { return JSON.parse(col.dataset.config || "{}"); } catch (e) { return {}; }
  }
  function setColConfig(col, cfg) {
    col.dataset.config = JSON.stringify(cfg);
    applyColumnStyles(col);
  }

  // =======================================================================
  // Mobile-only overrides. Desktop values are never touched while the
  // mobile preview is on: spacing, sizes and alignment changed there are
  // stored in a "mobile" object on the row / column / element, shown only
  // in the mobile preview and exported as @media rules for phones.
  // =======================================================================

  // Which set of overrides the panels edit and the canvas shows: "mobile"
  // (phone preview), "print" (Print view) or null (desktop). Overrides live
  // in a "mobile" / "print" object on each row, column and element.
  var ovrLayer = null;
  function inMobile() { return ovrLayer !== null; }
  function layerKey() { return ovrLayer || "mobile"; }
  function ovrLabel() { return ovrLayer === "print" ? " (print)" : " (mobile)"; }

  function elMobile(el, layer) {
    try { return JSON.parse(el.dataset[layer || layerKey()] || "{}") || {}; } catch (e) { return {}; }
  }

  function setElMobile(el, key, value) {
    var k = layerKey(), m = elMobile(el, k);
    if (value === null || value === undefined) delete m[key]; else m[key] = value;
    el.dataset[k] = Object.keys(m).length ? JSON.stringify(m) : "";
    applyMobilePreview(el);
  }

  function mvar(node, cls, name, value) {
    if (!node) return;
    if (value === null || value === undefined || value === "") {
      node.classList.remove(cls);
      node.style.removeProperty(name);
    } else {
      node.classList.add(cls);
      node.style.setProperty(name, value);
    }
  }

  // Words highlighted and formatted in Mobile or Print view keep that
  // formatting to that view: it's stored on the span as a layer-only CSS
  // variable (class eb-lp-fs + --lp-fs:20px for a print font size, say),
  // shown only in that view and exported only to that layer.
  var LAYER_TEXT_PROPS = { fs: "font-size", ff: "font-family", c: "color", fw: "font-weight", fi: "font-style", td: "text-decoration-line", ta: "text-align", lh: "line-height" };
  function layerPrefix(layer) { return layer === "print" ? "lp" : "lm"; }

  function setTextLayerStyle(node, layer, key, value) {
    var p = layerPrefix(layer);
    mvar(node, "eb-" + p + "-" + key, "--" + p + "-" + key, value);
  }

  function textLayerStyles(node, layer) {
    var p = layerPrefix(layer), out = [];
    Object.keys(LAYER_TEXT_PROPS).forEach(function (k) {
      if (!node.classList.contains("eb-" + p + "-" + k)) return;
      var v = node.style.getPropertyValue("--" + p + "-" + k).trim();
      if (v) out.push([LAYER_TEXT_PROPS[k], v]);
    });
    return out;
  }

  function clearTextLayerStyles(node, layer) {
    Object.keys(LAYER_TEXT_PROPS).forEach(function (k) { setTextLayerStyle(node, layer, k, null); });
    if (!node.getAttribute("class")) node.removeAttribute("class");
    if (!node.getAttribute("style")) node.removeAttribute("style");
  }

  function applyMobilePreview(el) {
    var m = elMobile(el);
    mvar(el, "eb-m-pad", "--m-pad", m.padding != null ? paddingCSS(String(m.padding)) : null);
    mvar(el, "eb-m-w", "--m-w", m.width != null ? (m.width > 0 ? m.width + "px" : "100%") : null);
    mvar(el, "eb-m-h", "--m-h", m.height != null ? m.height + "px" : null);
    mvar(el, "eb-m-fs", "--m-fs", m.fontSize != null ? m.fontSize + "px" : null);
    mvar(el, "eb-m-lh", "--m-lh", m.lineHeight != null ? m.lineHeight + "%" : null);
    mvar(el, "eb-m-ta", "--m-ta", m.textAlign || null);
    mvar(el, "eb-m-ff", "--m-ff", m.fontFamily || null);
    mvar(el, "eb-m-c", "--m-c", m.color || null);
    mvar(el, "eb-m-fw", "--m-fw", m.bold != null ? (m.bold ? "700" : "400") : null);
    if (m.align) { el.setAttribute("data-m-align", m.align); el.style.setProperty("--m-al", m.align); }
    else { el.removeAttribute("data-m-align"); el.style.removeProperty("--m-al"); }
    el.classList.toggle("eb-p-hide", ovrLayer === "print" && !!m.hide);
    el.classList.toggle("eb-print-only", !!elMobile(el, "print").only);
  }

  function applyMobileRow(row, cfg) {
    var m = cfg[layerKey()] || {};
    mvar(row.querySelector(".eb-row-content"), "eb-m-pad", "--m-pad", m.contentPadding != null ? padCSS(m.contentPadding) : null);
    var printing = ovrLayer === "print";
    // Print size: a scale (corner drag) and/or a set width / height (Shift-drag).
    var content = row.querySelector(".eb-row-content");
    var sc = printing && m.scale && m.scale !== 1 ? m.scale : null;
    if (content) content.style.zoom = sc ? String(sc) : "";
    var free = printing && printFree();
    var wpx = printing ? (m.width ? m.width : (m.fullWidth && sc ? Math.round(printWidth() / sc) : null)) : null;
    if (free) wpx = rowPrintBox(row).w;   // free placement needs a definite width
    mvar(content, "eb-p-w", "--p-w", wpx ? wpx + "px" : null);
    // fit: a height set since containers became exact; older ones stay minimums
    mvar(content, "eb-p-h", "--p-h", printing && m.height && m.fit ? m.height + "px" : null);
    mvar(content, "eb-p-mh", "--p-mh", printing && m.height && !m.fit ? m.height + "px" : null);
    row.classList.toggle("eb-p-full", printing && !!m.fullWidth);
    placeFreeRow(row, free ? m.free : null);
    row.classList.toggle("eb-p-break", printing && !!m.pageBreak);
    row.classList.toggle("eb-p-hide", printing && !!m.hide);
    row.classList.toggle("eb-print-only", !!(cfg.print || {}).only);
    schedulePrintFit(row);
  }

  // In print, once any column in a row has its own width, the others keep
  // the width they'd normally have instead of stretching to fill the row,
  // and the columns sit centred. Worked out from the settings (not the
  // screen) so the editor and the Print PDF agree.
  function printRowHasFixedColumn(row) {
    return rowColumns(row).some(function (c) { return !!(getColConfig(c).print || {}).width; });
  }
  function printNaturalColumnWidths(row) {
    var cfg = Object.assign({}, ROW_DEFAULTS, getRowConfig(row));
    var pr = cfg.print || {};
    var cols = rowColumns(row);
    var base = pr.width || (pr.fullWidth ? printWidth() / (pr.scale || 1) : getDocConfig().contentWidth);
    var cp = padValues(pr.contentPadding != null ? pr.contentPadding : cfg.contentPadding);
    var avail = base - cp[1] - cp[3] - (cfg.gap || 0) * (cols.length - 1);
    var units = cols.reduce(function (a, c) { return a + (getColConfig(c).width || 1); }, 0) || 12;
    return cols.map(function (c) { return Math.max(1, Math.floor(avail * (getColConfig(c).width || 1) / units)); });
  }

  function applyMobileCol(col, cfg) {
    var m = cfg[layerKey()] || {};
    mvar(col, "eb-m-pad", "--m-pad", m.padding != null ? padCSS(m.padding) : null);
    // Print size for a single column ("container"): scale, width, height.
    var printing = ovrLayer === "print";
    var csc = printing && m.scale && m.scale !== 1 ? m.scale : null;
    col.style.zoom = csc ? String(csc) : "";
    if (printing && m.width) { col.style.flex = "0 0 " + m.width + "px"; col.style.maxWidth = "none"; }
    else if (printing) {
      var prow = col.closest(".eb-row");
      if (prow && printRowHasFixedColumn(prow)) {
        var nat = printNaturalColumnWidths(prow)[rowColumns(prow).indexOf(col)];
        if (nat) { col.style.flex = "0 0 " + nat + "px"; col.style.maxWidth = "none"; }
      }
    }
    col.style.height = printing && m.height && m.fit ? m.height + "px" : "";
    col.style.minHeight = printing && m.height && !m.fit ? m.height + "px" : "";
    schedulePrintFit(col);
  }

  // Print: a box (row) or column with a set height is a real container —
  // exactly that size — and what's inside responds to it: it reflows to the
  // width and, when it would spill out of the height, shrinks to fit. The
  // factor measured here is reused by the Print PDF so both match.
  var printFit = new WeakMap();   // row / column → { f: zoom, w: [natural widths] }

  function setFit(items, f, widths) {
    items.forEach(function (n, i) {
      if (f < 1) {
        n.classList.add("eb-fit");
        n.style.zoom = String(f);
        n.style.width = (widths[i] / f) + "px";
      } else if (n.classList.contains("eb-fit")) {
        n.classList.remove("eb-fit");
        n.style.zoom = "";
        n.style.width = "";
      }
    });
  }

  function fitInside(box, items, prev) {
    setFit(items, 1);
    if (!items.length) return null;
    var widths = items.map(function (n) { return n.offsetWidth; });
    function fits() {
      var b = box.getBoundingClientRect();
      var k = box.offsetHeight ? b.height / box.offsetHeight : 1;   // layout px → screen px
      var padB = (parseFloat(getComputedStyle(box).paddingBottom) || 0) * k;
      return items[items.length - 1].getBoundingClientRect().bottom <= b.bottom - padB + 0.5;
    }
    if (fits()) return null;
    // Mid-drag: estimate from the last answer (shrinking text area goes
    // roughly with the square of the zoom) and check it — one or two
    // measurements a frame. The exact fit is worked out when the drag ends.
    if (printDragActive && prev && prev.f < 1) {
      setFit(items, prev.f, widths);
      var b0 = box.getBoundingClientRect(), k0 = box.offsetHeight ? b0.height / box.offsetHeight : 1;
      var avail = b0.bottom - (parseFloat(getComputedStyle(box).paddingBottom) || 0) * k0 - items[0].getBoundingClientRect().top;
      var need = items[items.length - 1].getBoundingClientRect().bottom - items[0].getBoundingClientRect().top;
      var est = Math.max(0.2, Math.min(0.99, Math.floor(prev.f * Math.sqrt(avail / Math.max(1, need)) * 100) / 100));
      for (var tries = 0; tries < 3; tries++) {
        setFit(items, est, widths);
        if (fits()) return { f: est, w: widths };
        est = Math.max(0.2, Math.round((est - 0.02) * 100) / 100);
      }
    }
    // Usually the box changed only a little since last time, so search
    // close to the previous answer first (a few measurements, not ten).
    var lo = 0.2, hi = 1;
    var guess = prev && prev.f < 1 ? prev.f : null;
    if (guess == null) {
      // no earlier answer: estimate one from how far it spills out at full size
      var bb = box.getBoundingClientRect(), kk = box.offsetHeight ? bb.height / box.offsetHeight : 1;
      var room = bb.bottom - (parseFloat(getComputedStyle(box).paddingBottom) || 0) * kk - items[0].getBoundingClientRect().top;
      var used = items[items.length - 1].getBoundingClientRect().bottom - items[0].getBoundingClientRect().top;
      guess = Math.max(0.2, Math.min(0.99, Math.sqrt(Math.max(0, room) / Math.max(1, used))));
    }
    if (guess != null) {
      setFit(items, guess, widths);
      if (fits()) {
        lo = guess;
        var up = Math.min(1, guess + 0.06);
        setFit(items, up, widths);
        if (fits()) lo = up; else hi = up;
      } else {
        hi = guess;
        var down = Math.max(0.2, guess - 0.06);
        setFit(items, down, widths);
        if (fits()) lo = down; else hi = down;
      }
    }
    while (hi - lo > 0.008) {
      var mid = (lo + hi) / 2;
      setFit(items, mid, widths);
      if (fits()) lo = mid; else hi = mid;
    }
    var f = Math.floor(lo * 100) / 100;
    setFit(items, f, widths);
    return { f: f, w: widths };
  }

  var printDragActive = false;   // a print box / column is being resized right now

  // rows: just these (the ones that changed); all rows when left out.
  function fitPrintBoxes(rows) {
    var printing = ovrLayer === "print";
    Array.prototype.forEach.call(rows || canvas.querySelectorAll(".eb-row"), function (row) {
      if (!row.isConnected) return;
      rowColumns(row).forEach(function (col) {
        var els = Array.prototype.slice.call(col.querySelectorAll(".eb-element"));
        if (!printing) { setFit(els, 1); return; }
        var cp = getColConfig(col).print || {};
        var r = cp.height && cp.fit ? fitInside(col, els, printFit.get(col)) : (setFit(els, 1), null);
        if (r) printFit.set(col, r); else printFit.delete(col);
      });
      var content = row.querySelector(".eb-row-content");
      var inner = content && content.querySelector(".eb-row-columns");
      if (!inner) return;
      if (!printing) { setFit([inner], 1); return; }
      var rp = getRowConfig(row).print || {};
      var r = rp.height && rp.fit ? fitInside(content, [inner], printFit.get(row)) : (setFit([inner], 1), null);
      if (r) printFit.set(row, r); else printFit.delete(row);
    });
  }

  // Fits are batched to the next frame, and only the rows that changed
  // (node: a row or anything in one; none = every row) are measured again.
  var printFitPending = false, printFitRows = null, printFitAll = false;
  function schedulePrintFit(node) {
    var row = node && node.closest ? node.closest(".eb-row") : null;
    if (row) { (printFitRows = printFitRows || []).indexOf(row) < 0 && printFitRows.push(row); }
    else printFitAll = true;
    if (printFitPending) return;
    printFitPending = true;
    requestAnimationFrame(function () {
      var rows = printFitAll ? null : printFitRows;
      printFitPending = false; printFitRows = null; printFitAll = false;
      fitPrintBoxes(rows);
      if (ovrLayer === "print") syncPrintHandles();
    });
  }

  // An export is measured in the view it's for — Print for the Print PDF,
  // Desktop for the email — even when it's made from another view (fit
  // factors, and the height of empty columns such as colour stripes, which
  // depends on the width they have there).
  function measureEmptyColumns() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-column"), function (col) {
      var drop = col.querySelector(".eb-column-drop");
      col._ebEmptyH = drop && !col.querySelector(".eb-element") ? Math.round(drop.offsetHeight) : 0;
    });
  }
  function measureForExport(print) {
    var here = print ? ovrLayer === "print" : ovrLayer === null;
    if (here) { if (print) fitPrintBoxes(); measureEmptyColumns(); return; }
    var mode = devicePreview.mode;
    devicePreview.mode = print ? "print" : "desktop";
    applyDevicePreview();
    if (print) fitPrintBoxes();
    measureEmptyColumns();
    devicePreview.mode = mode;
    applyDevicePreview();
    if (print) fitPrintBoxes();
  }

  function hasMobileOverrides(cfg) {
    var m = cfg && cfg[layerKey()];
    return !!m && Object.keys(m).length > 0;
  }

  // Re-show every block with the overrides of the layer now being viewed.
  function applyAllOverrides() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-row"), applyRowStyles);
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-column"), applyColumnStyles);
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-element"), applyMobilePreview);
  }

  // The strip at the top of an inspector panel while the mobile preview or Print view is on.
  function mobileNote(hasOverrides, onReset) {
    var box = document.createElement("div");
    box.className = "eb-mobile-edit-note";
    var t = document.createElement("div");
    t.innerHTML = ovrLayer === "print"
      ? "<strong>Editing the printed version.</strong> Spacing, sizes, alignment and the print-only options here change only the Print PDF — the email stays as it is. Colors, text and links are shared."
      : "<strong>Editing the mobile layout.</strong> Spacing, sizes and alignment you change here apply to phones only — desktop stays as it is. Colors, text and links are shared.";
    box.appendChild(t);
    if (hasOverrides) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "eb-add-new-link";
      b.textContent = ovrLayer === "print" ? "Reset print changes (match the email)" : "Reset mobile changes (match desktop)";
      b.addEventListener("click", onReset);
      box.appendChild(b);
    }
    return box;
  }

  function borderCSS(cfg) {
    return cfg.borderStyle && cfg.borderStyle !== "none"
      ? (cfg.borderWidth || 0) + "px " + cfg.borderStyle + " " + (cfg.borderColor || "#000000")
      : "none";
  }

  // Padding values are a number (all sides) or "top right bottom left" (from imports).
  function padCSS(v) {
    if (v == null || v === "") return "0px";
    if (typeof v === "number") return v + "px";
    var parts = String(v).trim().split(/\s+/).map(function (x) { return parseFloat(x) || 0; });
    if (parts.length === 1) return parts[0] + "px";
    if (parts.length === 2) parts = [parts[0], parts[1], parts[0], parts[1]];
    else if (parts.length === 3) parts = [parts[0], parts[1], parts[2], parts[1]];
    return parts.slice(0, 4).map(function (n) { return n + "px"; }).join(" ");
  }
  function padNum(v) {
    var n = parseFloat(String(v == null ? 0 : v).trim().split(/\s+/)[0]);
    return isNaN(n) ? 0 : n;
  }

  // [top, right, bottom, left] from a padding value (number, or "t r b l" / "v h").
  function padValues(v) {
    if (v == null || v === "") return [0, 0, 0, 0];
    if (typeof v === "number") return [v, v, v, v];
    var p = String(v).trim().split(/\s+/).map(function (x) { return parseFloat(x) || 0; });
    if (p.length === 1) return [p[0], p[0], p[0], p[0]];
    if (p.length === 2) return [p[0], p[1], p[0], p[1]];
    if (p.length === 3) return [p[0], p[1], p[2], p[1]];
    return p.slice(0, 4);
  }

  // Corner radius: a number (all corners) or "top-left top-right bottom-right bottom-left".
  function radiusValues(v) {
    if (v == null || v === "") return [0, 0, 0, 0];
    if (typeof v === "number") return [v, v, v, v];
    var p = String(v).trim().split(/\s+/).map(function (x) { return parseFloat(x) || 0; });
    if (p.length === 1) return [p[0], p[0], p[0], p[0]];
    if (p.length === 2) return [p[0], p[1], p[0], p[1]];
    if (p.length === 3) return [p[0], p[1], p[2], p[1]];
    return p.slice(0, 4);
  }
  function radiusCSS(v) {
    return radiusValues(v).map(function (n) { return n + "px"; }).join(" ");
  }
  function hasRadius(v) {
    return radiusValues(v).some(function (n) { return n > 0; });
  }
  // "border-radius:…;" for exported HTML, or nothing when square.
  function radiusExport(v) {
    return hasRadius(v) ? "border-radius:" + radiusCSS(v) + ";" : "";
  }

  // Rounded-corners control with an "Each corner" switch, like the padding one.
  function cornerRadiusControl(label, value, max, onChange) {
    var wrap = document.createElement("div");
    wrap.className = "eb-side-padding";
    var perCorner = typeof value === "string" && /\s/.test(value.trim());
    var vals = radiusValues(value);

    var head = document.createElement("div");
    head.className = "eb-field-row";
    var lab = document.createElement("span");
    lab.className = "eb-field-label";
    lab.textContent = label;
    var more = document.createElement("div");
    more.className = "eb-more-options";
    var moreLab = document.createElement("span");
    moreLab.textContent = "Each corner";
    more.appendChild(moreLab);
    more.appendChild(toggleControl(perCorner, "ON", "OFF", function (on) {
      onChange(on ? vals.join(" ") : vals[0]);
    }));
    head.appendChild(lab);
    head.appendChild(more);
    wrap.appendChild(head);

    if (perCorner) {
      var grid = document.createElement("div");
      grid.className = "eb-pad-grid";
      [["Top left", 0], ["Top right", 1], ["Bottom left", 3], ["Bottom right", 2]].forEach(function (c) {
        var cell = document.createElement("div");
        cell.className = "eb-pad-cell";
        var cl = document.createElement("span");
        cl.className = "eb-field-label";
        cl.textContent = c[0];
        cell.appendChild(cl);
        cell.appendChild(stepperControl(vals[c[1]], 0, max, 1, function (v) {
          var next = vals.slice();
          next[c[1]] = v;
          onChange(next.join(" "));
        }));
        grid.appendChild(cell);
      });
      wrap.appendChild(grid);
    } else {
      wrap.appendChild(fieldRow("All corners (px)", stepperControl(vals[0], 0, max, 1, function (v) { onChange(v); })));
    }
    return wrap;
  }

  // Padding control with an "All sides / each side" switch, for columns and
  // rows. Stored as a number (all sides) or "top right bottom left".
  function sidePaddingControl(label, value, max, onChange) {
    var wrap = document.createElement("div");
    wrap.className = "eb-side-padding";
    var perSide = typeof value === "string" && /\s/.test(value.trim());
    var vals = padValues(value);

    var head = document.createElement("div");
    head.className = "eb-field-row";
    var lab = document.createElement("span");
    lab.className = "eb-field-label";
    lab.textContent = label;
    var more = document.createElement("div");
    more.className = "eb-more-options";
    var moreLab = document.createElement("span");
    moreLab.textContent = "Each side";
    more.appendChild(moreLab);
    more.appendChild(toggleControl(perSide, "ON", "OFF", function (on) {
      onChange(on ? vals.join(" ") : vals[0]);
    }));
    head.appendChild(lab);
    head.appendChild(more);
    wrap.appendChild(head);

    if (perSide) {
      var grid = document.createElement("div");
      grid.className = "eb-pad-grid";
      [["Top", 0], ["Right", 1], ["Bottom", 2], ["Left", 3]].forEach(function (side) {
        var cell = document.createElement("div");
        cell.className = "eb-pad-cell";
        var cl = document.createElement("span");
        cl.className = "eb-field-label";
        cl.textContent = side[0];
        cell.appendChild(cl);
        cell.appendChild(stepperControl(vals[side[1]], 0, max, 1, function (v) {
          var next = vals.slice();
          next[side[1]] = v;
          onChange(next.join(" "));
        }));
        grid.appendChild(cell);
      });
      wrap.appendChild(grid);
    } else {
      wrap.appendChild(fieldRow("All sides (px)", stepperControl(vals[0], 0, max, 1, function (v) { onChange(v); })));
    }
    return wrap;
  }

  // Print view: colours, borders and corners set there are for the printed
  // version only (cfg.print.style stands in for the email's own values).
  function withPrintStyle(cfg, printing) {
    var st = printing && cfg.print && cfg.print.style;
    return st ? Object.assign({}, cfg, st) : cfg;
  }

  function applyRowStyles(row) {
    var cfg = withPrintStyle(Object.assign({}, ROW_DEFAULTS, getRowConfig(row)), ovrLayer === "print");
    var content = row.querySelector(".eb-row-content");
    var columnsWrap = row.querySelector(".eb-row-columns");

    row.style.backgroundColor = isTransparent(cfg.bgColor) ? "transparent" : cfg.bgColor;
    var contentBg = cfg.contentBgColor === "" ? getDocConfig().contentBgColor : cfg.contentBgColor;
    content.style.backgroundColor = isTransparent(contentBg) ? "transparent" : contentBg;
    content.style.backgroundImage = cfg.contentBgImage ? "url('" + cfg.contentBgImage.replace(/'/g, "%27") + "')" : "";
    content.style.backgroundSize = "cover";
    content.style.backgroundPosition = "center";
    content.style.borderRadius = radiusCSS(cfg.cornerRadius);
    content.style.overflow = hasRadius(cfg.cornerRadius) ? "hidden" : "visible";
    content.style.border = borderCSS(cfg);
    content.style.padding = padCSS(cfg.contentPadding);

    columnsWrap.style.gap = (cfg.gap || 0) + "px";
    columnsWrap.style.alignItems =
      cfg.valign === "middle" ? "center" : cfg.valign === "bottom" ? "flex-end" : "flex-start";

    var hidden = cfg.hideOn && cfg.hideOn !== "none";
    row.style.opacity = hidden ? "0.55" : "1";
    row.classList.toggle("eb-row-reverse", cfg.stackOrder === "reverse");
    row.classList.toggle("eb-stack", !!cfg.stackMobile);
    row.classList.toggle("eb-hide-desktop", cfg.hideOn === "desktop");
    row.classList.toggle("eb-hide-mobile", cfg.hideOn === "mobile");
    applyMobileRow(row, cfg);
  }

  function applyColumnStyles(col) {
    var cfg = withPrintStyle(Object.assign({}, COLUMN_DEFAULTS, getColConfig(col)), ovrLayer === "print");
    var pct = (cfg.width / 12) * 100;
    col.style.flex = "1 1 " + pct + "%";
    col.style.maxWidth = pct + "%";
    col.style.backgroundColor = isTransparent(cfg.bgColor) ? "transparent" : cfg.bgColor;
    col.classList.toggle("eb-column-colored", !isTransparent(cfg.bgColor));
    col.style.padding = padCSS(cfg.padding != null ? cfg.padding : 20);
    col.style.borderRadius = radiusCSS(cfg.cornerRadius);
    col.style.border = borderCSS(cfg);
    applyMobileCol(col, cfg);
  }

  function equalWidths(n) {
    var each = Math.floor(12 / n);
    var widths = [];
    for (var i = 0; i < n; i++) widths.push(each);
    widths[widths.length - 1] += 12 - each * n;
    return widths;
  }

  function rowColumns(row) {
    return Array.prototype.slice.call(row.querySelectorAll(".eb-column"));
  }

  // Keep a row's column widths summing to 12 (after a delete, etc.),
  // scaling proportionally so the original ratios survive.
  function normalizeColumnWidths(row) {
    var cols = rowColumns(row);
    if (!cols.length) return;
    var widths = cols.map(function (c) { return Math.max(1, getColConfig(c).width || 1); });
    var sum = widths.reduce(function (a, b) { return a + b; }, 0);
    if (sum === 12) return;
    var scaled = widths.map(function (w) { return Math.max(1, Math.round((w * 12) / sum)); });
    var scaledSum = scaled.reduce(function (a, b) { return a + b; }, 0);
    scaled[scaled.length - 1] += 12 - scaledSum;
    if (scaled[scaled.length - 1] < 1) scaled[scaled.length - 1] = 1;
    cols.forEach(function (c, i) {
      var cfg = Object.assign({}, COLUMN_DEFAULTS, getColConfig(c));
      cfg.width = scaled[i];
      setColConfig(c, cfg);
    });
  }

  // Change one column's width and take/give the difference from its
  // neighbor (next, or previous if it's the last one), so the row always
  // adds up to 12 — the way a real column-structure editor behaves.

  /// Reverse a row's columns, keeping each column's width with its own
  /// contents. The column selected in the panel follows its column across,
  /// so the panel is still pointed at the same material afterwards.
  function flipRowColumns(row) {
    var wrap = row.querySelector(".eb-row-columns");
    if (!wrap) return;
    var cols = rowColumns(row);
    if (cols.length < 2) return;
    var wasAt = selectedColumnIndex;
    cols.slice().reverse().forEach(function (c) { wrap.appendChild(c); });
    selectedColumnIndex = cols.length - 1 - wasAt;
    if (selectedColumnIndex < 0 || selectedColumnIndex >= cols.length) selectedColumnIndex = 0;
    applyRowStyles(row);
    commitHistory();
    renderRowsPanel();
  }

  function setColumnWidth(row, col, newWidth) {
    var cols = rowColumns(row);
    var idx = cols.indexOf(col);
    var cfg = Object.assign({}, COLUMN_DEFAULTS, getColConfig(col));
    if (cols.length === 1) { cfg.width = 12; setColConfig(col, cfg); return; }
    newWidth = clamp(newWidth, 1, 12 - (cols.length - 1));
    var delta = newWidth - cfg.width;
    if (delta === 0) return;
    var neighbor = cols[idx + 1] || cols[idx - 1];
    var nCfg = Object.assign({}, COLUMN_DEFAULTS, getColConfig(neighbor));
    var nNew = nCfg.width - delta;
    if (nNew < 1) {
      delta = nCfg.width - 1;
      nNew = 1;
      newWidth = cfg.width + delta;
    }
    cfg.width = newWidth;
    nCfg.width = nNew;
    setColConfig(col, cfg);
    setColConfig(neighbor, nCfg);
  }

  // =======================================================================
  // Per-element style wrapper (header / text)
  //
  // Header/text content is stored as innerHTML. Per-element styling
  // (color, size, alignment — also what an import carries over from the
  // source's inline styles) lives on a single wrapping
  // <span class="eb-style" style="display:block;..."> so it survives
  // export (inline style wins over the element's default) and template
  // save/load, and so the Content tab can edit it in place.
  // =======================================================================

  function getStyleWrapper(editable, create) {
    var kids = editable.childNodes;
    if (kids.length === 1 && kids[0].nodeType === 1 && kids[0].tagName === "SPAN" && kids[0].classList.contains("eb-style")) {
      return kids[0];
    }
    if (!create) return null;
    var span = document.createElement("span");
    span.className = "eb-style";
    span.style.display = "block";
    while (editable.firstChild) span.appendChild(editable.firstChild);
    editable.appendChild(span);
    return span;
  }

  // Set a style on the whole block. Text that came from an import (or was
  // formatted by hand) carries its own inline styles on inner <p>/<span>
  // elements, and paragraphs have default colors/sizes of their own, which
  // would silently win over the wrapper — so push the new value onto every
  // inner element that sets (or defaults) that property. Links keep their
  // own look.
  function setBlockStyle(editable, prop, value) {
    var wrapper = getStyleWrapper(editable, true);
    wrapper.style[prop] = value;
    var css = prop.replace(/[A-Z]/g, function (m) { return "-" + m.toLowerCase(); });
    Array.prototype.forEach.call(wrapper.querySelectorAll("*"), function (n) {
      if (n.tagName === "A" || n.closest("a") || !n.style) return;
      var has = !!n.style.getPropertyValue(css);
      var isBlock = /^(P|UL|OL|LI|BLOCKQUOTE|H[1-6])$/.test(n.tagName);
      if (value) {
        if (has || isBlock) n.style.setProperty(css, value);
      } else if (has) {
        n.style.removeProperty(css);
      }
      if (n.tagName === "FONT") {
        if (prop === "color") n.removeAttribute("color");
        if (prop === "fontFamily") n.removeAttribute("face");
      }
      if (n.getAttribute("style") === "") n.removeAttribute("style");
    });
    return wrapper;
  }

  // -----------------------------------------------------------------------
  // Spacing inside a text block
  //
  // Two different things make text look loose or cramped, and they need
  // separate controls: the gap between the lines of one paragraph
  // (line-height) and the gap between paragraphs (the paragraphs' margins).
  //
  // Imported text carries its own inline margins on each <p> — often a
  // different one per paragraph, which is what makes an imported newsletter
  // look unevenly spaced. A stylesheet can't fix that (inline wins), so the
  // gap is written onto every paragraph. That also means it survives export,
  // where no stylesheet of ours would reach.
  // -----------------------------------------------------------------------

  var PARA_BLOCK_SELECTOR = "p,ul,ol,blockquote,h1,h2,h3,h4,h5,h6";

  function paragraphBlocks(root) {
    return root ? Array.prototype.slice.call(root.querySelectorAll(PARA_BLOCK_SELECTOR)) : [];
  }

  // The gap between paragraphs now, in px: what was set here, or else what
  // the text happens to have (the larger of two neighbouring margins, since
  // adjacent margins collapse).
  function currentParagraphGap(wrapper) {
    if (!wrapper) return 0;
    if (wrapper.dataset.paraSpace) return parseInt(wrapper.dataset.paraSpace, 10) || 0;
    var blocks = paragraphBlocks(wrapper);
    for (var i = 0; i < blocks.length - 1; i++) {
      var below = parseFloat(window.getComputedStyle(blocks[i]).marginBottom) || 0;
      var above = parseFloat(window.getComputedStyle(blocks[i + 1]).marginTop) || 0;
      if (below || above) return Math.round(Math.max(below, above));
    }
    return 0;
  }

  function applyParagraphGap(wrapper) {
    if (!wrapper || !wrapper.dataset || !wrapper.dataset.paraSpace) return;
    var px = parseInt(wrapper.dataset.paraSpace, 10) || 0;
    var blocks = paragraphBlocks(wrapper);
    blocks.forEach(function (n, i) {
      n.style.marginTop = "0";
      n.style.marginBottom = (i === blocks.length - 1 ? 0 : px) + "px";
    });
  }

  function setParagraphGap(editable, px) {
    var wrapper = getStyleWrapper(editable, true);
    wrapper.dataset.paraSpace = String(px);
    applyParagraphGap(wrapper);
    return wrapper;
  }

  // Line spacing as a percentage of the font size (100% = single spaced),
  // read back from whatever the text is actually using.
  function currentLinePercent(editable) {
    var wrapper = getStyleWrapper(editable, false);
    var raw = wrapper && wrapper.style.lineHeight;
    if (raw && /%$/.test(raw)) return Math.round(parseFloat(raw));
    var node = paragraphBlocks(wrapper)[0] || wrapper || editable;
    var cs = window.getComputedStyle(node);
    var lh = parseFloat(cs.lineHeight), fs = parseFloat(cs.fontSize);
    if (!lh || !fs) return 120;
    return Math.round(lh / fs * 20) * 5;
  }

  // =======================================================================
  // Element construction
  // =======================================================================

  function elementToolbarHTML(includeLinkButton) {
    var linkBtn = includeLinkButton
      ? '<button type="button" class="eb-toolbar-btn eb-edit-link" title="Set button link">&#128279;</button>'
      : "";
    return (
      '<div class="eb-element-grip" title="Drag to move">&#8942;&#8942;</div>' +
      '<div class="eb-element-toolbar">' +
        '<button type="button" class="eb-toolbar-btn eb-move-up" title="Move up (⌥↑)">&#9650;</button>' +
        '<button type="button" class="eb-toolbar-btn eb-move-down" title="Move down (⌥↓)">&#9660;</button>' +
        linkBtn +
        '<button type="button" class="eb-toolbar-btn eb-duplicate" title="Duplicate element">&#10697;</button>' +
        '<button type="button" class="eb-toolbar-btn eb-delete" title="Delete element">&times;</button>' +
      "</div>"
    );
  }

  // Move a row (within the canvas) or an element (within its column) one
  // step up or down, skipping non-peer nodes like the empty-column hint.
  function moveNode(node, dir) {
    var peerClass = node.classList.contains("eb-row") ? "eb-row" : "eb-element";
    var sib = dir < 0 ? node.previousElementSibling : node.nextElementSibling;
    while (sib && !sib.classList.contains(peerClass)) {
      sib = dir < 0 ? sib.previousElementSibling : sib.nextElementSibling;
    }
    if (!sib) return false;
    if (dir < 0) node.parentNode.insertBefore(node, sib);
    else node.parentNode.insertBefore(sib, node);
    return true;
  }

  function createElementNode(type) {
    var el = document.createElement("div");
    el.dataset.elementId = "e" + (++idCounter);
    el.dataset.elementType = type;

    if (type === "header") {
      el.className = "eb-element eb-el-header";
      el.innerHTML = elementToolbarHTML(false) +
        '<h1 class="eb-editable" contenteditable="true">Your Headline Here</h1>';
    } else if (type === "text") {
      el.className = "eb-element eb-el-text";
      el.innerHTML = elementToolbarHTML(false) +
        '<p class="eb-editable" contenteditable="true">Click this paragraph to edit it. Add whatever copy your email needs here.</p>';
    } else if (type === "image") {
      el.className = "eb-element eb-el-image";
      el.dataset.width = "";
      el.dataset.align = "center";
      el.dataset.href = "";
      el.dataset.radius = "0";
      el.dataset.title = "";
      el.dataset.fullMobile = "false";
      el.innerHTML = elementToolbarHTML(false) +
        '<img src="' + PLACEHOLDER_IMAGE + '" alt="Image" class="eb-editable-img" decoding="async">' +
        '<div class="eb-image-hint">Click image to change URL</div>';
      applyImageStyles(el);
    } else if (type === "cta") {
      el.className = "eb-element eb-el-cta";
      el.dataset.bgColor = "#7c3aed";
      el.dataset.textColor = "#ffffff";
      el.dataset.align = "center";
      el.dataset.radius = "6";
      el.innerHTML = elementToolbarHTML(true) +
        '<a href="https://example.com" class="eb-button eb-editable" contenteditable="true">Shop Now</a>';
      applyCtaStyles(el);
    } else if (type === "divider") {
      el.className = "eb-element eb-el-divider";
      el.dataset.color = "#d1d5db";
      el.innerHTML = elementToolbarHTML(false) +
        '<hr class="eb-divider-rule" style="border-top-color:#d1d5db;">';
    } else if (type === "spacer") {
      el.className = "eb-element eb-el-spacer";
      el.dataset.height = "20";
      el.innerHTML = elementToolbarHTML(false) + '<div class="eb-spacer-bar"></div>';
      applySpacerStyles(el);
    } else if (type === "social") {
      el.className = "eb-element eb-el-social";
      el.dataset.icons = JSON.stringify([
        { src: PLACEHOLDER_ICON, href: "https://facebook.com", alt: "Facebook" },
        { src: PLACEHOLDER_ICON, href: "https://instagram.com", alt: "Instagram" }
      ]);
      el.dataset.size = "32";
      el.dataset.gap = "15";
      el.dataset.align = "center";
      el.innerHTML = elementToolbarHTML(false) + '<div class="eb-social"></div>';
      renderSocialIcons(el);
    } else {
      return null;
    }

    // Block options shared by every element type.
    el.dataset.padding = "";
    el.dataset.hideOn = "none";
    applyBlockStyles(el);

    wireElementEvents(el);
    return el;
  }

  // Block padding is stored on `data-padding` as "" (the type's default),
  // a single number ("10" = all sides), or four numbers in CSS order
  // ("10 20 10 20" = top right bottom left).
  function parsePadding(str) {
    if (str === undefined || str === null || String(str).trim() === "") return null;
    var parts = String(str).trim().split(/\s+/).map(function (p) { return Math.max(0, parseInt(p, 10) || 0); });
    return parts.length >= 4 ? parts.slice(0, 4) : [parts[0]];
  }

  function paddingCSS(str) {
    var p = parsePadding(str);
    if (!p) return "";
    return p.length === 4 ? p.map(function (n) { return n + "px"; }).join(" ") : p[0] + "px";
  }

  // The padding actually in effect right now, as [top, right, bottom, left]
  // — explicit values if set, otherwise whatever the type's CSS gives it.
  function effectivePadding(el) {
    var p = parsePadding(el.dataset.padding);
    if (p && p.length === 4) return p;
    if (p) return [p[0], p[0], p[0], p[0]];
    var cs = getComputedStyle(el);
    return [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(function (v) {
      return Math.round(parseFloat(v) || 0);
    });
  }

  // Padding and hide-on-device, which every element type has in common.
  function applyBlockStyles(el) {
    el.style.padding = paddingCSS(el.dataset.padding);
    var hideOn = el.dataset.hideOn || "none";
    el.classList.toggle("eb-hide-desktop", hideOn === "desktop");
    el.classList.toggle("eb-hide-mobile", hideOn === "mobile");
    applyMobilePreview(el);
  }

  function applySpacerStyles(el) {
    var bar = el.querySelector(".eb-spacer-bar");
    if (bar) bar.style.height = Math.max(1, parseInt(el.dataset.height || "20", 10)) + "px";
  }

  function applyImageStyles(el) {
    var img = el.querySelector(".eb-editable-img");
    if (!img) return;
    var w = parseInt(el.dataset.width || "0", 10);
    img.style.width = w > 0 ? w + "px" : "100%";
    img.style.maxWidth = "100%";
    img.style.borderRadius = (parseInt(el.dataset.radius || "0", 10)) + "px";
    var align = el.dataset.align || "center";
    img.style.marginLeft = align === "left" ? "0" : "auto";
    img.style.marginRight = align === "right" ? "0" : "auto";
    if (el.dataset.title) img.setAttribute("title", el.dataset.title); else img.removeAttribute("title");
    el.classList.toggle("eb-img-fluid", el.dataset.fullMobile === "true");
  }

  function applyCtaStyles(el) {
    var a = el.querySelector(".eb-button");
    if (!a) return;
    a.style.backgroundColor = el.dataset.bgColor || "#7c3aed";
    a.style.color = el.dataset.textColor || "#ffffff";
    a.style.borderRadius = (parseInt(el.dataset.radius || "6", 10)) + "px";
    el.style.textAlign = el.dataset.align || "center";
  }

  function getSocialIcons(el) {
    try { return JSON.parse(el.dataset.icons || "[]"); } catch (e) { return []; }
  }

  function renderSocialIcons(el) {
    var wrap = el.querySelector(".eb-social");
    if (!wrap) return;
    var icons = getSocialIcons(el);
    var size = parseInt(el.dataset.size || "32", 10);
    var gap = parseInt(el.dataset.gap || "15", 10);
    wrap.style.textAlign = el.dataset.align || "center";
    wrap.innerHTML = icons.map(function (icon, i) {
      return '<a href="' + escapeAttr(icon.href || "#") + '" class="eb-social-link" style="margin-left:' + (i === 0 ? 0 : gap) + 'px;">' +
        '<img src="' + escapeAttr(icon.src || "") + '" alt="' + escapeAttr(icon.alt || "") + '" decoding="async" style="width:' + size + 'px;height:auto;">' +
        "</a>";
    }).join("");
  }

  function wireElementEvents(el) {
    el.querySelector(".eb-element-grip").addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      e.stopPropagation();
      startPointerDrag("element", el, e);
    });
    el.querySelector(".eb-element-toolbar .eb-move-up").addEventListener("click", function (e) {
      e.stopPropagation();
      moveNode(el, -1);
      selectElement(el);
    });
    el.querySelector(".eb-element-toolbar .eb-move-down").addEventListener("click", function (e) {
      e.stopPropagation();
      moveNode(el, 1);
      selectElement(el);
    });

    el.querySelector(".eb-element-toolbar .eb-delete").addEventListener("click", function (e) {
      e.stopPropagation();
      var col = el.closest(".eb-column");
      if (selection.element === el) clearSelection();
      el.remove();
      refreshColumnEmptyHint(col);
    });

    el.querySelector(".eb-element-toolbar .eb-duplicate").addEventListener("click", function (e) {
      e.stopPropagation();
      var data = elementToData(el);
      var copy = createElementNode(data.type);
      if (!copy) return;
      applyElementData(copy, data);
      el.parentNode.insertBefore(copy, el.nextSibling);
      selectElement(copy);
    });

    var linkBtn = el.querySelector(".eb-edit-link");
    if (linkBtn) {
      linkBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        var anchor = el.querySelector(".eb-button");
        openPopover(linkBtn, "Button link URL", anchor.getAttribute("href") || "", function (value) {
          anchor.setAttribute("href", value);
          if (selection.element === el) renderInspector();
        });
      });
    }

    var img = el.querySelector(".eb-editable-img");
    if (img) {
      img.addEventListener("click", function (e) {
        e.stopPropagation();
        selectElement(el);
        openPopover(img, "Image URL", img.getAttribute("src") || "", function (value) {
          img.setAttribute("src", value);
          if (selection.element === el) renderInspector();
        });
      });
    }

    var editable = el.querySelector(".eb-editable");
    if (editable) {
      editable.addEventListener("input", function () {
        if (selection.element === el && activeTab === "content") syncContentTextarea(el);
      });
    }

    // Catch-all on the whole element box, so clicking anywhere inside it
    // selects it. Toolbar/link/image handlers above stopPropagation, so
    // this only fires for clicks they didn't already handle.
    el.addEventListener("click", function (e) {
      e.stopPropagation();
      // ⌘-click adds or removes one; Shift-click takes the run between.
      //
      // ⌘-click always means picking blocks: it is not a text gesture on a
      // Mac, so there is nothing to clash with. Shift-click is, though —
      // inside the block you are already typing in it extends the text
      // selection, so there it is left alone. Clicking a block puts the
      // caret in its text, so refusing both modifiers whenever the caret
      // was anywhere would have made ⌘-click unreachable in practice.
      if (e.metaKey || e.ctrlKey) { multiToggle(el); return; }
      if (e.shiftKey) {
        // Inside the block being typed in, this is the browser extending a
        // text selection. Leave everything exactly as it is — falling
        // through to a plain select would throw away a set already picked.
        if (editingInside(el)) return;
        multiRange(el);
        return;
      }
      selectElement(el);
    });
  }

  // =======================================================================
  // Column construction
  // =======================================================================

  function refreshColumnEmptyHint(col) {
    if (!col) return;
    var dropZone = col.querySelector(".eb-column-drop");
    if (!dropZone) return;
    var hint = dropZone.querySelector(".eb-column-empty-hint");
    var hasElements = dropZone.querySelectorAll(".eb-element").length > 0;
    if (hint) hint.style.display = hasElements ? "none" : "block";
    col.classList.toggle("eb-column-empty", !hasElements);
  }

  function removeColumn(col) {
    var row = col.closest(".eb-row");
    if (rowColumns(row).length <= 1) return false;
    var containedSelectedElement = selection.element && col.contains(selection.element);
    col.remove();
    normalizeColumnWidths(row);
    if (containedSelectedElement) clearSelection();
    else renderInspector();
    return true;
  }

  function createColumnNode(width) {
    var col = document.createElement("div");
    col.className = "eb-column";
    col.dataset.columnId = "c" + (++idCounter);

    var delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "eb-column-delete";
    delBtn.title = "Delete column";
    delBtn.textContent = "×";
    delBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      removeColumn(col);
    });
    col.appendChild(delBtn);

    var dropZone = document.createElement("div");
    dropZone.className = "eb-column-drop";
    var hint = document.createElement("div");
    hint.className = "eb-column-empty-hint";
    hint.textContent = "Drop elements here";
    dropZone.appendChild(hint);
    col.appendChild(dropZone);

    wireColumnDropEvents(dropZone);

    col.addEventListener("click", function (e) {
      if (e.target.closest(".eb-element") || e.target.closest(".eb-column-delete")) return;
      e.stopPropagation();
      var parentRow = col.closest(".eb-row");
      selectRow(parentRow); // may reset the column index when the row changes
      selectedColumnIndex = Math.max(0, rowColumns(parentRow).indexOf(col));
      renderInspector();
    });

    setColConfig(col, Object.assign({}, COLUMN_DEFAULTS, { width: width }));
    refreshColumnEmptyHint(col);
    return col;
  }

  function wireColumnDropEvents(dropZone) {
    dropZone.addEventListener("dragover", function (e) {
      if (currentDraggedRow || currentRailRow) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = currentDraggedElement ? "move" : "copy";
      dropZone.classList.add("eb-dragover");
      if (currentDraggedElement) {
        var after = getAfterElement(dropZone, e.clientY, ".eb-element:not(.eb-dragging)");
        if (after == null) dropZone.appendChild(currentDraggedElement);
        else dropZone.insertBefore(currentDraggedElement, after);
      }
    });

    dropZone.addEventListener("dragleave", function (e) {
      if (e.target === dropZone) dropZone.classList.remove("eb-dragover");
    });

    dropZone.addEventListener("drop", function (e) {
      if (currentDraggedRow) return;
      // Whole rows (layouts, saved rows) are placed by the canvas, between rows.
      var peek = e.dataTransfer.getData("text/plain") || "";
      if (peek.indexOf("saved:") === 0 || peek.indexOf("layout:") === 0) {
        dropZone.classList.remove("eb-dragover");
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      dropZone.classList.remove("eb-dragover");

      var imageFile = droppedImageFile(e);
      if (imageFile) {
        var onImage = e.target.closest && e.target.closest('.eb-element[data-element-type="image"]');
        handleImageFileDrop(imageFile, dropZone, onImage || null);
        return;
      }

      if (currentDraggedElement) {
        var fromCol = currentDraggedElement.closest(".eb-column");
        currentDraggedElement.classList.remove("eb-dragging");
        currentDraggedElement = null;
        Array.prototype.forEach.call(canvas.querySelectorAll(".eb-column"), refreshColumnEmptyHint);
        if (fromCol) refreshColumnEmptyHint(fromCol);
        return;
      }

      var payload = e.dataTransfer.getData("text/plain");
      if (payload.indexOf("element:") === 0) {
        var type = payload.split(":")[1];
        var elEl = createElementNode(type);
        if (!elEl) return;
        var after = getAfterElement(dropZone, e.clientY, ".eb-element");
        if (after == null) dropZone.appendChild(elEl);
        else dropZone.insertBefore(elEl, after);
        refreshColumnEmptyHint(dropZone.closest(".eb-column"));
        selectElement(elEl);
      }
    });
  }

  // =======================================================================
  // Row construction
  // =======================================================================

  function createRowShell() {
    var row = document.createElement("div");
    row.className = "eb-row";
    row.dataset.rowId = "r" + (++idCounter);
    row.innerHTML =
      '<div class="eb-row-badge">Row</div>' +
      '<div class="eb-row-grip" title="Drag to move row">&#8942;&#8942;</div>' +
      '<div class="eb-row-toolbar">' +
        '<button type="button" class="eb-toolbar-btn eb-move-up" title="Move row up (⌥↑)">&#9650;</button>' +
        '<button type="button" class="eb-toolbar-btn eb-move-down" title="Move row down (⌥↓)">&#9660;</button>' +
        '<button type="button" class="eb-toolbar-btn eb-duplicate" title="Duplicate row">&#10697;</button>' +
        '<button type="button" class="eb-toolbar-btn eb-save-row eb-edit-link" title="Save this row to reuse in other emails">&#9733;</button>' +
        '<button type="button" class="eb-toolbar-btn eb-delete" title="Delete row">&times;</button>' +
      "</div>" +
      '<div class="eb-row-content"><div class="eb-row-columns"></div></div>';
    wireRowEvents(row);
    return row;
  }

  function wireRowEvents(row) {
    row.querySelector(".eb-row-grip").addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      e.stopPropagation();
      startPointerDrag("row", row, e);
    });
    row.querySelector(".eb-row-toolbar .eb-move-up").addEventListener("click", function (e) {
      e.stopPropagation();
      moveNode(row, -1);
      selectRow(row);
    });
    row.querySelector(".eb-row-toolbar .eb-move-down").addEventListener("click", function (e) {
      e.stopPropagation();
      moveNode(row, 1);
      selectRow(row);
    });

    row.querySelector(".eb-row-toolbar .eb-delete").addEventListener("click", function (e) {
      e.stopPropagation();
      if (selection.row === row) clearSelection();
      row.remove();
      updateEmptyState();
    });

    row.querySelector(".eb-row-toolbar .eb-save-row").addEventListener("click", function (e) {
      e.stopPropagation();
      saveRowForReuse(row, e.currentTarget);
    });

    row.querySelector(".eb-row-toolbar .eb-duplicate").addEventListener("click", function (e) {
      e.stopPropagation();
      var copy = buildRowFromData(rowToData(row));
      row.parentNode.insertBefore(copy, row.nextSibling);
      selectRow(copy);
    });

    row.addEventListener("click", function (e) {
      if (e.target.closest(".eb-element") || e.target.closest(".eb-column-delete") || e.target.closest(".eb-row-toolbar")) return;
      e.stopPropagation();
      selectRow(row);
    });
  }

  function createRowNode(widths) {
    var row = createRowShell();
    var columnsWrap = row.querySelector(".eb-row-columns");
    widths.forEach(function (w) { columnsWrap.appendChild(createColumnNode(w)); });
    setRowConfig(row, Object.assign({}, ROW_DEFAULTS));
    return row;
  }

  // =======================================================================
  // Pointer-based reordering (grab handles on rows and elements)
  //
  // Plain mouse events rather than HTML5 drag-and-drop: they behave the
  // same in every WebKit build, need no drag image, and let the dragged
  // node reorder live under the cursor so it acts as its own placeholder.
  // =======================================================================

  var pointerDrag = null; // { kind, node, startX, startY, active }

  function startPointerDrag(kind, node, e) {
    pointerDrag = { kind: kind, node: node, startX: e.clientX, startY: e.clientY, active: false };
    // Dragging any one of a picked set carries the whole set. Snapshot it
    // in canvas order now: that order is what the blocks keep when they
    // land, so a set dragged somewhere else still reads the same way.
    pointerDrag.group = (kind === "element" && multiActive() && multiHas(node)) ? multiNodes() : null;
    e.preventDefault();
  }

  /// Gather a dragged set around the block being dragged, keeping the order
  /// they had. Everything that was above it goes back above it, and the
  /// same below, so the set arrives as one contiguous run.
  function placeGroupAround(anchor, group) {
    var parent = anchor.parentNode;
    if (!parent) return;
    var at = group.indexOf(anchor);
    if (at === -1) return;
    var ref = anchor;
    for (var i = at - 1; i >= 0; i--) { parent.insertBefore(group[i], ref); ref = group[i]; }
    ref = anchor;
    for (var j = at + 1; j < group.length; j++) {
      parent.insertBefore(group[j], ref.nextSibling);
      ref = group[j];
    }
  }

  // Near the top or bottom edge during a drag the page keeps scrolling,
  // faster the closer the pointer is, until it moves away or drops.
  var autoScrollY = null, autoScrollRunning = false;
  function autoScrollCanvas(y) {
    autoScrollY = y;
    if (autoScrollRunning || y == null) return;
    autoScrollRunning = true;
    requestAnimationFrame(function tick() {
      var wrap = document.querySelector(".eb-canvas-wrap");
      if (!wrap || autoScrollY == null || !(pointerDrag && pointerDrag.active)) { autoScrollRunning = false; return; }
      var r = wrap.getBoundingClientRect(), edge = 60, v = 0;
      if (autoScrollY < r.top + edge) v = -Math.ceil((r.top + edge - autoScrollY) / 4);
      else if (autoScrollY > r.bottom - edge) v = Math.ceil((autoScrollY - (r.bottom - edge)) / 4);
      if (v) wrap.scrollTop += Math.max(-24, Math.min(24, v));
      requestAnimationFrame(tick);
    });
  }

  function pointerDragReorder(e) {
    if (!pointerDrag || !pointerDrag.active) return;
    var node = pointerDrag.node;
    if (pointerDrag.kind === "row") {
      var after = getAfterElement(canvas, e.clientY, ".eb-row:not(.eb-drag-live)");
      if (after == null) { if (canvas.lastElementChild !== node) canvas.appendChild(node); }
      else if (after !== node.nextElementSibling) canvas.insertBefore(node, after);
    } else {
      var dz = findColumnDropAtPoint(e.clientX, e.clientY);
      if (dz) {
        var afterEl = getAfterElement(dz, e.clientY, ".eb-element:not(.eb-drag-live)");
        if (afterEl == null) { if (dz.lastElementChild !== node) dz.appendChild(node); }
        else if (afterEl !== node.nextElementSibling) dz.insertBefore(node, afterEl);
        if (pointerDrag.group) placeGroupAround(node, pointerDrag.group);
      }
    }
  }
  var pointerDragMove = perFrame(pointerDragReorder);

  document.addEventListener("mousemove", function (e) {
    if (!pointerDrag) return;
    if (!pointerDrag.active) {
      if (Math.abs(e.clientY - pointerDrag.startY) < 4 && Math.abs(e.clientX - pointerDrag.startX) < 4) return;
      pointerDrag.active = true;
      pointerDrag.node.classList.add("eb-drag-live");
      if (pointerDrag.group) {
        pointerDrag.group.forEach(function (n) { n.classList.add("eb-drag-live"); });
      }
      document.body.classList.add("eb-dragging-body");
      // Hold off history commits until the drop.
      if (pointerDrag.kind === "row") currentDraggedRow = pointerDrag.node;
      else currentDraggedElement = pointerDrag.node;
    }
    e.preventDefault();
    pointerDragMove(e);
    autoScrollCanvas(e.clientY);
  });

  document.addEventListener("mouseup", function () {
    if (!pointerDrag) return;
    pointerDragMove.flush();
    autoScrollY = null;
    var wasActive = pointerDrag.active;
    var node = pointerDrag.node;
    var kind = pointerDrag.kind;
    var group = pointerDrag.group;
    node.classList.remove("eb-drag-live");
    if (group) group.forEach(function (n) { n.classList.remove("eb-drag-live"); });
    document.body.classList.remove("eb-dragging-body");
    currentDraggedRow = null;
    currentDraggedElement = null;
    pointerDrag = null;
    if (wasActive) {
      Array.prototype.forEach.call(canvas.querySelectorAll(".eb-column"), refreshColumnEmptyHint);
      if (group) { blockSel = group; multiCommit(node); }
      else if (kind === "row") selectRow(node);
      else selectElement(node);
      scheduleCommit();
    } else {
      // A click on the grip rather than a drag: leave a set alone, since
      // collapsing it to one block would undo the picking just done.
      if (group) { blockSel = group; multiCommit(node); }
      else if (kind === "row") selectRow(node);
      else selectElement(node);
    }
  });

  // =======================================================================
  // Drag-and-drop: rail sources + canvas target
  // =======================================================================

  // True while a whole row (a layout or a saved row) is being dragged in from
  // the side panels; those land between rows, never inside one.
  var currentRailRow = false;
  var dropLine = document.createElement("div");
  dropLine.className = "eb-drop-line";
  dropLine.hidden = true;
  canvas.insertBefore(dropLine, canvas.firstChild);   // keep the empty-hint as the row's previous sibling (CSS relies on it)

  function showDropLine(clientY) {
    var rows = Array.prototype.slice.call(canvas.querySelectorAll(".eb-row"));
    var after = getAfterElement(canvas, clientY, ".eb-row");
    var y;
    if (after) y = after.offsetTop;
    else if (rows.length) { var last = rows[rows.length - 1]; y = last.offsetTop + last.offsetHeight; }
    else y = 0;
    dropLine.style.top = Math.max(0, y - 2) + "px";
    dropLine.hidden = false;
  }
  var dropLineMove = perFrame(function (e) { if (currentRailRow) showDropLine(e.clientY); });

  // Boxes and blocks added in Print view belong to the printed version only.
  function markPrintOnly(node) {
    if (ovrLayer !== "print") return;
    if (node.classList.contains("eb-row")) {
      var c = getRowConfig(node);
      c.print = Object.assign({}, c.print, { only: true });
      setRowConfig(node, c);
    } else {
      var m = elMobile(node, "print");
      m.only = true;
      node.dataset.print = JSON.stringify(m);
      applyMobilePreview(node);
    }
  }

  var railItems = document.querySelectorAll(".eb-rail-item");

  /// Click as well as drag. Dragging is the quick way once you know it, but
  /// it was the only way: nothing happened if you clicked, which is the first
  /// thing most people try. A click adds the same thing at the end.
  function railClickAdd(item) {
    if (item.dataset.layout) {
      var n = parseInt(item.dataset.layout, 10);
      var rowEl = createRowNode(equalWidths(n));
      canvas.appendChild(rowEl);
      updateEmptyState();
      selectRow(rowEl);
      commitHistory();
      rowEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }
    if (!item.dataset.elementType) return;
    // Into the last column of the last row — the place a person who just
    // added a row is looking at.
    var rows = canvas.querySelectorAll(".eb-row");
    var lastRow = rows[rows.length - 1];
    if (!lastRow) {
      // No row yet: make the obvious one rather than refusing.
      var made = createRowNode(equalWidths(1));
      canvas.appendChild(made);
      updateEmptyState();
      lastRow = made;
    }
    var zones = lastRow.querySelectorAll(".eb-column-drop");
    var zone = zones[zones.length - 1];
    if (!zone) return;
    var elEl = createElementNode(item.dataset.elementType);
    if (!elEl) return;
    zone.appendChild(elEl);
    refreshColumnEmptyHint(zone.closest(".eb-column"));
    selectElement(elEl);
    commitHistory();
    elEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  railItems.forEach(function (item) {
    item.addEventListener("click", function () { railClickAdd(item); });
    item.addEventListener("dragstart", function (e) {
      currentDraggedRow = null;
      currentDraggedElement = null;
      if (item.dataset.layout) {
        currentRailRow = true;
        e.dataTransfer.setData("text/plain", "layout:" + item.dataset.layout);
      } else if (item.dataset.elementType) {
        e.dataTransfer.setData("text/plain", "element:" + item.dataset.elementType);
      }
      e.dataTransfer.effectAllowed = "copy";
    });
  });

  function getAfterElement(container, y, selector) {
    var elements = Array.prototype.slice.call(container.querySelectorAll(selector));
    var closest = { offset: -Infinity, element: null };
    elements.forEach(function (child) {
      var box = child.getBoundingClientRect();
      var offset = y - box.top - box.height / 2;
      if (offset < 0 && offset > closest.offset) {
        closest = { offset: offset, element: child };
      }
    });
    return closest.element;
  }

  function findColumnDropAtPoint(x, y) {
    if (typeof document.elementsFromPoint !== "function") return null;
    var els = document.elementsFromPoint(x, y);
    for (var i = 0; i < els.length; i++) {
      var dz = els[i].closest && els[i].closest(".eb-column-drop");
      if (dz) return dz;
    }
    return null;
  }

  canvas.addEventListener("dragover", function (e) {
    e.preventDefault();
    if (currentRailRow) {
      e.dataTransfer.dropEffect = "copy";
      dropLineMove(e);
      return;
    }
    if (currentDraggedRow) {
      e.dataTransfer.dropEffect = "move";
      var after = getAfterElement(canvas, e.clientY, ".eb-row:not(.eb-dragging)");
      if (after == null) { if (canvas.lastElementChild !== currentDraggedRow) canvas.appendChild(currentDraggedRow); }
      else if (after !== currentDraggedRow.nextElementSibling) canvas.insertBefore(currentDraggedRow, after);
      return;
    }
    e.dataTransfer.dropEffect = "copy";
    canvas.classList.add("eb-dragover");
  });

  canvas.addEventListener("dragleave", function (e) {
    if (e.target === canvas) canvas.classList.remove("eb-dragover");
  });

  canvas.addEventListener("drop", function (e) {
    e.preventDefault();
    canvas.classList.remove("eb-dragover");

    if (currentDraggedRow) {
      currentDraggedRow.classList.remove("eb-dragging");
      currentDraggedRow = null;
      updateEmptyState();
      return;
    }

    var canvasImageFile = droppedImageFile(e);
    if (canvasImageFile) {
      var dz = findColumnDropAtPoint(e.clientX, e.clientY);
      if (!dz) {
        var imgRow = createRowNode([12]);
        markPrintOnly(imgRow);
        var afterR = getAfterElement(canvas, e.clientY, ".eb-row");
        if (afterR == null) canvas.appendChild(imgRow); else canvas.insertBefore(imgRow, afterR);
        dz = imgRow.querySelector(".eb-column-drop");
        updateEmptyState();
      }
      handleImageFileDrop(canvasImageFile, dz, null);
      return;
    }

    var payload = e.dataTransfer.getData("text/plain");

    if (payload.indexOf("saved:") === 0) {
      var saved = savedRows.filter(function (r) { return r.id === payload.slice(6); })[0];
      if (saved) {
        var savedNode = buildRowFromData(JSON.parse(JSON.stringify(saved.row)));
        var afterSaved = getAfterElement(canvas, e.clientY, ".eb-row");
        if (afterSaved == null) canvas.appendChild(savedNode);
        else canvas.insertBefore(savedNode, afterSaved);
        updateEmptyState();
        ensureFontsLoaded();
        selectRow(savedNode);
      }
    } else if (payload.indexOf("layout:") === 0) {
      var n = parseInt(payload.split(":")[1], 10);
      var rowEl = createRowNode(equalWidths(n));
      markPrintOnly(rowEl);
      var after = getAfterElement(canvas, e.clientY, ".eb-row");
      if (after == null) canvas.appendChild(rowEl);
      else canvas.insertBefore(rowEl, after);
      updateEmptyState();
      selectRow(rowEl);
    } else if (payload.indexOf("element:") === 0) {
      var type = payload.split(":")[1];
      var dropZone = findColumnDropAtPoint(e.clientX, e.clientY);
      if (!dropZone) {
        var newRow = createRowNode([12]);
        markPrintOnly(newRow);
        var afterRow = getAfterElement(canvas, e.clientY, ".eb-row");
        if (afterRow == null) canvas.appendChild(newRow);
        else canvas.insertBefore(newRow, afterRow);
        dropZone = newRow.querySelector(".eb-column-drop");
        updateEmptyState();
      }
      var elEl = createElementNode(type);
      if (!elEl) return;
      markPrintOnly(elEl);
      dropZone.appendChild(elEl);
      refreshColumnEmptyHint(dropZone.closest(".eb-column"));
      selectElement(elEl);
    }
  });

  // Links inside the canvas are content, not navigation — never let a
  // click on a button/image/social link actually leave the editor. This
  // has to be a capture-phase listener: element click handlers call
  // stopPropagation, so a bubble-phase listener here would never see it.
  canvas.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("a")) e.preventDefault();
  }, true);

  // Click anywhere that isn't a row, column, element, or control — the gray
  // area around the email, the side gutters, empty canvas — to deselect.
  // Rows/columns/elements stopPropagation on their own clicks, so only
  // clicks that landed on "nothing" get here.
  var canvasWrap = document.querySelector(".eb-canvas-wrap");
  (canvasWrap || canvas).addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest(".eb-add-row-wrap, .eb-mobile-note, .eb-popover, .eb-library")) return;
    if (selection.type) clearSelection();
  });

  // While the cursor is in a text block, tuck away the small handles that sit on top of
  // the content (they come back when you click outside the text or press Esc). Move,
  // duplicate and delete stay available in the right-hand panel.
  canvas.addEventListener("focusin", function (e) {
    if (e.target.closest && e.target.closest(".eb-editable")) canvas.classList.add("eb-editing");
  });
  canvas.addEventListener("focusout", function () {
    setTimeout(function () {
      var a = document.activeElement;
      if (!(a && a.closest && canvas.contains(a) && a.closest(".eb-editable"))) canvas.classList.remove("eb-editing");
    }, 0);
  });
  canvas.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && e.target.closest && e.target.closest(".eb-editable")) e.target.blur();
  });

  // Whatever happens to a drag, never leave drop highlights behind.
  function clearDropHighlights() {
    currentRailRow = false;
    dropLine.hidden = true;
    canvas.classList.remove("eb-dragover");
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-dragover"), function (n) { n.classList.remove("eb-dragover"); });
  }
  document.addEventListener("drop", clearDropHighlights, true);
  document.addEventListener("dragend", clearDropHighlights, true);

  function updateEmptyState() {
    var hasRows = canvas.querySelectorAll(".eb-row").length > 0;
    emptyHint.hidden = hasRows;
  }

  // ---------------------------------------------------------------------
  // Add Row button + menu
  // ---------------------------------------------------------------------

  addRowBtn.addEventListener("click", function (e) {
    e.stopPropagation();
    addRowMenu.hidden = !addRowMenu.hidden;
  });

  addRowMenu.addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-layout]");
    if (!btn) return;
    var n = parseInt(btn.dataset.layout, 10);
    var rowEl = createRowNode(equalWidths(n));
    canvas.appendChild(rowEl);
    updateEmptyState();
    selectRow(rowEl);
    addRowMenu.hidden = true;
  });

  document.addEventListener("click", function (e) {
    if (!addRowMenu.hidden && !addRowMenu.contains(e.target) && e.target !== addRowBtn) {
      addRowMenu.hidden = true;
    }
  });

  // =======================================================================
  // Selection
  // =======================================================================

  function clearAllSelectionClasses() {
    Array.prototype.forEach.call(document.querySelectorAll(".eb-row.eb-selected"), function (r) {
      r.classList.remove("eb-selected");
    });
    Array.prototype.forEach.call(document.querySelectorAll(".eb-element.eb-selected"), function (el) {
      el.classList.remove("eb-selected");
    });
  }

  function clearSelection() {
    multiReset();
    clearAllSelectionClasses();
    selection = { type: null, row: null, element: null };
    renderInspector();
  }

  // Switch the inspector to the tab that matches what was just selected
  // (row → Rows, element → Content), so you never have to flip tabs by hand.
  function setActiveTab(tab) {
    activeTab = tab;
    Array.prototype.forEach.call(inspectorTabs.querySelectorAll(".eb-tab"), function (b) {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
  }

  function selectRow(row) {
    if (!row) return;
    multiReset();
    if (selection.row !== row) selectedColumnIndex = 0;
    clearAllSelectionClasses();
    row.classList.add("eb-selected");
    selection = { type: "row", row: row, element: null };
    setActiveTab("rows");
    renderInspector();
  }

  function selectElement(elEl) {
    multiReset();
    clearAllSelectionClasses();
    var row = elEl.closest(".eb-row");
    if (row) row.classList.add("eb-selected");
    elEl.classList.add("eb-selected");
    selection = { type: "element", row: row, element: elEl };
    setActiveTab("content");
    renderInspector();
  }

  // =======================================================================
  // Picking several blocks at once
  //
  // ⌘-click adds a block to the selection or takes it out again; Shift-click
  // takes everything between the last one picked and the one clicked. With
  // two or more picked, the Content tab swaps to a panel whose controls
  // apply to all of them, and dragging any one of them by its grip carries
  // the whole set.
  //
  // `selection` still points at the block picked most recently, so every
  // piece of code that reads a single selection keeps working; `blockSel`
  // is the extra state, and is always kept in canvas order so that moving,
  // duplicating and deleting a set preserve how it reads down the page.
  // =======================================================================

  // Deliberately not called multiSel: the print layer already has a
  // variable of that name for picking whole rows in the free layout, and
  // as both are `var` in this one function scope they would be the same
  // binding — each feature quietly emptying the other's selection.
  var blockSel = [];

  /// True when the caret is in this block's text, so the click belongs to
  /// editing rather than to picking blocks.
  function editingInside(el) {
    var a = document.activeElement;
    if (!a) return false;
    var ed = a.closest ? a.closest(".eb-editable") : null;
    return !!(ed && el.contains(ed));
  }

  /// Drop any blocks that have since been removed from the canvas, e.g. by
  /// an undo that rebuilt it.
  function multiLive() {
    blockSel = blockSel.filter(function (n) { return n && n.isConnected; });
    return blockSel;
  }

  function multiActive() { return multiLive().length > 1; }
  function multiHas(el) { return multiLive().indexOf(el) !== -1; }

  function multiPaint() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-element.eb-multi"), function (n) {
      n.classList.remove("eb-multi");
    });
    multiLive().forEach(function (n) { n.classList.add("eb-multi"); });
  }

  /// Forget the set without redrawing the inspector. Called at the top of
  /// every ordinary selection, so clicking a single block always lands you
  /// back in the normal single-block panel.
  function multiReset() {
    if (!blockSel.length) return;
    blockSel = [];
    multiPaint();
  }

  function inDocOrder(a, b) {
    var rel = a.compareDocumentPosition(b);
    if (rel & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (rel & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  }

  /// Settle on a set, then show the panel that matches its size.
  function multiCommit(lastTouched) {
    blockSel.sort(inDocOrder);
    if (!blockSel.length) { multiPaint(); clearSelection(); return; }
    if (blockSel.length === 1) {
      var only = blockSel[0];
      blockSel = [];
      multiPaint();
      selectElement(only);
      return;
    }
    clearAllSelectionClasses();
    var el = lastTouched || blockSel[blockSel.length - 1];
    selection = { type: "element", row: el.closest(".eb-row"), element: el };
    multiPaint();
    setActiveTab("content");
    renderInspector();
  }

  /// ⌘-click: add this block, or take it out if it is already in.
  function multiToggle(el) {
    if (!el) return;
    multiLive();
    // The block that was already selected on its own becomes the first
    // member, so ⌘-clicking a second block gives you both rather than one.
    if (!blockSel.length && selection.type === "element" && selection.element &&
        selection.element.isConnected && selection.element !== el) {
      blockSel.push(selection.element);
    }
    var at = blockSel.indexOf(el);
    if (at === -1) blockSel.push(el); else blockSel.splice(at, 1);
    multiCommit(at === -1 ? el : null);
  }

  /// Shift-click: everything from the block picked last through this one.
  function multiRange(el) {
    if (!el) return;
    multiLive();
    var anchor = blockSel.length ? blockSel[blockSel.length - 1]
               : (selection.type === "element" ? selection.element : null);
    if (!anchor || !anchor.isConnected || anchor === el) { multiToggle(el); return; }
    var all = Array.prototype.slice.call(canvas.querySelectorAll(".eb-element"));
    var from = all.indexOf(anchor), to = all.indexOf(el);
    if (from === -1 || to === -1) { multiToggle(el); return; }
    if (from > to) { var t = from; from = to; to = t; }
    for (var i = from; i <= to; i++) {
      if (blockSel.indexOf(all[i]) === -1) blockSel.push(all[i]);
    }
    multiCommit(el);
  }

  /// Every block in the set, in canvas order.
  function multiNodes() { return multiLive().slice(); }

  // =======================================================================
  // Popover (image URL / link URL editor)
  // =======================================================================

  function openPopover(anchorEl, label, currentValue, applyFn) {
    popoverLabel.textContent = label;
    popoverInput.value = currentValue;
    popoverTarget = { apply: applyFn };

    var rect = anchorEl.getBoundingClientRect();
    var top = rect.bottom + 8;
    var left = rect.left;

    var maxLeft = window.innerWidth - 320;
    if (left > maxLeft) left = Math.max(8, maxLeft);
    var maxTop = window.innerHeight - 140;
    if (top > maxTop) top = Math.max(8, rect.top - 148);

    popover.style.top = top + "px";
    popover.style.left = left + "px";
    popover.hidden = false;
    popoverInput.focus();
    popoverInput.select();
  }

  function closePopover() {
    popover.hidden = true;
    popoverTarget = null;
  }

  popoverApply.addEventListener("click", function () {
    if (popoverTarget) popoverTarget.apply(popoverInput.value.trim());
    closePopover();
  });

  popoverCancel.addEventListener("click", closePopover);

  popoverInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();
      popoverApply.click();
    } else if (e.key === "Escape") {
      e.preventDefault();
      closePopover();
    }
  });

  document.addEventListener("click", function (e) {
    if (!popover.hidden && !popover.contains(e.target) && e.target.tagName !== "IMG" && !e.target.classList.contains("eb-edit-link")) {
      closePopover();
    }
  });

  // =======================================================================
  // Inspector: tabs + reusable control builders
  // =======================================================================

  inspectorTabs.addEventListener("click", function (e) {
    var btn = e.target.closest(".eb-tab");
    if (!btn) return;
    activeTab = btn.dataset.tab;
    Array.prototype.forEach.call(inspectorTabs.querySelectorAll(".eb-tab"), function (b) {
      b.classList.toggle("active", b === btn);
    });
    renderInspector();
  });

  function section() {
    var s = document.createElement("div");
    s.className = "eb-panel-section";
    return s;
  }

  function sectionTitle(text) {
    var h = document.createElement("div");
    h.className = "eb-panel-section-title";
    h.textContent = text;
    return h;
  }

  function fieldRow(labelText, controlEl) {
    var wrap = document.createElement("div");
    wrap.className = "eb-field-row";
    var lab = document.createElement("span");
    lab.className = "eb-field-label";
    lab.textContent = labelText;
    wrap.appendChild(lab);
    wrap.appendChild(controlEl);
    return wrap;
  }

  function emptyState(message) {
    var d = document.createElement("div");
    d.className = "eb-inspector-empty";
    d.textContent = message;
    return d;
  }

  function textField(label, value, onInput) {
    var field = document.createElement("div");
    field.className = "eb-field";
    var lab = document.createElement("label");
    lab.className = "eb-field-label";
    lab.textContent = label;
    var input = document.createElement("input");
    input.type = "text";
    input.className = "eb-text-input";
    input.value = value;
    input.addEventListener("input", function () { onInput(input.value); });
    field.appendChild(lab);
    field.appendChild(input);
    return field;
  }

  function segmentedControl(options, value, onChange) {
    var wrap = document.createElement("div");
    wrap.className = "eb-segmented";
    options.forEach(function (opt) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = opt.label;
      btn.className = opt.value === value ? "active" : "";
      btn.addEventListener("click", function () { onChange(opt.value); });
      wrap.appendChild(btn);
    });
    return wrap;
  }

  function toggleControl(value, onLabel, offLabel, onChange) {
    var wrap = document.createElement("div");
    wrap.className = "eb-toggle";
    var onBtn = document.createElement("button");
    onBtn.type = "button";
    onBtn.textContent = onLabel;
    onBtn.className = value ? "active" : "";
    var offBtn = document.createElement("button");
    offBtn.type = "button";
    offBtn.textContent = offLabel;
    offBtn.className = value ? "" : "active";
    onBtn.addEventListener("click", function () { onChange(true); });
    offBtn.addEventListener("click", function () { onChange(false); });
    wrap.appendChild(onBtn);
    wrap.appendChild(offBtn);
    return wrap;
  }

  // Number stepper whose value is also a typeable input, so you don't have
  // to click "+" twenty times to get from 0 to 20.
  function stepperControl(value, min, max, step, onChange) {
    value = Number(value) || 0;
    var wrap = document.createElement("div");
    wrap.className = "eb-stepper";
    var minus = document.createElement("button");
    minus.type = "button";
    minus.textContent = "−";
    var input = document.createElement("input");
    input.type = "number";
    input.className = "eb-stepper-value";
    input.value = value;
    input.min = min;
    input.max = max;
    input.step = step;
    var plus = document.createElement("button");
    plus.type = "button";
    plus.textContent = "+";
    minus.addEventListener("click", function () { onChange(clamp(value - step, min, max)); });
    plus.addEventListener("click", function () { onChange(clamp(value + step, min, max)); });
    input.addEventListener("change", function () {
      var n = parseFloat(input.value);
      if (isNaN(n)) n = value;
      onChange(clamp(Math.round(n), min, max));
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); input.blur(); }
    });
    wrap.appendChild(minus);
    wrap.appendChild(input);
    wrap.appendChild(plus);
    return wrap;
  }

  // Shared font picker: web-safe + Google Fonts, with a "default" option and
  // a passthrough entry for any imported family that isn't in the lists.
  // Tested through a mail-merge system: Gmail (web) and iPhone Mail both showed Bebas Neue
  // from its name alone; only Gmail showed these three. Every other web font
  // fell back to Arial / Georgia.
  var FONTS_GMAIL_AND_IPHONE = ["Bebas Neue"];
  var FONTS_GMAIL_ONLY = ["Pacifico", "PT Sans", "Playfair Display"];

  // Splits the Google font list into the groups shown in the font menus.
  function webFontGroups() {
    var both = [], gmail = [], other = [];
    GOOGLE_FONTS.forEach(function (f) {
      if (FONTS_GMAIL_AND_IPHONE.indexOf(f.name) >= 0) both.push(f);
      else if (FONTS_GMAIL_ONLY.indexOf(f.name) >= 0) gmail.push(f);
      else other.push(f);
    });
    return [
      { label: "Also shows in Gmail & iPhone Mail", fonts: both },
      { label: "Also shows in Gmail only", fonts: gmail },
      { label: "Other web fonts — most apps show a similar font", fonts: other }
    ];
  }

  function safeFontsOnly() {
    try { return localStorage.getItem("eb.safeFontsOnly") === "1"; } catch (e) { return false; }
  }

  function fontSelectControl(currentFont, defaultLabel, onChange) {
    currentFont = currentFont || "";
    var sel = document.createElement("select");
    sel.className = "eb-select eb-select-wide";
    function addOpt(group, name) {
      var opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      if (name.toLowerCase() === currentFont.toLowerCase()) opt.selected = true;
      group.appendChild(opt);
    }
    var def = document.createElement("option");
    def.value = "";
    def.textContent = defaultLabel;
    sel.appendChild(def);
    if (brandKit && brandKit.fonts.length) {
      var bg = document.createElement("optgroup");
      bg.label = "Brand fonts";
      brandKit.fonts.forEach(function (f) { addOpt(bg, f); });
      sel.appendChild(bg);
    }
    var sys = document.createElement("optgroup");
    sys.label = "Shows in every email app";
    SYSTEM_FONTS.forEach(function (f) { addOpt(sys, f.name); });
    sel.appendChild(sys);
    if (!safeFontsOnly()) {
      webFontGroups().forEach(function (grp) {
        var g = document.createElement("optgroup");
        g.label = grp.label;
        grp.fonts.forEach(function (f) { addOpt(g, f.name); });
        sel.appendChild(g);
      });
    }
    if (currentFont && !sel.value) {
      var custom = document.createElement("option");
      custom.value = currentFont;
      custom.textContent = currentFont + (googleFontByName(currentFont) ? " (web font)" : " (from import)");
      custom.selected = true;
      sel.appendChild(custom);
    }
    sel.addEventListener("change", function () { onChange(sel.value); });
    return sel;
  }

  function colorField(label, value, onChange, opts) {
    var hex = toHex(value);
    var field = document.createElement("div");
    field.className = "eb-field";
    var lab = document.createElement("label");
    lab.className = "eb-field-label";
    lab.textContent = label;
    var row = document.createElement("div");
    row.className = "eb-color-field";
    var colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.className = "eb-color-input";
    colorInput.value = /^#[0-9a-f]{6}$/.test(hex) ? hex : "#ffffff";
    var textInput = document.createElement("input");
    textInput.type = "text";
    textInput.className = "eb-text-input";
    textInput.placeholder = (opts && opts.placeholder) || "transparent";
    textInput.value = isTransparent(value) ? "" : (hex || value);
    colorInput.addEventListener("input", function () {
      textInput.value = colorInput.value;
      onChange(colorInput.value);
    });
    textInput.addEventListener("input", function () {
      var v = textInput.value.trim();
      onChange(v === "" ? (opts && opts.emptyValue !== undefined ? opts.emptyValue : "transparent") : v);
      if (/^#[0-9a-fA-F]{6}$/.test(v)) colorInput.value = v.toLowerCase();
    });
    row.appendChild(colorInput);
    row.appendChild(textInput);
    field.appendChild(lab);
    field.appendChild(row);
    field.appendChild(brandSwatches(function (hex) {
      colorInput.value = hex;
      textInput.value = hex;
      onChange(hex);
    }, function () { return textInput.value.trim() || colorInput.value; }));
    return field;
  }

  function borderRowControl(cfg, onChange) {
    var wrap = document.createElement("div");
    wrap.className = "eb-border-row";
    var styleSelect = document.createElement("select");
    styleSelect.className = "eb-select";
    ["none", "solid", "dashed", "dotted"].forEach(function (s) {
      var opt = document.createElement("option");
      opt.value = s;
      opt.textContent = s;
      if (s === cfg.borderStyle) opt.selected = true;
      styleSelect.appendChild(opt);
    });
    styleSelect.addEventListener("change", function () { onChange({ borderStyle: styleSelect.value }); });
    wrap.appendChild(styleSelect);
    wrap.appendChild(stepperControl(cfg.borderWidth, 0, 10, 1, function (v) { onChange({ borderWidth: v }); }));
    var colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.className = "eb-color-input";
    var hex = toHex(cfg.borderColor);
    colorInput.value = /^#[0-9a-f]{6}$/.test(hex) ? hex : "#000000";
    colorInput.addEventListener("input", function () { onChange({ borderColor: colorInput.value }); });
    wrap.appendChild(colorInput);
    return wrap;
  }

  var ALIGN_OPTIONS = [{ label: "Left", value: "left" }, { label: "Center", value: "center" }, { label: "Right", value: "right" }];

  // =======================================================================
  // Inspector: panel renderers
  //
  // Every render function clears the inspector body itself, so control
  // callbacks can call them directly to refresh without stacking a second
  // copy of the panel under the first.
  // =======================================================================

  // =======================================================================
  // Print view's own, simpler inspector: no tabs, no email-only settings —
  // just the box you clicked (size and style) or the block inside it (text
  // or picture settings). Everything here changes the printed version only.
  // =======================================================================

  function printOnlyRow(row) { return !!(getRowConfig(row).print || {}).only; }
  function printOnlyEl(el) { return !!elMobile(el, "print").only || printOnlyRow(el.closest(".eb-row")); }

  function renderPrintPanel() {
    inspectorBody.innerHTML = "";
    contentRichBox = null;
    if (selection.type === "element" && selection.element && selection.element.isConnected) renderPrintBlockPanel(selection.element);
    else if (selection.row && selection.row.isConnected) renderPrintBoxPanel(selection.row);
    else inspectorBody.appendChild(emptyState("Click a box on the page to change its size and look, or click the text or picture inside it."));
  }

  function printNote(text) {
    var n = document.createElement("div");
    n.className = "eb-hint eb-print-panel-note";
    n.textContent = text;
    return n;
  }

  function renderPrintBoxPanel(row) {
    var cfg = Object.assign({}, ROW_DEFAULTS, getRowConfig(row));
    var pr = cfg.print || {};
    var shown = withPrintStyle(cfg, true);
    var only = printOnlyRow(row);
    function save(patch) {
      var c = getRowConfig(row);
      var p = Object.assign({}, c.print, patch);
      Object.keys(patch).forEach(function (k) { if (patch[k] == null) delete p[k]; });
      c.print = p;
      setRowConfig(row, c);
      if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
      renderPrintPanel();
    }
    function saveStyle(patch) { save({ style: Object.assign({}, pr.style, patch) }); }

    inspectorBody.appendChild(panelHeader(only ? "Box (print only)" : "Box", {
      onDuplicate: function () {
        var copy = buildRowFromData(rowToData(row));
        var cc = getRowConfig(copy);
        cc.print = Object.assign({}, cc.print, { only: true });
        if (cc.print.free) cc.print.free = Object.assign({}, cc.print.free, { x: (cc.print.free.x || 0) + 24, y: (cc.print.free.y || 0) + 24 });
        setRowConfig(copy, cc);
        row.parentNode.insertBefore(copy, row.nextSibling);
        selectRow(copy);
      },
      // a box that's also in the email is only left off the page, never deleted
      onDelete: function () {
        if (only) { row.remove(); updateEmptyState(); clearSelection(); }
        else { save({ hide: true }); clearSelection(); renderHiddenTray(); }
        if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
      },
      onClose: clearSelection
    }));

    var sz = csection(inspectorBody, "Size");
    sz.appendChild(printNote("Or drag the handles on the page: corners scale everything, the side handles change only the width or height."));
    sz.appendChild(fieldRow("Scale (%)", stepperControl(Math.round((pr.scale || 1) * 100), 30, 300, 5, function (v) {
      save({ scale: v === 100 ? null : v / 100 });
    })));
    sz.appendChild(fieldRow("Width (px)", stepperControl(pr.width || (pr.fullWidth ? printWidth() : getDocConfig().contentWidth), 100, printWidth(), 10, function (v) {
      save({ width: v, fullWidth: null });
    })));
    if (printFree()) {
      var fr = Object.assign({ x: 0, y: 0, page: 0 }, pr.free);
      sz.appendChild(fieldRow("X (px)", stepperControl(fr.x, -2000, 4000, 1, function (v) { save({ free: Object.assign({}, fr, { x: v }) }); })));
      sz.appendChild(fieldRow("Y (px)", stepperControl(fr.y, -2000, 4000, 1, function (v) { save({ free: Object.assign({}, fr, { y: v }) }); })));
    }
    var natH = Math.round(row.querySelector(".eb-row-content").getBoundingClientRect().height / ((window.ebZoom ? window.ebZoom() : 1) * (pr.scale || 1)));
    sz.appendChild(fieldRow("Height (px)", stepperControl(pr.height && pr.fit ? pr.height : natH, 8, 3000, 10, function (v) {
      save({ height: v, fit: true });
    })));
    if (pr.scale || pr.width || pr.height || pr.fullWidth) {
      var reset = document.createElement("button");
      reset.type = "button";
      reset.className = "eb-add-new-link";
      reset.textContent = "Reset size";
      reset.addEventListener("click", function () { save({ scale: null, width: null, height: null, fit: null, fullWidth: null }); });
      sz.appendChild(reset);
    }

    var st = csection(inspectorBody, "Style");
    st.appendChild(colorField("Background", shown.contentBgColor, function (v) { saveStyle({ contentBgColor: v }); },
      { placeholder: "page default (" + getDocConfig().contentBgColor + ")", emptyValue: "" }));
    st.appendChild(labeledField("Border", borderRowControl(shown, function (patch) { saveStyle(patch); })));
    st.appendChild(cornerRadiusControl("Rounded corners", shown.cornerRadius, 80, function (v) { saveStyle({ cornerRadius: v }); }));

    // Each column of a multi-column box is its own card.
    var cols = rowColumns(row);
    cols.forEach(function (col, i) {
      var ccfg = Object.assign({}, COLUMN_DEFAULTS, getColConfig(col));
      if (cols.length < 2 && isTransparent(ccfg.bgColor || "") && !hasRadius(ccfg.cornerRadius)) return;
      var cshown = withPrintStyle(ccfg, true);
      function saveCol(patch) {
        var c = getColConfig(col);
        c.print = Object.assign({}, c.print, { style: Object.assign({}, (c.print || {}).style, patch) });
        setColConfig(col, c);
        rowColumns(row).forEach(applyColumnStyles);
        renderPrintPanel();
      }
      var cs = csection(inspectorBody, cols.length > 1 ? "Card " + (i + 1) : "Inner card");
      cs.appendChild(colorField("Background", cshown.bgColor, function (v) { saveCol({ bgColor: v }); }));
      cs.appendChild(labeledField("Border", borderRowControl(cshown, function (patch) { saveCol(patch); })));
      cs.appendChild(cornerRadiusControl("Rounded corners", cshown.cornerRadius, 80, function (v) { saveCol({ cornerRadius: v }); }));
    });

    var po = csection(inspectorBody, "On the page");
    po.appendChild(fieldRow("Leave out when printed", toggleControl(!!pr.hide, "ON", "OFF", function (v) {
      save({ hide: v || null });
      if (v) { clearSelection(); renderHiddenTray(); }
    })));
    if (!printFree()) {
      po.appendChild(fieldRow("Start on a new page", toggleControl(!!pr.pageBreak, "ON", "OFF", function (v) { save({ pageBreak: v || null }); })));
    }
    po.appendChild(fieldRow("Full page width", toggleControl(!!pr.fullWidth, "ON", "OFF", function (v) { save({ fullWidth: v || null, width: null }); })));
    if (printFree()) po.appendChild(fieldRow("Locked (⌘L)", toggleControl(!!pr.lock, "ON", "OFF", function (v) { setLocked([row], v); })));
    if (only) po.appendChild(printNote("Added in Print view, so it isn't in the email."));
  }

  function renderPrintBlockPanel(el) {
    var type = el.dataset.elementType;
    var mob = elMobile(el, "print");
    var only = printOnlyEl(el);
    var names = { header: "Heading", text: "Text", image: "Picture", cta: "Button", divider: "Divider", social: "Social Icons", spacer: "Spacer" };
    function set(key, v) { setElMobile(el, key, v); renderPrintPanel(); }

    inspectorBody.appendChild(panelHeader((names[type] || "Block") + (only ? " (print only)" : ""), {
      onDuplicate: function () {
        var data = elementToData(el);
        data.print = Object.assign({}, data.print, { only: true });
        var copy = createElementNode(data.type);
        if (!copy) return;
        applyElementData(copy, data);
        el.parentNode.insertBefore(copy, el.nextSibling);
        selectElement(copy);
      },
      onDelete: function () {
        var col = el.closest(".eb-column");
        if (only) { el.remove(); refreshColumnEmptyHint(col); }
        else setElMobile(el, "hide", true);
        clearSelection();
        renderHiddenTray();
      },
      onClose: function () { if (el.closest(".eb-row")) selectRow(el.closest(".eb-row")); else clearSelection(); }
    }));

    if (type === "header" || type === "text") {
      var editable = el.querySelector(".eb-editable");
      var wrapper = getStyleWrapper(editable, false);
      var ws = wrapper ? wrapper.style : {};
      var s = csection(inspectorBody, "Text");
      s.appendChild(printNote("Type straight on the page to change the words. To style only some words, highlight them."));
      s.appendChild(labeledField("Font", fontSelectControl(mob.fontFamily ? primaryFamily(mob.fontFamily) : (ws.fontFamily ? primaryFamily(ws.fontFamily) : ""), "Same as the email", function (v) {
        set("fontFamily", v ? fontStackFor(v) : null);
        ensureFontsLoaded();
      })));
      s.appendChild(fieldRow("Size (px)", stepperControl(mob.fontSize != null ? mob.fontSize : (ws.fontSize ? parseInt(ws.fontSize, 10) : (type === "header" ? 24 : 15)), 8, 120, 1, function (v) { set("fontSize", v); })));
      s.appendChild(colorField("Color", mob.color || (ws.color ? toHex(ws.color) : ""), function (v) { set("color", isTransparent(v) ? null : v); }));
      s.appendChild(fieldRow("Align", segmentedControl(ALIGN_OPTIONS, mob.textAlign || ws.textAlign || (type === "header" ? "center" : "left"), function (v) { set("textAlign", v); })));
      var bold = mob.bold != null ? mob.bold : (ws.fontWeight ? (ws.fontWeight === "bold" || parseInt(ws.fontWeight, 10) >= 600) : type === "header");
      s.appendChild(fieldRow("Bold", toggleControl(bold, "ON", "OFF", function (v) { set("bold", v); })));
    } else if (type === "image") {
      var si = csection(inspectorBody, "Picture");
      si.appendChild(fieldRow("Width", segmentedControl(
        [{ label: "As is", value: "same" }, { label: "Fill", value: "full" }, { label: "Custom", value: "custom" }],
        mob.width == null ? "same" : mob.width === 0 ? "full" : "custom",
        function (v) { set("width", v === "same" ? null : v === "full" ? 0 : (parseInt(el.dataset.width, 10) || Math.round(el.querySelector(".eb-editable-img").offsetWidth) || 280)); }
      )));
      if (mob.width > 0) si.appendChild(fieldRow("Width (px)", stepperControl(mob.width, 10, 1200, 10, function (v) { set("width", v); })));
      si.appendChild(fieldRow("Align", segmentedControl(ALIGN_OPTIONS, mob.align || el.dataset.align || "center", function (v) { set("align", v); })));
    } else if (type === "spacer") {
      var sp = csection(inspectorBody, "Spacer");
      sp.appendChild(fieldRow("Height (px)", stepperControl(mob.height != null ? mob.height : parseInt(el.dataset.height || "20", 10), 1, 300, 1, function (v) { set("height", v); })));
    }

    var po = csection(inspectorBody, "On the page");
    po.appendChild(fieldRow("Leave out when printed", toggleControl(!!mob.hide, "ON", "OFF", function (v) { set("hide", v || null); renderHiddenTray(); })));
    if (Object.keys(mob).filter(function (k) { return k !== "only"; }).length) {
      var reset = document.createElement("button");
      reset.type = "button";
      reset.className = "eb-add-new-link";
      reset.textContent = "Reset to match the email";
      reset.addEventListener("click", function () {
        el.dataset.print = mob.only ? JSON.stringify({ only: true }) : "";
        applyMobilePreview(el);
        renderPrintPanel();
      });
      po.appendChild(reset);
    }
  }

  function renderInspector() {
    if (ovrLayer === "print") { renderPrintPanel(); refreshPrintHandles(); return; }
    if (activeTab === "content") renderContentPanel();
    else if (activeTab === "rows") renderRowsPanel();
    else if (activeTab === "saved") renderSavedPanel();
    else renderSettingsPanel();
    refreshPrintHandles();
  }

  // -----------------------------------------------------------------------
  // Print view: corner handles on the selected row. Drag a corner to scale
  // the whole row (everything inside grows or shrinks together); hold Shift
  // to change just its width or height instead, letting the content reflow.
  // -----------------------------------------------------------------------
  // The tools sit on their own layer above every box (not inside the box),
  // so a box that's behind others can still be moved, resized and brought forward.
  function canvasBox(node) {
    var c = canvas.getBoundingClientRect(), r = node.getBoundingClientRect();
    var z = window.ebZoom ? window.ebZoom() : 1;
    return { x: (r.left - c.left) / z, y: (r.top - c.top) / z, w: r.width / z, h: r.height / z };
  }
  function toolLayer(node, extraClass) {
    var b = canvasBox(node);
    var o = document.createElement("div");
    o.className = "eb-p-overlay" + (extraClass ? " " + extraClass : "");
    o.style.left = b.x + "px"; o.style.top = b.y + "px";
    o.style.width = b.w + "px"; o.style.height = b.h + "px";
    o._ebNode = node;
    canvas.appendChild(o);
    return o;
  }

  // Put the tool layers back over their boxes after a move or resize,
  // without rebuilding them — cheap enough for every frame of a drag.
  function syncPrintHandles() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-p-overlay"), function (o) {
      var b = o._ebNode ? (o._ebNode.isConnected ? canvasBox(o._ebNode) : null) : o._ebRows ? unionBox(o._ebRows.map(absBox)) : null;
      if (!b) return;
      o.style.left = b.x + "px"; o.style.top = b.y + "px";
      o.style.width = b.w + "px"; o.style.height = b.h + "px";
    });
  }

  // Pointer moves arrive faster than the screen refreshes (120 Hz on newer
  // trackpads), so a drag handles only the latest one, once per frame.
  function perFrame(fn) {
    var last = null, queued = false;
    function run() { queued = false; if (last) { var e = last; last = null; fn(e); } }
    var h = function (e) { last = e; if (!queued) { queued = true; requestAnimationFrame(run); } };
    h.flush = run;
    return h;
  }

  function refreshPrintHandles() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-p-overlay"), function (o) { o.remove(); });
    if (ovrLayer !== "print" || !selection.row || !selection.row.isConnected) { multiSel = []; return; }
    var set = activeSet();
    if (set) { renderSetTools(set); return; }
    var content = selection.row.querySelector(".eb-row-content");
    if (!content) return;
    var s = (getRowConfig(selection.row).print || {}).scale || 1;
    var layer = toolLayer(content);
    if (isLocked(selection.row)) {
      layer.classList.add("eb-p-locked");
      var lk = document.createElement("button");
      lk.type = "button";
      lk.className = "eb-p-handle eb-p-eye eb-p-lock";
      lk.textContent = "🔒 Locked";
      lk.title = "This box can't be moved or resized — click to unlock (⌘L)";
      lk.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
      lk.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); setLocked([selection.row], false); });
      layer.appendChild(lk);
      return;
    }
    ["nw", "ne", "sw", "se", "n", "e", "s", "w"].forEach(function (corner) {
      var h = document.createElement("div");
      h.className = "eb-p-handle eb-p-handle-" + corner + (corner.length === 1 ? " eb-p-edge" : "");
      h.title = corner.length === 1
        ? (corner === "n" || corner === "s" ? "Drag to change this box's height" : "Drag to change this box's width")
        : "Drag to scale this box for print · hold Shift to change only its width or height";
      h.addEventListener("pointerdown", function (e) { startPrintResize(e, selection.row, corner); });
      layer.appendChild(h);
    });
    var hiddenNow = !!(getRowConfig(selection.row).print || {}).hide;
    var eye = document.createElement("button");
    eye.type = "button";
    eye.className = "eb-p-handle eb-p-eye" + (hiddenNow ? " off" : "");
    eye.textContent = hiddenNow ? "Hidden in print" : "Hide in print";
    eye.title = hiddenNow ? "This box is left out of the Print PDF — click to print it again" : "Leave this box out of the Print PDF (the email keeps it)";
    eye.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    eye.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      var row = selection.row, cfg = getRowConfig(row);
      var pm = Object.assign({}, cfg.print);
      if (pm.hide) delete pm.hide; else pm.hide = true;
      cfg.print = pm; setRowConfig(row, cfg);
      if (pm.hide) clearSelection(); else renderInspector();
      updatePageMarkers();
      renderHiddenTray();
    });
    layer.appendChild(eye);
    if (printFree()) {
      var grip = document.createElement("div");
      grip.className = "eb-p-handle eb-p-move";
      grip.textContent = "✥";
      grip.title = "Drag to move this box anywhere on the page (hold ⌘ to turn snapping off)";
      grip.addEventListener("pointerdown", function (e) {
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // so the arrow keys move the box afterwards
        startFreeMove(e, selection.row);
      });
      layer.appendChild(grip);

      var bar = document.createElement("div");
      bar.className = "eb-p-handle eb-p-arrange";
      bar.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
      var stack = freeStack(((getRowConfig(selection.row).print || {}).free || {}).page || 0);
      var pos = stack.indexOf(selection.row);
      [
        ["⇤", "Align to the left edge of the page", function (r) { alignFree(r, "left"); }],
        ["↔", "Centre across the page", function (r) { alignFree(r, "center"); }],
        ["⇥", "Align to the right edge of the page", function (r) { alignFree(r, "right"); }],
        ["|"],
        ["⤒", "Align to the top of the page", function (r) { alignFree(r, "top"); }],
        ["↕", "Centre up and down on the page", function (r) { alignFree(r, "middle"); }],
        ["⤓", "Align to the bottom of the page", function (r) { alignFree(r, "bottom"); }],
        ["|"],
        ["Bring forward", "Bring forward one layer (⌘])", function (r) { reorderFree(r, "forward"); }, pos >= stack.length - 1],
        ["Send back", "Send back one layer (⌘[) — ⇧⌘[ sends it all the way back", function (r) { reorderFree(r, "backward"); }, pos <= 0],
        ["|"],
        ["🔒", "Lock this box so it can't be moved or resized by accident (⌘L)", function (r) { setLocked([r], true); }]
      ].forEach(function (b) {
        if (b[0] === "|") { var sep = document.createElement("span"); sep.className = "eb-p-arrange-sep"; bar.appendChild(sep); return; }
        var bt = document.createElement("button");
        bt.type = "button";
        bt.textContent = b[0];
        bt.title = b[1];
        if (b[3]) bt.disabled = true;
        bt.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); b[2](selection.row); });
        bar.appendChild(bt);
      });
      layer.appendChild(bar);
    }
    // Each column is its own container, with its own (teal) corners.
    rowColumns(selection.row).forEach(function (col) {
      var colLayer = toolLayer(col, "eb-p-col-overlay");
      ["nw", "ne", "sw", "se", "n", "e", "s", "w"].forEach(function (corner) {
        var h = document.createElement("div");
        h.className = "eb-p-handle eb-p-col-handle eb-p-handle-" + corner + (corner.length === 1 ? " eb-p-edge" : "");
        h.title = "Drag to scale this column for print · hold Shift to change only its width or height";
        h.addEventListener("pointerdown", function (e) { startPrintResizeColumn(e, selection.row, col, corner); });
        colLayer.appendChild(h);
      });
    });
  }

  function startPrintResizeColumn(e, row, col, corner) {
    e.preventDefault();
    e.stopPropagation();
    printDragActive = true;
    var start = Object.assign({}, getColConfig(col).print);
    var s0 = start.scale || 1;
    var rs = (getRowConfig(row).print || {}).scale || 1;
    var z = (window.ebZoom ? window.ebZoom() : 1) * rs;
    var rect = col.getBoundingClientRect();
    var w0 = start.width || rect.width / (z * s0);
    var h0 = start.height && start.fit ? start.height : rect.height / (z * s0);
    var sx = corner.indexOf("e") >= 0 ? 1 : corner.indexOf("w") >= 0 ? -1 : 0;
    var sy = corner.indexOf("s") >= 0 ? 1 : corner.indexOf("n") >= 0 ? -1 : 0;
    var edge = corner.length === 1;
    var x0 = e.clientX, y0 = e.clientY;
    var tip = document.createElement("div");
    tip.className = "eb-p-size-tip";
    document.body.appendChild(tip);
    function move(ev) {
      var dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
      var cfg = getColConfig(col);
      var p = Object.assign({}, start);
      if (!(edge || ev.shiftKey)) {
        p.scale = Math.round(clamp((w0 * s0 + dx * sx) / w0, 0.3, 3) * 100) / 100;
        p.width = Math.round(w0);   // keep its layout width fixed while it scales
        tip.textContent = Math.round(p.scale * 100) + "%";
      } else {
        if (sx) p.width = Math.round(clamp(w0 + dx * sx / s0, 40, 2000));
        else if (!p.width) p.width = Math.round(w0);
        if (sy) { p.height = Math.round(Math.max(8, h0 + dy * sy / s0)); p.fit = true; }
        tip.textContent = p.width + " × " + Math.round(p.height || h0) + " px";
      }
      if (p.scale === 1) delete p.scale;
      cfg.print = p;
      setColConfig(col, cfg);
      rowColumns(row).forEach(applyColumnStyles);
      tip.style.left = (ev.clientX + 14) + "px";
      tip.style.top = (ev.clientY + 14) + "px";
      syncPrintHandles();
    }
    function up() {
      onMove.flush();
      freeTargetCache = null;
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      printDragActive = false;
      schedulePrintFit(row);
      tip.remove();
      renderInspector();
      updatePageMarkers();
    }
    var onMove = perFrame(move);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }

  function startPrintResize(e, row, corner) {
    e.preventDefault();
    e.stopPropagation();
    printDragActive = true;
    freeTargetCache = {};
    var content = row.querySelector(".eb-row-content");
    var start = Object.assign({}, getRowConfig(row).print);
    var s0 = start.scale || 1;
    var z = window.ebZoom ? window.ebZoom() : 1;
    var w0 = start.width || (start.fullWidth ? printWidth() / s0 : getDocConfig().contentWidth);
    var h0 = start.height && start.fit ? start.height : content.getBoundingClientRect().height / (z * s0);
    var sx = corner.indexOf("e") >= 0 ? 1 : corner.indexOf("w") >= 0 ? -1 : 0;
    var sy = corner.indexOf("s") >= 0 ? 1 : corner.indexOf("n") >= 0 ? -1 : 0;
    var edge = corner.length === 1;   // side handles stretch one way only
    var x0 = e.clientX, y0 = e.clientY;
    var free = printFree();
    var k = free ? 1 : 2;   // stacked rows are centred: one edge moving by dx widens it by 2·dx
    var visH0 = content.getBoundingClientRect().height / z;
    var tip = document.createElement("div");
    tip.className = "eb-p-size-tip";
    document.body.appendChild(tip);
    function move(ev) {
      var dx = (ev.clientX - x0) / z, dy = (ev.clientY - y0) / z;
      var cfg = getRowConfig(row);
      var p = Object.assign({}, start);
      var stretch = edge || ev.shiftKey;
      if (!stretch) {
        var vis = w0 * s0 + k * dx * sx;
        p.scale = Math.round(clamp(vis / w0, 0.3, 3) * 100) / 100;
        tip.textContent = Math.round(p.scale * 100) + "%";
      } else {
        if (sx) { p.width = Math.round(clamp(w0 + k * dx * sx / s0, 150, printWidth() / s0)); delete p.fullWidth; }
        if (sy) { p.height = Math.round(Math.max(8, h0 + dy * sy / s0)); p.fit = true; }
        tip.textContent = Math.round(p.width || w0) + " × " + Math.round(p.height || h0) + " px";
      }
      if (free && start.free) {
        // keep the opposite side where it was
        var s1 = p.scale || 1, w1 = p.width || w0;
        var visW0 = w0 * s0, visW1 = w1 * s1;
        var visH1 = stretch ? visH0 + ((p.height || h0) - h0) * s0 : visH0 * s1 / s0;
        p.free = Object.assign({}, start.free);
        if (sx < 0) p.free.x = Math.round(start.free.x + (visW0 - visW1));
        if (sy < 0) p.free.y = Math.round(start.free.y + (visH0 - visH1));
      }
      // Snap the edge being dragged to the page edges / centre, other boxes and the grid.
      if (free && start.free && freePref("snap", true) && !ev.metaKey) {
        var thrS = 8 / z, pg = start.free.page || 0;
        var s2 = p.scale || 1, vw = (p.width || w0) * s2;
        var vh = stretch ? visH0 + ((p.height || h0) - h0) * s0 : visH0 * s2 / s0;
        var xs = freeTargets(row, pg, 0, "x"), ys = freeTargets(row, pg, 0, "y");
        var snap1 = function (v, list) {
          var best = null;
          list.concat(freePref("grid", true) ? [Math.round(v / GRID) * GRID] : []).forEach(function (t) {
            var d = t - v;
            if (Math.abs(d) <= thrS && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, at: t };
          });
          return best;
        };
        clearGuides();
        if (sx > 0) { var sR = snap1(p.free.x + vw, xs); if (sR) { vw += sR.d; drawGuide(true, sR.at, pg); } }
        if (sx < 0) { var sL = snap1(p.free.x, xs); if (sL) { vw -= sL.d; p.free.x = Math.round(p.free.x + sL.d); drawGuide(true, sL.at, pg); } }
        if (sx) {
          if (stretch) p.width = Math.round(vw / s2);
          else p.scale = Math.round(clamp(vw / w0, 0.3, 3) * 100) / 100;
        }
        if (!stretch && sy < 0) p.free.y = Math.round(start.free.y + visH0 - visH0 * (p.scale || 1) / s0);
        if (stretch && sy > 0) { var sB = snap1(p.free.y + vh, ys); if (sB) { p.height = Math.round((p.height || h0) + sB.d / s0); p.fit = true; drawGuide(false, sB.at, pg); } }
        if (stretch && sy < 0) { var sT = snap1(p.free.y, ys); if (sT) { p.height = Math.round((p.height || h0) - sT.d / s0); p.fit = true; p.free.y = Math.round(p.free.y + sT.d); drawGuide(false, sT.at, pg); } }
        tip.textContent = stretch ? Math.round(p.width || w0) + " × " + Math.round(p.height || h0) + " px" : Math.round((p.scale || 1) * 100) + "%";
      }
      if (p.scale === 1) delete p.scale;
      cfg.print = p;
      setRowConfig(row, cfg);
      tip.style.left = (ev.clientX + 14) + "px";
      tip.style.top = (ev.clientY + 14) + "px";
      syncPrintHandles();
    }
    function up() {
      onMove.flush();
      freeTargetCache = null;
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      printDragActive = false;
      schedulePrintFit(row);
      tip.remove();
      clearGuides();
      renderInspector();
      updatePageMarkers();
    }
    var onMove = perFrame(move);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }

  var contentRichBox = null;
  var contentSelectionListener = null;

  // Keep the Content tab's rich box mirroring the canvas element while the
  // user types on the canvas (not the other way round while the box has
  // focus — that's handled by the box's own input listener).
  function syncContentTextarea(el) {
    if (!contentRichBox || !document.body.contains(contentRichBox)) return;
    var editable = el.querySelector(".eb-editable");
    if (!editable) return;
    var target = getStyleWrapper(editable, false) || editable;
    if (document.activeElement !== contentRichBox && contentRichBox.innerHTML !== target.innerHTML) {
      contentRichBox.innerHTML = target.innerHTML;
    }
  }

  // Bold / Italic / Link / Clear buttons. They act on whatever text is
  // currently selected — in the Content tab's box or directly on the
  // canvas — so mousedown is prevented to keep that selection alive.
  function formatBar(getSavedRange) {
    var bar = document.createElement("div");
    bar.className = "eb-format-bar";
    function btn(label, title, onClick) {
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = label;
      b.title = title;
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });
      b.addEventListener("click", function (e) { e.preventDefault(); onClick(b); });
      bar.appendChild(b);
      return b;
    }
    btn("<b>B</b>", "Bold", function () { document.execCommand("bold"); });
    btn("<i>I</i>", "Italic", function () { document.execCommand("italic"); });
    btn("<u>U</u>", "Underline", function () { document.execCommand("underline"); });
    btn("&#128279;", "Link selected text", function (b) {
      var range = getSavedRange();
      var existing = "";
      if (range) {
        var node = range.commonAncestorContainer;
        var a = node.nodeType === 1 ? node.closest("a") : node.parentElement && node.parentElement.closest("a");
        if (a) existing = a.getAttribute("href") || "";
      }
      openPopover(b, "Link URL (leave blank to remove)", existing, function (value) {
        if (!range) return;
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        if (value) document.execCommand("createLink", false, value);
        else document.execCommand("unlink");
      });
    });
    btn("&#10005;", "Clear formatting on selection", function () { document.execCommand("removeFormat"); document.execCommand("unlink"); });
    return bar;
  }

  function renderContentPanel() {
    if (ovrLayer === "print") { renderPrintPanel(); return; }
    inspectorBody.innerHTML = "";
    contentRichBox = null;
    if (multiActive()) { renderMultiPanel(); return; }
    if (selection.type !== "element") {
      inspectorBody.appendChild(emptyState("Select an element on the canvas to edit its content."));
      return;
    }
    var el = selection.element;
    var type = el.dataset.elementType;

    var typeNames = { header: "Heading", text: "Text", image: "Image", cta: "Button", divider: "Divider", social: "Social Icons", spacer: "Spacer" };
    inspectorBody.appendChild(panelHeader((typeNames[type] || "Element") + " Properties", {
      onMoveUp: function () { moveNode(el, -1); selectElement(el); },
      onMoveDown: function () { moveNode(el, 1); selectElement(el); },
      onDuplicate: function () {
        var data = elementToData(el);
        var copy = createElementNode(data.type);
        if (!copy) return;
        applyElementData(copy, data);
        el.parentNode.insertBefore(copy, el.nextSibling);
        selectElement(copy);
      },
      onDelete: function () {
        var col = el.closest(".eb-column");
        el.remove();
        refreshColumnEmptyHint(col);
        clearSelection();
      },
      onClose: clearSelection
    }));

    if (inMobile()) {
      inspectorBody.appendChild(mobileNote(Object.keys(elMobile(el)).length > 0, function () {
        el.dataset[layerKey()] = ""; applyMobilePreview(el); renderContentPanel();
      }));
    }
    var mob = inMobile() ? elMobile(el) : null;

    if (type === "header" || type === "text") {
      var editable = el.querySelector(".eb-editable");
      var target = getStyleWrapper(editable, false) || editable;

      var s1 = section();
      s1.appendChild(sectionTitle(type === "header" ? "Headline" : "Text"));

      // Remember the last text selection made inside the box or on the
      // canvas element, so the Link button can act on it after the URL
      // popover has taken focus away.
      var savedRange = null;
      function rememberSelection() {
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        var r = sel.getRangeAt(0);
        var container = r.commonAncestorContainer;
        var host = container.nodeType === 1 ? container : container.parentElement;
        if (host && (host.closest(".eb-rich-input") || host.closest(".eb-editable"))) savedRange = r.cloneRange();
      }
      if (contentSelectionListener) document.removeEventListener("selectionchange", contentSelectionListener);
      contentSelectionListener = rememberSelection;
      document.addEventListener("selectionchange", rememberSelection);

      // B / I / link here change the shared text; in Mobile / Print view the
      // Selected text panel formats highlighted words for that view instead.
      if (!mob) s1.appendChild(formatBar(function () { return savedRange; }));

      var field = document.createElement("div");
      field.className = "eb-field";
      var box = document.createElement("div");
      box.className = "eb-rich-input";
      box.contentEditable = "true";
      box.innerHTML = target.innerHTML;
      box.addEventListener("input", function () {
        var t = getStyleWrapper(editable, false) || editable;
        t.innerHTML = box.innerHTML;
        applyParagraphGap(t);   // new paragraphs get the gap this block uses
      });
      box.addEventListener("keydown", function (e) {
        // Plain Enter inside a single-line headline/button would insert a
        // <div>; keep paragraphs consistent with the canvas by using <br>.
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); document.execCommand("insertLineBreak"); }
      });
      contentRichBox = box;
      field.appendChild(box);
      s1.appendChild(field);
      inspectorBody.appendChild(s1);

      var s2 = section();
      s2.appendChild(sectionTitle("Style"));
      var wrapper = getStyleWrapper(editable, false);
      var currentFont = wrapper && wrapper.style.fontFamily ? primaryFamily(wrapper.style.fontFamily) : "";
      if (mob) {
        s2.appendChild(labeledField("Font" + ovrLabel(), fontSelectControl(mob.fontFamily ? primaryFamily(mob.fontFamily) : currentFont, "Same as desktop", function (v) {
          setElMobile(el, "fontFamily", v ? fontStackFor(v) : null);
          ensureFontsLoaded();
        })));
      } else {
        s2.appendChild(labeledField("Font", fontSelectControl(currentFont, "Email default font", function (v) {
          setBlockStyle(editable, "fontFamily", v ? fontStackFor(v) : "");
          ensureFontsLoaded();
        })));
      }

      var currentColor = wrapper && wrapper.style.color ? toHex(wrapper.style.color) : "";
      var currentSize = wrapper && wrapper.style.fontSize ? parseInt(wrapper.style.fontSize, 10) : (type === "header" ? 24 : 15);
      var currentAlign = wrapper && wrapper.style.textAlign ? wrapper.style.textAlign : (type === "header" ? "center" : "left");
      var currentWeight = wrapper && wrapper.style.fontWeight ? (wrapper.style.fontWeight === "bold" || parseInt(wrapper.style.fontWeight, 10) >= 600) : (type === "header");

      if (mob) {
        s2.appendChild(colorField("Text color" + ovrLabel(), mob.color || currentColor, function (v) {
          setElMobile(el, "color", isTransparent(v) ? null : v);
        }));
      } else {
        s2.appendChild(colorField("Text color", currentColor, function (v) {
          setBlockStyle(editable, "color", isTransparent(v) ? "" : v);
        }));
      }
      if (mob) {
        s2.appendChild(fieldRow("Font size" + ovrLabel(), stepperControl(mob.fontSize != null ? mob.fontSize : currentSize, 8, 72, 1, function (v) {
          setElMobile(el, "fontSize", v); renderContentPanel();
        })));
        s2.appendChild(fieldRow("Align" + ovrLabel(), segmentedControl(ALIGN_OPTIONS, mob.textAlign || currentAlign, function (v) {
          setElMobile(el, "textAlign", v); renderContentPanel();
        })));
      } else {
        s2.appendChild(fieldRow("Font size", stepperControl(currentSize, 8, 72, 1, function (v) {
          setBlockStyle(editable, "fontSize", v + "px");
          renderContentPanel();
        })));
        s2.appendChild(fieldRow("Align", segmentedControl(ALIGN_OPTIONS, currentAlign, function (v) {
          setBlockStyle(editable, "textAlign", v);
          renderContentPanel();
        })));
      }
      if (mob) {
        s2.appendChild(fieldRow("Bold" + ovrLabel(), toggleControl(mob.bold != null ? mob.bold : currentWeight, "ON", "OFF", function (v) {
          setElMobile(el, "bold", v);
          renderContentPanel();
        })));
      } else {
        s2.appendChild(fieldRow("Bold", toggleControl(currentWeight, "ON", "OFF", function (v) {
          setBlockStyle(editable, "fontWeight", v ? "700" : "400");
          renderContentPanel();
        })));
      }

      // Spacing: between the lines of a paragraph, and between paragraphs.
      // The paragraph gap only appears when there is more than one
      // paragraph to put a gap between.
      var styleRoot = wrapper || editable;
      if (mob) {
        s2.appendChild(fieldRow("Line spacing (%)" + ovrLabel(), stepperControl(
          mob.lineHeight != null ? mob.lineHeight : currentLinePercent(editable), 80, 300, 5, function (v) {
            setElMobile(el, "lineHeight", v);
            renderContentPanel();
          })));
      } else {
        s2.appendChild(fieldRow("Line spacing (%)", stepperControl(currentLinePercent(editable), 80, 300, 5, function (v) {
          setBlockStyle(editable, "lineHeight", v + "%");
          renderContentPanel();
        })));
        if (paragraphBlocks(styleRoot).length > 1) {
          s2.appendChild(fieldRow("Paragraph gap (px)", stepperControl(currentParagraphGap(wrapper), 0, 80, 2, function (v) {
            setParagraphGap(editable, v);
            renderContentPanel();
          })));
        } else if (/<br/i.test(styleRoot.innerHTML)) {
          // No paragraphs to put a gap between: the lines are line breaks,
          // so line spacing is the only thing that moves them apart.
          var brHint = document.createElement("div");
          brHint.className = "eb-hint";
          brHint.textContent = "The lines in this block are line breaks rather than separate paragraphs, so Line spacing is what moves them apart. Space between blocks is set under Padding below.";
          s2.appendChild(brHint);
        }
      }
      inspectorBody.appendChild(s2);

      var sImg = section();
      sImg.appendChild(sectionTitle("Show as a picture (beta)"));
      var imgHint = document.createElement("div");
      imgHint.className = "eb-hint";
      imgHint.textContent = "Turns this text into an image so its font looks the same in every email app (some mail tools strip web fonts). It's no longer editable as text until you switch it back from the image's settings.";
      sImg.appendChild(imgHint);
      var imgStatus = document.createElement("div");
      imgStatus.className = "eb-hosting-status";
      imgStatus.hidden = true;
      var imgRow = document.createElement("div");
      imgRow.className = "eb-btn-row";
      var imgBtn = document.createElement("button");
      imgBtn.type = "button";
      imgBtn.className = "eb-btn eb-btn-primary";
      imgBtn.textContent = "Turn into image";
      imgBtn.addEventListener("click", function () { headingAsImage(el, imgStatus); });
      imgRow.appendChild(imgBtn);
      sImg.appendChild(imgRow);
      sImg.appendChild(imgStatus);
      inspectorBody.appendChild(sImg);

    } else if (type === "image") {
      var img = el.querySelector(".eb-editable-img");
      var autoWidth = !(parseInt(el.dataset.width || "0", 10) > 0);

      var s = section();
      s.appendChild(sectionTitle("Image"));

      // Upload / library (Cloudinary)
      var hostRow = document.createElement("div");
      hostRow.className = "eb-btn-row";
      var upBtn = document.createElement("button");
      upBtn.type = "button";
      upBtn.className = "eb-btn eb-btn-primary";
      upBtn.textContent = "Upload image…";
      upBtn.addEventListener("click", function () {
        if (!hostingReady()) { setHostingStatus("Set up image hosting in the Settings tab first.", true); return; }
        pickImageFile(function (file) { uploadIntoElement(el, file); });
      });
      var libBtn = document.createElement("button");
      libBtn.type = "button";
      libBtn.className = "eb-btn";
      libBtn.textContent = "Choose from library…";
      libBtn.addEventListener("click", function () {
        if (!hostingReady()) { setHostingStatus("Set up image hosting in the Settings tab first.", true); return; }
        openLibrary(el);
      });
      hostRow.appendChild(upBtn);
      hostRow.appendChild(libBtn);
      s.appendChild(hostRow);
      var editRow = document.createElement("div");
      editRow.className = "eb-btn-row";
      var editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "eb-btn";
      editBtn.textContent = "Crop / resize image…";
      editBtn.addEventListener("click", function () {
        if (!hostingReady()) { setHostingStatus("Set up image hosting in the Settings tab first.", true); return; }
        var cur = img.getAttribute("src") || "";
        openImageEditor({
          url: cur,
          name: decodeURIComponent((cur.split("?")[0].split("/").pop() || "image")),
          onSave: function (url) { applyHostedImage(el, url); }
        });
      });
      editRow.appendChild(editBtn);
      s.appendChild(editRow);
      var hostStatus = document.createElement("div");
      hostStatus.id = "eb-hosting-status";
      hostStatus.className = "eb-hosting-status";
      hostStatus.hidden = true;
      s.appendChild(hostStatus);
      if (!hostingReady()) {
        var hint = document.createElement("div");
        hint.className = "eb-hint";
        hint.textContent = "Add your Cloudinary cloud name and upload preset under Settings → Image Hosting to enable uploads. You can also drop image files from the Finder onto the canvas.";
        s.appendChild(hint);
      }

      if (mob) {
        s.appendChild(fieldRow("Width" + ovrLabel(), segmentedControl(
          [{ label: "Same", value: "same" }, { label: "Full width", value: "full" }, { label: "Custom", value: "custom" }],
          mob.width == null ? "same" : mob.width === 0 ? "full" : "custom",
          function (v) {
            if (v === "same") setElMobile(el, "width", null);
            else if (v === "full") setElMobile(el, "width", 0);
            else setElMobile(el, "width", parseInt(el.dataset.width, 10) || 280);
            renderContentPanel();
          }
        )));
        if (mob.width > 0) {
          s.appendChild(fieldRow("Width (px)", stepperControl(mob.width, 10, 800, 10, function (v) {
            setElMobile(el, "width", v); renderContentPanel();
          })));
        }
        s.appendChild(fieldRow("Align" + ovrLabel(), segmentedControl(ALIGN_OPTIONS, mob.align || el.dataset.align || "center", function (v) {
          setElMobile(el, "align", v); renderContentPanel();
        })));
      } else {
      s.appendChild(fieldRow("Auto width", toggleControl(autoWidth, "ON", "OFF", function (v) {
        if (v) {
          el.dataset.width = "";
        } else {
          var natural = img.naturalWidth || 300;
          var colWidth = el.closest(".eb-column") ? el.closest(".eb-column").getBoundingClientRect().width : 300;
          el.dataset.width = String(Math.round(Math.min(natural, colWidth) || 300));
        }
        applyImageStyles(el);
        renderContentPanel();
      })));
      if (!autoWidth) {
        s.appendChild(fieldRow("Width (px)", stepperControl(parseInt(el.dataset.width, 10), 10, 1200, 10, function (v) {
          el.dataset.width = String(v);
          applyImageStyles(el);
          renderContentPanel();
        })));
        var wSlider = document.createElement("input");
        wSlider.type = "range";
        wSlider.className = "eb-slider";
        wSlider.min = 10;
        wSlider.max = 800;
        wSlider.step = 5;
        wSlider.value = parseInt(el.dataset.width, 10) || 300;
        // Live update without re-rendering the panel, so the drag isn't interrupted.
        wSlider.addEventListener("input", function () {
          el.dataset.width = wSlider.value;
          applyImageStyles(el);
          var numInput = s.querySelector(".eb-stepper-value");
          if (numInput) numInput.value = wSlider.value;
        });
        wSlider.addEventListener("change", function () { renderContentPanel(); });
        s.appendChild(wSlider);
      }
      s.appendChild(fieldRow("Full width on mobile", toggleControl(el.dataset.fullMobile === "true", "ON", "OFF", function (v) {
        el.dataset.fullMobile = v ? "true" : "false";
        applyImageStyles(el);
        renderContentPanel();
      })));
      s.appendChild(fieldRow("Align", segmentedControl(ALIGN_OPTIONS, el.dataset.align || "center", function (v) {
        el.dataset.align = v;
        applyImageStyles(el);
        renderContentPanel();
      })));
      }
      s.appendChild(textField("Image URL", img.getAttribute("src") || "", function (v) { img.setAttribute("src", v); }));
      s.appendChild(textField("Alt text", img.getAttribute("alt") || "", function (v) { img.setAttribute("alt", v); }));
      s.appendChild(textField("Image title", el.dataset.title || "", function (v) { el.dataset.title = v; applyImageStyles(el); }));
      s.appendChild(fieldRow("Rounded corners", stepperControl(parseInt(el.dataset.radius || "0", 10), 0, 100, 1, function (v) {
        el.dataset.radius = String(v);
        applyImageStyles(el);
        renderContentPanel();
      })));
      if (el.dataset.headingSource) {
        var backRow = document.createElement("div");
        backRow.className = "eb-btn-row";
        var backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "eb-btn";
        backBtn.textContent = "Back to editable text";
        backBtn.title = "This picture was made from text — turn it back into the original heading to edit it";
        backBtn.addEventListener("click", function () { imageBackToHeading(el); });
        backRow.appendChild(backBtn);
        s.insertBefore(backRow, s.children[1] || null);
      }
      inspectorBody.appendChild(s);

      var sa = section();
      sa.appendChild(sectionTitle("Action"));
      sa.appendChild(textField("Image link URL", el.dataset.href || "", function (v) { el.dataset.href = v; }));
      inspectorBody.appendChild(sa);

    } else if (type === "cta") {
      var anchor = el.querySelector(".eb-button");
      var sc = section();
      sc.appendChild(sectionTitle("Button"));
      sc.appendChild(textField("Button text", anchor.innerText, function (v) { anchor.innerText = v; }));
      var curHref = anchor.getAttribute("href") || "";
      var linkMode = /^mailto:/i.test(curHref) ? "email" : /^tel:/i.test(curHref) ? "phone" : (el.dataset.linkType || "web");
      sc.appendChild(fieldRow("Button opens", segmentedControl([
        { value: "web", label: "Web link" }, { value: "email", label: "Email" }, { value: "phone", label: "Phone" }
      ], linkMode, function (v) {
        if (v === linkMode) return;
        el.dataset.linkType = v;
        anchor.setAttribute("href", v === "email" ? "mailto:" : v === "phone" ? "tel:" : "");
        renderContentPanel();
      })));
      if (linkMode === "email") {
        var mm = curHref.replace(/^mailto:/i, "").split("?");
        var mParams = {};
        (mm[1] || "").split("&").forEach(function (pair) {
          if (!pair) return;
          var i = pair.indexOf("=");
          var k = (i < 0 ? pair : pair.slice(0, i)).toLowerCase();
          var val = i < 0 ? "" : pair.slice(i + 1);
          try { val = decodeURIComponent(val.replace(/\+/g, " ")); } catch (e) {}
          mParams[k] = val;
        });
        var mailTo = mm[0], mailSubject = mParams.subject || "", mailBody = mParams.body || "";
        var writeMail = function () {
          var q = [];
          if (mailSubject) q.push("subject=" + encodeURIComponent(mailSubject));
          if (mailBody) q.push("body=" + encodeURIComponent(mailBody));
          anchor.setAttribute("href", "mailto:" + mailTo.trim() + (q.length ? "?" + q.join("&") : ""));
        };
        sc.appendChild(textField("Email address", mailTo, function (v) { mailTo = v; writeMail(); }));
        sc.appendChild(textField("Subject (optional)", mailSubject, function (v) { mailSubject = v; writeMail(); }));
        sc.appendChild(textField("Message (optional)", mailBody, function (v) { mailBody = v; writeMail(); }));
      } else if (linkMode === "phone") {
        sc.appendChild(textField("Phone number", curHref.replace(/^tel:/i, ""), function (v) {
          anchor.setAttribute("href", "tel:" + v.replace(/[^\d+]/g, ""));
        }));
      } else {
        sc.appendChild(textField("Link URL", curHref, function (v) { anchor.setAttribute("href", v); }));
      }
      sc.appendChild(colorField("Button color", el.dataset.bgColor || "#7c3aed", function (v) { el.dataset.bgColor = v; applyCtaStyles(el); }));
      sc.appendChild(colorField("Text color", el.dataset.textColor || "#ffffff", function (v) { el.dataset.textColor = v; applyCtaStyles(el); }));
      sc.appendChild(mob
        ? fieldRow("Align" + ovrLabel(), segmentedControl(ALIGN_OPTIONS, mob.align || el.dataset.align || "center", function (v) {
            setElMobile(el, "align", v); renderContentPanel();
          }))
        : fieldRow("Align", segmentedControl(ALIGN_OPTIONS, el.dataset.align || "center", function (v) {
            el.dataset.align = v; applyCtaStyles(el); renderContentPanel();
          })));
      sc.appendChild(fieldRow("Corner radius", stepperControl(parseInt(el.dataset.radius || "6", 10), 0, 40, 1, function (v) {
        el.dataset.radius = String(v); applyCtaStyles(el); renderContentPanel();
      })));
      inspectorBody.appendChild(sc);

    } else if (type === "spacer") {
      var sp = section();
      sp.appendChild(sectionTitle("Spacer"));
      sp.appendChild(mob
        ? fieldRow("Height (px)" + ovrLabel(), stepperControl(mob.height != null ? mob.height : parseInt(el.dataset.height || "20", 10), 1, 300, 1, function (v) {
            setElMobile(el, "height", v); renderContentPanel();
          }))
        : fieldRow("Height (px)", stepperControl(parseInt(el.dataset.height || "20", 10), 1, 300, 1, function (v) {
            el.dataset.height = String(v);
            applySpacerStyles(el);
            renderContentPanel();
          })));
      inspectorBody.appendChild(sp);

    } else if (type === "divider") {
      var hr = el.querySelector(".eb-divider-rule");
      var sd = section();
      sd.appendChild(sectionTitle("Divider"));
      sd.appendChild(colorField("Line color", el.dataset.color || "#d1d5db", function (v) {
        el.dataset.color = v;
        hr.style.borderTopColor = v;
      }));
      inspectorBody.appendChild(sd);

    } else if (type === "social") {
      var icons = getSocialIcons(el);
      var ss = section();
      ss.appendChild(sectionTitle("Social Icons"));
      ss.appendChild(fieldRow("Icon size", stepperControl(parseInt(el.dataset.size || "32", 10), 12, 96, 2, function (v) {
        el.dataset.size = String(v); renderSocialIcons(el); renderContentPanel();
      })));
      ss.appendChild(fieldRow("Spacing", stepperControl(parseInt(el.dataset.gap || "15", 10), 0, 60, 1, function (v) {
        el.dataset.gap = String(v); renderSocialIcons(el); renderContentPanel();
      })));
      ss.appendChild(fieldRow("Align", segmentedControl(ALIGN_OPTIONS, el.dataset.align || "center", function (v) {
        el.dataset.align = v; renderSocialIcons(el); renderContentPanel();
      })));
      inspectorBody.appendChild(ss);

      var si = section();
      si.appendChild(sectionTitle("Icons"));
      icons.forEach(function (icon, idx) {
        var card = document.createElement("div");
        card.className = "eb-column-card";
        var head = document.createElement("div");
        head.className = "eb-column-card-head";
        var title = document.createElement("span");
        title.className = "eb-column-card-title";
        title.textContent = "Icon " + (idx + 1);
        head.appendChild(title);
        var removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.className = "eb-column-card-remove";
        removeBtn.textContent = "Remove";
        removeBtn.addEventListener("click", function () {
          var list = getSocialIcons(el);
          list.splice(idx, 1);
          el.dataset.icons = JSON.stringify(list);
          renderSocialIcons(el);
          renderContentPanel();
        });
        head.appendChild(removeBtn);
        card.appendChild(head);
        card.appendChild(textField("Icon image URL", icon.src || "", function (v) {
          var list = getSocialIcons(el); list[idx].src = v; el.dataset.icons = JSON.stringify(list); renderSocialIcons(el);
        }));
        card.appendChild(textField("Link URL", icon.href || "", function (v) {
          var list = getSocialIcons(el); list[idx].href = v; el.dataset.icons = JSON.stringify(list); renderSocialIcons(el);
        }));
        card.appendChild(textField("Alt text", icon.alt || "", function (v) {
          var list = getSocialIcons(el); list[idx].alt = v; el.dataset.icons = JSON.stringify(list); renderSocialIcons(el);
        }));
        si.appendChild(card);
      });
      var addIcon = document.createElement("button");
      addIcon.type = "button";
      addIcon.className = "eb-add-column-btn";
      addIcon.textContent = "+ Add Icon";
      addIcon.addEventListener("click", function () {
        var list = getSocialIcons(el);
        list.push({ src: PLACEHOLDER_ICON, href: "https://example.com", alt: "" });
        el.dataset.icons = JSON.stringify(list);
        renderSocialIcons(el);
        renderContentPanel();
      });
      si.appendChild(addIcon);
      inspectorBody.appendChild(si);
    }

    // Block options — shared by every element type.
    var sb = section();
    sb.appendChild(sectionTitle("Block Options"));
    if (mob) {
      var mobPad = mob.padding != null ? mob.padding : (el.dataset.padding !== "" ? el.dataset.padding : effectivePadding(el)[0]);
      sb.appendChild(sidePaddingControl("Padding" + ovrLabel(), mobPad, 120, function (v) {
        setElMobile(el, "padding", v); renderContentPanel();
      }));
      if (ovrLayer === "print") {
        sb.appendChild(fieldRow("Leave out when printed", toggleControl(!!mob.hide, "ON", "OFF", function (v) {
          setElMobile(el, "hide", v ? true : null);
          if (v) clearSelection(); else renderContentPanel();
          if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
        })));
      }
    } else {
    var perSide = el.dataset.paddingMode === "sides";
    var eff = effectivePadding(el);

    var padHead = document.createElement("div");
    padHead.className = "eb-field-row";
    var padLab = document.createElement("span");
    padLab.className = "eb-field-label";
    padLab.textContent = "Padding";
    var moreWrap = document.createElement("div");
    moreWrap.className = "eb-more-options";
    var moreLab = document.createElement("span");
    moreLab.textContent = "More options";
    moreWrap.appendChild(moreLab);
    moreWrap.appendChild(toggleControl(perSide, "ON", "OFF", function (v) {
      el.dataset.paddingMode = v ? "sides" : "uniform";
      el.dataset.padding = v ? eff.join(" ") : String(eff[0]);
      applyBlockStyles(el);
      renderContentPanel();
    }));
    padHead.appendChild(padLab);
    padHead.appendChild(moreWrap);
    sb.appendChild(padHead);

    if (perSide) {
      var grid = document.createElement("div");
      grid.className = "eb-pad-grid";
      [["Top", 0], ["Right", 1], ["Bottom", 2], ["Left", 3]].forEach(function (side) {
        var cell = document.createElement("div");
        cell.className = "eb-pad-cell";
        var cl = document.createElement("span");
        cl.className = "eb-field-label";
        cl.textContent = side[0];
        cell.appendChild(cl);
        cell.appendChild(stepperControl(eff[side[1]], 0, 120, 1, function (v) {
          var vals = effectivePadding(el);
          vals[side[1]] = v;
          el.dataset.padding = vals.join(" ");
          applyBlockStyles(el);
          renderContentPanel();
        }));
        grid.appendChild(cell);
      });
      sb.appendChild(grid);
    } else {
      sb.appendChild(fieldRow("All sides (px)", stepperControl(eff[0], 0, 120, 1, function (v) {
        el.dataset.padding = String(v);
        applyBlockStyles(el);
        renderContentPanel();
      })));
    }
    if (el.dataset.padding !== "") {
      var reset = document.createElement("button");
      reset.type = "button";
      reset.className = "eb-add-new-link";
      reset.textContent = "Reset padding to default";
      reset.addEventListener("click", function () {
        el.dataset.padding = "";
        el.dataset.paddingMode = "uniform";
        applyBlockStyles(el);
        renderContentPanel();
      });
      sb.appendChild(reset);
    }
    }
    sb.appendChild(fieldRow("Hide on", segmentedControl(
      [{ label: "None", value: "none" }, { label: "Desktop", value: "desktop" }, { label: "Mobile", value: "mobile" }],
      el.dataset.hideOn || "none",
      function (v) { el.dataset.hideOn = v; applyBlockStyles(el); renderContentPanel(); }
    )));
    inspectorBody.appendChild(sb);
  }

  function addColumnToRow(row) {
    var columnsWrap = row.querySelector(".eb-row-columns");
    var columns = rowColumns(row);
    var widths = equalWidths(columns.length + 1);
    columns.forEach(function (col, i) {
      var cfg = Object.assign({}, COLUMN_DEFAULTS, getColConfig(col));
      cfg.width = widths[i];
      setColConfig(col, cfg);
    });
    columnsWrap.appendChild(createColumnNode(widths[widths.length - 1]));
  }

  // ---------------------------------------------------------------------
  // Panel chrome: a titled header with duplicate / delete / close, and
  // collapsible sections (open/closed state remembered per title).
  // ---------------------------------------------------------------------

  var collapsedSections = {};
  var selectedColumnIndex = 0;
  var colResize = null; // { row, leftCol, rightCol, startX, leftW, rightW, pxPerUnit, leftBox, rightBox }

  function panelHeader(title, actions) {
    var head = document.createElement("div");
    head.className = "eb-panel-header";
    var t = document.createElement("span");
    t.className = "eb-panel-header-title";
    t.textContent = title;
    head.appendChild(t);
    function btn(label, tip, fn) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "eb-panel-header-btn";
      b.innerHTML = label;
      b.title = tip;
      b.addEventListener("click", fn);
      head.appendChild(b);
    }
    if (actions.onMoveUp) btn("&#9650;", "Move up (⌥↑)", actions.onMoveUp);
    if (actions.onMoveDown) btn("&#9660;", "Move down (⌥↓)", actions.onMoveDown);
    if (actions.onDuplicate) btn("&#10697;", "Duplicate", actions.onDuplicate);
    if (actions.onDelete) btn("&#128465;", "Delete", actions.onDelete);
    btn("&times;", "Deselect", actions.onClose || clearSelection);
    return head;
  }

  function csection(container, title, opts) {
    var s = document.createElement("div");
    s.className = "eb-panel-section eb-collapsible";
    var head = document.createElement("button");
    head.type = "button";
    head.className = "eb-section-toggle";
    head.innerHTML = '<span>' + title + '</span><span class="eb-section-chevron">&#8963;</span>';
    var body = document.createElement("div");
    body.className = "eb-section-body";
    if (collapsedSections[title]) s.classList.add("eb-collapsed");
    head.addEventListener("click", function () {
      collapsedSections[title] = !collapsedSections[title];
      s.classList.toggle("eb-collapsed", collapsedSections[title]);
    });
    s.appendChild(head);
    if (opts && opts.headerExtra) {
      var extra = document.createElement("div");
      extra.className = "eb-section-extra";
      extra.appendChild(opts.headerExtra);
      body.appendChild(extra);
    }
    s.appendChild(body);
    container.appendChild(s);
    return body;
  }

  function labeledField(labelText, controlEl) {
    var field = document.createElement("div");
    field.className = "eb-field";
    var lab = document.createElement("label");
    lab.className = "eb-field-label";
    lab.textContent = labelText;
    field.appendChild(lab);
    field.appendChild(controlEl);
    return field;
  }

  // The visual column strip: one box per column sized by its width, with
  // draggable dividers between boxes to resize neighbours in 1/12 steps.
  function columnStrip(row, columns) {
    var strip = document.createElement("div");
    strip.className = "eb-col-strip";
    var boxes = [];
    columns.forEach(function (col, i) {
      var w = Math.max(1, getColConfig(col).width || 1);
      var box = document.createElement("div");
      box.className = "eb-col-box" + (i === selectedColumnIndex ? " active" : "");
      box.style.flexGrow = w;
      box.textContent = w;
      box.addEventListener("click", function () { selectedColumnIndex = i; renderRowsPanel(); });
      strip.appendChild(box);
      boxes.push(box);
      if (i < columns.length - 1) {
        var handle = document.createElement("div");
        handle.className = "eb-col-resize";
        handle.title = "Drag to resize";
        handle.innerHTML = "&#8942;";
        handle.addEventListener("mousedown", function (e) {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          var leftCol = columns[i], rightCol = columns[i + 1];
          colResize = {
            row: row, leftCol: leftCol, rightCol: rightCol, startX: e.clientX,
            leftW: getColConfig(leftCol).width || 1, rightW: getColConfig(rightCol).width || 1,
            pxPerUnit: strip.getBoundingClientRect().width / 12,
            leftBox: boxes[i], rightBox: null, rightIndex: i + 1
          };
          document.body.classList.add("eb-dragging-body");
        });
        strip.appendChild(handle);
      }
    });
    // late-bind right boxes now that all exist
    strip._boxes = boxes;
    return strip;
  }

  document.addEventListener("mousemove", function (e) {
    if (!colResize) return;
    var units = Math.round((e.clientX - colResize.startX) / colResize.pxPerUnit);
    var total = colResize.leftW + colResize.rightW;
    var newLeft = clamp(colResize.leftW + units, 1, total - 1);
    var lc = Object.assign({}, COLUMN_DEFAULTS, getColConfig(colResize.leftCol));
    if (lc.width === newLeft) return;
    var rc = Object.assign({}, COLUMN_DEFAULTS, getColConfig(colResize.rightCol));
    lc.width = newLeft;
    rc.width = total - newLeft;
    setColConfig(colResize.leftCol, lc);
    setColConfig(colResize.rightCol, rc);
    var strip = colResize.leftBox.parentElement;
    var boxes = strip._boxes || [];
    if (boxes[colResize.rightIndex - 1]) { boxes[colResize.rightIndex - 1].style.flexGrow = lc.width; boxes[colResize.rightIndex - 1].textContent = lc.width; }
    if (boxes[colResize.rightIndex]) { boxes[colResize.rightIndex].style.flexGrow = rc.width; boxes[colResize.rightIndex].textContent = rc.width; }
  });

  document.addEventListener("mouseup", function () {
    if (!colResize) return;
    colResize = null;
    document.body.classList.remove("eb-dragging-body");
    renderRowsPanel();
    scheduleCommit();
  });


  // -----------------------------------------------------------------------
  // The panel for several blocks at once.
  //
  // Only controls that mean the same thing for every block in the set are
  // offered. Text styling is applied through setBlockStyle, the same call
  // the single-block panel uses, so a set behaves exactly like editing each
  // block by hand — just in one go. Blocks with no text (an image, a
  // divider) are skipped by the text controls rather than being made to
  // take a value that means nothing to them.
  //
  // The controls start empty rather than showing the first block's value:
  // with a mixed set there is no honest number to show, and pre-filling one
  // would quietly flatten the others the moment the panel was touched.
  // -----------------------------------------------------------------------
  function renderMultiPanel() {
    var nodes = multiNodes();

    var typeNames = { header: "Heading", text: "Text", image: "Image", cta: "Button", divider: "Divider", social: "Social Icons", spacer: "Spacer" };
    var counts = {};
    nodes.forEach(function (n) {
      var t = n.dataset.elementType;
      counts[t] = (counts[t] || 0) + 1;
    });

    inspectorBody.appendChild(panelHeader(nodes.length + " blocks selected", {
      onMoveUp: function () { multiMove(-1); },
      onMoveDown: function () { multiMove(1); },
      onDuplicate: multiDuplicate,
      onDelete: multiDelete,
      onClose: clearSelection
    }));

    var kinds = document.createElement("div");
    kinds.className = "eb-multi-kinds";
    kinds.textContent = Object.keys(counts).map(function (t) {
      return counts[t] + " × " + (typeNames[t] || t);
    }).join(", ");
    inspectorBody.appendChild(kinds);

    var withText = nodes.filter(function (n) { return !!n.querySelector(".eb-editable"); });

    if (inMobile()) {
      var note = section();
      note.appendChild(sectionTitle("Style"));
      var m = document.createElement("div");
      m.className = "eb-multi-kinds";
      m.textContent = "Switch back to the computer view to style several blocks at once. Phone-only changes are made one block at a time, so that a value meant for one of them cannot be written across the rest by accident.";
      note.appendChild(m);
      inspectorBody.appendChild(note);
      return;
    }

    if (withText.length) {
      var s2 = section();
      s2.appendChild(sectionTitle("Text style — applies to all " + withText.length));

      s2.appendChild(labeledField("Font", fontSelectControl("", "Leave as they are", function (v) {
        eachText(function (ed) { setBlockStyle(ed, "fontFamily", v ? fontStackFor(v) : ""); });
        ensureFontsLoaded();
      })));

      s2.appendChild(colorField("Text color", "", function (v) {
        eachText(function (ed) { setBlockStyle(ed, "color", isTransparent(v) ? "" : v); });
      }));

      s2.appendChild(fieldRow("Font size", stepperControl(commonNumber(withText, function (n) {
        var w = getStyleWrapper(n.querySelector(".eb-editable"), false);
        return w && w.style.fontSize ? parseInt(w.style.fontSize, 10) : null;
      }) || 15, 8, 72, 1, function (v) {
        eachText(function (ed) { setBlockStyle(ed, "fontSize", v + "px"); });
        renderContentPanel();
      })));

      s2.appendChild(fieldRow("Align", segmentedControl(ALIGN_OPTIONS, commonText(withText, function (n) {
        var w = getStyleWrapper(n.querySelector(".eb-editable"), false);
        return w && w.style.textAlign ? w.style.textAlign : null;
      }) || "", function (v) {
        eachText(function (ed) { setBlockStyle(ed, "textAlign", v); });
        renderContentPanel();
      })));

      s2.appendChild(fieldRow("Bold", toggleControl(false, "ON", "OFF", function (v) {
        eachText(function (ed) { setBlockStyle(ed, "fontWeight", v ? "700" : "400"); });
        renderContentPanel();
      })));

      s2.appendChild(fieldRow("Line spacing (%)", stepperControl(commonNumber(withText, function (n) {
        return currentLinePercent(n.querySelector(".eb-editable"));
      }) || 140, 80, 300, 5, function (v) {
        eachText(function (ed) { setBlockStyle(ed, "lineHeight", v + "%"); });
        renderContentPanel();
      })));

      inspectorBody.appendChild(s2);
    } else {
      var none = document.createElement("div");
      none.className = "eb-multi-kinds";
      none.textContent = "None of these blocks hold text, so there is nothing to style here. They can still be moved, copied or deleted together with the buttons above.";
      inspectorBody.appendChild(none);
    }

    // Hide-on-device is held as data on the block and turned into classes
    // by applyBlockStyles; setting the class here instead would look right
    // on screen and then vanish from the exported email.
    var s3 = section();
    s3.appendChild(sectionTitle("Visibility"));
    s3.appendChild(fieldRow("Hide on", segmentedControl(
      [{ label: "None", value: "none" }, { label: "Desktop", value: "desktop" }, { label: "Mobile", value: "mobile" }],
      commonText(nodes, function (n) { return n.dataset.hideOn || "none"; }) || "",
      function (v) {
        nodes.forEach(function (n) { n.dataset.hideOn = v; applyBlockStyles(n); });
        commitHistory();
        renderContentPanel();
      }
    )));
    inspectorBody.appendChild(s3);

    function eachText(fn) {
      withText.forEach(function (n) {
        var ed = n.querySelector(".eb-editable");
        if (ed) fn(ed);
      });
      commitHistory();
    }
  }

  /// The one value they all share, or null when they differ — so a mixed
  /// set shows nothing rather than pretending to be uniform.
  function commonNumber(nodes, read) {
    var first = null;
    for (var i = 0; i < nodes.length; i++) {
      var v = read(nodes[i]);
      if (v == null) return null;
      if (first === null) first = v;
      else if (first !== v) return null;
    }
    return first;
  }
  function commonText(nodes, read) { return commonNumber(nodes, read); }

  /// Move every block in the set one step, in the direction given. Walking
  /// from the leading edge keeps them from stepping over one another.
  function multiMove(dir) {
    var nodes = multiNodes();
    if (!nodes.length) return;
    var order = dir < 0 ? nodes : nodes.slice().reverse();
    order.forEach(function (n) { moveNode(n, dir); });
    commitHistory();
    multiPaint();
    renderContentPanel();
  }

  function multiDuplicate() {
    var nodes = multiNodes();
    var copies = [];
    nodes.forEach(function (n) {
      var data = elementToData(n);
      var copy = createElementNode(data.type);
      if (!copy) return;
      applyElementData(copy, data);
      n.parentNode.insertBefore(copy, n.nextSibling);
      copies.push(copy);
    });
    commitHistory();
    // Leave the copies selected, which is what you want when duplicating a
    // set in order to move it somewhere.
    blockSel = copies;
    multiCommit(copies[copies.length - 1]);
  }

  function multiDelete() {
    var nodes = multiNodes();
    var cols = [];
    nodes.forEach(function (n) {
      var col = n.closest(".eb-column");
      if (col && cols.indexOf(col) === -1) cols.push(col);
      n.remove();
    });
    cols.forEach(refreshColumnEmptyHint);
    commitHistory();
    blockSel = [];
    clearSelection();
  }

  function renderRowsPanel() {
    if (ovrLayer === "print") { renderPrintPanel(); return; }
    inspectorBody.innerHTML = "";
    if (!selection.row) {
      inspectorBody.appendChild(emptyState("Select a row on the canvas to edit its layout."));
      return;
    }
    var row = selection.row;
    var cfg = Object.assign({}, ROW_DEFAULTS, getRowConfig(row));
    var columns = rowColumns(row);
    if (selectedColumnIndex >= columns.length) selectedColumnIndex = 0;

    inspectorBody.appendChild(panelHeader("Row Properties", {
      onMoveUp: function () { moveNode(row, -1); selectRow(row); },
      onMoveDown: function () { moveNode(row, 1); selectRow(row); },
      onDuplicate: function () {
        var copy = buildRowFromData(rowToData(row));
        row.parentNode.insertBefore(copy, row.nextSibling);
        selectRow(copy);
      },
      onDelete: function () { row.remove(); updateEmptyState(); clearSelection(); },
      onClose: clearSelection
    }));

    if (inMobile()) {
      var rowHas = hasMobileOverrides(cfg) || columns.some(function (c) { return hasMobileOverrides(getColConfig(c)); });
      inspectorBody.appendChild(mobileNote(rowHas, function () {
        delete cfg[layerKey()]; setRowConfig(row, cfg);
        columns.forEach(function (c) {
          var cc = Object.assign({}, COLUMN_DEFAULTS, getColConfig(c));
          delete cc[layerKey()]; setColConfig(c, cc);
        });
        renderRowsPanel();
      }));
    }

    var reuse = document.createElement("div");
    reuse.className = "eb-btn-row";
    var reuseBtn = document.createElement("button");
    reuseBtn.type = "button";
    reuseBtn.className = "eb-btn eb-edit-link";
    reuseBtn.textContent = "★ Save row to reuse…";
    reuseBtn.title = "Add this row to the Saved Rows list so you can drop it into any email";
    reuseBtn.addEventListener("click", function (e) { e.stopPropagation(); saveRowForReuse(row, reuseBtn); });
    reuse.appendChild(reuseBtn);
    inspectorBody.appendChild(reuse);

    // Backgrounds
    var bg = csection(inspectorBody, "Backgrounds");
    bg.appendChild(colorField("Row background color", cfg.bgColor, function (v) { cfg.bgColor = v; setRowConfig(row, cfg); }));
    bg.appendChild(colorField("Content area background color", cfg.contentBgColor, function (v) { cfg.contentBgColor = v; setRowConfig(row, cfg); },
      { placeholder: "email default (" + getDocConfig().contentBgColor + ")", emptyValue: "" }));
    bg.appendChild(textField("Row background image URL", cfg.contentBgImage || "", function (v) { cfg.contentBgImage = v.trim(); setRowConfig(row, cfg); }));

    // Borders
    var bd = csection(inspectorBody, "Borders");
    bd.appendChild(labeledField("Content area border", borderRowControl(cfg, function (patch) {
      Object.assign(cfg, patch); setRowConfig(row, cfg); renderRowsPanel();
    })));
    bd.appendChild(cornerRadiusControl("Content area rounded corners", cfg.cornerRadius, 80, function (v) {
      cfg.cornerRadius = v; setRowConfig(row, cfg); renderRowsPanel();
    }));

    // Layout
    var ly = csection(inspectorBody, "Layout");
    if (inMobile()) {
      var mrow = cfg[layerKey()] || {};
      ly.appendChild(sidePaddingControl("Content area padding" + ovrLabel(), mrow.contentPadding != null ? mrow.contentPadding : cfg.contentPadding, 120, function (v) {
        cfg[layerKey()] = Object.assign({}, cfg[layerKey()], { contentPadding: v }); setRowConfig(row, cfg); renderRowsPanel();
      }));
      if (ovrLayer === "print") {
        var setPrint = function (key, v) {
          var pm = Object.assign({}, cfg.print);
          if (v) pm[key] = true; else delete pm[key];
          cfg.print = pm; setRowConfig(row, cfg);
          if (key === "hide" && v) clearSelection(); else renderRowsPanel();
          if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
        };
        ly.appendChild(fieldRow("Full page width", toggleControl(!!mrow.fullWidth, "ON", "OFF", function (v) { setPrint("fullWidth", v); })));
        ly.appendChild(fieldRow("Start on a new page", toggleControl(!!mrow.pageBreak, "ON", "OFF", function (v) { setPrint("pageBreak", v); })));
        ly.appendChild(fieldRow("Leave out when printed", toggleControl(!!mrow.hide, "ON", "OFF", function (v) { setPrint("hide", v); })));
        var setSize = function (key, v) {
          var pm = Object.assign({}, cfg.print);
          if (v == null) delete pm[key]; else pm[key] = v;
          if (key === "width" && v != null) delete pm.fullWidth;
          if (key === "height") { if (v == null) delete pm.fit; else pm.fit = true; }
          cfg.print = pm; setRowConfig(row, cfg); renderRowsPanel();
          if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
        };
        var sizeHint = document.createElement("div");
        sizeHint.className = "eb-hint";
        sizeHint.textContent = "Or drag the purple corners on the page: drag to scale everything in the row, hold Shift to change only its width or height.";
        ly.appendChild(sizeHint);
        ly.appendChild(fieldRow("Scale (%)", stepperControl(Math.round((mrow.scale || 1) * 100), 30, 300, 5, function (v) {
          setSize("scale", v === 100 ? null : v / 100);
        })));
        ly.appendChild(fieldRow("Width (px)", stepperControl(mrow.width || (mrow.fullWidth ? printWidth() : getDocConfig().contentWidth), 150, printWidth(), 10, function (v) {
          setSize("width", v);
        })));
        if (mrow.height) {
          ly.appendChild(fieldRow("Height (px)", stepperControl(mrow.height, 8, 3000, 10, function (v) { setSize("height", v); })));
        }
        if (mrow.scale || mrow.width || mrow.height) {
          var resetSize = document.createElement("button");
          resetSize.type = "button";
          resetSize.className = "eb-add-new-link";
          resetSize.textContent = "Reset print size";
          resetSize.addEventListener("click", function () {
            var pm = Object.assign({}, cfg.print);
            delete pm.scale; delete pm.width; delete pm.height; delete pm.fit;
            cfg.print = pm; setRowConfig(row, cfg); renderRowsPanel();
            if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
          });
          ly.appendChild(resetSize);
        }
      }
    } else {
      ly.appendChild(sidePaddingControl("Content area padding", cfg.contentPadding, 120, function (v) {
        cfg.contentPadding = v; setRowConfig(row, cfg); renderRowsPanel();
      }));
    }
    ly.appendChild(fieldRow("Vertical align", segmentedControl(
      [{ label: "Top", value: "top" }, { label: "Middle", value: "middle" }, { label: "Bottom", value: "bottom" }],
      cfg.valign,
      function (v) { cfg.valign = v; setRowConfig(row, cfg); renderRowsPanel(); }
    )));
    ly.appendChild(fieldRow("Stack on mobile", toggleControl(cfg.stackMobile, "ON", "OFF", function (v) {
      cfg.stackMobile = v; setRowConfig(row, cfg); renderRowsPanel();
    })));
    ly.appendChild(fieldRow("Stack order on mobile", segmentedControl(
      [{ label: "Normal", value: "normal" }, { label: "Reverse", value: "reverse" }],
      cfg.stackOrder,
      function (v) { cfg.stackOrder = v; setRowConfig(row, cfg); renderRowsPanel(); }
    )));
    ly.appendChild(fieldRow("Hide on", segmentedControl(
      [{ label: "Off", value: "none" }, { label: "Desktop", value: "desktop" }, { label: "Mobile", value: "mobile" }],
      cfg.hideOn,
      function (v) { cfg.hideOn = v; setRowConfig(row, cfg); renderRowsPanel(); }
    )));

    // Cards style
    var cs = csection(inspectorBody, "Cards Style");
    cs.appendChild(fieldRow("Spacing", stepperControl(cfg.gap, 0, 40, 1, function (v) {
      cfg.gap = v; setRowConfig(row, cfg); renderRowsPanel();
    })));
    var cardsRadius = columns.length ? radiusValues(getColConfig(columns[0]).cornerRadius)[0] : 0;
    cs.appendChild(fieldRow("Cards rounded corners", stepperControl(cardsRadius, 0, 60, 1, function (v) {
      columns.forEach(function (col) {
        var cc = Object.assign({}, COLUMN_DEFAULTS, getColConfig(col));
        cc.cornerRadius = v;
        setColConfig(col, cc);
      });
      renderRowsPanel();
    })));

    // Columns structure
    var addNew = document.createElement("button");
    addNew.type = "button";
    addNew.className = "eb-add-new-link";
    addNew.textContent = "+ Add new";
    addNew.disabled = columns.length >= 6;
    addNew.addEventListener("click", function () {
      addColumnToRow(row);
      selectedColumnIndex = rowColumns(row).length - 1;
      renderRowsPanel();
    });
    var st = csection(inspectorBody, "Columns Structure", { headerExtra: addNew });
    st.appendChild(columnStrip(row, columns));

    // Mirror the row, so a picture-left / words-right row becomes
    // words-left / picture-right without rebuilding it. Whole columns are
    // reversed rather than just their contents, so each column's width
    // travels with what is inside it — a 70/30 row flips to 30/70 and the
    // picture keeps the space it had. Moving only the contents would hand
    // the picture's width to the words.
    if (columns.length > 1) {
      var flip = document.createElement("button");
      flip.type = "button";
      flip.className = "eb-add-new-link";
      flip.textContent = columns.length === 2 ? "⇄  Swap the two sides" : "⇄  Reverse the column order";
      flip.title = columns.length === 2
        ? "Move everything in the left column to the right, and the right to the left. Each side keeps its own width."
        : "Reverse the order of the columns. Each keeps its own width and what is inside it.";
      flip.addEventListener("click", function () {
        flipRowColumns(row);
      });
      st.appendChild(flip);
    }

    var col = columns[selectedColumnIndex];
    if (col) {
      var colCfg = Object.assign({}, COLUMN_DEFAULTS, getColConfig(col));
      var card = document.createElement("div");
      card.className = "eb-column-card";
      var head = document.createElement("div");
      head.className = "eb-column-card-head";
      var title = document.createElement("span");
      title.className = "eb-column-card-title";
      title.textContent = "COLUMN " + (selectedColumnIndex + 1);
      head.appendChild(title);
      if (columns.length > 1) {
        var del = document.createElement("button");
        del.type = "button";
        del.className = "eb-column-card-remove";
        del.innerHTML = "&#128465; Delete";
        del.addEventListener("click", function () { removeColumn(col); selectedColumnIndex = 0; renderRowsPanel(); });
        head.appendChild(del);
      }
      card.appendChild(head);
      card.appendChild(colorField("Column background", colCfg.bgColor, function (v) { colCfg.bgColor = v; setColConfig(col, colCfg); }));
      card.appendChild(fieldRow("Width (of 12)", stepperControl(colCfg.width, 1, 12, 1, function (v) { setColumnWidth(row, col, v); renderRowsPanel(); })));
      if (inMobile()) {
        var mcol = colCfg[layerKey()] || {};
        card.appendChild(sidePaddingControl("Padding" + ovrLabel(), mcol.padding != null ? mcol.padding : (colCfg.padding != null ? colCfg.padding : 20), 120, function (v) {
          colCfg[layerKey()] = Object.assign({}, colCfg[layerKey()], { padding: v }); setColConfig(col, colCfg); renderRowsPanel();
        }));
        if (ovrLayer === "print") {
          var setColSize = function (key, v) {
            var pm = Object.assign({}, colCfg.print);
            if (v == null) delete pm[key]; else pm[key] = v;
            if (key === "height") { if (v == null) delete pm.fit; else pm.fit = true; }
            colCfg.print = pm; setColConfig(col, colCfg);
            rowColumns(row).forEach(applyColumnStyles);
            renderRowsPanel();
            if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
          };
          card.appendChild(fieldRow("Scale (%)", stepperControl(Math.round((mcol.scale || 1) * 100), 30, 300, 5, function (v) {
            if (v !== 100 && !mcol.width) {
              var z = (window.ebZoom ? window.ebZoom() : 1) * (((cfg.print || {}).scale) || 1);
              colCfg.print = Object.assign({}, colCfg.print, { width: Math.round(col.getBoundingClientRect().width / z) });
            }
            setColSize("scale", v === 100 ? null : v / 100);
          })));
          if (mcol.width) card.appendChild(fieldRow("Width (px)", stepperControl(mcol.width, 40, 2000, 10, function (v) { setColSize("width", v); })));
          if (mcol.height) card.appendChild(fieldRow("Height (px)", stepperControl(mcol.height, 8, 3000, 10, function (v) { setColSize("height", v); })));
          if (mcol.scale || mcol.width || mcol.height) {
            var resetCol = document.createElement("button");
            resetCol.type = "button";
            resetCol.className = "eb-add-new-link";
            resetCol.textContent = "Reset print size";
            resetCol.addEventListener("click", function () {
              var pm = Object.assign({}, colCfg.print);
              delete pm.scale; delete pm.width; delete pm.height; delete pm.fit;
              colCfg.print = pm; setColConfig(col, colCfg);
              rowColumns(row).forEach(applyColumnStyles);
              renderRowsPanel();
              if (window.ebUpdatePageMarkers) window.ebUpdatePageMarkers();
            });
            card.appendChild(resetCol);
          }
        }
      } else {
        card.appendChild(sidePaddingControl("Padding", colCfg.padding != null ? colCfg.padding : 20, 120, function (v) { colCfg.padding = v; setColConfig(col, colCfg); renderRowsPanel(); }));
      }
      card.appendChild(labeledField("Border", borderRowControl(colCfg, function (patch) {
        Object.assign(colCfg, patch); setColConfig(col, colCfg); renderRowsPanel();
      })));
      card.appendChild(cornerRadiusControl("Rounded corners", colCfg.cornerRadius, 80, function (v) { colCfg.cornerRadius = v; setColConfig(col, colCfg); renderRowsPanel(); }));
      st.appendChild(card);
    }
  }

  function renderSettingsPanel() {
    if (ovrLayer === "print") { renderPrintPanel(); return; }
    inspectorBody.innerHTML = "";
    var doc = getDocConfig();

    var d = csection(inspectorBody, "Design Settings");

    // Content area width: slider with a live label, plus a typeable field.
    var widthField = document.createElement("div");
    widthField.className = "eb-field";
    var widthLab = document.createElement("label");
    widthLab.className = "eb-field-label";
    widthLab.textContent = "Content area width";
    var sliderWrap = document.createElement("div");
    sliderWrap.className = "eb-slider-wrap";
    var sliderVal = document.createElement("div");
    sliderVal.className = "eb-slider-value";
    sliderVal.textContent = doc.contentWidth + "px";
    var slider = document.createElement("input");
    slider.type = "range";
    slider.className = "eb-slider";
    slider.min = 480; slider.max = 900; slider.step = 10;
    slider.value = doc.contentWidth;
    slider.addEventListener("input", function () {
      doc.contentWidth = parseInt(slider.value, 10);
      sliderVal.textContent = doc.contentWidth + "px";
      setDocConfig(doc);
    });
    slider.addEventListener("change", function () { renderSettingsPanel(); });
    sliderWrap.appendChild(sliderVal);
    sliderWrap.appendChild(slider);
    widthField.appendChild(widthLab);
    widthField.appendChild(sliderWrap);
    widthField.appendChild(fieldRow("Exact (px)", stepperControl(doc.contentWidth, 320, 900, 10, function (v) {
      doc.contentWidth = v; setDocConfig(doc); renderSettingsPanel();
    })));
    d.appendChild(widthField);
    // Where this email is going to be sent from. Not a theme — it sets the
    // width that platform actually gives you and the limits Check holds you to.
    var platField = document.createElement("div");
    platField.className = "eb-field";
    var platLab = document.createElement("label");
    platLab.className = "eb-field-label";
    platLab.textContent = "Sending platform";
    var platSel = document.createElement("select");
    platSel.className = "eb-select";
    platformList().forEach(function (p) {
      var o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.label;
      platSel.appendChild(o);
    });
    platSel.value = doc.platform || "generic";
    platSel.addEventListener("change", function () {
      var p = platformById(platSel.value);
      doc.platform = p.id;
      if (p.contentWidth) doc.contentWidth = p.contentWidth;
      setDocConfig(doc);
      renderSettingsPanel();
      updateSizeBar();
    });
    platField.appendChild(platLab);
    platField.appendChild(platSel);
    d.appendChild(platField);

    var plat = platformById(doc.platform || "generic");
    var platHint = document.createElement("div");
    platHint.className = "eb-hint";
    platHint.textContent = plat.note || "";
    d.appendChild(platHint);
    if (plat.confidence === "observed" || plat.confidence === "low") {
      var warnHint = document.createElement("div");
      warnHint.className = "eb-hint eb-hint-soft";
      warnHint.textContent = plat.confidence === "observed"
        ? "Worth testing: this one is based on what people have run into, not on published documentation."
        : "Worth testing: this platform publishes very little about what it changes.";
      d.appendChild(warnHint);
    }

    // Size, and the option to squeeze it.
    var minField = document.createElement("div");
    minField.className = "eb-field";
    var minLab = document.createElement("label");
    minLab.className = "eb-field-label";
    minLab.textContent = "Exported file";
    var minRow = document.createElement("label");
    minRow.className = "eb-check-row";
    var minBox = document.createElement("input");
    minBox.type = "checkbox";
    minBox.checked = exportMinify;
    minBox.addEventListener("change", function () {
      // The app owns this switch (it is also in the Export menu); tell it, and
      // it tells us back. One setting, two places to reach it.
      exportMinify = minBox.checked;
      try {
        if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebExportPrefs) {
          window.webkit.messageHandlers.ebExportPrefs.postMessage(JSON.stringify({ minify: exportMinify }));
        }
      } catch (e) {}
      updateSizeBar();
      renderSettingsPanel();
    });
    minRow.appendChild(minBox);
    minRow.appendChild(document.createTextNode(" Squeeze the code when exporting"));
    minField.appendChild(minLab);
    minField.appendChild(minRow);
    var minHint = document.createElement("div");
    minHint.className = "eb-hint";
    minHint.textContent = "Squeezes the exported code — merges repeated styling and strips the spacing. Nothing on screen changes. This is the same switch as the one in the Export menu.";
    minField.appendChild(minHint);
    d.appendChild(minField);

    d.appendChild(fieldRow("Content area alignment", segmentedControl(
      [{ label: "Left", value: "left" }, { label: "Center", value: "center" }],
      doc.contentAlign || "center",
      function (v) { doc.contentAlign = v; setDocConfig(doc); renderSettingsPanel(); }
    )));
    d.appendChild(colorField("Background color", doc.bodyBgColor, function (v) {
      doc.bodyBgColor = isTransparent(v) ? DOC_DEFAULTS.bodyBgColor : v; setDocConfig(doc);
    }));
    d.appendChild(colorField("Content area background color", doc.contentBgColor, function (v) {
      doc.contentBgColor = v; setDocConfig(doc);
    }));
    d.appendChild(textField("Background image URL", doc.bodyBgImage || "", function (v) {
      doc.bodyBgImage = v.trim(); setDocConfig(doc);
    }));
    d.appendChild(fieldRow("Only fonts every email app shows", toggleControl(safeFontsOnly(), "ON", "OFF", function (v) {
      try { localStorage.setItem("eb.safeFontsOnly", v ? "1" : "0"); } catch (e) {}
      if (window.ebRefreshFontMenus) window.ebRefreshFontMenus();
      renderSettingsPanel();
    })));
    d.appendChild(labeledField("Default font", fontSelectControl(doc.defaultFont, "Helvetica / Arial", function (v) {
      doc.defaultFont = v; setDocConfig(doc);
    })));
    d.appendChild(colorField("Link color", doc.linkColor, function (v) {
      doc.linkColor = isTransparent(v) ? DOC_DEFAULTS.linkColor : v; setDocConfig(doc);
    }));

    renderBrandKitSection(inspectorBody);

    var h = csection(inspectorBody, "Image Hosting");
    h.appendChild(textField("Cloud name", hosting.cloudName || "", function (v) { hosting.cloudName = v.trim(); saveHostingConfig(); }));
    h.appendChild(textField("Upload preset (unsigned)", hosting.uploadPreset || "", function (v) { hosting.uploadPreset = v.trim(); saveHostingConfig(); }));
    h.appendChild(textField("Library tags (comma-separated)", hosting.tag || "newsletter", function (v) { hosting.tag = v.trim() || "newsletter"; saveHostingConfig(); }));
    var testRow = document.createElement("div");
    testRow.className = "eb-btn-row";
    var testBtn = document.createElement("button");
    testBtn.type = "button";
    testBtn.className = "eb-btn";
    testBtn.textContent = "Test connection";
    var testMsg = document.createElement("div");
    testMsg.className = "eb-hosting-status";
    testMsg.hidden = true;
    testBtn.addEventListener("click", function () {
      testMsg.hidden = false;
      testMsg.classList.remove("eb-error");
      testMsg.textContent = "Checking…";
      if (!hostingReady()) { testMsg.classList.add("eb-error"); testMsg.textContent = "Enter a cloud name and upload preset first."; return; }
      // A deliberately invalid file: a valid preset answers "Invalid image
      // file", an unknown one "Upload preset not found" — nothing is stored.
      var fd = new FormData();
      fd.append("file", new Blob(["not an image"], { type: "text/plain" }), "probe.txt");
      fd.append("upload_preset", hosting.uploadPreset);
      fetch(cloudinaryUploadURL(), { method: "POST", body: fd }).then(function (r) { return r.json(); }).then(function (j) {
        var msg = (j.error && j.error.message) || "";
        var presetOK = /invalid image/i.test(msg) || !j.error;
        if (!presetOK) throw new Error(msg || "Upload preset check failed.");
        return fetchLibrary().then(function (result) {
          var n = result.items.length;
          testMsg.textContent = "Uploads OK. Library OK — " + n + " image" + (n === 1 ? "" : "s") + " across " + hostingTags().join(", ") + "." +
            (result.warnings.length ? " Note: " + result.warnings.join(" ") : "");
          if (result.warnings.length) testMsg.classList.add("eb-error");
        }, function (err) {
          testMsg.classList.add("eb-error");
          testMsg.textContent = "Uploads OK, but the library isn't available: " + (err.message || err);
        });
      }).catch(function (err) {
        testMsg.classList.add("eb-error");
        testMsg.textContent = err.message || String(err);
      });
    });
    testRow.appendChild(testBtn);
    h.appendChild(testRow);
    h.appendChild(testMsg);

    var m = csection(inspectorBody, "Metadata");
    var langSel = document.createElement("select");
    langSel.className = "eb-select eb-select-wide";
    LANGUAGES.forEach(function (pair) {
      var opt = document.createElement("option");
      opt.value = pair[0];
      opt.textContent = pair[1] + " (" + pair[0] + ")";
      if (pair[0] === (doc.language || "en")) opt.selected = true;
      langSel.appendChild(opt);
    });
    if (doc.language && !langSel.value) {
      var custom = document.createElement("option");
      custom.value = doc.language;
      custom.textContent = doc.language;
      custom.selected = true;
      langSel.appendChild(custom);
    }
    langSel.addEventListener("change", function () { doc.language = langSel.value; setDocConfig(doc); });
    m.appendChild(labeledField("Language", langSel));

    inspectorBody.appendChild(emptyState("Rows are edited in the Rows tab; elements in the Content tab."));
  }

  // =======================================================================
  // Export: compiled, email-safe HTML
  // =======================================================================

  function escapeAttr(value) {
    var div = document.createElement("div");
    div.textContent = value == null ? "" : String(value);
    return div.innerHTML.replace(/"/g, "&quot;");
  }

  // Give every <a> in rich text the email's link color inline (email
  // clients often ignore <style>), unless it already sets its own color.
  function withLinkColor(html) {
    var color = getDocConfig().linkColor || DOC_DEFAULTS.linkColor;
    return html.replace(/<a\b([^>]*)>/gi, function (m, attrs) {
      if (/style\s*=/i.test(attrs)) {
        if (/color\s*:/i.test(attrs)) return m;
        return "<a" + attrs.replace(/style\s*=\s*(["'])/i, "style=$1color:" + color + ";") + ">";
      }
      return "<a" + attrs + ' style="color:' + color + ';">';
    });
  }

  // Email-client-friendly cleanup of rich text on export: a block-level <span>
  // wrapping <p>/<div> is invalid HTML that some mail systems re-arrange or
  // strip, so those become <div>s; and a style that repeats a property
  // (font-size twice, say) keeps only the last, since some systems keep the
  // first and others the last.
  function dedupeStyle(css) {
    var decls = [], cur = "", depth = 0, q = "";
    for (var i = 0; i < css.length; i++) {
      var ch = css[i];
      if (q) { if (ch === q) q = ""; }
      else if (ch === '"' || ch === "'") q = ch;
      else if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      if (ch === ";" && !depth && !q) { decls.push(cur); cur = ""; } else cur += ch;
    }
    if (cur.trim()) decls.push(cur);
    var seen = {}, order = [];
    decls.forEach(function (d) {
      var k = d.indexOf(":");
      if (k < 0) return;
      var prop = d.slice(0, k).trim().toLowerCase(), val = d.slice(k + 1).trim();
      if (!prop || !val) return;
      if (!(prop in seen)) order.push(prop);
      seen[prop] = val;
    });
    return order.map(function (p) { return p + ":" + seen[p] + ";"; }).join("");
  }

  function emailSafeHTML(html, blockSpansToDivs) {
    var box = document.createElement("div");
    box.innerHTML = html;
    if (blockSpansToDivs) {
      Array.prototype.slice.call(box.querySelectorAll("span.eb-style")).reverse().forEach(function (sp) {
        var d = document.createElement("div");
        var st = sp.getAttribute("style");
        if (st) d.setAttribute("style", st);
        while (sp.firstChild) d.appendChild(sp.firstChild);
        sp.parentNode.replaceChild(d, sp);
      });
    } else {
      Array.prototype.forEach.call(box.querySelectorAll("span.eb-style"), function (sp) { sp.removeAttribute("class"); });
    }
    // Words formatted in Mobile / Print view: the layer being exported gets
    // them (print: inline, beating the block's own print styles; mobile: a
    // rule in the phone @media), the other layer's are dropped.
    ["print", "mobile"].forEach(function (layer) {
      Array.prototype.forEach.call(box.querySelectorAll("[class*='eb-" + layerPrefix(layer) + "-']"), function (n) {
        var props = textLayerStyles(n, layer);
        clearTextLayerStyles(n, layer);
        if (!props.length || layer !== exportLayer) return;
        if (layer === "print") {
          [n].concat(Array.prototype.slice.call(n.querySelectorAll("*"))).forEach(function (d) {
            props.forEach(function (pv) { d.style.setProperty(pv[0], pv[1], "important"); });
          });
        } else {
          var c = "eb-m" + (++exportMobile.n);
          n.classList.add(c);
          var css = props.map(function (pv) { return pv[0] + ":" + pv[1] + " !important;"; }).join("");
          exportMobile.rules.push("." + c + "." + c + ", ." + c + "." + c + " * { " + css + " }");
        }
      });
    });
    Array.prototype.forEach.call(box.querySelectorAll("[style]"), function (n) {
      var cleaned = dedupeStyle(n.getAttribute("style") || "");
      if (cleaned) n.setAttribute("style", cleaned); else n.removeAttribute("style");
    });
    return box.innerHTML;
  }

  // =======================================================================
  // Heading → image (beta). The native app photographs the heading exactly
  // as it looks in the builder (web fonts, emoji and all), the picture is
  // uploaded to the media library, and an Image block takes the heading's
  // place. The original heading is kept on the image so it can be turned
  // back into editable text.
  // =======================================================================

  var snapshotCallbacks = {};
  var snapshotSeq = 0;

  window.ebSnapshotDone = function (id, dataURL, error) {
    var cb = snapshotCallbacks[id];
    delete snapshotCallbacks[id];
    if (cb) cb(dataURL, error);
  };

  function dataURLToFile(dataURL, name) {
    var parts = dataURL.split(",");
    var bin = atob(parts[1]);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], name, { type: "image/png" });
  }

  function headingAsImage(el, statusEl) {
    function status(t, bad) { if (statusEl) { statusEl.textContent = t; statusEl.classList.toggle("eb-error", !!bad); statusEl.hidden = !t; } }
    if (!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebSnapshot)) { status("This only works in the Outbox Studio app.", true); return; }
    if (inMobile()) { status("Switch to the Desktop view first, so the picture is taken at full size.", true); return; }
    if (!hostingReady()) { status("Set up image hosting in the Settings tab first.", true); return; }
    var editable = el.querySelector(".eb-editable");
    var text = (editable.innerText || "").replace(/\s+/g, " ").trim();
    if (!text) { status("This block has no text to turn into a picture.", true); return; }

    var prevZoom = window.ebZoom ? window.ebZoom() : 1;
    if (window.ebZoom) window.ebZoom("reset");
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    clearAllSelectionClasses();
    document.body.classList.add("eb-snapshotting");
    editable.scrollIntoView({ block: "center" });
    status("Taking the picture…");

    function restore() {
      document.body.classList.remove("eb-snapshotting");
      if (window.ebZoom) window.ebZoom(prevZoom);
    }

    setTimeout(function () {
      var r = editable.getBoundingClientRect();
      var cssWidth = Math.round(editable.offsetWidth);
      if (r.height > window.innerHeight - 20) { restore(); selectElement(el); status("This text is too tall to photograph in one go — split it into smaller blocks.", true); return; }
      var id = "s" + (++snapshotSeq);
      snapshotCallbacks[id] = function (dataURL, error) {
        restore();
        if (!dataURL) { selectElement(el); status(error || "Couldn't take the picture.", true); return; }
        status("Uploading to the media library (Headings folder)…");
        var safe = text.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40) || "heading";
        // A new name every time: re-using one makes Cloudinary hand back the
        // earlier picture instead of storing the new one.
        uploadImageFile(dataURLToFile(dataURL, safe + "-" + Date.now().toString(36) + ".png"), "Headings").then(function (res) {
          var source = elementToData(el);
          var img = createElementNode("image");
          var data = {
            type: "image", src: res.url, alt: text, title: "", width: cssWidth, align: "center", href: "",
            radius: 0, fullMobile: false, padding: source.padding, paddingMode: source.paddingMode,
            hideOn: source.hideOn, headingSource: source
          };
          applyElementData(img, data);
          el.parentNode.insertBefore(img, el);
          el.remove();
          selectElement(img);
        }).catch(function (err) {
          selectElement(el);
          status(err.message || String(err), true);
        });
      };
      window.webkit.messageHandlers.ebSnapshot.postMessage(JSON.stringify({
        id: id, x: r.left, y: r.top, width: r.width, height: r.height
      }));
    }, 250);
  }

  function imageBackToHeading(imgEl) {
    var source;
    try { source = JSON.parse(imgEl.dataset.headingSource || ""); } catch (e) { return; }
    if (!source || !source.type) return;
    var el = createElementNode(source.type);
    if (!el) return;
    applyElementData(el, source);
    var oldImg = imgEl.querySelector(".eb-editable-img");
    var oldURL = oldImg ? oldImg.getAttribute("src") : "";
    imgEl.parentNode.insertBefore(el, imgEl);
    imgEl.remove();
    // The old picture is out of date now; turning the text into an image
    // again makes a fresh one.
    if (oldURL && /res\.cloudinary\.com/.test(oldURL) && /\/Headings\//.test(oldURL)) hideLibraryURL(oldURL);
    selectElement(el);
  }

  function elementInnerHTML(el) {
    var type = el.dataset.elementType;
    var font = docFontStack();

    if (type === "header") {
      var text = emailSafeHTML(withLinkColor(el.querySelector(".eb-editable").innerHTML.trim()), false);
      return '<div style="text-align:center;">' +
        '<h1 style="margin:0;font-family:' + font + ';font-size:24px;font-weight:700;color:#1f2430;line-height:1.3;">' +
        text + "</h1></div>";
    }
    if (type === "text") {
      var body = emailSafeHTML(withLinkColor(el.querySelector(".eb-editable").innerHTML.trim()), true);
      return '<div style="font-family:' + font + ';font-size:15px;line-height:1.6;color:#374151;">' + body + "</div>";
    }
    if (type === "image") {
      var img = el.querySelector(".eb-editable-img");
      var src = escapeAttr(img.getAttribute("src") || "");
      var alt = escapeAttr(img.getAttribute("alt") || "");
      var w = parseInt(el.dataset.width || "0", 10);
      var align = el.dataset.align || "center";
      var margin = align === "left" ? "0" : align === "right" ? "0 0 0 auto" : "0 auto";
      var radius = parseInt(el.dataset.radius || "0", 10);
      var title = el.dataset.title ? ' title="' + escapeAttr(el.dataset.title) + '"' : "";
      var fluid = el.dataset.fullMobile === "true" ? ' class="eb-img-fluid"' : "";
      var imgTag = '<img src="' + src + '" alt="' + alt + '"' + title + fluid + (w > 0 ? ' width="' + w + '"' : "") +
        ' style="display:block;' + (w > 0 ? "width:" + w + "px;" : "width:100%;") + "max-width:100%;height:auto;border:0;margin:" + margin + ";" +
        (radius ? "border-radius:" + radius + "px;" : "") + '">';
      var href = el.dataset.href || "";
      return href ? '<a href="' + escapeAttr(href) + '" target="_blank" style="text-decoration:none;">' + imgTag + "</a>" : imgTag;
    }
    if (type === "cta") {
      var anchor = el.querySelector(".eb-button");
      var ahref = escapeAttr(anchor.getAttribute("href") || "#");
      var label = anchor.innerHTML.trim();
      var bg = el.dataset.bgColor || "#7c3aed";
      var fg = el.dataset.textColor || "#ffffff";
      var radius = parseInt(el.dataset.radius || "6", 10);
      var calign = el.dataset.align || "center";
      var tmargin = calign === "left" ? "0" : calign === "right" ? "0 0 0 auto" : "0 auto";
      return (
        '<div style="text-align:' + calign + ';">' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:' + tmargin + ';">' +
        '<tr><td style="border-radius:' + radius + 'px;background-color:' + bg + ';">' +
        '<a href="' + ahref + '" target="_blank" style="display:inline-block;padding:12px 24px;font-family:' + font + ';font-size:15px;font-weight:600;color:' + fg + ';text-decoration:none;border-radius:' + radius + 'px;">' +
        label + "</a></td></tr></table></div>"
      );
    }
    if (type === "spacer") {
      var h = Math.max(1, parseInt(el.dataset.height || "20", 10));
      return '<div style="height:' + h + 'px;line-height:' + h + 'px;font-size:1px;">&#8202;</div>';
    }
    if (type === "divider") {
      var color = el.dataset.color || "#d1d5db";
      return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>' +
        '<td style="border-top:1px solid ' + color + ';font-size:1px;line-height:1px;">&nbsp;</td>' +
        "</tr></table>";
    }
    if (type === "social") {
      var icons = getSocialIcons(el);
      var size = parseInt(el.dataset.size || "32", 10);
      var gap = parseInt(el.dataset.gap || "15", 10);
      var salign = el.dataset.align || "center";
      var smargin = salign === "left" ? "0" : salign === "right" ? "0 0 0 auto" : "0 auto";
      var cells = icons.map(function (icon, i) {
        return '<td style="padding:0 0 0 ' + (i === 0 ? 0 : gap) + 'px;">' +
          '<a href="' + escapeAttr(icon.href || "#") + '" target="_blank" style="text-decoration:none;">' +
          '<img src="' + escapeAttr(icon.src || "") + '" alt="' + escapeAttr(icon.alt || "") + '" width="' + size + '" style="display:block;width:' + size + 'px;height:auto;border:0;">' +
          "</a></td>";
      }).join("");
      return '<div style="text-align:' + salign + ';">' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:' + smargin + ';"><tr>' + cells + "</tr></table></div>";
    }
    return "";
  }

  // Mobile overrides in the exported email: each overridden block gets its
  // own class and a rule inside the phone @media query.
  var exportMobile = { n: 0, rules: [] };
  // "mobile": overrides go in the phone @media rules (the email);
  // "print": print overrides apply outright (the Print PDF).
  var exportLayer = "mobile";
  var exportFree = false;   // print, free layout: pages with boxes placed on them

  function mobileClass(parts) {
    if (!parts.length) return "";
    var c = "eb-m" + (++exportMobile.n);
    parts.forEach(function (p) {
      var sel = p[0] === "*" ? "." + c + ", ." + c + " *" : "." + c + p[0];
      exportMobile.rules.push(sel + " { " + p[1] + " }");
    });
    return c;
  }

  function marginFor(align) { return align === "left" ? "0" : align === "right" ? "0 0 0 auto" : "0 auto"; }

  function elementMobileClass(el) {
    var m = elMobile(el, exportLayer), type = el.dataset.elementType, parts = [];
    if (exportLayer === "print" && m.hide) parts.push(["", "display:none !important;"]);
    if (m.padding != null) parts.push(["", "padding:" + paddingCSS(String(m.padding)) + " !important;"]);
    if (type === "image") {
      if (m.width != null) parts.push([" img", "width:" + (m.width > 0 ? m.width + "px" : "100%") + " !important;max-width:100% !important;height:auto !important;"]);
      if (m.align) parts.push([" img", "margin:" + marginFor(m.align) + " !important;"]);
    } else if (type === "cta" || type === "social") {
      if (m.align) {
        parts.push([" div", "text-align:" + m.align + " !important;"]);
        parts.push([" table", "margin:" + marginFor(m.align) + " !important;"]);
      }
    } else if (type === "spacer") {
      if (m.height != null) parts.push([" div", "height:" + m.height + "px !important;line-height:" + m.height + "px !important;"]);
    } else if (type === "header" || type === "text") {
      if (m.fontSize != null) parts.push(["*", "font-size:" + m.fontSize + "px !important;"]);
      if (m.lineHeight != null) parts.push(["*", "line-height:" + m.lineHeight + "% !important;"]);
      if (m.textAlign) parts.push(["*", "text-align:" + m.textAlign + " !important;"]);
      if (m.fontFamily) parts.push(["*", "font-family:" + m.fontFamily + " !important;"]);
      if (m.color) parts.push(["*", "color:" + m.color + " !important;"]);
      if (m.bold != null) parts.push(["*", "font-weight:" + (m.bold ? "700" : "400") + " !important;"]);
    }
    return mobileClass(parts);
  }

  // A block's padding from the builder's own styles (used when none is set),
  // ignoring any mobile / print override showing at the moment.
  function builderDefaultPadding(el) {
    var had = el.classList.contains("eb-m-pad");
    if (had) el.classList.remove("eb-m-pad");
    var cs = getComputedStyle(el);
    var v = [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(function (x) { return Math.round(parseFloat(x) || 0); });
    if (had) el.classList.add("eb-m-pad");
    if (!v.some(function (n) { return n; })) return "";
    return v.map(function (n) { return n + "px"; }).join(" ");
  }

  // A print container's contents, shrunk to fit its height as in the builder.
  // (noWidth: columns with their own fixed width keep it and just shrink, as in the builder)
  function fitCSS(node, i, noWidth) {
    var r = exportLayer === "print" && printFit.get(node);
    if (!r || !r.w[i]) return "";
    if (noWidth) return "zoom:" + r.f + ";";
    return "zoom:" + r.f + ";width:" + (r.w[i] / r.f).toFixed(1) + "px !important;max-width:none !important;box-sizing:border-box;";
  }

  function columnCellHTML(col, valign, extraClass, widthPx) {
    var cfg = withPrintStyle(Object.assign({}, COLUMN_DEFAULTS, getColConfig(col)), exportLayer === "print");
    var els = Array.prototype.slice.call(col.querySelectorAll(".eb-element")).filter(function (el) {
      return exportLayer === "print" || !elMobile(el, "print").only;
    });
    var inner = els.map(function (el, idx) {
      var padCSS = paddingCSS(el.dataset.padding);
      if (!padCSS) padCSS = builderDefaultPadding(el);   // what the builder shows when no padding is set
      var pad = padCSS ? "padding:" + padCSS + ";" : "";
      var hideOn = el.dataset.hideOn || "none";
      var clsList = [];
      if (hideOn === "desktop") clsList.push("eb-hide-desktop-el");
      else if (hideOn === "mobile") clsList.push("eb-hide-mobile-el");
      var mcls = elementMobileClass(el);
      if (mcls) clsList.push(mcls);
      var cls = clsList.length ? ' class="' + clsList.join(" ") + '"' : "";
      // the builder gives every block a 1px invisible top and bottom border
      return "<div" + cls + ' style="border-top:1px solid transparent;border-bottom:1px solid transparent;' + pad + fitCSS(col, idx) + '">' + elementInnerHTML(el) + "</div>";
    }).join("\n");
    // An empty column (a colour stripe, say) keeps the height it has in the builder.
    if (!els.length) {
      var drop = col.querySelector(".eb-column-drop");
      var eh = col._ebEmptyH != null ? col._ebEmptyH : Math.round(drop ? drop.offsetHeight : 0);
      if (eh > 0) inner = '<div style="height:' + eh + 'px;line-height:' + eh + 'px;font-size:1px;">&#8202;</div>';
    }

    var pct = ((cfg.width / 12) * 100).toFixed(2);
    var border = borderCSS(cfg);
    var style =
      "width:" + (widthPx ? Math.max(1, widthPx - (function () {
        // table cells size their content box, so take the padding and border out of the slot
        var pv = padValues(cfg.padding != null ? cfg.padding : 20);
        return pv[1] + pv[3] + (border !== "none" ? 2 * (cfg.borderWidth || 0) : 0);
      })()) + "px" : pct + "%") + ";" +
      "vertical-align:" + valign + ";" +
      (isTransparent(cfg.bgColor) ? "" : "background-color:" + cfg.bgColor + ";") +
      "padding:" + padCSS(cfg.padding != null ? cfg.padding : 20) + ";" +
      radiusExport(cfg.cornerRadius) +
      (border !== "none" ? "border:" + border + ";" : "");

    var cm = cfg[exportLayer];
    var cparts = [];
    if (cm && cm.padding != null) cparts.push(["", "padding:" + padCSS(cm.padding) + " !important;"]);
    if (exportLayer === "print" && cm) {
      if (cm.scale && cm.scale !== 1) cparts.push(["", "zoom:" + cm.scale + ";"]);
      if (cm.width) {
        var cpv = padValues(cm.padding != null ? cm.padding : (cfg.padding != null ? cfg.padding : 20));
        var cbw = borderCSS(cfg) !== "none" ? 2 * (cfg.borderWidth || 0) : 0;
        var cw = Math.max(1, cm.width - cpv[1] - cpv[3] - cbw);
        // min-width too: like the editor, a sized column keeps its width even if the box is narrower
        cparts.push(["", "width:" + cw + "px !important;min-width:" + cw + "px !important;"]);
      }
      if (cm.height) cparts.push(["", "height:" + cm.height + "px !important;"]);
    }
    // An exact-height print column: table cells stretch to the row's tallest
    // one, so its colour, padding and corners go on a block of that height
    // inside a plain cell instead.
    if (exportLayer === "print" && cm && cm.height && cm.fit) {
      var bpad = cm.padding != null ? cm.padding : (cfg.padding != null ? cfg.padding : 20);
      inner = '<div style="height:' + cm.height + 'px;box-sizing:border-box;overflow:hidden;padding:' + padCSS(bpad) + ";" +
        (isTransparent(cfg.bgColor) ? "" : "background-color:" + cfg.bgColor + ";") + radiusExport(cfg.cornerRadius) +
        (border !== "none" ? "border:" + border + ";" : "") + '">' + inner + "</div>";
      var slot = cm.width || widthPx;
      style = (slot ? "width:" + slot + "px;" : "width:" + pct + "%;") + "vertical-align:" + valign + ";padding:0;";
      cparts = [];
      if (cm.scale && cm.scale !== 1) cparts.push(["", "zoom:" + cm.scale + ";"]);
      if (cm.width) cparts.push(["", "width:" + cm.width + "px !important;min-width:" + cm.width + "px !important;"]);
    }
    var colMobile = mobileClass(cparts);
    return '<td class="eb-export-col' + (extraClass ? " " + extraClass : "") + (colMobile ? " " + colMobile : "") + '" valign="' + valign + '" style="' + style + '">' + inner + "</td>";
  }

  function rowHTML(row, rowIndex, doc) {
    var cfg = withPrintStyle(Object.assign({}, ROW_DEFAULTS, getRowConfig(row)), exportLayer === "print");
    if (exportLayer !== "print" && (cfg.print || {}).only) return "";   // made in Print view: not in the email
    var columns = rowColumns(row);
    var valign = cfg.valign === "middle" ? "middle" : cfg.valign === "bottom" ? "bottom" : "top";
    var reverse = cfg.stackOrder === "reverse" && cfg.stackMobile && columns.length > 1;

    // With a gap between columns, percentage widths alone add up to 100% and leave no
    // room for it (browsers squash the gap to nothing), so give each column a pixel
    // width worked out from the space that's really available.
    var colPx = null;
    if (cfg.gap && columns.length > 1) {
      var cp = padValues(cfg.contentPadding);
      var availW = doc.contentWidth - cp[1] - cp[3] - cfg.gap * (columns.length - 1);
      var totalUnits = columns.reduce(function (a, c) { return a + (getColConfig(c).width || 1); }, 0) || 12;
      var used = 0;
      colPx = columns.map(function (c, i) {
        var px = i === columns.length - 1 ? availW - used : Math.floor(availW * (getColConfig(c).width || 1) / totalUnits);
        used += px;
        return Math.max(1, px);
      });
    }

    var printFixed = exportLayer === "print" && printRowHasFixedColumn(row);
    if (printFixed || (exportLayer === "print" && cfg.gap && columns.length > 1)) colPx = printNaturalColumnWidths(row);
    var cells = columns.map(function (col, i) {
      var extra = i === 0 ? "eb-col-first" : i === columns.length - 1 ? "eb-col-last" : "";
      var cell = columnCellHTML(col, valign, extra, colPx ? colPx[i] : 0);
      if (i > 0 && cfg.gap) {
        cell = '<td class="eb-export-gap" style="width:' + cfg.gap + 'px;min-width:' + cfg.gap + 'px;font-size:0;line-height:0;padding:0;"></td>' + cell;
      }
      return cell;
    }).join("\n");

    var border = borderCSS(cfg);
    var resolvedContentBg = cfg.contentBgColor === "" ? doc.contentBgColor : cfg.contentBgColor;
    var contentAlign = doc.contentAlign === "left" ? "left" : "center";
    var contentStyle =
      "width:" + doc.contentWidth + "px;max-width:" + doc.contentWidth + "px;" +
      (contentAlign === "left" ? "margin:0;" : "margin:0 auto;") +
      (isTransparent(resolvedContentBg) ? "" : "background-color:" + resolvedContentBg + ";") +
      (cfg.contentBgImage ? "background-image:url('" + cfg.contentBgImage.replace(/'/g, "%27") + "');background-size:cover;background-position:center;background-repeat:no-repeat;" : "") +
      radiusExport(cfg.cornerRadius) +
      (border !== "none" ? "border:" + border + ";" : "");
    var bgAttr = cfg.contentBgImage ? ' background="' + escapeAttr(cfg.contentBgImage) + '"' : "";

    var rm = cfg[exportLayer];
    var rowMobile = rm && rm.contentPadding != null
      ? mobileClass([["", "padding:" + padCSS(rm.contentPadding) + " !important;"]]) : "";
    var printClass = "";
    if (exportFree && rm) rm = Object.assign({}, rm, { width: rowPrintBox(row).w });
    if (exportLayer === "print" && rm) {
      var pparts = [];
      var psc = rm.scale && rm.scale !== 1 ? rm.scale : 0;
      if (psc) pparts.push(["", "zoom:" + psc + ";"]);
      if (rm.width) pparts.push(["", "width:" + rm.width + "px !important;max-width:none !important;"]);
      else if (rm.fullWidth && psc) pparts.push(["", "width:" + Math.round(printWidth() / psc) + "px !important;max-width:none !important;"]);
      else if (rm.fullWidth) pparts.push(["", "width:100% !important;max-width:100% !important;"]);
      if (rm.height) pparts.push(["", "height:" + rm.height + "px !important;"]);
      if (rm.hide) pparts.push(["", "display:none !important;"]);
      var pc = mobileClass(pparts);
      printClass = (pc ? " " + pc : "") + (rm.pageBreak ? " eb-page-break" : "");
    }
    var hideClass = cfg.hideOn === "desktop" ? " eb-hide-desktop" : cfg.hideOn === "mobile" ? " eb-hide-mobile" : "";
    var rowClass = "eb-export-row-" + rowIndex;
    var stackClass = cfg.stackMobile ? " " + rowClass + "-stack" : "";

    return (
      "<tr" + (isTransparent(cfg.bgColor) ? "" : ' style="background-color:' + cfg.bgColor + ';"') + ">" +
      '<td align="' + contentAlign + '" style="padding:0;' + (isTransparent(cfg.bgColor) ? "" : "background-color:" + cfg.bgColor + ";") + '">' +
      '<table role="presentation" width="' + doc.contentWidth + '" cellpadding="0" cellspacing="0" border="0"' + bgAttr + ' class="eb-email-container ' + rowClass + stackClass + hideClass + printClass + '" style="' + contentStyle + '">' +
      '<tr><td' + (rowMobile ? ' class="' + rowMobile + '"' : "") + ' style="padding:' + padCSS(cfg.contentPadding) + ';">' +
      (printFixed
        ? '<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:0 auto;' + fitCSS(row, 0, true) + '"><tr'
        : '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="' + fitCSS(row, 0) + '"><tr') + (reverse ? ' class="eb-reverse"' : "") + ">" +
      cells +
      "</tr></table>" +
      "</td></tr>" +
      "</table>" +
      "</td></tr>"
    );
  }

  function buildResponsiveCSS(rows, doc) {
    var rules = [];
    rows.forEach(function (row, idx) {
      var cfg = Object.assign({}, ROW_DEFAULTS, getRowConfig(row));
      if (cfg.stackMobile) {
        rules.push(".eb-export-row-" + idx + "-stack td.eb-export-col { display:block !important; width:100% !important; box-sizing:border-box !important; }");
        rules.push(".eb-export-row-" + idx + "-stack td.eb-export-gap { display:none !important; }");
      }
    });
    return (
      "@media only screen and (max-width:" + (doc.contentWidth + 20) + "px) {\n" +
      "  .eb-email-container { width:100% !important; max-width:100% !important; }\n" +
      "  .eb-hide-desktop { display:table !important; max-height:none !important; }\n" +
      "  .eb-hide-mobile { display:none !important; }\n" +
      "  .eb-hide-desktop-el { display:block !important; max-height:none !important; }\n" +
      "  .eb-hide-mobile-el { display:none !important; }\n" +
      "  img.eb-img-fluid { width:100% !important; max-width:100% !important; }\n" +
      "  body > table { width:100% !important; max-width:100% !important; }\n" +
      "  body > table td[width=\"15\"] { width:0 !important; display:none !important; }\n" +
      (exportLayer === "mobile" ? exportMobile.rules.map(function (r) { return "  " + r + "\n"; }).join("") : "") +
      rules.map(function (r) { return "  " + r; }).join("\n") + "\n" +
      "  tr.eb-reverse { display:table !important; width:100% !important; }\n" +
      "  tr.eb-reverse td.eb-col-first { display:table-footer-group !important; }\n" +
      "  tr.eb-reverse td.eb-col-last { display:table-header-group !important; }\n" +
      "}\n" +
      ".eb-hide-desktop, .eb-hide-desktop-el { display:none; mso-hide:all; max-height:0; overflow:hidden; }\n" +
      ".eb-email-container { max-width:100% !important; }\n"
    );
  }

  // ---- Sending platforms -------------------------------------------------

  function platformList() {
    // Overrides are applied here, so everything downstream — the dropdown,
    // the note, the pre-send check — says the same thing without each one
    // having to remember to ask.
    return (window.EB_PLATFORMS || []).map(function (p) {
      var o = platformOverrides[p.id];
      return o ? Object.assign({}, p, o) : p;
    });
  }

  /// Names the app supplies for particular platforms, when the people using
  /// that build know one by a different name.
  var platformOverrides = {};
  window.ebSetPlatformOverrides = function (json) {
    try { platformOverrides = JSON.parse(json) || {}; } catch (e) { platformOverrides = {}; }
    if (activeTab === "settings") renderSettingsPanel();
  };

  function platformById(id) {
    var all = platformList();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return all[0] || { id: "generic", label: "Generic / other", contentWidth: 600, warnBytes: 102400 };
  }

  function currentPlatform() {
    return platformById(getDocConfig().platform || "generic");
  }

  /// Mirrors the app's own "Squeeze the code" switch (Export menu), pushed in
  /// by Swift. Kept here only so the size bar can show what you would actually
  /// send; the switch itself still lives in one place.
  var exportMinify = false;

  /// Bytes the email would weigh as sent. UTF-8, because that is what goes
  /// down the wire — a byte count from string length would under-report
  /// anything with an emoji or a curly quote in it.
  function exportedByteSize() {
    try {
      var html = ebExportHTML();
      if (exportMinify) html = minifyEmailHTML(html);
      return new TextEncoder().encode(html).length;
    } catch (e) {
      return 0;
    }
  }

  /// Decimal KB (1000 bytes), not KiB.
  ///
  /// This matters more than it looks. Gmail's limit is quoted everywhere —
  /// by us, by Gmail, by every sending platform — as "102 KB", meaning
  /// 102,400 bytes. Dividing by 1024 showed that exact figure as "100 KB",
  /// so the bar read 100 while the note beside it said the ceiling was 102,
  /// and an email already at the limit looked like it had 2 KB to spare.
  /// macOS reports file sizes the same decimal way, so this also matches
  /// what Finder says about the exported file.
  function formatBytes(n) {
    if (n < 1000) return n + " B";
    if (n < 1000 * 1000) return (n / 1000).toFixed(n < 10000 ? 1 : 0) + " KB";
    return (n / (1000 * 1000)).toFixed(1) + " MB";
  }

  function ebExportHTML(opts) {
    measureForExport(!!(opts && opts.print));
    exportLayer = opts && opts.print ? "print" : "mobile";
    exportFree = exportLayer === "print" && getDocConfig().printLayout === "free";
    try {
      var html = flattenEmptyBlocks(buildExportHTML());
      return opts && opts.minify ? minifyEmailHTML(html) : html;
    } finally { exportLayer = "mobile"; exportFree = false; }
  }

  // An empty paragraph takes no room here (its margins merge with its
  // neighbours'), but some mail tools put a space inside every
  // empty tag, which turns it into a blank line with margins of its own.
  // Hiding it keeps the spacing; Outlook, which may still show it, gets it flat.
  function flattenEmptyBlocks(html) {
    return html.replace(/<(p|h[1-6]|li|div|span)(\s[^>]*)?>(\s*)<\/\1>/g, function (m, tag, attrs, ws) {
      attrs = attrs || "";
      var flat = "display:none!important;mso-hide:all;font-size:0!important;line-height:0!important;";
      var styled = /\sstyle="/.test(attrs)
        ? attrs.replace(/\sstyle="([^"]*)"/, function (s, v) { return ' style="' + v + (v && !/;\s*$/.test(v) ? ";" : "") + flat + '"'; })
        : attrs + ' style="' + flat + '"';
      return "<" + tag + styled + ">" + ws + "</" + tag + ">";
    });
  }

  // -----------------------------------------------------------------------
  // Minified export: same look, fewer characters (for senders with a size cap).
  // Works on the finished HTML string so nothing else in the export changes.
  // -----------------------------------------------------------------------

  // Properties a wrapper may hand down to the one tag inside it without
  // changing how anything looks (text styling only, no boxes).
  var MERGE_PROPS = /^(font(-family|-size|-weight|-style)?|color|line-height|text-(align|decoration|decoration-line|transform)|letter-spacing|display)$/;

  function rgbToHex(m, r, g, b) {
    return "#" + [r, g, b].map(function (n) { return ("0" + Math.min(255, +n).toString(16)).slice(-2); }).join("");
  }

  function shortHex(h) {
    h = h.toLowerCase();
    return h[1] === h[2] && h[3] === h[4] && h[5] === h[6] ? "#" + h[1] + h[3] + h[5] : h;
  }

  function parseDecls(style) {
    var out = [];
    style.replace(/&quot;/g, '"').split(/;(?![^(]*\))/).forEach(function (d) {
      var i = d.indexOf(":");
      if (i < 1) return;
      var k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim();
      if (k && v) out.push([k, v]);
    });
    return out;
  }

  function tidyValue(k, v) {
    if (/url\(/i.test(v)) return v.replace(/\s+/g, " ");
    v = v.replace(/\s+/g, " ")
      .replace(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/gi, rgbToHex)
      .replace(/#[0-9a-f]{6}\b/gi, shortHex)
      .replace(/\s*,\s*/g, ",")
      .replace(/(^|[\s(,])0(px|em|rem|%)(?=$|[\s),])/g, "$10")
      .replace(/(^|[\s(,])0\.(\d)/g, "$1.$2")
      .replace(/\s*!important/i, "!important");
    if (k === "font-family") v = v.replace(/(['"])([A-Za-z][\w-]*)\1/g, "$2");
    // "12px 12px 12px 12px" → "12px", "0 auto 0 auto" → "0 auto"
    if (/^(margin|padding|border-radius|border-width|border-color|border-style)$/.test(k) && !/[(!\/]/.test(v)) {
      var p = v.split(" ");
      if (p.length === 4 && p[1] === p[3]) p.pop();
      if (p.length === 3 && p[0] === p[2]) p.pop();
      if (p.length === 2 && p[0] === p[1]) p.pop();
      v = p.join(" ");
    }
    return v;
  }

  // Later copies of a property win, so only the last one is kept (in its place).
  function joinDecls(decls) {
    var last = {};
    decls.forEach(function (d, i) { last[d[0]] = i; });
    return decls.filter(function (d, i) { return last[d[0]] === i; })
      .map(function (d) { return d[0] + ":" + tidyValue(d[0], d[1]); }).join(";")
      .replace(/"/g, "&quot;");
  }

  function declVal(ds, k) {
    var v = null;
    ds.forEach(function (d) { if (d[0] === k) v = d[1]; });
    return v;
  }

  function minifyEmailHTML(html) {
    // Split into tags, comments and text.
    var toks = html.match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g) || [];
    var styleRe = /\sstyle="([^"]*)"/i;

    // Tag info: name, open/close, and whether its only attribute is style.
    function info(t) {
      var m = /^<(\/?)([a-zA-Z][\w-]*)/.exec(t);
      if (!m) return null;
      var rest = t.replace(/^<\/?[\w-]+/, "").replace(/\/?>$/, "").replace(styleRe, "").trim();
      return { name: m[2].toLowerCase(), close: !!m[1], plain: !rest };
    }

    function declsOf(t) { return parseDecls((styleRe.exec(t) || [])[1] || ""); }
    function textOnly(ds) { return ds.every(function (d) { return MERGE_PROPS.test(d[0]); }); }
    function tagWith(name, ds) { var s = joinDecls(ds); return "<" + name + (s ? ' style="' + s + '"' : "") + ">"; }
    // Pairs open→close for spans and divs, and the "only child" chains they form:
    // <span a><span b>…</span></span> where the outer one holds nothing else.
    function matchTags() {
      var stack = [], match = {};
      toks.forEach(function (t, i) {
        var f = t && info(t);
        if (!f || (f.name !== "span" && f.name !== "div")) return;
        if (!f.close) stack.push(i);
        else if (stack.length) match[stack.pop()] = i;
      });
      return match;
    }
    function wraps(match, i) {
      var a = info(toks[i]), b = info(toks[i + 1] || "");
      return !!(a && b && !a.close && !b.close && a.name === b.name && a.plain && b.plain &&
        match[i] != null && match[i + 1] != null && match[i + 1] + 1 === match[i]);
    }

    // 1. Nested boxes (divs, and block spans inside block spans) only pass text
    //    styling down, so the outer one folds into the inner one.
    for (var pass = 0; pass < 60; pass++) {
      var match = matchTags(), merged = false;
      for (var i = 0; i < toks.length - 1; i++) {
        if (toks[i] === null || !wraps(match, i)) continue;
        var outer = declsOf(toks[i]), inner = declsOf(toks[i + 1]);
        var isDiv = info(toks[i]).name === "div";
        var blocks = declVal(outer, "display") === "block" && declVal(inner, "display") === "block";
        if (!textOnly(outer) || !(isDiv ? !declVal(outer, "display") || declVal(inner, "display") === declVal(outer, "display") : blocks)) continue;
        toks[i + 1] = tagWith(info(toks[i]).name, outer.concat(inner));
        toks[i] = toks[match[i]] = null;
        merged = true;
      }
      toks = toks.filter(function (t) { return t !== null; });
      if (!merged) break;
    }

    // 2. Chains of inline spans, which repeated font-size changes leave behind
    //    (some emails have 50 deep). Each span still sizes the line it sits on, and
    //    with one font and line height the tallest and shortest spans decide that,
    //    so those (and the innermost) stay; the rest fold inward.
    var m2 = matchTags(), seen = {};
    for (var s = 0; s < toks.length; s++) {
      if (seen[s] || !toks[s] || !info(toks[s]) || info(toks[s]).name !== "span" || !info(toks[s]).plain || info(toks[s]).close) continue;
      var chain = [s];
      while (wraps(m2, chain[chain.length - 1])) chain.push(chain[chain.length - 1] + 1);
      chain.forEach(function (c) { seen[c] = true; });
      if (chain.length < 2) continue;
      var fs = null, lh = null, ff = null, eff = chain.map(function (c) {
        var ds = declsOf(toks[c]);
        fs = declVal(ds, "font-size") || fs; lh = declVal(ds, "line-height") || lh; ff = declVal(ds, "font-family") || ff;
        var px = /^([\d.]+)px$/.exec(fs || "");
        return { ds: ds, px: px ? +px[1] : null, lh: lh, ff: ff, inline: !declVal(ds, "display") };
      });
      var last = eff[eff.length - 1];
      var sized = eff.filter(function (e) { return e.inline && e.px != null; });
      var lo = Math.min.apply(null, sized.map(function (e) { return e.px; }));
      var hi = Math.max.apply(null, sized.map(function (e) { return e.px; }));
      var keptLo = false, keptHi = false, pending = [];
      eff.forEach(function (e, k) {
        var c = chain[k];
        var removable = k < eff.length - 1 && e.inline && e.px != null && textOnly(e.ds) &&
          e.lh === last.lh && e.ff === last.ff;
        if (removable && e.px === lo && !keptLo) { keptLo = true; removable = false; }
        if (removable && e.px === hi && !keptHi) { keptHi = true; removable = false; }
        if (removable) { pending = pending.concat(e.ds); toks[c] = toks[m2[c]] = null; return; }
        if (e.px === lo) keptLo = true;
        if (e.px === hi) keptHi = true;
        if (pending.length) { toks[c] = tagWith("span", pending.concat(e.ds)); pending = []; }
      });
    }
    toks = toks.filter(function (t) { return t !== null; });

    var inStyle = false;
    var out = toks.map(function (t) {
      if (t.charAt(0) !== "<" || t.slice(0, 4) === "<!--") {
        if (inStyle) {
          return t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, " ")
            .replace(/\s*([{};,>])\s*/g, "$1").replace(/;}/g, "}")
            .replace(/([{;])([\w-]+)\s*:\s*/g, "$1$2:").trim();
        }
        // Line breaks between tags are only formatting.
        return /^\s+$/.test(t) && /\n/.test(t) ? "" : t;
      }
      var f = info(t);
      if (f && f.name === "style") inStyle = !f.close;
      return t
        .replace(/\sstyle="([^"]*)"/i, function (m, s) {
          var v = joinDecls(parseDecls(s));
          return v ? ' style="' + v + '"' : "";
        })
        .replace(/\s+/g, " ").replace(/\s+(\/?>)$/, "$1");
    }).join("");

    return out.replace(/\n+/g, "\n");
  }

  // Free layout: each Letter page is a box, and each row sits at its spot on one.
  function freePagesHTML(rows, doc) {
    var W = printWidth(), H = printPageH(), n = printPageCount();
    var pages = [];
    for (var i = 0; i < n; i++) pages.push([]);
    rows.forEach(function (row, idx) {
      var pr = getRowConfig(row).print || {};
      if (pr.hide || !pr.free) return;
      var f = pr.free;
      pages[Math.min(n - 1, f.page || 0)].push(
        '<div style="position:absolute;left:' + (f.x || 0) + 'px;top:' + (f.y || 0) + 'px;z-index:' + (1 + (f.z || 0)) + ';">' +
        '<table role="presentation" cellpadding="0" cellspacing="0" border="0">' + rowHTML(row, idx, doc) + "</table></div>");
    });
    return pages.map(function (items) {
      return '<div class="eb-print-page" style="position:relative;width:' + W + 'px;height:' + H + 'px;overflow:hidden;background-color:' + doc.bodyBgColor + ';">' + items.join("\n") + "</div>";
    }).join("\n");
  }

  function buildExportHTML() {
    exportMobile = { n: 0, rules: [] };
    var doc = getDocConfig();
    var rows = Array.prototype.slice.call(canvas.querySelectorAll(".eb-row"));
    var rowsHTML = exportFree ? "" : rows.map(function (row, i) { return rowHTML(row, i, doc); }).join("\n");
    var freeHTML = exportFree ? freePagesHTML(rows, doc) : "";
    var responsiveCSS = buildResponsiveCSS(rows, doc);

    var lang = escapeAttr(doc.language || "en");
    var bodyBgImg = doc.bodyBgImage
      ? "background-image:url('" + doc.bodyBgImage.replace(/'/g, "%27") + "');background-size:cover;background-position:center top;background-repeat:no-repeat;"
      : "";
    var bodyBgAttr = doc.bodyBgImage ? ' background="' + escapeAttr(doc.bodyBgImage) + '"' : "";
    var linkColor = doc.linkColor || DOC_DEFAULTS.linkColor;

    return (
      "<!DOCTYPE html>\n<html lang=\"" + lang + "\">\n<head>\n<meta charset=\"UTF-8\">\n" +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
      '<meta name="x-apple-disable-message-reformatting">\n<title>Email</title>\n' +
      googleFontLinksHTML() +
      googleFontImportHTML() +
      "<style>\n" +
      "  body { margin:0; padding:0; background-color:" + doc.bodyBgColor + "; font-family:" + docFontStack() + "; }\n" +
      "  table { border-collapse:separate; border-spacing:0; }\n" +
      "  img { border:0; }\n" +
      "  p { margin:0; }\n" +
      "  a { color:" + linkColor + "; }\n" +
      responsiveCSS +
      (exportLayer === "print" ? exportMobile.rules.map(function (r) { return "  " + r + "\n"; }).join("") : "") +
      "</style>\n</head>\n<body style=\"margin:0;padding:0;background-color:" + doc.bodyBgColor + ";" + bodyBgImg + "\">\n" +
      (exportFree ? freeHTML + "\n" :
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"' + bodyBgAttr + ' style="background-color:' + doc.bodyBgColor + ";" + bodyBgImg + '">\n' +
      rowsHTML + "\n" +
      "</table>\n") + "</body>\n</html>\n"
    );
  }

  // =======================================================================
  // Templates: export current canvas as JSON, load JSON back into the canvas
  // =======================================================================

  function blockOptionsData(el) {
    var d = { hideOn: el.dataset.hideOn || "none", paddingMode: el.dataset.paddingMode || "uniform" };
    var mo = elMobile(el, "mobile");
    if (Object.keys(mo).length) d.mobile = mo;
    var po = elMobile(el, "print");
    if (Object.keys(po).length) d.print = po;
    var p = parsePadding(el.dataset.padding);
    if (p) d.padding = p.length === 4 ? p.join(" ") : p[0];
    return d;
  }

  function elementToData(el) {
    var type = el.dataset.elementType;
    var data = null;
    if (type === "header" || type === "text") {
      data = { type: type, text: el.querySelector(".eb-editable").innerHTML.trim() };
    } else if (type === "image") {
      var img = el.querySelector(".eb-editable-img");
      data = {
        type: "image",
        src: img.getAttribute("src") || "",
        alt: img.getAttribute("alt") || "",
        title: el.dataset.title || "",
        width: parseInt(el.dataset.width || "0", 10) || 0,
        align: el.dataset.align || "center",
        href: el.dataset.href || "",
        radius: parseInt(el.dataset.radius || "0", 10) || 0,
        fullMobile: el.dataset.fullMobile === "true"
      };
      if (el.dataset.headingSource) {
        try { data.headingSource = JSON.parse(el.dataset.headingSource); } catch (e) {}
      }
    } else {
      data = elementSpecificData(el, type);
    }
    return data ? Object.assign(data, blockOptionsData(el)) : null;
  }

  function elementSpecificData(el, type) {
    if (type === "cta") {
      var a = el.querySelector(".eb-button");
      return {
        type: "cta",
        text: a.innerHTML.trim(),
        href: a.getAttribute("href") || "",
        bgColor: el.dataset.bgColor || "#7c3aed",
        textColor: el.dataset.textColor || "#ffffff",
        align: el.dataset.align || "center",
        radius: parseInt(el.dataset.radius || "6", 10)
      };
    }
    if (type === "divider") {
      return { type: "divider", color: el.dataset.color || "#d1d5db" };
    }
    if (type === "spacer") {
      return { type: "spacer", height: parseInt(el.dataset.height || "20", 10) };
    }
    if (type === "social") {
      return {
        type: "social",
        icons: getSocialIcons(el),
        size: parseInt(el.dataset.size || "32", 10),
        gap: parseInt(el.dataset.gap || "15", 10),
        align: el.dataset.align || "center"
      };
    }
    return null;
  }

  function applyElementData(el, data) {
    var type = el.dataset.elementType;
    var parsed = parsePadding(data.padding);
    el.dataset.padding = parsed ? (parsed.length === 4 ? parsed.join(" ") : String(parsed[0])) : "";
    el.dataset.paddingMode = data.paddingMode || (parsed && parsed.length === 4 ? "sides" : "uniform");
    el.dataset.hideOn = data.hideOn || "none";
    el.dataset.mobile = data.mobile && Object.keys(data.mobile).length ? JSON.stringify(data.mobile) : "";
    el.dataset.print = data.print && Object.keys(data.print).length ? JSON.stringify(data.print) : "";
    applyBlockStyles(el);
    if (type === "header" || type === "text") {
      el.querySelector(".eb-editable").innerHTML = data.text != null ? data.text : "";
    } else if (type === "image") {
      var img = el.querySelector(".eb-editable-img");
      if (data.src) img.setAttribute("src", data.src);
      if (data.alt != null) img.setAttribute("alt", data.alt);
      el.dataset.width = data.width ? String(data.width) : "";
      el.dataset.align = data.align || "center";
      el.dataset.href = data.href || "";
      el.dataset.radius = data.radius ? String(data.radius) : "0";
      el.dataset.title = data.title || "";
      el.dataset.fullMobile = data.fullMobile ? "true" : "false";
      el.dataset.headingSource = data.headingSource ? JSON.stringify(data.headingSource) : "";
      applyImageStyles(el);
    } else if (type === "cta") {
      var a = el.querySelector(".eb-button");
      if (data.text != null) a.innerHTML = data.text;
      if (data.href) a.setAttribute("href", data.href);
      if (data.bgColor) el.dataset.bgColor = data.bgColor;
      if (data.textColor) el.dataset.textColor = data.textColor;
      if (data.align) el.dataset.align = data.align;
      if (data.radius != null) el.dataset.radius = String(data.radius);
      applyCtaStyles(el);
    } else if (type === "divider") {
      el.dataset.color = data.color || "#d1d5db";
      var hr = el.querySelector(".eb-divider-rule");
      if (hr) hr.style.borderTopColor = el.dataset.color;
    } else if (type === "spacer") {
      el.dataset.height = String(Math.max(1, parseInt(data.height || "20", 10)));
      applySpacerStyles(el);
    } else if (type === "social") {
      el.dataset.icons = JSON.stringify(data.icons || []);
      if (data.size) el.dataset.size = String(data.size);
      if (data.gap != null) el.dataset.gap = String(data.gap);
      if (data.align) el.dataset.align = data.align;
      renderSocialIcons(el);
    }
  }

  function columnToData(col) {
    return {
      config: getColConfig(col),
      elements: Array.prototype.slice.call(col.querySelectorAll(".eb-element")).map(elementToData).filter(Boolean)
    };
  }

  function rowToData(row) {
    return {
      config: getRowConfig(row),
      columns: rowColumns(row).map(columnToData)
    };
  }

  function ebExportTemplateJSON() {
    var rows = Array.prototype.slice.call(canvas.querySelectorAll(".eb-row")).map(rowToData);
    return JSON.stringify({ version: 2, document: getDocConfig(), rows: rows }, null, 2);
  }

  function buildColumnFromData(colData) {
    var cfg = Object.assign({}, COLUMN_DEFAULTS, colData.config || {});
    var col = createColumnNode(cfg.width || 12);
    setColConfig(col, cfg);
    var dropZone = col.querySelector(".eb-column-drop");
    (colData.elements || []).forEach(function (elData) {
      var el = createElementNode(elData.type);
      if (!el) return;
      applyElementData(el, elData);
      dropZone.appendChild(el);
    });
    refreshColumnEmptyHint(col);
    return col;
  }

  function buildRowFromData(rowData) {
    var row = createRowShell();
    var columnsWrap = row.querySelector(".eb-row-columns");
    (rowData.columns || []).forEach(function (colData) {
      columnsWrap.appendChild(buildColumnFromData(colData));
    });
    normalizeColumnWidths(row);
    var cfg = Object.assign({}, ROW_DEFAULTS, rowData.config || {});
    setRowConfig(row, cfg);
    return row;
  }

  function clearCanvasInternal() {
    clearSelection();
    Array.prototype.slice.call(canvas.querySelectorAll(".eb-row")).forEach(function (r) { r.remove(); });
    updateEmptyState();
  }

  function loadRowsData(rowsData, docCfg) {
    suppressHistory = true;
    try {
      clearCanvasInternal();
      if (docCfg) setDocConfig(docCfg);
      (rowsData || []).forEach(function (rowData) { canvas.appendChild(buildRowFromData(rowData)); });
      updateEmptyState();
      ensureFontsLoaded();
    } finally {
      suppressHistory = false;
    }
    commitHistory();
  }

  // =======================================================================
  // Built-in starter templates
  // =======================================================================

  function styled(text, decls) {
    return '<span class="eb-style" style="display:block;' + decls + '">' + text + "</span>";
  }

  var BUILT_IN_TEMPLATES = {};

  // =======================================================================
  // Import of third-party HTML email markup.
  //
  // Two strategies, tried in order:
  //
  // 1. STRUCTURED — many email builders (Beefree, Stripo, and anything
  //    exported from them) emit a very consistent pattern: an outer
  //    `table.row` per visual row (carrying the row's background color),
  //    containing a `.row-content` table whose cells are
  //    `td[class*="column"]` (carrying width % and padding), each holding
  //    `.heading_block` / `.paragraph_block` / `.image_block` /
  //    `.button_block` / `.divider_block` / `.spacer_block` /
  //    `.social_block` tables. When that pattern is detected it's used
  //    directly, preserving the real row/column layout, row and body
  //    colors, content width, column widths, image sizes, button colors,
  //    mobile stack-reversal, and per-instance text styling.
  //
  // 2. FLAT (fallback) — for anything else, every recognizable piece of
  //    content (heading, paragraph, image, button-like link) becomes its
  //    own full-width row, in document order.
  // =======================================================================

  var HTML_IMPORT_INLINE_TAGS = ["B", "STRONG", "I", "EM", "U", "SPAN", "BR", "SMALL", "SUB", "SUP", "A", "MARK", "ABBR", "CITE", "CODE", "FONT"];
  var HTML_IMPORT_MAX_BLOCKS = 80;
  var HTML_IMPORT_MAX_ROWS = 150;

  function htmlImportLooksLikeButton(a) {
    var style = (a.getAttribute("style") || "").toLowerCase();
    if (style.indexOf("background") !== -1 && (style.indexOf("padding") !== -1 || style.indexOf("inline-block") !== -1)) return true;
    var parent = a.parentElement;
    if (parent && parent.tagName === "TD") {
      var parentStyle = (parent.getAttribute("style") || "").toLowerCase();
      if (parentStyle.indexOf("background") !== -1) return true;
    }
    return false;
  }

  function htmlImportIsSpacerImage(img) {
    var w = parseInt(img.getAttribute("width") || "0", 10);
    var h = parseInt(img.getAttribute("height") || "0", 10);
    var src = (img.getAttribute("src") || "").toLowerCase();
    if (w === 1 || h === 1) return true;
    if (src.indexOf("spacer") !== -1 || src.indexOf("pixel.") !== -1 || src.indexOf("blank.gif") !== -1) return true;
    return false;
  }

  function htmlImportElementChildren(el) {
    return Array.prototype.filter.call(el.children, function (c) {
      return c.tagName !== "SCRIPT" && c.tagName !== "STYLE";
    });
  }

  function htmlImportIsInlineOnly(el) {
    return htmlImportElementChildren(el).every(function (c) {
      return HTML_IMPORT_INLINE_TAGS.indexOf(c.tagName) !== -1;
    });
  }

  function htmlImportStyleProp(el, prop) {
    var style = el.getAttribute("style") || "";
    var re = new RegExp("(?:^|;)\\s*" + prop.replace(/-/g, "\\-") + "\\s*:\\s*([^;]+)", "i");
    var m = re.exec(style);
    return m ? m[1].trim() : "";
  }

  // Carry the source element's own typography forward as inline styles on
  // our per-element wrapper span, so headings/paragraphs keep their exact
  // color, size, weight, alignment, and font.
  function htmlImportStyleDecls(el) {
    var decls = [];
    ["color", "text-align", "font-size", "font-weight", "letter-spacing", "line-height", "font-family"].forEach(function (p) {
      var v = htmlImportStyleProp(el, p);
      if (v) decls.push(p + ":" + v);
    });
    return decls;
  }

  function htmlImportStyledInnerHTML(el) {
    var html = el.innerHTML.trim();
    if (!html) return "";
    var decls = htmlImportStyleDecls(el);
    return '<span class="eb-style" style="display:block;' + (decls.length ? decls.join(";") + ";" : "") + '">' + html + "</span>";
  }

  function htmlImportBackgroundColor(el) {
    return htmlImportStyleProp(el, "background-color") || (el.getAttribute("bgcolor") || "");
  }

  function htmlImportPx(value) {
    var m = /([\d.]+)px/i.exec(value || "");
    return m ? Math.round(parseFloat(m[1])) : null;
  }

  // ---------------------------------------------------------------------
  // Strategy 1: structured (row / column / *_block class pattern)
  // ---------------------------------------------------------------------

  function htmlImportWidthToTwelfths(columnTd, columnCount) {
    var raw = columnTd.getAttribute("width") || "";
    var m = /([\d.]+)%/.exec(raw);
    if (!m) m = /width\s*:\s*([\d.]+)%/i.exec(columnTd.getAttribute("style") || "");
    var pct = m ? parseFloat(m[1]) : 100 / Math.max(1, columnCount);
    var twelfths = Math.round((pct / 100) * 12);
    return Math.min(12, Math.max(1, twelfths || 12));
  }

  function htmlImportColumnPadding(columnTd) {
    var padTd = columnTd.querySelector("td[class*='col-pad']");
    if (!padTd) return null;
    var style = padTd.getAttribute("style") || "";
    var left = /padding-left\s*:\s*([\d.]+)px/i.exec(style);
    var top = /padding-top\s*:\s*([\d.]+)px/i.exec(style);
    var val = left ? parseFloat(left[1]) : top ? parseFloat(top[1]) : null;
    return val != null ? Math.round(val) : null;
  }

  function htmlImportValign(columnTd) {
    var m = /vertical-align\s*:\s*(top|middle|bottom)/i.exec(columnTd.getAttribute("style") || "");
    return m ? m[1].toLowerCase() : null;
  }

  function htmlImportSpacerHeight(columnTd) {
    var spacer = columnTd.querySelector("[class*='spacer_block']");
    if (!spacer) return null;
    return htmlImportPx(htmlImportStyleProp(spacer, "height"));
  }

  function htmlImportDividerColor(dividerBlockEl) {
    var inner = dividerBlockEl.querySelector("[class*='divider_inner']");
    if (inner) {
      var m = /border-top\s*:\s*[\d.]+px\s+\w+\s+(#[0-9a-fA-F]{3,6}|rgb\([^)]*\))/i.exec(inner.getAttribute("style") || "");
      if (m) return toHex(m[1]);
    }
    return "#d1d5db";
  }

  // Beefree puts a block's own padding on its `td.pad`; use the largest
  // side as our single all-sides value.
  // Returns a single number when all four sides match, "t r b l" when
  // they differ, or null when the source sets no padding at all.
  function htmlImportBlockPadding(blockEl) {
    if (!blockEl) return null;
    var padTd = blockEl.querySelector("td[class*='pad']");
    var sides = [null, null, null, null];
    var any = false;
    var cellpadding = parseFloat(blockEl.getAttribute("cellpadding") || "");
    if (!isNaN(cellpadding) && cellpadding > 0) { sides = [cellpadding, cellpadding, cellpadding, cellpadding]; any = true; }
    if (padTd) {
      var style = padTd.getAttribute("style") || "";
      var sh = /(?:^|;)\s*padding\s*:\s*([^;]+)/i.exec(style);
      if (sh) {
        var v = sh[1].trim().split(/\s+/).map(function (x) { return parseFloat(x) || 0; });
        if (v.length === 1) v = [v[0], v[0], v[0], v[0]];
        else if (v.length === 2) v = [v[0], v[1], v[0], v[1]];
        else if (v.length === 3) v = [v[0], v[1], v[2], v[1]];
        sides = v.slice(0, 4); any = true;
      }
      [["top", 0], ["right", 1], ["bottom", 2], ["left", 3]].forEach(function (s) {
        var m = new RegExp("padding-" + s[0] + "\\s*:\\s*([\\d.]+)px", "i").exec(style);
        if (m) { sides[s[1]] = parseFloat(m[1]); any = true; }
      });
    }
    if (!any) return null;
    sides = sides.map(function (n) { return Math.round(n || 0); });
    var allSame = sides.every(function (n) { return n === sides[0]; });
    return allSame ? sides[0] : sides.join(" ");
  }

  function htmlImportImageData(img, blockEl) {
    var data = { type: "image", src: img.getAttribute("src") || "", alt: img.getAttribute("alt") || "", align: "center", width: 0, href: "", radius: 0, title: img.getAttribute("title") || "", fullMobile: false };
    var radius = htmlImportPx(htmlImportStyleProp(img, "border-radius"));
    if (radius) data.radius = radius;
    var wrapDivForFluid = img.parentElement;
    if (wrapDivForFluid && /fullWidth/.test(wrapDivForFluid.className || "")) data.fullMobile = true;
    var wrapDiv = img.parentElement && img.parentElement.tagName === "DIV" ? img.parentElement : null;
    var maxW = wrapDiv ? htmlImportPx(htmlImportStyleProp(wrapDiv, "max-width")) : null;
    var attrW = parseFloat(img.getAttribute("width") || "");
    if (maxW) data.width = maxW;
    else if (!isNaN(attrW) && String(img.getAttribute("width")).indexOf("%") === -1) data.width = Math.round(attrW);
    var padTd = blockEl ? blockEl.querySelector("td[class*='pad']") : null;
    var alignAttr = padTd ? (padTd.getAttribute("align") || "") : "";
    if (/left|right|center/i.test(alignAttr)) data.align = alignAttr.toLowerCase();
    var link = img.closest("a");
    if (link && link.getAttribute("href")) data.href = link.getAttribute("href");
    return data;
  }

  function htmlImportButtonData(a, blockEl) {
    var data = { type: "cta", text: a.textContent.replace(/\s+/g, " ").trim(), href: a.getAttribute("href") || "#", bgColor: "#7c3aed", textColor: "#ffffff", align: "center", radius: 6 };
    var styledSpan = a.querySelector("[class*='button']") || a;
    var bg = htmlImportStyleProp(styledSpan, "background-color") || htmlImportStyleProp(a, "background-color") ||
      (a.parentElement ? htmlImportStyleProp(a.parentElement, "background-color") : "");
    if (bg) data.bgColor = toHex(bg);
    var fg = htmlImportStyleProp(styledSpan, "color") || htmlImportStyleProp(a, "color");
    if (fg) data.textColor = toHex(fg);
    var radius = htmlImportPx(htmlImportStyleProp(styledSpan, "border-radius"));
    if (radius != null) data.radius = radius;
    var padTd = blockEl ? blockEl.querySelector("td[class*='pad']") : (a.closest("td"));
    var alignAttr = padTd ? (padTd.getAttribute("align") || "") : "";
    if (/left|right|center/i.test(alignAttr)) data.align = alignAttr.toLowerCase();
    return data;
  }

  function htmlImportSocialData(blockEl) {
    var imgs = Array.prototype.slice.call(blockEl.querySelectorAll("img")).filter(function (i) { return !htmlImportIsSpacerImage(i); });
    if (!imgs.length) return null;
    var icons = imgs.map(function (img) {
      var link = img.closest("a");
      return { src: img.getAttribute("src") || "", href: link ? (link.getAttribute("href") || "") : "", alt: img.getAttribute("alt") || "" };
    });
    var size = parseInt(imgs[0].getAttribute("width") || "32", 10);
    if (isNaN(size) || size <= 0 || size > 200) size = 32;
    // Spacing = the left padding on the icon cells themselves (the second
    // one onward; the first is normally 0) — not on the outer wrapper cell.
    var gap = 15;
    var iconCells = imgs.map(function (img) { return img.closest("td"); }).filter(Boolean);
    for (var i = 1; i < iconCells.length; i++) {
      var cs = iconCells[i].getAttribute("style") || "";
      var pl = /padding-left\s*:\s*([\d.]+)px/i.exec(cs) ||
        /padding\s*:\s*[\d.]+px\s+[\d.]+px\s+[\d.]+px\s+([\d.]+)px/i.exec(cs);
      if (pl && parseFloat(pl[1]) > 0) { gap = Math.round(parseFloat(pl[1])); break; }
    }
    var padTd = blockEl.querySelector("td[class*='pad']");
    var alignAttr = padTd ? (padTd.getAttribute("align") || "center") : "center";
    return { type: "social", icons: icons, size: size, gap: gap, align: /left|right|center/i.test(alignAttr) ? alignAttr.toLowerCase() : "center" };
  }

  function htmlImportBlocksInColumn(columnTd) {
    var blocks = [];
    var blockEls = columnTd.querySelectorAll(
      "[class*='heading_block'], [class*='paragraph_block'], [class*='image_block'], [class*='button_block'], [class*='divider_block'], [class*='spacer_block'], [class*='social_block'], [class*='icons_block']"
    );
    Array.prototype.forEach.call(blockEls, function (blockEl) {
      var cls = blockEl.className || "";
      var before = blocks.length;
      if (/heading_block/.test(cls)) {
        var h = blockEl.querySelector("h1, h2, h3, h4, h5, h6");
        if (h) {
          var headingHTML = htmlImportStyledInnerHTML(h);
          if (headingHTML) blocks.push({ type: "header", text: headingHTML });
        }
      } else if (/paragraph_block/.test(cls)) {
        var contentDiv = blockEl.querySelector("td[class*='pad'] > div") || blockEl.querySelector("td[class*='pad']");
        if (contentDiv) {
          var textHTML = htmlImportStyledInnerHTML(contentDiv);
          if (textHTML && textHTML.replace(/&nbsp;|\s|<[^>]+>/g, "")) blocks.push({ type: "text", text: textHTML });
        }
      } else if (/image_block/.test(cls)) {
        var img = blockEl.querySelector("img");
        if (img && !htmlImportIsSpacerImage(img)) blocks.push(htmlImportImageData(img, blockEl));
      } else if (/button_block/.test(cls)) {
        var a = blockEl.querySelector("a[href]");
        if (a) {
          var btn = htmlImportButtonData(a, blockEl);
          if (btn.text) blocks.push(btn);
        }
      } else if (/divider_block/.test(cls)) {
        blocks.push({ type: "divider", color: htmlImportDividerColor(blockEl) });
      } else if (/spacer_block/.test(cls)) {
        var spacerH = htmlImportPx(htmlImportStyleProp(blockEl, "height"));
        blocks.push({ type: "spacer", height: spacerH || 10 });
      } else if (/social_block/.test(cls) || /icons_block/.test(cls)) {
        var social = htmlImportSocialData(blockEl);
        if (social) blocks.push(social);
      }
      if (blocks.length > before) {
        var pad = htmlImportBlockPadding(blockEl);
        if (pad != null) {
          blocks[blocks.length - 1].padding = pad;
          if (typeof pad === "string") blocks[blocks.length - 1].paddingMode = "sides";
        }
        if (/desktop_hide/.test(cls)) blocks[blocks.length - 1].hideOn = "desktop";
        else if (/mobile_hide/.test(cls)) blocks[blocks.length - 1].hideOn = "mobile";
      }
    });
    return blocks;
  }

  function htmlImportDocConfig(doc, root) {
    var cfg = Object.assign({}, DOC_DEFAULTS);
    var bodyBg = doc.body ? htmlImportBackgroundColor(doc.body) : "";
    if (!bodyBg) {
      var container = root.querySelector("table[class*='nl-container'], table[class*='container'], body > table, body > center > table");
      if (container) bodyBg = htmlImportBackgroundColor(container);
    }
    if (bodyBg && !isTransparent(bodyBg)) cfg.bodyBgColor = toHex(bodyBg);
    var rowContent = root.querySelector("[class*='row-content']");
    if (rowContent) {
      var w = parseInt(rowContent.getAttribute("width") || "", 10);
      if (isNaN(w)) w = htmlImportPx(htmlImportStyleProp(rowContent, "width"));
      if (w && w >= 320 && w <= 900) cfg.contentWidth = w;
    }
    var lang = doc.documentElement ? (doc.documentElement.getAttribute("lang") || "") : "";
    if (lang) cfg.language = lang.toLowerCase().split("-")[0];
    var bodyImgDecl = doc.body ? htmlImportStyleProp(doc.body, "background-image") : "";
    var bodyImgMatch = /url\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(bodyImgDecl || "");
    if (bodyImgMatch) cfg.bodyBgImage = bodyImgMatch[1];
    return cfg;
  }

  function htmlImportParseStructured(doc, root) {
    var rowTables = root.querySelectorAll("table[class*='row']:not([class*='row-content'])");
    if (!rowTables.length) return null;

    var rows = [];
    var truncated = false;

    Array.prototype.forEach.call(rowTables, function (rowTable) {
      if (rows.length >= HTML_IMPORT_MAX_ROWS) { truncated = true; return; }

      var rowContent = rowTable.querySelector("[class*='row-content']");
      if (!rowContent) return;

      var rowBg = htmlImportBackgroundColor(rowTable);
      var contentBg = htmlImportBackgroundColor(rowContent);

      var columnTds = rowContent.querySelectorAll("td[class*='column']");
      if (!columnTds.length) return;

      var columns = [];
      Array.prototype.forEach.call(columnTds, function (columnTd) {
        var blocks = htmlImportBlocksInColumn(columnTd);
        var colCfg = { width: htmlImportWidthToTwelfths(columnTd, columnTds.length) };
        // No `col-pad` cell in the source means the column really has no
        // padding (e.g. the thin spacer bands) — don't fall back to our
        // 20px default there.
        var padding = htmlImportColumnPadding(columnTd);
        colCfg.padding = padding != null ? padding : 0;
        columns.push({ config: colCfg, elements: blocks });
      });

      var rowCfg = {};
      rowCfg.bgColor = rowBg && !isTransparent(rowBg) ? toHex(rowBg) : "";
      // A row-content with no background in the source is transparent —
      // the row (or body) color shows through behind its content. Don't
      // default it to white, or e.g. a logo on a blue band ends up on a
      // white card instead.
      rowCfg.contentBgColor = contentBg && !isTransparent(contentBg) ? toHex(contentBg) : "transparent";
      var bgImgDecl = htmlImportStyleProp(rowContent, "background-image") || htmlImportStyleProp(rowTable, "background-image");
      var bgImgMatch = /url\(\s*['"]?([^'")]+)['"]?\s*\)/i.exec(bgImgDecl || "");
      var bgImgUrl = bgImgMatch ? bgImgMatch[1] : (rowContent.getAttribute("background") || "");
      if (bgImgUrl) rowCfg.contentBgImage = bgImgUrl;
      if (/desktop_hide/.test(rowTable.className || "")) rowCfg.hideOn = "desktop";
      else if (/mobile_hide/.test(rowTable.className || "")) rowCfg.hideOn = "mobile";

      var tr = rowContent.querySelector("tr");
      if (tr && /reverse/.test(tr.className || "")) rowCfg.stackOrder = "reverse";
      rowCfg.stackMobile = columnTds.length <= 1 ? true : /(^|\s)stack(\s|$)/.test(rowContent.className || "");

      var valign = htmlImportValign(columnTds[0]);
      if (valign) rowCfg.valign = valign;

      var isAllEmpty = columns.every(function (c) { return c.elements.length === 0; });
      if (isAllEmpty) return;

      rows.push({ config: rowCfg, columns: columns });
    });

    return { rows: rows, truncated: truncated, document: htmlImportDocConfig(doc, root) };
  }

  // ---------------------------------------------------------------------
  // Strategy 2: flat fallback (generic heuristic walk, one block per row)
  // ---------------------------------------------------------------------

  function htmlImportParseFlat(root) {
    var blocks = [];
    var truncated = false;

    function push(block) {
      if (blocks.length >= HTML_IMPORT_MAX_BLOCKS) { truncated = true; return; }
      blocks.push(block);
    }

    function walk(el) {
      if (blocks.length >= HTML_IMPORT_MAX_BLOCKS) { truncated = true; return; }
      var tag = el.tagName;
      if (!tag) return;

      if (tag === "IMG") {
        if (!htmlImportIsSpacerImage(el)) push(htmlImportImageData(el, null));
        return;
      }
      if (/^H[1-6]$/.test(tag)) {
        var headingHTML = htmlImportStyledInnerHTML(el);
        if (headingHTML) push({ type: "header", text: headingHTML });
        return;
      }
      if (tag === "A" && htmlImportLooksLikeButton(el)) {
        var btn = htmlImportButtonData(el, null);
        if (btn.text) push(btn);
        return;
      }

      var soleChild = htmlImportElementChildren(el);
      if (soleChild.length === 1 && soleChild[0].tagName === "A" && htmlImportLooksLikeButton(soleChild[0])) {
        var wrapped = htmlImportButtonData(soleChild[0], null);
        if (wrapped.text) push(wrapped);
        return;
      }

      if (htmlImportIsInlineOnly(el)) {
        var text = htmlImportStyledInnerHTML(el);
        if (text.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, "").trim()) push({ type: "text", text: text });
        return;
      }
      htmlImportElementChildren(el).forEach(walk);
    }

    walk(root);
    return { blocks: blocks, truncated: truncated };
  }

  // ---------------------------------------------------------------------
  // Strategy 2: generic table-based emails (hand-built or exported from
  // tools other than the Beefree pattern). Handles the usual shape: one
  // centered container table whose rows are the sections, sections that
  // are plain content or inset "cards" (background + rounded corners),
  // rows of side-by-side cells, buttons and images. Anything too intricate
  // to model as blocks (nested lists, date badges…) is kept as a custom
  // HTML chunk inside a text block, so it still looks right.
  // ---------------------------------------------------------------------

  function htmlImportColor(v) {
    if (!v) return "";
    var m = /(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black|red|blue|green|yellow|orange|purple|pink|gray|grey)\b)/i.exec(v);
    return m ? m[1] : "";
  }

  function htmlImportBg(el) {
    if (!el || !el.getAttribute) return "";
    var c = htmlImportColor(htmlImportStyleProp(el, "background-color")) ||
      htmlImportColor(htmlImportStyleProp(el, "background")) ||
      htmlImportColor(el.getAttribute("bgcolor") || "");
    if (!c || /^transparent$/i.test(c) || isTransparent(c)) return "";
    return toHex(c);
  }

  // [top, right, bottom, left] in px, from padding / padding-* declarations.
  function htmlImportPad(el, prop) {
    prop = prop || "padding";
    var sides = [0, 0, 0, 0];
    if (!el || !el.getAttribute) return sides;
    var style = el.getAttribute("style") || "";
    var sh = new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)", "i").exec(style);
    if (sh) {
      var v = sh[1].trim().split(/\s+/).map(function (x) { return parseFloat(x) || 0; });
      if (v.length === 1) sides = [v[0], v[0], v[0], v[0]];
      else if (v.length === 2) sides = [v[0], v[1], v[0], v[1]];
      else if (v.length === 3) sides = [v[0], v[1], v[2], v[1]];
      else if (v.length >= 4) sides = v.slice(0, 4);
    }
    [["top", 0], ["right", 1], ["bottom", 2], ["left", 3]].forEach(function (s) {
      var m = new RegExp("(?:^|;)\\s*" + prop + "-" + s[0] + "\\s*:\\s*(-?[\\d.]+)px", "i").exec(style);
      if (m) sides[s[1]] = parseFloat(m[1]);
    });
    return sides.map(function (n) { return Math.max(0, Math.round(n)); });
  }

  function htmlImportBorder(el) {
    var b = htmlImportStyleProp(el, "border");
    var m = /([\d.]+)px\s+(solid|dashed|dotted)\s+(\S+)/i.exec(b || "");
    if (!m) return null;
    return { style: m[2].toLowerCase(), width: Math.round(parseFloat(m[1])), color: toHex(m[3]) };
  }

  // Alignment set on the element or its ancestors — but only up to `stopAt` (the
  // section/card cell being imported), so the outer centering cells don't centre the text.
  function htmlImportAlign(el, stopAt) {
    for (var n = el; n && n.getAttribute; n = n.parentElement) {
      var a = (n.getAttribute("align") || "").toLowerCase();
      if (a === "left" || a === "center" || a === "right") return a;
      var t = htmlImportStyleProp(n, "text-align").toLowerCase();
      if (t === "left" || t === "center" || t === "right") return t;
      if (stopAt && n === stopAt) break;
    }
    return "";
  }

  function htmlImportIsHidden(el) {
    var s = (el.getAttribute && el.getAttribute("style") || "").toLowerCase().replace(/\s+/g, "");
    return /display:none/.test(s) || /max-height:0/.test(s) || /mso-hide:all/.test(s) || el.hidden === true;
  }

  function htmlImportKids(el) {
    return Array.prototype.filter.call(el.children, function (c) {
      return !/^(SCRIPT|STYLE|LINK|META|TITLE|HEAD)$/.test(c.tagName) && !htmlImportIsHidden(c);
    });
  }

  function htmlImportRowsOf(table) {
    var out = [];
    Array.prototype.forEach.call(table.children, function (sec) {
      if (sec.tagName === "TR") out.push(sec);
      else if (/^(TBODY|THEAD|TFOOT)$/.test(sec.tagName)) Array.prototype.forEach.call(sec.children, function (tr) { if (tr.tagName === "TR") out.push(tr); });
    });
    return out;
  }

  function htmlImportCellsOf(tr) {
    return Array.prototype.filter.call(tr.children, function (c) { return c.tagName === "TD" || c.tagName === "TH"; });
  }

  function htmlImportHasVisual(el) {
    return !!(htmlImportBg(el) || (el.querySelector && el.querySelector("[bgcolor], [style*='background']")));
  }

  function htmlImportHasContent(el) {
    if (el.querySelector && el.querySelector("img, a[href], h1, h2, h3, h4, h5, h6, hr")) return true;
    return (el.textContent || "").replace(/[\s ]+/g, "") !== "";
  }

  function htmlImportInherited(node, root) {
    // Typography set on ancestor cells (e.g. font-family on the <td>) that the
    // content inherits but doesn't repeat itself.
    var out = {};
    for (var n = node; n && n !== root.parentElement && n.getAttribute; n = n.parentElement) {
      ["font-family", "color", "font-size", "line-height", "font-weight", "letter-spacing"].forEach(function (p) {
        if (!out[p]) { var v = htmlImportStyleProp(n, p); if (v) out[p] = v; }
      });
      if (n.tagName === "BODY") break;
    }
    // Headers default to centred in this editor, so say "left" when the source doesn't centre.
    out["text-align"] = htmlImportAlign(node, root) || "left";
    return out;
  }

  function htmlImportDecls(map) {
    return Object.keys(map).map(function (k) { return k + ":" + map[k]; }).join(";");
  }

  function htmlImportMargins(el) {
    var m = htmlImportPad(el, "margin");
    return m;
  }

  function htmlImportButtonFromTable(table, stopAt) {
    var rows = htmlImportRowsOf(table);
    if (rows.length !== 1) return null;
    var cells = htmlImportCellsOf(rows[0]);
    if (cells.length !== 1) return null;
    var td = cells[0];
    var a = td.querySelector("a[href]");
    if (!a) return null;
    var text = (a.textContent || "").replace(/\s+/g, " ").trim();
    var plain = (td.textContent || "").replace(/\s+/g, " ").trim();
    if (!text || plain !== text) return null;
    var bg = htmlImportBg(td) || htmlImportBg(a);
    if (!bg) return null;
    var data = {
      type: "cta", text: a.innerHTML.trim(), href: a.getAttribute("href") || "#",
      bgColor: bg, textColor: toHex(htmlImportColor(htmlImportStyleProp(a, "color")) || "#ffffff"),
      align: htmlImportAlign(table, stopAt) || "center",
      radius: htmlImportPx(htmlImportStyleProp(td, "border-radius")) || htmlImportPx(htmlImportStyleProp(a, "border-radius")) || 0
    };
    return data;
  }

  // Turns the content of one cell into blocks (headings, text, images, buttons,
  // dividers, spacers). Complex nested tables become custom-HTML text blocks.
  function htmlImportBlocksFromCell(cell, rootCell) {
    var blocks = [];
    var inline = [];   // pending inline nodes (text, <a>, <span>, <br>…) forming a paragraph

    function vpad(el) {
      var m = htmlImportMargins(el);
      return [m[0], 0, m[2], 0];
    }
    function setPad(block, sides) {
      if (sides.some(function (n) { return n > 0; })) {
        block.padding = sides.join(" ");
        block.paddingMode = "sides";
      } else {
        block.padding = 0;
        block.paddingMode = "uniform";
      }
    }
    function flushInline() {
      if (!inline.length) return;
      var holder = document.createElement("div");
      inline.forEach(function (n) { holder.appendChild(n.cloneNode(true)); });
      inline = [];
      var html = holder.innerHTML.trim();
      if (!html.replace(/<br\s*\/?>|&nbsp;|\s/gi, "")) return;
      var decls = htmlImportDecls(htmlImportInherited(cell, rootCell));
      var b = { type: "text", text: '<span class="eb-style" style="display:block;' + decls + '">' + html + "</span>" };
      setPad(b, [0, 0, 0, 0]);
      blocks.push(b);
    }
    function pushTextBlocks(els) {
      // consecutive paragraph-ish elements share one text block, keeping each one's own markup
      var html = els.map(function (e) { return e.outerHTML; }).join("");
      var decls = htmlImportDecls(htmlImportInherited(els[0], rootCell));
      var b = { type: "text", text: '<span class="eb-style" style="display:block;' + decls + '">' + html + "</span>" };
      setPad(b, [0, 0, 0, 0]);
      blocks.push(b);
    }

    var paraRun = [];
    function flushParas() { if (paraRun.length) { pushTextBlocks(paraRun); paraRun = []; } }

    function visit(node) {
      if (node.nodeType === 3) {
        if (node.nodeValue.replace(/[\s ]+/g, "")) { flushParas(); inline.push(node); }
        return;
      }
      if (node.nodeType !== 1) return;
      if (htmlImportIsHidden(node)) return;
      var tag = node.tagName;

      if (/^(SCRIPT|STYLE|LINK|META)$/.test(tag)) return;

      if (/^H[1-6]$/.test(tag)) {
        flushInline(); flushParas();
        var inh = htmlImportInherited(node.parentElement || node, rootCell);
        var own = {};
        ["color", "text-align", "font-size", "font-weight", "letter-spacing", "line-height", "font-family"].forEach(function (p) {
          var v = htmlImportStyleProp(node, p); if (v) own[p] = v;
        });
        var merged = Object.assign({}, inh, own);
        var hb = { type: "header", text: '<span class="eb-style" style="display:block;' + htmlImportDecls(merged) + '">' + node.innerHTML.trim() + "</span>" };
        setPad(hb, vpad(node));
        if (node.textContent.trim()) blocks.push(hb);
        return;
      }
      if (tag === "IMG") {
        flushInline(); flushParas();
        if (htmlImportIsSpacerImage(node)) return;
        var img = htmlImportImageData(node, null);
        var styleW = htmlImportStyleProp(node, "width");
        var maxW = htmlImportPx(htmlImportStyleProp(node, "max-width"));
        var attrW = parseInt(node.getAttribute("width") || "", 10);
        img.width = /%/.test(styleW) ? (maxW || 0) : (maxW || (isNaN(attrW) ? 0 : attrW));
        img.align = htmlImportAlign(node.parentElement || node, rootCell) || "left";
        if (/%/.test(styleW) && !maxW) img.width = 0;
        setPad(img, [0, 0, 0, 0]);
        blocks.push(img);
        return;
      }
      if (tag === "HR") {
        flushInline(); flushParas();
        blocks.push({ type: "divider", color: toHex(htmlImportColor(htmlImportStyleProp(node, "border-top") || htmlImportStyleProp(node, "border-color")) || "#d1d5db") });
        return;
      }
      if (tag === "A") {
        if (htmlImportLooksLikeButton(node)) {
          flushInline(); flushParas();
          var ab = htmlImportButtonData(node, null);
          if (ab.text) { setPad(ab, [0, 0, 0, 0]); blocks.push(ab); }
          return;
        }
        flushParas(); inline.push(node); return;
      }
      if (/^(SPAN|B|STRONG|I|EM|U|SMALL|SUB|SUP|FONT|MARK|BR)$/.test(tag)) { flushParas(); inline.push(node); return; }
      if (tag === "P" || tag === "UL" || tag === "OL" || tag === "BLOCKQUOTE") {
        flushInline();
        if (node.textContent.replace(/[\s ]+/g, "") || node.querySelector("img")) {
          // paragraphs holding only an image: handle as image
          if (tag === "P" && node.children.length === 1 && node.children[0].tagName === "IMG" && !node.textContent.trim()) { flushParas(); visit(node.children[0]); return; }
          paraRun.push(node);
        }
        return;
      }
      if (tag === "TABLE") {
        flushInline(); flushParas();
        var btn = htmlImportButtonFromTable(node, rootCell);
        if (btn) { setPad(btn, [0, 0, 0, 0]); blocks.push(btn); return; }
        var trs = htmlImportRowsOf(node);
        var simple = trs.length === 1 && htmlImportCellsOf(trs[0]).length === 1 && !htmlImportBg(node) && !htmlImportBg(htmlImportCellsOf(trs[0])[0]);
        if (simple) { Array.prototype.forEach.call(htmlImportCellsOf(trs[0])[0].childNodes, visit); return; }
        if (!htmlImportHasContent(node)) {
          // coloured/empty band inside a column → spacer
          var hh = parseInt(node.getAttribute("height") || "", 10);
          if (!isNaN(hh) && hh > 0) blocks.push({ type: "spacer", height: hh });
          return;
        }
        // Too intricate to model as separate blocks: keep the original markup.
        var keep = { type: "text", text: '<span class="eb-style" style="display:block;">' + node.outerHTML + "</span>" };
        setPad(keep, [0, 0, 0, 0]);
        blocks.push(keep);
        return;
      }
      if (tag === "DIV" || tag === "CENTER" || tag === "SECTION" || tag === "TD" || tag === "TR" || tag === "TBODY") {
        // inline-only divs are paragraphs; others are wrappers
        if (tag === "DIV" && htmlImportIsInlineOnly(node) && !node.querySelector("img")) {
          if (node.textContent.replace(/[\s ]+/g, "")) { flushInline(); paraRun.push(node); }
          return;
        }
        flushInline(); flushParas();
        Array.prototype.forEach.call(node.childNodes, visit);
        return;
      }
      // anything else: keep as markup
      flushParas(); inline.push(node);
    }

    Array.prototype.forEach.call(cell.childNodes, visit);
    flushInline(); flushParas();
    // Fold the cell's own top/bottom padding into spacing on the first / last block.
    return blocks;
  }

  function htmlImportWidthShare(cell, count, total) {
    var raw = cell.getAttribute("width") || htmlImportStyleProp(cell, "width") || "";
    var pct = /([\d.]+)%/.exec(raw);
    var px = /([\d.]+)(?:px)?$/.exec(raw);
    var share = null;
    if (pct) share = parseFloat(pct[1]) / 100;
    else if (px && total) share = parseFloat(px[1]) / total;
    return share;
  }

  function htmlImportParseTables(doc, root) {
    var truncated = false;
    var bodyBg = htmlImportBg(doc.body) || "";
    var contentBg = "";
    var contentWidth = 0;
    var cur = root;
    var sections = null;
    var guard = 0;

    // Walk down through single-child wrappers (outer table / centering cell /
    // div) until we reach the element whose children are the email's sections.
    while (cur && guard++ < 14) {
      var kids = htmlImportKids(cur);
      if (cur.tagName === "TABLE") {
        var trs = htmlImportRowsOf(cur);
        var w = parseInt(cur.getAttribute("width") || "", 10) || htmlImportPx(htmlImportStyleProp(cur, "width")) || htmlImportPx(htmlImportStyleProp(cur, "max-width")) || 0;
        var bg = htmlImportBg(cur);
        if (trs.length >= 2) {
          if (w && w >= 320 && w <= 900) contentWidth = w;
          if (bg) contentBg = bg;
          sections = trs;
          break;
        }
        if (trs.length === 1) {
          var cells = htmlImportCellsOf(trs[0]);
          if (cells.length === 1) {
            if (w && w >= 320 && w <= 900) contentWidth = w;
            if (bg) { if (!bodyBg) bodyBg = bg; else contentBg = bg; }
            var cbg = htmlImportBg(cells[0]);
            if (cbg) { if (!bodyBg) bodyBg = cbg; else if (!contentBg) contentBg = cbg; }
            cur = cells[0];
            continue;
          }
          sections = trs;
          break;
        }
        break;
      }
      if (kids.length === 1) {
        var kbg = htmlImportBg(cur);
        if (kbg && !bodyBg && cur !== root) bodyBg = kbg;
        cur = kids[0];
        continue;
      }
      // several element children: each is a section
      sections = kids;
      break;
    }
    if (!sections || sections.length < 2) return null;

    var rows = [];
    var contentBgOfDoc = contentBg;

    // One editor row from a list of cells (side by side).
    function makeRow(cells, opts) {
      opts = opts || {};
      var total = 0;
      var shares = cells.map(function (c) { return htmlImportWidthShare(c, cells.length, contentWidth || 600); });
      var anyShare = shares.some(function (s) { return s != null; });
      var widths;
      if (anyShare) {
        var known = shares.reduce(function (a, s) { return a + (s || 0); }, 0);
        var unknown = shares.filter(function (s) { return s == null; }).length;
        widths = shares.map(function (s) { return Math.max(1, Math.round((s != null ? s : Math.max(0, 1 - known) / Math.max(1, unknown)) * 12)); });
      } else {
        widths = equalWidths(cells.length);
      }
      var sum = widths.reduce(function (a, b) { return a + b; }, 0);
      if (sum !== 12) widths[widths.length - 1] = Math.max(1, widths[widths.length - 1] + (12 - sum));

      var columns = cells.map(function (cell, i) {
        var cellPad = htmlImportPad(cell);
        var card = null;      // a single visual card table inside the cell
        var inner = cell;
        var kids = htmlImportKids(cell).filter(function (k) { return htmlImportHasContent(k) || htmlImportHasVisual(k); });
        if (!opts.noInnerCard && kids.length === 1 && kids[0].tagName === "TABLE") {
          var t = kids[0], trs = htmlImportRowsOf(t);
          var tbg = htmlImportBg(t), tcells = trs.length === 1 ? htmlImportCellsOf(trs[0]) : [];
          var radius = htmlImportPx(htmlImportStyleProp(t, "border-radius"));
          var tb = htmlImportBorder(t);
          if (tcells.length === 1 && (tbg || radius || tb || htmlImportBg(tcells[0]))) {
            card = { bg: tbg || htmlImportBg(tcells[0]), radius: radius || htmlImportPx(htmlImportStyleProp(tcells[0], "border-radius")) || 0, border: tb || htmlImportBorder(tcells[0]), pad: htmlImportPad(tcells[0]) };
            inner = tcells[0];
          } else if (trs.length > 1 && (tbg || radius || tb)) {
            // multi-row card: keep its rows as blocks inside one styled column
            card = { bg: tbg, radius: radius || 0, border: tb, pad: [0, 0, 0, 0] };
            inner = t;
          }
        }
        var bg = htmlImportBg(cell);
        var cfg = { width: widths[i], padding: 0 };
        var padSides;
        if (card) {
          if (card.bg) cfg.bgColor = card.bg;
          if (card.radius) cfg.cornerRadius = card.radius;
          if (card.border) { cfg.borderStyle = card.border.style; cfg.borderWidth = card.border.width; cfg.borderColor = card.border.color; }
          padSides = card.pad;
        } else {
          if (bg) cfg.bgColor = bg;
          else if (opts.forceBg) cfg.bgColor = opts.forceBg;
          var rd = htmlImportPx(htmlImportStyleProp(cell, "border-radius"));
          if (rd) cfg.cornerRadius = rd;
          padSides = cellPad;
        }
        cfg.padding = padCfg(padSides);
        var blocks = htmlImportBlocksFromCell(inner, inner);
        if (!blocks.length) {
          var h = parseInt(cell.getAttribute("height") || "", 10) || parseInt((htmlImportStyleProp(cell, "height") || "").replace(/px/, ""), 10);
          if (!isNaN(h) && h > 0 && cfg.bgColor) { blocks.push({ type: "spacer", height: h }); cfg.padding = 0; }
        }
        // the cell padding that sat outside a card becomes the gap between columns
        return { config: cfg, elements: blocks, outerPad: card ? cellPad : [0, 0, 0, 0] };
      });

      var gap = 0;
      if (columns.length > 1) {
        gap = Math.max(0, (columns[0].outerPad[1] || 0) + (columns[1].outerPad[3] || 0));
      }
      var firstOuter = columns[0].outerPad, lastOuter = columns[columns.length - 1].outerPad;
      var inset = [
        Math.max.apply(null, columns.map(function (c) { return c.outerPad[0]; })),
        lastOuter[1] || 0,
        Math.max.apply(null, columns.map(function (c) { return c.outerPad[2]; })),
        firstOuter[3] || 0
      ];
      return { columns: columns.map(function (c) { return { config: c.config, elements: c.elements }; }), gap: gap, inset: inset };
    }

    // Rows of a card table, flattened through plain wrapper tables:
    // { cells: [...] } for side-by-side cells, { cell } for a single cell.
    function flattenCardRows(table, out) {
      htmlImportRowsOf(table).forEach(function (tr) {
        var cells = htmlImportCellsOf(tr);
        if (!cells.length) return;
        if (cells.length >= 2) { out.push({ cells: cells }); return; }
        var cell = cells[0];
        var kids = htmlImportKids(cell).filter(function (k) { return htmlImportHasContent(k) || htmlImportHasVisual(k); });
        if (kids.length === 1 && kids[0].tagName === "TABLE" && !htmlImportBg(kids[0]) &&
            !htmlImportPx(htmlImportStyleProp(kids[0], "border-radius")) && !htmlImportButtonFromTable(kids[0]) &&
            htmlImportRowsOf(kids[0]).length >= 1) {
          flattenCardRows(kids[0], out);
          return;
        }
        if (htmlImportHasContent(cell) || htmlImportBg(cell)) out.push({ cell: cell });
      });
      return out;
    }

    // An inset card (background / rounded corners / border) inside a section.
    function emitCard(card, sectionCell, secBg) {
      var items = flattenCardRows(card, []);
      if (!items.length) return;
      var secPad = htmlImportPad(sectionCell);
      var cardBg = htmlImportBg(card);
      var radius = htmlImportPx(htmlImportStyleProp(card, "border-radius")) || 0;
      var border = htmlImportBorder(card);
      items.forEach(function (it, i) {
        if (rows.length >= HTML_IMPORT_MAX_ROWS) { truncated = true; return; }
        var first = i === 0, last = i === items.length - 1;
        var inset = [first ? secPad[0] : 0, secPad[1], last ? secPad[2] : 0, secPad[3]];
        var built;
        if (it.cells) {
          built = makeRow(it.cells, { forceBg: cardBg, noInnerCard: true });
        } else {
          built = makeRow([it.cell], { forceBg: cardBg, noInnerCard: true });
          if (items.length === 1) {
            var c = built.columns[0].config;
            if (radius) c.cornerRadius = radius;
            if (border) { c.borderStyle = border.style; c.borderWidth = border.width; c.borderColor = border.color; }
          }
        }
        var rowCfg = { contentBgColor: secBg || "", stackMobile: true };
        if (inset.some(function (n) { return n > 0; })) rowCfg.contentPadding = padCfg(inset);
        rows.push({ config: rowCfg, columns: built.columns });
      });
    }

    function padCfg(sides) {
      if (!sides) return 0;
      return sides.every(function (n) { return n === sides[0]; }) ? sides[0] : sides.join(" ");
    }

    function addRows(cells, secCell, bandBg) {
      if (rows.length >= HTML_IMPORT_MAX_ROWS) { truncated = true; return; }
      var built = makeRow(cells, null);
      var rowCfg = {};
      var secBg = bandBg || "";
      rowCfg.contentBgColor = secBg ? secBg : "";
      if (built.gap) rowCfg.gap = built.gap;
      var secPad = secCell ? htmlImportPad(secCell) : [0, 0, 0, 0];
      var inset = [secPad[0] + built.inset[0], secPad[1] + built.inset[1], secPad[2] + built.inset[2], secPad[3] + built.inset[3]];
      var hasCard = built.columns.some(function (c) { return c.config.bgColor || c.config.cornerRadius || c.config.borderStyle; });
      if (cells.length === 1 || hasCard || built.gap || inset.some(function (n) { return n > 0; })) {
        if (hasCard || built.gap) rowCfg.contentPadding = padCfg(inset);
        else {
          // plain content: the section padding belongs to the column itself
          built.columns.forEach(function (c) {
            var p = typeof c.config.padding === "string" ? c.config.padding.split(" ").map(Number) : [c.config.padding, c.config.padding, c.config.padding, c.config.padding];
            c.config.padding = padCfg([p[0] + inset[0], p[1] + inset[1], p[2] + inset[2], p[3] + inset[3]]);
          });
        }
      }
      rowCfg.stackMobile = true;
      rows.push({ config: rowCfg, columns: built.columns });
    }

    // Emit a section (a <tr>, or any element) as one or more editor rows.
    function emitSection(sec) {
      var cells;
      var secCell = null;
      if (sec.tagName === "TR") {
        cells = htmlImportCellsOf(sec);
        if (!cells.length) return;
        if (cells.length === 1) { secCell = cells[0]; }
      } else {
        secCell = sec;
        cells = [sec];
      }
      if (cells.length > 1) { addRows(cells, null, htmlImportBg(sec)); return; }

      var cell = cells[0];
      if (!htmlImportHasContent(cell) && !htmlImportHasVisual(cell)) return;
      var secBg = htmlImportBg(cell);

      // A section whose only content is a row of side-by-side cells → real columns;
      // one visual card → a styled column (or several rows, if the card has parts).
      var kids = htmlImportKids(cell).filter(function (k) { return htmlImportHasContent(k) || htmlImportHasVisual(k); });
      var tableKid = kids.length === 1 && kids[0].tagName === "TABLE" ? kids[0] : null;
      if (tableKid && !htmlImportButtonFromTable(tableKid)) {
        var trs = htmlImportRowsOf(tableKid);
        var tcells = trs.length === 1 ? htmlImportCellsOf(trs[0]) : [];
        var visual = htmlImportBg(tableKid) || htmlImportPx(htmlImportStyleProp(tableKid, "border-radius")) || htmlImportBorder(tableKid);
        if (tcells.length >= 2 && !visual) {
          addRows(tcells, cell, secBg);
          return;
        }
        if (visual) {
          emitCard(tableKid, cell, secBg);
          return;
        }
      }
      // plain section: its blocks, in one full-width column, padded like the cell
      var blocks = htmlImportBlocksFromCell(cell, cell);
      if (!blocks.length) {
        var h = parseInt(cell.getAttribute("height") || "", 10);
        if (secBg && !isNaN(h) && h > 0) blocks.push({ type: "spacer", height: h });
        else return;
      }
      var pad2 = htmlImportPad(cell);
      var rowCfg2 = { contentBgColor: secBg || "", stackMobile: true };
      rows.push({ config: rowCfg2, columns: [{ config: { width: 12, padding: padCfg(pad2), bgColor: "" }, elements: blocks }] });
    }

    sections.forEach(function (sec) {
      if (htmlImportIsHidden(sec)) return;
      emitSection(sec);
    });
    if (!rows.length) return null;

    var cfg = Object.assign({}, DOC_DEFAULTS);
    if (bodyBg) cfg.bodyBgColor = bodyBg;
    cfg.contentBgColor = contentBgOfDoc || "#ffffff";
    if (contentWidth) cfg.contentWidth = contentWidth;
    var lang = doc.documentElement ? (doc.documentElement.getAttribute("lang") || "") : "";
    if (lang) cfg.language = lang.toLowerCase().split("-")[0];
    return { rows: rows, truncated: truncated, document: cfg };
  }

  // Google Fonts named by <link> tags in the pasted HTML become selectable
  // (and are re-linked on export).
  function htmlImportRegisterFonts(doc) {
    Array.prototype.forEach.call(doc.querySelectorAll("link[href*='fonts.googleapis.com']"), function (l) {
      var m = /family=([^&:]+)/.exec(l.getAttribute("href") || "");
      if (!m) return;
      var name = decodeURIComponent(m[1]).replace(/\+/g, " ");
      if (!googleFontByName(name)) GOOGLE_FONTS.push({ name: name, serif: false });
    });
  }

  function parseHTMLToBlocks(htmlString) {
    var doc = new DOMParser().parseFromString(htmlString, "text/html");
    var root = doc.body || doc.documentElement;

    var structured = htmlImportParseStructured(doc, root);
    if (structured && structured.rows.length) {
      return { rows: structured.rows, document: structured.document, truncated: structured.truncated, mode: "structured" };
    }

    htmlImportRegisterFonts(doc);
    var tabled = htmlImportParseTables(doc, root);
    if (tabled && tabled.rows.length) {
      return { rows: tabled.rows, document: tabled.document, truncated: tabled.truncated, mode: "tables" };
    }

    var flat = htmlImportParseFlat(root);
    var flatRows = flat.blocks.map(function (blockData) {
      return { config: {}, columns: [{ config: { width: 12 }, elements: [blockData] }] };
    });
    return { rows: flatRows, document: htmlImportDocConfig(doc, root), truncated: flat.truncated, mode: "flat" };
  }

  // =======================================================================
  // History (undo / redo) + keyboard shortcuts
  //
  // Snapshot-based: a MutationObserver on the canvas notices any change
  // (structure, config attributes, styles, text) and, after a short
  // debounce, records the whole document as JSON. Undo/redo just reload a
  // snapshot. Typing inside a text field still uses the browser's own
  // character-level undo; ours takes over the moment focus leaves it.
  // =======================================================================

  var suppressHistory = false;
  var historyPast = [];
  var historyFuture = [];
  var historyCurrent = null;
  var historyTimer = null;
  var HISTORY_LIMIT = 100;

  function snapshot() {
    return JSON.stringify({
      document: getDocConfig(),
      rows: Array.prototype.slice.call(canvas.querySelectorAll(".eb-row")).map(rowToData)
    });
  }

  function commitHistory() {
    if (historyTimer) { clearTimeout(historyTimer); historyTimer = null; }
    var s = snapshot();
    if (s === historyCurrent) return;
    if (historyCurrent !== null) {
      historyPast.push(historyCurrent);
      if (historyPast.length > HISTORY_LIMIT) historyPast.shift();
    }
    historyCurrent = s;
    historyFuture = [];
    notifyNativeChanged();
    if (typeof scheduleSizeUpdate === "function") scheduleSizeUpdate();
    if (typeof practiceCheck === "function") practiceCheck();
    if (window.ebUpdatePageMarkers) setTimeout(window.ebUpdatePageMarkers, 0);
  }

  // Tell the native app the document changed (drives autosave and the
  // saved/unsaved indicator). Suppressed while a project is being opened,
  // since that isn't a user edit.
  var suppressChangeNotify = false;
  function notifyNativeChanged() {
    if (suppressChangeNotify) return;
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebChanged) {
        window.webkit.messageHandlers.ebChanged.postMessage("changed");
      }
    } catch (e) { /* not running inside the app */ }
  }

  function scheduleCommit() {
    if (suppressHistory || currentDraggedRow || currentDraggedElement || colResize) return;
    if (historyTimer) clearTimeout(historyTimer);
    historyTimer = setTimeout(commitHistory, 400);
  }

  function restoreSnapshot(s) {
    var data = JSON.parse(s);

    // Undo and redo rebuild the canvas from scratch: every row is thrown
    // away and made again. For the moment the canvas is empty it has no
    // height, so the scroller clamps its position to the top — and nothing
    // puts it back once the rows return. The result is that undoing an edit
    // halfway down a long email throws you back to the masthead, every time.
    // So remember where we were and go back there.
    var wrap = document.querySelector(".eb-canvas-wrap");
    var keepScroll = wrap ? wrap.scrollTop : 0;

    // Remember what was selected, by its position rather than by node,
    // since the node itself is about to be destroyed.
    var keepSel = selectionPath();
    multiReset();   // the picked nodes are about to be destroyed

    suppressHistory = true;
    try {
      clearCanvasInternal();
      setDocConfig(data.document || {});
      (data.rows || []).forEach(function (rowData) { canvas.appendChild(buildRowFromData(rowData)); });
      updateEmptyState();
      ensureFontsLoaded();
    } finally {
      suppressHistory = false;
    }

    if (wrap) {
      restoreScroll(wrap, keepScroll);
      // Pictures settle after their bytes arrive, which changes the height
      // under us; put the position back once more when that has happened.
      requestAnimationFrame(function () { restoreScroll(wrap, keepScroll); });
    }
    applySelectionPath(keepSel);

    historyCurrent = s;
    notifyNativeChanged();
  }

  function restoreScroll(wrap, wanted) {
    var most = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
    wrap.scrollTop = Math.min(wanted, most);
  }

  /// Where the selection is, as a position: which row, which column, which
  /// element. Survives the rebuild that undo performs, as a node could not.
  function selectionPath() {
    // Read `selection` rather than the eb-selected class: selecting an
    // element marks its row with that class too, so the classes alone
    // cannot tell "this element" from "this row".
    if (!selection || !selection.type) return null;
    var el = selection.type === "element" ? selection.element : null;
    var row = selection.type === "row" ? selection.row : null;
    var rows = Array.prototype.slice.call(canvas.querySelectorAll(".eb-row"));
    if (el) {
      var elRow = el.closest(".eb-row");
      var col = el.closest(".eb-column");
      if (!elRow || !col) return null;
      var cols = Array.prototype.slice.call(elRow.querySelectorAll(".eb-column"));
      var siblings = Array.prototype.slice.call(col.querySelectorAll(".eb-element"));
      return { kind: "element", row: rows.indexOf(elRow), col: cols.indexOf(col), el: siblings.indexOf(el) };
    }
    if (row) return { kind: "row", row: rows.indexOf(row) };
    return null;
  }

  function applySelectionPath(path) {
    if (!path) return;
    var rows = canvas.querySelectorAll(".eb-row");
    var row = rows[path.row];
    if (!row) return;
    if (path.kind === "row") { selectRow(row); return; }
    var col = row.querySelectorAll(".eb-column")[path.col];
    if (!col) return;
    var el = col.querySelectorAll(".eb-element")[path.el];
    // Gone, because undoing is what removed it. Selecting the row it lived
    // in keeps the inspector pointed somewhere useful.
    if (!el) { selectRow(row); return; }
    selectElement(el);
  }

  function undo() {
    if (historyTimer) commitHistory();
    if (!historyPast.length) return false;
    var undone = historyCurrent, back = historyPast.pop();
    historyFuture.push(undone);
    restoreSnapshot(back);
    var what = describeChange(back, undone);
    showToast(what ? "Undo: " + what : "Undo");
    return true;
  }

  function redo() {
    if (!historyFuture.length) return false;
    var before = historyCurrent, again = historyFuture.pop();
    historyPast.push(before);
    restoreSnapshot(again);
    var what = describeChange(before, again);
    showToast(what ? "Redo: " + what : "Redo");
    return true;
  }

  new MutationObserver(function () { scheduleCommit(); }).observe(canvas, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "style", "src", "alt", "href",
      "data-config", "data-doc", "data-width", "data-align", "data-href",
      "data-bg-color", "data-text-color", "data-radius", "data-color",
      "data-icons", "data-size", "data-gap"
    ]
  });

  // Drag reorders happen live during dragover; record once the drag ends.
  document.addEventListener("dragend", function () { setTimeout(scheduleCommit, 0); });

  function isTypingTarget(t) {
    return !!(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)));
  }

  function deleteSelected() {
    // in Print view, something that's also in the email is only left off the page
    var delSet = ovrLayer === "print" ? activeSet() : null;
    if (delSet) {
      delSet.forEach(function (r) {
        if (printOnlyRow(r)) { r.remove(); return; }
        var dc = getRowConfig(r);
        dc.print = Object.assign({}, dc.print, { hide: true });
        setRowConfig(r, dc);
      });
      multiSel = [];
      updateEmptyState();
      clearSelection();
      renderHiddenTray();
      updatePageMarkers();
      return true;
    }
    if (ovrLayer === "print" && selection.type === "element" && selection.element && !printOnlyEl(selection.element)) {
      setElMobile(selection.element, "hide", true);
      clearSelection();
      renderHiddenTray();
      return true;
    }
    if (ovrLayer === "print" && selection.type === "row" && selection.row && !printOnlyRow(selection.row)) {
      var hc = getRowConfig(selection.row);
      hc.print = Object.assign({}, hc.print, { hide: true });
      setRowConfig(selection.row, hc);
      clearSelection();
      renderHiddenTray();
      updatePageMarkers();
      return true;
    }
    if (selection.type === "element" && selection.element) {
      var col = selection.element.closest(".eb-column");
      selection.element.remove();
      refreshColumnEmptyHint(col);
      clearSelection();
      return true;
    }
    if (selection.type === "row" && selection.row) {
      selection.row.remove();
      updateEmptyState();
      clearSelection();
      return true;
    }
    return false;
  }

  document.addEventListener("keydown", function (e) {
    var inText = isTypingTarget(e.target);
    var mod = e.metaKey || e.ctrlKey;
    if (mod && !e.altKey && e.key.toLowerCase() === "z") {
      if (inText) return; // native character-level undo while typing
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if (e.key === "Escape") {
      if (inText) e.target.blur();
      if (!popover.hidden) { closePopover(); return; }
      clearSelection();
      return;
    }
    if ((e.key === "Backspace" || e.key === "Delete") && !inText) {
      if (multiActive()) { e.preventDefault(); multiDelete(); return; }
      if (deleteSelected()) e.preventDefault();
      return;
    }
    if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && !inText) {
      if (multiActive()) { e.preventDefault(); multiMove(e.key === "ArrowUp" ? -1 : 1); return; }
      var node = selection.type === "element" ? selection.element : selection.type === "row" ? selection.row : null;
      if (node) {
        e.preventDefault();
        moveNode(node, e.key === "ArrowUp" ? -1 : 1);
        if (selection.type === "row") selectRow(node); else selectElement(node);
      }
    }
    // ⌥⌘A takes every block in the column of the one selected. Not plain
    // ⌘A: clicking a block puts the caret in its text, where ⌘A is
    // WebKit's own select-all-the-words and should stay that way.
    //
    // Matched on e.code, not e.key. Holding Option on a Mac rewrites the
    // character the key produces — ⌥A gives "å", not "a" — so reading
    // e.key here meant the shortcut never fired on the very machines it was
    // written for. e.code names the physical key and ignores the modifier,
    // which is why the style copy/paste shortcuts below already use it.
    if (mod && e.altKey && e.code === "KeyA") {
      var from = selection.type === "element" ? selection.element : null;
      var col = from && from.closest(".eb-column");
      if (col) {
        e.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        blockSel = Array.prototype.slice.call(col.querySelectorAll(".eb-element"));
        multiCommit(from);
      }
    }
  });

  // =======================================================================
  // Public API (called from native Swift)
  // =======================================================================

  // Undo/Redo from the native Edit menu: if the user is typing, defer to
  // the browser's own text undo so Cmd+Z behaves normally in a field.
  window.ebUndo = function () {
    if (isTypingTarget(document.activeElement)) { document.execCommand("undo"); return true; }
    return undo();
  };
  window.ebRedo = function () {
    if (isTypingTarget(document.activeElement)) { document.execCommand("redo"); return true; }
    return redo();
  };

  // =======================================================================
  // Canvas zoom: pinch on the trackpad, ⌘ + scroll, ⌘+ / ⌘− / ⌘0, or the
  // control at the bottom left. Only the email zooms — the side panels stay put.
  // =======================================================================

  (function canvasZoom() {
    var wrap = document.querySelector(".eb-canvas-wrap");
    if (!wrap) return;
    var LEVELS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.2, 1.25, 1.5, 1.75, 2];
    var MIN = 0.4, MAX = 3;
    var z = 1;
    try { z = parseFloat(localStorage.getItem("eb.zoom")) || 1; } catch (e) { /* ignore */ }

    var ctl = document.createElement("div");
    ctl.className = "eb-zoom";
    var minus = document.createElement("button");
    minus.type = "button"; minus.textContent = "−"; minus.title = "Zoom out (⌘−)";
    var label = document.createElement("button");
    label.type = "button"; label.className = "eb-zoom-label"; label.title = "Choose a zoom level";
    var plus = document.createElement("button");
    plus.type = "button"; plus.textContent = "+"; plus.title = "Zoom in (⌘+)";
    ctl.appendChild(minus); ctl.appendChild(label); ctl.appendChild(plus);
    // The zoom control sits under the left rail's list (which scrolls on its
    // own), so it never covers the page or the last rail item.
    var rail = document.querySelector(".eb-rail");
    if (rail) {
      var railList = document.createElement("div");
      railList.className = "eb-rail-scroll";
      while (rail.firstChild) railList.appendChild(rail.firstChild);
      rail.appendChild(railList);
      rail.appendChild(ctl);
    } else document.body.appendChild(ctl);

    var menu = document.createElement("div");
    menu.className = "eb-zoom-menu";
    menu.hidden = true;
    document.body.appendChild(menu);

    // Zoomed in, the email keeps its natural width (and the area scrolls sideways);
    // zoomed out, it never grows wider than the window.
    function refreshWidth() {
      var cv = document.getElementById("eb-canvas");
      if (!cv) return;
      var W = parseFloat(getComputedStyle(cv).maxWidth) || parseFloat(cv.style.maxWidth) || 680;
      // A printed page or a phone is a fixed size: never squeeze it to the
      // window (the area scrolls sideways instead).
      if (cv.classList.contains("eb-print") || cv.classList.contains("eb-mobile") || cv.classList.contains("eb-device-wide")) cv.style.width = W + "px";
      else if (Math.abs(z - 1) < 0.001) cv.style.width = "";
      else if (z > 1) cv.style.width = W + "px";
      else cv.style.width = Math.min(W, Math.max(200, (wrap.clientWidth - 48) / z)) + "px";
    }
    window.ebZoomRefresh = refreshWidth;
    window.addEventListener("resize", refreshWidth);

    // The page is scaled as a picture (see editor.css), so its margins need
    // its real size to give it the right footprint in the scroll area.
    (function trackCanvasSize() {
      var cv = document.getElementById("eb-canvas");
      if (!cv || !window.ResizeObserver) return;
      new ResizeObserver(function () {
        cv.style.setProperty("--eb-cw", cv.offsetWidth + "px");
        cv.style.setProperty("--eb-ch", cv.offsetHeight + "px");
      }).observe(cv);
    })();

    function paint() {
      label.textContent = Math.round(z * 100) + "%";
      wrap.style.setProperty("--eb-zoom", z);
      refreshWidth();
    }

    function apply(next, cx, cy) {
      next = Math.max(MIN, Math.min(MAX, Math.round(next * 100) / 100));
      if (next === z) return;
      // Keep the spot under the pointer (or the middle of the window) in
      // place, measured on the page itself — it's centred, and its width can
      // change with the zoom, so scroll offsets alone drift.
      var rect = wrap.getBoundingClientRect();
      if (cx == null) cx = rect.left + rect.width / 2;
      if (cy == null) cy = rect.top + rect.height / 2;
      var cv = document.getElementById("eb-canvas");
      var r0 = cv ? cv.getBoundingClientRect() : null;
      var px = r0 && r0.width ? (cx - r0.left) / r0.width : 0.5;
      var py = r0 && r0.height ? (cy - r0.top) / r0.height : 0;
      z = next;
      paint();
      if (cv) {
        var r1 = cv.getBoundingClientRect();
        wrap.scrollLeft += r1.left + px * r1.width - cx;
        wrap.scrollTop += r1.top + py * r1.height - cy;
      }
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function () { try { localStorage.setItem("eb.zoom", String(z)); } catch (e) { /* ignore */ } }, 400);
    }
    var saveTimer = null;

    // Pinch and ⌘-scroll: while the gesture is moving, the page is only
    // scaled by the graphics chip (a CSS transform — nothing is laid out
    // again), and the real zoom is applied once, when the gesture pauses.
    var live = null, liveTimer = null;
    function preview(next, cx, cy) {
      next = Math.max(MIN, Math.min(MAX, next));
      var cv = document.getElementById("eb-canvas");
      if (!cv) { apply(next, cx, cy); return; }
      if (!live) {
        var r = cv.getBoundingClientRect();
        // The pointer's spot on the page, measured from the top centre (the
        // page's own scaling origin), in unscaled px.
        live = { z0: z, cx: cx, cy: cy, dx: (cx - r.left) / z - cv.offsetWidth / 2, dy: (cy - r.top) / z };
        cv.style.willChange = "transform";
      }
      live.target = next;
      // Scale around the pointer: shift by however far that spot would move.
      var d = live.z0 - next;
      cv.style.transform = "translate(" + (live.dx * d) + "px, " + (live.dy * d) + "px) scale(" + next + ")";
      label.textContent = Math.round(next * 100) + "%";
      clearTimeout(liveTimer);
      liveTimer = setTimeout(commitLive, 180);
    }
    function commitLive() {
      clearTimeout(liveTimer);
      if (!live) return;
      var l = live;
      live = null;
      var cv = document.getElementById("eb-canvas");
      if (cv) { cv.style.transform = ""; cv.style.willChange = ""; }
      apply(l.target, l.cx, l.cy);
      paint();
    }

    function step(dir, cx, cy) {
      var target = null;
      if (dir > 0) { for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i] > z + 0.001) { target = LEVELS[i]; break; } }
      else { for (var j = LEVELS.length - 1; j >= 0; j--) if (LEVELS[j] < z - 0.001) { target = LEVELS[j]; break; } }
      if (target) apply(target, cx, cy);
    }

    function fitWidth() {
      var canvasEl = document.getElementById("eb-canvas");
      var base = canvasEl ? (parseFloat(getComputedStyle(canvasEl).maxWidth) || 680) : 680;
      apply((wrap.clientWidth - 48) / base);
    }

    window.ebZoom = function (cmd) {
      if (cmd !== undefined) commitLive();
      if (cmd === "in") step(1);
      else if (cmd === "out") step(-1);
      else if (cmd === "reset") apply(1);
      else if (cmd === "fit") fitWidth();
      else if (typeof cmd === "number") apply(cmd);
      return z;
    };

    minus.addEventListener("click", function () { step(-1); });
    plus.addEventListener("click", function () { step(1); });
    label.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!menu.hidden) { menu.hidden = true; return; }
      menu.innerHTML = "";
      LEVELS.slice().reverse().forEach(function (lv) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = (Math.abs(lv - z) < 0.005 ? "✓ " : "") + Math.round(lv * 100) + "%";
        b.addEventListener("click", function () { menu.hidden = true; apply(lv); });
        menu.appendChild(b);
      });
      var fit = document.createElement("button");
      fit.type = "button"; fit.className = "eb-zoom-fit"; fit.textContent = "Fit to width";
      fit.addEventListener("click", function () { menu.hidden = true; fitWidth(); });
      menu.appendChild(fit);
      menu.hidden = false;
      var r = ctl.getBoundingClientRect();
      menu.style.left = r.left + "px";
      menu.style.bottom = (window.innerHeight - r.top + 6) + "px";
    });
    document.addEventListener("click", function () { menu.hidden = true; });

    // Trackpad pinch (WebKit gesture events) and ⌘ / pinch-as-ctrl scrolling.
    var gestureStart = 1;
    document.addEventListener("gesturestart", function (e) { e.preventDefault(); gestureStart = live ? live.target : z; });
    document.addEventListener("gesturechange", function (e) {
      e.preventDefault();
      preview(gestureStart * e.scale, e.clientX, e.clientY);
    });
    document.addEventListener("gestureend", function (e) { e.preventDefault(); commitLive(); });
    wrap.addEventListener("wheel", function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      preview((live ? live.target : z) * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
    }, { passive: false });

    // Keyboard (also wired to the View menu in the app).
    document.addEventListener("keydown", function (e) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (e.key === "+" || e.key === "=") { e.preventDefault(); step(1); }
      else if (e.key === "-" || e.key === "_") { e.preventDefault(); step(-1); }
      else if (e.key === "0") { e.preventDefault(); apply(1); }
    });

    paint();
  })();

  // =======================================================================
  // "Selected text" panel: highlight words in a text/heading block on the
  // canvas and a formatting panel appears at the top of the right-hand
  // inspector — font, size, color, text type, bold/italic/underline,
  // alignment, lists, link, clear — applied to only what's highlighted.
  // =======================================================================

  (function selectedTextPanel() {
    var inspectorEl = document.getElementById("eb-inspector-body").parentNode;
    var tabsEl = document.getElementById("eb-inspector-tabs");
    var panel = document.createElement("div");
    panel.className = "eb-sel-panel";
    panel.hidden = true;
    inspectorEl.insertBefore(panel, tabsEl.nextSibling);

    var lastRange = null;
    var controls = {};

    function textEditableOf(node) {
      var el = node && (node.nodeType === 1 ? node : node.parentElement);
      var ed = el && el.closest && el.closest(".eb-canvas .eb-editable");
      if (!ed) return null;
      var block = ed.closest(".eb-element");
      var type = block && block.dataset.elementType;
      return (type === "header" || type === "text") ? ed : null;
    }

    function selectionInCanvasText() {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
      var r = sel.getRangeAt(0);
      var a = textEditableOf(r.startContainer), b = textEditableOf(r.endContainer);
      if (!a || a !== b) return null;           // one block at a time
      return r;
    }

    function restoreSelection() {
      if (!lastRange) return false;
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(lastRange);
      return true;
    }
    function remember() {
      var sel = window.getSelection();
      if (sel.rangeCount && !sel.isCollapsed) lastRange = sel.getRangeAt(0).cloneRange();
    }
    function fire() {
      var host = lastRange && textEditableOf(lastRange.startContainer);
      if (host) host.dispatchEvent(new Event("input", { bubbles: true }));   // keeps the Content tab box in sync
    }

    // Wrap exactly the highlighted characters in <span style="prop:value">,
    // one text node at a time so it works across bold/links/paragraphs.
    function applyInline(prop, value) {
      if (!restoreSelection()) return;
      var sel = window.getSelection();
      var range = sel.getRangeAt(0);
      var host = textEditableOf(range.startContainer);
      if (!host) return;
      var css = prop.replace(/[A-Z]/g, function (m) { return "-" + m.toLowerCase(); });
      var nodes = [];
      if (range.commonAncestorContainer.nodeType === 3) nodes.push(range.commonAncestorContainer);
      else {
        var walker = document.createTreeWalker(range.commonAncestorContainer, NodeFilter.SHOW_TEXT);
        var n; while ((n = walker.nextNode())) { if (range.intersectsNode(n)) nodes.push(n); }
      }
      var spans = [];
      nodes.forEach(function (node) {
        var start = node === range.startContainer ? range.startOffset : 0;
        var end = node === range.endContainer ? range.endOffset : node.nodeValue.length;
        if (end <= start) return;
        var r = document.createRange();
        r.setStart(node, start);
        r.setEnd(node, end);
        var span = document.createElement("span");
        if (ovrLayer) setTextLayerStyle(span, ovrLayer, LAYER_KEYS[prop], value);
        else span.style.setProperty(css, value);
        r.surroundContents(span);
        spans.push(span);
      });
      if (!spans.length) return;
      var nr = document.createRange();
      nr.setStartBefore(spans[0]);
      nr.setEndAfter(spans[spans.length - 1]);
      sel.removeAllRanges();
      sel.addRange(nr);
      lastRange = nr.cloneRange();
      fire();
      if (prop === "fontFamily") ensureFontsLoaded();
      updateState();
    }

    var LAYER_KEYS = { fontSize: "fs", fontFamily: "ff", color: "c", fontWeight: "fw", fontStyle: "fi", textDecorationLine: "td" };

    // The paragraph holding the highlight (the whole block when it spans
    // several), for alignment.
    function blockOf(node, host) {
      var b = node.closest("p,div,h1,h2,h3,h4,li,blockquote");
      return b && b !== host && host.contains(b) ? b : host;
    }

    // In Mobile / Print view the style and align buttons format the
    // highlighted words for that view only, leaving the shared text alone.
    function layerExec(cmd) {
      var r = lastRange;
      var node = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
      var host = textEditableOf(node);
      if (!host) return true;
      var cs = getComputedStyle(node);
      if (cmd === "bold") { applyInline("fontWeight", parseInt(cs.fontWeight, 10) >= 600 ? "400" : "700"); return true; }
      if (cmd === "italic") { applyInline("fontStyle", cs.fontStyle === "italic" ? "normal" : "italic"); return true; }
      if (cmd === "underline" || cmd === "strikeThrough") {
        var want = cmd === "underline" ? "underline" : "line-through", on = {};
        for (var n = node; n && n !== host.parentNode; n = n.parentElement) {
          getComputedStyle(n).textDecorationLine.split(" ").forEach(function (d) { on[d] = true; });
        }
        on[want] = !on[want];
        var v = ["underline", "line-through"].filter(function (d) { return on[d]; }).join(" ") || "none";
        applyInline("textDecorationLine", v);
        return true;
      }
      var align = { justifyLeft: "left", justifyCenter: "center", justifyRight: "right" }[cmd];
      if (!align) return false;
      var endNode = r.endContainer.nodeType === 1 ? r.endContainer : r.endContainer.parentElement;
      var blk = blockOf(node, host);
      if (blk !== blockOf(endNode, host)) blk = host;
      // the block's own text isn't exported, so whole-block align is the
      // block's mobile / print Align setting
      if (blk === host) { setElMobile(host.closest(".eb-element"), "textAlign", align); renderContentPanel(); }
      else setTextLayerStyle(blk, ovrLayer, "ta", align);
      fire();
      updateState();
      return true;
    }

    function exec(cmd, arg) {
      if (ovrLayer) { if (!lastRange || layerExec(cmd)) return; }
      if (!restoreSelection()) return;
      document.execCommand(cmd, false, arg || null);
      remember();
      fire();
      updateState();
    }

    // ---- UI -------------------------------------------------------------
    var title = document.createElement("div");
    title.className = "eb-sel-title";
    title.innerHTML = '<span>Selected text</span><small>Changes apply only to the words you highlighted</small>';
    panel.appendChild(title);

    function row(label, control) {
      var r = document.createElement("div");
      r.className = "eb-sel-row";
      var l = document.createElement("span");
      l.className = "eb-sel-label";
      l.textContent = label;
      r.appendChild(l);
      r.appendChild(control);
      panel.appendChild(r);
      return r;
    }
    function button(html, titleText, onClick, extraClass) {
      var b = document.createElement("button");
      b.type = "button";
      b.innerHTML = html;
      b.title = titleText;
      b.className = "eb-sel-btn" + (extraClass ? " " + extraClass : "");
      b.addEventListener("mousedown", function (e) { e.preventDefault(); });   // keep the highlight
      b.addEventListener("click", function (e) { e.preventDefault(); onClick(b); });
      return b;
    }
    function group(buttons) {
      var g = document.createElement("div");
      g.className = "eb-sel-group";
      buttons.forEach(function (b) { g.appendChild(b); });
      return g;
    }

    // Text type
    var typeSelect = document.createElement("select");
    typeSelect.className = "eb-select";
    [["p", "Paragraph"], ["h1", "Heading 1"], ["h2", "Heading 2"], ["h3", "Heading 3"], ["h4", "Heading 4"]].forEach(function (o) {
      var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; typeSelect.appendChild(op);
    });
    typeSelect.addEventListener("change", function () {
      if (!restoreSelection()) return;
      var tag = typeSelect.value;
      document.execCommand("formatBlock", false, "<" + tag + ">");
      var sel = window.getSelection();
      var node = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
      var block = node && node.closest && node.closest("h1,h2,h3,h4,p");
      if (block) {
        var sizes = { h1: "32px", h2: "26px", h3: "20px", h4: "17px" };
        block.style.margin = "0 0 10px 0";
        if (sizes[tag]) { block.style.fontSize = sizes[tag]; block.style.fontWeight = "700"; block.style.lineHeight = "1.25"; }
        else { block.style.removeProperty("font-size"); block.style.removeProperty("font-weight"); block.style.removeProperty("line-height"); }
      }
      remember(); fire(); updateState();
    });
    controls.type = typeSelect;
    var typeRow = row("Text type", typeSelect);

    // Font
    var fontSelect = document.createElement("select");
    fontSelect.className = "eb-select";
    function fillFonts() {
      fontSelect.innerHTML = "";
      var d = document.createElement("option"); d.value = ""; d.textContent = "Choose a font…"; fontSelect.appendChild(d);
      var g1 = document.createElement("optgroup"); g1.label = "Shows in every email app";
      SYSTEM_FONTS.forEach(function (f) { var o = document.createElement("option"); o.value = f.name; o.textContent = f.name; g1.appendChild(o); });
      fontSelect.appendChild(g1);
      if (!safeFontsOnly()) {
        webFontGroups().forEach(function (grp) {
          var gx = document.createElement("optgroup"); gx.label = grp.label;
          grp.fonts.forEach(function (f) { var o = document.createElement("option"); o.value = f.name; o.textContent = f.name; gx.appendChild(o); });
          fontSelect.appendChild(gx);
        });
      }
    }
    fillFonts();
    window.ebRefreshFontMenus = fillFonts;
    fontSelect.addEventListener("change", function () {
      if (fontSelect.value) applyInline("fontFamily", fontStackFor(fontSelect.value));
    });
    controls.font = fontSelect;
    row("Font", fontSelect);

    // Size
    var sizeBox = document.createElement("div");
    sizeBox.className = "eb-sel-size";
    var sizeInput = document.createElement("input");
    sizeInput.type = "number"; sizeInput.min = 8; sizeInput.max = 96;
    function bump(delta) {
      var cur = parseInt(sizeInput.value, 10) || 16;
      var next = Math.max(8, Math.min(96, cur + delta));
      sizeInput.value = next;
      applyInline("fontSize", next + "px");
    }
    sizeInput.addEventListener("change", function () {
      var v = parseInt(sizeInput.value, 10);
      if (v >= 8 && v <= 96) applyInline("fontSize", v + "px");
    });
    sizeInput.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); sizeInput.blur(); } });
    sizeBox.appendChild(button("−", "Smaller", function () { bump(-1); }));
    sizeBox.appendChild(sizeInput);
    sizeBox.appendChild(button("+", "Bigger", function () { bump(1); }));
    controls.size = sizeInput;
    row("Size (px)", sizeBox);

    // Color
    var colorBox = document.createElement("div");
    colorBox.className = "eb-sel-color";
    var colorInput = document.createElement("input");
    colorInput.type = "color";
    var colorText = document.createElement("input");
    colorText.type = "text"; colorText.className = "eb-text-input"; colorText.placeholder = "#000000";
    colorInput.addEventListener("input", function () { colorText.value = colorInput.value; applyInline("color", colorInput.value); });
    colorText.addEventListener("change", function () {
      var v = colorText.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) { colorInput.value = v.toLowerCase(); applyInline("color", v); }
    });
    colorBox.appendChild(colorInput); colorBox.appendChild(colorText);
    controls.color = colorInput; controls.colorText = colorText;
    row("Color", colorBox);

    // Style
    var bBold = button("<b>B</b>", "Bold", function () { exec("bold"); });
    var bItalic = button("<i>I</i>", "Italic", function () { exec("italic"); });
    var bUnder = button("<u>U</u>", "Underline", function () { exec("underline"); });
    var bStrike = button("<s>S</s>", "Strikethrough", function () { exec("strikeThrough"); });
    controls.bold = bBold; controls.italic = bItalic; controls.under = bUnder; controls.strike = bStrike;
    row("Style", group([bBold, bItalic, bUnder, bStrike]));

    // Align + lists (these act on the paragraph that holds the highlight)
    row("Align", group([
      button("&#8676;", "Align left", function () { exec("justifyLeft"); }),
      button("&#8596;", "Center", function () { exec("justifyCenter"); }),
      button("&#8677;", "Align right", function () { exec("justifyRight"); })
    ]));
    var listRow = row("List", group([
      button("&bull;", "Bulleted list", function () { exec("insertUnorderedList"); }),
      button("1.", "Numbered list", function () { exec("insertOrderedList"); })
    ]));

    // Spacing — acts on the whole paragraph(s) the highlight sits in, the
    // same way Align does. Line spacing opens up the lines inside a
    // paragraph; the gap moves the paragraph away from the next one.
    function selectedParagraphs() {
      if (!lastRange) return [];
      var host = textEditableOf(lastRange.startContainer);
      if (!host) return [];
      var hit = paragraphBlocks(host).filter(function (b) { return lastRange.intersectsNode(b); });
      if (hit.length) return hit;
      var node = lastRange.startContainer.nodeType === 1 ? lastRange.startContainer : lastRange.startContainer.parentElement;
      var b = blockOf(node, host);
      return b ? [b] : [];
    }
    function hasRealParagraphs() {
      return selectedParagraphs().some(function (b) { return /^(P|LI|UL|OL|BLOCKQUOTE|H[1-6])$/.test(b.tagName); });
    }

    function spacingStepper(input, min, max, step, titles, apply) {
      var box = document.createElement("div");
      box.className = "eb-sel-size";
      input.type = "number"; input.min = min; input.max = max; input.step = step;
      function bumpBy(d) {
        var cur = parseInt(input.value, 10);
        apply(Math.max(min, Math.min(max, (isNaN(cur) ? min : cur) + d)));
      }
      box.appendChild(button("\u2212", titles[0], function () { bumpBy(-step); }));
      box.appendChild(input);
      box.appendChild(button("+", titles[1], function () { bumpBy(step); }));
      input.addEventListener("change", function () {
        var v = parseInt(input.value, 10);
        if (!isNaN(v)) apply(Math.max(min, Math.min(max, v)));
      });
      input.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); input.blur(); } });
      return box;
    }

    var lineInput = document.createElement("input");
    function setLineSpacing(v) {
      lineInput.value = v;
      selectedParagraphs().forEach(function (b) {
        if (ovrLayer) setTextLayerStyle(b, ovrLayer, "lh", v + "%");
        else b.style.lineHeight = v + "%";
      });
      restoreSelection(); fire(); updateState();
    }
    controls.line = lineInput;
    row("Line spacing (%)", spacingStepper(lineInput, 80, 300, 5, ["Tighter lines", "Looser lines"], setLineSpacing));

    var gapInput = document.createElement("input");
    function setGapAfter(v) {
      gapInput.value = v;
      selectedParagraphs().forEach(function (b) {
        if (!/^(P|LI|UL|OL|BLOCKQUOTE|H[1-6])$/.test(b.tagName)) return;
        b.style.marginTop = "0";
        b.style.marginBottom = v + "px";
      });
      restoreSelection(); fire(); updateState();
    }
    controls.gap = gapInput;
    var gapRow = row("Space below (px)", spacingStepper(gapInput, 0, 80, 2, ["Less space below", "More space below"], setGapAfter));

    // Link + clear
    var linkBtn = button("&#128279; Link", "Link the highlighted text", function (b) {
      var range = lastRange;
      var existing = "";
      if (range) {
        var node = range.commonAncestorContainer;
        var a = node.nodeType === 1 ? node.closest("a") : node.parentElement && node.parentElement.closest("a");
        if (a) existing = a.getAttribute("href") || "";
      }
      openPopover(b, "Link URL (leave blank to remove)", existing, function (value) {
        if (!range) return;
        var sel = window.getSelection();
        sel.removeAllRanges(); sel.addRange(range);
        if (value) document.execCommand("createLink", false, value); else document.execCommand("unlink");
        remember(); fire();
      });
    }, "eb-sel-wide eb-edit-link");
    var clearBtn = button("Clear formatting", "Remove formatting from the highlighted text", function () {
      if (ovrLayer) { clearLayerFormatting(); return; }
      restoreSelection();
      document.execCommand("removeFormat");
      document.execCommand("unlink");
      // our own colour/size/font spans aren't removed by removeFormat; unwrap them too
      var sel = window.getSelection();
      if (sel.rangeCount) {
        var host = textEditableOf(sel.getRangeAt(0).startContainer);
        if (host) Array.prototype.forEach.call(host.querySelectorAll("span[style]"), function (sp) {
          if (sp.classList.contains("eb-style") || !sel.getRangeAt(0).intersectsNode(sp)) return;
          sp.style.removeProperty("color"); sp.style.removeProperty("font-size"); sp.style.removeProperty("font-family");
          if (!sp.getAttribute("style")) { while (sp.firstChild) sp.parentNode.insertBefore(sp.firstChild, sp); sp.remove(); }
        });
      }
      remember(); fire(); updateState();
    }, "eb-sel-wide");
    var lc = document.createElement("div");
    lc.className = "eb-sel-group eb-sel-links";
    lc.appendChild(linkBtn); lc.appendChild(clearBtn);
    panel.appendChild(lc);

    // Clear in Mobile / Print view removes only that view's formatting.
    function clearLayerFormatting() {
      if (!restoreSelection()) return;
      var r = lastRange, host = textEditableOf(r.startContainer);
      if (!host) return;
      Array.prototype.forEach.call(host.querySelectorAll("*"), function (n) {
        if (!r.intersectsNode(n)) return;
        clearTextLayerStyles(n, ovrLayer);
        if (n.tagName === "SPAN" && !n.attributes.length) { while (n.firstChild) n.parentNode.insertBefore(n.firstChild, n); n.remove(); }
      });
      remember(); fire(); updateState();
    }

    // ---- state ----------------------------------------------------------
    function hexOf(color) { return toHex(color) || "#000000"; }

    function updateState() {
      if (!lastRange) return;
      // Text type, lists and links change the text itself (every view), so
      // they're only offered in the Desktop view.
      var view = ovrLayer === "print" ? "Print" : ovrLayer ? "Mobile" : "";
      title.querySelector("small").textContent = view
        ? "Changes apply only to the words you highlighted, in the " + view + " view only"
        : "Changes apply only to the words you highlighted";
      typeRow.style.display = listRow.style.display = linkBtn.style.display = view ? "none" : "";
      gapRow.style.display = view || !hasRealParagraphs() ? "none" : "";
      var node = lastRange.startContainer.nodeType === 1 ? lastRange.startContainer : lastRange.startContainer.parentElement;
      if (!node) return;
      var cs = getComputedStyle(node);
      var px = parseFloat(cs.fontSize);
      if (!isNaN(px) && document.activeElement !== sizeInput) sizeInput.value = Math.round(px);
      var hex = hexOf(cs.color);
      if (/^#[0-9a-f]{6}$/i.test(hex)) { colorInput.value = hex.toLowerCase(); if (document.activeElement !== colorText) colorText.value = hex.toLowerCase(); }
      var fam = primaryFamily(cs.fontFamily);
      var match = "";
      SYSTEM_FONTS.concat(GOOGLE_FONTS).forEach(function (f) { if (f.name.toLowerCase() === fam.toLowerCase()) match = f.name; });
      fontSelect.value = match;
      var para = selectedParagraphs()[0];
      if (para) {
        var ps = getComputedStyle(para);
        var lh = parseFloat(ps.lineHeight), pfs = parseFloat(ps.fontSize);
        if (lh && pfs && document.activeElement !== lineInput) lineInput.value = Math.round(lh / pfs * 20) * 5;
        if (document.activeElement !== gapInput) gapInput.value = Math.round(parseFloat(ps.marginBottom) || 0);
      }
      var blk = node.closest && node.closest("h1,h2,h3,h4,p");
      typeSelect.value = blk ? blk.tagName.toLowerCase() : "p";
      if (!/^(p|h1|h2|h3|h4)$/.test(typeSelect.value)) typeSelect.value = "p";
      function on(b, cmd) { try { b.classList.toggle("on", document.queryCommandState(cmd)); } catch (e) { /* ignore */ } }
      var holdingFocus = panel.contains(document.activeElement);
      if (!holdingFocus) { on(bBold, "bold"); on(bItalic, "italic"); on(bUnder, "underline"); on(bStrike, "strikeThrough"); }
    }

    var pending = false;
    function refresh() {
      pending = false;
      if (panel.contains(document.activeElement)) return;      // working in the panel: leave it be
      var r = selectionInCanvasText();
      if (!r) { panel.hidden = true; return; }
      lastRange = r.cloneRange();
      panel.hidden = false;
      updateState();
    }
    document.addEventListener("selectionchange", function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(refresh);
    });
    // Clicking anywhere that isn't the canvas text or this panel puts the normal inspector back.
    document.addEventListener("mousedown", function (e) {
      var t = e.target;
      if (panel.contains(t) || (t.closest && t.closest(".eb-popover"))) return;
      if (!(t.closest && t.closest(".eb-canvas .eb-editable"))) panel.hidden = true;
    }, true);
  })();

  // =======================================================================
  // Saved rows: reusable rows shared with the team (stored by the native app
  // as one file each in the team folder; localStorage when run in a browser).
  // =======================================================================

  var savedRows = [];
  var savedRowsEl = null;            // the list currently shown in the Rows tab
  var savedRowsShown = "";
  var lastSavedListAt = 0;
  var savedRowsInfo = null;          // { shared: bool, path: string } from the native app

  window.ebSavedRowsInfo = function (shared, path) {
    var changed = !savedRowsInfo || savedRowsInfo.shared !== shared;
    savedRowsInfo = { shared: !!shared, path: path || "" };
    if (changed) renderSavedRows();
    return true;
  };

  // Footer under the list: is this set shared with the team, plus a refresh link.
  function savedRowsNote() {
    var note = document.createElement("div");
    note.className = "eb-saved-note";
    if (savedRowsInfo && !savedRowsInfo.shared) {
      note.classList.add("warn");
      note.appendChild(document.createTextNode("Not shared: no team folder is set on this Mac, so these stay here. Use the Team button to choose the shared folder. "));
    } else if (savedRowsInfo) {
      note.appendChild(document.createTextNode("Shared with your team. "));
    }
    var refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "eb-saved-refresh";
    refresh.textContent = "↻ Refresh";
    refresh.addEventListener("click", function (e) { e.stopPropagation(); postSaved({ op: "list" }); });
    note.appendChild(refresh);
    return note;
  }

  function postSaved(msg) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebSavedRows) {
        window.webkit.messageHandlers.ebSavedRows.postMessage(JSON.stringify(msg));
        return true;
      }
    } catch (e) { /* not in the app */ }
    return false;
  }

  function persistSavedLocal() {
    try { localStorage.setItem("eb.savedRows", JSON.stringify(savedRows)); } catch (e) { /* ignore */ }
  }

  window.ebSetSavedRows = function (json) {
    var next;
    try { next = typeof json === "string" ? JSON.parse(json) : json; } catch (e) { return false; }
    if (!Array.isArray(next)) next = [];
    var sig = JSON.stringify(next);
    if (sig === JSON.stringify(savedRows)) return true;   // nothing new: don't redraw
    savedRows = next;
    renderSavedRows();
    return true;
  };

  function newSavedId() {
    return "sr" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function saveRowForReuse(row, anchor) {
    openPopover(anchor, "Name this saved row", "", function (name) {
      if (!name) return;
      var item = { id: newSavedId(), name: name, createdAt: new Date().toISOString(), row: rowToData(row) };
      if (savedFilter !== "*" && savedFilter !== "") item.category = savedFilter;
      savedRows.push(item);
      renderSavedRows();
      if (!postSaved({ op: "save", item: item })) persistSavedLocal();
    });
  }

  function insertSavedRow(item) {
    var node = buildRowFromData(JSON.parse(JSON.stringify(item.row)));
    var after = selection.row && selection.row.isConnected ? selection.row : null;
    if (after) after.parentNode.insertBefore(node, after.nextSibling);
    else canvas.appendChild(node);
    updateEmptyState();
    ensureFontsLoaded();
    selectRow(node);
    node.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function savedThumb(item) {
    var box = document.createElement("div");
    box.className = "eb-saved-thumb";
    var inner = document.createElement("div");
    inner.className = "eb-saved-thumb-inner";
    try { inner.appendChild(buildRowFromData(JSON.parse(JSON.stringify(item.row)))); } catch (e) { /* show blank */ }
    box.appendChild(inner);
    function fit() {
      var scale = box.clientWidth / 640 || 0.23;
      inner.style.transform = "scale(" + scale + ")";
      box.style.height = Math.max(24, Math.min(120, inner.offsetHeight * scale)) + "px";
    }
    requestAnimationFrame(fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(inner);
    return box;
  }

  // ---- the "Saved" tab: saved rows, filtered by category ----------------
  var savedFilter = "*";
  try { savedFilter = localStorage.getItem("eb.savedFilter") || "*"; } catch (e) { /* ignore */ }

  function savedCategories() {
    var set = {};
    savedRows.forEach(function (r) { if (r.category) set[r.category] = true; });
    return Object.keys(set).sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
  }

  function setSavedCategory(item, category) {
    item.category = category;
    renderSavedRows();
    if (!postSaved({ op: "category", id: item.id, category: category })) persistSavedLocal();
  }

  function savedMoveMenu(anchor, item) {
    var old = document.querySelector(".eb-lib-movemenu");
    if (old) old.remove();
    var menu = document.createElement("div");
    menu.className = "eb-lib-movemenu";
    function opt(label, value, current) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = (current ? "✓ " : "") + label;
      b.addEventListener("click", function (e) { e.stopPropagation(); menu.remove(); setSavedCategory(item, value); });
      menu.appendChild(b);
    }
    savedCategories().forEach(function (c) { opt(c, c, (item.category || "") === c); });
    opt("No category", "", !item.category);
    var nb = document.createElement("button");
    nb.type = "button";
    nb.className = "eb-edit-link";
    nb.textContent = "+ New category…";
    nb.addEventListener("click", function (e) {
      e.stopPropagation();
      menu.remove();
      openPopover(anchor, "New category name", "", function (n) { if (n) setSavedCategory(item, n); });
    });
    menu.appendChild(nb);
    document.body.appendChild(menu);
    var r = anchor.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 210)) + "px";
    menu.style.top = Math.min(r.bottom + 4, window.innerHeight - menu.offsetHeight - 8) + "px";
    setTimeout(function () {
      document.addEventListener("click", function close() { menu.remove(); document.removeEventListener("click", close); });
    }, 0);
  }

  function renderSavedPanel() {
    if (ovrLayer === "print") { renderPrintPanel(); return; }
    inspectorBody.innerHTML = "";
    var panel = document.createElement("div");
    panel.className = "eb-saved-panel";
    var title = document.createElement("div");
    title.className = "eb-saved-panel-title";
    title.innerHTML = "<strong>Saved rows</strong><span>Click one to add it after the selected row, or drag it onto the email.</span>";
    panel.appendChild(title);
    var body = document.createElement("div");
    body.className = "eb-saved-rows";
    panel.appendChild(body);
    inspectorBody.appendChild(panel);
    savedRowsEl = body;
    if (Date.now() - lastSavedListAt > 15000) { lastSavedListAt = Date.now(); postSaved({ op: "list" }); }
    renderSavedRows();
  }

  function renderSavedRows() {
    if (!savedRowsEl || !savedRowsEl.isConnected) return;
    savedRowsEl.innerHTML = "";

    // category chips
    var cats = savedCategories();
    var hasNone = savedRows.some(function (r) { return !r.category; });
    if (savedFilter !== "*" && savedFilter !== "" && cats.indexOf(savedFilter) === -1) savedFilter = "*";
    var chips = document.createElement("div");
    chips.className = "eb-saved-chips";
    function chip(label, value, count) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "eb-saved-chip" + (savedFilter === value ? " on" : "");
      b.textContent = label + " (" + count + ")";
      b.addEventListener("click", function () {
        savedFilter = value;
        try { localStorage.setItem("eb.savedFilter", value); } catch (e) { /* ignore */ }
        renderSavedRows();
      });
      chips.appendChild(b);
    }
    chip("All", "*", savedRows.length);
    cats.forEach(function (c) { chip(c, c, savedRows.filter(function (r) { return r.category === c; }).length); });
    if (hasNone && cats.length) chip("No category", "", savedRows.filter(function (r) { return !r.category; }).length);
    savedRowsEl.appendChild(chips);

    var shown = savedRows.filter(function (r) {
      return savedFilter === "*" || (r.category || "") === savedFilter;
    });
    if (!shown.length) {
      var hint = document.createElement("div");
      hint.className = "eb-saved-hint";
      hint.textContent = savedRows.length
        ? "Nothing in this category yet."
        : "Nothing saved yet. Select a row and click “Save row to reuse…” in the Rows tab (or ★ on its toolbar).";
      savedRowsEl.appendChild(hint);
      savedRowsEl.appendChild(savedRowsNote());
      return;
    }
    shown.slice().sort(function (a, b) { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; }).forEach(function (item) {
      var card = document.createElement("div");
      card.className = "eb-saved-card";
      card.draggable = true;
      card.title = "Click to add after the selected row, or drag it onto the canvas";
      card.appendChild(savedThumb(item));
      var bar = document.createElement("div");
      bar.className = "eb-saved-bar";
      var name = document.createElement("span");
      name.className = "eb-saved-name";
      name.textContent = item.name;
      function act(label, titleText, extra) {
        var b = document.createElement("button");
        b.type = "button"; b.className = "eb-saved-act" + (extra ? " " + extra : ""); b.textContent = label; b.title = titleText;
        return b;
      }
      var mov = act("📁", "Move to a category", "eb-edit-link");
      var ren = act("✎", "Rename", "eb-edit-link");
      var del = act("✕", "Delete this saved row");
      bar.appendChild(name); bar.appendChild(mov); bar.appendChild(ren); bar.appendChild(del);
      card.appendChild(bar);

      card.addEventListener("dragstart", function (e) {
        currentDraggedRow = null;
        currentDraggedElement = null;
        currentRailRow = true;
        e.dataTransfer.setData("text/plain", "saved:" + item.id);
        e.dataTransfer.effectAllowed = "copy";
      });
      card.addEventListener("click", function (e) {
        if (e.target.closest(".eb-saved-act")) return;
        insertSavedRow(item);
      });
      mov.addEventListener("click", function (e) { e.stopPropagation(); savedMoveMenu(mov, item); });
      ren.addEventListener("click", function (e) {
        e.stopPropagation();
        openPopover(ren, "Rename saved row", item.name, function (n) {
          if (!n) return;
          item.name = n;
          renderSavedRows();
          if (!postSaved({ op: "rename", id: item.id, name: n })) persistSavedLocal();
        });
      });
      del.addEventListener("click", function (e) {
        e.stopPropagation();
        if (!del.dataset.confirm) {
          del.dataset.confirm = "1";
          del.textContent = "Delete?";
          del.classList.add("confirm");
          setTimeout(function () { if (del.isConnected) { delete del.dataset.confirm; del.textContent = "✕"; del.classList.remove("confirm"); } }, 3000);
          return;
        }
        savedRows = savedRows.filter(function (r) { return r.id !== item.id; });
        renderSavedRows();
        if (!postSaved({ op: "delete", id: item.id })) persistSavedLocal();
      });
      savedRowsEl.appendChild(card);
    });
    savedRowsEl.appendChild(savedRowsNote());
  }

  window.ebSyncSavedRows = function () { return postSaved({ op: "list" }); };
  if (!postSaved({ op: "list" })) {
    try { savedRows = JSON.parse(localStorage.getItem("eb.savedRows") || "[]"); } catch (e) { savedRows = []; }
  }

  // =======================================================================
  // Pre-send checker: placeholder images, missing alt text, empty/odd links.
  // =======================================================================

  var checkTargets = [];

  function linkProblem(href) {
    href = (href || "").trim();
    if (!href || href === "#") return "is empty";
    if (/^mailto:\s*($|\?)/i.test(href)) return "has no email address";
    if (/^tel:\s*$/i.test(href)) return "has no phone number";
    if (/^mailto:/i.test(href) && !/^mailto:[^@\s]+@[^@\s?]+\.[^@\s?]+/i.test(href)) return "has an email address that doesn't look right";
    if (/^(https?:\/\/|mailto:|tel:)/i.test(href)) {
      if (/example\.com/i.test(href)) return "still points at example.com";
      return "";
    }
    if (/^\{\{.*\}\}$|^\*\|.*\|\*$|^%%.*%%$|^\[.*\]$/.test(href)) return ""; // merge tags
    return "doesn't start with https://, mailto: or tel:";
  }

  function runEmailCheck() {
    var issues = [];
    checkTargets = [];
    (function platformChecks() {
      var plat = currentPlatform();
      var html = ebExportHTML();
      if (exportMinify) html = minifyEmailHTML(html);
      var bytes = new TextEncoder().encode(html).length;

      if (plat.hardBytes && bytes >= plat.hardBytes) {
        checkTargets.push(null);
        issues.push({ index: checkTargets.length - 1, level: "error",
          message: plat.label + " will not send an email this big (" + formatBytes(bytes)
            + ", limit " + formatBytes(plat.hardBytes) + "). Turn on \u201cSqueeze the code\u201d in Settings, or use fewer, smaller pieces." });
      } else if (bytes >= (plat.warnBytes || 102400)) {
        checkTargets.push(null);
        issues.push({ index: checkTargets.length - 1, level: "warning",
          message: "The code is " + formatBytes(bytes) + ". Over " + formatBytes(plat.warnBytes || 102400)
            + ", Gmail hides the end behind \u201cView entire message\u201d and stops counting opens. \u201cSqueeze the code\u201d in Settings helps." });
      }

      // Constant Contact is the only one of these with character sequences
      // that block a send outright, but they block it silently.
      (plat.forbidden || []).forEach(function (seq) {
        if (html.indexOf(seq) >= 0) {
          checkTargets.push(null);
          issues.push({ index: checkTargets.length - 1, level: "error",
            message: plat.label + " refuses any email containing \u201c" + seq
              + "\u201d. It appears in your email \u2014 change that text before sending." });
        }
      });

      var doc = getDocConfig();
      if (plat.contentWidth && doc.contentWidth !== plat.contentWidth) {
        checkTargets.push(null);
        issues.push({ index: checkTargets.length - 1, level: "warning",
          message: "This email is " + doc.contentWidth + "px wide, but " + plat.label
            + " gives you " + plat.contentWidth + "px. Change it in Settings, or pick a different platform there." });
      }
    })();
    function add(level, el, message) {
      checkTargets.push(el);
      issues.push({ index: checkTargets.length - 1, level: level, message: message });
    }
    var elements = Array.prototype.slice.call(canvas.querySelectorAll(".eb-element"));
    if (!elements.length) add("error", null, "The email is empty.");
    var rowEls = Array.prototype.slice.call(canvas.querySelectorAll(".eb-row"));
    elements.forEach(function (el) {
      var type = el.dataset.elementType;
      var row = el.closest(".eb-row");
      var where = "Row " + (rowEls.indexOf(row) + 1) + " · ";
      if (type === "image") {
        var img = el.querySelector(".eb-editable-img");
        var src = img ? (img.getAttribute("src") || "") : "";
        var alt = img ? (img.getAttribute("alt") || "").trim() : "";
        if (!src || /placehold\.co/i.test(src)) add("error", el, where + "Image is still the placeholder.");
        else if (/^http:\/\//i.test(src)) add("warning", el, where + "Image uses http:// — many email apps block it. Use https://.");
        if ((!alt || alt.toLowerCase() === "image") && src && !/placehold\.co/i.test(src)) add("warning", el, where + "Image has no alt text (shown when images are blocked, and read aloud).");
        var ip = el.dataset.href ? linkProblem(el.dataset.href) : "";
        if (ip) add("error", el, where + "Image link " + ip + ".");
      } else if (type === "cta") {
        var a = el.querySelector(".eb-button");
        var label = a ? (a.textContent || "").trim() : "";
        if (!label || /^button$/i.test(label)) add("warning", el, where + "Button text is empty or still the default.");
        var bp = linkProblem(a ? a.getAttribute("href") : "");
        if (bp) add("error", el, where + "Button link " + bp + (label ? " (“" + label + "”)." : "."));
      } else if (type === "social") {
        Array.prototype.forEach.call(el.querySelectorAll("img"), function (im, i) {
          if (/placehold\.co/i.test(im.getAttribute("src") || "")) add("error", el, where + "Social icon " + (i + 1) + " is still the placeholder image.");
        });
        Array.prototype.forEach.call(el.querySelectorAll("a"), function (an, i) {
          var sp = linkProblem(an.getAttribute("href"));
          if (sp) add("error", el, where + "Social icon " + (i + 1) + " link " + sp + ".");
        });
      } else if (type === "text" || type === "header") {
        var ed = el.querySelector(".eb-editable");
        if (ed) {
          var txt = (ed.textContent || "").trim();
          if (!txt) add("warning", el, where + "Empty " + type + " block.");
          if (/lorem ipsum/i.test(txt)) add("warning", el, where + "Contains placeholder “Lorem ipsum” text.");
          if (/^(Your Headline Here|Click this paragraph to edit it)/i.test(txt)) add("warning", el, where + "Still has the starter text (“" + txt.slice(0, 32) + "…”).");
          pastDates(txt).forEach(function (dt) { add("warning", el, where + "Mentions “" + dt + "”, which has already passed."); });
          Array.prototype.forEach.call(ed.querySelectorAll("a"), function (an) {
            var lp = linkProblem(an.getAttribute("href"));
            if (lp) add("error", el, where + "Link “" + (an.textContent || "").trim().slice(0, 40) + "” " + lp + ".");
          });
        }
      }
    });
    printLayoutIssues().forEach(function (it) {
      checkTargets.push(it.el);
      issues.push({ index: checkTargets.length - 1, level: it.level, message: it.message, scope: "print" });
    });
    return issues;
  }

  // "Oct 5", "October 5th", "Nov. 2, 2026"… that fall in the last ~4 months.
  var MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  function pastDates(text) {
    var out = [], today = new Date();
    today.setHours(0, 0, 0, 0);
    var re = /\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/g, m;
    while ((m = re.exec(text))) {
      var mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()), day = parseInt(m[2], 10);
      if (mi < 0 || day < 1 || day > 31) continue;
      var dt = new Date(m[3] ? parseInt(m[3], 10) : today.getFullYear(), mi, day);
      var ago = (today - dt) / 86400000;
      if (ago >= 1 && ago <= 120 && out.indexOf(m[0]) < 0) out.push(m[0]);
    }
    return out;
  }

  // Free layout: boxes that hang off the edge of their printed page.
  function printLayoutIssues() {
    var out = [];
    if (getDocConfig().printLayout !== "free") return out;
    var away = devicePreview.mode !== "print";
    var mode = devicePreview.mode;
    if (away) { devicePreview.mode = "print"; applyDevicePreview(); }
    try {
      var W = printWidth(), H = printPageH(), z = window.ebZoom ? window.ebZoom() : 1;
      rowsForPrint().forEach(function (r, i) {
        var p = getRowConfig(r).print || {};
        if (p.hide || invisibleRow(r) || !p.free) return;
        var f = p.free, w = rowPrintBox(r).visW, h = r.getBoundingClientRect().height / z;
        var off = f.x < -2 || f.y < -2 || f.x + w > W + 2 || f.y + h > H + 2;
        if (off) out.push({ level: "error", el: r.querySelector(".eb-element"),
          message: "Print · Box " + (i + 1) + " runs off the edge of page " + ((f.page || 0) + 1) + " and will be cut off." });
      });
    } finally {
      if (away) { devicePreview.mode = mode; applyDevicePreview(); }
    }
    return out;
  }

  // Next month's email: this one with “November 2026” → “December 2026”
  // (whichever month and year the email mentions most), and the same for
  // the project's name. Dates inside the text stay for you to update.
  window.ebNextMonth = function (title) {
    var json = window.ebExportTemplateJSON();
    var NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    var re = new RegExp("\\b(" + NAMES.join("|") + "),?\\s+(20\\d\\d)\\b", "g"), m, counts = {};
    var text = canvas.innerText + " " + (title || "");
    while ((m = re.exec(text))) { var k = m[1] + " " + m[2]; counts[k] = (counts[k] || 0) + 1; }
    var from = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0];
    if (!from) {
      var mi = new Date().getMonth();
      return JSON.stringify({ json: json, name: (title || "Email") + " (next month)", from: "", to: "" });
    }
    var parts = from.split(" "), idx = NAMES.indexOf(parts[0]), yr = parseInt(parts[1], 10);
    var to = NAMES[(idx + 1) % 12] + " " + (idx === 11 ? yr + 1 : yr);
    var fromRe = new RegExp("\\b" + parts[0] + ",?(\\s+)" + parts[1] + "\\b", "g");
    var swap = function (s) { return s.replace(fromRe, function (all, sp) { return NAMES[(idx + 1) % 12] + (all.indexOf(",") >= 0 ? "," : "") + sp + (idx === 11 ? yr + 1 : yr); }); };
    var name = title && fromRe.test(title) ? swap(title) : (title ? swap(title.replace(new RegExp("\\b" + parts[0] + "\\b"), NAMES[(idx + 1) % 12])) : to);
    if (name === title) name = title + " (" + to + ")";
    return JSON.stringify({ json: swap(json), name: name, from: from, to: to });
  };

  window.ebCheckEmail = function () { return JSON.stringify(runEmailCheck()); };
  // The words in the email, block by block, for the app's spelling and
  // grammar check (call after ebCheckEmail; adds to the same "Show" targets).
  window.ebSpellTargets = function () {
    var out = [];
    var rowEls = Array.prototype.slice.call(canvas.querySelectorAll(".eb-row"));
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-element"), function (el) {
      var type = el.dataset.elementType, text = "";
      if (type === "header" || type === "text") text = el.querySelector(".eb-editable").innerText || "";
      else if (type === "cta") text = (el.querySelector(".eb-button") || {}).innerText || "";
      else if (type === "image") text = ((el.querySelector(".eb-editable-img") || {}).getAttribute || function () { return ""; }).call(el.querySelector(".eb-editable-img"), "alt") || "";
      if (!text.trim()) return;
      checkTargets.push(el);
      out.push({ index: checkTargets.length - 1, text: text, where: "Row " + (rowEls.indexOf(el.closest(".eb-row")) + 1) + " · " });
    });
    return JSON.stringify(out);
  };
  window.ebFocusIssue = function (index, phrase) {
    var el = checkTargets[index];
    if (!el || !el.isConnected) return false;
    selectElement(el);
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    if (phrase) highlightPhrase(el, phrase);
    return true;
  };

  // Marks the flagged word or phrase inside a block (yellow), until the next
  // click or key press.
  var issueHighlightTimer = null;
  function clearIssueHighlight() {
    if (window.CSS && CSS.highlights) CSS.highlights.delete("eb-issue");
    if (issueHighlightTimer) { clearTimeout(issueHighlightTimer); issueHighlightTimer = null; }
  }
  function highlightPhrase(el, phrase) {
    clearIssueHighlight();
    var root = el.querySelector(".eb-editable") || el.querySelector(".eb-button") || el;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [], text = "", n;
    while ((n = walker.nextNode())) { nodes.push({ node: n, start: text.length }); text += n.nodeValue; }
    var esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    var m = new RegExp("(^|[^\\w])(" + esc + ")(?![\\w])").exec(text) || new RegExp(esc).exec(text);
    if (!m) return;
    var startIdx = m.index + (m[2] !== undefined ? m[1].length : 0);
    var endIdx = startIdx + phrase.length;
    function locate(i) {
      for (var k = nodes.length - 1; k >= 0; k--) {
        if (i >= nodes[k].start) return { node: nodes[k].node, offset: Math.min(i - nodes[k].start, nodes[k].node.nodeValue.length) };
      }
      return null;
    }
    var a = locate(startIdx), z = locate(endIdx);
    if (!a || !z) return;
    var range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(z.node, z.offset);
    if (window.CSS && CSS.highlights && window.Highlight) {
      CSS.highlights.set("eb-issue", new Highlight(range));
      setTimeout(function () {
        document.addEventListener("mousedown", clearIssueHighlight, { once: true });
        document.addEventListener("keydown", clearIssueHighlight, { once: true });
      }, 0);
      issueHighlightTimer = setTimeout(clearIssueHighlight, 15000);
    } else {
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  window.ebExportHTML = ebExportHTML;
  window.ebMinifyHTML = minifyEmailHTML;
  window.ebExportedSize = exportedByteSize;
  /// Swift calls this when the Export menu's switch changes, and once at load.
  window.ebSetExportMinify = function (on) {
    exportMinify = !!on;
    updateSizeBar();
    if (activeTab === "settings") renderSettingsPanel();
  };
  window.ebExportTemplateJSON = ebExportTemplateJSON;

  // Opening a saved project: not a user edit, so don't flag it as unsaved.
  window.ebLoadTemplate = function (jsonString) {
    try {
      var data = JSON.parse(jsonString);
      suppressChangeNotify = true;
      try {
        loadRowsData(data.rows || data, data.document || null);
      } finally {
        suppressChangeNotify = false;
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  // A fresh, empty email with default settings (File > New).
  window.ebNewDocument = function () {
    suppressChangeNotify = true;
    try {
      loadRowsData([], Object.assign({}, DOC_DEFAULTS));
      historyPast = [];
      historyFuture = [];
    } finally {
      suppressChangeNotify = false;
    }
    return true;
  };

  // Built-ins live in BUILT_IN_TEMPLATES here, or in templates.js
  // (window.EB_TEMPLATES) for larger ones generated from real emails.
  window.ebLoadBuiltInTemplate = function (id) {
    var t = BUILT_IN_TEMPLATES[id] || (window.EB_TEMPLATES || {})[id];
    if (!t) return false;
    loadRowsData(t.rows, Object.assign({}, DOC_DEFAULTS, t.document || {}));
    return true;
  };

  /// The built-in's contents, in the same shape a saved template file uses,
  /// so it can be previewed or read for a style guide without disturbing the
  /// email on screen.
  window.ebBuiltInTemplateJSON = function (id) {
    var t = BUILT_IN_TEMPLATES[id] || (window.EB_TEMPLATES || {})[id];
    if (!t) return null;
    return JSON.stringify({
      version: 2,
      document: Object.assign({}, DOC_DEFAULTS, t.document || {}),
      rows: t.rows,
      styleGuide: t.styleGuide || null
    });
  };

  // ---- Practice run ------------------------------------------------------
  // Three things, done for real on the canvas: add a row, put a text block in
  // it, type in the block. It watches for each one actually happening rather
  // than asking people to click Next, because the point is the doing.
  //
  // It highlights by cutting a hole in a full-page shade (a huge spread
  // box-shadow), which follows the element wherever it is and survives the
  // canvas being zoomed — no cloning, no changing the element itself.

  var practice = null;

  var PRACTICE_STEPS = [
    {
      title: "Add a row",
      body: "Rows hold everything. Drag <b>1 Column</b> from the left onto the canvas \u2014 or just click it.",
      target: ".eb-rail-item[data-layout='1']",
      done: function () { return canvas.querySelectorAll(".eb-row").length > practice.startRows; }
    },
    {
      title: "Put something in it",
      body: "Now put a <b>Text</b> block in it \u2014 drag it into the row you just made, or click it.",
      target: ".eb-rail-item[data-element-type='text']",
      done: function () { return canvas.querySelectorAll('.eb-element[data-element-type="text"]').length > practice.startText; }
    },
    {
      title: "Write in it",
      body: "Click the text and type. Everything on the canvas is edited where it sits \u2014 there is no separate box to fill in.",
      target: function () {
        var all = canvas.querySelectorAll('.eb-element[data-element-type="text"]');
        return all[all.length - 1] || null;
      },
      done: function () {
        var all = canvas.querySelectorAll('.eb-element[data-element-type="text"]');
        var last = all[all.length - 1];
        if (!last) return false;
        var now = (last.textContent || "").trim();
        if (practice.textAtStart === null) { practice.textAtStart = now; return false; }
        return now !== practice.textAtStart;
      }
    }
  ];

  function practiceEl(cls, html) {
    var el = document.createElement("div");
    el.className = cls;
    if (html != null) el.innerHTML = html;
    return el;
  }

  function practiceResolveTarget(step) {
    var t = typeof step.target === "function" ? step.target() : document.querySelector(step.target);
    return t && t.getBoundingClientRect ? t : null;
  }

  function practicePosition() {
    if (!practice) return;
    var step = PRACTICE_STEPS[practice.index];
    var el = practiceResolveTarget(step);
    if (!el) { practice.hole.style.display = "none"; return; }
    var r = el.getBoundingClientRect();
    var pad = 6;
    practice.hole.style.display = "block";
    practice.hole.style.left = (r.left - pad) + "px";
    practice.hole.style.top = (r.top - pad) + "px";
    practice.hole.style.width = (r.width + pad * 2) + "px";
    practice.hole.style.height = (r.height + pad * 2) + "px";

    // The card goes beside the hole when there is room, otherwise under it.
    var card = practice.card;
    var cw = card.offsetWidth || 300, ch = card.offsetHeight || 120;
    var left = r.right + 16, top = r.top;
    if (left + cw > window.innerWidth - 12) {
      left = Math.max(12, Math.min(r.left, window.innerWidth - cw - 12));
      top = r.bottom + 14;
    }
    if (top + ch > window.innerHeight - 12) top = Math.max(12, window.innerHeight - ch - 12);
    card.style.left = left + "px";
    card.style.top = top + "px";
  }

  function practiceRender() {
    var step = PRACTICE_STEPS[practice.index];
    practice.card.innerHTML =
      '<div class="eb-practice-step">Step ' + (practice.index + 1) + " of " + PRACTICE_STEPS.length + "</div>" +
      '<div class="eb-practice-title">' + step.title + "</div>" +
      '<div class="eb-practice-body">' + step.body + "</div>" +
      '<div class="eb-practice-actions">' +
        '<button type="button" class="eb-practice-skip">Skip the tour</button>' +
        '<button type="button" class="eb-practice-next">Skip this step</button>' +
      "</div>";
    practice.card.querySelector(".eb-practice-skip").onclick = function () { practiceEnd(false); };
    practice.card.querySelector(".eb-practice-next").onclick = function () { practiceAdvance(); };
    practicePosition();
  }

  function practiceAdvance() {
    practice.index++;
    if (practice.index >= PRACTICE_STEPS.length) { practiceEnd(true); return; }
    practice.textAtStart = null;
    practiceRender();
  }

  /// Checks whether the current step has happened yet. Called on every canvas
  /// change and on a slow timer, because typing inside a block does not go
  /// through the history commit on every keystroke.
  function practiceCheck() {
    if (!practice) return;
    var step = PRACTICE_STEPS[practice.index];
    try {
      if (step.done()) { practiceAdvance(); return; }
    } catch (e) { /* a step that can't check itself just waits */ }
    practicePosition();
  }

  function practiceEnd(finished) {
    if (!practice) return;
    clearInterval(practice.timer);
    window.removeEventListener("resize", practicePosition, true);
    window.removeEventListener("scroll", practicePosition, true);
    practice.shade.remove();
    practice.card.remove();
    var done = finished;
    practice = null;
    if (done) practiceCongrats();
  }

  function practiceCongrats() {
    var card = practiceEl("eb-practice-card eb-practice-done",
      '<div class="eb-practice-title">That\u2019s the whole idea</div>' +
      '<div class="eb-practice-body">Rows, blocks inside them, edited in place. Everything else \u2014 pictures, buttons, colours \u2014 works the same way. The panel on the right changes whatever you have selected.</div>' +
      '<div class="eb-practice-actions"><button type="button" class="eb-practice-next">Got it</button></div>');
    document.body.appendChild(card);
    card.style.left = Math.max(12, (window.innerWidth - 340) / 2) + "px";
    card.style.top = "80px";
    card.querySelector(".eb-practice-next").onclick = function () { card.remove(); };
  }

  window.ebStartPracticeRun = function () {
    if (practice) return true;
    var shade = practiceEl("eb-practice-shade");
    var hole = practiceEl("eb-practice-hole");
    shade.appendChild(hole);
    var card = practiceEl("eb-practice-card");
    document.body.appendChild(shade);
    document.body.appendChild(card);

    practice = {
      index: 0,
      shade: shade,
      hole: hole,
      card: card,
      startRows: canvas.querySelectorAll(".eb-row").length,
      startText: canvas.querySelectorAll('.eb-element[data-element-type="text"]').length,
      textAtStart: null,
      // Typing doesn't commit history on every keystroke, so a slow poll
      // catches what the change hook misses.
      timer: setInterval(practiceCheck, 500)
    };
    window.addEventListener("resize", practicePosition, true);
    window.addEventListener("scroll", practicePosition, true);
    practiceRender();
    return true;
  };

  window.ebPracticeRunning = function () { return !!practice; };

  // ---- Style guides ------------------------------------------------------
  // A template's palette and type scale, worked out by reading the template
  // rather than being written by hand. Every styled block carries a
  // <span class="eb-style" style="..."> wrapper, so the numbers are already
  // there to be counted; nothing here guesses at a colour.

  function sgParseStyle(html) {
    var out = [];
    if (!html) return out;
    var doc = new DOMParser().parseFromString("<div>" + html + "</div>", "text/html");
    var spans = doc.querySelectorAll("span.eb-style");
    for (var i = 0; i < spans.length; i++) {
      var st = spans[i].style;
      out.push({
        color: st.color || "",
        align: st.textAlign || "",
        size: parseFloat(st.fontSize) || null,
        weight: st.fontWeight || "",
        spacing: st.letterSpacing || "",
        lineHeight: st.lineHeight || "",
        family: st.fontFamily || "",
        text: (spans[i].textContent || "").trim()
      });
    }
    return out;
  }

  /// Colours arrive two ways — raw strings from the row and column settings
  /// ("#044c34") and computed CSS from the parsed spans ("rgb(4, 76, 52)").
  /// Without this they count as two different colours and the palette fills
  /// up with duplicates of itself.
  function sgHex(c) {
    if (!c) return "";
    c = String(c).trim().toLowerCase();
    var m = /^rgba?\(\s*(\d+)\s*[,\s]\s*(\d+)\s*[,\s]\s*(\d+)/.exec(c);
    if (m) {
      var h = "#";
      for (var i = 1; i <= 3; i++) {
        var v = Math.max(0, Math.min(255, parseInt(m[i], 10))).toString(16);
        h += v.length < 2 ? "0" + v : v;
      }
      return h;
    }
    if (/^#[0-9a-f]{3}$/.test(c)) return "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3];
    return c;
  }

  function sgTally(map, key, by) {
    var k = sgHex(key);
    if (!k) return;
    map[k] = (map[k] || 0) + (by || 1);
  }

  /// Names a heading by how big it is relative to the others, with one
  /// deliberate exception: a *small* heading that is letter-spaced or set in
  /// capitals is an eyebrow, not a sub-heading. That is a judgement call and
  /// is labelled as approximate wherever it is shown.
  function sgRoleFor(kind, size, spacing, text, ranks) {
    if (kind === "text") return size && size <= 12 ? "caption" : "body";
    var caps = text && text.length > 2 && text === text.toUpperCase() && /[A-Z]/.test(text);
    if (size && size <= 14 && (caps || (spacing && spacing !== "normal"))) return "eyebrow";
    var i = ranks.indexOf(size);
    if (i === 0) return "display";
    // Numbered past the first, so a design with six heading sizes doesn't
    // report six things all called "subheading".
    return i > 0 ? "heading " + i : "heading";
  }

  function deriveStyleGuide(docCfg, rows) {
    var colors = {}, types = [], buttons = {}, dividers = {}, imgs = { count: 0, placeholders: 0 };

    function walkElements(cols) {
      (cols || []).forEach(function (col) {
        var cc = col.config || {};
        sgTally(colors, cc.bgColor);
        sgTally(colors, cc.contentBgColor);
        sgTally(colors, cc.borderColor);
        (col.elements || []).forEach(function (el) {
          var t = el.type;
          if (t === "header" || t === "text") {
            // The content lives in `text` for both header and text blocks.
            sgParseStyle(el.text || "").forEach(function (sp) {
              sgTally(colors, sp.color);
              types.push({ kind: t, sp: sp });
            });
          } else if (t === "cta") {
            sgTally(colors, el.bgColor);
            sgTally(colors, el.textColor);
            var key = [el.bgColor || "", el.textColor || "", el.radius == null ? "" : el.radius].join("|");
            buttons[key] = (buttons[key] || 0) + 1;
          } else if (t === "divider") {
            sgTally(colors, el.color);
            sgTally(dividers, el.color);
          } else if (t === "image") {
            imgs.count++;
            if (/placehold\.co/i.test(el.src || "")) imgs.placeholders++;
          }
        });
      });
    }

    (rows || []).forEach(function (r) {
      var rc = r.config || {};
      sgTally(colors, rc.bgColor);
      sgTally(colors, rc.contentBgColor);
      sgTally(colors, rc.borderColor);
      walkElements(r.columns);
    });

    sgTally(colors, (docCfg || {}).bodyBgColor);
    sgTally(colors, (docCfg || {}).contentBgColor);
    sgTally(colors, (docCfg || {}).linkColor);

    // Headings ranked big to small, so roles can be named by size.
    var headSizes = [];
    types.forEach(function (t) {
      if (t.kind === "header" && t.sp.size && headSizes.indexOf(t.sp.size) < 0) headSizes.push(t.sp.size);
    });
    headSizes.sort(function (a, b) { return b - a; });

    var roleMap = {};
    types.forEach(function (t) {
      var sp = t.sp;
      var role = sgRoleFor(t.kind, sp.size, sp.spacing, sp.text, headSizes);
      var key = [role, sp.size, sp.weight, sp.family].join("|");
      if (!roleMap[key]) {
        roleMap[key] = {
          role: role, fontSize: sp.size, fontWeight: sp.weight || "400",
          fontFamily: sp.family || "", lineHeight: sp.lineHeight || "",
          letterSpacing: sp.spacing || "", color: sp.color || "", align: sp.align || "", uses: 0
        };
      }
      roleMap[key].uses++;
    });

    function topOf(map) {
      var best = null, n = -1;
      Object.keys(map).forEach(function (k) { if (map[k] > n) { n = map[k]; best = k; } });
      return best;
    }
    var btnKey = topOf(buttons);
    var btn = null;
    if (btnKey) {
      var parts = btnKey.split("|");
      btn = { bgColor: sgHex(parts[0]), textColor: sgHex(parts[1]), radius: parts[2] === "" ? null : +parts[2], uses: buttons[btnKey] };
    }

    var palette = Object.keys(colors)
      .filter(function (c) { return c && c !== "transparent"; })
      .map(function (c) { return { hex: c, uses: colors[c] }; })
      .sort(function (a, b) { return b.uses - a.uses; })
      .slice(0, 10);

    var typeRoles = Object.keys(roleMap).map(function (k) { return roleMap[k]; })
      .sort(function (a, b) { return (b.fontSize || 0) - (a.fontSize || 0); });

    return {
      version: 1,
      derivedAt: new Date().toISOString(),
      derivedFrom: "template",
      palette: palette,
      type: typeRoles,
      layout: {
        contentWidth: (docCfg || {}).contentWidth || null,
        contentAlign: (docCfg || {}).contentAlign || null,
        bodyBgColor: sgHex((docCfg || {}).bodyBgColor) || null,
        contentBgColor: sgHex((docCfg || {}).contentBgColor) || null
      },
      links: { color: sgHex((docCfg || {}).linkColor) || null },
      button: btn,
      divider: { color: sgHex(topOf(dividers)) },
      images: { count: imgs.count, placeholders: imgs.placeholders },
      notes: ""
    };
  }

  /// Derive from any template payload (a saved file, or a built-in).
  window.ebStyleGuide = function (jsonString) {
    try {
      var data = JSON.parse(jsonString);
      if (data && data.styleGuide) return JSON.stringify(data.styleGuide);
      return JSON.stringify(deriveStyleGuide(data.document || {}, data.rows || []));
    } catch (e) {
      return null;
    }
  };

  /// Derive from what is on the canvas right now (used when saving a template).
  window.ebCurrentStyleGuide = function () {
    try {
      var data = JSON.parse(ebExportTemplateJSON());
      return JSON.stringify(deriveStyleGuide(data.document || {}, data.rows || []));
    } catch (e) {
      return null;
    }
  };

  window.ebClearCanvas = function () {
    clearCanvasInternal();
    return true;
  };

  // "desktop" (default, everything visible for editing) or "mobile"
  // (phone-width canvas: stackable rows collapse to one column, reversed
  // rows flip, rows hidden on mobile disappear).
  // A device narrower than the email's phone breakpoint gets the stacked
  // mobile layout (and mobile-only edits); a wider one, like a tablet, shows
  // the email at its normal layout inside a wider screen, just as it would
  // really render.
  var devicePreview = { mode: "desktop", width: 393, label: "" };

  // Print view lays the email out at the width of a Letter page's printable
  // area (8.5 in − margins at 96 px per inch), wider if the email is.
  function printWidth() { return Math.max(740, getDocConfig().contentWidth + 40); }

  function applyDevicePreview() {
    var mode = devicePreview.mode;
    var mobile = mode === "mobile", print = mode === "print";
    var narrow = mobile && devicePreview.width <= getDocConfig().contentWidth + 20;
    canvas.classList.toggle("eb-mobile", narrow);
    canvas.classList.toggle("eb-device-wide", mobile && !narrow);
    canvas.classList.toggle("eb-print", print);
    document.body.classList.toggle("eb-print-ui", print);
    syncPrintToolUI();
    // the rail offers just what a printed page needs, named for it
    Array.prototype.forEach.call(document.querySelectorAll(".eb-rail-title, .eb-rail-item[data-layout='1'] .eb-rail-label"), function (t) {
      if (!t.dataset.emailText) t.dataset.emailText = t.textContent;
      var printText = { "Layout": "Add to the page", "1 Column": "Box", "Elements": "Inside a box" }[t.dataset.emailText];
      t.textContent = print && printText ? printText : t.dataset.emailText;
    });
    canvas.style.setProperty("--eb-device-w", (print ? printWidth() : devicePreview.width) + "px");
    var newLayer = print ? "print" : narrow ? "mobile" : null;
    canvas.classList.toggle("eb-ovr", newLayer !== null);
    var wrap = document.querySelector(".eb-canvas-wrap");
    if (wrap) wrap.classList.toggle("eb-mobile-wrap", mobile || print);
    layoutFree();   // before the bar below, which counts the pages in use
    var note = document.getElementById("eb-mobile-note");
    if (note) {
      note.hidden = !(mobile || print);
      var title = document.getElementById("eb-device-label");
      var body = document.getElementById("eb-device-text");
      var controls = document.getElementById("eb-print-controls");
      if (print) {
        if (title) title.textContent = "Print view · 8.5 × 11 in";
        var actual = getDocConfig().printSize === "actual";
        if (body) body.textContent = actual
          ? " — prints at the size shown; dashed lines mark where each page starts. Changes made here only affect the Print PDF."
          : " — the Print PDF shrinks this to fit the front and back of one sheet. Changes made here only affect the Print PDF.";
        var freeMode = getDocConfig().printLayout === "free";
        if (freeMode && body) body.textContent = " — place boxes anywhere: with the Move tool (V) drag any box, use the corners to resize and the arrow keys to nudge (hold ⌘ to turn snapping off). Switch to Edit (T) to change words and pictures. Prints exactly as shown.";
        if (controls) {
          controls.hidden = false;
          controls.innerHTML = "";
          controls.appendChild(segmentedControl(
            [{ label: "Stacked rows", value: "flow" }, { label: "Free layout", value: "free" }],
            freeMode ? "free" : "flow",
            function (v) { var d = getDocConfig(); d.printLayout = v; setDocConfig(d); }
          ));
          if (!freeMode) {
            controls.appendChild(segmentedControl(
              [{ label: "Fit front & back", value: "fit" }, { label: "Actual size", value: "actual" }],
              actual ? "actual" : "fit",
              function (v) { var d = getDocConfig(); d.printSize = v; setDocConfig(d); }
            ));
          } else {
            var tool = function (label, active, title, fn) {
              var bt = document.createElement("button");
              bt.type = "button";
              bt.className = "eb-print-tool" + (active ? " active" : "");
              bt.textContent = label;
              bt.title = title;
              bt.addEventListener("click", fn);
              controls.appendChild(bt);
            };
            tool("▦ Grid & rulers", freePref("grid", true), "Show a ¼-inch grid and inch rulers on the pages", function () { setFreePref("grid", !freePref("grid", true)); applyDevicePreview(); });
            tool("🧲 Snap", freePref("snap", true), "Snap boxes to page edges and centres, other boxes and the grid", function () { setFreePref("snap", !freePref("snap", true)); applyDevicePreview(); });
            tool("+ Page", false, "Add a page", function () { var d = getDocConfig(); d.printPages = printPageCount() + 1; setDocConfig(d); });
            var used = 0;
            rowsForPrint().forEach(function (r) { var pr = getRowConfig(r).print || {}; if (pr.free && !pr.hide && !invisibleRow(r)) used = Math.max(used, (pr.free.page || 0) + 1); });
            if (printPageCount() > Math.max(1, used)) tool("− Page", false, "Remove the last (empty) page", function () { var d = getDocConfig(); d.printPages = printPageCount() - 1; setDocConfig(d); });
          }
        }
      } else {
        if (controls) controls.hidden = true;
        if (title) title.textContent = (devicePreview.label || "Phone") + " · " + devicePreview.width + "px wide";
        if (body) body.textContent = narrow
          ? " — the email stacks the way it does at this width. You can still edit content here; column widths, gaps and vertical alignment belong to the desktop layout."
          : " — this screen is wider than the email's phone layout, so the email keeps its normal desktop layout, centered.";
      }
    }
    if (newLayer !== ovrLayer) {
      ovrLayer = newLayer;
      applyAllOverrides();
      renderInspector();
    }
    if (window.ebZoomRefresh) window.ebZoomRefresh();
    updatePageMarkers();
    renderHiddenTray();
  }

  // Dashed "Page 2, 3…" lines in Print view at actual size, worked out the
  // same way the Print PDF breaks pages (between rows, never through one).
  var PRINT_PAGE_PT = { width: 554, height: 734 };
  function updatePageMarkers() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-page-marker"), function (m) { m.remove(); });
    if (devicePreview.mode !== "print" || getDocConfig().printSize !== "actual" || getDocConfig().printLayout === "free") return;
    var pageH = PRINT_PAGE_PT.height * printWidth() / PRINT_PAGE_PT.width;
    var rows = Array.prototype.filter.call(canvas.querySelectorAll(".eb-row"), function (r) { return !r.classList.contains("eb-p-hide"); })
      .map(function (r) { return { top: r.offsetTop, bottom: r.offsetTop + r.offsetHeight, brk: r.classList.contains("eb-p-break") }; });
    if (!rows.length) return;
    var starts = [], start = rows[0].top;
    rows.forEach(function (row) {
      if (row.brk && row.top > start + 0.5) { starts.push(row.top); start = row.top; }
      while (row.bottom - start > pageH) {
        if (row.top > start + 0.5) { starts.push(row.top); start = row.top; }
        else { start += pageH; starts.push(start); }
      }
    });
    starts.forEach(function (y, i) {
      var m = document.createElement("div");
      m.className = "eb-page-marker";
      m.style.top = y + "px";
      var lab = document.createElement("span");
      lab.textContent = "Page " + (i + 2);
      m.appendChild(lab);
      canvas.appendChild(m);
    });
  }
  window.ebUpdatePageMarkers = function () { updatePageMarkers(); layoutFree(); refreshPrintHandles(); renderHiddenTray(); };

  // Boxes and blocks left out of the print disappear from the Print view
  // pages and are listed here instead, each with a Show button.
  function shortLabel(node, fallback) {
    var t = "";
    var ed = node.querySelector(".eb-editable, .eb-button");
    if (ed) {
      // textContent, with a space after each line/paragraph (innerText is empty for hidden boxes)
      var copy = ed.cloneNode(true);
      Array.prototype.forEach.call(copy.querySelectorAll("p, div, li, br, h1, h2, h3, h4"), function (n) { n.insertAdjacentText("afterend", " "); });
      t = (copy.textContent || "").replace(/\s+/g, " ").trim();
    }
    if (!t) { var im = node.querySelector("img"); if (im) t = (im.getAttribute("alt") || "").trim() || "Image"; }
    if (!t) t = fallback;
    return t.length > 34 ? t.slice(0, 32) + "…" : t;
  }
  function renderHiddenTray() {
    var note = document.getElementById("eb-mobile-note");
    if (!note) return;
    var tray = document.getElementById("eb-hidden-tray");
    if (!tray) {
      tray = document.createElement("div");
      tray.id = "eb-hidden-tray";
      tray.className = "eb-hidden-tray";
      note.appendChild(tray);
    }
    tray.innerHTML = "";
    var items = [];
    if (devicePreview && devicePreview.mode === "print") {
      rowsForPrint().forEach(function (row, i) {
        if ((getRowConfig(row).print || {}).hide) {
          items.push({ label: shortLabel(row, "Row " + (i + 1)), kind: "Box", show: function () {
            var cfg = getRowConfig(row); var pm = Object.assign({}, cfg.print); delete pm.hide; cfg.print = pm; setRowConfig(row, cfg);
          } });
          return;
        }
        Array.prototype.forEach.call(row.querySelectorAll(".eb-element"), function (el) {
          if (!elMobile(el, "print").hide) return;
          items.push({ label: shortLabel(el, "Block"), kind: "Block in row " + (i + 1), show: function () {
            var m = elMobile(el, "print"); delete m.hide;
            el.dataset.print = Object.keys(m).length ? JSON.stringify(m) : "";
            applyMobilePreview(el);
          } });
        });
      });
    }
    tray.hidden = !items.length;
    if (!items.length) return;
    var head = document.createElement("div");
    head.className = "eb-hidden-tray-title";
    head.textContent = "Hidden in print (" + items.length + ")";
    tray.appendChild(head);
    items.forEach(function (it) {
      var chip = document.createElement("div");
      chip.className = "eb-hidden-chip";
      var name = document.createElement("span");
      name.textContent = it.label;
      name.title = it.kind;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Show";
      btn.title = "Put this back in the printed version";
      btn.addEventListener("click", function () { it.show(); updatePageMarkers(); layoutFree(); renderHiddenTray(); renderInspector(); });
      chip.appendChild(name);
      chip.appendChild(btn);
      tray.appendChild(chip);
    });
  }

  // =======================================================================
  // Print view, free layout: Letter pages with rows placed anywhere on them,
  // like boxes in a page-layout app. Each row keeps { x, y, page } in its
  // print settings; dragging the move grip (or the arrow keys) moves it, and
  // with Snap on it lines up with page edges and centres, other boxes and
  // the ¼-inch grid.
  // =======================================================================
  var PAGE_GAP = 40;
  var GRID = 24;            // ¼ inch at 96 px per inch
  function printPageH() { return Math.round(PRINT_PAGE_PT.height * printWidth() / PRINT_PAGE_PT.width); }
  function printFree() {
    return !!devicePreview && devicePreview.mode === "print" && getDocConfig().printLayout === "free";
  }
  function freePref(key, dflt) {
    try { var v = localStorage.getItem("eb.print." + key); return v == null ? dflt : v === "1"; } catch (e) { return dflt; }
  }
  function setFreePref(key, v) { try { localStorage.setItem("eb.print." + key, v ? "1" : "0"); } catch (e) {} }

  // A row's printed size: unscaled width, scale, and width on the page.
  function rowPrintBox(row) {
    var p = getRowConfig(row).print || {};
    var s = p.scale || 1;
    var w = p.width || (p.fullWidth ? printWidth() / s : getDocConfig().contentWidth);
    return { w: Math.round(w), s: s, visW: Math.round(w * s) };
  }
  function printPageCount() {
    var n = getDocConfig().printPages || 2;
    rowsForPrint().forEach(function (r) {
      var pr = getRowConfig(r).print || {};
      if (pr.free && !pr.hide && !invisibleRow(r)) n = Math.max(n, (pr.free.page || 0) + 1);   // hidden or empty boxes don't add pages
    });
    return n;
  }
  // An empty row with no colour anywhere prints as nothing.
  function invisibleRow(row) {
    if (row.querySelector(".eb-element")) return false;
    var cfg = getRowConfig(row);
    if (!isTransparent(cfg.bgColor || "") || (cfg.contentBgColor && !isTransparent(cfg.contentBgColor)) || cfg.contentBgImage) return false;
    return rowColumns(row).every(function (c) { return isTransparent(getColConfig(c).bgColor || ""); });
  }
  function rowsForPrint() { return Array.prototype.slice.call(canvas.querySelectorAll(".eb-row")); }

  function placeFreeRow(row, f) {
    if (!f) {
      row.style.position = ""; row.style.left = ""; row.style.top = ""; row.style.width = ""; row.style.zIndex = "";
      return;
    }
    row.style.position = "absolute";
    row.style.zIndex = String(1 + (f.z || 0));
    row.style.left = (f.x || 0) + "px";
    row.style.top = ((f.page || 0) * (printPageH() + PAGE_GAP) + (f.y || 0)) + "px";
    row.style.width = (rowPrintBox(row).visW + 4) + "px";   // + the 2px selection border each side
  }

  // Rows without a place yet go after the others, a new page when full.
  // Heights are measured, so wait for pictures to finish loading first.
  var freePlaceWaiting = false;
  function ensureFreePositions() {
    var H = printPageH(), W = printWidth(), z = window.ebZoom ? window.ebZoom() : 1;
    var rows = rowsForPrint();
    var unplaced = rows.some(function (r) { return !(getRowConfig(r).print || {}).free; });
    if (!unplaced) return false;
    var loading = Array.prototype.filter.call(canvas.querySelectorAll("img"), function (im) { return !im.complete; });
    if (loading.length) {
      if (!freePlaceWaiting) {
        freePlaceWaiting = true;
        var done = function () { freePlaceWaiting = false; layoutFree(); };
        Promise.race([
          Promise.all(loading.map(function (im) { return new Promise(function (res) { im.addEventListener("load", res, { once: true }); im.addEventListener("error", res, { once: true }); }); })),
          new Promise(function (res) { setTimeout(res, 4000); })
        ]).then(done);
      }
      return false;
    }
    var page = 0, y = 0, changed = false;
    rows.forEach(function (row) {
      var f = (getRowConfig(row).print || {}).free;
      if (f) {
        var h0 = row.getBoundingClientRect().height / z;
        if ((f.page || 0) > page || ((f.page || 0) === page && f.y + h0 > y)) { page = f.page || 0; y = f.y + h0; }
      }
    });
    rows.forEach(function (row) {
      var cfg = getRowConfig(row);
      var pr = cfg.print || {};
      if (pr.free) return;
      var box = rowPrintBox(row);
      var h = row.getBoundingClientRect().height / z;
      if (y > 0 && y + h > H) { page++; y = 0; }
      cfg.print = Object.assign({}, pr, { free: { x: Math.max(0, Math.round((W - box.visW) / 2)), y: Math.round(y), page: page } });
      setRowConfig(row, cfg);
      y += h;
      changed = true;
    });
    return changed;
  }

  function layoutFree() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-print-page"), function (pg) { pg.remove(); });
    var wrap = document.querySelector(".eb-canvas-wrap");
    var free = printFree();
    canvas.classList.toggle("eb-print-free", free);
    if (wrap) wrap.classList.toggle("eb-free", free);
    if (!free) { canvas.style.height = ""; return; }
    ensureFreePositions();
    var H = printPageH(), W = printWidth(), n = printPageCount();
    var showGrid = freePref("grid", true);
    canvas.style.setProperty("--eb-page-bg", getDocConfig().bodyBgColor || "#ffffff");
    for (var i = 0; i < n; i++) {
      var pg = document.createElement("div");
      pg.className = "eb-print-page" + (showGrid ? " eb-grid" : "");
      pg.style.top = (i * (H + PAGE_GAP)) + "px";
      pg.style.height = H + "px";
      var lab = document.createElement("span");
      lab.className = "eb-print-page-label";
      lab.textContent = "Page " + (i + 1) + (n === 2 ? (i === 0 ? " · front" : " · back") : "");
      pg.appendChild(lab);
      if (showGrid) {
        var top = document.createElement("div"); top.className = "eb-ruler eb-ruler-top";
        for (var x = 1; x * 96 < W; x++) { var t = document.createElement("span"); t.style.left = (x * 96) + "px"; t.textContent = x; top.appendChild(t); }
        var left = document.createElement("div"); left.className = "eb-ruler eb-ruler-left";
        for (var yy = 1; yy * 96 < H; yy++) { var t2 = document.createElement("span"); t2.style.top = (yy * 96) + "px"; t2.textContent = yy; left.appendChild(t2); }
        pg.appendChild(top); pg.appendChild(left);
      }
      canvas.insertBefore(pg, canvas.firstChild);
    }
    canvas.style.height = (n * (H + PAGE_GAP) - PAGE_GAP) + "px";
    rowsForPrint().forEach(function (row) { placeFreeRow(row, (getRowConfig(row).print || {}).free); });
  }

  function clearGuides() {
    Array.prototype.forEach.call(canvas.querySelectorAll(".eb-guide"), function (g) { g.remove(); });
  }
  function drawGuide(vertical, pos, page) {
    var g = document.createElement("div");
    g.className = "eb-guide " + (vertical ? "eb-guide-v" : "eb-guide-h");
    var top = page * (printPageH() + PAGE_GAP);
    if (vertical) { g.style.left = pos + "px"; g.style.top = top + "px"; g.style.height = printPageH() + "px"; }
    else { g.style.top = (top + pos) + "px"; }
    canvas.appendChild(g);
  }

  // Nearest snap target for any of the given edges (left/centre/right or top/middle/bottom).
  function snapAxis(edges, targets, thr) {
    var best = null;
    edges.forEach(function (e, i) {
      targets.forEach(function (t) {
        var d = t - e;
        if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, at: t };
      });
    });
    return best;
  }

  // The other boxes don't move during a drag, so their edges are measured
  // once per drag (freeTargetCache is set while one is under way).
  var freeTargetCache = null;
  function freeTargets(row, page, size, axis) {
    var key = page + axis;
    if (freeTargetCache && freeTargetCache[key]) return freeTargetCache[key];
    var list = axis === "x" ? [0, printWidth() / 2, printWidth()] : [0, printPageH() / 2, printPageH()];
    var z = window.ebZoom ? window.ebZoom() : 1;
    var skip = Array.isArray(row) ? row : [row];
    rowsForPrint().forEach(function (r) {
      if (skip.indexOf(r) >= 0 || (getRowConfig(r).print || {}).hide) return;
      var f = (getRowConfig(r).print || {}).free;
      if (!f || (f.page || 0) !== page) return;
      if (axis === "x") { var w = rowPrintBox(r).visW; list.push(f.x, f.x + w / 2, f.x + w); }
      else { var h = r.getBoundingClientRect().height / z; list.push(f.y, f.y + h / 2, f.y + h); }
    });
    if (freeTargetCache) freeTargetCache[key] = list;
    return list;
  }

  function moveFreeRow(row, nx, nyAbs, useSnap) {
    var H = printPageH(), z = window.ebZoom ? window.ebZoom() : 1;
    var w = rowPrintBox(row).visW, h = row.getBoundingClientRect().height / z;
    var n = printPageCount();
    var page = Math.max(0, Math.min(n - 1, Math.floor((nyAbs + h / 2) / (H + PAGE_GAP))));
    var ny = nyAbs - page * (H + PAGE_GAP);
    clearGuides();
    if (useSnap) {
      var thr = 8 / z;
      var sx = snapAxis([nx, nx + w / 2, nx + w], freeTargets(row, page, w, "x"), thr);
      var sy = snapAxis([ny, ny + h / 2, ny + h], freeTargets(row, page, h, "y"), thr);
      if (freePref("grid", true)) {
        var gx = Math.round(nx / GRID) * GRID, gy = Math.round(ny / GRID) * GRID;
        if (!sx && Math.abs(gx - nx) <= thr) sx = { d: gx - nx, at: gx };
        if (!sy && Math.abs(gy - ny) <= thr) sy = { d: gy - ny, at: gy };
      }
      if (sx) { nx += sx.d; drawGuide(true, sx.at, page); }
      if (sy) { ny += sy.d; drawGuide(false, sy.at, page); }
    }
    return { x: Math.round(nx), y: Math.round(ny), page: page };
  }

  function startFreeMove(e, row) {
    e.preventDefault();
    e.stopPropagation();
    if (isLocked(row)) return;
    freeTargetCache = {};
    var tip = document.createElement("div");
    tip.className = "eb-p-size-tip";
    tip.hidden = true;
    document.body.appendChild(tip);
    var f0 = Object.assign({ x: 0, y: 0, page: 0 }, (getRowConfig(row).print || {}).free);
    var z = window.ebZoom ? window.ebZoom() : 1;
    var abs0 = f0.page * (printPageH() + PAGE_GAP) + f0.y;
    var x0 = e.clientX, y0 = e.clientY, pos = f0;
    function move(ev) {
      pos = Object.assign({}, f0, moveFreeRow(row, f0.x + (ev.clientX - x0) / z, abs0 + (ev.clientY - y0) / z, freePref("snap", true) && !ev.metaKey));   // keeps its layer (z)
      placeFreeRow(row, pos);
      syncPrintHandles();
      positionTip(tip, ev, pos);
    }
    function up() {
      onMove.flush();
      tip.remove();
      freeTargetCache = null;
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      clearGuides();
      var cfg = getRowConfig(row);
      cfg.print = Object.assign({}, cfg.print, { free: pos });
      setRowConfig(row, cfg);
      refreshPrintHandles();
    }
    var onMove = perFrame(move);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }

  // =======================================================================
  // Several boxes at once: Shift-click adds / removes boxes; dragging the
  // grip, the arrow keys and the align / layer buttons then act on all of
  // them. ⌘G groups them (clicking any member selects the whole group
  // afterwards); ⇧⌘G ungroups.
  // =======================================================================
  var multiSel = [];
  function groupOf(row) { return ((getRowConfig(row).print || {}).free || {}).group || null; }
  function groupMembers(gid) { return rowsForPrint().filter(function (r) { return groupOf(r) === gid; }); }
  function expandGroups(rows) {
    var out = [];
    rows.forEach(function (r) {
      var g = groupOf(r);
      (g ? groupMembers(g) : [r]).forEach(function (m) { if (out.indexOf(m) < 0) out.push(m); });
    });
    return out;
  }
  function activeSet() {
    multiSel = multiSel.filter(function (r) { return r.isConnected && !(getRowConfig(r).print || {}).hide; });
    return printFree() && multiSel.length > 1 ? multiSel : null;
  }
  function absBox(row) {
    var f = Object.assign({ x: 0, y: 0, page: 0 }, (getRowConfig(row).print || {}).free);
    var z = window.ebZoom ? window.ebZoom() : 1;
    return { x: f.x, y: (f.page || 0) * (printPageH() + PAGE_GAP) + f.y, w: rowPrintBox(row).visW, h: row.getBoundingClientRect().height / z, f: f };
  }
  function unionBox(boxes) {
    var x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    boxes.forEach(function (b) { x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h); });
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }
  function setFreeOf(row, f) {
    var cfg = getRowConfig(row);
    cfg.print = Object.assign({}, cfg.print, { free: f });
    setRowConfig(row, cfg);
  }
  // Moves each box by the same amount, working out which page it lands on.
  function shiftedFree(b, ddx, ddy) {
    var H = printPageH(), n = printPageCount();
    var ny = b.y + ddy;
    var page = Math.max(0, Math.min(n - 1, Math.floor((ny + b.h / 2) / (H + PAGE_GAP))));
    return Object.assign({}, b.f, { x: Math.round(b.x + ddx), y: Math.round(ny - page * (H + PAGE_GAP)), page: page });
  }

  // Where the box is while it's dragged: X and Y on its page, in px like the panel.
  function positionTip(tip, ev, f) {
    tip.hidden = false;
    tip.textContent = "X " + f.x + "  Y " + f.y + (printPageCount() > 1 ? "  · page " + ((f.page || 0) + 1) : "");
    tip.style.left = (ev.clientX + 14) + "px";
    tip.style.top = (ev.clientY + 14) + "px";
  }

  function startFreeMoveSet(e, rows) {
    e.preventDefault();
    e.stopPropagation();
    rows = rows.filter(function (r) { return !isLocked(r); });
    if (!rows.length) return;
    freeTargetCache = {};
    var tip = document.createElement("div");
    tip.className = "eb-p-size-tip";
    tip.hidden = true;
    document.body.appendChild(tip);
    var z = window.ebZoom ? window.ebZoom() : 1;
    var H = printPageH();
    var boxes = rows.map(absBox), u = unionBox(boxes);
    var x0 = e.clientX, y0 = e.clientY, ddx = 0, ddy = 0;
    function move(ev) {
      var nx = u.x + (ev.clientX - x0) / z, nyAbs = u.y + (ev.clientY - y0) / z;
      clearGuides();
      if (freePref("snap", true) && !ev.metaKey) {
        var page = Math.max(0, Math.floor((nyAbs + u.h / 2) / (H + PAGE_GAP)));
        var ny = nyAbs - page * (H + PAGE_GAP), thr = 8 / z;
        var sx = snapAxis([nx, nx + u.w / 2, nx + u.w], freeTargets(rows, page, 0, "x"), thr);
        var sy = snapAxis([ny, ny + u.h / 2, ny + u.h], freeTargets(rows, page, 0, "y"), thr);
        if (freePref("grid", true)) {
          var gx = Math.round(nx / GRID) * GRID, gy = Math.round(ny / GRID) * GRID;
          if (!sx && Math.abs(gx - nx) <= thr) sx = { d: gx - nx, at: gx };
          if (!sy && Math.abs(gy - ny) <= thr) sy = { d: gy - ny, at: gy };
        }
        if (sx) { nx += sx.d; drawGuide(true, sx.at, page); }
        if (sy) { nyAbs += sy.d; drawGuide(false, sy.at, page); }
      }
      ddx = nx - u.x; ddy = nyAbs - u.y;
      rows.forEach(function (r, i) { placeFreeRow(r, shiftedFree(boxes[i], ddx, ddy)); });
      syncPrintHandles();
      positionTip(tip, ev, shiftedFree({ x: u.x, y: u.y, h: u.h, f: {} }, ddx, ddy));
    }
    function up() {
      onMove.flush();
      tip.remove();
      freeTargetCache = null;
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      clearGuides();
      rows.forEach(function (r, i) { setFreeOf(r, shiftedFree(boxes[i], ddx, ddy)); });
      refreshPrintHandles();
    }
    var onMove = perFrame(move);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }

  // A set or group scales like one container: every box in it grows or
  // shrinks by the same amount, about the corner opposite the one dragged.
  function startSetScale(e, rows, corner) {
    e.preventDefault();
    e.stopPropagation();
    printDragActive = true;
    var z = window.ebZoom ? window.ebZoom() : 1;
    var boxes = rows.map(absBox), u = unionBox(boxes);
    var starts = rows.map(function (r) { return Object.assign({}, getRowConfig(r).print); });
    var sx = corner.indexOf("e") >= 0 ? 1 : -1, sy = corner.indexOf("s") >= 0 ? 1 : -1;
    var ax = sx > 0 ? u.x : u.x + u.w, ay = sy > 0 ? u.y : u.y + u.h;
    var kMin = Math.max.apply(null, starts.map(function (p) { return 0.3 / (p.scale || 1); }));
    var kMax = Math.min.apply(null, starts.map(function (p) { return 3 / (p.scale || 1); }));
    var x0 = e.clientX;
    var tip = document.createElement("div");
    tip.className = "eb-p-size-tip";
    document.body.appendChild(tip);
    function move(ev) {
      var k = clamp((u.w + (ev.clientX - x0) / z * sx) / u.w, kMin, kMax);
      rows.forEach(function (r, i) {
        var b = boxes[i], p = Object.assign({}, starts[i]);
        p.scale = Math.round((p.scale || 1) * k * 1000) / 1000;
        if (p.scale === 1) delete p.scale;
        p.free = shiftedFree({ x: ax + (b.x - ax) * k, y: ay + (b.y - ay) * k, h: b.h * k, f: b.f }, 0, 0);
        var cfg = getRowConfig(r);
        cfg.print = p;
        setRowConfig(r, cfg);
      });
      tip.textContent = Math.round(k * 100) + "%";
      tip.style.left = (ev.clientX + 14) + "px";
      tip.style.top = (ev.clientY + 14) + "px";
      syncPrintHandles();
    }
    function up() {
      onMove.flush();
      freeTargetCache = null;
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      printDragActive = false;
      rows.forEach(function (r) { schedulePrintFit(r); });
      tip.remove();
      renderInspector();
      updatePageMarkers();
    }
    var onMove = perFrame(move);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }

  function alignSet(rows, how) {
    var H = printPageH(), W = printWidth();
    var boxes = rows.map(absBox), u = unionBox(boxes);
    var page = Math.max(0, Math.floor((u.y + u.h / 2) / (H + PAGE_GAP)));
    var uy = u.y - page * (H + PAGE_GAP);
    var ddx = 0, ddy = 0;
    if (how === "left") ddx = -u.x;
    if (how === "center") ddx = Math.round((W - u.w) / 2) - u.x;
    if (how === "right") ddx = Math.round(W - u.w) - u.x;
    if (how === "top") ddy = -uy;
    if (how === "middle") ddy = Math.round((H - u.h) / 2) - uy;
    if (how === "bottom") ddy = Math.round(H - u.h) - uy;
    rows.forEach(function (r, i) { setFreeOf(r, shiftedFree(boxes[i], ddx, ddy)); });
    refreshPrintHandles();
  }

  // The whole set to the front (or back) of each page, keeping its own order.
  function reorderSet(rows, toFront) {
    var pages = {};
    rows.forEach(function (r) { pages[((getRowConfig(r).print || {}).free || {}).page || 0] = true; });
    Object.keys(pages).forEach(function (pg) {
      var stack = freeStack(+pg);
      var mine = stack.filter(function (r) { return rows.indexOf(r) >= 0; });
      var rest = stack.filter(function (r) { return rows.indexOf(r) < 0; });
      (toFront ? rest.concat(mine) : mine.concat(rest)).forEach(function (r, k) {
        var f = getRowConfig(r).print.free;
        if ((f.z || 0) !== k) setFreeOf(r, Object.assign({}, f, { z: k }));
      });
    });
    refreshPrintHandles();
  }

  function groupSet(rows) {
    var gid = "g" + Date.now().toString(36);
    rows.forEach(function (r) { setFreeOf(r, Object.assign({}, getRowConfig(r).print.free, { group: gid })); });
    multiSel = rows.slice();
    refreshPrintHandles();
  }
  function ungroupSet(rows) {
    rows.forEach(function (r) {
      var f = Object.assign({}, getRowConfig(r).print.free);
      delete f.group;
      setFreeOf(r, f);
    });
    multiSel = [];
    refreshPrintHandles();
  }

  // Tools for a set of boxes: an outline on each, and one bar / grip for all.
  function renderSetTools(rows) {
    rows.forEach(function (r) {
      var c = r.querySelector(".eb-row-content");
      if (c) toolLayer(c, "eb-p-multi");
    });
    var u = unionBox(rows.map(absBox));
    var o = document.createElement("div");
    o.className = "eb-p-overlay eb-p-set";
    o.style.left = u.x + "px"; o.style.top = u.y + "px";
    o.style.width = u.w + "px"; o.style.height = u.h + "px";
    o._ebRows = rows;
    canvas.appendChild(o);
    ["nw", "ne", "sw", "se"].forEach(function (corner) {
      var h = document.createElement("div");
      h.className = "eb-p-handle eb-p-handle-" + corner;
      h.title = "Drag to scale all " + rows.length + " boxes together";
      h.addEventListener("pointerdown", function (e) { startSetScale(e, rows, corner); });
      o.appendChild(h);
    });
    var grouped = rows.every(function (r) { return groupOf(r) && groupOf(r) === groupOf(rows[0]); });
    var grip = document.createElement("div");
    grip.className = "eb-p-handle eb-p-move";
    grip.textContent = "✥";
    grip.title = "Drag to move these " + rows.length + " boxes together";
    grip.addEventListener("pointerdown", function (e) {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      startFreeMoveSet(e, rows);
    });
    o.appendChild(grip);
    var bar = document.createElement("div");
    bar.className = "eb-p-handle eb-p-arrange";
    bar.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    var label = document.createElement("span");
    label.className = "eb-p-set-label";
    label.textContent = grouped ? "Group of " + rows.length : rows.length + " boxes";
    bar.appendChild(label);
    [
      ["|"],
      ["⇤", "Line the set up with the left edge of the page", function () { alignSet(rows, "left"); }],
      ["↔", "Centre the set across the page", function () { alignSet(rows, "center"); }],
      ["⇥", "Line the set up with the right edge of the page", function () { alignSet(rows, "right"); }],
      ["|"],
      ["⤒", "Top of the page", function () { alignSet(rows, "top"); }],
      ["↕", "Middle of the page", function () { alignSet(rows, "middle"); }],
      ["⤓", "Bottom of the page", function () { alignSet(rows, "bottom"); }],
      ["|"],
      ["⇹", "Space evenly across (3 or more boxes)", function () { distributeSet(rows, "x"); }, rows.length < 3],
      ["⇳", "Space evenly up and down (3 or more boxes)", function () { distributeSet(rows, "y"); }, rows.length < 3],
      ["Same W", "Make every box as wide as the one you clicked last", function () { matchSizeSet(rows, "w"); }],
      ["Same H", "Make every box as tall as the one you clicked last", function () { matchSizeSet(rows, "h"); }],
      ["|"],
      ["To front", "Bring these boxes in front of the others (⇧⌘])", function () { reorderSet(rows, true); }],
      ["To back", "Send these boxes behind the others (⇧⌘[)", function () { reorderSet(rows, false); }],
      ["|"],
      grouped ? ["Ungroup", "Split the group back into separate boxes (⇧⌘G)", function () { ungroupSet(rows); }]
              : ["Group", "Make these one group that moves together (⌘G)", function () { groupSet(rows); }]
    ].forEach(function (bdef) {
      if (bdef[0] === "|") { var sep = document.createElement("span"); sep.className = "eb-p-arrange-sep"; bar.appendChild(sep); return; }
      var bt = document.createElement("button");
      bt.type = "button";
      bt.textContent = bdef[0];
      bt.title = bdef[1];
      if (bdef[3]) bt.disabled = true;
      bt.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); bdef[2](); });
      bar.appendChild(bt);
    });
    o.appendChild(bar);
  }

  // Shift-click adds / removes a box; a plain click on a grouped box selects its group.
  canvas.addEventListener("click", function (e) {
    if (!printFree() || e.altKey) return;
    if (e.target.closest && e.target.closest(".eb-p-overlay")) return;
    var row = e.target.closest && e.target.closest(".eb-row");
    if (e.shiftKey && row) {
      e.preventDefault();
      e.stopPropagation();
      var base = activeSet() ? multiSel.slice() : (selection.row ? expandGroups([selection.row]) : []);
      var add = expandGroups([row]);
      var had = base.indexOf(row) >= 0;
      base = had ? base.filter(function (r) { return add.indexOf(r) < 0; })
                 : base.concat(add.filter(function (r) { return base.indexOf(r) < 0; }));
      multiSel = base;
      if (!base.length) clearSelection();
      else selectRow(had ? base[0] : row);
      return;
    }
    multiSel = [];
    if (row && groupOf(row)) {
      var gid = groupOf(row);
      setTimeout(function () { multiSel = groupMembers(gid); refreshPrintHandles(); }, 0);
    }
  }, true);

  // ⌘G groups the selected boxes, ⇧⌘G ungroups.
  document.addEventListener("keydown", function (e) {
    if (!printFree() || !e.metaKey || e.code !== "KeyG" || isTypingTarget(e.target)) return;
    var set = activeSet();
    if (!set) return;
    e.preventDefault();
    if (e.shiftKey) ungroupSet(set); else groupSet(set);
  });

  // Line a box up with the page: left / centre / right, top / middle / bottom.
  function alignFree(row, how) {
    var cfg = getRowConfig(row);
    var f = Object.assign({ x: 0, y: 0, page: 0 }, (cfg.print || {}).free);
    var z = window.ebZoom ? window.ebZoom() : 1;
    var w = rowPrintBox(row).visW, h = row.getBoundingClientRect().height / z;
    var W = printWidth(), H = printPageH();
    if (how === "left") f.x = 0;
    if (how === "center") f.x = Math.round((W - w) / 2);
    if (how === "right") f.x = Math.round(W - w);
    if (how === "top") f.y = 0;
    if (how === "middle") f.y = Math.round((H - h) / 2);
    if (how === "bottom") f.y = Math.round(H - h);
    cfg.print = Object.assign({}, cfg.print, { free: f });
    setRowConfig(row, cfg);
    refreshPrintHandles();
  }

  // Stacking order of the boxes on one page (bottom first).
  function freeStack(page) {
    var rows = rowsForPrint();
    return rows.filter(function (r) { var f = (getRowConfig(r).print || {}).free; return f && (f.page || 0) === page; })
      .sort(function (a, b) {
        var za = getRowConfig(a).print.free.z || 0, zb = getRowConfig(b).print.free.z || 0;
        return za !== zb ? za - zb : rows.indexOf(a) - rows.indexOf(b);
      });
  }

  // "forward" / "backward" one step, or all the way to the "front" / "back".
  function reorderFree(row, dir) {
    var f = (getRowConfig(row).print || {}).free;
    if (!f) return;
    var stack = freeStack(f.page || 0);
    var i = stack.indexOf(row);
    stack.splice(i, 1);
    var j = dir === "front" ? stack.length : dir === "back" ? 0 : dir === "forward" ? Math.min(stack.length, i + 1) : Math.max(0, i - 1);
    stack.splice(j, 0, row);
    stack.forEach(function (r, k) {
      var cfg = getRowConfig(r);
      if ((cfg.print.free.z || 0) === k) return;
      cfg.print = Object.assign({}, cfg.print, { free: Object.assign({}, cfg.print.free, { z: k }) });
      setRowConfig(r, cfg);
    });
    refreshPrintHandles();
  }

  // ⌥-click: select the box underneath the one on top (click again to go deeper).
  canvas.addEventListener("click", function (e) {
    if (!printFree() || !e.altKey) return;
    var under = [];
    document.elementsFromPoint(e.clientX, e.clientY).forEach(function (n) {
      var r = n.closest && n.closest(".eb-row");
      if (r && under.indexOf(r) < 0) under.push(r);
    });
    if (!under.length) return;
    e.preventDefault();
    e.stopPropagation();
    var i = under.indexOf(selection.row);
    // nothing (or something else) selected: start with the box just under the top one
    selectRow(i < 0 ? (under[1] || under[0]) : under[(i + 1) % under.length]);
  }, true);

  // ⌘] / ⌘[ : forward / backward · ⇧⌘] / ⇧⌘[ : to front / to back (like Photoshop).
  document.addEventListener("keydown", function (e) {
    if (!printFree() || !selection.row || !selection.row.isConnected || !e.metaKey || isTypingTarget(e.target)) return;
    if (e.code !== "BracketRight" && e.code !== "BracketLeft") return;
    e.preventDefault();
    var up = e.code === "BracketRight";
    var set = activeSet();
    if (set) { reorderSet(set, up); return; }
    reorderFree(selection.row, e.shiftKey ? (up ? "front" : "back") : (up ? "forward" : "backward"));
  });

  // Arrow keys nudge the selected box 1 px (Shift: one grid square).
  document.addEventListener("keydown", function (e) {
    if (!printFree() || !selection.row || !selection.row.isConnected) return;
    if (!/^Arrow/.test(e.key) || e.altKey || e.metaKey || isTypingTarget(e.target)) return;
    e.preventDefault();
    var step = e.shiftKey ? GRID : 1;
    (activeSet() || [selection.row]).filter(function (r) { return !isLocked(r); }).forEach(function (r) {
      var cfg = getRowConfig(r);
      var f = Object.assign({ x: 0, y: 0, page: 0 }, (cfg.print || {}).free);
      if (e.key === "ArrowLeft") f.x -= step;
      if (e.key === "ArrowRight") f.x += step;
      if (e.key === "ArrowUp") f.y -= step;
      if (e.key === "ArrowDown") f.y += step;
      cfg.print = Object.assign({}, cfg.print, { free: f });
      setRowConfig(r, cfg);
    });
    refreshPrintHandles();
  });
  // =======================================================================
  // Print view tools. Move (V): press anywhere on a box to select it and
  // drag it around the page; nothing inside can be typed into, picked or
  // deleted by accident, but the corners still resize it. Edit (T): the
  // normal editor — click into text and pictures to change them.
  // Double-clicking a block in Move switches to Edit right there.
  // =======================================================================
  var printToolNow;   // "move" / "edit", read lazily (applyDevicePreview can run before this line)
  function printTool() {
    if (!printToolNow) {
      try { printToolNow = localStorage.getItem("eb.print.tool") === "edit" ? "edit" : "move"; } catch (e) { printToolNow = "move"; }
    }
    return printToolNow;
  }
  function printMoveMode() { return devicePreview.mode === "print" && printTool() === "move"; }
  function syncPrintToolUI() {
    var print = devicePreview.mode === "print";
    document.body.classList.toggle("eb-print-move", print && printTool() === "move");
    var bar = document.getElementById("eb-print-modebar");
    if (!bar) return;
    bar.hidden = !print;
    Array.prototype.forEach.call(bar.querySelectorAll("button[data-tool]"), function (b) {
      var on = b.dataset.tool === printTool();
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }
  function setPrintTool(tool) {
    printToolNow = tool === "edit" ? "edit" : "move";
    try { localStorage.setItem("eb.print.tool", printToolNow); } catch (e) {}
    syncPrintToolUI();
    if (printToolNow !== "move") return;
    var a = document.activeElement;
    if (a && canvas.contains(a) && a.blur) a.blur();
    var sel = window.getSelection && window.getSelection();
    if (sel && sel.anchorNode && canvas.contains(sel.anchorNode)) sel.removeAllRanges();
    if (selection.type === "element" && selection.row) selectRow(selection.row);
  }
  (function () {
    var bar = document.getElementById("eb-print-modebar");
    if (bar) bar.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-tool]");
      if (b) setPrintTool(b.dataset.tool);
    });
  })();

  // V: Move · T: Edit (not while typing).
  document.addEventListener("keydown", function (e) {
    if (devicePreview.mode !== "print" || e.metaKey || e.ctrlKey || e.altKey || e.repeat || isTypingTarget(e.target)) return;
    var k = e.key.toLowerCase();
    if (k !== "v" && k !== "t") return;
    e.preventDefault();
    setPrintTool(k === "v" ? "move" : "edit");
  });

  function moveModeRow(e) {
    if (!printMoveMode()) return null;
    var t = e.target;
    if (!t || !t.closest || !canvas.contains(t) || t.closest(".eb-p-overlay")) return null;
    return t.closest(".eb-row");
  }

  // Move: pressing on a box selects it (its group, if it has one); dragging it
  // past a few pixels moves it (Free layout).
  document.addEventListener("mousedown", function (e) {
    if (e.button !== 0) return;
    var row = moveModeRow(e);
    if (!row || isLocked(row)) return;   // locked: the drag-select below takes it
    e.preventDefault();   // no caret, no text selection, no picture drag
    e.stopPropagation();
    var a = document.activeElement;
    if (a && canvas.contains(a) && a.blur) a.blur();
    if (e.shiftKey || e.altKey) return;   // the click handlers add to / dig through the selection
    var set = activeSet(), moving = null;
    if (set && set.indexOf(row) >= 0) moving = set.filter(function (r) { return !isLocked(r); });
    else {
      multiSel = [];
      if (selection.type !== "row" || selection.row !== row) selectRow(row);
      if (printFree() && groupOf(row)) {
        multiSel = groupMembers(groupOf(row));
        refreshPrintHandles();
        moving = activeSet();
      }
    }
    if (!printFree()) return;
    var down = e;
    function mv(ev) {
      if (Math.abs(ev.clientX - down.clientX) + Math.abs(ev.clientY - down.clientY) < 4) return;
      done();
      if (moving) startFreeMoveSet(down, moving); else startFreeMove(down, row);
    }
    function done() {
      document.removeEventListener("pointermove", mv);
      document.removeEventListener("pointerup", done);
    }
    document.addEventListener("pointermove", mv);
    document.addEventListener("pointerup", done);
  }, true);

  // The press already selected the box; keep the click from reaching the blocks inside.
  document.addEventListener("click", function (e) {
    if (moveModeRow(e) && !e.shiftKey && !e.altKey) e.stopPropagation();
  }, true);

  // Double-click a block in Move to start editing it right there.
  document.addEventListener("dblclick", function (e) {
    var row = moveModeRow(e);
    if (!row) return;
    e.preventDefault();
    e.stopPropagation();
    setPrintTool("edit");
    var el = e.target.closest(".eb-element");
    if (!el) return;
    selectElement(el);
    var ed = e.target.closest(".eb-editable") || el.querySelector(".eb-editable");
    if (!ed) return;
    ed.focus();
    var r = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
    if (r && ed.contains(r.startContainer)) {
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
  }, true);

  // =======================================================================
  // Handy extras: Space-to-pan, drag-to-select, locked boxes, copy / paste /
  // duplicate, copy style, distribute and match size, the right-click menu,
  // undo labels, the shortcuts sheet and the team's brand kit.
  // =======================================================================

  // Short confirmation at the bottom of the window ("Undo: moved a box").
  var toastEl = null, toastTimer = null;
  function showToast(text) {
    if (!text) return;
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "eb-toast";
      toastEl.setAttribute("role", "status");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("show"); }, 1800);
  }

  // A click that ends a drag-select shouldn't also deselect what it picked.
  var swallowClick = false;
  document.addEventListener("click", function (e) {
    if (!swallowClick) return;
    swallowClick = false;
    e.preventDefault();
    e.stopPropagation();
  }, true);
  function swallowNextClick() {
    swallowClick = true;
    setTimeout(function () { swallowClick = false; }, 0);
  }

  // ---- Hold Space and drag to pan around the page ------------------------
  var spaceDown = false;
  function endPan() {
    spaceDown = false;
    document.body.classList.remove("eb-panning", "eb-panning-active");
  }
  document.addEventListener("keydown", function (e) {
    if (e.code !== "Space" || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
    if (document.querySelector(".eb-shortcuts:not([hidden])")) return;
    e.preventDefault();
    if (!spaceDown) { spaceDown = true; document.body.classList.add("eb-panning"); }
  }, true);
  document.addEventListener("keyup", function (e) { if (e.code === "Space" && spaceDown) endPan(); }, true);
  window.addEventListener("blur", endPan);
  document.addEventListener("pointerdown", function (e) {
    if (!spaceDown || e.button !== 0) return;
    var wrap = document.querySelector(".eb-canvas-wrap");
    if (!wrap || !wrap.contains(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var x0 = e.clientX, y0 = e.clientY, l0 = wrap.scrollLeft, t0 = wrap.scrollTop;
    document.body.classList.add("eb-panning-active");
    var onMove = perFrame(function (ev) {
      wrap.scrollLeft = l0 - (ev.clientX - x0);
      wrap.scrollTop = t0 - (ev.clientY - y0);
    });
    function up() {
      onMove.flush();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      document.body.classList.remove("eb-panning-active");
      swallowNextClick();
    }
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }, true);

  // ---- Locked boxes ------------------------------------------------------
  // A locked box stays where it is: it can't be dragged, resized or nudged,
  // and in the Move tool pressing on it starts a drag-select instead (handy
  // for backgrounds). Right-click it, or select it in Edit, to unlock.
  function isLocked(row) { return !!(getRowConfig(row).print || {}).lock; }
  function setLocked(rows, on) {
    rows.forEach(function (r) {
      var c = getRowConfig(r), p = Object.assign({}, c.print);
      if (on) p.lock = true; else delete p.lock;
      c.print = p;
      setRowConfig(r, c);
    });
    showToast(on ? (rows.length > 1 ? "Locked " + rows.length + " boxes" : "Locked") : (rows.length > 1 ? "Unlocked " + rows.length + " boxes" : "Unlocked"));
    renderInspector();
  }

  // ---- Drag on empty page space to select several boxes -----------------
  function applyBoxSelection(rows) {
    if (!rows.length) { multiSel = []; if (selection.type) clearSelection(); return; }
    multiSel = rows.length > 1 ? rows.slice() : [];
    if (selection.type === "row" && rows.indexOf(selection.row) >= 0) refreshPrintHandles();
    else selectRow(rows[0]);
  }
  function startMarquee(e) {
    var z = window.ebZoom ? window.ebZoom() : 1;
    function pt(ev) { var c = canvas.getBoundingClientRect(); return { x: (ev.clientX - c.left) / z, y: (ev.clientY - c.top) / z }; }
    var p0 = pt(e), box = null, lastKey = null;
    var base = e.shiftKey ? (activeSet() ? multiSel.slice() : (selection.row ? expandGroups([selection.row]) : [])) : [];
    var cands = rowsForPrint().filter(function (r) {
      var p = getRowConfig(r).print || {};
      return !p.hide && !p.lock && !invisibleRow(r) && r.querySelector(".eb-row-content");
    }).map(function (r) { return { r: r, b: canvasBox(r.querySelector(".eb-row-content")) }; });
    function move(ev) {
      var p = pt(ev);
      if (!box) {
        if (Math.abs(p.x - p0.x) + Math.abs(p.y - p0.y) < 4 / z) return;
        box = document.createElement("div");
        box.className = "eb-marquee";
        canvas.appendChild(box);
      }
      var x1 = Math.min(p0.x, p.x), y1 = Math.min(p0.y, p.y), x2 = Math.max(p0.x, p.x), y2 = Math.max(p0.y, p.y);
      box.style.left = x1 + "px"; box.style.top = y1 + "px";
      box.style.width = (x2 - x1) + "px"; box.style.height = (y2 - y1) + "px";
      var hits = cands.filter(function (c) { return c.b.x < x2 && c.b.x + c.b.w > x1 && c.b.y < y2 && c.b.y + c.b.h > y1; })
        .map(function (c) { return c.r; });
      var sel = expandGroups(base.concat(hits.filter(function (h) { return base.indexOf(h) < 0; })));
      var key = sel.map(function (r) { return r.dataset.rowId; }).join(",");
      if (key === lastKey) return;
      lastKey = key;
      applyBoxSelection(sel);
    }
    function up() {
      onMove.flush();
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", up);
      if (box) { box.remove(); swallowNextClick(); }
      else if (!e.shiftKey && selection.type) { multiSel = []; clearSelection(); }
    }
    var onMove = perFrame(move);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", up);
  }
  document.addEventListener("mousedown", function (e) {
    if (e.button !== 0 || !printFree() || spaceDown) return;
    var t = e.target, wrap = document.querySelector(".eb-canvas-wrap");
    if (!t || !t.closest || !(canvas.contains(t) || t === wrap)) return;
    if (t.closest(".eb-p-overlay, .eb-popover")) return;
    var row = t.closest(".eb-row");
    if (row && !(printMoveMode() && isLocked(row))) return;
    e.preventDefault();
    e.stopPropagation();
    var a = document.activeElement;
    if (a && canvas.contains(a) && a.blur) a.blur();
    startMarquee(e);
  }, true);

  function selectAllBoxes() {
    applyBoxSelection(rowsForPrint().filter(function (r) {
      var p = getRowConfig(r).print || {};
      return !p.hide && !p.lock && !invisibleRow(r);
    }));
  }

  // ---- Copy / cut / paste / duplicate -------------------------------------
  // Boxes (rows) and blocks go onto the editor's own clipboard, which every
  // window shares, so you can paste into another project too. Anything pasted
  // or duplicated in Print view is print-only, like other boxes added there.
  var memClip = null;
  function clipWrite(o) { memClip = o; try { localStorage.setItem("eb.clipboard", JSON.stringify(o)); } catch (e) {} }
  function clipRead() {
    try { var s = localStorage.getItem("eb.clipboard"); if (s) return JSON.parse(s); } catch (e) {}
    return memClip;
  }
  function selNoun(set) {
    if (set) return set.length + " boxes";
    if (selection.type === "element") return "block";
    return ovrLayer === "print" ? "box" : "row";
  }
  function copySelection() {
    var set = activeSet();
    if (set) clipWrite({ kind: "rows", rows: set.map(rowToData) });
    else if (selection.type === "element" && selection.element && selection.element.isConnected) clipWrite({ kind: "element", data: elementToData(selection.element) });
    else if (selection.type === "row" && selection.row && selection.row.isConnected) clipWrite({ kind: "rows", rows: [rowToData(selection.row)] });
    else return false;
    showToast("Copied " + selNoun(set));
    return true;
  }
  function newGroupId() { return "g" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pasteRows(datas, after) {
    var print = ovrLayer === "print", made = [], groups = {};
    var anchor = after && after.isConnected ? after : null;
    datas.forEach(function (d) {
      var copy = buildRowFromData(JSON.parse(JSON.stringify(d)));
      var cc = getRowConfig(copy), p = Object.assign({}, cc.print);
      if (print) {
        p.only = true;
        delete p.hide;
        delete p.lock;
        if (p.free) {
          var f = Object.assign({}, p.free);
          if (printFree()) { f.x = (f.x || 0) + 24; f.y = (f.y || 0) + 24; }
          if (f.group) f.group = groups[f.group] || (groups[f.group] = newGroupId());
          p.free = f;
        }
      } else delete p.only;
      cc.print = p;
      setRowConfig(copy, cc);
      if (anchor) anchor.parentNode.insertBefore(copy, anchor.nextSibling);
      else canvas.appendChild(copy);
      anchor = copy;
      made.push(copy);
    });
    updateEmptyState();
    multiSel = made.length > 1 ? made.slice() : [];
    selectRow(made[0]);
    if (print) { updatePageMarkers(); schedulePrintFit(made[0]); }
    return made;
  }
  function pasteElement(data, after, intoRow) {
    var print = ovrLayer === "print";
    data = JSON.parse(JSON.stringify(data));
    if (print) {
      data.print = Object.assign({}, data.print, { only: true });
      delete data.print.hide;
    } else if (data.print) delete data.print.only;
    var copy = createElementNode(data.type);
    if (!copy) return false;
    applyElementData(copy, data);
    if (after && after.isConnected) after.parentNode.insertBefore(copy, after.nextSibling);
    else {
      var zone = intoRow && intoRow.querySelector(".eb-column-drop");
      if (!zone) return false;
      zone.appendChild(copy);
    }
    refreshColumnEmptyHint(copy.closest(".eb-column"));
    if (printMoveMode()) selectRow(copy.closest(".eb-row")); else selectElement(copy);
    if (print) schedulePrintFit(copy);
    return true;
  }
  function pasteFromClip() {
    var clip = clipRead();
    if (!clip) return false;
    var set = activeSet();
    var row = set ? set[set.length - 1] : selection.row;
    if (clip.kind === "rows" && clip.rows && clip.rows.length) {
      pasteRows(clip.rows, row);
      showToast("Pasted " + (clip.rows.length > 1 ? clip.rows.length + " " + (ovrLayer === "print" ? "boxes" : "rows") : (ovrLayer === "print" ? "box" : "row")));
      return true;
    }
    if (clip.kind === "element" && clip.data) {
      var ok = pasteElement(clip.data, selection.type === "element" ? selection.element : null, row);
      if (ok) showToast("Pasted block");
      else showToast("Select a box first, then paste the block into it");
      return ok;
    }
    return false;
  }
  function duplicateSelection() {
    var set = activeSet();
    if (set) { pasteRows(set.map(rowToData), set[set.length - 1]); showToast("Duplicated " + set.length + " boxes"); return true; }
    if (selection.type === "element" && selection.element && selection.element.isConnected) {
      pasteElement(elementToData(selection.element), selection.element);
      showToast("Duplicated block");
      return true;
    }
    if (selection.type === "row" && selection.row && selection.row.isConnected) {
      pasteRows([rowToData(selection.row)], selection.row);
      showToast("Duplicated " + (ovrLayer === "print" ? "box" : "row"));
      return true;
    }
    return false;
  }

  // ---- Copy style / paste style ------------------------------------------
  // A box's background, border and corners (and its cards'), or a text
  // block's font, size, colour, alignment and weight.
  var BOX_STYLE_KEYS = ["bgColor", "contentBgColor", "contentBgImage", "borderStyle", "borderWidth", "borderColor", "cornerRadius"];
  var CARD_STYLE_KEYS = ["bgColor", "borderStyle", "borderWidth", "borderColor", "cornerRadius"];
  function pickKeys(o, keys) { var r = {}; keys.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
  function isTextEl(el) { return !!el && /^(text|header)$/.test(el.dataset.elementType); }
  function readStyleClip() { try { return JSON.parse(localStorage.getItem("eb.styleClip") || "null"); } catch (e) { return null; } }
  function canPasteStyle() {
    var c = readStyleClip();
    if (!c) return false;
    if (c.kind === "text") return selection.type === "element" && isTextEl(selection.element);
    return selection.type === "row" || !!activeSet();
  }
  function copyStyle() {
    var print = ovrLayer === "print", clip = null;
    if (selection.type === "element" && isTextEl(selection.element)) {
      var el = selection.element, ed = el.querySelector(".eb-editable");
      var w = getStyleWrapper(ed, false), ws = w ? w.style : {};
      var m = ovrLayer ? elMobile(el, layerKey()) : {};
      var cs = getComputedStyle(w || ed);
      var st = {
        fontFamily: m.fontFamily || ws.fontFamily || "",
        fontSize: m.fontSize != null ? m.fontSize : (parseInt(ws.fontSize, 10) || Math.round(parseFloat(cs.fontSize)) || null),
        color: m.color || toHex(ws.color || cs.color) || "",
        textAlign: m.textAlign || ws.textAlign || ""
      };
      if (m.bold != null) st.bold = !!m.bold;
      else if (ws.fontWeight) st.bold = ws.fontWeight === "bold" || parseInt(ws.fontWeight, 10) >= 600;
      clip = { kind: "text", style: st };
    } else if (selection.type === "row" && selection.row) {
      var cfg = Object.assign({}, ROW_DEFAULTS, getRowConfig(selection.row));
      clip = {
        kind: "box",
        style: pickKeys(withPrintStyle(cfg, print), BOX_STYLE_KEYS),
        cards: rowColumns(selection.row).map(function (col) {
          return pickKeys(withPrintStyle(Object.assign({}, COLUMN_DEFAULTS, getColConfig(col)), print), CARD_STYLE_KEYS);
        })
      };
    }
    if (!clip) return false;
    try { localStorage.setItem("eb.styleClip", JSON.stringify(clip)); } catch (e) {}
    showToast("Copied style");
    return true;
  }
  function pasteTextStyle(el, st) {
    var ed = el.querySelector(".eb-editable");
    if (!ed) return;
    if (ovrLayer) {
      setElMobile(el, "fontFamily", st.fontFamily || null);
      setElMobile(el, "fontSize", st.fontSize || null);
      setElMobile(el, "color", st.color || null);
      setElMobile(el, "textAlign", st.textAlign || null);
      if (st.bold != null) setElMobile(el, "bold", st.bold);
    } else {
      if (st.fontFamily) setBlockStyle(ed, "fontFamily", st.fontFamily);
      if (st.fontSize) setBlockStyle(ed, "fontSize", st.fontSize + "px");
      if (st.color) setBlockStyle(ed, "color", st.color);
      if (st.textAlign) setBlockStyle(ed, "textAlign", st.textAlign);
      if (st.bold != null) setBlockStyle(ed, "fontWeight", st.bold ? "700" : "400");
    }
    ensureFontsLoaded();
  }
  function pasteBoxStyle(row, clip) {
    var print = ovrLayer === "print", cfg = getRowConfig(row);
    if (print) cfg.print = Object.assign({}, cfg.print, { style: Object.assign({}, (cfg.print || {}).style, clip.style) });
    else Object.assign(cfg, clip.style);
    setRowConfig(row, cfg);
    var cards = clip.cards || [];
    rowColumns(row).forEach(function (col, i) {
      var cs = cards[Math.min(i, cards.length - 1)];
      if (!cs) return;
      var cc = getColConfig(col);
      if (print) cc.print = Object.assign({}, cc.print, { style: Object.assign({}, (cc.print || {}).style, cs) });
      else Object.assign(cc, cs);
      setColConfig(col, cc);
    });
    rowColumns(row).forEach(applyColumnStyles);
  }
  function pasteStyle() {
    var clip = readStyleClip();
    if (!clip || !canPasteStyle()) return false;
    if (clip.kind === "text") pasteTextStyle(selection.element, clip.style);
    else (activeSet() || [selection.row]).forEach(function (r) { pasteBoxStyle(r, clip); });
    if (ovrLayer === "print") schedulePrintFit(selection.row);
    renderInspector();
    showToast("Pasted style");
    return true;
  }

  // ---- Distribute and match size (several boxes selected) -----------------
  function distributeSet(rows, axis) {
    if (rows.length < 3) return;
    var k = axis === "x" ? "x" : "y", s = axis === "x" ? "w" : "h";
    var bs = rows.map(function (r) { return { r: r, b: absBox(r) }; }).sort(function (a, b) { return a.b[k] - b.b[k]; });
    var first = bs[0].b, last = bs[bs.length - 1].b;
    var total = bs.reduce(function (t, o) { return t + o.b[s]; }, 0);
    var gap = ((last[k] + last[s]) - first[k] - total) / (bs.length - 1);
    var pos = first[k];
    bs.forEach(function (o) {
      var d = pos - o.b[k];
      if (Math.abs(d) >= 0.5) setFreeOf(o.r, shiftedFree(o.b, k === "x" ? d : 0, k === "y" ? d : 0));
      pos += o.b[s] + gap;
    });
    refreshPrintHandles();
  }
  // Every box takes the size of the one you clicked last (or the first).
  function matchSizeSet(rows, dim) {
    var anchor = rows.indexOf(selection.row) >= 0 ? selection.row : rows[0];
    var ab = absBox(anchor);
    rows.forEach(function (r) {
      if (r === anchor || isLocked(r)) return;
      var c = getRowConfig(r), p = Object.assign({}, c.print), s = p.scale || 1;
      if (dim === "w") { p.width = Math.round(ab.w / s); delete p.fullWidth; }
      else { p.height = Math.round(ab.h / s); p.fit = true; }
      c.print = p;
      setRowConfig(r, c);
      schedulePrintFit(r);
    });
    refreshPrintHandles();
    updatePageMarkers();
  }

  // ---- Undo labels ---------------------------------------------------------
  function sameJSON(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function rowChangeKind(x, y) {
    var cx = x.config || {}, cy = y.config || {}, px = cx.print || {}, py = cy.print || {};
    function rest(c) { var o = Object.assign({}, c); delete o.print; return o; }
    function diffKeys(a, b) { return Object.keys(Object.assign({}, a, b)).filter(function (k) { return !sameJSON(a[k], b[k]); }); }
    if (sameJSON(x.columns, y.columns)) {
      if (!sameJSON(rest(cx), rest(cy))) return "settings";
      var keys = diffKeys(px, py);
      if (keys.every(function (k) { return k === "free"; })) {
        var fk = diffKeys(px.free || {}, py.free || {});
        if (fk.every(function (k) { return k === "z"; })) return "layer";
        if (fk.every(function (k) { return k === "group"; })) return (py.free || {}).group ? "group" : "ungroup";
        return "move";
      }
      if (keys.every(function (k) { return /^(scale|width|height|fit|fullWidth)$/.test(k); })) return "resize";
      if (keys.length === 1 && keys[0] === "hide") return py.hide ? "hide" : "show";
      if (keys.length === 1 && keys[0] === "lock") return py.lock ? "lock" : "unlock";
      if (keys.every(function (k) { return k === "style"; })) return "style";
      return "settings";
    }
    var colsX = x.columns || [], colsY = y.columns || [];
    if (colsX.length !== colsY.length) return "settings";
    var ex = [], ey = [];
    colsX.forEach(function (c) { ex = ex.concat(c.elements || []); });
    colsY.forEach(function (c) { ey = ey.concat(c.elements || []); });
    if (ey.length > ex.length) return "addBlock";
    if (ey.length < ex.length) return "removeBlock";
    if (sameJSON(ex, ey)) {
      var ck = [];
      colsX.forEach(function (c, i) { ck = ck.concat(diffKeys((c.config || {}).print || {}, (colsY[i].config || {}).print || {})); });
      if (ck.length && ck.every(function (k) { return /^(scale|width|height|fit)$/.test(k); })) return "resize";
      if (ck.length && ck.every(function (k) { return k === "style"; })) return "style";
      return "settings";
    }
    var textOnly = ex.every(function (e, i) {
      var a = Object.assign({}, e), b = Object.assign({}, ey[i]);
      delete a.text; delete b.text;
      return sameJSON(a, b);
    });
    return textOnly ? "text" : "block";
  }
  var CHANGE_WORDS = {
    move: "moved", layer: "changed the layer of", group: "grouped", ungroup: "ungrouped", resize: "resized",
    hide: "hid", show: "brought back", lock: "locked", unlock: "unlocked", style: "restyled", settings: "changed",
    text: "edited text in", addBlock: "added a block to", removeBlock: "removed a block from", block: "changed a block in"
  };
  function describeChange(sa, sb) {
    var a, b;
    try { a = JSON.parse(sa); b = JSON.parse(sb); } catch (e) { return ""; }
    var noun = ovrLayer === "print" ? ["box", "boxes"] : ["row", "rows"];
    function n(k) { return k === 1 ? "a " + noun[0] : k + " " + noun[1]; }
    var ra = a.rows || [], rb = b.rows || [];
    var rowsSame = sameJSON(ra, rb);
    if (rowsSame) return sameJSON(a.document, b.document) ? "" : "changed the email settings";
    if (ra.length !== rb.length) {
      var d = rb.length - ra.length;
      return (d > 0 ? "added " : "deleted ") + n(Math.abs(d));
    }
    var sortedA = ra.map(function (r) { return JSON.stringify(r); }).sort().join("\n");
    var sortedB = rb.map(function (r) { return JSON.stringify(r); }).sort().join("\n");
    if (sortedA === sortedB) return "reordered " + noun[1];
    var kinds = [];
    ra.forEach(function (r, i) { if (!sameJSON(r, rb[i])) kinds.push(rowChangeKind(r, rb[i])); });
    var k0 = kinds[0];
    if (kinds.length > 1 && kinds.every(function (k) { return k === k0; }) && /^(move|resize|hide|show|lock|unlock|style|layer|group|ungroup|settings)$/.test(k0)) {
      return CHANGE_WORDS[k0] + " " + n(kinds.length);
    }
    return CHANGE_WORDS[k0] + " " + n(1);
  }

  // ---- Right-click menu ------------------------------------------------------
  var ctxMenu = null;
  function closeCtx() { if (ctxMenu) { ctxMenu.remove(); ctxMenu = null; } }
  function openCtx(x, y, items) {
    closeCtx();
    var m = document.createElement("div");
    m.className = "eb-ctx";
    m.setAttribute("role", "menu");
    var lastSep = true;
    items.forEach(function (it) {
      if (it === "-") {
        if (lastSep) return;
        var sp = document.createElement("div");
        sp.className = "eb-ctx-sep";
        m.appendChild(sp);
        lastSep = true;
        return;
      }
      var b = document.createElement("button");
      b.type = "button";
      b.className = "eb-ctx-item";
      b.setAttribute("role", "menuitem");
      b.disabled = !!it.disabled;
      var l = document.createElement("span");
      l.textContent = it.label;
      b.appendChild(l);
      if (it.key) { var k = document.createElement("kbd"); k.textContent = it.key; b.appendChild(k); }
      b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); closeCtx(); it.run(); });
      m.appendChild(b);
      lastSep = false;
    });
    if (m.lastChild && m.lastChild.className === "eb-ctx-sep") m.lastChild.remove();
    document.body.appendChild(m);
    var r = m.getBoundingClientRect();
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - r.width - 4)) + "px";
    m.style.top = Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) + "px";
    ctxMenu = m;
  }
  document.addEventListener("mousedown", function (e) { if (ctxMenu && !ctxMenu.contains(e.target)) closeCtx(); }, true);
  document.addEventListener("keydown", function (e) {
    if (ctxMenu && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeCtx(); }
  }, true);
  window.addEventListener("blur", closeCtx);
  (function () { var wrap = document.querySelector(".eb-canvas-wrap"); if (wrap) wrap.addEventListener("scroll", closeCtx, { passive: true }); })();

  function ctxItems(row, el) {
    var print = ovrLayer === "print", free = printFree(), set = activeSet(), clip = clipRead();
    var items = [];
    if (row) {
      items.push({ label: "Copy", key: "⌘C", run: copySelection });
      items.push({ label: "Paste", key: "⌘V", disabled: !clip, run: pasteFromClip });
      items.push({ label: "Duplicate", key: "⌘D", run: duplicateSelection });
      var keepsInEmail = print && (el ? !printOnlyEl(el) : (set ? set.some(function (r) { return !printOnlyRow(r); }) : !printOnlyRow(row)));
      items.push({ label: keepsInEmail ? "Leave out of print" : "Delete", key: "⌫", run: function () { deleteSelected(); } });
      items.push("-");
      items.push({ label: "Copy style", key: "⌥⌘C", disabled: set ? true : (el ? !isTextEl(el) : false), run: copyStyle });
      items.push({ label: "Paste style", key: "⌥⌘V", disabled: !canPasteStyle(), run: pasteStyle });
      if (free && !el) {
        var rows = set || [row];
        items.push("-");
        items.push({ label: "Bring to front", key: "⇧⌘]", run: function () { if (set) reorderSet(set, true); else reorderFree(row, "front"); } });
        if (!set) items.push({ label: "Bring forward", key: "⌘]", run: function () { reorderFree(row, "forward"); } });
        if (!set) items.push({ label: "Send backward", key: "⌘[", run: function () { reorderFree(row, "backward"); } });
        items.push({ label: "Send to back", key: "⇧⌘[", run: function () { if (set) reorderSet(set, false); else reorderFree(row, "back"); } });
        items.push("-");
        if (set) {
          var grouped = set.every(function (r) { return groupOf(r) && groupOf(r) === groupOf(set[0]); });
          items.push(grouped ? { label: "Ungroup", key: "⇧⌘G", run: function () { ungroupSet(set); } }
                             : { label: "Group", key: "⌘G", run: function () { groupSet(set); } });
        }
        var allLocked = rows.every(isLocked);
        items.push({ label: allLocked ? "Unlock" : "Lock", key: "⌘L", run: function () { setLocked(rows, !allLocked); } });
      }
      if (print && printMoveMode() && el === null) {
        var hit = lastCtxTarget && lastCtxTarget.closest && lastCtxTarget.closest(".eb-element");
        if (hit) {
          items.push("-");
          items.push({ label: "Edit this block", key: "T", run: function () { setPrintTool("edit"); selectElement(hit); } });
        }
      }
    } else {
      items.push({ label: "Paste", key: "⌘V", disabled: !clip, run: pasteFromClip });
      if (free) items.push({ label: "Select all boxes", key: "⌘A", run: selectAllBoxes });
    }
    items.push("-");
    items.push({ label: "Keyboard shortcuts", key: "?", run: openShortcuts });
    return items;
  }
  var lastCtxTarget = null;
  canvas.addEventListener("contextmenu", function (e) {
    var t = e.target;
    if (!t || !t.closest || t.closest(".eb-p-overlay")) return;
    var ed = t.closest(".eb-editable");
    // while typing, keep the Mac's own menu (spelling, look up, copy / paste text)
    if (ed && document.activeElement === ed && !printMoveMode()) return;
    e.preventDefault();
    lastCtxTarget = t;
    var row = t.closest(".eb-row");
    var el = row && !printMoveMode() ? t.closest(".eb-element") : null;
    var set = activeSet();
    if (row && !(set && set.indexOf(row) >= 0)) {
      if (el) { if (selection.element !== el) selectElement(el); }
      else if (selection.type !== "row" || selection.row !== row) { multiSel = []; selectRow(row); }
    }
    openCtx(e.clientX, e.clientY, ctxItems(row, el));
  });

  // ---- Keyboard: ⌘C ⌘X ⌘V ⌘D ⌥⌘C ⌥⌘V ⌘L ⌘A ? ---------------------------------
  // The app's Edit menu turns ⌘C / ⌘V into copy and paste events when it
  // handles them; otherwise the key arrives here. Either way it runs once.
  var clipHandledAt = 0;
  function textSelected() {
    var s = window.getSelection();
    return !!(s && !s.isCollapsed && String(s).trim());
  }
  document.addEventListener("keydown", function (e) {
    if (isTypingTarget(e.target)) return;
    if (!e.metaKey && !e.ctrlKey && e.key === "?") { e.preventDefault(); openShortcuts(); return; }
    if (!(e.metaKey || e.ctrlKey)) return;
    var c = e.code || (e.key && e.key.length === 1 ? "Key" + e.key.toUpperCase() : "");
    if (e.altKey && !e.shiftKey && c === "KeyC") { if (copyStyle()) e.preventDefault(); return; }
    if (e.altKey && !e.shiftKey && c === "KeyV") { if (pasteStyle()) e.preventDefault(); return; }
    if (e.altKey || e.shiftKey) return;
    if (c === "KeyD") { if (duplicateSelection()) e.preventDefault(); return; }
    if (c === "KeyL" && printFree()) {
      var rows = activeSet() || (selection.row && selection.row.isConnected ? [selection.row] : null);
      if (rows) { e.preventDefault(); setLocked(rows, !rows.every(isLocked)); }
      return;
    }
    if (c === "KeyA" && printFree()) { e.preventDefault(); selectAllBoxes(); return; }
    if (textSelected()) return;
    if (c === "KeyC" || c === "KeyX") {
      if (copySelection()) { e.preventDefault(); clipHandledAt = Date.now(); if (c === "KeyX") deleteSelected(); }
      return;
    }
    if (c === "KeyV" && clipRead()) { e.preventDefault(); clipHandledAt = Date.now(); pasteFromClip(); }
  });
  ["copy", "cut", "paste"].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (isTypingTarget(e.target) || isTypingTarget(document.activeElement) || textSelected()) return;
      if (Date.now() - clipHandledAt < 400) { e.preventDefault(); return; }
      if (type === "paste") { if (clipRead() && pasteFromClip()) e.preventDefault(); return; }
      if (copySelection()) { e.preventDefault(); if (type === "cut") deleteSelected(); }
    });
  });

  // ---- Keyboard shortcuts sheet (press ?) -----------------------------------
  var SHORTCUTS = [
    ["Everywhere", [
      ["⌘Z / ⇧⌘Z", "Undo / redo"],
      ["⌘C  ⌘X  ⌘V", "Copy, cut, paste a box, row or block"],
      ["⌘D", "Duplicate"],
      ["⌥⌘C / ⌥⌘V", "Copy / paste style"],
      ["⌫", "Delete (in Print view: leave out of print)"],
      ["Right-click", "More actions"],
      ["⌥↑ / ⌥↓", "Move a row or block up / down"],
      ["⌘-click", "Add or remove a block from the selection"],
      ["⇧-click", "Select every block in between"],
      ["⌥⌘A", "Select every block in the same column"],
      ["Esc", "Stop typing, then deselect"],
      ["⌘+  ⌘−  ⌘0", "Zoom in, out, actual size"],
      ["Space + drag", "Pan around the page"],
      ["⌘S", "Save"],
      ["⌘P / ⇧⌘P", "Print / Print PDF"],
      ["?", "This list"]
    ]],
    ["Print view", [
      ["V", "Move tool: drag boxes, nothing inside can be edited"],
      ["T", "Edit tool: change words and pictures"],
      ["Double-click", "Edit a block while in Move"],
      ["Drag on empty page", "Select several boxes"],
      ["⇧-click", "Add or remove a box from the selection"],
      ["⌥-click", "Select the box underneath"],
      ["⌘A", "Select every box"],
      ["Arrow keys", "Nudge 1 px (⇧: one grid square)"],
      ["⌘ while dragging", "Turn snapping off"],
      ["⇧ on a corner", "Change only the width or height"],
      ["⌘G / ⇧⌘G", "Group / ungroup"],
      ["⌘] / ⌘[", "Bring forward / send backward"],
      ["⇧⌘] / ⇧⌘[", "Bring to front / send to back"],
      ["⌘L", "Lock / unlock"]
    ]]
  ];
  var shortcutsEl = null;
  function openShortcuts() {
    if (!shortcutsEl) {
      shortcutsEl = document.createElement("div");
      shortcutsEl.className = "eb-shortcuts";
      shortcutsEl.hidden = true;
      var card = document.createElement("div");
      card.className = "eb-shortcuts-card";
      card.setAttribute("role", "dialog");
      card.setAttribute("aria-label", "Keyboard shortcuts");
      var head = document.createElement("div");
      head.className = "eb-shortcuts-head";
      head.innerHTML = "<strong>Keyboard shortcuts</strong>";
      var x = document.createElement("button");
      x.type = "button"; x.className = "eb-shortcuts-close"; x.textContent = "Done";
      x.addEventListener("click", closeShortcuts);
      head.appendChild(x);
      card.appendChild(head);
      var cols = document.createElement("div");
      cols.className = "eb-shortcuts-cols";
      SHORTCUTS.forEach(function (grp) {
        var sec = document.createElement("div");
        var h = document.createElement("h3");
        h.textContent = grp[0];
        sec.appendChild(h);
        grp[1].forEach(function (s) {
          var line = document.createElement("div");
          line.className = "eb-shortcut";
          var k = document.createElement("kbd"); k.textContent = s[0];
          var t = document.createElement("span"); t.textContent = s[1];
          line.appendChild(k); line.appendChild(t);
          sec.appendChild(line);
        });
        cols.appendChild(sec);
      });
      card.appendChild(cols);
      shortcutsEl.appendChild(card);
      shortcutsEl.addEventListener("click", function (e) { if (e.target === shortcutsEl) closeShortcuts(); });
      document.body.appendChild(shortcutsEl);
    }
    shortcutsEl.hidden = false;
  }
  function closeShortcuts() { if (shortcutsEl) shortcutsEl.hidden = true; }
  document.addEventListener("keydown", function (e) {
    if (shortcutsEl && !shortcutsEl.hidden && (e.key === "Escape" || e.key === "?")) { e.preventDefault(); e.stopPropagation(); closeShortcuts(); }
  }, true);
  (function () {
    var zc = document.querySelector(".eb-zoom");
    if (!zc) return;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "eb-zoom-help";
    b.textContent = "?";
    b.title = "Keyboard shortcuts (?)";
    b.addEventListener("click", openShortcuts);
    zc.appendChild(b);
  })();

  // ---- The size bar ------------------------------------------------------
  // Sits next to the zoom control, visible the whole time you are working.
  // Gmail cuts an email off at about 102KB of code and hides the rest behind
  // "View entire message", which also stops open tracking — so the bar fills
  // up against that line rather than against nothing.
  var sizeBarEl = null, sizeFillEl = null, sizeTextEl = null, sizeWork = null;

  function sizeCeiling() {
    var p = currentPlatform();
    // A platform's hard limit only becomes the ceiling when it is the tighter
    // of the two; Constant Contact's 400KB is a send-blocker, but Gmail starts
    // clipping long before that.
    var warn = p.warnBytes || 102400;
    return p.hardBytes && p.hardBytes < warn ? p.hardBytes : warn;
  }

  function buildSizeBar() {
    var zc = document.querySelector(".eb-zoom");
    if (!zc || sizeBarEl) return;
    sizeBarEl = document.createElement("button");
    sizeBarEl.type = "button";
    sizeBarEl.className = "eb-size";
    var track = document.createElement("span");
    track.className = "eb-size-track";
    sizeFillEl = document.createElement("span");
    sizeFillEl.className = "eb-size-fill";
    track.appendChild(sizeFillEl);
    sizeTextEl = document.createElement("span");
    sizeTextEl.className = "eb-size-text";
    sizeTextEl.textContent = "—";
    sizeBarEl.appendChild(sizeTextEl);
    sizeBarEl.appendChild(track);
    // Clicking it goes where you can do something about it.
    sizeBarEl.addEventListener("click", function () { setActiveTab("settings"); });
    // Its own row under the zoom control: the left rail is too narrow to hold
    // both on one line, and the bar gets clipped if it shares.
    zc.parentNode.insertBefore(sizeBarEl, zc.nextSibling);
    updateSizeBar();
  }

  function updateSizeBar() {
    if (!sizeBarEl) return;
    var bytes = exportedByteSize();
    var ceil = sizeCeiling();
    var pct = Math.max(0, Math.min(1, bytes / ceil));
    var plat = currentPlatform();
    sizeFillEl.style.width = (pct * 100).toFixed(1) + "%";
    sizeBarEl.classList.toggle("eb-size-over", bytes >= ceil);
    sizeBarEl.classList.toggle("eb-size-near", bytes < ceil && pct >= 0.8);
    sizeTextEl.textContent = formatBytes(bytes);
    var limitWord = (plat.hardBytes && plat.hardBytes <= ceil)
      ? plat.label + " refuses to send over " + formatBytes(plat.hardBytes)
      : "Gmail starts cutting emails off around " + formatBytes(ceil);
    sizeBarEl.title = formatBytes(bytes) + " of code"
      + (exportMinify ? " (squeezed)" : "")
      + " — " + limitWord + ". Click to open Settings.";
  }

  /// Recomputing means exporting the whole email, so it waits for a pause
  /// rather than running on every keystroke.
  function scheduleSizeUpdate() {
    if (sizeWork) clearTimeout(sizeWork);
    sizeWork = setTimeout(function () { sizeWork = null; updateSizeBar(); }, 600);
  }

  buildSizeBar();

  // ---- Brand kit: the team's colours and fonts -------------------------------
  // Kept in "Brand Kit.json" in the shared team folder (the app reads and
  // writes it), so every colour picker and font list offers the same ones.
  var brandKit = { colors: [], fonts: [] };
  function normalizeKit(k) {
    return {
      colors: (Array.isArray(k && k.colors) ? k.colors : []).filter(function (c) { return c && /^#[0-9a-f]{6}$/i.test(c.hex); })
        .map(function (c) { return { hex: c.hex.toLowerCase(), name: String(c.name || "").slice(0, 40) }; }),
      fonts: (Array.isArray(k && k.fonts) ? k.fonts : []).filter(function (f) { return typeof f === "string" && f.trim(); })
    };
  }
  try { var storedKit = JSON.parse(localStorage.getItem("eb.brandKit") || "null"); if (storedKit) brandKit = normalizeKit(storedKit); } catch (e) {}
  function postBrand(msg) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebBrandKit) {
        window.webkit.messageHandlers.ebBrandKit.postMessage(JSON.stringify(msg));
      }
    } catch (e) { /* not in the app */ }
  }
  function saveBrandKit() {
    try { localStorage.setItem("eb.brandKit", JSON.stringify(brandKit)); } catch (e) {}
    postBrand({ op: "write", data: JSON.stringify(brandKit, null, 2) });
  }
  window.ebBrandKitLoaded = function (json) {
    var k;
    try { k = JSON.parse(json || "null"); } catch (e) { return false; }
    if (!k) { if (brandKit.colors.length || brandKit.fonts.length) saveBrandKit(); return true; }   // first time: share what's here
    var next = normalizeKit(k);
    if (sameJSON(next, brandKit)) return true;
    brandKit = next;
    try { localStorage.setItem("eb.brandKit", JSON.stringify(brandKit)); } catch (e) {}
    var a = document.activeElement;
    if (!(a && inspectorBody.contains(a))) renderInspector();
    return true;
  };
  window.ebSyncBrandKit = function () { postBrand({ op: "read" }); return true; };
  postBrand({ op: "read" });

  function addBrandColor(hex, name) {
    hex = toHex(hex);
    if (!/^#[0-9a-f]{6}$/.test(hex)) return false;
    if (brandKit.colors.some(function (c) { return c.hex === hex; })) { showToast("Already in the brand colours"); return false; }
    brandKit.colors.push({ hex: hex, name: name || "" });
    saveBrandKit();
    showToast("Added to brand colours");
    return true;
  }
  function removeBrandColor(hex) {
    brandKit.colors = brandKit.colors.filter(function (c) { return c.hex !== hex; });
    saveBrandKit();
  }
  // The row of brand swatches under a colour field.
  function brandSwatches(apply, current) {
    var strip = document.createElement("div");
    strip.className = "eb-swatches";
    (brandKit ? brandKit.colors : []).forEach(function (c) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "eb-swatch";
      b.style.background = c.hex;
      b.title = (c.name ? c.name + " · " : "") + c.hex + " — right-click to remove from the brand colours";
      b.addEventListener("click", function () { apply(c.hex); });
      b.addEventListener("contextmenu", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openCtx(e.clientX, e.clientY, [{ label: "Remove " + (c.name || c.hex) + " from brand colours", run: function () { removeBrandColor(c.hex); renderInspector(); } }]);
      });
      strip.appendChild(b);
    });
    var add = document.createElement("button");
    add.type = "button";
    add.className = "eb-swatch eb-swatch-add";
    add.textContent = "+";
    add.title = "Save this colour to the team's brand colours";
    add.addEventListener("click", function () { if (addBrandColor(current())) renderInspector(); });
    strip.appendChild(add);
    return strip;
  }

  function renderBrandKitSection(container) {
    var s = csection(container, "Brand kit");
    s.appendChild(printNote("Your team's colours and fonts. They show up under every colour picker and at the top of every font list" +
      (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ebBrandKit ? ", shared through the team folder." : ".")));
    var lab = document.createElement("div");
    lab.className = "eb-field-label";
    lab.textContent = "Colours";
    s.appendChild(lab);
    var list = document.createElement("div");
    list.className = "eb-brand-colors";
    brandKit.colors.forEach(function (c) {
      var item = document.createElement("div");
      item.className = "eb-brand-color";
      var sw = document.createElement("input");
      sw.type = "color";
      sw.className = "eb-color-input";
      sw.value = c.hex;
      sw.addEventListener("change", function () { c.hex = sw.value.toLowerCase(); saveBrandKit(); renderSettingsPanel(); });
      var nm = document.createElement("input");
      nm.type = "text";
      nm.className = "eb-text-input";
      nm.placeholder = c.hex;
      nm.value = c.name;
      nm.addEventListener("change", function () { c.name = nm.value.trim().slice(0, 40); saveBrandKit(); });
      var del = document.createElement("button");
      del.type = "button";
      del.className = "eb-brand-remove";
      del.textContent = "×";
      del.title = "Remove";
      del.addEventListener("click", function () { removeBrandColor(c.hex); renderSettingsPanel(); });
      item.appendChild(sw); item.appendChild(nm); item.appendChild(del);
      list.appendChild(item);
    });
    s.appendChild(list);
    var addC = document.createElement("button");
    addC.type = "button";
    addC.className = "eb-add-new-link eb-brand-add";
    addC.textContent = "+ Add colour";
    addC.addEventListener("click", function () {
      var pick = document.createElement("input");
      pick.type = "color";
      pick.value = "#7c3aed";
      pick.style.position = "fixed"; pick.style.opacity = "0"; pick.style.pointerEvents = "none";
      document.body.appendChild(pick);
      pick.addEventListener("change", function () { addBrandColor(pick.value); pick.remove(); renderSettingsPanel(); });
      pick.addEventListener("blur", function () { setTimeout(function () { pick.remove(); }, 500); });
      pick.click();
    });
    s.appendChild(addC);

    var labF = document.createElement("div");
    labF.className = "eb-field-label";
    labF.textContent = "Fonts";
    labF.style.marginTop = "12px";
    s.appendChild(labF);
    brandKit.fonts.forEach(function (f) {
      var item = document.createElement("div");
      item.className = "eb-brand-font";
      var nm = document.createElement("span");
      nm.textContent = f;
      nm.style.fontFamily = fontStackFor(f);
      var del = document.createElement("button");
      del.type = "button";
      del.className = "eb-brand-remove";
      del.textContent = "×";
      del.title = "Remove";
      del.addEventListener("click", function () {
        brandKit.fonts = brandKit.fonts.filter(function (x) { return x !== f; });
        saveBrandKit();
        renderSettingsPanel();
      });
      item.appendChild(nm); item.appendChild(del);
      s.appendChild(item);
    });
    s.appendChild(labeledField("Add a font", fontSelectControl("", "Choose a font to add…", function (v) {
      if (v && brandKit.fonts.indexOf(v) < 0) { brandKit.fonts.push(v); saveBrandKit(); ensureFontsLoaded(); }
      renderSettingsPanel();
    })));
  }

  var pageMarkerTimer = null;
  function updatePageMarkersSoon() {
    if (devicePreview.mode !== "print") return;
    clearTimeout(pageMarkerTimer);
    pageMarkerTimer = setTimeout(updatePageMarkers, 150);
  }
  canvas.addEventListener("load", updatePageMarkersSoon, true);   // images change row heights
  // typing, new blocks and images change what has to fit inside a print container
  canvas.addEventListener("load", function (e) { if (ovrLayer === "print") schedulePrintFit(e.target); }, true);
  canvas.addEventListener("input", function (e) { if (ovrLayer === "print") schedulePrintFit(e.target); });

  window.ebPrintSettings = function () {
    var d = getDocConfig();
    return JSON.stringify({ size: d.printSize === "actual" ? "actual" : "fit", width: printWidth(),
      layout: d.printLayout === "free" ? "free" : "flow", pages: printPageCount(), pageHeight: printPageH() });
  };

  window.ebSetPreviewMode = function (mode, width, label) {
    devicePreview.mode = mode === "mobile" || mode === "print" ? mode : "desktop";
    devicePreview.width = parseInt(width, 10) || 393;
    devicePreview.label = label || "";
    applyDevicePreview();
    renderInspector();
    return true;
  };
  window.ebRefreshDevice = applyDevicePreview;

  window.ebImportHTML = function (htmlString) {
    try {
      var result = parseHTMLToBlocks(htmlString);
      loadRowsData(result.rows, result.document);
      var blockCount = result.rows.reduce(function (sum, r) {
        return sum + r.columns.reduce(function (s, c) { return s + c.elements.length; }, 0);
      }, 0);
      return JSON.stringify({
        ok: true,
        importedCount: blockCount,
        rowCount: result.rows.length,
        truncated: result.truncated,
        mode: result.mode
      });
    } catch (e) {
      return JSON.stringify({ ok: false, error: String((e && e.message) || e) });
    }
  };

  applyDocStyles();
  updateEmptyState();
  renderInspector();
  historyCurrent = snapshot();
})();
