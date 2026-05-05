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
  selectedIds: new Set(),
  lastSelectedLibraryId: null,
  recordings: [],
  desktopTargets: [],
  desktopJobStartedAt: "",
  transcriptionPollId: null,
  fieldTest: null,
  tourStep: 0,
  tourActive: false,
  setup: {
    macApp: false,
    storage: false,
    openai: false,
    helper: false,
    targets: false,
    screen: false,
    microphone: false,
    sampleRecording: false
  },
  preferences: {
    autoTranscribeAfterRecording: false
  },
  settings: {
    transcriptionLimitBytes: 25 * 1024 * 1024,
    transcriptionChunkingEnabled: false,
    transcriptionChunkBytes: 22 * 1024 * 1024
  }
};

const DESKTOP_RECORDING_SAFETY_LIMIT_SECONDS = 2 * 60 * 60;
let nativeRequestCounter = 0;

window.__meetingNativeCallbacks = window.__meetingNativeCallbacks || {};
window.__meetingNativeResolve = (id, payload) => {
  const callback = window.__meetingNativeCallbacks[id];
  if (!callback) return;
  delete window.__meetingNativeCallbacks[id];
  callback.resolve(payload);
};
window.__meetingNativeReject = (id, error) => {
  const callback = window.__meetingNativeCallbacks[id];
  if (!callback) return;
  delete window.__meetingNativeCallbacks[id];
  callback.reject(new Error(error?.message || error || "Native desktop recorder failed."));
};

function hasNativeDesktopBridge() {
  return Boolean(window.webkit?.messageHandlers?.meetingNative);
}

function nativeDesktopRequest(action, payload = {}) {
  if (!hasNativeDesktopBridge()) return null;
  nativeRequestCounter += 1;
  const id = `native-${Date.now()}-${nativeRequestCounter}`;
  return new Promise((resolve, reject) => {
    window.__meetingNativeCallbacks[id] = { resolve, reject };
    window.webkit.messageHandlers.meetingNative.postMessage({ id, action, payload });
  });
}

async function desktopApi(action, fetchOptions) {
  const nativePayload = fetchOptions?.body ? JSON.parse(fetchOptions.body) : {};
  const nativeResponse = nativeDesktopRequest(action, nativePayload);
  if (nativeResponse) return nativeResponse;
  const response = await fetch(actionToDesktopPath(action), fetchOptions);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Desktop recorder request failed.");
  return data;
}

function actionToDesktopPath(action) {
  return {
    permissions: "/api/desktop/permissions",
    targets: "/api/desktop/targets",
    startRecording: "/api/desktop/record/start",
    stopRecording: "/api/desktop/record/stop",
    recordingStatus: "/api/desktop/record/status"
  }[action] || action;
}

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
  desktopTargetSelect: document.querySelector("#desktopTargetSelect"),
  desktopDurationInput: document.querySelector("#desktopDurationInput"),
  refreshTargetsButton: document.querySelector("#refreshTargetsButton"),
  startDesktopButton: document.querySelector("#startDesktopButton"),
  stopDesktopButton: document.querySelector("#stopDesktopButton"),
  storageStatus: document.querySelector("#storageStatus"),
  autoTranscribeToggle: document.querySelector("#autoTranscribeToggle"),
  fieldTestStatus: document.querySelector("#fieldTestStatus"),
  fieldTestDetail: document.querySelector("#fieldTestDetail"),
  fieldTestChecklist: document.querySelector("#fieldTestChecklist"),
  startFieldTestButton: document.querySelector("#startFieldTestButton"),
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
  selectVisibleButton: document.querySelector("#selectVisibleButton"),
  clearSelectionButton: document.querySelector("#clearSelectionButton"),
  renameRecordingButton: document.querySelector("#renameRecordingButton"),
  exportRecordingButton: document.querySelector("#exportRecordingButton"),
  archiveRecordingButton: document.querySelector("#archiveRecordingButton"),
  deleteRecordingButton: document.querySelector("#deleteRecordingButton"),
  selectionSummary: document.querySelector("#selectionSummary"),
  player: document.querySelector("#player"),
  selectedMeta: document.querySelector("#selectedMeta"),
  selectedStatus: document.querySelector("#selectedStatus"),
  chatLog: document.querySelector("#chatLog"),
  chatForm: document.querySelector("#chatForm"),
  questionInput: document.querySelector("#questionInput")
};

const tourSteps = [
  {
    view: "settings",
    target: "[data-tour-target='readiness']",
    title: "Start with readiness",
    text: "This tells you whether the local app, desktop recorder, permissions, OpenAI key, and smoke recording are ready."
  },
  {
    view: "settings",
    target: "[data-tour-target='setup']",
    title: "Choose the real capture path",
    text: "For Zoom or Meet, use the desktop recorder. Pick a display or meeting window, start recording, then stop when the meeting ends."
  },
  {
    view: "recorder",
    target: "[data-tour-target='capture']",
    title: "Name and record the meeting",
    text: "The name field is just the title for this recording. Pick your display or meeting window, then start recording. It keeps going until you stop it."
  },
  {
    view: "notes",
    target: "[data-tour-target='intelligence']",
    title: "Transcribe when you choose",
    text: "Recordings stay local until you click Auto-transcribe or enable auto-transcribe. Notes and chat need a transcript first."
  },
  {
    view: "library",
    target: "[data-tour-target='library']",
    title: "Keep meeting memory organized",
    text: "Search, filter, rename, archive, export, or delete recordings from the library once they are saved."
  },
  {
    view: "notes",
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

function loadFieldTest() {
  try {
    state.fieldTest = JSON.parse(localStorage.getItem("meeting-intelligence-field-test") || "null");
  } catch {
    state.fieldTest = null;
  }
}

function saveFieldTest(recording) {
  state.fieldTest = {
    passedAt: new Date().toISOString(),
    recordingId: recording.id,
    title: recording.title
  };
  localStorage.setItem("meeting-intelligence-field-test", JSON.stringify(state.fieldTest));
  renderFieldTestCard();
}

function savePreferences() {
  localStorage.setItem("meeting-intelligence-preferences", JSON.stringify(state.preferences));
}

function updateSessionCard({ target = "No active recording", detail = "Choose a display or window, then start recording. Click Stop recording when the meeting ends.", elapsedMs = 0, durationMs = 0 } = {}) {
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
      label: "Desktop recorder",
      detail: state.setup.helper ? "Native Mac recorder is installed" : "Build the native Mac recorder"
    },
    {
      key: "targets",
      label: "Capture targets",
      detail: state.setup.targets ? "Displays/windows are available" : "Grant Screen Recording permission"
    },
    {
      key: "microphone",
      label: "Microphone",
      detail: state.setup.microphone ? "Microphone permission is ready" : "Grant Microphone permission"
    },
    {
      key: "sampleRecording",
      label: "Smoke recording",
      detail: state.setup.sampleRecording ? "At least one local recording exists" : "Make one short recording to confirm saving works"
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

function renderFieldTestCard() {
  if (!el.fieldTestStatus || !el.fieldTestChecklist) return;
  const passed = Boolean(state.fieldTest?.passedAt);
  el.fieldTestStatus.textContent = passed
    ? `Passed ${new Date(state.fieldTest.passedAt).toLocaleString()}`
    : "Needs 60-second field test";
  el.fieldTestDetail.textContent = passed
    ? `Last passed with "${state.fieldTest.title || "Desktop recording"}".`
    : "Use the desktop recorder for a real Zoom or Meet-style check: record 60 seconds, transcribe, generate notes, then ask one question.";
  const items = [
    ["helper", "Helper"],
    ["screen", "Screen"],
    ["microphone", "Mic"],
    ["openai", "OpenAI"]
  ];
  el.fieldTestChecklist.innerHTML = items
    .map(([key, label]) => `<span class="${state.setup[key] ? "ready" : ""}">${state.setup[key] ? "Ready" : "Todo"}: ${escapeHtml(label)}</span>`)
    .join("");
}

function clearTourFocus() {
  document.querySelectorAll(".tour-focus").forEach((item) => item.classList.remove("tour-focus"));
}

function renderTourStep() {
  if (!el.onboardingOverlay) return;
  const step = tourSteps[state.tourStep];
  setActiveView(step.view || "recorder", { scroll: false });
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

function setActiveView(view, { scroll = true } = {}) {
  const safeView = ["recorder", "library", "notes", "settings"].includes(view) ? view : "recorder";
  document.querySelectorAll("[data-view]").forEach((page) => {
    page.classList.toggle("active", page.dataset.view === safeView);
  });
  document.querySelectorAll("[data-view-button]").forEach((button) => {
    button.classList.toggle("active", button.dataset.viewButton === safeView);
  });
  if (window.location.hash !== `#${safeView}`) {
    history.replaceState(null, "", `#${safeView}`);
  }
  if (scroll) {
    document.querySelector(".workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function viewFromHash() {
  return window.location.hash.replace("#", "") || "recorder";
}

function cleanDesktopLog(message = "") {
  const text = String(message || "").trim();
  if (!text) return "";
  if (/build complete/i.test(text)) return "";
  if (/swift build/i.test(text)) return "";
  return text;
}

function isDesktopJobFresh(job = {}) {
  if (!job.startedAt) return false;
  const started = new Date(job.startedAt).getTime();
  if (!Number.isFinite(started)) return false;
  const expectedMs = Math.max(5, Number(job.duration || DESKTOP_RECORDING_SAFETY_LIMIT_SECONDS)) * 1000;
  return Date.now() - started < expectedMs + 15000;
}

function friendlyDesktopStatus(job = {}) {
  const status = job.status || "idle";
  const latestLog = cleanDesktopLog(job.logs?.[job.logs.length - 1] || "");
  if (status === "running" && !isDesktopJobFresh(job)) return "Ready to record your screen or a meeting window.";
  if (status === "running") return "Recording now...";
  if (status === "starting") return "Starting recorder...";
  if (status === "stopping") return "Stopping and saving...";
  if (status === "completed") return "Recording saved locally.";
  if (status === "failed") return latestLog || "Recording failed. Check permissions and try again.";
  return latestLog || "Recorder ready.";
}

function sourceTypeLabel(recording) {
  const type = recording.sourceType || "browser";
  if (type === "desktop") return "Desktop recording";
  if (type === "upload") return "Upload";
  return recording.sourceLabel || "Browser";
}

function canChunkMediaName(filename = "") {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  return ["mp3", "mp4", "m4a", "wav", "mov"].includes(ext);
}

function transcriptionReadiness(recording) {
  if (!recording) {
    return {
      ok: false,
      tone: "",
      message: "Select a recording to check transcription readiness."
    };
  }
  if (recording.transcriptionStatus === "ready") {
    return {
      ok: true,
      tone: "good",
      message: recording.transcriptionMode === "chunked"
        ? `Transcript ready from ${recording.transcriptionChunkCount || "multiple"} local audio chunks. File size: ${formatBytes(recording.sizeBytes)}.`
        : `Transcript ready. File size: ${formatBytes(recording.sizeBytes)}.`
    };
  }
  if (recording.transcriptionStatus === "transcribing") {
    const job = recording.transcriptionJob || {};
    return {
      ok: false,
      tone: "",
      message: job.message || "Transcription is running. Keep this app open until it finishes."
    };
  }
  if (recording.sizeBytes > state.settings.transcriptionLimitBytes) {
    if (state.settings.transcriptionChunkingEnabled) {
      if (!canChunkMediaName(recording.file || "")) {
        return {
          ok: false,
          tone: "bad",
          message: `This longer ${String(recording.file || "recording").split(".").pop()?.toUpperCase() || "file"} recording is above the one-pass limit. Use desktop-recorded MP4 or upload MP4, M4A, MP3, or WAV for long-recording chunking.`
        };
      }
      if (!state.setup.openai) {
        return {
          ok: false,
          tone: "",
          message: `This longer recording can be split into local audio chunks, but the OpenAI key is not configured.`
        };
      }
      return {
        ok: true,
        tone: "good",
        message: `Long Mac-readable recording ready: ${formatBytes(recording.sizeBytes)} will be split into local ${formatBytes(state.settings.transcriptionChunkBytes)} audio chunks before transcription.`
      };
    }
    return {
      ok: false,
      tone: "bad",
      message: `This recording is ${formatBytes(recording.sizeBytes)}, above the current ${formatBytes(state.settings.transcriptionLimitBytes)} one-pass transcription limit. Chunking is not available on this machine yet.`
    };
  }
  if (!state.setup.openai) {
    return {
      ok: false,
      tone: "",
      message: `Recording is within the ${formatBytes(state.settings.transcriptionLimitBytes)} transcription limit, but the OpenAI key is not configured.`
    };
  }
  return {
    ok: true,
    tone: "good",
    message: `Ready to transcribe: ${formatBytes(recording.sizeBytes)} of ${formatBytes(state.settings.transcriptionLimitBytes)}.`
  };
}

function renderSelectedStatus(recording) {
  if (!el.selectedStatus || !el.autoTranscribeButton) return;
  const readiness = transcriptionReadiness(recording);
  const canRetry = Boolean(
    recording &&
    recording.transcriptionStatus === "failed" &&
    (recording.sizeBytes <= state.settings.transcriptionLimitBytes || state.settings.transcriptionChunkingEnabled) &&
    (recording.sizeBytes <= state.settings.transcriptionLimitBytes || canChunkMediaName(recording.file || "")) &&
    state.setup.openai
  );
  el.selectedStatus.textContent = readiness.message;
  el.selectedStatus.className = `selected-status ${readiness.tone}`.trim();
  el.autoTranscribeButton.disabled = Boolean(recording) && !readiness.ok && !canRetry;
  el.autoTranscribeButton.title = readiness.ok || !recording ? "" : readiness.message;
  el.autoTranscribeButton.textContent = recording?.transcriptionStatus === "failed" ? "Retry transcription" : "Auto-transcribe";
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

function explainCaptureError(error) {
  const name = error?.name || "";
  const message = error?.message || "";
  const permissionDenied = ["NotAllowedError", "SecurityError", "Permission denied"].some((term) => {
    return name.includes(term) || message.includes(term);
  });

  if (permissionDenied) {
    return "Screen or mic permission was denied. For real meetings, use the recommended desktop recorder and allow Screen Recording/Microphone when macOS asks.";
  }

  if (name === "NotFoundError") {
    return "No capture source was available. Open the window you want to record, refresh the list, and try again.";
  }

  if (name === "AbortError") {
    return "Screen selection was cancelled. Nothing was recorded.";
  }

  return message || "Could not start recording. Refresh the display/window list, check permissions, and try again.";
}

function desktopPermissionHelpMessage(message = "") {
  const text = String(message || "");
  if (/Screen Recording permission is required|permission/i.test(text)) {
    return "Screen Recording looks enabled, but macOS may still be holding the old app build. Quit Meeting Intelligence, toggle Meeting Intelligence off and back on in Screen & System Audio Recording, then reopen the app.";
  }
  return text || "Could not load displays and windows.";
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
    setCaptureMessage("This browser cannot record screen/window video. Use the recommended desktop recorder or upload an existing file.", "bad");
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
  if (el.pipelineTestButton) el.pipelineTestButton.disabled = true;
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
  if (el.pipelineTestButton) el.pipelineTestButton.disabled = false;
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

  if (file.size > state.settings.transcriptionLimitBytes && (!state.settings.transcriptionChunkingEnabled || !canChunkMediaName(file.name))) {
    setUploadMessage(
      state.settings.transcriptionChunkingEnabled
        ? `That long ${file.name.split(".").pop()?.toUpperCase() || "file"} upload may not be readable by the Mac chunker. Use MP4, M4A, MP3, or WAV for long recordings.`
        : `That file is ${formatBytes(file.size)}. Keep uploads under ${formatBytes(state.settings.transcriptionLimitBytes)} because chunking is not available on this machine yet.`,
      "bad"
    );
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
  setUploadMessage(
    file.size > state.settings.transcriptionLimitBytes
      ? "Upload saved locally. Auto-transcribe will split it into local audio chunks first."
      : "Upload saved locally. Click Auto-transcribe when ready.",
    "good"
  );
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
  const existingIds = new Set(state.recordings.map((recording) => recording.id));
  state.selectedIds = new Set([...state.selectedIds].filter((id) => existingIds.has(id)));
  if (state.selectedId && !existingIds.has(state.selectedId)) state.selectedId = null;
  if (state.lastSelectedLibraryId && !existingIds.has(state.lastSelectedLibraryId)) state.lastSelectedLibraryId = null;
  state.setup.sampleRecording = state.recordings.length > 0;
  el.recordingCount.textContent = `${state.recordings.length} saved`;
  renderSetupChecklist();
  renderRecordings();
  if (selectId) selectRecording(selectId);
  else if (state.recordings[0]) selectRecording(state.recordings[0].id);
}

function renderRecordings() {
  const visibleRecordings = filteredRecordings();
  const visibleIds = new Set(visibleRecordings.map((recording) => recording.id));
  state.selectedIds = new Set([...state.selectedIds].filter((id) => visibleIds.has(id)));
  if (state.lastSelectedLibraryId && !visibleIds.has(state.lastSelectedLibraryId)) {
    state.lastSelectedLibraryId = state.selectedId && visibleIds.has(state.selectedId) ? state.selectedId : null;
  }
  renderLibrarySelectionSummary();
  if (!state.recordings.length) {
    el.recordingsTable.innerHTML = `<div class="notes-output">No meetings yet. Record one above to start the library.</div>`;
    return;
  }
  if (!visibleRecordings.length) {
    el.recordingsTable.innerHTML = `<div class="notes-output">No recordings match this search/filter.</div>`;
    return;
  }
  el.recordingsTable.innerHTML = visibleRecordings
    .map((recording) => `
      <button class="recording-row ${recording.id === state.selectedId ? "active" : ""} ${state.selectedIds.has(recording.id) ? "selected" : ""} ${recording.archived ? "archived" : ""}" data-id="${recording.id}" aria-pressed="${state.selectedIds.has(recording.id) ? "true" : "false"}">
        <span>
          <strong>${escapeHtml(recording.title)}</strong>
          <small>${escapeHtml(sourceTypeLabel(recording))}${recording.captureTarget ? ` &middot; ${escapeHtml(recording.captureTarget)}` : ""} &middot; ${new Date(recording.createdAt).toLocaleString()} &middot; ${formatDuration(recording.durationMs)} &middot; ${formatBytes(recording.sizeBytes)}</small>
        </span>
        <small>${recording.archived ? "archived" : recording.transcriptionStatus || recording.status}</small>
      </button>
    `)
    .join("");
  document.querySelectorAll(".recording-row").forEach((button) => {
    button.addEventListener("click", (event) => handleLibraryRowClick(button.dataset.id, event));
  });
}

function renderLibrarySelectionSummary() {
  const count = state.selectedIds.size;
  const selected = selectedLibraryRecordings();
  const allSelectedArchived = selected.length > 0 && selected.every((recording) => recording.archived);
  if (el.selectionSummary) {
    el.selectionSummary.textContent = count === 1 ? "1 selected" : `${count} selected`;
  }
  if (el.deleteRecordingButton) {
    el.deleteRecordingButton.textContent = count > 1 ? `Delete ${count}` : "Delete";
  }
  if (el.archiveRecordingButton) {
    const baseLabel = allSelectedArchived ? "Restore" : "Archive";
    el.archiveRecordingButton.textContent = count > 1 ? `${baseLabel} ${count}` : baseLabel;
  }
  if (el.renameRecordingButton) el.renameRecordingButton.disabled = count > 1;
  if (el.exportRecordingButton) el.exportRecordingButton.disabled = count > 1;
}

function selectVisibleRecordings() {
  const visibleRecordings = filteredRecordings();
  state.selectedIds = new Set(visibleRecordings.map((recording) => recording.id));
  const first = visibleRecordings[0];
  if (first) selectRecording(first.id, { preserveMultiSelection: true });
  else renderRecordings();
}

function clearLibrarySelection() {
  state.selectedIds = new Set();
  state.lastSelectedLibraryId = null;
  renderRecordings();
}

function handleLibraryRowClick(id, event = {}) {
  const visibleRecordings = filteredRecordings();
  const visibleIds = visibleRecordings.map((recording) => recording.id);
  const isRangeSelect = Boolean(event.shiftKey && state.lastSelectedLibraryId && visibleIds.includes(state.lastSelectedLibraryId));
  const isToggleSelect = Boolean(event.metaKey || event.ctrlKey);

  if (isRangeSelect) {
    const start = visibleIds.indexOf(state.lastSelectedLibraryId);
    const end = visibleIds.indexOf(id);
    const [from, to] = start < end ? [start, end] : [end, start];
    state.selectedIds = new Set(visibleIds.slice(from, to + 1));
    selectRecording(id, { preserveMultiSelection: true, updateLastSelection: false });
    return;
  }

  if (isToggleSelect) {
    if (state.selectedIds.has(id)) {
      state.selectedIds.delete(id);
      if (state.selectedId === id) {
        state.selectedId = [...state.selectedIds][0] || null;
      }
    } else {
      state.selectedIds.add(id);
      state.selectedId = id;
    }
    state.lastSelectedLibraryId = id;
    if (state.selectedId) selectRecording(state.selectedId, { preserveMultiSelection: true });
    else renderRecordings();
    return;
  }

  state.selectedIds = new Set([id]);
  selectRecording(id, { preserveMultiSelection: true });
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

function selectRecording(id, { preserveMultiSelection = false, updateLastSelection = true } = {}) {
  const recording = state.recordings.find((item) => item.id === id);
  if (!recording) return;
  state.selectedId = id;
  if (!preserveMultiSelection) state.selectedIds = new Set([id]);
  if (updateLastSelection) state.lastSelectedLibraryId = id;
  el.player.src = `/recordings/${recording.file}`;
  const target = recording.captureTarget ? ` / ${recording.captureTarget}` : "";
  el.selectedMeta.textContent = `${recording.title} / ${sourceTypeLabel(recording)}${target} / ${formatDuration(recording.durationMs)} / ${recording.mimeType}`;
  el.transcriptInput.value = recording.transcriptText || "";
  el.notesOutput.textContent = notesText(recording);
  el.archiveRecordingButton.textContent = recording.archived ? "Restore" : "Archive";
  renderSelectedStatus(recording);
  renderChat(recording);
  renderRecordings();
  if (isTranscriptionActive(recording.transcriptionJob || {})) {
    void pollTranscriptionStatus(recording.id);
  }
}

function transcriptionProgressText(job = {}) {
  if (job.status === "chunking") return job.message || "Splitting recording into local audio chunks...";
  if (job.status === "transcribing") {
    if (job.totalChunks > 1) return job.message || `Transcribing chunk ${job.currentChunk} of ${job.totalChunks}...`;
    return job.message || "Transcribing the recording...";
  }
  if (job.status === "generating_notes") return job.message || "Generating meeting notes...";
  if (job.status === "ready") return job.message || "Transcription and notes are ready.";
  if (job.status === "failed") return job.failureReason || "Transcription failed.";
  return job.message || "Preparing transcription...";
}

function isTranscriptionActive(job = {}) {
  return ["preparing", "chunking", "transcribing", "generating_notes"].includes(job.status);
}

async function pollTranscriptionStatus(id) {
  clearInterval(state.transcriptionPollId);
  const tick = async () => {
    const response = await fetch(`/api/recordings/${id}/transcribe/status`);
    const data = await response.json();
    if (!response.ok) {
      clearInterval(state.transcriptionPollId);
      state.transcriptionPollId = null;
      el.autoTranscribeButton.disabled = false;
      el.notesOutput.textContent = data.error || "Could not check transcription status.";
      return false;
    }
    const job = data.job || {};
    if (data.recording) {
      const index = state.recordings.findIndex((item) => item.id === data.recording.id);
      if (index >= 0) state.recordings[index] = data.recording;
      else state.recordings.unshift(data.recording);
      if (state.selectedId === data.recording.id) {
        el.transcriptInput.value = data.recording.transcriptText || "";
        el.notesOutput.textContent = isTranscriptionActive(job) ? transcriptionProgressText(job) : notesText(data.recording);
        renderSelectedStatus(data.recording);
        renderChat(data.recording);
      }
      renderRecordings();
    }
    updateSessionCard({
      target: "Transcription",
      detail: transcriptionProgressText(job),
      elapsedMs: job.startedAt ? Math.max(0, Date.now() - new Date(job.startedAt).getTime()) : 0,
      durationMs: job.totalChunks > 0 ? job.totalChunks * 1000 : 0
    });
    const active = isTranscriptionActive(job);
    if (!active) {
      clearInterval(state.transcriptionPollId);
      state.transcriptionPollId = null;
      el.autoTranscribeButton.disabled = false;
      if (job.status === "ready") setCaptureMessage("Automatic transcription completed and the meeting notes were refreshed.", "good");
      if (job.status === "failed") setCaptureMessage("Automatic transcription failed. Use Retry transcription after checking the status message.", "bad");
      await loadRecordings(id);
    }
    return active;
  };
  const active = await tick();
  if (active && !state.transcriptionPollId) {
    state.transcriptionPollId = setInterval(() => {
      void tick();
    }, 1200);
  }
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

function selectedLibraryRecordings() {
  const ids = state.selectedIds.size ? state.selectedIds : new Set(state.selectedId ? [state.selectedId] : []);
  return state.recordings.filter((recording) => ids.has(recording.id));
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
  const recordings = selectedLibraryRecordings();
  if (!recordings.length) return alert("Select one or more recordings first.");
  const shouldRestore = recordings.every((recording) => recording.archived);
  const archived = !shouldRestore;
  el.archiveRecordingButton.disabled = true;
  const failures = [];
  for (const recording of recordings) {
    try {
      const response = await fetch(`/api/recordings/${recording.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ archived })
      });
      const data = await response.json();
      if (!response.ok) failures.push(data.error || `Could not update "${recording.title}".`);
    } catch (error) {
      failures.push(error.message || `Could not update "${recording.title}".`);
    }
  }
  el.archiveRecordingButton.disabled = false;
  if (failures.length) {
    await loadRecordings(state.selectedId);
    return alert(`Some recordings could not be updated:\n\n${failures.join("\n")}`);
  }
  state.selectedIds = new Set();
  state.lastSelectedLibraryId = null;
  await loadRecordings(state.selectedId);
  setCaptureMessage(
    archived
      ? `${recordings.length === 1 ? "Recording" : `${recordings.length} recordings`} archived.`
      : `${recordings.length === 1 ? "Recording" : `${recordings.length} recordings`} restored.`,
    "good"
  );
}

async function deleteSelectedRecording() {
  const recordings = selectedLibraryRecordings();
  if (!recordings.length) return alert("Select one or more recordings first.");
  const titlePreview = recordings.length === 1
    ? `"${recordings[0].title}"`
    : `${recordings.length} recordings`;
  const ok = confirm(`Delete ${titlePreview} from this Mac?\n\nThis removes the selected local media ${recordings.length === 1 ? "file" : "files"} and metadata from this project folder.`);
  if (!ok) return;
  el.deleteRecordingButton.disabled = true;
  const failures = [];
  for (const recording of recordings) {
    try {
      const response = await fetch(`/api/recordings/${recording.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) failures.push(data.error || `Could not delete "${recording.title}".`);
    } catch (error) {
      failures.push(error.message || `Could not delete "${recording.title}".`);
    }
  }
  el.deleteRecordingButton.disabled = false;
  if (failures.length) {
    await loadRecordings(state.selectedId);
    return alert(`Some recordings could not be deleted:\n\n${failures.join("\n")}`);
  }
  state.selectedId = null;
  state.selectedIds = new Set();
  state.lastSelectedLibraryId = null;
  await loadRecordings(null);
  setCaptureMessage(recordings.length === 1 ? "Recording deleted locally." : `${recordings.length} recordings deleted locally.`, "good");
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
  const recording = selectedRecording();
  const readiness = transcriptionReadiness(recording);
  const canRetry = Boolean(
    recording &&
    recording.transcriptionStatus === "failed" &&
    (recording.sizeBytes <= state.settings.transcriptionLimitBytes || state.settings.transcriptionChunkingEnabled) &&
    (recording.sizeBytes <= state.settings.transcriptionLimitBytes || canChunkMediaName(recording.file || "")) &&
    state.setup.openai
  );
  if (!readiness.ok && !canRetry) {
    el.notesOutput.textContent = readiness.message;
    renderSelectedStatus(recording);
    setCaptureMessage("Automatic transcription did not run. Check the selected recording status in Notes.", "bad");
    return;
  }
  el.autoTranscribeButton.disabled = true;
  el.notesOutput.textContent = recording.sizeBytes > state.settings.transcriptionLimitBytes
    ? "Transcription requested. This longer recording will be split into local audio chunks before each chunk is sent to OpenAI."
    : "Transcription requested. This will call OpenAI only if the local .env key is configured.";
  const response = await fetch(`/api/recordings/${state.selectedId}/transcribe`, {
    method: "POST"
  });
  const data = await response.json();
  if (!response.ok) {
    el.autoTranscribeButton.disabled = false;
    el.notesOutput.textContent = data.error || "Automatic transcription is not connected yet.";
    renderSelectedStatus(data.recording || recording);
    setCaptureMessage("Automatic transcription did not run. The local recorder still works.", "bad");
    return;
  }
  await pollTranscriptionStatus(data.recording.id);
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
    el.helperStatus.textContent = "Choose what to record first.";
    return;
  }
  const title = el.titleInput.value.trim() || "New meeting";
  const duration = Math.min(
    DESKTOP_RECORDING_SAFETY_LIMIT_SECONDS,
    Math.max(60, Number(el.desktopDurationInput.value || DESKTOP_RECORDING_SAFETY_LIMIT_SECONDS))
  );
  state.desktopJobStartedAt = new Date().toISOString();
  el.startDesktopButton.disabled = true;
  el.stopDesktopButton.disabled = false;
  el.refreshTargetsButton.disabled = true;
  setRecorderState("Desktop recording");
  updateSessionCard({
    target: target.name,
    detail: `Recording this ${target.type}. Click Stop recording when the meeting ends.`,
    elapsedMs: 0,
    durationMs: 0
  });
  el.helperStatus.textContent = "Starting recording...";
  try {
    await desktopApi("startRecording", {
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
  } catch (error) {
    el.helperStatus.textContent = error.message || "Desktop recorder could not start.";
    el.startDesktopButton.disabled = false;
    el.stopDesktopButton.disabled = true;
    el.refreshTargetsButton.disabled = false;
    return;
  }
  await pollDesktopJob();
}

function setupFieldTest() {
  setActiveView("recorder");
  el.titleInput.value = "60-second real meeting test";
  el.recordingTitle.textContent = "60-second real meeting test";
  el.desktopDurationInput.value = String(DESKTOP_RECORDING_SAFETY_LIMIT_SECONDS);
  setCaptureMessage("Field test ready: choose the Zoom/Meet window or display, click Start recording, talk for about 60 seconds, then click Stop recording. After it saves, transcribe it and ask one question.", "good");
  updateSessionCard({
    target: "60-second field test",
    detail: "Record about 60 seconds, stop manually, then transcribe and ask one question to mark V1 as field-tested.",
    elapsedMs: 0,
    durationMs: 0
  });
}

function maybeMarkFieldTestPassed(recording) {
  if (!recording) return;
  const hasRealLength = Number(recording.durationMs || 0) >= 55000;
  const hasTranscript = recording.transcriptionStatus === "ready";
  const hasChat = Array.isArray(recording.chats) && recording.chats.some((message) => message.role === "user");
  if (recording.sourceType === "desktop" && hasRealLength && hasTranscript && hasChat) {
    saveFieldTest(recording);
  }
}

async function stopDesktopRecording() {
  el.stopDesktopButton.disabled = true;
  el.helperStatus.textContent = "Stopping and saving recording...";
  try {
    await desktopApi("stopRecording", { method: "POST" });
  } catch (error) {
    el.helperStatus.textContent = error.message || "Could not stop helper.";
    el.stopDesktopButton.disabled = false;
    return;
  }
  await pollDesktopJob();
}

async function pollDesktopJob() {
  for (let i = 0; i < 40; i += 1) {
    const data = await desktopApi("recordingStatus");
    const job = data.job;
    if (!job) break;
    const friendlyStatus = friendlyDesktopStatus(job);
    const elapsedMs = Math.max(0, Date.now() - new Date(job.startedAt).getTime());
    updateSessionCard({
      target: job.captureTarget || job.title || "Desktop recording",
      detail: job.status === "running"
        ? `Recording ${formatDuration(elapsedMs)}. Click Stop recording when the meeting ends.`
        : friendlyStatus,
      elapsedMs,
      durationMs: 0
    });
    el.helperStatus.textContent = friendlyStatus;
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
        elapsedMs: Math.max(0, Date.now() - new Date(job.startedAt).getTime()),
        durationMs: 0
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
  maybeMarkFieldTestPassed(data.recording);
}

async function loadSettingsStatus() {
  const response = await fetch("/api/settings/status");
  if (!response.ok) return;
  const status = await response.json();
  state.settings.transcriptionLimitBytes = status.openai?.transcriptionLimitBytes || state.settings.transcriptionLimitBytes;
  state.settings.transcriptionChunkingEnabled = Boolean(status.openai?.chunkingEnabled);
  state.settings.transcriptionChunkBytes = status.openai?.chunkMaxBytes || state.settings.transcriptionChunkBytes;
  state.setup.openai = Boolean(status.openai?.configured);
  state.setup.helper = Boolean(status.desktopHelper?.ready);
  state.setup.storage = Boolean(status.storage?.recordingsDir);
  state.setup.macApp = Boolean(status.macApp?.bundleExists);
  renderSetupChecklist();
  renderFieldTestCard();
  renderSelectedStatus(selectedRecording());
  el.settingsStatus.textContent = status.openai?.configured
    ? `OpenAI ready / ${status.openai.transcriptionModel}`
    : "OpenAI key missing";
  el.helperStatus.textContent = status.desktopHelper?.ready
    ? status.desktopHelper.job?.status
      ? friendlyDesktopStatus(status.desktopHelper.job)
      : "Ready to record your screen or a meeting window."
    : "Desktop recorder is not installed yet.";
  el.storageStatus.textContent = `${status.storage?.privacyMode || "local"} / ${status.openai?.configured ? "provider gated" : "no provider key"}`;
  if (status.desktopHelper?.ready) {
    await loadDesktopPermissions();
    await loadDesktopTargets();
  }
}

async function loadDesktopPermissions() {
  try {
    const data = await desktopApi("permissions");
    state.setup.screen = Boolean(data.screenRecordingGranted);
    state.setup.microphone = data.microphoneStatus === "authorized";
  } catch {
    state.setup.screen = false;
    state.setup.microphone = false;
  }
  renderSetupChecklist();
  renderFieldTestCard();
}

async function loadDesktopTargets() {
  if (!el.desktopTargetSelect) return;
  const previous = el.desktopTargetSelect.value;
  el.refreshTargetsButton.disabled = true;
  el.desktopTargetSelect.innerHTML = `<option value="">Loading displays and windows...</option>`;
  try {
    const data = await desktopApi("targets");
    const targets = data.targets || [];
    state.desktopTargets = targets;
    state.setup.targets = targets.length > 0;
    renderSetupChecklist();
    renderFieldTestCard();
    if (!targets.length) {
      el.desktopTargetSelect.innerHTML = `<option value="">No displays or windows found</option>`;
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
    const windowCount = targets.filter((target) => target.type === "window").length;
    const displayCount = targets.filter((target) => target.type === "display").length;
    el.helperStatus.textContent = `Ready. ${displayCount} display${displayCount === 1 ? "" : "s"} and ${windowCount} window${windowCount === 1 ? "" : "s"} available.`;
  } catch (error) {
    state.setup.targets = false;
    renderSetupChecklist();
    renderFieldTestCard();
    el.desktopTargetSelect.innerHTML = `<option value="">Display/window list unavailable</option>`;
    el.helperStatus.textContent = desktopPermissionHelpMessage(error.message);
  } finally {
    el.refreshTargetsButton.disabled = false;
  }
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

document.querySelectorAll("[data-view-button]").forEach((button) => {
  button.addEventListener("click", () => {
    setActiveView(button.dataset.viewButton);
  });
});

el.titleInput.addEventListener("input", () => {
  el.recordingTitle.textContent = el.titleInput.value.trim() || "Untitled meeting";
});
el.recordButton.addEventListener("click", () => startRecording().catch((error) => {
  setRecorderState("Idle");
  el.recordButton.disabled = false;
  if (el.pipelineTestButton) el.pipelineTestButton.disabled = false;
  el.stopButton.disabled = true;
  setCaptureMessage(explainCaptureError(error), "bad");
}));
el.pipelineTestButton?.addEventListener("click", () => runPipelineTest().catch((error) => {
  setRecorderState("Idle");
  el.recordButton.disabled = false;
  if (el.pipelineTestButton) el.pipelineTestButton.disabled = false;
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
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!el.helpDrawer.hidden) hideHelp();
    if (state.tourActive) endTour({ completed: false });
  }
});
el.newMeetingButton.addEventListener("click", () => {
  setActiveView("recorder");
  state.selectedId = null;
  el.titleInput.value = "New meeting";
  el.recordingTitle.textContent = "New meeting";
  el.transcriptInput.value = "";
  el.notesOutput.textContent = "Ready for a new recording.";
  el.chatLog.innerHTML = "";
  el.player.removeAttribute("src");
  renderSelectedStatus(null);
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
  el.helperStatus.textContent = error.message || "Desktop recorder failed.";
}));
el.stopDesktopButton.addEventListener("click", () => stopDesktopRecording().catch((error) => {
  el.stopDesktopButton.disabled = false;
  el.helperStatus.textContent = error.message || "Could not stop recording.";
}));
el.refreshTargetsButton.addEventListener("click", () => loadDesktopTargets());
el.startFieldTestButton.addEventListener("click", setupFieldTest);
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
el.selectVisibleButton.addEventListener("click", selectVisibleRecordings);
el.clearSelectionButton.addEventListener("click", clearLibrarySelection);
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
window.addEventListener("hashchange", () => setActiveView(viewFromHash(), { scroll: false }));

setActiveView(viewFromHash(), { scroll: false });
loadPreferences();
loadFieldTest();
el.recordingTitle.textContent = el.titleInput.value.trim() || "New meeting";
updateSessionCard();
renderFieldTestCard();
loadSettingsStatus();
loadRecordings();
window.setTimeout(() => startTour(), 900);
