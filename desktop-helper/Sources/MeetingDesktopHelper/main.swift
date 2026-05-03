import AVFoundation
import CoreGraphics
import Foundation
import ScreenCaptureKit

struct HelperOptions {
    var command = "status"
    var duration: TimeInterval = 30
    var title = "Desktop recording"
    var serverURL = "http://127.0.0.1:5217"
    var sourceApp = ""
    var targetType = "display"
    var targetID: UInt32?
    var captureTarget = "Main display"
    var stopFilePath = ""
    var inputPath = ""
    var outputDir = ""
    var maxBytes = 24_000_000
}

@main
struct MeetingDesktopHelper {
    static func main() async {
        do {
            let options = try parseOptions(CommandLine.arguments)
            switch options.command {
            case "status":
                try printStatus()
            case "targets", "list-targets":
                try await printTargets()
            case "record":
                try await record(options: options)
            case "chunk":
                try await chunkRecording(options: options)
            default:
                printUsage()
                Foundation.exit(2)
            }
        } catch {
            fputs("MeetingDesktopHelper error: \(error.localizedDescription)\n", stderr)
            Foundation.exit(1)
        }
    }
}

func parseOptions(_ arguments: [String]) throws -> HelperOptions {
    var options = HelperOptions()
    var index = 1
    if arguments.indices.contains(index), !arguments[index].hasPrefix("--") {
        options.command = arguments[index]
        index += 1
    }

    while index < arguments.count {
        let key = arguments[index]
        let value = arguments.indices.contains(index + 1) ? arguments[index + 1] : ""
        switch key {
        case "--duration":
            options.duration = TimeInterval(value) ?? options.duration
            index += 2
        case "--title":
            options.title = value
            index += 2
        case "--server":
            options.serverURL = value
            index += 2
        case "--source-app":
            options.sourceApp = value
            index += 2
        case "--target-type":
            options.targetType = value
            index += 2
        case "--target-id":
            options.targetID = UInt32(value)
            index += 2
        case "--stop-file":
            options.stopFilePath = value
            index += 2
        case "--input":
            options.inputPath = value
            index += 2
        case "--output-dir":
            options.outputDir = value
            index += 2
        case "--max-bytes":
            options.maxBytes = Int(value) ?? options.maxBytes
            index += 2
        case "--help", "-h":
            printUsage()
            Foundation.exit(0)
        default:
            throw NSError(domain: "MeetingDesktopHelper", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unknown argument \(key)"])
        }
    }
    return options
}

func printUsage() {
    print("""
    Usage:
      MeetingDesktopHelper status
      MeetingDesktopHelper targets
      MeetingDesktopHelper record --duration 30 --title "Zoom test" --target-type display --target-id 1 --server http://127.0.0.1:5217 --stop-file /tmp/meeting-stop
      MeetingDesktopHelper chunk --input artifacts/recordings/example.mp4 --output-dir artifacts/transcription-chunks/example --max-bytes 24000000
    """)
}

func printStatus() throws {
    let microphoneStatus = AVCaptureDevice.authorizationStatus(for: .audio)
    let payload: [String: Any] = [
        "screenRecordingGranted": CGPreflightScreenCaptureAccess(),
        "microphoneStatus": microphoneStatusLabel(microphoneStatus),
        "screenCaptureKitAvailable": true,
        "recordingMode": "display_or_window",
        "notes": "Grant Screen Recording and Microphone in macOS Privacy & Security before recording real meetings."
    ]
    let data = try JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys])
    print(String(decoding: data, as: UTF8.self))
}

func printTargets() async throws {
    guard CGPreflightScreenCaptureAccess() else {
        _ = CGRequestScreenCaptureAccess()
        throw NSError(domain: "MeetingDesktopHelper", code: 10, userInfo: [
            NSLocalizedDescriptionKey: "Screen Recording permission is required before listing windows. Enable it in System Settings > Privacy & Security > Screen & System Audio Recording."
        ])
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
        if isNoisySystemWindow(appName: appName, title: title) { return nil }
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

    let payload: [String: Any] = [
        "displays": displays,
        "windows": Array(windows.prefix(80)),
        "targets": displays + Array(windows.prefix(80))
    ]
    let data = try JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys])
    print(String(decoding: data, as: UTF8.self))
}

func isNoisySystemWindow(appName: String, title: String) -> Bool {
    let normalizedTitle = title.lowercased()
    if appName == "Dock" { return true }
    if appName == "Finder" && title.isEmpty { return true }
    if normalizedTitle.contains("backstop") { return true }
    if normalizedTitle.contains("wallpaper") { return true }
    return false
}

func microphoneStatusLabel(_ status: AVAuthorizationStatus) -> String {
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

func record(options: HelperOptions) async throws {
    if !CGPreflightScreenCaptureAccess() {
        _ = CGRequestScreenCaptureAccess()
        throw NSError(domain: "MeetingDesktopHelper", code: 10, userInfo: [
            NSLocalizedDescriptionKey: "Screen Recording permission is required. Enable it in System Settings > Privacy & Security > Screen & System Audio Recording, then rerun."
        ])
    }

    let microphoneStatus = AVCaptureDevice.authorizationStatus(for: .audio)
    if microphoneStatus == .notDetermined {
        let granted = await AVCaptureDevice.requestAccess(for: .audio)
        if !granted {
            throw NSError(domain: "MeetingDesktopHelper", code: 11, userInfo: [
                NSLocalizedDescriptionKey: "Microphone permission was denied. Enable it in System Settings > Privacy & Security > Microphone."
            ])
        }
    } else if microphoneStatus == .denied || microphoneStatus == .restricted {
        throw NSError(domain: "MeetingDesktopHelper", code: 12, userInfo: [
            NSLocalizedDescriptionKey: "Microphone permission is not available. Enable it in System Settings > Privacy & Security > Microphone."
        ])
    }

    let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
    var options = options
    let target = try selectCaptureTarget(content: content, options: options)
    options.captureTarget = target.label
    if options.sourceApp.isEmpty { options.sourceApp = target.sourceApp }

    let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    let recordingsURL = root.appendingPathComponent("artifacts/recordings", isDirectory: true)
    try FileManager.default.createDirectory(at: recordingsURL, withIntermediateDirectories: true)
    let filename = "\(UUID().uuidString).mp4"
    let outputURL = recordingsURL.appendingPathComponent(filename)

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

    let filter = target.filter
    let output = try RecordingStreamOutput(outputURL: outputURL, width: configuration.width, height: configuration.height)
    let stream = SCStream(filter: filter, configuration: configuration, delegate: output)
    try stream.addStreamOutput(output, type: .screen, sampleHandlerQueue: DispatchQueue(label: "meeting.desktop.video"))
    try stream.addStreamOutput(output, type: .audio, sampleHandlerQueue: DispatchQueue(label: "meeting.desktop.audio"))
    if #available(macOS 15.0, *) {
        try stream.addStreamOutput(output, type: .microphone, sampleHandlerQueue: DispatchQueue(label: "meeting.desktop.microphone"))
    }

    let stopController = StopController()
    defer { stopController.cancel() }

    print("Recording \(Int(options.duration)) seconds from \(options.captureTarget) to \(outputURL.path)")
    try await stream.startCapture()
    let actualDuration = await waitForDurationOrStop(
        duration: options.duration,
        stopController: stopController,
        stopFilePath: options.stopFilePath
    )
    options.duration = actualDuration
    try await stream.stopCapture()
    try await output.finish()
    try await registerRecording(filename: filename, outputURL: outputURL, options: options)
    print("Registered desktop recording: \(filename)")
}

func chunkRecording(options: HelperOptions) async throws {
    guard !options.inputPath.isEmpty else {
        throw NSError(domain: "MeetingDesktopHelper", code: 50, userInfo: [NSLocalizedDescriptionKey: "Provide --input for chunking."])
    }
    guard !options.outputDir.isEmpty else {
        throw NSError(domain: "MeetingDesktopHelper", code: 51, userInfo: [NSLocalizedDescriptionKey: "Provide --output-dir for chunking."])
    }

    let inputURL = URL(fileURLWithPath: options.inputPath)
    let outputURL = URL(fileURLWithPath: options.outputDir, isDirectory: true)
    guard FileManager.default.fileExists(atPath: inputURL.path) else {
        throw NSError(domain: "MeetingDesktopHelper", code: 52, userInfo: [NSLocalizedDescriptionKey: "Input recording was not found."])
    }

    if FileManager.default.fileExists(atPath: outputURL.path) {
        try FileManager.default.removeItem(at: outputURL)
    }
    try FileManager.default.createDirectory(at: outputURL, withIntermediateDirectories: true)

    let sourceSize = try fileSize(at: inputURL)
    let asset = AVURLAsset(url: inputURL)
    let duration = try await asset.load(.duration)
    let durationSeconds = CMTimeGetSeconds(duration)
    guard durationSeconds.isFinite && durationSeconds > 0 else {
        throw NSError(domain: "MeetingDesktopHelper", code: 53, userInfo: [NSLocalizedDescriptionKey: "Recording duration could not be read for chunking."])
    }
    let audioTracks = try await asset.loadTracks(withMediaType: .audio)
    guard !audioTracks.isEmpty else {
        throw NSError(domain: "MeetingDesktopHelper", code: 54, userInfo: [NSLocalizedDescriptionKey: "Recording has no readable audio track for transcription chunking."])
    }

    let safeMaxBytes = max(1_000_000, options.maxBytes)
    var segmentCount = max(1, Int(ceil(durationSeconds / 600.0)))
    var chunks: [[String: Any]] = []

    for _ in 0..<6 {
        try clearDirectory(outputURL)
        chunks = []
        let segmentDuration = max(15.0, durationSeconds / Double(segmentCount))
        var index = 0
        var startSeconds = 0.0

        while startSeconds < durationSeconds - 0.05 {
            let endSeconds = min(durationSeconds, startSeconds + segmentDuration)
            let chunkURL = outputURL.appendingPathComponent(String(format: "chunk-%03d.m4a", index + 1))
            try await exportAudioChunk(
                asset: asset,
                outputURL: chunkURL,
                startSeconds: startSeconds,
                endSeconds: endSeconds
            )
            let bytes = try fileSize(at: chunkURL)
            chunks.append([
                "file": chunkURL.lastPathComponent,
                "path": chunkURL.path,
                "startSeconds": startSeconds,
                "endSeconds": endSeconds,
                "sizeBytes": bytes,
                "mimeType": "audio/mp4"
            ])
            index += 1
            startSeconds = endSeconds
        }

        let largestChunk = chunks.map { $0["sizeBytes"] as? Int ?? 0 }.max() ?? 0
        if largestChunk <= safeMaxBytes || segmentDuration <= 16 {
            break
        }
        segmentCount = max(segmentCount + 1, Int(ceil(Double(segmentCount) * 1.45)))
    }

    let payload: [String: Any] = [
        "input": inputURL.path,
        "outputDir": outputURL.path,
        "durationSeconds": durationSeconds,
        "sourceSizeBytes": sourceSize,
        "maxBytes": safeMaxBytes,
        "chunks": chunks
    ]
    let data = try JSONSerialization.data(withJSONObject: payload, options: [.prettyPrinted, .sortedKeys])
    print(String(decoding: data, as: UTF8.self))
}

func clearDirectory(_ url: URL) throws {
    let contents = try FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: nil)
    for item in contents {
        try FileManager.default.removeItem(at: item)
    }
}

func fileSize(at url: URL) throws -> Int {
    let attributes = try FileManager.default.attributesOfItem(atPath: url.path)
    return attributes[.size] as? Int ?? 0
}

final class ExportSessionBox: @unchecked Sendable {
    let session: AVAssetExportSession

    init(_ session: AVAssetExportSession) {
        self.session = session
    }
}

func exportAudioChunk(asset: AVURLAsset, outputURL: URL, startSeconds: Double, endSeconds: Double) async throws {
    guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else {
        throw NSError(domain: "MeetingDesktopHelper", code: 55, userInfo: [NSLocalizedDescriptionKey: "This recording format cannot be exported into transcription chunks on this Mac."])
    }
    session.outputURL = outputURL
    session.outputFileType = .m4a
    let start = CMTime(seconds: startSeconds, preferredTimescale: 600)
    let end = CMTime(seconds: endSeconds, preferredTimescale: 600)
    session.timeRange = CMTimeRange(start: start, end: end)

    let box = ExportSessionBox(session)
    try await withCheckedThrowingContinuation { continuation in
        box.session.exportAsynchronously {
            switch box.session.status {
            case .completed:
                continuation.resume()
            case .failed:
                continuation.resume(throwing: box.session.error ?? NSError(domain: "MeetingDesktopHelper", code: 56, userInfo: [NSLocalizedDescriptionKey: "Audio chunk export failed."]))
            case .cancelled:
                continuation.resume(throwing: NSError(domain: "MeetingDesktopHelper", code: 57, userInfo: [NSLocalizedDescriptionKey: "Audio chunk export was cancelled."]))
            default:
                continuation.resume(throwing: NSError(domain: "MeetingDesktopHelper", code: 58, userInfo: [NSLocalizedDescriptionKey: "Audio chunk export did not complete."]))
            }
        }
    }
}

final class StopController: @unchecked Sendable {
    private let lock = NSLock()
    private var didStop = false
    private var continuation: CheckedContinuation<Void, Never>?
    private var sources: [DispatchSourceSignal] = []

    init() {
        signal(SIGINT, SIG_IGN)
        signal(SIGTERM, SIG_IGN)
        sources = [SIGINT, SIGTERM].map { signalValue in
            let source = DispatchSource.makeSignalSource(signal: signalValue, queue: DispatchQueue(label: "meeting.desktop.stop.\(signalValue)"))
            source.setEventHandler { [weak self] in
                self?.stop()
            }
            source.resume()
            return source
        }
    }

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

    func cancel() {
        sources.forEach { $0.cancel() }
        sources.removeAll()
    }
}

func waitForDurationOrStop(duration: TimeInterval, stopController: StopController, stopFilePath: String) async -> TimeInterval {
    let started = Date()
    await withTaskGroup(of: Void.self) { group in
        group.addTask {
            try? await Task.sleep(nanoseconds: UInt64(max(1, duration) * 1_000_000_000))
        }
        group.addTask {
            await stopController.wait()
        }
        if !stopFilePath.isEmpty {
            group.addTask {
                while Date().timeIntervalSince(started) < duration {
                    if FileManager.default.fileExists(atPath: stopFilePath) { return }
                    try? await Task.sleep(nanoseconds: 200_000_000)
                }
            }
        }
        _ = await group.next()
        group.cancelAll()
    }
    return max(1, Date().timeIntervalSince(started))
}

struct CaptureTarget {
    let filter: SCContentFilter
    let width: Int
    let height: Int
    let label: String
    let sourceApp: String
}

func selectCaptureTarget(content: SCShareableContent, options: HelperOptions) throws -> CaptureTarget {
    if options.targetType == "window" {
        guard let targetID = options.targetID else {
            throw NSError(domain: "MeetingDesktopHelper", code: 21, userInfo: [NSLocalizedDescriptionKey: "Choose a window before starting window recording."])
        }
        guard let display = content.displays.first else {
            throw NSError(domain: "MeetingDesktopHelper", code: 20, userInfo: [NSLocalizedDescriptionKey: "No display was available to capture."])
        }
        guard let window = content.windows.first(where: { $0.windowID == targetID }) else {
            throw NSError(domain: "MeetingDesktopHelper", code: 22, userInfo: [NSLocalizedDescriptionKey: "The selected window is no longer available. Refresh targets and try again."])
        }
        let appName = window.owningApplication?.applicationName.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let title = window.title?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let label = [appName, title].filter { !$0.isEmpty }.joined(separator: " - ")
        let width = max(640, Int(window.frame.width))
        let height = max(360, Int(window.frame.height))
        return CaptureTarget(
            filter: SCContentFilter(display: display, including: [window]),
            width: width,
            height: height,
            label: label.isEmpty ? "Selected window" : label,
            sourceApp: appName
        )
    }

    let display = options.targetID.flatMap { targetID in
        content.displays.first(where: { $0.displayID == targetID })
    } ?? content.displays.first

    guard let display else {
        throw NSError(domain: "MeetingDesktopHelper", code: 20, userInfo: [NSLocalizedDescriptionKey: "No display was available to capture."])
    }

    return CaptureTarget(
        filter: SCContentFilter(display: display, excludingWindows: []),
        width: max(1280, display.width),
        height: max(720, display.height),
        label: "Display \(display.displayID)",
        sourceApp: "Display"
    )
}

final class RecordingStreamOutput: NSObject, SCStreamOutput, SCStreamDelegate {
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
                writerStartError = writer.error ?? NSError(domain: "MeetingDesktopHelper", code: 32, userInfo: [NSLocalizedDescriptionKey: "The recording writer could not start."])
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
        fputs("ScreenCaptureKit stopped with error: \(error.localizedDescription)\n", stderr)
    }

    private func snapshotWriterStart() -> (started: Bool, error: Error?) {
        lock.lock()
        defer { lock.unlock() }
        return (didStartWriting, writerStartError)
    }

    func finish() async throws {
        let snapshot = snapshotWriterStart()

        if let startError = snapshot.error {
            throw startError
        }
        if !snapshot.started {
            throw NSError(domain: "MeetingDesktopHelper", code: 30, userInfo: [NSLocalizedDescriptionKey: "No capture samples were written. Check Screen Recording permissions and try again."])
        }
        guard writer.status == .writing else {
            let message = writer.error?.localizedDescription ?? "Recording did not enter the writing state."
            throw NSError(domain: "MeetingDesktopHelper", code: 33, userInfo: [NSLocalizedDescriptionKey: message])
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
            throw writer.error ?? NSError(domain: "MeetingDesktopHelper", code: 31, userInfo: [NSLocalizedDescriptionKey: "Recording writer failed."])
        }
    }
}

func registerRecording(filename: String, outputURL: URL, options: HelperOptions) async throws {
    guard let url = URL(string: "\(options.serverURL)/api/desktop/recordings/register") else {
        throw NSError(domain: "MeetingDesktopHelper", code: 40, userInfo: [NSLocalizedDescriptionKey: "Invalid server URL."])
    }
    var payload: [String: Any] = [
        "file": filename,
        "title": options.title,
        "sourceApp": options.sourceApp,
        "captureTarget": options.captureTarget,
        "targetType": options.targetType,
        "mimeType": "video/mp4",
        "durationMs": Int(options.duration * 1000)
    ]
    if let targetID = options.targetID {
        payload["targetId"] = Int(targetID)
    }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "content-type")
    request.httpBody = try JSONSerialization.data(withJSONObject: payload)
    let (data, response) = try await URLSession.shared.data(for: request)
    guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
        let body = String(decoding: data, as: UTF8.self)
        throw NSError(domain: "MeetingDesktopHelper", code: 41, userInfo: [NSLocalizedDescriptionKey: "Local app registration failed: \(body)"])
    }
}
