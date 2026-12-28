import hmac
import math
import os
import threading
from datetime import datetime
from functools import wraps
from flask import Flask, jsonify, request, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import HTTPException

app = Flask(__name__, static_folder="static", static_url_path="")
database_url = os.getenv("DATABASE_URL", "sqlite:///mana_kirana.db")
# Hosted Postgres gives postgres:// or postgresql:// URLs; select the psycopg 3 driver.
for prefix in ("postgres://", "postgresql://"):
    if database_url.startswith(prefix):
        database_url = "postgresql+psycopg://" + database_url[len(prefix):]
app.config["SQLALCHEMY_DATABASE_URI"] = database_url
# Reconnect if a hosted database dropped an idle connection.
app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {"pool_pre_ping": True, "pool_recycle": 280}
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
db = SQLAlchemy(app)

if os.getenv("RENDER") and database_url.startswith("sqlite"):
    app.logger.warning("DATABASE_URL is not set: SQLite data on Render is lost on restart or redeploy.")

MAX_AMOUNT = 9_999_999_999.99  # largest value NUMERIC(12, 2) holds

@app.before_request
def protect():
    if request.path == "/api/health":
        return None
    password = os.getenv("APP_PASSWORD")
    if password:
        auth = request.authorization
        username = os.getenv("APP_USERNAME", "shop")
        ok = (auth is not None and auth.type == "basic"
              and hmac.compare_digest((auth.username or "").encode(), username.encode())
              and hmac.compare_digest((auth.password or "").encode(), password.encode()))
        if not ok:
            return "Login required", 401, {"WWW-Authenticate": 'Basic realm="Mana Kirana"'}
    # Requiring JSON stops other websites from submitting forms to the API.
    if request.method in ("POST", "PATCH") and request.path.startswith("/api/") and not request.is_json:
        return jsonify(error="Content-Type must be application/json"), 415

@app.errorhandler(Exception)
def handle_error(e):
    code = e.code if isinstance(e, HTTPException) else 500
    if code == 500:
        app.logger.exception("Unhandled error")
        db.session.rollback()
    if request.path.startswith("/api/"):
        return jsonify(error=e.description if isinstance(e, HTTPException) else "Server error"), code
    return e if isinstance(e, HTTPException) else ("Server error", 500)

def json_body():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}

def text(value):
    return value.strip() if isinstance(value, str) else ""

def parse_amount(value):
    amount = float(value)
    if not math.isfinite(amount) or amount > MAX_AMOUNT:
        raise ValueError("amount out of range")
    return round(amount, 2)

write_lock = threading.Lock()

def one_at_a_time(view):
    # SQLite has no row locks, so balance checks and saves are also serialised in-process.
    @wraps(view)
    def wrapper(*args, **kwargs):
        with write_lock:
            return view(*args, **kwargs)
    return wrapper

def lock_customer(customer_id):
    # Row lock (Postgres/MySQL) so two simultaneous entries cannot overdraw a balance.
    return db.session.get(Customer, customer_id, with_for_update=True)

class Customer(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    mobile = db.Column(db.String(20), unique=True, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class Transaction(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    customer_id = db.Column(db.Integer, db.ForeignKey("customer.id"), nullable=False)
    kind = db.Column(db.String(10), nullable=False)  # CREDIT or PAYMENT
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    note = db.Column(db.String(250), default="")
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    deleted_at = db.Column(db.DateTime, nullable=True)
    customer = db.relationship("Customer", backref="transactions")

def money(value):
    return float(value or 0)

def customer_balance(customer_id):
    rows = db.session.query(Transaction.kind, func.sum(Transaction.amount)).filter(
        Transaction.customer_id == customer_id, Transaction.deleted_at.is_(None)
    ).group_by(Transaction.kind).all()
    totals = {kind: money(total) for kind, total in rows}
    return round(totals.get("CREDIT", 0) - totals.get("PAYMENT", 0), 2)

def tx_json(tx):
    return {
        "id": tx.id, "customer_id": tx.customer_id, "kind": tx.kind,
        "amount": money(tx.amount), "note": tx.note or "",
        "created_at": tx.created_at.isoformat(timespec="seconds") + "Z",
        "deleted": tx.deleted_at is not None
    }

@app.get("/")
def home():
    return send_from_directory("static", "index.html")

@app.get("/api/summary")
def summary():
    customers = Customer.query.order_by(Customer.name).all()
    balances = [customer_balance(c.id) for c in customers]
    active = Transaction.query.filter(Transaction.deleted_at.is_(None)).all()
    credit = sum(money(t.amount) for t in active if t.kind == "CREDIT")
    payment = sum(money(t.amount) for t in active if t.kind == "PAYMENT")
    return jsonify({
        "customer_count": len(customers),
        "outstanding": round(sum(balances), 2),
        "credit_total": round(credit, 2),
        "payment_total": round(payment, 2)
    })

@app.get("/api/customers")
def list_customers():
    q = request.args.get("q", "").strip().lower()
    customers = Customer.query.order_by(Customer.name).all()
    result = []
    for c in customers:
        if q and q not in c.name.lower() and q not in (c.mobile or ""):
            continue
        result.append({"id": c.id, "name": c.name, "mobile": c.mobile or "",
                       "balance": customer_balance(c.id)})
    return jsonify(result)

@app.post("/api/customers")
def add_customer():
    data = json_body()
    name = text(data.get("name"))
    mobile = text(data.get("mobile")) or None
    if not name:
        return jsonify(error="Customer name is required"), 400
    if len(name) > 120 or len(mobile or "") > 20:
        return jsonify(error="Name or mobile number is too long"), 400
    if mobile and Customer.query.filter_by(mobile=mobile).first():
        return jsonify(error="This mobile number is already registered"), 409
    c = Customer(name=name, mobile=mobile)
    db.session.add(c)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return jsonify(error="This mobile number is already registered"), 409
    return jsonify(id=c.id, name=c.name, mobile=c.mobile or "", balance=0), 201

@app.delete("/api/customers/<int:customer_id>")
@one_at_a_time
def delete_customer(customer_id):
    c = lock_customer(customer_id)
    if not c:
        return jsonify(error="Customer not found"), 404
    if customer_balance(customer_id) != 0:
        return jsonify(error="Only a customer with zero balance can be deleted"), 400
    Transaction.query.filter_by(customer_id=customer_id).delete()
    db.session.delete(c)
    db.session.commit()
    return jsonify(status="deleted")

@app.get("/api/customers/<int:customer_id>/transactions")
def customer_transactions(customer_id):
    if not db.session.get(Customer, customer_id):
        return jsonify(error="Customer not found"), 404
    rows = Transaction.query.filter_by(customer_id=customer_id).order_by(Transaction.created_at.desc(), Transaction.id.desc()).all()
    return jsonify({"balance": customer_balance(customer_id), "transactions": [tx_json(t) for t in rows]})

@app.post("/api/transactions")
@one_at_a_time
def add_transaction():
    data = json_body()
    try:
        customer_id = int(data.get("customer_id"))
        amount = parse_amount(data.get("amount"))
    except (TypeError, ValueError, OverflowError):
        return jsonify(error="Choose a customer and enter a valid amount"), 400
    kind = text(data.get("kind")).upper()
    if kind not in ("CREDIT", "PAYMENT") or amount <= 0:
        return jsonify(error="Transaction must be CREDIT or PAYMENT and amount must be positive"), 400
    c = lock_customer(customer_id)
    if not c:
        return jsonify(error="Customer not found"), 404
    if kind == "PAYMENT" and amount > customer_balance(customer_id):
        return jsonify(error="Payment cannot exceed the current outstanding balance"), 400
    tx = Transaction(customer_id=customer_id, kind=kind, amount=amount,
                     note=text(data.get("note"))[:250])
    db.session.add(tx)
    db.session.commit()
    return jsonify(**tx_json(tx), balance=customer_balance(customer_id)), 201

@app.patch("/api/transactions/<int:tx_id>")
@one_at_a_time
def edit_transaction(tx_id):
    tx = db.session.get(Transaction, tx_id)
    if not tx or tx.deleted_at:
        return jsonify(error="Active transaction not found"), 404
    data = json_body()
    try:
        amount = parse_amount(data.get("amount", tx.amount))
    except (TypeError, ValueError, OverflowError):
        return jsonify(error="Enter a valid amount"), 400
    kind = text(data.get("kind", tx.kind)).upper()
    if amount <= 0 or kind not in ("CREDIT", "PAYMENT"):
        return jsonify(error="Invalid transaction details"), 400
    lock_customer(tx.customer_id)
    tx.amount, tx.kind = amount, kind
    if customer_balance(tx.customer_id) < 0:
        db.session.rollback()
        return jsonify(error="This change would create a negative balance"), 400
    db.session.commit()
    return jsonify(**tx_json(tx), balance=customer_balance(tx.customer_id))

@app.post("/api/transactions/<int:tx_id>/undo")
@one_at_a_time
def undo_transaction(tx_id):
    tx = db.session.get(Transaction, tx_id)
    if not tx:
        return jsonify(error="Transaction not found"), 404
    lock_customer(tx.customer_id)
    db.session.refresh(tx)
    if tx.deleted_at:
        tx.deleted_at = None
        action = "restored"
    else:
        tx.deleted_at = datetime.utcnow()
        action = "undone"
    if customer_balance(tx.customer_id) < 0:
        db.session.rollback()
        return jsonify(error="This would create a negative balance. Undo or edit the related payment first."), 400
    db.session.commit()
    return jsonify(status=action, balance=customer_balance(tx.customer_id))

@app.get("/api/health")
def health():
    return jsonify(status="ok")

with app.app_context():
    db.create_all()

if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG") == "1", port=int(os.getenv("PORT", "5000")))
