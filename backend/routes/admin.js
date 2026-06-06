// routes/admin.js — Admin-only quiz management
const router = require('express').Router();
const { body, validationResult } = require('express-validator');
const db = require('../config/db');
const { authenticate, adminOnly } = require('../middleware/auth');

// All admin routes require auth + admin role
router.use(authenticate, adminOnly);

// ── Dashboard stats ──────────────────────────────────────────────────────────
router.get('/stats', async (req, res) => {
  try {
    const [[users]]   = await db.query("SELECT COUNT(*) AS cnt FROM users WHERE role='user'");
    const [[quizzes]] = await db.query("SELECT COUNT(*) AS cnt FROM quizzes");
    const [[results]] = await db.query("SELECT COUNT(*) AS cnt FROM results");
    const [[sessions]]= await db.query("SELECT COUNT(*) AS cnt FROM quiz_sessions WHERE status='active' AND expires_at > NOW()");
    const [recent]    = await db.query(`
      SELECT r.percentage, r.passed, r.completed_at, u.username, q.title AS quiz_title
      FROM results r JOIN users u ON u.id=r.user_id JOIN quizzes q ON q.id=r.quiz_id
      ORDER BY r.completed_at DESC LIMIT 10
    `);
    res.json({ users: users.cnt, quizzes: quizzes.cnt, results: results.cnt, active_sessions: sessions.cnt, recent_activity: recent });
  } catch (err) {
    res.status(500).json({ error: 'Stats fetch failed' });
  }
});

// ── List all quizzes (admin view) ────────────────────────────────────────────
router.get('/quizzes', async (req, res) => {
  try {
    const [quizzes] = await db.query(`
      SELECT q.id, q.title, q.description, q.time_limit_secs, q.pass_percent,
             q.max_attempts, q.is_published, q.shuffle_q, q.shuffle_opts, q.created_at,
             c.name AS category, u.username AS created_by,
             COUNT(DISTINCT qn.id)  AS question_count,
             COUNT(DISTINCT r.id)   AS result_count,
             ROUND(AVG(r.percentage),1) AS avg_score
      FROM quizzes q
      JOIN categories c  ON c.id = q.category_id
      JOIN users      u  ON u.id = q.created_by
      LEFT JOIN questions qn ON qn.quiz_id = q.id
      LEFT JOIN results   r  ON r.quiz_id  = q.id
      GROUP BY q.id ORDER BY q.created_at DESC
    `);
    res.json(quizzes);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch quizzes' });
  }
});

// ── Create quiz ──────────────────────────────────────────────────────────────
router.post('/quizzes', [
  body('title').trim().isLength({ min: 3, max: 150 }),
  body('category_id').isInt({ min: 1 }),
  body('time_limit_secs').isInt({ min: 30, max: 7200 }),
  body('pass_percent').isInt({ min: 1, max: 100 }),
  body('max_attempts').isInt({ min: 1, max: 10 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });

  const { title, description, category_id, time_limit_secs, pass_percent, max_attempts, shuffle_q, shuffle_opts, is_published } = req.body;
  try {
    const [result] = await db.query(`
      INSERT INTO quizzes (title, description, category_id, created_by, time_limit_secs, pass_percent, max_attempts, shuffle_q, shuffle_opts, is_published)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [title, description||null, category_id, req.user.id, time_limit_secs, pass_percent, max_attempts,
        shuffle_q!==false, shuffle_opts!==false, is_published||false]);
    res.status(201).json({ id: result.insertId, message: 'Quiz created' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not create quiz' });
  }
});

// ── Update quiz ──────────────────────────────────────────────────────────────
router.put('/quizzes/:id', [
  body('title').optional().trim().isLength({ min: 3, max: 150 }),
  body('time_limit_secs').optional().isInt({ min: 30, max: 7200 }),
  body('pass_percent').optional().isInt({ min: 1, max: 100 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });

  const allowed = ['title','description','category_id','time_limit_secs','pass_percent','max_attempts','shuffle_q','shuffle_opts','is_published'];
  const updates = [];
  const values  = [];
  allowed.forEach(f => {
    if (req.body[f] !== undefined) { updates.push(`${f} = ?`); values.push(req.body[f]); }
  });
  if (!updates.length) return res.status(422).json({ error: 'No valid fields to update' });
  values.push(req.params.id);

  try {
    await db.query(`UPDATE quizzes SET ${updates.join(', ')} WHERE id = ?`, values);
    res.json({ message: 'Quiz updated' });
  } catch (err) {
    res.status(500).json({ error: 'Could not update quiz' });
  }
});

// ── Delete quiz ──────────────────────────────────────────────────────────────
router.delete('/quizzes/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM quizzes WHERE id = ?', [req.params.id]);
    res.json({ message: 'Quiz deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete quiz' });
  }
});

// ── Get quiz with full answer data (admin only) ───────────────────────────────
router.get('/quizzes/:id/full', async (req, res) => {
  try {
    const [quiz] = await db.query('SELECT * FROM quizzes WHERE id = ?', [req.params.id]);
    if (!quiz.length) return res.status(404).json({ error: 'Quiz not found' });

    const [questions] = await db.query(
      'SELECT * FROM questions WHERE quiz_id = ? ORDER BY order_num', [req.params.id]
    );
    const [options] = await db.query(`
      SELECT o.* FROM options o
      JOIN questions q ON q.id = o.question_id
      WHERE q.quiz_id = ? ORDER BY o.order_num
    `, [req.params.id]);

    const optMap = {};
    options.forEach(o => { if(!optMap[o.question_id]) optMap[o.question_id]=[]; optMap[o.question_id].push(o); });
    const questionsWithOpts = questions.map(q => ({ ...q, options: optMap[q.id]||[] }));

    res.json({ ...quiz[0], questions: questionsWithOpts });
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch quiz' });
  }
});

// ── Add question ─────────────────────────────────────────────────────────────
router.post('/quizzes/:id/questions', [
  body('question_text').trim().notEmpty(),
  body('question_type').isIn(['mcq','true_false']),
  body('points').isInt({ min: 1, max: 10 }),
  body('options').isArray({ min: 2 }),
  body('options.*.option_text').trim().notEmpty(),
  body('options.*.is_correct').isBoolean(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });

  const { question_text, question_type, points, explanation, options } = req.body;
  const quizId = req.params.id;
  const correctCount = options.filter(o => o.is_correct).length;
  if (correctCount < 1) return res.status(422).json({ error: 'At least one correct answer required' });

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [maxOrd] = await conn.query('SELECT COALESCE(MAX(order_num),0)+1 AS next FROM questions WHERE quiz_id=?',[quizId]);
    const [q] = await conn.query(
      'INSERT INTO questions (quiz_id,question_text,question_type,points,order_num,explanation) VALUES (?,?,?,?,?,?)',
      [quizId, question_text, question_type, points, maxOrd[0].next, explanation||null]
    );
    const qId = q.insertId;
    for (let i = 0; i < options.length; i++) {
      await conn.query(
        'INSERT INTO options (question_id,option_text,is_correct,order_num) VALUES (?,?,?,?)',
        [qId, options[i].option_text, options[i].is_correct, i+1]
      );
    }
    await conn.commit();
    res.status(201).json({ question_id: qId, message: 'Question added' });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Could not add question' });
  } finally {
    conn.release();
  }
});

// ── Delete question ───────────────────────────────────────────────────────────
router.delete('/questions/:id', async (req, res) => {
  try {
    await db.query('DELETE FROM questions WHERE id = ?', [req.params.id]);
    res.json({ message: 'Question deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Could not delete question' });
  }
});

// ── List categories ───────────────────────────────────────────────────────────
router.get('/categories', async (req, res) => {
  try {
    const [cats] = await db.query('SELECT * FROM categories ORDER BY name');
    res.json(cats);
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

// ── Create category ───────────────────────────────────────────────────────────
router.post('/categories', [body('name').trim().notEmpty()], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(422).json({ errors: errors.array() });
  try {
    const [r] = await db.query('INSERT INTO categories (name,description) VALUES (?,?)', [req.body.name, req.body.description||null]);
    res.status(201).json({ id: r.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Category already exists' });
    res.status(500).json({ error: 'Failed' });
  }
});

// ── List users ────────────────────────────────────────────────────────────────
router.get('/users', async (req, res) => {
  try {
    const [users] = await db.query(`
      SELECT u.id, u.username, u.email, u.role, u.is_active, u.created_at,
             COUNT(r.id) AS total_attempts,
             ROUND(AVG(r.percentage),1) AS avg_score
      FROM users u LEFT JOIN results r ON r.user_id = u.id
      GROUP BY u.id ORDER BY u.created_at DESC
    `);
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// ── Toggle user active status ─────────────────────────────────────────────────
router.patch('/users/:id/toggle', async (req, res) => {
  try {
    await db.query('UPDATE users SET is_active = NOT is_active WHERE id = ? AND role != "admin"', [req.params.id]);
    res.json({ message: 'User status updated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

// ── All results ────────────────────────────────────────────────────────────────
router.get('/results', async (req, res) => {
  try {
    const [results] = await db.query(`
      SELECT r.id, r.percentage, r.passed, r.correct_answers, r.total_questions,
             r.time_taken_secs, r.completed_at,
             u.username, q.title AS quiz_title
      FROM results r
      JOIN users   u ON u.id = r.user_id
      JOIN quizzes q ON q.id = r.quiz_id
      ORDER BY r.completed_at DESC LIMIT 100
    `);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: 'Failed' });
  }
});

module.exports = router;
