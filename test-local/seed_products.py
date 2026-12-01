"""Seed produk tes ke API LOKAL (127.0.0.1:8002) via admin API.
Hanya untuk pengujian storefront — tidak menyentuh DB live."""
import json
import urllib.request

BASE = "http://127.0.0.1:8002"

PRODUCTS = [
    {"sku": "KPI-001", "name": "Kopi Arabika 250g", "category": "minuman", "price": 45000, "stock": 7,
     "description": "Biji kopi arabika pilihan, disangrai medium. Cocok untuk seduh manual."},
    {"sku": "KPI-002", "name": "Kopi Robusta 500g", "category": "minuman", "price": 78000, "stock": 12,
     "description": "Robusta pekat dengan crema tebal, untuk espresso harian."},
    {"sku": "TEH-001", "name": "Teh Melati 100g", "category": "minuman", "price": 25000, "stock": 20,
     "description": "Teh hijau melati wangi, diseduh panas atau dingin."},
    {"sku": "GLA-001", "name": "Gula Aren 500g", "category": "bahan dapur", "price": 32000, "stock": 15,
     "description": "Gula aren asli, manis legit untuk kopi, teh, dan kue."},
    {"sku": "BRS-001", "name": "Beras Premium 5kg", "category": "bahan dapur", "price": 68000, "stock": 8,
     "description": "Beras pulen kualitas premium, bersih dan wangi."},
    {"sku": "MNY-001", "name": "Minyak Goreng 2L", "category": "bahan dapur", "price": 41000, "stock": 0,
     "description": "Minyak goreng jernih, tidak cepat menghitam saat dipakai menggoreng."},
    {"sku": "MDU-001", "name": "Madu Hutan 300ml", "category": "minuman", "price": 95000, "stock": 3,
     "description": "Madu hutan murni tanpa campuran, dipanen lestari."},
    {"sku": "KRP-001", "name": "Keripik Singkong 250g", "category": "camilan", "price": 18000, "stock": 25,
     "description": "Keripik singkong renyah rasa original, digoreng dengan minyak baru."},
]


def call(method, path, body=None, token=None):
    req = urllib.request.Request(BASE + path, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    data = json.dumps(body).encode() if body is not None else None
    try:
        with urllib.request.urlopen(req, data=data, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


status, login = call("POST", "/api/auth/login",
                     {"email": "admin@test.local", "password": "TestAdmin123"})
assert status == 200, login
token = login["access_token"]

for p in PRODUCTS:
    status, res = call("POST", "/api/products", p, token=token)
    print(status, p["sku"], res.get("name") or res)

status, cat = call("GET", "/api/products?per_page=50")
print("total produk:", cat.get("total"))
