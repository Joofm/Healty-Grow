# ============================================================================
# FILE: backend_python/ai4_ekspresi_wajah.py
# TEKNOLOGI AI KE-4: ANALISIS EKSPRESI & STAMINA WAJAH (PYTHON)
# ============================================================================
# Library yang dipakai:
# - collections.deque : Menyimpan 6 pembacaan wajah terakhir agar hasil stabil
#
# Cara kerja singkat:
# 1. Menerima skor tarikan otot wajah (Facial Blendshapes 0.0 - 1.0) dari kamera:
#    - Senyuman bibir (mouthSmile) -> Tanda segar & bersemangat
#    - Kerutan alis (browDown), mulut turun (mouthFrown), mata tertutup
#      (eyeBlink), dan mulut terengah (jawOpen) -> Tanda kelelahan
# 2. Menghitung rata-rata skor kelelahan:
#    - Segar / Semangat (status_lelah = 0) -> Dapat +10 Bonus Poin saat selesai
#    - Lelah            (status_lelah = 1) -> Saran istirahat 2 menit
# ============================================================================

from collections import deque

# Menyimpan maksimal 6 pembacaan terakhir supaya indikator tidak berkedip-kedip
riwayat_skor_lelah = deque(maxlen=6)


def reset_riwayat_wajah():
    """Mengosongkan catatan ekspresi wajah saat memulai sesi latihan baru."""
    riwayat_skor_lelah.clear()


def analisis_stamina_wajah(otot_wajah):
    """
    Menghitung kondisi stamina pengguna berdasarkan data otot ekspresi wajah.
    """
    if not otot_wajah or not isinstance(otot_wajah, dict):
        return None

    # Ambil nilai rata-rata otot kiri & kanan (rentang 0.0 sampai 1.0)
    senyum = (otot_wajah.get("mouthSmileLeft", 0.0) + otot_wajah.get("mouthSmileRight", 0.0)) / 2.0
    alis_kerut = (otot_wajah.get("browDownLeft", 0.0) + otot_wajah.get("browDownRight", 0.0)) / 2.0
    mulut_turun = (otot_wajah.get("mouthFrownLeft", 0.0) + otot_wajah.get("mouthFrownRight", 0.0)) / 2.0
    mata_tertutup = (otot_wajah.get("eyeBlinkLeft", 0.0) + otot_wajah.get("eyeBlinkRight", 0.0)) / 2.0
    mata_menyipit = (otot_wajah.get("eyeSquintLeft", 0.0) + otot_wajah.get("eyeSquintRight", 0.0)) / 2.0
    mulut_terengah = otot_wajah.get("jawOpen", 0.0)

    # Rumus gabungan tingkat kelelahan dikurangi tingkat senyuman
    tambahan_mata = 0.35 if mata_tertutup > 0.48 else 0.0
    tambahan_napas = 0.25 if mulut_terengah > 0.55 else 0.0

    skor_lelah = (
        (alis_kerut * 1.1) +
        (mulut_turun * 1.2) +
        (mata_menyipit * 0.45) +
        tambahan_mata +
        tambahan_napas -
        (senyum * 0.9)
    )

    riwayat_skor_lelah.append(skor_lelah)
    rata_rata_lelah = sum(riwayat_skor_lelah) / len(riwayat_skor_lelah)

    if rata_rata_lelah > 0.38:
        return {
            "status_lelah": 1,
            "label_hud": "😮‍💨 Wajah: Lelah"
        }

    if senyum > 0.28:
        return {
            "status_lelah": 0,
            "label_hud": "😄 Wajah: Semangat"
        }

    return {
        "status_lelah": 0,
        "label_hud": "😊 Wajah: Segar"
    }
