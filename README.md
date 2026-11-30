# Noah

Noah adalah prototipe peta risiko genangan di sekitar Sungai Ciliwung, Jakarta Timur. Cakupan awal meliputi Kampung Melayu, Bidara Cina, Cawang, dan Cililitan.

## Menjalankan

Gunakan Node.js 20 atau lebih baru. Dari folder proyek jalankan:

```sh
npm ci
npm start
```

Buka `http://127.0.0.1:8780/`. Jalankan `npm test` untuk memeriksa aturan risiko, agregasi prakiraan, dan respons API. Saat menjalankan di platform hosting, gunakan `HOST=0.0.0.0` dan nilai `PORT` yang diberikan platform. Prakiraan, peringatan BMKG, dan peta jalan memerlukan koneksi internet.

## Deploy ke Vercel

Impor repositori dengan root directory di folder proyek. `vercel.json` memakai preset **Other**, menjalankan `npm run build` untuk menyalin aset Leaflet dari paket npm, dan menerbitkan folder `public`. Vercel Functions melayani prakiraan, peringatan cuaca, dan pencarian tempat di `/api/`.

## Mencoba demo

1. Ketik `Cawang` atau `BINUS Kemanggisan` di **Cari tempat atau kelurahan**. Pilih hasil untuk memperbesar area atau menandai tempat di peta. Untuk nama tempat lain di Jabodetabek, tekan Enter atau tombol kaca pembesar. Lokasi di luar empat kelurahan pantauan diberi status **Di luar pantauan**.
2. Pada **Simulasi hujan**, turunkan penggeser hujan hulu untuk melihat perubahan warna. Pilih kelurahan pantauan lain untuk mengatur hujan setempat secara terpisah.
3. Pada **Riwayat kejadian**, buka 12 April 2025. Cawang menampilkan genangan 10 cm di lokasi tercatat. Kelurahan tanpa catatan pada tanggal itu berwarna abu-abu.
4. Centang **Bandingkan dengan prakiraan arsip** untuk melihat tingkat risiko dari prakiraan lama di panel detail. Warna peta riwayat tetap menunjukkan kedalaman tercatat.
5. Pada **Prakiraan 24 jam**, lihat akumulasi curah hujan terbaru dari Open-Meteo dan peringatan cuaca untuk Jakarta dari umpan BMKG.

## Arsitektur

- `public/index.html`, `styles.css`, dan `app.mjs` menyusun dashboard dan menggambar poligon GeoJSON dengan Leaflet. Mode simulasi dan riwayat menggunakan data yang ikut disimpan bersama aplikasi.
- `public/location-search.mjs` mencocokkan kelurahan dan nama kampus dari daftar lokal. Pencarian yang dikirim ke `GET /api/places` menggunakan Photon dan data OpenStreetMap. Marker tempat mendapat konteks risiko kelurahan jika koordinatnya berada dalam salah satu poligon pantauan.
- `public/risk.mjs` mendefinisikan kelurahan, skenario, kategori, dan aturan risiko yang digunakan bersama oleh browser dan server.
- `server.mjs` melayani halaman dan API saat dijalankan secara lokal. Di Vercel, file dalam `api/` menggunakan logika yang sama dari `lib/weather.mjs`. Prakiraan dijumlahkan untuk 24 jam dan disimpan di memori selama 15 menit. Umpan BMKG disimpan selama lima menit.
- `public/data/areas.geojson` menyimpan batas empat kelurahan. `context.geojson` menyimpan batas wilayah sekitar. `history.json` menyimpan tiga tanggal dengan titik genangan tercatat serta jumlah hujan dari arsip prakiraan.

## Metode dan keterbatasan

Aturan awal menggunakan akumulasi hujan 24 jam di kelurahan dan Katulampa. Risiko tinggi memakai ambang 75 mm setempat, 100 mm di hulu, atau kombinasi minimal 45 mm setempat dan 65 mm di hulu. Ambang sedang memakai 35 mm setempat atau 50 mm di hulu. Kategori di bawahnya adalah rendah. Jika salah satu masukan hilang, statusnya **Data belum cukup**. Ambang ini dibuat untuk eksplorasi dan belum dikalibrasi sebagai peringatan operasional.

Prakiraan dan perbandingan historis memakai ECMWF IFS 0,25° melalui Open-Meteo. Beberapa kelurahan berbagi grid cuaca, sehingga nilainya bisa sama. Arsip memakai `precipitation_previous_day1`, yaitu prakiraan 24 jam sebelum waktu yang diprakirakan. Untuk setiap tanggal WIB, 24 nilai diakumulasi dari pukul 01.00 sampai pukul 00.00 hari berikutnya karena setiap nilai mewakili satu jam sebelumnya.

Riwayat adalah contoh pemeriksaan kasus, terdiri dari 1 Maret, 12 April, dan 15 Mei 2025. Tinggi genangan mewakili titik yang disebutkan di laporan, dengan kategori visual di bawah 50 cm, 50–99 cm, dan minimal 100 cm. Ketiadaan laporan ditampilkan sebagai **Tanpa catatan**. Pengukuran tingkat kesalahan peringatan dan pelatihan model statistik membutuhkan riwayat pemantauan yang mencakup hari dengan serta tanpa genangan.

## Sumber data

- [Open-Meteo Forecast API](https://open-meteo.com/en/docs) dan [Previous Runs API](https://open-meteo.com/en/docs/previous-runs-api).
- [Peringatan Dini Cuaca BMKG](https://data.bmkg.go.id/peringatan-dini-cuaca/).
- [Batas Administrasi Kelurahan DKI Jakarta](https://gis-dpmptsp.jakarta.go.id/arcgis/rest/services/Hosted/Batas_Administrasi_Kelurahan_DKI_Jakarta/FeatureServer/85). Geometri disederhanakan untuk tampilan web.
- [Rekap Data Kejadian Banjir Jakarta Timur 2025](https://timur.jakarta.go.id/ppid/storage/files/setko-260609-075654-x938X6Z0-REKAP_BANJIR_TAHUN_2025_compressed.pdf).
- Peta dasar © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
- [Photon](https://github.com/komoot/photon) untuk pencarian nama tempat dan koordinat kampus dari OpenStreetMap. Nama dan alamat kampus dirujuk dari [BINUS University](https://support.binus.ac.id/en/919-1911607/).
