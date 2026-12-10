// ============================================================================
// FILE: js/frontend_ui.js
// PENGHUBUNG TAMPILAN BROWSER (FRONTEND) DENGAN BACKEND PYTHON (FLASK)
// ============================================================================
// Tugas file ini di sisi browser (HP / Laptop):
// 1. Membuka kamera & mikrofon browser, lalu menggambar garis sendi di layar.
// 2. Mengirim titik sendi, data otot wajah, & teks suara ke Backend Python:
//      - POST /api/analisis-kamera -> Diproses oleh AI #1, AI #2, & AI #4 Python
//      - POST /api/perintah-suara  -> Diproses oleh AI #3 Python
//      - POST /api/simpan-sesi     -> Dihitung poin & disimpan ke JSON oleh Python
// 3. Menampilkan hasil perhitungan dari Python ke layar Dashboard & Riwayat.
// ============================================================================

const MEDIAPIPE_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
const MEDIAPIPE_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const FACE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const GARIS_TULANG = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28]
];

const LABEL_GERAKAN = {
  SQUAT: "SQUAT",
  JUMPING_JACK: "JUMPING JACK",
  PUSH_UP: "PUSH-UP"
};

// Status aplikasi di browser
let profilAktif = {
  namaUser: "",
  totalPoin: 0,
  totalSquat: 0,
  totalJJ: 0,
  totalPushup: 0,
  ttsEnabled: true,
  history: []
};
let rankAktif = {
  key: "BEGINNER",
  name: "BEGINNER",
  emoji: "🌱",
  min: 0,
  nextMin: 50,
  nextName: "Active",
  desc: "Langkah awal menuju kebiasaan sehat"
};
let targetHarianRep = 5;

// Status sensor kamera & komunikasi ke Python
let poseSensor = null;
let faceSensor = null;
let sedangMemuatSensor = false;
let cameraStream = null;
let kameraAktif = false;
let arahKamera = "user";
let rafId = null;
let waktuVideoTerakhir = -1;
let sedangKirimKePython = false;
let waktuKirimPythonTerakhir = 0;
let posturValidTerakhir = true;

let modeLatihan = "SQUAT";
let faseGerak = "UP";
let waktuRepTerakhir = 0;
let waktuTegurTerakhir = 0;

let sesiSquat = 0;
let sesiJJ = 0;
let sesiPushup = 0;
let frameBenar = 0;
let totalFrame = 0;
let statusLelah = 0;

let sedangDengarSuara = false;
let recognizerAktif = null;
let toastTimer = null;

// Daftar elemen HTML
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

  historyList: document.getElementById("history-list"),
  btnResetInline: document.getElementById("btn-reset-inline"),
  settingsModal: document.getElementById("settings-modal"),
  btnCloseSettings: document.getElementById("btn-close-settings"),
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

// Fungsi pemanggil REST API Python Flask
async function panggilPythonAPI(url, method = "GET", dataObj = null) {
  const opsi = { method, headers: {} };
  if (dataObj !== null) {
    opsi.headers["Content-Type"] = "application/json";
    opsi.body = JSON.stringify(dataObj);
  }
  const res = await fetch(url, opsi);
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

function bicaraSuara(teks, potongAntrean = false) {
  if (!profilAktif.ttsEnabled || sedangDengarSuara || !("speechSynthesis" in window)) return;
  try {
    if (potongAntrean) window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(String(teks));
    u.lang = "id-ID";
    u.rate = 1.06;
    window.speechSynthesis.speak(u);
  } catch (_) {}
}

function tampilkanToast(pesan) {
  el.toast.textContent = pesan;
  el.toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.add("hidden"), 3000);
}

function pindahTab(idTab) {
  document.querySelectorAll(".nav-item").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === idTab);
  });
  document.querySelectorAll(".tab-pane").forEach((p) => {
    p.classList.toggle("active", p.id === idTab);
  });
  if (idTab !== "tab-workout" && kameraAktif) {
    matikanKamera();
  }
}

// ============================================================================
// SENSOR KAMERA BROWSER -> DIKIRIM KE BACKEND PYTHON (/api/analisis-kamera)
// ============================================================================
async function siapkanSensorKamera() {
  if (poseSensor && faceSensor) return true;
  if (sedangMemuatSensor) return false;

  sedangMemuatSensor = true;
  el.camSpinner.classList.remove("hidden");
  el.camOverlayIcon.classList.add("hidden");
  el.btnStartCam.classList.add("hidden");
  el.camOverlayTitle.textContent = "Menghubungkan Kamera ke Python AI...";
  el.camOverlayDesc.textContent = "Menyiapkan sensor pembaca titik sendi & ekspresi wajah...";

  try {
    const visionModule = await import(MEDIAPIPE_BUNDLE_URL);
    const { FilesetResolver, PoseLandmarker, FaceLandmarker } = visionModule;
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    const buatPose = (delegate) =>
      PoseLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
        runningMode: "VIDEO",
        numPoses: 1
      });

    const buatFace = (delegate) =>
      FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFacialBlendshapes: true
      });

    try {
      [poseSensor, faceSensor] = await Promise.all([buatPose("GPU"), buatFace("GPU")]);
    } catch (_) {
      [poseSensor, faceSensor] = await Promise.all([buatPose("CPU"), buatFace("CPU")]);
    }
    return true;
  } catch (_) {
    el.camSpinner.classList.add("hidden");
    el.camOverlayIcon.classList.remove("hidden");
    el.btnStartCam.classList.remove("hidden");
    el.camOverlayTitle.textContent = "Gagal Memuat Sensor Kamera";
    el.camOverlayDesc.textContent = "Pastikan perangkat terhubung ke internet saat pertama kali menyalakan kamera.";
    return false;
  } finally {
    sedangMemuatSensor = false;
  }
}

async function nyalakanKamera() {
  if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    el.camOverlay.classList.remove("hidden");
    el.camSpinner.classList.add("hidden");
    el.camOverlayIcon.classList.remove("hidden");
    el.camOverlayTitle.textContent = "Gunakan Link HTTPS di HP";
    el.camOverlayDesc.textContent =
      "Browser HP membutuhkan link HTTPS (yang berwarna kuning di jendela server Python) agar kamera diizinkan menyala.";
    return;
  }

  const siap = await siapkanSensorKamera();
  if (!siap) return;

  hentikanStream();

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: arahKamera }, width: { ideal: 640 }, height: { ideal: 480 } }
    });

    const mirror = arahKamera === "user";
    el.aiVideo.classList.toggle("mirrored", mirror);
    el.aiCanvas.classList.toggle("mirrored", mirror);

    el.aiVideo.srcObject = cameraStream;
    await el.aiVideo.play();

    kameraAktif = true;
    waktuVideoTerakhir = -1;
    el.camOverlay.classList.add("hidden");

    bicaraSuara(`Kamera aktif. Mode ${LABEL_GERAKAN[modeLatihan]}.`, true);
    rafId = requestAnimationFrame(loopFrameKamera);
  } catch (_) {
    el.camSpinner.classList.add("hidden");
    el.camOverlayIcon.classList.remove("hidden");
    el.btnStartCam.classList.remove("hidden");
    el.camOverlayTitle.textContent = "Izin Kamera Ditolak";
    el.camOverlayDesc.textContent = "Izinkan akses kamera pada browser untuk memulai latihan.";
  }
}

function hentikanStream() {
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

function matikanKamera() {
  kameraAktif = false;
  hentikanStream();
  el.camOverlay.classList.remove("hidden");
  el.camSpinner.classList.add("hidden");
  el.camOverlayIcon.classList.remove("hidden");
  el.btnStartCam.classList.remove("hidden");
  el.camOverlayTitle.textContent = "Kamera AI Siap";
  el.camOverlayDesc.textContent =
    "Menjalankan 4 AI via Backend Python: Deteksi Sendi, Model ML PictoBlox, Kontrol Suara, & Ekspresi Wajah.";
}

function gambarKerangka(ctx, w, h, lms, posturValid) {
  ctx.clearRect(0, 0, w, h);
  if (!lms || !lms.length) return;

  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.strokeStyle = posturValid ? "#4ADE80" : "#FBBF24";

  for (const [aIdx, bIdx] of GARIS_TULANG) {
    const a = lms[aIdx], b = lms[bIdx];
    if ((a?.visibility ?? 1) >= 0.32 && (b?.visibility ?? 1) >= 0.32) {
      ctx.beginPath();
      ctx.moveTo(a.x * w, a.y * h);
      ctx.lineTo(b.x * w, b.y * h);
      ctx.stroke();
    }
  }

  for (let i = 11; i <= 28; i++) {
    const p = lms[i];
    if ((p?.visibility ?? 1) >= 0.32) {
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

function loopFrameKamera() {
  if (!kameraAktif) return;

  const video = el.aiVideo;
  if (video.readyState >= 2 && video.currentTime !== waktuVideoTerakhir) {
    waktuVideoTerakhir = video.currentTime;
    const sekarangMs = performance.now();

    if (el.aiCanvas.width !== video.videoWidth || el.aiCanvas.height !== video.videoHeight) {
      el.aiCanvas.width = video.videoWidth || 640;
      el.aiCanvas.height = video.videoHeight || 480;
    }
    const ctx = el.aiCanvas.getContext("2d");

    const poseRes = poseSensor.detectForVideo(video, sekarangMs);
    const lms = poseRes?.landmarks?.[0] || null;

    if (lms) {
      gambarKerangka(ctx, el.aiCanvas.width, el.aiCanvas.height, lms, posturValidTerakhir);

      // Kirim koordinat ke Backend Python (~15 kali/detik, anti-antrean menumpuk)
      if (!sedangKirimKePython && sekarangMs - waktuKirimPythonTerakhir >= 65) {
        waktuKirimPythonTerakhir = sekarangMs;

        // Ambil data otot wajah sekalian jika tersedia
        let ototWajah = null;
        try {
          const faceRes = faceSensor.detectForVideo(video, sekarangMs);
          const cats = faceRes?.faceBlendshapes?.[0]?.categories;
          if (cats) {
            ototWajah = {};
            for (const c of cats) {
              if (
                c.categoryName.startsWith("mouth") ||
                c.categoryName.startsWith("brow") ||
                c.categoryName.startsWith("eye") ||
                c.categoryName === "jawOpen"
              ) {
                ototWajah[c.categoryName] = Number(c.score.toFixed(3));
              }
            }
          }
        } catch (_) {}

        const ringkasSendi = lms.map((p) => ({
          x: Number(p.x.toFixed(4)),
          y: Number(p.y.toFixed(4)),
          visibility: Number((p.visibility ?? 1).toFixed(2))
        }));

        kirimFrameKeBackendPython(ringkasSendi, ototWajah, sekarangMs);
      }
    } else {
      ctx.clearRect(0, 0, el.aiCanvas.width, el.aiCanvas.height);
      el.hudPosturePill.className = "hud-pill hud-dark";
      el.hudPostureText.textContent = "Arahkan Kamera ke Tubuh";
    }
  }

  rafId = requestAnimationFrame(loopFrameKamera);
}

async function kirimFrameKeBackendPython(ringkasSendi, ototWajah, sekarangMs) {
  sedangKirimKePython = true;
  try {
    const hasil = await panggilPythonAPI("/api/analisis-kamera", "POST", {
      sendi: ringkasSendi,
      otot_wajah: ototWajah,
      mode_latihan: modeLatihan,
      fase_gerak: faseGerak,
      kamera_mirror: arahKamera === "user"
    });

    // 1. Tampilkan hasil AI #2 Python (Klasifikasi Postur ML PictoBlox + NumPy)
    const postur = hasil.postur;
    posturValidTerakhir = postur.valid;
    el.hudPosturePill.className = `hud-pill ${postur.valid ? "hud-ok" : "hud-warn"}`;
    el.hudPostureText.textContent = postur.label_hud;

    if (postur.hitung_frame) {
      totalFrame++;
      if (postur.valid) frameBenar++;
    }

    if (!postur.valid && postur.suara_peringatan && sekarangMs - waktuTegurTerakhir > 5000) {
      waktuTegurTerakhir = sekarangMs;
      bicaraSuara(postur.suara_peringatan, false);
    }

    // 2. Tampilkan hasil AI #1 Python (Sudut Sendi & Penambahan Repetisi)
    const rep = hasil.repetisi;
    el.hudAngleText.textContent = rep.teks_sudut;

    if (rep.tambah_rep && sekarangMs - waktuRepTerakhir > 420) {
      waktuRepTerakhir = sekarangMs;
      faseGerak = rep.fase_baru;
      let angka = 0;
      if (modeLatihan === "SQUAT") angka = ++sesiSquat;
      else if (modeLatihan === "JUMPING_JACK") angka = ++sesiJJ;
      else if (modeLatihan === "PUSH_UP") angka = ++sesiPushup;

      perbaruiAngkaSesi();
      bicaraSuara(angka, true);
    } else if (!rep.tambah_rep) {
      faseGerak = rep.fase_baru;
    }

    // 3. Tampilkan hasil AI #4 Python (Ekspresi & Stamina Wajah)
    if (hasil.wajah) {
      statusLelah = hasil.wajah.status_lelah;
      el.hudFaceText.textContent = hasil.wajah.label_hud;
    }
  } catch (_) {
    // Abaikan gangguan jaringan sesaat
  } finally {
    sedangKirimKePython = false;
  }
}

// ============================================================================
// PERINTAH SUARA -> DIKIRIM KE BACKEND PYTHON (/api/perintah-suara)
// ============================================================================
function jalankanPerintahSuara() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    tampilkanToast("⚠️ Gunakan browser Chrome/Edge untuk fitur Perintah Suara.");
    return;
  }

  if (sedangDengarSuara && recognizerAktif) {
    try { recognizerAktif.stop(); } catch (_) {}
    return;
  }

  if ("speechSynthesis" in window) {
    try { window.speechSynthesis.cancel(); } catch (_) {}
  }

  sedangDengarSuara = true;
  el.voiceBanner.classList.remove("hidden");
  el.voiceBannerText.textContent =
    '🎤 Mendengarkan... Ucapkan "Squat", "Jumping Jack", "Push Up", atau "Selesai"';

  const rec = new SpeechRec();
  recognizerAktif = rec;
  rec.lang = "id-ID";
  rec.continuous = false;
  rec.interimResults = true;

  let teksFinal = "";
  let teksTerbaca = "";
  let selesai = false;

  const timer = setTimeout(() => {
    try { rec.stop(); } catch (_) {}
  }, 4000);

  rec.onresult = (e) => {
    let sementara = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const t = e.results[i][0].transcript;
      if (e.results[i].isFinal) teksFinal += t + " ";
      else sementara += t;
    }
    teksTerbaca = (teksFinal + sementara).trim();
    if (teksTerbaca) el.voiceBannerText.textContent = `🎤 Terdengar: "${teksTerbaca}"`;
  };

  const prosesKePython = async (kalimat) => {
    sedangDengarSuara = false;
    recognizerAktif = null;
    el.voiceBanner.classList.add("hidden");
    if (!kalimat) return;

    try {
      const hasil = await panggilPythonAPI("/api/perintah-suara", "POST", { teks: kalimat });
      if (hasil.aksi === "SQUAT" || hasil.aksi === "JUMPING_JACK" || hasil.aksi === "PUSH_UP") {
        pilihModeLatihan(hasil.aksi, true);
      } else if (hasil.aksi === "BALIK_KAMERA") {
        arahKamera = arahKamera === "user" ? "environment" : "user";
        if (kameraAktif) nyalakanKamera();
      } else if (hasil.aksi === "SELESAI") {
        selesaiDanSimpanKePython();
      } else if (hasil.aksi === "TIDAK_DIKENALI") {
        tampilkanToast(`🎙️ ${hasil.pesan}`);
      }
    } catch (_) {}
  };

  rec.onerror = () => {
    clearTimeout(timer);
    if (!selesai) { selesai = true; prosesKePython(""); }
  };
  rec.onend = () => {
    clearTimeout(timer);
    if (!selesai) { selesai = true; prosesKePython(teksFinal.trim() || teksTerbaca); }
  };

  try { rec.start(); } catch (_) { clearTimeout(timer); prosesKePython(""); }
}

function pilihModeLatihan(mode, ucapkan = true) {
  if (!LABEL_GERAKAN[mode]) return;
  modeLatihan = mode;
  faseGerak = mode === "JUMPING_JACK" ? "DOWN" : "UP";

  document.querySelectorAll(".ex-chip").forEach((b) => {
    b.classList.toggle("active", b.dataset.exercise === mode);
  });
  perbaruiAngkaSesi();
  if (ucapkan) bicaraSuara(`Mulai ${LABEL_GERAKAN[mode]}`, true);
}

function perbaruiAngkaSesi() {
  el.sessSquat.textContent = sesiSquat;
  el.sessJJ.textContent = sesiJJ;
  el.sessPushup.textContent = sesiPushup;

  const aktif =
    modeLatihan === "SQUAT" ? sesiSquat : modeLatihan === "JUMPING_JACK" ? sesiJJ : sesiPushup;
  el.camCurrentReps.textContent = aktif;
  el.camCurrentExLabel.textContent = LABEL_GERAKAN[modeLatihan];
}

async function selesaiDanSimpanKePython() {
  const totalRep = sesiSquat + sesiJJ + sesiPushup;
  if (totalRep === 0) {
    tampilkanToast("Lakukan minimal 1 repetisi sebelum menyimpan sesi!");
    return;
  }

  const akurasi = totalFrame < 5 ? 100 : Math.round((frameBenar / totalFrame) * 100);

  try {
    const res = await panggilPythonAPI("/api/simpan-sesi", "POST", {
      squat: sesiSquat,
      jj: sesiJJ,
      pushup: sesiPushup,
      akurasi,
      fatigue: statusLelah,
      source: "Kamera AI"
    });

    if (statusLelah === 1) {
      bicaraSuara(
        `Latihan selesai! Kamu mendapat ${res.poinDidapat} poin. Wajah terlihat lelah, istirahatlah dua menit.`,
        true
      );
    } else {
      bicaraSuara(
        `Latihan selesai! Kondisi segar, kamu mendapat ${res.poinDidapat} poin termasuk bonus stamina.`,
        true
      );
    }

    sesiSquat = 0;
    sesiJJ = 0;
    sesiPushup = 0;
    frameBenar = 0;
    totalFrame = 0;
    perbaruiAngkaSesi();

    matikanKamera();
    pindahTab("tab-dashboard");
    terapkanResponsPython(res, true);
  } catch (err) {
    tampilkanToast("⚠️ Gagal menyimpan sesi ke server Python.");
  }
}

// ============================================================================
// RENDER DATA DARI PYTHON KE TAMPILAN UI
// ============================================================================
function terapkanResponsPython(res, tampilkanFeedbackSesi = false) {
  profilAktif = res.profil;
  rankAktif = res.rank;
  targetHarianRep = res.targetHarianRep || 5;
  renderUI();

  if (tampilkanFeedbackSesi) {
    if (res.naikRank && res.rankBaru) {
      el.rankupEmoji.textContent = res.rankBaru.emoji;
      el.rankupTitle.textContent = res.rankBaru.name;
      el.rankupMsg.textContent =
        res.rankBaru.key === "ATHLETE"
          ? "Selamat! Kamu telah mencapai peringkat tertinggi ATHLETE di Healthy Growth!"
          : `Luar biasa, ${profilAktif.namaUser}! Kamu naik dari ${res.rankLama.name} ke ${res.rankBaru.name}.`;
      el.rankupModal.classList.remove("hidden");
    } else if (res.poinDidapat) {
      tampilkanToast(`✅ Sesi tersimpan: +${res.poinDidapat} Poin!`);
    }
  }
}

function renderUI() {
  if (!profilAktif.namaUser) {
    el.loginView.classList.add("active");
    el.appView.classList.remove("active");
    if (kameraAktif) matikanKamera();
    return;
  }

  el.loginView.classList.remove("active");
  el.appView.classList.add("active");

  el.labelSapaan.textContent = `Halo, ${profilAktif.namaUser}!`;
  el.ttsIconLabel.textContent = profilAktif.ttsEnabled ? "🔊" : "🔇";

  el.rankEmoji.textContent = rankAktif.emoji;
  el.labelRank.textContent = rankAktif.name;
  el.rankDesc.textContent = rankAktif.desc;
  el.labelPoin.textContent = profilAktif.totalPoin;

  if (rankAktif.nextMin === null) {
    el.rankNextInfo.textContent = "MAX RANK TERCAPAI 🏆";
    el.rankProgressBar.style.width = "100%";
  } else {
    const selisih = rankAktif.nextMin - rankAktif.min;
    const progres = Math.max(0, profilAktif.totalPoin - rankAktif.min);
    const persen = Math.min(100, Math.round((progres / selisih) * 100));
    el.rankNextInfo.textContent = `${profilAktif.totalPoin} / ${rankAktif.nextMin} Poin ke ${rankAktif.nextName}`;
    el.rankProgressBar.style.width = `${persen}%`;
  }

  document.querySelectorAll(".ladder-step").forEach((row) => {
    row.classList.toggle("current", row.dataset.tier === rankAktif.key);
  });

  el.labelSquat.textContent = `${profilAktif.totalSquat} Rep`;
  el.labelJJ.textContent = `${profilAktif.totalJJ} Rep`;
  el.labelPushup.textContent = `${profilAktif.totalPushup} Rep`;
  el.barSquat.style.width = `${Math.min(100, (profilAktif.totalSquat / 20) * 100)}%`;
  el.barJJ.style.width = `${Math.min(100, (profilAktif.totalJJ / 20) * 100)}%`;
  el.barPushup.style.width = `${Math.min(100, (profilAktif.totalPushup / 20) * 100)}%`;

  updateKartuTarget(profilAktif.totalSquat, el.cardTargetSquat, el.iconTargetSquat, el.labelTargetSquat, el.barTargetSquat);
  updateKartuTarget(profilAktif.totalJJ, el.cardTargetJJ, el.iconTargetJJ, el.labelTargetJJ, el.barTargetJJ);
  updateKartuTarget(profilAktif.totalPushup, el.cardTargetPushup, el.iconTargetPushup, el.labelTargetPushup, el.barTargetPushup);

  const selesaiCount =
    (profilAktif.totalSquat >= targetHarianRep ? 1 : 0) +
    (profilAktif.totalJJ >= targetHarianRep ? 1 : 0) +
    (profilAktif.totalPushup >= targetHarianRep ? 1 : 0);

  el.targetHeadline.textContent = `${selesaiCount} dari 3 Target Selesai`;
  const totalCapai =
    Math.min(targetHarianRep, profilAktif.totalSquat) +
    Math.min(targetHarianRep, profilAktif.totalJJ) +
    Math.min(targetHarianRep, profilAktif.totalPushup);
  el.barTargetOverall.style.width = `${Math.round((totalCapai / (targetHarianRep * 3)) * 100)}%`;

  if (selesaiCount === 3) {
    el.labelInfoTarget.textContent = "🎉 Luar biasa! Semua Daily Target hari ini telah selesai!";
    el.targetMedal.textContent = "🏅";
  } else {
    el.labelInfoTarget.textContent = `Selesaikan minimal ${targetHarianRep} repetisi per gerakan hari ini!`;
    el.targetMedal.textContent = "🎯";
  }

  renderRiwayat();
}

function updateKartuTarget(reps, cardEl, iconEl, labelEl, barEl) {
  const ok = reps >= targetHarianRep;
  cardEl.classList.toggle("completed", ok);
  iconEl.textContent = ok ? "✅" : "⏳";
  labelEl.textContent = ok ? `${reps} / ${targetHarianRep} (Selesai!)` : `${reps} / ${targetHarianRep} Rep`;
  barEl.style.width = `${Math.min(100, Math.round((reps / targetHarianRep) * 100))}%`;
}

function renderRiwayat() {
  const list = profilAktif.history || [];
  if (!list.length) {
    el.historyList.innerHTML = `
      <div class="card empty-state">
        <span class="empty-emoji">📋</span>
        <h5>Belum Ada Riwayat Sesi</h5>
        <p>Buka tab Latihan AI untuk mulai berolahraga langsung dengan kamera!</p>
      </div>
    `;
    return;
  }

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  el.historyList.innerHTML = list
    .map(
      (item) => `
      <div class="card history-card">
        <div class="history-top">
          <span class="history-time">${esc(item.source)} • ${esc(item.time)}</span>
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

// ============================================================================
// EVENT TOMBOL UI -> PANGGIL ENDPOINT PYTHON
// ============================================================================
async function aksiLogin() {
  const nama = el.inputNama.value.trim();
  if (!nama) {
    el.loginError.classList.remove("hidden");
    el.inputNama.focus();
    return;
  }
  el.loginError.classList.add("hidden");
  const res = await panggilPythonAPI("/api/login", "POST", { nama });
  terapkanResponsPython(res);
}

el.btnMasuk.addEventListener("click", aksiLogin);
el.inputNama.addEventListener("keydown", (e) => {
  if (e.key === "Enter") aksiLogin();
});

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => pindahTab(btn.dataset.tab));
});

document.querySelectorAll(".ex-chip").forEach((chip) => {
  chip.addEventListener("click", () => pilihModeLatihan(chip.dataset.exercise, true));
});

el.btnStartCam.addEventListener("click", nyalakanKamera);
el.btnFlipCam.addEventListener("click", () => {
  arahKamera = arahKamera === "user" ? "environment" : "user";
  if (kameraAktif) nyalakanKamera();
});

el.btnToggleTts.addEventListener("click", async () => {
  profilAktif.ttsEnabled = !profilAktif.ttsEnabled;
  el.ttsIconLabel.textContent = profilAktif.ttsEnabled ? "🔊" : "🔇";
  await panggilPythonAPI("/api/pengaturan-suara", "POST", { ttsEnabled: profilAktif.ttsEnabled });
  tampilkanToast(profilAktif.ttsEnabled ? "🔊 Suara Pelatih AI Aktif" : "🔇 Suara Pelatih AI Dimatikan");
});

el.btnVoiceCmd.addEventListener("click", jalankanPerintahSuara);
el.btnFinishWorkout.addEventListener("click", selesaiDanSimpanKePython);

window.addEventListener("keydown", (e) => {
  if (!document.getElementById("tab-workout").classList.contains("active")) return;
  if (e.target && e.target.tagName === "INPUT") return;
  if (e.code === "Space") {
    e.preventDefault();
    jalankanPerintahSuara();
  } else if (e.key === "1") pilihModeLatihan("SQUAT", true);
  else if (e.key === "2") pilihModeLatihan("JUMPING_JACK", true);
  else if (e.key === "3") pilihModeLatihan("PUSH_UP", true);
  else if (e.key === "0") selesaiDanSimpanKePython();
});

el.btnOpenSettings.addEventListener("click", () => el.settingsModal.classList.remove("hidden"));
el.btnCloseSettings.addEventListener("click", () => el.settingsModal.classList.add("hidden"));
el.settingsModal.addEventListener("click", (e) => {
  if (e.target === el.settingsModal) el.settingsModal.classList.add("hidden");
});

el.btnSimulate.addEventListener("click", async () => {
  el.settingsModal.classList.add("hidden");
  const res = await panggilPythonAPI("/api/simulasi", "POST");
  terapkanResponsPython(res, true);
});

async function aksiReset() {
  el.settingsModal.classList.add("hidden");
  const res = await panggilPythonAPI("/api/reset", "POST");
  terapkanResponsPython(res);
  tampilkanToast("🔄 Progress berhasil di-reset ke 0 (Beginner)!");
}

el.btnResetAll.addEventListener("click", aksiReset);
el.btnResetInline.addEventListener("click", aksiReset);

el.btnLogout.addEventListener("click", async () => {
  el.settingsModal.classList.add("hidden");
  const res = await panggilPythonAPI("/api/logout", "POST");
  el.inputNama.value = "";
  terapkanResponsPython(res);
});

el.btnCloseRankup.addEventListener("click", () => el.rankupModal.classList.add("hidden"));

// Muat profil awal dari server Python saat halaman dibuka
(async function mulaiAplikasi() {
  perbaruiAngkaSesi();
  try {
    const res = await panggilPythonAPI("/api/profil", "GET");
    terapkanResponsPython(res);
  } catch (_) {
    renderUI();
  }
})();
