import Foundation

// =========================================================================
// Saved rows: reusable rows, one JSON file each. They live in
// "<team folder>/Saved Rows" so everyone shares the same set, or in the
// app's own folder when no team folder is chosen.
// =========================================================================

extension WebViewStore {
    var savedRowsFolder: URL {
        if let team = teamFolder { return team.appendingPathComponent("Saved Rows", isDirectory: true) }
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("OutboxStudio/Saved Rows", isDirectory: true)
    }

    /// Reads every saved row and hands the list to the editor.
    func pushSavedRows() {
        let folder = savedRowsFolder
        let shared = teamFolder != nil
        ioQueue.async { [weak self] in
            let fm = FileManager.default
            let files = (try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles])) ?? []
            var items: [[String: Any]] = []
            for url in files where url.pathExtension.lowercased() == "json" {
                guard let data = try? Data(contentsOf: url),
                      var obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
                      obj["id"] is String, obj["name"] is String, obj["row"] != nil else { continue }
                obj["file"] = nil
                items.append(obj)
            }
            guard let data = try? JSONSerialization.data(withJSONObject: items),
                  let json = String(data: data, encoding: .utf8),
                  let wrapped = try? JSONSerialization.data(withJSONObject: [json]),
                  let arr = String(data: wrapped, encoding: .utf8),
                  let pathData = try? JSONSerialization.data(withJSONObject: [folder.path]),
                  let pathArr = String(data: pathData, encoding: .utf8) else { return }
            DispatchQueue.main.async {
                self?.webView.evaluateJavaScript("window.ebSetSavedRows && window.ebSetSavedRows(\(arr)[0]);", completionHandler: nil)
                self?.webView.evaluateJavaScript("window.ebSavedRowsInfo && window.ebSavedRowsInfo(\(shared), \(pathArr)[0]);", completionHandler: nil)
            }
        }
    }

    private func savedRowURL(_ id: String) -> URL? {
        // ids come from the page; keep them to a safe file name
        guard !id.isEmpty, id.allSatisfy({ $0.isLetter || $0.isNumber || $0 == "-" || $0 == "_" }) else { return nil }
        return savedRowsFolder.appendingPathComponent("\(id).json")
    }

    func handleSavedRows(_ text: String) {
        guard let data = text.data(using: .utf8),
              let msg = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let op = msg["op"] as? String else { return }
        let fm = FileManager.default
        switch op {
        case "save":
            guard var item = msg["item"] as? [String: Any], let id = item["id"] as? String, let url = savedRowURL(id) else { return }
            item["createdBy"] = editorName
            try? fm.createDirectory(at: savedRowsFolder, withIntermediateDirectories: true)
            if let out = try? JSONSerialization.data(withJSONObject: item, options: [.sortedKeys]) {
                try? out.write(to: url, options: .atomic)
            }
        case "rename":
            guard let id = msg["id"] as? String, let name = msg["name"] as? String, let url = savedRowURL(id),
                  let existing = try? Data(contentsOf: url),
                  var item = (try? JSONSerialization.jsonObject(with: existing)) as? [String: Any] else { return }
            item["name"] = name
            if let out = try? JSONSerialization.data(withJSONObject: item, options: [.sortedKeys]) {
                try? out.write(to: url, options: .atomic)
            }
        case "category":
            guard let id = msg["id"] as? String, let url = savedRowURL(id),
                  let existing = try? Data(contentsOf: url),
                  var item = (try? JSONSerialization.jsonObject(with: existing)) as? [String: Any] else { return }
            let cat = (msg["category"] as? String ?? "").trimmingCharacters(in: .whitespaces)
            if cat.isEmpty { item.removeValue(forKey: "category") } else { item["category"] = cat }
            if let out = try? JSONSerialization.data(withJSONObject: item, options: [.sortedKeys]) {
                try? out.write(to: url, options: .atomic)
            }
        case "delete":
            if let id = msg["id"] as? String, let url = savedRowURL(id) {
                try? fm.trashItem(at: url, resultingItemURL: nil)
            }
        default:
            break
        }
        pushSavedRows()
    }
}
