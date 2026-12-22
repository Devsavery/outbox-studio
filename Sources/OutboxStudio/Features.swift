import SwiftUI
import AppKit

// =========================================================================
// Pre-send checker, browser preview, version comparison and the
// "what's new" notes shown after an update.
// =========================================================================

// MARK: - Pre-send checker

struct EmailIssue: Identifiable, Decodable, Equatable {
    var index: Int
    var level: String          // "error" | "warning" | "spelling" | "grammar"
    var message: String
    /// For spelling: the word, so it can be added to the dictionary.
    var word: String?
    /// The words to highlight when jumping to the issue.
    var phrase: String?
    /// "print" for problems that only matter to the Print PDF (boxes off the page).
    var scope: String?
    var id: String { "\(index)|\(level)|\(message)" }
    var isError: Bool { level == "error" }
    var isWriting: Bool { level == "spelling" || level == "grammar" }
}

/// Spelling and grammar, using the same checker as the rest of macOS (so
/// words added to the dictionary anywhere on the Mac are respected).
enum WritingCheck {
    struct Block: Decodable { let index: Int; let text: String; let `where`: String }

    static func issues(for blocks: [Block]) -> [EmailIssue] {
        let checker = NSSpellChecker.shared
        let tag = NSSpellChecker.uniqueSpellDocumentTag()
        defer { checker.closeSpellDocument(withTag: tag) }
        let types = NSTextCheckingResult.CheckingType.spelling.rawValue | NSTextCheckingResult.CheckingType.grammar.rawValue
        var found: [EmailIssue] = []
        for block in blocks {
            let ns = block.text as NSString
            let results = checker.check(block.text, range: NSRange(location: 0, length: ns.length), types: types,
                                        options: nil, inSpellDocumentWithTag: tag, orthography: nil, wordCount: nil)
            for r in results {
                if r.resultType == .spelling {
                    let word = ns.substring(with: r.range)
                    let guess = checker.guesses(forWordRange: r.range, in: block.text, language: nil, inSpellDocumentWithTag: tag)?.first
                    found.append(EmailIssue(index: block.index, level: "spelling",
                                            message: block.where + "Spelling: “\(word)”" + (guess.map { " — did you mean “\($0)”?" } ?? ""),
                                            word: word, phrase: word))
                } else if r.resultType == .grammar {
                    for detail in r.grammarDetails ?? [] {
                        var phrase = ns.substring(with: r.range)
                        if let sub = (detail[NSGrammarRange] as? NSValue)?.rangeValue,
                           sub.location + sub.length <= r.range.length {
                            phrase = ns.substring(with: NSRange(location: r.range.location + sub.location, length: sub.length))
                        }
                        var msg = block.where + "Grammar: “\(phrase)”"
                        if let desc = detail[NSGrammarUserDescription] as? String, !desc.isEmpty { msg += " — " + desc }
                        if let fix = (detail[NSGrammarCorrections] as? [String])?.first { msg += " Try “\(fix)”." }
                        found.append(EmailIssue(index: block.index, level: "grammar", message: msg, word: nil, phrase: phrase))
                    }
                }
            }
        }
        return found
    }
}

extension WebViewStore {
    func runChecklist(completion: @escaping ([EmailIssue]) -> Void) {
        webView.evaluateJavaScript("window.ebCheckEmail();") { [weak self] result, _ in
            let issues = (result as? String)
                .flatMap { $0.data(using: .utf8) }
                .flatMap { try? JSONDecoder().decode([EmailIssue].self, from: $0) } ?? []
            guard let self else { DispatchQueue.main.async { completion(issues) }; return }
            self.webView.evaluateJavaScript("window.ebSpellTargets ? window.ebSpellTargets() : '[]';") { blocksJSON, _ in
                let blocks = (blocksJSON as? String)
                    .flatMap { $0.data(using: .utf8) }
                    .flatMap { try? JSONDecoder().decode([WritingCheck.Block].self, from: $0) } ?? []
                let writing = WritingCheck.issues(for: blocks)
                DispatchQueue.main.async { completion(issues + writing) }
            }
        }
    }

    func focusIssue(_ index: Int, phrase: String? = nil) {
        let arg = phrase.flatMap { try? jsStringLiteral(for: $0) } ?? "null"
        webView.evaluateJavaScript("window.ebFocusIssue(\(index), \(arg));", completionHandler: nil)
    }

    /// Opens the compiled email in the default browser (closest to how it renders in a mail app).
    func previewInBrowser(completion: @escaping (String?) -> Void) {
        exportCompiledHTML { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let html):
                    let name = self.currentProjectURL?.deletingPathExtension().lastPathComponent ?? "Email"
                    let dir = FileManager.default.temporaryDirectory.appendingPathComponent("OutboxStudioPreview", isDirectory: true)
                    try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
                    let url = dir.appendingPathComponent("\(name) preview.html")
                    do {
                        try html.write(to: url, atomically: true, encoding: .utf8)
                        NSWorkspace.shared.open(url)
                        completion(nil)
                    } catch {
                        completion("Couldn't write the preview file: \(error.localizedDescription)")
                    }
                case .failure(let error):
                    completion(error.localizedDescription)
                }
            }
        }
    }
}

struct ChecklistSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void
    @State private var issues: [EmailIssue] = []
    @State private var checked = false

    private var errors: Int { issues.filter { $0.isError }.count }
    private var warnings: Int { issues.count - errors }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Image(systemName: "checkmark.shield")
                Text("Pre-send check").font(.headline)
                Spacer()
                Button("Re-check") { run() }
                Button("Done") { onClose() }.keyboardShortcut(.defaultAction)
            }
            .padding(14)
            Divider()
            if !checked {
                ProgressView().padding(40).frame(maxWidth: .infinity)
            } else if issues.isEmpty {
                VStack(spacing: 8) {
                    Image(systemName: "checkmark.circle.fill").font(.system(size: 36)).foregroundStyle(.green)
                    Text("No problems found").font(.title3.weight(.semibold))
                    Text("Images, alt text, links, spelling and grammar all look fine.").foregroundStyle(.secondary)
                }
                .padding(40).frame(maxWidth: .infinity)
            } else {
                Text("\(errors) to fix, \(warnings) suggestion\(warnings == 1 ? "" : "s") — spelling and grammar are only suggestions")
                    .font(.caption).foregroundStyle(.secondary)
                    .padding(.horizontal, 14).padding(.top, 10)
                List(issues) { issue in
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: issue.isError ? "exclamationmark.octagon.fill" : issue.isWriting ? "textformat.abc" : "exclamationmark.triangle.fill")
                            .foregroundStyle(issue.isError ? Color.red : issue.isWriting ? Color.blue : Color.orange)
                        Text(issue.message).fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        if let word = issue.word {
                            Button("Add to Dictionary") {
                                NSSpellChecker.shared.learnWord(word)
                                issues.removeAll { $0.word == word }
                            }
                            .controlSize(.small)
                            .help("It's spelled right (a name, for example) — stop flagging it here and everywhere on this Mac")
                        }
                        Button("Show") {
                            onClose()
                            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { store.focusIssue(issue.index, phrase: issue.phrase) }
                        }
                        .controlSize(.small)
                    }
                    .padding(.vertical, 2)
                }
                .listStyle(.inset)
            }
        }
        .frame(width: 620, height: 460)
        .onAppear { run() }
    }

    private func run() {
        checked = false
        store.runChecklist { result in
            issues = result.sorted { ($0.isError ? 0 : 1, $0.index) < ($1.isError ? 0 : 1, $1.index) }
            checked = true
        }
    }
}

// MARK: - Comparing versions

/// What's in an email, one line per piece, so two versions can be compared.
enum ProjectDiff {
    struct Result {
        var added: [String] = []
        var removed: [String] = []
        var rowsBefore = 0
        var rowsAfter = 0
        var otherChanges = false
        var isEmpty: Bool { added.isEmpty && removed.isEmpty && rowsBefore == rowsAfter && !otherChanges }
    }

    private static func plain(_ html: String) -> String {
        var s = html.replacingOccurrences(of: "<br\\s*/?>", with: " ", options: [.regularExpression, .caseInsensitive])
        s = s.replacingOccurrences(of: "<[^>]+>", with: " ", options: .regularExpression)
        for (k, v) in ["&nbsp;": " ", "&amp;": "&", "&quot;": "\"", "&#39;": "'", "&lt;": "<", "&gt;": ">"] {
            s = s.replacingOccurrences(of: k, with: v)
        }
        return s.replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
    }

    private static func trunc(_ s: String, _ n: Int = 90) -> String { s.count > n ? String(s.prefix(n)) + "…" : s }

    /// ("Row 3", "Text: …") for every element.
    private static func lines(_ json: String) -> (rows: Int, items: [(String, String)], raw: Any?) {
        guard let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let rows = obj["rows"] as? [[String: Any]] else { return (0, [], nil) }
        var items: [(String, String)] = []
        for (ri, row) in rows.enumerated() {
            for col in (row["columns"] as? [[String: Any]]) ?? [] {
                for el in (col["elements"] as? [[String: Any]]) ?? [] {
                    let type = el["type"] as? String ?? ""
                    var d = ""
                    switch type {
                    case "header", "text":
                        let t = plain(el["text"] as? String ?? "")
                        if t.isEmpty { continue }
                        d = "\(type == "header" ? "Heading" : "Text"): “\(trunc(t))”"
                    case "image":
                        let src = (el["src"] as? String ?? "").split(separator: "/").last.map(String.init) ?? ""
                        d = "Image: \(src.isEmpty ? "(none)" : src)" + ((el["href"] as? String ?? "").isEmpty ? "" : " → \(trunc(el["href"] as? String ?? ""))")
                    case "cta":
                        d = "Button: “\(plain(el["text"] as? String ?? ""))” → \(trunc(el["href"] as? String ?? ""))"
                    case "social":
                        d = "Social icons: \(((el["icons"] as? [[String: Any]]) ?? []).count)"
                    default:
                        continue
                    }
                    items.append(("Row \(ri + 1)", d))
                }
            }
        }
        return (rows.count, items, obj["rows"])
    }

    static func compare(old: String, new: String) -> Result {
        let a = lines(old), b = lines(new)
        var r = Result(rowsBefore: a.rows, rowsAfter: b.rows)
        var remaining = b.items.map { $0.1 }
        for item in a.items {
            if let i = remaining.firstIndex(of: item.1) { remaining.remove(at: i) }
            else { r.removed.append("\(item.0) · \(item.1)") }
        }
        var left = a.items.map { $0.1 }
        for item in b.items {
            if let i = left.firstIndex(of: item.1) { left.remove(at: i) }
            else { r.added.append("\(item.0) · \(item.1)") }
        }
        if r.added.isEmpty && r.removed.isEmpty && a.rows == b.rows {
            let sa = (try? ProjectFile.removingMeta(from: old)) ?? old
            let sb = (try? ProjectFile.removingMeta(from: new)) ?? new
            r.otherChanges = (sa != sb)
        }
        return r
    }
}

struct DiffSheet: View {
    let title: String
    let result: ProjectDiff.Result
    let onClose: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Image(systemName: "arrow.left.arrow.right")
                Text(title).font(.headline)
                Spacer()
                Button("Done") { onClose() }.keyboardShortcut(.defaultAction)
            }
            .padding(14)
            Divider()
            if result.isEmpty {
                Text("No differences found.").foregroundStyle(.secondary).padding(30).frame(maxWidth: .infinity)
            } else {
                List {
                    if result.rowsBefore != result.rowsAfter {
                        Section("Layout") {
                            Text("Rows: \(result.rowsBefore) → \(result.rowsAfter)")
                        }
                    }
                    if !result.removed.isEmpty {
                        Section("Removed or changed (before)") {
                            ForEach(result.removed, id: \.self) { line in
                                Label(line, systemImage: "minus.circle.fill").foregroundStyle(.red)
                            }
                        }
                    }
                    if !result.added.isEmpty {
                        Section("Added or changed (after)") {
                            ForEach(result.added, id: \.self) { line in
                                Label(line, systemImage: "plus.circle.fill").foregroundStyle(.green)
                            }
                        }
                    }
                    if result.otherChanges {
                        Section("Other") { Text("Colors, spacing or other styling settings changed.") }
                    }
                }
                .listStyle(.inset)
            }
        }
        .frame(width: 680, height: 480)
    }
}

// MARK: - What's new

enum WhatsNew {
    /// The list people see. Our own copy gets the full running log below;
    /// a fresh install of the shareable build has no history to catch up
    /// on, so it gets a short tour of what the app does instead.
    static var items: [(icon: String, title: String, detail: String)] { genericItems }

    /// Shown once after each update of the shareable build.
    static let genericItems: [(icon: String, title: String, detail: String)] = [
        ("arrow.left.arrow.right", "Swap the sides of a row",
         "A row split into columns now has a swap button in Columns Structure, under the width strip. It mirrors the row — picture-left / words-right becomes words-left / picture-right — without rebuilding it. Each column's width travels with what is inside it, so a 70/30 row flips to 30/70 and the picture keeps the space it had."),
        ("square.on.square.dashed", "Several blocks at once",
         "⌘-click adds a block to the selection or takes it out again, ⇧-click takes the whole run in between, and ⌥⌘A takes every block in that column. With more than one picked, the Content tab swaps to controls that apply to all of them — font, size, colour, alignment, line spacing — and dragging any one of them by its grip carries the whole set. The buttons at the top of the panel move, copy and delete them together."),
        ("arrow.uturn.backward", "Undo keeps your place",
         "Undo used to scroll you back to the top of the email, because it rebuilds the page and the scroll position collapsed while it was empty. It now stays where you were and keeps the block you were working on selected."),
        ("hand.point.up.left", "A practice run, and click-to-add",
         "Help → Practice Run walks you through the three things the app is built on — add a row, put a text block in it, type in it — pointing at the real controls while you do them for yourself. The first-run guide offers it too. And the blocks on the left can now just be clicked as well as dragged; a click adds the block at the end."),
        ("gearshape", "A Settings window",
         "⌘, opens Settings: your name, your Cloudinary account for pictures (with a Test Upload button that proves the preset really is unsigned), your team folder, and whether exports are squeezed. All of it used to live only in the first-run guide, so skipping that guide left no way back to any of it."),
        ("rectangle.grid.2x2", "A Templates window, with style guides",
         "File → Browse Templates… (⇧⌘T) opens a window with the ready-made designs on one tab and your own saved ones on the other, each with a preview you can read before you commit to it. Beside the preview is a style guide — the colours, the type sizes and the width that template actually uses, read from the template itself. Your own templates get one too, worked out when you save them."),
        ("gauge.with.needle", "Size bar, and where you send from",
         "A bar by the zoom buttons shows how big the email's code is, filling up against the point where Gmail starts cutting emails off (about 102KB) and hiding the rest. Settings now also asks which platform you send through — Mailchimp, Constant Contact, Klaviyo, HubSpot and others — and sets the width that platform gives you, then holds Check to its limits. “Squeeze the code” makes the file smaller without changing how it looks."),
        ("rectangle.grid.2x2", "Four starter designs",
         "Templates now opens with Corporate Bold, Charity Press, Modern Agency and Editorial Soft — four finished layouts rebuilt from print newsletters. Every picture in them is a placeholder, so Check before sending lists each one you still have to swap for your own."),
        ("arrow.up.and.down.text.horizontal", "Text spacing",
         "Highlight any words and the Selected text panel has Line spacing and Space below — they change the whole paragraph your highlight is in. Line spacing opens up the lines inside a paragraph; Space below moves that paragraph away from the next one. The same two settings are in the Content tab for a whole block, as Line spacing and Paragraph gap."),
        ("questionmark.circle", "Setup Guide",
         "Help ▸ Setup Guide… walks through your name, where your emails are kept, and connecting your own Cloudinary account for pictures — and ends with a tour of the editor. Come back to it any time."),
        ("photo.on.rectangle", "Your own image hosting",
         "Pictures in an email have to live on the web. Connect a free Cloudinary account in the setup guide and Upload image, the Media Library and folders all work against your own account. Nothing is uploaded anywhere until you set that up."),
        ("person.2", "Share a folder with your team",
         "Point the app at a folder that syncs — Google Drive, iCloud Drive, Dropbox — and everyone who points at the same folder sees the same emails, with each person's name and time on every save, plus a warning when someone else has one open."),
        ("printer.filled.and.paper", "Print view and Print PDF",
         "A third view next to Desktop and Mobile lays the email out on US Letter paper, front and back, so the same content can be handed out on paper. Export ▸ Print PDF, or File ▸ Print…"),
        ("checkmark.shield", "Pre-send check",
         "The Check button looks for placeholder images, missing alt text, empty or broken links, leftover starter text and dates that have already passed. Export runs it too and asks before copying a problem email."),
    ]


    static var build: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "dev" }
    private static let key = "whatsNewDismissedBuild"

    /// Shown for each new build until the person ticks "don't show again".
    static var shouldShow: Bool {
        !items.isEmpty && UserDefaults.standard.string(forKey: key) != build
    }
    static func dismiss(forever: Bool) {
        if forever { UserDefaults.standard.set(build, forKey: key) }
    }
}

struct WhatsNewSheet: View {
    let onClose: () -> Void
    @State private var hideUntilNext = false

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 4) {
                Text("What's new in \(Branding.appName)").font(.title2.weight(.semibold))
                Text("You're on the latest update. Here's what's been added.").foregroundStyle(.secondary)
            }
            .padding(20)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    ForEach(Array(WhatsNew.items.enumerated()), id: \.offset) { _, item in
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: item.icon).font(.title3).foregroundStyle(Color.accentColor).frame(width: 28)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.title).fontWeight(.semibold)
                                Text(item.detail).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                            }
                        }
                    }
                }
                .padding(20)
            }
            Divider()
            HStack {
                Toggle("Don't show this again until the next update", isOn: $hideUntilNext).toggleStyle(.checkbox)
                Spacer()
                Button("Got it") { WhatsNew.dismiss(forever: hideUntilNext); onClose() }
                    .keyboardShortcut(.defaultAction)
                    .buttonStyle(.borderedProminent)
            }
            .padding(14)
        }
        .frame(width: 520, height: 470)
    }
}
