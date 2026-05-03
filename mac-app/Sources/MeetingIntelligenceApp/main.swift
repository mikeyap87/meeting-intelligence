import AppKit
import Foundation
import SwiftUI
import WebKit

private let dashboardURL = URL(string: "http://127.0.0.1:5217")!

@main
struct MeetingIntelligenceApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var server = LocalServerController()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(server)
                .frame(minWidth: 1180, minHeight: 780)
                .onAppear {
                    appDelegate.server = server
                    server.start()
                }
        }
        .windowStyle(.titleBar)
        .commands {
            CommandGroup(after: .appInfo) {
                Button("Open Dashboard in Browser") {
                    NSWorkspace.shared.open(dashboardURL)
                }
            }
        }
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    weak var server: LocalServerController?

    func applicationWillTerminate(_ notification: Notification) {
        server?.stopOwnedServer()
    }
}

@MainActor
final class LocalServerController: ObservableObject {
    enum State: Equatable {
        case starting
        case ready
        case failed(String)
    }

    @Published private(set) var state: State = .starting
    @Published private(set) var statusText = "Starting local dashboard..."

    private var process: Process?
    private var startedByApp = false
    private var didStart = false

    var url: URL { dashboardURL }

    func start() {
        guard !didStart else { return }
        didStart = true

        Task {
            if await isHealthy() {
                statusText = "Dashboard is already running."
                state = .ready
                return
            }

            do {
                try startServerProcess()
                for attempt in 1...40 {
                    if await isHealthy() {
                        statusText = "Dashboard ready."
                        state = .ready
                        return
                    }
                    statusText = "Starting local dashboard... \(attempt)"
                    try? await Task.sleep(nanoseconds: 500_000_000)
                }
                state = .failed("The local dashboard did not respond. Open the project folder and check meeting-intelligence-app.log.")
            } catch {
                state = .failed(error.localizedDescription)
            }
        }
    }

    func retry() {
        state = .starting
        statusText = "Retrying local dashboard..."
        didStart = false
        start()
    }

    func stopOwnedServer() {
        guard startedByApp, let process, process.isRunning else { return }
        process.terminate()
    }

    private func startServerProcess() throws {
        let root = try projectRoot()
        let logURL = root.appendingPathComponent("meeting-intelligence-app.log")
        FileManager.default.createFile(atPath: logURL.path, contents: nil)
        let logHandle = try FileHandle(forWritingTo: logURL)
        try logHandle.seekToEnd()

        let process = Process()
        process.executableURL = URL(fileURLWithPath: try executablePath(named: "node"))
        process.arguments = ["server.js"]
        process.currentDirectoryURL = root
        let homeBin = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent(".local/bin").path
        process.environment = [
            "PATH": "\(homeBin):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
            "PORT": "5217",
            "HOST": "127.0.0.1"
        ].merging(ProcessInfo.processInfo.environment) { current, _ in current }
        process.standardOutput = logHandle
        process.standardError = logHandle
        try process.run()
        self.process = process
        self.startedByApp = true
    }

    private func executablePath(named name: String) throws -> String {
        let homeBin = URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent(".local/bin").path
        let candidates = [
            "\(homeBin)/\(name)",
            "/opt/homebrew/bin/\(name)",
            "/usr/local/bin/\(name)",
            "/usr/bin/\(name)"
        ]
        if let path = candidates.first(where: { FileManager.default.isExecutableFile(atPath: $0) }) {
            return path
        }
        throw NSError(
            domain: "MeetingIntelligenceApp",
            code: 2,
            userInfo: [NSLocalizedDescriptionKey: "Could not find \(name). Install Node.js or add it to ~/.local/bin, /opt/homebrew/bin, or /usr/local/bin."]
        )
    }

    private func projectRoot() throws -> URL {
        if let resource = Bundle.main.url(forResource: "ProjectRoot", withExtension: "txt") {
            let text = try String(contentsOf: resource, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                let url = URL(fileURLWithPath: text, isDirectory: true)
                if FileManager.default.fileExists(atPath: url.appendingPathComponent("server.js").path) {
                    return url
                }
            }
        }

        let fallback = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
        if FileManager.default.fileExists(atPath: fallback.appendingPathComponent("server.js").path) {
            return fallback
        }

        throw NSError(
            domain: "MeetingIntelligenceApp",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: "Could not find the Meeting Intelligence project folder."]
        )
    }

    private func isHealthy() async -> Bool {
        guard let url = URL(string: "http://127.0.0.1:5217/api/health") else { return false }
        do {
            var request = URLRequest(url: url)
            request.timeoutInterval = 1.5
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { return false }
            return String(decoding: data, as: UTF8.self).contains("meeting-intelligence")
        } catch {
            return false
        }
    }
}

struct ContentView: View {
    @EnvironmentObject private var server: LocalServerController

    var body: some View {
        switch server.state {
        case .ready:
            DashboardWebView(url: server.url)
        case .starting:
            LaunchStatusView(title: "Meeting Intelligence", message: server.statusText, failedMessage: nil, retry: server.retry)
        case .failed(let message):
            LaunchStatusView(title: "Meeting Intelligence", message: "The dashboard could not start.", failedMessage: message, retry: server.retry)
        }
    }
}

struct LaunchStatusView: View {
    let title: String
    let message: String
    let failedMessage: String?
    let retry: () -> Void

    var body: some View {
        VStack(spacing: 18) {
            Text(title)
                .font(.system(size: 34, weight: .semibold))
            Text(message)
                .font(.title3)
                .foregroundStyle(.secondary)
            if let failedMessage {
                Text(failedMessage)
                    .font(.body)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: 560)
                HStack {
                    Button("Retry", action: retry)
                        .keyboardShortcut(.defaultAction)
                    Button("Open in Browser") {
                        NSWorkspace.shared.open(dashboardURL)
                    }
                }
            } else {
                ProgressView()
                    .controlSize(.large)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(nsColor: .windowBackgroundColor))
    }
}

struct DashboardWebView: NSViewRepresentable {
    let url: URL

    func makeNSView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.allowsBackForwardNavigationGestures = true
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        if webView.url == nil {
            webView.load(URLRequest(url: url))
        }
    }
}
