const state = {
  audioMode: "both",
  mediaStream: null,
  recorder: null,
  startedAt: 0,
  timerId: null,
  chunks: [],
  sourceLabel: "Browser capture",
  pendingTranscript: "",
  selectedId: null,
  recordings: []
};

const el = {
  refreshButton: document.querySelector("#refreshButton"),
  newMeetingButton: document.querySelector("#newMeetingButton"),
  titleInput: document.querySelector("#titleInput"),
  recordingTitle: document.querySelector("#recordingTitle"),
  timer: document.querySelector("#timer"),
  preview: document.querySelector("#preview"),
  previewEmpty: document.querySelector("#previewEmpty"),
  recordButton: document.querySelector("#recordButton"),
  pipelineTestButton: document.querySelector("#pipelineTestButton"),
  stopButton: document.querySelector("#stopButton"),
  recordingState: document.querySelector("#recordingState"),
  captureMessage: document.querySelector("#captureMessage"),
  transcriptInput: document.querySelector("#transcriptInput"),
  saveTranscriptButton: document.querySelector("#saveTranscriptButton"),
  autoTranscribeButton: document.querySelector("#autoTranscribeButton"),
  summaryButton: document.querySelector("#summaryButton"),
  notesOutput: document.querySelector("#notesOutput"),
  recordingsTable: document.querySelector("#recordingsTable"),
  recordingCount: document.querySelector("#recordingCount"),
  player: document.querySelector("#player"),
  selectedMeta: document.querySelector("#selectedMeta"),
  chatLog: document.querySelector("#chatLog"),
  chatForm: document.querySelector("#chatForm"),
  questionInput: document.querySelector("#questionInput")
};

function formatDuration(ms) {
  const total = Math.floor((ms || 0) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatBytes(bytes) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function setRecorderState(label) {
  el.recordingState.textContent = label;
}

function setCaptureMessage(message, tone = "") {
  el.captureMessage.textContent = message;
  el.captureMessage.className = `capture-message ${tone}`.trim();
}

function explainCaptureError(error) {
  const name = error?.name || "";
  const message = error?.message || "";
  const permissionDenied = ["NotAllowedError", "SecurityError", "Permission denied"].some((term) => {
    return name.includes(term) || message.includes(term);
  });

  if (permissionDenied) {
    return "Screen or mic permission was denied. In the Codex sidebar browser this can happen even when the app is fine. Use Run local test to verify the recorder, or open this same URL in Chrome/Safari and allow Screen Recording/Microphone when macOS asks.";
  }

  if (name === "NotFoundError") {
    return "No capture source was available. Try a visible window/screen, or use Run local test to verify the local save pipeline.";
  }

  if (name === "AbortError") {
    return "Screen selection was cancelled. Nothing was recorded.";
  }

  return message || "Could not start recording. Use Run local test to verify the local save pipeline, then try real capture again.";
}

async function captureStream(mode) {
  const wantsDisplayAudio = mode === "both" || mode === "system";
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: wantsDisplayAudio
  });

  let mic = null;
  try {
    if (mode === "both" || mode === "mic") {
      mic = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false
      });
    }
  } catch (error) {
    display.getTracks().forEach((track) => track.stop());
    throw error;
  }

  const videoTrack = display.getVideoTracks()[0];
  const audioTracks = [];
  const displayAudio = display.getAudioTracks()[0];
  if (displayAudio && wantsDisplayAudio) audioTracks.push(displayAudio);
  if (mic?.getAudioTracks()[0]) audioTracks.push(mic.getAudioTracks()[0]);

  if (!audioTracks.length) {
    return new MediaStream([videoTrack]);
  }

  const audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();
  audioTracks.forEach((track) => {
    const source = audioContext.createMediaStreamSource(new MediaStream([track]));
    source.connect(destination);
  });

  const mixedTrack = destination.stream.getAudioTracks()[0];
  const stream = new MediaStream([videoTrack, mixedTrack]);
  stream._sourceTracks = [...display.getTracks(), ...(mic ? mic.getTracks() : [])];
  stream._audioContext = audioContext;
  return stream;
}

function chooseMimeType() {
  const candidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4;codecs=h264,aac",
    "video/mp4"
  ];
  return candidates.find((type) => window.MediaRecorder?.isTypeSupported(type)) || "";
}

async function startRecording() {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    setCaptureMessage("This browser cannot record screen/window video. Try Chrome or Edge, or use Run local test to verify the save pipeline.", "bad");
    return;
  }

  setRecorderState("Starting");
  setCaptureMessage("Opening the browser screen picker. Choose a window or screen to record.");
  const stream = await captureStream(state.audioMode);
  beginRecording(stream, { sourceLabel: "Browser capture" });
}

function beginRecording(stream, { sourceLabel, transcriptAfterUpload = "" }) {
  state.chunks = [];
  state.sourceLabel = sourceLabel;
  state.pendingTranscript = transcriptAfterUpload;
  state.mediaStream = stream;
  el.preview.srcObject = stream;
  el.previewEmpty.style.display = "none";

  const mimeType = chooseMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  state.recorder = recorder;
  state.startedAt = Date.now();
  state.timerId = setInterval(() => {
    el.timer.textContent = formatDuration(Date.now() - state.startedAt);
  }, 250);

  recorder.ondataavailable = (event) => {
    if (event.data?.size) state.chunks.push(event.data);
  };
  recorder.onstop = uploadRecording;
  recorder.start(1000);

  el.recordButton.disabled = true;
  el.pipelineTestButton.disabled = true;
  el.stopButton.disabled = false;
  setRecorderState("Recording");
  setCaptureMessage(`${sourceLabel} is recording locally. Stop when ready.`, "good");
}

async function stopRecording() {
  if (!state.recorder || state.recorder.state === "inactive") return;
  setRecorderState("Saving");
  state.recorder.stop();
  clearInterval(state.timerId);
  clearInterval(state.mediaStream?._drawTimer);
  const tracks = state.mediaStream?._sourceTracks || state.mediaStream?.getTracks() || [];
  tracks.forEach((track) => track.stop());
  state.mediaStream?._audioContext?.close?.();
  el.recordButton.disabled = false;
  el.pipelineTestButton.disabled = false;
  el.stopButton.disabled = true;
}

async function uploadRecording() {
  const mimeType = state.recorder?.mimeType || "video/webm";
  const blob = new Blob(state.chunks, { type: mimeType });
  const durationMs = Date.now() - state.startedAt;
  const title = el.titleInput.value.trim() || "Untitled meeting";
  const params = new URLSearchParams({
    title,
    sourceLabel: state.sourceLabel,
    durationMs: String(durationMs)
  });

  const response = await fetch(`/api/recordings/upload?${params.toString()}`, {
    method: "POST",
    headers: { "content-type": mimeType },
    body: blob
  });
  if (!response.ok) {
    setRecorderState("Upload failed");
    setCaptureMessage("Recording was created but could not save to the local library.", "bad");
    return;
  }
  const { recording } = await response.json();
  if (state.pendingTranscript) {
    await fetch(`/api/recordings/${recording.id}/transcript`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ transcript: state.pendingTranscript })
    });
    state.pendingTranscript = "";
  }
  await loadRecordings(recording.id);
  setRecorderState("Saved");
  setCaptureMessage("Recording saved locally and selected in the library.", "good");
  el.preview.srcObject = null;
  el.previewEmpty.style.display = "grid";
}

function createPipelineTestStream() {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  const started = Date.now();

  function draw() {
    const elapsed = ((Date.now() - started) / 1000).toFixed(1);
    ctx.fillStyle = "#07090a";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#102d2a";
    ctx.fillRect(0, 0, canvas.width, 96);
    ctx.fillStyle = "#58d6c7";
    ctx.beginPath();
    ctx.arc(96, 360, 42 + Math.sin(Date.now() / 180) * 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4f0e8";
    ctx.font = "700 48px system-ui, sans-serif";
    ctx.fillText("Meeting Intelligence local test", 160, 338);
    ctx.font = "400 30px system-ui, sans-serif";
    ctx.fillStyle = "#b9c1c3";
    ctx.fillText(`Recorder pipeline running: ${elapsed}s`, 160, 390);
    ctx.fillStyle = "#e5b86b";
    ctx.fillText("This verifies record -> save -> playback -> transcript -> chat.", 160, 448);
  }

  draw();
  const drawTimer = setInterval(draw, 120);
  const stream = canvas.captureStream(30);
  const audioContext = new AudioContext();
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const destination = audioContext.createMediaStreamDestination();
  oscillator.frequency.value = 440;
  gain.gain.value = 0.025;
  oscillator.connect(gain);
  gain.connect(destination);
  oscillator.start();
  stream.addTrack(destination.stream.getAudioTracks()[0]);
  stream._sourceTracks = stream.getTracks();
  stream._audioContext = audioContext;
  stream._drawTimer = drawTimer;
  return stream;
}

async function runPipelineTest() {
  if (!window.MediaRecorder) {
    setCaptureMessage("This browser does not support MediaRecorder, so the local recorder cannot run here.", "bad");
    return;
  }
  el.titleInput.value = "Recorder pipeline test";
  el.recordingTitle.textContent = "Recorder pipeline test";
  const transcript = [
    "[00:01] We are testing the local meeting recorder pipeline.",
    "[00:02] The next action is to connect automatic transcription.",
    "[00:03] Follow up by building the desktop helper for Mac system audio."
  ].join("\n");
  beginRecording(createPipelineTestStream(), {
    sourceLabel: "Local self-test",
    transcriptAfterUpload: transcript
  });
  setTimeout(() => {
    void stopRecording();
  }, 3400);
}

async function loadRecordings(selectId = state.selectedId) {
  const response = await fetch("/api/recordings");
  const data = await response.json();
  state.recordings = data.recordings || [];
  el.recordingCount.textContent = `${state.recordings.length} saved`;
  renderRecordings();
  if (selectId) selectRecording(selectId);
  else if (state.recordings[0]) selectRecording(state.recordings[0].id);
}

function renderRecordings() {
  if (!state.recordings.length) {
    el.recordingsTable.innerHTML = `<div class="notes-output">No meetings yet. Record one above to start the library.</div>`;
    return;
  }
  el.recordingsTable.innerHTML = state.recordings
    .map((recording) => `
      <button class="recording-row ${recording.id === state.selectedId ? "active" : ""}" data-id="${recording.id}">
        <span>
          <strong>${escapeHtml(recording.title)}</strong>
          <small>${new Date(recording.createdAt).toLocaleString()} &middot; ${formatDuration(recording.durationMs)} &middot; ${formatBytes(recording.sizeBytes)}</small>
        </span>
        <small>${recording.status}</small>
      </button>
    `)
    .join("");
  document.querySelectorAll(".recording-row").forEach((button) => {
    button.addEventListener("click", () => selectRecording(button.dataset.id));
  });
}

function selectRecording(id) {
  const recording = state.recordings.find((item) => item.id === id);
  if (!recording) return;
  state.selectedId = id;
  el.player.src = `/recordings/${recording.file}`;
  el.selectedMeta.textContent = `${recording.title} / ${formatDuration(recording.durationMs)} / ${recording.mimeType}`;
  el.transcriptInput.value = recording.transcriptText || "";
  el.notesOutput.textContent = recording.notes || "Transcript not imported yet.";
  el.recordingTitle.textContent = recording.title;
  renderChat(recording);
  renderRecordings();
}

async function saveTranscript() {
  if (!state.selectedId) return alert("Record or select a meeting first.");
  const response = await fetch(`/api/recordings/${state.selectedId}/transcript`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transcript: el.transcriptInput.value })
  });
  const data = await response.json();
  if (!response.ok) return alert(data.error || "Could not save transcript.");
  await loadRecordings(data.recording.id);
}

async function autoTranscribe() {
  if (!state.selectedId) {
    setCaptureMessage("Record or select a meeting before running automatic transcription.", "bad");
    return;
  }
  el.autoTranscribeButton.disabled = true;
  el.notesOutput.textContent = "Transcription requested. If OPENAI_API_KEY is configured locally, this will call OpenAI; otherwise it will stay local and explain what is missing.";
  const response = await fetch(`/api/recordings/${state.selectedId}/transcribe`, {
    method: "POST"
  });
  const data = await response.json();
  el.autoTranscribeButton.disabled = false;
  if (!response.ok) {
    el.notesOutput.textContent = data.error || "Automatic transcription is not connected yet.";
    setCaptureMessage("Automatic transcription did not run. The local recorder still works.", "bad");
    return;
  }
  await loadRecordings(data.recording.id);
  setCaptureMessage("Automatic transcription completed and the meeting notes were refreshed.", "good");
}

async function ask(question) {
  if (!state.selectedId) return alert("Record or select a meeting first.");
  const response = await fetch(`/api/recordings/${state.selectedId}/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question })
  });
  const data = await response.json();
  if (!response.ok) return alert(data.error || "Could not answer.");
  await loadRecordings(data.recording.id);
}

function renderChat(recording) {
  const chats = recording.chats || [];
  if (!chats.length) {
    el.chatLog.innerHTML = `<div class="chat-message"><strong>Assistant</strong>Ask for a summary, action items, or where a topic came up after you add a transcript.</div>`;
    return;
  }
  el.chatLog.innerHTML = chats
    .map((message) => `<div class="chat-message"><strong>${message.role === "user" ? "You" : "Assistant"}</strong>${escapeHtml(message.content)}</div>`)
    .join("");
  el.chatLog.scrollTop = el.chatLog.scrollHeight;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

document.querySelectorAll(".mode-button").forEach((button) => {
  button.addEventListener("click", () => {
    state.audioMode = button.dataset.mode;
    document.querySelectorAll(".mode-button").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
  });
});

el.titleInput.addEventListener("input", () => {
  el.recordingTitle.textContent = el.titleInput.value.trim() || "Untitled meeting";
});
el.recordButton.addEventListener("click", () => startRecording().catch((error) => {
  setRecorderState("Idle");
  el.recordButton.disabled = false;
  el.pipelineTestButton.disabled = false;
  el.stopButton.disabled = true;
  setCaptureMessage(explainCaptureError(error), "bad");
}));
el.pipelineTestButton.addEventListener("click", () => runPipelineTest().catch((error) => {
  setRecorderState("Idle");
  el.recordButton.disabled = false;
  el.pipelineTestButton.disabled = false;
  el.stopButton.disabled = true;
  setCaptureMessage(error.message || "The local recorder test failed.", "bad");
}));
el.stopButton.addEventListener("click", stopRecording);
el.refreshButton.addEventListener("click", () => loadRecordings());
el.newMeetingButton.addEventListener("click", () => {
  state.selectedId = null;
  el.titleInput.value = "Founder call";
  el.recordingTitle.textContent = "Founder call";
  el.transcriptInput.value = "";
  el.notesOutput.textContent = "Ready for a new recording.";
  el.chatLog.innerHTML = "";
  el.player.removeAttribute("src");
});
el.saveTranscriptButton.addEventListener("click", saveTranscript);
el.autoTranscribeButton.addEventListener("click", () => autoTranscribe().catch((error) => {
  el.autoTranscribeButton.disabled = false;
  el.notesOutput.textContent = error.message || "Automatic transcription failed.";
  setCaptureMessage("Automatic transcription failed. The recording remains saved locally.", "bad");
}));
el.summaryButton.addEventListener("click", () => ask("Summarize this meeting"));
el.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = el.questionInput.value.trim();
  if (!question) return;
  el.questionInput.value = "";
  await ask(question);
});

loadRecordings();
