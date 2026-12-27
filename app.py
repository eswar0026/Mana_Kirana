import os
from datetime import datetime
from flask import Flask, jsonify, request, send_from_directory
from flask_sqlalchemy import SQLAlchemy
from sqlalchemy import func

app = Flask(__name__, static_folder="static", static_url_path="")
database_url = os.getenv("DATABASE_URL", "sqlite:///mana_kirana.db")
app.config["SQLALCHEMY_DATABASE_URI"] = database_url
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
db = SQLAlchemy(app)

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
        "created_at": tx.created_at.isoformat(timespec="minutes") + "Z",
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
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    mobile = (data.get("mobile") or "").strip() or None
    if not name:
        return jsonify(error="Customer name is required"), 400
    if mobile and Customer.query.filter_by(mobile=mobile).first():
        return jsonify(error="This mobile number is already registered"), 409
    c = Customer(name=name, mobile=mobile)
    db.session.add(c)
    db.session.commit()
    return jsonify(id=c.id, name=c.name, mobile=c.mobile or "", balance=0), 201

@app.get("/api/customers/<int:customer_id>/transactions")
def customer_transactions(customer_id):
    if not Customer.query.get(customer_id):
        return jsonify(error="Customer not found"), 404
    rows = Transaction.query.filter_by(customer_id=customer_id).order_by(Transaction.created_at.desc()).all()
    return jsonify({"balance": customer_balance(customer_id), "transactions": [tx_json(t) for t in rows]})

@app.post("/api/transactions")
def add_transaction():
    data = request.get_json(silent=True) or {}
    try:
        customer_id = int(data.get("customer_id"))
        amount = round(float(data.get("amount")), 2)
    except (TypeError, ValueError):
        return jsonify(error="Choose a customer and enter a valid amount"), 400
    kind = (data.get("kind") or "").upper()
    if kind not in ("CREDIT", "PAYMENT") or amount <= 0:
        return jsonify(error="Transaction must be CREDIT or PAYMENT and amount must be positive"), 400
    c = db.session.get(Customer, customer_id)
    if not c:
        return jsonify(error="Customer not found"), 404
    if kind == "PAYMENT" and amount > customer_balance(customer_id):
        return jsonify(error="Payment cannot exceed the current outstanding balance"), 400
    tx = Transaction(customer_id=customer_id, kind=kind, amount=amount,
                     note=(data.get("note") or "").strip()[:250])
    db.session.add(tx)
    db.session.commit()
    return jsonify(tx_json(tx), balance=customer_balance(customer_id)), 201

@app.patch("/api/transactions/<int:tx_id>")
def edit_transaction(tx_id):
    tx = db.session.get(Transaction, tx_id)
    if not tx or tx.deleted_at:
        return jsonify(error="Active transaction not found"), 404
    data = request.get_json(silent=True) or {}
    try:
        amount = round(float(data.get("amount", tx.amount)), 2)
    except (TypeError, ValueError):
        return jsonify(error="Enter a valid amount"), 400
    kind = (data.get("kind", tx.kind) or "").upper()
    if amount <= 0 or kind not in ("CREDIT", "PAYMENT"):
        return jsonify(error="Invalid transaction details"), 400
    old_amount, old_kind = tx.amount, tx.kind
    tx.amount, tx.kind = amount, kind
    if customer_balance(tx.customer_id) < 0:
        tx.amount, tx.kind = old_amount, old_kind
        db.session.rollback()
        return jsonify(error="This change would create a negative balance"), 400
    db.session.commit()
    return jsonify(tx_json(tx), balance=customer_balance(tx.customer_id))

@app.post("/api/transactions/<int:tx_id>/undo")
def undo_transaction(tx_id):
    tx = db.session.get(Transaction, tx_id)
    if not tx:
        return jsonify(error="Transaction not found"), 404
    if tx.deleted_at:
        tx.deleted_at = None
        action = "restored"
    else:
        tx.deleted_at = datetime.utcnow()
        action = "undone"
    db.session.commit()
    return jsonify(status=action, balance=customer_balance(tx.customer_id))

@app.get("/api/health")
def health():
    return jsonify(status="ok")

with app.app_context():
    db.create_all()

if __name__ == "__main__":
    app.run(debug=True)
