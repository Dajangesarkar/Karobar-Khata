import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from decimal import Decimal


TEST_DIR = tempfile.TemporaryDirectory()
os.environ["SECRET_KEY"] = "test-only-secret-key-value-that-is-long-enough"
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(TEST_DIR.name, "test.db")
os.environ["FLASK_DEBUG"] = "false"

from app import app, db, User  # noqa: E402


class ApplicationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        app.config["TESTING"] = True

    @classmethod
    def tearDownClass(cls):
        with app.app_context():
            db.session.remove()
            db.drop_all()
        TEST_DIR.cleanup()

    def setUp(self):
        with app.app_context():
            db.session.remove()
            db.drop_all()
            db.create_all()
        self.client = app.test_client()

    def signup(self, email):
        self.client.get("/signup")
        with self.client.session_transaction() as session:
            token = session["_csrf_token"]
        return self.client.post(
            "/signup",
            data={
                "name": "Test Owner",
                "email": email,
                "password": "test-password",
                "_csrf_token": token,
            },
            follow_redirects=False,
        )

    def csrf_headers(self):
        with self.client.session_transaction() as session:
            return {"X-CSRF-Token": session["_csrf_token"]}

    def post_json(self, path, payload):
        return self.client.post(path, json=payload, headers=self.csrf_headers())

    def test_secret_key_is_required_and_debug_is_off_by_default(self):
        for key in (None, "too-short", "replace-with-a-random-secret-of-at-least-32-characters"):
            with self.subTest(key=key):
                env = os.environ.copy()
                if key is None:
                    env.pop("SECRET_KEY", None)
                else:
                    env["SECRET_KEY"] = key
                env["FLASK_DEBUG"] = "false"
                result = subprocess.run(
                    [sys.executable, "-c", "import app"],
                    cwd=os.path.dirname(os.path.dirname(__file__)),
                    env=env,
                    capture_output=True,
                    text=True,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Set SECRET_KEY", result.stderr)
        self.assertFalse(app.debug)
        self.assertTrue(app.config["SESSION_COOKIE_HTTPONLY"])
        self.assertEqual(app.config["SESSION_COOKIE_SAMESITE"], "Lax")

    def test_migration_upgrades_existing_accounts_without_deleting_them(self):
        database_path = os.path.join(TEST_DIR.name, "legacy.db")
        with sqlite3.connect(database_path) as connection:
            connection.execute(
                "CREATE TABLE users (id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL, "
                "email VARCHAR(120) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL, "
                "created_at DATETIME)"
            )
            connection.execute(
                "INSERT INTO users (id, name, email, password_hash) "
                "VALUES (1, 'Existing Owner', 'existing@example.com', 'hash')"
            )
        env = os.environ.copy()
        env["DATABASE_URL"] = "sqlite:///" + database_path
        env["SECRET_KEY"] = "migration-test-secret-key-is-long-enough"
        result = subprocess.run(
            [sys.executable, "-m", "flask", "--app", "app", "db", "upgrade"],
            cwd=os.path.dirname(os.path.dirname(__file__)),
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        with sqlite3.connect(database_path) as connection:
            user = connection.execute("SELECT name, email, role FROM users WHERE id=1").fetchone()
            self.assertEqual(user, ("Existing Owner", "existing@example.com", "owner"))
            self.assertIsNotNone(connection.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name='sales'"
            ).fetchone())
            self.assertIn(
                "supplier_id",
                {row[1] for row in connection.execute("PRAGMA table_info(purchases)")},
            )
            self.assertIn(
                "sale_id",
                {row[1] for row in connection.execute("PRAGMA table_info(udhaar_customers)")},
            )

    def test_migration_converts_legacy_money_columns_and_rounds_to_paisa(self):
        database_path = os.path.join(TEST_DIR.name, "legacy-money.db")
        with sqlite3.connect(database_path) as connection:
            connection.executescript(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY, name VARCHAR(120) NOT NULL,
                    email VARCHAR(120) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
                    created_at DATETIME
                );
                CREATE TABLE shops (
                    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL UNIQUE,
                    todays_sales FLOAT, monthly_revenue FLOAT, available_cash FLOAT,
                    net_profit_mtd FLOAT
                );
                CREATE TABLE products (
                    id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL,
                    name VARCHAR(120) NOT NULL, price FLOAT
                );
                CREATE TABLE udhaar_customers (
                    id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL,
                    name VARCHAR(120) NOT NULL, days_overdue INTEGER, amount FLOAT
                );
                CREATE TABLE bills (
                    id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL,
                    name VARCHAR(120) NOT NULL, type VARCHAR(80), due_in_days INTEGER, amount FLOAT
                );
                CREATE TABLE transactions (
                    id INTEGER PRIMARY KEY, shop_id INTEGER NOT NULL,
                    name VARCHAR(160) NOT NULL, time VARCHAR(80), created_at DATETIME,
                    amount FLOAT, direction VARCHAR(10)
                );
                INSERT INTO users (id, name, email, password_hash)
                    VALUES (1, 'Legacy Owner', 'legacy-money@example.com', 'hash');
                INSERT INTO shops (id, user_id, todays_sales, monthly_revenue, available_cash, net_profit_mtd)
                    VALUES (1, 1, 10.109, 50.125, 0.1, -2.345);
                INSERT INTO products (id, shop_id, name, price) VALUES (1, 1, 'Rice', 4.999);
                INSERT INTO udhaar_customers (id, shop_id, name, days_overdue, amount)
                    VALUES (1, 1, 'Customer', 0, 12.345);
                INSERT INTO bills (id, shop_id, name, amount) VALUES (1, 1, 'Rent', 100.004);
                INSERT INTO transactions (id, shop_id, name, amount, direction)
                    VALUES (1, 1, 'Opening balance', 0.3, 'in');
                """
            )
        env = os.environ.copy()
        env["DATABASE_URL"] = "sqlite:///" + database_path
        env["SECRET_KEY"] = "migration-test-secret-key-is-long-enough"
        result = subprocess.run(
            [sys.executable, "-m", "flask", "--app", "app", "db", "upgrade"],
            cwd=os.path.dirname(os.path.dirname(__file__)),
            env=env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        expected = {
            "shops": ("available_cash", "0.10"),
            "products": ("price", "5.00"),
            "udhaar_customers": ("amount", "12.35"),
            "bills": ("amount", "100.00"),
            "transactions": ("amount", "0.30"),
        }
        with sqlite3.connect(database_path) as connection:
            for table, (column, value) in expected.items():
                with self.subTest(table=table):
                    row = connection.execute(f'SELECT "{column}" FROM "{table}" WHERE id=1').fetchone()
                    self.assertEqual(Decimal(str(row[0])), Decimal(value))
                    declared_type = next(
                        item[2]
                        for item in connection.execute(f'PRAGMA table_info("{table}")')
                        if item[1] == column
                    )
                    self.assertEqual(declared_type, "NUMERIC(20, 2)")
            self.assertEqual(
                connection.execute("SELECT todays_sales, monthly_revenue, net_profit_mtd FROM shops").fetchone(),
                (10.11, 50.13, -2.35),
            )

    def test_api_requires_authentication(self):
        self.client.get("/signup")
        response = self.client.get("/api/dashboard")
        self.assertEqual(response.status_code, 401)

    def test_mutating_requests_require_csrf_token(self):
        self.signup("csrf@example.com")
        response = self.client.post("/api/transactions", json={"name": "Sale", "amount": "1", "direction": "in"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("CSRF", response.get_json()["error"])

    def test_non_owner_role_cannot_mutate_business_records(self):
        self.signup("viewer@example.com")
        with app.app_context():
            user = User.query.filter_by(email="viewer@example.com").first()
            user.role = "viewer"
            db.session.commit()
        response = self.post_json(
            "/api/transactions", {"name": "Cash", "amount": "10", "direction": "in"}
        )
        self.assertEqual(response.status_code, 403)

    def test_shop_data_is_isolated_between_accounts(self):
        self.assertEqual(self.signup("first@example.com").status_code, 302)
        created = self.post_json(
            "/api/products", {"name": "Rice", "stock_qty": 5, "reorder_level": 1, "price": 100}
        )
        self.assertEqual(created.status_code, 200)
        product_id = created.get_json()["product"]["id"]

        self.client.post("/logout", headers=self.csrf_headers())
        self.assertEqual(self.signup("second@example.com").status_code, 302)
        dashboard = self.client.get("/api/dashboard")
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.get_json()["products"], [])
        self.assertEqual(
            self.client.delete(
                f"/api/products/{product_id}", headers=self.csrf_headers()
            ).status_code,
            404,
        )

    def test_rejects_negative_and_non_finite_financial_values(self):
        self.signup("owner@example.com")
        negative_stock = self.post_json(
            "/api/products", {"name": "Rice", "stock_qty": -1, "reorder_level": 0, "price": 100}
        )
        self.assertEqual(negative_stock.status_code, 400)
        malformed_product = self.post_json("/api/products", ["not", "an", "object"])
        self.assertEqual(malformed_product.status_code, 400)

        nan_transaction = self.post_json(
            "/api/transactions", {"name": "Invalid amount", "amount": "NaN", "direction": "in"}
        )
        self.assertEqual(nan_transaction.status_code, 400)

        negative_due_days = self.post_json(
            "/api/bills", {"name": "Rent", "amount": 1000, "due_in_days": -1}
        )
        self.assertEqual(negative_due_days.status_code, 400)
        excess_precision = self.post_json(
            "/api/transactions", {"name": "Invalid precision", "amount": "1.001", "direction": "in"}
        )
        self.assertEqual(excess_precision.status_code, 400)

    def test_cash_transactions_accumulate_exact_paisa(self):
        self.signup("exact-money@example.com")
        self.assertEqual(
            self.post_json(
                "/api/transactions", {"name": "First", "amount": "0.10", "direction": "in"}
            ).status_code,
            200,
        )
        self.assertEqual(
            self.post_json(
                "/api/transactions", {"name": "Second", "amount": "0.20", "direction": "in"}
            ).status_code,
            200,
        )
        dashboard = self.client.get("/api/dashboard").get_json()
        self.assertEqual(dashboard["stats"]["available_cash"], 0.30)
        with app.app_context():
            user = User.query.filter_by(email="exact-money@example.com").first()
            self.assertEqual(user.shop.available_cash, Decimal("0.30"))

    def test_suppliers_sales_and_purchases_are_tenant_scoped(self):
        self.signup("owner@example.com")
        supplier = self.post_json("/api/suppliers", {"name": "Nepal Supplies", "phone": "9841000000"})
        self.assertEqual(supplier.status_code, 201)

        product = self.post_json(
            "/api/products",
            {"name": "Rice", "stock_qty": 10, "reorder_level": 1, "price": "1250.50"},
        ).get_json()["product"]
        sale = self.post_json(
            "/api/sales",
            {
                "customer_name": "Walk-in",
                "items": [{"product_id": product["id"], "quantity": 1}],
                "status": "paid",
            },
        )
        self.assertEqual(sale.status_code, 201)
        self.assertEqual(sale.get_json()["sale"]["total_paisa"], 125050)

        purchase = self.post_json(
            "/api/purchases",
            {
                "supplier_name": "Nepal Supplies",
                "items": [{"product_id": product["id"], "quantity": 1, "unit_cost": "500.25"}],
                "status": "paid",
            },
        )
        self.assertEqual(purchase.status_code, 201)
        self.assertEqual(purchase.get_json()["purchase"]["total_paisa"], 50025)

        pdf = self.client.get(f"/api/sales/{sale.get_json()['sale']['id']}/invoice.pdf")
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf.headers["Content-Type"], "application/pdf")

        self.client.post("/logout", headers=self.csrf_headers())
        self.signup("other@example.com")
        self.assertEqual(self.client.get("/api/suppliers").get_json()["suppliers"], [])
        self.assertEqual(self.client.get("/api/sales").get_json()["sales"], [])
        self.assertEqual(self.client.get("/api/purchases").get_json()["purchases"], [])

    def test_credit_sale_and_unpaid_purchase_settle_against_cash_and_balances(self):
        self.signup("settlements@example.com")
        self.post_json("/api/suppliers", {"name": "Wholesaler"})
        product = self.post_json(
            "/api/products",
            {"name": "Item", "stock_qty": 1, "reorder_level": 0, "price": "40.25"},
        ).get_json()["product"]
        sale = self.post_json(
            "/api/sales",
            {
                "customer_name": "Asha",
                "items": [{"product_id": product["id"], "quantity": 1}],
                "status": "unpaid",
            },
        )
        self.assertEqual(sale.status_code, 201)
        unpaid = self.client.get("/api/dashboard").get_json()
        self.assertEqual(unpaid["udhaar"]["total_receivables"], 40.25)
        self.assertEqual(unpaid["stats"]["available_cash"], 0)

        self.post_json(
            "/api/purchases",
            {
                "supplier_name": "Wholesaler",
                "items": [{"product_id": product["id"], "quantity": 1, "unit_cost": "15.50"}],
                "status": "unpaid",
            },
        )
        suppliers = self.client.get("/api/suppliers").get_json()["suppliers"]
        self.assertEqual(suppliers[0]["balance_paisa"], 1550)
        purchase_id = self.client.get("/api/purchases").get_json()["purchases"][0]["id"]
        payment = self.post_json(f"/api/purchases/{purchase_id}/pay", {})
        self.assertEqual(payment.status_code, 200)
        self.assertEqual(payment.get_json()["available_cash"], -15.5)
        self.assertEqual(
            self.client.get("/api/suppliers").get_json()["suppliers"][0]["balance_paisa"],
            0,
        )

        collected = self.post_json("/api/udhaar/pay", {"name": "Asha"})
        self.assertEqual(collected.status_code, 200)
        settled = self.client.get("/api/sales").get_json()["sales"][0]
        self.assertEqual(settled["status"], "paid")

    def test_order_lines_update_inventory_and_reject_overselling(self):
        self.signup("inventory@example.com")
        self.post_json("/api/suppliers", {"name": "Local Supplier"})
        product = self.post_json(
            "/api/products",
            {"name": "Rice", "stock_qty": 5, "reorder_level": 1, "price": "100.50"},
        ).get_json()["product"]

        oversell = self.post_json(
            "/api/sales",
            {
                "customer_name": "Customer",
                "items": [
                    {"product_id": product["id"], "quantity": 3},
                    {"product_id": product["id"], "quantity": 3},
                ],
            },
        )
        self.assertEqual(oversell.status_code, 400)
        self.assertEqual(self.client.get("/api/dashboard").get_json()["products"][0]["stock_qty"], 5)

        sale = self.post_json(
            "/api/sales",
            {
                "customer_name": "Customer",
                "items": [{"product_id": product["id"], "quantity": 2}],
            },
        )
        self.assertEqual(sale.status_code, 201)
        self.assertEqual(sale.get_json()["sale"]["total_paisa"], 20100)
        self.assertEqual(self.client.get("/api/dashboard").get_json()["products"][0]["stock_qty"], 3)
        dashboard = self.client.get("/api/dashboard").get_json()
        self.assertEqual(dashboard["stats"]["today_cash_in"], 201)
        self.assertNotIn("eligibility", dashboard)
        self.assertNotIn("health_breakdown", dashboard)

        purchase = self.post_json(
            "/api/purchases",
            {
                "supplier_name": "Local Supplier",
                "items": [{"product_id": product["id"], "quantity": 4, "unit_cost": "95.25"}],
            },
        )
        self.assertEqual(purchase.status_code, 201)
        self.assertEqual(self.client.get("/api/dashboard").get_json()["products"][0]["stock_qty"], 7)
        delete_referenced = self.client.delete(
            f"/api/products/{product['id']}", headers=self.csrf_headers()
        )
        self.assertEqual(delete_referenced.status_code, 409)


if __name__ == "__main__":
    unittest.main()
