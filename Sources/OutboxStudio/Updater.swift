import Foundation
import AppKit

// =========================================================================
// Self-update from the shared team folder.
//
// `publish.sh` puts the packaged app (Email-Builder.zip) and a small
// latest.json in "<team folder>/App Updates". Every Mac checks that file at
// launch (and from the app menu); when the build there is newer than the
// running one, it offers to install it: unzip to a temp folder, quit, swap
// the app in place, relaunch.
// =========================================================================

struct UpdateInfo: Decodable {
    var build: Int
    var version: String
    var notes: String?
    /// Where to get the app itself. Written by the release script for
    /// downloads over the web; absent for a team folder, where the zip sits
    /// beside the manifest.
    var url: String?
}

extension WebViewStore {
    private var updatesFolder: URL? { teamFolder?.appendingPathComponent("App Updates", isDirectory: true) }

    /// This copy's build number (CFBundleVersion); 0 when run unpackaged.
    private var runningBuild: Int {
        Int(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "") ?? 0
    }

    private var isPackagedApp: Bool { Bundle.main.bundlePath.hasSuffix(".app") }

    /// `interactive` = the person asked (show "up to date" / errors too).
    func checkForUpdates(interactive: Bool) {
        guard isPackagedApp else {
            if interactive { info("Updates only work in the packaged app.") }
            return
        }
        // The shareable build watches its GitHub releases; ours watches the
        // team folder, where whoever publishes puts the new app.
        if let web = Branding.updateManifestURL {
            fetchManifest(at: web, zipFallback: web, interactive: interactive)
            return
        }
        guard let folder = updatesFolder else {
            if interactive { info("Choose your team folder first (Team button) — updates are shared through it.") }
            return
        }
        let manifest = folder.appendingPathComponent("latest.json")
        fetchManifest(at: manifest, zipFallback: folder.appendingPathComponent("Email-Builder.zip"), interactive: interactive)
    }

    /// Reads a manifest (a file in the team folder, or a URL on the web) and
    /// offers what it names if it's newer than this copy.
    private func fetchManifest(at manifest: URL, zipFallback: URL, interactive: Bool) {
        DispatchQueue.global(qos: .utility).async { [weak self] in
            let data = try? Data(contentsOf: manifest)
            let latest = data.flatMap { try? JSONDecoder().decode(UpdateInfo.self, from: $0) }
            DispatchQueue.main.async {
                guard let self else { return }
                guard let latest else {
                    if interactive {
                        self.info(manifest.isFileURL
                            ? "No update has been published to the team folder yet."
                            : "Couldn't reach the update server. Check your internet connection and try again.")
                    }
                    return
                }
                if latest.build > self.runningBuild {
                    let zip = latest.url.flatMap(URL.init(string:)) ?? zipFallback
                    self.offerUpdate(latest, zip: zip)
                } else if interactive {
                    self.info("You're up to date (version \(latest.version)).")
                }
            }
        }
    }

    private func info(_ text: String) {
        let alert = NSAlert()
        alert.messageText = text
        alert.runModal()
    }

    private func offerUpdate(_ update: UpdateInfo, zip: URL) {
        // A sheet (start screen, what's-new) left open swallows clicks meant for
        // the alert and can stop the app from quitting, so clear them first and
        // put them back if the person chooses Later.
        let hadPicker = showProjectPicker, hadWhatsNew = showWhatsNew
        showProjectPicker = false
        showWhatsNew = false
        func restoreSheets() {
            if hadWhatsNew { showWhatsNew = true } else if hadPicker { showProjectPicker = true }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
            guard let self else { return }
            NSApp.activate(ignoringOtherApps: true)
            let alert = NSAlert()
            alert.messageText = "A new version of \(Branding.appName) is available"
            var body = zip.isFileURL
                ? "Version \(update.version) is in the team folder."
                : "Version \(update.version) is ready to download."
            if let notes = update.notes, !notes.isEmpty { body += "\n\n\(notes)" }
            body += "\n\nYour work is autosaved. The app will restart to finish installing."
            alert.informativeText = body
            alert.addButton(withTitle: "Update and Restart")
            alert.addButton(withTitle: "Later")
            guard alert.runModal() == .alertFirstButtonReturn else { restoreSheets(); return }

            // Don't restart over unsaved edits.
            if WebViewStore.anyUnsaved {
                let warn = NSAlert()
                warn.messageText = "Save your changes first"
                warn.informativeText = "You have changes that haven't been saved yet. Wait for “Saved” in the title bar (or press ⌘S), then check for updates again."
                warn.runModal()
                restoreSheets()
                return
            }
            if zip.isFileURL {
                self.install(zip: zip)
            } else {
                self.download(zip) { local in
                    guard let local else { return }
                    self.install(zip: local, removeSource: true)
                }
            }
        }
    }

    /// Pulls the app down before installing it. Small (a couple of MB), so
    /// it runs behind a plain "downloading" sheet rather than a progress bar.
    ///
    /// The sheet is shown with beginSheetModal, not runModal: runModal stops
    /// the main queue from being served, so the download's completion block
    /// never gets to run and the sheet sits there forever.
    private func download(_ url: URL, completion: @escaping (URL?) -> Void) {
        let waiting = NSAlert()
        waiting.messageText = "Downloading the update…"
        waiting.informativeText = "This usually takes a few seconds."
        let spinner = NSProgressIndicator(frame: NSRect(x: 0, y: 0, width: 300, height: 20))
        spinner.style = .bar
        spinner.isIndeterminate = true
        spinner.startAnimation(nil)
        waiting.accessoryView = spinner
        // A sheet always shows a button, so make the one it shows mean
        // something: stop the download and stay on this version.
        waiting.addButton(withTitle: "Cancel")

        let host = NSApp.keyWindow ?? NSApp.mainWindow ?? NSApp.windows.first
        var done = false

        let task = URLSession.shared.downloadTask(with: url) { [weak self] temp, response, error in
            DispatchQueue.main.async {
                done = true
                if let host { host.endSheet(waiting.window) } else { waiting.window.orderOut(nil) }
                guard let self else { completion(nil); return }
                // Cancelled from the sheet: not a failure, so say nothing.
                if (error as? URLError)?.code == .cancelled { completion(nil); return }
                let code = (response as? HTTPURLResponse)?.statusCode ?? 0
                guard let temp, error == nil, code == 200 else {
                    self.lastError = "Couldn't download the update: "
                        + (error?.localizedDescription ?? "the server returned \(code).")
                    completion(nil)
                    return
                }
                // The handler's file is deleted the moment we return, so move it.
                let kept = FileManager.default.temporaryDirectory
                    .appendingPathComponent("OutboxStudioDownload-\(UUID().uuidString).zip")
                do {
                    try FileManager.default.moveItem(at: temp, to: kept)
                    completion(kept)
                } catch {
                    self.lastError = "Couldn't save the update: \(error.localizedDescription)"
                    completion(nil)
                }
            }
        }

        if let host {
            waiting.beginSheetModal(for: host) { _ in
                if !done { task.cancel() }   // they pressed Cancel
            }
        }
        task.resume()
    }

    /// `removeSource` is set for a zip we downloaded ourselves, so it
    /// doesn't sit in the temp folder after the swap.
    private func install(zip: URL, removeSource: Bool = false) {
        let fm = FileManager.default
        let work = fm.temporaryDirectory.appendingPathComponent("OutboxStudioUpdate-\(UUID().uuidString)", isDirectory: true)
        let dest = Bundle.main.bundlePath
        do {
            try fm.createDirectory(at: work, withIntermediateDirectories: true)
            let localZip = work.appendingPathComponent("update.zip")
            try fm.copyItem(at: zip, to: localZip)   // pulls it down if Drive streams it
            if removeSource { try? fm.removeItem(at: zip) }
            let unpack = work.appendingPathComponent("new", isDirectory: true)
            try fm.createDirectory(at: unpack, withIntermediateDirectories: true)
            let unzip = Process()
            unzip.executableURL = URL(fileURLWithPath: "/usr/bin/ditto")
            unzip.arguments = ["-x", "-k", localZip.path, unpack.path]
            try unzip.run()
            unzip.waitUntilExit()
            guard unzip.terminationStatus == 0,
                  let app = try fm.contentsOfDirectory(atPath: unpack.path).first(where: { $0.hasSuffix(".app") }) else {
                throw NSError(domain: "OutboxStudio", code: 40, userInfo: [NSLocalizedDescriptionKey: "The update file couldn't be unpacked."])
            }
            guard fm.isWritableFile(atPath: (dest as NSString).deletingLastPathComponent) else {
                throw NSError(domain: "OutboxStudio", code: 41, userInfo: [NSLocalizedDescriptionKey: "This app's folder isn't writable, so it can't replace itself. Move Outbox Studio into Applications and try again."])
            }
            let newApp = unpack.appendingPathComponent(app).path
            let script = work.appendingPathComponent("swap.sh")
            let text = """
            #!/bin/bash
            while kill -0 \(ProcessInfo.processInfo.processIdentifier) 2>/dev/null; do sleep 0.3; done
            DEST="\(dest)"
            NEW="\(newApp)"
            rm -rf "$DEST.old"
            if mv "$DEST" "$DEST.old"; then
              if /usr/bin/ditto "$NEW" "$DEST"; then
                /usr/bin/xattr -dr com.apple.quarantine "$DEST" 2>/dev/null
                rm -rf "$DEST.old"
              else
                rm -rf "$DEST"; mv "$DEST.old" "$DEST"
              fi
            fi
            /usr/bin/open "$DEST"
            rm -rf "\(work.path)"
            """
            try text.write(to: script, atomically: true, encoding: .utf8)
            let p = Process()
            p.executableURL = URL(fileURLWithPath: "/bin/bash")
            p.arguments = ["-c", "nohup /bin/bash '\(script.path)' >/dev/null 2>&1 &"]
            try p.run()
            p.waitUntilExit()
            NSApp.terminate(nil)
            // If something (a stray sheet, a delegate) blocks a normal quit, make sure we
            // still leave so the swap script can run.
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { exit(0) }
        } catch {
            try? fm.removeItem(at: work)
            lastError = "Couldn't install the update: \(error.localizedDescription)"
        }
    }
}
