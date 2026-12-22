import Foundation

// =========================================================================
// Names and defaults in one place.
//
// Outbox Studio ships with nothing configured: no name, no shared folder,
// no image hosting. The setup guide (SetupWizard.swift) collects all three
// on first launch, and everything it collects stays on the person's Mac.
// =========================================================================

enum Branding {
    static let appName = "Outbox Studio"

    /// No image hosting until the person connects their own account.
    static let defaultHostingJSON: String? = nil

    /// Starter emails in the Templates menu, rebuilt from print newsletter
    /// designs. They live in Resources/presets.js; people add their own with
    /// "Save Current as Template…".
    static let builtInTemplates: [(id: String, title: String)] = [
        ("corporate-bold", "Corporate Bold"),
        ("charity-press", "Charity Press"),
        ("modern-agency", "Modern Agency"),
        ("editorial-soft", "Editorial Soft"),
    ]

    /// The setup guide runs the first time the app opens.
    static let runsSetupOnFirstLaunch = true

    /// Updates come from this project's GitHub releases.
    /// /releases/latest/download/<name> always resolves to the newest
    /// release's asset of that name, so there's no API call and no token.
    static let updateManifestURL: URL? =
        URL(string: "https://github.com/Devsavery/outbox-studio/releases/latest/download/latest.json")

    static let cloudinarySignUpURL = "https://cloudinary.com/users/register_free"
    static let cloudinarySettingsURL = "https://console.cloudinary.com/settings/upload"
}
