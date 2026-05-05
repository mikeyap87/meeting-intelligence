// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "MeetingIntelligenceApp",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(name: "MeetingIntelligenceApp", targets: ["MeetingIntelligenceApp"])
    ],
    targets: [
        .executableTarget(
            name: "MeetingIntelligenceApp",
            swiftSettings: [
                .unsafeFlags(["-parse-as-library"])
            ]
        )
    ]
)
