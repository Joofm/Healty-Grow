# ============================================================================
# FILE: backend_python/server_utama.py
# SERVER BACKEND UTAMA HEALTHY GROWTH (PYTHON FLASK + 4 MODUL AI)
# ============================================================================
# Library yang dipakai:
# - flask        : Membuat Web Server & REST API penghubung UI dengan Python
# - werkzeug     : Menjalankan server HTTP (laptop) & HTTPS (agar kamera HP aktif)
# - cryptography : Membuat sertifikat keamanan HTTPS otomatis untuk browser HP
# - json & os    : Menyimpan data nama, poin, peringkat, & riwayat ke file JSON
# ============================================================================

import os
import sys
import json
import socket
import logging
import threading
import webbrowser
from datetime import datetime

from flask import Flask, request, jsonify, send_from_directory
from werkzeug.serving import make_server

# Import ke-4 Modul Teknologi AI Python kita
from ai1_hitung_repetisi import proses_hitungan_repetisi
from ai2_klasifikasi_postur_ml import prediksi_postur_ml
from ai3_perintah_suara import terjemahkan_perintah_suara
from ai4_ekspresi_wajah import analisis_stamina_wajah, reset_riwayat_wajah

# Matikan log berulang di terminal agar tampilan jendela server tetap bersih
logging.getLogger("werkzeug").setLevel(logging.ERROR)

FOLDER_BACKEND = os.path.dirname(os.path.abspath(__file__))
FOLDER_WEB_UI = os.path.abspath(os.path.join(FOLDER_BACKEND, ".."))
FILE_DATABASE = os.path.join(FOLDER_WEB_UI, "data_pengguna.json")

app = Flask(__name__, static_folder=FOLDER_WEB_UI, static_url_path="")

# ============================================================================
# 1. ATURAN SISTEM 4 PERINGKAT (BEGINNER -> ACTIVE -> FIT -> ATHLETE)
# ============================================================================
TARGET_HARIAN_REP = 5

DAFTAR_RANK = [
    {
        "index": 0,
        "key": "BEGINNER",
        "name": "BEGINNER",
        "emoji": "🌱",
        "min": 0,
        "nextMin": 50,
        "nextName": "Active",
        "desc": "Langkah awal menuju kebiasaan sehat"
    },
    {
        "index": 1,
        "key": "ACTIVE",
        "name": "ACTIVE",
        "emoji": "🌿",
        "min": 50,
        "nextMin": 150,
        "nextName": "Fit",
        "desc": "Tubuh mulai aktif dan bertenaga setiap hari"
    },
    {
        "index": 2,
        "key": "FIT",
        "name": "FIT",
        "emoji": "🌟",
        "min": 150,
        "nextMin": 300,
        "nextName": "Athlete",
        "desc": "Stamina kuat dan postur makin terkontrol"
    },
    {
        "index": 3,
        "key": "ATHLETE",
        "name": "ATHLETE",
        "emoji": "🏆",
        "min": 300,
        "nextMin": None,
        "nextName": None,
        "desc": "Puncak kebugaran Healthy Growth tercapai!"
    }
]


def cari_rank_berdasarkan_poin(poin):
    """Menentukan peringkat (Rank) pengguna berdasarkan total poin."""
    if poin >= 300:
        return DAFTAR_RANK[3]
    if poin >= 150:
        return DAFTAR_RANK[2]
    if poin >= 50:
        return DAFTAR_RANK[1]
    return DAFTAR_RANK[0]


# ============================================================================
# 2. PENYIMPANAN DATABASE RINGAN (FILE JSON DI BACKEND PYTHON)
# ============================================================================
DATA_DEFAULT = {
    "namaUser": "",
    "totalPoin": 0,
    "totalSquat": 0,
    "totalJJ": 0,
    "totalPushup": 0,
    "ttsEnabled": True,
    "history": []
}


def baca_database():
    """Membaca data pengguna dari file data_pengguna.json."""
    if not os.path.exists(FILE_DATABASE):
        return dict(DATA_DEFAULT, history=[])
    try:
        with open(FILE_DATABASE, "r", encoding="utf-8") as f:
            isi = json.load(f)
            hasil = dict(DATA_DEFAULT)
            hasil.update(isi)
            if not isinstance(hasil.get("history"), list):
                hasil["history"] = []
            return hasil
    except Exception:
        return dict(DATA_DEFAULT, history=[])


def simpan_database(data):
    """Menyimpan data pengguna ke file data_pengguna.json."""
    with open(FILE_DATABASE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)


def susun_respons_profil(data, info_tambahan=None):
    """Menambahkan informasi Rank & Target Harian yang sudah dihitung Python."""
    rank_aktif = cari_rank_berdasarkan_poin(data["totalPoin"])
    respons = {
        "profil": data,
        "rank": rank_aktif,
        "targetHarianRep": TARGET_HARIAN_REP
    }
    if info_tambahan:
        respons.update(info_tambahan)
    return respons


# ============================================================================
# 3. ROUTE HALAMAN WEB UTAMA (HTML, CSS, JS, ICON)
# ============================================================================
@app.route("/")
def halaman_utama():
    return send_from_directory(FOLDER_WEB_UI, "index.html")


# ============================================================================
# 4. ENDPOINT API PROFIL, LOGIN, RESET, & SIMULASI
# ============================================================================
@app.route("/api/profil", methods=["GET"])
def api_ambil_profil():
    data = baca_database()
    return jsonify(susun_respons_profil(data))


@app.route("/api/login", methods=["POST"])
def api_login():
    body = request.get_json(silent=True) or {}
    nama = str(body.get("nama", "")).strip()
    if not nama:
        return jsonify({"error": "Nama tidak boleh kosong"}), 400

    data = baca_database()
    data["namaUser"] = nama
    simpan_database(data)
    return jsonify(susun_respons_profil(data))


@app.route("/api/logout", methods=["POST"])
def api_logout():
    data = baca_database()
    data["namaUser"] = ""
    simpan_database(data)
    return jsonify(susun_respons_profil(data))


@app.route("/api/pengaturan-suara", methods=["POST"])
def api_pengaturan_suara():
    body = request.get_json(silent=True) or {}
    data = baca_database()
    data["ttsEnabled"] = bool(body.get("ttsEnabled", True))
    simpan_database(data)
    return jsonify({"ttsEnabled": data["ttsEnabled"]})


@app.route("/api/reset", methods=["POST"])
def api_reset_progress():
    data = baca_database()
    data["totalPoin"] = 0
    data["totalSquat"] = 0
    data["totalJJ"] = 0
    data["totalPushup"] = 0
    data["history"] = []
    reset_riwayat_wajah()
    simpan_database(data)
    return jsonify(susun_respons_profil(data))


# ============================================================================
# 5. ENDPOINT API 4 TEKNOLOGI AI (DIPANGGIL REAL-TIME SAAT LATIHAN)
# ============================================================================
@app.route("/api/analisis-kamera", methods=["POST"])
def api_analisis_kamera():
    """
    Menerima data titik sendi & otot wajah dari kamera browser, lalu menjalankan:
      - AI #2: Klasifikasi Postur ML (Model PictoBlox + NumPy)
      - AI #1: Perhitungan Sudut Sendi & Hitung Repetisi
      - AI #4: Analisis Ekspresi & Stamina Wajah
    """
    body = request.get_json(silent=True) or {}
    daftar_sendi = body.get("sendi")
    otot_wajah = body.get("otot_wajah")
    mode_latihan = body.get("mode_latihan", "SQUAT")
    fase_gerak = body.get("fase_gerak", "UP")
    kamera_mirror = bool(body.get("kamera_mirror", True))

    # 1. Jalankan AI #2 (Model Neural Network PictoBlox dengan NumPy)
    hasil_postur = prediksi_postur_ml(daftar_sendi, mode_latihan, kamera_mirror)

    # 2. Jalankan AI #1 (Perhitungan Sudut Sendi & Repetisi)
    hasil_repetisi = proses_hitungan_repetisi(
        daftar_sendi=daftar_sendi,
        mode_latihan=mode_latihan,
        fase_sekarang=fase_gerak,
        postur_benar=hasil_postur["valid"]
    )

    # 3. Jalankan AI #4 (Deteksi Kelelahan / Semangat Wajah, jika ada data wajah)
    hasil_wajah = analisis_stamina_wajah(otot_wajah) if otot_wajah else None

    return jsonify({
        "postur": hasil_postur,
        "repetisi": hasil_repetisi,
        "wajah": hasil_wajah
    })


@app.route("/api/perintah-suara", methods=["POST"])
def api_perintah_suara():
    """Menjalankan AI #3: Menerjemahkan teks perintah suara pengguna di Python."""
    body = request.get_json(silent=True) or {}
    teks = body.get("teks", "")
    hasil = terjemahkan_perintah_suara(teks)
    return jsonify(hasil)


@app.route("/api/simpan-sesi", methods=["POST"])
def api_simpan_sesi():
    """
    Menghitung total poin sesi latihan (+10 bonus jika ekspresi wajah segar),
    menyimpan ke database JSON, dan mengecek apakah pengguna Naik Peringkat!
    """
    body = request.get_json(silent=True) or {}
    squat = max(0, int(body.get("squat", 0)))
    jj = max(0, int(body.get("jj", 0)))
    pushup = max(0, int(body.get("pushup", 0)))
    akurasi = min(100, max(0, int(body.get("akurasi", 100))))
    status_lelah = 1 if int(body.get("fatigue", 0)) == 1 else 0
    sumber = str(body.get("source", "Kamera AI"))

    total_rep = squat + jj + pushup
    if total_rep <= 0:
        return jsonify({"error": "Belum ada repetisi gerakan"}), 400

    # Rumus Poin: 1 repetisi = 10 Poin + Bonus 10 Poin jika wajah segar
    bonus_stamina = 10 if status_lelah == 0 else 0
    poin_didapat = (total_rep * 10) + bonus_stamina

    data = baca_database()
    rank_lama = cari_rank_berdasarkan_poin(data["totalPoin"])

    data["totalSquat"] += squat
    data["totalJJ"] += jj
    data["totalPushup"] += pushup
    data["totalPoin"] += poin_didapat

    catatan_baru = {
        "time": datetime.now().strftime("%H.%M.%S"),
        "source": sumber,
        "squat": squat,
        "jj": jj,
        "pushup": pushup,
        "points": poin_didapat,
        "accuracy": akurasi,
        "fatigue": status_lelah
    }
    data["history"].insert(0, catatan_baru)
    data["history"] = data["history"][:30]

    reset_riwayat_wajah()
    simpan_database(data)

    rank_baru = cari_rank_berdasarkan_poin(data["totalPoin"])
    naik_rank = rank_baru["index"] > rank_lama["index"]

    return jsonify(susun_respons_profil(data, {
        "poinDidapat": poin_didapat,
        "naikRank": naik_rank,
        "rankLama": rank_lama,
        "rankBaru": rank_baru
    }))


@app.route("/api/simulasi", methods=["POST"])
def api_simulasi_demo():
    """Menambahkan 1 sesi simulasi (+60 Poin) untuk pengetesan cepat sebelum presentasi."""
    data = baca_database()
    rank_lama = cari_rank_berdasarkan_poin(data["totalPoin"])

    poin_didapat = 60
    data["totalSquat"] += 2
    data["totalJJ"] += 2
    data["totalPushup"] += 1
    data["totalPoin"] += poin_didapat

    data["history"].insert(0, {
        "time": datetime.now().strftime("%H.%M.%S"),
        "source": "Simulasi Demo",
        "squat": 2,
        "jj": 2,
        "pushup": 1,
        "points": poin_didapat,
        "accuracy": 95,
        "fatigue": 0
    })
    data["history"] = data["history"][:30]
    simpan_database(data)

    rank_baru = cari_rank_berdasarkan_poin(data["totalPoin"])
    naik_rank = rank_baru["index"] > rank_lama["index"]

    return jsonify(susun_respons_profil(data, {
        "poinDidapat": poin_didapat,
        "naikRank": naik_rank,
        "rankLama": rank_lama,
        "rankBaru": rank_baru
    }))


# ============================================================================
# 6. PENJALAN SERVER OTOMATIS (HTTP UNTUK LAPTOP + HTTPS UNTUK KAMERA HP)
# ============================================================================
def cari_port_kosong(port_awal):
    for port in range(port_awal, port_awal + 30):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("0.0.0.0", port))
                return port
            except OSError:
                continue
    raise RuntimeError(f"Tidak menemukan port kosong mulai dari {port_awal}")


def ambil_ip_wifi_lokal():
    daftar_ip = []
    try:
        nama_host = socket.gethostname()
        for info in socket.getaddrinfo(nama_host, None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith("127.") and not ip.startswith("169.254.") and ip not in daftar_ip:
                daftar_ip.append(ip)
    except Exception:
        pass
    return daftar_ip


if __name__ == "__main__":
    tanpa_browser = "--no-browser" in sys.argv
    port_http = cari_port_kosong(8080)
    port_https = cari_port_kosong(8443)
    daftar_ip = ambil_ip_wifi_lokal()

    server_http = make_server("0.0.0.0", port_http, app, threaded=True)
    server_https = None
    try:
        server_https = make_server("0.0.0.0", port_https, app, threaded=True, ssl_context="adhoc")
    except Exception:
        server_https = None

    print("=================================================================")
    print("   HEALTHY GROWTH - PYTHON FLASK BACKEND & 4 AI SERVER AKTIF!   ")
    print("=================================================================")
    print("\n1. Buka di Laptop ini (Kamera & Mikrofon langsung aktif):")
    print(f"   http://localhost:{port_http}")
    print("\n2. Buka di HP (Wi-Fi / Hotspot sama - gunakan link HTTPS di bawah):")
    if daftar_ip and server_https:
        for ip in daftar_ip:
            print(f"   https://{ip}:{port_https}")
        print("   (Di browser HP: klik 'Advanced / Lanjutan' -> 'Proceed / Lanjutkan')")
    elif daftar_ip:
        for ip in daftar_ip:
            print(f"   http://{ip}:{port_http}")
    else:
        print("   (Hubungkan laptop ke Wi-Fi / Hotspot HP untuk akses dari HP)")
    print("\nBiarkan jendela ini tetap terbuka selama aplikasi digunakan.")
    print("Tekan Ctrl + C untuk menghentikan server Python.")
    print("=================================================================")

    if server_https:
        thread_https = threading.Thread(target=server_https.serve_forever, daemon=True)
        thread_https.start()

    if not tanpa_browser:
        threading.Timer(0.8, lambda: webbrowser.open(f"http://localhost:{port_http}")).start()

    try:
        server_http.serve_forever()
    except KeyboardInterrupt:
        print("\nServer Python dihentikan.")
