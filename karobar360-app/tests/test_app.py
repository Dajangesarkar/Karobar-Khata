import os
import subprocess
import sys
import tempfile
import unittest


TEST_DIR = tempfile.TemporaryDirectory()
os.environ["SECRET_KEY"] = "test-only-secret-key-value-that-is-long-enough"
os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(TEST_DIR.name, "test.db")
os.environ["FLASK_DEBUG"] = "false"

from app import app, db  # noqa: E402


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
        return self.client.post(
            "/signup",
            data={"name": "Test Owner", "email": email, "password": "test-password"},
            follow_redirects=False,
        )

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

    def test_api_requires_authentication(self):
        response = self.client.get("/api/dashboard")
        self.assertEqual(response.status_code, 401)

    def test_shop_data_is_isolated_between_accounts(self):
        self.assertEqual(self.signup("first@example.com").status_code, 302)
        created = self.client.post(
            "/api/products",
            json={"name": "Rice", "stock_qty": 5, "reorder_level": 1, "price": 100},
        )
        self.assertEqual(created.status_code, 200)
        product_id = created.get_json()["product"]["id"]

        self.client.get("/logout")
        self.assertEqual(self.signup("second@example.com").status_code, 302)
        dashboard = self.client.get("/api/dashboard")
        self.assertEqual(dashboard.status_code, 200)
        self.assertEqual(dashboard.get_json()["products"], [])
        self.assertEqual(self.client.delete(f"/api/products/{product_id}").status_code, 404)

    def test_rejects_negative_and_non_finite_financial_values(self):
        self.signup("owner@example.com")
        negative_stock = self.client.post(
            "/api/products",
            json={"name": "Rice", "stock_qty": -1, "reorder_level": 0, "price": 100},
        )
        self.assertEqual(negative_stock.status_code, 400)

        nan_transaction = self.client.post(
            "/api/transactions",
            json={"name": "Invalid amount", "amount": "NaN", "direction": "in"},
        )
        self.assertEqual(nan_transaction.status_code, 400)

        negative_due_days = self.client.post(
            "/api/bills",
            json={"name": "Rent", "amount": 1000, "due_in_days": -1},
        )
        self.assertEqual(negative_due_days.status_code, 400)

    def test_suppliers_sales_and_purchases_are_tenant_scoped(self):
        self.signup("owner@example.com")
        supplier = self.client.post("/api/suppliers", json={"name": "Nepal Supplies", "phone": "9841000000"})
        self.assertEqual(supplier.status_code, 201)

        sale = self.client.post("/api/sales", json={"customer_name": "Walk-in", "amount": "1250.50", "status": "paid"})
        self.assertEqual(sale.status_code, 201)
        self.assertEqual(sale.get_json()["sale"]["total_paisa"], 125050)

        purchase = self.client.post("/api/purchases", json={"supplier_name": "Nepal Supplies", "amount": "500.25", "status": "paid"})
        self.assertEqual(purchase.status_code, 201)
        self.assertEqual(purchase.get_json()["purchase"]["total_paisa"], 50025)

        pdf = self.client.get(f"/api/sales/{sale.get_json()['sale']['id']}/invoice.pdf")
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf.headers["Content-Type"], "application/pdf")

        self.client.get("/logout")
        self.signup("other@example.com")
        self.assertEqual(self.client.get("/api/suppliers").get_json()["suppliers"], [])
        self.assertEqual(self.client.get("/api/sales").get_json()["sales"], [])
        self.assertEqual(self.client.get("/api/purchases").get_json()["purchases"], [])


if __name__ == "__main__":
    unittest.main()
