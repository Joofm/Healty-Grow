# ============================================================================
# FILE: backend_python/ai3_perintah_suara.py
# TEKNOLOGI AI KE-3: PEMROSESAN PERINTAH SUARA BAHASA INDONESIA (VOICE NLP)
# ============================================================================
# Cara kerja singkat:
# 1. Menerima teks hasil tangkapan mikrofon pengguna (Speech-to-Text).
# 2. Mencocokkan kata kunci perintah olahraga dalam Bahasa Indonesia/Inggris.
# 3. Mengembalikan kode aksi untuk mengubah mode latihan, membalik kamera,
#    atau menyelesaikan & menyimpan sesi latihan secara hands-free.
# ============================================================================


def terjemahkan_perintah_suara(teks_suara):
    """
    Menerjemahkan kalimat yang diucapkan pengguna menjadi perintah aplikasi.
    """
    kalimat = str(teks_suara or "").lower().strip()

    if not kalimat:
        return {
            "aksi": "KOSONG",
            "pesan": "Tidak ada suara yang terdengar."
        }

    # Cek kata kunci untuk masing-masing gerakan atau perintah
    if any(kata in kalimat for kata in ["squat", "skuat", "jongkok"]):
        return {
            "aksi": "SQUAT",
            "pesan": "Mulai SQUAT"
        }

    if any(kata in kalimat for kata in ["jumping", "lompat", "jack"]):
        return {
            "aksi": "JUMPING_JACK",
            "pesan": "Mulai JUMPING JACK"
        }

    if any(kata in kalimat for kata in ["push", "pus"]):
        return {
            "aksi": "PUSH_UP",
            "pesan": "Mulai PUSH-UP"
        }

    if any(kata in kalimat for kata in ["kamera", "balik"]):
        return {
            "aksi": "BALIK_KAMERA",
            "pesan": "Membalik arah kamera"
        }

    if any(kata in kalimat for kata in ["selesai", "simpan", "berhenti", "stop"]):
        return {
            "aksi": "SELESAI",
            "pesan": "Menyelesaikan sesi latihan"
        }

    return {
        "aksi": "TIDAK_DIKENALI",
        "pesan": f'Perintah "{teks_suara}" belum dikenali.'
    }
