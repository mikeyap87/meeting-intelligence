import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC_DIR = join(ROOT, "public");
const DATA_DIR = join(ROOT, "data");
const RECORDINGS_DIR = join(ROOT, "artifacts", "recordings");
const DB_PATH = join(DATA_DIR, "recordings.json");
const PORT = Number(process.env.PORT || 5217);
const HOST = process.env.HOST || "127.0.0.1";

mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(RECORDINGS_DIR, { recursive: true });

function readDb() {
  if (!existsSync(DB_PATH)) return { recordings: [] };
  try {
    const parsed = JSON.parse(readFileSync(DB_PATH, "utf8"));
    return { recordings: Array.isArray(parsed.recordings) ? parsed.recordings : [] };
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
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  return "application/octet-stream";
}

function serveFile(res, filePath) {
  if (!existsSync(filePath)) return sendText(res, 404, "Not found");
  const stat = statSync(filePath);
  res.writeHead(200, {
    "content-type": contentTypeFor(filePath),
    "content-length": stat.size,
    "cache-control": "no-store"
  });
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
  if (mime.includes("mp4")) return "mp4";
  return "webm";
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

async function handleUpload(req, res, url) {
  const mime = req.headers["content-type"] || "video/webm";
  const id = randomUUID();
  const ext = extensionFor(mime);
  const title = safeDecode(url.searchParams.get("title"), `Meeting ${new Date().toLocaleString()}`);
  const sourceLabel = safeDecode(url.searchParams.get("sourceLabel"), "Screen recording");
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
    const recording = {
      id,
      title,
      sourceLabel,
      createdAt: new Date().toISOString(),
      durationMs: Number(url.searchParams.get("durationMs") || 0),
      sizeBytes: bytes,
      mimeType: mime,
      file: filename,
      status: "recorded",
      transcriptText: "",
      transcriptSegments: [],
      notes: "Transcript not imported yet.",
      chats: []
    };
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

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const pathname = url.pathname;

  try {
    if (req.method === "GET" && pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, project: "meeting-intelligence" });
    }

    if (req.method === "GET" && pathname === "/api/recordings") {
      return sendJson(res, 200, { recordings: readDb().recordings });
    }

    if (req.method === "POST" && pathname === "/api/recordings/upload") {
      return handleUpload(req, res, url);
    }

    const transcriptMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/transcript$/);
    if (req.method === "POST" && transcriptMatch) {
      const { db, recording } = getRecording(transcriptMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      const body = await parseJson(req);
      recording.transcriptText = String(body.transcript || "");
      recording.transcriptSegments = toTranscriptSegments(recording.transcriptText);
      recording.status = recording.transcriptSegments.length ? "ready" : "recorded";
      recording.notes = recording.transcriptSegments.length
        ? answerFromTranscript(recording, "summary")
        : "Transcript not imported yet.";
      writeDb(db);
      return sendJson(res, 200, { recording });
    }

    const chatMatch = pathname.match(/^\/api\/recordings\/([^/]+)\/chat$/);
    if (req.method === "POST" && chatMatch) {
      const { db, recording } = getRecording(chatMatch[1]);
      if (!recording) return sendJson(res, 404, { error: "Recording not found" });
      const body = await parseJson(req);
      const question = String(body.question || "");
      const answer = answerFromTranscript(recording, question);
      recording.chats = recording.chats || [];
      recording.chats.push({ role: "user", content: question, createdAt: new Date().toISOString() });
      recording.chats.push({ role: "assistant", content: answer, createdAt: new Date().toISOString() });
      writeDb(db);
      return sendJson(res, 200, { answer, recording });
    }

    const mediaMatch = pathname.match(/^\/recordings\/([^/]+)$/);
    if (req.method === "GET" && mediaMatch) {
      const safeName = normalize(mediaMatch[1]).replace(/^(\.\.(\/|\\|$))+/, "");
      return serveFile(res, join(RECORDINGS_DIR, safeName));
    }

    const publicPath = pathname === "/" ? "/index.html" : pathname;
    return serveFile(res, join(PUBLIC_DIR, publicPath));
  } catch (error) {
    return sendJson(res, 500, { error: error.message || "Server error" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Meeting Intelligence running at http://${HOST}:${PORT}`);
});
