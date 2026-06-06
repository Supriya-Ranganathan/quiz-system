// js/app.js — Quiz System Frontend Application
const API = '/api';

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  token:       localStorage.getItem('token') || null,
  user:        JSON.parse(localStorage.getItem('user') || 'null'),
  quizList:    [],
  activeQuiz:  null,
  session:     null,
  questions:   [],
  currentQIdx: 0,
  answers:     {},
  timerInterval: null,
  timerEndsAt: null,
};

// ── HTTP helpers ──────────────────────────────────────────────────────────────
async function req(method, url, body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (state.token) opts.headers['Authorization'] = `Bearer ${state.token}`;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(API + url, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || data.errors?.[0]?.msg || 'Request failed');
  return data;
}
const get  = (url)       => req('GET',    url);
const post = (url, body) => req('POST',   url, body);
const put  = (url, body) => req('PUT',    url, body);
const del  = (url)       => req('DELETE', url);

// ── Toast ─────────────────────────────────────────────────────────────────────
function toast(msg, type = 'info') {
  const icons = { info: 'ℹ️', success: '✅', error: '❌' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toast-container').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── Page routing ──────────────────────────────────────────────────────────────
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
  updateNav();
}

function updateNav() {
  const loggedIn = !!state.user;
  const isAdmin  = state.user?.role === 'admin';
  const authLinks = document.getElementById('nav-auth');
  const userLinks = document.getElementById('nav-user');
  if (!authLinks || !userLinks) return;

  if (loggedIn) {
    authLinks.classList.add('hidden');
    userLinks.classList.remove('hidden');
    document.getElementById('nav-username').textContent = state.user.username;
    document.getElementById('nav-avatar-letter').textContent = state.user.username[0].toUpperCase();
    const adminLink = document.getElementById('nav-admin-link');
    if (adminLink) adminLink.classList.toggle('hidden', !isAdmin);
  } else {
    authLinks.classList.remove('hidden');
    userLinks.classList.add('hidden');
  }
}

// ── Auth ──────────────────────────────────────────────────────────────────────
async function handleLogin(e) {
  e.preventDefault();
  const email    = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  try {
    const data = await post('/auth/login', { email, password });
    state.token = data.token;
    state.user  = data.user;
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    toast(`Welcome back, ${data.user.username}!`, 'success');
    if (data.user.role === 'admin') { showPage('page-admin'); loadAdminDashboard(); }
    else { showPage('page-home'); loadQuizList(); }
  } catch (err) { toast(err.message, 'error'); }
}

async function handleRegister(e) {
  e.preventDefault();
  const username = document.getElementById('reg-username').value;
  const email    = document.getElementById('reg-email').value;
  const password = document.getElementById('reg-password').value;
  try {
    const data = await post('/auth/register', { username, email, password });
    state.token = data.token;
    state.user  = data.user;
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    toast('Account created! Welcome!', 'success');
    showPage('page-home');
    loadQuizList();
  } catch (err) { toast(err.message, 'error'); }
}

function logout() {
  state.token = null;
  state.user  = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  clearTimer();
  showPage('page-login');
  toast('Logged out', 'info');
}

// ── Quiz List ─────────────────────────────────────────────────────────────────
async function loadQuizList() {
  const container = document.getElementById('quiz-grid');
  if (!container) return;
  container.innerHTML = '<p class="text-muted text-center mt-4">Loading quizzes...</p>';
  try {
    const quizzes = await get('/quiz');
    state.quizList = quizzes;
    if (!quizzes.length) {
      container.innerHTML = '<p class="text-muted text-center mt-4">No quizzes available yet.</p>';
      return;
    }
    container.innerHTML = quizzes.map(q => quizCardHTML(q)).join('');
  } catch (err) {
    container.innerHTML = `<p class="text-muted text-center">${err.message}</p>`;
  }
}

function quizCardHTML(q) {
  const attemptsLeft = q.max_attempts - q.attempts_taken;
  const canStart = attemptsLeft > 0;
  const mins = Math.floor(q.time_limit_secs / 60);
  const lastScore = q.last_score !== null ? `${parseFloat(q.last_score).toFixed(1)}%` : '—';
  return `
  <div class="card quiz-card">
    <div class="quiz-meta">
      <span class="badge badge-blue">📂 ${q.category}</span>
      <span class="badge badge-purple">⏱ ${mins} min</span>
      <span class="badge ${q.attempts_taken > 0 ? 'badge-green' : 'badge-yellow'}">
        ${q.attempts_taken}/${q.max_attempts} tries
      </span>
    </div>
    <h3>${escHtml(q.title)}</h3>
    <p class="text-muted" style="font-size:0.9rem">${escHtml(q.description || '')}</p>
    <div class="quiz-stats">
      <span class="quiz-stat">❓ ${q.question_count} questions</span>
      <span class="quiz-stat">🎯 Pass: ${q.pass_percent}%</span>
      <span class="quiz-stat">🏆 Best: ${lastScore}</span>
    </div>
    <div class="quiz-actions">
      ${canStart
        ? `<button class="btn btn-primary" onclick="startQuiz(${q.id})">▶ Start Quiz</button>`
        : `<span class="badge badge-red">Max attempts reached</span>`}
      <button class="btn btn-secondary btn-sm" onclick="viewLeaderboard(${q.id}, '${escHtml(q.title)}')">🏅 Board</button>
    </div>
  </div>`;
}

// ── Quiz Taking ───────────────────────────────────────────────────────────────
async function startQuiz(quizId) {
  try {
    // Get quiz details (questions without answers)
    const quiz = await get(`/quiz/${quizId}`);
    state.activeQuiz = quiz;

    // Start server session (server sets the timer deadline)
    const sess = await post(`/quiz/${quizId}/start`);
    state.session    = sess;
    state.questions  = quiz.shuffle_q ? shuffle([...quiz.questions]) : quiz.questions;
    state.currentQIdx = 0;
    state.answers = {};

    // Apply option shuffling
    if (quiz.shuffle_opts) {
      state.questions = state.questions.map(q => ({
        ...q, options: shuffle([...q.options])
      }));
    }

    // Render quiz
    showPage('page-quiz');
    document.getElementById('quiz-title-display').textContent = quiz.title;
    renderQuestion();
    startTimer(new Date(sess.expires_at));

    if (sess.resumed) toast('Resumed your existing session', 'info');
    else toast('Quiz started! Good luck!', 'success');
  } catch (err) {
    toast(err.message, 'error');
  }
}

function renderQuestion() {
  const q = state.questions[state.currentQIdx];
  if (!q) return;

  const total = state.questions.length;
  const answered = Object.keys(state.answers).length;
  document.getElementById('q-progress-text').textContent = `Question ${state.currentQIdx + 1} of ${total}`;
  document.getElementById('q-answered-count').textContent = `${answered} answered`;

  const pct = ((state.currentQIdx) / total) * 100;
  document.getElementById('q-progress-bar').style.width = pct + '%';

  // Dots
  document.getElementById('q-dots').innerHTML = state.questions.map((_, i) => `
    <div class="q-dot ${state.answers[state.questions[i].id] ? 'answered' : ''} ${i === state.currentQIdx ? 'current' : ''}"
         onclick="goToQuestion(${i})" title="Question ${i+1}"></div>
  `).join('');

  const letters = 'ABCDE';
  const selectedOpt = state.answers[q.id];

  document.getElementById('question-area').innerHTML = `
    <div class="question-card card">
      <div class="question-num">Question ${state.currentQIdx + 1} · ${q.points} point${q.points>1?'s':''}</div>
      <div class="question-text">${escHtml(q.question_text)}</div>
      <div class="options-list">
        ${q.options.map((opt, i) => `
          <label class="option-label ${selectedOpt === opt.id ? 'selected' : ''}" onclick="selectOption(${q.id}, ${opt.id}, this)">
            <input type="radio" name="q_${q.id}" value="${opt.id}" ${selectedOpt === opt.id ? 'checked' : ''}>
            <span class="option-letter">${letters[i] || i+1}</span>
            <span>${escHtml(opt.option_text)}</span>
          </label>
        `).join('')}
      </div>
    </div>
  `;

  // Nav buttons
  document.getElementById('btn-prev').disabled = state.currentQIdx === 0;
  document.getElementById('btn-next').textContent = state.currentQIdx === total - 1 ? 'Review & Submit' : 'Next →';
}

function goToQuestion(idx) {
  state.currentQIdx = idx;
  renderQuestion();
}

async function selectOption(questionId, optionId, labelEl) {
  // Deselect all options for this question
  document.querySelectorAll(`.option-label`).forEach(el => el.classList.remove('selected'));
  labelEl.classList.add('selected');
  state.answers[questionId] = optionId;

  // Update dot
  renderDots();

  // Save to server (fire and forget)
  try {
    await post(`/quiz/sessions/${state.session.session_id}/answer`, {
      question_id: questionId,
      option_id:   optionId,
    });
  } catch (err) {
    console.warn('Auto-save failed:', err.message);
  }
}

function renderDots() {
  document.getElementById('q-dots').innerHTML = state.questions.map((q, i) => `
    <div class="q-dot ${state.answers[q.id] ? 'answered' : ''} ${i === state.currentQIdx ? 'current' : ''}"
         onclick="goToQuestion(${i})" title="Question ${i+1}"></div>
  `).join('');
  document.getElementById('q-answered-count').textContent = `${Object.keys(state.answers).length} answered`;
}

function prevQuestion() {
  if (state.currentQIdx > 0) { state.currentQIdx--; renderQuestion(); }
}

function nextQuestion() {
  if (state.currentQIdx < state.questions.length - 1) {
    state.currentQIdx++;
    renderQuestion();
  } else {
    confirmSubmit();
  }
}

function confirmSubmit() {
  const total = state.questions.length;
  const answered = Object.keys(state.answers).length;
  const unanswered = total - answered;
  const msg = unanswered > 0
    ? `You have ${unanswered} unanswered question${unanswered>1?'s':''}. Submit anyway?`
    : 'Submit your quiz?';
  showConfirmModal(msg, submitQuiz);
}

async function submitQuiz() {
  closeModal();
  try {
    clearTimer();
    const result = await post(`/quiz/sessions/${state.session.session_id}/submit`, {});
    showResult(result);
  } catch (err) {
    toast(err.message, 'error');
  }
}

// ── Timer ─────────────────────────────────────────────────────────────────────
function startTimer(expiresAt) {
  clearTimer();
  state.timerEndsAt = expiresAt;
  const display = document.getElementById('timer-display');

  function tick() {
    const now  = Date.now();
    const msLeft = new Date(state.timerEndsAt).getTime() - now;
    if (msLeft <= 0) {
      display.textContent = '0:00';
      display.classList.add('urgent');
      clearTimer();
      toast('Time is up! Auto-submitting...', 'error');
      submitQuiz();
      return;
    }
    const secs = Math.ceil(msLeft / 1000);
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    display.textContent = `${m}:${s.toString().padStart(2, '0')}`;
    if (secs <= 60) display.classList.add('urgent');
    else display.classList.remove('urgent');
  }

  tick();
  state.timerInterval = setInterval(tick, 500);
}

function clearTimer() {
  if (state.timerInterval) { clearInterval(state.timerInterval); state.timerInterval = null; }
}

// ── Result display ────────────────────────────────────────────────────────────
function showResult(result) {
  showPage('page-result');
  const passed = result.passed;
  const timeMins = Math.floor(result.time_taken_secs / 60);
  const timeSecs = result.time_taken_secs % 60;

  document.getElementById('result-hero').innerHTML = `
    <div class="result-score-ring ${passed ? 'passed' : 'failed'}">
      <div class="result-percent" style="color: var(--${passed?'success':'danger'})">${result.percentage}%</div>
      <div class="result-label">${passed ? '✅ PASSED' : '❌ FAILED'}</div>
    </div>
    <h2 style="margin-bottom:0.5rem">${passed ? '🎉 Congratulations!' : '😔 Better luck next time!'}</h2>
    <p class="text-muted mb-2">Pass mark: ${result.pass_percent}% · Status: <strong>${result.status}</strong></p>
    <div class="result-stats">
      <div class="result-stat"><div class="result-stat-val">${result.correct_answers}</div><div class="result-stat-key">Correct</div></div>
      <div class="result-stat"><div class="result-stat-val">${result.total_questions - result.correct_answers}</div><div class="result-stat-key">Wrong/Skip</div></div>
      <div class="result-stat"><div class="result-stat-val">${result.score_points}/${result.max_points}</div><div class="result-stat-key">Points</div></div>
      <div class="result-stat"><div class="result-stat-val">${timeMins}:${timeSecs.toString().padStart(2,'0')}</div><div class="result-stat-key">Time</div></div>
    </div>
  `;

  // Review section
  const reviewEl = document.getElementById('result-review');
  const letters = 'ABCDE';
  reviewEl.innerHTML = result.review.map((item, idx) => {
    const userCorrect = item.user_option_id === item.correct_option_id;
    return `
    <div class="card mb-2" style="border-color: var(--${userCorrect?'success':'danger'})">
      <div class="question-num">Q${idx+1} · ${userCorrect ? '✅ Correct' : '❌ Incorrect'}</div>
      <div class="question-text">${escHtml(item.question_text)}</div>
      <div style="font-size:0.9rem">
        <div>✅ Correct: <strong>${escHtml(item.correct_option_text)}</strong></div>
        ${!userCorrect && item.user_option_text ? `<div>❌ Your answer: <span style="color:var(--danger)">${escHtml(item.user_option_text)}</span></div>` : ''}
        ${!item.user_option_id ? `<div><span class="text-muted">⏭ Skipped</span></div>` : ''}
      </div>
      ${item.explanation ? `<div class="explanation">💡 ${escHtml(item.explanation)}</div>` : ''}
    </div>`;
  }).join('');
}

// ── Leaderboard ───────────────────────────────────────────────────────────────
async function viewLeaderboard(quizId, title) {
  try {
    const board = await get(`/quiz/${quizId}/leaderboard`);
    const medals = ['🥇','🥈','🥉'];
    document.getElementById('modal-title').textContent = `🏅 ${title}`;
    document.getElementById('modal-body').innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Rank</th><th>Player</th><th>Best Score</th><th>Best Time</th><th>Tries</th></tr></thead>
          <tbody>
            ${board.length ? board.map((row, i) => `
              <tr class="lb-row">
                <td>${medals[i] || '#' + (i+1)}</td>
                <td>${escHtml(row.username)}</td>
                <td>${parseFloat(row.best_score).toFixed(1)}%</td>
                <td>${Math.floor(row.best_time/60)}:${(row.best_time%60).toString().padStart(2,'0')}</td>
                <td>${row.attempts}</td>
              </tr>
            `).join('') : '<tr><td colspan="5" class="text-center text-muted">No results yet</td></tr>'}
          </tbody>
        </table>
      </div>`;
    openModal();
  } catch (err) { toast(err.message, 'error'); }
}

// ── History ───────────────────────────────────────────────────────────────────
async function loadHistory() {
  const el = document.getElementById('history-list');
  el.innerHTML = '<p class="text-muted">Loading...</p>';
  try {
    const history = await get('/quiz/user/history');
    if (!history.length) { el.innerHTML = '<p class="text-muted text-center mt-4">No quizzes taken yet.</p>'; return; }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Quiz</th><th>Category</th><th>Score</th><th>Status</th><th>Time</th><th>Date</th></tr></thead>
          <tbody>
            ${history.map(r => `
              <tr>
                <td>${escHtml(r.quiz_title)}</td>
                <td>${escHtml(r.category)}</td>
                <td>${parseFloat(r.percentage).toFixed(1)}% (${r.correct_answers}/${r.total_questions})</td>
                <td><span class="badge ${r.passed ? 'badge-green' : 'badge-red'}">${r.passed ? 'Passed' : 'Failed'}</span></td>
                <td>${Math.floor(r.time_taken_secs/60)}:${(r.time_taken_secs%60).toString().padStart(2,'0')}</td>
                <td>${new Date(r.completed_at).toLocaleDateString()}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) { el.innerHTML = `<p class="text-muted">${err.message}</p>`; }
}

// ── Modal helpers ─────────────────────────────────────────────────────────────
let _confirmCallback = null;
function openModal()  { document.getElementById('modal-overlay').classList.add('open'); }
function closeModal() { document.getElementById('modal-overlay').classList.remove('open'); _confirmCallback = null; }
function showConfirmModal(msg, cb) {
  _confirmCallback = cb;
  document.getElementById('modal-title').textContent = '⚠️ Confirm';
  document.getElementById('modal-body').innerHTML = `
    <p class="mb-2">${msg}</p>
    <div class="flex gap-1 mt-3">
      <button class="btn btn-primary" onclick="if(window._confirmCallback)window._confirmCallback()">Yes, Submit</button>
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
    </div>`;
  openModal();
}

// ── Utilities ─────────────────────────────────────────────────────────────────
function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  if (state.user && state.token) {
    if (state.user.role === 'admin') { showPage('page-admin'); loadAdminDashboard(); }
    else { showPage('page-home'); loadQuizList(); }
  } else {
    showPage('page-login');
  }
});
