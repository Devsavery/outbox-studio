import SwiftUI
import AppKit
import UniformTypeIdentifiers

struct ContentView: View {
    @ObservedObject var webViewStore: WebViewStore
    @State private var isExporting = false
    @State private var justCopied = false
    @AppStorage("eb.export.minify") private var minifyHTML = false
    @State private var lastExportSize: Int?
    @State private var errorMessage: String?
    @State private var infoMessage: String?
    @State private var isShowingHTMLPasteSheet = false
    @State private var pastedHTML = ""
    @State private var previewMode = "desktop"
    @AppStorage("previewDevice") private var previewDeviceID = PreviewDevice.default.id
    @State private var isShowingTeamSheet = false
    @State private var isShowingChecklist = false

    private var projectTitle: String {
        webViewStore.currentProjectURL?.deletingPathExtension().lastPathComponent ?? "Untitled Email"
    }

    var body: some View {
        Group {
            VStack(spacing: 0) {
                if let notice = webViewStore.lockNotice {
                    NoticeBar(text: notice, systemImage: "person.2.fill", tint: .orange)
                }
                if let notice = webViewStore.conflictNotice {
                    NoticeBar(text: notice, systemImage: "exclamationmark.triangle.fill", tint: .red,
                              actionTitle: "Load their version", action: { webViewStore.reloadCurrentProject(confirmDiscard: true) })
                }
                WebViewContainer(store: webViewStore)
            }
            .navigationTitle(projectTitle)
            .navigationSubtitle(webViewStore.saveStatusText)
        }
        .toolbar {
            ToolbarItem(placement: .navigation) {
                Menu {
                    Button("New Blank Email") { webViewStore.newProject() }
                    Button("Start Next Month from This Email…") { webViewStore.showNextMonth = true }
                    if !Branding.builtInTemplates.isEmpty {
                        Divider()
                        ForEach(Branding.builtInTemplates) { t in
                            Button(t.title) { webViewStore.useBuiltInTemplate(t.id) }
                        }
                    }
                    Divider()
                    Section("My templates") {
                        ForEach(Array(webViewStore.userTemplates.prefix(8))) { t in
                            Button(t.name) { webViewStore.useTemplate(t) }
                        }
                        Button("Save Current as Template…") { webViewStore.showSaveTemplate = true }
                    }
                    Divider()
                    Button("Browse All Templates…") { webViewStore.showTemplateBrowser = true }
                        .keyboardShortcut("t", modifiers: [.command, .shift])
                    Divider()
                    Button("Import HTML File…") { importHTMLFile() }
                    Button("Paste HTML Code…") { pastedHTML = ""; isShowingHTMLPasteSheet = true }
                } label: {
                    Label("Templates", systemImage: "doc.on.doc")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Start from a template, or bring in an existing HTML email")
            }

            ToolbarItemGroup(placement: .navigation) {
                Button {
                    webViewStore.undo()
                } label: {
                    Label("Undo", systemImage: "arrow.uturn.backward")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Undo (⌘Z)")

                Button {
                    webViewStore.redo()
                } label: {
                    Label("Redo", systemImage: "arrow.uturn.forward")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Redo (⇧⌘Z)")
            }

            ToolbarItemGroup(placement: .navigation) {
                // Split button: click opens a file; the dropdown lists recents.
                Menu {
                    Button("Browse Projects…") { webViewStore.showProjectPicker = true }
                    Divider()
                    if webViewStore.recentProjects.isEmpty {
                        Text("No recent projects")
                    } else {
                        Section("Recent") {
                            ForEach(webViewStore.recentProjects, id: \.path) { url in
                                Button(url.deletingPathExtension().lastPathComponent) {
                                    webViewStore.openProject(at: url)
                                }
                            }
                        }
                        Divider()
                        Button("Clear Recent") { webViewStore.clearRecents() }
                    }
                } label: {
                    Label("Open", systemImage: "folder")
                } primaryAction: {
                    webViewStore.showProjectPicker = true
                }
                .disabled(!webViewStore.isLoaded)
                .help("Choose a project to open (⌘O); use the arrow for recent projects")

                Button {
                    webViewStore.saveProject()
                } label: {
                    Label("Save", systemImage: "square.and.arrow.down")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Save the project (⌘S). Changes also autosave once a project has been saved.")
            }

            ToolbarItem(placement: .navigation) {
                Button {
                    webViewStore.refreshTeamProjects()
                    isShowingTeamSheet = true
                } label: {
                    Label("Team", systemImage: "person.2")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Shared projects: see what everyone is working on and who changed what")
            }

            ToolbarItem(placement: .navigation) {
                Button {
                    webViewStore.openMediaLibrary()
                } label: {
                    Label("Media", systemImage: "photo.on.rectangle.angled")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Open your image library: upload, browse, and insert images")
            }

            ToolbarItem(placement: .navigation) {
                ProjectNameField(store: webViewStore)
            }

            ToolbarItem(placement: .principal) {
                HStack(spacing: 8) {
                    Picker("Preview", selection: $previewMode) {
                        Label("Desktop", systemImage: "desktopcomputer").tag("desktop")
                        Label("Mobile", systemImage: "iphone").tag("mobile")
                        Label("Print", systemImage: "printer").tag("print")
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                    .disabled(!webViewStore.isLoaded)
                    .help("Desktop, phone, or the printed (8.5 × 11) version — changes made in Mobile or Print apply only there")

                    if previewMode == "mobile" {
                        Menu {
                            ForEach(PreviewDevice.groups, id: \.title) { group in
                                Section(group.title) {
                                    ForEach(group.devices) { device in
                                        Button {
                                            previewDeviceID = device.id
                                        } label: {
                                            if device.id == previewDeviceID {
                                                Label("\(device.name) — \(device.width)", systemImage: "checkmark")
                                            } else {
                                                Text("\(device.name) — \(device.width)")
                                            }
                                        }
                                    }
                                }
                            }
                        } label: {
                            Text("\(PreviewDevice.find(previewDeviceID).name) · \(PreviewDevice.find(previewDeviceID).width)")
                        }
                        .menuStyle(.borderlessButton)
                        .fixedSize()
                        .help("Choose a phone or tablet screen size to preview")
                    }
                }
                .onChange(of: previewMode) { _ in webViewStore.setPreviewMode(previewMode, device: PreviewDevice.find(previewDeviceID)) }
                .onChange(of: previewDeviceID) { _ in webViewStore.setPreviewMode(previewMode, device: PreviewDevice.find(previewDeviceID)) }
            }

            ToolbarItem(placement: .primaryAction) {
                Button {
                    isShowingChecklist = true
                } label: {
                    Label("Check", systemImage: "checkmark.shield")
                }
                .disabled(!webViewStore.isLoaded)
                .help("Look for placeholder images, missing alt text and empty links before you send")
            }

            ToolbarItem(placement: .primaryAction) {
                // Split button: the main click copies the HTML to the
                // clipboard; the dropdown offers copy or download as a file.
                Menu {
                    Button {
                        copyHTML()
                    } label: {
                        Label("Copy HTML to Clipboard", systemImage: "doc.on.clipboard")
                    }
                    Button {
                        downloadHTML()
                    } label: {
                        Label("Download HTML File…", systemImage: "arrow.down.doc")
                    }
                    Button {
                        previewInBrowser()
                    } label: {
                        Label("Preview in Browser", systemImage: "safari")
                    }
                    Divider()
                    Toggle(isOn: $minifyHTML) {
                        Label("Minify HTML", systemImage: "arrow.down.right.and.arrow.up.left")
                    }
                    .help("Strips extra code from the copied and downloaded HTML. The email looks the same but is much shorter, for mail tools with a size limit.")
                    if let lastExportSize {
                        Text("Last export: \(lastExportSize.formatted()) characters")
                    }
                    Divider()
                    Button {
                        guarded(print: true) { webViewStore.exportPrintPDF() }
                    } label: {
                        Label("Print PDF (8.5 × 11)…", systemImage: "doc.richtext")
                    }
                    Button {
                        webViewStore.printNewsletter()
                    } label: {
                        Label("Print… (⌘P)", systemImage: "printer")
                    }
                } label: {
                    if isExporting {
                        ProgressView()
                            .controlSize(.small)
                    } else if justCopied {
                        Label("Copied \((lastExportSize ?? 0).formatted()) characters", systemImage: "checkmark.circle.fill")
                    } else {
                        Label("Export HTML", systemImage: "square.and.arrow.up")
                    }
                } primaryAction: {
                    copyHTML()
                }
                .disabled(isExporting || !webViewStore.isLoaded)
                .help("Click to copy the compiled HTML; use the arrow to download it as a file instead")
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .ebDismissSheets)) { _ in
            // These five live here rather than on the store, so the store
            // can't close them on its own when the app is quitting.
            isShowingChecklist = false
            webViewStore.showSaveTemplate = false
            isShowingTeamSheet = false
            isShowingHTMLPasteSheet = false
        }
        .sheet(isPresented: $isShowingChecklist) {
            ChecklistSheet(store: webViewStore, onClose: { isShowingChecklist = false })
        }
        .sheet(isPresented: $webViewStore.showSaveVersion) {
            SaveVersionSheet(store: webViewStore, onClose: { webViewStore.showSaveVersion = false })
        }
        .sheet(isPresented: $webViewStore.showNextMonth) {
            NextMonthSheet(store: webViewStore, onClose: { webViewStore.showNextMonth = false })
        }
        .sheet(isPresented: $webViewStore.showSetup) {
            SetupSheet(store: webViewStore, onClose: { webViewStore.closeSetup() })
        }
        .sheet(isPresented: $webViewStore.showWhatsNew) {
            WhatsNewSheet(onClose: { webViewStore.closeWhatsNew() })
        }
        .sheet(isPresented: $webViewStore.showSaveTemplate) {
            SaveTemplateSheet(store: webViewStore, onClose: { webViewStore.showSaveTemplate = false })
        }
        .sheet(isPresented: $webViewStore.showSettings) {
            SettingsSheet(store: webViewStore, onClose: { webViewStore.showSettings = false })
        }
        .sheet(isPresented: $webViewStore.showTemplateBrowser) {
            TemplateBrowserSheet(store: webViewStore, onClose: { webViewStore.showTemplateBrowser = false })
        }
        .onAppear { webViewStore.refreshUserTemplates() }
        .alert("Project converted", isPresented: Binding(
            get: { webViewStore.infoNotice != nil },
            set: { if !$0 { webViewStore.infoNotice = nil } }
        )) {
            Button("OK", role: .cancel) { webViewStore.infoNotice = nil }
        } message: {
            Text(webViewStore.infoNotice ?? "")
        }
        .sheet(isPresented: $webViewStore.showProjectPicker) {
            LaunchPickerSheet(store: webViewStore, onClose: { webViewStore.showProjectPicker = false })
        }
        .sheet(isPresented: $isShowingTeamSheet) {
            TeamSheet(store: webViewStore, onClose: { isShowingTeamSheet = false })
        }
        .sheet(isPresented: $isShowingHTMLPasteSheet) {
            PasteHTMLSheet(
                html: $pastedHTML,
                onCancel: { isShowingHTMLPasteSheet = false },
                onImport: {
                    isShowingHTMLPasteSheet = false
                    importHTML(pastedHTML)
                }
            )
        }
        .onReceive(webViewStore.$lastError) { err in
            if let err { errorMessage = err; webViewStore.lastError = nil }
        }
        .alert("Error", isPresented: Binding(
            get: { errorMessage != nil },
            set: { if !$0 { errorMessage = nil } }
        )) {
            Button("OK", role: .cancel) { errorMessage = nil }
        } message: {
            Text(errorMessage ?? "")
        }
        .alert("Import Complete", isPresented: Binding(
            get: { infoMessage != nil },
            set: { if !$0 { infoMessage = nil } }
        )) {
            Button("OK", role: .cancel) { infoMessage = nil }
        } message: {
            Text(infoMessage ?? "")
        }
    }

    // MARK: - Export

    /// Compiles the email and hands the HTML to `then` on the main thread.
    private func withCompiledHTML(_ then: @escaping (String) -> Void) {
        isExporting = true
        webViewStore.setExportMinify(minifyHTML)
        webViewStore.exportCompiledHTML(minify: minifyHTML) { result in
            DispatchQueue.main.async {
                isExporting = false
                switch result {
                case .success(let html):
                    lastExportSize = html.utf16.count
                    then(html)
                case .failure(let error):
                    errorMessage = error.localizedDescription
                }
            }
        }
    }

    /// Runs the pre-send check first and asks before exporting an email with problems.
    /// `print`: only what matters on paper (boxes off the page, placeholder pictures).
    private func guarded(print: Bool = false, _ action: @escaping () -> Void) {
        webViewStore.runChecklist { all in
            let issues = print
                ? all.filter { $0.scope == "print" || $0.message.contains("placeholder") }
                : all.filter { $0.scope != "print" }
            if issues.isEmpty { action(); return }
            let errors = issues.filter { $0.isError }.count
            let alert = NSAlert()
            alert.alertStyle = errors > 0 ? .warning : .informational
            alert.messageText = errors > 0
                ? "\(errors) problem\(errors == 1 ? "" : "s") found in this email"
                : "\(issues.count) suggestion\(issues.count == 1 ? "" : "s") for this email"
            alert.informativeText = issues.prefix(4).map { "• " + $0.message }.joined(separator: "\n")
                + (issues.count > 4 ? "\n…and \(issues.count - 4) more." : "")
            alert.addButton(withTitle: "Review")
            alert.addButton(withTitle: "Export Anyway")
            if alert.runModal() == .alertFirstButtonReturn { isShowingChecklist = true } else { action() }
        }
    }

    private func previewInBrowser() {
        webViewStore.previewInBrowser { error in
            if let error { errorMessage = error }
        }
    }

    private func copyHTML() { guarded { copyHTMLNow() } }
    private func downloadHTML() { guarded { downloadHTMLNow() } }

    private func copyHTMLNow() {
        withCompiledHTML { html in
            let pasteboard = NSPasteboard.general
            pasteboard.clearContents()
            pasteboard.setString(html, forType: .string)
            justCopied = true
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
                justCopied = false
            }
        }
    }

    private func downloadHTMLNow() {
        withCompiledHTML { html in
            let panel = NSSavePanel()
            panel.title = "Export Email HTML"
            panel.nameFieldStringValue = (webViewStore.currentProjectURL?.deletingPathExtension().lastPathComponent ?? "email") + ".html"
            panel.allowedContentTypes = [.html]
            panel.canCreateDirectories = true
            panel.begin { response in
                guard response == .OK, let url = panel.url else { return }
                do {
                    try html.write(to: url, atomically: true, encoding: .utf8)
                } catch {
                    DispatchQueue.main.async {
                        errorMessage = "Couldn't save the file: \(error.localizedDescription)"
                    }
                }
            }
        }
    }

    // MARK: - Templates


    // MARK: - HTML import (best-effort, from a third-party email template)

    private func importHTMLFile() {
        let panel = NSOpenPanel()
        panel.title = "Import HTML Email"
        panel.allowedContentTypes = [.html]
        panel.allowsMultipleSelection = false
        panel.canChooseDirectories = false

        panel.begin { response in
            guard response == .OK, let url = panel.url else { return }
            do {
                let html = try String(contentsOf: url, encoding: .utf8)
                importHTML(html)
            } catch {
                DispatchQueue.main.async {
                    errorMessage = "Couldn't read the file: \(error.localizedDescription)"
                }
            }
        }
    }

    private func importHTML(_ html: String) {
        guard !html.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            errorMessage = "There's no HTML to import."
            return
        }
        webViewStore.importHTML(html) { result in
            DispatchQueue.main.async {
                switch result {
                case .success(let info):
                    var message = "Imported \(info.rowCount) row\(info.rowCount == 1 ? "" : "s") (\(info.importedCount) block\(info.importedCount == 1 ? "" : "s")) from that HTML."
                    if info.mode == "tables" {
                        message += " The layout came across: sections became rows, side-by-side cells became columns, and backgrounds, rounded cards, colors, fonts, images and buttons were kept. Anything too intricate to split into blocks (like the little date badges) is kept as a text block with its original look. Give it a quick scroll to check spacing and images."
                    } else if info.mode == "structured" {
                        message += " It matched a recognizable row/column layout, so column widths, row background colors, and text colors were carried over — check the Rows and Settings tabs on any row to see what came through."
                    } else {
                        message += " It didn't match a recognizable row/column layout, so the original layout — columns, spacing, exact colors — wasn't preserved: everything came in as stacked full-width rows, which you can now regroup into columns, restyle, and rearrange using the Rows and Settings tabs."
                    }
                    if info.truncated {
                        message += " That file was large, so some content near the end was left out."
                    }
                    infoMessage = message
                case .failure(let error):
                    errorMessage = error.localizedDescription
                }
            }
        }
    }
}

/// Thin banner above the editor for collaboration warnings.
private struct NoticeBar: View {
    let text: String
    let systemImage: String
    let tint: Color
    var actionTitle: String? = nil
    var action: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: systemImage).foregroundStyle(tint)
            Text(text).font(.callout).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if let actionTitle, let action {
                Button(actionTitle, action: action).controlSize(.small)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(tint.opacity(0.12))
        .overlay(Divider(), alignment: .bottom)
    }
}

/// Shared projects: what's in the team folder, who last touched each one,
/// and the history for whichever project is selected.
private struct TeamSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void

    @State private var selection: String?
    @State private var restoring: (ProjectSummary, HistoryEntry)?
    @State private var diff: (String, ProjectDiff.Result)?
    @AppStorage("historyOnlyMine") private var onlyMine = false
    @AppStorage("historyHideAutosaves") private var hideAutosaves = false
    @State private var newProjectName = ""
    @State private var isCreating = false
    @State private var duplicateName = ""
    @State private var isDuplicating = false
    @State private var showSettings = false

    private var selected: ProjectSummary? {
        store.teamProjects.first { $0.id == selection }
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label("Team Projects", systemImage: "person.2")
                    .font(.headline)
                Spacer()
                if store.isTeamProject {
                    Button("Convert to Local…") { onClose(); store.convertToLocalProject() }
                        .help("Take the open project out of the team folder to edit offline")
                } else if store.teamFolder != nil {
                    Button("Convert to Team Project…") { onClose(); store.convertToTeamProject() }
                        .help("Move the open project into the team folder so teammates can use it")
                }
                Button { store.refreshTeamProjects() } label: { Image(systemName: "arrow.clockwise") }
                    .help("Check the shared folder for new saves")
                Button { showSettings.toggle() } label: { Image(systemName: "gearshape") }
                    .help("Your name, the shared folder and autosave options")
                    .popover(isPresented: $showSettings, arrowEdge: .bottom) { settingsPanel }
                Button("Done") { onClose() }.keyboardShortcut(.defaultAction)
            }
            .padding(12)
            Divider()

            if store.teamFolder == nil {
                setupPrompt
            } else {
                HSplitView {
                    projectList
                    historyPane
                }
            }
        }
        .frame(width: 780, height: 520)
    }

    private var setupPrompt: some View {
        VStack(spacing: 14) {
            Spacer()
            Image(systemName: "folder.badge.person.crop").font(.system(size: 40)).foregroundStyle(.secondary)
            Text("Pick a shared folder").font(.title3.weight(.semibold))
            Text("Choose a folder your team syncs — a shared folder in Google Drive, iCloud Drive, or Dropbox. Projects saved there show up here for everyone, with who changed what.")
                .font(.callout)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 460)
            Button("Choose Team Folder…") { store.chooseTeamFolder() }
                .buttonStyle(.borderedProminent)
            Spacer()
        }
        .padding()
    }

    private var projectList: some View {
        VStack(spacing: 0) {
            HStack {
                Text("Projects").font(.subheadline.weight(.semibold))
                Spacer()
                Button { isCreating.toggle() } label: { Label("New project", systemImage: "plus") }
                    .controlSize(.small)
                    .help("Start a blank email in the shared folder")
            }
            .padding(.horizontal, 12).padding(.vertical, 8)
            if isCreating {
                HStack(spacing: 6) {
                    TextField("Name, e.g. December Newsletter", text: $newProjectName)
                        .textFieldStyle(.roundedBorder)
                        .onSubmit(createProject)
                    Button("Create", action: createProject)
                        .disabled(newProjectName.trimmingCharacters(in: .whitespaces).isEmpty)
                    Button("Cancel") { isCreating = false; newProjectName = "" }
                }
                .padding(.horizontal, 12).padding(.bottom, 8)
            }
            Divider()
            if store.teamProjects.isEmpty {
                VStack(spacing: 8) {
                    Spacer()
                    Text("No projects in this folder yet.").foregroundStyle(.secondary)
                    Text("Click “New project” above, or use Save As to put an email here.")
                        .font(.caption).foregroundStyle(.secondary)
                    Spacer()
                }
                .frame(maxWidth: .infinity)
            } else {
                List(store.teamProjects, selection: $selection) { project in
                    HStack(spacing: 10) {
                        Image(systemName: project.url.isSameFile(as: store.currentProjectURL) ? "doc.text.fill" : "doc.text")
                            .foregroundStyle(project.url.isSameFile(as: store.currentProjectURL) ? Color.accentColor : .secondary)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(project.title).fontWeight(.medium)
                            Text(subtitle(for: project)).font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if let lock = project.activeLock(excluding: store.editorName) {
                            Label(lock.owner, systemImage: "pencil.circle.fill")
                                .font(.caption)
                                .foregroundStyle(.orange)
                                .help("\(lock.owner) has this open")
                        }
                    }
                    .padding(.vertical, 2)
                    .tag(project.id)
                    .contextMenu {
                        Button("Open") { open(project) }
                        Button("Open in New Window") { onClose(); WebViewStore.openInWindow(project.url) }
                        Button("Make a copy…") { selection = project.id; duplicateName = suggestedCopyName(for: project); isDuplicating = true }
                        Button("Show in Finder") {
                            NSWorkspace.shared.activateFileViewerSelecting([project.url])
                        }
                    }
                }
                .listStyle(.inset)
            }
        }
        .frame(minWidth: 340)
    }

    private var historyPane: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let project = selected {
                VStack(alignment: .leading, spacing: 8) {
                    Text(project.title).font(.title3.weight(.semibold))
                    Text(subtitle(for: project)).font(.caption).foregroundStyle(.secondary)
                    HStack(spacing: 8) {
                        Button(project.url.isSameFile(as: store.currentProjectURL) ? "Reload latest" : "Open") { open(project) }
                            .buttonStyle(.borderedProminent)
                        Button("Open in New Window") { onClose(); WebViewStore.openInWindow(project.url) }
                        Menu {
                            Button("Make a copy…") { duplicateName = suggestedCopyName(for: project); isDuplicating = true }
                            Button("Show in Finder") {
                                NSWorkspace.shared.activateFileViewerSelecting([project.url])
                            }
                        } label: { Text("More") }
                            .menuStyle(.borderlessButton)
                            .fixedSize()
                    }
                    if isDuplicating {
                        HStack(spacing: 6) {
                            TextField("Name for the copy", text: $duplicateName)
                                .textFieldStyle(.roundedBorder)
                                .onSubmit { duplicate(project) }
                            Button("Create copy") { duplicate(project) }
                                .disabled(duplicateName.trimmingCharacters(in: .whitespaces).isEmpty)
                            Button("Cancel") { isDuplicating = false; duplicateName = "" }
                        }
                    }
                }
                .padding(14)
                .onChange(of: selection) { _ in duplicateName = ""; isDuplicating = false }
                Divider()
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        Text("Version history").font(.subheadline.weight(.semibold))
                        Spacer()
                        Text("Versions are kept 30 days; named ones (⌥⌘S) stay").font(.caption2).foregroundStyle(.secondary)
                    }
                    HStack(spacing: 12) {
                        Picker("", selection: $onlyMine) {
                            Text("Everyone").tag(false)
                            Text("Just me").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                        .frame(width: 170)
                        Toggle("Include autosaves", isOn: Binding(get: { !hideAutosaves }, set: { hideAutosaves = !$0 }))
                            .toggleStyle(.checkbox)
                            .font(.callout)
                            .help("Off shows only the versions someone saved on purpose (⌘S)")
                        Spacer()
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 10)
                if let all = project.meta?.history, !all.isEmpty {
                    let history = all.filter { entry in
                        (!onlyMine || entry.by == store.editorName) && (!hideAutosaves || entry.kind == "manual")
                    }
                    if history.isEmpty {
                        Text(onlyMine ? "None of your saves match. Try “Everyone”, or turn autosaves back on." : "No saves match.")
                            .font(.callout).foregroundStyle(.secondary)
                            .padding(14)
                        Spacer()
                    } else {
                        List(history.reversed()) { entry in historyRow(entry, in: project) }
                            .listStyle(.plain)
                    }
                } else {
                    Text("No versions yet. They appear here each time this project is saved.")
                        .font(.callout).foregroundStyle(.secondary)
                        .padding(14)
                    Spacer()
                }
            } else {
                VStack(spacing: 6) {
                    Spacer()
                    Image(systemName: "clock.arrow.circlepath").font(.system(size: 28)).foregroundStyle(.tertiary)
                    Text("Pick a project to see its versions").foregroundStyle(.secondary)
                    Spacer()
                }
                .frame(maxWidth: .infinity)
            }
        }
        .frame(minWidth: 300)
        .sheet(isPresented: Binding(get: { diff != nil }, set: { if !$0 { diff = nil } })) {
            if let (title, result) = diff { DiffSheet(title: title, result: result, onClose: { diff = nil }) }
        }
        .alert("Restore this version?", isPresented: Binding(get: { restoring != nil }, set: { if !$0 { restoring = nil } })) {
            Button("Restore") {
                if let (project, entry) = restoring { store.restoreVersion(of: project, entry: entry); onClose() }
                restoring = nil
            }
            Button("Cancel", role: .cancel) { restoring = nil }
        } message: {
            if let (_, entry) = restoring {
                Text("This brings back the version saved by \(entry.by) on \(entry.at.formatted(date: .abbreviated, time: .shortened)). Your current version stays in the history, so you can switch back.")
            }
        }
    }

    private func historyRow(_ entry: HistoryEntry, in project: ProjectSummary) -> some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                if let name = entry.name {
                    Label(name, systemImage: "bookmark.fill")
                        .font(.callout.weight(.semibold))
                        .foregroundStyle(Color.accentColor)
                        .help("A named version (Save Version…) — kept until you delete the project")
                }
                HStack(spacing: 6) {
                    Text(entry.by).fontWeight(entry.name == nil ? .medium : .regular)
                    if entry.kind == "manual" && entry.name == nil {
                        Text("Saved")
                            .font(.caption2.weight(.semibold))
                            .padding(.horizontal, 6).padding(.vertical, 1)
                            .background(Color.accentColor.opacity(0.18))
                            .foregroundStyle(Color.accentColor)
                            .clipShape(Capsule())
                            .help("Saved on purpose with ⌘S")
                    } else if entry.kind == "auto" {
                        Text("Auto")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .help("Saved automatically")
                    }
                }
                Text(entry.at.formatted(date: .abbreviated, time: .shortened))
                    .font(.caption).foregroundStyle(.secondary)
                if let note = entry.note {
                    Text(note).font(.caption2).foregroundStyle(.secondary)
                }
            }
            Spacer()
            if entry.snap != nil {
                if previousEntry(of: entry, in: project) != nil {
                    Button("What changed") { showChanges(entry, in: project) }
                        .buttonStyle(.link)
                        .font(.caption)
                        .help("See what was added or removed since the version before this one")
                }
                Button("Restore") { restoring = (project, entry) }
                    .help("Bring this version back. The current one stays in the history.")
            } else {
                Text("Can't restore")
                    .font(.caption2).foregroundStyle(.tertiary)
                    .help("Saved before version copies existed.")
            }
        }
        .padding(.vertical, 3)
    }

    /// Everything that isn't day-to-day: your name, the shared folder, autosave behaviour.
    private var settingsPanel: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Team settings").font(.headline)
            VStack(alignment: .leading, spacing: 4) {
                Text("Your name").font(.subheadline.weight(.semibold))
                TextField("Your name", text: $store.userName).textFieldStyle(.roundedBorder)
                Text("Shown next to your saves so the team knows who made them.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Shared folder").font(.subheadline.weight(.semibold))
                Text(store.teamFolder?.path ?? "Not set")
                    .font(.caption).foregroundStyle(.secondary)
                    .lineLimit(2).truncationMode(.middle)
                Button("Change…") { showSettings = false; store.chooseTeamFolder() }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Autosave when two people are in the same project").font(.subheadline.weight(.semibold))
                Picker("", selection: $store.sharedAutosaveOff) {
                    Text("Every 15 minutes").tag(false)
                    Text("Off — only ⌘S saves").tag(true)
                }
                .labelsHidden()
                .pickerStyle(.radioGroup)
                Text("Keeps you from overwriting each other every few seconds. Working alone, autosave stays on.")
                    .font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(16)
        .frame(width: 320)
    }

    private func subtitle(for project: ProjectSummary) -> String {
        let who = project.lastEditedBy.isEmpty ? "Unknown" : project.lastEditedBy
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .full
        return "Last edited by \(who) \(f.localizedString(for: project.lastEditedAt, relativeTo: Date()))"
    }

    /// The next-older version that still has a saved copy.
    private func previousEntry(of entry: HistoryEntry, in project: ProjectSummary) -> HistoryEntry? {
        guard let history = project.meta?.history, let i = history.firstIndex(where: { $0.id == entry.id }) else { return nil }
        return history[..<i].last { $0.snap != nil }
    }

    private func showChanges(_ entry: HistoryEntry, in project: ProjectSummary) {
        guard let meta = project.meta, let prev = previousEntry(of: entry, in: project),
              let new = store.store.snapshotJSON(for: entry, meta: meta, at: project.url),
              let old = store.store.snapshotJSON(for: prev, meta: meta, at: project.url) else {
            store.lastError = "One of those versions' saved copies isn't available (it may have expired or not finished syncing)."
            return
        }
        let f = Date.FormatStyle(date: .abbreviated, time: .shortened)
        diff = ("\(prev.at.formatted(f)) → \(entry.at.formatted(f))", ProjectDiff.compare(old: old, new: new))
    }

    private func open(_ project: ProjectSummary) {
        if project.url.isSameFile(as: store.currentProjectURL) {
            store.reloadCurrentProject(confirmDiscard: true)
        } else {
            store.openProject(at: project.url)
        }
        onClose()
    }

    private func suggestedCopyName(for project: ProjectSummary) -> String {
        "\(project.title) copy"
    }

    private func duplicate(_ project: ProjectSummary) {
        let name = duplicateName
        duplicateName = ""
        isDuplicating = false
        if store.duplicateProject(project, named: name) { onClose() }
    }

    private func createProject() {
        let name = newProjectName
        newProjectName = ""
        isCreating = false
        store.newTeamProject(named: name)
        onClose()
    }
}

private struct PasteHTMLSheet: View {
    @Binding var html: String
    let onCancel: () -> Void
    let onImport: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Paste HTML Code")
                .font(.headline)
            Text("Paste the source of an existing HTML email below. Headings, paragraphs, images, and button-like links will be pulled out as editable blocks — the original layout won't be preserved.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
            TextEditor(text: $html)
                .font(.system(.body, design: .monospaced))
                .frame(minWidth: 480, minHeight: 320)
                .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.secondary.opacity(0.3)))
            HStack {
                Spacer()
                Button("Cancel", role: .cancel, action: onCancel)
                Button("Import") { onImport() }
                    .keyboardShortcut(.defaultAction)
                    .disabled(html.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .padding(20)
    }
}


/// The project's name in the toolbar: click to rename the file.
private struct ProjectNameField: View {
    @ObservedObject var store: WebViewStore
    @State private var editing = false
    @State private var draft = ""
    @FocusState private var focused: Bool

    private var name: String {
        store.currentProjectURL?.deletingPathExtension().lastPathComponent ?? "Untitled Email"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if editing {
                TextField("Project name", text: $draft)
                    .textFieldStyle(.roundedBorder)
                    .font(.headline)
                    .frame(width: 240)
                    .focused($focused)
                    .onSubmit(commit)
                    .onExitCommand { editing = false }
                    .onChange(of: focused) { if !$0 && editing { commit() } }
            } else {
                Button {
                    if store.currentProjectURL == nil { store.saveProjectAsDialog(); return }
                    draft = name
                    editing = true
                    DispatchQueue.main.async { focused = true }
                } label: {
                    HStack(spacing: 4) {
                        Text(name).font(.headline).lineLimit(1)
                        Image(systemName: "pencil").font(.caption2).foregroundStyle(.secondary)
                    }
                }
                .buttonStyle(.plain)
                .help(store.currentProjectURL == nil ? "Save this email to give it a name" : "Click to rename this project")
            }
            Text(store.saveStatusText).font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .frame(minWidth: 140, alignment: .leading)
        .padding(.horizontal, 6)
    }

    private func commit() {
        editing = false
        store.renameCurrentProject(to: draft)
    }
}
