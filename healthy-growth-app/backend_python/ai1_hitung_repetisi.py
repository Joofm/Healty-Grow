# ============================================================================
# FILE: backend_python/ai1_hitung_repetisi.py
# TEKNOLOGI AI KE-1: PERHITUNGAN SUDUT SENDI & PENGHITUNG REPETISI (PYTHON)
# ============================================================================
# Library yang dipakai:
# - math : Library bawaan Python untuk menghitung sudut segitiga (atan2 & degrees)
#
# Cara kerja singkat:
# 1. Menerima 33 titik koordinat sendi tubuh dari kamera.
# 2. Menghitung sudut tekukan sendi (0 sampai 180 derajat):
#    - Squat        : Sudut Lutut (Pinggul -> Lutut -> Kaki)
#    - Jumping Jack : Sudut Angkatan Bahu & posisi tangan terhadap kepala
#    - Push-Up      : Sudut Siku (Bahu -> Siku -> Pergelangan Tangan)
# 3. Menambah +1 repetisi setiap 1 gerakan penuh (turun lalu naik kembali)
#    HANYA JIKA AI ke-2 menyatakan postur tubuh sudah benar.
# ============================================================================

import math


def sendi_terlihat(titik, batas_minimal=0.35):
    """Mengecek apakah titik sendi terlihat cukup jelas oleh kamera."""
    if not titik:
        return False
    skor = titik.get("visibility", 1.0)
    return skor >= batas_minimal


def hitung_sudut_derajat(titik_a, titik_b, titik_c):
    """
    Menghitung besar sudut (0 - 180 derajat) pada titik tengah (titik_b).
    Contoh Squat: titik_a = Pinggul, titik_b = Lutut, titik_c = Pergelangan Kaki.
    """
    radian = math.atan2(titik_c["y"] - titik_b["y"], titik_c["x"] - titik_b["x"]) - \
             math.atan2(titik_a["y"] - titik_b["y"], titik_a["x"] - titik_b["x"])

    derajat = abs(math.degrees(radian))
    if derajat > 180.0:
        derajat = 360.0 - derajat

    return derajat


def pilih_sisi_terjelas(daftar_sendi, indeks_kiri, indeks_kanan):
    """Memilih sisi badan (kiri atau kanan) yang paling jelas menghadap kamera."""
    skor_kiri = sum(daftar_sendi[i].get("visibility", 0) for i in indeks_kiri)
    skor_kanan = sum(daftar_sendi[i].get("visibility", 0) for i in indeks_kanan)

    indeks_terpilih = indeks_kiri if skor_kiri >= skor_kanan else indeks_kanan
    return [daftar_sendi[i] for i in indeks_terpilih]


def proses_hitungan_repetisi(daftar_sendi, mode_latihan, fase_sekarang, postur_benar):
    """
    Fungsi utama untuk mengecek gerakan olahraga dan menghitung repetisi.
    Mengembalikan:
      - fase_baru   : "UP" (atas) atau "DOWN" (bawah)
      - tambah_rep  : True jika baru saja menyelesaikan 1 repetisi penuh
      - teks_sudut  : Teks indikator sudut untuk ditampilkan di layar kamera
    """
    if not daftar_sendi or len(daftar_sendi) < 29:
        return {
            "fase_baru": fase_sekarang,
            "tambah_rep": False,
            "teks_sudut": "Sudut: --°"
        }

    fase_baru = fase_sekarang
    tambah_rep = False
    teks_sudut = "Sudut: --°"

    # ------------------------------------------------------------------------
    # A. LOGIKA GERAKAN SQUAT (Melacak Sudut Lutut)
    # ------------------------------------------------------------------------
    if mode_latihan == "SQUAT":
        bahu, pinggul, lutut, kaki = pilih_sisi_terjelas(
            daftar_sendi, [11, 23, 25, 27], [12, 24, 26, 28]
        )

        if sendi_terlihat(pinggul) and sendi_terlihat(lutut) and sendi_terlihat(kaki, 0.30):
            sudut_lutut = round(hitung_sudut_derajat(pinggul, lutut, kaki))
            status_teks = "Turun ✓" if fase_baru == "DOWN" else "Berdiri"
            teks_sudut = f"Lutut: {sudut_lutut}° • {status_teks}"

            # Saat jongkok (sudut lutut < 120 derajat)
            if sudut_lutut < 120 and fase_baru == "UP":
                if postur_benar:
                    fase_baru = "DOWN"
            # Saat kembali berdiri tegak (sudut lutut > 152 derajat) -> +1 Repetisi!
            elif sudut_lutut > 152 and fase_baru == "DOWN":
                fase_baru = "UP"
                tambah_rep = True

        # Cadangan jika pergelangan kaki terpotong batas bawah kamera laptop
        elif sendi_terlihat(bahu, 0.40) and sendi_terlihat(pinggul, 0.40) and sendi_terlihat(lutut):
            panjang_badan = max(0.1, abs(pinggul["y"] - bahu["y"]))
            rasio_jongkok = (lutut["y"] - pinggul["y"]) / panjang_badan
            estimasi_sudut = round(min(175, max(80, rasio_jongkok * 155)))
            status_teks = "Turun ✓" if fase_baru == "DOWN" else "Berdiri"
            teks_sudut = f"Lutut: ~{estimasi_sudut}° • {status_teks}"

            if rasio_jongkok < 0.68 and fase_baru == "UP":
                if postur_benar:
                    fase_baru = "DOWN"
            elif rasio_jongkok > 0.92 and fase_baru == "DOWN":
                fase_baru = "UP"
                tambah_rep = True
        else:
            teks_sudut = "Lutut: Posisikan Badan"

    # ------------------------------------------------------------------------
    # B. LOGIKA GERAKAN JUMPING JACK (Melacak Tangan Naik & Turun)
    # ------------------------------------------------------------------------
    elif mode_latihan == "JUMPING_JACK":
        hidung = daftar_sendi[0]
        bahu_kiri, bahu_kanan = daftar_sendi[11], daftar_sendi[12]
        tangan_kiri, tangan_kanan = daftar_sendi[15], daftar_sendi[16]
        pinggul_kiri, pinggul_kanan = daftar_sendi[23], daftar_sendi[24]

        if sendi_terlihat(bahu_kiri) and sendi_terlihat(bahu_kanan):
            sudut_kiri = hitung_sudut_derajat(pinggul_kiri, bahu_kiri, tangan_kiri) \
                if sendi_terlihat(tangan_kiri, 0.3) and sendi_terlihat(pinggul_kiri, 0.3) else 0
            sudut_kanan = hitung_sudut_derajat(pinggul_kanan, bahu_kanan, tangan_kanan) \
                if sendi_terlihat(tangan_kanan, 0.3) and sendi_terlihat(pinggul_kanan, 0.3) else 0

            sudut_bahu = round(max(sudut_kiri, sudut_kanan))

            tangan_di_atas = (
                (sendi_terlihat(tangan_kiri, 0.3) and sendi_terlihat(hidung, 0.3) and tangan_kiri["y"] < hidung["y"]) or
                (sendi_terlihat(tangan_kanan, 0.3) and sendi_terlihat(hidung, 0.3) and tangan_kanan["y"] < hidung["y"]) or
                sudut_bahu > 130
            )
            tangan_di_bawah = (
                (not sendi_terlihat(tangan_kiri, 0.3) or tangan_kiri["y"] > bahu_kiri["y"]) and
                (not sendi_terlihat(tangan_kanan, 0.3) or tangan_kanan["y"] > bahu_kanan["y"]) and
                (sudut_bahu < 58 or sudut_bahu == 0)
            )

            status_teks = "Atas ✓" if fase_baru == "UP" else "Bawah"
            teks_sudut = f"Bahu: {sudut_bahu or '--'}° • {status_teks}"

            if tangan_di_atas and fase_baru == "DOWN":
                fase_baru = "UP"
            elif tangan_di_bawah and fase_baru == "UP":
                fase_baru = "DOWN"
                tambah_rep = True
        else:
            teks_sudut = "Bahu: Posisikan Tangan"

    # ------------------------------------------------------------------------
    # C. LOGIKA GERAKAN PUSH-UP (Melacak Sudut Tekukan Siku)
    # ------------------------------------------------------------------------
    elif mode_latihan == "PUSH_UP":
        bahu, siku, tangan = pilih_sisi_terjelas(
            daftar_sendi, [11, 13, 15], [12, 14, 16]
        )

        if sendi_terlihat(bahu) and sendi_terlihat(siku) and sendi_terlihat(tangan, 0.30):
            sudut_siku = round(hitung_sudut_derajat(bahu, siku, tangan))
            status_teks = "Turun ✓" if fase_baru == "DOWN" else "Atas"
            teks_sudut = f"Siku: {sudut_siku}° • {status_teks}"

            if sudut_siku < 110 and fase_baru == "UP":
                if postur_benar:
                    fase_baru = "DOWN"
            elif sudut_siku > 146 and fase_baru == "DOWN":
                fase_baru = "UP"
                tambah_rep = True
        else:
            teks_sudut = "Siku: Posisi Menyamping"

    return {
        "fase_baru": fase_baru,
        "tambah_rep": tambah_rep,
        "teks_sudut": teks_sudut
    }
