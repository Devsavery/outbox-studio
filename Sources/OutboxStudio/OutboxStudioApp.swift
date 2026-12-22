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
final class AppDelegate: NSObject, NSApplicationDelegate {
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

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        let pending = WebViewStore.openStores.filter { $0.needsSaveBeforeQuit }
        guard !pending.isEmpty else { return .terminateNow }
        func ask(_ rest: ArraySlice<WebViewStore>) {
            guard let store = rest.first else { NSApp.reply(toApplicationShouldTerminate: true); return }
            store.bringToFront()
            store.confirmQuit { go in
                if go { ask(rest.dropFirst()) } else { NSApp.reply(toApplicationShouldTerminate: false) }
            }
        }
        ask(pending[...])
        return .terminateLater
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        if ProcessInfo.processInfo.environment["EB_DUMP_MENU"] != nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
                for top in NSApp.mainMenu?.items ?? [] {
                    print("MENU", top.title, (top.submenu?.items ?? []).map { $0.title + ($0.submenu != nil ? " ▸ [" + ($0.submenu!.items.map { $0.title }.joined(separator: ", ")) + "]" : "") })
                }
                exit(0)
            }
        }
        NSApp.setActivationPolicy(.regular)
        NSApp.activate(ignoringOtherApps: true)
        NSApp.windows.first?.makeKeyAndOrderFront(nil)
    }
}
