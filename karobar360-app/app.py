import os
import hmac
import secrets
from decimal import Decimal, InvalidOperation
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import requests
from flask import Flask, request, jsonify, render_template, redirect, url_for, session, abort
from flask_login import LoginManager, login_required, current_user
from flask_migrate import Migrate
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
    Customer,
    Sale,
    SaleItem,
    Purchase,
    PurchaseItem,
    InventoryMovement,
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
database_url = os.environ.get(
    "DATABASE_URL",
    "sqlite:///" + os.path.join(os.path.dirname(__file__), "karobar360.db"),
)
if database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql://", 1)
app.config["SQLALCHEMY_DATABASE_URI"] = database_url
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("COOKIE_SECURE", "false").lower() == "true"

db.init_app(app)
Migrate(app, db)
app.register_blueprint(auth_bp)

login_manager = LoginManager()
login_manager.login_view = "auth.login"
login_manager.session_protection = "strong"
login_manager.init_app(app)


@app.before_request
def protect_state_changes():
    token = session.setdefault("_csrf_token", secrets.token_urlsafe(32))
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        submitted = request.headers.get("X-CSRF-Token") or request.form.get("_csrf_token", "")
        if not submitted or not hmac.compare_digest(token, submitted):
            if request.path.startswith("/api/"):
                return jsonify({"error": "Invalid or missing CSRF token."}), 400
            abort(400)
        if (
            request.path.startswith("/api/")
            and current_user.is_authenticated
            and getattr(current_user, "role", "owner") not in ("owner", "admin")
        ):
            return jsonify({"error": "Insufficient permissions."}), 403


@app.context_processor
def csrf_context():
    return {"csrf_token": session.get("_csrf_token", "")}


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


API_KEY = os.environ.get("GROQ_API_KEY")
MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
PORT = int(os.environ.get("PORT", 3000))
DEBUG = os.environ.get("FLASK_DEBUG", "false").lower() == "true"
HOST = os.environ.get("HOST", "127.0.0.1")
NEPAL_TZ = ZoneInfo("Asia/Kathmandu")

if not API_KEY:
    print("WARNING: GROQ_API_KEY is not set. Ask AI / Urdu assistant will not work until you add it to .env.")

# Shown to every user — general financial info, not tied to any one shop's data.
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
        "total_receivables": json_money(total),
        "overdue_count": overdue,
        "customers": [
            {"name": c.name, "days_overdue": c.days_overdue, "amount": json_money(c.amount)}
            for c in customers
        ],
    }

def humanize_time(dt):
    if dt is None:
        return "Just now"
    now = datetime.now(NEPAL_TZ)
    local_dt = dt.replace(tzinfo=timezone.utc).astimezone(NEPAL_TZ) if dt.tzinfo is None else dt.astimezone(NEPAL_TZ)
    delta = now - local_dt
    seconds = delta.total_seconds()
    if seconds < 60:
        return "Just now"
    if seconds < 3600:
        mins = int(seconds // 60)
        return f"{mins} minute{'s' if mins != 1 else ''} ago"
    if seconds < 86400 and local_dt.date() == now.date():
        hours = int(seconds // 3600)
        return f"{hours} hour{'s' if hours != 1 else ''} ago"
    if local_dt.date() == (now.date() - timedelta(days=1)):
        return "Yesterday"
    days = delta.days
    return f"{days} day{'s' if days != 1 else ''} ago"


def pct_change(current, previous):
    if not previous:
        return None
    return float(round((current - previous) / abs(previous) * 100, 1))


def json_money(value):
    """Keep the existing numeric JSON API while storing and calculating exact decimals."""
    return float(value or 0)


def money_from_paisa(paisa):
    return (Decimal(paisa) / Decimal(100)).quantize(Decimal("0.01"))


def request_json():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def text_field(data, key, default=""):
    value = data.get(key, default)
    return value.strip() if isinstance(value, str) else ""


def compute_live_stats(shop):
    now = datetime.now(NEPAL_TZ)
    today = now.date()
    yesterday = today - timedelta(days=1)

    txns = shop.transactions

    def local_time(transaction):
        timestamp = transaction.created_at
        if timestamp is None:
            return None
        return timestamp.replace(tzinfo=timezone.utc).astimezone(NEPAL_TZ) if timestamp.tzinfo is None else timestamp.astimezone(NEPAL_TZ)

    todays_sales = sum(t.amount for t in txns if t.direction == "in" and local_time(t) and local_time(t).date() == today)
    yesterdays_sales = sum(t.amount for t in txns if t.direction == "in" and local_time(t) and local_time(t).date() == yesterday)

    this_month_in = sum(
        t.amount for t in txns
        if t.direction == "in" and local_time(t) and local_time(t).year == now.year and local_time(t).month == now.month
    )
    this_month_out = sum(
        t.amount for t in txns
        if t.direction == "out" and local_time(t) and local_time(t).year == now.year and local_time(t).month == now.month
    )

    last_month_ref = (now.replace(day=1) - timedelta(days=1))
    last_month_in = sum(
        t.amount for t in txns
        if t.direction == "in" and local_time(t) and local_time(t).year == last_month_ref.year and local_time(t).month == last_month_ref.month
    )
    last_month_out = sum(
        t.amount for t in txns
        if t.direction == "out" and local_time(t) and local_time(t).year == last_month_ref.year and local_time(t).month == last_month_ref.month
    )

    net_cash_flow_mtd = this_month_in - this_month_out
    last_month_cash_flow = last_month_in - last_month_out

    return {
        "today_cash_in": todays_sales,
        "today_vs_yesterday_pct": pct_change(todays_sales, yesterdays_sales),
        "monthly_cash_in": this_month_in,
        "month_over_month_cash_in_pct": pct_change(this_month_in, last_month_in),
        "net_cash_flow_mtd": net_cash_flow_mtd,
        "net_cash_flow_change_pct": pct_change(net_cash_flow_mtd, last_month_cash_flow),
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
        insights.append({"tag": "Tip", "text": "Keep recording sales, purchases, and expenses to build a useful business history.", "cta": "View Finance"})
    return insights


def shop_payload(shop):
    live_stats = compute_live_stats(shop)
    return {
        "owner_name": shop.owner_name,
        "business_name": shop.business_name,
        "currency": shop.currency,
        "health": {
            "cash_flow_status": "Based on recorded transactions" if shop.transactions else "Not enough transaction data",
        },
        "stats": {
            "today_cash_in": json_money(live_stats["today_cash_in"]),
            "today_vs_yesterday_pct": live_stats["today_vs_yesterday_pct"],
            "monthly_cash_in": json_money(live_stats["monthly_cash_in"]),
            "month_over_month_cash_in_pct": live_stats["month_over_month_cash_in_pct"],
            "available_cash": json_money(shop.available_cash),
            "net_cash_flow_mtd": json_money(live_stats["net_cash_flow_mtd"]),
            "net_cash_flow_change_pct": live_stats["net_cash_flow_change_pct"],
        },
        "products": [
            {"id": p.id, "name": p.name, "category": p.category, "stock_qty": p.stock_qty,
             "reorder_level": p.reorder_level, "price": json_money(p.price), "trending": p.trending}
            for p in shop.products
        ],
        "inventory": compute_inventory_summary(shop.products),
        "udhaar": compute_udhaar_summary(shop.udhaar_customers),
        "bills": [
            {"name": b.name, "type": b.type, "due_in_days": b.due_in_days, "amount": json_money(b.amount)}
            for b in shop.bills
        ],
        "insights": build_insights(shop),
        "transactions": [
            {"name": t.name, "time": humanize_time(t.created_at), "amount": json_money(t.amount),
             "direction": t.direction}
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
    elif lang == "ne":
        instruction = (
            "Respond ONLY in natural Nepali using Devanagari script, in 2 to 4 short sentences. "
            "Be warm and direct. Use only the provided data and say clearly when information is missing."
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
    data = request_json()
    owner_name = text_field(data, "owner_name")
    business_name = text_field(data, "business_name")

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
    data = request_json()
    name = text_field(data, "name")
    category = text_field(data, "category", "General") or "General"

    try:
        stock_qty = int(data.get("stock_qty", 0))
        reorder_level = int(data.get("reorder_level", 0))
        raw_price = Decimal(str(data.get("price", 0)))
    except (InvalidOperation, TypeError, ValueError, OverflowError):
        return jsonify({"error": "stock_qty, reorder_level and price must be numbers."}), 400

    if (
        not name or stock_qty < 0 or reorder_level < 0
        or not raw_price.is_finite() or raw_price < 0
        or raw_price * 100 != (raw_price * 100).to_integral_value()
        or raw_price * 100 > 9_223_372_036_854_775_807
    ):
        return jsonify({"error": "Product name is required; quantities and price must be non-negative."}), 400
    price = raw_price.quantize(Decimal("0.01"))

    product = Product(
        shop_id=current_user.shop.id, name=name, category=category,
        stock_qty=stock_qty, reorder_level=reorder_level, price=price, trending=False,
    )
    db.session.add(product)
    db.session.commit()
    return jsonify({
        "product": {"id": product.id, "name": product.name, "category": product.category,
                    "stock_qty": product.stock_qty, "reorder_level": product.reorder_level,
                    "price": json_money(product.price), "trending": product.trending},
        "inventory": compute_inventory_summary(current_user.shop.products),
    })


@app.route("/api/products/<int:product_id>", methods=["DELETE"])
@login_required
def delete_product(product_id):
    product = Product.query.filter_by(id=product_id, shop_id=current_user.shop.id).first()
    if not product:
        return jsonify({"error": "Product not found."}), 404
    if (
        SaleItem.query.filter_by(product_id=product.id).first()
        or PurchaseItem.query.filter_by(product_id=product.id).first()
        or InventoryMovement.query.filter_by(product_id=product.id).first()
    ):
        return jsonify({"error": "Products with order or stock history cannot be deleted."}), 409
    db.session.delete(product)
    db.session.commit()
    return jsonify({"inventory": compute_inventory_summary(current_user.shop.products)})


@app.route("/api/udhaar/pay", methods=["POST"])
@login_required
def pay_udhaar():
    data = request_json()
    name = text_field(data, "name")

    customer = UdhaarCustomer.query.filter_by(name=name, shop_id=current_user.shop.id).first()
    if not customer:
        return jsonify({"error": "Customer not found."}), 404

    shop = current_user.shop
    shop.available_cash += customer.amount
    if customer.sale_id:
        sale = Sale.query.filter_by(id=customer.sale_id, shop_id=shop.id).first()
        if sale:
            sale.status = "paid"
    db.session.add(Transaction(
        shop_id=shop.id,
        name=f"Udhaar collected — {customer.name}",
        amount=customer.amount,
        direction="in",
    ))
    db.session.delete(customer)
    db.session.commit()
    return jsonify({"udhaar": compute_udhaar_summary(current_user.shop.udhaar_customers)})


@app.route("/api/udhaar", methods=["POST"])
@login_required
def add_udhaar():
    data = request_json()
    name = text_field(data, "name")
    try:
        amount = money_from_paisa(parse_npr_paisa(data.get("amount")))
        days_overdue = int(data.get("days_overdue", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "amount and days_overdue must be numbers."}), 400

    if not name or days_overdue < 0:
        return jsonify({"error": "Customer name, a positive amount, and non-negative days overdue are required."}), 400

    customer = UdhaarCustomer(shop_id=current_user.shop.id, name=name, amount=amount, days_overdue=days_overdue)
    db.session.add(customer)
    db.session.commit()
    return jsonify({"udhaar": compute_udhaar_summary(current_user.shop.udhaar_customers)})


@app.route("/api/bills", methods=["POST"])
@login_required
def add_bill():
    data = request_json()
    name = text_field(data, "name")
    bill_type = text_field(data, "type", "Bill") or "Bill"
    try:
        amount = money_from_paisa(parse_npr_paisa(data.get("amount")))
        due_in_days = int(data.get("due_in_days", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "amount and due_in_days must be numbers."}), 400

    if not name or due_in_days < 0:
        return jsonify({"error": "Bill name, a positive amount, and non-negative due days are required."}), 400

    bill = Bill(shop_id=current_user.shop.id, name=name, type=bill_type, due_in_days=due_in_days, amount=amount)
    db.session.add(bill)
    db.session.commit()
    return jsonify({"bills": [
        {"name": b.name, "type": b.type, "due_in_days": b.due_in_days, "amount": json_money(b.amount)}
        for b in current_user.shop.bills
    ]})


@app.route("/api/bills/pay", methods=["POST"])
@login_required
def pay_bill():
    data = request_json()
    name = text_field(data, "name")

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
        "bills": [
            {"name": b.name, "type": b.type, "due_in_days": b.due_in_days, "amount": json_money(b.amount)}
            for b in shop.bills
        ],
        "available_cash": json_money(shop.available_cash),
    })


@app.route("/api/transactions", methods=["POST"])
@login_required
def add_transaction():
    data = request_json()
    name = text_field(data, "name")
    direction = data.get("direction")

    try:
        amount = money_from_paisa(parse_npr_paisa(data.get("amount")))
    except (TypeError, ValueError):
        return jsonify({"error": "amount must be a number."}), 400

    if not name or direction not in ("in", "out"):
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
                          "amount": json_money(transaction.amount), "direction": transaction.direction},
        
        "available_cash": json_money(shop.available_cash),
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
    if paisa > 9_223_372_036_854_775_807:
        raise ValueError("Amount exceeds the supported NPR limit.")
    return paisa


def require_owner_or_admin():
    if getattr(current_user, "role", "owner") not in ("owner", "admin"):
        return jsonify({"error": "Insufficient permissions."}), 403
    return None


def parse_order_items(raw_items, shop_id, purchase=False):
    if not isinstance(raw_items, list) or not raw_items:
        raise ValueError("Add at least one product to the order.")

    parsed = []
    total_paisa = 0
    required_stock = {}
    for item in raw_items:
        if not isinstance(item, dict):
            raise ValueError("Each order item must be an object.")
        try:
            product_id = int(item.get("product_id"))
            quantity = int(item.get("quantity"))
        except (TypeError, ValueError):
            raise ValueError("Each order item needs a valid product and quantity.")
        if quantity <= 0:
            raise ValueError("Product quantity must be positive.")
        product = Product.query.filter_by(id=product_id, shop_id=shop_id).with_for_update().first()
        if not product:
            raise ValueError("A selected product was not found in this shop.")
        required_stock[product.id] = (product, required_stock.get(product.id, (None, 0))[1] + quantity)

        raw_price = item.get("unit_price", item.get("unit_cost", product.price))
        try:
            unit_price_paisa = int((Decimal(str(raw_price)) * 100).quantize(Decimal("1")))
        except (InvalidOperation, TypeError, ValueError):
            raise ValueError("Product prices must be valid NPR amounts.")
        if unit_price_paisa < 0 or Decimal(str(raw_price)) * 100 != unit_price_paisa:
            raise ValueError("Product prices must be non-negative with at most two decimal places.")
        total_paisa += unit_price_paisa * quantity
        parsed.append((product, quantity, unit_price_paisa))

    if not purchase:
        for product, quantity in required_stock.values():
            if product.stock_qty < quantity:
                raise ValueError(f"Not enough stock for {product.name}.")

    if total_paisa <= 0:
        raise ValueError("Order total must be positive.")
    return parsed, total_paisa


@app.route("/api/customers", methods=["GET", "POST"])
@login_required
def customers():
    shop = current_user.shop
    if request.method == "GET":
        return jsonify({
            "customers": [
                {"id": c.id, "name": c.name, "phone": c.phone, "email": c.email}
                for c in Customer.query.filter_by(shop_id=shop.id).order_by(Customer.name).all()
            ]
        })

    forbidden = require_owner_or_admin()
    if forbidden:
        return forbidden
    data = request_json()
    name = text_field(data, "name")
    if not name:
        return jsonify({"error": "Customer name is required."}), 400
    customer = Customer(
        shop_id=shop.id,
        name=name,
        phone=text_field(data, "phone"),
        email=text_field(data, "email").lower(),
    )
    db.session.add(customer)
    db.session.commit()
    return jsonify({"customer": {"id": customer.id, "name": customer.name, "phone": customer.phone, "email": customer.email}}), 201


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

    data = request_json()
    name = text_field(data, "name")
    phone = text_field(data, "phone")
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
                    "items": [
                        {
                            "product_name": item.product_name,
                            "quantity": item.quantity,
                            "unit_price_paisa": item.unit_price_paisa,
                        }
                        for item in s.items
                    ],
                }
                for s in shop.sales
            ]
        })

    forbidden = require_owner_or_admin()
    if forbidden:
        return forbidden

    data = request_json()
    customer_name = text_field(data, "customer_name")
    try:
        parsed_items, total_paisa = parse_order_items(data.get("items"), shop.id)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not customer_name:
        return jsonify({"error": "Customer name is required."}), 400
    customer = Customer.query.filter_by(shop_id=shop.id, name=customer_name).first()
    if not customer:
        db.session.add(Customer(shop_id=shop.id, name=customer_name))
    status = data.get("status", "paid")
    if status not in ("paid", "unpaid"):
        return jsonify({"error": "Sale status must be 'paid' or 'unpaid'."}), 400
    sale = Sale(shop_id=shop.id, customer_name=customer_name, total_paisa=total_paisa, status=status)
    db.session.add(sale)
    db.session.flush()
    for product, quantity, unit_price_paisa in parsed_items:
        product.stock_qty -= quantity
        sale.items.append(SaleItem(
            product_id=product.id,
            product_name=product.name,
            quantity=quantity,
            unit_price_paisa=unit_price_paisa,
        ))
        db.session.add(InventoryMovement(
            shop_id=shop.id,
            product_id=product.id,
            quantity_delta=-quantity,
            movement_type="sale",
            reference_id=sale.id,
        ))
    if status == "unpaid":
        db.session.add(UdhaarCustomer(
            shop_id=shop.id,
            name=customer_name,
            amount=money_from_paisa(total_paisa),
            days_overdue=0,
            sale_id=sale.id,
        ))
    if status == "paid":
        shop.available_cash += money_from_paisa(total_paisa)
        db.session.add(Transaction(
            shop_id=shop.id,
            name=f"Sale — {customer_name}",
            amount=money_from_paisa(total_paisa),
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
                    "items": [
                        {
                            "product_name": item.product_name,
                            "quantity": item.quantity,
                            "unit_cost_paisa": item.unit_cost_paisa,
                        }
                        for item in p.items
                    ],
                }
                for p in shop.purchases
            ]
        })

    forbidden = require_owner_or_admin()
    if forbidden:
        return forbidden

    data = request_json()
    supplier_name = text_field(data, "supplier_name")
    try:
        parsed_items, total_paisa = parse_order_items(data.get("items"), shop.id, purchase=True)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    if not supplier_name:
        return jsonify({"error": "Supplier name is required."}), 400
    supplier = Supplier.query.filter_by(shop_id=shop.id, name=supplier_name).first()
    if not supplier:
        return jsonify({"error": "Add this supplier to the supplier list before recording a purchase."}), 400
    status = data.get("status", "paid")
    if status not in ("paid", "unpaid"):
        return jsonify({"error": "Purchase status must be 'paid' or 'unpaid'."}), 400
    purchase = Purchase(
        shop_id=shop.id,
        supplier_id=supplier.id,
        supplier_name=supplier_name,
        total_paisa=total_paisa,
        status=status,
    )
    db.session.add(purchase)
    db.session.flush()
    for product, quantity, unit_cost_paisa in parsed_items:
        product.stock_qty += quantity
        purchase.items.append(PurchaseItem(
            product_id=product.id,
            product_name=product.name,
            quantity=quantity,
            unit_cost_paisa=unit_cost_paisa,
        ))
        db.session.add(InventoryMovement(
            shop_id=shop.id,
            product_id=product.id,
            quantity_delta=quantity,
            movement_type="purchase",
            reference_id=purchase.id,
        ))
    if status == "paid":
        shop.available_cash -= money_from_paisa(total_paisa)
        db.session.add(Transaction(
            shop_id=shop.id,
            name=f"Purchase — {supplier_name}",
            amount=money_from_paisa(total_paisa),
            direction="out",
        ))
    else:
        supplier.balance_paisa += total_paisa
    db.session.commit()
    return jsonify({
        "purchase": {
            "id": purchase.id,
            "supplier_name": purchase.supplier_name,
            "total_paisa": purchase.total_paisa,
            "status": purchase.status,
        }
    }), 201


@app.route("/api/purchases/<int:purchase_id>/pay", methods=["POST"])
@login_required
def pay_purchase(purchase_id):
    shop = current_user.shop
    purchase = Purchase.query.filter_by(id=purchase_id, shop_id=shop.id).first()
    if not purchase:
        return jsonify({"error": "Purchase not found."}), 404
    if purchase.status != "unpaid":
        return jsonify({"error": "Purchase is already paid."}), 409
    purchase.status = "paid"
    if purchase.supplier_id:
        supplier = Supplier.query.filter_by(id=purchase.supplier_id, shop_id=shop.id).first()
        if supplier:
            if supplier.balance_paisa < purchase.total_paisa:
                return jsonify({"error": "Supplier payable balance does not match this purchase."}), 409
            supplier.balance_paisa -= purchase.total_paisa
    amount = money_from_paisa(purchase.total_paisa)
    shop.available_cash -= amount
    db.session.add(Transaction(
        shop_id=shop.id,
        name=f"Purchase paid — {purchase.supplier_name}",
        amount=amount,
        direction="out",
    ))
    db.session.commit()
    return jsonify({"status": purchase.status, "available_cash": json_money(shop.available_cash)})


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
        sale_time = sale.created_at.replace(tzinfo=timezone.utc).astimezone(NEPAL_TZ) if sale.created_at.tzinfo is None else sale.created_at.astimezone(NEPAL_TZ)
        pdf.drawString(50, height - 130, f"Date: {sale_time.strftime('%Y-%m-%d %H:%M NPT')}")
        pdf.line(50, height - 150, width - 50, height - 150)
        y = height - 175
        pdf.setFont("Helvetica-Bold", 10)
        pdf.drawString(50, y, "Item")
        pdf.drawString(300, y, "Qty")
        pdf.drawRightString(width - 50, y, "Amount (NPR)")
        y -= 18
        pdf.setFont("Helvetica", 10)
        for item in sale.items:
            pdf.drawString(50, y, item.product_name[:38])
            pdf.drawString(300, y, str(item.quantity))
            pdf.drawRightString(width - 50, y, f"{item.quantity * item.unit_price_paisa / 100:,.2f}")
            y -= 16
        pdf.setFont("Helvetica-Bold", 12)
        pdf.drawString(50, y - 12, "Total")
        pdf.drawRightString(width - 50, y - 12, f"NPR {sale.total_paisa / 100:,.2f}")
        pdf.setFont("Helvetica", 10)
        pdf.drawString(50, y - 38, f"Status: {sale.status.upper()}")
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
    data = request_json()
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
