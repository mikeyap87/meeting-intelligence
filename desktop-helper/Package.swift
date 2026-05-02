// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "MeetingDesktopHelper",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(name: "MeetingDesktopHelper", targets: ["MeetingDesktopHelper"])
    ],
    targets: [
        .executableTarget(name: "MeetingDesktopHelper")
    ]
)
