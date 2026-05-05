import AppKit
import Foundation
import SwiftUI
import WebKit

private enum AppConstants {
    static let dashboardURL = URL(string: "http://127.0.0.1:5217")!
}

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
                    NSWorkspace.shared.open(AppConstants.dashboardURL)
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
    @Published private(set) var projectFolder: URL?
    @Published private(set) var logFile: URL?

    private var process: Process?
    private var startedByApp = false
    private var didStart = false

    var url: URL { AppConstants.dashboardURL }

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
                    if let process, !process.isRunning {
                        state = .failed("The local server stopped before it became ready. The port may already be in use, Node may be missing a dependency, or server.js may have failed. Open Logs for the exact message.")
                        return
                    }
                    statusText = "Starting local dashboard... \(attempt)"
                    try? await Task.sleep(nanoseconds: 500_000_000)
                }
                state = .failed("The local dashboard did not respond on 127.0.0.1:5217. The port may be busy or the server may have failed. Open Logs for details.")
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

    func openProjectFolder() {
        do {
            let root = try projectRoot()
            NSWorkspace.shared.open(root)
        } catch {
            if let projectFolder {
                NSWorkspace.shared.open(projectFolder)
            }
        }
    }

    func openLogFile() {
        let candidate = logFile ?? projectFolder?.appendingPathComponent("meeting-intelligence-app.log")
        if let candidate, FileManager.default.fileExists(atPath: candidate.path) {
            NSWorkspace.shared.open(candidate)
        }
    }

    private func startServerProcess() throws {
        let root = try projectRoot()
        let logURL = root.appendingPathComponent("meeting-intelligence-app.log")
        self.projectFolder = root
        self.logFile = logURL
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
            "HOST": "127.0.0.1",
            "MEETING_DESKTOP_HELPER_PATH": bundledDesktopHelperPath()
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
            bundledExecutablePath(named: name),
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
            userInfo: [NSLocalizedDescriptionKey: "Meeting Intelligence could not find Node.js. Install Node.js or add it to ~/.local/bin, /opt/homebrew/bin, or /usr/local/bin, then reopen the app."]
        )
    }

    private func bundledExecutablePath(named name: String) -> String {
        Bundle.main.bundleURL
            .appendingPathComponent("Contents")
            .appendingPathComponent("MacOS")
            .appendingPathComponent(name)
            .path
    }

    private func bundledDesktopHelperPath() -> String {
        bundledExecutablePath(named: "MeetingDesktopHelper")
    }

    private func projectRoot() throws -> URL {
        if let resource = Bundle.main.url(forResource: "ProjectRoot", withExtension: "txt") {
            let text = try String(contentsOf: resource, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                let url = URL(fileURLWithPath: text, isDirectory: true)
                if FileManager.default.fileExists(atPath: url.appendingPathComponent("server.js").path) {
                    projectFolder = url
                    return url
                }
            }
        }

        let fallback = URL(fileURLWithPath: FileManager.default.currentDirectoryPath, isDirectory: true)
        if FileManager.default.fileExists(atPath: fallback.appendingPathComponent("server.js").path) {
            projectFolder = fallback
            return fallback
        }

        throw NSError(
            domain: "MeetingIntelligenceApp",
            code: 1,
            userInfo: [NSLocalizedDescriptionKey: "Meeting Intelligence could not find its project folder. Rebuild the app from the project folder so ProjectRoot.txt points at the local dashboard."]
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
            LaunchStatusView(title: "Meeting Intelligence", message: server.statusText, failedMessage: nil)
        case .failed(let message):
            LaunchStatusView(title: "Meeting Intelligence", message: "The dashboard could not start.", failedMessage: message)
        }
    }
}

struct LaunchStatusView: View {
    @EnvironmentObject private var server: LocalServerController
    let title: String
    let message: String
    let failedMessage: String?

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
                    Button("Retry", action: server.retry)
                        .keyboardShortcut(.defaultAction)
                    Button("Open Project Folder") {
                        server.openProjectFolder()
                    }
                    Button("Open Logs") {
                        server.openLogFile()
                    }
                    Button("Open in Browser") {
                        NSWorkspace.shared.open(AppConstants.dashboardURL)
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

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeNSView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.userContentController.add(context.coordinator, name: "meetingNative")
        let webView = WKWebView(frame: .zero, configuration: configuration)
        context.coordinator.webView = webView
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        if webView.url == nil {
            webView.load(URLRequest(url: url))
        }
    }

    final class Coordinator: NSObject, WKUIDelegate, WKScriptMessageHandler {
        weak var webView: WKWebView?

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "meetingNative",
                  let body = message.body as? [String: Any],
                  let id = body["id"] as? String,
                  let action = body["action"] as? String
            else { return }
            let payload = body["payload"] as? [String: Any] ?? [:]

            Task { @MainActor in
                do {
                    let result = try await NativeDesktopBridge.shared.handle(action: action, payload: payload)
                    self.resolveNativeRequest(id: id, payload: result)
                } catch {
                    self.rejectNativeRequest(id: id, message: error.localizedDescription)
                }
            }
        }

        private func resolveNativeRequest(id: String, payload: [String: Any]) {
            let idJson = jsonLiteral(id)
            let payloadJson = jsonLiteral(payload)
            webView?.evaluateJavaScript("window.__meetingNativeResolve(\(idJson), \(payloadJson));")
        }

        private func rejectNativeRequest(id: String, message: String) {
            let idJson = jsonLiteral(id)
            let messageJson = jsonLiteral(["message": message])
            webView?.evaluateJavaScript("window.__meetingNativeReject(\(idJson), \(messageJson));")
        }

        private func jsonLiteral(_ value: Any) -> String {
            guard JSONSerialization.isValidJSONObject(value),
                  let data = try? JSONSerialization.data(withJSONObject: value),
                  let string = String(data: data, encoding: .utf8)
            else {
                let fallback = String(describing: value).replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"")
                return "\"\(fallback)\""
            }
            return string
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptAlertPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor @Sendable () -> Void
        ) {
            let alert = NSAlert()
            alert.messageText = "Meeting Intelligence"
            alert.informativeText = message
            alert.addButton(withTitle: "OK")
            alert.runModal()
            completionHandler()
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptConfirmPanelWithMessage message: String,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor @Sendable (Bool) -> Void
        ) {
            let alert = NSAlert()
            alert.messageText = "Meeting Intelligence"
            alert.informativeText = message
            alert.addButton(withTitle: "Delete")
            alert.addButton(withTitle: "Cancel")
            alert.alertStyle = .warning
            completionHandler(alert.runModal() == .alertFirstButtonReturn)
        }

        func webView(
            _ webView: WKWebView,
            runJavaScriptTextInputPanelWithPrompt prompt: String,
            defaultText: String?,
            initiatedByFrame frame: WKFrameInfo,
            completionHandler: @escaping @MainActor @Sendable (String?) -> Void
        ) {
            let alert = NSAlert()
            alert.messageText = "Meeting Intelligence"
            alert.informativeText = prompt
            alert.addButton(withTitle: "OK")
            alert.addButton(withTitle: "Cancel")

            let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 320, height: 24))
            input.stringValue = defaultText ?? ""
            alert.accessoryView = input

            let result = alert.runModal()
            completionHandler(result == .alertFirstButtonReturn ? input.stringValue : nil)
        }
    }
}
