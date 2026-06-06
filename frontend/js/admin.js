// js/admin.js — Admin panel logic
let adminCategories = [];

async function loadAdminDashboard() {
  try {
    const stats = await get('/admin/stats');
    document.getElementById('stat-users').textContent   = stats.users;
    document.getElementById('stat-quizzes').textContent = stats.quizzes;
    document.getElementById('stat-results').textContent = stats.results;
    document.getElementById('stat-active').textContent  = stats.active_sessions;

    // Recent activity table
    const actEl = document.getElementById('recent-activity');
    if (actEl && stats.recent_activity.length) {
      actEl.innerHTML = `
        <div class="table-wrap mt-2">
          <table>
            <thead><tr><th>User</th><th>Quiz</th><th>Score</th><th>Status</th><th>When</th></tr></thead>
            <tbody>${stats.recent_activity.map(r => `
              <tr>
                <td>${escHtml(r.username)}</td>
                <td>${escHtml(r.quiz_title)}</td>
                <td>${parseFloat(r.percentage).toFixed(1)}%</td>
                <td><span class="badge ${r.passed?'badge-green':'badge-red'}">${r.passed?'Passed':'Failed'}</span></td>
                <td>${new Date(r.completed_at).toLocaleString()}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>`;
    }
  } catch (err) { toast(err.message, 'error'); }
}

async function loadAdminQuizzes() {
  const el = document.getElementById('admin-quiz-list');
  el.innerHTML = '<p class="text-muted">Loading...</p>';
  try {
    const [quizzes, cats] = await Promise.all([get('/admin/quizzes'), get('/admin/categories')]);
    adminCategories = cats;
    if (!quizzes.length) { el.innerHTML = '<p class="text-muted text-center mt-4">No quizzes yet.</p>'; return; }
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Category</th><th>Questions</th><th>Avg Score</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${quizzes.map(q => `
              <tr>
                <td><strong>${escHtml(q.title)}</strong><br><small class="text-muted">⏱ ${Math.floor(q.time_limit_secs/60)}min · Pass ${q.pass_percent}%</small></td>
                <td>${escHtml(q.category)}</td>
                <td>${q.question_count}</td>
                <td>${q.avg_score !== null ? q.avg_score + '%' : '—'}</td>
                <td><span class="badge ${q.is_published ? 'badge-green' : 'badge-yellow'}">${q.is_published ? 'Published' : 'Draft'}</span></td>
                <td>
                  <div class="flex gap-1">
                    <button class="btn btn-secondary btn-sm" onclick="editQuiz(${q.id})">✏️</button>
                    <button class="btn btn-secondary btn-sm" onclick="manageQuestions(${q.id})">❓</button>
                    <button class="btn btn-danger btn-sm" onclick="deleteQuiz(${q.id}, '${escHtml(q.title)}')">🗑</button>
                  </div>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) { el.innerHTML = `<p class="text-muted">${err.message}</p>`; }
}

async function loadAdminUsers() {
  const el = document.getElementById('admin-user-list');
  el.innerHTML = '<p class="text-muted">Loading...</p>';
  try {
    const users = await get('/admin/users');
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Username</th><th>Email</th><th>Role</th><th>Attempts</th><th>Avg Score</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>
            ${users.map(u => `
              <tr>
                <td><strong>${escHtml(u.username)}</strong></td>
                <td>${escHtml(u.email)}</td>
                <td><span class="badge ${u.role==='admin'?'badge-purple':'badge-blue'}">${u.role}</span></td>
                <td>${u.total_attempts}</td>
                <td>${u.avg_score !== null ? u.avg_score + '%' : '—'}</td>
                <td><span class="badge ${u.is_active?'badge-green':'badge-red'}">${u.is_active?'Active':'Disabled'}</span></td>
                <td>
                  ${u.role !== 'admin' ? `<button class="btn btn-secondary btn-sm" onclick="toggleUser(${u.id})">${u.is_active?'Disable':'Enable'}</button>` : '—'}
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) { el.innerHTML = `<p class="text-muted">${err.message}</p>`; }
}

async function loadAdminResults() {
  const el = document.getElementById('admin-results-list');
  el.innerHTML = '<p class="text-muted">Loading...</p>';
  try {
    const results = await get('/admin/results');
    el.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead><tr><th>User</th><th>Quiz</th><th>Score</th><th>Correct</th><th>Status</th><th>Time</th><th>Date</th></tr></thead>
          <tbody>
            ${results.map(r => `
              <tr>
                <td>${escHtml(r.username)}</td>
                <td>${escHtml(r.quiz_title)}</td>
                <td>${parseFloat(r.percentage).toFixed(1)}%</td>
                <td>${r.correct_answers}/${r.total_questions}</td>
                <td><span class="badge ${r.passed?'badge-green':'badge-red'}">${r.passed?'Passed':'Failed'}</span></td>
                <td>${Math.floor(r.time_taken_secs/60)}:${(r.time_taken_secs%60).toString().padStart(2,'0')}</td>
                <td>${new Date(r.completed_at).toLocaleString()}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  } catch (err) { el.innerHTML = `<p class="text-muted">${err.message}</p>`; }
}

function showAdminTab(tab) {
  document.querySelectorAll('.admin-tab-content').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.admin-tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(`admin-tab-${tab}`).classList.remove('hidden');
  document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
  if (tab === 'quizzes') loadAdminQuizzes();
  else if (tab === 'users') loadAdminUsers();
  else if (tab === 'results') loadAdminResults();
  else if (tab === 'dashboard') loadAdminDashboard();
}

// ── Quiz create/edit modal ─────────────────────────────────────────────────────
async function openCreateQuizModal() {
  if (!adminCategories.length) {
    const cats = await get('/admin/categories');
    adminCategories = cats;
  }
  document.getElementById('modal-title').textContent = '➕ Create Quiz';
  document.getElementById('modal-body').innerHTML = quizFormHTML(null);
  openModal();
}

async function editQuiz(quizId) {
  try {
    const quiz = await get(`/admin/quizzes/${quizId}/full`);
    if (!adminCategories.length) adminCategories = await get('/admin/categories');
    document.getElementById('modal-title').textContent = '✏️ Edit Quiz';
    document.getElementById('modal-body').innerHTML = quizFormHTML(quiz);
    openModal();
  } catch (err) { toast(err.message, 'error'); }
}

function quizFormHTML(quiz) {
  const catOpts = adminCategories.map(c =>
    `<option value="${c.id}" ${quiz?.category_id==c.id?'selected':''}>${escHtml(c.name)}</option>`
  ).join('');
  return `
    <div class="form-group">
      <label>Title *</label>
      <input id="qf-title" type="text" value="${escHtml(quiz?.title||'')}" placeholder="Quiz title">
    </div>
    <div class="form-group">
      <label>Description</label>
      <textarea id="qf-desc" rows="2">${escHtml(quiz?.description||'')}</textarea>
    </div>
    <div class="form-group">
      <label>Category *</label>
      <select id="qf-cat">${catOpts}</select>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
      <div class="form-group">
        <label>Time Limit (seconds) *</label>
        <input id="qf-time" type="number" value="${quiz?.time_limit_secs||300}" min="30" max="7200">
      </div>
      <div class="form-group">
        <label>Pass % *</label>
        <input id="qf-pass" type="number" value="${quiz?.pass_percent||60}" min="1" max="100">
      </div>
    </div>
    <div class="form-group">
      <label>Max Attempts</label>
      <input id="qf-attempts" type="number" value="${quiz?.max_attempts||3}" min="1" max="10">
    </div>
    <div style="display:flex;gap:1rem;margin-bottom:1rem">
      <label style="display:flex;align-items:center;gap:0.5rem;color:var(--text)">
        <input type="checkbox" id="qf-published" ${quiz?.is_published?'checked':''}> Published
      </label>
      <label style="display:flex;align-items:center;gap:0.5rem;color:var(--text)">
        <input type="checkbox" id="qf-shuffleq" ${quiz?.shuffle_q!==false?'checked':''}> Shuffle Questions
      </label>
      <label style="display:flex;align-items:center;gap:0.5rem;color:var(--text)">
        <input type="checkbox" id="qf-shuffleopt" ${quiz?.shuffle_opts!==false?'checked':''}> Shuffle Options
      </label>
    </div>
    <button class="btn btn-primary btn-full" onclick="${quiz ? `saveQuiz(${quiz.id})` : 'createQuiz()'}">
      ${quiz ? '💾 Save Changes' : '➕ Create Quiz'}
    </button>`;
}

async function createQuiz() {
  const body = getQuizFormData();
  if (!body) return;
  try {
    const res = await post('/admin/quizzes', body);
    toast('Quiz created!', 'success');
    closeModal();
    loadAdminQuizzes();
  } catch (err) { toast(err.message, 'error'); }
}

async function saveQuiz(id) {
  const body = getQuizFormData();
  if (!body) return;
  try {
    await put(`/admin/quizzes/${id}`, body);
    toast('Quiz updated!', 'success');
    closeModal();
    loadAdminQuizzes();
  } catch (err) { toast(err.message, 'error'); }
}

function getQuizFormData() {
  const title = document.getElementById('qf-title').value.trim();
  if (!title) { toast('Title is required', 'error'); return null; }
  return {
    title,
    description:     document.getElementById('qf-desc').value.trim(),
    category_id:     parseInt(document.getElementById('qf-cat').value),
    time_limit_secs: parseInt(document.getElementById('qf-time').value),
    pass_percent:    parseInt(document.getElementById('qf-pass').value),
    max_attempts:    parseInt(document.getElementById('qf-attempts').value),
    is_published:    document.getElementById('qf-published').checked,
    shuffle_q:       document.getElementById('qf-shuffleq').checked,
    shuffle_opts:    document.getElementById('qf-shuffleopt').checked,
  };
}

async function deleteQuiz(id, title) {
  if (!confirm(`Delete quiz "${title}"? This cannot be undone.`)) return;
  try {
    await del(`/admin/quizzes/${id}`);
    toast('Quiz deleted', 'success');
    loadAdminQuizzes();
  } catch (err) { toast(err.message, 'error'); }
}

// ── Question management ────────────────────────────────────────────────────────
let currentQuizForQ = null;
async function manageQuestions(quizId) {
  try {
    const quiz = await get(`/admin/quizzes/${quizId}/full`);
    currentQuizForQ = quiz;
    document.getElementById('modal-title').textContent = `❓ Questions: ${quiz.title}`;
    renderQuestionsModal(quiz);
    openModal();
  } catch (err) { toast(err.message, 'error'); }
}

function renderQuestionsModal(quiz) {
  const letters = 'ABCDE';
  document.getElementById('modal-body').innerHTML = `
    <div style="margin-bottom:1rem">
      ${quiz.questions.map((q, qi) => `
        <div class="card mb-1" style="padding:1rem">
          <div style="display:flex;justify-content:space-between;align-items:flex-start">
            <div>
              <div class="question-num">Q${qi+1} · ${q.question_type} · ${q.points}pt</div>
              <div style="font-weight:500;margin-bottom:0.5rem">${escHtml(q.question_text)}</div>
              ${q.options.map((o, i) => `
                <div style="font-size:0.85rem;color:${o.is_correct?'var(--success)':'var(--muted)'}">
                  ${o.is_correct?'✅':'○'} ${letters[i]}: ${escHtml(o.option_text)}
                </div>`).join('')}
            </div>
            <button class="btn btn-danger btn-sm" onclick="deleteQuestion(${q.id})">🗑</button>
          </div>
        </div>`).join('')}
    </div>
    <hr style="border-color:var(--border);margin-bottom:1rem">
    <h3 class="mb-2">Add Question</h3>
    ${addQuestionFormHTML()}`;
}

function addQuestionFormHTML() {
  return `
    <div class="form-group">
      <label>Question Text *</label>
      <textarea id="nq-text" rows="2" placeholder="Enter your question..."></textarea>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:1rem">
      <div class="form-group">
        <label>Type</label>
        <select id="nq-type" onchange="toggleTrueFalse()">
          <option value="mcq">Multiple Choice</option>
          <option value="true_false">True / False</option>
        </select>
      </div>
      <div class="form-group">
        <label>Points</label>
        <input id="nq-points" type="number" value="1" min="1" max="10">
      </div>
    </div>
    <div class="form-group">
      <label>Explanation (optional)</label>
      <input id="nq-explain" type="text" placeholder="Shown after quiz...">
    </div>
    <div id="options-container">
      ${[0,1,2,3].map(i => optionRowHTML(i)).join('')}
    </div>
    <button class="btn btn-primary btn-full mt-2" onclick="submitNewQuestion()">➕ Add Question</button>`;
}

function optionRowHTML(i, val='', correct=false) {
  const labels = ['A','B','C','D'];
  return `
    <div class="form-group" style="display:flex;gap:0.5rem;align-items:center">
      <span style="width:24px;font-weight:700;color:var(--muted)">${labels[i]}</span>
      <input type="text" id="opt-text-${i}" value="${escHtml(val)}" placeholder="Option ${labels[i]}" style="flex:1">
      <label style="display:flex;align-items:center;gap:0.3rem;white-space:nowrap;color:var(--text)">
        <input type="checkbox" id="opt-correct-${i}" ${correct?'checked':''}> Correct
      </label>
    </div>`;
}

function toggleTrueFalse() {
  const type = document.getElementById('nq-type').value;
  const container = document.getElementById('options-container');
  if (type === 'true_false') {
    container.innerHTML = optionRowHTML(0,'True',false) + optionRowHTML(1,'False',false);
  } else {
    container.innerHTML = [0,1,2,3].map(i => optionRowHTML(i)).join('');
  }
}

async function submitNewQuestion() {
  const type = document.getElementById('nq-type').value;
  const count = type === 'true_false' ? 2 : 4;
  const options = [];
  for (let i = 0; i < count; i++) {
    const text = document.getElementById(`opt-text-${i}`)?.value.trim();
    const correct = document.getElementById(`opt-correct-${i}`)?.checked;
    if (text) options.push({ option_text: text, is_correct: correct });
  }
  const body = {
    question_text:  document.getElementById('nq-text').value.trim(),
    question_type:  type,
    points:         parseInt(document.getElementById('nq-points').value),
    explanation:    document.getElementById('nq-explain').value.trim(),
    options,
  };
  if (!body.question_text) { toast('Question text required', 'error'); return; }
  if (!options.some(o => o.is_correct)) { toast('Mark at least one correct answer', 'error'); return; }

  try {
    await post(`/admin/quizzes/${currentQuizForQ.id}/questions`, body);
    toast('Question added!', 'success');
    const updated = await get(`/admin/quizzes/${currentQuizForQ.id}/full`);
    currentQuizForQ = updated;
    document.getElementById('modal-title').textContent = `❓ Questions: ${updated.title}`;
    renderQuestionsModal(updated);
  } catch (err) { toast(err.message, 'error'); }
}

async function deleteQuestion(qId) {
  if (!confirm('Delete this question?')) return;
  try {
    await del(`/admin/questions/${qId}`);
    toast('Question deleted', 'success');
    const updated = await get(`/admin/quizzes/${currentQuizForQ.id}/full`);
    currentQuizForQ = updated;
    renderQuestionsModal(updated);
  } catch (err) { toast(err.message, 'error'); }
}

async function toggleUser(userId) {
  try {
    await req('PATCH', `/admin/users/${userId}/toggle`);
    toast('User status updated', 'success');
    loadAdminUsers();
  } catch (err) { toast(err.message, 'error'); }
}
