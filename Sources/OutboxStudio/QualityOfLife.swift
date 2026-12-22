import SwiftUI

// =========================================================================
// Small sheets: Save Version… (a named version that's kept for good) and
// Start Next Month (a copy of this email with the month moved on).
// =========================================================================

struct SaveVersionSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void
    @State private var name = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Save a named version", systemImage: "bookmark").font(.headline)
            Text("Saves now and marks this point in the history with a name, like “Sent to parents” or “Before Pastor's edits”. Named versions aren't removed after 30 days, so you can always come back to them from Team → Version history.")
                .font(.callout).foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)
            TextField("Version name", text: $name)
                .textFieldStyle(.roundedBorder)
                .onSubmit(save)
            if !store.isTeamProject {
                Text("This project isn't in the team folder, so only the name is recorded — move it to the team folder (File → Convert to Team Project…) to keep restorable copies.")
                    .font(.caption).foregroundStyle(.orange)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack {
                Spacer()
                Button("Cancel") { onClose() }.keyboardShortcut(.cancelAction)
                Button("Save Version") { save() }
                    .keyboardShortcut(.defaultAction)
                    .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        .padding(18)
        .frame(width: 420)
    }

    private func save() {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        store.saveVersion(named: name)
        onClose()
    }
}

struct NextMonthSheet: View {
    @ObservedObject var store: WebViewStore
    let onClose: () -> Void
    @State private var name = ""
    @State private var from = ""
    @State private var to = ""
    @State private var json: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Label("Start next month from this email", systemImage: "calendar.badge.plus").font(.headline)
            if json == nil {
                ProgressView().frame(maxWidth: .infinity).padding()
            } else {
                Text(from.isEmpty
                     ? "Makes a copy of this email as a new project and opens it. No “Month Year” was found to move on, so the words stay as they are."
                     : "Makes a copy of this email as a new project and opens it, with every “\(from)” changed to “\(to)”.")
                    .font(.callout).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Dates and events inside the text stay for you to update; the Check button flags dates that have already passed.")
                    .font(.caption).foregroundStyle(.secondary)
                    .fixedSize(horizontal: false, vertical: true)
                TextField("Name for the new email", text: $name)
                    .textFieldStyle(.roundedBorder)
                    .onSubmit(create)
            }
            HStack {
                Spacer()
                Button("Cancel") { onClose() }.keyboardShortcut(.cancelAction)
                Button("Create & Open") { create() }
                    .keyboardShortcut(.defaultAction)
                    .disabled(json == nil || name.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        }
        .padding(18)
        .frame(width: 440)
        .onAppear {
            store.nextMonthPlan { n, f, t, j in name = n; from = f; to = t; json = j }
        }
    }

    private func create() {
        guard let json, !name.trimmingCharacters(in: .whitespaces).isEmpty else { return }
        onClose()
        // The open email saves first, so nothing in it is lost when the new one opens.
        if store.currentProjectURL != nil { store.saveProject() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { store.startNextMonth(named: name, json: json) }
    }
}
