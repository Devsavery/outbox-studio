import SwiftUI
import AppKit

// =========================================================================
// First-run setup.
//
// The shareable build knows nothing about whoever installs it: no name, no
// shared folder, no image hosting. This walks them through all three, and
// ends with a short tour of the editor. It is re-runnable from
// Help ▸ Setup Guide…, so it also serves as the "how do I use this" page.
//
// Nothing here talks to any service of ours. The only network call is the
// test upload, which goes to the person's own Cloudinary account.
// =========================================================================

enum Setup {
    private static let doneKey = "setupCompletedVersion"
    /// Bump when the guide gains a step people should see again.
    static let version = 1

    static var isComplete: Bool {
        UserDefaults.standard.integer(forKey: doneKey) >= version
    }
    static func markComplete() {
        UserDefaults.standard.set(version, forKey: doneKey)
        // Someone who has just been shown round the app has no update to
        // catch up on; the release notes start from their next update.
        WhatsNew.dismiss(forever: true)
    }
    /// Shown on first launch of the shareable build, once.
    static var shouldRunAtLaunch: Bool {
        Branding.runsSetupOnFirstLaunch && !isComplete
    }
}

// MARK: - Cloudinary check

enum CloudinaryCheck {
    enum Result {
        case ok(url: String)
        case failed(String)
    }

    /// A 1×1 transparent PNG — the smallest thing worth uploading.
    private static let pixel =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="

    /// Uploads that pixel with the given unsigned preset. This is the only
    /// check worth doing: it proves the cloud name exists *and* that the
    /// preset is unsigned, which is the part that usually isn't.
    static func test(cloudName: String, uploadPreset: String, completion: @escaping (Result) -> Void) {
        let cloud = cloudName.trimmingCharacters(in: .whitespacesAndNewlines)
        let preset = uploadPreset.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !cloud.isEmpty, !preset.isEmpty,
              let url = URL(string: "https://api.cloudinary.com/v1_1/\(cloud)/image/upload") else {
            completion(.failed("Fill in both the cloud name and the upload preset."))
            return
        }

        let boundary = "eb-\(UUID().uuidString)"
        var body = Data()
        func field(_ name: String, _ value: String) {
            body.append("--\(boundary)\r\n".data(using: .utf8)!)
            body.append("Content-Disposition: form-data; name=\"\(name)\"\r\n\r\n".data(using: .utf8)!)
            body.append(value.data(using: .utf8)!)
            body.append("\r\n".data(using: .utf8)!)
        }
        field("file", pixel)
        field("upload_preset", preset)
        field("tag", "setup-test")
        field("public_id", "setup-test")
        body.append("--\(boundary)--\r\n".data(using: .utf8)!)

        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        request.httpBody = body
        request.timeoutInterval = 20

        URLSession.shared.dataTask(with: request) { data, response, error in
            DispatchQueue.main.async {
                if let error {
                    completion(.failed("Couldn't reach Cloudinary: \(error.localizedDescription)"))
                    return
                }
                let code = (response as? HTTPURLResponse)?.statusCode ?? 0
                let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                if code == 200, let secure = json?["secure_url"] as? String {
                    completion(.ok(url: secure))
                    return
                }
                // Cloudinary explains refusals properly; pass its own words on.
                let message = ((json?["error"] as? [String: Any])?["message"] as? String)
                    ?? "Cloudinary refused the upload (HTTP \(code))."
                completion(.failed(Self.friendly(message)))
            }
        }.resume()
    }

    /// Turn the two refusals people actually hit into instructions.
    private static func friendly(_ message: String) -> String {
        let lower = message.lowercased()
        if lower.contains("upload preset not found") {
            return "That upload preset doesn't exist in this account. Check the spelling — presets are case-sensitive and often have a space in them."
        }
        if lower.contains("unsigned") || lower.contains("signature") {
            return "That preset is set to Signed. Open it in Cloudinary's Upload settings and change Signing Mode to Unsigned, then test again."
        }
        if lower.contains("cloud_name") || lower.contains("not found") {
            return "No Cloudinary account with that cloud name. It's the name in your dashboard's URL, all lower case."
        }
        return message
    }
}

// MARK: - The guide

struct SetupSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void

    @State private var step = 0
    @State private var name: String = ""
    @State private var sharing: Sharing = .thisMac
    @State private var cloudName = ""
    @State private var uploadPreset = ""
    @State private var testState: TestState = .idle

    enum Sharing: String { case thisMac, sharedFolder }
    enum TestState: Equatable {
        case idle, running, passed, failed(String)
    }

    private let lastStep = 4

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            header
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    switch step {
                    case 0: welcome
                    case 1: profile
                    case 2: projects
                    case 3: hosting
                    default: tour
                    }
                }
                .padding(20)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            Divider()
            footer
        }
        .frame(width: 560, height: 520)
        .onAppear {
            name = store.userName
            sharing = store.teamFolder == nil ? .thisMac : .sharedFolder
            let current = store.hostingSettings
            cloudName = current.cloudName
            uploadPreset = current.uploadPreset
        }
    }

    // ---- chrome ---------------------------------------------------------

    private var header: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(titles[step]).font(.title2.weight(.semibold))
            Text("Step \(step + 1) of \(lastStep + 1)").foregroundStyle(.secondary)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private let titles = [
        "Welcome",
        "Who's using this Mac",
        "Where your emails are kept",
        "Somewhere to put your pictures",
        "How the editor works",
    ]

    private var footer: some View {
        HStack {
            if step > 0 {
                Button("Back") { step -= 1 }
            }
            Spacer()
            if step < lastStep {
                Button(step == 3 && !hostingFilledIn ? "Skip for now" : "Continue") { advance() }
                    .keyboardShortcut(.defaultAction)
                    .buttonStyle(.borderedProminent)
            } else {
                Button("Try It With Me") { finishThenPractice() }
                Button("Start building") { finish() }
                    .keyboardShortcut(.defaultAction)
                    .buttonStyle(.borderedProminent)
            }
        }
        .padding(14)
    }

    private var hostingFilledIn: Bool {
        !cloudName.trimmingCharacters(in: .whitespaces).isEmpty
            && !uploadPreset.trimmingCharacters(in: .whitespaces).isEmpty
    }

    private func advance() {
        if step == 1 { store.userName = trimmedName }
        if step == 3, hostingFilledIn { saveHosting() }
        step += 1
    }

    private var trimmedName: String {
        let t = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? NSFullUserName() : t
    }

    private func saveHosting() {
        store.setHostingSettings(cloudName: cloudName.trimmingCharacters(in: .whitespaces),
                                 uploadPreset: uploadPreset.trimmingCharacters(in: .whitespaces))
    }

    /// Closes the guide, then runs the practice tour on the real canvas. The
    /// hop matters: the tour points at the rail and the canvas, and neither is
    /// reachable while this sheet is still covering them.
    private func finishThenPractice() {
        finish()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { store.startPracticeRun() }
    }

    private func finish() {
        store.userName = trimmedName
        if hostingFilledIn { saveHosting() }
        Setup.markComplete()
        onClose()
    }

    // ---- steps ----------------------------------------------------------

    private var welcome: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("\(Branding.appName) builds HTML emails — newsletters, announcements, anything you'd paste into a mail tool — by dragging blocks onto a page.")
            bullet("doc.on.doc", "You lay out rows and drop text, pictures, buttons and spacers into them.")
            bullet("iphone", "A phone preview shows what it looks like on a small screen, and you can change the phone layout on its own.")
            bullet("chevron.left.forwardslash.chevron.right", "When you're done, Export HTML copies the finished email, ready to paste into Mailchimp, Constant Contact or whatever you send with.")
            Divider().padding(.vertical, 2)
            Text("This takes about two minutes. Everything you set here stays on your Mac — nothing is sent to anyone, and this app isn't tied to any account but your own.")
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var profile: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Your name goes on the emails you save, so that when several people work on the same one you can see who changed what, and when.")
                .fixedSize(horizontal: false, vertical: true)
            TextField("Your name", text: $name)
                .textFieldStyle(.roundedBorder)
                .frame(maxWidth: 320)
            Text("That's the whole account — it lives on this Mac. There's no sign-up and no password, and you can change it later in the Team window.")
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var projects: some View {
        VStack(alignment: .leading, spacing: 14) {
            Picker("", selection: $sharing) {
                Text("Just this Mac").tag(Sharing.thisMac)
                Text("A folder I share with other people").tag(Sharing.sharedFolder)
            }
            .pickerStyle(.radioGroup)
            .labelsHidden()

            if sharing == .sharedFolder {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Pick any folder that syncs — Google Drive, iCloud Drive, Dropbox, OneDrive. Everyone who points this app at the same folder sees the same emails, with each person's name and time on every save.")
                        .foregroundStyle(.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack {
                        Button("Choose Folder…") { store.chooseTeamFolder() }
                        if let folder = store.teamFolder {
                            Text(folder.lastPathComponent).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                    Label("Two people editing the same email at the same time will overwrite each other — the app warns you when someone else has it open.",
                          systemImage: "exclamationmark.triangle")
                        .foregroundStyle(.secondary)
                        .font(.callout)
                        .fixedSize(horizontal: false, vertical: true)
                }
            } else {
                Text("Your emails are saved on this Mac. You can switch to a shared folder whenever you like — the Team button in the toolbar.")
                    .foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var hosting: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text("Pictures in an email can't live on your Mac — they have to sit on the web, or they show up as broken boxes for everyone you send to. This app uploads them to Cloudinary, which is free for the amount a newsletter uses.")
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: 8) {
                step("1.", "Make a free Cloudinary account.", button: "Open Cloudinary", url: Branding.cloudinarySignUpURL)
                step("2.", "Your cloud name is on the dashboard, right at the top. Type it below.")
                step("3.", "In Settings ▸ Upload ▸ Upload presets, add a preset and set Signing Mode to Unsigned. Give it any name you like.", button: "Open Upload settings", url: Branding.cloudinarySettingsURL)
                step("4.", "Type that preset's name below and test it.")
            }

            Grid(alignment: .leading, horizontalSpacing: 10, verticalSpacing: 8) {
                GridRow {
                    Text("Cloud name")
                    TextField("your-cloud-name", text: $cloudName).textFieldStyle(.roundedBorder)
                }
                GridRow {
                    Text("Upload preset")
                    TextField("your preset name", text: $uploadPreset).textFieldStyle(.roundedBorder)
                }
            }
            .frame(maxWidth: 420)

            HStack(spacing: 10) {
                Button("Test it") { runTest() }
                    .disabled(!hostingFilledIn || testState == .running)
                switch testState {
                case .idle:
                    EmptyView()
                case .running:
                    ProgressView().controlSize(.small)
                case .passed:
                    Label("Working — a 1-pixel test image was uploaded. You can delete it in Cloudinary.", systemImage: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                        .font(.callout)
                        .fixedSize(horizontal: false, vertical: true)
                case .failed(let why):
                    Label(why, systemImage: "xmark.circle.fill")
                        .foregroundStyle(.red)
                        .font(.callout)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            Text("You can skip this and set it up later in the Settings tab — everything else works without it, but Upload image and the Media Library won't.")
                .foregroundStyle(.secondary)
                .font(.callout)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var tour: some View {
        VStack(alignment: .leading, spacing: 14) {
            bullet("square.grid.3x1.below.line.grid.1x2", "Start with a row. Drag 1, 2 or 3 Columns from the left onto the page — every email is rows stacked top to bottom.")
            bullet("textformat", "Then drop blocks into it. Heading, Text, Image, Button, Divider, Spacer and Social Icons all drag in from the same panel.")
            bullet("slider.horizontal.3", "Click anything to edit it. The panel on the right has four tabs: Content for the thing you clicked, Rows for the band it sits in, Saved for pieces you've kept, Settings for the whole email.")
            bullet("photo", "Media Library holds your pictures. Upload once, use them in any email; folders keep them sorted.")
            bullet("arrow.uturn.backward", "⌘Z undoes, ⌘S saves, ⌘D duplicates, and ? at the bottom left lists every shortcut.")
            bullet("square.and.arrow.up", "Export HTML when you're done — copy it, download it, or preview it in your browser first.")
            Divider().padding(.vertical, 2)
            Text("This guide is always in the Help menu under “Setup Guide…”, so you can come back to it or change any of these settings later.")
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    // ---- small pieces ---------------------------------------------------

    private func bullet(_ icon: String, _ text: String) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: icon).font(.title3).foregroundStyle(Color.accentColor).frame(width: 26)
            Text(text).fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private func step(_ number: String, _ text: String, button: String? = nil, url: String? = nil) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(number).monospacedDigit().foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 4) {
                Text(text).fixedSize(horizontal: false, vertical: true)
                if let button, let url, let link = URL(string: url) {
                    Button(button) { NSWorkspace.shared.open(link) }
                        .buttonStyle(.link)
                }
            }
        }
    }

    private func runTest() {
        testState = .running
        CloudinaryCheck.test(cloudName: cloudName, uploadPreset: uploadPreset) { result in
            switch result {
            case .ok:
                testState = .passed
                saveHosting()
            case .failed(let why):
                testState = .failed(why)
            }
        }
    }
}
