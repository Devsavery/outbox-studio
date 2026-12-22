import SwiftUI

/// A reusable starting point saved by the user. Lives as a small JSON file in
/// a `Templates` folder — inside the shared team folder when there is one (so
/// coworkers get it too), otherwise in this Mac's Application Support.
struct UserTemplate: Identifiable, Equatable {
    var url: URL
    var name: String
    var createdBy: String
    var created: Date
    var id: String { url.path }
}

extension WebViewStore {
    /// Where templates are kept right now.
    var templatesFolder: URL {
        if let team = teamFolder {
            return team.appendingPathComponent("Templates", isDirectory: true)
        }
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("OutboxStudio/Templates", isDirectory: true)
    }

    var templatesAreShared: Bool { teamFolder != nil }

    func refreshUserTemplates() {
        let fm = FileManager.default
        guard let files = try? fm.contentsOfDirectory(at: templatesFolder, includingPropertiesForKeys: [.contentModificationDateKey], options: [.skipsHiddenFiles]) else {
            userTemplates = []
            return
        }
        userTemplates = files
            .filter { $0.pathExtension.lowercased() == "json" }
            .map { url in
                let info = Self.readTemplateInfo(url)
                let modified = (try? url.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate) ?? Date()
                return UserTemplate(
                    url: url,
                    name: info.name ?? url.deletingPathExtension().lastPathComponent,
                    createdBy: info.by ?? "",
                    created: info.at ?? modified
                )
            }
            .sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
    }

    private static func readTemplateInfo(_ url: URL) -> (name: String?, by: String?, at: Date?) {
        guard let data = try? Data(contentsOf: url),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let t = obj["template"] as? [String: Any] else { return (nil, nil, nil) }
        let at = (t["createdAt"] as? String).flatMap { ISO8601DateFormatter().date(from: $0) }
        return (t["name"] as? String, t["createdBy"] as? String, at)
    }

    /// Saves what's on the canvas right now as a template.
    func saveCurrentAsTemplate(named rawName: String, completion: ((Bool) -> Void)? = nil) {
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { completion?(false); return }
        exportTemplateJSON { [weak self] result in
            DispatchQueue.main.async {
                guard let self else { return }
                switch result {
                case .failure(let error):
                    self.lastError = error.localizedDescription
                    completion?(false)
                case .success(let json):
                    do {
                        let folder = self.templatesFolder
                        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
                        let safe = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
                        var url = folder.appendingPathComponent(safe).appendingPathExtension("json")
                        var n = 2
                        while FileManager.default.fileExists(atPath: url.path) {
                            url = folder.appendingPathComponent("\(safe) \(n)").appendingPathExtension("json")
                            n += 1
                        }
                        guard let data = json.data(using: .utf8),
                              var obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                            throw NSError(domain: "OutboxStudio", code: 30, userInfo: [NSLocalizedDescriptionKey: "The editor returned something that isn't a template."])
                        }
                        obj.removeValue(forKey: "meta")
                        obj["template"] = [
                            "name": name,
                            "createdBy": self.editorName,
                            "createdAt": ISO8601DateFormatter().string(from: Date())
                        ]
                        let out = try JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
                        try out.write(to: url, options: .atomic)
                        self.refreshUserTemplates()
                        completion?(true)
                    } catch {
                        self.lastError = "Couldn't save the template: \(error.localizedDescription)"
                        completion?(false)
                    }
                }
            }
        }
    }

    /// Starts a fresh, unsaved email from a template (never overwrites the
    /// project that's currently open).
    func useTemplate(_ template: UserTemplate) {
        guard let json = try? String(contentsOf: template.url, encoding: .utf8) else {
            lastError = "Couldn't read that template."
            return
        }
        newProject()
        loadTemplate(json: json) { [weak self] result in
            DispatchQueue.main.async {
                if case .success(false) = result { self?.lastError = "That template file looks damaged." }
                if case .failure(let e) = result { self?.lastError = e.localizedDescription }
            }
        }
    }

    func renameTemplate(_ template: UserTemplate, to rawName: String) {
        let name = rawName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        do {
            let data = try Data(contentsOf: template.url)
            guard var obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }
            var t = (obj["template"] as? [String: Any]) ?? [:]
            t["name"] = name
            obj["template"] = t
            let out = try JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
            try out.write(to: template.url, options: .atomic)
            refreshUserTemplates()
        } catch {
            lastError = "Couldn't rename the template: \(error.localizedDescription)"
        }
    }

    /// Moves to the Trash so a mistaken delete can be undone from there.
    func deleteTemplate(_ template: UserTemplate) {
        do {
            do { try FileManager.default.trashItem(at: template.url, resultingItemURL: nil) }
            catch { try FileManager.default.removeItem(at: template.url) }
            refreshUserTemplates()
        } catch {
            lastError = "Couldn't delete the template: \(error.localizedDescription)"
        }
    }
}

// MARK: - Windows

struct SaveTemplateSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void
    @State private var name = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Save as Template").font(.headline)
            Text("Saves the email as it looks right now so you can start new ones from it. Placeholder text is fine — you'll edit it each time.")
                .font(.subheadline).foregroundStyle(.secondary)
            TextField("Template name (e.g. Monthly Newsletter)", text: $name)
                .textFieldStyle(.roundedBorder)
                .onSubmit(save)
            Label(store.templatesAreShared ? "Shared with your team in the team folder" : "Saved on this Mac only — set a team folder to share templates",
                  systemImage: store.templatesAreShared ? "person.2.fill" : "desktopcomputer")
                .font(.caption).foregroundStyle(.secondary)
            HStack {
                Spacer()
                Button("Cancel", role: .cancel, action: onClose)
                Button("Save Template", action: save)
                    .keyboardShortcut(.defaultAction)
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        .padding(20)
        .frame(width: 440)
    }

    private func save() {
        store.saveCurrentAsTemplate(named: name) { ok in
            if ok { onClose() }
        }
    }
}

struct TemplateLibrarySheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void

    @State private var selection: String?
    @State private var renaming = false
    @State private var renameText = ""
    @State private var confirmDelete = false

    private var selected: UserTemplate? {
        store.userTemplates.first { $0.id == selection }
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label("My Templates", systemImage: "doc.on.doc").font(.headline)
                Spacer()
                Button("Close", action: onClose).keyboardShortcut(.cancelAction)
            }
            .padding(12)
            Divider()

            if store.userTemplates.isEmpty {
                VStack(spacing: 8) {
                    Spacer()
                    Text("No saved templates yet.").foregroundStyle(.secondary)
                    Text("Build an email, then choose Templates → Save Current as Template…")
                        .font(.caption).foregroundStyle(.secondary)
                    Spacer()
                }
                .frame(maxWidth: .infinity)
            } else {
                List(store.userTemplates, selection: $selection) { t in
                    HStack(spacing: 10) {
                        Image(systemName: "doc.richtext").foregroundStyle(.secondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(t.name).fontWeight(.medium)
                            Text(subtitle(for: t)).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                    }
                    .padding(.vertical, 2)
                    .tag(t.id)
                    .contextMenu {
                        Button("Use Template") { use(t) }
                        Button("Rename…") { selection = t.id; startRename(t) }
                        Button("Reveal in Finder") { NSWorkspace.shared.activateFileViewerSelecting([t.url]) }
                        Divider()
                        Button("Delete…", role: .destructive) { selection = t.id; confirmDelete = true }
                    }
                }
                .listStyle(.inset)
            }

            Divider()
            VStack(spacing: 8) {
                if renaming, let t = selected {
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
                    Button("Use Template") { if let t = selected { use(t) } }
                        .buttonStyle(.borderedProminent)
                        .disabled(selected == nil)
                    Button("Rename…") { if let t = selected { startRename(t) } }
                        .disabled(selected == nil)
                    Button("Delete…", role: .destructive) { confirmDelete = true }
                        .disabled(selected == nil)
                    Button("Reveal in Finder") { if let t = selected { NSWorkspace.shared.activateFileViewerSelecting([t.url]) } }
                        .disabled(selected == nil)
                    Spacer()
                }
                HStack(spacing: 6) {
                    Image(systemName: store.templatesAreShared ? "person.2.fill" : "desktopcomputer")
                    Text(store.templatesFolder.path)
                        .lineLimit(1).truncationMode(.middle)
                    Spacer()
                }
                .font(.caption).foregroundStyle(.secondary)
            }
            .padding(12)
        }
        .frame(width: 560, height: 460)
        .onAppear { store.refreshUserTemplates() }
        .onChange(of: selection) { _ in renaming = false }
        .confirmationDialog("Delete this template?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Move to Trash", role: .destructive) {
                if let t = selected { store.deleteTemplate(t); selection = nil }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text(store.templatesAreShared
                 ? "\"\(selected?.name ?? "")\" will disappear for everyone using the team folder. You can restore it from the Trash."
                 : "\"\(selected?.name ?? "")\" will be moved to the Trash.")
        }
    }

    private func subtitle(for t: UserTemplate) -> String {
        let who = t.createdBy.isEmpty ? "Unknown" : t.createdBy
        return "Saved by \(who) · \(t.created.formatted(date: .abbreviated, time: .omitted))"
    }

    private func use(_ t: UserTemplate) {
        store.useTemplate(t)
        onClose()
    }

    private func startRename(_ t: UserTemplate) {
        renameText = t.name
        renaming = true
    }

    private func commitRename(_ t: UserTemplate) {
        store.renameTemplate(t, to: renameText)
        renaming = false
    }
}
