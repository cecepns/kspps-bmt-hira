const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Database connection pool
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASS || '',
  database: process.env.DB_NAME || 'bmt_hira',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  dateStrings: true,
  timezone: '+07:00'
});

// Test connection on startup and ensure tables exist
(async () => {
  try {
    const conn = await pool.getConnection();
    await conn.ping();
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`survey_pembiayaan\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`tanggal\` DATE NOT NULL,
        \`user_id\` INT NOT NULL,
        \`nama\` VARCHAR(100) NOT NULL,
        \`alamat\` TEXT NOT NULL,
        \`no_hp\` VARCHAR(25) DEFAULT NULL,
        \`titik_koordinat\` VARCHAR(255) DEFAULT NULL,
        \`jenis_layanan\` ENUM('Survey Pembiayaan', 'Penagihan Pembiayaan') NOT NULL DEFAULT 'Survey Pembiayaan',
        \`jumlah_plafond\` DECIMAL(15,2) DEFAULT 0.00,
        \`hasil_survey\` TEXT DEFAULT NULL,
        \`keterangan\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_user_id\` (\`user_id\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    try {
      await conn.query("ALTER TABLE `daftar_prospek` ADD COLUMN `titik_koordinat` VARCHAR(255) DEFAULT NULL AFTER `no_hp`");
    } catch (e) {
      // Column might already exist
    }
    try {
      await conn.query("ALTER TABLE `survey_pembiayaan` ADD COLUMN `titik_koordinat` VARCHAR(255) DEFAULT NULL AFTER `no_hp`");
    } catch (e) {
      // Column might already exist
    }
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`transaksi_collector\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`tanggal\` DATE NOT NULL,
        \`user_id\` INT NOT NULL,
        \`jumlah_transaksi\` INT NOT NULL DEFAULT 0,
        \`jumlah_nominal\` DECIMAL(15,2) NOT NULL DEFAULT 0.00,
        \`keterangan\` VARCHAR(255) DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_tanggal\` (\`tanggal\`),
        INDEX \`idx_user_id\` (\`user_id\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`target_canvasing\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`nama_marketing\` VARCHAR(100) NOT NULL,
        \`cabang\` VARCHAR(100) NOT NULL,
        \`periode_bulan\` DATE NOT NULL,
        \`target_nasabah\` INT DEFAULT 0,
        \`target_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`realisasi_nasabah\` INT DEFAULT 0,
        \`realisasi_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`keterangan\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_user_id\` (\`user_id\`),
        INDEX \`idx_periode\` (\`periode_bulan\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS \`target_canvasing\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`nama_marketing\` VARCHAR(100) NOT NULL,
        \`cabang\` VARCHAR(100) NOT NULL,
        \`periode_bulan\` DATE NOT NULL,
        \`target_nasabah\` INT DEFAULT 0,
        \`target_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`realisasi_nasabah\` INT DEFAULT 0,
        \`realisasi_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`keterangan\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_user_id\` (\`user_id\`),
        INDEX \`idx_periode\` (\`periode_bulan\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    conn.release();
    console.log('✅ Connected to MySQL Database: ' + (process.env.DB_NAME || 'bmt_hira'));
  } catch (err) {
    console.error('❌ Database Connection Error:', err.message);
  }
})();

// Auth middleware
const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ success: false, message: 'Akses ditolak. Token tidak ditemukan.' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'bmthira_secret_key_2026_super_secure');
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ success: false, message: 'Token tidak valid atau telah kedaluwarsa' });
  }
};

// Admin only middleware (Manager & Pegawai cannot edit/create/delete users)
const adminOnlyMiddleware = (req, res, next) => {
  if (req.user?.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Akses ditolak. Hanya administrator yang dapat mengelola data pegawai.' });
  }
  next();
};

// --- AUTH ENDPOINTS ---
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Username dan password wajib diisi' });
  }

  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ? AND status = "aktif"', [username]);
    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Username tidak ditemukan atau akun nonaktif' });
    }

    const user = rows[0];
    if (user.password !== password) {
      return res.status(401).json({ success: false, message: 'Password salah' });
    }

    const token = jwt.sign(
      { id: user.id, nama: user.nama, username: user.username, role: user.role, jabatan: user.jabatan },
      process.env.JWT_SECRET || 'bmthira_secret_key_2026_super_secure',
      { expiresIn: '1d' }
    );

    return res.json({
      success: true,
      message: 'Login berhasil',
      token,
      user: {
        id: user.id,
        nama: user.nama,
        username: user.username,
        role: user.role,
        jabatan: user.jabatan,
        no_hp: user.no_hp
      }
    });
  } catch (err) {
    console.error('Login Error:', err);
    return res.status(500).json({ success: false, message: 'Gagal login: ' + err.message });
  }
});

app.get('/api/auth/profile', authMiddleware, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, nama, username, role, jabatan, no_hp, status, created_at FROM users WHERE id = ?', [req.user.id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User tidak ditemukan' });
    }
    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- USERS MANAGEMENT (Admin Only) ---
app.get('/api/users', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const offset = (page - 1) * limit;

  try {
    const searchPattern = `%${search}%`;
    const [countResult] = await pool.query('SELECT COUNT(*) as total FROM users WHERE nama LIKE ? OR username LIKE ?', [searchPattern, searchPattern]);
    const total = countResult[0].total;

    const [rows] = await pool.query(
      'SELECT id, nama, username, role, jabatan, no_hp, status, created_at FROM users WHERE nama LIKE ? OR username LIKE ? ORDER BY id DESC LIMIT ? OFFSET ?',
      [searchPattern, searchPattern, limit, offset]
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    console.error('Users Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/users', authMiddleware, adminOnlyMiddleware, async (req, res) => {
  const { nama, username, password, role, jabatan, no_hp } = req.body;
  if (!nama || !username || !password) {
    return res.status(400).json({ success: false, message: 'Nama, username, dan password wajib diisi' });
  }

  const validRoles = ['admin', 'manager', 'pegawai'];
  const userRole = validRoles.includes(role) ? role : 'pegawai';

  try {
    const [result] = await pool.query(
      'INSERT INTO users (nama, username, password, role, jabatan, no_hp) VALUES (?, ?, ?, ?, ?, ?)',
      [nama, username, password, userRole, jabatan || (userRole === 'admin' ? 'Admin' : userRole === 'manager' ? 'Manager Cabang' : 'Marketing'), no_hp || '']
    );
    return res.json({ success: true, message: 'Pegawai berhasil ditambahkan', id: result.insertId });
  } catch (err) {
    console.error('Users Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/users/import-batch', authMiddleware, adminOnlyMiddleware, async (req, res) => {
  const items = Array.isArray(req.body) ? req.body : (req.body.usersList || req.body.data || []);
  if (!items || items.length === 0) {
    return res.status(400).json({ success: false, message: 'Data pegawai untuk diimport tidak boleh kosong' });
  }

  // Filter valid rows (nama & username required)
  const validItems = items.filter(item => item && item.nama && item.username);
  if (validItems.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Tidak ada data valid yang dapat diimport. Pastikan kolom Nama dan Username terisi.'
    });
  }

  try {
    const validRoles = ['admin', 'manager', 'pegawai'];
    const values = validItems.map(item => {
      const nama = String(item.nama).trim();
      const username = String(item.username).trim().toLowerCase();
      const password = item.password ? String(item.password).trim() : '123456';

      let rawRole = item.role ? String(item.role).trim().toLowerCase() : 'pegawai';
      if (rawRole.includes('admin')) rawRole = 'admin';
      else if (rawRole.includes('manag')) rawRole = 'manager';
      else rawRole = 'pegawai';
      const role = validRoles.includes(rawRole) ? rawRole : 'pegawai';

      let defaultJabatan = 'Marketing';
      if (role === 'admin') defaultJabatan = 'Admin';
      else if (role === 'manager') defaultJabatan = 'Manager Cabang';
      const jabatan = item.jabatan ? String(item.jabatan).trim() : defaultJabatan;

      const no_hp = item.no_hp ? String(item.no_hp).trim() : '';
      const rawStatus = item.status ? String(item.status).trim().toLowerCase() : 'aktif';
      const status = (rawStatus === 'nonaktif' || rawStatus === 'non aktif' || rawStatus === 'tidak aktif') ? 'nonaktif' : 'aktif';

      return [nama, username, password, role, jabatan, no_hp, status];
    });

    const sql = `
      INSERT INTO users (nama, username, password, role, jabatan, no_hp, status)
      VALUES ?
      ON DUPLICATE KEY UPDATE
        nama = VALUES(nama),
        password = VALUES(password),
        role = VALUES(role),
        jabatan = VALUES(jabatan),
        no_hp = VALUES(no_hp),
        status = VALUES(status)
    `;

    const [result] = await pool.query(sql, [values]);

    return res.json({
      success: true,
      message: `Berhasil mengimport ${validItems.length} data pegawai.`,
      summary: {
        totalReceived: items.length,
        totalImported: validItems.length,
        skipped: items.length - validItems.length,
        affectedRows: result.affectedRows
      }
    });
  } catch (err) {
    console.error('Users Batch Import Error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengimport data pegawai: ' + err.message });
  }
});

app.put('/api/users/:id', authMiddleware, adminOnlyMiddleware, async (req, res) => {
  const { id } = req.params;
  const { nama, username, password, role, jabatan, no_hp, status } = req.body;

  const validRoles = ['admin', 'manager', 'pegawai'];
  const userRole = validRoles.includes(role) ? role : 'pegawai';

  try {
    let query = 'UPDATE users SET nama = ?, username = ?, role = ?, jabatan = ?, no_hp = ?, status = ?';
    let params = [nama, username, userRole, jabatan, no_hp, status];
    if (password) {
      query += ', password = ?';
      params.push(password);
    }
    query += ' WHERE id = ?';
    params.push(id);

    await pool.query(query, params);
    return res.json({ success: true, message: 'Data pegawai diperbarui' });
  } catch (err) {
    console.error('Users Update Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/users/:id', authMiddleware, adminOnlyMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM users WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Pegawai berhasil dihapus' });
  } catch (err) {
    console.error('Users Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- NASABAH ENDPOINTS ---
app.get('/api/nasabah', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const offset = (page - 1) * limit;

  try {
    const searchPattern = `%${search}%`;
    const [countRes] = await pool.query(
      'SELECT COUNT(*) as total FROM nasabah WHERE nama LIKE ? OR no_rek LIKE ? OR alamat LIKE ?',
      [searchPattern, searchPattern, searchPattern]
    );
    const total = countRes[0].total;

    const [rows] = await pool.query(
      'SELECT * FROM nasabah WHERE nama LIKE ? OR no_rek LIKE ? OR alamat LIKE ? ORDER BY id DESC LIMIT ? OFFSET ?',
      [searchPattern, searchPattern, searchPattern, limit, offset]
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    console.error('Nasabah Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/nasabah', authMiddleware, async (req, res) => {
  const { no_rek, nama, alamat, no_hp, titik_koordinat } = req.body;
  const cleanNoRek = no_rek ? String(no_rek).trim() : '';
  const cleanNama = nama ? String(nama).trim() : '';
  const cleanAlamat = alamat ? String(alamat).trim() : '';

  if (!cleanNoRek || !cleanNama || !cleanAlamat) {
    return res.status(400).json({ success: false, message: 'No. Rekening, Nama, dan Alamat wajib diisi' });
  }

  try {
    const [existing] = await pool.query('SELECT id, nama FROM nasabah WHERE no_rek = ? LIMIT 1', [cleanNoRek]);
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: `No. Rekening "${cleanNoRek}" sudah terdaftar atas nama "${existing[0].nama}". Silakan gunakan No. Rekening lain atau edit data yang sudah ada.`
      });
    }

    const [resDb] = await pool.query(
      'INSERT INTO nasabah (no_rek, nama, alamat, no_hp, titik_koordinat) VALUES (?, ?, ?, ?, ?)',
      [cleanNoRek, cleanNama, cleanAlamat, no_hp || '', titik_koordinat || '']
    );
    return res.json({ success: true, message: 'Anggota berhasil ditambahkan', id: resDb.insertId });
  } catch (err) {
    console.error('Nasabah Create Error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: `No. Rekening "${cleanNoRek}" sudah terdaftar di sistem.`
      });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/nasabah/import-batch', authMiddleware, async (req, res) => {
  const items = Array.isArray(req.body) ? req.body : (req.body.nasabahList || req.body.data || []);
  if (!items || items.length === 0) {
    return res.status(400).json({ success: false, message: 'Data anggota untuk diimport tidak boleh kosong' });
  }

  // Filter valid rows (no_rek, nama, alamat required)
  const validItems = items.filter(item => item && item.no_rek && item.nama && item.alamat);
  if (validItems.length === 0) {
    return res.status(400).json({ 
      success: false, 
      message: 'Tidak ada data valid yang dapat diimport. Pastikan kolom No. Rekening, Nama, dan Alamat terisi.' 
    });
  }

  try {
    const values = validItems.map(item => [
      String(item.no_rek).trim(),
      String(item.nama).trim(),
      String(item.alamat).trim(),
      item.no_hp ? String(item.no_hp).trim() : '',
      item.titik_koordinat ? String(item.titik_koordinat).trim() : '',
      item.status && ['aktif', 'nonaktif'].includes(String(item.status).toLowerCase()) ? String(item.status).toLowerCase() : 'aktif'
    ]);

    const sql = `
      INSERT INTO nasabah (no_rek, nama, alamat, no_hp, titik_koordinat, status) 
      VALUES ? 
      ON DUPLICATE KEY UPDATE 
        nama = VALUES(nama), 
        alamat = VALUES(alamat), 
        no_hp = VALUES(no_hp), 
        titik_koordinat = VALUES(titik_koordinat),
        status = VALUES(status)
    `;

    const [result] = await pool.query(sql, [values]);

    return res.json({
      success: true,
      message: `Berhasil mengimport ${validItems.length} data anggota.`,
      summary: {
        totalReceived: items.length,
        totalImported: validItems.length,
        skipped: items.length - validItems.length,
        affectedRows: result.affectedRows
      }
    });
  } catch (err) {
    console.error('Nasabah Batch Import Error:', err);
    return res.status(500).json({ success: false, message: 'Gagal mengimport data: ' + err.message });
  }
});


app.put('/api/nasabah/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { no_rek, nama, alamat, no_hp, status, titik_koordinat } = req.body;
  const cleanNoRek = no_rek ? String(no_rek).trim() : '';

  if (!cleanNoRek || !nama || !alamat) {
    return res.status(400).json({ success: false, message: 'No. Rekening, Nama, dan Alamat wajib diisi' });
  }

  try {
    const [existing] = await pool.query('SELECT id, nama FROM nasabah WHERE no_rek = ? AND id != ? LIMIT 1', [cleanNoRek, id]);
    if (existing.length > 0) {
      return res.status(409).json({
        success: false,
        message: `No. Rekening "${cleanNoRek}" sudah digunakan oleh anggota "${existing[0].nama}".`
      });
    }

    await pool.query(
      'UPDATE nasabah SET no_rek = ?, nama = ?, alamat = ?, no_hp = ?, status = ?, titik_koordinat = ? WHERE id = ?',
      [cleanNoRek, String(nama).trim(), String(alamat).trim(), no_hp || '', status || 'aktif', titik_koordinat || '', id]
    );
    return res.json({ success: true, message: 'Data anggota diperbarui' });
  } catch (err) {
    console.error('Nasabah Update Error:', err);
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        message: `No. Rekening "${cleanNoRek}" sudah terdaftar di sistem.`
      });
    }
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/nasabah/delete-batch', authMiddleware, async (req, res) => {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res.status(400).json({ success: false, message: 'Pilih minimal satu anggota untuk dihapus' });
  }

  const validIds = ids.map(id => parseInt(id, 10)).filter(id => Number.isInteger(id) && id > 0);
  if (validIds.length === 0) {
    return res.status(400).json({ success: false, message: 'ID anggota tidak valid' });
  }

  try {
    const [result] = await pool.query('DELETE FROM nasabah WHERE id IN (?)', [validIds]);
    return res.json({
      success: true,
      message: `${result.affectedRows} anggota berhasil dihapus`,
      deletedCount: result.affectedRows
    });
  } catch (err) {
    console.error('Nasabah Batch Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/nasabah/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM nasabah WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Nasabah berhasil dihapus' });
  } catch (err) {
    console.error('Nasabah Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- TRANSAKSI HARIAN (SLIP SETORAN & PENARIKAN) ---
app.get('/api/transaksi', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const tanggal = req.query.tanggal || '';
  const offset = (page - 1) * limit;

  try {
    let query = `
      SELECT t.*, n.no_rek, n.nama, n.alamat, u.nama as pegawai_nama 
      FROM transaksi_harian t
      JOIN nasabah n ON t.nasabah_id = n.id
      JOIN users u ON t.user_id = u.id
      WHERE (n.nama LIKE ? OR n.no_rek LIKE ?)
    `;
    let params = [`%${search}%`, `%${search}%`];
    if (tanggal) {
      query += ' AND t.tanggal = ?';
      params.push(tanggal);
    }

    const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM (${query}) countTable`, params);
    const total = countRows[0].total;

    query += ' ORDER BY t.id DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const [rows] = await pool.query(query, params);
    return res.json({ success: true, data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    console.error('Transaksi Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/transaksi', authMiddleware, async (req, res) => {
  const { tanggal, nasabah_id, tipe, nominal, keterangan } = req.body;
  if (!nasabah_id || !tipe || !nominal) {
    return res.status(400).json({ success: false, message: 'Nasabah, Tipe Transaksi, dan Nominal wajib diisi' });
  }
  const dateStr = tanggal || new Date().toISOString().split('T')[0];

  try {
    const [resDb] = await pool.query(
      'INSERT INTO transaksi_harian (tanggal, nasabah_id, user_id, tipe, nominal, keterangan) VALUES (?, ?, ?, ?, ?, ?)',
      [dateStr, nasabah_id, req.user.id, tipe, nominal, keterangan || '']
    );
    return res.json({ success: true, message: 'Transaksi berhasil disimpan', id: resDb.insertId });
  } catch (err) {
    console.error('Transaksi Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/transaksi/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM transaksi_harian WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Transaksi berhasil dihapus' });
  } catch (err) {
    console.error('Transaksi Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- DAFTAR PROSPEK ---
app.get('/api/prospek', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const tanggal = req.query.tanggal || '';
  const offset = (page - 1) * limit;

  try {
    let query = 'SELECT p.*, u.nama as pegawai_nama FROM daftar_prospek p JOIN users u ON p.user_id = u.id WHERE (p.nama LIKE ? OR p.alamat_tempat LIKE ? OR p.no_hp LIKE ? OR p.titik_koordinat LIKE ?)';
    let params = [`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`];
    if (tanggal) {
      query += ' AND p.tanggal = ?';
      params.push(tanggal);
    }
    const [countRes] = await pool.query(`SELECT COUNT(*) as total FROM (${query}) countT`, params);
    const total = countRes[0].total;

    query += ' ORDER BY p.id DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    const [rows] = await pool.query(query, params);
    return res.json({ success: true, data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    console.error('Prospek Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/prospek', authMiddleware, async (req, res) => {
  const { tanggal, nama, alamat_tempat, no_hp, titik_koordinat, hasil, keterangan } = req.body;
  if (!nama || !alamat_tempat) {
    return res.status(400).json({ success: false, message: 'Nama & Alamat Tempat wajib diisi' });
  }
  const dateStr = tanggal || new Date().toISOString().split('T')[0];

  try {
    const [resDb] = await pool.query(
      'INSERT INTO daftar_prospek (tanggal, user_id, nama, alamat_tempat, no_hp, titik_koordinat, hasil, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [dateStr, req.user.id, nama, alamat_tempat, no_hp || '', titik_koordinat || '', hasil || '', keterangan || '']
    );
    return res.json({ success: true, message: 'Data prospek berhasil ditambahkan', id: resDb.insertId });
  } catch (err) {
    console.error('Prospek Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/prospek/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { tanggal, nama, alamat_tempat, no_hp, titik_koordinat, hasil, keterangan } = req.body;

  try {
    await pool.query(
      'UPDATE daftar_prospek SET tanggal = ?, nama = ?, alamat_tempat = ?, no_hp = ?, titik_koordinat = ?, hasil = ?, keterangan = ? WHERE id = ?',
      [tanggal, nama, alamat_tempat, no_hp || '', titik_koordinat || '', hasil || '', keterangan || '', id]
    );
    return res.json({ success: true, message: 'Data prospek berhasil diperbarui' });
  } catch (err) {
    console.error('Prospek Update Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/prospek/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM daftar_prospek WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Prospek berhasil dihapus' });
  } catch (err) {
    console.error('Prospek Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- DAFTAR ANGGOTA TIDAK TRANSAKSI & TIDAK DIKUNJUNGI ---
const createModuleEndpoints = (endpointRoute, dbTableName, itemLabel) => {
  app.get(`/api/${endpointRoute}`, authMiddleware, async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || '';
    const tanggal = req.query.tanggal || '';
    const offset = (page - 1) * limit;

    try {
      let query = `SELECT t.*, u.nama as pegawai_nama FROM \`${dbTableName}\` t JOIN users u ON t.user_id = u.id WHERE (t.nama LIKE ? OR t.no_rek LIKE ?)`;
      let params = [`%${search}%`, `%${search}%`];
      if (tanggal) {
        query += ' AND t.tanggal = ?';
        params.push(tanggal);
      }
      const [countRes] = await pool.query(`SELECT COUNT(*) as total FROM (${query}) countTbl`, params);
      const total = countRes[0].total;

      query += ' ORDER BY t.id DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);
      const [rows] = await pool.query(query, params);
      return res.json({ success: true, data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
    } catch (err) {
      console.error(`${endpointRoute} Get Error:`, err);
      return res.status(500).json({ success: false, message: err.message });
    }
  });

  app.post(`/api/${endpointRoute}`, authMiddleware, async (req, res) => {
    const { tanggal, no_rek, nama, alamat, keterangan } = req.body;
    if (!no_rek || !nama) {
      return res.status(400).json({ success: false, message: 'No Rekening & Nama wajib diisi' });
    }
    const dateStr = tanggal || new Date().toISOString().split('T')[0];

    try {
      const [resDb] = await pool.query(
        `INSERT INTO \`${dbTableName}\` (tanggal, user_id, no_rek, nama, alamat, keterangan) VALUES (?, ?, ?, ?, ?, ?)`,
        [dateStr, req.user.id, no_rek, nama, alamat || '', keterangan || '']
      );
      return res.json({ success: true, message: `Data ${itemLabel} berhasil disimpan`, id: resDb.insertId });
    } catch (err) {
      console.error(`${endpointRoute} Create Error:`, err);
      return res.status(500).json({ success: false, message: err.message });
    }
  });

  app.delete(`/api/${endpointRoute}/:id`, authMiddleware, async (req, res) => {
    const { id } = req.params;
    try {
      await pool.query(`DELETE FROM \`${dbTableName}\` WHERE id = ?`, [id]);
      return res.json({ success: true, message: `Data ${itemLabel} berhasil dihapus` });
    } catch (err) {
      console.error(`${endpointRoute} Delete Error:`, err);
      return res.status(500).json({ success: false, message: err.message });
    }
  });
};

createModuleEndpoints('tidak-transaksi', 'tidak_transaksi', 'tidak transaksi');
createModuleEndpoints('tidak-dikunjungi', 'tidak_dikunjungi', 'tidak dikunjungi');

// --- SURVEY & PENAGIHAN PEMBIAYAAN ---
app.get('/api/survey-pembiayaan', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const tanggal = req.query.tanggal || '';
  const jenis = req.query.jenis || '';
  const offset = (page - 1) * limit;

  try {
    let query = 'SELECT s.*, u.nama as pegawai_nama FROM survey_pembiayaan s JOIN users u ON s.user_id = u.id WHERE (s.nama LIKE ? OR s.alamat LIKE ? OR s.no_hp LIKE ? OR s.titik_koordinat LIKE ?)';
    let params = [`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`];
    if (tanggal) {
      query += ' AND s.tanggal = ?';
      params.push(tanggal);
    }
    if (jenis) {
      query += ' AND s.jenis_layanan = ?';
      params.push(jenis);
    }
    const [countRes] = await pool.query(`SELECT COUNT(*) as total FROM (${query}) countTable`, params);
    const total = countRes[0].total;

    query += ' ORDER BY s.id DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);
    const [rows] = await pool.query(query, params);
    return res.json({ success: true, data: rows, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) {
    console.error('Survey Pembiayaan Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/survey-pembiayaan', authMiddleware, async (req, res) => {
  const { tanggal, nama, alamat, no_hp, titik_koordinat, jenis_layanan, jumlah_plafond, hasil_survey, keterangan } = req.body;
  if (!nama || !alamat) {
    return res.status(400).json({ success: false, message: 'Nama dan Alamat wajib diisi' });
  }
  const dateStr = tanggal || new Date().toISOString().split('T')[0];

  try {
    const [resDb] = await pool.query(
      'INSERT INTO survey_pembiayaan (tanggal, user_id, nama, alamat, no_hp, titik_koordinat, jenis_layanan, jumlah_plafond, hasil_survey, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [dateStr, req.user.id, nama, alamat, no_hp || '', titik_koordinat || '', jenis_layanan || 'Survey Pembiayaan', parseFloat(jumlah_plafond) || 0, hasil_survey || '', keterangan || '']
    );
    return res.json({ success: true, message: 'Data survey/penagihan pembiayaan berhasil disimpan', id: resDb.insertId });
  } catch (err) {
    console.error('Survey Pembiayaan Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/survey-pembiayaan/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { tanggal, nama, alamat, no_hp, titik_koordinat, jenis_layanan, jumlah_plafond, hasil_survey, keterangan } = req.body;

  try {
    await pool.query(
      'UPDATE survey_pembiayaan SET tanggal = ?, nama = ?, alamat = ?, no_hp = ?, titik_koordinat = ?, jenis_layanan = ?, jumlah_plafond = ?, hasil_survey = ?, keterangan = ? WHERE id = ?',
      [tanggal, nama, alamat, no_hp || '', titik_koordinat || '', jenis_layanan || 'Survey Pembiayaan', parseFloat(jumlah_plafond) || 0, hasil_survey || '', keterangan || '', id]
    );
    return res.json({ success: true, message: 'Data survey/penagihan pembiayaan berhasil diperbarui' });
  } catch (err) {
    console.error('Survey Pembiayaan Update Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/survey-pembiayaan/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM survey_pembiayaan WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Data survey/penagihan pembiayaan berhasil dihapus' });
  } catch (err) {
    console.error('Survey Pembiayaan Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- TRANSAKSI COLLECTOR (INPUT COLLECTOR) ---
app.get('/api/collector', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const tanggal = req.query.tanggal || '';
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;
  const offset = (page - 1) * limit;

  try {
    let query = `
      SELECT tc.*, u.nama as pegawai_nama, u.jabatan as pegawai_jabatan
      FROM transaksi_collector tc
      JOIN users u ON tc.user_id = u.id
      WHERE 1=1
    `;
    let params = [];
    if (search) {
      query += ' AND (u.nama LIKE ? OR tc.keterangan LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }
    if (tanggal) {
      query += ' AND tc.tanggal = ?';
      params.push(tanggal);
    }
    if (userId) {
      query += ' AND tc.user_id = ?';
      params.push(userId);
    }

    const [countRows] = await pool.query(`SELECT COUNT(*) as total FROM (${query}) countTable`, params);
    const total = countRows[0].total;

    query += ' ORDER BY tc.tanggal DESC, tc.id DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const [rows] = await pool.query(query, params);
    return res.json({
      success: true,
      data: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1
      }
    });
  } catch (err) {
    console.error('Collector Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/collector/summary-today', authMiddleware, async (req, res) => {
  const tanggal = req.query.tanggal || new Date().toISOString().split('T')[0];
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;

  try {
    let sumQ = 'SELECT COALESCE(SUM(jumlah_transaksi), 0) as total_transaksi, COALESCE(SUM(jumlah_nominal), 0) as total_nominal, COUNT(*) as count FROM transaksi_collector WHERE tanggal = ?';
    let sumP = [tanggal];
    if (userId) {
      sumQ += ' AND user_id = ?';
      sumP.push(userId);
    }
    const [sumRows] = await pool.query(sumQ, sumP);

    let listQ = `
      SELECT tc.*, u.nama as pegawai_nama, u.jabatan as pegawai_jabatan
      FROM transaksi_collector tc
      JOIN users u ON tc.user_id = u.id
      WHERE tc.tanggal = ?
    `;
    let listP = [tanggal];
    if (userId) {
      listQ += ' AND tc.user_id = ?';
      listP.push(userId);
    }
    listQ += ' ORDER BY tc.id DESC LIMIT 20';
    const [listRows] = await pool.query(listQ, listP);

    return res.json({
      success: true,
      data: {
        tanggal,
        total_transaksi: Number(sumRows[0]?.total_transaksi || 0),
        total_nominal: Number(sumRows[0]?.total_nominal || 0),
        count: Number(sumRows[0]?.count || 0),
        list: listRows
      }
    });
  } catch (err) {
    console.error('Collector Summary Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/collector/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    const [rows] = await pool.query(
      `SELECT tc.*, u.nama as pegawai_nama FROM transaksi_collector tc JOIN users u ON tc.user_id = u.id WHERE tc.id = ?`,
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Data collector tidak ditemukan' });
    }
    return res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('Collector Get Detail Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/collector', authMiddleware, async (req, res) => {
  const { tanggal, user_id, jumlah_transaksi, jumlah_nominal, keterangan } = req.body;
  if (jumlah_transaksi === undefined || jumlah_nominal === undefined) {
    return res.status(400).json({ success: false, message: 'Jumlah transaksi dan Jumlah nominal wajib diisi' });
  }
  const dateStr = tanggal || new Date().toISOString().split('T')[0];
  const assignedUserId = user_id || req.user.id;

  try {
    const [resDb] = await pool.query(
      'INSERT INTO transaksi_collector (tanggal, user_id, jumlah_transaksi, jumlah_nominal, keterangan) VALUES (?, ?, ?, ?, ?)',
      [dateStr, assignedUserId, parseInt(jumlah_transaksi) || 0, parseFloat(jumlah_nominal) || 0, keterangan || '']
    );
    return res.json({ success: true, message: 'Input collector berhasil disimpan', id: resDb.insertId });
  } catch (err) {
    console.error('Collector Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/collector/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { tanggal, user_id, jumlah_transaksi, jumlah_nominal, keterangan } = req.body;
  if (jumlah_transaksi === undefined || jumlah_nominal === undefined) {
    return res.status(400).json({ success: false, message: 'Jumlah transaksi dan Jumlah nominal wajib diisi' });
  }
  const dateStr = tanggal || new Date().toISOString().split('T')[0];
  const assignedUserId = user_id || req.user.id;

  try {
    await pool.query(
      'UPDATE transaksi_collector SET tanggal = ?, user_id = ?, jumlah_transaksi = ?, jumlah_nominal = ?, keterangan = ? WHERE id = ?',
      [dateStr, assignedUserId, parseInt(jumlah_transaksi) || 0, parseFloat(jumlah_nominal) || 0, keterangan || '', id]
    );
    return res.json({ success: true, message: 'Data collector berhasil diperbarui' });
  } catch (err) {
    console.error('Collector Update Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/collector/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM transaksi_collector WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Data collector berhasil dihapus' });
  } catch (err) {
    console.error('Collector Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- LAPORAN HARIAN KAS & PECAHAN UANG TUNAI ---
app.get('/api/laporan-kas', authMiddleware, async (req, res) => {
  const tanggal = req.query.tanggal || new Date().toISOString().split('T')[0];
  const isStaff = req.user?.role === 'pegawai';
  const userId = isStaff
    ? req.user.id
    : (req.query.user_id ? parseInt(req.query.user_id) : req.user.id);

  try {
    const [rows] = await pool.query(
      'SELECT * FROM laporan_harian_kas WHERE tanggal = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
      [tanggal, userId]
    );
    return res.json({ success: true, data: rows[0] || null });
  } catch (err) {
    console.error('Laporan Kas Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/laporan-kas', authMiddleware, async (req, res) => {
  const { tanggal, user_id, kas_kantor, kolektor, penerimaan_sibela, penerimaan_lain, pengeluaran_sibela, pengeluaran_pinjaman, pengeluaran_operasional, pengeluaran_lain } = req.body;
  const dateStr = tanggal || new Date().toISOString().split('T')[0];
  const isStaff = req.user?.role === 'pegawai';
  const targetUserId = (!isStaff && user_id) ? parseInt(user_id) : req.user.id;

  const kasKantor = parseFloat(kas_kantor) || 0;
  const valKolektor = parseFloat(kolektor) || 0;
  const valPenerimaanSibela = parseFloat(penerimaan_sibela) || 0;
  const valPenerimaanLain = parseFloat(penerimaan_lain) || 0;
  const valPengeluaranSibela = parseFloat(pengeluaran_sibela) || 0;
  const valPengeluaranPinjaman = parseFloat(pengeluaran_pinjaman) || 0;
  const valPengeluaranOperasional = parseFloat(pengeluaran_operasional) || 0;
  const valPengeluaranLain = parseFloat(pengeluaran_lain) || 0;

  const total_kas_masuk = kasKantor + valKolektor + valPenerimaanSibela + valPenerimaanLain;
  const total_kas_keluar = valPengeluaranSibela + valPengeluaranPinjaman + valPengeluaranOperasional + valPengeluaranLain;

  try {
    const [existing] = await pool.query(
      'SELECT id FROM laporan_harian_kas WHERE tanggal = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
      [dateStr, targetUserId]
    );

    if (existing.length > 0) {
      await pool.query(
        `UPDATE laporan_harian_kas
         SET kas_kantor=?, kolektor=?, penerimaan_sibela=?, penerimaan_lain=?, pengeluaran_sibela=?, pengeluaran_pinjaman=?, pengeluaran_operasional=?, pengeluaran_lain=?, total_kas_masuk=?, total_kas_keluar=?
         WHERE id = ?`,
        [
          kasKantor, valKolektor, valPenerimaanSibela, valPenerimaanLain,
          valPengeluaranSibela, valPengeluaranPinjaman, valPengeluaranOperasional, valPengeluaranLain,
          total_kas_masuk, total_kas_keluar, existing[0].id
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO laporan_harian_kas (tanggal, user_id, kas_kantor, kolektor, penerimaan_sibela, penerimaan_lain, pengeluaran_sibela, pengeluaran_pinjaman, pengeluaran_operasional, pengeluaran_lain, total_kas_masuk, total_kas_keluar)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dateStr, targetUserId, kasKantor, valKolektor, valPenerimaanSibela, valPenerimaanLain,
          valPengeluaranSibela, valPengeluaranPinjaman, valPengeluaranOperasional, valPengeluaranLain,
          total_kas_masuk, total_kas_keluar
        ]
      );
    }
    return res.json({ success: true, message: 'Laporan Harian Kas berhasil diperbarui' });
  } catch (err) {
    console.error('Laporan Kas Save Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- RINCIAN PECAHAN UANG KAS DISETOR ---
app.get('/api/pecahan', authMiddleware, async (req, res) => {
  const tanggal = req.query.tanggal || new Date().toISOString().split('T')[0];
  const isStaff = req.user?.role === 'pegawai';
  const userId = isStaff
    ? req.user.id
    : (req.query.user_id ? parseInt(req.query.user_id) : null);

  try {
    let q = 'SELECT * FROM rincian_pecahan WHERE tanggal = ?';
    let p = [tanggal];
    if (userId) { q += ' AND user_id = ?'; p.push(userId); }
    q += ' ORDER BY id DESC LIMIT 1';
    const [rows] = await pool.query(q, p);
    return res.json({ success: true, data: rows[0] || null });
  } catch (err) {
    console.error('Pecahan Get Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/pecahan', authMiddleware, async (req, res) => {
  const { tanggal, user_id, p100k, p50k, p20k, p10k, p5k, p2k, p1k, p500, p200, p100, teller_name, mengetahui_name, manager_name } = req.body;
  const dateStr = tanggal || new Date().toISOString().split('T')[0];
  const isStaff = req.user?.role === 'pegawai';
  const targetUserId = (!isStaff && user_id) ? parseInt(user_id) : req.user.id;

  const total =
    (parseInt(p100k) || 0) * 100000 +
    (parseInt(p50k) || 0) * 50000 +
    (parseInt(p20k) || 0) * 20000 +
    (parseInt(p10k) || 0) * 10000 +
    (parseInt(p5k) || 0) * 5000 +
    (parseInt(p2k) || 0) * 2000 +
    (parseInt(p1k) || 0) * 1000 +
    (parseInt(p500) || 0) * 500 +
    (parseInt(p200) || 0) * 200 +
    (parseInt(p100) || 0) * 100;

  try {
    const [existing] = await pool.query(
      'SELECT id FROM rincian_pecahan WHERE tanggal = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
      [dateStr, targetUserId]
    );

    if (existing.length > 0) {
      await pool.query(
        `UPDATE rincian_pecahan
         SET p100k=?, p50k=?, p20k=?, p10k=?, p5k=?, p2k=?, p1k=?, p500=?, p200=?, p100=?, jumlah_total=?, teller_name=?, mengetahui_name=?, manager_name=?
         WHERE id = ?`,
        [
          p100k || 0, p50k || 0, p20k || 0, p10k || 0, p5k || 0, p2k || 0, p1k || 0, p500 || 0, p200 || 0, p100 || 0,
          total, teller_name || req.user.nama, mengetahui_name || 'Koordinator Kolektor', manager_name || 'Administrator BMT',
          existing[0].id
        ]
      );
    } else {
      await pool.query(
        `INSERT INTO rincian_pecahan (tanggal, user_id, p100k, p50k, p20k, p10k, p5k, p2k, p1k, p500, p200, p100, jumlah_total, teller_name, mengetahui_name, manager_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          dateStr, targetUserId, p100k || 0, p50k || 0, p20k || 0, p10k || 0, p5k || 0, p2k || 0, p1k || 0, p500 || 0, p200 || 0, p100 || 0,
          total, teller_name || req.user.nama, mengetahui_name || 'Koordinator Kolektor', manager_name || 'Administrator BMT'
        ]
      );
    }
    return res.json({ success: true, message: 'Rincian Pecahan Uang Kas berhasil disimpan', total });
  } catch (err) {
    console.error('Pecahan Save Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- TARGET CANVASING ---
app.get('/api/target-canvasing', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const bulan = req.query.bulan ? parseInt(req.query.bulan) : null;
  const tahun = req.query.tahun ? parseInt(req.query.tahun) : null;
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;
  const offset = (page - 1) * limit;

  try {
    let where = '1=1';
    let params = [];

    if (search) {
      where += ' AND (tc.nama_marketing LIKE ? OR tc.cabang LIKE ? OR tc.keterangan LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s);
    }
    if (bulan) { where += ' AND MONTH(tc.periode_bulan) = ?'; params.push(bulan); }
    if (tahun) { where += ' AND YEAR(tc.periode_bulan) = ?'; params.push(tahun); }
    if (userId) { where += ' AND tc.user_id = ?'; params.push(userId); }

    const [countRes] = await pool.query(`SELECT COUNT(*) as total FROM target_canvasing tc WHERE ${where}`, params);
    const total = countRes[0].total;

    const [rows] = await pool.query(
      `SELECT tc.*, u.nama as nama_user FROM target_canvasing tc LEFT JOIN users u ON tc.user_id = u.id WHERE ${where} ORDER BY tc.periode_bulan DESC, tc.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    console.error('Target Canvasing List Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/target-canvasing', authMiddleware, async (req, res) => {
  const { nama_marketing, cabang, periode_bulan, target_nasabah, target_nominal, realisasi_nasabah, realisasi_nominal, keterangan } = req.body;
  if (!nama_marketing || !cabang || !periode_bulan) {
    return res.status(400).json({ success: false, message: 'nama_marketing, cabang, periode_bulan wajib diisi' });
  }
  try {
    // ensure table exists
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`target_canvasing\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`nama_marketing\` VARCHAR(100) NOT NULL,
        \`cabang\` VARCHAR(100) NOT NULL,
        \`periode_bulan\` DATE NOT NULL,
        \`target_nasabah\` INT DEFAULT 0,
        \`target_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`realisasi_nasabah\` INT DEFAULT 0,
        \`realisasi_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`keterangan\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_user_id\` (\`user_id\`),
        INDEX \`idx_periode\` (\`periode_bulan\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    const result = await pool.query(
      'INSERT INTO target_canvasing (user_id, nama_marketing, cabang, periode_bulan, target_nasabah, target_nominal, realisasi_nasabah, realisasi_nominal, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, nama_marketing, cabang, periode_bulan, target_nasabah || 0, target_nominal || 0, realisasi_nasabah || 0, realisasi_nominal || 0, keterangan || null]
    );
    return res.json({ success: true, message: 'Target canvasing berhasil disimpan', id: result[0].insertId });
  } catch (err) {
    console.error('Target Canvasing Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/target-canvasing/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { nama_marketing, cabang, periode_bulan, target_nasabah, target_nominal, realisasi_nasabah, realisasi_nominal, keterangan } = req.body;
  try {
    await pool.query(
      'UPDATE target_canvasing SET nama_marketing=?, cabang=?, periode_bulan=?, target_nasabah=?, target_nominal=?, realisasi_nasabah=?, realisasi_nominal=?, keterangan=? WHERE id=?',
      [nama_marketing, cabang, periode_bulan, target_nasabah || 0, target_nominal || 0, realisasi_nasabah || 0, realisasi_nominal || 0, keterangan || null, id]
    );
    return res.json({ success: true, message: 'Target canvasing berhasil diperbarui' });
  } catch (err) {
    console.error('Target Canvasing Update Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/target-canvasing/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM target_canvasing WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Target canvasing berhasil dihapus' });
  } catch (err) {
    console.error('Target Canvasing Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- TARGET CANVASING ---
app.get('/api/target-canvasing', authMiddleware, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const search = req.query.search || '';
  const bulan = req.query.bulan ? parseInt(req.query.bulan) : null;
  const tahun = req.query.tahun ? parseInt(req.query.tahun) : null;
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;
  const offset = (page - 1) * limit;

  try {
    let where = '1=1';
    let params = [];

    if (search) {
      where += ' AND (tc.nama_marketing LIKE ? OR tc.cabang LIKE ? OR tc.keterangan LIKE ?)';
      const s = `%${search}%`;
      params.push(s, s, s);
    }
    if (bulan) { where += ' AND MONTH(tc.periode_bulan) = ?'; params.push(bulan); }
    if (tahun) { where += ' AND YEAR(tc.periode_bulan) = ?'; params.push(tahun); }
    if (userId) { where += ' AND tc.user_id = ?'; params.push(userId); }

    const [countRes] = await pool.query(`SELECT COUNT(*) as total FROM target_canvasing tc WHERE ${where}`, params);
    const total = countRes[0].total;

    const [rows] = await pool.query(
      `SELECT tc.*, u.nama as nama_user FROM target_canvasing tc LEFT JOIN users u ON tc.user_id = u.id WHERE ${where} ORDER BY tc.periode_bulan DESC, tc.id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return res.json({
      success: true,
      data: rows,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }
    });
  } catch (err) {
    console.error('Target Canvasing List Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/target-canvasing', authMiddleware, async (req, res) => {
  const { nama_marketing, cabang, periode_bulan, target_nasabah, target_nominal, realisasi_nasabah, realisasi_nominal, keterangan } = req.body;
  if (!nama_marketing || !cabang || !periode_bulan) {
    return res.status(400).json({ success: false, message: 'nama_marketing, cabang, periode_bulan wajib diisi' });
  }
  try {
    // ensure table exists
    await pool.query(`
      CREATE TABLE IF NOT EXISTS \`target_canvasing\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`nama_marketing\` VARCHAR(100) NOT NULL,
        \`cabang\` VARCHAR(100) NOT NULL,
        \`periode_bulan\` DATE NOT NULL,
        \`target_nasabah\` INT DEFAULT 0,
        \`target_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`realisasi_nasabah\` INT DEFAULT 0,
        \`realisasi_nominal\` DECIMAL(15,2) DEFAULT 0.00,
        \`keterangan\` TEXT DEFAULT NULL,
        \`created_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_user_id\` (\`user_id\`),
        INDEX \`idx_periode\` (\`periode_bulan\`),
        FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    const result = await pool.query(
      'INSERT INTO target_canvasing (user_id, nama_marketing, cabang, periode_bulan, target_nasabah, target_nominal, realisasi_nasabah, realisasi_nominal, keterangan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [req.user.id, nama_marketing, cabang, periode_bulan, target_nasabah || 0, target_nominal || 0, realisasi_nasabah || 0, realisasi_nominal || 0, keterangan || null]
    );
    return res.json({ success: true, message: 'Target canvasing berhasil disimpan', id: result[0].insertId });
  } catch (err) {
    console.error('Target Canvasing Create Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/target-canvasing/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  const { nama_marketing, cabang, periode_bulan, target_nasabah, target_nominal, realisasi_nasabah, realisasi_nominal, keterangan } = req.body;
  try {
    await pool.query(
      'UPDATE target_canvasing SET nama_marketing=?, cabang=?, periode_bulan=?, target_nasabah=?, target_nominal=?, realisasi_nasabah=?, realisasi_nominal=?, keterangan=? WHERE id=?',
      [nama_marketing, cabang, periode_bulan, target_nasabah || 0, target_nominal || 0, realisasi_nasabah || 0, realisasi_nominal || 0, keterangan || null, id]
    );
    return res.json({ success: true, message: 'Target canvasing berhasil diperbarui' });
  } catch (err) {
    console.error('Target Canvasing Update Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/target-canvasing/:id', authMiddleware, async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query('DELETE FROM target_canvasing WHERE id = ?', [id]);
    return res.json({ success: true, message: 'Target canvasing berhasil dihapus' });
  } catch (err) {
    console.error('Target Canvasing Delete Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- REKAPITULASI HARIAN & BULANAN LENGKAP ---
app.get('/api/rekap/harian', authMiddleware, async (req, res) => {
  const tanggal = req.query.tanggal || new Date().toISOString().split('T')[0];
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;

  try {
    let slipQ = 'SELECT t.*, n.no_rek, n.nama, n.alamat, u.nama as pegawai_nama FROM transaksi_harian t JOIN nasabah n ON t.nasabah_id = n.id JOIN users u ON t.user_id = u.id WHERE t.tanggal = ?';
    let slipP = [tanggal];
    if (userId) { slipQ += ' AND t.user_id = ?'; slipP.push(userId); }
    const [slip] = await pool.query(slipQ, slipP);

    let prospekQ = 'SELECT p.*, u.nama as pegawai_nama FROM daftar_prospek p JOIN users u ON p.user_id = u.id WHERE p.tanggal = ?';
    let prospekP = [tanggal];
    if (userId) { prospekQ += ' AND p.user_id = ?'; prospekP.push(userId); }
    const [prospek] = await pool.query(prospekQ, prospekP);

    let tdkTxQ = 'SELECT t.*, u.nama as pegawai_nama FROM tidak_transaksi t JOIN users u ON t.user_id = u.id WHERE t.tanggal = ?';
    let tdkTxP = [tanggal];
    if (userId) { tdkTxQ += ' AND t.user_id = ?'; tdkTxP.push(userId); }
    const [tidak_transaksi] = await pool.query(tdkTxQ, tdkTxP);

    let tdkKunjungQ = 'SELECT t.*, u.nama as pegawai_nama FROM tidak_dikunjungi t JOIN users u ON t.user_id = u.id WHERE t.tanggal = ?';
    let tdkKunjungP = [tanggal];
    if (userId) { tdkKunjungQ += ' AND t.user_id = ?'; tdkKunjungP.push(userId); }
    const [tidak_dikunjungi] = await pool.query(tdkKunjungQ, tdkKunjungP);

    let surveyQ = 'SELECT s.*, u.nama as pegawai_nama FROM survey_pembiayaan s JOIN users u ON s.user_id = u.id WHERE s.tanggal = ?';
    let surveyP = [tanggal];
    if (userId) { surveyQ += ' AND s.user_id = ?'; surveyP.push(userId); }
    const [survey_pembiayaan] = await pool.query(surveyQ, surveyP);

    let collectorQ = 'SELECT tc.*, u.nama as pegawai_nama FROM transaksi_collector tc JOIN users u ON tc.user_id = u.id WHERE tc.tanggal = ?';
    let collectorP = [tanggal];
    if (userId) { collectorQ += ' AND tc.user_id = ?'; collectorP.push(userId); }
    const [collector] = await pool.query(collectorQ, collectorP);

    const collectorTotalTransaksi = collector.reduce((sum, item) => sum + Number(item.jumlah_transaksi || 0), 0);
    const collectorTotalNominal = collector.reduce((sum, item) => sum + Number(item.jumlah_nominal || 0), 0);

    let laporanKasData = null;
    if (userId) {
      const [kasRows] = await pool.query(
        'SELECT * FROM laporan_harian_kas WHERE tanggal = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
        [tanggal, userId]
      );
      laporanKasData = kasRows[0] || null;
    } else {
      const [kasRows] = await pool.query(
        `SELECT * FROM laporan_harian_kas
         WHERE id IN (SELECT MAX(id) FROM laporan_harian_kas WHERE tanggal = ? GROUP BY user_id)`,
        [tanggal]
      );
      if (kasRows.length > 0) {
        laporanKasData = kasRows.reduce((acc, row) => ({
          kas_kantor: acc.kas_kantor + Number(row.kas_kantor || 0),
          kolektor: acc.kolektor + Number(row.kolektor || 0),
          penerimaan_sibela: acc.penerimaan_sibela + Number(row.penerimaan_sibela || 0),
          penerimaan_lain: acc.penerimaan_lain + Number(row.penerimaan_lain || 0),
          pengeluaran_sibela: acc.pengeluaran_sibela + Number(row.pengeluaran_sibela || 0),
          pengeluaran_pinjaman: acc.pengeluaran_pinjaman + Number(row.pengeluaran_pinjaman || 0),
          pengeluaran_operasional: acc.pengeluaran_operasional + Number(row.pengeluaran_operasional || 0),
          pengeluaran_lain: acc.pengeluaran_lain + Number(row.pengeluaran_lain || 0),
          total_kas_masuk: acc.total_kas_masuk + Number(row.total_kas_masuk || 0),
          total_kas_keluar: acc.total_kas_keluar + Number(row.total_kas_keluar || 0),
        }), {
          kas_kantor: 0, kolektor: 0, penerimaan_sibela: 0, penerimaan_lain: 0,
          pengeluaran_sibela: 0, pengeluaran_pinjaman: 0, pengeluaran_operasional: 0, pengeluaran_lain: 0,
          total_kas_masuk: 0, total_kas_keluar: 0
        });
      }
    }

    let rincianPecahanData = null;
    if (userId) {
      const [pecahanRows] = await pool.query(
        'SELECT * FROM rincian_pecahan WHERE tanggal = ? AND user_id = ? ORDER BY id DESC LIMIT 1',
        [tanggal, userId]
      );
      rincianPecahanData = pecahanRows[0] || null;
    } else {
      const [pecahanRows] = await pool.query(
        `SELECT * FROM rincian_pecahan
         WHERE id IN (SELECT MAX(id) FROM rincian_pecahan WHERE tanggal = ? GROUP BY user_id)
         ORDER BY id DESC`,
        [tanggal]
      );
      if (pecahanRows.length > 0) {
        rincianPecahanData = pecahanRows.reduce((acc, row) => ({
          ...acc,
          p100k: acc.p100k + Number(row.p100k || 0),
          p50k: acc.p50k + Number(row.p50k || 0),
          p20k: acc.p20k + Number(row.p20k || 0),
          p10k: acc.p10k + Number(row.p10k || 0),
          p5k: acc.p5k + Number(row.p5k || 0),
          p2k: acc.p2k + Number(row.p2k || 0),
          p1k: acc.p1k + Number(row.p1k || 0),
          p500: acc.p500 + Number(row.p500 || 0),
          p200: acc.p200 + Number(row.p200 || 0),
          p100: acc.p100 + Number(row.p100 || 0),
          jumlah_total: acc.jumlah_total + Number(row.jumlah_total || 0),
        }), {
          p100k: 0, p50k: 0, p20k: 0, p10k: 0, p5k: 0, p2k: 0, p1k: 0, p500: 0, p200: 0, p100: 0,
          jumlah_total: 0,
          teller_name: pecahanRows.length > 1 ? 'Semua Marketing' : (pecahanRows[0].teller_name || 'Semua Marketing'),
          mengetahui_name: pecahanRows[0].mengetahui_name || 'Koordinator',
          manager_name: pecahanRows[0].manager_name || 'Manager'
        });
      }
    }

    return res.json({
      success: true,
      data: {
        tanggal,
        slip,
        collector,
        collector_summary: {
          total_transaksi: collectorTotalTransaksi,
          total_nominal: collectorTotalNominal
        },
        prospek,
        tidak_transaksi,
        tidak_dikunjungi,
        survey_pembiayaan,
        laporan_kas: laporanKasData,
        rincian_pecahan: rincianPecahanData
      }
    });
  } catch (err) {
    console.error('Rekap Harian Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/rekap/bulanan', authMiddleware, async (req, res) => {
  const bulan = parseInt(req.query.bulan) || (new Date().getMonth() + 1);
  const tahun = parseInt(req.query.tahun) || new Date().getFullYear();
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;

  try {
    let slipWhere = 'MONTH(tanggal) = ? AND YEAR(tanggal) = ?';
    let params = [bulan, tahun];
    if (userId) { slipWhere += ' AND user_id = ?'; params.push(userId); }

    const [slipRows] = await pool.query(`SELECT tipe, nominal FROM transaksi_harian WHERE ${slipWhere}`, params);
    const totalSetoran = slipRows.filter(t => t.tipe === 'setoran').reduce((acc, curr) => acc + Number(curr.nominal), 0);
    const totalPenarikan = slipRows.filter(t => t.tipe === 'penarikan').reduce((acc, curr) => acc + Number(curr.nominal), 0);
    const totalTxCount = slipRows.length;

    let cParams = [bulan, tahun];
    let cWhere = 'MONTH(tanggal) = ? AND YEAR(tanggal) = ?';
    if (userId) { cWhere += ' AND user_id = ?'; cParams.push(userId); }
    const [collectorMonthRows] = await pool.query(
      `SELECT COALESCE(SUM(jumlah_transaksi), 0) as total_transaksi, COALESCE(SUM(jumlah_nominal), 0) as total_nominal, COUNT(*) as count_entries FROM transaksi_collector WHERE ${cWhere}`,
      cParams
    );

    const collectorTotalNominal = Number(collectorMonthRows[0]?.total_nominal || 0);
    const collectorTotalTransaksi = Number(collectorMonthRows[0]?.total_transaksi || 0);

    let pParams = [bulan, tahun];
    let pWhere = 'MONTH(tanggal) = ? AND YEAR(tanggal) = ?';
    if (userId) { pWhere += ' AND user_id = ?'; pParams.push(userId); }
    const [prospekRows] = await pool.query(`SELECT COUNT(*) as cnt FROM daftar_prospek WHERE ${pWhere}`, pParams);

    let ttParams = [bulan, tahun];
    let ttWhere = 'MONTH(tanggal) = ? AND YEAR(tanggal) = ?';
    if (userId) { ttWhere += ' AND user_id = ?'; ttParams.push(userId); }
    const [ttRows] = await pool.query(`SELECT COUNT(*) as cnt FROM tidak_transaksi WHERE ${ttWhere}`, ttParams);

    let tkParams = [bulan, tahun];
    let tkWhere = 'MONTH(tanggal) = ? AND YEAR(tanggal) = ?';
    if (userId) { tkWhere += ' AND user_id = ?'; tkParams.push(userId); }
    const [tkRows] = await pool.query(`SELECT COUNT(*) as cnt FROM tidak_dikunjungi WHERE ${tkWhere}`, tkParams);

    let sParams = [bulan, tahun];
    let sWhere = 'MONTH(tanggal) = ? AND YEAR(tanggal) = ?';
    if (userId) { sWhere += ' AND user_id = ?'; sParams.push(userId); }
    const [surveyRows] = await pool.query(`SELECT COUNT(*) as cnt FROM survey_pembiayaan WHERE ${sWhere}`, sParams);

    const [nasabahRows] = await pool.query('SELECT COUNT(*) as cnt FROM nasabah');

    const prospekCount = prospekRows[0]?.cnt || 0;
    const ttCount = ttRows[0]?.cnt || 0;
    const tkCount = tkRows[0]?.cnt || 0;
    const surveyCount = surveyRows[0]?.cnt || 0;
    const totalKunjungan = totalTxCount + prospekCount + ttCount + tkCount + surveyCount;

    return res.json({
      success: true,
      data: {
        bulan,
        tahun,
        total_setoran: totalSetoran,
        total_penarikan: totalPenarikan,
        total_transaksi_count: totalTxCount,
        collector_total_nominal: collectorTotalNominal,
        collector_total_transaksi: collectorTotalTransaksi,
        total_kunjungan_count: totalKunjungan,
        total_prospek_count: prospekCount,
        total_survey_count: surveyCount,
        total_anggota_count: nasabahRows[0]?.cnt || 0
      }
    });
  } catch (err) {
    console.error('Rekap Bulanan Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- REKAP MINGGUAN ---
app.get('/api/rekap/mingguan', authMiddleware, async (req, res) => {
  // tanggal_dari & tanggal_sampai wajib dikirim
  const tanggalDari = req.query.tanggal_dari;
  const tanggalSampai = req.query.tanggal_sampai;
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;

  if (!tanggalDari || !tanggalSampai) {
    return res.status(400).json({ success: false, message: 'tanggal_dari dan tanggal_sampai wajib diisi' });
  }

  try {
    let slipWhere = 'tanggal BETWEEN ? AND ?';
    let slipParams = [tanggalDari, tanggalSampai];
    if (userId) { slipWhere += ' AND user_id = ?'; slipParams.push(userId); }

    const [slipRows] = await pool.query(`SELECT tipe, nominal FROM transaksi_harian WHERE ${slipWhere}`, slipParams);
    const totalSetoran = slipRows.filter(t => t.tipe === 'setoran').reduce((acc, curr) => acc + Number(curr.nominal), 0);
    const totalPenarikan = slipRows.filter(t => t.tipe === 'penarikan').reduce((acc, curr) => acc + Number(curr.nominal), 0);
    const totalTxCount = slipRows.length;

    let cParams = [tanggalDari, tanggalSampai];
    let cWhere = 'tanggal BETWEEN ? AND ?';
    if (userId) { cWhere += ' AND user_id = ?'; cParams.push(userId); }
    const [collectorRows] = await pool.query(
      `SELECT COALESCE(SUM(jumlah_transaksi),0) as total_transaksi, COALESCE(SUM(jumlah_nominal),0) as total_nominal FROM transaksi_collector WHERE ${cWhere}`,
      cParams
    );
    const collectorTotalNominal = Number(collectorRows[0]?.total_nominal || 0);
    const collectorTotalTransaksi = Number(collectorRows[0]?.total_transaksi || 0);
    // Pengendapan = collector - sirela penarikan
    const pengendapan = collectorTotalNominal > 0 ? (collectorTotalNominal - totalPenarikan) : 0;

    let pParams = [tanggalDari, tanggalSampai];
    let pWhere = 'tanggal BETWEEN ? AND ?';
    if (userId) { pWhere += ' AND user_id = ?'; pParams.push(userId); }
    const [prospekRows] = await pool.query(`SELECT COUNT(*) as cnt FROM daftar_prospek WHERE ${pWhere}`, pParams);

    const [ttRows] = await pool.query(`SELECT COUNT(*) as cnt FROM tidak_transaksi WHERE tanggal BETWEEN ? AND ?${userId ? ' AND user_id = ?' : ''}`, userId ? [tanggalDari, tanggalSampai, userId] : [tanggalDari, tanggalSampai]);
    const [tkRows] = await pool.query(`SELECT COUNT(*) as cnt FROM tidak_dikunjungi WHERE tanggal BETWEEN ? AND ?${userId ? ' AND user_id = ?' : ''}`, userId ? [tanggalDari, tanggalSampai, userId] : [tanggalDari, tanggalSampai]);
    const [surveyRows] = await pool.query(`SELECT COUNT(*) as cnt FROM survey_pembiayaan WHERE tanggal BETWEEN ? AND ?${userId ? ' AND user_id = ?' : ''}`, userId ? [tanggalDari, tanggalSampai, userId] : [tanggalDari, tanggalSampai]);

    const prospekCount = prospekRows[0]?.cnt || 0;
    const ttCount = ttRows[0]?.cnt || 0;
    const tkCount = tkRows[0]?.cnt || 0;
    const surveyCount = surveyRows[0]?.cnt || 0;
    const totalKunjungan = totalTxCount + prospekCount + ttCount + tkCount + surveyCount;

    return res.json({
      success: true,
      data: {
        tanggal_dari: tanggalDari,
        tanggal_sampai: tanggalSampai,
        total_setoran: totalSetoran,
        total_penarikan: totalPenarikan,
        total_transaksi_count: totalTxCount,
        collector_total_nominal: collectorTotalNominal,
        collector_total_transaksi: collectorTotalTransaksi,
        pengendapan: pengendapan,
        total_kunjungan_count: totalKunjungan,
        total_prospek_count: prospekCount,
        total_survey_count: surveyCount
      }
    });
  } catch (err) {
    console.error('Rekap Mingguan Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- SUMMARY SLIP PENARIKAN (untuk auto-fill LaporanKas pengeluaran sirela) ---
app.get('/api/transaksi/summary-penarikan', authMiddleware, async (req, res) => {
  const tanggal = req.query.tanggal || new Date().toISOString().split('T')[0];
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;
  try {
    let where = 'tanggal = ? AND tipe = ?';
    let params = [tanggal, 'penarikan'];
    if (userId) { where += ' AND user_id = ?'; params.push(userId); }
    const [rows] = await pool.query(`SELECT COALESCE(SUM(nominal),0) as total_nominal, COUNT(*) as count FROM transaksi_harian WHERE ${where}`, params);
    return res.json({
      success: true,
      data: {
        total_nominal: Number(rows[0]?.total_nominal || 0),
        count: Number(rows[0]?.count || 0)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- REKAP MINGGUAN ---
app.get('/api/rekap/mingguan', authMiddleware, async (req, res) => {
  // tanggal_dari & tanggal_sampai wajib dikirim
  const tanggalDari = req.query.tanggal_dari;
  const tanggalSampai = req.query.tanggal_sampai;
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;

  if (!tanggalDari || !tanggalSampai) {
    return res.status(400).json({ success: false, message: 'tanggal_dari dan tanggal_sampai wajib diisi' });
  }

  try {
    let slipWhere = 'tanggal BETWEEN ? AND ?';
    let slipParams = [tanggalDari, tanggalSampai];
    if (userId) { slipWhere += ' AND user_id = ?'; slipParams.push(userId); }

    const [slipRows] = await pool.query(`SELECT tipe, nominal FROM transaksi_harian WHERE ${slipWhere}`, slipParams);
    const totalSetoran = slipRows.filter(t => t.tipe === 'setoran').reduce((acc, curr) => acc + Number(curr.nominal), 0);
    const totalPenarikan = slipRows.filter(t => t.tipe === 'penarikan').reduce((acc, curr) => acc + Number(curr.nominal), 0);
    const totalTxCount = slipRows.length;

    let cParams = [tanggalDari, tanggalSampai];
    let cWhere = 'tanggal BETWEEN ? AND ?';
    if (userId) { cWhere += ' AND user_id = ?'; cParams.push(userId); }
    const [collectorRows] = await pool.query(
      `SELECT COALESCE(SUM(jumlah_transaksi),0) as total_transaksi, COALESCE(SUM(jumlah_nominal),0) as total_nominal FROM transaksi_collector WHERE ${cWhere}`,
      cParams
    );
    const collectorTotalNominal = Number(collectorRows[0]?.total_nominal || 0);
    const collectorTotalTransaksi = Number(collectorRows[0]?.total_transaksi || 0);
    // Pengendapan = collector - sirela penarikan
    const pengendapan = collectorTotalNominal > 0 ? (collectorTotalNominal - totalPenarikan) : 0;

    let pParams = [tanggalDari, tanggalSampai];
    let pWhere = 'tanggal BETWEEN ? AND ?';
    if (userId) { pWhere += ' AND user_id = ?'; pParams.push(userId); }
    const [prospekRows] = await pool.query(`SELECT COUNT(*) as cnt FROM daftar_prospek WHERE ${pWhere}`, pParams);

    const [ttRows] = await pool.query(`SELECT COUNT(*) as cnt FROM tidak_transaksi WHERE tanggal BETWEEN ? AND ?${userId ? ' AND user_id = ?' : ''}`, userId ? [tanggalDari, tanggalSampai, userId] : [tanggalDari, tanggalSampai]);
    const [tkRows] = await pool.query(`SELECT COUNT(*) as cnt FROM tidak_dikunjungi WHERE tanggal BETWEEN ? AND ?${userId ? ' AND user_id = ?' : ''}`, userId ? [tanggalDari, tanggalSampai, userId] : [tanggalDari, tanggalSampai]);
    const [surveyRows] = await pool.query(`SELECT COUNT(*) as cnt FROM survey_pembiayaan WHERE tanggal BETWEEN ? AND ?${userId ? ' AND user_id = ?' : ''}`, userId ? [tanggalDari, tanggalSampai, userId] : [tanggalDari, tanggalSampai]);

    const prospekCount = prospekRows[0]?.cnt || 0;
    const ttCount = ttRows[0]?.cnt || 0;
    const tkCount = tkRows[0]?.cnt || 0;
    const surveyCount = surveyRows[0]?.cnt || 0;
    const totalKunjungan = totalTxCount + prospekCount + ttCount + tkCount + surveyCount;

    return res.json({
      success: true,
      data: {
        tanggal_dari: tanggalDari,
        tanggal_sampai: tanggalSampai,
        total_setoran: totalSetoran,
        total_penarikan: totalPenarikan,
        total_transaksi_count: totalTxCount,
        collector_total_nominal: collectorTotalNominal,
        collector_total_transaksi: collectorTotalTransaksi,
        pengendapan: pengendapan,
        total_kunjungan_count: totalKunjungan,
        total_prospek_count: prospekCount,
        total_survey_count: surveyCount
      }
    });
  } catch (err) {
    console.error('Rekap Mingguan Error:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
});

// --- SUMMARY SLIP PENARIKAN (untuk auto-fill LaporanKas pengeluaran sirela) ---
app.get('/api/transaksi/summary-penarikan', authMiddleware, async (req, res) => {
  const tanggal = req.query.tanggal || new Date().toISOString().split('T')[0];
  const userId = req.query.user_id ? parseInt(req.query.user_id) : null;
  try {
    let where = 'tanggal = ? AND tipe = ?';
    let params = [tanggal, 'penarikan'];
    if (userId) { where += ' AND user_id = ?'; params.push(userId); }
    const [rows] = await pool.query(`SELECT COALESCE(SUM(nominal),0) as total_nominal, COUNT(*) as count FROM transaksi_harian WHERE ${where}`, params);
    return res.json({
      success: true,
      data: {
        total_nominal: Number(rows[0]?.total_nominal || 0),
        count: Number(rows[0]?.count || 0)
      }
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server KSPPS BMT Hira Running on port ${PORT}`);
});
