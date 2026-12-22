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
        // The style guide is read off the canvas at the same moment as the
        // template itself, so the two can't disagree. If it can't be worked
        // out, the template still saves — a guide is a nicety, not the point.
        currentStyleGuideJSON { [weak self] guideJSON in
        self?.exportTemplateJSON { [weak self] result in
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
                        if let guideJSON,
                           let gData = guideJSON.data(using: .utf8),
                           let guide = try? JSONSerialization.jsonObject(with: gData) as? [String: Any] {
                            obj["styleGuide"] = guide
                        }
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
    }

    /// Asks the editor for a style guide of whatever is on the canvas.
    private func currentStyleGuideJSON(_ done: @escaping (String?) -> Void) {
        webView.evaluateJavaScript("window.ebCurrentStyleGuide();") { result, _ in
            done(result as? String)
        }
    }

    /// Starts a fresh, unsaved email from a template (never overwrites the
    /// project that's currently open).
    func useTemplate(_ template: UserTemplate) {
        guard let json = try? String(contentsOf: template.url, encoding: .utf8) else {
            lastError = "Couldn't read that template."
            return
        }
        // Loading a template wipes the canvas. It used to do that without a
        // word, so picking one threw away an unsaved email in silence.
        confirmClose(verb: "replacing it", discardTitle: "Replace Without Saving") { [weak self] go in
            guard go, let self else { return }
            self.applyTemplate(json: json)
        }
    }

    /// Loads one of the ready-made designs, asking first if that would throw
    /// away unsaved work.
    func useBuiltInTemplate(_ id: String) {
        confirmClose(verb: "replacing it", discardTitle: "Replace Without Saving") { [weak self] go in
            guard go, let self else { return }
            self.newProject()
            self.loadBuiltInTemplate(id) { result in
                DispatchQueue.main.async {
                    if case .failure(let e) = result { self.lastError = e.localizedDescription }
                }
            }
        }
    }

    private func applyTemplate(json: String) {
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
