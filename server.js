const express = require('express');
const crypto = require('crypto');
const path = require('path');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_USER = process.env.ADMIN_USERNAME || 'binlightad';
const ADMIN_INIT_PASS = process.env.ADMIN_INITIAL_PASSWORD || '19012013';

app.use(express.json({ limit: '500kb' }));

// Bảo mật header cơ bản
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Khởi tạo SQLite database (lưu persistent trên đĩa)
const db = new Database(path.join(__dirname, 'binzone.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'USER',
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    must_change_password INTEGER NOT NULL DEFAULT 0,
    bp_balance INTEGER NOT NULL DEFAULT 0 CHECK (bp_balance >= 0),
    total_earned INTEGER NOT NULL DEFAULT 0,
    xp INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    last_checkin_date TEXT,
    referral_code TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    reward_bp INTEGER NOT NULL,
    reward_xp INTEGER NOT NULL DEFAULT 25,
    verification_type TEXT NOT NULL DEFAULT 'AUTO',
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS task_claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    task_id INTEGER NOT NULL,
    claim_key TEXT NOT NULL,
    proof TEXT,
    status TEXT NOT NULL DEFAULT 'COMPLETED',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, task_id, claim_key),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    denomination TEXT NOT NULL,
    cost_bp INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 20,
    note TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    user_id INTEGER NOT NULL,
    reward_id INTEGER NOT NULL,
    points_spent INTEGER NOT NULL,
    delivery_info TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY(reward_id) REFERENCES rewards(id)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

function calcLevel(xp) {
  const level = Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1);
  const currentFloor = Math.pow(level - 1, 2) * 50;
  const nextFloor = Math.pow(level, 2) * 50;
  let rankTitle = 'Beginner';
  if (level >= 30) rankTitle = 'BINZONE Elite';
  else if (level >= 20) rankTitle = 'Legend';
  else if (level >= 15) rankTitle = 'Master';
  else if (level >= 10) rankTitle = 'Expert';
  else if (level >= 5) rankTitle = 'Challenger';
  else if (level >= 2) rankTitle = 'Explorer';
  return { level, rankTitle, xp, currentFloor, nextFloor };
}

// Khởi tạo tài khoản ADMIN bắt buộc từ server (băm mật khẩu & ép đổi mật khẩu lần đầu)
function ensureAdminAccount() {
  const hash = bcrypt.hashSync(ADMIN_INIT_PASS, 10);
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(ADMIN_USER);
  if (!existing) {
    db.prepare(`
      INSERT INTO users (username, email, password_hash, role, must_change_password, referral_code)
      VALUES (?, ?, ?, 'ADMIN', 1, ?)
    `).run(ADMIN_USER, 'admin@binzone.local', hash, 'BZADMIN01');
  }
}

// Seed dữ liệu mẫu ban đầu nếu bảng rỗng
function seedInitialData() {
  const taskCount = db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c;
  if (taskCount === 0) {
    const insertTask = db.prepare(`
      INSERT INTO tasks (title, description, category, reward_bp, reward_xp, verification_type)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    [
      ['[DEMO] Điểm danh nhiệm vụ ngày', 'Xác nhận hoạt động trong ngày để nhận ngay BIN Points.', 'DAILY', 60, 25, 'AUTO'],
      ['[DEMO] Khám phá cửa hàng phần thưởng', 'Kiểm tra danh sách Robux, Tiền mặt và Quân Huy.', 'DAILY', 50, 20, 'AUTO'],
      ['[DEMO] Tham gia cộng đồng BINZONE', 'Nhập tên tài khoản mạng xã hội/Discord để xác minh.', 'SOCIAL', 150, 50, 'PROOF'],
      ['[DEMO] Hoàn thành trận đấu thử thách', 'Chơi game đối tác và gửi ID/ảnh xác nhận kết quả.', 'GAMING', 250, 80, 'PROOF'],
      ['[DEMO] Sự kiện đặc biệt BINZONE 2.0', 'Nhận thưởng sự kiện ra mắt giới hạn thời gian.', 'SPECIAL', 300, 100, 'AUTO']
    ].forEach((t) => insertTask.run(...t));
  }

  const rewardCount = db.prepare('SELECT COUNT(*) AS c FROM rewards').get().c;
  if (rewardCount === 0) {
    const insertReward = db.prepare(`
      INSERT INTO rewards (title, category, denomination, cost_bp, stock, note)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    [
      ['[DEMO] 50 Robux', 'ROBUX', '50 Robux', 700, 30, 'Tùy tình trạng kho & xác minh tài khoản Roblox.'],
      ['[DEMO] 100 Robux', 'ROBUX', '100 Robux', 1350, 20, 'Tùy tình trạng kho & xác minh tài khoản Roblox.'],
      ['[DEMO] 400 Robux', 'ROBUX', '400 Robux', 5200, 10, 'Tùy tình trạng kho & xác minh tài khoản Roblox.'],
      ['[DEMO] Tiền mặt 50.000 VNĐ / $2 USD', 'MONEY', '50,000 VND / $2', 2000, 50, 'Tỷ giá tham khảo 1,000 BP = 25,000 VND ($1).'],
      ['[DEMO] Tiền mặt 200.000 VNĐ / $8 USD', 'MONEY', '200,000 VND / $8', 7800, 15, 'Admin duyệt chi trả theo quy định.'],
      ['[DEMO] 20 Quân Huy', 'QUAN_HUY', '20 Quân Huy', 450, 40, 'Cần nhập chính xác ID/OpenID Garena.'],
      ['[DEMO] 100 Quân Huy', 'QUAN_HUY', '100 Quân Huy', 2100, 20, 'Cần nhập chính xác ID/OpenID Garena.'],
      ['[DEMO] Huy hiệu VIP BINZONE', 'EXCLUSIVE', 'VIP 30 Ngày', 1000, 999, 'Đặc quyền hiển thị VIP trên hồ sơ.']
    ].forEach((r) => insertReward.run(...r));
  }

  const demoUser = db.prepare('SELECT id FROM users WHERE username = ?').get('CyberHunter_Demo');
  if (!demoUser) {
    const passHash = bcrypt.hashSync('DemoUser#2026', 10);
    db.prepare(`
      INSERT INTO users (username, email, password_hash, role, bp_balance, total_earned, xp, streak, referral_code)
      VALUES ('CyberHunter_Demo', 'demo@binzone.local', ?, 'USER', 2450, 3200, 950, 5, 'BZDEMO88')
    `).run(passHash);
  }
}

ensureAdminAccount();
seedInitialData();

// Ký & xác thực token phiên đăng nhập
function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 86400000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }
  const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!data.exp || data.exp < Date.now()) return null;
  return data;
}

function authRequired(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const decoded = verifyToken(token);
  if (!decoded) return res.status(401).json({ error: 'Vui lòng đăng nhập.' });

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(decoded.uid);
  if (!user) return res.status(401).json({ error: 'Tài khoản không tồn tại.' });
  if (user.status !== 'ACTIVE') return res.status(403).json({ error: 'Tài khoản đang bị tạm khóa.' });

  req.user = user;
  next();
}

function adminRequired(req, res, next) {
  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Chỉ Quản trị viên mới có quyền truy cập.' });
  }
  if (req.user.must_change_password) {
    return res.status(428).json({ error: 'Bạn phải đổi mật khẩu quản trị viên lần đầu trước khi thao tác.' });
  }
  next();
}

function creditUserTx(userId, bp, xp, type, description) {
  const runTx = db.transaction(() => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const nextBp = Math.max(0, u.bp_balance + bp);
    const nextEarned = bp > 0 ? u.total_earned + bp : u.total_earned;
    const nextXp = Math.max(0, u.xp + xp);
    db.prepare(`
      UPDATE users SET bp_balance = ?, total_earned = ?, xp = ? WHERE id = ?
    `).run(nextBp, nextEarned, nextXp, userId);

    db.prepare(`
      INSERT INTO transactions (user_id, type, amount, balance_after, description)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, type, bp, nextBp, description);

    return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  });
  return runTx();
}

function publicUser(u) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    role: u.role,
    status: u.status,
    mustChangePassword: Boolean(u.must_change_password),
    bpBalance: u.bp_balance,
    totalEarned: u.total_earned,
    streak: u.streak,
    lastCheckinDate: u.last_checkin_date,
    referralCode: u.referral_code,
    levelInfo: calcLevel(u.xp)
  };
}

// --- AUTH ROUTES ---
app.post('/api/auth/register', (req, res) => {
  const { username, email, password, confirmPassword, referralCode } = req.body || {};
  if (!username || !/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: 'Username 3-20 ký tự (chữ, số, gạch dưới).' });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Email không hợp lệ.' });
  }
  if (!password || password.length < 8 || password !== confirmPassword) {
    return res.status(400).json({ error: 'Mật khẩu tối thiểu 8 ký tự và xác nhận phải khớp.' });
  }

  const dup = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(username, email);
  if (dup) return res.status(409).json({ error: 'Username hoặc Email đã tồn tại.' });

  const hash = bcrypt.hashSync(password, 10);
  const myRefCode = 'BZ' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const referrer = referralCode ? db.prepare('SELECT id FROM users WHERE referral_code = ?').get(String(referralCode).toUpperCase()) : null;

  const info = db.prepare(`
    INSERT INTO users (username, email, password_hash, role, referral_code)
    VALUES (?, ?, ?, 'USER', ?)
  `).run(username, email.toLowerCase(), hash, myRefCode);

  if (referrer) {
    creditUserTx(referrer.id, 150, 40, 'REFERRAL', `Thưởng giới thiệu bạn mới: ${username}`);
    creditUserTx(info.lastInsertRowid, 100, 30, 'REFERRAL', 'Thưởng đăng ký qua mã giới thiệu');
  }

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  const token = signToken({ uid: created.id, role: created.role });
  res.status(201).json({ token, user: publicUser(created) });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Nhập tài khoản và mật khẩu.' });

  const user = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(identifier, identifier);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Thông tin đăng nhập không chính xác.' });
  }
  if (user.status !== 'ACTIVE') {
    return res.status(403).json({ error: 'Tài khoản đã bị khóa.' });
  }

  const token = signToken({ uid: user.id, role: user.role });
  res.json({ token, user: publicUser(user) });
});

app.post('/api/auth/change-password', authRequired, (req, res) => {
  const { currentPassword, newPassword, confirmNewPassword } = req.body || {};
  if (!bcrypt.compareSync(currentPassword || '', req.user.password_hash)) {
    return res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
  }
  if (!newPassword || newPassword.length < 8 || newPassword !== confirmNewPassword) {
    return res.status(400).json({ error: 'Mật khẩu mới tối thiểu 8 ký tự và phải khớp.' });
  }

  const nextHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(nextHash, req.user.id);
  if (req.user.role === 'ADMIN') {
    db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
      req.user.id,
      'ADMIN_PASSWORD_CHANGED',
      'Đổi mật khẩu quản trị viên thành công'
    );
  }
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ message: 'Đã cập nhật mật khẩu.', user: publicUser(updated) });
});

app.get('/api/me', authRequired, (req, res) => {
  const txList = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 25').all(req.user.id);
  const redemptions = db.prepare(`
    SELECT r.*, rw.title AS reward_title
    FROM redemptions r JOIN rewards rw ON r.reward_id = rw.id
    WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 20
  `).all(req.user.id);
  res.json({ user: publicUser(req.user), transactions: txList, redemptions });
});

// --- TASKS & DAILY CHECKIN ---
app.get('/api/tasks', authRequired, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const tasks = db.prepare('SELECT * FROM tasks WHERE is_active = 1').all();
  const claims = db.prepare('SELECT task_id, claim_key, status FROM task_claims WHERE user_id = ?').all(req.user.id);

  const mapped = tasks.map((t) => {
    const key = t.category === 'DAILY' ? today : 'ONCE';
    const claim = claims.find((c) => c.task_id === t.id && c.claim_key === key);
    return { ...t, userStatus: claim ? claim.status : 'AVAILABLE' };
  });
  res.json({ tasks: mapped });
});

app.post('/api/tasks/:id/claim', authRequired, (req, res) => {
  const taskId = Number(req.params.id);
  const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND is_active = 1').get(taskId);
  if (!task) return res.status(404).json({ error: 'Không tìm thấy nhiệm vụ.' });

  const today = new Date().toISOString().slice(0, 10);
  const claimKey = task.category === 'DAILY' ? today : 'ONCE';
  const proof = req.body?.proof ? String(req.body.proof).slice(0, 300) : '';

  const dup = db.prepare('SELECT id FROM task_claims WHERE user_id = ? AND task_id = ? AND claim_key = ?').get(req.user.id, taskId, claimKey);
  if (dup) return res.status(409).json({ error: 'Bạn đã nhận hoặc gửi nhiệm vụ này rồi.' });

  if (task.verification_type === 'PROOF' && !proof.trim()) {
    return res.status(400).json({ error: 'Nhiệm vụ này cần nhập bằng chứng/ID xác minh.' });
  }

  if (task.verification_type === 'AUTO') {
    db.prepare(`
      INSERT INTO task_claims (user_id, task_id, claim_key, proof, status)
      VALUES (?, ?, ?, 'AUTO_VERIFIED', 'COMPLETED')
    `).run(req.user.id, taskId, claimKey);
    const updatedUser = creditUserTx(req.user.id, task.reward_bp, task.reward_xp, 'TASK', `Hoàn thành: ${task.title}`);
    return res.json({ status: 'COMPLETED', message: `Nhận +${task.reward_bp} BP!`, user: publicUser(updatedUser) });
  }

  db.prepare(`
    INSERT INTO task_claims (user_id, task_id, claim_key, proof, status)
    VALUES (?, ?, ?, ?, 'PENDING')
  `).run(req.user.id, taskId, claimKey, proof);
  res.status(202).json({ status: 'PENDING', message: 'Đã gửi bằng chứng, chờ Admin duyệt.' });
});

app.post('/api/checkin', authRequired, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (req.user.last_checkin_date === today) {
    return res.status(409).json({ error: 'Hôm nay bạn đã điểm danh rồi.' });
  }

  const schedule = [50, 75, 100, 125, 175, 250, 500];
  const nextStreak = req.user.last_checkin_date === yesterday ? req.user.streak + 1 : 1;
  const dayIdx = (nextStreak - 1) % 7;
  const rewardBp = schedule[dayIdx];

  db.prepare('UPDATE users SET streak = ?, last_checkin_date = ? WHERE id = ?').run(nextStreak, today, req.user.id);
  const updatedUser = creditUserTx(req.user.id, rewardBp, 30, 'CHECKIN', `Điểm danh ngày ${dayIdx + 1} (Chuỗi ${nextStreak} ngày)`);
  res.json({ message: `Điểm danh thành công! +${rewardBp} BP`, user: publicUser(updatedUser) });
});

// --- REWARDS & REDEMPTION ---
app.get('/api/rewards', authRequired, (req, res) => {
  const rewards = db.prepare('SELECT * FROM rewards WHERE is_active = 1 ORDER BY cost_bp ASC').all();
  res.json({ rewards });
});

app.post('/api/redemptions', authRequired, (req, res) => {
  const rewardId = Number(req.body?.rewardId);
  const deliveryInfo = String(req.body?.deliveryInfo || '').trim().slice(0, 200);
  if (!deliveryInfo) return res.status(400).json({ error: 'Vui lòng nhập thông tin nhận thưởng (ID/Tài khoản).' });

  try {
    const result = db.transaction(() => {
      const reward = db.prepare('SELECT * FROM rewards WHERE id = ? AND is_active = 1').get(rewardId);
      if (!reward) throw new Error('Phần thưởng không tồn tại.');
      if (reward.stock <= 0) throw new Error('Phần thưởng đã hết hàng.');

      const debit = db.prepare(`
        UPDATE users SET bp_balance = bp_balance - ? WHERE id = ? AND bp_balance >= ?
      `).run(reward.cost_bp, req.user.id, reward.cost_bp);
      if (debit.changes === 0) throw new Error('Không đủ BIN Points.');

      db.prepare('UPDATE rewards SET stock = stock - 1 WHERE id = ? AND stock > 0').run(reward.id);
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const code = 'BZ-' + crypto.randomBytes(3).toString('hex').toUpperCase();

      db.prepare(`
        INSERT INTO redemptions (code, user_id, reward_id, points_spent, delivery_info, status)
        VALUES (?, ?, ?, ?, ?, 'PENDING')
      `).run(code, req.user.id, reward.id, reward.cost_bp, deliveryInfo);

      db.prepare(`
        INSERT INTO transactions (user_id, type, amount, balance_after, description)
        VALUES (?, 'REDEMPTION', ?, ?, ?)
      `).run(req.user.id, -reward.cost_bp, u.bp_balance, `Đổi ${reward.title} (${code})`);

      return { code, user: u };
    })();

    res.status(201).json({ message: `Tạo yêu cầu đổi quà ${result.code} thành công!`, user: publicUser(result.user) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// --- LEADERBOARD ---
app.get('/api/leaderboard', authRequired, (req, res) => {
  const rows = db.prepare(`
    SELECT id, username, total_earned, xp, streak
    FROM users WHERE status = 'ACTIVE' AND role = 'USER'
    ORDER BY total_earned DESC LIMIT 20
  `).all().map((r, i) => ({ ...r, rank: i + 1, levelInfo: calcLevel(r.xp) }));
  res.json({ leaderboard: rows });
});

// --- ADMIN ROUTES ---
app.get('/api/admin/overview', authRequired, adminRequired, (req, res) => {
  const users = db.prepare('SELECT id, username, email, role, status, bp_balance, total_earned, streak FROM users ORDER BY id DESC').all();
  const pendingClaims = db.prepare(`
    SELECT tc.*, u.username, t.title AS task_title, t.reward_bp, t.reward_xp
    FROM task_claims tc
    JOIN users u ON tc.user_id = u.id
    JOIN tasks t ON tc.task_id = t.id
    WHERE tc.status = 'PENDING' ORDER BY tc.id ASC
  `).all();
  const redemptions = db.prepare(`
    SELECT r.*, u.username, rw.title AS reward_title
    FROM redemptions r
    JOIN users u ON r.user_id = u.id
    JOIN rewards rw ON r.reward_id = rw.id
    ORDER BY r.id DESC LIMIT 50
  `).all();
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 25').all();
  res.json({ users, pendingClaims, redemptions, logs });
});

app.post('/api/admin/claims/:id/review', authRequired, adminRequired, (req, res) => {
  const claimId = Number(req.params.id);
  const { approved } = req.body || {};
  const claim = db.prepare('SELECT * FROM task_claims WHERE id = ?').get(claimId);
  if (!claim || claim.status !== 'PENDING') return res.status(404).json({ error: 'Không tìm thấy yêu cầu chờ duyệt.' });

  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(claim.task_id);
  if (approved) {
    db.prepare("UPDATE task_claims SET status = 'COMPLETED' WHERE id = ?").run(claimId);
    creditUserTx(claim.user_id, task.reward_bp, task.reward_xp, 'TASK', `Admin duyệt: ${task.title}`);
  } else {
    db.prepare("UPDATE task_claims SET status = 'REJECTED' WHERE id = ?").run(claimId);
  }
  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id,
    approved ? 'APPROVE_CLAIM' : 'REJECT_CLAIM',
    `Claim #${claimId} của user #${claim.user_id}`
  );
  res.json({ message: approved ? 'Đã duyệt thưởng.' : 'Đã từ chối.' });
});

app.post('/api/admin/redemptions/:id/status', authRequired, adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  const valid = ['PROCESSING', 'APPROVED', 'COMPLETED', 'REJECTED', 'REFUNDED'];
  if (!valid.includes(status)) return res.status(400).json({ error: 'Trạng thái không hợp lệ.' });

  const r = db.prepare('SELECT * FROM redemptions WHERE id = ?').get(id);
  if (!r) return res.status(404).json({ error: 'Không tìm thấy đơn đổi quà.' });

  db.transaction(() => {
    db.prepare('UPDATE redemptions SET status = ? WHERE id = ?').run(status, id);
    if ((status === 'REJECTED' || status === 'REFUNDED') && !['REJECTED', 'REFUNDED'].includes(r.status)) {
      creditUserTx(r.user_id, r.points_spent, 0, 'REFUND', `Hoàn ${r.points_spent} BP đơn ${r.code}`);
      db.prepare('UPDATE rewards SET stock = stock + 1 WHERE id = ?').run(r.reward_id);
    }
  })();

  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id,
    'REDEMPTION_STATUS',
    `Đơn ${r.code} -> ${status}`
  );
  res.json({ message: `Cập nhật ${r.code} thành ${status}.` });
});

app.post('/api/admin/points/adjust', authRequired, adminRequired, (req, res) => {
  const { userId, amount, reason } = req.body || {};
  const delta = parseInt(amount, 10);
  if (!userId || !Number.isInteger(delta) || delta === 0 || !reason) {
    return res.status(400).json({ error: 'Cần chọn user, số điểm khác 0 và lý do.' });
  }
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(userId));
  if (!target) return res.status(404).json({ error: 'User không tồn tại.' });
  if (target.bp_balance + delta < 0) return res.status(400).json({ error: 'Số dư không thể âm.' });

  creditUserTx(target.id, delta, 0, 'ADMIN_ADJUST', `Admin (${reason}): ${delta > 0 ? '+' : ''}${delta} BP`);
  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id,
    'ADJUST_POINTS',
    `User ${target.username}: ${delta} BP (${reason})`
  );
  res.json({ message: 'Đã điều chỉnh điểm.' });
});

app.post('/api/admin/tasks', authRequired, adminRequired, (req, res) => {
  const { title, description, category, rewardBp, verificationType } = req.body || {};
  if (!title || !rewardBp) return res.status(400).json({ error: 'Thiếu tiêu đề hoặc điểm thưởng.' });
  db.prepare(`
    INSERT INTO tasks (title, description, category, reward_bp, reward_xp, verification_type)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    String(title).slice(0, 120),
    String(description || 'Nhiệm vụ BINZONE').slice(0, 500),
    ['DAILY', 'SOCIAL', 'GAMING', 'SPECIAL'].includes(category) ? category : 'DAILY',
    Math.max(1, parseInt(rewardBp, 10)),
    25,
    verificationType === 'PROOF' ? 'PROOF' : 'AUTO'
  );
  res.status(201).json({ message: 'Đã thêm nhiệm vụ mới.' });
});

// Phục vụ giao diện single-file index.html
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`BINZONE server running at http://localhost:${PORT}`);
});