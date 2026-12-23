from datetime import datetime, timezone
from decimal import Decimal

from flask_sqlalchemy import SQLAlchemy
from flask_login import UserMixin
from werkzeug.security import generate_password_hash, check_password_hash

def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


db = SQLAlchemy()


class User(UserMixin, db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(120), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="owner")
    created_at = db.Column(db.DateTime, default=utcnow)

    shop = db.relationship("Shop", backref="user", uselist=False, cascade="all, delete-orphan")

    def set_password(self, password):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password):
        return check_password_hash(self.password_hash, password)


class Shop(db.Model):
    """Every user gets exactly one shop, created automatically at signup."""
    __tablename__ = "shops"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, unique=True)
    currency = db.Column(db.String(3), nullable=False, default="NPR")

    business_name = db.Column(db.String(120), default="My Shop")
    owner_name = db.Column(db.String(120), default="")

    health_score = db.Column(db.Integer, default=0)
    health_status = db.Column(db.String(40), default="Getting started")
    health_percentile = db.Column(db.Integer, default=0)
    cash_flow_status = db.Column(db.String(40), default="Not enough data yet")
    risk_level = db.Column(db.String(40), default="Unknown")
    trend_label = db.Column(db.String(40), default="No trend yet")

    todays_sales = db.Column(db.Numeric(20, 2), default=Decimal("0.00"))
    todays_sales_change_pct = db.Column(db.Float, default=0)
    monthly_revenue = db.Column(db.Numeric(20, 2), default=Decimal("0.00"))
    monthly_revenue_change_pct = db.Column(db.Float, default=0)
    available_cash = db.Column(db.Numeric(20, 2), default=Decimal("0.00"))
    net_profit_mtd = db.Column(db.Numeric(20, 2), default=Decimal("0.00"))
    net_profit_change_pct = db.Column(db.Float, default=0)

    cash_flow_note = db.Column(
        db.Text, default="Add some sales and expenses in Finance to start seeing a forecast here."
    )

    eligibility_score_pct = db.Column(db.Integer, default=0)
    eligibility_note = db.Column(db.String(255), default="Add business data to check loan eligibility.")

    cf_cash_flow = db.Column(db.Integer, default=0)
    cf_inventory = db.Column(db.Integer, default=0)
    cf_profitability = db.Column(db.Integer, default=0)
    cf_customer_payments = db.Column(db.Integer, default=0)
    cf_loan_readiness = db.Column(db.Integer, default=0)

    products = db.relationship("Product", backref="shop", cascade="all, delete-orphan")
    udhaar_customers = db.relationship("UdhaarCustomer", backref="shop", cascade="all, delete-orphan")
    bills = db.relationship("Bill", backref="shop", cascade="all, delete-orphan")
    transactions = db.relationship(
        "Transaction", backref="shop", cascade="all, delete-orphan",
        order_by="Transaction.id.desc()"
    )
    suppliers = db.relationship("Supplier", backref="shop", cascade="all, delete-orphan")
    customers = db.relationship("Customer", backref="shop", cascade="all, delete-orphan")
    sales = db.relationship("Sale", backref="shop", cascade="all, delete-orphan")
    purchases = db.relationship("Purchase", backref="shop", cascade="all, delete-orphan")
    inventory_movements = db.relationship(
        "InventoryMovement", backref="shop", cascade="all, delete-orphan",
        order_by="InventoryMovement.id.desc()"
    )


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    category = db.Column(db.String(80), default="General")
    stock_qty = db.Column(db.Integer, default=0)
    reorder_level = db.Column(db.Integer, default=0)
    price = db.Column(db.Numeric(20, 2), nullable=False, default=Decimal("0.00"))
    trending = db.Column(db.Boolean, default=False)


class UdhaarCustomer(db.Model):
    __tablename__ = "udhaar_customers"
    __table_args__ = (db.Index("sale_id", "sale_id"),)

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    days_overdue = db.Column(db.Integer, default=0)
    amount = db.Column(db.Numeric(20, 2), nullable=False, default=Decimal("0.00"))
    sale_id = db.Column(db.Integer, db.ForeignKey("sales.id"), nullable=True)


class Bill(db.Model):
    __tablename__ = "bills"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    type = db.Column(db.String(80), default="Bill")
    due_in_days = db.Column(db.Integer, default=0)
    amount = db.Column(db.Numeric(20, 2), nullable=False, default=Decimal("0.00"))


# class Transaction(db.Model):
#     __tablename__ = "transactions"

#     id = db.Column(db.Integer, primary_key=True)
#     shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
#     name = db.Column(db.String(160), nullable=False)
#     time = db.Column(db.String(80), default="Just now")
#     amount = db.Column(db.Numeric(20, 2), default=Decimal("0.00"))
#     direction = db.Column(db.String(10), default="in")

class Transaction(db.Model):
    __tablename__ = "transactions"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    name = db.Column(db.String(160), nullable=False)
    time = db.Column(db.String(80), default="Just now")  # legacy label, kept for backward compatibility
    created_at = db.Column(db.DateTime, default=utcnow)
    amount = db.Column(db.Numeric(20, 2), nullable=False, default=Decimal("0.00"))
    direction = db.Column(db.String(10), default="in")


class Supplier(db.Model):
    __tablename__ = "suppliers"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(30), default="")
    balance_paisa = db.Column(db.Integer, nullable=False, default=0)


class Customer(db.Model):
    __tablename__ = "customers"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False, index=True)
    name = db.Column(db.String(120), nullable=False)
    phone = db.Column(db.String(30), default="")
    email = db.Column(db.String(120), default="")


class Sale(db.Model):
    __tablename__ = "sales"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    customer_name = db.Column(db.String(120), nullable=False)
    total_paisa = db.Column(db.Integer, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="paid")
    created_at = db.Column(db.DateTime, default=utcnow)
    items = db.relationship("SaleItem", backref="sale", cascade="all, delete-orphan")


class SaleItem(db.Model):
    __tablename__ = "sale_items"

    id = db.Column(db.Integer, primary_key=True)
    sale_id = db.Column(db.Integer, db.ForeignKey("sales.id"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    product_name = db.Column(db.String(120), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    unit_price_paisa = db.Column(db.Integer, nullable=False)


class Purchase(db.Model):
    __tablename__ = "purchases"
    __table_args__ = (db.Index("supplier_id", "supplier_id"),)

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False)
    supplier_id = db.Column(db.Integer, db.ForeignKey("suppliers.id"), nullable=True)
    supplier_name = db.Column(db.String(120), nullable=False)
    total_paisa = db.Column(db.Integer, nullable=False)
    status = db.Column(db.String(20), nullable=False, default="paid")
    created_at = db.Column(db.DateTime, default=utcnow)
    items = db.relationship("PurchaseItem", backref="purchase", cascade="all, delete-orphan")


class PurchaseItem(db.Model):
    __tablename__ = "purchase_items"

    id = db.Column(db.Integer, primary_key=True)
    purchase_id = db.Column(db.Integer, db.ForeignKey("purchases.id"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False)
    product_name = db.Column(db.String(120), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    unit_cost_paisa = db.Column(db.Integer, nullable=False)


class InventoryMovement(db.Model):
    __tablename__ = "inventory_movements"

    id = db.Column(db.Integer, primary_key=True)
    shop_id = db.Column(db.Integer, db.ForeignKey("shops.id"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False, index=True)
    quantity_delta = db.Column(db.Integer, nullable=False)
    movement_type = db.Column(db.String(20), nullable=False)
    reference_id = db.Column(db.Integer, nullable=True)
    created_at = db.Column(db.DateTime, default=utcnow, nullable=False)