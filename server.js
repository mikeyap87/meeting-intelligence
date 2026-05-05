import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC_DIR = join(ROOT, "public");
const ASSETS_DIR = join(ROOT, "assets");
const DATA_DIR = join(ROOT, "data");
const RECORDINGS_DIR = join(ROOT, "artifacts", "recordings");
const CONTROL_DIR = join(ROOT, "artifacts", "control");
const TRANSCRIPTION_CHUNKS_DIR = join(ROOT, "artifacts", "transcription-chunks");
const DB_PATH = join(DATA_DIR, "recordings.json");
const DESKTOP_HELPER_DIR = join(ROOT, "desktop-helper");
const MAX_TRANSCRIPTION_BYTES = 25 * 1024 * 1024;
const SAFE_TRANSCRIPTION_CHUNK_BYTES = 22 * 1024 * 1024;
let desktopJob = null;
let desktopChild = null;
const activeTranscriptionJobs = new Set();

loadLocalEnv();

const PORT = Number(process.env.PORT || 5217);
const HOST = process.env.HOST || "127.0.0.1";

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(RECORDINGS_DIR, { recursive: true });
mkdirSync(CONTROL_DIR, { recursive: true });
mkdirSync(TRANSCRIPTION_CHUNKS_DIR, { recursive: true });

function loadLocalEnv() {
  const envPath = join(ROOT, ".env");
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const index = trimmed.indexOf("=");
    const key = trimmed.slice(0, index).trim();
    const raw = trimmed.slice(index + 1).trim();
    if (!key || process.env[key] != null) continue;
    process.env[key] = raw.replace(/^["']|["']$/g, "");
  }
}

function readDb() {
  if (!existsSync(DB_PATH)) return { recordings: [] };
  try {
    const parsed = JSON.parse(readFileSync(DB_PATH, "utf8"));
    const recordings = Array.isArray(parsed.recordings) ? parsed.recordings.map(normalizeRecording) : [];
    return { recordings };
  } catch {
    return { recordings: [] };
  }
}

function writeDb(db) {
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(body);
}

function sendText(res, status, text) {
  res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
  res.end(text);
}

function contentTypeFor(pathname) {
  const ext = extname(pathname);
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".icns") return "image/icns";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".ogg") return "audio/ogg";
  return "application/octet-stream";
}

function serveFile(req, res, filePath) {
  if (!existsSync(filePath)) return sendText(res, 404, "Not found");
  const stat = statSync(filePath);
  res.writeHead(200, {
    "content-type": contentTypeFor(filePath),
    "content-length": stat.size,
    "cache-control": "no-store"
  });
  if (req.method === "HEAD") return res.end();
  createReadStream(filePath).pipe(res);
}

function safeDecode(value, fallback = "") {
  if (!value) return fallback;
  try {
    return decodeURIComponent(value).trim() || fallback;
  } catch {
    return fallback;
  }
}

function extensionFor(mime = "") {
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("mp4") || mime.includes("m4a")) return "mp4";
  if (mime.includes("ogg")) return "ogg";
  return "webm";
}

function mimeForFilename(filename = "") {
  const ext = extname(filename).toLowerCase();
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".ogg") return "audio/ogg";
  return "application/octet-stream";
}

function canChunkMediaFile(filename = "") {
  return [".mp3", ".mp4", ".m4a", ".wav", ".mov"].includes(extname(filename).toLowerCase());
}

function sourceTypeFor(value, fallback = "browser") {
  return ["browser", "upload", "desktop"].includes(value) ? value : fallback;
}

function normalizeRecording(recording) {
  const sourceType = sourceTypeFor(recording.sourceType, recording.sourceLabel === "Local self-test" ? "browser" : "browser");
  return {
    ...recording,
    sourceType,
    sourceApp: recording.sourceApp || "",
    captureTarget: recording.captureTarget || "",
    targetType: recording.targetType || "",
    targetId: recording.targetId || "",
    archived: Boolean(recording.archived),
    transcriptionStatus: recording.transcriptionStatus || (recording.transcriptSegments?.length ? "ready" : "none"),
    transcriptionMode: recording.transcriptionMode || "",
    transcriptionChunkCount: Number(recording.transcriptionChunkCount || 0),
    transcribedAt: recording.transcribedAt || "",
    transcriptionJob: coerceTranscriptionJob(recording.transcriptionJob, recording.transcriptionStatus === "ready" ? "ready" : "idle"),
    structuredNotes: coerceStructuredNotes(recording.structuredNotes),
    failureReason: recording.failureReason || "",
    chats: Array.isArray(recording.chats) ? recording.chats : []
  };
}

function parseJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) {
        reject(new Error("Request too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function defaultStructuredNotes() {
  return {
    summary: "",
    decisions: [],
    actionItems: [],
    followUps: [],
    questions: []
  };
}

function defaultTranscriptionJob(status = "idle") {
  return {
    status,
    currentChunk: 0,
    totalChunks: 0,
    message: "",
    failureReason: "",
    startedAt: "",
    finishedAt: ""
  };
}

function coerceTranscriptionJob(value, fallbackStatus = "idle") {
  const base = defaultTranscriptionJob(fallbackStatus);
  if (!value || typeof value !== "object") return base;
  return {
    status: String(value.status || fallbackStatus),
    currentChunk: Number(value.currentChunk || 0),
    totalChunks: Number(value.totalChunks || 0),
    message: String(value.message || ""),
    failureReason: String(value.failureReason || ""),
    startedAt: String(value.startedAt || ""),
    finishedAt: String(value.finishedAt || "")
  };
}

function noteItemText(item) {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return "";
  const timestamp = item.timestamp || item.time || item.start || "";
  const text = item.text || item.item || item.task || item.decision || item.question || item.followUp || "";
  const owner = item.owner || item.assignee || "";
  const parts = [];
  if (timestamp) parts.push(`[${timestamp}]`);
  if (text) parts.push(String(text));
  if (owner) parts.push(`Owner: ${owner}`);
  return parts.join(" ");
}

function coerceStructuredNotes(value) {
  const base = defaultStructuredNotes();
  if (!value || typeof value !== "object") return base;
  return {
    summary: String(value.summary || ""),
    decisions: Array.isArray(value.decisions) ? value.decisions.map(noteItemText).filter(Boolean).slice(0, 12) : [],
    actionItems: Array.isArray(value.actionItems) ? value.actionItems.map(noteItemText).filter(Boolean).slice(0, 12) : [],
    followUps: Array.isArray(value.followUps) ? value.followUps.map(noteItemText).filter(Boolean).slice(0, 12) : [],
    questions: Array.isArray(value.questions) ? value.questions.map(noteItemText).filter(Boolean).slice(0, 12) : []
  };
}

function formatStructuredNotes(notes) {
  const safe = coerceStructuredNotes(notes);
  const sections = [];
  if (safe.summary) sections.push(`Summary\n${safe.summary}`);
  if (safe.decisions.length) sections.push(`Decisions\n${safe.decisions.map((item) => `- ${item}`).join("\n")}`);
  if (safe.actionItems.length) sections.push(`Action items\n${safe.actionItems.map((item) => `- ${item}`).join("\n")}`);
  if (safe.followUps.length) sections.push(`Follow-ups\n${safe.followUps.map((item) => `- ${item}`).join("\n")}`);
  if (safe.questions.length) sections.push(`Open questions\n${safe.questions.map((item) => `- ${item}`).join("\n")}`);
  return sections.join("\n\n");
}

function toTranscriptSegments(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) return [];
  return lines.map((line, index) => {
    const match = line.match(/^\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*(.+)$/);
    if (match) {
      const hours = match[3] ? Number(match[1]) : 0;
      const minutes = match[3] ? Number(match[2]) : Number(match[1]);
      const seconds = match[3] ? Number(match[3]) : Number(match[2]);
      return { start: hours * 3600 + minutes * 60 + seconds, text: match[4] };
    }
    return { start: index * 20, text: line };
  });
}

function transcriptTextFromOpenAi(data) {
  if (typeof data?.text === "string" && data.text.trim()) return data.text.trim();
  if (Array.isArray(data?.segments)) {
    return data.segments
      .map((segment) => `[${formatTime(segment.start || 0)}] ${String(segment.text || "").trim()}`)
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function answerFromTranscript(recording, question) {
  const q = String(question || "").trim();
  const segments = recording.transcriptSegments || [];
  if (!q) return "Ask me what happened in the meeting, what the action items are, or where a topic came up.";
  if (!segments.length) {
    return "I do not have a transcript yet. Paste or import one in the transcript panel, then I can summarize, extract action items, and find moments by timestamp.";
  }

  const full = segments.map((segment) => segment.text).join(" ");
  const lowered = q.toLowerCase();
  const sentences = full.split(/(?<=[.!?])\s+/).filter(Boolean);

  if (lowered.includes("summary") || lowered.includes("summarize") || lowered.includes("about")) {
    const sample = sentences.slice(0, 4).join(" ");
    return `Summary draft: ${sample || full.slice(0, 500)}\n\nBest next step: review the transcript and mark decisions or follow-ups that need owners.`;
  }

  if (lowered.includes("action") || lowered.includes("todo") || lowered.includes("follow")) {
    const actionLines = segments
      .filter((segment) => /\b(need to|should|follow up|send|book|schedule|next|todo|action|decide|review)\b/i.test(segment.text))
      .slice(0, 8)
      .map((segment) => `- [${formatTime(segment.start)}] ${segment.text}`);
    return actionLines.length
      ? `Likely action items:\n${actionLines.join("\n")}`
      : "I did not find obvious action-item language yet. Try asking about a specific person, topic, or decision.";
  }

  const terms = lowered
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((term) => term.length > 3)
    .slice(0, 8);
  const hits = segments
    .filter((segment) => terms.some((term) => segment.text.toLowerCase().includes(term)))
    .slice(0, 8)
    .map((segment) => `- [${formatTime(segment.start)}] ${segment.text}`);

  if (hits.length) return `I found these relevant moments:\n${hits.join("\n")}`;
  return "I could not find that topic in the transcript. Try a broader word or paste a fuller transcript.";
}

function transcriptForPrompt(recording) {
  return (recording.transcriptSegments || [])
    .map((segment) => `[${formatTime(segment.start)}] ${segment.text}`)
    .join("\n")
    .slice(0, 28_000);
}

async function callOpenAiChat(messages, { responseFormat = null } = {}) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const error = new Error("OPENAI_API_KEY is not configured. Add it to local .env before running AI meeting intelligence.");
    error.statusCode = 409;
    throw error;
  }

  const body = {
    model: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
    temperature: 0.2,
    messages
  };
  if (responseFormat) body.response_format = responseFormat;

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const payloadText = await response.text();
  let payload = null;
  try {
    payload = payloadText ? JSON.parse(payloadText) : null;
  } catch {
    payload = null;
  }
  if (!response.ok) {
    const message = payload?.error?.message || payloadText || `OpenAI chat failed with ${response.status}`;
    const error = new Error(message);
    error.statusCode = response.status;
    throw error;
  }
  return payload?.choices?.[0]?.message?.content || "";
}

async function generateStructuredNotes(recording) {
  const transcript = transcriptForPrompt(recording);
  if (!transcript) {
    const error = new Error("A transcript is required before generating meeting notes.");
    error.statusCode = 409;
    throw error;
  }

  const content = await callOpenAiChat([
    {
      role: "system",
      content: "You turn meeting transcripts into concise operator-ready notes. Return only valid JSON with keys summary, decisions, actionItems, followUps, and questions. Each list item should include a timestamp when the transcript provides one."
    },
    {
      role: "user",
      content: `Meeting title: ${recording.title}\nTranscript:\n${transcript}`
    }
  ], { responseFormat: { type: "json_object" } });

  try {
    return coerceStructuredNotes(JSON.parse(content));
  } catch {
    return coerceStructuredNotes({ summary: content });
  }
}

async function answerWithOpenAi(recording, question) {
  const transcript = transcriptForPrompt(recording);
  if (!transcript) return answerFromTranscript(recording, question);
  const structuredNotes = recording.structuredNotes ? formatStructuredNotes(recording.structuredNotes) : "";
  const answer = await callOpenAiChat([
    {
      role: "system",
      content: "Answer questions about one meeting transcript. Be concise, practical, and include timestamps when useful. If the answer is not in the transcript, say that clearly."
    },
    {
      role: "user",
      content: `Meeting title: ${recording.title}\nKnown notes:\n${structuredNotes || "None yet."}\nTranscript:\n${transcript}\n\nQuestion: ${question}`
    }
  ]);
  return answer.trim() || answerFromTranscript(recording, question);
}

function createRecordingRecord({ title, sourceLabel, durationMs, sizeBytes, mimeType, file, sourceType, sourceApp, captureTarget, targetType, targetId }) {
  return {
    id: randomUUID(),
    title,
    sourceLabel,
    sourceType,
    sourceApp: sourceApp || "",
    captureTarget: captureTarget || "",
    targetType: targetType || "",
    targetId: targetId || "",
    archived: false,
    createdAt: new Date().toISOString(),
    durationMs: Number(durationMs || 0),
    sizeBytes,
    mimeType,
    file,
    status: "recorded",
    transcriptionStatus: "none",
    transcriptText: "",
    transcriptSegments: [],
    structuredNotes: defaultStructuredNotes(),
    notes: "Transcript not imported yet.",
    failureReason: "",
    chats: []
  };
}

async function handleUpload(req, res, url) {
  const mime = req.headers["content-type"] || "video/webm";
  const id = randomUUID();
  const ext = extensionFor(mime);
  const title = safeDecode(url.searchParams.get("title"), `Meeting ${new Date().toLocaleString()}`);
  const sourceLabel = safeDecode(url.searchParams.get("sourceLabel"), "Screen recording");
  const sourceType = sourceTypeFor(url.searchParams.get("sourceType"), "browser");
  const sourceApp = safeDecode(url.searchParams.get("sourceApp"), "");
  const filename = `${id}.${ext}`;
  const tempPath = join(RECORDINGS_DIR, `${filename}.part`);
  const finalPath = join(RECORDINGS_DIR, filename);
  const out = createWriteStream(tempPath);
  let bytes = 0;

  req.on("data", (chunk) => {
    bytes += chunk.length;
  });
  req.pipe(out);

  out.on("finish", () => {
    renameSync(tempPath, finalPath);
    const db = readDb();
    const recording = createRecordingRecord({
      title,
      sourceLabel,
      durationMs: Number(url.searchParams.get("durationMs") || 0),
      sizeBytes: bytes,
      mimeType: mime,
      file: filename,
      sourceType,
      sourceApp
    });
    db.recordings.unshift(recording);
    writeDb(db);
    sendJson(res, 201, { recording });
  });

  out.on("error", (error) => sendJson(res, 500, { error: error.message }));
}

function getRecording(id) {
  const db = readDb();
  return { db, recording: db.recordings.find((item) => item.id === id) };
}

function updateRecordingState(id, update) {
  const db = readDb();
  const recording = db.recordings.find((item) => item.id === id);
  if (!recording) return null;
  update(recording, db);
  writeDb(db);
  return normalizeRecording(recording);
}

function updateTranscriptionJob(id, patch = {}, recordingPatch = {}) {
  return updateRecordingState(id, (recording) => {
    recording.transcriptionJob = {
      ...defaultTranscriptionJob(),
      ...coerceTranscriptionJob(recording.transcriptionJob, recording.transcriptionStatus === "ready" ? "ready" : "idle"),
      ...patch
    };
    Object.assign(recording, recordingPatch);
  });
}

function settingsStatus() {
  return {
    openai: {
      configured: Boolean(process.env.OPENAI_API_KEY),
      transcriptionModel: process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-mini-transcribe",
      chatModel: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
      transcriptionLimitBytes: MAX_TRANSCRIPTION_BYTES,
      chunkingEnabled: process.platform === "darwin" && existsSync(join(DESKTOP_HELPER_DIR, "Package.swift")),
      chunkMaxBytes: SAFE_TRANSCRIPTION_CHUNK_BYTES
    },
    storage: {
      privacyMode: "local",
      recordingsDir: RECORDINGS_DIR,
      databasePath: DB_PATH
    },
    desktopHelper: {
      platform: process.platform,
      packageExists: existsSync(join(DESKTOP_HELPER_DIR, "Package.swift")),
      ready: process.platform === "darwin" && existsSync(join(DESKTOP_HELPER_DIR, "Package.swift")),
      activeHelperPath: desktopHelperBinaryPath(),
      packagedHelperPath: process.env.MEETING_DESKTOP_HELPER_PATH || "",
      command: "./script/build_and_run.sh record --duration 30 --title \"Desktop test\"",
      job: desktopJob
    },
    macApp: {
      bundleExists: existsSync(join(ROOT, "dist", "Meeting Intelligence.app", "Contents", "MacOS", "Meeting Intelligence")),
      bundlePath: join(ROOT, "dist", "Meeting Intelligence.app"),
      packageCommand: "./script/package_mac_app.sh",
      signing: "local-ad-hoc"
    }
  };
}

function desktopHelperBinaryPath() {
  const candidates = [
    process.env.MEETING_DESKTOP_HELPER_PATH || "",
    join(ROOT, ".swiftpm-build", "arm64-apple-macosx", "debug", "MeetingDesktopHelper"),
    join(ROOT, "desktop-helper", ".build", "arm64-apple-macosx", "debug", "MeetingDesktopHelper")
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || "";
}

function desktopHelperCommand(args) {
  const binaryPath = desktopHelperBinaryPath();
  if (binaryPath) {
    return {
      command: binaryPath,
      args
    };
  }

  const scriptPath = join(ROOT, "script", "build_and_run.sh");
  return {
    command: scriptPath,
    args
  };
}

function runDesktopHelperJson(args) {
  return new Promise((resolve, reject) => {
    const helper = desktopHelperCommand(args);
    if (!existsSync(helper.command)) {
      const error = new Error("Desktop helper executable is missing. Rebuild the helper before recording.");
      error.statusCode = 404;
      reject(error);
      return;
    }

    const child = spawn(helper.command, helper.args, {
      cwd: ROOT,
      env: process.env
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk || "");
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk || "");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        const error = new Error(stderr.trim() || stdout.trim() || "Desktop helper command failed.");
        error.statusCode = 500;
        reject(error);
        return;
      }
      const jsonStart = stdout.indexOf("{");
      const jsonText = jsonStart >= 0 ? stdout.slice(jsonStart) : stdout;
      try {
        resolve(JSON.parse(jsonText));
      } catch {
        const error = new Error("Desktop helper returned unreadable target data.");
        error.statusCode = 502;
        reject(error);
      }
    });
  });
}

function runDesktopHelperRaw(args) {
  return new Promise((resolve, reject) => {
    const helper = desktopHelperCommand(args);
    if (!existsSync(helper.command)) {
      const error = new Error("Desktop helper executable is missing. Rebuild the helper before recording.");
      error.statusCode = 404;
      reject(error);
      return;
    }

    const child = spawn(helper.command, helper.args, {
      cwd: ROOT,
      env: process.env
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk || "");
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk || "");
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        const error = new Error(stderr.trim() || stdout.trim() || "Desktop helper command failed.");
        error.statusCode = 500;
        reject(error);
        return;
      }
      resolve(stdout);
    });
  });
}

async function createTranscriptionChunks(recording, filePath, onProgress = () => {}) {
  if (process.platform !== "darwin") {
    const error = new Error("Long-recording chunking currently requires macOS AVFoundation.");
    error.statusCode = 501;
    throw error;
  }
  if (!canChunkMediaFile(recording.file || filePath)) {
    const error = new Error("Long transcription chunking supports MP4, M4A, MP3, WAV, and MOV files. For long recordings, use the Desktop helper or upload one of those formats.");
    error.statusCode = 415;
    throw error;
  }
  const chunkDir = join(TRANSCRIPTION_CHUNKS_DIR, recording.id);
  onProgress({
    status: "chunking",
    message: "Splitting the recording into local audio chunks...",
    currentChunk: 0,
    totalChunks: 0
  });
  const stdout = await runDesktopHelperRaw([
    "chunk",
    "--input",
    filePath,
    "--output-dir",
    chunkDir,
    "--max-bytes",
    String(SAFE_TRANSCRIPTION_CHUNK_BYTES)
  ]);
  const jsonStart = stdout.indexOf("{");
  const payload = JSON.parse(jsonStart >= 0 ? stdout.slice(jsonStart) : stdout);
  const chunks = Array.isArray(payload.chunks) ? payload.chunks : [];
  if (!chunks.length) {
    const error = new Error("The recording could not be split into transcription chunks.");
    error.statusCode = 502;
    throw error;
  }
  const oversized = chunks.find((chunk) => Number(chunk.sizeBytes || 0) > MAX_TRANSCRIPTION_BYTES);
  if (oversized) {
    const error = new Error("A generated transcription chunk is still larger than OpenAI's upload limit.");
    error.statusCode = 413;
    throw error;
  }
  return chunks;
}

function startDesktopRecordingJob({ title, duration, sourceApp, targetType, targetId, captureTarget }) {
  if (desktopJob?.status === "running") {
    const error = new Error("Desktop helper is already recording.");
    error.statusCode = 409;
    throw error;
  }

  const helper = desktopHelperCommand(["record"]);
  if (!existsSync(helper.command)) {
    const error = new Error("Desktop helper executable is missing. Rebuild the helper before recording.");
    error.statusCode = 404;
    throw error;
  }

  desktopJob = {
    id: randomUUID(),
    status: "running",
    title,
    duration,
    sourceApp,
    targetType,
    targetId,
    captureTarget,
    startedAt: new Date().toISOString(),
    finishedAt: "",
    exitCode: null,
    logs: []
  };
  const stopFile = join(CONTROL_DIR, `${desktopJob.id}.stop`);
  desktopJob.stopFile = stopFile;
  if (existsSync(stopFile)) unlinkSync(stopFile);

  const args = [
    ...helper.args,
    "--duration",
    String(duration),
    "--title",
    title,
    "--source-app",
    sourceApp || "",
    "--target-type",
    targetType || "display",
    "--stop-file",
    stopFile
  ];
  if (targetId) {
    args.push("--target-id", String(targetId));
  }

  const child = spawn(helper.command, args, {
    cwd: ROOT,
    env: process.env
  });
  desktopChild = child;
  const appendLog = (chunk) => {
    const text = String(chunk || "").trim();
    if (!text || !desktopJob) return;
    desktopJob.logs.push(text);
    desktopJob.logs = desktopJob.logs.slice(-12);
  };

  child.stdout.on("data", appendLog);
  child.stderr.on("data", appendLog);
  child.on("close", (code) => {
    if (!desktopJob) return;
    desktopJob.status = code === 0 ? "completed" : "failed";
    desktopJob.exitCode = code;
    desktopJob.finishedAt = new Date().toISOString();
    if (desktopJob.stopFile && existsSync(desktopJob.stopFile)) unlinkSync(desktopJob.stopFile);
    desktopChild = null;
  });
  child.on("error", (error) => {
    if (!desktopJob) return;
    desktopJob.status = "failed";
    desktopJob.exitCode = -1;
    desktopJob.finishedAt = new Date().toISOString();
    appendLog(error.message);
    if (desktopJob.stopFile && existsSync(desktopJob.stopFile)) unlinkSync(desktopJob.stopFile);
    desktopChild = null;
  });

  return desktopJob;
}

function desktopJobResponse() {
  if (!desktopJob) return null;
  const { stopFile, ...job } = desktopJob;
  return job;
}

function stopDesktopRecordingJob() {
  if (!desktopChild || !["running", "stopping"].includes(desktopJob?.status)) {
    const error = new Error("No desktop helper recording is running.");
    error.statusCode = 409;
    throw error;
  }
  if (desktopJob.status !== "stopping") {
    desktopJob.status = "stopping";
    desktopJob.logs.push("Stop requested from dashboard. Finalizing local recording...");
    if (desktopJob.stopFile) writeFileSync(desktopJob.stopFile, new Date().toISOString());
    desktopChild.kill("SIGTERM");
  }
  return desktopJob;
}

async function transcribeRecording(recording, onProgress = () => {}) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    const error = new Error("OPENAI_API_KEY is not configured. Add it to local .env before running automatic transcription.");
    error.statusCode = 409;
    throw error;
  }

  const filePath = join(RECORDINGS_DIR, recording.file);
  if (!existsSync(filePath)) {
    const error = new Error("Recording file is missing from local storage.");
    error.statusCode = 404;
    throw error;
  }

  const size = statSync(filePath).size;
  if (size <= MAX_TRANSCRIPTION_BYTES) {
    onProgress({
      status: "transcribing",
      message: "Sending the recording to OpenAI for transcription...",
      currentChunk: 1,
      totalChunks: 1
    });
    const transcript = await transcribeFileWithOpenAi({
      apiKey,
      filePath,
      filename: recording.file,
      mimeType: recording.mimeType || "video/webm"
    });
    return { transcript, chunkCount: 1, mode: "direct" };
  }

  const chunks = await createTranscriptionChunks(recording, filePath, onProgress);
  const parts = [];
  for (const [index, chunk] of chunks.entries()) {
    const chunkPath = String(chunk.path || "");
    if (!chunkPath || !existsSync(chunkPath)) {
      const error = new Error("A generated transcription chunk is missing from local storage.");
      error.statusCode = 502;
      throw error;
    }
    onProgress({
      status: "transcribing",
      message: `Transcribing chunk ${index + 1} of ${chunks.length}...`,
      currentChunk: index + 1,
      totalChunks: chunks.length
    });
    const text = await transcribeFileWithOpenAi({
      apiKey,
      filePath: chunkPath,
      filename: String(chunk.file || `chunk-${index + 1}.m4a`),
      mimeType: String(chunk.mimeType || "audio/mp4"),
      prompt: index > 0 ? "Continue transcribing the same meeting. Preserve context and do not repeat previous sections." : ""
    });
    const offset = Number(chunk.startSeconds || 0);
    parts.push(offsetTranscript(text, offset));
  }
  return {
    transcript: parts.filter(Boolean).join("\n").trim(),
    chunkCount: chunks.length,
    mode: "chunked"
  };
}

async function transcribeFileWithOpenAi({ apiKey, filePath, filename, mimeType, prompt = "" }) {
  const model = process.env.OPENAI_TRANSCRIPTION_MODEL || "gpt-4o-mini-transcribe";
  const bytes = readFileSync(filePath);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mimeType }), filename);
  form.append("model", model);
  form.append("language", process.env.OPENAI_TRANSCRIPTION_LANGUAGE || "en");
  form.append("temperature", "0");
  form.append("response_format", model === "whisper-1" ? "verbose_json" : "json");
  if (model === "whisper-1") form.append("timestamp_granularities[]", "segment");
  if (prompt && model !== "gpt-4o-transcribe-diarize") form.append("prompt", prompt);

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });
  const payloadText = await response.text();
  let payload = null;
  try {
    payload = payloadText ? JSON.parse(payloadText) : null;
  } catch {
    payload = { text: payloadText };
  }
  if (!response.ok) {
    const message = payload?.error?.message || payloadText || `OpenAI transcription failed with ${response.status}`;
    const error = new Error(message);
    error.statusCode = response.status;
    throw error;
  }

  const transcript = transcriptTextFromOpenAi(payload);
  if (!transcript) {
    const error = new Error("Transcription completed but no text was returned.");
    error.statusCode = 502;
    throw error;
  }
  return transcript;
}

function offsetTranscript(text, offsetSeconds) {
  if (!offsetSeconds) return text;
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((line, index) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      const match = trimmed.match(/^\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*(.+)$/);
      if (match) {
        const hours = match[3] ? Number(match[1]) : 0;
        const minutes = match[3] ? Number(match[2]) : Number(match[1]);
        const seconds = match[3] ? Number(match[3]) : Number(match[2]);
        return `[${formatTime(offsetSeconds + hours * 3600 + minutes * 60 + seconds)}] ${match[4]}`;
      }
      return `[${formatTime(offsetSeconds + index * 20)}] ${trimmed}`;
    })
    .filter(Boolean);
  return lines.join("\n");
}

async function runTranscriptionJob(recordingId) {
  if (activeTranscriptionJobs.has(recordingId)) return;
  activeTranscriptionJobs.add(recordingId);
  const startedAt = new Date().toISOString();
  updateTranscriptionJob(
    recordingId,
    {
      status: "preparing",
      currentChunk: 0,
      totalChunks: 0,
      message: "Preparing the selected recording...",
      failureReason: "",
      startedAt,
      finishedAt: ""
    },
    {
      status: "transcribing",
      transcriptionStatus: "transcribing",
      failureReason: ""
    }
  );

  try {
    const fresh = getRecording(recordingId).recording;
    if (!fresh) throw new Error("Recording not found.");
    const transcriptionResult = await transcribeRecording(fresh, (patch) => {
      updateTranscriptionJob(recordingId, patch);
    });
    updateTranscriptionJob(
      recordingId,
      {
        status: "generating_notes",
        message: "Generating meeting notes from the transcript...",
        currentChunk: transcriptionResult.chunkCount,
        totalChunks: transcriptionResult.chunkCount
      }
    );

    const withTranscript = updateRecordingState(recordingId, (recording) => {
      recording.transcriptText = transcriptionResult.transcript;
      recording.transcriptSegments = toTranscriptSegments(transcriptionResult.transcript);
      recording.status = "ready";
      recording.transcriptionStatus = "ready";
      recording.transcriptionMode = transcriptionResult.mode;
      recording.transcriptionChunkCount = transcriptionResult.chunkCount;
      recording.transcribedAt = new Date().toISOString();
      recording.notes = answerFromTranscript(recording, "summary");
      recording.failureReason = "";
    });

    try {
      const notes = await generateStructuredNotes(withTranscript);
      updateRecordingState(recordingId, (recording) => {
        recording.structuredNotes = notes;
        recording.notes = formatStructuredNotes(notes) || recording.notes;
        recording.failureReason = "";
      });
    } catch (notesError) {
      updateRecordingState(recordingId, (recording) => {
        recording.failureReason = `Transcribed successfully, but notes generation failed: ${notesError.message}`;
      });
    }

    updateTranscriptionJob(recordingId, {
      status: "ready",
      message: "Transcription and notes are ready.",
      finishedAt: new Date().toISOString(),
      failureReason: ""
    });
  } catch (error) {
    updateTranscriptionJob(
      recordingId,
      {
        status: "failed",
        message: "Transcription failed.",
        failureReason: error.message,
        finishedAt: new Date().toISOString()
      },
      {
        status: "recorded",
        transcriptionStatus: "failed",
        failureReason: error.message
      }
    );
  } finally {
    activeTranscriptionJobs.delete(recordingId);
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const pathname = url.pathname;

  try {
    if (req.method === "GET" && pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, project: "meeting-intelligence" });
    }

    if (req.method === "GET" && pathname === "/api/settings/status") {
      return sendJson(res, 200, settingsStatus());
    }

    if (req.method === "GET" && pathname === "/api/desktop/record/status") {
      return sendJson(res, 200, { job: desktopJobResponse() });
    }

    if (req.method === "GET" && pathname === "/api/desktop/permissions") {
      try {
        return sendJson(res, 200, await runDesktopHelperJson(["status"]));
      } catch (error) {
        return sendJson(res, error.statusCode || 500, {
          screenRecordingGranted: false,
          microphoneStatus: "unknown",
          error: error.message
        });
      }
    }

    if (req.method === "POST" && pathname === "/api/desktop/record/stop") {
      try {
        stopDesktopRecordingJob();
        return sendJson(res, 202, { job: desktopJobResponse() });
      } catch (error) {
        return sendJson(res, error.statusCode || 500, { error: error.message, job: desktopJobResponse() });
      }
    }

    if (req.method === "GET" && pathname === "/api/desktop/targets") {
      try {
        return sendJson(res, 200, await runDesktopHelperJson(["targets"]));
      } catch (error) {
        return sendJson(res, error.statusCode || 500, { error: error.message, targets: [], displays: [], windows: [] });
      }
    }

    if (req.method === "POST" && pathname === "/api/desktop/record/start") {
      const body = await parseJson(req);
      const duration = Math.min(21600, Math.max(60, Number(body.duration || 7200)));
      const title = String(body.title || `Desktop test ${new Date().toLocaleString()}`).slice(0, 120);
      const sourceApp = String(body.sourceApp || "").slice(0, 80);
      const targetType = ["display", "window"].includes(body.targetType) ? body.targetType : "display";
      const targetId = body.targetId ? String(body.targetId).slice(0, 40) : "";
      const captureTarget = String(body.captureTarget || "").slice(0, 160);
      try {
        startDesktopRecordingJob({ title, duration, sourceApp, targetType, targetId, captureTarget });
        return sendJson(res, 202, { job: desktopJobResponse() });
      } catch (error) {
        return sendJson(res, error.statusCode || 500, { error: error.message, job: desktopJobResponse() });
      }
    }

    if (req.method === "GET" && pathname === "/api/recordings") {
      return sendJson(res, 200, { recordings: readDb().recordings });
    }

    if (req.method === "POST" && pathname === "/api/recordings/upload") {
      return handleUpload(req, res, url);
    }

    const recordingMatch = pathname.match(/^\/api\/recordings\/([^/]+)$/);
    if (recordingMatch) {
      const { db, recording } = getRecording(recordingMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });

      if (req.method === "PATCH") {
        const body = await parseJson(req);
        if (body.title != null) recording.title = String(body.title).trim().slice(0, 140) || recording.title;
        if (body.archived != null) recording.archived = Boolean(body.archived);
        writeDb(db);
        return sendJson(res, 200, { recording });
      }

      if (req.method === "DELETE") {
        const filePath = join(RECORDINGS_DIR, recording.file);
        if (existsSync(filePath)) unlinkSync(filePath);
        db.recordings = db.recordings.filter((item) => item.id !== recording.id);
        writeDb(db);
        return sendJson(res, 200, { ok: true });
      }
    }

    const transcriptMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/transcript$/);
    if (req.method === "POST" && transcriptMatch) {
      const { db, recording } = getRecording(transcriptMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      const body = await parseJson(req);
      recording.transcriptText = String(body.transcript || "");
      recording.transcriptSegments = toTranscriptSegments(recording.transcriptText);
      recording.status = recording.transcriptSegments.length ? "ready" : "recorded";
      recording.transcriptionStatus = recording.transcriptSegments.length ? "ready" : "none";
      recording.structuredNotes = defaultStructuredNotes();
      recording.notes = recording.transcriptSegments.length ? answerFromTranscript(recording, "summary") : "Transcript not imported yet.";
      writeDb(db);
      return sendJson(res, 200, { recording });
    }

    const notesMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/notes\/generate$/);
    if (req.method === "POST" && notesMatch) {
      const { db, recording } = getRecording(notesMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      try {
        recording.structuredNotes = await generateStructuredNotes(recording);
        recording.notes = formatStructuredNotes(recording.structuredNotes) || answerFromTranscript(recording, "summary");
        recording.failureReason = "";
        writeDb(db);
        return sendJson(res, 200, { recording });
      } catch (error) {
        recording.failureReason = error.message;
        writeDb(db);
        return sendJson(res, error.statusCode || 500, { error: error.message, recording });
      }
    }

    if (req.method === "POST" && pathname === "/api/desktop/recordings/register") {
      const body = await parseJson(req);
      const file = basename(String(body.file || body.filename || ""));
      if (!file) return sendJson(res, 400, { error: "Desktop helper must provide a recording file name." });
      const filePath = join(RECORDINGS_DIR, file);
      if (!existsSync(filePath)) return sendJson(res, 404, { error: "Desktop helper recording file was not found in local recordings storage." });
      const stat = statSync(filePath);
      const db = readDb();
      const recording = createRecordingRecord({
        title: String(body.title || `Desktop recording ${new Date().toLocaleString()}`),
        sourceLabel: "Desktop helper",
        durationMs: Number(body.durationMs || 0),
        sizeBytes: stat.size,
        mimeType: String(body.mimeType || mimeForFilename(file)),
        file,
        sourceType: "desktop",
        sourceApp: String(body.sourceApp || ""),
        captureTarget: String(body.captureTarget || ""),
        targetType: String(body.targetType || ""),
        targetId: body.targetId ? String(body.targetId) : ""
      });
      db.recordings.unshift(recording);
      writeDb(db);
      return sendJson(res, 201, { recording });
    }

    const transcribeMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/transcribe$/);
    if (req.method === "POST" && transcribeMatch) {
      const { db, recording } = getRecording(transcribeMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      const job = coerceTranscriptionJob(recording.transcriptionJob, recording.transcriptionStatus === "ready" ? "ready" : "idle");
      if (["preparing", "chunking", "transcribing", "generating_notes"].includes(job.status) && activeTranscriptionJobs.has(recording.id)) {
        return sendJson(res, 202, { recording, job });
      }
      const updated = updateTranscriptionJob(recording.id, {
        status: "preparing",
        currentChunk: 0,
        totalChunks: 0,
        message: "Preparing the selected recording...",
        failureReason: "",
        startedAt: new Date().toISOString(),
        finishedAt: ""
      }, {
        status: "transcribing",
        transcriptionStatus: "transcribing",
        failureReason: ""
      });
      setTimeout(() => {
        void runTranscriptionJob(recording.id);
      }, 0);
      return sendJson(res, 202, { recording: updated, job: updated.transcriptionJob });
    }

    const transcribeStatusMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/transcribe\/status$/);
    if (req.method === "GET" && transcribeStatusMatch) {
      const { recording } = getRecording(transcribeStatusMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      let normalized = normalizeRecording(recording);
      if (["preparing", "chunking", "transcribing", "generating_notes"].includes(normalized.transcriptionJob.status) && !activeTranscriptionJobs.has(normalized.id)) {
        normalized = updateTranscriptionJob(
          normalized.id,
          {
            status: "failed",
            message: "Transcription was interrupted before it finished.",
            failureReason: "The local server restarted or the job was interrupted. Click Retry transcription to run it again.",
            finishedAt: new Date().toISOString()
          },
          {
            status: "recorded",
            transcriptionStatus: "failed",
            failureReason: "The local server restarted or the job was interrupted. Click Retry transcription to run it again."
          }
        );
      }
      return sendJson(res, 200, { recording: normalized, job: normalized.transcriptionJob });
    }

    const chatMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/chat$/);
    if (req.method === "POST" && chatMatch) {
      const { db, recording } = getRecording(chatMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      const body = await parseJson(req);
      const question = String(body.question || "");
      let answer = "";
      try {
        answer = await answerWithOpenAi(recording, question);
        recording.failureReason = "";
      } catch (error) {
        answer = answerFromTranscript(recording, question);
        recording.failureReason = `AI chat unavailable, used local fallback: ${error.message}`;
      }
      recording.chats = recording.chats || [];
      recording.chats.push({ role: "user", content: question, createdAt: new Date().toISOString() });
      recording.chats.push({ role: "assistant", content: answer, createdAt: new Date().toISOString() });
      writeDb(db);
      return sendJson(res, 200, { answer, recording });
    }

    const mediaMatch = pathname.match(/^\/recordings\/([^/]+)$/);
    if ((req.method === "GET" || req.method === "HEAD") && mediaMatch) {
      const safeName = normalize(mediaMatch[1]).replace(/^(\.\.(\/|\\|$))+/, "");
      return serveFile(req, res, join(RECORDINGS_DIR, safeName));
    }

    const assetMatch = pathname.match(/^\/assets\/(.+)$/);
    if ((req.method === "GET" || req.method === "HEAD") && assetMatch) {
      const safeName = normalize(assetMatch[1]).replace(/^(\.\.(\/|\\|$))+/, "");
      return serveFile(req, res, join(ASSETS_DIR, safeName));
    }

    const publicPath = pathname === "/" ? "/index.html" : pathname;
    return serveFile(req, res, join(PUBLIC_DIR, publicPath));
  } catch (error) {
    return sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Meeting Intelligence running at http://${HOST}:${PORT}`);
});
