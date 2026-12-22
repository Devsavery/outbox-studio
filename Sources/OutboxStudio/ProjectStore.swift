import Foundation

// =========================================================================
// Where projects live, and who touched them.
//
// A project file is the editor's own JSON (`document` + `rows`) plus a
// `meta` block this app maintains: a stable id, the title, who saved it
// last and when, and a short history. The editor ignores `meta`, so the
// same file still opens as a plain template.
//
// Everything the app does with stored projects goes through ProjectStore.
// FolderProjectStore keeps them in a folder (shared via Google Drive,
// iCloud Drive, Dropbox…). A future backend — Supabase/Firebase, with real
// accounts and an activity feed — becomes another conformer to this
// protocol without the editor or the UI changing shape.
// =========================================================================

struct HistoryEntry: Codable, Equatable, Identifiable {
    var by: String
    var at: Date
    var note: String?
    /// File name of the saved copy of the email as of this entry (in the
    /// project's version-history folder); nil for entries from older builds.
    var snap: String?
    /// "auto" (autosave) or "manual" (the person chose Save); nil for older entries.
    var kind: String?
    /// A name given with Save Version… ("Sent to parents"). Named versions
    /// are never folded into later saves or removed after 30 days.
    var name: String?

    var id: String { "\(at.timeIntervalSince1970)-\(by)" }
}

struct ProjectMeta: Codable, Equatable {
    var id: String
    var title: String
    var lastEditedBy: String
    var lastEditedAt: Date
    var history: [HistoryEntry]

    static let historyLimit = 100
    /// Versions older than this are removed automatically.
    static let retention: TimeInterval = 30 * 24 * 3600

    init(id: String = UUID().uuidString,
         title: String = "",
         lastEditedBy: String = "",
         lastEditedAt: Date = Date(),
         history: [HistoryEntry] = []) {
        self.id = id
        self.title = title
        self.lastEditedBy = lastEditedBy
        self.lastEditedAt = lastEditedAt
        self.history = history
    }

    /// Records an edit. Consecutive saves by the same person inside
    /// `coalesce` collapse into one entry (and keep overwriting that entry's
    /// saved copy), so autosave doesn't bury the log. `forceNew` always starts
    /// a fresh entry — used when restoring, so the version being replaced stays.
    mutating func stamp(by editor: String, title: String, coalesce: TimeInterval = 600, forceNew: Bool = false, note: String? = nil, manual: Bool = false, name: String? = nil) {
        lastEditedBy = editor
        lastEditedAt = Date()
        if !title.isEmpty { self.title = title }
        let kind = manual ? "manual" : "auto"
        // Autosaves fold into the previous autosave; a deliberate Save is its own
        // version (repeat Saves within a minute fold together) and is never
        // overwritten by autosaves that follow it.
        let window = manual ? min(coalesce, 60) : coalesce
        if !forceNew, name == nil, let last = history.last, last.name == nil, last.by == editor, last.kind == kind || (last.kind == nil && !manual),
           Date().timeIntervalSince(last.at) < window {
            history[history.count - 1].at = lastEditedAt
            if history[history.count - 1].snap == nil { history[history.count - 1].snap = UUID().uuidString + ".json" }
            history[history.count - 1].kind = kind
        } else {
            history.append(HistoryEntry(by: editor, at: lastEditedAt, note: note, snap: UUID().uuidString + ".json", kind: kind, name: name))
        }
        // Past the limit, the oldest unnamed versions go first.
        while history.count > Self.historyLimit, let i = history.firstIndex(where: { $0.name == nil }), i < history.count - 1 {
            history.remove(at: i)
        }
        // Month-old versions drop off (the newest entry and named ones always stay).
        let cutoff = Date().addingTimeInterval(-Self.retention)
        if history.count > 1 {
            let last = history[history.count - 1]
            history.removeAll { $0.at < cutoff && $0.id != last.id && $0.name == nil }
        }
    }
}

/// Advisory "someone has this open" marker. Cloud folders sync with a lag,
/// so this is a courtesy warning, never a guarantee.
struct ProjectLock: Codable, Equatable {
    var owner: String
    var host: String
    var since: Date

    /// Open copies re-stamp this every 30 seconds, so a few minutes of silence means it was closed.
    var isStale: Bool { Date().timeIntervalSince(since) > 3 * 60 }
}

struct ProjectSummary: Identifiable, Equatable {
    var url: URL
    var meta: ProjectMeta?
    var modified: Date
    var locks: [ProjectLock] = []

    var id: String { url.path }
    var title: String {
        if let t = meta?.title, !t.isEmpty { return t }
        return url.deletingPathExtension().lastPathComponent
    }
    var lastEditedBy: String { meta?.lastEditedBy ?? "" }
    var lastEditedAt: Date { meta?.lastEditedAt ?? modified }
    /// A lock worth warning about: present, fresh, and not our own session.
    func activeLock(excluding owner: String) -> ProjectLock? {
        locks.first { !$0.isStale && $0.owner != owner }
    }
}

extension URL {
    /// Whether two URLs point at the same file. Paths for the same file can
    /// be spelled differently depending on where the URL came from — an open
    /// panel, a directory listing, a saved preference — so compare resolved
    /// paths rather than the URLs themselves.
    func isSameFile(as other: URL?) -> Bool {
        guard let other else { return false }
        return standardizedFileURL.resolvingSymlinksInPath().path
            == other.standardizedFileURL.resolvingSymlinksInPath().path
    }
}

struct LoadedProject {
    var json: String
    var meta: ProjectMeta?
    var modified: Date
}

protocol ProjectStore {
    /// Projects available to the team, newest first.
    func list() throws -> [ProjectSummary]
    func read(at url: URL) throws -> LoadedProject
    func write(json: String, meta: ProjectMeta, to url: URL) throws
    /// The editor JSON saved for a history entry, if it still exists.
    func snapshotJSON(for entry: HistoryEntry, meta: ProjectMeta, at url: URL) -> String?
    /// Modification date on disk, for spotting edits made elsewhere.
    func modificationDate(of url: URL) -> Date?
    /// Every person's marker saying they have the project open.
    func locks(for url: URL) -> [ProjectLock]
    func acquireLock(_ url: URL, owner: String)
    func releaseLock(_ url: URL, owner: String)
}

// -------------------------------------------------------------------------

final class FolderProjectStore: ProjectStore {
    /// The folder holding shared projects (nil until the user picks one).
    var folder: URL?

    init(folder: URL? = nil) {
        self.folder = folder
    }

    private static let lockSuffix = ".lock.json"
    /// Other files the app keeps in the team folder.
    private static let nonProjectFiles: Set<String> = ["Media Folders.json", "Brand Kit.json"]

    /// <team folder>/Version History/<project id>/
    private func versionsFolder(for meta: ProjectMeta, at url: URL) -> URL {
        url.deletingLastPathComponent()
            .appendingPathComponent("Version History", isDirectory: true)
            .appendingPathComponent(meta.id, isDirectory: true)
    }

    func snapshotJSON(for entry: HistoryEntry, meta: ProjectMeta, at url: URL) -> String? {
        guard let snap = entry.snap else { return nil }
        return try? String(contentsOf: versionsFolder(for: meta, at: url).appendingPathComponent(snap), encoding: .utf8)
    }

    /// Saves this version's copy and clears out copies older than the retention window.
    private func saveSnapshot(json: String, meta: ProjectMeta, at url: URL) {
        guard let snap = meta.history.last?.snap else { return }
        let folder = versionsFolder(for: meta, at: url)
        let fm = FileManager.default
        try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
        if let stripped = try? ProjectFile.removingMeta(from: json) {
            try? stripped.write(to: folder.appendingPathComponent(snap), atomically: true, encoding: .utf8)
        }
        let cutoff = Date().addingTimeInterval(-ProjectMeta.retention)
        let named = Set(meta.history.compactMap { $0.name != nil ? $0.snap : nil })
        for file in (try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] {
            if named.contains(file.lastPathComponent) { continue }
            if let modified = modificationDate(of: file), modified < cutoff { try? fm.removeItem(at: file) }
        }
    }

    private func lockURL(for url: URL) -> URL {
        url.deletingPathExtension().appendingPathExtension("lock.json")
    }

    func list() throws -> [ProjectSummary] {
        guard let folder else { return [] }
        let files = try FileManager.default.contentsOfDirectory(
            at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles]
        )
        return files
            .filter { $0.pathExtension.lowercased() == "json" && !$0.lastPathComponent.hasSuffix(Self.lockSuffix)
                      && !Self.nonProjectFiles.contains($0.lastPathComponent) }
            .map { url in
                let meta = (try? String(contentsOf: url, encoding: .utf8)).flatMap(ProjectFile.extractMeta)
                return ProjectSummary(url: url, meta: meta, modified: modificationDate(of: url) ?? .distantPast, locks: locks(for: url))
            }
            .sorted { $0.lastEditedAt > $1.lastEditedAt }
    }

    func read(at url: URL) throws -> LoadedProject {
        let json = try String(contentsOf: url, encoding: .utf8)
        return LoadedProject(json: json, meta: ProjectFile.extractMeta(from: json), modified: modificationDate(of: url) ?? Date())
    }

    func write(json: String, meta: ProjectMeta, to url: URL) throws {
        let merged = try ProjectFile.merge(meta: meta, into: json)
        try merged.write(to: url, atomically: true, encoding: .utf8)
        if let folder, url.deletingLastPathComponent().isSameFile(as: folder) { saveSnapshot(json: json, meta: meta, at: url) }
    }

    /// Asked via FileManager rather than URL resource values, which cache
    /// per URL — that cache would hide a teammate's save from us.
    func modificationDate(of url: URL) -> Date? {
        (try? FileManager.default.attributesOfItem(atPath: url.path))?[.modificationDate] as? Date
    }

    private func decodeLock(at url: URL) -> ProjectLock? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(ProjectLock.self, from: data)
    }

    /// One marker file per person ("<project>.<name>.lock.json"), so two people
    /// having the project open don't overwrite each other's marker. The old
    /// single "<project>.lock.json" is still written/read for older app versions.
    private func ownerLockURL(for url: URL, owner: String) -> URL {
        let safe = String(owner.map { $0.isLetter || $0.isNumber || $0 == " " || $0 == "-" ? $0 : "_" })
        return url.deletingLastPathComponent()
            .appendingPathComponent(url.deletingPathExtension().lastPathComponent + "." + safe + ".lock.json")
    }

    func locks(for url: URL) -> [ProjectLock] {
        var found: [String: ProjectLock] = [:]
        func keep(_ l: ProjectLock?) {
            guard let l else { return }
            if let existing = found[l.owner], existing.since >= l.since { return }
            found[l.owner] = l
        }
        keep(decodeLock(at: lockURL(for: url)))
        let prefix = url.deletingPathExtension().lastPathComponent + "."
        let dir = url.deletingLastPathComponent()
        for file in (try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)) ?? [] {
            let name = file.lastPathComponent
            if name.hasPrefix(prefix), name.hasSuffix(Self.lockSuffix), name != lockURL(for: url).lastPathComponent {
                keep(decodeLock(at: file))
            }
        }
        return Array(found.values)
    }

    func acquireLock(_ url: URL, owner: String) {
        let lock = ProjectLock(owner: owner, host: Host.current().localizedName ?? "a Mac", since: Date())
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted]
        if let data = try? encoder.encode(lock) {
            try? data.write(to: ownerLockURL(for: url, owner: owner), options: .atomic)
            try? data.write(to: lockURL(for: url), options: .atomic)   // for older app versions
        }
    }

    func releaseLock(_ url: URL, owner: String) {
        // Only ever clear our own markers, so we never stomp someone else's.
        try? FileManager.default.removeItem(at: ownerLockURL(for: url, owner: owner))
        if let legacy = decodeLock(at: lockURL(for: url)), legacy.owner == owner {
            try? FileManager.default.removeItem(at: lockURL(for: url))
        }
    }
}

// -------------------------------------------------------------------------

/// Reading and writing the `meta` block without disturbing the editor's
/// own JSON (which the app never needs to model in Swift).
enum ProjectFile {
    static func extractMeta(from json: String) -> ProjectMeta? {
        guard let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let metaObj = obj["meta"],
              let metaData = try? JSONSerialization.data(withJSONObject: metaObj) else { return nil }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return try? decoder.decode(ProjectMeta.self, from: metaData)
    }

    static func removingMeta(from json: String) throws -> String {
        guard let data = json.data(using: .utf8),
              var obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw NSError(domain: "OutboxStudio", code: 22, userInfo: [NSLocalizedDescriptionKey: "Not a project."])
        }
        obj.removeValue(forKey: "meta")
        let out = try JSONSerialization.data(withJSONObject: obj, options: [.sortedKeys, .withoutEscapingSlashes])
        return String(data: out, encoding: .utf8) ?? json
    }

    static func merge(meta: ProjectMeta, into json: String) throws -> String {
        guard let data = json.data(using: .utf8),
              var obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw NSError(domain: "OutboxStudio", code: 20,
                          userInfo: [NSLocalizedDescriptionKey: "The editor returned something that isn't a project."])
        }
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        let metaData = try encoder.encode(meta)
        obj["meta"] = try JSONSerialization.jsonObject(with: metaData)
        let out = try JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        guard let string = String(data: out, encoding: .utf8) else {
            throw NSError(domain: "OutboxStudio", code: 21,
                          userInfo: [NSLocalizedDescriptionKey: "Couldn't encode the project file."])
        }
        return string
    }
}
