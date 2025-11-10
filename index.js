// === Import modul bawaan & eksternal ===
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise'); // Menggunakan versi Promise
const app = express();
const port = 3000;

// === Middleware ===
app.use(express.json()); // Parsing body JSON
app.use(express.urlencoded({ extended: true })); // Parsing body URL-encoded

// === Koneksi ke MySQL dengan Pool ===
const db = mysql.createPool({
    host: 'localhost',
    user: 'root',
    // ⭐ Catatan: Pastikan port 3309 atau ganti ke 3306 jika itu default MySQL Anda
    port: 3309, 
    password: 'Ajo010505', 
    database: 'apikey',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// === Tes koneksi database & Inisialisasi Server ===
async function initializeServer() {
    try {
        await db.query('SELECT 1'); // Test koneksi
        console.log('✅ Terhubung ke MySQL');
        
        app.listen(port, () => {
            console.log(`Server berjalan di http://localhost:${port}`);
        });
    } catch (err) {
        console.error('❌ Gagal koneksi ke database:', err.message);
        console.error('   Aplikasi berhenti. Periksa kredensial, port (3309), dan status layanan MySQL.');
        process.exit(1);
    }
}

// === Rute utama (Menyajikan index.html) ===
// ⭐ Asumsi index.html ada di folder 'public'
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});


// === Rute POST: Membuat API Key Baru ===
app.post('/api/create-key', async (req, res) => {
    try {
        const keyLength = 32;
        const prefix = 'sk_'; 
        
        // Buat API key aman dengan crypto
        // Menggunakan substring yang lebih aman, diambil dari 32 byte
        const randomBytes = crypto.randomBytes(32); 
        let apiKey = prefix + randomBytes.toString('base64')
            .replace(/\+/g, '-')
            .replace(/\//g, '_')
            .substring(0, keyLength); // Memastikan panjang sesuai

        // ⭐ Perbaikan SQL: Gunakan NOW() untuk created_at
        const sql = 'INSERT INTO api_keys (api_key, status, created_at) VALUES (?, "active", NOW())';
        
        const [result] = await db.query(sql, [apiKey]);

        res.status(201).json({ // Status 201 (Created)
            status: 'success',
            apiKey: apiKey,
            // Kembalikan created_at agar frontend bisa menampilkan waktu yang akurat
            createdAt: new Date().toISOString(), 
            message: `Key berhasil dibuat. ID: ${result.insertId}`
        });
    } catch (err) {
        console.error('❌ Gagal menyimpan API key:', err.message);
        // Tangani duplikat key (jika kolom api_key UNIQUE)
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({ status: 'error', message: 'Gagal: Coba generate ulang key (Duplikasi unik).' });
        }
        return res.status(500).json({ status: 'error', message: 'Gagal menyimpan API key ke database.' });
    }
});


// === Rute GET: Menampilkan Semua API Key ===
app.get('/api/keys', async (req, res) => {
    try {
        const sql = 'SELECT id, api_key, status, created_at FROM api_keys ORDER BY id DESC';
        const [rows] = await db.query(sql);
        res.json(rows);
    } catch (err) {
        console.error('Error saat mengambil data:', err.message);
        return res.status(500).json({ status: 'error', message: 'Gagal mengambil data' });
    }
});


// === Rute POST: Validasi API Key ===
app.post('/api/validate-key', async (req, res) => {
    const { apiKey } = req.body;

    if (!apiKey) {
        return res.status(400).json({ status: 'error', message: 'API key harus dikirim dalam body request.' });
    }

    try {
        const sql = 'SELECT created_at, status FROM api_keys WHERE api_key = ? AND status = "active" LIMIT 1';
        const [rows] = await db.query(sql, [apiKey]);

        if (rows.length === 0) {
            return res.status(401).json({ status: 'invalid', message: 'API key tidak valid atau sudah dicabut.' });
        }

        res.json({
            status: 'valid',
            message: 'API key valid dan aktif.',
            createdAt: rows[0].created_at
        });
    } catch (err) {
        console.error('Error saat memeriksa API key:', err.message);
        return res.status(500).json({ status: 'error', message: 'Terjadi kesalahan server.' });
    }
});


// === Rute PUT: Revoke (Cabut) API Key ===
app.put('/api/revoke-key', async (req, res) => {
    const { apiKey } = req.body;

    if (!apiKey) {
        return res.status(400).json({ status: 'error', message: 'API key wajib dikirim.' });
    }

    try {
        const sql = 'UPDATE api_keys SET status = "revoked" WHERE api_key = ? AND status = "active"';
        const [result] = await db.query(sql, [apiKey]);

        if (result.affectedRows === 0) {
            return res.status(404).json({ status: 'error', message: 'API key tidak ditemukan atau sudah tidak aktif.' });
        }

        res.json({ status: 'success', message: 'API key berhasil dicabut.' });
    } catch (err) {
        console.error('Gagal mencabut API key:', err.message);
        return res.status(500).json({ status: 'error', message: 'Kesalahan server.' });
    }
});


// === Jalankan server ===
initializeServer();