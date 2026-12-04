# ElsGlobal × Meta Earth

Halaman web dan antarmuka aplikasi untuk menampilkan informasi produk/layanan, data harga/kurs, opsi pembayaran, serta navigasi ke halaman pendukung.

## Struktur File
- `index.html` — kerangka dan struktur utama halaman web.
- `styles.css` — pengaturan gaya visual, warna, tata letak, dan responsivitas.
- `app.js` — logika interaksi, pengaturan elemen, fitur dinamis, dan validasi transaksi.
- `icon-192.png` & `manifest.json` — ikon aplikasi dan konfigurasi PWA.
- Halaman pendukung — file tambahan (seperti menu layanan/produk atau panduan, jika digunakan di repositori).

## Aturan Integritas Transaksi (Mainnet vs. Testnet)
- **Wajib Mainnet:** Validasi pembayaran hanya boleh menerima transaksi **Mainnet** yang sah.
- **Tolak Testnet / Faucet:** *Hash* transaksi dari jaringan *Testnet*, *Faucet*, atau riwayat *hash* *Testnet* yang sudah tercatat harus ditolak dan **tidak boleh** dianggap sebagai pembayaran *Mainnet* yang valid.
- **Larangan ubah sembarangan:** Jangan mengubah atau melonggarkan logika verifikasi *hash* transaksi, blokir *Testnet*/*Faucet*, maupun aturan pengecekan pembayaran tanpa pengujian menyeluruh dan verifikasi ulang.

## Cara Mengunggah, Menjalankan & Mengembalikan Versi
1. Ekstrak file `.zip` ke folder proyek di perangkat.
2. Pastikan file dan folder yang dibutuhkan (seperti `index.html`, `styles.css`, `app.js`, serta aset/ikon) berada pada jalur (*path*) yang sesuai dengan kode HTML.
3. Jika memakai versi modular (`index.html`, `styles.css`, `app.js`), unggah ketiganya di lokasi folder yang sama agar tampilan dan skrip terhubung.
4. Unggah ke repositori GitHub (perhatikan penggunaan huruf besar/kecil pada nama file dan folder).
5. Jika menggunakan GitHub Pages, tunggu proses *deploy* selesai lalu buka halaman dan lakukan *hard refresh* (`Ctrl + Shift + R` atau `Cmd + Shift + R`) bila tampilan belum berubah.
6. **Jika hasil pembaruan tidak sesuai:** Hapus file yang bermasalah lalu kembalikan salinan `index.html` sebelumnya (atau ambil dari riwayat *commit* GitHub) ke folder yang sama.

## Catatan Keamanan Repositori
- Jangan menyimpan *API key* rahasia, *private key*, *seed phrase*, *token*, atau kredensial sensitif di dalam file publik repositori.

## Catatan Versi
- **v1.0** — Rilis awal halaman utama.
- **v1.1** — Pemisahan gaya (`styles.css`) dan skrip (`app.js`), serta penguatan penyaringan *hash* *Testnet*/*Faucet* pada verifikasi *Mainnet*.
- **v1.1-revert** — Opsi pengembalian ke `index.html` sebelumnya jika penyesuaian belum sesuai.