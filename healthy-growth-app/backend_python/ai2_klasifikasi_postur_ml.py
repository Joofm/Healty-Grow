# ============================================================================
# FILE: backend_python/ai2_klasifikasi_postur_ml.py
# TEKNOLOGI AI KE-2: MACHINE LEARNING POSE CLASSIFIER (MODEL PICTOBLOX + NUMPY)
# ============================================================================
# Library yang dipakai:
# - numpy : Library utama Python untuk perhitungan matriks Neural Network
# - os    : Untuk membaca lokasi file model.weights.bin hasil training PictoBlox
#
# Tentang Model Machine Learning ini:
# - Dilatih sendiri di PictoBlox ML Environment dengan 1.913 sampel gambar pose
# - Akurasi pengujian model pada dataset: 93,83%
# - Arsitektur Jaringan Saraf Tiruan (Sequential Neural Network):
#     1. Input Layer  : 34 angka (17 titik sendi tubuh x koordinat X dan Y)
#     2. Hidden Layer : 1024 neuron dengan fungsi aktivasi ReLU
#     3. Output Layer : 4 kelas pose dengan fungsi probabilitas Softmax:
#        [0] "Netral"
#        [1] "SquatBenar"
#        [2] "PushUpBenar"
#        [3] "PosturSalah"
# ============================================================================

import os
import numpy as np

# Daftar 4 kelas sesuai urutan training di PictoBlox
DAFTAR_KELAS_POSE = [
    "Netral",
    "SquatBenar",
    "PushUpBenar",
    "PosturSalah"
]

# Pemetaan 17 titik sendi PoseNet (PictoBlox) dari 33 titik sendi MediaPipe
INDEKS_17_SENDI = [
    0, 2, 5, 7, 8,            # Hidung, Mata Kiri/Kanan, Telinga Kiri/Kanan
    11, 12, 13, 14, 15, 16,   # Bahu, Siku, Pergelangan Tangan (Kiri & Kanan)
    23, 24, 25, 26, 27, 28    # Pinggul, Lutut, Pergelangan Kaki (Kiri & Kanan)
]

# Lokasi file bobot Neural Network yang diekspor dari PictoBlox
LOKASI_FOLDER_INI = os.path.dirname(os.path.abspath(__file__))
LOKASI_BOBOT_MODEL = os.path.join(
    LOKASI_FOLDER_INI, "..", "model_pictoblox", "model.weights.bin"
)

# ----------------------------------------------------------------------------
# 1. MUAT BOBOT NEURAL NETWORK DARI FILE BINER PICTOBLOX SAAT SERVER MENYALA
# ----------------------------------------------------------------------------
# Struktur bobot di dalam model.weights.bin (sesuai model.json):
# - BOBOT_LAPISAN_1 (W1) : ukuran 34 x 1024 (34.816 angka float32)
# - BIAS_LAPISAN_1  (b1) : ukuran 1024      (1.024 angka float32)
# - BOBOT_LAPISAN_2 (W2) : ukuran 1024 x 4  (4.096 angka float32)
data_biner = np.fromfile(LOKASI_BOBOT_MODEL, dtype=np.float32)

BOBOT_W1 = data_biner[0 : 34 * 1024].reshape((34, 1024))
BIAS_B1  = data_biner[34 * 1024 : 34 * 1024 + 1024]
BOBOT_W2 = data_biner[34 * 1024 + 1024 :].reshape((1024, 4))


def ubah_sendi_ke_34_angka(daftar_sendi, kamera_mirror=True):
    """
    Mengubah koordinat sendi (0.0 - 1.0) menjadi 34 angka piksel (480 x 360),
    persis seperti cara PictoBlox menyimpan data saat training.
    """
    input_34_angka = []

    for idx in INDEKS_17_SENDI:
        titik = daftar_sendi[idx] if idx < len(daftar_sendi) else None

        if titik and titik.get("visibility", 1.0) >= 0.25:
            # Jika memakai kamera depan (mirror), balik sumbu X (1 - x)
            x_norm = (1.0 - titik["x"]) if kamera_mirror else titik["x"]
            piksel_x = round(x_norm * 480)
            piksel_y = round(titik["y"] * 360)
            input_34_angka.extend([piksel_x, piksel_y])
        else:
            # Jika sendi tidak terlihat kamera, isi dengan (0, 0)
            input_34_angka.extend([0, 0])

    return np.array(input_34_angka, dtype=np.float32)


def fungsi_softmax(skor_mentah):
    """Mengubah skor keluaran Neural Network menjadi persentase probabilitas (0.0 - 1.0)."""
    geser = skor_mentah - np.max(skor_mentah)
    eksponen = np.exp(geser)
    return eksponen / np.sum(eksponen)


def prediksi_postur_ml(daftar_sendi, mode_latihan="SQUAT", kamera_mirror=True):
    """
    Menjalankan prediksi Neural Network untuk menentukan apakah postur pengguna
    termasuk Netral, SquatBenar, PushUpBenar, atau PosturSalah.
    """
    if not daftar_sendi or len(daftar_sendi) < 29:
        return {
            "valid": True,
            "nama_kelas": "Netral",
            "persen_yakin": 0,
            "label_hud": "Arahkan Kamera ke Tubuh",
            "suara_peringatan": "",
            "hitung_frame": False
        }

    # Pastikan minimal bahu pengguna sudah masuk ke layar kamera
    bahu_terlihat = (
        daftar_sendi[11].get("visibility", 0) >= 0.35 or
        daftar_sendi[12].get("visibility", 0) >= 0.35
    )
    if not bahu_terlihat:
        return {
            "valid": True,
            "nama_kelas": "Netral",
            "persen_yakin": 0,
            "label_hud": "ML Postur: Posisikan Badan",
            "suara_peringatan": "",
            "hitung_frame": False
        }

    # --- PROSES INTI NEURAL NETWORK (FORWARD PASS DENGAN NUMPY) ---
    # Langkah 1: Siapkan 34 angka input koordinat sendi
    vektor_input = ubah_sendi_ke_34_angka(daftar_sendi, kamera_mirror)

    # Langkah 2: Masuk ke Hidden Layer (1024 neuron) + Aktivasi ReLU (nilai negatif jadi 0)
    hidden_layer = np.maximum(0.0, np.dot(vektor_input, BOBOT_W1) + BIAS_B1)

    # Langkah 3: Masuk ke Output Layer (4 kelas) + Aktivasi Softmax
    skor_output = np.dot(hidden_layer, BOBOT_W2)
    probabilitas = fungsi_softmax(skor_output)

    # Langkah 4: Ambil kelas dengan persentase keyakinan paling tinggi
    indeks_tertinggi = int(np.argmax(probabilitas))
    nama_kelas = DAFTAR_KELAS_POSE[indeks_tertinggi]
    persen_yakin = int(round(float(probabilitas[indeks_tertinggi]) * 100))

    # Jika sedang Squat atau Push-Up dan terdeteksi PosturSalah (>= 55%), beri peringatan!
    if mode_latihan in ("SQUAT", "PUSH_UP") and nama_kelas == "PosturSalah" and persen_yakin >= 55:
        return {
            "valid": False,
            "nama_kelas": nama_kelas,
            "persen_yakin": persen_yakin,
            "label_hud": f"⚠️ PosturSalah ({persen_yakin}%)",
            "suara_peringatan": "Perbaiki postur tubuh",
            "hitung_frame": True
        }

    # Untuk Jumping Jack (tidak ada kelas khusus di 4 kelas training), jangan blokir saat tangan ke atas
    if mode_latihan == "JUMPING_JACK" and nama_kelas == "PosturSalah":
        return {
            "valid": True,
            "nama_kelas": "Netral",
            "persen_yakin": persen_yakin,
            "label_hud": "✅ Postur Aktif",
            "suara_peringatan": "",
            "hitung_frame": True
        }

    return {
        "valid": True,
        "nama_kelas": nama_kelas,
        "persen_yakin": persen_yakin,
        "label_hud": f"✅ {nama_kelas} ({persen_yakin}%)",
        "suara_peringatan": "",
        "hitung_frame": True
    }
