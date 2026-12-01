"""Wrapper PENGUJIAN LOKAL saja: menjalankan aplikasi TokoAPI asli +
menyajikan file storefront di /toko/ (same-origin, persis seperti rencana
preview di tokoapi.meyzel.my.id/toko/).

Pembayaran Tripay memakai MOCK lokal (test-local/tripay_mock.py di
127.0.0.1:8999) + key dummy — jadi alur beli bisa mencapai tampilan
instruksi bayar tanpa key Tripay asli dan tanpa internet.

Tidak mengubah kode aplikasi: hanya menambah route penyajian file statis.
Jalankan dengan env yang sama seperti server tes lokal:
  JWT_SECRET_KEY=test-... SECRET_KEY=test-... SIM_WEBHOOK_SECRET=test-...
  DATABASE_URL=sqlite:////home/hatch/workspace/tokoapi-store/test-local/tokoapi-test.db
  python3 serve.py
"""
import atexit
import os
import socket
import subprocess
import sys
import time

sys.path.insert(0, "/home/hatch/workspace/tokoapi")

from flask import send_from_directory  # noqa: E402

from tokoapi import create_app  # noqa: E402

STORE_DIR = "/home/hatch/workspace/tokoapi-store"
MOCK_PORT = int(os.environ.get("TRIPAY_MOCK_PORT", "8999"))


def _ensure_tripay_mock():
    """Jalankan mock Tripay lokal bila belum jalan di port mock."""
    try:
        with socket.create_connection(("127.0.0.1", MOCK_PORT), timeout=1):
            return None  # sudah jalan (sisa run sebelumnya)
    except OSError:
        pass
    proc = subprocess.Popen(
        [sys.executable,
         os.path.join(os.path.dirname(__file__), "tripay_mock.py")])
    atexit.register(proc.terminate)
    for _ in range(50):
        try:
            with socket.create_connection(("127.0.0.1", MOCK_PORT),
                                         timeout=1):
                return proc
        except OSError:
            time.sleep(0.1)
    raise RuntimeError("mock Tripay tidak mau jalan di port "
                       f"{MOCK_PORT}")


# Key Tripay DUMMY (sama dengan yang dipakai mock untuk verifikasi
# signature) + arahkan API ke mock lokal. Hanya untuk pengujian lokal.
os.environ.setdefault("TRIPAY_MERCHANT_CODE", "T0001")
os.environ.setdefault("TRIPAY_API_KEY", "test-tripay-api-key-1234567890")
os.environ.setdefault("TRIPAY_PRIVATE_KEY",
                      "test-tripay-private-key-1234567890")
os.environ.setdefault("TRIPAY_API_HOST",
                      f"http://127.0.0.1:{MOCK_PORT}")

_ensure_tripay_mock()

app = create_app()


@app.route("/toko/")
def store_index():
    return send_from_directory(STORE_DIR, "index.html")


@app.route("/toko/<path:filename>")
def store_files(filename):
    return send_from_directory(STORE_DIR, filename)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8002)
