# Panduan Deploy & Pengujian Prototipe Riset CSS (SINTA 4)

Paket ini berisi 3 versi halaman web **Kopi Nusantara Roastery** yang 100% identik tampilan, konten, dan aset gambarnya:
- `pure-css/` — CSS murni manual (`style.css`)
- `bootstrap/` — Bootstrap 5.3.3 resmi (`bootstrap.min.css` + `custom.css`)
- `tailwind/` — Tailwind CSS v3 hasil *production build* (`output.css`, sudah di-*purge* dan di-*minify*)
- `assets/` — 1 gambar Hero + 12 gambar produk bersama (identik untuk ketiga versi)
- `hasil_uji_template.csv` — Lembar kerja siap pakai (buka di Excel / Google Sheets) untuk mencatat 5x pengujian

## 1. Cara Upload ke GitHub Pages (5 Menit, Tanpa Git CLI)
1. Buka [github.com](https://github.com) lalu klik **New Repository** (beri nama misal `riset-css-framework`, pilih **Public**).
2. Ekstrak file ZIP ini di komputer Anda.
3. Di halaman repository GitHub, klik **uploading an existing file**, lalu tarik (*drag & drop*) semua isi folder (`index.html`, `assets/`, `pure-css/`, `bootstrap/`, `tailwind/`) dan klik **Commit changes**.
4. Masuk ke menu **Settings > Pages**. Pada bagian **Branch**, pilih `main` dan `/ (root)`, lalu klik **Save**.
5. Tunggu 1 sampai 2 menit hingga muncul URL publik (misalnya `https://username.github.io/riset-css-framework/`).

URL pengujian Anda adalah:
- `https://username.github.io/riset-css-framework/pure-css/`
- `https://username.github.io/riset-css-framework/bootstrap/`
- `https://username.github.io/riset-css-framework/tailwind/`

## 2. Cara Mengambil Data Ukuran File & Unused CSS (Chrome DevTools)
1. Buka salah satu URL di jendela **Incognito** Google Chrome (`Ctrl + Shift + N`).
2. Tekan `F12` untuk membuka DevTools.
3. Buka tab **Network**, centang **Disable cache**, lalu refresh halaman (`Ctrl + R`).
   - Filter **CSS** untuk mencatat **Ukuran File CSS (KB)** (catat ukuran *Transferred* dan *Resource Size*) serta **Jumlah HTTP Request**.
   - Klik **All** untuk melihat **Total Page Size (KB)** di baris paling bawah.
4. Untuk mencatat **Unused CSS (%)**: tekan `Ctrl + Shift + P` di DevTools, ketik **Show Coverage**, tekan Enter, lalu klik tombol **Reload** (ikon panah melingkar) di panel Coverage. Catat persentase *Unused Bytes* pada file `.css`.

## 3. Cara Mengambil Data Efisiensi Rendering (Lighthouse & PageSpeed Insights)
1. Masih di jendela **Incognito**, buka tab **Lighthouse** di Chrome DevTools.
2. Pilih kategori **Performance**, lalu pilih **Mobile** (lakukan 5 kali pengujian, catat semuanya di `hasil_uji_template.csv`).
3. Ulangi hal yang sama untuk profil **Desktop** (5 kali pengujian).
4. Sebagai validasi silang untuk jurnal SINTA 4, uji ketiga URL GitHub Pages tersebut di **https://pagespeed.web.dev/** dan screenshot hasilnya sebagai bukti lampiran/gambar di Bab Hasil dan Pembahasan.

## 4. Rumus Olah Data untuk Bab Hasil dan Pembahasan
- **Rata-rata (Mean):** `=AVERAGE(nilai_uji_1:nilai_uji_5)`
- **Selisih Persentase terhadap Pure CSS:**
  `Delta (%) = ((Nilai_Framework - Nilai_PureCSS) / Nilai_PureCSS) * 100%`
