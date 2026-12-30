# Client Proofing — Galeri Seleksi Foto

Web app statis berbasis HTML, CSS, dan JavaScript murni untuk menyeleksi ratusan foto lokal dengan cepat, mengunduh foto pilihan dalam bentuk `.zip`, atau mengunggahnya langsung ke Google Drive pribadi masing-masing menggunakan OAuth 2.0 & Google Drive API (100% Client-Side).

## Fitur

- **Seleksi Foto Lokal Cepat & Ringan:**
  - Mendukung pemilihan banyak foto sekaligus (`multiple accept="image/*"`). Browser hanya membaca salinan sementara menggunakan `URL.createObjectURL(file)` tanpa mengubah atau menghapus foto asli di perangkat.
  - Dilengkapi **Pagination** (24 foto per halaman) dan `loading="lazy"` agar tetap ringan saat memuat ratusan foto.
  - Tab filter **Semua**, **Dipilih**, dan **Belum**.
- **Lightbox / Preview Besar:**
  - Tampilan preview foto ukuran penuh dengan tombol **Pilih / Batal Pilih** serta navigasi panah Kiri/Kanan.
  - Mendukung pintasan keyboard: `←`, `→`, `Space` (pilih/batal), dan `Esc` (tutup).
- **Ekspor & Aksi Cepat (dengan Cooldown 3 Detik):**
  - **Salin Nama:** menyalin daftar nama file terpilih ke clipboard untuk dibagikan lewat WhatsApp.
  - **Download ZIP:** mengemas foto terpilih menjadi file `.zip` langsung di browser menggunakan **JSZip**.
  - **Reset Aman (Hold 300ms):** memunculkan modal konfirmasi dengan 2 pilihan (**Reset Semua Pilihan** dan **Reset Semua Foto**) yang harus ditekan dan ditahan selama 300ms.
- **Upload Langsung ke Google Drive Pribadi:**
  - Validasi **Nama Folder Drive** (wajib diisi) serta pengecekan otomatis untuk mencegah pembuatan folder dengan nama ganda di Google Drive.
  - Modal peringatan sisa penyimpanan **minimal 2 GB** sebelum login Google.
  - **Kartu Progres Nyata:** menggunakan `XMLHttpRequest` (`xhr.upload.onprogress`) untuk menampilkan progres upload per file, ukuran MB terkirim, tombol **Batalkan**, dan **Lanjutkan Upload**.
  - **Antisipasi Token Kedaluwarsa:** mendukung *silent refresh* dan penanganan error `401 Unauthorized` tanpa mengulang upload foto yang sudah berstatus `uploaded = true`.
  - Modal **Upload Selesai** beserta link langsung menuju folder Google Drive hasil seleksi.
- **Modal Panduan, Toast & Back to Top:**
  - Buku panduan penggunaan, notifikasi toast di pojok layar, dan tombol kembali ke atas halaman.
- **Responsif (Dark Mode):** tema *Midnight Navy & Teal* yang nyaman di desktop maupun HP.

## Struktur File

```text
seleksi-foto/
├── index.html   # Struktur halaman, header 3 bagian, panel kontrol, kartu progres, galeri, modal & footer
├── style.css    # Styling tema Midnight Navy & Teal, layout responsif mobile, modal, hold-button, dan toast
├── script.js    # Manajemen ObjectURL, pagination, lightbox, JSZip, OAuth 2.0 (GIS), dan upload Google Drive API
├── .gitignore   # Mengabaikan file internal seperti SKILL.md dan plaintext.md
└── README.md    # Dokumentasi proyek
```

## Cara Pakai

1. Buka aplikasi melalui [https://adjiatmajaya.github.io/seleksi-foto/](https://adjiatmajaya.github.io/seleksi-foto/) (atau jalankan secara lokal lewat Live Server di port `5500`).
2. Klik **Pilih Foto dari Galeri / Folder** untuk memuat foto lokal Anda.
3. Klik foto untuk memilih, atau klik ikon zoom untuk membuka **Preview Besar**.
4. Isi **Nama Folder Drive** sesuai keinginan.
5. Pilih aksi yang diinginkan: **Salin Nama**, **Download ZIP**, atau **Simpan ke Google Drive Saya** (login dengan akun Google Anda dan izinkan akses folder baru).
6. Klik tombol **Panduan** di kanan atas kapan saja untuk melihat ringkasan cara penggunaan.

## Teknologi

- **HTML5, CSS3, dan Vanilla JavaScript** (tanpa framework)
- **Font & Ikon CDN:** Google Fonts (`Plus Jakarta Sans` & `IBM Plex Mono`) dan Lucide Icons
- **JSZip CDN:** pembuatan arsip `.zip` di sisi klien
- **Google Identity Services (GIS) & Google Drive API v3:** autentikasi OAuth 2.0 dan unggah file langsung dari browser
- **Web API:** `URL.createObjectURL`, `XMLHttpRequest`, dan Clipboard API (`navigator.clipboard.writeText`)

## Catatan Keamanan & Privasi

- Aplikasi berjalan 100% di sisi klien (*Client-Side*) tanpa server backend.
- Menggunakan *scope* terbatas `https://www.googleapis.com/auth/drive.file`, sehingga aplikasi hanya dapat membuat folder baru dan mengunggah file baru tanpa bisa melihat, mengubah, atau menghapus file lain di Google Drive pengguna.
- Tidak ada **Client Secret** yang disimpan di kode frontend.

## Kredit

Dibuat oleh **Muhamad Adji Atmajaya** — © 2026 Muhamad Adji Atmajaya | Graphic Design & Tech Enthusiast