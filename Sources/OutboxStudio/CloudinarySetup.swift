import SwiftUI

// =========================================================================
// How to connect a Cloudinary account, written once.
//
// These instructions are shown in two places — the first-run guide and the
// Settings window — and they must not drift apart. The step people get
// wrong is the unsigned preset; if that wording is ever improved, both
// places need to improve together, so there is only one copy of it.
// =========================================================================

struct CloudinarySetupSteps: View {
    /// Compact drops the explanatory opening, for Settings, where the person
    /// has already gone looking for this and doesn't need the sales pitch.
    var compact = false

    var body: some View {
        VStack(alignment: .leading, spacing: compact ? 7 : 8) {
            step("1.", "Make a free Cloudinary account.",
                 button: "Open Cloudinary", url: Branding.cloudinarySignUpURL)
            step("2.", "Your cloud name is on the Cloudinary dashboard, right at the top. Type it below.")
            // "Settings" here means Cloudinary's own settings, not ours —
            // worth being explicit, since these steps now appear inside a
            // window of ours that is also called Settings.
            step("3.", "In Cloudinary's own Settings ▸ Upload ▸ Upload presets, add a preset and set Signing Mode to Unsigned. Give it any name you like.",
                 button: "Open Cloudinary's upload settings", url: Branding.cloudinarySettingsURL)
            step("4.", "Type that preset's name below and test it.")
        }
        .font(compact ? .callout : nil)
    }

    private func step(_ number: String, _ text: String,
                      button: String? = nil, url: String? = nil) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(number).monospacedDigit().foregroundStyle(.secondary)
            VStack(alignment: .leading, spacing: 3) {
                Text(text).fixedSize(horizontal: false, vertical: true)
                if let button, let url, let link = URL(string: url) {
                    Button(button) { NSWorkspace.shared.open(link) }
                        .buttonStyle(.link)
                }
            }
        }
    }
}
