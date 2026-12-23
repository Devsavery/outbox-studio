import SwiftUI
import AppKit

// =========================================================================
// The app's accent colour, and the eight colourways it can be set to.
//
// The editor's chrome is drawn entirely from a small family of CSS custom
// properties in editor.css (--eb-accent and friends). Everything here does
// is work out that family from one colour and hand it to the web view, at
// load and again whenever the person picks a different one.
//
// Only the app's own furniture changes: buttons, selection, the panels down
// the sides. The email on the canvas is untouched — its button colours and
// link colours belong to the email, not to whoever happens to be editing
// it, and an email should not look different because a colleague prefers
// green.
// =========================================================================

struct AccentTheme: Identifiable, Hashable {
    let id: String
    let name: String
    /// The one colour everything else is derived from.
    let hex: String

    var color: Color { Color(nsColor: NSColor(hex: hex)) }

    // ---- The derived family ---------------------------------------------
    //
    // Derived rather than hand-picked so a ninth colourway is one line, and
    // so no variant can end up with a tint that doesn't match its accent.
    // The ratios are the ones the original purple palette already used.

    private var ns: NSColor { NSColor(hex: hex) }

    /// Pressed and hover states: the same colour, darker.
    var hover: String { ns.mixed(with: .black, 0.16).hexString }
    /// The pale wash behind a selected row in a list.
    var soft: String { ns.mixed(with: .white, 0.92).hexString }
    /// Hairline borders — a button's edge when the pointer is over it.
    var line: String { ns.mixed(with: .white, 0.70).hexString }
    /// Slightly stronger: dashed outlines and separators.
    var line2: String { ns.mixed(with: .white, 0.60).hexString }
    /// A lighter tint for small dashed chips.
    var lit: String { ns.mixed(with: .white, 0.42).hexString }
    /// The darkest member, used for text on a pale accent background.
    var deep: String { ns.mixed(with: .black, 0.42).hexString }
    /// The same colour as bare channels, for the rgba() glows.
    var rgbChannels: String {
        let c = ns.usingColorSpace(.sRGB) ?? ns
        return "\(Int(round(c.redComponent * 255))), \(Int(round(c.greenComponent * 255))), \(Int(round(c.blueComponent * 255)))"
    }

    /// The JavaScript that applies this theme, written so it is safe to run
    /// at document-start (before the stylesheet has even parsed) as well as
    /// later on a page that is already up.
    var applyScript: String {
        let pairs: [(String, String)] = [
            ("--eb-accent", hex),
            ("--eb-accent-rgb", rgbChannels),
            ("--eb-accent-hover", hover),
            ("--eb-accent-soft", soft),
            ("--eb-accent-line", line),
            ("--eb-accent-line-2", line2),
            ("--eb-accent-lit", lit),
            ("--eb-accent-deep", deep),
        ]
        let sets = pairs
            .map { "s.setProperty('\($0.0)', '\($0.1)');" }
            .joined(separator: "\n  ")
        return "(function(){ var s = document.documentElement.style;\n  \(sets)\n})();"
    }

    // ---- The colourways --------------------------------------------------
    //
    // These are the eight the icon was drawn in, so whichever one is chosen
    // the app and its icon agree. The hex of each is the icon's flap colour.

    static let all: [AccentTheme] = [
        AccentTheme(id: "ocean",    name: "Ocean blue",    hex: "#1976D2"),
        AccentTheme(id: "indigo",   name: "Indigo",        hex: "#4F56DC"),
        AccentTheme(id: "purple",   name: "Purple",        hex: "#7C3AED"),
        AccentTheme(id: "teal",     name: "Teal",          hex: "#119492"),
        AccentTheme(id: "emerald",  name: "Emerald",       hex: "#109664"),
        AccentTheme(id: "sunset",   name: "Sunset orange", hex: "#E65C34"),
        AccentTheme(id: "coral",    name: "Coral pink",    hex: "#E23E6E"),
        AccentTheme(id: "graphite", name: "Graphite",      hex: "#3A3F4E"),
    ]

    /// What a copy of the app starts as, matching the icon it ships with:
    /// Outbox Studio is ocean blue, our own build stays purple, so the two
    /// are told apart at a glance in the Dock.
    static var fallback: AccentTheme {
        // Read from Info.plist rather than through Branding, because the
        // public export replaces Branding.swift with a cut-down one that
        // has no flavour in it — there is only ever the one build there.
        // Written as "anything that isn't the shareable flavour", not as a
        // name: this file is copied into the public tree as it stands, and
        // our own flavour's name does not belong there. It also keeps the
        // safe default — a build with no key at all is treated as the
        // shareable one.
        let raw = Bundle.main.object(forInfoDictionaryKey: "EBFlavor") as? String ?? ""
        let id = (raw.isEmpty || raw == "generic") ? "ocean" : "purple"
        return all.first { $0.id == id } ?? all[0]
    }

    static let defaultsKey = "eb.ui.accent"

    /// The one in force. An unknown id — an older preference, or a build
    /// that has dropped a colourway — falls back rather than failing.
    static var current: AccentTheme {
        get {
            let id = UserDefaults.standard.string(forKey: defaultsKey) ?? ""
            return all.first { $0.id == id } ?? fallback
        }
        set { UserDefaults.standard.set(newValue.id, forKey: defaultsKey) }
    }
}

// =========================================================================

extension NSColor {
    convenience init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespaces)
        if s.hasPrefix("#") { s.removeFirst() }
        let v = UInt32(s, radix: 16) ?? 0
        self.init(srgbRed: CGFloat((v >> 16) & 0xFF) / 255,
                  green: CGFloat((v >> 8) & 0xFF) / 255,
                  blue: CGFloat(v & 0xFF) / 255,
                  alpha: 1)
    }

    /// `amount` of the other colour, mixed in sRGB — the space the hex
    /// values are written in, so the result is what the eye expects.
    func mixed(with other: NSColor, _ amount: CGFloat) -> NSColor {
        let a = usingColorSpace(.sRGB) ?? self
        let b = other.usingColorSpace(.sRGB) ?? other
        func m(_ x: CGFloat, _ y: CGFloat) -> CGFloat { x + (y - x) * amount }
        return NSColor(srgbRed: m(a.redComponent, b.redComponent),
                       green: m(a.greenComponent, b.greenComponent),
                       blue: m(a.blueComponent, b.blueComponent),
                       alpha: 1)
    }

    var hexString: String {
        let c = usingColorSpace(.sRGB) ?? self
        return String(format: "#%02X%02X%02X",
                      Int(round(c.redComponent * 255)),
                      Int(round(c.greenComponent * 255)),
                      Int(round(c.blueComponent * 255)))
    }
}
