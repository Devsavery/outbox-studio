import SwiftUI
import AppKit

@main
struct OutboxStudioApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    var body: some Scene {
        WindowGroup("Outbox Studio", id: "editor", for: WindowRequest.self) { $request in
            EditorWindowRoot(request: request)
        } defaultValue: {
            WindowRequest()
        }
        .windowStyle(.automatic)
        .windowToolbarStyle(.unified(showsTitle: false))
        .commands { EditorCommands() }
    }
}

struct EditorCommands: Commands {
    @FocusedObject private var webViewStore: WebViewStore?
    // WebKit stores its spelling switches under these keys; reading them here
    // keeps the menu's checkmarks in step when they're toggled.
    @AppStorage("WebContinuousSpellCheckingEnabled") private var spellWhileTyping = true
    @AppStorage("WebGrammarCheckingEnabled") private var grammarWithSpelling = true

    private func send(_ action: String) {
        NSApp.sendAction(Selector(action), to: nil, from: nil)
    }

    var body: some Commands {
            CommandGroup(replacing: .appSettings) {
                Button("Settings…") { webViewStore?.showSettings = true }
                    .keyboardShortcut(",", modifiers: .command)
            }
            CommandGroup(replacing: .newItem) {
                Button("New Email") { webViewStore?.newProject() }
                    .keyboardShortcut("n", modifiers: .command)
                Button("New Window") { WindowOpener.newWindow() }
                    .keyboardShortcut("n", modifiers: [.command, .shift])
                Button("Open Project…") { webViewStore?.showProjectPicker = true }
                    .keyboardShortcut("o", modifiers: .command)
                Button("Open Project in New Window…") { WindowOpener.newWindow() }
                    .keyboardShortcut("o", modifiers: [.command, .shift])
                Button("Open File from Finder…") { webViewStore?.openProjectDialog() }
                    .keyboardShortcut("o", modifiers: [.command, .option])
                Divider()
                // Replacing the .newItem group takes the standard Close with
                // it, which is why ⌘W did nothing at all. This puts it back,
                // and unlike the standard one it asks before losing work.
                Button("Close Window") { WindowOpener.closeFrontWindow() }
                    .keyboardShortcut("w", modifiers: .command)
                Divider()
                Button("Browse Templates…") { webViewStore?.showTemplateBrowser = true }
                    .keyboardShortcut("t", modifiers: [.command, .shift])
                Button("Save Current as Template…") { webViewStore?.showSaveTemplate = true }
                Menu("Open Recent") {
                    if (webViewStore?.recentProjects ?? []).isEmpty {
                        Text("No recent projects")
                    } else {
                        ForEach(webViewStore?.recentProjects ?? [], id: \.path) { url in
                            Button(url.deletingPathExtension().lastPathComponent) {
                                webViewStore?.openProject(at: url)
                            }
                        }
                        Divider()
                        Button("Clear Menu") { webViewStore?.clearRecents() }
                    }
                }
            }
            CommandGroup(before: .toolbar) {
                Button("Zoom In") { webViewStore?.zoomCanvas("in") }
                    .keyboardShortcut("+", modifiers: .command)
                Button("Zoom In ") { webViewStore?.zoomCanvas("in") }
                    .keyboardShortcut("=", modifiers: .command)
                    .hidden()
                Button("Zoom Out") { webViewStore?.zoomCanvas("out") }
                    .keyboardShortcut("-", modifiers: .command)
                Button("Actual Size") { webViewStore?.zoomCanvas("reset") }
                    .keyboardShortcut("0", modifiers: .command)
                Button("Fit to Width") { webViewStore?.zoomCanvas("fit") }
                Divider()
            }
            CommandGroup(after: .appInfo) {
                Button("Check for Updates…") { webViewStore?.checkForUpdates(interactive: true) }
            }
            CommandGroup(replacing: .help) {
                Button("Practice Run") { webViewStore?.startPracticeRun() }
                Button("Setup Guide…") { webViewStore?.showSetup = true }
            }
            CommandGroup(replacing: .saveItem) {
                Button("Save") { webViewStore?.saveProject() }
                    .keyboardShortcut("s", modifiers: .command)
                Button("Save As…") { webViewStore?.saveProjectAsDialog() }
                    .keyboardShortcut("s", modifiers: [.command, .shift])
                Button("Save Version…") { webViewStore?.showSaveVersion = true }
                    .keyboardShortcut("s", modifiers: [.command, .option])
                Button("Start Next Month from This Email…") { webViewStore?.showNextMonth = true }
                Divider()
                Button("Export Print PDF (8.5 × 11)…") { webViewStore?.exportPrintPDF() }
                    .keyboardShortcut("p", modifiers: [.command, .shift])
            }
            CommandGroup(replacing: .printItem) {
                Button("Print…") { webViewStore?.printNewsletter() }
                    .keyboardShortcut("p", modifiers: .command)
                Divider()
                if (webViewStore?.isTeamProject ?? false) {
                    Button("Convert to Local Project…") { webViewStore?.convertToLocalProject() }
                } else {
                    Button("Convert to Team Project…") { webViewStore?.convertToTeamProject() }
                }
            }
            // Route the standard Edit > Undo / Redo (⌘Z / ⇧⌘Z) into the
            // editor's own history. Menu key equivalents are consumed by
            // AppKit before the web view ever sees a keydown, so without
            // this the shortcuts would do nothing outside a text field.
            CommandGroup(after: .pasteboard) {
                Divider()
                Menu("Spelling and Grammar") {
                    Button("Show Spelling and Grammar") { send("showGuessPanel:") }
                        .keyboardShortcut(":", modifiers: .command)
                    Button("Check Document Now") { send("checkSpelling:") }
                        .keyboardShortcut(";", modifiers: .command)
                    Divider()
                    Toggle("Check Spelling While Typing", isOn: Binding(
                        get: { spellWhileTyping },
                        set: { _ in send("toggleContinuousSpellChecking:"); spellWhileTyping.toggle() }))
                    Toggle("Check Grammar With Spelling", isOn: Binding(
                        get: { grammarWithSpelling },
                        set: { _ in send("toggleGrammarChecking:"); grammarWithSpelling.toggle() }))
                }
            }
            CommandGroup(replacing: .undoRedo) {
                Button("Undo") { webViewStore?.undo() }
                    .keyboardShortcut("z", modifiers: .command)
                Button("Redo") { webViewStore?.redo() }
                    .keyboardShortcut("z", modifiers: [.command, .shift])
            }
        }
}

/// `swift run` launches this as a plain process with no .app bundle, so
/// AppKit doesn't automatically give it a normal activation policy or make
/// it the frontmost app. Without this, the window appears but never
/// properly becomes key — clicks land, but keyboard input (including typing
/// into the web view's contenteditable fields) never reaches it.
final class AppDelegate: NSObject, NSApplicationDelegate, NSMenuDelegate {
    override init() {
        super.init()
        // Windows are opened on purpose (picker, "open in new window"); don't bring back last session's.
        UserDefaults.standard.register(defaults: [
            "NSQuitAlwaysKeepsWindows": false,
            // Red underlines for misspellings and green for grammar while typing
            // (Edit ▸ Spelling and Grammar turns them off; the choice is remembered).
            "WebContinuousSpellCheckingEnabled": true,
            "WebGrammarCheckingEnabled": true,
        ])
    }

    /// A window with a sheet attached will not close, and AppKit abandons the
    /// whole quit when a window won't close — so Quit did nothing at all while
    /// any sheet was up. That covers the first-run guide, but also the email
    /// chooser the app opens with, "Save as Template…" and the rest, which is
    /// why ⌘Q so often looked dead. Detaching them is what lets the quit run.
    /// Returns whether there was anything to detach.
    /// Quit, for the menu item and ⌘Q. Closes any open sheet first, because
    /// AppKit refuses to start terminating while one is attached.
    /// Quit, once any open sheet is out of the way.
    ///
    /// Three things conspired to make Quit do nothing while a sheet was up,
    /// and all three had to be handled: AppKit will not begin terminating at
    /// all (applicationShouldTerminate is never called), telling AppKit to
    /// detach the sheet doesn't stick because SwiftUI re-presents it from its
    /// own state, and a SwiftUI .commands menu item doesn't even fire while a
    /// sheet holds focus — which is why this is an AppKit action on the real
    /// menu item rather than a Button in .commands.
    @objc func quitAfterClosingSheets(_ sender: Any? = nil) {
        closeOpenSheets()
        whenSheetsClosed { NSApp.terminate(nil) }
    }

    /// SwiftUI rebuilds the main menu as state changes, which would put the
    /// stock Quit action back, so this re-applies whenever the menu opens.
    func takeOverQuitMenuItem() {
        let terminate = #selector(NSApplication.terminate(_:))
        for top in NSApp.mainMenu?.items ?? [] {
            guard let submenu = top.submenu else { continue }
            for item in submenu.items where item.action == terminate {
                item.target = self
                item.action = #selector(quitAfterClosingSheets(_:))
            }
        }
    }

    func menuNeedsUpdate(_ menu: NSMenu) {
        takeOverQuitMenuItem()
        // SwiftUI switches its command items off while a sheet is up and sets
        // the menu to manual enabling, so validateMenuItem is never consulted.
        // Quit has to stay live regardless of what is in front.
        for item in menu.items where item.action == #selector(quitAfterClosingSheets(_:)) {
            item.isEnabled = true
        }
    }

    /// Menu validation turns most items off while a sheet is up; Quit has to
    /// stay live or none of the above gets a chance to run.
    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        true   // this delegate is only the target of Quit
    }

    /// True while anything modal is in front — an attached sheet, or a window
    /// SwiftUI is running modally.
    fileprivate var hasModalUI: Bool {
        NSApp.modalWindow != nil || NSApp.windows.contains { !$0.sheets.isEmpty }
    }

    /// Asks the owners to lower their flags. Telling AppKit to detach the
    /// sheet does nothing lasting: SwiftUI drives these from its own state and
    /// puts the sheet straight back.
    @discardableResult
    fileprivate func closeOpenSheets() -> Bool {
        let open = hasModalUI
        NotificationCenter.default.post(name: .ebDismissSheets, object: nil)
        for store in WebViewStore.openStores { store.dismissSheets() }
        return open
    }

    /// Waits for the sheets to actually come down, then runs `next`. SwiftUI
    /// needs a render pass or two to act on the flags, so this cannot be a
    /// single hop through the run loop.
    fileprivate func whenSheetsClosed(attempt: Int = 0, _ next: @escaping () -> Void) {
        let clear = !hasModalUI
        // ~1s at most: quitting must not hang on a sheet that won't close.
        guard clear || attempt >= 20 else {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) {
                self.whenSheetsClosed(attempt: attempt + 1, next)
            }
            return
        }
        next()
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        // A window with a sheet attached will not close, and AppKit abandons
        // the whole quit when a window won't close — so Quit did nothing at all
        // while any sheet was up. That covers the first-run guide, but also the
        // email chooser the app opens with and every other panel, which is why
        // ⌘Q so often looked dead.
        let hadSheets = closeOpenSheets()
        let pending = WebViewStore.openStores.filter { $0.needsSaveBeforeQuit }

        guard !pending.isEmpty else {
            guard hadSheets else { return .terminateNow }
            whenSheetsClosed { NSApp.reply(toApplicationShouldTerminate: true) }
            return .terminateLater
        }

        func ask(_ rest: ArraySlice<WebViewStore>) {
            guard let store = rest.first else { NSApp.reply(toApplicationShouldTerminate: true); return }
            store.bringToFront()
            store.confirmQuit { go in
                if go { ask(rest.dropFirst()) } else { NSApp.reply(toApplicationShouldTerminate: false) }
            }
        }
        // Ask only once the sheets are down, or the alert would be queued up
        // behind one of them and never seen.
        whenSheetsClosed { ask(pending[...]) }
        return .terminateLater
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        // The Dock icon in the chosen colour. Only matters when it isn't the
        // one baked into the bundle; setting it to the same thing is cheap
        // enough not to be worth checking for.
        WebViewStore.applyAccentToDockIcon(AccentTheme.current)
        if ProcessInfo.processInfo.environment["EB_DUMP_MENU"] != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                for top in NSApp.mainMenu?.items ?? [] {
                    print("MENU", top.title, (top.submenu?.items ?? []).map { $0.title + ($0.submenu != nil ? " ▸ [" + ($0.submenu!.items.map { $0.title }.joined(separator: ", ")) + "]" : "") })
                }
                exit(0)
            }
        }
        // Take Quit over from SwiftUI, and keep taking it over: the menu is
        // rebuilt as app state changes.
        takeOverQuitMenuItem()
        for top in NSApp.mainMenu?.items ?? [] where top.submenu?.delegate == nil {
            top.submenu?.delegate = self
        }

        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
        NSApp.windows.first?.makeKeyAndOrderFront(nil)
    }
}
