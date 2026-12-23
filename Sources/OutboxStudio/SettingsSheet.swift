import SwiftUI

// =========================================================================
// Settings: the things that belong to the person rather than to the email
// they happen to have open — their name, where pictures get uploaded, the
// folder they share with their team, and how the exported file is written.
//
// All of this existed before, but only inside the first-run guide. Skip that
// guide and there was no way back to any of it. This is the way back.
// =========================================================================

struct SettingsSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void

    @AppStorage("eb.export.minify") private var minifyHTML = false

    @State private var name = ""
    @State private var cloudName = ""
    @State private var uploadPreset = ""
    @State private var testState = TestState.idle
    @State private var testMessage = ""
    @State private var savedNote = ""
    @State private var showSteps = false
    @State private var accentID = AccentTheme.current.id

    private enum TestState { case idle, running, ok, failed }

    /// Already has an account filled in, so the walkthrough can be folded away.
    private var connected: Bool {
        let c = store.hostingSettings
        return !c.cloudName.isEmpty && !c.uploadPreset.isEmpty
    }

    private var hostingFilledIn: Bool {
        !cloudName.trimmingCharacters(in: .whitespaces).isEmpty
            && !uploadPreset.trimmingCharacters(in: .whitespaces).isEmpty
    }

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Label("Settings", systemImage: "gearshape").font(.headline)
                Spacer()
                Button("Done") { save(); onClose() }
                    .buttonStyle(.borderedProminent)
                    .keyboardShortcut(.defaultAction)
            }
            .padding(12)
            Divider()

            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    you
                    Divider()
                    colour
                    Divider()
                    hosting
                    Divider()
                    team
                    Divider()
                    exporting
                    Divider()
                    guideAgain
                }
                .padding(16)
            }
        }
        .frame(width: 580, height: 620)
        .onAppear {
            name = store.userName
            let current = store.hostingSettings
            cloudName = current.cloudName
            uploadPreset = current.uploadPreset
        }
        .onDisappear { save() }
    }

    // ---- Sections --------------------------------------------------------

    private var you: some View {
        section("You", "Who edits and saves show up as.") {
            TextField(NSFullUserName(), text: $name)
                .textFieldStyle(.roundedBorder)
                .frame(maxWidth: 280)
            Text("Used to stamp saved versions and templates, and to hold the lock on a shared project while you have it open.")
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    private var colour: some View {
        section("Colour", "The colour the app itself is drawn in.") {
            Text("Changes the app's own furniture — buttons, the selection outline, the panels down each side — and the icon in the Dock while the app is open. It does not touch the email you're building: that keeps its own colours, so an email looks the same to everyone who opens it.")
                .font(.caption).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)

            // A grid of swatches rather than a menu: this is a choice about
            // how something looks, so it should be made by looking.
            LazyVGrid(columns: Array(repeating: GridItem(.fixed(62), spacing: 10), count: 8),
                      spacing: 10) {
                ForEach(AccentTheme.all) { theme in
                    Button {
                        accentID = theme.id
                        WebViewStore.setAccent(theme)
                    } label: {
                        VStack(spacing: 5) {
                            // The ring lives inside a frame that is the same
                            // size whether or not this one is picked: drawn
                            // outside the swatch it grew the button, and the
                            // chosen colour's label jumped as you clicked it.
                            ZStack {
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .strokeBorder(accentID == theme.id ? Color.primary.opacity(0.45) : .clear,
                                                  lineWidth: 2)
                                RoundedRectangle(cornerRadius: 9, style: .continuous)
                                    .fill(theme.color)
                                    .frame(width: 44, height: 44)
                                if accentID == theme.id {
                                    Image(systemName: "checkmark")
                                        .font(.system(size: 17, weight: .bold))
                                        .foregroundStyle(.white)
                                }
                            }
                            .frame(width: 54, height: 54)
                            Text(theme.name)
                                .font(.system(size: 9))
                                .foregroundStyle(.secondary)
                                .lineLimit(2, reservesSpace: true)
                                .multilineTextAlignment(.center)
                        }
                    }
                    .buttonStyle(.plain)
                    .help(theme.name)
                }
            }
            .padding(.top, 2)

            Text("Takes effect straight away, in every window that's open.")
                .font(.caption2).foregroundStyle(.tertiary)
        }
    }

    private var hosting: some View {
        section("Pictures", "Where the pictures you add get uploaded to.") {
            Text("Email can't carry pictures from your Mac — they have to sit on the web somewhere, and the email points at them. A free Cloudinary account does this. Without one you can still build emails, but every picture has to be a web address you paste in yourself.")
                .font(.caption).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)

            // The same four steps the first-run guide gives, from the same
            // source — someone who skipped that guide, or who is setting up a
            // second Mac, should not have to go hunting for them.
            if !connected {
                CloudinarySetupSteps(compact: true)
                    .padding(.vertical, 2)
            } else {
                DisclosureGroup("How this was set up", isExpanded: $showSteps) {
                    CloudinarySetupSteps(compact: true).padding(.top, 6)
                }
                .font(.caption)
            }

            Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 7) {
                GridRow {
                    Text("Cloud name").font(.caption).gridColumnAlignment(.trailing)
                    TextField("your-cloud-name", text: $cloudName)
                        .textFieldStyle(.roundedBorder).frame(width: 240)
                }
                GridRow {
                    Text("Upload preset").font(.caption).gridColumnAlignment(.trailing)
                    TextField("your preset name", text: $uploadPreset)
                        .textFieldStyle(.roundedBorder).frame(width: 240)
                }
            }
            .onChange(of: cloudName) { _ in testState = .idle }
            .onChange(of: uploadPreset) { _ in testState = .idle }

            // The preset has to be an *unsigned* one, and that is the part
            // people get wrong. The only way to know is to try an upload.
            HStack(spacing: 10) {
                Button(testState == .running ? "Testing…" : "Test Upload") { runTest() }
                    .disabled(!hostingFilledIn || testState == .running)
                switch testState {
                case .ok:
                    Label("Working", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green).font(.caption)
                case .failed:
                    Label(testMessage, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.orange).font(.caption)
                        .fixedSize(horizontal: false, vertical: true)
                default:
                    EmptyView()
                }
                Spacer()
            }

            Text("The preset must be an unsigned one — that's the setting people usually miss, and the test above is the only way to be sure.")
                .font(.caption2).foregroundStyle(.tertiary)
                .fixedSize(horizontal: false, vertical: true)

        }
    }

    private var team: some View {
        section("Team folder", "A folder you and your coworkers share.") {
            if let folder = store.teamFolder {
                HStack(spacing: 8) {
                    Image(systemName: "folder.fill").foregroundStyle(.secondary)
                    Text(folder.lastPathComponent).fontWeight(.medium)
                    Button("Reveal") { NSWorkspace.shared.activateFileViewerSelecting([folder]) }
                        .buttonStyle(.link)
                    Spacer()
                }
                Text(folder.path).font(.caption2).foregroundStyle(.tertiary).lineLimit(1).truncationMode(.middle)
                Text("Emails, templates and the brand kit live here, so everyone sees the same ones.")
                    .font(.caption).foregroundStyle(.secondary)
                Button("Choose a Different Folder…") { store.chooseTeamFolder() }
            } else {
                Text("Not set. Everything is kept on this Mac only — templates, the brand kit and your emails.")
                    .font(.caption).foregroundStyle(.secondary)
                Button("Choose Team Folder…") { store.chooseTeamFolder() }
            }
        }
    }

    private var exporting: some View {
        section("Exported file", "How the finished HTML is written out.") {
            Toggle("Squeeze the code when exporting", isOn: $minifyHTML)
                .onChange(of: minifyHTML) { on in store.setExportMinify(on) }
            Text("Makes the file smaller without changing how the email looks. Worth leaving on — Gmail cuts off emails over about 102KB, and the bar at the bottom left shows how close you are.")
                .font(.caption).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            Text("Which platform you send through is set per email, in the Settings tab on the right of the canvas.")
                .font(.caption2).foregroundStyle(.tertiary)
        }
    }

    private var guideAgain: some View {
        section("First-run guide", "The walkthrough from the first time you opened the app.") {
            Button("Run the Setup Guide Again") {
                save()
                onClose()
                // One hop, so this sheet is fully gone before the next opens:
                // two sheets at once on one window just loses the second.
                DispatchQueue.main.async { store.showSetup = true }
            }
        }
    }

    // ---- Doing things ----------------------------------------------------

    @ViewBuilder
    private func section<Content: View>(_ title: String, _ subtitle: String,
                                        @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(subtitle).font(.caption).foregroundStyle(.secondary)
            }
            content()
        }
    }

    private func save() {
        store.userName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let cloud = cloudName.trimmingCharacters(in: .whitespaces)
        let preset = uploadPreset.trimmingCharacters(in: .whitespaces)
        let current = store.hostingSettings
        // Only write when something changed: setHostingSettings pushes the
        // config into the editor, which is not free.
        if cloud != current.cloudName || preset != current.uploadPreset {
            store.setHostingSettings(cloudName: cloud, uploadPreset: preset)
        }
    }

    private func runTest() {
        testState = .running
        CloudinaryCheck.test(cloudName: cloudName, uploadPreset: uploadPreset) { result in
            switch result {
            case .ok:
                testState = .ok
                // Keep a working account the moment it's proven to work, so
                // closing the window some other way can't lose it.
                save()
            case .failed(let message):
                testState = .failed
                testMessage = message
            }
        }
    }
}
