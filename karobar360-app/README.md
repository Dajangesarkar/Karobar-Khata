# Karobar360 — AI Financial OS (Multi-User Version)

Ab ye system **multi-user** hai — koi bhi sign up kar kay apna alag account aur apni alag shop bana sakta hai. Har user ka data (products, udhaar, bills, transactions) sirf usi ko dikhta hai, kisi aur ko nahi.

## Kya naya hai is version mein

- **Sign up / Log in / Log out** — real authentication, password hash ho kar save hoti hai (kabhi plain text nahi)
- **SQLite database** (`karobar360.db`) — pehle wali `business_data.json` ki jagah ab har user ka data database mein, properly isolated
- **Naya account = khaali shop** — koi demo/fake data nahi milta, jitna aap khud add karengi utna hi dikhega (products, udhaar, bills, transactions sab khaali shuru hote hain)
- Baaki sab pehle jaisa hi hai — responsive layout, real AI chat (Groq), Inventory/Finance/Profile sab functional

## Setup (ek dafa karna hai)

1. **Python install karein** (3.9+): https://python.org

2. **Groq API key banayen** (free, sirf AI chat features kay liye chahiye — baaki app iskay bina bhi chalega):
   - https://console.groq.com pe jayen, email/Google se sign up karein
   - "API Keys" se naya key generate karein

3. Terminal mein is folder pe jayen:
   ```
   cd karobar360-app
   python -m venv venv
   source venv/bin/activate        # Windows pe: venv\Scripts\activate
   pip install -r requirements.txt
   ```

4. `.env.example` ko `.env` mein copy karein, phir `.env` mein apni values dalein:
   ```
   GROQ_API_KEY=
   GROQ_MODEL=llama-3.3-70b-versatile
   SECRET_KEY=replace-with-a-random-secret-of-at-least-32-characters
   PORT=3000
   DATABASE_URL=postgresql+psycopg://user:password@host:5432/karobar
   ```
   `SECRET_KEY` must be a private random value of at least 32 characters. Generate one with `python -c "import secrets; print(secrets.token_hex(32))"`. The app refuses to start without it. Never commit `.env`.

5. Database schema migrate karein (first run and after every update):
   ```
   flask --app app db upgrade
   ```
   Existing databases ko upgrade karne se pehle backup lein. Latest migration legacy floating-point NPR amounts ko nearest paisa (two decimals) tak round karti hai; data repair ke liye migration intentionally reversible nahi hai. Missing legacy amounts will stop the migration for manual review.

6. Server chalayen:
   ```
   python app.py
   ```

7. Browser mein kholein: **http://localhost:3000** — pehli dafa `/signup` pe redirect hoga

## Kaise use karein

1. **Sign up** karein — naam, email, password (kam az kam 12 characters)
2. Aapki apni **khaali shop** ban jayegi — Dashboard pe "0" values dikhengi, ye normal hai
3. **Inventory** mein products add karein, **Finance** mein udhaar/transactions add karein, **Profile** mein business ka naam set karein
4. Use Finance to register customers and suppliers, record itemized sales and purchases, and download sale invoices. Sales/purchases update stock and cash or receivable/payable balances.
5. Monetary balances, product prices, and legacy transactions are stored with two-decimal NPR precision; itemized sale and purchase totals use integer paisa.
6. Multiple log karke test karein — har account ka data bilkul alag rahega (maine khud test kiya hai — do accounts banaye, dono ka data poori tarah separate raha)

## Database ka data kahan hai

Sab kuch `karobar360.db` file mein hai (isi folder mein khud ban jati hai jab pehli dafa `python app.py` chalayen). Agar kabhi sab data reset karna ho — bas is file ko delete kar dein aur server dobara start karein, nayi khaali database ban jayegi.

## Files

- `app.py` — Flask backend: sari routes login-protected hain, har route sirf current logged-in user ki shop ka data deta/leta hai
- `models.py` — Tenant-scoped users, shops, customers, suppliers, products, sales, purchases, and inventory movements
- `migrations/` — Alembic schema migrations (`flask --app app db upgrade`)
- `auth.py` — Signup, login, logout routes
- `templates/login.html`, `templates/signup.html` — Auth pages
- `templates/index.html` — Main app (login required)
- `static/css/style.css` — Poori styling (auth pages + app, responsive)
- `static/js/app.js` — Dashboard render, Inventory/Finance/Profile views, AI chat, 401 par login pe redirect
- `requirements.txt` — Flask, Flask-Login, Flask-SQLAlchemy, python-dotenv, requests
- `.env` / `.env.example` — apni Groq key + SECRET_KEY (kabhi share ya GitHub pe push na karein)
- `karobar360.db` — SQLite database (pehli run pe khud ban jati hai)

## Agar koi masla aaye

- **"ModuleNotFoundError"** → `pip install -r requirements.txt` dobara chalayen
- **Login kay baad bhi `/login` pe wapas bhej raha hai** → `.env` mein `SECRET_KEY` set honi chahiye; agar khali hai to sessions kaam nahi karengi
- **"Not logged in" error AI chat mein** → pehle sign up/login karein, phir Ask AI try karein
- **Sab data reset karna ho** → `karobar360.db` delete kar dein, server restart karein
- **Dono users ka data mix ho raha lag raha hai** → browser ka ek hi window/tab use kar rahi hain to logout kar kay dusra account try karein, ya do alag browsers (Chrome + Firefox) use karein taake cookies mix na hon

## Development status

This is an early, self-hosted SaaS starter, not a certified accounting system or a hosted production service. Forecasts, regional credit scores, and loan eligibility are not presented as computed facts. Read [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md) for limitations and the next steps. Run checks with `python -m unittest discover -s tests`; GitHub Actions runs this suite on pull requests.

Copy `.env.example` to `.env` and set `SECRET_KEY` to a generated random value (`python -c "import secrets; print(secrets.token_hex(32))"`). For HTTPS set `COOKIE_SECURE=true`. Use a production WSGI server, PostgreSQL, backups and monitoring for a real deployment; the built-in development server and SQLite are for local development only. Back up data before applying migrations.
