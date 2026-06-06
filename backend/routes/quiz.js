// routes/quiz.js — Public & user quiz routes
const router  = require('express').Router();
const db      = require('../config/db');
const { authenticate } = require('../middleware/auth');

// ── List published quizzes ───────────────────────────────────────────────────
router.get('/', authenticate, async (req, res) => {
  try {
    const [quizzes] = await db.query(`
      SELECT
        q.id, q.title, q.description, q.time_limit_secs, q.pass_percent,
        q.max_attempts, q.shuffle_q, q.shuffle_opts, q.created_at,
        c.name  AS category,
        u.username AS created_by,
        COUNT(DISTINCT qn.id) AS question_count,
        COALESCE(
          (SELECT COUNT(*) FROM quiz_sessions s
           WHERE s.quiz_id = q.id AND s.user_id = ? AND s.status IN ('submitted','expired')),
          0
        ) AS attempts_taken,
        COALESCE(
          (SELECT r.percentage FROM results r
           JOIN quiz_sessions s ON s.id = r.session_id
           WHERE s.quiz_id = q.id AND r.user_id = ?
           ORDER BY r.completed_at DESC LIMIT 1),
          NULL
        ) AS last_score
      FROM quizzes q
      JOIN categories c ON c.id = q.category_id
      JOIN users      u ON u.id = q.created_by
      LEFT JOIN questions qn ON qn.quiz_id = q.id
      WHERE q.is_published = TRUE
      GROUP BY q.id
      ORDER BY q.created_at DESC
    `, [req.user.id, req.user.id]);

    res.json(quizzes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not fetch quizzes' });
  }
});

// ── Get quiz details (no answers) ────────────────────────────────────────────
router.get('/:id', authenticate, async (req, res) => {
  try {
    const [quiz] = await db.query(`
      SELECT q.id, q.title, q.description, q.time_limit_secs, q.pass_percent,
             q.max_attempts, q.shuffle_q, q.shuffle_opts,
             c.name AS category
      FROM quizzes q JOIN categories c ON c.id = q.category_id
      WHERE q.id = ? AND q.is_published = TRUE
    `, [req.params.id]);

    if (!quiz.length) return res.status(404).json({ error: 'Quiz not found' });

    const [questions] = await db.query(`
      SELECT qn.id, qn.question_text, qn.question_type, qn.points, qn.order_num
      FROM questions qn WHERE qn.quiz_id = ? ORDER BY qn.order_num
    `, [req.params.id]);

    // Fetch options WITHOUT revealing is_correct
    const [options] = await db.query(`
      SELECT o.id, o.question_id, o.option_text, o.order_num
      FROM options o
      JOIN questions qn ON qn.id = o.question_id
      WHERE qn.quiz_id = ?
      ORDER BY o.order_num
    `, [req.params.id]);

    // Attach options to each question
    const optMap = {};
    options.forEach(o => {
      if (!optMap[o.question_id]) optMap[o.question_id] = [];
      optMap[o.question_id].push(o);
    });
    const questionList = questions.map(q => ({
      ...q,
      options: optMap[q.id] || []
    }));

    res.json({ ...quiz[0], questions: questionList });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not fetch quiz' });
  }
});

// ── Start quiz session (server-side timer) ───────────────────────────────────
router.post('/:id/start', authenticate, async (req, res) => {
  const quizId = parseInt(req.params.id);
  const userId = req.user.id;
  try {
    // Validate quiz exists and is published
    const [quiz] = await db.query(
      'SELECT id, time_limit_secs, max_attempts FROM quizzes WHERE id = ? AND is_published = TRUE',
      [quizId]
    );
    if (!quiz.length) return res.status(404).json({ error: 'Quiz not found' });

    const { time_limit_secs, max_attempts } = quiz[0];

    // Count past attempts
    const [attempts] = await db.query(
      "SELECT COUNT(*) AS cnt FROM quiz_sessions WHERE quiz_id = ? AND user_id = ? AND status IN ('submitted','expired')",
      [quizId, userId]
    );
    if (attempts[0].cnt >= max_attempts) {
      return res.status(403).json({ error: `Maximum attempts (${max_attempts}) reached` });
    }

    // Check for existing active session
    const [active] = await db.query(
      "SELECT id, expires_at FROM quiz_sessions WHERE quiz_id = ? AND user_id = ? AND status = 'active' AND expires_at > NOW()",
      [quizId, userId]
    );
    if (active.length) {
      return res.json({
        session_id:  active[0].id,
        expires_at:  active[0].expires_at,
        resumed:     true
      });
    }

    // Mark any stale active sessions as expired
    await db.query(
      "UPDATE quiz_sessions SET status='expired' WHERE quiz_id=? AND user_id=? AND status='active'",
      [quizId, userId]
    );

    // Create new session with server-controlled expiry
    const ip = req.ip || req.connection.remoteAddress;
    const [session] = await db.query(`
      INSERT INTO quiz_sessions (quiz_id, user_id, expires_at, ip_address)
      VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), ?)
    `, [quizId, userId, time_limit_secs, ip]);

    const [sess] = await db.query(
      'SELECT id, started_at, expires_at FROM quiz_sessions WHERE id = ?',
      [session.insertId]
    );

    res.status(201).json({ session_id: sess[0].id, expires_at: sess[0].expires_at, resumed: false });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not start quiz' });
  }
});

// ── Save answer (upsert) ─────────────────────────────────────────────────────
router.post('/sessions/:sessionId/answer', authenticate, async (req, res) => {
  const { sessionId } = req.params;
  const { question_id, option_id } = req.body;

  if (!question_id) return res.status(422).json({ error: 'question_id is required' });

  try {
    // Validate session belongs to user and is still active
    const [sess] = await db.query(`
      SELECT id, quiz_id FROM quiz_sessions
      WHERE id = ? AND user_id = ? AND status = 'active' AND expires_at > NOW()
    `, [sessionId, req.user.id]);

    if (!sess.length) {
      return res.status(403).json({ error: 'Session invalid, expired, or not yours' });
    }

    // Validate question belongs to session's quiz
    const [qCheck] = await db.query(
      'SELECT id FROM questions WHERE id = ? AND quiz_id = ?',
      [question_id, sess[0].quiz_id]
    );
    if (!qCheck.length) return res.status(404).json({ error: 'Question not in this quiz' });

    // Validate option belongs to question (if provided)
    if (option_id) {
      const [oCheck] = await db.query(
        'SELECT id FROM options WHERE id = ? AND question_id = ?',
        [option_id, question_id]
      );
      if (!oCheck.length) return res.status(404).json({ error: 'Option not in this question' });
    }

    // Upsert answer
    await db.query(`
      INSERT INTO answers (session_id, question_id, option_id)
      VALUES (?, ?, ?)
      ON DUPLICATE KEY UPDATE option_id = VALUES(option_id), answered_at = NOW()
    `, [sessionId, question_id, option_id || null]);

    res.json({ saved: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Could not save answer' });
  }
});

// ── Submit quiz & calculate score ────────────────────────────────────────────
router.post('/sessions/:sessionId/submit', authenticate, async (req, res) => {
  const { sessionId } = req.params;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    // Lock and validate session
    const [sess] = await conn.query(`
      SELECT s.id, s.quiz_id, s.started_at, s.expires_at, s.status,
             q.pass_percent, q.time_limit_secs
      FROM quiz_sessions s JOIN quizzes q ON q.id = s.quiz_id
      WHERE s.id = ? AND s.user_id = ? AND s.status = 'active'
      FOR UPDATE
    `, [sessionId, req.user.id]);

    if (!sess.length) {
      await conn.rollback();
      return res.status(403).json({ error: 'Session not found or already submitted' });
    }

    const session = sess[0];
    const isExpired = new Date() > new Date(session.expires_at);
    const finalStatus = isExpired ? 'expired' : 'submitted';

    // Fetch all questions & correct options for this quiz
    const [questions] = await conn.query(`
      SELECT qn.id AS question_id, qn.points,
             o.id  AS correct_option_id
      FROM questions qn
      JOIN options   o ON o.question_id = qn.id AND o.is_correct = TRUE
      WHERE qn.quiz_id = ?
    `, [session.quiz_id]);

    // Fetch user answers
    const [userAnswers] = await conn.query(
      'SELECT question_id, option_id FROM answers WHERE session_id = ?',
      [sessionId]
    );
    const answerMap = {};
    userAnswers.forEach(a => { answerMap[a.question_id] = a.option_id; });

    // Score calculation
    let scorePoints  = 0;
    let correctCount = 0;
    let maxPoints    = 0;

    questions.forEach(q => {
      maxPoints += q.points;
      if (answerMap[q.question_id] === q.correct_option_id) {
        scorePoints  += q.points;
        correctCount += 1;
      }
    });

    const totalQ   = questions.length;
    const percent  = totalQ > 0 ? parseFloat(((scorePoints / maxPoints) * 100).toFixed(2)) : 0;
    const passed   = percent >= session.pass_percent;
    const timeSecs = Math.min(
      Math.round((Date.now() - new Date(session.started_at).getTime()) / 1000),
      session.time_limit_secs
    );

    // Update session status
    await conn.query(
      "UPDATE quiz_sessions SET status = ?, submitted_at = NOW() WHERE id = ?",
      [finalStatus, sessionId]
    );

    // Persist result
    const [resultRow] = await conn.query(`
      INSERT INTO results
        (session_id, user_id, quiz_id, total_questions, correct_answers, score_points, max_points, percentage, passed, time_taken_secs)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        correct_answers = VALUES(correct_answers), score_points = VALUES(score_points),
        percentage = VALUES(percentage), passed = VALUES(passed)
    `, [sessionId, req.user.id, session.quiz_id, totalQ, correctCount, scorePoints, maxPoints, percent, passed, timeSecs]);

    await conn.commit();

    // Return result WITH explanations for review
    const [detailed] = await db.query(`
      SELECT
        qn.id AS question_id, qn.question_text, qn.points, qn.explanation,
        correct_opt.id   AS correct_option_id,
        correct_opt.option_text AS correct_option_text,
        user_ans.option_id AS user_option_id,
        user_opt.option_text   AS user_option_text
      FROM questions qn
      JOIN options      correct_opt ON correct_opt.question_id = qn.id AND correct_opt.is_correct = TRUE
      LEFT JOIN answers user_ans   ON user_ans.session_id = ? AND user_ans.question_id = qn.id
      LEFT JOIN options user_opt   ON user_opt.id = user_ans.option_id
      WHERE qn.quiz_id = ?
      ORDER BY qn.order_num
    `, [sessionId, session.quiz_id]);

    res.json({
      session_id:      parseInt(sessionId),
      status:          finalStatus,
      total_questions: totalQ,
      correct_answers: correctCount,
      score_points:    scorePoints,
      max_points:      maxPoints,
      percentage:      percent,
      passed,
      time_taken_secs: timeSecs,
      pass_percent:    session.pass_percent,
      review:          detailed,
    });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(500).json({ error: 'Could not submit quiz' });
  } finally {
    conn.release();
  }
});

// ── User quiz history ─────────────────────────────────────────────────────────
router.get('/user/history', authenticate, async (req, res) => {
  try {
    const [history] = await db.query(`
      SELECT
        r.id, r.percentage, r.passed, r.correct_answers,
        r.total_questions, r.time_taken_secs, r.completed_at,
        q.id AS quiz_id, q.title AS quiz_title,
        c.name AS category
      FROM results r
      JOIN quizzes    q ON q.id = r.quiz_id
      JOIN categories c ON c.id = q.category_id
      WHERE r.user_id = ?
      ORDER BY r.completed_at DESC
      LIMIT 50
    `, [req.user.id]);
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch history' });
  }
});

// ── Leaderboard for a quiz ────────────────────────────────────────────────────
router.get('/:id/leaderboard', authenticate, async (req, res) => {
  try {
    const [board] = await db.query(`
      SELECT u.username,
             MAX(r.percentage)      AS best_score,
             MIN(r.time_taken_secs) AS best_time,
             COUNT(r.id)            AS attempts,
             MAX(r.completed_at)    AS last_attempt
      FROM results r JOIN users u ON u.id = r.user_id
      WHERE r.quiz_id = ?
      GROUP BY r.user_id
      ORDER BY best_score DESC, best_time ASC
      LIMIT 10
    `, [req.params.id]);
    res.json(board);
  } catch (err) {
    res.status(500).json({ error: 'Could not fetch leaderboard' });
  }
});

module.exports = router;
