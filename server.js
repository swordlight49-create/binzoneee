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
const DEFAULT_BOSS_MAX_HP = 1000000000;

app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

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

  CREATE TABLE IF NOT EXISTS boss_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    week_key TEXT NOT NULL,
    max_hp INTEGER NOT NULL,
    current_hp INTEGER NOT NULL,
    total_hits INTEGER NOT NULL DEFAULT 0,
    last_reset_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS boss_attacks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    week_key TEXT NOT NULL,
    user_id INTEGER NOT NULL,
    damage_dealt INTEGER NOT NULL DEFAULT 1,
    bp_earned INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS rewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    denomination TEXT NOT NULL,
    cost_bp INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 25,
    note TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS redemptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    user_id INTEGER NOT NULL,
    reward_id INTEGER,
    reward_title TEXT NOT NULL,
    points_spent INTEGER NOT NULL,
    delivery_info TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    admin_note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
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

function getCurrentWeekKey(date = new Date()) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function syncWeeklyBoss() {
  const weekKey = getCurrentWeekKey();
  const boss = db.prepare('SELECT * FROM boss_state WHERE id = 1').get();
  if (!boss) {
    db.prepare(`
      INSERT INTO boss_state (id, name, week_key, max_hp, current_hp, total_hits)
      VALUES (1, 'BINLIGHT OVERLORD', ?, ?, ?, 0)
    `).run(weekKey, DEFAULT_BOSS_MAX_HP, DEFAULT_BOSS_MAX_HP);
    return db.prepare('SELECT * FROM boss_state WHERE id = 1').get();
  }
  if (boss.week_key !== weekKey) {
    db.prepare(`
      UPDATE boss_state
      SET week_key = ?, current_hp = max_hp, total_hits = 0, last_reset_at = datetime('now')
      WHERE id = 1
    `).run(weekKey);
    return db.prepare('SELECT * FROM boss_state WHERE id = 1').get();
  }
  return boss;
}

function calcLevel(xp) {
  const level = Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1);
  let rankTitle = 'Beginner';
  if (level >= 30) rankTitle = 'BINZONE Elite';
  else if (level >= 20) rankTitle = 'Legend';
  else if (level >= 15) rankTitle = 'Master';
  else if (level >= 10) rankTitle = 'Expert';
  else if (level >= 5) rankTitle = 'Challenger';
  else if (level >= 2) rankTitle = 'Explorer';
  return { level, rankTitle, xp };
}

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

function seedInitialData() {
  syncWeeklyBoss();

  const rewardCount = db.prepare('SELECT COUNT(*) AS c FROM rewards').get().c;
  if (rewardCount === 0) {
    const ins = db.prepare(`
      INSERT INTO rewards (title, category, denomination, cost_bp, stock, note)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    [
      ['[DEMO] 100 Robux Pack', 'ROBUX', '100 Robux', 500, 50, 'Tùy kho quà & xác minh tài khoản Roblox.'],
      ['[DEMO] 400 Robux Pro', 'ROBUX', '400 Robux', 1800, 30, 'Tùy kho quà & xác minh tài khoản Roblox.'],
      ['[DEMO] 800 Robux Vault', 'ROBUX', '800 Robux', 3400, 15, 'Tùy kho quà & xác minh tài khoản Roblox.'],
      ['[DEMO] 2.500 Robux Mega', 'ROBUX', '2,500 Robux', 9800, 5, 'Mệnh giá cao — Admin kiểm duyệt trước khi giao.'],
      ['[DEMO] Tiền mặt 100.000 VNĐ / $4', 'MONEY', '100,000 VND / $4 USD', 2500, 40, 'Hỗ trợ chuyển khoản / ví điện tử / PayPal.'],
      ['[DEMO] Tiền mặt 500.000 VNĐ / $20', 'MONEY', '500,000 VND / $20 USD', 11500, 12, 'Mệnh giá cao — cần xác nhận thông tin nhận tiền.'],
      ['[DEMO] Tiền mặt 1.000.000 VNĐ / $40', 'MONEY', '1,000,000 VND / $40 USD', 22000, 5, 'Mệnh giá siêu cấp cho người chơi tích cực.'],
      ['[DEMO] 100 Quân Huy', 'QUAN_HUY', '100 Quân Huy', 650, 40, 'Nhập chính xác ID / OpenID Garena.'],
      ['[DEMO] 500 Quân Huy', 'QUAN_HUY', '500 Quân Huy', 3100, 15, 'Nhập chính xác ID / OpenID Garena.'],
      ['[DEMO] 1.000 Quân Huy', 'QUAN_HUY', '1,000 Quân Huy', 5900, 8, 'Mệnh giá Quân Huy cao cấp.'],
      ['[DEMO] Thẻ VIP BINZONE 90 Ngày', 'EXCLUSIVE', 'VIP 90 Ngày', 2200, 999, 'Đặc quyền hiển thị VIP & ưu tiên duyệt đơn.']
    ].forEach((r) => ins.run(...r));
  }

  const demo = db.prepare('SELECT id FROM users WHERE username = ?').get('BossSlayer_Demo');
  if (!demo) {
    const hash = bcrypt.hashSync('DemoPass#2026', 10);
    db.prepare(`
      INSERT INTO users (username, email, password_hash, role, bp_balance, total_earned, xp, streak, referral_code)
      VALUES ('BossSlayer_Demo', 'bossslayer@binzone.local', ?, 'USER', 3200, 4500, 1200, 4, 'BZBOSS99')
    `).run(hash);
  }
}

ensureAdminAccount();
seedInitialData();

function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + 7 * 86400000 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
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
  if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Chỉ Admin mới có quyền truy cập.' });
  if (req.user.must_change_password) {
    return res.status(428).json({ error: 'Bạn phải đổi mật khẩu quản trị viên ở lần đăng nhập đầu tiên.' });
  }
  next();
}

function creditUserTx(userId, bp, xp, type, description) {
  return db.transaction(() => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const nextBp = Math.max(0, u.bp_balance + bp);
    const nextEarned = bp > 0 ? u.total_earned + bp : u.total_earned;
    const nextXp = Math.max(0, u.xp + xp);
    db.prepare('UPDATE users SET bp_balance = ?, total_earned = ?, xp = ? WHERE id = ?').run(nextBp, nextEarned, nextXp, userId);
    db.prepare('INSERT INTO transactions (user_id, type, amount, balance_after, description) VALUES (?, ?, ?, ?, ?)').run(
      userId, type, bp, nextBp, description
    );
    return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  })();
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

// --- AUTH ---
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
  const myRef = 'BZ' + crypto.randomBytes(3).toString('hex').toUpperCase();
  const referrer = referralCode ? db.prepare('SELECT id FROM users WHERE referral_code = ?').get(String(referralCode).toUpperCase()) : null;

  const info = db.prepare(
    'INSERT INTO users (username, email, password_hash, role, referral_code) VALUES (?, ?, ?, ?, ?)'
  ).run(username, email.toLowerCase(), hash, 'USER', myRef);

  if (referrer) {
    creditUserTx(referrer.id, 150, 40, 'REFERRAL', `Giới thiệu bạn mới: ${username}`);
    creditUserTx(info.lastInsertRowid, 100, 30, 'REFERRAL', 'Thưởng đăng ký qua mã giới thiệu');
  }

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ token: signToken({ uid: created.id, role: created.role }), user: publicUser(created) });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) return res.status(400).json({ error: 'Nhập tài khoản và mật khẩu.' });
  const user = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?) OR lower(email) = lower(?)').get(identifier, identifier);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Sai tài khoản hoặc mật khẩu.' });
  }
  if (user.status !== 'ACTIVE') return res.status(403).json({ error: 'Tài khoản đã bị khóa.' });
  res.json({ token: signToken({ uid: user.id, role: user.role }), user: publicUser(user) });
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
      req.user.id, 'ADMIN_PASSWORD_CHANGED', 'Đổi mật khẩu quản trị viên lần đầu'
    );
  }
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ message: 'Đã cập nhật mật khẩu.', user: publicUser(updated) });
});

app.get('/api/me', authRequired, (req, res) => {
  const boss = syncWeeklyBoss();
  const myDamage = db.prepare(
    'SELECT COALESCE(SUM(damage_dealt), 0) AS dmg, COUNT(*) AS hits FROM boss_attacks WHERE user_id = ? AND week_key = ?'
  ).get(req.user.id, boss.week_key);
  const transactions = db.prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(req.user.id);
  const redemptions = db.prepare('SELECT * FROM redemptions WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(req.user.id);
  res.json({ user: publicUser(req.user), myBossStats: myDamage, transactions, redemptions });
});

// --- 1B HP WEEKLY BOSS (KHÔNG GIỚI HẠN TỐC ĐỘ CLICK, 1 CLICK = -1 HP & +1 BP) ---
app.get('/api/boss', authRequired, (req, res) => {
  const boss = syncWeeklyBoss();
  const topAttackers = db.prepare(`
    SELECT u.id, u.username, SUM(ba.damage_dealt) AS total_damage, SUM(ba.bp_earned) AS total_bp
    FROM boss_attacks ba JOIN users u ON ba.user_id = u.id
    WHERE ba.week_key = ?
    GROUP BY u.id
    ORDER BY total_damage DESC
    LIMIT 10
  `).all(boss.week_key);

  const myStats = db.prepare(
    'SELECT COALESCE(SUM(damage_dealt), 0) AS total_damage, COUNT(*) AS hits FROM boss_attacks WHERE user_id = ? AND week_key = ?'
  ).get(req.user.id, boss.week_key);

  res.json({ boss, topAttackers, myStats });
});

app.post('/api/boss/attack', authRequired, (req, res) => {
  try {
    const payload = db.transaction(() => {
      const boss = syncWeeklyBoss();
      if (boss.current_hp <= 0) {
        throw new Error('Boss tuần này đã hết máu! Chờ reset tuần mới hoặc Admin reset.');
      }

      const nextHp = boss.current_hp - 1;
      const nextHits = boss.total_hits + 1;
      db.prepare('UPDATE boss_state SET current_hp = ?, total_hits = ? WHERE id = 1').run(nextHp, nextHits);

      db.prepare('INSERT INTO boss_attacks (week_key, user_id, damage_dealt, bp_earned) VALUES (?, ?, 1, 1)').run(
        boss.week_key, req.user.id
      );

      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const nextBp = u.bp_balance + 1;
      const nextEarned = u.total_earned + 1;
      const nextXp = u.xp + 1;
      db.prepare('UPDATE users SET bp_balance = ?, total_earned = ?, xp = ? WHERE id = ?').run(nextBp, nextEarned, nextXp, req.user.id);

      const updatedBoss = db.prepare('SELECT * FROM boss_state WHERE id = 1').get();
      const updatedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      return { boss: updatedBoss, user: publicUser(updatedUser) };
    })();

    res.json({ damage: 1, bpEarned: 1, ...payload });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/checkin', authRequired, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (req.user.last_checkin_date === today) return res.status(409).json({ error: 'Hôm nay bạn đã điểm danh.' });

  const schedule = [50, 75, 100, 125, 175, 250, 500];
  const nextStreak = req.user.last_checkin_date === yesterday ? req.user.streak + 1 : 1;
  const rewardBp = schedule[(nextStreak - 1) % 7];

  db.prepare('UPDATE users SET streak = ?, last_checkin_date = ? WHERE id = ?').run(nextStreak, today, req.user.id);
  const updated = creditUserTx(req.user.id, rewardBp, 30, 'CHECKIN', `Điểm danh chuỗi ${nextStreak} ngày`);
  res.json({ message: `Điểm danh thành công! +${rewardBp} BP`, user: publicUser(updated) });
});

// --- REWARDS & REDEMPTION ---
app.get('/api/rewards', authRequired, (req, res) => {
  const rewards = req.user.role === 'ADMIN'
    ? db.prepare('SELECT * FROM rewards ORDER BY cost_bp ASC, id DESC').all()
    : db.prepare('SELECT * FROM rewards WHERE is_active = 1 ORDER BY cost_bp ASC, id DESC').all();
  res.json({ rewards });
});

app.post('/api/redemptions', authRequired, (req, res) => {
  const rewardId = Number(req.body?.rewardId);
  const deliveryInfo = String(req.body?.deliveryInfo || '').trim().slice(0, 250);
  if (!deliveryInfo) return res.status(400).json({ error: 'Nhập thông tin nhận thưởng (ID / Tài khoản).' });

  try {
    const out = db.transaction(() => {
      const reward = db.prepare('SELECT * FROM rewards WHERE id = ? AND is_active = 1').get(rewardId);
      if (!reward) throw new Error('Phần thưởng không tồn tại hoặc đang tắt.');
      if (reward.stock <= 0) throw new Error('Phần thưởng đã hết hàng.');

      const debit = db.prepare('UPDATE users SET bp_balance = bp_balance - ? WHERE id = ? AND bp_balance >= ?').run(
        reward.cost_bp, req.user.id, reward.cost_bp
      );
      if (debit.changes === 0) throw new Error('Không đủ BIN Points.');

      db.prepare('UPDATE rewards SET stock = stock - 1 WHERE id = ? AND stock > 0').run(reward.id);
      const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const code = 'BZ-' + crypto.randomBytes(3).toString('hex').toUpperCase();

      db.prepare(`
        INSERT INTO redemptions (code, user_id, reward_id, reward_title, points_spent, delivery_info, status)
        VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
      `).run(code, req.user.id, reward.id, `${reward.title} (${reward.denomination})`, reward.cost_bp, deliveryInfo);

      db.prepare('INSERT INTO transactions (user_id, type, amount, balance_after, description) VALUES (?, ?, ?, ?, ?)').run(
        req.user.id, 'REDEMPTION', -reward.cost_bp, u.bp_balance, `Đổi ${reward.title} (${code})`
      );

      return { code, user: u };
    })();

    res.status(201).json({ message: `Đã gửi đơn đổi quà ${out.code}, chờ duyệt!`, user: publicUser(out.user) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/leaderboard', authRequired, (req, res) => {
  const rows = db.prepare(`
    SELECT id, username, total_earned, xp, streak
    FROM users WHERE status = 'ACTIVE' AND role = 'USER'
    ORDER BY total_earned DESC LIMIT 20
  `).all().map((r, i) => ({ ...r, rank: i + 1, levelInfo: calcLevel(r.xp) }));
  res.json({ leaderboard: rows });
});

// --- ADMIN CONTROLS ---
app.get('/api/admin/overview', authRequired, adminRequired, (req, res) => {
  const boss = syncWeeklyBoss();
  const users = db.prepare('SELECT id, username, email, role, status, bp_balance, total_earned, streak FROM users ORDER BY id DESC').all();
  const rewards = db.prepare('SELECT * FROM rewards ORDER BY id DESC').all();
  const redemptions = db.prepare(`
    SELECT r.*, u.username
    FROM redemptions r JOIN users u ON r.user_id = u.id
    ORDER BY r.id DESC LIMIT 80
  `).all();
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 40').all();
  res.json({ boss, users, rewards, redemptions, logs });
});

app.post('/api/admin/users/:id/control', authRequired, adminRequired, (req, res) => {
  const targetId = Number(req.params.id);
  const { status, role } = req.body || {};
  if (targetId === req.user.id) return res.status(400).json({ error: 'Không thể tự khóa hoặc đổi quyền chính mình.' });

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!target) return res.status(404).json({ error: 'Không tìm thấy user.' });

  const nextStatus = ['ACTIVE', 'SUSPENDED'].includes(status) ? status : target.status;
  const nextRole = ['USER', 'ADMIN'].includes(role) ? role : target.role;

  db.prepare('UPDATE users SET status = ?, role = ? WHERE id = ?').run(nextStatus, nextRole, targetId);
  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id, 'USER_CONTROL', `User ${target.username}: role=${nextRole}, status=${nextStatus}`
  );
  res.json({ message: `Đã cập nhật ${target.username}.` });
});

// Admin chỉnh BP tùy ý của bất kỳ ai (đặt thẳng số dư mới hoặc cộng/trừ delta)
app.post('/api/admin/points/adjust', authRequired, adminRequired, (req, res) => {
  const userId = Number(req.body?.userId);
  const mode = req.body?.mode === 'SET' ? 'SET' : 'DELTA';
  const rawVal = parseInt(req.body?.amount, 10);
  const reason = String(req.body?.reason || '').trim() || 'Admin tùy chỉnh BP';

  if (!userId || !Number.isInteger(rawVal)) {
    return res.status(400).json({ error: 'Cần chọn người chơi và nhập số BP hợp lệ.' });
  }
  if (mode === 'SET' && rawVal < 0) {
    return res.status(400).json({ error: 'Số dư BP đặt mới không thể âm.' });
  }
  if (mode === 'DELTA' && rawVal === 0) {
    return res.status(400).json({ error: 'Số BP cộng/trừ phải khác 0.' });
  }

  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) return res.status(404).json({ error: 'User không tồn tại.' });

  const delta = mode === 'SET' ? rawVal - target.bp_balance : rawVal;
  const nextBalance = target.bp_balance + delta;
  if (nextBalance < 0) return res.status(400).json({ error: 'Số dư BP không thể âm.' });

  creditUserTx(
    userId,
    delta,
    0,
    'ADMIN_ADJUST',
    mode === 'SET'
      ? `Admin đặt BP thành ${nextBalance.toLocaleString()} (${reason})`
      : `Admin chỉnh ${delta > 0 ? '+' : ''}${delta.toLocaleString()} BP (${reason})`
  );

  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id,
    'ADMIN_BP_CUSTOM',
    `User ${target.username}: ${target.bp_balance} -> ${nextBalance} BP (${reason})`
  );

  res.json({ message: `Đã cập nhật BP của ${target.username} thành ${nextBalance.toLocaleString()} BP.` });
});

app.post('/api/admin/boss/reset', authRequired, adminRequired, (req, res) => {
  const customMaxHp = parseInt(req.body?.maxHp, 10);
  const nextMaxHp = Number.isInteger(customMaxHp) && customMaxHp >= 1000 ? customMaxHp : DEFAULT_BOSS_MAX_HP;
  const weekKey = getCurrentWeekKey();

  db.prepare(`
    UPDATE boss_state
    SET week_key = ?, max_hp = ?, current_hp = ?, total_hits = 0, last_reset_at = datetime('now')
    WHERE id = 1
  `).run(weekKey, nextMaxHp, nextMaxHp);

  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id, 'BOSS_RESET', `Reset Boss về ${nextMaxHp.toLocaleString()} HP`
  );
  res.json({ message: `Đã reset Boss về ${nextMaxHp.toLocaleString()} HP!` });
});

// Shop CRUD: Thêm, Sửa, Xóa phần thưởng
app.post('/api/admin/rewards', authRequired, adminRequired, (req, res) => {
  const { title, category, denomination, costBp, stock, note } = req.body || {};
  const cost = parseInt(costBp, 10);
  const qty = parseInt(stock, 10);
  if (!title || !denomination || !Number.isInteger(cost) || cost <= 0) {
    return res.status(400).json({ error: 'Nhập đầy đủ tên, mệnh giá và giá BP hợp lệ.' });
  }
  const cat = ['ROBUX', 'MONEY', 'QUAN_HUY', 'EXCLUSIVE'].includes(category) ? category : 'EXCLUSIVE';
  db.prepare('INSERT INTO rewards (title, category, denomination, cost_bp, stock, note, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)').run(
    String(title).slice(0, 120),
    cat,
    String(denomination).slice(0, 100),
    cost,
    Number.isInteger(qty) && qty >= 0 ? qty : 25,
    String(note || 'Phần thưởng BINZONE').slice(0, 300)
  );
  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id, 'ADD_REWARD', `Thêm đơn quà: ${title} (${denomination}) - ${cost} BP`
  );
  res.status(201).json({ message: 'Đã thêm phần thưởng mới vào Shop.' });
});

app.put('/api/admin/rewards/:id', authRequired, adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM rewards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy phần thưởng.' });

  const { title, category, denomination, costBp, stock, note, isActive } = req.body || {};
  const cost = parseInt(costBp ?? existing.cost_bp, 10);
  const qty = parseInt(stock ?? existing.stock, 10);
  if (!Number.isInteger(cost) || cost <= 0) return res.status(400).json({ error: 'Giá BP phải lớn hơn 0.' });

  const nextTitle = title ? String(title).slice(0, 120) : existing.title;
  const nextCat = ['ROBUX', 'MONEY', 'QUAN_HUY', 'EXCLUSIVE'].includes(category) ? category : existing.category;
  const nextDenom = denomination ? String(denomination).slice(0, 100) : existing.denomination;
  const nextStock = Number.isInteger(qty) && qty >= 0 ? qty : existing.stock;
  const nextNote = note !== undefined ? String(note).slice(0, 300) : existing.note;
  const nextActive = isActive === undefined ? existing.is_active : (isActive ? 1 : 0);

  db.prepare(`
    UPDATE rewards
    SET title = ?, category = ?, denomination = ?, cost_bp = ?, stock = ?, note = ?, is_active = ?
    WHERE id = ?
  `).run(nextTitle, nextCat, nextDenom, cost, nextStock, nextNote, nextActive, id);

  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id, 'EDIT_REWARD', `Sửa đơn quà #${id}: ${nextTitle} (${nextDenom}, ${cost} BP, kho ${nextStock})`
  );
  res.json({ message: 'Đã cập nhật phần thưởng trong Shop.' });
});

app.delete('/api/admin/rewards/:id', authRequired, adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM rewards WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Không tìm thấy phần thưởng.' });

  db.prepare('DELETE FROM rewards WHERE id = ?').run(id);
  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id, 'DELETE_REWARD', `Xóa đơn quà #${id}: ${existing.title}`
  );
  res.json({ message: 'Đã xóa phần thưởng khỏi Shop.' });
});

// Duyệt / xử lý đơn đổi quà của người chơi
app.post('/api/admin/redemptions/:id/status', authRequired, adminRequired, (req, res) => {
  const id = Number(req.params.id);
  const { status, adminNote } = req.body || {};
  const valid = ['PROCESSING', 'APPROVED', 'COMPLETED', 'REJECTED', 'REFUNDED'];
  if (!valid.includes(status)) return res.status(400).json({ error: 'Trạng thái không hợp lệ.' });

  const r = db.prepare('SELECT * FROM redemptions WHERE id = ?').get(id);
  if (!r) return res.status(404).json({ error: 'Không tìm thấy đơn đổi quà.' });

  db.transaction(() => {
    db.prepare('UPDATE redemptions SET status = ?, admin_note = ? WHERE id = ?').run(status, adminNote || r.admin_note, id);
    if ((status === 'REJECTED' || status === 'REFUNDED') && !['REJECTED', 'REFUNDED'].includes(r.status)) {
      creditUserTx(r.user_id, r.points_spent, 0, 'REFUND', `Hoàn ${r.points_spent} BP đơn ${r.code}`);
      if (r.reward_id) {
        db.prepare('UPDATE rewards SET stock = stock + 1 WHERE id = ?').run(r.reward_id);
      }
    }
  })();

  db.prepare('INSERT INTO audit_logs (actor_id, action, detail) VALUES (?, ?, ?)').run(
    req.user.id, 'REDEMPTION_APPROVAL', `Đơn ${r.code} -> ${status}`
  );
  res.json({ message: `Đã duyệt/cập nhật đơn ${r.code}: ${status}.` });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`BINZONE server running at http://localhost:${PORT}`);
});