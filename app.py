"""
CivicTrack - Flask Backend
Database: SQLite (civictrack.db)
Auth: JWT tokens via PyJWT
Password hashing: Werkzeug
"""

import os
import sqlite3
import jwt
import json
from datetime import datetime, timedelta, timezone
from functools import wraps
from flask import Flask, request, jsonify, g, send_from_directory, render_template
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.utils import secure_filename



# ─────────────────────────────────────────────
# App Config
# ─────────────────────────────────────────────
BASE_DIR = os.path.dirname(__file__)

app = Flask(
    __name__,
    static_folder=os.path.join(BASE_DIR, 'static'),
    template_folder=os.path.join(BASE_DIR, 'templates'),
)
app.config['SECRET_KEY']         = os.environ.get('SECRET_KEY', 'civictrack-super-secret-key-2024')
app.config['DATABASE']           = os.path.join(BASE_DIR, 'civictrack.db')
app.config['UPLOAD_FOLDER']      = os.path.join(BASE_DIR, 'static', 'uploads')
app.config['MAX_CONTENT_LENGTH'] = 10 * 1024 * 1024  # 10 MB
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'webp', 'gif'}
JWT_EXPIRY_HOURS = 24

# Ensure required directories exist
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs(os.path.join(BASE_DIR, 'static', 'css'), exist_ok=True)
os.makedirs(os.path.join(BASE_DIR, 'static', 'js'), exist_ok=True)
os.makedirs(os.path.join(BASE_DIR, 'templates'), exist_ok=True)

# ─────────────────────────────────────────────
# CORS — allow frontend requests
# ─────────────────────────────────────────────
@app.after_request
def add_cors(response):
    response.headers['Access-Control-Allow-Origin']  = '*'
    response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization'
    response.headers['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS'
    return response

@app.route('/', defaults={'path': ''}, methods=['OPTIONS'])
@app.route('/<path:path>', methods=['OPTIONS'])
def options_handler(path):
    return jsonify({}), 200

# ─────────────────────────────────────────────
# Database helpers
# ─────────────────────────────────────────────
def get_db():
    if 'db' not in g:
        g.db = sqlite3.connect(
            app.config['DATABASE'],
            detect_types=sqlite3.PARSE_DECLTYPES
        )
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close_db(e=None):
    db = g.pop('db', None)
    if db: db.close()

def query(sql, args=(), one=False):
    cur = get_db().execute(sql, args)
    rv  = cur.fetchall()
    return (rv[0] if rv else None) if one else rv

def mutate(sql, args=()):
    db  = get_db()
    cur = db.execute(sql, args)
    db.commit()
    return cur.lastrowid

# ─────────────────────────────────────────────
# Schema — create tables if they don't exist
# ─────────────────────────────────────────────
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT    NOT NULL UNIQUE,
    email       TEXT    NOT NULL UNIQUE,
    password    TEXT    NOT NULL,
    role        TEXT    NOT NULL DEFAULT 'citizen',   -- 'citizen' | 'admin'
    created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS complaints (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    tracking_id  TEXT    NOT NULL UNIQUE,
    user_id      INTEGER NOT NULL REFERENCES users(id),
    category     TEXT    NOT NULL,
    title        TEXT    NOT NULL,
    description  TEXT    NOT NULL,
    location     TEXT    NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'pending',
    progress     INTEGER NOT NULL DEFAULT 0,
    image_path   TEXT,
    created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS timeline_events (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    action       TEXT    NOT NULL,
    actor        TEXT    NOT NULL DEFAULT 'system',
    dot          TEXT    NOT NULL DEFAULT 'amber',
    created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);
"""

def init_db():
    with app.app_context():
        db = get_db()
        db.executescript(SCHEMA)
        db.commit()

        # ── Seed default admin: harsh / 1234 ──
        existing = query("SELECT id FROM users WHERE username = ?", ('harsh',), one=True)
        if not existing:
            mutate(
                "INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, ?)",
                ('harsh', 'harsh@civictrack.admin', generate_password_hash('1234'), 'admin')
            )
            print("✅  Default admin created  →  username: harsh  |  password: 1234")
        else:
            print("ℹ️   Admin 'harsh' already exists — skipping seed.")

# Always initialise DB on import (required for WSGI / gunicorn)
init_db()

# ─────────────────────────────────────────────
# JWT helpers
# ─────────────────────────────────────────────
def create_token(user_id, username, role):
    payload = {
        'user_id':  user_id,
        'username': username,
        'role':     role,
        'exp':      datetime.now(timezone.utc) + timedelta(hours=JWT_EXPIRY_HOURS)
    }
    return jwt.encode(payload, app.config['SECRET_KEY'], algorithm='HS256')

def decode_token(token):
    return jwt.decode(token, app.config['SECRET_KEY'], algorithms=['HS256'])

def token_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        auth  = request.headers.get('Authorization', '')
        if auth.startswith('Bearer '):
            token = auth.split(' ')[1]
        if not token:
            return jsonify({'error': 'Token missing'}), 401
        try:
            g.current_user = decode_token(token)
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Token expired — please log in again'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'error': 'Invalid token'}), 401
        return f(*args, **kwargs)
    return decorated

def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = None
        auth  = request.headers.get('Authorization', '')
        if auth.startswith('Bearer '):
            token = auth.split(' ')[1]
        if not token:
            return jsonify({'error': 'Token missing'}), 401
        try:
            g.current_user = decode_token(token)
        except jwt.ExpiredSignatureError:
            return jsonify({'error': 'Token expired — please log in again'}), 401
        except jwt.InvalidTokenError:
            return jsonify({'error': 'Invalid token'}), 401
        if g.current_user.get('role') != 'admin':
            return jsonify({'error': 'Admin access required'}), 403
        return f(*args, **kwargs)
    return decorated

# ─────────────────────────────────────────────
# Utility
# ─────────────────────────────────────────────
def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def get_json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}

def row_to_dict(row):
    return dict(row) if row else None

def fmt_time(dt_str):
    """Return ISO UTC string so the browser can convert to local time."""
    try:
        dt = datetime.strptime(dt_str, '%Y-%m-%d %H:%M:%S')
        # Append Z so browser knows it's UTC
        return dt.strftime('%Y-%m-%dT%H:%M:%SZ')
    except:
        return dt_str

def generate_tracking_id():
    row = query("SELECT MAX(id) as max_id FROM complaints", one=True)
    n   = (row['max_id'] if row and row['max_id'] else 0) + 1
    return f"CP-{datetime.now().year}-{str(n).zfill(4)}"

# ─────────────────────────────────────────────
# ── ROUTES ───────────────────────────────────
# ─────────────────────────────────────────────

# ── Frontend serving ──
@app.route('/')
def index():
    """Serve the main SPA (index.html from templates/)."""
    return render_template('index.html')

@app.route('/static/css/<path:filename>')
def serve_css(filename):
    return send_from_directory(os.path.join(BASE_DIR, 'static', 'css'), filename)

@app.route('/static/js/<path:filename>')
def serve_js(filename):
    return send_from_directory(os.path.join(BASE_DIR, 'static', 'js'), filename)

# ── Health check ──
@app.route('/api/health')
def health():
    return jsonify({'status': 'ok', 'time': datetime.now(timezone.utc).isoformat()})

# ═══════════════════════════════════════════
# AUTH ROUTES
# ═══════════════════════════════════════════

@app.route('/api/auth/register', methods=['POST'])
def register():
    """Register a new citizen account."""
    data = get_json_body()
    username = (data.get('username') or '').strip()
    email    = (data.get('email')    or '').strip().lower()
    password = (data.get('password') or '').strip()

    if not username or not email or not password:
        return jsonify({'error': 'username, email and password are required'}), 400
    if len(password) < 4:
        return jsonify({'error': 'Password must be at least 4 characters'}), 400
    if len(username) < 3:
        return jsonify({'error': 'Username must be at least 3 characters'}), 400

    # Check duplicates
    if query("SELECT id FROM users WHERE username = ?", (username,), one=True):
        return jsonify({'error': 'Username already taken'}), 409
    if query("SELECT id FROM users WHERE email = ?", (email,), one=True):
        return jsonify({'error': 'Email already registered'}), 409

    pw_hash = generate_password_hash(password)
    user_id = mutate(
        "INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, 'citizen')",
        (username, email, pw_hash)
    )

    token = create_token(user_id, username, 'citizen')
    return jsonify({
        'message': f'Welcome to CivicTrack, {username}!',
        'token':   token,
        'user': {
            'id':       user_id,
            'username': username,
            'email':    email,
            'role':     'citizen'
        }
    }), 201


@app.route('/api/auth/login', methods=['POST'])
def login():
    """Login for both citizens and admins."""
    data     = get_json_body()
    username = (data.get('username') or '').strip()
    password = (data.get('password') or '').strip()
    role     = (data.get('role')     or 'citizen').strip()   # 'citizen' | 'admin'

    if not username or not password:
        return jsonify({'error': 'Username and password required'}), 400

    user = query("SELECT * FROM users WHERE username = ?", (username,), one=True)
    if not user:
        return jsonify({'error': 'Invalid username or password'}), 401
    if not check_password_hash(user['password'], password):
        return jsonify({'error': 'Invalid username or password'}), 401
    if user['role'] != role:
        return jsonify({'error': f'This account is not registered as {role}'}), 403

    token = create_token(user['id'], user['username'], user['role'])
    return jsonify({
        'message': f'Welcome back, {user["username"]}!',
        'token':   token,
        'user': {
            'id':       user['id'],
            'username': user['username'],
            'email':    user['email'],
            'role':     user['role']
        }
    })


@app.route('/api/auth/me', methods=['GET'])
@token_required
def me():
    """Return current logged-in user info."""
    u = g.current_user
    user = query("SELECT id, username, email, role, created_at FROM users WHERE id = ?",
                 (u['user_id'],), one=True)
    if not user:
        return jsonify({'error': 'User not found'}), 404
    return jsonify(row_to_dict(user))


# ═══════════════════════════════════════════
# USER MANAGEMENT (Admin only)
# ═══════════════════════════════════════════

@app.route('/api/users', methods=['GET'])
@admin_required
def get_all_users():
    """List all registered users (admin only)."""
    users = query("SELECT id, username, email, role, created_at FROM users ORDER BY created_at DESC")
    return jsonify([row_to_dict(u) for u in users])


@app.route('/api/users/<int:user_id>', methods=['DELETE'])
@admin_required
def delete_user(user_id):
    """Delete a user account (admin only)."""
    user = query("SELECT id, role FROM users WHERE id = ?", (user_id,), one=True)
    if not user:
        return jsonify({'error': 'User not found'}), 404
    if user['role'] == 'admin':
        return jsonify({'error': 'Cannot delete admin accounts'}), 403
    mutate("DELETE FROM users WHERE id = ?", (user_id,))
    return jsonify({'message': f'User #{user_id} deleted'})


# ═══════════════════════════════════════════
# COMPLAINTS ROUTES
# ═══════════════════════════════════════════

@app.route('/api/complaints', methods=['POST'])
@token_required
def submit_complaint():
    """Submit a new complaint (citizens only)."""
    data        = get_json_body()
    category    = (data.get('category')    or '').strip()
    title       = (data.get('title')       or '').strip()
    description = (data.get('description') or '').strip()
    location    = (data.get('location')    or '').strip()

    if not all([category, title, description, location]):
        return jsonify({'error': 'category, title, description and location are required'}), 400

    valid_cats = {'road', 'garbage', 'water', 'electricity'}
    if category not in valid_cats:
        return jsonify({'error': f'category must be one of: {", ".join(valid_cats)}'}), 400

    user_id     = g.current_user['user_id']
    tracking_id = generate_tracking_id()

    comp_id = mutate(
        """INSERT INTO complaints
           (tracking_id, user_id, category, title, description, location, status, progress)
           VALUES (?, ?, ?, ?, ?, ?, 'pending', 0)""",
        (tracking_id, user_id, category, title, description, location)
    )

    # Auto-add first timeline entry
    mutate(
        "INSERT INTO timeline_events (complaint_id, action, actor, dot) VALUES (?, ?, ?, ?)",
        (comp_id, 'Complaint submitted by citizen', g.current_user['username'], 'amber')
    )

    return jsonify({
        'message':     'Complaint submitted successfully!',
        'tracking_id': tracking_id,
        'id':          comp_id
    }), 201


@app.route('/api/complaints', methods=['GET'])
@token_required
def get_complaints():
    """
    Admin  → all complaints.
    Citizen → only their own.
    Supports ?status=&category=&search= filters.
    """
    u        = g.current_user
    status   = request.args.get('status')
    category = request.args.get('category')
    search   = request.args.get('search', '').strip()

    sql  = """SELECT c.*, u.username
              FROM complaints c
              JOIN users u ON u.id = c.user_id
              WHERE 1=1 """
    args = []

    if u['role'] != 'admin':
        sql += " AND c.user_id = ? "; args.append(u['user_id'])
    if status:
        sql += " AND c.status = ? ";   args.append(status)
    if category:
        sql += " AND c.category = ? "; args.append(category)
    if search:
        sql += " AND (c.tracking_id LIKE ? OR c.title LIKE ? OR c.location LIKE ?)"
        args += [f'%{search}%', f'%{search}%', f'%{search}%']

    sql += " ORDER BY c.created_at DESC"
    rows = query(sql, args)
    return jsonify([row_to_dict(r) for r in rows])


@app.route('/api/complaints/<int:comp_id>', methods=['GET'])
@token_required
def get_complaint(comp_id):
    """Get a single complaint with its full timeline."""
    u    = g.current_user
    comp = query("SELECT c.*, u.username FROM complaints c JOIN users u ON u.id = c.user_id WHERE c.id = ?",
                 (comp_id,), one=True)
    if not comp:
        return jsonify({'error': 'Complaint not found'}), 404
    if u['role'] != 'admin' and comp['user_id'] != u['user_id']:
        return jsonify({'error': 'Access denied'}), 403

    timeline = query(
        "SELECT * FROM timeline_events WHERE complaint_id = ? ORDER BY created_at ASC",
        (comp_id,)
    )

    result = row_to_dict(comp)
    result['timeline'] = [
        {**row_to_dict(t), 'time': fmt_time(t['created_at'])}
        for t in timeline
    ]
    return jsonify(result)


@app.route('/api/complaints/<int:comp_id>/status', methods=['PATCH'])
@admin_required
def update_complaint_status(comp_id):
    """Update complaint status (admin only)."""
    data       = get_json_body()
    new_status = (data.get('status') or '').strip()
    remarks    = (data.get('remarks') or '').strip()

    valid_statuses = {'pending', 'in-progress', 'resolved'}
    if new_status not in valid_statuses:
        return jsonify({'error': f'status must be one of: {", ".join(valid_statuses)}'}), 400

    comp = query("SELECT id FROM complaints WHERE id = ?", (comp_id,), one=True)
    if not comp:
        return jsonify({'error': 'Complaint not found'}), 404

    progress_map = {'pending': 10, 'in-progress': 50, 'resolved': 100}
    progress     = progress_map[new_status]

    mutate(
        "UPDATE complaints SET status = ?, progress = ?, updated_at = datetime('now') WHERE id = ?",
        (new_status, progress, comp_id)
    )

    # Timeline entry
    label_map = {
        'pending':     'Status reset to Pending',
        'in-progress': 'Status updated to In Progress',
        'resolved':    'Issue marked as Resolved ✅'
    }
    dot_map = {'pending': 'amber', 'in-progress': 'purple', 'resolved': 'green'}
    action  = label_map[new_status]
    if remarks:
        action += f' — {remarks}'

    mutate(
        "INSERT INTO timeline_events (complaint_id, action, actor, dot) VALUES (?, ?, ?, ?)",
        (comp_id, action, g.current_user['username'], dot_map[new_status])
    )

    return jsonify({'message': 'Status updated', 'status': new_status, 'progress': progress})


@app.route('/api/complaints/<int:comp_id>', methods=['DELETE'])
@admin_required
def delete_complaint(comp_id):
    """Delete a complaint and its timeline (admin only)."""
    comp = query("SELECT tracking_id FROM complaints WHERE id = ?", (comp_id,), one=True)
    if not comp:
        return jsonify({'error': 'Complaint not found'}), 404
    mutate("DELETE FROM timeline_events WHERE complaint_id = ?", (comp_id,))
    mutate("DELETE FROM complaints WHERE id = ?", (comp_id,))
    return jsonify({'message': f'Complaint {comp["tracking_id"]} deleted'})


# ═══════════════════════════════════════════
# IMAGE UPLOAD
# ═══════════════════════════════════════════

@app.route('/api/complaints/<int:comp_id>/upload', methods=['POST'])
@token_required
def upload_image(comp_id):
    """Upload photo evidence for a complaint."""
    comp = query("SELECT id, user_id FROM complaints WHERE id = ?", (comp_id,), one=True)
    if not comp:
        return jsonify({'error': 'Complaint not found'}), 404
    if g.current_user['role'] != 'admin' and comp['user_id'] != g.current_user['user_id']:
        return jsonify({'error': 'Access denied'}), 403

    if 'image' not in request.files:
        return jsonify({'error': 'No image file provided'}), 400
    file = request.files['image']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    if not allowed_file(file.filename):
        return jsonify({'error': 'File type not allowed'}), 400

    filename = secure_filename(f"comp_{comp_id}_{file.filename}")
    filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
    file.save(filepath)

    mutate("UPDATE complaints SET image_path = ? WHERE id = ?", (filename, comp_id))
    return jsonify({'message': 'Image uploaded', 'filename': filename,
                    'url': f'/uploads/{filename}'})


@app.route('/uploads/<filename>')
def serve_upload(filename):
    """Serve uploaded images — /uploads/ avoids conflict with Flask's built-in /static/ handler."""
    response = send_from_directory(app.config['UPLOAD_FOLDER'], filename)
    response.headers['Access-Control-Allow-Origin'] = '*'
    return response


# ═══════════════════════════════════════════
# STATS / DASHBOARD
# ═══════════════════════════════════════════

@app.route('/api/stats/public', methods=['GET'])
def stats_public():
    """Public aggregate counts for the landing page (no PII)."""
    total    = query("SELECT COUNT(*) as n FROM complaints", one=True)['n']
    pending  = query("SELECT COUNT(*) as n FROM complaints WHERE status='pending'", one=True)['n']
    progress = query("SELECT COUNT(*) as n FROM complaints WHERE status='in-progress'", one=True)['n']
    resolved = query("SELECT COUNT(*) as n FROM complaints WHERE status='resolved'", one=True)['n']
    return jsonify({
        'total': total, 'pending': pending,
        'in_progress': progress, 'resolved': resolved
    })

@app.route('/api/stats/overview', methods=['GET'])
@token_required
def stats_overview():
    """Dashboard summary counts."""
    u = g.current_user
    base = "FROM complaints" + (" WHERE user_id = ?" if u['role'] != 'admin' else "")
    uid  = (u['user_id'],) if u['role'] != 'admin' else ()

    total    = query(f"SELECT COUNT(*) as n {base}", uid, one=True)['n']
    pending  = query(f"SELECT COUNT(*) as n {base}{' AND' if uid else ' WHERE'} status='pending'",   uid, one=True)['n']
    progress = query(f"SELECT COUNT(*) as n {base}{' AND' if uid else ' WHERE'} status='in-progress'", uid, one=True)['n']
    resolved = query(f"SELECT COUNT(*) as n {base}{' AND' if uid else ' WHERE'} status='resolved'",  uid, one=True)['n']
    today    = query(f"SELECT COUNT(*) as n {base}{' AND' if uid else ' WHERE'} date(created_at)=date('now')", uid, one=True)['n']

    return jsonify({
        'total': total, 'pending': pending,
        'in_progress': progress, 'resolved': resolved, 'today': today
    })


@app.route('/api/stats/categories', methods=['GET'])
@token_required
def stats_categories():
    """Complaint counts per category."""
    u    = g.current_user
    args = (u['user_id'],) if u['role'] != 'admin' else ()
    where = "WHERE user_id = ?" if args else ""
    rows = query(
        f"SELECT category, COUNT(*) as count FROM complaints {where} GROUP BY category", args
    )
    result = {'road': 0, 'garbage': 0, 'water': 0, 'electricity': 0}
    for r in rows:
        result[r['category']] = r['count']
    return jsonify(result)


# ─────────────────────────────────────────────
# Run
# ─────────────────────────────────────────────
if __name__ == '__main__':
    print("Endpoints:")
    print("    POST  /api/auth/register")
    print("    POST  /api/auth/login")
    print("    GET   /api/auth/me")
    print("    GET   /api/complaints")
    print("    POST  /api/complaints")
    print("    PATCH /api/complaints/<id>/status")
    print("    GET   /api/stats/public")
    print("    GET   /api/stats/overview")
    print("    GET   /api/stats/categories\n")
    host = os.environ.get('HOST', '127.0.0.1')
    port = int(os.environ.get('PORT', 5000))
    debug = os.environ.get('FLASK_DEBUG', 'true').lower() in ('1', 'true', 'yes')
    print(f"CivicTrack API running at http://{host}:{port}")
    app.run(host=host, port=port, debug=debug)
