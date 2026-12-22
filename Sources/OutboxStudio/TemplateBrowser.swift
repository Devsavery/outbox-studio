import SwiftUI

// =========================================================================
// The Templates window: the ready-made designs on one tab, your own saved
// ones on the other, with a live preview and the style guide beside them.
//
// It replaces the old flat "My Templates" list, which showed names and
// nothing else — you had to load a template to find out what it looked like.
// =========================================================================

struct TemplateBrowserSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void

    enum Tab: String, CaseIterable, Identifiable {
        case builtIn = "Ready-made"
        case mine = "My Templates"
        var id: String { rawValue }
    }

    /// One row in the list, whichever tab it came from.
    struct Item: Identifiable, Hashable {
        enum Kind: Hashable { case builtIn, user }
        var id: String
        var kind: Kind
        var title: String
        var detail: String
        var blurb: String
        var url: URL?
    }

    @State private var tab: Tab = .builtIn
    @State private var selection: String?
    @State private var search = ""
    @State private var previewHTML: String?
    @State private var previewFailed = false
    @State private var loadingPreview = false
    @State private var renderer: PreviewRenderer?
    @State private var guide: StyleGuide?
    @State private var showGuide = true
    @State private var renaming = false
    @State private var renameText = ""
    @State private var confirmDelete = false

    private var builtInItems: [Item] {
        Branding.builtInTemplates.map {
            Item(id: "builtin:" + $0.id, kind: .builtIn, title: $0.title,
                 detail: "Ready-made", blurb: $0.blurb, url: nil)
        }
    }

    private var userItems: [Item] {
        store.userTemplates.map { t in
            var detail = t.createdBy.isEmpty ? "" : "by \(t.createdBy)"
            let when = DateFormatter.localizedString(from: t.created, dateStyle: .medium, timeStyle: .none)
            detail = detail.isEmpty ? when : "\(detail) · \(when)"
            return Item(id: "user:" + t.id, kind: .user, title: t.name,
                        detail: detail, blurb: "", url: t.url)
        }
    }

    private var items: [Item] {
        let all = tab == .builtIn ? builtInItems : userItems
        let q = search.trimmingCharacters(in: .whitespaces)
        guard !q.isEmpty else { return all }
        return all.filter {
            $0.title.localizedCaseInsensitiveContains(q) || $0.detail.localizedCaseInsensitiveContains(q)
        }
    }

    private var selected: Item? { items.first { $0.id == selection } }

    private var selectedUserTemplate: UserTemplate? {
        guard let sel = selected, sel.kind == .user, let url = sel.url else { return nil }
        return store.userTemplates.first { $0.url == url }
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            HStack(spacing: 0) {
                sidebar.frame(width: 250)
                Divider()
                previewPane
                if showGuide {
                    Divider()
                    guidePane.frame(width: 252)
                }
            }
            Divider()
            footer
        }
        .frame(width: 1060, height: 640)
        .onAppear {
            store.refreshUserTemplates()
            renderer = PreviewRenderer(editorURL: store.editorURL())
            selection = builtInItems.first?.id
            loadSelection()
        }
        .onChange(of: selection) { _ in loadSelection() }
        .onChange(of: tab) { _ in
            selection = items.first?.id
            loadSelection()
        }
        .alert("Delete this template?", isPresented: $confirmDelete) {
            Button("Delete", role: .destructive) {
                if let t = selectedUserTemplate {
                    store.deleteTemplate(t)
                    selection = nil
                    previewHTML = nil
                    guide = nil
                }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("\(selected?.title ?? "") goes to the Trash. Emails already built from it are not affected.")
        }
    }

    // ---- Pieces ----------------------------------------------------------

    private var header: some View {
        HStack {
            Label("Templates", systemImage: "rectangle.grid.2x2").font(.headline)
            Spacer()
            Picker("", selection: $tab) {
                ForEach(Tab.allCases) { Text($0.rawValue).tag($0) }
            }
            .pickerStyle(.segmented)
            .frame(width: 240)
            Spacer()
            Toggle(isOn: $showGuide) { Image(systemName: "paintpalette") }
                .toggleStyle(.button)
                .help("Show the style guide")
            Button("Close", action: onClose).keyboardShortcut(.cancelAction)
        }
        .padding(12)
    }

    private var sidebar: some View {
        VStack(spacing: 0) {
            TextField("Search", text: $search)
                .textFieldStyle(.roundedBorder)
                .padding(8)
            if items.isEmpty {
                VStack(spacing: 6) {
                    Spacer()
                    Text(tab == .mine ? "No saved templates yet." : "No matches.")
                        .foregroundStyle(.secondary)
                    if tab == .mine && search.isEmpty {
                        Text("Build an email, then Templates → Save Current as Template…")
                            .font(.caption).foregroundStyle(.secondary)
                            .multilineTextAlignment(.center).padding(.horizontal, 16)
                    }
                    Spacer()
                }
                .frame(maxWidth: .infinity)
            } else {
                List(items, selection: $selection) { item in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.title).fontWeight(.medium)
                        Text(item.detail).font(.caption).foregroundStyle(.secondary)
                    }
                    .padding(.vertical, 2)
                    .tag(item.id)
                    .contextMenu {
                        Button("Use This Template") { use(item) }
                        if item.kind == .user, let t = selectedUserTemplateFor(item) {
                            Button("Rename…") { selection = item.id; renameText = t.name; renaming = true }
                            Button("Reveal in Finder") { NSWorkspace.shared.activateFileViewerSelecting([t.url]) }
                            Divider()
                            Button("Delete…", role: .destructive) { selection = item.id; confirmDelete = true }
                        }
                    }
                }
                .listStyle(.inset)
            }
        }
    }

    private var previewPane: some View {
        ZStack {
            Color(nsColor: .controlBackgroundColor)
            if loadingPreview {
                ProgressView()
            } else if let html = previewHTML {
                HTMLPreview(html: html)
            } else if previewFailed {
                VStack(spacing: 6) {
                    Image(systemName: "exclamationmark.triangle").foregroundStyle(.secondary)
                    Text("That template couldn't be previewed.").foregroundStyle(.secondary)
                }
            } else {
                Text("Pick a template to see it.").foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private var guidePane: some View {
        ZStack {
            if let guide {
                StyleGuideView(guide: guide)
            } else {
                VStack(spacing: 6) {
                    Text("Style guide").font(.caption).foregroundStyle(.secondary)
                    Text(loadingPreview ? "Reading…" : "Nothing to show yet.")
                        .font(.caption2).foregroundStyle(.tertiary)
                }
            }
        }
        .frame(maxHeight: .infinity)
    }

    private var footer: some View {
        VStack(spacing: 8) {
            if renaming, let t = selectedUserTemplate {
                HStack {
                    TextField("New name", text: $renameText)
                        .textFieldStyle(.roundedBorder)
                        .onSubmit { commitRename(t) }
                    Button("Rename") { commitRename(t) }
                        .disabled(renameText.trimmingCharacters(in: .whitespaces).isEmpty)
                    Button("Cancel") { renaming = false }
                }
            }
            HStack {
                Button("Use This Template") { if let s = selected { use(s) } }
                    .buttonStyle(.borderedProminent)
                    .disabled(selected == nil)
                if let blurb = selected?.blurb, !blurb.isEmpty {
                    Text(blurb).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                }
                Spacer()
                if tab == .mine {
                    Button("Rename…") {
                        if let t = selectedUserTemplate { renameText = t.name; renaming = true }
                    }
                    .disabled(selectedUserTemplate == nil)
                    Button("Delete…", role: .destructive) { confirmDelete = true }
                        .disabled(selectedUserTemplate == nil)
                }
            }
            if tab == .mine {
                HStack(spacing: 6) {
                    Image(systemName: store.templatesAreShared ? "person.2" : "internaldrive")
                        .foregroundStyle(.secondary)
                    Text(store.templatesAreShared
                         ? "Shared with your team folder."
                         : "Kept on this Mac only.")
                        .font(.caption).foregroundStyle(.secondary)
                    Spacer()
                }
            }
        }
        .padding(12)
    }

    // ---- Doing things ----------------------------------------------------

    private func selectedUserTemplateFor(_ item: Item) -> UserTemplate? {
        guard let url = item.url else { return nil }
        return store.userTemplates.first { $0.url == url }
    }

    private func use(_ item: Item) {
        switch item.kind {
        case .builtIn:
            let id = String(item.id.dropFirst("builtin:".count))
            store.useBuiltInTemplate(id)
        case .user:
            if let t = selectedUserTemplateFor(item) { store.useTemplate(t) }
        }
        onClose()
    }

    private func commitRename(_ t: UserTemplate) {
        store.renameTemplate(t, to: renameText)
        renaming = false
    }

    /// Loads the preview and the style guide for whatever is selected. Both
    /// come from the same hidden copy of the editor, so this never disturbs
    /// the email being worked on.
    private func loadSelection() {
        guard let item = selected, let renderer else {
            previewHTML = nil; guide = nil; previewFailed = false
            return
        }
        loadingPreview = true
        previewFailed = false
        previewHTML = nil
        guide = nil

        func show(_ json: String?, cacheKey: String) {
            guard let json else {
                loadingPreview = false; previewFailed = true
                return
            }
            renderer.render(json: json, cacheKey: cacheKey) { html in
                DispatchQueue.main.async {
                    loadingPreview = false
                    previewHTML = html
                    previewFailed = (html == nil)
                }
            }
            renderer.styleGuide(json: json) { text in
                DispatchQueue.main.async { guide = StyleGuide.decode(text) }
            }
        }

        switch item.kind {
        case .builtIn:
            let id = String(item.id.dropFirst("builtin:".count))
            renderer.builtInJSON(id: id) { json in
                DispatchQueue.main.async { show(json, cacheKey: item.id) }
            }
        case .user:
            guard let url = item.url, let json = try? String(contentsOf: url, encoding: .utf8) else {
                loadingPreview = false; previewFailed = true
                return
            }
            let stamp = (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate)?
                .timeIntervalSince1970 ?? 0
            show(json, cacheKey: "\(url.path)|\(stamp)")
        }
    }
}
