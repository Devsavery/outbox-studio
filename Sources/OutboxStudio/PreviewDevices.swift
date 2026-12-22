import Foundation

/// A screen size to preview the email at (CSS pixels, portrait).
struct PreviewDevice: Identifiable, Hashable {
    let id: String
    let name: String
    let width: Int

    static let `default` = PreviewDevice(id: "iphone16", name: "iPhone 16", width: 393)

    struct Group { let title: String; let devices: [PreviewDevice] }

    static let groups: [Group] = [
        Group(title: "iPhone", devices: [
            PreviewDevice(id: "iphonese", name: "iPhone SE", width: 375),
            PreviewDevice(id: "iphone16", name: "iPhone 16", width: 393),
            PreviewDevice(id: "iphone16max", name: "iPhone 16 Pro Max", width: 440),
        ]),
        Group(title: "Android", devices: [
            PreviewDevice(id: "small", name: "Small phone", width: 320),
            PreviewDevice(id: "galaxys24", name: "Samsung Galaxy S24", width: 360),
            PreviewDevice(id: "pixel8", name: "Google Pixel 8", width: 412),
            PreviewDevice(id: "galaxyultra", name: "Galaxy S24 Ultra", width: 412),
        ]),
        Group(title: "Tablet", devices: [
            PreviewDevice(id: "ipadmini", name: "iPad mini", width: 744),
            PreviewDevice(id: "ipad", name: "iPad", width: 820),
            PreviewDevice(id: "androidtablet", name: "Android tablet", width: 800),
        ]),
    ]

    static func find(_ id: String) -> PreviewDevice {
        groups.flatMap { $0.devices }.first { $0.id == id } ?? .default
    }
}
