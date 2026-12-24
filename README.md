# ElsGlobal × Meta Earth

Halaman web dan antarmuka aplikasi untuk menampilkan informasi produk dan layanan, data harga atau kurs, opsi pembayaran, serta navigasi ke halaman pendukung.

## Struktur File
- `index.html` — halaman utama proyek.
- `styles.css` — pengaturan gaya visual, warna, tata letak, dan responsivitas.
- `shared-app-runtime.js` — logika interaksi, pengaturan elemen, fitur dinamis, dan validasi transaksi.
- `icon-192.png`, `icon-512.png`, `manifest.json`, `splash-welcome.png` — aset ikon, layar pembuka, dan konfigurasi PWA.
- `qr-merchant.png` — gambar kode QR pembayaran/merchant.
- `dompet-digital.html`, `paket-data.html`, `panduan-mec.html`, `pulsa.html`, `token-listrik.html` — halaman fitur dan panduan pendukung.
- `CNAME` — pengaturan domain kustom untuk GitHub Pages.

## Aturan Integritas Transaksi (Mainnet vs. Testnet)
- **Wajib Mainnet:** Verifikasi pembayaran hanya boleh menerima transaksi pada jaringan **Mainnet** yang sah.
- **Tolak Testnet / Faucet:** *Hash* transaksi dari *Testnet*, *Faucet*, atau riwayat *hash* *Testnet* yang sudah tercatat tidak boleh dianggap sebagai pembayaran *Mainnet* yang valid.
- **Larangan ubah sembarangan:** Jangan mengubah atau melonggarkan logika validasi *hash* transaksi, blokir *Testnet*/*Faucet*, maupun aturan pengecekan pembayaran tanpa pengujian menyeluruh dan verifikasi ulang.

## Cara Mengunggah, Menjalankan & Mengembalikan Versi
1. Pastikan file dan folder yang dibutuhkan berada pada jalur (*path*) yang sesuai dengan kode HTML.
2. Jika memakai versi modular (`index.html`, `styles.css`, `shared-app-runtime.js`), unggah ketiganya di folder yang sama agar tampilan dan skrip terhubung.
3. Unggah file ke repositori GitHub dengan nama file dan folder yang tepat (perhatikan huruf besar/kecil).
4. Jika menggunakan GitHub Pages, tunggu proses *deploy* selesai lalu buka halaman dan lakukan *hard refresh* (`Ctrl + Shift + R` atau `Cmd + Shift + R`) bila tampilan belum berubah.
5. **Jika hasil pembaruan tidak sesuai:** Hapus file yang bermasalah lalu kembalikan salinan `index.html` sebelumnya (atau ambil dari riwayat *commit* GitHub) ke folder yang sama.

## Catatan Keamanan Repositori
- Jangan menyimpan *API key* rahasia, *private key*, *seed phrase*, *token*, atau kredensial sensitif di dalam file publik repositori.

## Catatan Versi
- **v1.0** — Rilis awal halaman utama dan halaman fitur pendukung.
- **v1.1** — Pemisahan gaya (`styles.css`) dan skrip (`shared-app-runtime.js`), serta penguatan penyaringan *hash* *Testnet*/*Faucet* pada verifikasi *Mainnet*.
- **v1.1-revert** — Opsi pengembalian ke `index.html` sebelumnya jika penyesuaian belum sesuai.
