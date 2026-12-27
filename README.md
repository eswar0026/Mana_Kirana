# Mana Kirana — Digital Credit Ledger

A small, mobile-friendly prototype for a kirana shopkeeper to record customer credit and payments.

## Features in this prototype
- Customer list with name and optional mobile number
- Credit and payment entries, including partial payments
- Automatically calculated outstanding balance
- Dashboard totals: outstanding, customer count, credit given, payments received
- Customer-wise transaction history
- Telugu/English interface toggle (main interface labels)
- Browser voice input (where supported) and spoken confirmation
- Actual transaction date/time
- Edit transactions and undo/restore entries
- Flask API + SQL database; SQLite is used by default for a quick local demo, with MySQL support through `DATABASE_URL`

## Run locally (Windows / VS Code)

1. Install Python 3.10 or newer.
2. Open this folder in VS Code.
3. Open Terminal and run:

```bash
python -m venv venv
venv\\Scripts\\activate
pip install -r requirements.txt
python app.py
```

4. Open `http://127.0.0.1:5000` in Chrome.

The default database is `mana_kirana.db` (SQLite), created automatically. This makes the prototype easy to run without installing MySQL first.

## Use MySQL

1. Install and start MySQL Server.
2. Create a database:

```sql
CREATE DATABASE mana_kirana CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

3. Set the connection string before starting Flask.

PowerShell example:

```powershell
$env:DATABASE_URL="mysql+pymysql://YOUR_USER:YOUR_PASSWORD@localhost/mana_kirana?charset=utf8mb4"
python app.py
```

Replace `YOUR_USER` and `YOUR_PASSWORD` with your local MySQL credentials. Do not commit real passwords to GitHub.

## Voice input notes
- Voice input uses the browser Speech Recognition API. Google Chrome generally has the best support.
- Allow microphone permission when prompted.
- Voice input is a convenience, not a guaranteed transcription. The app fills the form and reads a confirmation; the shopkeeper must review and press **Save transaction**.
- The current voice parser recognizes a customer name already in the list and a numeric amount. It is a prototype, not a production Telugu speech/NLU system.

## Important prototype limitations
- This is a local demo, not a deployed multi-user product.
- No login, roles, cloud hosting, automated backups, or WhatsApp integration yet.
- The undo action soft-deletes a transaction; it can be restored from the customer history only if you add a restore control there. The API supports restore by calling the same undo endpoint again.
- Before real shop use, add authentication, database backups, audit logging, stronger validation, and test with actual shopkeepers.

## API overview
- `GET /api/health`
- `GET /api/summary`
- `GET /api/customers?q=`
- `POST /api/customers`
- `GET /api/customers/<id>/transactions`
- `POST /api/transactions`
- `PATCH /api/transactions/<id>`
- `POST /api/transactions/<id>/undo`
