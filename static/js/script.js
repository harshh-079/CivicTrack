// ── CONFIG ──────────────────────────────────────────────────────────────────
const API = '/api';

// ── STATE ────────────────────────────────────────────────────────────────────
let complaints    = [];
let currentFilter = 'all';
let currentSearch = '';
let isLoggedIn    = false;
let currentUser   = null;
let authToken     = localStorage.getItem('civictrack_token') || null;
let pageHistory   = [];
let currentPage   = 'home';
let currentRole   = 'citizen';
let selectedComplaintId = null;

const catMap    = { road:{icon:'🕳',label:'Road',cls:'road'}, garbage:{icon:'🗑',label:'Garbage',cls:'garbage'}, water:{icon:'💧',label:'Water',cls:'water'}, electricity:{icon:'⚡',label:'Electricity',cls:'electricity'} };
const statusMap = { pending:{label:'PENDING',cls:'pending'}, 'in-progress':{label:'IN PROGRESS',cls:'in-progress'}, resolved:{label:'RESOLVED',cls:'resolved'} };

// ── API HELPER ───────────────────────────────────────────────────────────────
async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (authToken) opts.headers['Authorization'] = 'Bearer ' + authToken;
  if (body) opts.body = JSON.stringify(body);
  const res  = await fetch(API + path, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'API error');
  return data;
}

// ── AUTH TAB SWITCHER ────────────────────────────────────────────────────────
function switchAuthTab(tab) {
  const isSignin = tab === 'signin';
  document.getElementById('panel-signin').style.display   = isSignin ? 'block' : 'none';
  document.getElementById('panel-register').style.display = isSignin ? 'none'  : 'block';
}

// ── RESET LOGIN PAGE ─────────────────────────────────────────────────────────
function resetLoginPage() {
  const panelSignin   = document.getElementById('panel-signin');
  const panelRegister = document.getElementById('panel-register');
  if (panelSignin)   panelSignin.style.display   = 'block';
  if (panelRegister) panelRegister.style.display = 'none';
  document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
  const citizenBtn = document.querySelector('.role-btn');
  if (citizenBtn) citizenBtn.classList.add('active');
  const u = document.getElementById('loginUsername');
  const p = document.getElementById('loginPassword');
  if (u) { u.value = ''; u.placeholder = 'Enter your username'; }
  if (p) p.value = '';
}

// ── LOGIN ────────────────────────────────────────────────────────────────────
async function handleLogin() {
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value.trim();
  if (!username || !password) { showToast('Missing Fields', 'Please enter username and password.', '⚠️'); return; }
  const role = document.querySelector('.role-btn.active').textContent.includes('Admin') ? 'admin' : 'citizen';
  const btn  = document.getElementById('loginBtn');
  btn.textContent = '⏳ Signing in...';
  btn.disabled    = true;
  try {
    const data = await api('POST', '/auth/login', { username, password, role });
    authToken   = data.token;
    currentUser = data.user;
    isLoggedIn  = true;
    localStorage.setItem('civictrack_token', authToken);
    applyLoggedInUI(currentUser);
    pageHistory = [];
    if (role === 'admin') { showPage('admin'); showToast('Welcome, ' + username + '!', 'Logged in as Administrator', '🛡'); }
    else                  { showPage('home');  showToast('Welcome back, ' + username + '!', 'You are now signed in.', '👤'); }
  } catch(e) {
    showToast('Login Failed', e.message, '❌');
  } finally {
    btn.textContent = '🔐 Sign In';
    btn.disabled    = false;
  }
}

// ── REGISTER ─────────────────────────────────────────────────────────────────
// ── EMAIL VALIDATION ─────────────────────────────────────────────────────────
const ALLOWED_DOMAINS = [
  'gmail.com','yahoo.com','outlook.com','hotmail.com','live.com','msn.com',
  'icloud.com','me.com','mac.com','protonmail.com','proton.me','zoho.com',
  'aol.com','yandex.com','mail.com','gmx.com','fastmail.com','tutanota.com',
  'yahoo.co.uk','hotmail.co.uk','googlemail.com','btinternet.com','sky.com',
  'virginmedia.com','talktalk.net','ntlworld.com','blueyonder.co.uk',
  'yahoo.in','rediffmail.com','sify.com','indiatimes.com','indimail.com',
  'tutanota.me','yandex.ru','mail.ru','hey.com','pm.me',
];
const ALLOWED_TLDS = ['.com','.co.uk','.in','.me'];
const TEMP_DOMAINS = new Set([
  'mailinator.com','guerrillamail.com','guerrillamail.net','guerrillamail.org',
  'guerrillamail.biz','guerrillamail.de','guerrillamail.info','grr.la',
  'sharklasers.com','spam4.me','trashmail.com','trashmail.me','trashmail.net',
  'trashmail.org','trashmail.at','trashmail.io','trashmail.xyz','yopmail.com',
  'yopmail.fr','10minutemail.com','10minutemail.net','10minutemail.org',
  '10minutemail.de','10minutemail.info','10minemail.com','tempmail.com',
  'tempmail.net','tempmail.org','temp-mail.org','temp-mail.io','tempinbox.com',
  'throwam.com','throwaway.email','throwawaymailclub.com','getnada.com',
  'dispostable.com','mailnull.com','spamgourmet.com','maildrop.cc',
  'discard.email','fakeinbox.com','inboxbear.com','anonbox.net',
  'filzmail.com','harakirimail.com','mailnesia.com','mailtemp.info',
  'mailinator.net','mailinator.org','mailinator.gq','mailinator2.com',
  'guerillamail.biz','guerillamail.com','guerillamail.de','guerillamail.info',
  'guerillamail.net','guerillamail.org','guerrillamailblock.com',
  'trashdevil.com','trashdevil.de','trash-mail.at','jetable.com',
  'jetable.fr.nf','jetable.net','jetable.org','fakeinbox.cf','fakeinbox.ga',
  'fakeinbox.info','fakeinbox.ml','fakeinbox.net','fakeinbox.tk',
  'fakemail.fr','mailexpire.com','spamgob.com','spamhole.com','spamify.com',
  'spamspot.com','spambog.com','spambog.de','spambog.ru','spamfree.eu',
  'mailcatch.com','mailfall.com','mailtome.de','mailzilla.com','mailzilla.org',
  'tempalias.com','tempe-mail.com','tempemail.com','tempinbox.co.uk',
  'tempr.email','tmail.com','tmails.net','binkmail.com','bobmail.info',
  'devnullmail.com','dumpmail.de','dumpyemail.com','easytrashmail.com',
  'enterto.com','ephemail.net','etranquil.com','etranquil.net','etranquil.org',
  'explodemail.com','eyepaste.com','fleckens.hu','fudgerub.com',
  'getairmail.com','getmail.info','getmails.eu','getonemail.com',
  'hailmail.net','hatespam.org','hmamail.com','ieatspam.eu','ieatspam.info',
  'ignoremail.com','imails.in','inboxclean.com','inboxclean.org',
  'inoutmail.eu','inoutmail.info','inoutmail.net','inoutmail.de',
  'jnxjn.com','junkmail.ga','junkmail.gq','kasmail.com','killmail.com',
  'killmail.net','klassmaster.com','kurzepost.de','mail2rss.org','mail4trash.com',
  'mailbucket.org','mailcat.biz','mailf5.com','mailfreeonline.com',
  'mailin8r.com','mailinater.com','mailincubator.com','mailme.ir','mailme.lv',
  'mailme24.com','mailmetrash.com','mailmoat.com','mailnew.com','mailpick.biz',
  'mailrock.biz','mailscrap.com','mailshell.com','mailslapping.com',
  'mailspeed.ru','mailtemporary.com','mailthunder.ml','mailtothis.com',
  'makemetheking.com','mbx.cc','mt2014.com','mt2015.com','mytrashmail.com',
  'objectmail.com','odaymail.com','oneoffemail.com','pookmail.com',
  'proxymail.eu','rejectmail.com','sendspamhere.com','spamavert.com',
  'spamfree24.org','spamhereplease.com','spamtroll.net','supergreatmail.com',
  'suremail.info','techemail.com','tittbit.in','throwam.net','tinoza.org',
  'truckmail.com','turual.com','uggsrock.com','unkmail.com','uroid.com',
  'vomoto.com','walala.org','whyspam.me','wilemail.com','wmail.cf',
  'xagloo.co','xagloo.com','xemaps.com','xents.com','xmaily.com','xoxy.net',
  'yapped.net','yepmail.net','yuurok.com','z1p.biz','zehnminuten.de',
  'zehnminutenmail.de','zippymail.info','zoemail.net','zomg.info',
  'chammy.info','dfgh.net','digitalsanctuary.com','dingbone.com',
  'disposableaddress.com','disposableinbox.com','dispose.it',
  'discardmail.com','discardmail.de','dodgeit.com','dodgemail.de',
  'dontreg.com','dontsendmespam.de','drdrb.com','drdrb.net','dudmail.com',
  'e4ward.com','egosearchtest.com','einrot.com','einrot.de','emailias.com',
  'emailigo.com','emailinfive.com','emailismy.com','emailmiser.com',
  'emailsensei.com','emailtemporario.com.br','emailto.de','emailwarden.com',
  'emailx.at.hm','emailxfer.com','emeil.in','emeil.ir','emz.net',
  'evopo.com','fakemailz.com','lortemail.dk','lr78.com','lukop.dk',
  'm21.cc','mail.by','mail333.com','mailde.de','mailde.info','mailguard.me',
]);

function validateEmail(email) {
  const emailRegex = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(email)) return { valid: false, reason: 'Invalid email format.' };
  const domain = email.toLowerCase().split('@')[1];
  if (TEMP_DOMAINS.has(domain)) return { valid: false, reason: 'Temporary or disposable emails are not allowed.' };
  const hasAllowedTLD = ALLOWED_TLDS.some(tld => domain.endsWith(tld));
  if (!hasAllowedTLD) return { valid: false, reason: 'Only .com, .co.uk, .in, or .me email domains are accepted.' };
  if (!ALLOWED_DOMAINS.includes(domain)) return { valid: false, reason: 'Please use a genuine provider like Gmail, Outlook, Yahoo, iCloud or ProtonMail.' };
  return { valid: true };
}

function onEmailInput(input) {
  const email = input.value.trim();
  const hint  = document.getElementById('emailHint');
  if (!hint) return;
  if (!email) { hint.textContent = ''; return; }
  const r = validateEmail(email);
  hint.textContent = r.valid ? '\u2705 Email looks good!' : '\u26a0\ufe0f ' + r.reason;
  hint.style.color = r.valid ? 'var(--green)' : 'var(--red)';
}

async function handleRegister() {
  const username = document.getElementById('regUsername').value.trim();
  const email    = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPassword').value.trim();
  const confirm  = document.getElementById('regConfirm').value.trim();
  if (!username || !email || !password || !confirm) { showToast('Missing Fields', 'Please fill in all fields.', '⚠️'); return; }
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) { showToast('Invalid Email', emailCheck.reason, '⚠️'); return; }
  if (password !== confirm) { showToast('Password Mismatch', 'Passwords do not match.', '⚠️'); return; }
  if (password.length < 4)  { showToast('Weak Password', 'Min 4 characters required.', '⚠️'); return; }
  if (username.length < 3)  { showToast('Short Username', 'Min 3 characters required.', '⚠️'); return; }
  const btn = document.getElementById('registerBtn');
  btn.textContent = '⏳ Creating account...';
  btn.disabled    = true;
  try {
    await api('POST', '/auth/register', { username, email, password });
    ['regUsername','regEmail','regPassword','regConfirm'].forEach(id => { const el = document.getElementById(id); if(el) el.value=''; });
    switchAuthTab('signin');
    showToast('Account Created! 🎉', 'Please log in with your new account, ' + username + '!', '✅');
  } catch(e) {
    showToast('Registration Failed', e.message, '❌');
  } finally {
    btn.textContent = '🚀 Create Account';
    btn.disabled    = false;
  }
}

// ── LOGOUT ───────────────────────────────────────────────────────────────────
function handleLogout() {
  authToken = null; currentUser = null; isLoggedIn = false; complaints = [];
  localStorage.removeItem('civictrack_token');
  document.getElementById('user-info').style.display = 'none';
  const authBtn = document.getElementById('auth-btn');
  authBtn.textContent = '🔐 Login';
  authBtn.style.background = 'var(--amber)';
  authBtn.style.color = '#000';
  authBtn.style.border = 'none';
  authBtn.onclick = () => { resetLoginPage(); showPage('login'); };
  pageHistory = []; currentPage = 'home';
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-home').classList.add('active');
  document.getElementById('backBtn').style.display = 'none';
  resetLoginPage();
  loadPublicStats();
  showToast('Logged Out', 'You have been signed out.', '🚪');
}

function applyLoggedInUI(user) {
  document.getElementById('username-display').textContent = '👤 ' + user.username;
  document.getElementById('role-display').textContent = user.role === 'admin' ? '🛡 Administrator' : '🏙 Citizen';
  document.getElementById('user-info').style.display = 'flex';
  const authBtn = document.getElementById('auth-btn');
  authBtn.textContent = '🚪 Logout';
  authBtn.style.background = 'transparent';
  authBtn.style.color = 'var(--red)';
  authBtn.style.border = '1px solid rgba(239,68,68,0.4)';
  authBtn.onclick = handleLogout;
}

// ── AUTO-LOGIN ────────────────────────────────────────────────────────────────
async function tryAutoLogin() {
  if (!authToken) return;
  try {
    const user  = await api('GET', '/auth/me');
    currentUser = user;
    isLoggedIn  = true;
    applyLoggedInUI(user);
  } catch(e) {
    localStorage.removeItem('civictrack_token');
    authToken = null;
  }
}

// ── SUBMIT COMPLAINT ──────────────────────────────────────────────────────────
async function submitComplaint() {
  const title    = document.getElementById('complaintTitle').value.trim();
  const desc     = document.getElementById('description').value.trim();
  const location = document.getElementById('location').value.trim();
  if (!title || !desc || !location) { showToast('Missing Fields', 'Please fill in all required fields.', '⚠️'); return; }
  const catEl = document.querySelector('input[name="category"]:checked');
  if (!catEl) { showToast('No Category', 'Please select a category.', '⚠️'); return; }
  try {
    const data = await api('POST', '/complaints', { category: catEl.value, title, description: desc, location });

    // ── Upload image if one was selected ──
    let image_path = null;
    const fileInput = document.querySelector('#uploadZone input[type="file"]');
    if (fileInput && fileInput.files[0]) {
      const formData = new FormData();
      formData.append('image', fileInput.files[0]);
      const uploadRes = await fetch(API + '/complaints/' + data.id + '/upload', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + authToken },
        body: formData
      });
      if (uploadRes.ok) {
        const uploadData = await uploadRes.json();
        image_path = uploadData.filename;
      }
      fileInput.value = '';
    }

    complaints.unshift({ id: data.id, tracking_id: data.tracking_id, category: catEl.value, title, description: desc, location, status: 'pending', progress: 0, date: 'Today', image_path,
      timeline: [{ dot:'amber', action:'Complaint submitted by citizen', time: new Date().toISOString() }]
    });
    document.getElementById('complaintTitle').value = '';
    document.getElementById('description').value    = '';
    document.getElementById('location').value       = '';
    document.getElementById('imagePreview').style.display = 'none';
    showToast('Complaint Submitted!', 'Tracking ID: #' + data.tracking_id, '✅');
    updateCategoryChart(); updateOverviewChart(); loadPublicStats();
  } catch(e) { showToast('Submit Failed', e.message, '❌'); }
}


// ── LOAD COMPLAINTS ───────────────────────────────────────────────────────────
async function loadComplaints() {
  if (!isLoggedIn) return;
  try {
    const data = await api('GET', '/complaints');
    complaints  = data.map(c => ({ ...c, date: c.created_at ? c.created_at.split(' ')[0] : 'Today' }));
    renderTable(complaints, 'complaintTableBody');
    renderTable(complaints, 'adminTableBody');
    updateOverviewChart(); updateCategoryChart();
    const tc = document.getElementById('tableCount');
    if (tc) tc.textContent = complaints.length + ' complaints';
  } catch(e) { console.error('Failed to load complaints:', e); }
}

// ── RENDER TABLE ──────────────────────────────────────────────────────────────
function renderTable(data, tableId) {
  const tbody   = document.getElementById(tableId);
  if (!tbody) return;
  const colspan = 7;
  if (!data.length) {
    tbody.innerHTML = '<tr><td colspan="' + colspan + '" style="text-align:center;padding:40px;color:var(--muted);font-size:13px;">No complaints found.</td></tr>';
    if (tableId === 'adminTableBody') { const ac = document.getElementById('adminTableCount'); if (ac) ac.textContent = '0 total'; }
    return;
  }
  tbody.innerHTML = data.map(c => {
    const cat = catMap[c.category]  || { icon:'?', label: c.category, cls:'road' };
    const st  = statusMap[c.status] || { label: c.status, cls:'pending' };
    const progressColor = c.status === 'resolved' ? 'var(--green)' : c.status === 'in-progress' ? '#8b5cf6' : 'var(--amber)';
    const tid = c.tracking_id || c.id;
    const isSelected = String(c.id) === String(selectedComplaintId);
    const rowBg = isSelected ? 'background:rgba(245,158,11,0.06);' : '';
    if (tableId === 'complaintTableBody') {
      return '<tr style="' + rowBg + '" onclick="openComplaintDetail(' + c.id + ')">' +
        '<td class="td-id">#' + tid + '</td>' +
        '<td><span class="cat-badge ' + cat.cls + '">' + cat.icon + ' ' + cat.label + '</span></td>' +
        '<td style="max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + c.title + '</td>' +
        '<td class="td-location">' + c.location + '</td>' +
        '<td><span class="status-badge ' + st.cls + '">' + st.label + '</span></td>' +
        '<td><div class="progress-mini" style="width:80px;height:5px;"><div class="progress-fill" style="width:' + c.progress + '%;background:' + progressColor + ';"></div></div></td>' +
        '<td class="td-date">' + (c.date || 'Today') + '</td></tr>';
    } else {
      return '<tr style="cursor:pointer;' + rowBg + '" id="row-' + c.id + '" onclick="selectAdmin(' + c.id + ')">' +
        '<td onclick="event.stopPropagation()"><input type="checkbox" class="admin-chk row-chk" data-id="' + c.id + '"></td>' +
        '<td class="td-id">#' + tid + '</td>' +
        '<td><span class="cat-badge ' + cat.cls + '">' + cat.icon + ' ' + cat.label + '</span></td>' +
        '<td style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;">' + c.title + '</td>' +
        '<td class="td-location">' + c.location + '</td>' +
        '<td><span class="status-badge ' + st.cls + '">' + st.label + '</span></td>' +
        '<td><button onclick="event.stopPropagation();deleteComplaint(' + c.id + ')" style="background:rgba(239,68,68,0.1);color:var(--red);border:1px solid rgba(239,68,68,0.2);border-radius:6px;padding:4px 10px;font-size:11px;cursor:pointer;">Delete</button></td></tr>';
    }
  }).join('');
  if (tableId === 'adminTableBody') { const ac = document.getElementById('adminTableCount'); if (ac) ac.textContent = complaints.length + ' total'; }
}

// ── FILTER / SEARCH ───────────────────────────────────────────────────────────
function getFiltered() {
  return complaints.filter(c => {
    const matchFilter = currentFilter === 'all' || c.status === currentFilter || c.category === currentFilter;
    const matchSearch = !currentSearch ||
      (c.tracking_id && c.tracking_id.toLowerCase().includes(currentSearch)) ||
      (c.id && String(c.id).includes(currentSearch)) ||
      c.location.toLowerCase().includes(currentSearch) ||
      c.title.toLowerCase().includes(currentSearch);
    return matchFilter && matchSearch;
  });
}

function filterComplaints(filter, btn) {
  currentFilter = filter;
  document.querySelectorAll('.filter-chips .chip').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  const filtered = getFiltered();
  renderTable(filtered, 'complaintTableBody');
  document.getElementById('tableCount').textContent = filtered.length + ' complaints';
}

function searchComplaints(val) {
  currentSearch = val.toLowerCase();
  const filtered = getFiltered();
  renderTable(filtered, 'complaintTableBody');
  document.getElementById('tableCount').textContent = filtered.length + ' complaints';
}

// ── SELECT ADMIN ROW ──────────────────────────────────────────────────────────
async function selectAdmin(id) {
  selectedComplaintId = id;
  const c = complaints.find(cp => String(cp.id) === String(id));
  if (!c) return;
  document.getElementById('selectedId').textContent = '#' + (c.tracking_id || c.id);
  document.getElementById('selectedComplaintTitle').textContent = c.title;
  // Highlight row
  document.querySelectorAll('#adminTableBody tr').forEach(r => r.style.background = '');
  const row = document.getElementById('row-' + id);
  if (row) row.style.background = 'rgba(245,158,11,0.06)';
  try {
    const detail = await api('GET', '/complaints/' + id);
    c.timeline   = detail.timeline;
    c.image_path = detail.image_path;
    renderTimeline(c);
    showEvidenceImage(detail.image_path);
  } catch(e) {
    renderTimeline(c);
    showEvidenceImage(c.image_path);
  }
}

// ── EVIDENCE IMAGE ────────────────────────────────────────────────────────────
function getImageBase() {
  // Derive the server base (e.g. http://127.0.0.1:5000) from the API constant
  try { return new URL(API).origin; } catch(e) { return ''; }
}

function showEvidenceImage(imagePath) {
  const sec   = document.getElementById('evidenceSection');
  const noSec = document.getElementById('noEvidenceSection');
  const img   = document.getElementById('evidenceImg');
  const msgEl = document.getElementById('noEvidenceMsg');
  // Reset message in case a previous load showed an error
  if (msgEl) msgEl.textContent = 'No image submitted for this complaint.';
  if (imagePath) {
    const src = getImageBase() + '/uploads/' + imagePath;
    img.src = src;
    img.onerror = () => {
      // Fallback: try the Flask built-in static path
      img.onerror = () => {
        sec.style.display   = 'none';
        noSec.style.display = 'block';
        const msgEl = document.getElementById('noEvidenceMsg');
        if (msgEl) msgEl.textContent = 'Image could not be loaded. File may be missing on server.';
      };
      img.src = getImageBase() + '/static/uploads/' + imagePath;
    };
    sec.style.display   = 'block';
    noSec.style.display = 'none';
  } else {
    sec.style.display   = 'none';
    noSec.style.display = 'block';
  }
}

function openImageFullscreen(src) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.92);z-index:9999;display:flex;align-items:center;justify-content:center;cursor:zoom-out;';
  const img = document.createElement('img');
  img.src = src;
  img.style.cssText = 'max-width:90vw;max-height:90vh;border-radius:10px;object-fit:contain;box-shadow:0 0 60px rgba(0,0,0,0.8);';
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕';
  closeBtn.style.cssText = 'position:absolute;top:20px;right:24px;background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#fff;font-size:20px;width:40px;height:40px;border-radius:50%;cursor:pointer;';
  closeBtn.onclick = () => overlay.remove();
  overlay.appendChild(img);
  overlay.appendChild(closeBtn);
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };
  document.body.appendChild(overlay);
}

// ── TIMELINE ──────────────────────────────────────────────────────────────────
function localTime(raw) {
  if (!raw) return '';
  try {
    var d = new Date(raw);
    if (isNaN(d.getTime())) return raw;
    return d.toLocaleString('en-US', {
      month:'short', day:'numeric', year:'numeric',
      hour:'2-digit', minute:'2-digit', hour12:true
    });
  } catch(e) { return raw; }
}

function renderTimeline(c) {
  const tl = document.getElementById('activityTimeline');
  if (!tl) return;
  const dotCls = { amber:'amber', purple:'purple', green:'green' };
  if (!c.timeline || !c.timeline.length) {
    tl.innerHTML = '<div style="color:var(--muted);font-size:13px;padding:12px 0;">No activity yet.</div>';
    return;
  }
  tl.innerHTML = c.timeline.map((entry, i) => {
    const isLast  = i === c.timeline.length - 1;
    const cls     = dotCls[entry.dot] || 'amber';
    const rawTime = entry.time || entry.created_at || '';
    const display = localTime(rawTime) || rawTime;
    return '<div class="tl-item"' + (isLast ? ' style="padding-bottom:0"' : '') + '>' +
      '<div class="tl-dot ' + cls + '"></div>' +
      '<div class="tl-content">' +
        '<div class="tl-action">' + entry.action + '</div>' +
        '<div class="tl-time">' + display + '</div>' +
      '</div></div>';
  }).join('');
}

// ── UPDATE STATUS ─────────────────────────────────────────────────────────────
async function updateStatus() {
  const selectedStatus = document.querySelector('input[name="newStatus"]:checked');
  const selectedIdEl   = document.getElementById('selectedId');
  if (!selectedStatus || !selectedIdEl || !selectedComplaintId) { showToast('No Selection', 'Please click a complaint row first.', '⚠️'); return; }
  const c = complaints.find(cp => String(cp.id) === String(selectedComplaintId));
  if (!c) { showToast('Error', 'Complaint not found.', '⚠️'); return; }
  const remarksEl = document.getElementById('adminRemarks');
  const remarks   = remarksEl ? remarksEl.value.trim() : '';
  try {
    await api('PATCH', '/complaints/' + c.id + '/status', { status: selectedStatus.value, remarks });
    c.status   = selectedStatus.value;
    c.progress = selectedStatus.value === 'resolved' ? 100 : selectedStatus.value === 'in-progress' ? 50 : 10;
    const now    = new Date();
    const timeStr = now.toISOString(); // ISO UTC — localTime() converts to browser timezone
    const dotMap  = { pending:'amber', 'in-progress':'purple', resolved:'green' };
    const lblMap  = { pending:'Status reset to Pending', 'in-progress':'Status updated to In Progress', resolved:'Issue marked as Resolved ✅' };
    if (!c.timeline) c.timeline = [];
    const entryAction = remarks ? (lblMap[selectedStatus.value] + ' - ' + remarks) : lblMap[selectedStatus.value];
    c.timeline.push({ dot: dotMap[selectedStatus.value], action: entryAction, time: timeStr });
    if (remarksEl) remarksEl.value = '';
    renderTimeline(c);
    renderTable(complaints, 'adminTableBody');
    renderTable(complaints, 'complaintTableBody');
    updateOverviewChart(); updateCategoryChart();
    const tc = document.getElementById('tableCount');
    if (tc) tc.textContent = getFiltered().length + ' complaints';
    showToast('Status Updated!', 'Complaint status has been updated.', '⚡');
  } catch(e) { showToast('Update Failed', e.message, '❌'); }
}

// ── DELETE SINGLE ─────────────────────────────────────────────────────────────
async function deleteComplaint(id) {
  try {
    await api('DELETE', '/complaints/' + id);
    const idx = complaints.findIndex(c => String(c.id) === String(id));
    if (idx > -1) complaints.splice(idx, 1);
    if (String(selectedComplaintId) === String(id)) {
      selectedComplaintId = null;
      document.getElementById('selectedComplaintTitle').textContent = '';
      document.getElementById('activityTimeline').innerHTML = '<div style="color:var(--muted);font-size:13px;padding:12px 0;">Select a complaint to view its timeline.</div>';
      const sec = document.getElementById('evidenceSection'); if(sec) sec.style.display='none';
      const noSec = document.getElementById('noEvidenceSection'); if(noSec) noSec.style.display='none';
    }
    renderTable(complaints, 'adminTableBody');
    renderTable(complaints, 'complaintTableBody');
    updateOverviewChart(); updateCategoryChart();
    const tc = document.getElementById('tableCount');
    if (tc) tc.textContent = getFiltered().length + ' complaints';
    showToast('Deleted', 'Complaint removed.', '🗑');
  } catch(e) { showToast('Delete Failed', e.message, '❌'); }
}

// ── DELETE SELECTED ───────────────────────────────────────────────────────────
function toggleSelectAll(chk) {
  document.querySelectorAll('.row-chk').forEach(c => c.checked = chk.checked);
}

async function deleteSelected() {
  const checked = [...document.querySelectorAll('.row-chk:checked')];
  if (!checked.length) { showToast('No Selection', 'Check at least one complaint to delete.', '⚠️'); return; }
  if (!confirm('Delete ' + checked.length + ' selected complaint(s)? This cannot be undone.')) return;
  let deleted = 0;
  for (const chk of checked) {
    try {
      await api('DELETE', '/complaints/' + chk.dataset.id);
      const idx = complaints.findIndex(c => String(c.id) === String(chk.dataset.id));
      if (idx > -1) complaints.splice(idx, 1);
      deleted++;
    } catch(e) { console.error('Failed to delete', chk.dataset.id, e); }
  }
  const sa = document.getElementById('selectAllChk');
  if (sa) sa.checked = false;
  selectedComplaintId = null;
  renderTable(complaints, 'adminTableBody');
  renderTable(complaints, 'complaintTableBody');
  updateOverviewChart(); updateCategoryChart();
  const tc = document.getElementById('tableCount');
  if (tc) tc.textContent = getFiltered().length + ' complaints';
  showToast('Deleted', deleted + ' complaint(s) removed.', '🗑');
}

// ── EXPORT REPORT ─────────────────────────────────────────────────────────────
function exportReport() {
  if (!complaints.length) { showToast('No Data', 'No complaints to export.', '⚠️'); return; }
  const headers = ['ID','Tracking ID','Category','Title','Location','Status','Progress','Date'];
  const escape  = v => '"' + String(v || '').replace(/"/g, '""') + '"';
  const rows    = complaints.map(c => [
    c.id, escape(c.tracking_id || c.id), escape(c.category),
    escape(c.title), escape(c.location), escape(c.status),
    c.progress + '%', escape(c.created_at ? c.created_at.split(' ')[0] : c.date || 'Today')
  ].join(','));
  const csv  = headers.join(',') + '\n' + rows.join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = 'civictrack-report-' + new Date().toISOString().split('T')[0] + '.csv';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Exported!', complaints.length + ' complaints saved as CSV.', '📤');
}

// ── CHARTS ────────────────────────────────────────────────────────────────────
async function loadPublicStats() {
  try {
    const s = await api('GET', '/stats/public');
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('home-stat-total', s.total ?? 0);
    set('home-stat-progress', s.in_progress ?? 0);
    set('home-stat-resolved', s.resolved ?? 0);
  } catch(e) {
    console.warn('Public stats unavailable:', e.message);
  }
}

function updateOverviewChart() {
  const total    = complaints.length;
  const pending  = complaints.filter(c => c.status === 'pending').length;
  const progress = complaints.filter(c => c.status === 'in-progress').length;
  const resolved = complaints.filter(c => c.status === 'resolved').length;
  const today    = complaints.filter(c => c.date === 'Today' || (c.created_at && c.created_at.startsWith(new Date().toISOString().split('T')[0]))).length;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('dash-total', total); set('dash-pending', pending);
  set('dash-progress', progress); set('dash-resolved', resolved);
  set('dash-today', '+' + today + ' today');
  if (currentUser && currentUser.role === 'admin') {
    set('home-stat-total', total); set('home-stat-progress', progress); set('home-stat-resolved', resolved);
  }
  const tc = document.getElementById('tableCount');
  if (tc) tc.textContent = complaints.length + ' complaints';
}

function updateCategoryChart() {
  const counts = { road:0, garbage:0, water:0, electricity:0 };
  complaints.forEach(c => { if (counts[c.category] !== undefined) counts[c.category]++; });
  const maxCount = Math.max(...Object.values(counts), 1);
  ['road','garbage','water','electricity'].forEach(cat => {
    const bar = document.getElementById('bar-' + cat);
    const cnt = document.getElementById('count-' + cat);
    if (bar) bar.style.height = ((counts[cat] / maxCount) * 100) + '%';
    if (cnt) cnt.textContent  = counts[cat];
  });
}

// ── NAVIGATION ────────────────────────────────────────────────────────────────
function showPage(page) {
  if (page !== currentPage) pageHistory.push(currentPage);
  currentPage = page;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + page).classList.add('active');
  const historyWithoutLogin = pageHistory.filter(p => p !== 'login');
  const shouldShow = pageHistory.length > 0 && !(isLoggedIn && page === 'home') && !(isLoggedIn && historyWithoutLogin.length === 0);
  document.getElementById('backBtn').style.display = shouldShow ? 'flex' : 'none';
  if (page === 'dashboard') { loadComplaints(); }
  if (page === 'admin')     { loadComplaints(); }
  if (page === 'home')      { loadPublicStats(); }
}

function goBack() {
  if (!pageHistory.length) return;
  let prev = pageHistory.pop();
  while (isLoggedIn && prev === 'login' && pageHistory.length > 0) prev = pageHistory.pop();
  if (isLoggedIn && prev === 'login') { prev = 'home'; pageHistory = []; }
  currentPage = prev;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + prev).classList.add('active');
  const historyWithoutLogin = pageHistory.filter(p => p !== 'login');
  const shouldShow = pageHistory.length > 0 && !(isLoggedIn && prev === 'home') && !(isLoggedIn && historyWithoutLogin.length === 0);
  document.getElementById('backBtn').style.display = shouldShow ? 'flex' : 'none';
  if (prev === 'dashboard') { loadComplaints(); }
  if (prev === 'admin')     { loadComplaints(); }
  if (prev === 'home')      { loadPublicStats(); }
}

function guardedNav(page) {
  if (!isLoggedIn) { showToast('Login Required', 'Please login to access this page.', '🔐'); resetLoginPage(); showPage('login'); return; }
  showPage(page);
}

// ── MISC ──────────────────────────────────────────────────────────────────────
let savedCredentials = { citizen: { username:'', password:'' }, admin: { username:'', password:'' } };

function switchRole(role, btn) {
  savedCredentials[currentRole].username = document.getElementById('loginUsername').value;
  savedCredentials[currentRole].password = document.getElementById('loginPassword').value;
  document.querySelectorAll('.role-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  currentRole = role;
  document.getElementById('loginUsername').value = '';
  document.getElementById('loginPassword').value = '';
  document.getElementById('loginUsername').placeholder = role === 'admin' ? 'Admin username' : 'Enter your username';
}

function selectStatus(el) {
  document.querySelectorAll('.status-option').forEach(o => o.classList.remove('selected'));
  el.classList.add('selected');
}

function previewImage(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    const img = document.getElementById('imagePreview');
    img.src = e.target.result;
    img.style.display = 'block';
  };
  reader.readAsDataURL(file);
}

function showToast(title, sub, icon) {
  document.getElementById('toast-title').textContent = title;
  document.getElementById('toast-sub').textContent   = sub;
  document.querySelector('.toast-icon').textContent   = icon;
  const toast = document.getElementById('toast');
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3500);
}

function openComplaintDetail(id) {
  const c = complaints.find(cp => String(cp.id) === String(id));
  if (!c) return;

  // Remove any existing modal
  const existing = document.getElementById('complaintDetailModal');
  if (existing) existing.remove();

  const statusColors = { pending: 'var(--amber)', 'in-progress': '#8b5cf6', resolved: 'var(--green)' };
  const statusLabels = { pending: '⏳ PENDING', 'in-progress': '🔧 IN PROGRESS', resolved: '✅ RESOLVED' };
  const catMap2 = { road:'🕳 Road', garbage:'🗑 Garbage', water:'💧 Water', electricity:'⚡ Electricity' };
  const color = statusColors[c.status] || 'var(--amber)';

  const modal = document.createElement('div');
  modal.id = 'complaintDetailModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.85);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;';
  modal.innerHTML = `
    <div style="background:var(--surface);border:1px solid var(--border);border-radius:16px;max-width:560px;width:100%;padding:32px;position:relative;max-height:90vh;overflow-y:auto;">
      <button onclick="document.getElementById('complaintDetailModal').remove()" style="position:absolute;top:16px;right:16px;background:rgba(255,255,255,0.07);border:1px solid var(--border);color:var(--text);font-size:18px;width:34px;height:34px;border-radius:50%;cursor:pointer;">✕</button>
      <div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:var(--amber);letter-spacing:2px;margin-bottom:8px;">#${c.tracking_id || c.id}</div>
      <h3 style="font-family:'Bebas Neue',sans-serif;font-size:28px;color:white;margin-bottom:16px;">${c.title}</h3>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:20px;">
        <span style="background:${color}22;color:${color};padding:4px 12px;border-radius:6px;font-size:12px;font-weight:600;font-family:'JetBrains Mono',monospace;">${statusLabels[c.status] || c.status}</span>
        <span style="background:var(--bg);border:1px solid var(--border);padding:4px 12px;border-radius:6px;font-size:12px;color:var(--text);">${catMap2[c.category] || c.category}</span>
      </div>
      <div style="margin-bottom:12px;"><span style="font-size:12px;color:var(--muted);">📍 Location</span><div style="margin-top:4px;font-size:14px;">${c.location}</div></div>
      ${c.description ? `<div style="margin-bottom:12px;"><span style="font-size:12px;color:var(--muted);">📝 Description</span><div style="margin-top:4px;font-size:14px;color:var(--text);line-height:1.5;">${c.description}</div></div>` : ''}
      <div style="margin-bottom:16px;"><span style="font-size:12px;color:var(--muted);">📅 Submitted</span><div style="margin-top:4px;font-size:14px;">${c.date || c.created_at || 'Today'}</div></div>
      ${c.image_path ? `
      <div style="margin-bottom:16px;">
        <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">📸 Uploaded Evidence</div>
        <img src="${getImageBase()}/uploads/${c.image_path}" alt="Evidence" style="width:100%;max-height:220px;object-fit:cover;border-radius:10px;border:1px solid var(--border);cursor:pointer;" onclick="openImageFullscreen(this.src)" title="Click to view fullscreen" onerror="this.parentElement.style.display='none'" />
      </div>` : ''}
      <div style="background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:8px 16px;margin-bottom:20px;">
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;font-family:'JetBrains Mono',monospace;">PROGRESS</div>
        <div style="height:6px;background:var(--border);border-radius:3px;overflow:hidden;">
          <div style="height:100%;width:${c.progress || 0}%;background:${color};border-radius:3px;transition:width 0.5s;"></div>
        </div>
        <div style="font-size:11px;color:${color};margin-top:4px;font-family:'JetBrains Mono',monospace;">${c.progress || 0}%</div>
      </div>
      ${c.timeline && c.timeline.length ? `
      <div>
        <div style="font-size:12px;color:var(--muted);font-family:'JetBrains Mono',monospace;letter-spacing:1px;margin-bottom:12px;">ACTIVITY TIMELINE</div>
        <div class="timeline">${c.timeline.map((entry, i) => {
          const dotCols = { amber:'var(--amber)', purple:'#8b5cf6', green:'var(--green)' };
          const dc = dotCols[entry.dot] || 'var(--amber)';
          const isLast = i === c.timeline.length - 1;
          return '<div class="tl-item"' + (isLast ? ' style="padding-bottom:0"' : '') + '>' +
            '<div class="tl-dot" style="background:' + dc + ';box-shadow:0 0 6px ' + dc + ';"></div>' +
            '<div class="tl-content">' +
              '<div class="tl-action">' + entry.action + '</div>' +
              '<div class="tl-time">' + (localTime(entry.time || entry.created_at) || '') + '</div>' +
            '</div></div>';
        }).join('')}</div>
      </div>` : ''}
    </div>`;
  modal.onclick = e => { if (e.target === modal) modal.remove(); };
  document.body.appendChild(modal);

  // Fetch fresh detail from server if logged in
  if (isLoggedIn) {
    api('GET', '/complaints/' + id).then(detail => {
      if (detail.timeline) {
        c.timeline = detail.timeline;
        // Update the timeline section inside the open modal
        const tl = document.querySelector('#complaintDetailModal .timeline');
        if (tl) {
          const dotCols = { amber:'var(--amber)', purple:'#8b5cf6', green:'var(--green)' };
          tl.innerHTML = c.timeline.map((entry, i) => {
            const dc = dotCols[entry.dot] || 'var(--amber)';
            const isLast = i === c.timeline.length - 1;
            return '<div class="tl-item"' + (isLast ? ' style="padding-bottom:0"' : '') + '>' +
              '<div class="tl-dot" style="background:' + dc + ';box-shadow:0 0 6px ' + dc + ';"></div>' +
              '<div class="tl-content">' +
                '<div class="tl-action">' + entry.action + '</div>' +
                '<div class="tl-time">' + (localTime(entry.time || entry.created_at) || '') + '</div>' +
              '</div></div>';
          }).join('');
        }
      }
    }).catch(() => {});
  }
}

// ── INIT ──────────────────────────────────────────────────────────────────────
(async function init() {
  await tryAutoLogin();
  await loadPublicStats();
  renderTable([], 'complaintTableBody');
  renderTable([], 'adminTableBody');
})();