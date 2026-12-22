// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "OutboxStudio",
    platforms: [
        .macOS(.v13)
    ],
    targets: [
        .executableTarget(
            name: "OutboxStudio",
            resources: [
                .copy("Resources")
            ]
        )
    ]
)
