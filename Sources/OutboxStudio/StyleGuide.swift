import SwiftUI

// =========================================================================
// A template's style guide: the colours it actually uses, the type scale it
// actually sets, and the width it was built for.
//
// Nothing here is authored by hand. The editor reads the template itself
// (every styled block carries a <span class="eb-style"> wrapper, so the
// numbers are already in the file) and hands back this shape. That means a
// guide can never drift from the template it describes.
//
// Every field is optional on purpose: a guide written by a newer build, or a
// half-written one, still decodes rather than throwing the template away.
// =========================================================================

struct StyleGuide: Codable, Equatable {
    struct Swatch: Codable, Equatable, Identifiable {
        var hex: String
        var uses: Int?
        var id: String { hex }
    }

    struct TypeRole: Codable, Equatable, Identifiable {
        var role: String
        var fontSize: Double?
        var fontWeight: String?
        var fontFamily: String?
        var lineHeight: String?
        var letterSpacing: String?
        var color: String?
        var align: String?
        var uses: Int?
        var id: String { "\(role)|\(fontSize ?? 0)|\(fontWeight ?? "")|\(fontFamily ?? "")" }

        /// "Arial, 'Helvetica Neue', …" → "Arial". The full stack is what the
        /// email needs; the first name is what a person reads.
        var familyShortName: String {
            guard let f = fontFamily, !f.isEmpty else { return "Default" }
            let first = f.split(separator: ",").first.map(String.init) ?? f
            return first.trimmingCharacters(in: CharacterSet(charactersIn: " '\""))
        }
    }

    struct Layout: Codable, Equatable {
        var contentWidth: Double?
        var contentAlign: String?
        var bodyBgColor: String?
        var contentBgColor: String?
    }

    struct Button: Codable, Equatable {
        var bgColor: String?
        var textColor: String?
        var radius: Double?
        var uses: Int?
    }

    var version: Int?
    var derivedAt: String?
    var derivedFrom: String?
    var palette: [Swatch]?
    var type: [TypeRole]?
    var layout: Layout?
    var links: [String: String?]?
    var button: Button?
    var divider: [String: String?]?
    var images: [String: Int]?
    var notes: String?

    var linkColor: String? { links?["color"] ?? nil }
    var dividerColor: String? { divider?["color"] ?? nil }
    var placeholderCount: Int { images?["placeholders"] ?? 0 }

    static func decode(_ json: String?) -> StyleGuide? {
        guard let json, let data = json.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(StyleGuide.self, from: data)
    }
}

/// `#044c34` → a Color. Returns nil rather than guessing when the string is
/// something else, so an unknown value shows as "no colour" instead of black.
func colorFromHex(_ hex: String?) -> Color? {
    guard var s = hex?.trimmingCharacters(in: .whitespaces).lowercased(), s.hasPrefix("#") else { return nil }
    s.removeFirst()
    if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
    guard s.count == 6, let v = UInt32(s, radix: 16) else { return nil }
    return Color(.sRGB,
                 red: Double((v >> 16) & 0xff) / 255,
                 green: Double((v >> 8) & 0xff) / 255,
                 blue: Double(v & 0xff) / 255)
}

// -------------------------------------------------------------------------

struct StyleGuideView: View {
    let guide: StyleGuide

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let palette = guide.palette, !palette.isEmpty {
                    section("Colours") {
                        FlowRow(palette) { sw in
                            VStack(spacing: 4) {
                                RoundedRectangle(cornerRadius: 5)
                                    .fill(colorFromHex(sw.hex) ?? Color.gray.opacity(0.25))
                                    .frame(width: 44, height: 30)
                                    .overlay(RoundedRectangle(cornerRadius: 5)
                                        .stroke(Color.primary.opacity(0.14)))
                                Text(sw.hex).font(.system(size: 9.5, design: .monospaced))
                                    .foregroundStyle(.secondary)
                            }
                            .help("\(sw.hex) — used \(sw.uses ?? 0) time\((sw.uses ?? 0) == 1 ? "" : "s")")
                            .onTapGesture {
                                NSPasteboard.general.clearContents()
                                NSPasteboard.general.setString(sw.hex, forType: .string)
                            }
                        }
                        Text("Click a colour to copy it.")
                            .font(.caption2).foregroundStyle(.tertiary)
                    }
                }

                if let roles = guide.type, !roles.isEmpty {
                    section("Type") {
                        VStack(alignment: .leading, spacing: 7) {
                            ForEach(roles) { r in
                                HStack(alignment: .firstTextBaseline, spacing: 8) {
                                    Text(r.role.capitalized)
                                        .font(.system(size: 11, weight: .semibold))
                                        .frame(width: 78, alignment: .leading)
                                    Text("\(Int(r.fontSize ?? 0))px")
                                        .font(.system(size: 11, design: .monospaced))
                                        .frame(width: 38, alignment: .trailing)
                                    Text(r.familyShortName)
                                        .font(.system(size: 11))
                                        .foregroundStyle(.secondary)
                                        .lineLimit(1)
                                    Spacer(minLength: 0)
                                    if let c = colorFromHex(r.color) {
                                        Circle().fill(c).frame(width: 9, height: 9)
                                            .overlay(Circle().stroke(Color.primary.opacity(0.14)))
                                    }
                                }
                            }
                        }
                        Text("Read from the template itself. Names are our best guess at what each size is for.")
                            .font(.caption2).foregroundStyle(.tertiary)
                    }
                }

                section("Layout") {
                    VStack(alignment: .leading, spacing: 5) {
                        if let w = guide.layout?.contentWidth {
                            labelled("Width", "\(Int(w))px")
                        }
                        if let link = guide.linkColor, !link.isEmpty {
                            labelled("Links", link, swatch: link)
                        }
                        if let b = guide.button, let bg = b.bgColor, !bg.isEmpty {
                            labelled("Buttons", bg + (b.radius.map { $0 > 0 ? " · \(Int($0))px corners" : " · square" } ?? ""),
                                     swatch: bg)
                        }
                        if guide.placeholderCount > 0 {
                            labelled("Pictures", "\(guide.placeholderCount) still to swap")
                        }
                    }
                }

                if let notes = guide.notes, !notes.isEmpty {
                    section("Notes") { Text(notes).font(.caption) }
                }
            }
            .padding(14)
        }
    }

    @ViewBuilder
    private func labelled(_ name: String, _ value: String, swatch: String? = nil) -> some View {
        HStack(spacing: 7) {
            Text(name).font(.system(size: 11, weight: .semibold))
                .frame(width: 60, alignment: .leading)
            if let swatch, let c = colorFromHex(swatch) {
                RoundedRectangle(cornerRadius: 3).fill(c).frame(width: 11, height: 11)
                    .overlay(RoundedRectangle(cornerRadius: 3).stroke(Color.primary.opacity(0.14)))
            }
            Text(value).font(.system(size: 11, design: swatch == nil ? .default : .monospaced))
                .foregroundStyle(.secondary)
            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private func section<Content: View>(_ title: String, @ViewBuilder _ content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            Text(title.uppercased())
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(.secondary)
            content()
        }
    }
}

/// Wraps its items onto as many rows as it needs. Used for the colour chips,
/// where the number of colours is whatever the template happens to use.
private struct FlowRow<Item: Identifiable, Content: View>: View {
    let items: [Item]
    let content: (Item) -> Content
    private let perRow = 4

    init(_ items: [Item], @ViewBuilder content: @escaping (Item) -> Content) {
        self.items = items
        self.content = content
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(Array(stride(from: 0, to: items.count, by: perRow)), id: \.self) { start in
                HStack(spacing: 8) {
                    ForEach(items[start..<min(start + perRow, items.count)]) { content($0) }
                    Spacer(minLength: 0)
                }
            }
        }
    }
}
