import AVFoundation
import CoreGraphics
import Foundation
import ScreenCaptureKit

@MainActor
final class NativeDesktopBridge {
    static let shared = NativeDesktopBridge()

    private var session: NativeCaptureSession?

    func handle(action: String, payload: [String: Any]) async throws -> [String: Any] {
        switch action {
        case "permissions":
            return permissions()
        case "targets":
            return try await targets()
        case "startRecording":
            return try await startRecording(payload: payload)
        case "stopRecording":
            return try stopRecording()
        case "recordingStatus":
            return ["job": session?.job.dictionary as Any]
        default:
            throw nativeError("Unknown native desktop action: \(action)")
        }
    }

    private func permissions() -> [String: Any] {
        [
            "screenRecordingGranted": CGPreflightScreenCaptureAccess(),
            "microphoneStatus": microphoneStatusLabel(AVCaptureDevice.authorizationStatus(for: .audio)),
            "screenCaptureKitAvailable": true,
            "recordingMode": "display_or_window",
            "notes": "The native Mac app is checking Screen Recording and Microphone directly."
        ]
    }

    private func targets() async throws -> [String: Any] {
        guard CGPreflightScreenCaptureAccess() else {
            _ = CGRequestScreenCaptureAccess()
            throw nativeError("Screen Recording permission is required before listing windows. Quit and reopen Meeting Intelligence after enabling it.")
        }

        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        let displays = content.displays.enumerated().map { index, display -> [String: Any] in
            [
                "id": Int(display.displayID),
                "type": "display",
                "name": index == 0 ? "Main display" : "Display \(index + 1)",
                "appName": "",
                "title": index == 0 ? "Main display" : "Display \(index + 1)",
                "width": display.width,
                "height": display.height
            ]
        }

        let windows = content.windows.compactMap { window -> [String: Any]? in
            let appName = window.owningApplication?.applicationName.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let title = window.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let width = Int(window.frame.width)
            let height = Int(window.frame.height)
            if width < 200 || height < 120 { return nil }
            if appName.isEmpty && title.isEmpty { return nil }
            if isNoisyNativeWindow(appName: appName, title: title) { return nil }
            return [
                "id": Int(window.windowID),
                "type": "window",
                "name": [appName, title].filter { !$0.isEmpty }.joined(separator: " - "),
                "appName": appName,
                "title": title,
                "width": width,
                "height": height
            ]
        }

        return [
            "displays": displays,
            "windows": Array(windows.prefix(80)),
            "targets": displays + Array(windows.prefix(80))
        ]
    }

    private func startRecording(payload: [String: Any]) async throws -> [String: Any] {
        if let session, ["running", "stopping"].contains(session.job.status) {
            return ["job": session.job.dictionary]
        }

        guard CGPreflightScreenCaptureAccess() else {
            _ = CGRequestScreenCaptureAccess()
            throw nativeError("Screen Recording permission is required. Enable it for Meeting Intelligence, quit, and reopen the app.")
        }

        let microphoneStatus = AVCaptureDevice.authorizationStatus(for: .audio)
        if microphoneStatus == .notDetermined {
            let granted = await AVCaptureDevice.requestAccess(for: .audio)
            if !granted {
                throw nativeError("Microphone permission was denied. Enable it in System Settings > Privacy & Security > Microphone.")
            }
        } else if microphoneStatus == .denied || microphoneStatus == .restricted {
            throw nativeError("Microphone permission is not available. Enable it in System Settings > Privacy & Security > Microphone.")
        }

        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        let options = NativeCaptureOptions(payload: payload)
        let target = try selectNativeCaptureTarget(content: content, options: options)
        let job = NativeRecordingJob(
            title: options.title,
            duration: options.duration,
            sourceApp: options.sourceApp.isEmpty ? target.sourceApp : options.sourceApp,
            targetType: options.targetType,
            targetId: options.targetId.map(String.init) ?? "",
            captureTarget: target.label
        )
        let session = NativeCaptureSession(job: job, target: target, options: options, projectRoot: try projectRoot())
        self.session = session
        try await session.begin()
        return ["job": job.dictionary]
    }

    private func stopRecording() throws -> [String: Any] {
        guard let session else {
            throw nativeError("No desktop recording is running.")
        }
        session.requestStop()
        return ["job": session.job.dictionary]
    }

    private func projectRoot() throws -> URL {
        if let resource = Bundle.main.url(forResource: "ProjectRoot", withExtension: "txt") {
            let text = try String(contentsOf: resource, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                return URL(fileURLWithPath: text, isDirectory: true)
            }
        }
        throw nativeError("Meeting Intelligence could not find its local project folder.")
    }
}

private struct NativeCaptureOptions {
    let title: String
    let duration: TimeInterval
    let sourceApp: String
    let targetType: String
    let targetId: UInt32?

    init(payload: [String: Any]) {
        title = stringValue(payload["title"], fallback: "Desktop recording")
        duration = TimeInterval(numberValue(payload["duration"], fallback: 7200))
        sourceApp = stringValue(payload["sourceApp"], fallback: "")
        targetType = stringValue(payload["targetType"], fallback: "display")
        let rawTargetId = numberValue(payload["targetId"], fallback: 0)
        targetId = rawTargetId > 0 ? UInt32(rawTargetId) : nil
    }
}

private final class NativeRecordingJob {
    let id = UUID().uuidString
    let title: String
    let duration: TimeInterval
    let sourceApp: String
    let targetType: String
    let targetId: String
    let captureTarget: String
    let startedAt = isoDate()
    var status = "running"
    var finishedAt = ""
    var exitCode: Int?
    var logs: [String] = []

    init(title: String, duration: TimeInterval, sourceApp: String, targetType: String, targetId: String, captureTarget: String) {
        self.title = title
        self.duration = duration
        self.sourceApp = sourceApp
        self.targetType = targetType
        self.targetId = targetId
        self.captureTarget = captureTarget
    }

    var dictionary: [String: Any] {
        [
            "id": id,
            "status": status,
            "title": title,
            "duration": Int(duration),
            "sourceApp": sourceApp,
            "targetType": targetType,
            "targetId": targetId,
            "captureTarget": captureTarget,
            "startedAt": startedAt,
            "finishedAt": finishedAt,
            "exitCode": exitCode as Any,
            "logs": logs
        ]
    }

    func appendLog(_ text: String) {
        guard !text.isEmpty else { return }
        logs.append(text)
        if logs.count > 12 { logs.removeFirst(logs.count - 12) }
    }
}

@MainActor
private final class NativeCaptureSession {
    let job: NativeRecordingJob
    private let target: NativeCaptureTarget
    private let options: NativeCaptureOptions
    private let projectRoot: URL
    private let stopController = NativeStopController()
    private var stream: SCStream?
    private var output: NativeRecordingStreamOutput?
    private var outputURL: URL?
    private var filename = ""

    init(job: NativeRecordingJob, target: NativeCaptureTarget, options: NativeCaptureOptions, projectRoot: URL) {
        self.job = job
        self.target = target
        self.options = options
        self.projectRoot = projectRoot
    }

    func begin() async throws {
        let recordingsURL = projectRoot.appendingPathComponent("artifacts/recordings", isDirectory: true)
        try FileManager.default.createDirectory(at: recordingsURL, withIntermediateDirectories: true)
        filename = "\(UUID().uuidString).mp4"
        let outputURL = recordingsURL.appendingPathComponent(filename)
        self.outputURL = outputURL

        let configuration = SCStreamConfiguration()
        configuration.width = target.width
        configuration.height = target.height
        configuration.minimumFrameInterval = CMTime(value: 1, timescale: 30)
        configuration.queueDepth = 5
        configuration.capturesAudio = true
        configuration.excludesCurrentProcessAudio = false
        if #available(macOS 15.0, *) {
            configuration.captureMicrophone = true
        }

        let output = try NativeRecordingStreamOutput(outputURL: outputURL, width: configuration.width, height: configuration.height)
        let stream = SCStream(filter: target.filter, configuration: configuration, delegate: output)
        try stream.addStreamOutput(output, type: .screen, sampleHandlerQueue: DispatchQueue(label: "meeting.native.video"))
        try stream.addStreamOutput(output, type: .audio, sampleHandlerQueue: DispatchQueue(label: "meeting.native.audio"))
        if #available(macOS 15.0, *) {
            try stream.addStreamOutput(output, type: .microphone, sampleHandlerQueue: DispatchQueue(label: "meeting.native.microphone"))
        }

        self.stream = stream
        self.output = output
        job.appendLog("Recording \(Int(options.duration)) seconds from \(target.label)")
        try await stream.startCapture()

        Task { @MainActor [weak self] in
            await self?.finishWhenStopped()
        }
    }

    func requestStop() {
        if job.status == "running" {
            job.status = "stopping"
            job.appendLog("Stop requested from dashboard. Finalizing local recording...")
        }
        stopController.stop()
    }

    private func finishWhenStopped() async {
        let actualDuration = await waitForNativeDurationOrStop(duration: options.duration, stopController: stopController)
        do {
            try await stream?.stopCapture()
            try await output?.finish()
            try await registerRecording(duration: actualDuration)
            job.status = "completed"
            job.exitCode = 0
            job.finishedAt = isoDate()
            job.appendLog("Registered desktop recording: \(filename)")
        } catch {
            job.status = "failed"
            job.exitCode = 1
            job.finishedAt = isoDate()
            job.appendLog(error.localizedDescription)
        }
    }

    private func registerRecording(duration: TimeInterval) async throws {
        guard let url = URL(string: "http://127.0.0.1:5217/api/desktop/recordings/register") else {
            throw nativeError("Invalid local dashboard URL.")
        }
        let payload: [String: Any] = [
            "file": filename,
            "title": job.title,
            "sourceApp": job.sourceApp,
            "captureTarget": job.captureTarget,
            "targetType": job.targetType,
            "targetId": job.targetId,
            "mimeType": "video/mp4",
            "durationMs": Int(duration * 1000)
        ]
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "content-type")
        request.httpBody = try JSONSerialization.data(withJSONObject: payload)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
            throw nativeError("Local app registration failed: \(String(decoding: data, as: UTF8.self))")
        }
    }
}

private struct NativeCaptureTarget {
    let filter: SCContentFilter
    let width: Int
    let height: Int
    let label: String
    let sourceApp: String
}

private func selectNativeCaptureTarget(content: SCShareableContent, options: NativeCaptureOptions) throws -> NativeCaptureTarget {
    if options.targetType == "window" {
        guard let targetId = options.targetId else {
            throw nativeError("Choose a window before starting window recording.")
        }
        guard let display = content.displays.first else {
            throw nativeError("No display was available to capture.")
        }
        guard let window = content.windows.first(where: { $0.windowID == targetId }) else {
            throw nativeError("The selected window is no longer available. Refresh targets and try again.")
        }
        let appName = window.owningApplication?.applicationName.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let title = window.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let label = [appName, title].filter { !$0.isEmpty }.joined(separator: " - ")
        return NativeCaptureTarget(
            filter: SCContentFilter(display: display, including: [window]),
            width: max(640, Int(window.frame.width)),
            height: max(360, Int(window.frame.height)),
            label: label.isEmpty ? "Selected window" : label,
            sourceApp: appName
        )
    }

    let display = options.targetId.flatMap { targetId in
        content.displays.first(where: { $0.displayID == targetId })
    } ?? content.displays.first
    guard let display else {
        throw nativeError("No display was available to capture.")
    }
    return NativeCaptureTarget(
        filter: SCContentFilter(display: display, excludingWindows: []),
        width: max(1280, display.width),
        height: max(720, display.height),
        label: "Display \(display.displayID)",
        sourceApp: "Display"
    )
}

private final class NativeRecordingStreamOutput: NSObject, SCStreamOutput, SCStreamDelegate {
    private let writer: AVAssetWriter
    private let videoInput: AVAssetWriterInput
    private let audioInput: AVAssetWriterInput
    private let microphoneInput: AVAssetWriterInput
    private var didStartWriting = false
    private var writerStartError: Error?
    private let lock = NSLock()

    init(outputURL: URL, width: Int, height: Int) throws {
        writer = try AVAssetWriter(outputURL: outputURL, fileType: .mp4)
        videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height
        ])
        videoInput.expectsMediaDataInRealTime = true
        let audioSettings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: 48_000,
            AVNumberOfChannelsKey: 2,
            AVEncoderBitRateKey: 128_000
        ]
        audioInput = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
        audioInput.expectsMediaDataInRealTime = true
        microphoneInput = AVAssetWriterInput(mediaType: .audio, outputSettings: audioSettings)
        microphoneInput.expectsMediaDataInRealTime = true

        if writer.canAdd(videoInput) { writer.add(videoInput) }
        if writer.canAdd(audioInput) { writer.add(audioInput) }
        if writer.canAdd(microphoneInput) { writer.add(microphoneInput) }
        super.init()
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sampleBuffer: CMSampleBuffer, of outputType: SCStreamOutputType) {
        guard sampleBuffer.isValid else { return }
        let time = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
        lock.lock()
        if !didStartWriting {
            guard writer.startWriting() else {
                writerStartError = writer.error ?? nativeError("The recording writer could not start.")
                lock.unlock()
                return
            }
            writer.startSession(atSourceTime: time)
            didStartWriting = true
        }
        let input: AVAssetWriterInput
        switch outputType {
        case .screen:
            input = videoInput
        case .audio:
            input = audioInput
        case .microphone:
            input = microphoneInput
        @unknown default:
            lock.unlock()
            return
        }
        if input.isReadyForMoreMediaData {
            input.append(sampleBuffer)
        }
        lock.unlock()
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        fputs("Native ScreenCaptureKit stopped with error: \(error.localizedDescription)\n", stderr)
    }

    @MainActor
    func finish() async throws {
        let snapshot = writerSnapshot()
        let started = snapshot.started
        let startError = snapshot.error

        if let startError { throw startError }
        if !started {
            throw nativeError("No capture samples were written. Check Screen Recording permissions and try again.")
        }
        guard writer.status == .writing else {
            throw writer.error ?? nativeError("Recording did not enter the writing state.")
        }
        videoInput.markAsFinished()
        audioInput.markAsFinished()
        microphoneInput.markAsFinished()
        await withCheckedContinuation { continuation in
            writer.finishWriting {
                continuation.resume()
            }
        }
        if writer.status == .failed {
            throw writer.error ?? nativeError("Recording writer failed.")
        }
    }

    private func writerSnapshot() -> (started: Bool, error: Error?) {
        lock.lock()
        defer { lock.unlock() }
        return (didStartWriting, writerStartError)
    }
}

private final class NativeStopController: @unchecked Sendable {
    private let lock = NSLock()
    private var didStop = false
    private var continuation: CheckedContinuation<Void, Never>?

    func wait() async {
        await withCheckedContinuation { continuation in
            lock.lock()
            if didStop {
                lock.unlock()
                continuation.resume()
                return
            }
            self.continuation = continuation
            lock.unlock()
        }
    }

    func stop() {
        lock.lock()
        if didStop {
            lock.unlock()
            return
        }
        didStop = true
        let pending = continuation
        continuation = nil
        lock.unlock()
        pending?.resume()
    }
}

private func waitForNativeDurationOrStop(duration: TimeInterval, stopController: NativeStopController) async -> TimeInterval {
    let started = Date()
    await withTaskGroup(of: Void.self) { group in
        group.addTask {
            try? await Task.sleep(nanoseconds: UInt64(max(1, duration) * 1_000_000_000))
        }
        group.addTask {
            await stopController.wait()
        }
        _ = await group.next()
        group.cancelAll()
    }
    return max(1, Date().timeIntervalSince(started))
}

private func nativeError(_ message: String) -> NSError {
    NSError(domain: "MeetingIntelligenceNativeDesktop", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
}

private func microphoneStatusLabel(_ status: AVAuthorizationStatus) -> String {
    switch status {
    case .authorized:
        return "authorized"
    case .denied:
        return "denied"
    case .restricted:
        return "restricted"
    case .notDetermined:
        return "notDetermined"
    @unknown default:
        return "unknown"
    }
}

private func isNoisyNativeWindow(appName: String, title: String) -> Bool {
    let normalizedTitle = title.lowercased()
    if appName == "Dock" { return true }
    if appName == "Finder" && title.isEmpty { return true }
    if normalizedTitle.contains("backstop") { return true }
    if normalizedTitle.contains("wallpaper") { return true }
    return false
}

private func stringValue(_ value: Any?, fallback: String) -> String {
    if let typed = value as? String { return typed }
    if let typed = value as? NSNumber { return typed.stringValue }
    return fallback
}

private func numberValue(_ value: Any?, fallback: Int) -> Int {
    if let typed = value as? Int { return typed }
    if let typed = value as? NSNumber { return typed.intValue }
    if let typed = value as? String, let intValue = Int(typed) { return intValue }
    return fallback
}

private func isoDate() -> String {
    ISO8601DateFormatter().string(from: Date())
}
