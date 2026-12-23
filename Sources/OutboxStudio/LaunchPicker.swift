import SwiftUI
import WebKit

// =========================================================================
// The "which email do you want to work on?" screen shown when the app opens
// (and from Open ▸ Browse Projects…): team projects, recent files and the
// autosaved draft on the left, a scrollable preview of the selection on
// the right.
// =========================================================================

/// Renders a project's JSON to finished email HTML using a hidden second
/// copy of the editor, so previewing never touches the document being edited.
final class PreviewRenderer: NSObject, WKNavigationDelegate {
    private let webView: WKWebView
    private var ready = false
    private var queue: [() -> Void] = []
    private var cache: [String: String] = [:]

    init(editorURL: URL?) {
        webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 900, height: 700), configuration: WKWebViewConfiguration())
        super.init()
        webView.navigationDelegate = self
        if let editorURL {
            webView.loadFileURL(editorURL, allowingReadAccessTo: editorURL.deletingLastPathComponent())
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        let pending = queue
        queue = []
        pending.forEach { $0() }
    }

    /// Calls back with the email's HTML (nil if the file couldn't be rendered).
    func render(json: String, cacheKey: String, completion: @escaping (String?) -> Void) {
        if let hit = cache[cacheKey] { completion(hit); return }
        let work = { [weak self] in
            guard let self,
                  let data = try? JSONSerialization.data(withJSONObject: [json]),
                  let arr = String(data: data, encoding: .utf8) else { completion(nil); return }
            let js = "(function(){ var ok = window.ebLoadTemplate(\(arr)[0]); return ok ? window.ebExportHTML() : null; })();"
            self.webView.evaluateJavaScript(js) { result, _ in
                let html = result as? String
                if let html { self.cache[cacheKey] = html }
                completion(html)
            }
        }
        if ready { work() } else { queue.append(work) }
    }

    /// Runs some JS in the hidden editor and hands back a string result.
    func evaluate(_ js: String, completion: @escaping (String?) -> Void) {
        let work: () -> Void = { [weak self] in
            guard let self else { completion(nil); return }
            self.webView.evaluateJavaScript(js) { result, _ in completion(result as? String) }
        }
        if ready { work() } else { queue.append(work) }
    }

    /// A built-in template's contents, so it can be previewed and read for a
    /// style guide without touching the email on screen.
    func builtInJSON(id: String, completion: @escaping (String?) -> Void) {
        let literal = jsStringLiteral(id)
        evaluate("window.ebBuiltInTemplateJSON(\(literal));", completion: completion)
    }

    /// The template's palette and type scale, worked out by the editor.
    func styleGuide(json: String, completion: @escaping (String?) -> Void) {
        let literal = jsStringLiteral(json)
        evaluate("window.ebStyleGuide(\(literal));", completion: completion)
    }

    /// Quotes a Swift string for dropping into JS source. Going through
    /// JSONSerialization means quotes, newlines and backslashes inside a
    /// template can't break out of the literal.
    private func jsStringLiteral(_ s: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [s]),
              let arr = String(data: data, encoding: .utf8) else { return "\"\"" }
        return String(arr.dropFirst().dropLast())
    }
}

/// A web view that just shows HTML (links don't navigate away).
struct HTMLPreview: NSViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeNSView(context: Context) -> WKWebView {
        let v = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        v.navigationDelegate = context.coordinator
        v.setValue(false, forKey: "drawsBackground")
        return v
    }

    func updateNSView(_ view: WKWebView, context: Context) {
        if context.coordinator.shown != html {
            context.coordinator.shown = html
            view.loadHTMLString(html, baseURL: nil)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var shown = ""
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            decisionHandler(action.navigationType == .linkActivated ? .cancel : .allow)
        }
    }
}

struct LaunchPickerSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void

    private struct Choice: Identifiable, Hashable {
        enum Kind { case project, file, draft }
        var id: String
        var kind: Kind
        var title: String
        var detail: String
        var url: URL
        var lockedBy: String?
    }

    @State private var selection: String?
    @State private var search = ""
    @State private var previewHTML: String?
    @State private var previewFailed = false
    @State private var loadingPreview = false
    @State private var renderer: PreviewRenderer?
    @AppStorage("showProjectPickerAtLaunch") private var showAtLaunch = true
    @State private var duplicating = false
    @State private var duplicateName = ""

    // Read once when the screen opens (not on every redraw).
    @State private var draftExists = false
    @State private var draftModified: Date?
    private var hasDraft: Bool { draftExists }

    private func relative(_ date: Date) -> String {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .full
        return f.localizedString(for: date, relativeTo: Date())
    }

    private var teamChoices: [Choice] {
        store.teamProjects.map { p in
            Choice(id: p.id, kind: .project, title: p.title,
                   detail: "Last edited by \(p.lastEditedBy.isEmpty ? "Unknown" : p.lastEditedBy) \(relative(p.lastEditedAt))",
                   url: p.url, lockedBy: p.activeLock(excluding: store.editorName)?.owner)
        }
    }

    private var recentChoices: [Choice] {
        let teamPaths = Set(store.teamProjects.map { $0.url.standardizedFileURL.resolvingSymlinksInPath().path })
        return store.recentProjects.compactMap { url in
            guard FileManager.default.fileExists(atPath: url.path),
                  !teamPaths.contains(url.standardizedFileURL.resolvingSymlinksInPath().path) else { return nil }
            let modified = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date
            return Choice(id: url.path, kind: .file, title: url.deletingPathExtension().lastPathComponent,
                          detail: modified.map { "Modified \(relative($0))" } ?? url.deletingLastPathComponent().lastPathComponent,
                          url: url, lockedBy: nil)
        }
    }

    private var draftChoice: Choice? {
        guard hasDraft else { return nil }
        let modified = draftModified
        return Choice(id: "draft", kind: .draft, title: "Unsaved draft",
                      detail: modified.map { "Autosaved \(relative($0))" } ?? "Autosaved",
                      url: store.draftURL, lockedBy: nil)
    }

    private func filtered(_ list: [Choice]) -> [Choice] {
        let q = search.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? list : list.filter { $0.title.lowercased().contains(q) }
    }

    private var allChoices: [Choice] { filtered(teamChoices) + filtered(recentChoices) + (draftChoice.map { [$0] } ?? []) }
    private var selected: Choice? { allChoices.first { $0.id == selection } }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Image(systemName: "envelope.open")
                Text("Choose an email to work on").font(.headline)
                Spacer()
                Button("Refresh") { store.refreshTeamProjects(); store.loadRecents() }
            }
            .padding(14)
            Divider()
            HStack(spacing: 0) {
                VStack(spacing: 0) {
                    TextField("Search", text: $search)
                        .textFieldStyle(.roundedBorder)
                        .padding(10)
                    List(selection: $selection) {
                        Section("New") {
                            Button { store.newProject(); onClose() } label: {
                                Label("New Blank Email", systemImage: "plus.square")
                            }.buttonStyle(.plain)
                            // The ready-made designs. They were only reachable
                            // from the File menu once you were already in an
                            // email, which is the wrong moment to find them —
                            // starting from a design is a decision you make
                            // here, before there is anything to lose.
                            Button { openTemplates() } label: {
                                Label("Build from a Template…", systemImage: "rectangle.on.rectangle.angled")
                            }.buttonStyle(.plain)
                        }
                        if !filtered(teamChoices).isEmpty {
                            Section("Team projects") { ForEach(filtered(teamChoices)) { row($0) } }
                        }
                        if !filtered(recentChoices).isEmpty {
                            Section("Recent files") { ForEach(filtered(recentChoices)) { row($0) } }
                        }
                        if let d = draftChoice, search.isEmpty {
                            Section("Draft") { row(d) }
                        }
                        if store.teamFolder == nil {
                            Section {
                                Button("Choose Team Folder…") { store.chooseTeamFolder() }
                            } footer: { Text("Pick your shared Drive folder to see team projects here.") }
                        }
                    }
                    .listStyle(.sidebar)
                    // Double-click (or Return) opens; a single click just selects and previews.
                    .contextMenu(forSelectionType: String.self, menu: { ids in
                        if let id = ids.first, let c = allChoices.first(where: { $0.id == id }), c.kind != .draft {
                            Button("Open") { selection = id; openSelected() }
                            Button("Open in New Window") { selection = id; openSelected(inNewWindow: true) }
                        }
                    }, primaryAction: { ids in
                        if let id = ids.first { selection = id; openSelected() }
                    })
                }
                .frame(width: 330)
                Divider()
                previewPane
            }
            Divider()
            HStack {
                Toggle("Show this when the app opens", isOn: $showAtLaunch)
                    .toggleStyle(.checkbox)
                Spacer()
                if duplicating, let c = selected, c.kind == .project {
                    TextField("Name for the copy", text: $duplicateName)
                        .textFieldStyle(.roundedBorder).frame(width: 200)
                        .onSubmit { duplicateSelected() }
                    Button("Create Copy") { duplicateSelected() }
                        .disabled(duplicateName.trimmingCharacters(in: .whitespaces).isEmpty)
                    Button("Cancel Copy") { duplicating = false }
                } else {
                    Button("Duplicate…") {
                        duplicateName = (selected?.title ?? "") + " copy"
                        duplicating = true
                    }
                    .disabled(selected?.kind != .project)
                    .help("Start a new email from a copy of the selected project")
                    Button("Open File…") { onClose(); store.openProjectDialog() }
                }
                Button("Cancel") { onClose() }.keyboardShortcut(.cancelAction)
                Button("Open in New Window") { openSelected(inNewWindow: true) }
                    .disabled(selected == nil || selected?.kind == .draft)
                    .help("Keep the current email open and open this one in a second window")
                Button("Open") { openSelected() }
                    .keyboardShortcut(.defaultAction)
                    .buttonStyle(.borderedProminent)
                    .disabled(selected == nil)
            }
            .padding(12)
        }
        .frame(width: 960, height: 620)
        .onAppear {
            store.refreshTeamProjects()
            let attrs = try? FileManager.default.attributesOfItem(atPath: store.draftURL.path)
            draftExists = ((attrs?[.size] as? NSNumber)?.intValue ?? 0) > 0
            draftModified = attrs?[.modificationDate] as? Date
            if renderer == nil { renderer = PreviewRenderer(editorURL: store.editorURL()) }
            if selection == nil { selection = store.teamProjects.first?.id ?? recentChoices.first?.id ?? draftChoice?.id }
            loadPreview()
        }
        .onChange(of: selection) { _ in duplicating = false; loadPreview() }
        // the team list now arrives in the background; pick the first project once it does
        .onReceive(store.$teamProjects) { list in
            if selection == nil, let first = list.first { selection = first.id; loadPreview() }
        }
    }

    private func row(_ c: Choice) -> some View {
        HStack(spacing: 10) {
            Image(systemName: c.kind == .draft ? "doc.badge.clock" : "doc.text").foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 2) {
                Text(c.title).fontWeight(.medium)
                Text(c.detail).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            if let who = c.lockedBy {
                Label(who, systemImage: "pencil.circle.fill").font(.caption).foregroundStyle(.orange)
                    .help("\(who) has this open")
            }
        }
        .padding(.vertical, 2)
        .tag(c.id)
        .contentShape(Rectangle())
    }

    private var previewPane: some View {
        ZStack {
            Color(nsColor: .underPageBackgroundColor)
            if let html = previewHTML {
                HTMLPreview(html: html)
            } else if previewFailed {
                Text("Couldn't preview this file.").foregroundStyle(.secondary)
            } else if loadingPreview {
                ProgressView("Rendering preview…")
            } else {
                Text("Select an email to preview it.").foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func loadPreview() {
        previewHTML = nil
        previewFailed = false
        guard let c = selected else { return }
        let kind = c.kind, url = c.url, id = c.id
        let reader = store.store
        let renderer = self.renderer
        loadingPreview = true
        // Reading the file (it may be on Google Drive) happens off the main thread.
        DispatchQueue.global(qos: .userInitiated).async {
            let json: String? = kind == .draft ? (try? String(contentsOf: url, encoding: .utf8)) : (try? reader.read(at: url))?.json
            let modified = (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date
            DispatchQueue.main.async {
                guard selection == id else { return }
                guard let json else { loadingPreview = false; previewFailed = true; return }
                let key = "\(id)|\(modified?.timeIntervalSince1970 ?? 0)"
                renderer?.render(json: json, cacheKey: key) { html in
                    DispatchQueue.main.async {
                        guard selection == id else { return }
                        loadingPreview = false
                        if let html { previewHTML = html } else { previewFailed = true }
                    }
                }
            }
        }
    }

    /// Hands over to the Templates window. One hop, so this sheet is fully
    /// gone before the next one opens: two sheets at once on a single window
    /// just loses the second.
    private func openTemplates() {
        onClose()
        DispatchQueue.main.async { store.showTemplateBrowser = true }
    }

    private func duplicateSelected() {
        guard let c = selected, c.kind == .project,
              let project = store.teamProjects.first(where: { $0.id == c.id }) else { return }
        if store.duplicateProject(project, named: duplicateName) { onClose() }
    }

    private func openSelected(inNewWindow: Bool = false) {
        guard let c = selected else { return }
        switch c.kind {
        case .draft: store.continueDraft()
        default:
            if inNewWindow { WebViewStore.openInWindow(c.url) } else { store.openProject(at: c.url) }
        }
        onClose()
    }
}
