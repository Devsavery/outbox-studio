import Foundation

// =========================================================================
// Names and defaults in one place.
//
// Outbox Studio ships with nothing configured: no name, no shared folder,
// no image hosting. The setup guide (SetupWizard.swift) collects all three
// on first launch, and everything it collects stays on the person's Mac.
// =========================================================================

/// One of the ready-made emails in the Templates window.
struct PresetTemplate: Identifiable, Hashable {
    let id: String
    let title: String
    let blurb: String
}

enum Branding {
    static let appName = "Outbox Studio"

    /// No image hosting until the person connects their own account.
    static let defaultHostingJSON: String? = nil

    /// Our build renames one sending platform to the name our own church
    /// knows it by. This build has no such renaming, which is the point of
    /// writing this file fresh rather than editing the other one.
    static let platformOverridesJSON: String? = nil

    /// Starter emails in the Templates menu, rebuilt from print newsletter
    /// designs. They live in Resources/presets.js; people add their own with
    /// "Save Current as Template…".
    static let builtInTemplates: [PresetTemplate] = [
        PresetTemplate(id: "corporate-bold", title: "Corporate Bold",
                       blurb: "Two-tone masthead, a sidebar of short items beside a big lead story. Good for a busy month with one thing that matters most."),
        PresetTemplate(id: "charity-press", title: "Charity Press",
                       blurb: "Newspaper masthead and rules, a wide lead photo, contact details across the foot. Reads as news rather than marketing."),
        PresetTemplate(id: "modern-agency", title: "Modern Agency",
                       blurb: "An oversized serif wordmark with tan and brown panels, figures called out in blocks, and an event-details card."),
        PresetTemplate(id: "editorial-soft", title: "Editorial Soft",
                       blurb: "Ivory and gold with serif display type, a centred feature and two call-to-action columns. The quietest of the four."),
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
