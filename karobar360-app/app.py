import math
import os
from decimal import Decimal, InvalidOperation
from datetime import datetime, timedelta
import requests
from flask import Flask, request, jsonify, render_template, redirect, url_for
from flask_login import LoginManager, login_required, current_user
from dotenv import load_dotenv

from models import (
    db,
    User,
    Shop,
    Product,
    UdhaarCustomer,
    Bill,
    Transaction,
    Supplier,
    Sale,
    Purchase,
)
from auth import auth_bp

load_dotenv()

app = Flask(__name__)
secret_key = os.environ.get("SECRET_KEY")
if (
    not secret_key
    or len(secret_key) < 32
    or secret_key == "replace-with-a-random-secret-of-at-least-32-characters"
):
    raise RuntimeError("Set SECRET_KEY to a random value of at least 32 characters.")

app.config["SECRET_KEY"] = secret_key
app.config["SQLALCHEMY_DATABASE_URI"] = os.environ.get(
    "DATABASE_URL",
    "sqlite:///" + os.path.join(os.path.dirname(__file__), "karobar360.db"),
)
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("COOKIE_SECURE", "false").lower() == "true"

db.init_app(app)
app.register_blueprint(auth_bp)

login_manager = LoginManager()
login_manager.login_view = "auth.login"
login_manager.session_protection = "strong"
login_manager.init_app(app)


@login_manager.user_loader
def load_user(user_id):
    return db.session.get(User, int(user_id))


@login_manager.unauthorized_handler
def unauthorized():
    # API calls get a clean 401 JSON so the frontend can redirect itself,
    # instead of Flask-Login's default redirect (which fetch() would just
    # silently follow and choke on HTML where it expected JSON).
    if request.path.startswith("/api/"):
        return jsonify({"error": "Not logged in."}), 401
    return redirect(url_for("auth.login"))


with app.app_context():
    db.create_all()

API_KEY = os.environ.get("GROQ_API_KEY")
MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
PORT = int(os.environ.get("PORT", 3000))
DEBUG = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
HOST = os.environ.get("HOST", "127.0.0.1")

if not API_KEY:
    print("WARNING: GROQ_API_KEY is not set. Ask AI / Urdu assistant will not work until you add it to .env.")

# Shown to every user — general financial info, not tied to any one shop's data.
OPPORTUNITIES = [
    {"title": "SME Loan", "amount": "Up to Rs 20L", "docs_needed": 3, "approval_chance": "Varies"},
    {"title": "Government Subsidy", "amount": "Rs 5L grant", "docs_needed": 4, "approval_chance": "Varies"},
    {"title": "Microfinance Program", "amount": "Up to Rs 3L", "docs_needed": 2, "approval_chance": "Varies"},
    {"title": "Startup Grant", "amount": "Rs 10L grant", "docs_needed": 5, "approval_chance": "Varies"},
]


def compute_inventory_summary(products):
    low_stock = [p for p in products if p.stock_qty <= p.reorder_level]
    trending = [p for p in products if p.trending]
    return {
        "total_products": len(products),
        "low_stock": len(low_stock),
        "fast_selling": len(trending),
        "fast_moving_items": [p.name for p in trending],
        "watch_items": [p.name for p in low_stock if not p.trending][:4],
    }


def compute_udhaar_summary(customers):
    total = sum(c.amount for c in customers)
    overdue = len([c for c in customers if c.days_overdue > 0])
    return {
        "total_receivables": total,
        "overdue_count": overdue,
        "customers": [
            {"name": c.name, "days_overdue": c.days_overdue, "amount": c.amount} for c in customers
        ],
    }

def humanize_time(dt):
    if dt is None:
        return "Just now"
    now = datetime.utcnow()
    delta = now - dt
    seconds = delta.total_seconds()
    if seconds < 60:
        return "Just now"
    if seconds < 3600:
        mins = int(seconds // 60)
        return f"{mins} minute{'s' if mins != 1 else ''} ago"
    if seconds < 86400 and dt.date() == now.date():
        hours = int(seconds // 3600)
        return f"{hours} hour{'s' if hours != 1 else ''} ago"
    if dt.date() == (now.date() - timedelta(days=1)):
        return "Yesterday"
    days = delta.days
    return f"{days} day{'s' if days != 1 else ''} ago"


def pct_change(current, previous):
    if not previous:
        return 0
    return round((current - previous) / abs(previous) * 100, 1)


def compute_live_stats(shop):
    now = datetime.utcnow()
    today = now.date()
    yesterday = today - timedelta(days=1)

    txns = shop.transactions

    todays_sales = sum(t.amount for t in txns if t.direction == "in" and t.created_at and t.created_at.date() == today)
    yesterdays_sales = sum(t.amount for t in txns if t.direction == "in" and t.created_at and t.created_at.date() == yesterday)

    this_month_in = sum(
        t.amount for t in txns
        if t.direction == "in" and t.created_at and t.created_at.year == now.year and t.created_at.month == now.month
    )
    this_month_out = sum(
        t.amount for t in txns
        if t.direction == "out" and t.created_at and t.created_at.year == now.year and t.created_at.month == now.month
    )

    last_month_ref = (now.replace(day=1) - timedelta(days=1))
    last_month_in = sum(
        t.amount for t in txns
        if t.direction == "in" and t.created_at and t.created_at.year == last_month_ref.year and t.created_at.month == last_month_ref.month
    )
    last_month_out = sum(
        t.amount for t in txns
        if t.direction == "out" and t.created_at and t.created_at.year == last_month_ref.year and t.created_at.month == last_month_ref.month
    )

    net_profit_mtd = this_month_in - this_month_out
    last_month_profit = last_month_in - last_month_out

    return {
        "todays_sales": todays_sales,
        "todays_sales_change_pct": pct_change(todays_sales, yesterdays_sales),
        "monthly_revenue": this_month_in,
        "monthly_revenue_change_pct": pct_change(this_month_in, last_month_in),
        "net_profit_mtd": net_profit_mtd,
        "net_profit_change_pct": pct_change(net_profit_mtd, last_month_profit),
    }


def build_insights(shop):
    """A few generic, always-safe starter tips for an empty/new shop. Once a
    shop has real products/transactions, this is where real rule-based or
    AI-generated insights would be computed instead."""
    if not shop.products and not shop.transactions:
        return [
            {"tag": "Get started", "text": "Add your products in Inventory to start tracking stock levels.", "cta": "Go to Inventory"},
            {"tag": "Get started", "text": "Log a sale or expense in Finance to start building your cash flow picture.", "cta": "Go to Finance"},
        ]
    insights = []
    low = [p for p in shop.products if p.stock_qty <= p.reorder_level]
    if low:
        insights.append({
            "tag": "Urgent",
            "text": f"{low[0].name} is running low on stock ({low[0].stock_qty} left).",
            "cta": "Reorder now",
        })
    if shop.udhaar_customers:
        overdue = [c for c in shop.udhaar_customers if c.days_overdue > 0]
        if overdue:
            insights.append({
                "tag": "Reminder",
                "text": f"{len(overdue)} customer(s) have overdue udhaar payments.",
                "cta": "See details",
            })
    if not insights:
        insights.append({"tag": "Tip", "text": "Everything looks steady right now. Keep logging transactions for better insights.", "cta": "View Finance"})
    return insights


def shop_payload(shop):
    live_stats = compute_live_stats(shop)
    return {
        "owner_name": shop.owner_name,
        "business_name": shop.business_name,
        "health": {
            "score": shop.health_score,
            "status": shop.health_status,
            "percentile": shop.health_percentile,
            "cash_flow_status": shop.cash_flow_status,
            "risk_level": shop.risk_level,
            "trend_label": shop.trend_label,
        },
        # "stats": {
        #     "todays_sales": shop.todays_sales,
        #     "todays_sales_change_pct": shop.todays_sales_change_pct,
        #     "monthly_revenue": shop.monthly_revenue,
        #     "monthly_revenue_change_pct": shop.monthly_revenue_change_pct,
        #     "available_cash": shop.available_cash,
        #     "net_profit_mtd": shop.net_profit_mtd,
        #     "net_profit_change_pct": shop.net_profit_change_pct,
        # },
                "stats": {
            "todays_sales": live_stats["todays_sales"],
            "todays_sales_change_pct": live_stats["todays_sales_change_pct"],
            "monthly_revenue": live_stats["monthly_revenue"],
            "monthly_revenue_change_pct": live_stats["monthly_revenue_change_pct"],
            "available_cash": shop.available_cash,
            "net_profit_mtd": live_stats["net_profit_mtd"],
            "net_profit_change_pct": live_stats["net_profit_change_pct"],
        },
        "cash_flow_forecast": {"note": shop.cash_flow_note},
        "products": [
            {"id": p.id, "name": p.name, "category": p.category, "stock_qty": p.stock_qty,
             "reorder_level": p.reorder_level, "price": p.price, "trending": p.trending}
            for p in shop.products
        ],
        "inventory": compute_inventory_summary(shop.products),
        "udhaar": compute_udhaar_summary(shop.udhaar_customers),
        "bills": [
            {"name": b.name, "type": b.type, "due_in_days": b.due_in_days, "amount": b.amount}
            for b in shop.bills
        ],
        "insights": build_insights(shop),
        "eligibility": {"overall_score_pct": shop.eligibility_score_pct, "note": shop.eligibility_note},
        "opportunities": OPPORTUNITIES,
        "health_breakdown": {
            "cash_flow": shop.cf_cash_flow,
            "inventory": shop.cf_inventory,
            "profitability": shop.cf_profitability,
            "customer_payments": shop.cf_customer_payments,
            "loan_readiness": shop.cf_loan_readiness,
        },
        # "transactions": [
        #     {"name": t.name, "time": t.time, "amount": t.amount, "direction": t.direction}
        #     for t in shop.transactions[:30]
        # ],
                "transactions": [
            {"name": t.name, "time": humanize_time(t.created_at), "amount": t.amount, "direction": t.direction}
            for t in shop.transactions[:30]
        ],
    }


def build_system_prompt(shop, lang):
    import json
    context = json.dumps(shop_payload(shop), ensure_ascii=False, indent=2)

    if lang == "ur":
        instruction = (
            "Respond ONLY in proper Urdu script (not transliteration), 2 to 4 short sentences. "
            "Sound like a warm, direct financial advisor talking to a shopkeeper, not a formal report."
        )
    else:
        instruction = (
            "Respond in simple, plain English, 2 to 4 short sentences. "
            "Sound like a warm, direct financial advisor talking to a small shopkeeper, not a formal report."
        )

    return f"""You are the AI financial advisor inside the Karobar360 app, helping a small shopkeeper named {shop.owner_name} who runs {shop.business_name}.

Use ONLY the following real business data to answer the shopkeeper's question. Do not invent numbers that are not in this data. If the shop has little or no data yet, say so honestly and encourage them to add it, instead of making numbers up.

BUSINESS DATA:
{context}

{instruction}"""


@app.route("/")
@login_required
def index():
    return render_template("index.html")


@app.route("/api/dashboard")
@login_required
def dashboard():
    return jsonify(shop_payload(current_user.shop))


@app.route("/api/profile", methods=["POST"])
@login_required
def update_profile():
    data = request.get_json(silent=True) or {}
    owner_name = (data.get("owner_name") or "").strip()
    business_name = (data.get("business_name") or "").strip()

    if not owner_name or not business_name:
        return jsonify({"error": "Both owner name and business name are required."}), 400

    shop = current_user.shop
    shop.owner_name = owner_name
    shop.business_name = business_name
    db.session.commit()
    return jsonify({"owner_name": owner_name, "business_name": business_name})


@app.route("/api/products", methods=["POST"])
@login_required
def add_product():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    category = (data.get("category") or "General").strip()

    try:
        stock_qty = int(data.get("stock_qty", 0))
        reorder_level = int(data.get("reorder_level", 0))
        price = float(data.get("price", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "stock_qty, reorder_level and price must be numbers."}), 400

    if not name or stock_qty < 0 or reorder_level < 0 or not math.isfinite(price) or price < 0:
        return jsonify({"error": "Product name is required; quantities and price must be non-negative."}), 400

    product = Product(
        shop_id=current_user.shop.id, name=name, category=category,
        stock_qty=stock_qty, reorder_level=reorder_level, price=price, trending=False,
    )
    db.session.add(product)
    db.session.commit()
    return jsonify({
        "product": {"id": product.id, "name": product.name, "category": product.category,
                    "stock_qty": product.stock_qty, "reorder_level": product.reorder_level,
                    "price": product.price, "trending": product.trending},
        "inventory": compute_inventory_summary(current_user.shop.products),
    })


@app.route("/api/products/<int:product_id>", methods=["DELETE"])
@login_required
def delete_product(product_id):
    product = Product.query.filter_by(id=product_id, shop_id=current_user.shop.id).first()
    if not product:
        return jsonify({"error": "Product not found."}), 404
    db.session.delete(product)
    db.session.commit()
    return jsonify({"inventory": compute_inventory_summary(current_user.shop.products)})


@app.route("/api/udhaar/pay", methods=["POST"])
@login_required
def pay_udhaar():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()

    customer = UdhaarCustomer.query.filter_by(name=name, shop_id=current_user.shop.id).first()
    if not customer:
        return jsonify({"error": "Customer not found."}), 404

    db.session.delete(customer)
    db.session.commit()
    return jsonify({"udhaar": compute_udhaar_summary(current_user.shop.udhaar_customers)})


@app.route("/api/udhaar", methods=["POST"])
@login_required
def add_udhaar():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    try:
        amount = float(data.get("amount", 0))
        days_overdue = int(data.get("days_overdue", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "amount and days_overdue must be numbers."}), 400

    if not name or not math.isfinite(amount) or amount <= 0 or days_overdue < 0:
        return jsonify({"error": "Customer name, a positive amount, and non-negative days overdue are required."}), 400

    customer = UdhaarCustomer(shop_id=current_user.shop.id, name=name, amount=amount, days_overdue=days_overdue)
    db.session.add(customer)
    db.session.commit()
    return jsonify({"udhaar": compute_udhaar_summary(current_user.shop.udhaar_customers)})


@app.route("/api/bills", methods=["POST"])
@login_required
def add_bill():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    bill_type = (data.get("type") or "Bill").strip()
    try:
        amount = float(data.get("amount", 0))
        due_in_days = int(data.get("due_in_days", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "amount and due_in_days must be numbers."}), 400

    if not name or not math.isfinite(amount) or amount <= 0 or due_in_days < 0:
        return jsonify({"error": "Bill name, a positive amount, and non-negative due days are required."}), 400

    bill = Bill(shop_id=current_user.shop.id, name=name, type=bill_type, due_in_days=due_in_days, amount=amount)
    db.session.add(bill)
    db.session.commit()
    return jsonify({"bills": [
        {"name": b.name, "type": b.type, "due_in_days": b.due_in_days, "amount": b.amount}
        for b in current_user.shop.bills
    ]})


@app.route("/api/bills/pay", methods=["POST"])
@login_required
def pay_bill():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()

    bill = Bill.query.filter_by(name=name, shop_id=current_user.shop.id).first()
    if not bill:
        return jsonify({"error": "Bill not found."}), 404

    shop = current_user.shop
    shop.available_cash -= bill.amount
    # db.session.add(Transaction(shop_id=shop.id, name=f"Bill Paid — {bill.name}", time="Just now",
    #                             amount=bill.amount, direction="out"))
    db.session.add(Transaction(shop_id=shop.id, name=f"Bill Paid — {bill.name}", amount=bill.amount, direction="out"))
    db.session.delete(bill)
    db.session.commit()
    return jsonify({
        "bills": [{"name": b.name, "type": b.type, "due_in_days": b.due_in_days, "amount": b.amount}
                  for b in shop.bills],
        "available_cash": shop.available_cash,
    })


@app.route("/api/transactions", methods=["POST"])
@login_required
def add_transaction():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    direction = data.get("direction")

    try:
        amount = float(data.get("amount", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "amount must be a number."}), 400

    if not name or direction not in ("in", "out") or not math.isfinite(amount) or amount <= 0:
        return jsonify({"error": "name, a positive amount, and direction ('in' or 'out') are required."}), 400

    shop = current_user.shop
    # transaction = Transaction(shop_id=shop.id, name=name, time="Just now", amount=amount, direction=direction)
    transaction = Transaction(shop_id=shop.id, name=name, amount=amount, direction=direction)
    db.session.add(transaction)

    if direction == "in":
        shop.available_cash += amount
    else:
        shop.available_cash -= amount

    db.session.commit()
    return jsonify({
        # "transaction": {"name": transaction.name, "time": transaction.time,
        "transaction": {"name": transaction.name, "time": humanize_time(transaction.created_at),
                          "amount": transaction.amount, "direction": transaction.direction},
        
        "available_cash": shop.available_cash,
    })


def parse_npr_paisa(value):
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("Amount must be a valid NPR value.")
    if not amount.is_finite() or amount <= 0:
        raise ValueError("Amount must be a positive NPR value.")
    paisa = int(amount * 100)
    if Decimal(paisa) != amount * 100:
        raise ValueError("NPR values may contain at most two decimal places.")
    return paisa


def require_owner_or_admin():
    if getattr(current_user, "role", "owner") not in ("owner", "admin"):
        return jsonify({"error": "Insufficient permissions."}), 403
    return None


@app.route("/api/suppliers", methods=["GET", "POST"])
@login_required
def suppliers():
    shop = current_user.shop
    if request.method == "GET":
        return jsonify({
            "suppliers": [
                {"id": s.id, "name": s.name, "phone": s.phone, "balance_paisa": s.balance_paisa}
                for s in shop.suppliers
            ]
        })

    forbidden = require_owner_or_admin()
    if forbidden:
        return forbidden

    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    phone = (data.get("phone") or "").strip()
    if not name:
        return jsonify({"error": "Supplier name is required."}), 400
    supplier = Supplier(shop_id=shop.id, name=name, phone=phone)
    db.session.add(supplier)
    db.session.commit()
    return jsonify({"supplier": {"id": supplier.id, "name": supplier.name, "phone": supplier.phone, "balance_paisa": 0}}), 201


@app.route("/api/sales", methods=["GET", "POST"])
@login_required
def sales():
    shop = current_user.shop
    if request.method == "GET":
        return jsonify({
            "sales": [
                {
                    "id": s.id,
                    "customer_name": s.customer_name,
                    "total_paisa": s.total_paisa,
                    "status": s.status,
                    "created_at": s.created_at.isoformat() if s.created_at else None,
                }
                for s in shop.sales
            ]
        })

    forbidden = require_owner_or_admin()
    if forbidden:
        return forbidden

    data = request.get_json(silent=True) or {}
    customer_name = (data.get("customer_name") or "").strip()
    try:
        total_paisa = parse_npr_paisa(data.get("amount"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not customer_name:
        return jsonify({"error": "Customer name is required."}), 400
    status = "unpaid" if data.get("status") == "unpaid" else "paid"
    sale = Sale(shop_id=shop.id, customer_name=customer_name, total_paisa=total_paisa, status=status)
    db.session.add(sale)
    if status == "paid":
        shop.available_cash += total_paisa / 100
        db.session.add(Transaction(
            shop_id=shop.id,
            name=f"Sale — {customer_name}",
            amount=total_paisa / 100,
            direction="in",
        ))
    db.session.commit()
    return jsonify({
        "sale": {
            "id": sale.id,
            "customer_name": sale.customer_name,
            "total_paisa": sale.total_paisa,
            "status": sale.status,
        }
    }), 201


@app.route("/api/purchases", methods=["GET", "POST"])
@login_required
def purchases():
    shop = current_user.shop
    if request.method == "GET":
        return jsonify({
            "purchases": [
                {
                    "id": p.id,
                    "supplier_name": p.supplier_name,
                    "total_paisa": p.total_paisa,
                    "status": p.status,
                    "created_at": p.created_at.isoformat() if p.created_at else None,
                }
                for p in shop.purchases
            ]
        })

    forbidden = require_owner_or_admin()
    if forbidden:
        return forbidden

    data = request.get_json(silent=True) or {}
    supplier_name = (data.get("supplier_name") or "").strip()
    try:
        total_paisa = parse_npr_paisa(data.get("amount"))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not supplier_name:
        return jsonify({"error": "Supplier name is required."}), 400
    status = "unpaid" if data.get("status") == "unpaid" else "paid"
    purchase = Purchase(shop_id=shop.id, supplier_name=supplier_name, total_paisa=total_paisa, status=status)
    db.session.add(purchase)
    if status == "paid":
        shop.available_cash -= total_paisa / 100
        db.session.add(Transaction(
            shop_id=shop.id,
            name=f"Purchase — {supplier_name}",
            amount=total_paisa / 100,
            direction="out",
        ))
    db.session.commit()
    return jsonify({
        "purchase": {
            "id": purchase.id,
            "supplier_name": purchase.supplier_name,
            "total_paisa": purchase.total_paisa,
            "status": purchase.status,
        }
    }), 201


@app.route("/api/sales/<int:sale_id>/invoice.pdf")
@login_required
def sale_invoice_pdf(sale_id):
    sale = Sale.query.filter_by(id=sale_id, shop_id=current_user.shop.id).first()
    if not sale:
        return jsonify({"error": "Sale not found."}), 404

    try:
        from io import BytesIO
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas

        output = BytesIO()
        pdf = canvas.Canvas(output, pagesize=A4)
        width, height = A4
        pdf.setTitle(f"Invoice {sale.id}")
        pdf.setFont("Helvetica-Bold", 18)
        pdf.drawString(50, height - 60, current_user.shop.business_name)
        pdf.setFont("Helvetica", 11)
        pdf.drawString(50, height - 90, f"Invoice: INV-{sale.id:06d}")
        pdf.drawString(50, height - 110, f"Customer: {sale.customer_name}")
        pdf.drawString(50, height - 130, f"Date: {sale.created_at.strftime('%Y-%m-%d')}")
        pdf.line(50, height - 150, width - 50, height - 150)
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(50, height - 180, "Total")
        pdf.drawRightString(width - 50, height - 180, f"NPR {sale.total_paisa / 100:,.2f}")
        pdf.setFont("Helvetica", 10)
        pdf.drawString(50, height - 210, f"Status: {sale.status.upper()}")
        pdf.drawString(50, 50, "Thank you for your business.")
        pdf.save()
        output.seek(0)
        return output.getvalue(), 200, {
            "Content-Type": "application/pdf",
            "Content-Disposition": f'inline; filename="invoice-{sale.id}.pdf"',
        }
    except ImportError:
        return jsonify({"error": "PDF support is not installed."}), 503


@app.route("/api/ask", methods=["POST"])
@login_required
def ask():
    data = request.get_json(silent=True) or {}
    question = data.get("question")
    lang = data.get("lang", "en")

    if not question or not isinstance(question, str):
        return jsonify({"error": "Missing question text."}), 400

    if not API_KEY:
        return jsonify({"error": "Server has no GROQ_API_KEY configured. Check your .env file."}), 500

    try:
        response = requests.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {API_KEY}",
            },
            json={
                "model": MODEL,
                "max_tokens": 400,
                "messages": [
                    {"role": "system", "content": build_system_prompt(current_user.shop, lang)},
                    {"role": "user", "content": question},
                ],
            },
            timeout=60,
        )
    except requests.RequestException as e:
        print("Request to Groq failed:", e)
        return jsonify({"error": "Could not reach Groq API. Check your internet connection."}), 502

    if not response.ok:
        print("Groq API error:", response.status_code, response.text)
        return jsonify({"error": f"Groq API request failed (status {response.status_code})."}), 502

    result = response.json()
    try:
        answer = result["choices"][0]["message"]["content"].strip()
    except (KeyError, IndexError):
        print("Unexpected Groq response shape:", result)
        return jsonify({"error": "Unexpected response from Groq."}), 502

    return jsonify({"answer": answer, "lang": lang})


if __name__ == "__main__":
    app.run(host=HOST, port=PORT, debug=DEBUG)
