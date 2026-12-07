# CivicTrack

CivicTrack is a full-stack civic issue reporting and complaint tracking web application built with Flask, SQLite, JWT authentication (`PyJWT`), and a responsive single-page frontend (`HTML`, `CSS`, `Vanilla JavaScript`).

Citizens can register, log in, submit civic complaints across core municipal categories with photo evidence, and monitor resolution progress through an interactive dashboard and activity timeline. Administrators can review all submitted complaints, inspect uploaded photo evidence, update complaint statuses with remarks, delete records, and export CSV reports.

---

## Tech Stack

- **Backend:** Python, Flask, PyJWT (`HS256`, 24-hour token expiry), Werkzeug (`generate_password_hash`, `check_password_hash`, `secure_filename`)
- **Database:** SQLite (`civictrack.db`, automatically initialized on startup via `init_db()`)
- **Frontend:** Single-page application (`templates/index.html`, `static/css/styles.css`, `static/js/script.js`)
- **Typography:** Google Fonts (`Bebas Neue`, `DM Sans`, `JetBrains Mono`)

---

## Core Features

### 1. Role-Based Authentication
- **Citizen Registration & Login:** Citizens register via `POST /api/auth/register` and sign in via `POST /api/auth/login`.
- **Registration Validation:** Client-side email checks validate domain structure and block disposable/temporary domains, while the backend enforces unique usernames/emails, minimum 3-character usernames, and minimum 4-character passwords.
- **Persistent Sessions:** JWT tokens are stored in `localStorage` (`civictrack_token`) and verified automatically on page load via `GET /api/auth/me`.
- **Admin Access Control:** Administrative routes are protected by the `@admin_required` decorator.

### 2. Home Overview & Live Public Metrics
- Displays aggregate complaint totals (`Total Reports`, `In Progress`, `Resolved`) fetched from `GET /api/stats/public` without exposing user information.
- Provides guarded navigation shortcuts to file a complaint or view the tracking dashboard.

### 3. Complaint Submission & Evidence Upload
- **Categories:** `road` (Road & Potholes), `garbage` (Garbage & Sanitation), `water` (Water & Drainage), and `electricity` (Electricity & Lighting).
- **Tracking IDs:** Sequential unique tracking IDs generated in `CP-YYYY-NNNN` format.
- **Image Evidence:** Optional drag-and-drop or file-picker upload (`png`, `jpg`, `jpeg`, `webp`, `gif`, up to `10 MB`) with instant preview before submission.
- **Category Analytics:** Vertical bar chart showing complaint distribution across categories.

### 4. Citizen Dashboard
- **Summary Cards:** Real-time counts for Total Complaints (with today's count), Pending, In Progress, and Resolved issues.
- **Filtering & Search:** Filter chips by status or category plus live search across tracking ID, numeric ID, title, and location.
- **Complaint Detail Modal:** Clicking any row opens a modal displaying the tracking ID, status badge, category, location, description, progress bar, uploaded photo evidence (with fullscreen viewer), and chronological activity timeline converted to local browser time.

### 5. Administrator Panel
- **Complaint Queue:** View all citizen complaints with horizontal scrolling on narrow viewports.
- **Status Management:** Update complaint status (`pending` -> `10%`, `in-progress` -> `50%`, `resolved` -> `100%`) with optional remarks recorded in the timeline.
- **Evidence Inspection:** View submitted complaint photos inline and click to enlarge fullscreen.
- **Bulk Actions & Export:** Delete single complaints, bulk-delete selected rows via checkboxes, and export records as a CSV file (`civictrack-report-YYYY-MM-DD.csv`).

### 6. Desktop & Mobile Responsiveness
- Responsive CSS breakpoints at `900px` and `600px` adapt the navigation bar, hero section, stats bar, submission form grid, category selector, dashboard metric cards, filter/search bar, horizontally scrollable tables (`.table-scroll`), admin action controls, login/register view, and toast notifications across desktop, tablet, and phone screens.

---

## Project Structure

```text
civictrack/
|-- app.py                  # Flask server, SQLite database setup, JWT auth, and REST API routes
|-- requirements.txt        # Python dependencies (flask, PyJWT, werkzeug)
|-- README.md               # Project documentation
|-- civictrack.db           # SQLite database file (created automatically on first run)
|-- templates/
|   `-- index.html          # Single-page application HTML layout
`-- static/
    |-- css/
    |   `-- styles.css      # Dark theme styling and desktop/mobile responsive rules
    |-- js/
    |   `-- script.js       # Frontend state management, API calls, modals, and charts
    `-- uploads/            # Directory for uploaded complaint evidence images
```

---

## Database Schema

`init_db()` creates three tables in `civictrack.db`:

1. **`users`**
   - `id`, `username` (unique), `email` (unique), `password` (Werkzeug hash), `role` (`citizen` or `admin`), `created_at`
2. **`complaints`**
   - `id`, `tracking_id` (unique), `user_id` (FK -> `users.id`), `category`, `title`, `description`, `location`, `status`, `progress`, `image_path`, `created_at`, `updated_at`
3. **`timeline_events`**
   - `id`, `complaint_id` (FK -> `complaints.id` with `ON DELETE CASCADE`), `action`, `actor`, `dot` (`amber`, `purple`, `green`), `created_at`

---

## Setup and Run

1. Install Python dependencies:

```bash
pip install -r requirements.txt
```

2. Optional environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `SECRET_KEY` | `civictrack-super-secret-key-2024` | Secret key used to sign JWT tokens (override in production) |
| `HOST` | `127.0.0.1` | Host interface bound by Flask |
| `PORT` | `5000` | Port listened on by Flask |
| `FLASK_DEBUG` | `true` | Enable/disable Flask debug mode (`true` or `false`) |

3. Start the server:

```bash
python app.py
```

4. Open `http://127.0.0.1:5000` in your browser.

---

## Default Admin Account

`init_db()` automatically seeds one default administrator account if `harsh` does not exist:

- **Username:** `harsh`
- **Email:** `harsh@civictrack.admin`
- **Password:** `1234`
- **Role:** `admin`

Update or replace this account before any public deployment.

---

## API Reference

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Serves the main SPA (`templates/index.html`) |
| `GET` | `/api/health` | Public | Returns service health status and UTC ISO timestamp |
| `POST` | `/api/auth/register` | Public | Registers a `citizen` account and returns a JWT |
| `POST` | `/api/auth/login` | Public | Authenticates `citizen` or `admin` user and returns a JWT |
| `GET` | `/api/auth/me` | Bearer JWT | Returns current authenticated user details |
| `GET` | `/api/users` | Admin JWT | Lists all registered users |
| `DELETE` | `/api/users/<id>` | Admin JWT | Deletes a non-admin user |
| `POST` | `/api/complaints` | Bearer JWT | Creates a new complaint and initial timeline event |
| `GET` | `/api/complaints` | Bearer JWT | Lists own complaints (citizen) or all complaints (admin); supports `status`, `category`, `search` query params |
| `GET` | `/api/complaints/<id>` | Bearer JWT | Returns single complaint details with timeline (owner or admin) |
| `PATCH` | `/api/complaints/<id>/status` | Admin JWT | Updates status (`pending`, `in-progress`, `resolved`), progress, and timeline remarks |
| `DELETE` | `/api/complaints/<id>` | Admin JWT | Deletes a complaint and its timeline events |
| `POST` | `/api/complaints/<id>/upload` | Bearer JWT | Uploads evidence image (`image` form field) for a complaint |
| `GET` | `/uploads/<filename>` | Public | Serves uploaded evidence image files |
| `GET` | `/api/stats/public` | Public | Returns aggregate counts (`total`, `pending`, `in_progress`, `resolved`) |
| `GET` | `/api/stats/overview` | Bearer JWT | Returns complaint counts including `today` scoped by role |
| `GET` | `/api/stats/categories` | Bearer JWT | Returns per-category counts (`road`, `garbage`, `water`, `electricity`) scoped by role |
