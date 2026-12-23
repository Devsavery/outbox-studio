import SwiftUI
import AppKit

extension Notification.Name {
    /// Posted when the app is quitting, to close every open sheet first.
    static let ebDismissSheets = Notification.Name("ebDismissSheets")
}

/// What a new editor window should do when it opens.
struct WindowRequest: Codable, Hashable {
    var id = UUID()
    /// A project to open straight away; nil shows the "choose an email" screen.
    var projectPath: String?
}

/// Lets code outside a SwiftUI view open another editor window.
enum WindowOpener {
    static var open: ((WindowRequest) -> Void)?

    static func newWindow() { open?(WindowRequest()) }

    static func newWindow(opening url: URL) { open?(WindowRequest(projectPath: url.path)) }

    /// Closes the frontmost editor window, asking first if it holds work that
    /// hasn't been saved. Panels and sheets are skipped: ⌘W while a sheet is
    /// up should dismiss that sheet, which AppKit already does, not close the
    /// window underneath it.
    static func closeFrontWindow() {
        let candidates = [NSApp.keyWindow, NSApp.mainWindow] + NSApp.windows
        guard let window = candidates.compactMap({ $0 }).first(where: {
            $0.isVisible && $0.sheetParent == nil && !($0 is NSPanel)
        }) else { return }

        if let sheet = window.sheets.last {
            window.endSheet(sheet)
            return
        }

        guard let store = WebViewStore.openStores.first(where: { $0.webView.window === window }) else {
            window.close()
            return
        }
        store.confirmClose { go in
            // windowWillClose does the teardown (locks, drafts, autosave).
            if go { window.close() }
        }
    }

    static func newWindowOpenDialog() {
        let panel = NSOpenPanel()
        panel.title = "Open Project in New Window"
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false
        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            WebViewStore.openInWindow(url)
        }
    }
}

/// One editor window: owns its own store (editor, project, autosave, locks).
struct EditorWindowRoot: View {
    @StateObject private var store: WebViewStore
    @Environment(\.openWindow) private var openWindow
    /// Read here rather than passed down, so that picking a colour in
    /// Settings repaints this window's own buttons and tabs as well as the
    /// editor inside it. Without it the sheets would keep the system's blue
    /// while everything else changed, which looks like a bug.
    @AppStorage(AccentTheme.defaultsKey) private var accentID = AccentTheme.fallback.id

    private var accent: AccentTheme {
        AccentTheme.all.first { $0.id == accentID } ?? AccentTheme.fallback
    }

    init(request: WindowRequest) {
        let launch: WebViewStore.Launch
        if WebViewStore.openStores.isEmpty { launch = .primary }
        else if let path = request.projectPath { launch = .project(URL(fileURLWithPath: path)) }
        else { launch = .picker }
        _store = StateObject(wrappedValue: WebViewStore(launch: launch))
    }

    var body: some View {
        ContentView(webViewStore: store)
            .tint(accent.color)
            .frame(minWidth: 900, minHeight: 600)
            .focusedSceneObject(store)
            .background(WindowCloseWatcher { store.windowWillClose() })
            .onAppear { WindowOpener.open = { openWindow(id: "editor", value: $0) } }
    }
}

/// Reports when the window hosting this view is about to close.
struct WindowCloseWatcher: NSViewRepresentable {
    let onClose: () -> Void

    func makeNSView(context: Context) -> NSView {
        let view = NSView()
        DispatchQueue.main.async {
            guard let window = view.window else { return }
            context.coordinator.token = NotificationCenter.default.addObserver(
                forName: NSWindow.willCloseNotification, object: window, queue: .main
            ) { _ in onClose() }
        }
        return view
    }

    func updateNSView(_ nsView: NSView, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator() }

    final class Coordinator {
        var token: NSObjectProtocol?
        deinit { if let token { NotificationCenter.default.removeObserver(token) } }
    }
}
