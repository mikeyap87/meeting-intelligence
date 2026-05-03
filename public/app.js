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
  recordings: [],
  desktopTargets: [],
  desktopJobStartedAt: "",
  fieldTestActive: localStorage.getItem("meeting-intelligence-field-test-active") === "true",
  tourStep: 0,
  tourActive: false,
  setup: {
    macApp: false,
    storage: false,
    openai: false,
    helper: false,
    targets: false,
    sampleRecording: false
  },
  preferences: {
    autoTranscribeAfterRecording: false
  },
  settings: {
    transcriptionLimitBytes: 25 * 1024 * 1024
  }
};

const el = {
  refreshButton: document.querySelector("#refreshButton"),
  helpButton: document.querySelector("#helpButton"),
  closeHelpButton: document.querySelector("#closeHelpButton"),
  restartTourButton: document.querySelector("#restartTourButton"),
  helpRestartTourButton: document.querySelector("#helpRestartTourButton"),
  helpDrawer: document.querySelector("#helpDrawer"),
  onboardingOverlay: document.querySelector("#onboardingOverlay"),
  tourStepLabel: document.querySelector("#tourStepLabel"),
  tourTitle: document.querySelector("#tourTitle"),
  tourText: document.querySelector("#tourText"),
  tourSkipButton: document.querySelector("#tourSkipButton"),
  tourBackButton: document.querySelector("#tourBackButton"),
  tourNextButton: document.querySelector("#tourNextButton"),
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
  uploadInput: document.querySelector("#uploadInput"),
  uploadButton: document.querySelector("#uploadButton"),
  uploadMessage: document.querySelector("#uploadMessage"),
  settingsStatus: document.querySelector("#settingsStatus"),
  helperStatus: document.querySelector("#helperStatus"),
  setupScore: document.querySelector("#setupScore"),
  setupChecklist: document.querySelector("#setupChecklist"),
  fieldTestSteps: document.querySelector("#fieldTestSteps"),
  fieldTestStatus: document.querySelector("#fieldTestStatus"),
  startFieldTestButton: document.querySelector("#startFieldTestButton"),
  resetFieldTestButton: document.querySelector("#resetFieldTestButton"),
  desktopTargetSelect: document.querySelector("#desktopTargetSelect"),
  desktopDurationInput: document.querySelector("#desktopDurationInput"),
  refreshTargetsButton: document.querySelector("#refreshTargetsButton"),
  startDesktopButton: document.querySelector("#startDesktopButton"),
  stopDesktopButton: document.querySelector("#stopDesktopButton"),
  storageStatus: document.querySelector("#storageStatus"),
  autoTranscribeToggle: document.querySelector("#autoTranscribeToggle"),
  sessionCard: document.querySelector("#sessionCard"),
  sessionTarget: document.querySelector("#sessionTarget"),
  sessionDetail: document.querySelector("#sessionDetail"),
  sessionElapsed: document.querySelector("#sessionElapsed"),
  sessionProgress: document.querySelector("#sessionProgress"),
  transcriptInput: document.querySelector("#transcriptInput"),
  saveTranscriptButton: document.querySelector("#saveTranscriptButton"),
  autoTranscribeButton: document.querySelector("#autoTranscribeButton"),
  generateNotesButton: document.querySelector("#generateNotesButton"),
  summaryButton: document.querySelector("#summaryButton"),
  notesOutput: document.querySelector("#notesOutput"),
  recordingsTable: document.querySelector("#recordingsTable"),
  recordingCount: document.querySelector("#recordingCount"),
  librarySearchInput: document.querySelector("#librarySearchInput"),
  libraryFilterSelect: document.querySelector("#libraryFilterSelect"),
  renameRecordingButton: document.querySelector("#renameRecordingButton"),
  exportRecordingButton: document.querySelector("#exportRecordingButton"),
  archiveRecordingButton: document.querySelector("#archiveRecordingButton"),
  deleteRecordingButton: document.querySelector("#deleteRecordingButton"),
  player: document.querySelector("#player"),
  selectedMeta: document.querySelector("#selectedMeta"),
  chatLog: document.querySelector("#chatLog"),
  chatForm: document.querySelector("#chatForm"),
  questionInput: document.querySelector("#questionInput")
};

const tourSteps = [
  {
    target: "[data-tour-target='readiness']",
    title: "Start with readiness",
    text: "This tells you whether the local app, desktop helper, permissions, OpenAI key, and smoke recording are ready."
  },
  {
    target: "[data-tour-target='setup']",
    title: "Choose the real capture path",
    text: "For Zoom or Meet, use the desktop helper controls. Pick a display or meeting window, set a duration, then start."
  },
  {
    target: "[data-tour-target='fieldTest']",
    title: "Run a safe field test",
    text: "This creates a short local recording and then walks you through playback, transcription, notes, chat, and export before a real call."
  },
  {
    target: "[data-tour-target='capture']",
    title: "Record or test safely",
    text: "Use the browser recorder as a fallback, or run the local test to prove the save and playback pipeline without a real meeting."
  },
  {
    target: "[data-tour-target='intelligence']",
    title: "Transcribe when you choose",
    text: "Recordings stay local until you click Auto-transcribe or enable auto-transcribe. Notes and chat need a transcript first."
  },
  {
    target: "[data-tour-target='library']",
    title: "Keep meeting memory organized",
    text: "Search, filter, rename, archive, export, or delete recordings from the library once they are saved."
  },
  {
    target: "[data-tour-target='chat']",
    title: "Ask the meeting what happened",
    text: "After transcription, ask for decisions, action items, follow-ups, timestamps, or where a topic came up."
  }
];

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

function setUploadMessage(message, tone = "") {
  el.uploadMessage.textContent = message;
  el.uploadMessage.className = `capture-message ${tone}`.trim();
}

function loadPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem("meeting-intelligence-preferences") || "{}");
    state.preferences.autoTranscribeAfterRecording = Boolean(saved.autoTranscribeAfterRecording);
  } catch {
    state.preferences.autoTranscribeAfterRecording = false;
  }
  if (el.autoTranscribeToggle) {
    el.autoTranscribeToggle.checked = state.preferences.autoTranscribeAfterRecording;
  }
}

function savePreferences() {
  localStorage.setItem("meeting-intelligence-preferences", JSON.stringify(state.preferences));
}

function updateSessionCard({ target = "No active recording", detail = "Choose a source to begin.", elapsedMs = 0, durationMs = 0 } = {}) {
  el.sessionTarget.textContent = target;
  el.sessionDetail.textContent = detail;
  el.sessionElapsed.textContent = formatDuration(elapsedMs);
  const percent = durationMs > 0 ? Math.min(100, Math.max(0, (elapsedMs / durationMs) * 100)) : 0;
  el.sessionProgress.style.width = `${percent}%`;
}

function renderSetupChecklist() {
  if (!el.setupChecklist || !el.setupScore) return;
  const items = [
    {
      key: "macApp",
      label: "Mac app bundle",
      detail: state.setup.macApp ? "Built in dist/Meeting Intelligence.app" : "Run package_mac_app.sh to create the app bundle"
    },
    {
      key: "storage",
      label: "Local storage",
      detail: state.setup.storage ? "Recordings and metadata stay on this Mac" : "Local storage status unavailable"
    },
    {
      key: "openai",
      label: "OpenAI key",
      detail: state.setup.openai ? "Transcription and notes are ready" : "Add OPENAI_API_KEY for transcription"
    },
    {
      key: "helper",
      label: "Desktop helper",
      detail: state.setup.helper ? "Native capture helper is installed" : "Build the ScreenCaptureKit helper"
    },
    {
      key: "targets",
      label: "Capture targets",
      detail: state.setup.targets ? "Displays/windows are available" : "Grant Screen Recording permission"
    },
    {
      key: "sampleRecording",
      label: "Smoke recording",
      detail: state.setup.sampleRecording ? "At least one local recording exists" : "Run local test or helper test once"
    }
  ];
  const readyCount = items.filter((item) => state.setup[item.key]).length;
  el.setupScore.textContent = `${readyCount}/${items.length} ready for local launch`;
  el.setupChecklist.innerHTML = items
    .map((item) => `
      <div class="checklist-item ${state.setup[item.key] ? "ready" : ""}">
        <span>${state.setup[item.key] ? "Ready" : "Todo"}</span>
        <strong>${escapeHtml(item.label)}</strong>
        <small>${escapeHtml(item.detail)}</small>
      </div>
    `)
    .join("");
}

function hasStructuredNotes(recording) {
  const notes = recording?.structuredNotes || {};
  return Boolean(notes.summary || notes.decisions?.length || notes.actionItems?.length || notes.followUps?.length || notes.questions?.length);
}

function hasTranscript(recording) {
  return Boolean(recording?.transcriptText || recording?.transcriptionStatus === "ready");
}

function fieldTestProgress(recording = selectedRecording()) {
  const anyRecording = state.recordings.length > 0;
  const chatReviewed = Boolean(recording?.chats?.length);
  const steps = [
    {
      label: "Local app is ready",
      detail: state.setup.storage ? "Dashboard and local storage are reachable." : "Waiting for local storage status.",
      done: state.setup.storage
    },
    {
      label: "Recording saves locally",
      detail: anyRecording ? "A recording exists in your local library." : "Run the guided test or record a quick sample.",
      done: anyRecording
    },
    {
      label: "Playback and transcript",
      detail: hasTranscript(recording) ? "Transcript is ready for notes and chat." : "Click Auto-transcribe when you want to send the selected test recording to OpenAI.",
      done: hasTranscript(recording)
    },
    {
      label: "Notes generated",
      detail: hasStructuredNotes(recording) ? "Structured notes are available." : "Click Regenerate notes after a transcript is ready.",
      done: hasStructuredNotes(recording)
    },
    {
      label: "Chat or export reviewed",
      detail: chatReviewed ? "Meeting chat has been tested." : "Ask one suggested question or export Markdown after notes are ready.",
      done: chatReviewed
    }
  ];
  return steps;
}

function renderFieldTest(recording = selectedRecording()) {
  if (!el.fieldTestSteps || !el.fieldTestStatus) return;
  const steps = fieldTestProgress(recording);
  const doneCount = steps.filter((step) => step.done).length;
  el.fieldTestSteps.innerHTML = steps
    .map((step, index) => `
      <div class="field-test-step ${step.done ? "done" : ""}">
        <span>${step.done ? "Done" : `Step ${index + 1}`}</span>
        <strong>${escapeHtml(step.label)}</strong>
        <small>${escapeHtml(step.detail)}</small>
      </div>
    `)
    .join("");
  el.fieldTestStatus.textContent = state.fieldTestActive
    ? `${doneCount}/${steps.length} field-test steps complete. Keep going from the selected recording.`
    : "Start here when you want to check the app end to end.";
  el.fieldTestStatus.className = `capture-message ${doneCount === steps.length ? "good" : ""}`.trim();
}

async function startFieldTest() {
  state.fieldTestActive = true;
  localStorage.setItem("meeting-intelligence-field-test-active", "true");
  renderFieldTest();
  setCaptureMessage("Starting a short local field-test recording. This does not call OpenAI.", "good");
  await runPipelineTest();
}

function resetFieldTest() {
  state.fieldTestActive = false;
  localStorage.removeItem("meeting-intelligence-field-test-active");
  renderFieldTest();
  el.fieldTestStatus.textContent = "Field test reset. Run it again whenever you want to check the full path.";
}

function clearTourFocus() {
  document.querySelectorAll(".tour-focus").forEach((item) => item.classList.remove("tour-focus"));
}

function renderTourStep() {
  if (!el.onboardingOverlay) return;
  const step = tourSteps[state.tourStep];
  clearTourFocus();
  const target = document.querySelector(step.target);
  target?.classList.add("tour-focus");
  target?.scrollIntoView({ behavior: "smooth", block: "center" });
  el.tourStepLabel.textContent = `Step ${state.tourStep + 1} of ${tourSteps.length}`;
  el.tourTitle.textContent = step.title;
  el.tourText.textContent = step.text;
  el.tourBackButton.disabled = state.tourStep === 0;
  el.tourNextButton.textContent = state.tourStep === tourSteps.length - 1 ? "Finish" : "Next";
}

function startTour({ force = false } = {}) {
  if (!force && localStorage.getItem("meeting-intelligence-tour-complete") === "true") return;
  state.tourActive = true;
  state.tourStep = 0;
  el.onboardingOverlay.hidden = false;
  renderTourStep();
}

function endTour({ completed = true } = {}) {
  state.tourActive = false;
  el.onboardingOverlay.hidden = true;
  clearTourFocus();
  if (completed) localStorage.setItem("meeting-intelligence-tour-complete", "true");
}

function nextTourStep() {
  if (state.tourStep >= tourSteps.length - 1) {
    endTour({ completed: true });
    return;
  }
  state.tourStep += 1;
  renderTourStep();
}

function previousTourStep() {
  state.tourStep = Math.max(0, state.tourStep - 1);
  renderTourStep();
}

function showHelp() {
  el.helpDrawer.hidden = false;
}

function hideHelp() {
  el.helpDrawer.hidden = true;
}

function sourceTypeLabel(recording) {
  const type = recording.sourceType || "browser";
  if (type === "desktop") return "Desktop helper";
  if (type === "upload") return "Upload";
  return recording.sourceLabel || "Browser";
}

function desktopTargetKey(target) {
  return `${target.type}:${target.id}`;
}

function selectedDesktopTarget() {
  const value = el.desktopTargetSelect?.value || "";
  return state.desktopTargets.find((target) => desktopTargetKey(target) === value) || null;
}

function noteItemText(item) {
  if (typeof item === "string") return item;
  if (!item || typeof item !== "object") return "";
  const timestamp = item.timestamp || item.time || item.start || "";
  const text = item.text || item.item || item.task || item.decision || item.question || item.followUp || "";
  const owner = item.owner || item.assignee || "";
  return [timestamp ? `[${timestamp}]` : "", text, owner ? `Owner: ${owner}` : ""].filter(Boolean).join(" ");
}

function notesText(recording) {
  const notes = recording.structuredNotes || {};
  const sections = [];
  if (notes.summary) sections.push(`Summary\n${notes.summary}`);
  if (notes.decisions?.length) sections.push(`Decisions\n${notes.decisions.map((item) => `- ${noteItemText(item)}`).join("\n")}`);
  if (notes.actionItems?.length) sections.push(`Action items\n${notes.actionItems.map((item) => `- ${noteItemText(item)}`).join("\n")}`);
  if (notes.followUps?.length) sections.push(`Follow-ups\n${notes.followUps.map((item) => `- ${noteItemText(item)}`).join("\n")}`);
  if (notes.questions?.length) sections.push(`Open questions\n${notes.questions.map((item) => `- ${noteItemText(item)}`).join("\n")}`);
  return sections.join("\n\n") || recording.notes || "Transcript not imported yet.";
}

function renderNotes(recording) {
  if (!recording) {
    return `<div class="empty-state"><strong>Select a meeting to begin.</strong><span>Record, upload, or choose a library item to see transcript notes here.</span></div>`;
  }
  const notes = recording.structuredNotes || {};
  const hasNotes = hasStructuredNotes(recording);
  if (!hasNotes) {
    const transcriptReady = hasTranscript(recording);
    return `
      <div class="empty-state">
        <strong>${transcriptReady ? "Transcript ready for notes." : "Transcript not imported yet."}</strong>
        <span>${transcriptReady ? "Click Regenerate notes to create summary, decisions, action items, follow-ups, and open questions." : "Paste a transcript, upload a file, or click Auto-transcribe when you are ready to use OpenAI."}</span>
      </div>
    `;
  }
  const renderList = (items = []) => {
    if (!items.length) return `<p class="muted-copy">Nothing captured yet.</p>`;
    return `<ul>${items.map((item) => `<li>${escapeHtml(noteItemText(item))}</li>`).join("")}</ul>`;
  };
  return `
    <div class="notes-sections">
      <article class="notes-section summary">
        <span>Summary</span>
        <p>${escapeHtml(notes.summary || recording.notes || "No summary yet.")}</p>
      </article>
      <article class="notes-section">
        <span>Decisions</span>
        ${renderList(notes.decisions)}
      </article>
      <article class="notes-section">
        <span>Action items</span>
        ${renderList(notes.actionItems)}
      </article>
      <article class="notes-section">
        <span>Follow-ups</span>
        ${renderList(notes.followUps)}
      </article>
      <article class="notes-section">
        <span>Open questions</span>
        ${renderList(notes.questions)}
      </article>
    </div>
  `;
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
    const elapsedMs = Date.now() - state.startedAt;
    el.timer.textContent = formatDuration(elapsedMs);
    updateSessionCard({
      target: sourceLabel,
      detail: "Browser recording is active. Use Stop when the meeting is done.",
      elapsedMs
    });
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
  updateSessionCard({
    target: sourceLabel,
    detail: "Browser recording is active. Use Stop when the meeting is done.",
    elapsedMs: 0
  });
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
    sourceType: "browser",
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
  const hadSyntheticTranscript = Boolean(state.pendingTranscript);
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
  updateSessionCard({
    target: "Recording saved",
    detail: state.preferences.autoTranscribeAfterRecording
      ? "Saved locally. Automatic transcription is starting now."
      : "Saved locally. Auto-transcribe is off, so nothing was sent to OpenAI.",
    elapsedMs: durationMs,
    durationMs
  });
  el.preview.srcObject = null;
  el.previewEmpty.style.display = "grid";
  if (state.preferences.autoTranscribeAfterRecording && !hadSyntheticTranscript) {
    await autoTranscribe();
  }
}

async function uploadSelectedFile() {
  const file = el.uploadInput.files?.[0];
  if (!file) {
    setUploadMessage("Choose an audio or video file first.", "bad");
    return;
  }

  if (file.size > state.settings.transcriptionLimitBytes) {
    setUploadMessage(`That file is ${formatBytes(file.size)}. Keep uploads under ${formatBytes(state.settings.transcriptionLimitBytes)} until chunking is added.`, "bad");
    return;
  }

  const cleanTitle = file.name.replace(/\.[^.]+$/, "").replaceAll("_", " ").trim() || "Uploaded meeting";
  const params = new URLSearchParams({
    title: cleanTitle,
    sourceLabel: "Upload",
    sourceType: "upload",
    durationMs: "0"
  });

  el.uploadButton.disabled = true;
  setUploadMessage("Uploading into the local recordings folder...");
  const response = await fetch(`/api/recordings/upload?${params.toString()}`, {
    method: "POST",
    headers: { "content-type": file.type || "application/octet-stream" },
    body: file
  });
  const data = await response.json();
  el.uploadButton.disabled = false;
  if (!response.ok) {
    setUploadMessage(data.error || "Upload failed.", "bad");
    return;
  }
  el.uploadInput.value = "";
  await loadRecordings(data.recording.id);
  setUploadMessage("Upload saved locally. Click Auto-transcribe when ready.", "good");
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
  state.setup.sampleRecording = state.recordings.length > 0;
  el.recordingCount.textContent = `${state.recordings.length} saved`;
  renderSetupChecklist();
  renderRecordings();
  if (selectId) selectRecording(selectId);
  else if (state.recordings[0]) selectRecording(state.recordings[0].id);
  else renderFieldTest(null);
}

function renderRecordings() {
  const visibleRecordings = filteredRecordings();
  if (!state.recordings.length) {
    el.recordingsTable.innerHTML = `
      <div class="empty-state">
        <strong>No meetings yet.</strong>
        <span>Run the guided field test or start a desktop helper recording to create your first local meeting memory.</span>
      </div>
    `;
    return;
  }
  if (!visibleRecordings.length) {
    el.recordingsTable.innerHTML = `
      <div class="empty-state">
        <strong>No recordings match this view.</strong>
        <span>Clear the search or switch the filter to All.</span>
      </div>
    `;
    return;
  }
  el.recordingsTable.innerHTML = visibleRecordings
    .map((recording) => {
      const status = recording.archived ? "archived" : recording.transcriptionStatus || recording.status || "saved";
      const target = recording.captureTarget ? `<span>${escapeHtml(recording.captureTarget)}</span>` : "";
      return `
      <button class="recording-row ${recording.id === state.selectedId ? "active" : ""} ${recording.archived ? "archived" : ""}" data-id="${recording.id}">
        <span class="recording-main">
          <strong>${escapeHtml(recording.title)}</strong>
          <span class="recording-meta">
            <span>${escapeHtml(sourceTypeLabel(recording))}</span>
            ${target}
            <span>${new Date(recording.createdAt).toLocaleString()}</span>
            <span>${formatDuration(recording.durationMs)}</span>
            <span>${formatBytes(recording.sizeBytes)}</span>
          </span>
        </span>
        <span class="status-chip ${status === "ready" ? "ready" : ""}">${escapeHtml(status)}</span>
      </button>
    `;
    })
    .join("");
  document.querySelectorAll(".recording-row").forEach((button) => {
    button.addEventListener("click", () => selectRecording(button.dataset.id));
  });
}

function filteredRecordings() {
  const term = (el.librarySearchInput?.value || "").trim().toLowerCase();
  const filter = el.libraryFilterSelect?.value || "active";
  return state.recordings.filter((recording) => {
    const haystack = [
      recording.title,
      recording.sourceApp,
      recording.captureTarget,
      recording.transcriptText,
      recording.notes,
      sourceTypeLabel(recording)
    ].join(" ").toLowerCase();
    if (term && !haystack.includes(term)) return false;
    if (filter === "active" && recording.archived) return false;
    if (filter === "archived" && !recording.archived) return false;
    if (filter === "ready" && recording.transcriptionStatus !== "ready") return false;
    if (filter === "needsTranscript" && recording.transcriptionStatus === "ready") return false;
    return true;
  });
}

function selectRecording(id) {
  const recording = state.recordings.find((item) => item.id === id);
  if (!recording) return;
  state.selectedId = id;
  el.player.src = `/recordings/${recording.file}`;
  const target = recording.captureTarget ? ` / ${recording.captureTarget}` : "";
  el.selectedMeta.textContent = `${recording.title} / ${sourceTypeLabel(recording)}${target} / ${formatDuration(recording.durationMs)} / ${recording.mimeType}`;
  el.transcriptInput.value = recording.transcriptText || "";
  el.notesOutput.innerHTML = renderNotes(recording);
  el.recordingTitle.textContent = recording.title;
  el.archiveRecordingButton.textContent = recording.archived ? "Restore" : "Archive";
  renderChat(recording);
  renderRecordings();
  renderFieldTest(recording);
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

function selectedRecording() {
  return state.recordings.find((item) => item.id === state.selectedId) || null;
}

async function updateRecording(id, patch) {
  const response = await fetch(`/api/recordings/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Could not update recording.");
  await loadRecordings(data.recording.id);
  return data.recording;
}

async function renameSelectedRecording() {
  const recording = selectedRecording();
  if (!recording) return alert("Select a recording first.");
  const title = prompt("Rename recording", recording.title);
  if (title == null) return;
  await updateRecording(recording.id, { title });
  setCaptureMessage("Recording renamed.", "good");
}

async function archiveSelectedRecording() {
  const recording = selectedRecording();
  if (!recording) return alert("Select a recording first.");
  const archived = !recording.archived;
  await updateRecording(recording.id, { archived });
  setCaptureMessage(archived ? "Recording archived. It is hidden from the Active filter." : "Recording restored to Active.", "good");
}

async function deleteSelectedRecording() {
  const recording = selectedRecording();
  if (!recording) return alert("Select a recording first.");
  const ok = confirm(`Delete "${recording.title}" from this Mac?\n\nThis removes the local media file and metadata from this project folder.`);
  if (!ok) return;
  const response = await fetch(`/api/recordings/${recording.id}`, { method: "DELETE" });
  const data = await response.json();
  if (!response.ok) return alert(data.error || "Could not delete recording.");
  state.selectedId = null;
  await loadRecordings(null);
  setCaptureMessage("Recording deleted locally.", "good");
}

function exportSelectedRecording() {
  const recording = selectedRecording();
  if (!recording) return alert("Select a recording first.");
  const text = [
    `# ${recording.title}`,
    "",
    `Source: ${sourceTypeLabel(recording)}${recording.captureTarget ? ` / ${recording.captureTarget}` : ""}`,
    `Recorded: ${new Date(recording.createdAt).toLocaleString()}`,
    `Duration: ${formatDuration(recording.durationMs)}`,
    "",
    "## Notes",
    "",
    notesText(recording),
    "",
    "## Transcript",
    "",
    recording.transcriptText || "No transcript yet."
  ].join("\n");
  const blob = new Blob([text], { type: "text/markdown" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeTitle = recording.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "meeting";
  link.href = url;
  link.download = `${safeTitle}-notes.md`;
  link.click();
  URL.revokeObjectURL(url);
}

async function autoTranscribe() {
  if (!state.selectedId) {
    setCaptureMessage("Record or select a meeting before running automatic transcription.", "bad");
    return;
  }
  el.autoTranscribeButton.disabled = true;
  el.notesOutput.textContent = "Transcription requested. This will call OpenAI only if the local .env key is configured.";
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

async function generateNotes() {
  if (!state.selectedId) {
    setCaptureMessage("Record or select a meeting before generating notes.", "bad");
    return;
  }
  el.generateNotesButton.disabled = true;
  el.notesOutput.textContent = "Generating structured meeting notes...";
  const response = await fetch(`/api/recordings/${state.selectedId}/notes/generate`, {
    method: "POST"
  });
  const data = await response.json();
  el.generateNotesButton.disabled = false;
  if (!response.ok) {
    el.notesOutput.textContent = data.error || "Could not generate notes.";
    setCaptureMessage("Notes generation did not run. The recording remains saved locally.", "bad");
    return;
  }
  await loadRecordings(data.recording.id);
  setCaptureMessage("Structured notes regenerated.", "good");
}

async function startDesktopRecording() {
  const target = selectedDesktopTarget();
  if (!target) {
    el.helperStatus.textContent = "Choose a display or window first.";
    return;
  }
  const title = el.titleInput.value.trim() || "Desktop test";
  const duration = Math.min(300, Math.max(5, Number(el.desktopDurationInput.value || 30)));
  state.desktopJobStartedAt = new Date().toISOString();
  el.startDesktopButton.disabled = true;
  el.stopDesktopButton.disabled = false;
  el.refreshTargetsButton.disabled = true;
  setRecorderState("Desktop recording");
  updateSessionCard({
    target: target.name,
    detail: `Desktop helper is recording ${target.type}.`,
    elapsedMs: 0,
    durationMs: duration * 1000
  });
  el.helperStatus.textContent = `Starting ${duration}s helper recording...`;
  const response = await fetch("/api/desktop/record/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      title,
      duration,
      sourceApp: target.appName || target.type,
      targetType: target.type,
      targetId: target.id,
      captureTarget: target.name
    })
  });
  const data = await response.json();
  if (!response.ok) {
    el.helperStatus.textContent = data.error || "Desktop helper could not start.";
    el.startDesktopButton.disabled = false;
    el.stopDesktopButton.disabled = true;
    el.refreshTargetsButton.disabled = false;
    return;
  }
  await pollDesktopJob();
}

async function stopDesktopRecording() {
  el.stopDesktopButton.disabled = true;
  el.helperStatus.textContent = "Stopping helper and finalizing recording...";
  const response = await fetch("/api/desktop/record/stop", { method: "POST" });
  const data = await response.json();
  if (!response.ok) {
    el.helperStatus.textContent = data.error || "Could not stop helper.";
    if (data.job?.status === "running") el.stopDesktopButton.disabled = false;
    return;
  }
  await pollDesktopJob();
}

async function pollDesktopJob() {
  for (let i = 0; i < 40; i += 1) {
    const response = await fetch("/api/desktop/record/status");
    const data = await response.json();
    const job = data.job;
    if (!job) break;
    const latestLog = job.logs?.[job.logs.length - 1] || "";
    const elapsedMs = Math.max(0, Date.now() - new Date(job.startedAt).getTime());
    updateSessionCard({
      target: job.captureTarget || job.title || "Desktop helper",
      detail: latestLog ? latestLog.slice(0, 140) : `Desktop helper is ${job.status}.`,
      elapsedMs,
      durationMs: Number(job.duration || 0) * 1000
    });
    el.helperStatus.textContent = `${job.status}${latestLog ? ` / ${latestLog.slice(0, 90)}` : ""}`;
    if (job.status === "completed") {
      el.startDesktopButton.disabled = false;
      el.stopDesktopButton.disabled = true;
      el.refreshTargetsButton.disabled = false;
      el.helperStatus.textContent = "Helper recording saved locally.";
      setRecorderState("Saved");
      updateSessionCard({
        target: "Desktop recording saved",
        detail: state.preferences.autoTranscribeAfterRecording
          ? "Saved locally. Automatic transcription is starting now."
          : "Saved locally. Auto-transcribe is off, so nothing was sent to OpenAI.",
        elapsedMs: Number(job.duration || 0) * 1000,
        durationMs: Number(job.duration || 0) * 1000
      });
      await loadRecordings(null);
      if (state.preferences.autoTranscribeAfterRecording) {
        await autoTranscribe();
      }
      return;
    }
    if (job.status === "failed") {
      el.startDesktopButton.disabled = false;
      el.stopDesktopButton.disabled = true;
      el.refreshTargetsButton.disabled = false;
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  el.startDesktopButton.disabled = false;
  el.stopDesktopButton.disabled = true;
  el.refreshTargetsButton.disabled = false;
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

async function loadSettingsStatus() {
  const response = await fetch("/api/settings/status");
  if (!response.ok) return;
  const status = await response.json();
  state.settings.transcriptionLimitBytes = status.openai?.transcriptionLimitBytes || state.settings.transcriptionLimitBytes;
  state.setup.openai = Boolean(status.openai?.configured);
  state.setup.helper = Boolean(status.desktopHelper?.ready);
  state.setup.storage = Boolean(status.storage?.recordingsDir);
  state.setup.macApp = Boolean(status.macApp?.bundleExists);
  renderSetupChecklist();
  renderFieldTest();
  el.settingsStatus.textContent = status.openai?.configured
    ? `OpenAI ready / ${status.openai.transcriptionModel}`
    : "OpenAI key missing";
  el.helperStatus.textContent = status.desktopHelper?.ready
    ? status.desktopHelper.job?.status
      ? `Helper ${status.desktopHelper.job.status}`
      : "Helper ready / ScreenCaptureKit"
    : "Helper not installed yet";
  el.storageStatus.textContent = `${status.storage?.privacyMode || "local"} / ${status.openai?.configured ? "provider gated" : "no provider key"}`;
  if (status.desktopHelper?.ready) {
    await loadDesktopTargets();
  }
}

async function loadDesktopTargets() {
  if (!el.desktopTargetSelect) return;
  const previous = el.desktopTargetSelect.value;
  el.refreshTargetsButton.disabled = true;
  el.desktopTargetSelect.innerHTML = `<option value="">Loading targets...</option>`;
  try {
    const response = await fetch("/api/desktop/targets");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load desktop targets.");
    const targets = data.targets || [];
    state.desktopTargets = targets;
    state.setup.targets = targets.length > 0;
    renderSetupChecklist();
    renderFieldTest();
    if (!targets.length) {
      el.desktopTargetSelect.innerHTML = `<option value="">No targets found</option>`;
      return;
    }
    const displayOptions = targets
      .filter((target) => target.type === "display")
      .map((target) => `<option value="${escapeHtml(desktopTargetKey(target))}">${escapeHtml(target.name)} (${target.width}x${target.height})</option>`);
    const windowOptions = targets
      .filter((target) => target.type === "window")
      .map((target) => `<option value="${escapeHtml(desktopTargetKey(target))}">${escapeHtml(target.name)} (${target.width}x${target.height})</option>`);
    el.desktopTargetSelect.innerHTML = [
      displayOptions.length ? `<optgroup label="Displays">${displayOptions.join("")}</optgroup>` : "",
      windowOptions.length ? `<optgroup label="Windows">${windowOptions.join("")}</optgroup>` : ""
    ].join("");
    if (previous && targets.some((target) => desktopTargetKey(target) === previous)) {
      el.desktopTargetSelect.value = previous;
    }
    const count = targets.filter((target) => target.type === "window").length;
    el.helperStatus.textContent = `Helper ready / ${count} windows available`;
  } catch (error) {
    state.setup.targets = false;
    renderSetupChecklist();
    renderFieldTest();
    el.desktopTargetSelect.innerHTML = `<option value="">Targets unavailable</option>`;
    el.helperStatus.textContent = error.message || "Desktop targets unavailable.";
  } finally {
    el.refreshTargetsButton.disabled = false;
  }
}

function renderChat(recording) {
  const chats = recording.chats || [];
  if (!chats.length) {
    const disabledHint = hasTranscript(recording)
      ? "Choose a suggested question or type your own."
      : "Add a transcript first, then these questions become useful.";
    el.chatLog.innerHTML = `
      <div class="chat-empty">
        <strong>Ask the meeting what happened.</strong>
        <p>${disabledHint}</p>
        <div class="prompt-row">
          <button class="prompt-chip" type="button" data-prompt="Summarize this meeting">Summarize this meeting</button>
          <button class="prompt-chip" type="button" data-prompt="List the action items with owners and timestamps">Action items</button>
          <button class="prompt-chip" type="button" data-prompt="What decisions were made in this meeting?">Decisions</button>
        </div>
      </div>
    `;
    el.chatLog.querySelectorAll(".prompt-chip").forEach((button) => {
      button.addEventListener("click", () => ask(button.dataset.prompt));
    });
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
el.helpButton.addEventListener("click", showHelp);
el.closeHelpButton.addEventListener("click", hideHelp);
el.restartTourButton.addEventListener("click", () => startTour({ force: true }));
el.helpRestartTourButton.addEventListener("click", () => {
  hideHelp();
  startTour({ force: true });
});
el.tourSkipButton.addEventListener("click", () => endTour({ completed: true }));
el.tourBackButton.addEventListener("click", previousTourStep);
el.tourNextButton.addEventListener("click", nextTourStep);
el.startFieldTestButton.addEventListener("click", () => startFieldTest().catch((error) => {
  setCaptureMessage(error.message || "The guided field test failed.", "bad");
}));
el.resetFieldTestButton.addEventListener("click", resetFieldTest);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!el.helpDrawer.hidden) hideHelp();
    if (state.tourActive) endTour({ completed: false });
  }
});
el.newMeetingButton.addEventListener("click", () => {
  state.selectedId = null;
  el.titleInput.value = "Founder call";
  el.recordingTitle.textContent = "Founder call";
  el.transcriptInput.value = "";
  el.notesOutput.innerHTML = renderNotes(null);
  el.chatLog.innerHTML = `<div class="chat-empty"><strong>Ready for a new recording.</strong><p>Record or upload a meeting, then ask questions from the transcript.</p></div>`;
  el.player.removeAttribute("src");
  renderFieldTest(null);
});
el.saveTranscriptButton.addEventListener("click", saveTranscript);
el.uploadInput.addEventListener("change", () => {
  const file = el.uploadInput.files?.[0];
  setUploadMessage(file ? `${file.name} selected (${formatBytes(file.size)}).` : "No file selected.");
});
el.uploadButton.addEventListener("click", () => uploadSelectedFile().catch((error) => {
  el.uploadButton.disabled = false;
  setUploadMessage(error.message || "Upload failed.", "bad");
}));
el.startDesktopButton.addEventListener("click", () => startDesktopRecording().catch((error) => {
  el.startDesktopButton.disabled = false;
  el.stopDesktopButton.disabled = true;
  el.refreshTargetsButton.disabled = false;
  el.helperStatus.textContent = error.message || "Desktop helper failed.";
}));
el.stopDesktopButton.addEventListener("click", () => stopDesktopRecording().catch((error) => {
  el.stopDesktopButton.disabled = false;
  el.helperStatus.textContent = error.message || "Could not stop helper.";
}));
el.refreshTargetsButton.addEventListener("click", () => loadDesktopTargets());
el.autoTranscribeToggle.addEventListener("change", () => {
  if (el.autoTranscribeToggle.checked) {
    const ok = confirm("Auto-transcribe will send future completed recordings to OpenAI using your local API key. The recording stays saved locally, but the audio/video is transmitted for transcription. Turn this on?");
    if (!ok) {
      el.autoTranscribeToggle.checked = false;
      state.preferences.autoTranscribeAfterRecording = false;
      savePreferences();
      return;
    }
  }
  state.preferences.autoTranscribeAfterRecording = el.autoTranscribeToggle.checked;
  savePreferences();
  setCaptureMessage(
    state.preferences.autoTranscribeAfterRecording
      ? "Auto-transcribe is on for future recordings."
      : "Auto-transcribe is off. Recordings stay local until you click Auto-transcribe.",
    "good"
  );
});
el.librarySearchInput.addEventListener("input", renderRecordings);
el.libraryFilterSelect.addEventListener("change", renderRecordings);
el.renameRecordingButton.addEventListener("click", () => renameSelectedRecording().catch((error) => alert(error.message)));
el.archiveRecordingButton.addEventListener("click", () => archiveSelectedRecording().catch((error) => alert(error.message)));
el.deleteRecordingButton.addEventListener("click", () => deleteSelectedRecording().catch((error) => alert(error.message)));
el.exportRecordingButton.addEventListener("click", exportSelectedRecording);
el.autoTranscribeButton.addEventListener("click", () => autoTranscribe().catch((error) => {
  el.autoTranscribeButton.disabled = false;
  el.notesOutput.textContent = error.message || "Automatic transcription failed.";
  setCaptureMessage("Automatic transcription failed. The recording remains saved locally.", "bad");
}));
el.generateNotesButton.addEventListener("click", () => generateNotes().catch((error) => {
  el.generateNotesButton.disabled = false;
  el.notesOutput.textContent = error.message || "Notes generation failed.";
  setCaptureMessage("Notes generation failed. The recording remains saved locally.", "bad");
}));
el.summaryButton.addEventListener("click", () => ask("Summarize this meeting"));
el.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const question = el.questionInput.value.trim();
  if (!question) return;
  el.questionInput.value = "";
  await ask(question);
});

loadPreferences();
updateSessionCard();
loadSettingsStatus();
loadRecordings();
window.setTimeout(() => startTour(), 900);
