import secrets

from flask import Blueprint, render_template, request, redirect, url_for, session
from flask_login import login_user, logout_user, login_required, current_user

from models import db, User, Shop

auth_bp = Blueprint("auth", __name__)


@auth_bp.route("/signup", methods=["GET", "POST"])
def signup():
    if current_user.is_authenticated:
        return redirect(url_for("index"))

    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if not name or not email or not password:
            return render_template("signup.html", error="Naam, email aur password sab bharen.", name=name, email=email)
        if len(password) < 12:
            return render_template("signup.html", error="Password kam az kam 12 characters ka hona chahiye.", name=name, email=email)
        if User.query.filter_by(email=email).first():
            return render_template("signup.html", error="Is email se pehle hi ek account maujood hai.", name=name, email=email)

        user = User(name=name, email=email)
        user.set_password(password)
        db.session.add(user)
        db.session.flush()  # so user.id is available before we create the shop

        shop = Shop(user_id=user.id, owner_name=name, business_name=f"{name}'s Shop")
        db.session.add(shop)
        db.session.commit()

        login_user(user)
        session["_csrf_token"] = secrets.token_urlsafe(32)
        return redirect(url_for("index"))

    return render_template("signup.html")


@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    if current_user.is_authenticated:
        return redirect(url_for("index"))

    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        user = User.query.filter_by(email=email).first()
        if not user or not user.check_password(password):
            return render_template("login.html", error="Email ya password ghalat hai.", email=email)

        login_user(user)
        session["_csrf_token"] = secrets.token_urlsafe(32)
        return redirect(url_for("index"))

    return render_template("login.html")

@auth_bp.route("/logout", methods=["POST"])
@login_required
def logout():
    logout_user()
    session.clear()
    return redirect(url_for("auth.login"))
