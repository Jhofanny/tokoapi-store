"""Mock Tripay LOKAL saja (test-local): meniru endpoint Tripay yang
dipakai TokoAPI, supaya alur beli Playwright bisa mencapai tampilan
instruksi bayar tanpa key Tripay asli dan tanpa internet.

- POST /transaction/create -> envelope sukses (QRIS: qr_url data-URI
  pseudo-QR; VA/retail: pay_code; DANA/ShopeePay: checkout_url lokal).
  Signature HMAC-SHA256(merchant_code + merchant_ref + amount,
  private_key) ikut diperiksa dengan private key dummy yang sama
  seperti serve.py — jadi jalur signature ikut teruji end-to-end.
- GET /transaction/detail?reference=... -> status transaksi (default
  UNPAID; bisa diubah lewat /__mock__/mark-paid?reference=...).
- GET /checkout/<ref> -> halaman mock sederhana.

JANGAN dipakai selain pengujian lokal. Dijalankan otomatis oleh
serve.py di 127.0.0.1:8999 (atau TRIPAY_MOCK_PORT).
"""
import hashlib
import hmac
import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("TRIPAY_MOCK_PORT", "8999"))
PRIVATE_KEY = os.environ.get(
    "TRIPAY_MOCK_PRIVATE_KEY", "test-tripay-private-key-1234567890")
MERCHANT_CODE = os.environ.get("TRIPAY_MOCK_MERCHANT_CODE", "T0001")

# Pseudo-QR (bukan QR sungguhan — hanya agar <img> tampil di tes).
QR_DATA_URI = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAANwAAADcCAIAAACUOFjWAAAD/0lEQVR4nO3dwY7TMBRAUYr4/18uC3ZIaUl5rm+ic7YzyoT2youHEz+ez+cPKPm5+wbgb6IkR5TkiJIcUZIjSnJESY4oyRElOb9e//jxeHznPr5s9f9jHX1uU3/36t/L68/BSkmOKMkRJTmiJEeU5IiSHFGS82ZOeWTXfvWp+d/Z65z9/anrHFl9/SmfzVOtlOSIkhxRkiNKckRJjijJESU5H84pj0zt81s9V5uaCx45+znsmi82vy8rJTmiJEeU5IiSHFGSI0pyREnO8JyyZtf8b/Vc896slOSIkhxRkiNKckRJjijJESU5N59TnrV6XrjrOfFrsVKSI0pyREmOKMkRJTmiJEeU5AzPKWvzs6n53673Ytb2fX6HlZIcUZIjSnJESY4oyRElOaIk58M5Ze055bP3c3YeWTP1/ssmKyU5oiRHlOSIkhxRkiNKckRJzs3P+66dE1M7l3w1531zE6IkR5TkiJIcUZIjSnJESc7j9QRrap/iLrveN7n6OfEpU9/X7HzUSkmOKMkRJTmiJEeU5IiSHFGSc/P9lGfd9d91dP3mfk0rJTmiJEeU5IiSHFGSI0pyREnO8Dk6u/YR7noefNffPXKV575f34+VkhxRkiNKckRJjijJESU5oiRneE45Zdd+vl1zvqvsB/3O92KlJEeU5IiSHFGSI0pyREmOKMl5M6ecmktdZb/j1HV2na9tPyUsIUpyREmOKMkRJTmiJEeU5LyZU9bmc2fnbbVzsVfPR2vnnttPyU2IkhxRkiNKckRJjijJESU5w+d9H7nKXHPX+ea79qdOfS/O0eHmREmOKMkRJTmiJEeU5IiSnDdzytOXi80dp1xlzlebXx7x3DcXI0pyREmOKMkRJTmiJEeU5FzsHJ3Vpp4HPzvnu+t+ys/mmlZKckRJjijJESU5oiRHlOSIkpzh91Ouni+uns/t2h+56/dr7x/9w0pJjijJESU5oiRHlOSIkhxRkvOl91PucpXnss+6ytzROTrchCjJESU5oiRHlOSIkhxRkvPhc99XeS576vd37aecup/V9z8777RSkiNKckRJjijJESU5oiRHlOQMv5/yO+esfN/eud2/2/W5Oe+bmxMlOaIkR5TkiJIcUZIjSnKi5+is1nze+f+v3zy/+ywrJTmiJEeU5IiSHFGSI0pyREnOzeeUU/sgVz9vftZV3hv62edgpSRHlOSIkhxRkiNKckRJjijJGZ5T1p7XnjK1H3H1+em79ol6PyU3J0pyREmOKMkRJTmiJEeU5Hw4p6zt51u9f/GsqXNxVu+/XD0Hdd43NyFKckRJjijJESU5oiRHlOQ87roDkuuyUpIjSnJESY4oyRElOaIkR5TkiJIcUZLzG39srrDNrtnCAAAAAElFTkSuQmCC"

STATUS = {}  # reference -> status Tripay (default UNPAID)
COUNTER = [0]

INSTRUCTIONS = {
    "QRIS": [{"title": "Cara bayar", "steps": [
        "Buka aplikasi pembayaran apa saja",
        "Scan kode QR di atas",
        "Periksa nominal lalu bayar"]}],
    "VA": [{"title": "Cara bayar", "steps": [
        "Buka aplikasi / ATM bank kamu",
        "Pilih menu Virtual Account",
        "Masukkan kode bayar di atas",
        "Periksa nominal lalu bayar"]}],
    "RETAIL": [{"title": "Cara bayar", "steps": [
        "Datang ke kasir Alfamart / Indomaret",
        "Sebutkan kode bayar di atas",
        "Bayar tunai sesuai nominal"]}],
    "REDIRECT": [{"title": "Cara bayar", "steps": [
        "Klik tombol lanjutkan pembayaran",
        "Selesaikan pembayaran di halaman Tripay"]}],
}


def _envelope(data):
    return {"success": True, "message": "", "data": data}


def _fail(message):
    return {"success": False, "message": message}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _json(self, obj, code=200):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b"{}"
        try:
            return json.loads(raw.decode("utf-8"))
        except ValueError:
            return None

    def do_POST(self):
        if urlparse(self.path).path != "/transaction/create":
            return self._json(_fail("Not found"), 404)
        auth = self.headers.get("Authorization") or ""
        if not auth.startswith("Bearer "):
            return self._json(_fail("Invalid API Key"))
        payload = self._read_json()
        if payload is None:
            return self._json(_fail("Invalid JSON"))
        method = payload.get("method")
        merchant_ref = payload.get("merchant_ref")
        amount = payload.get("amount")
        # Periksa signature seperti Tripay asli (dengan key dummy).
        expect = hmac.new(
            PRIVATE_KEY.encode(),
            f"{MERCHANT_CODE}{merchant_ref}{amount}".encode(),
            hashlib.sha256).hexdigest()
        if payload.get("signature") != expect:
            return self._json(_fail("Invalid signature"))
        COUNTER[0] += 1
        ref = f"T0001{ COUNTER[0]:017d}"
        kind = ("QRIS" if method in ("QRIS", "QRIS2") else
                "REDIRECT" if method in ("DANA", "GOPAY", "OVO", "SHOPEEPAY") else
                "RETAIL" if method in ("ALFAMART", "INDOMARET") else "VA")
        STATUS[ref] = "UNPAID"
        data = {
            "reference": ref,
            "merchant_ref": merchant_ref,
            "payment_method": method,
            "payment_name": method,
            "amount": amount,
            "fee_merchant": 0,
            "fee_customer": 0,
            "total_fee": 0,
            "amount_received": amount,
            "pay_code": ("57585748548596587" if kind in ("VA", "RETAIL")
                         else None),
            "pay_url": None,
            "checkout_url": (f"http://127.0.0.1:{PORT}/checkout/{ref}"
                             if kind == "REDIRECT" else
                             f"https://tripay.co.id/checkout/{ref}"),
            "status": "UNPAID",
            "expired_time": payload.get("expired_time")
                            or int(time.time()) + 1800,
            "instructions": INSTRUCTIONS[kind],
            "qr_string": ("00020101021226570011ID.DANA.WWW0118936009153150123456"
                          if kind == "QRIS" else None),
            "qr_url": QR_DATA_URI if kind == "QRIS" else None,
        }
        return self._json(_envelope(data))

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/transaction/detail":
            ref = parse_qs(parsed.query).get("reference", [None])[0]
            if not ref or ref not in STATUS:
                return self._json(_fail("Transaction not found"))
            return self._json(_envelope({
                "reference": ref, "status": STATUS[ref]}))
        if parsed.path == "/__mock__/mark-paid":
            ref = parse_qs(parsed.query).get("reference", [None])[0]
            if ref in STATUS:
                STATUS[ref] = "PAID"
            return self._json({"ok": ref in STATUS})
        if parsed.path.startswith("/checkout/"):
            body = ("<html><body><h1>Mock checkout Tripay</h1>"
                    "<p>Halaman checkout palsu (pengujian lokal).</p>"
                    "</body></html>").encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        return self._json(_fail("Not found"), 404)


if __name__ == "__main__":
    ThreadingHTTPServer.allow_reuse_address = True
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
