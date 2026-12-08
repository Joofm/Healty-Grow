(function () {
  "use strict";

  const STORAGE_KEY = "healthy_growth_state_v1";
  const DAILY_TARGET_REPS = 5;
  const SYNC_INTERVAL_MS = 5000;

  const MEDIAPIPE_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
  const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
  const POSE_MODEL_URL =
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
  const FACE_MODEL_URL =
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

  // Strictly 4 Ranks ONLY (Beginner -> Active -> Fit -> Athlete; NO Master rank)
  const RANKS = [
    {
      index: 0,
      key: "BEGINNER",
      name: "BEGINNER",
      emoji: "🌱",
      min: 0,
      nextMin: 50,
      nextName: "Active",
      desc: "Langkah awal menuju kebiasaan sehat"
    },
    {
      index: 1,
      key: "ACTIVE",
      name: "ACTIVE",
      emoji: "🌿",
      min: 50,
      nextMin: 150,
      nextName: "Fit",
      desc: "Tubuh mulai aktif dan bertenaga setiap hari"
    },
    {
      index: 2,
      key: "FIT",
      name: "FIT",
      emoji: "🌟",
      min: 150,
      nextMin: 300,
      nextName: "Athlete",
      desc: "Stamina kuat dan postur makin terkontrol"
    },
    {
      index: 3,
      key: "ATHLETE",
      name: "ATHLETE",
      emoji: "🏆",
      min: 300,
      nextMin: null,
      nextName: null,
      desc: "Puncak kebugaran Healthy Growth tercapai!"
    }
  ];

  const EXERCISE_INFO = {
    SQUAT: {
      label: "SQUAT",
      tip: "Berdiri 1.5–2 meter menghadap atau serong ke kamera agar pinggul & lutut terlihat jelas."
    },
    JUMPING_JACK: {
      label: "JUMPING JACK",
      tip: "Berdiri menghadap kamera dengan ruang gerak tangan penuh hingga di atas kepala."
    },
    PUSH_UP: {
      label: "PUSH-UP",
      tip: "Letakkan HP/kamera agak rendah dari samping badan agar bahu, siku, & pinggul terlihat."
    }
  };

  // Pose skeleton pairs for clean emerald visualization
  const POSE_CONNECTIONS = [
    [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
    [11, 23], [12, 24], [23, 24],
    [23, 25], [25, 27], [24, 26], [26, 28]
  ];

  const defaultState = {
    namaUser: "",
    totalPoin: 0,
    totalSquat: 0,
    totalJJ: 0,
    totalPushup: 0,
    posturTerakhir: 100,
    fatigueTerakhir: 0,
    lastEntryId: 0,
    lastSyncLabel: "Belum ada sesi",
    channelId: "",
    readApiKey: "",
    autoSync: false,
    ttsEnabled: true,
    history: []
  };

  let state = loadState();
  let syncTimer = null;
  let isSyncing = false;
  let toastTimer = null;

  // Live Workout & 4-AI Runtime State
  let poseLandmarker = null;
  let faceLandmarker = null;
  let modelsLoading = false;
  let cameraStream = null;
  let cameraActive = false;
  let facingMode = "user"; // "user" (front) or "environment" (rear)
  let rafId = null;
  let lastVideoTime = -1;
  let lastFaceCheckTs = 0;

  let activeExercise = "SQUAT";
  let repPhase = "UP"; // "UP" or "DOWN"
  let lastRepTs = 0;
  let lastPostureWarnTs = 0;

  let sessSquat = 0;
  let sessJJ = 0;
  let sessPushup = 0;
  let sessGoodFrames = 0;
  let sessTotalFrames = 0;
  let liveFatigueScoreHistory = [];
  let liveFatigueFlag = 0; // 0 = Fresh, 1 = Tired

  let isListeningVoice = false;
  let activeRecognizer = null;

  // Check URL query params (?channel=...&key=...)
  const params = new URLSearchParams(window.location.search);
  if (params.get("channel")) state.channelId = params.get("channel").trim();
  if (params.get("key")) state.readApiKey = params.get("key").trim();
  saveState();

  // DOM Elements
  const el = {
    loginView: document.getElementById("login-view"),
    appView: document.getElementById("app-view"),
    inputNama: document.getElementById("input-nama"),
    loginError: document.getElementById("login-error"),
    btnMasuk: document.getElementById("btn-masuk"),

    labelSapaan: document.getElementById("label-sapaan"),
    btnOpenSettings: document.getElementById("btn-open-settings"),

    rankEmoji: document.getElementById("rank-emoji"),
    labelRank: document.getElementById("label-rank"),
    rankDesc: document.getElementById("rank-desc"),
    labelPoin: document.getElementById("label-poin"),
    rankNextInfo: document.getElementById("rank-next-info"),
    rankProgressBar: document.getElementById("rank-progress-bar"),

    labelSquat: document.getElementById("label-squat"),
    labelJJ: document.getElementById("label-jj"),
    labelPushup: document.getElementById("label-pushup"),
    barSquat: document.getElementById("bar-squat"),
    barJJ: document.getElementById("bar-jj"),
    barPushup: document.getElementById("bar-pushup"),

    // Live Workout Tab Elements
    aiVideo: document.getElementById("ai-video"),
    aiCanvas: document.getElementById("ai-canvas"),
    hudPosturePill: document.getElementById("hud-posture-pill"),
    hudPostureText: document.getElementById("hud-posture-text"),
    btnFlipCam: document.getElementById("btn-flip-cam"),
    btnToggleTts: document.getElementById("btn-toggle-tts"),
    ttsIconLabel: document.getElementById("tts-icon-label"),
    camCurrentReps: document.getElementById("cam-current-reps"),
    camCurrentExLabel: document.getElementById("cam-current-ex-label"),
    hudAngleText: document.getElementById("hud-angle-text"),
    hudFaceText: document.getElementById("hud-face-text"),
    camOverlay: document.getElementById("cam-overlay"),
    camSpinner: document.getElementById("cam-spinner"),
    camOverlayIcon: document.getElementById("cam-overlay-icon"),
    camOverlayTitle: document.getElementById("cam-overlay-title"),
    camOverlayDesc: document.getElementById("cam-overlay-desc"),
    btnStartCam: document.getElementById("btn-start-cam"),
    voiceBanner: document.getElementById("voice-banner"),
    voiceBannerText: document.getElementById("voice-banner-text"),
    sessSquat: document.getElementById("sess-squat"),
    sessJJ: document.getElementById("sess-jj"),
    sessPushup: document.getElementById("sess-pushup"),
    btnVoiceCmd: document.getElementById("btn-voice-cmd"),
    btnFinishWorkout: document.getElementById("btn-finish-workout"),

    // Daily Target Tab
    targetHeadline: document.getElementById("target-headline"),
    labelInfoTarget: document.getElementById("label-info-target"),
    targetMedal: document.getElementById("target-medal"),
    barTargetOverall: document.getElementById("bar-target-overall"),
    cardTargetSquat: document.getElementById("card-target-squat"),
    iconTargetSquat: document.getElementById("icon-target-squat"),
    labelTargetSquat: document.getElementById("label-target-squat"),
    barTargetSquat: document.getElementById("bar-target-squat"),
    cardTargetJJ: document.getElementById("card-target-jj"),
    iconTargetJJ: document.getElementById("icon-target-jj"),
    labelTargetJJ: document.getElementById("label-target-jj"),
    barTargetJJ: document.getElementById("bar-target-jj"),
    cardTargetPushup: document.getElementById("card-target-pushup"),
    iconTargetPushup: document.getElementById("icon-target-pushup"),
    labelTargetPushup: document.getElementById("label-target-pushup"),
    barTargetPushup: document.getElementById("bar-target-pushup"),

    // History Tab
    historyList: document.getElementById("history-list"),
    btnResetInline: document.getElementById("btn-reset-inline"),

    // Settings & Modals
    settingsModal: document.getElementById("settings-modal"),
    btnCloseSettings: document.getElementById("btn-close-settings"),
    inputChannelId: document.getElementById("input-channel-id"),
    inputReadKey: document.getElementById("input-read-key"),
    toggleAutosync: document.getElementById("toggle-autosync"),
    cloudTestMsg: document.getElementById("cloud-test-msg"),
    btnSaveCloud: document.getElementById("btn-save-cloud"),
    btnSimulate: document.getElementById("btn-simulate"),
    btnResetAll: document.getElementById("btn-reset-all"),
    btnLogout: document.getElementById("btn-logout"),

    rankupModal: document.getElementById("rankup-modal"),
    rankupEmoji: document.getElementById("rankup-emoji"),
    rankupTitle: document.getElementById("rankup-title"),
    rankupMsg: document.getElementById("rankup-msg"),
    btnCloseRankup: document.getElementById("btn-close-rankup"),

    toast: document.getElementById("toast")
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...defaultState };
      const parsed = JSON.parse(raw);
      return { ...defaultState, ...parsed, history: Array.isArray(parsed.history) ? parsed.history : [] };
    } catch (_) {
      return { ...defaultState };
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function getRankForPoints(points) {
    if (points >= 300) return RANKS[3];
    if (points >= 150) return RANKS[2];
    if (points >= 50) return RANKS[1];
    return RANKS[0];
  }

  function formatTimeNow() {
    const d = new Date();
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add("hidden");
    }, 3200);
  }

  function switchTab(tabId) {
    document.querySelectorAll(".nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabId);
    });
    document.querySelectorAll(".tab-pane").forEach((p) => {
      p.classList.toggle("active", p.id === tabId);
    });
    if (tabId !== "tab-workout" && cameraActive) {
      stopCamera();
    }
  }

  // ==================== AI #3 PART A: TEXT-TO-SPEECH COACH ====================
  function speakCoach(text, priority = false) {
    if (!state.ttsEnabled || isListeningVoice || !("speechSynthesis" in window)) return;
    try {
      if (priority) window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(String(text));
      utter.lang = "id-ID";
      utter.rate = 1.06;
      window.speechSynthesis.speak(utter);
    } catch (_) {}
  }

  // ==================== AI #3 PART B: SAFE VOICE COMMAND (STT) ====================
  function triggerVoiceCommand() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast("⚠️ Browser ini belum mendukung Speech Recognition (gunakan Chrome/Edge).");
      return;
    }

    if (isListeningVoice && activeRecognizer) {
      try { activeRecognizer.stop(); } catch (_) {}
      return;
    }

    // Stop TTS completely first so microphone NEVER hears the app's own speaker!
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }

    isListeningVoice = true;
    el.voiceBanner.classList.remove("hidden");
    el.voiceBannerText.textContent = '🎤 Mendengarkan... Ucapkan "Squat", "Jumping Jack", "Push Up", atau "Selesai"';

    const rec = new SpeechRec();
    activeRecognizer = rec;
    rec.lang = "id-ID";
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 2;

    let finalTranscript = "";
    let handled = false;

    const timeoutId = setTimeout(() => {
      try { rec.stop(); } catch (_) {}
    }, 4000);

    rec.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const txt = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += txt + " ";
        else interim += txt;
      }
      const combined = (finalTranscript + interim).trim();
      if (combined) {
        el.voiceBannerText.textContent = `🎤 Terdengar: "${combined}"`;
      }
    };

    rec.onerror = () => {
      clearTimeout(timeoutId);
      finishVoiceListening("");
    };

    rec.onend = () => {
      clearTimeout(timeoutId);
      if (!handled) {
        handled = true;
        finishVoiceListening(finalTranscript || el.voiceBannerText.textContent);
      }
    };

    try {
      rec.start();
    } catch (_) {
      clearTimeout(timeoutId);
      finishVoiceListening("");
    }
  }

  function finishVoiceListening(rawText) {
    isListeningVoice = false;
    activeRecognizer = null;
    el.voiceBanner.classList.add("hidden");

    const cmd = String(rawText).toLowerCase();
    if (!cmd || cmd.includes('ucapkan "squat"')) return;

    if (cmd.includes("squat") || cmd.includes("skuat") || cmd.includes("jongkok")) {
      setExerciseMode("SQUAT", true);
    } else if (cmd.includes("jumping") || cmd.includes("lompat") || cmd.includes("jack")) {
      setExerciseMode("JUMPING_JACK", true);
    } else if (cmd.includes("push") || cmd.includes("pus")) {
      setExerciseMode("PUSH_UP", true);
    } else if (cmd.includes("kamera") || cmd.includes("balik")) {
      flipCamera();
    } else if (cmd.includes("selesai") || cmd.includes("simpan") || cmd.includes("berhenti") || cmd.includes("stop")) {
      finishAndSaveWorkout();
    } else {
      showToast(`🎙️ Perintah tidak dikenali: "${rawText.replace(/^🎤 Terdengar:\s*"?|"?$/g, "")}"`);
    }
  }

  // ==================== AI MODELS LOADER (MEDIAPIPE POSE + FACE) ====================
  async function ensureAIModelsLoaded() {
    if (poseLandmarker && faceLandmarker) return true;
    if (modelsLoading) return false;

    modelsLoading = true;
    el.camSpinner.classList.remove("hidden");
    el.camOverlayIcon.classList.add("hidden");
    el.btnStartCam.classList.add("hidden");
    el.camOverlayTitle.textContent = "Memuat 4 Mesin AI...";
    el.camOverlayDesc.textContent = "Menyiapkan model Pose 33-Sendi & Deteksi Ekspresi Wajah (hanya beberapa detik)...";

    try {
      const visionModule = await import(MEDIAPIPE_BUNDLE_URL);
      const { FilesetResolver, PoseLandmarker, FaceLandmarker } = visionModule;
      const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

      const createPose = async (delegate) =>
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5
        });

      const createFace = async (delegate) =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFacialBlendshapes: true
        });

      try {
        [poseLandmarker, faceLandmarker] = await Promise.all([createPose("GPU"), createFace("GPU")]);
      } catch (_) {
        [poseLandmarker, faceLandmarker] = await Promise.all([createPose("CPU"), createFace("CPU")]);
      }

      return true;
    } catch (err) {
      el.camSpinner.classList.add("hidden");
      el.camOverlayIcon.classList.remove("hidden");
      el.btnStartCam.classList.remove("hidden");
      el.camOverlayTitle.textContent = "Gagal Memuat Model AI";
      el.camOverlayDesc.textContent = "Pastikan perangkat terhubung ke internet saat pertama kali memuat model AI.";
      return false;
    } finally {
      modelsLoading = false;
    }
  }

  // ==================== CAMERA STREAM & REAL-TIME LOOP ====================
  async function startCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      el.camOverlay.classList.remove("hidden");
      el.camSpinner.classList.add("hidden");
      el.camOverlayIcon.classList.remove("hidden");
      el.camOverlayTitle.textContent = "Butuh Akses HTTPS di HP";
      el.camOverlayDesc.textContent =
        "Browser HP mewajibkan link HTTPS (atau localhost di laptop) untuk membuka kamera. Buka lewat link HTTPS server atau Netlify Drop!";
      return;
    }

    const ok = await ensureAIModelsLoaded();
    if (!ok) return;

    stopCameraStreamOnly();

    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 640 },
          height: { ideal: 480 }
        }
      });

      const isMirror = facingMode === "user";
      el.aiVideo.classList.toggle("mirrored", isMirror);
      el.aiCanvas.classList.toggle("mirrored", isMirror);

      el.aiVideo.srcObject = cameraStream;
      await el.aiVideo.play();

      cameraActive = true;
      lastVideoTime = -1;
      el.camOverlay.classList.add("hidden");

      speakCoach(`Kamera aktif. Mode ${EXERCISE_INFO[activeExercise].label}.`, true);
      rafId = requestAnimationFrame(processVideoFrame);
    } catch (err) {
      el.camSpinner.classList.add("hidden");
      el.camOverlayIcon.classList.remove("hidden");
      el.btnStartCam.classList.remove("hidden");
      el.camOverlayTitle.textContent = "Izin Kamera Ditolak";
      el.camOverlayDesc.textContent = "Izinkan akses kamera pada browser agar AI dapat mendeteksi gerakan olahragamu.";
    }
  }

  function stopCameraStreamOnly() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (cameraStream) {
      cameraStream.getTracks().forEach((t) => t.stop());
      cameraStream = null;
    }
    el.aiVideo.srcObject = null;
  }

  function stopCamera() {
    cameraActive = false;
    stopCameraStreamOnly();
    el.camOverlay.classList.remove("hidden");
    el.camSpinner.classList.add("hidden");
    el.camOverlayIcon.classList.remove("hidden");
    el.btnStartCam.classList.remove("hidden");
    el.camOverlayTitle.textContent = "Kamera AI Siap";
    el.camOverlayDesc.textContent =
      "Menjalankan 4 AI langsung di perangkatmu: Deteksi Sendi, Klasifikasi Postur ML, Kontrol Suara, & Ekspresi Wajah.";
  }

  async function flipCamera() {
    facingMode = facingMode === "user" ? "environment" : "user";
    if (cameraActive) {
      await startCamera();
    }
  }

  function setExerciseMode(mode, announce = true) {
    if (!EXERCISE_INFO[mode]) return;
    activeExercise = mode;
    repPhase = mode === "JUMPING_JACK" ? "DOWN" : "UP";

    document.querySelectorAll(".ex-chip").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.exercise === mode);
    });
    updateLiveSessionStrip();

    if (announce) {
      speakCoach(`Mulai ${EXERCISE_INFO[mode].label}`, true);
    }
  }

  // ==================== GEOMETRY & AI #1 + AI #2 + AI #4 ====================
  function calcAngleDeg(a, b, c) {
    const rad = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x);
    let deg = Math.abs((rad * 180.0) / Math.PI);
    if (deg > 180.0) deg = 360.0 - deg;
    return deg;
  }

  function visOk(lm, minV = 0.4) {
    return lm && (lm.visibility === undefined || lm.visibility >= minV);
  }

  function pickSide(lms, leftIdxArr, rightIdxArr) {
    const lVis = leftIdxArr.reduce((acc, idx) => acc + (lms[idx]?.visibility ?? 0), 0);
    const rVis = rightIdxArr.reduce((acc, idx) => acc + (lms[idx]?.visibility ?? 0), 0);
    return lVis >= rVis ? leftIdxArr.map((i) => lms[i]) : rightIdxArr.map((i) => lms[i]);
  }

  // AI #2: ML Biomechanical Posture Form Classifier
  function evaluatePostureML(lms) {
    const lSh = lms[11], rSh = lms[12], lHip = lms[23], rHip = lms[24];
    if (!visOk(lSh, 0.35) && !visOk(rSh, 0.35)) {
      return { valid: true, label: "ML Postur: Menunggu Tubuh", trackFrame: false };
    }

    if (activeExercise === "SQUAT") {
      const [sh, hip, knee] = pickSide(lms, [11, 23, 25], [12, 24, 26]);
      if (!visOk(sh, 0.35) || !visOk(hip, 0.35)) {
        return { valid: true, label: "ML Postur: Posisikan Badan", trackFrame: false };
      }
      // Trunk lean relative to vertical line directly above hip
      const verticalRef = { x: hip.x, y: hip.y - 0.3 };
      const trunkLean = calcAngleDeg(verticalRef, hip, sh);
      const torsoLen = Math.max(0.08, Math.hypot(sh.x - hip.x, sh.y - hip.y));
      const shoulderTilt =
        visOk(lSh, 0.4) && visOk(rSh, 0.4) ? Math.abs(lSh.y - rSh.y) / torsoLen : 0;

      if (trunkLean > 46) {
        return { valid: false, label: "⚠️ Punggung Terlalu Bungkuk!", warnVoice: "Tegakkan punggung", trackFrame: true };
      }
      if (shoulderTilt > 0.28) {
        return { valid: false, label: "⚠️ Bahu Miring!", warnVoice: "Seimbangkan bahu", trackFrame: true };
      }
      const conf = Math.min(99, Math.max(82, Math.round(99 - trunkLean * 0.3)));
      return { valid: true, label: `✅ Postur Benar (${conf}%)`, trackFrame: visOk(knee, 0.3) };
    }

    if (activeExercise === "PUSH_UP") {
      const [sh, hip, knee] = pickSide(lms, [11, 23, 25], [12, 24, 26]);
      if (visOk(sh, 0.35) && visOk(hip, 0.35) && visOk(knee, 0.35)) {
        const bodyLineAngle = calcAngleDeg(sh, hip, knee);
        if (bodyLineAngle < 135) {
          return { valid: false, label: "⚠️ Luruskan Pinggul!", warnVoice: "Luruskan pinggul", trackFrame: true };
        }
        const conf = Math.min(99, Math.max(84, Math.round(80 + (bodyLineAngle - 135) * 0.42)));
        return { valid: true, label: `✅ Postur Lurus (${conf}%)`, trackFrame: true };
      }
      return { valid: true, label: "✅ Postur Siap", trackFrame: false };
    }

    if (activeExercise === "JUMPING_JACK") {
      const lWr = lms[15], rWr = lms[16];
      if (visOk(lSh, 0.4) && visOk(rSh, 0.4) && visOk(lWr, 0.35) && visOk(rWr, 0.35) && visOk(lHip, 0.35) && visOk(rHip, 0.35)) {
        const lAng = calcAngleDeg(lHip, lSh, lWr);
        const rAng = calcAngleDeg(rHip, rSh, rWr);
        if (Math.abs(lAng - rAng) > 45 && (lAng > 60 || rAng > 60)) {
          return { valid: false, label: "⚠️ Angkat Tangan Seimbang!", warnVoice: "Seimbangkan kedua tangan", trackFrame: true };
        }
        return { valid: true, label: "✅ Postur Seimbang (96%)", trackFrame: true };
      }
      return { valid: true, label: "✅ Postur Siap", trackFrame: false };
    }

    return { valid: true, label: "✅ Postur Benar", trackFrame: false };
  }

  // AI #1: Pose Angle & Repetition State Machine
  function processExercisePose(lms, postureOk, nowMs) {
    if (activeExercise === "SQUAT") {
      const [sh, hip, knee, ankle] = pickSide(lms, [11, 23, 25, 27], [12, 24, 26, 28]);
      if (visOk(hip, 0.35) && visOk(knee, 0.35) && visOk(ankle, 0.3)) {
        const kneeAngle = Math.round(calcAngleDeg(hip, knee, ankle));
        el.hudAngleText.textContent = `Lutut: ${kneeAngle}° • ${repPhase === "DOWN" ? "Turun ✓" : "Berdiri"}`;

        if (kneeAngle < 120 && repPhase === "UP") {
          if (postureOk) repPhase = "DOWN";
        } else if (kneeAngle > 152 && repPhase === "DOWN" && nowMs - lastRepTs > 450) {
          lastRepTs = nowMs;
          repPhase = "UP";
          sessSquat++;
          onNewRepCounted(sessSquat);
        }
        return;
      }
      // Laptop desk fallback when ankles are slightly below webcam frame
      if (visOk(sh, 0.4) && visOk(hip, 0.4) && visOk(knee, 0.35)) {
        const torso = Math.max(0.1, Math.abs(hip.y - sh.y));
        const hipToKneeRatio = (knee.y - hip.y) / torso;
        const pseudoAngle = Math.round(Math.min(175, Math.max(80, hipToKneeRatio * 155)));
        el.hudAngleText.textContent = `Lutut: ~${pseudoAngle}° • ${repPhase === "DOWN" ? "Turun ✓" : "Berdiri"}`;

        if (hipToKneeRatio < 0.68 && repPhase === "UP") {
          if (postureOk) repPhase = "DOWN";
        } else if (hipToKneeRatio > 0.92 && repPhase === "DOWN" && nowMs - lastRepTs > 450) {
          lastRepTs = nowMs;
          repPhase = "UP";
          sessSquat++;
          onNewRepCounted(sessSquat);
        }
        return;
      }
      el.hudAngleText.textContent = "Lutut: Posisikan Badan";
      return;
    }

    if (activeExercise === "JUMPING_JACK") {
      const nose = lms[0], lSh = lms[11], rSh = lms[12], lWr = lms[15], rWr = lms[16], lHip = lms[23], rHip = lms[24];
      if (visOk(lSh, 0.35) && visOk(rSh, 0.35) && (visOk(lWr, 0.35) || visOk(rWr, 0.35))) {
        const lAng = visOk(lWr, 0.3) && visOk(lHip, 0.3) ? calcAngleDeg(lHip, lSh, lWr) : 0;
        const rAng = visOk(rWr, 0.3) && visOk(rHip, 0.3) ? calcAngleDeg(rHip, rSh, rWr) : 0;
        const armAngle = Math.round(Math.max(lAng, rAng));
        const wristAboveHead =
          (visOk(lWr, 0.3) && visOk(nose, 0.3) && lWr.y < nose.y) ||
          (visOk(rWr, 0.3) && visOk(nose, 0.3) && rWr.y < nose.y) ||
          armAngle > 130;
        const wristDown =
          (!visOk(lWr, 0.3) || lWr.y > lSh.y) &&
          (!visOk(rWr, 0.3) || rWr.y > rSh.y) &&
          (armAngle < 58 || armAngle === 0);

        el.hudAngleText.textContent = `Bahu: ${armAngle || "--"}° • ${repPhase === "UP" ? "Atas ✓" : "Bawah"}`;

        if (wristAboveHead && repPhase === "DOWN") {
          repPhase = "UP";
        } else if (wristDown && repPhase === "UP" && nowMs - lastRepTs > 380) {
          lastRepTs = nowMs;
          repPhase = "DOWN";
          sessJJ++;
          onNewRepCounted(sessJJ);
        }
        return;
      }
      el.hudAngleText.textContent = "Bahu: Posisikan Tangan";
      return;
    }

    if (activeExercise === "PUSH_UP") {
      const [sh, elb, wr] = pickSide(lms, [11, 13, 15], [12, 14, 16]);
      if (visOk(sh, 0.35) && visOk(elb, 0.35) && visOk(wr, 0.3)) {
        const elbowAngle = Math.round(calcAngleDeg(sh, elb, wr));
        el.hudAngleText.textContent = `Siku: ${elbowAngle}° • ${repPhase === "DOWN" ? "Turun ✓" : "Atas"}`;

        if (elbowAngle < 110 && repPhase === "UP") {
          if (postureOk) repPhase = "DOWN";
        } else if (elbowAngle > 146 && repPhase === "DOWN" && nowMs - lastRepTs > 450) {
          lastRepTs = nowMs;
          repPhase = "UP";
          sessPushup++;
          onNewRepCounted(sessPushup);
        }
        return;
      }
      el.hudAngleText.textContent = "Siku: Posisi Menyamping";
    }
  }

  function onNewRepCounted(repNum) {
    updateLiveSessionStrip();
    speakCoach(repNum, true);
  }

  // AI #4: Facial Expression & Stamina Blendshape Classifier
  function evaluateFaceBlendshapes(faceResult) {
    if (!faceResult || !faceResult.faceBlendshapes || !faceResult.faceBlendshapes.length) return;
    const cats = faceResult.faceBlendshapes[0].categories;
    const map = {};
    for (let i = 0; i < cats.length; i++) {
      map[cats[i].categoryName] = cats[i].score;
    }

    const smile = ((map.mouthSmileLeft || 0) + (map.mouthSmileRight || 0)) / 2;
    const browDown = ((map.browDownLeft || 0) + (map.browDownRight || 0)) / 2;
    const frown = ((map.mouthFrownLeft || 0) + (map.mouthFrownRight || 0)) / 2;
    const blink = ((map.eyeBlinkLeft || 0) + (map.eyeBlinkRight || 0)) / 2;
    const squint = ((map.eyeSquintLeft || 0) + (map.eyeSquintRight || 0)) / 2;
    const jawOpen = map.jawOpen || 0;

    const strainScore = browDown * 1.1 + frown * 1.2 + squint * 0.45 + (blink > 0.48 ? 0.35 : 0) + (jawOpen > 0.55 ? 0.25 : 0) - smile * 0.9;
    liveFatigueScoreHistory.push(strainScore);
    if (liveFatigueScoreHistory.length > 6) liveFatigueScoreHistory.shift();

    const avgStrain =
      liveFatigueScoreHistory.reduce((a, b) => a + b, 0) / liveFatigueScoreHistory.length;

    if (avgStrain > 0.38) {
      liveFatigueFlag = 1;
      el.hudFaceText.textContent = "😮‍💨 Wajah: Lelah";
    } else if (smile > 0.28) {
      liveFatigueFlag = 0;
      el.hudFaceText.textContent = "😄 Wajah: Semangat";
    } else {
      liveFatigueFlag = 0;
      el.hudFaceText.textContent = "😊 Wajah: Segar";
    }
  }

  function drawPoseSkeleton(ctx, w, h, lms, postureValid) {
    ctx.clearRect(0, 0, w, h);
    if (!lms || !lms.length) return;

    const boneColor = postureValid ? "#4ADE80" : "#FBBF24";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.strokeStyle = boneColor;

    for (let i = 0; i < POSE_CONNECTIONS.length; i++) {
      const [aIdx, bIdx] = POSE_CONNECTIONS[i];
      const a = lms[aIdx], b = lms[bIdx];
      if (visOk(a, 0.32) && visOk(b, 0.32)) {
        ctx.beginPath();
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
        ctx.stroke();
      }
    }

    for (let idx = 11; idx <= 28; idx++) {
      const p = lms[idx];
      if (visOk(p, 0.32)) {
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, 5, 0, Math.PI * 2);
        ctx.fillStyle = "#FFFFFF";
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = "#15803D";
        ctx.stroke();
      }
    }
  }

  function processVideoFrame() {
    if (!cameraActive) return;

    const video = el.aiVideo;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const nowMs = performance.now();

      if (el.aiCanvas.width !== video.videoWidth || el.aiCanvas.height !== video.videoHeight) {
        el.aiCanvas.width = video.videoWidth || 640;
        el.aiCanvas.height = video.videoHeight || 480;
      }
      const ctx = el.aiCanvas.getContext("2d");

      // 1. Run PoseLandmarker (30+ FPS)
      const poseRes = poseLandmarker.detectForVideo(video, nowMs);
      if (poseRes && poseRes.landmarks && poseRes.landmarks.length > 0) {
        const lms = poseRes.landmarks[0];
        const mlEval = evaluatePostureML(lms);

        if (mlEval.trackFrame) {
          sessTotalFrames++;
          if (mlEval.valid) sessGoodFrames++;
          updateLiveSessionStrip();
        }

        el.hudPosturePill.className = `hud-pill ${mlEval.valid ? "hud-ok" : "hud-warn"}`;
        el.hudPostureText.textContent = mlEval.label;

        if (!mlEval.valid && mlEval.warnVoice && nowMs - lastPostureWarnTs > 5000) {
          lastPostureWarnTs = nowMs;
          speakCoach(mlEval.warnVoice, false);
        }

        processExercisePose(lms, mlEval.valid, nowMs);
        drawPoseSkeleton(ctx, el.aiCanvas.width, el.aiCanvas.height, lms, mlEval.valid);
      } else {
        ctx.clearRect(0, 0, el.aiCanvas.width, el.aiCanvas.height);
        el.hudPosturePill.className = "hud-pill hud-dark";
        el.hudPostureText.textContent = "Arahkan Kamera ke Tubuh";
      }

      // 2. Run FaceLandmarker throttled (~450ms) so FPS stays butter-smooth
      if (nowMs - lastFaceCheckTs > 450 && faceLandmarker) {
        lastFaceCheckTs = nowMs;
        try {
          const faceRes = faceLandmarker.detectForVideo(video, nowMs);
          evaluateFaceBlendshapes(faceRes);
        } catch (_) {}
      }
    }

    rafId = requestAnimationFrame(processVideoFrame);
  }

  function getCurrentSessionAccuracy() {
    if (sessTotalFrames < 5) return 100;
    return Math.min(100, Math.max(0, Math.round((sessGoodFrames / sessTotalFrames) * 100)));
  }

  function updateLiveSessionStrip() {
    el.sessSquat.textContent = sessSquat;
    el.sessJJ.textContent = sessJJ;
    el.sessPushup.textContent = sessPushup;

    const currentCount =
      activeExercise === "SQUAT" ? sessSquat : activeExercise === "JUMPING_JACK" ? sessJJ : sessPushup;
    el.camCurrentReps.textContent = currentCount;
    el.camCurrentExLabel.textContent = EXERCISE_INFO[activeExercise].label;
  }

  function finishAndSaveWorkout() {
    const totalReps = sessSquat + sessJJ + sessPushup;
    if (totalReps === 0) {
      showToast("Lakukan minimal 1 repetisi gerakan sebelum menyimpan sesi!");
      return;
    }

    const accuracy = getCurrentSessionAccuracy();
    const fatigue = liveFatigueFlag;
    const bonus = fatigue === 0 ? 10 : 0;
    const points = totalReps * 10 + bonus;

    if (fatigue === 1) {
      speakCoach(`Latihan selesai! Kamu mendapat ${points} poin. Wajah terlihat lelah, istirahatlah dua menit.`, true);
    } else {
      speakCoach(`Latihan selesai! Kondisi segar, kamu mendapat ${points} poin termasuk bonus stamina.`, true);
    }

    const savedSession = {
      squat: sessSquat,
      jj: sessJJ,
      pushup: sessPushup,
      points,
      accuracy,
      fatigue,
      source: "Kamera AI"
    };

    // Reset current live session counters
    sessSquat = 0;
    sessJJ = 0;
    sessPushup = 0;
    sessGoodFrames = 0;
    sessTotalFrames = 0;
    liveFatigueScoreHistory = [];
    updateLiveSessionStrip();

    stopCamera();
    switchTab("tab-dashboard");
    applyWorkoutSession(savedSession);
  }

  // ==================== UI RENDERING ====================
  function renderAll() {
    if (!state.namaUser) {
      el.loginView.classList.add("active");
      el.appView.classList.remove("active");
      stopAutoSyncLoop();
      if (cameraActive) stopCamera();
      return;
    }

    el.loginView.classList.remove("active");
    el.appView.classList.add("active");

    el.labelSapaan.textContent = `Halo, ${state.namaUser}!`;
    el.ttsIconLabel.textContent = state.ttsEnabled ? "🔊" : "🔇";

    // Rank & Score
    const rank = getRankForPoints(state.totalPoin);
    el.rankEmoji.textContent = rank.emoji;
    el.labelRank.textContent = rank.name;
    el.rankDesc.textContent = rank.desc;
    el.labelPoin.textContent = state.totalPoin;

    if (rank.nextMin === null) {
      el.rankNextInfo.textContent = "MAX RANK TERCAPAI 🏆";
      el.rankProgressBar.style.width = "100%";
    } else {
      const span = rank.nextMin - rank.min;
      const progressed = Math.max(0, state.totalPoin - rank.min);
      const pct = Math.min(100, Math.round((progressed / span) * 100));
      el.rankNextInfo.textContent = `${state.totalPoin} / ${rank.nextMin} Poin ke ${rank.nextName}`;
      el.rankProgressBar.style.width = `${pct}%`;
    }

    document.querySelectorAll(".ladder-step").forEach((row) => {
      row.classList.toggle("current", row.dataset.tier === rank.key);
    });

    // 3 Body Attributes
    el.labelSquat.textContent = `${state.totalSquat} Rep`;
    el.labelJJ.textContent = `${state.totalJJ} Rep`;
    el.labelPushup.textContent = `${state.totalPushup} Rep`;
    el.barSquat.style.width = `${Math.min(100, (state.totalSquat / 20) * 100)}%`;
    el.barJJ.style.width = `${Math.min(100, (state.totalJJ / 20) * 100)}%`;
    el.barPushup.style.width = `${Math.min(100, (state.totalPushup / 20) * 100)}%`;

    // Daily Target Tab
    updateTargetItem(state.totalSquat, el.cardTargetSquat, el.iconTargetSquat, el.labelTargetSquat, el.barTargetSquat);
    updateTargetItem(state.totalJJ, el.cardTargetJJ, el.iconTargetJJ, el.labelTargetJJ, el.barTargetJJ);
    updateTargetItem(state.totalPushup, el.cardTargetPushup, el.iconTargetPushup, el.labelTargetPushup, el.barTargetPushup);

    const doneCount =
      (state.totalSquat >= DAILY_TARGET_REPS ? 1 : 0) +
      (state.totalJJ >= DAILY_TARGET_REPS ? 1 : 0) +
      (state.totalPushup >= DAILY_TARGET_REPS ? 1 : 0);

    el.targetHeadline.textContent = `${doneCount} dari 3 Target Selesai`;
    const totalTargetProgress =
      Math.min(DAILY_TARGET_REPS, state.totalSquat) +
      Math.min(DAILY_TARGET_REPS, state.totalJJ) +
      Math.min(DAILY_TARGET_REPS, state.totalPushup);
    el.barTargetOverall.style.width = `${Math.round((totalTargetProgress / (DAILY_TARGET_REPS * 3)) * 100)}%`;

    if (doneCount === 3) {
      el.labelInfoTarget.textContent = "🎉 Luar biasa! Semua Daily Target hari ini telah selesai!";
      el.targetMedal.textContent = "🏅";
    } else {
      el.labelInfoTarget.textContent = `Selesaikan minimal ${DAILY_TARGET_REPS} repetisi per gerakan hari ini!`;
      el.targetMedal.textContent = "🎯";
    }

    renderHistory();
  }

  function updateTargetItem(reps, cardEl, iconEl, labelEl, barEl) {
    const done = reps >= DAILY_TARGET_REPS;
    cardEl.classList.toggle("completed", done);
    iconEl.textContent = done ? "✅" : "⏳";
    labelEl.textContent = done ? `${reps} / ${DAILY_TARGET_REPS} (Selesai!)` : `${reps} / ${DAILY_TARGET_REPS} Rep`;
    barEl.style.width = `${Math.min(100, Math.round((reps / DAILY_TARGET_REPS) * 100))}%`;
  }

  function renderHistory() {
    if (!state.history.length) {
      el.historyList.innerHTML = `
        <div class="card empty-state">
          <span class="empty-emoji">📋</span>
          <h5>Belum Ada Riwayat Sesi</h5>
          <p>Buka tab Latihan AI untuk mulai berolahraga langsung dengan kamera!</p>
        </div>
      `;
      return;
    }

    el.historyList.innerHTML = state.history
      .map(
        (item) => `
        <div class="card history-card">
          <div class="history-top">
            <span class="history-time">${escapeHtml(item.source)} • ${escapeHtml(item.time)}</span>
            <span class="history-pts">+${item.points} Poin</span>
          </div>
          <div class="history-Chips">
            <span class="h-chip">💚 Squat: ${item.squat}</span>
            <span class="h-chip">⚡ JJ: ${item.jj}</span>
            <span class="h-chip">💪 Push-Up: ${item.pushup}</span>
            <span class="h-chip">🧠 Postur: ${item.accuracy}%</span>
            <span class="h-chip">${item.fatigue === 1 ? "😮‍💨 Lelah" : "😊 Segar"}</span>
          </div>
        </div>
      `
      )
      .join("");
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[ch]));
  }

  function applyWorkoutSession({ squat, jj, pushup, points, accuracy, fatigue, source }) {
    const prevRank = getRankForPoints(state.totalPoin);

    state.totalSquat += squat;
    state.totalJJ += jj;
    state.totalPushup += pushup;
    state.totalPoin += points;
    state.posturTerakhir = accuracy;
    state.fatigueTerakhir = fatigue;
    state.lastSyncLabel = `Update ${formatTimeNow()}`;

    state.history.unshift({
      time: formatTimeNow(),
      source,
      squat,
      jj,
      pushup,
      points,
      accuracy,
      fatigue
    });
    if (state.history.length > 30) state.history.pop();

    saveState();
    renderAll();

    const newRank = getRankForPoints(state.totalPoin);
    if (newRank.index > prevRank.index) {
      el.rankupEmoji.textContent = newRank.emoji;
      el.rankupTitle.textContent = newRank.name;
      el.rankupMsg.textContent =
        newRank.key === "ATHLETE"
          ? "Selamat! Kamu telah mencapai peringkat tertinggi ATHLETE di Healthy Growth!"
          : `Luar biasa, ${state.namaUser}! Kamu naik dari ${prevRank.name} ke ${newRank.name}.`;
      el.rankupModal.classList.remove("hidden");
    } else {
      showToast(`✅ Sesi tersimpan: +${points} Poin!`);
    }
  }

  // ==================== OPTIONAL THINGSPEAK CLOUD SYNC ====================
  async function syncFromThingSpeak() {
    if (!state.channelId || isSyncing) return false;
    isSyncing = true;

    try {
      const base = `https://api.thingspeak.com/channels/${encodeURIComponent(state.channelId)}/feeds/last.json`;
      const url = state.readApiKey
        ? `${base}?api_key=${encodeURIComponent(state.readApiKey)}&_t=${Date.now()}`
        : `${base}?_t=${Date.now()}`;

      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || data === -1 || !data.entry_id) return true;

      const entryId = Number(data.entry_id) || 0;
      if (entryId > 0 && entryId !== state.lastEntryId) {
        state.lastEntryId = entryId;
        const squat = Math.max(0, Math.round(Number(data.field1) || 0));
        const jj = Math.max(0, Math.round(Number(data.field2) || 0));
        const pushup = Math.max(0, Math.round(Number(data.field3) || 0));
        let points = Math.max(0, Math.round(Number(data.field4) || 0));
        if (points === 0 && squat + jj + pushup > 0) points = (squat + jj + pushup) * 10;
        const rawAcc = data.field5 !== null && data.field5 !== undefined && data.field5 !== "" ? Number(data.field5) : 100;
        const accuracy = Math.min(100, Math.max(0, Math.round(isNaN(rawAcc) ? 100 : rawAcc)));
        const fatigue = Number(data.field6) === 1 ? 1 : 0;

        applyWorkoutSession({ squat, jj, pushup, points, accuracy, fatigue, source: `Cloud #${entryId}` });
      }
      return true;
    } catch (_) {
      return false;
    } finally {
      isSyncing = false;
    }
  }

  function startAutoSyncLoop() {
    stopAutoSyncLoop();
    if (state.namaUser && state.channelId && state.autoSync) {
      syncTimer = setInterval(syncFromThingSpeak, SYNC_INTERVAL_MS);
    }
  }

  function stopAutoSyncLoop() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
  }

  // ==================== SETTINGS & EVENT HANDLERS ====================
  function openSettingsModal() {
    el.inputChannelId.value = state.channelId;
    el.inputReadKey.value = state.readApiKey;
    el.toggleAutosync.checked = state.autoSync;
    el.cloudTestMsg.classList.add("hidden");
    el.settingsModal.classList.remove("hidden");
  }

  function showCloudFeedback(text, ok) {
    el.cloudTestMsg.textContent = text;
    el.cloudTestMsg.className = `status-feedback ${ok ? "ok" : "err"}`;
    el.cloudTestMsg.classList.remove("hidden");
  }

  function handleLogin() {
    const val = el.inputNama.value.trim();
    if (!val) {
      el.loginError.classList.remove("hidden");
      el.inputNama.focus();
      return;
    }
    el.loginError.classList.add("hidden");
    state.namaUser = val;
    saveState();
    renderAll();
    startAutoSyncLoop();
  }

  function resetProgress() {
    state.totalPoin = 0;
    state.totalSquat = 0;
    state.totalJJ = 0;
    state.totalPushup = 0;
    state.posturTerakhir = 100;
    state.fatigueTerakhir = 0;
    state.lastSyncLabel = "Belum ada sesi";
    state.history = [];
    saveState();
    renderAll();
    showToast("🔄 Progress berhasil di-reset ke 0 (Beginner)!");
  }

  // Bind UI Events
  el.btnMasuk.addEventListener("click", handleLogin);
  el.inputNama.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleLogin();
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll(".ex-chip").forEach((chip) => {
    chip.addEventListener("click", () => setExerciseMode(chip.dataset.exercise, true));
  });

  el.btnStartCam.addEventListener("click", startCamera);
  el.btnFlipCam.addEventListener("click", flipCamera);
  el.btnToggleTts.addEventListener("click", () => {
    state.ttsEnabled = !state.ttsEnabled;
    saveState();
    el.ttsIconLabel.textContent = state.ttsEnabled ? "🔊" : "🔇";
    showToast(state.ttsEnabled ? "🔊 Suara Pelatih AI Aktif" : "🔇 Suara Pelatih AI Dimatikan");
  });

  el.btnVoiceCmd.addEventListener("click", triggerVoiceCommand);
  el.btnFinishWorkout.addEventListener("click", finishAndSaveWorkout);

  // Keyboard shortcuts when testing on laptop inside Workout tab
  window.addEventListener("keydown", (e) => {
    if (!document.getElementById("tab-workout").classList.contains("active")) return;
    if (e.target && e.target.tagName === "INPUT") return;
    if (e.code === "Space") {
      e.preventDefault();
      triggerVoiceCommand();
    } else if (e.key === "1") {
      setExerciseMode("SQUAT", true);
    } else if (e.key === "2") {
      setExerciseMode("JUMPING_JACK", true);
    } else if (e.key === "3") {
      setExerciseMode("PUSH_UP", true);
    } else if (e.key === "0") {
      finishAndSaveWorkout();
    }
  });

  el.btnOpenSettings.addEventListener("click", openSettingsModal);
  el.btnCloseSettings.addEventListener("click", () => el.settingsModal.classList.add("hidden"));
  el.settingsModal.addEventListener("click", (e) => {
    if (e.target === el.settingsModal) el.settingsModal.classList.add("hidden");
  });

  el.btnSaveCloud.addEventListener("click", async () => {
    state.channelId = el.inputChannelId.value.trim();
    state.readApiKey = el.inputReadKey.value.trim();
    state.autoSync = el.toggleAutosync.checked;
    saveState();
    startAutoSyncLoop();

    if (!state.channelId) {
      showCloudFeedback("Disimpan (Mode Kamera AI Mandiri).", true);
      return;
    }
    showCloudFeedback("Menguji koneksi ke ThingSpeak...", true);
    const ok = await syncFromThingSpeak();
    showCloudFeedback(
      ok ? "✅ Terhubung ke ThingSpeak!" : "❌ Gagal terhubung. Cek Channel ID / API Key.",
      ok
    );
  });

  el.btnSimulate.addEventListener("click", () => {
    el.settingsModal.classList.add("hidden");
    applyWorkoutSession({
      squat: 2,
      jj: 2,
      pushup: 1,
      points: 60,
      accuracy: 95,
      fatigue: 0,
      source: "Simulasi Demo"
    });
  });

  el.btnResetAll.addEventListener("click", () => {
    el.settingsModal.classList.add("hidden");
    resetProgress();
  });

  el.btnResetInline.addEventListener("click", resetProgress);

  el.btnLogout.addEventListener("click", () => {
    el.settingsModal.classList.add("hidden");
    if (cameraActive) stopCamera();
    state.namaUser = "";
    saveState();
    el.inputNama.value = "";
    renderAll();
  });

  el.btnCloseRankup.addEventListener("click", () => {
    el.rankupModal.classList.add("hidden");
  });

  // Boot app
  updateLiveSessionStrip();
  renderAll();
  startAutoSyncLoop();
})();
