import SwiftUI
import WebKit

/// Owns the single WKWebView instance so the toolbar (in ContentView) can
/// reach into it to run JS for export, independent of SwiftUI view updates.
final class WebViewStore: NSObject, ObservableObject, WKNavigationDelegate, WKScriptMessageHandler, WKUIDelegate {
    let webView: WKWebView
    @Published var isLoaded: Bool = false
    /// The "choose an email" screen (shown at launch).
    @Published var showProjectPicker = false
    @Published var showSetup = false
    @Published var showTemplateBrowser = false
    @Published var showSaveTemplate = false
    @Published var showSettings = false

    /// True while the guide is standing in for the opening routine, so
    /// that closing it goes on to the project picker. Opened by hand from
    /// Help ▸ Setup Guide…, it just closes and leaves the work alone.
    private var setupIsOpeningRoutine = false

    func closeSetup() {
        showSetup = false
        Setup.markComplete()
        if setupIsOpeningRoutine {
            setupIsOpeningRoutine = false
            restoreSession()
        }
    }
    /// The post-update notes; the start screen waits behind them.
    @Published var showWhatsNew = false
    var pickerAfterWhatsNew = false

    func closeWhatsNew() {
        showWhatsNew = false
        if pickerAfterWhatsNew {
            pickerAfterWhatsNew = false
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.showProjectPicker = true }
        }
    }

    // MARK: Project / autosave state

    enum SaveState: Equatable {
        case clean          // nothing to save
        case unsaved        // edits not yet written anywhere
        case saving
        case saved(Date)
        case draft          // autosaved to the app's draft file, not to a project of the user's
    }

    @Published var currentProjectURL: URL?
    @Published var saveState: SaveState = .clean
    @Published var recentProjects: [URL] = []
    @Published var lastError: String?

    // MARK: Collaboration

    /// Metadata for the project that's open: who has touched it and when.
    @Published var currentMeta: ProjectMeta?
    /// Projects in the shared team folder.
    @Published var teamProjects: [ProjectSummary] = []
    /// Templates the user (or team) has saved.
    @Published var userTemplates: [UserTemplate] = []
    /// Set when someone else saved the open project while we were editing.
    @Published var conflictNotice: String?
    /// Set when someone else appears to have the open project open.
    @Published var lockNotice: String?
    /// A short confirmation shown after actions like converting a project.
    @Published var infoNotice: String?

    let store = FolderProjectStore()

    /// The name attached to this person's saves.
    @Published var userName: String = "" {
        didSet { defaults.set(userName, forKey: userNameKey) }
    }

    /// Shared folder holding team projects (Google Drive, iCloud Drive…).
    @Published var teamFolder: URL? {
        didSet {
            store.folder = teamFolder
            defaults.set(teamFolder?.path, forKey: teamFolderKey)
            refreshTeamProjects()
            refreshUserTemplates()
            syncMediaOrg()
            syncBrandKit()
            pushSavedRows()
        }
    }

    /// Modification date of the open file when we last read or wrote it —
    /// how we notice edits made elsewhere.
    private var lastKnownModified: Date?
    /// Set after restoring an older version, so the next save starts a new
    /// history entry (keeping the version that was replaced).
    private var pendingRestoreNote: String?
    /// Set by Save Version…: the name the next save's history entry gets.
    private var pendingVersionName: String?
    @Published var showSaveVersion = false
    @Published var showNextMonth = false
    private var autosaveWork: DispatchWorkItem?
    /// Folder reads/writes (often on Google Drive, which can stall) run here,
    /// never on the main thread that draws the window.
    let ioQueue = DispatchQueue(label: "OutboxStudio.io", qos: .utility)
    /// Teammates with the open project open too — refreshed in the background.
    private(set) var otherEditorsCache: [ProjectLock] = []
    /// When this project was last written (opened, autosaved or saved) — the
    /// 15-minute autosave clock while a teammate has it open too.
    private var lastWriteAt = Date()
    static let sharedAutosaveInterval: TimeInterval = 15 * 60
    /// Every editor window's store (weak), so quitting and "already open in another window" can see them all.
    private static let registry = NSHashTable<WebViewStore>.weakObjects()
    static var openStores: [WebViewStore] { registry.allObjects }

    enum Launch { case primary, picker, project(URL) }
    private let launch: Launch
    private let windowID = UUID().uuidString
    private var isPrimary: Bool { if case .primary = launch { return true } else { return false } }
    /// While others have the same project open: false = autosave every 15
    /// minutes, true = no autosave at all (Save only).
    @Published var sharedAutosaveOff: Bool = UserDefaults.standard.bool(forKey: "sharedAutosaveOff") {
        didSet { UserDefaults.standard.set(sharedAutosaveOff, forKey: "sharedAutosaveOff"); scheduleAutosave() }
    }
    private var teamRefreshTimer: Timer?
    private let defaults = UserDefaults.standard
    private let recentsKey = "recentProjects"
    private let lastProjectKey = "lastProjectPath"
    private let userNameKey = "userDisplayName"
    private let teamFolderKey = "teamFolderPath"

    init(launch: Launch = .primary) {
        self.launch = launch
        let config = WKWebViewConfiguration()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        // The accent goes on at document-start, not after the page has
        // loaded: applying it later means every window opens with a flash
        // of the default colour before snapping to the chosen one.
        config.userContentController.addUserScript(
            WKUserScript(source: AccentTheme.current.applyScript,
                         injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        config.userContentController.add(self, name: "ebChanged")
        config.userContentController.add(self, name: "ebExportPrefs")
        config.userContentController.add(self, name: "ebHostingConfig")
        config.userContentController.add(self, name: "ebMediaOrg")
        config.userContentController.add(self, name: "ebBrandKit")
        config.userContentController.add(self, name: "ebSavedRows")
        config.userContentController.add(self, name: "ebSnapshot")
        webView.navigationDelegate = self
        webView.uiDelegate = self
        WebViewStore.registry.add(self)

        userName = defaults.string(forKey: userNameKey) ?? NSFullUserName()
        if let path = defaults.string(forKey: teamFolderKey) {
            let url = URL(fileURLWithPath: path)
            teamFolder = url
            store.folder = url
        }

        // Release our "open" marker when the app quits.
        NotificationCenter.default.addObserver(
            forName: NSApplication.willTerminateNotification, object: nil, queue: .main
        ) { [weak self] _ in
            guard let self, let url = self.currentProjectURL else { return }
            self.store.releaseLock(url, owner: self.editorName)
        }

        // Keep the team list and "who has this open" reasonably fresh.
        teamRefreshTimer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
            guard let self else { return }
            self.refreshTeamProjects()
            self.heartbeat()
            self.refreshLockNotice()
            self.syncMediaOrg()
            self.syncBrandKit()
            self.pushSavedRows()
            self.pickUpTeammateChanges()
        }

        loadEditor()
    }

    // MARK: - Image hosting config (Cloudinary; no secrets involved)

    private let hostingKey = "hostingConfig"

    /// Stored as the JSON the editor sends; seeded with this user's cloud
    /// name and unsigned upload preset so it works out of the box.
    private var hostingConfigJSON: String {
        defaults.string(forKey: hostingKey)
            ?? Branding.defaultHostingJSON
            ?? #"{"cloudName":"","uploadPreset":"","tag":""}"#
    }

    /// The hosting account as the setup guide and Settings tab show it.
    var hostingSettings: (cloudName: String, uploadPreset: String) {
        guard let data = hostingConfigJSON.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return ("", "") }
        return (obj["cloudName"] as? String ?? "", obj["uploadPreset"] as? String ?? "")
    }

    /// Writes the person's own Cloudinary account, keeping whatever else the
    /// editor already stored there (tags, folders, recently used pictures).
    func setHostingSettings(cloudName: String, uploadPreset: String) {
        var obj = (hostingConfigJSON.data(using: .utf8)
            .flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]) ?? [:]
        obj["cloudName"] = cloudName
        obj["uploadPreset"] = uploadPreset
        if (obj["tag"] as? String ?? "").isEmpty { obj["tag"] = "newsletter" }
        guard let data = try? JSONSerialization.data(withJSONObject: obj),
              let json = String(data: data, encoding: .utf8) else { return }
        defaults.set(json, forKey: hostingKey)
        if isLoaded { injectHostingConfig() }
    }

    private func injectHostingConfig() {
        guard let literal = try? jsStringLiteral(for: hostingConfigJSON) else { return }
        webView.evaluateJavaScript("window.ebSetHostingConfig(\(literal));", completionHandler: nil)
        if let overrides = Branding.platformOverridesJSON,
           let literal = try? jsStringLiteral(for: overrides) {
            webView.evaluateJavaScript("window.ebSetPlatformOverrides(\(literal));", completionHandler: nil)
        }
        // So the size bar shows what would actually be sent.
        let minify = UserDefaults.standard.bool(forKey: "eb.export.minify")
        webView.evaluateJavaScript("window.ebSetExportMinify(\(minify));", completionHandler: nil)
    }

    /// The editor's <input type="file"> needs the host to show the panel.
    func webView(_ webView: WKWebView,
                 runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.title = "Choose an image to upload"
        panel.allowedContentTypes = [.image]
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.begin { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    /// The editor's HTML/JS/CSS live in SwiftPM's resource bundle. When
    /// packaged as a .app that bundle is copied into Contents/Resources;
    /// under `swift run` it sits next to the executable in .build (which
    /// is what `Bundle.module` knows how to find).
    func editorURL() -> URL? {
        if let packaged = Bundle.main.resourceURL?.appendingPathComponent("OutboxStudio_OutboxStudio.bundle"),
           let bundle = Bundle(url: packaged),
           let url = bundle.url(forResource: "editor", withExtension: "html", subdirectory: "Resources") {
            return url
        }
        return Bundle.module.url(forResource: "editor", withExtension: "html", subdirectory: "Resources")
    }

    private func loadEditor() {
        guard let url = editorURL() else {
            assertionFailure("editor.html not found in bundle resources")
            return
        }
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        isLoaded = true
        injectHostingConfig()
        loadRecents()
        restoreSession()
        if isPrimary { checkForUpdates(interactive: false) }
    }

    // "ebChanged" after every committed edit; "ebHostingConfig" when the
    // Cloudinary settings are edited in the Settings tab.
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        switch message.name {
        case "ebChanged":
            saveState = .unsaved
            scheduleAutosave()
        case "ebExportPrefs":
            // The Settings tab's "Squeeze the code" box, writing back to the
            // same preference the Export menu's switch uses.
            if let text = message.body as? String,
               let data = text.data(using: .utf8),
               let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let on = obj["minify"] as? Bool {
                UserDefaults.standard.set(on, forKey: "eb.export.minify")
            }
        case "ebHostingConfig":
            if let json = message.body as? String { defaults.set(json, forKey: hostingKey) }
        case "ebMediaOrg":
            if let text = message.body as? String { handleMediaOrg(text) }
        case "ebBrandKit":
            if let text = message.body as? String { handleBrandKit(text) }
        case "ebSavedRows":
            if let text = message.body as? String { handleSavedRows(text) }
        case "ebSnapshot":
            if let text = message.body as? String { takeHeadingSnapshot(text) }
        default:
            break
        }
    }

    // MARK: - Heading → image (beta)

    /// Photographs part of the editor (a heading, in page coordinates) and
    /// hands it back to the editor as a PNG data URL for uploading.
    private func takeHeadingSnapshot(_ json: String) {
        guard let data = json.data(using: .utf8),
              let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = req["id"] as? String,
              let x = req["x"] as? Double, let y = req["y"] as? Double,
              let w = req["width"] as? Double, let h = req["height"] as? Double, w > 1, h > 1 else { return }
        func reply(_ dataURL: String?, _ error: String?) {
            let args = [id, dataURL ?? "", error ?? ""].map { (try? jsStringLiteral(for: $0)) ?? "''" }
            webView.evaluateJavaScript("window.ebSnapshotDone(\(args[0]), \(args[1]) || null, \(args[2]) || null);", completionHandler: nil)
        }
        let config = WKSnapshotConfiguration()
        config.rect = CGRect(x: x, y: y, width: w, height: h)
        config.afterScreenUpdates = true
        // Rendered at 3× (iPhones show emails at 3×), so the picture stays crisp.
        // WebKit redraws the page at the larger size rather than stretching pixels.
        let scale = Double(webView.window?.backingScaleFactor ?? 2)
        config.snapshotWidth = NSNumber(value: w * 3 / scale)
        webView.takeSnapshot(with: config) { image, error in
            guard let image, let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
                  let png = NSBitmapImageRep(cgImage: cg).representation(using: .png, properties: [:]) else {
                reply(nil, "Couldn't take the picture: \(error?.localizedDescription ?? "unknown error")")
                return
            }
            reply("data:image/png;base64," + png.base64EncodedString(), nil)
        }
    }

    // MARK: - Brand kit (team colours and fonts)

    /// "Brand Kit.json" in the team folder, so everyone's colour pickers and
    /// font lists offer the same brand colours; kept locally without one.
    var brandKitURL: URL {
        if let team = teamFolder { return team.appendingPathComponent("Brand Kit.json") }
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("OutboxStudio", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent("Brand Kit.json")
    }

    func syncBrandKit() {
        webView.evaluateJavaScript("window.ebSyncBrandKit && window.ebSyncBrandKit();", completionHandler: nil)
    }

    private func handleBrandKit(_ text: String) {
        guard let data = text.data(using: .utf8),
              let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let op = msg["op"] as? String else { return }
        let url = brandKitURL
        if op == "read" {
            ioQueue.async { [weak self] in
                let contents = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
                DispatchQueue.main.async {
                    guard let self, let literal = try? self.jsStringLiteral(for: contents) else { return }
                    self.webView.evaluateJavaScript("window.ebBrandKitLoaded && window.ebBrandKitLoaded(\(literal));", completionHandler: nil)
                }
            }
        } else if op == "write", let payload = msg["data"] as? String {
            ioQueue.async {
                try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try? payload.write(to: url, atomically: true, encoding: .utf8)
            }
        }
    }

    // MARK: - Shared media folders

    /// Media library folder arrangement: lives in the shared team folder when
    /// one is set (so everyone sees the same folders), otherwise locally.
    var mediaOrgURL: URL {
        if let team = teamFolder { return team.appendingPathComponent("Media Folders.json") }
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("OutboxStudio", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent("Media Folders.json")
    }

    /// Ask the editor to pull in the shared file (it merges and writes back).
    func syncMediaOrg() {
        webView.evaluateJavaScript("window.ebSyncMediaOrg && window.ebSyncMediaOrg();", completionHandler: nil)
    }

    private func handleMediaOrg(_ text: String) {
        guard let data = text.data(using: .utf8),
              let msg = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let op = msg["op"] as? String else { return }
        let url = mediaOrgURL
        if op == "read" {
            ioQueue.async { [weak self] in
                let contents = (try? String(contentsOf: url, encoding: .utf8)) ?? ""
                DispatchQueue.main.async {
                    guard let self, let literal = try? self.jsStringLiteral(for: contents) else { return }
                    self.webView.evaluateJavaScript("window.ebMediaOrgLoaded(\(literal));", completionHandler: nil)
                }
            }
        } else if op == "write", let payload = msg["data"] as? String {
            ioQueue.async {
                try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try? payload.write(to: url, atomically: true, encoding: .utf8)
            }
        }
    }

    // MARK: - Quitting with unsaved changes

    /// Work that quitting would lose. This deliberately does NOT require a
    /// file to exist: an email that has never been saved is the case where
    /// quitting costs the most, and it used to be the one case that was let
    /// through without a word.
    var needsSaveBeforeQuit: Bool { saveState == .unsaved || saveState == .saving }

    /// Asks what to do with unsaved edits; `done(true)` means go ahead and quit.
    /// True when closing this window now would lose work: either edits that
    /// haven't reached the file yet, or an email that has never been saved at
    /// all. The untitled case matters most — there is no file to go back to.
    /// Work that closing this window would lose.
    ///
    /// A brand-new document stays `.clean` until something actually changes,
    /// so an untouched window never asks. `.draft` needs more care: the draft
    /// file survives a quit and comes back next launch, but `windowWillClose`
    /// deletes it for every window except the primary one — so for those,
    /// closing really does throw the work away.
    var needsSaveBeforeClose: Bool {
        switch saveState {
        case .unsaved, .saving: return true
        case .draft: return currentProjectURL == nil && !isPrimary
        case .clean, .saved: return false
        }
    }

    /// Asks before closing a window that has unsaved work. `done(true)` means
    /// go ahead and close.
    /// - Parameter verb: what is about to happen, for the wording —
    ///   "closing" when the window is going away, "replacing it" when a
    ///   template is about to take over the canvas.
    func confirmClose(verb: String = "closing",
                      discardTitle: String = "Close Without Saving",
                      _ done: @escaping (Bool) -> Void) {
        guard needsSaveBeforeClose else { done(true); return }
        let named = currentProjectURL?.deletingPathExtension().lastPathComponent
        let alert = NSAlert()
        alert.messageText = named.map { "Save changes to “\($0)” before \(verb)?" }
            ?? "Save this email before \(verb)?"
        alert.informativeText = named == nil
            ? "It hasn't been saved anywhere yet, so it would be lost."
            : "You have changes that haven't been saved yet."
        alert.addButton(withTitle: named == nil ? "Save…" : "Save")
        alert.addButton(withTitle: discardTitle)
        alert.addButton(withTitle: "Cancel")
        switch alert.runModal() {
        case .alertFirstButtonReturn:
            autosaveWork?.cancel()
            if let url = currentProjectURL {
                writeProject(to: url, stampHistory: true, isDraft: false, manual: true) { done($0) }
            } else {
                // Save As is a panel, not a modal: only close once it lands,
                // and leave the window open if the person backs out of it.
                saveProjectAsDialogThen { done($0) }
            }
        case .alertSecondButtonReturn:
            done(true)
        default:
            done(false)
        }
    }

    /// Save As that reports what happened, so a caller waiting to close can
    /// tell "saved" from "the person cancelled the panel".
    func saveProjectAsDialogThen(_ done: @escaping (Bool) -> Void) {
        let panel = NSSavePanel()
        panel.title = "Save Project"
        panel.nameFieldStringValue = currentProjectURL?.lastPathComponent ?? "email-project.json"
        panel.allowedContentTypes = [.json]
        panel.canCreateDirectories = true
        panel.begin { [weak self] response in
            guard response == .OK, let url = panel.url, let self else { done(false); return }
            self.saveProject(to: url) { done($0) }
        }
    }

    /// Closes every sheet this store drives. Quitting needs this: a window
    /// with a sheet attached will not close, and AppKit abandons the quit when
    /// a window won't close. Telling AppKit to detach the sheet is not enough,
    /// because SwiftUI owns the flag and simply puts it back.
    func dismissSheets() {
        showSetup = false
        showWhatsNew = false
        showProjectPicker = false
        showTemplateBrowser = false
        showSaveTemplate = false
        showSettings = false
        showSaveVersion = false
        showNextMonth = false
    }

    func confirmQuit(_ done: @escaping (Bool) -> Void) {
        guard needsSaveBeforeQuit else { done(true); return }
        guard let url = currentProjectURL else {
            // Never saved anywhere. Quitting would simply lose it.
            let alert = NSAlert()
            alert.messageText = "Save this email before quitting?"
            alert.informativeText = "It hasn't been saved anywhere yet, so quitting would lose it."
            alert.addButton(withTitle: "Save…")
            alert.addButton(withTitle: "Quit Without Saving")
            alert.addButton(withTitle: "Cancel")
            switch alert.runModal() {
            case .alertFirstButtonReturn:
                autosaveWork?.cancel()
                saveProjectAsDialogThen { done($0) }
            case .alertSecondButtonReturn: done(true)
            default: done(false)
            }
            return
        }
        let name = url.deletingPathExtension().lastPathComponent
        let conflict = externalChangeDetected(at: url)
        let alert = NSAlert()
        alert.messageText = "Save changes to “\(name)” before quitting?"
        alert.informativeText = conflict
            ? conflictMessage(for: url) + " Saving now would replace their version."
            : "You have changes that haven't been saved yet."
        alert.addButton(withTitle: conflict ? "Save Mine Anyway" : "Save")
        alert.addButton(withTitle: "Quit Without Saving")
        alert.addButton(withTitle: "Cancel")
        switch alert.runModal() {
        case .alertFirstButtonReturn:
            autosaveWork?.cancel()
            writeProject(to: url, stampHistory: true, isDraft: false, manual: true) { ok in done(ok) }
        case .alertSecondButtonReturn:
            done(true)
        default:
            done(false)
        }
    }

    // MARK: - Autosave

    /// Where unsaved work goes: the open project file if there is one,
    /// otherwise an app-managed draft that's restored on next launch.
    var draftURL: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("OutboxStudio", isDirectory: true)
        try? FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        return base.appendingPathComponent(isPrimary ? "Autosave Draft.json" : "Autosave Draft \(windowID).json")
    }

    /// Normally autosave runs a moment after each edit. When a teammate has the
    /// same project open, frequent autosaves would keep overwriting each other,
    /// so it slows to every 15 minutes (or stops, if the person chose that).
    private var isSharingProject: Bool { currentProjectURL != nil && !otherEditors.isEmpty }

    var autosaveNote: String? {
        guard isSharingProject, let who = otherEditors.first?.owner else { return nil }
        return sharedAutosaveOff
            ? "autosave is off while \(who) has this open — press ⌘S to save"
            : "autosaves every 15 min while \(who) has this open — ⌘S saves now"
    }

    private func scheduleAutosave() {
        autosaveWork?.cancel()
        autosaveWork = nil
        guard saveState == .unsaved else { return }
        var delay: TimeInterval = 1.5
        if isSharingProject {
            if sharedAutosaveOff { return }
            delay = max(1.5, lastWriteAt.addingTimeInterval(Self.sharedAutosaveInterval).timeIntervalSinceNow)
        }
        let work = DispatchWorkItem { [weak self] in self?.autosaveNow() }
        autosaveWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }

    private func autosaveNow() {
        // A teammate may have opened the project since this was scheduled.
        if isSharingProject {
            if sharedAutosaveOff { return }
            if Date().timeIntervalSince(lastWriteAt) < Self.sharedAutosaveInterval { scheduleAutosave(); return }
        }
        // If someone else has saved over this file since we loaded it,
        // don't quietly overwrite them — say so and let the person decide
        // on their next explicit Save.
        if let url = currentProjectURL, externalChangeDetected(at: url) {
            saveState = .unsaved
            conflictNotice = conflictMessage(for: url)
            return
        }
        let isDraft = currentProjectURL == nil
        let target = currentProjectURL ?? draftURL
        saveState = .saving
        writeProject(to: target, stampHistory: true, isDraft: isDraft) { [weak self] ok in
            guard let self else { return }
            if ok { self.saveState = isDraft ? .draft : .saved(Date()) }
        }
    }

    /// Writes the current email to `url`, stamping who saved it and when.
    private func writeProject(to url: URL, stampHistory: Bool, isDraft: Bool, manual: Bool = false, completion: ((Bool) -> Void)? = nil) {
        exportTemplateJSON { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                switch result {
                case .success(let json):
                    do {
                        var meta = self.currentMeta ?? ProjectFile.extractMeta(from: json) ?? ProjectMeta()
                        if stampHistory {
                            meta.stamp(by: self.editorName,
                                       title: url.deletingPathExtension().lastPathComponent,
                                       forceNew: self.pendingRestoreNote != nil,
                                       note: self.pendingRestoreNote,
                                       manual: manual,
                                       name: isDraft ? nil : self.pendingVersionName)
                            if !isDraft { self.pendingRestoreNote = nil; self.pendingVersionName = nil }
                        }
                        let store = self.store
                        self.ioQueue.async {
                            do {
                                try store.write(json: json, meta: meta, to: url)
                                let modified = store.modificationDate(of: url)
                                DispatchQueue.main.async {
                                    if !isDraft {
                                        self.lastWriteAt = Date()
                                        self.currentMeta = meta
                                        self.lastKnownModified = modified
                                    }
                                    completion?(true)
                                }
                            } catch {
                                DispatchQueue.main.async {
                                    self.saveState = .unsaved
                                    self.lastError = "Couldn't save: \(error.localizedDescription)"
                                    completion?(false)
                                }
                            }
                        }
                    }
                case .failure(let error):
                    self.saveState = .unsaved
                    self.lastError = "Couldn't save: \(error.localizedDescription)"
                    completion?(false)
                }
            }
        }
    }

    var editorName: String {
        let trimmed = userName.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? NSFullUserName() : trimmed
    }

    private func externalChangeDetected(at url: URL) -> Bool {
        guard let known = lastKnownModified, let onDisk = store.modificationDate(of: url) else { return false }
        // A second of slack: file systems and sync clients round timestamps.
        return onDisk.timeIntervalSince(known) > 1
    }

    private func conflictMessage(for url: URL) -> String {
        let who = (try? store.read(at: url))?.meta?.lastEditedBy ?? "Someone"
        return "\(who) saved a newer version of “\(url.deletingPathExtension().lastPathComponent)” while you were editing. Your changes are still here — use Save to choose what to keep."
    }

    // MARK: - Recent projects

    func loadRecents() {
        recentProjects = (defaults.stringArray(forKey: recentsKey) ?? [])
            .map { URL(fileURLWithPath: $0) }
            .filter { FileManager.default.fileExists(atPath: $0.path) }
    }

    private func addRecent(_ url: URL) {
        var list = recentProjects.filter { $0.path != url.path }
        list.insert(url, at: 0)
        if list.count > 10 { list = Array(list.prefix(10)) }
        recentProjects = list
        defaults.set(list.map { $0.path }, forKey: recentsKey)
        defaults.set(url.path, forKey: lastProjectKey)
    }

    func clearRecents() {
        recentProjects = []
        defaults.removeObject(forKey: recentsKey)
    }

    // MARK: - New / Open / Save

    func newProject() {
        autosaveWork?.cancel()
        releaseCurrentLock()
        currentProjectURL = nil
        currentMeta = nil
        lastKnownModified = nil
        conflictNotice = nil
        lockNotice = nil
        defaults.removeObject(forKey: lastProjectKey)
        try? FileManager.default.removeItem(at: draftURL)
        webView.evaluateJavaScript("window.ebNewDocument();", completionHandler: nil)
        saveState = .clean
    }

    private func releaseCurrentLock() {
        if let url = currentProjectURL { store.releaseLock(url, owner: editorName) }
    }

    func openProject(at url: URL, then completion: (() -> Void)? = nil) {
        // Already open in another window: bring that one forward instead.
        if let other = WebViewStore.openStores.first(where: { $0 !== self && url.isSameFile(as: $0.currentProjectURL) }) {
            other.bringToFront()
            return
        }
        do {
            let loaded = try store.read(at: url)
            loadTemplate(json: loaded.json) { [weak self] result in
                DispatchQueue.main.async {
                    guard let self else { return }
                    switch result {
                    case .success(let ok):
                        guard ok else {
                            self.lastError = "That file doesn't look like a valid email project."
                            return
                        }
                        self.autosaveWork?.cancel()
                        self.releaseCurrentLock()
                        self.currentProjectURL = url
                        self.currentMeta = loaded.meta ?? ProjectMeta(title: url.deletingPathExtension().lastPathComponent)
                        self.lastKnownModified = loaded.modified
                        self.lastWriteAt = Date()
                        self.conflictNotice = nil
                        self.addRecent(url)
                        self.saveState = .clean
                        // Let teammates see that this one is being worked on.
                        self.store.acquireLock(url, owner: self.editorName)
                        self.refreshLockNotice()
                        self.refreshTeamProjects()
                        completion?()
                    case .failure(let error):
                        self.lastError = error.localizedDescription
                    }
                }
            }
        } catch {
            lastError = "Couldn't read the file: \(error.localizedDescription)"
        }
    }

    func bringToFront() {
        guard let window = webView.window else { return }
        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)
    }

    /// Opens a project in its own window (or jumps to the window that has it).
    static func openInWindow(_ url: URL) {
        if let existing = openStores.first(where: { url.isSameFile(as: $0.currentProjectURL) }) {
            existing.bringToFront()
        } else {
            WindowOpener.newWindow(opening: url)
        }
    }

    /// Any window with edits that haven't reached a file yet.
    static var anyUnsaved: Bool { openStores.contains { $0.saveState == .unsaved || $0.saveState == .saving } }

    /// Called as the window closes: write anything unsaved, let go of the
    /// project, and break the reference cycles so the editor can be freed.
    func windowWillClose() {
        autosaveWork?.cancel()
        teamRefreshTimer?.invalidate()
        teamRefreshTimer = nil
        func teardown() {
            if let url = currentProjectURL { store.releaseLock(url, owner: editorName) }
            if !isPrimary { try? FileManager.default.removeItem(at: draftURL) }
            webView.configuration.userContentController.removeAllScriptMessageHandlers()
            WebViewStore.registry.remove(self)
        }
        if let url = currentProjectURL, saveState == .unsaved || saveState == .saving {
            writeProject(to: url, stampHistory: true, isDraft: false) { _ in teardown() }
        } else {
            teardown()
        }
    }

    /// Re-read the open project from disk (e.g. a teammate saved it). When
    /// there are unsaved local edits, ask before throwing them away.
    func reloadCurrentProject(confirmDiscard: Bool) {
        guard let url = currentProjectURL else { return }
        if confirmDiscard, saveState == .unsaved || saveState == .saving {
            let alert = NSAlert()
            alert.messageText = "Load the latest saved version?"
            alert.informativeText = "You have changes that aren't saved yet. Loading the latest version replaces them."
            alert.addButton(withTitle: "Load Latest")
            alert.addButton(withTitle: "Cancel")
            guard alert.runModal() == .alertFirstButtonReturn else { return }
        }
        openProject(at: url)
    }

    /// Bring an older version of a project back as the current one. It's
    /// loaded as an unsaved edit, so saving records it as a new version and
    /// the one it replaced stays in the history.
    func restoreVersion(of project: ProjectSummary, entry: HistoryEntry) {
        guard let meta = project.meta,
              let json = store.snapshotJSON(for: entry, meta: meta, at: project.url) else {
            lastError = "That version's saved copy isn't available (it may have expired or not finished syncing yet)."
            return
        }
        let when = entry.at.formatted(date: .abbreviated, time: .shortened)
        openProject(at: project.url) { [weak self] in
            guard let self else { return }
            self.loadTemplate(json: json) { result in
                DispatchQueue.main.async {
                    if case .success(true) = result {
                        self.pendingRestoreNote = "Restored the version from \(when) (\(entry.by))"
                        self.saveState = .unsaved
                        self.scheduleAutosave()
                    } else {
                        self.lastError = "Couldn't restore that version."
                    }
                }
            }
        }
    }

    /// If a teammate saved the open project and we have nothing unsaved,
    /// quietly show their version. With unsaved edits the conflict notice
    /// (with a "Load their version" button) handles it instead.
    private func pickUpTeammateChanges() {
        guard let url = currentProjectURL, let known = lastKnownModified else { return }
        ioQueue.async { [weak self] in
            guard let self, let onDisk = self.store.modificationDate(of: url), onDisk.timeIntervalSince(known) > 1 else { return }
            DispatchQueue.main.async {
                guard url == self.currentProjectURL, onDisk.timeIntervalSince(self.lastKnownModified ?? onDisk) > 1 else { return }
                switch self.saveState {
                case .clean, .saved: self.openProject(at: url)
                default: break
                }
            }
        }
    }

    // MARK: - Team folder

    func chooseTeamFolder() {
        let panel = NSOpenPanel()
        panel.title = "Choose the shared folder for team projects"
        panel.message = "Pick a folder that syncs with your team — for example a shared folder in Google Drive, iCloud Drive, or Dropbox."
        panel.canChooseDirectories = true
        panel.canChooseFiles = false
        panel.canCreateDirectories = true
        panel.begin { [weak self] response in
            guard response == .OK, let url = panel.url else { return }
            DispatchQueue.main.async { self?.teamFolder = url }
        }
    }

    func refreshTeamProjects() {
        guard teamFolder != nil else { teamProjects = []; return }
        ioQueue.async { [weak self] in
            guard let self else { return }
            let result = Result { try self.store.list() }
            DispatchQueue.main.async {
                switch result {
                case .success(let list):
                    if list != self.teamProjects { self.teamProjects = list }
                case .failure(let error):
                    self.teamProjects = []
                    self.lastError = "Couldn't read the team folder: \(error.localizedDescription)"
                }
            }
        }
    }

    /// Warn when a teammate looks to have the open project open too.
    /// Teammates who have the open project open too (as of the last background check).
    var otherEditors: [ProjectLock] { otherEditorsCache.filter { !$0.isStale } }

    /// Tells teammates this project is still open here.
    private func heartbeat() {
        guard let url = currentProjectURL else { return }
        let owner = editorName
        ioQueue.async { [store] in store.acquireLock(url, owner: owner) }
    }

    private func refreshLockNotice() {
        guard let url = currentProjectURL else { otherEditorsCache = []; lockNotice = nil; return }
        let owner = editorName
        ioQueue.async { [weak self] in
            guard let self else { return }
            let locks = self.store.locks(for: url).filter { !$0.isStale && $0.owner != owner }
            DispatchQueue.main.async {
                guard url == self.currentProjectURL else { return }
                self.otherEditorsCache = locks
                self.applyLockNotice()
            }
        }
    }

    private func applyLockNotice() {
        guard let lock = otherEditors.max(by: { $0.since < $1.since }) else {
            lockNotice = nil
            return
        }
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .full
        lockNotice = "\(lock.owner) has this project open (\(f.localizedString(for: lock.since, relativeTo: Date()))). Saving over each other is possible — check in before making big changes."
    }

    /// Creates a new, empty project in the team folder so it's shared from
    /// the start rather than living locally until someone remembers.
    func newTeamProject(named rawName: String) {
        guard let folder = teamFolder else { chooseTeamFolder(); return }
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        let base = name.isEmpty ? "Untitled Email" : name
        var url = folder.appendingPathComponent(base).appendingPathExtension("json")
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent("\(base) \(n)").appendingPathExtension("json")
            n += 1
        }
        newProject()
        // Give the editor a moment to reset before capturing its (empty) state.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { [weak self] in
            guard let self else { return }
            self.currentMeta = ProjectMeta(title: base)
            self.saveProject(to: url)
        }
    }

    /// Copies a team project to a new file (same folder) with a fresh identity
    /// and an empty edit history, then opens the copy — so last month's email
    /// can be the starting point for this month's. Reads the file on disk;
    /// the currently open project autosaves within a couple of seconds.
    @discardableResult
    func duplicateProject(_ project: ProjectSummary, named rawName: String) -> Bool {
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return false }
        let folder = project.url.deletingLastPathComponent()
        var url = folder.appendingPathComponent(name).appendingPathExtension("json")
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent("\(name) \(n)").appendingPathExtension("json")
            n += 1
        }
        do {
            let loaded = try store.read(at: project.url)
            var meta = ProjectMeta(title: name, lastEditedBy: editorName)
            meta.stamp(by: editorName, title: name)
            try store.write(json: loaded.json, meta: meta, to: url)
        } catch {
            lastError = "Couldn't duplicate the project: \(error.localizedDescription)"
            return false
        }
        refreshTeamProjects()
        openProject(at: url)
        return true
    }

    func openProjectDialog() {
        let panel = NSOpenPanel()
        panel.title = "Open Project"
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.begin { [weak self] response in
            guard response == .OK, let url = panel.url else { return }
            self?.openProject(at: url)
        }
    }

    /// Save Version… (⌥⌘S): saves now as a named version that's kept for good.
    func saveVersion(named rawName: String) {
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        pendingVersionName = String(name.prefix(60))
        saveProject()
    }

    /// Start Next Month: a copy of this email beside it, with the month moved
    /// on (“November 2026” → “December 2026”), opened right away.
    func nextMonthPlan(completion: @escaping (_ name: String, _ from: String, _ to: String, _ json: String) -> Void) {
        let title = (try? jsStringLiteral(for: currentProjectURL?.deletingPathExtension().lastPathComponent ?? "")) ?? "''"
        webView.evaluateJavaScript("window.ebNextMonth(\(title));") { result, _ in
            guard let text = result as? String, let data = text.data(using: .utf8),
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: String],
                  let json = obj["json"] else { return }
            DispatchQueue.main.async { completion(obj["name"] ?? "", obj["from"] ?? "", obj["to"] ?? "", json) }
        }
    }

    func startNextMonth(named rawName: String, json: String) {
        var name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        name = String(name.map { "/:\\".contains($0) ? "-" : $0 })
        guard !name.isEmpty else { return }
        let folder = currentProjectURL?.deletingLastPathComponent() ?? teamFolder
            ?? FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        var url = folder.appendingPathComponent(name).appendingPathExtension("json")
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent("\(name) \(n)").appendingPathExtension("json")
            n += 1
        }
        do {
            var meta = ProjectMeta(title: name, lastEditedBy: editorName)
            meta.stamp(by: editorName, title: name, manual: true)
            try store.write(json: json, meta: meta, to: url)
        } catch {
            lastError = "Couldn't create next month's email: \(error.localizedDescription)"
            return
        }
        refreshTeamProjects()
        openProject(at: url)
    }

    /// ⌘S: write to the current project file, or ask where to save if new.
    func saveProject() {
        if let url = currentProjectURL {
            saveProject(to: url)
        } else {
            saveProjectAsDialog()
        }
    }

    func saveProjectAsDialog() {
        let panel = NSSavePanel()
        panel.title = "Save Project"
        panel.nameFieldStringValue = currentProjectURL?.lastPathComponent ?? "email-project.json"
        panel.allowedContentTypes = [.json]
        panel.canCreateDirectories = true
        panel.begin { [weak self] response in
            guard response == .OK, let url = panel.url else { return }
            self?.saveProject(to: url)
        }
    }

    func saveProject(to url: URL, completion: ((Bool) -> Void)? = nil) {
        autosaveWork?.cancel()

        // Someone else wrote to this file after we opened it. Ask rather
        // than silently discarding their work.
        if url.isSameFile(as: currentProjectURL), externalChangeDetected(at: url) {
            let alert = NSAlert()
            alert.messageText = "This project changed on disk"
            alert.informativeText = conflictMessage(for: url)
            alert.addButton(withTitle: "Save as a Copy…")
            alert.addButton(withTitle: "Overwrite Theirs")
            alert.addButton(withTitle: "Cancel")
            switch alert.runModal() {
            case .alertFirstButtonReturn:
                conflictNotice = nil
                saveProjectAsDialog()
                completion?(false)
                return
            case .alertSecondButtonReturn:
                break // fall through and overwrite
            default:
                completion?(false)
                return
            }
        }

        saveState = .saving
        conflictNotice = nil
        let isNewFile = !url.isSameFile(as: currentProjectURL)
        writeProject(to: url, stampHistory: true, isDraft: false, manual: true) { [weak self] ok in
            guard let self, ok else { completion?(false); return }
            if isNewFile { self.releaseCurrentLock() }
            self.currentProjectURL = url
            self.addRecent(url)
            self.saveState = .saved(Date())
            // The work now lives in a real file; the draft is stale.
            try? FileManager.default.removeItem(at: self.draftURL)
            self.store.acquireLock(url, owner: self.editorName)
            self.refreshTeamProjects()
            completion?(true)
        }
    }

    /// Renames the open project's file (local or team), keeping its history.
    func renameCurrentProject(to rawName: String) {
        guard let old = currentProjectURL else { return }
        var name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        if name.lowercased().hasSuffix(".json") { name = String(name.dropLast(5)) }
        name = String(name.map { "/:\\".contains($0) ? "-" : $0 }).trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, name != old.deletingPathExtension().lastPathComponent else { return }
        let dest = old.deletingLastPathComponent().appendingPathComponent(name).appendingPathExtension("json")
        if FileManager.default.fileExists(atPath: dest.path) {
            lastError = "There's already a project named “\(name)” in that folder. Pick a different name."
            return
        }
        if !otherEditors.isEmpty {
            let alert = NSAlert()
            alert.messageText = "\(otherEditors.first?.owner ?? "Someone") has this project open"
            alert.informativeText = "Renaming moves the file, so their copy will need to be reopened from the project list. Rename anyway?"
            alert.addButton(withTitle: "Rename")
            alert.addButton(withTitle: "Cancel")
            guard alert.runModal() == .alertFirstButtonReturn else { return }
        }
        autosaveWork?.cancel()
        let owner = editorName
        let store = self.store
        ioQueue.async { [weak self] in
            store.releaseLock(old, owner: owner)
            do {
                try FileManager.default.moveItem(at: old, to: dest)
            } catch {
                store.acquireLock(old, owner: owner)
                DispatchQueue.main.async { self?.lastError = "Couldn't rename: \(error.localizedDescription)" }
                return
            }
            store.acquireLock(dest, owner: owner)
            let modified = store.modificationDate(of: dest)
            DispatchQueue.main.async {
                guard let self else { return }
                self.currentProjectURL = dest
                self.currentMeta?.title = name
                self.lastKnownModified = modified
                self.recentProjects = self.recentProjects.filter { $0.path != old.path }
                self.addRecent(dest)
                self.refreshTeamProjects()
                if self.saveState == .unsaved { self.scheduleAutosave() }
            }
        }
    }

    /// True when the open project lives in the shared team folder.
    var isTeamProject: Bool {
        guard let url = currentProjectURL, let folder = teamFolder else { return false }
        return url.deletingLastPathComponent().isSameFile(as: folder)
    }

    private func uniqueURL(in folder: URL, base: String) -> URL {
        var url = folder.appendingPathComponent(base).appendingPathExtension("json")
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = folder.appendingPathComponent("\(base) \(n)").appendingPathExtension("json")
            n += 1
        }
        return url
    }

    /// Moves the open project (or an unsaved draft) into the shared team folder.
    func convertToTeamProject() {
        guard !isTeamProject else { return }
        guard let folder = teamFolder else { chooseTeamFolder(); return }
        let old = currentProjectURL
        let base = old?.deletingPathExtension().lastPathComponent ?? currentMeta?.title ?? "Untitled Email"
        let alert = NSAlert()
        alert.messageText = "Share “\(base)” with the team?"
        alert.informativeText = "It moves into the team folder, where teammates can open it, and your version history starts being kept for everyone. Your current edits come along. The local file is moved to the Trash."
        alert.addButton(withTitle: "Convert to Team Project")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        let dest = uniqueURL(in: folder, base: base)
        saveProject(to: dest) { ok in
            guard ok else { return }
            if let old { try? FileManager.default.trashItem(at: old, resultingItemURL: nil) }
            self.infoNotice = "“\(dest.deletingPathExtension().lastPathComponent)” is now a team project."
        }
    }

    /// Takes the open team project to a file on this Mac for offline editing.
    func convertToLocalProject() {
        guard isTeamProject, let old = currentProjectURL else { return }
        let base = old.deletingPathExtension().lastPathComponent
        let alert = NSAlert()
        alert.messageText = "Make an offline copy of “\(base)”?"
        alert.informativeText = "You get an independent copy on this Mac to edit offline. The team project stays exactly where it is, so nothing changes for teammates. Local projects don't sync, so changes made here won't reach the team copy."
        alert.addButton(withTitle: "Save Local Copy…")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        let panel = NSSavePanel()
        panel.title = "Save Local Project"
        panel.nameFieldStringValue = old.lastPathComponent
        panel.allowedContentTypes = [.json]
        panel.canCreateDirectories = true
        panel.directoryURL = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first
        panel.begin { [weak self] response in
            guard let self, response == .OK, let dest = panel.url else { return }
            self.currentMeta = ProjectMeta(title: dest.deletingPathExtension().lastPathComponent)
            self.saveProject(to: dest) { ok in
                guard ok else { return }
                self.infoNotice = "“\(dest.deletingPathExtension().lastPathComponent)” is now a local project."
            }
        }
    }

    /// On launch: let the person choose what to work on (or, if they turned
    /// that off, reopen the last project / restore the autosaved draft).
    func restoreSession() {
        // A brand-new copy has no name, no folder and no image hosting;
        // the guide collects all three before anything else happens.
        if isPrimary && Setup.shouldRunAtLaunch {
            setupIsOpeningRoutine = true
            showSetup = true
            return
        }
        switch launch {
        case .picker:
            refreshTeamProjects()
            showProjectPicker = true
            return
        case .project(let url):
            openProject(at: url)
            return
        case .primary:
            break
        }
        if defaults.object(forKey: "showProjectPickerAtLaunch") as? Bool ?? true {
            refreshTeamProjects()
            if WhatsNew.shouldShow { pickerAfterWhatsNew = true; showWhatsNew = true }
            else { showProjectPicker = true }
            return
        }
        if WhatsNew.shouldShow { showWhatsNew = true }
        if let path = defaults.string(forKey: lastProjectKey), FileManager.default.fileExists(atPath: path) {
            openProject(at: URL(fileURLWithPath: path))
            return
        }
        continueDraft()
    }

    /// Load the autosaved draft (work that was never saved to a file).
    func continueDraft() {
        if let json = try? String(contentsOf: draftURL, encoding: .utf8), !json.isEmpty {
            releaseCurrentLock()
            currentProjectURL = nil
            currentMeta = nil
            loadTemplate(json: json) { [weak self] _ in
                DispatchQueue.main.async { self?.saveState = .draft }
            }
        }
    }

    /// Short status for the window subtitle.
    var saveStatusText: String {
        var text: String
        switch saveState {
        case .clean: text = currentProjectURL == nil ? "" : "Saved"
        case .unsaved: text = "Unsaved changes" + (autosaveNote.map { " · " + $0 } ?? "")
        case .saving: text = "Saving…"
        case .draft: text = "Draft autosaved — use Save As to keep it as a file"
        case .saved(let date):
            let f = DateFormatter()
            f.timeStyle = .short
            f.dateStyle = .none
            text = "Saved \(f.string(from: date))"
        }
        if let meta = currentMeta, !meta.lastEditedBy.isEmpty, meta.lastEditedBy != editorName {
            let f = RelativeDateTimeFormatter()
            f.unitsStyle = .abbreviated
            let when = f.localizedString(for: meta.lastEditedAt, relativeTo: Date())
            text += text.isEmpty ? "" : " · "
            text += "last by \(meta.lastEditedBy) \(when)"
        }
        return text
    }

    /// Runs the page's export routine and returns the compiled, email-ready HTML.
    /// `minify`: same look with fewer characters (for senders that cap the size).
    /// Starts the three-step practice run on the canvas.
    func startPracticeRun() {
        webView.evaluateJavaScript("window.ebStartPracticeRun && window.ebStartPracticeRun();",
                                   completionHandler: nil)
    }

    /// Keeps the editor's size bar in step with the Export menu's switch.
    // ---- The accent colour ----------------------------------------------

    /// Remembers the chosen colourway and repaints every open window at
    /// once, so a second window doesn't sit there in the old colour until
    /// it happens to be reloaded. New windows pick it up from the
    /// document-start script in init.
    static func setAccent(_ theme: AccentTheme) {
        AccentTheme.current = theme
        for store in openStores where store.isLoaded {
            store.webView.evaluateJavaScript(theme.applyScript, completionHandler: nil)
        }
        applyAccentToDockIcon(theme)
    }

    /// The Dock and ⌘-Tab icon, recoloured to match. This only lasts while
    /// the app is running — the icon in Finder is the one inside the .app
    /// and nothing here can change that — but it is the icon people
    /// actually look at all day.
    static func applyAccentToDockIcon(_ theme: AccentTheme) {
        guard let url = Bundle.module.url(forResource: "accent-\(theme.id)",
                                          withExtension: "png",
                                          subdirectory: "Resources/icons"),
              let image = NSImage(contentsOf: url) else { return }
        NSApplication.shared.applicationIconImage = image
    }

    func setExportMinify(_ on: Bool) {
        webView.evaluateJavaScript("window.ebSetExportMinify(\(on));", completionHandler: nil)
    }

    func exportCompiledHTML(minify: Bool = false, completion: @escaping (Result<String, Error>) -> Void) {
        webView.evaluateJavaScript(minify ? "window.ebExportHTML({ minify: true });" : "window.ebExportHTML();") { result, error in
            if let error {
                completion(.failure(error))
                return
            }
            guard let html = result as? String else {
                completion(.failure(NSError(domain: "OutboxStudio", code: 1, userInfo: [NSLocalizedDescriptionKey: "Export did not return a string."])))
                return
            }
            completion(.success(html))
        }
    }

    /// Serializes the current canvas (rows/columns/elements) as reusable template JSON.
    func exportTemplateJSON(completion: @escaping (Result<String, Error>) -> Void) {
        webView.evaluateJavaScript("window.ebExportTemplateJSON();") { result, error in
            if let error {
                completion(.failure(error))
                return
            }
            guard let json = result as? String else {
                completion(.failure(NSError(domain: "OutboxStudio", code: 2, userInfo: [NSLocalizedDescriptionKey: "Template export did not return a string."])))
                return
            }
            completion(.success(json))
        }
    }

    /// Replaces the canvas with the rows/columns/elements described by `json`.
    func loadTemplate(json: String, completion: @escaping (Result<Bool, Error>) -> Void) {
        guard let scriptLiteral = try? jsStringLiteral(for: json) else {
            completion(.failure(NSError(domain: "OutboxStudio", code: 3, userInfo: [NSLocalizedDescriptionKey: "Couldn't encode the template file for the editor."])))
            return
        }
        webView.evaluateJavaScript("window.ebLoadTemplate(\(scriptLiteral));") { result, error in
            if let error {
                completion(.failure(error))
                return
            }
            completion(.success((result as? Bool) ?? false))
        }
    }

    /// Loads one of the editor's built-in starter templates by id (e.g. "newsletter").
    func loadBuiltInTemplate(_ id: String, completion: @escaping (Result<Void, Error>) -> Void) {
        webView.evaluateJavaScript("window.ebLoadBuiltInTemplate('\(id)');") { _, error in
            if let error {
                completion(.failure(error))
                return
            }
            completion(.success(()))
        }
    }

    /// Undo the last change. While the user is typing in a text field the
    /// editor defers to the browser's own character-level undo.
    func undo() {
        webView.evaluateJavaScript("window.ebUndo();", completionHandler: nil)
    }

    func redo() {
        webView.evaluateJavaScript("window.ebRedo();", completionHandler: nil)
    }

    /// "in", "out", "reset" or "fit" — zooms the email canvas (side panels stay put).
    func zoomCanvas(_ command: String) {
        webView.evaluateJavaScript("window.ebZoom && window.ebZoom('\(command)');", completionHandler: nil)
    }

    /// Opens the Cloudinary media library (upload / browse / insert).
    func openMediaLibrary() {
        webView.evaluateJavaScript("window.ebOpenMediaLibrary();", completionHandler: nil)
    }

    /// "desktop" or "mobile" — switches the canvas to a phone-width preview.
    func setPreviewMode(_ mode: String, device: PreviewDevice = .default) {
        let safe = mode == "mobile" || mode == "print" ? mode : "desktop"
        let label = device.name.replacingOccurrences(of: "'", with: "")
        webView.evaluateJavaScript("window.ebSetPreviewMode('\(safe)', \(device.width), '\(label)');", completionHandler: nil)
    }

    /// Removes every row from the canvas.
    func clearCanvas(completion: @escaping (Result<Void, Error>) -> Void) {
        webView.evaluateJavaScript("window.ebClearCanvas();") { _, error in
            if let error {
                completion(.failure(error))
                return
            }
            completion(.success(()))
        }
    }

    /// Result of an HTML import. `mode` is "structured" when the file matched
    /// a recognizable row/column/block pattern (its row and column layout was
    /// preserved) or "flat" when it didn't (every recognized piece of content
    /// became its own full-width row instead).
    struct HTMLImportResult {
        let importedCount: Int
        let rowCount: Int
        let truncated: Bool
        let mode: String
    }

    /// Imports third-party HTML email markup. Tries to detect a known
    /// row/column/block structure (as produced by common email builders)
    /// and preserve it; otherwise falls back to pulling out recognizable
    /// content (headings, text, images, buttons) as stacked full-width rows.
    func importHTML(_ html: String, completion: @escaping (Result<HTMLImportResult, Error>) -> Void) {
        guard let scriptLiteral = try? jsStringLiteral(for: html) else {
            completion(.failure(NSError(domain: "OutboxStudio", code: 7, userInfo: [NSLocalizedDescriptionKey: "Couldn't encode that HTML for the editor."])))
            return
        }
        webView.evaluateJavaScript("window.ebImportHTML(\(scriptLiteral));") { result, error in
            if let error {
                completion(.failure(error))
                return
            }
            guard let jsonString = result as? String,
                  let data = jsonString.data(using: .utf8),
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                completion(.failure(NSError(domain: "OutboxStudio", code: 8, userInfo: [NSLocalizedDescriptionKey: "Import did not return a valid result."])))
                return
            }
            if let ok = obj["ok"] as? Bool, !ok {
                let message = obj["error"] as? String ?? "Unknown error"
                completion(.failure(NSError(domain: "OutboxStudio", code: 9, userInfo: [NSLocalizedDescriptionKey: "Couldn't parse that HTML: \(message)"])))
                return
            }
            let count = obj["importedCount"] as? Int ?? 0
            let rowCount = obj["rowCount"] as? Int ?? 0
            let truncated = obj["truncated"] as? Bool ?? false
            let mode = obj["mode"] as? String ?? "flat"
            completion(.success(HTMLImportResult(importedCount: count, rowCount: rowCount, truncated: truncated, mode: mode)))
        }
    }

    /// Encodes a Swift string as a JS double-quoted string literal, suitable for
    /// interpolating into an `evaluateJavaScript` script safely.
    func jsStringLiteral(for string: String) throws -> String {
        let data = try JSONSerialization.data(withJSONObject: [string])
        let arrayLiteral = String(data: data, encoding: .utf8)!
        return String(arrayLiteral.dropFirst().dropLast())
    }
}

struct WebViewContainer: NSViewRepresentable {
    @ObservedObject var store: WebViewStore

    func makeNSView(context: Context) -> WKWebView {
        store.webView
    }

    func updateNSView(_ nsView: WKWebView, context: Context) {}
}
