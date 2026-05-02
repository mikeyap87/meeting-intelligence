const state = {
  audioMode: "both",
  mediaStream: null,
  recorder: null,
  startedAt: 0,
  timerId: null,
  chunks: [],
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
  stopButton: document.querySelector("#stopButton"),
  recordingState: document.querySelector("#recordingState"),
  transcriptInput: document.querySelector("#transcriptInput"),
  saveTranscriptButton: document.querySelector("#saveTranscriptButton"),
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

async function captureStream(mode) {
  const wantsDisplayAudio = mode === "both" || mode === "system";
  const display = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: 30 },
    audio: wantsDisplayAudio
  });

  let mic = null;
  if (mode === "both" || mode === "mic") {
    mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video: false
    });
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
    alert("This browser cannot record screen/window video. Try Chrome or Edge.");
    return;
  }

  state.chunks = [];
  setRecorderState("Starting");
  const stream = await captureStream(state.audioMode);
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
  el.stopButton.disabled = false;
  setRecorderState("Recording");
}

async function stopRecording() {
  if (!state.recorder || state.recorder.state === "inactive") return;
  setRecorderState("Saving");
  state.recorder.stop();
  clearInterval(state.timerId);
  const tracks = state.mediaStream?._sourceTracks || state.mediaStream?.getTracks() || [];
  tracks.forEach((track) => track.stop());
  state.mediaStream?._audioContext?.close?.();
  el.recordButton.disabled = false;
  el.stopButton.disabled = true;
}

async function uploadRecording() {
  const mimeType = state.recorder?.mimeType || "video/webm";
  const blob = new Blob(state.chunks, { type: mimeType });
  const durationMs = Date.now() - state.startedAt;
  const title = el.titleInput.value.trim() || "Untitled meeting";
  const params = new URLSearchParams({
    title,
    sourceLabel: "Browser capture",
    durationMs: String(durationMs)
  });

  const response = await fetch(`/api/recordings/upload?${params.toString()}`, {
    method: "POST",
    headers: { "content-type": mimeType },
    body: blob
  });
  if (!response.ok) {
    setRecorderState("Upload failed");
    alert("Recording saved in memory but could not upload to local library.");
    return;
  }
  const { recording } = await response.json();
  await loadRecordings(recording.id);
  setRecorderState("Saved");
  el.preview.srcObject = null;
  el.previewEmpty.style.display = "grid";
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
  el.stopButton.disabled = true;
  alert(error.message || "Could not start recording.");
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
el.summaryButton.addEventListener("click", () => ask("Summarize this meeting"));
el.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = el.questionInput.value.trim();
  if (!question) return;
  el.questionInput.value = "";
  await ask(question);
});

loadRecordings();
