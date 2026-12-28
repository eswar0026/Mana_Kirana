# Mana Kirana — Digital Credit Ledger

A mobile-friendly prototype for a kirana shopkeeper to record customer credit (appu) and payments.

## Features
- Customers with name and optional mobile number, with search
- Credit, payment and partial-payment entries with automatic balances
- Dashboard totals, recent activity and customer history
- Edit, undo and restore entries
- Delete a customer whose balance is zero (also removes their history)
- English, Telugu, Hindi, Tamil, Kannada and Malayalam
- Browser voice entry where supported, with spoken confirmation

## Project layout
```
app.py             Flask app, API and database models
static/            index.html, app.js, style.css
requirements.txt   Python dependencies
gunicorn.conf.py   Production server settings (read automatically)
render.yaml        Render Blueprint (optional)
Procfile           For hosts that use one (Render does not need it)
.python-version    Python version used by Render
```

## Run locally
Needs Python 3.10 or newer.

Windows (PowerShell):
```powershell
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
python app.py
```
macOS/Linux: use `source venv/bin/activate` to activate.

Open http://127.0.0.1:5000. SQLite is used by default and the file is created at `instance/mana_kirana.db`.
Gunicorn does not run on native Windows; use `python app.py` there. Render runs Linux.

## Environment variables
| Name | Needed on Render | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes, to keep data | Postgres or MySQL connection string. Unset means SQLite |
| `APP_PASSWORD` | Strongly advised | Turns on the login prompt |
| `APP_USERNAME` | No (default `shop`) | Login name |
| `FLASK_DEBUG` | No, never in production | `1` enables debug for `python app.py` |

`PORT` and `RENDER` are set by Render. Python's version comes from `.python-version`.

## Deploy: database, GitHub, Render

### 1. Create a persistent database (Neon, free plan)
1. Sign up at https://neon.com and create a project. Choose a region close to your Render region (for India, Singapore).
2. Click **Connect** and copy the connection string (`postgresql://...?sslmode=require`).
3. Keep it private. It contains your password. Tables are created when the app first starts.

### 2. Push to the existing GitHub repository
Clone into a new folder, copy the project files over it, then commit:
```bash
git clone https://github.com/eswar0026/Mana_Kirana.git
# copy everything from the unzipped project into the Mana_Kirana folder, replacing old files
cd Mana_Kirana
git add -A
git status        # must NOT list venv/, instance/, *.db or .env
git commit -m "Prepare Mana Kirana for deployment"
git push origin main
```

### 3. Deploy on Render
1. Sign in at https://render.com with GitHub.
2. **New → Web Service**, then select the `Mana_Kirana` repository.
3. Set:
   - Language: `Python 3`
   - Branch: `main`
   - Region: Singapore
   - Root Directory: leave empty
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `gunicorn app:app`
   - Instance Type: `Free`
4. Add environment variables `DATABASE_URL`, `APP_PASSWORD` (long and unique) and optionally `APP_USERNAME`.
5. Under Advanced, set Health Check Path to `/api/health`.
6. Click **Deploy Web Service**. When it shows *Live*, open the `https://....onrender.com` URL.

Alternative: **New → Blueprint** reads `render.yaml` and asks for the secret values. Set the region in the file or dashboard first if it matters.

Later, `git push` to `main` redeploys automatically.

### 4. Make the GitHub Pages address open the app
GitHub Pages only serves static files, so it cannot run Flask. After the Render URL works, add a file named `index.html` in the **top level** of the repository (not in `static/`), replacing both `YOUR-APP` entries with your real Render address:
```html
<!doctype html>
<meta charset="utf-8">
<meta http-equiv="refresh" content="0; url=https://YOUR-APP.onrender.com/">
<title>Mana Kirana</title>
<a href="https://YOUR-APP.onrender.com/">Open Mana Kirana</a>
```
Commit it. `https://eswar0026.github.io/Mana_Kirana/` then forwards visitors to the app.

## Who can open the public URL
With `APP_PASSWORD` set, anyone can reach the URL but needs the login. Without it, **anyone with the link can view and change every record, including mobile numbers**. For an open demo, leave it unset and enter only made-up data.

## Database persistence
- Render's free web service has a temporary disk. SQLite data is lost on restart, redeploy or spin-down.
- **Neon (recommended):** set `DATABASE_URL` as above. Data lives outside Render.
- **MySQL:** `mysql+pymysql://USER:PASSWORD@HOST:PORT/mana_kirana?charset=utf8mb4` with a hosted MySQL server. Providers that require TLS certificates may need extra settings.
- **SQLite on a Render disk (paid):** attach a disk at `/var/data` and set `DATABASE_URL=sqlite:////var/data/mana_kirana.db` (four slashes).
- Render's free Postgres expires 30 days after creation, so avoid it for real records.
- Existing local SQLite data is **not** copied to the hosted database. The new one starts empty.
- Back up regularly using your provider's tools. Free plans give limited recovery.

## Deployment checklist
- [ ] `git status` showed no database, `venv` or `.env` file
- [ ] `DATABASE_URL` set to a hosted database
- [ ] `APP_PASSWORD` set, or demo data only
- [ ] `/api/health` returns `{"status":"ok"}`
- [ ] Login prompt appears, page is styled
- [ ] Add a customer, give credit, take a partial payment; dashboard updates without refresh
- [ ] Edit, undo and restore an entry
- [ ] Manual Deploy → restart, then confirm records are still there
- [ ] Try on a phone, including voice entry in Chrome

## Limitations
- One shared login; no separate shop accounts, roles or login-attempt limits
- No automated backups or WhatsApp reminders
- Schema is created automatically; later column changes would need migrations
- Free Render services sleep after 15 idle minutes, so the first visit is slow
- Recent activity loads one request per customer, which will slow down with many customers
- Voice entry depends on the browser and matches only the customer name as typed. A name saved in English letters may not match Telugu speech

## API
- `GET /api/health` (no login)
- `GET /api/summary`
- `GET /api/customers?q=` / `POST /api/customers`
- `GET /api/customers/<id>/transactions`
- `POST /api/transactions` / `PATCH /api/transactions/<id>`
- `POST /api/transactions/<id>/undo` (call again to restore)

POST and PATCH requests must send `Content-Type: application/json`.
