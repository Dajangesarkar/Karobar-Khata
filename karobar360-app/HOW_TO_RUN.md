# Karobar360 — Apni Laptop Pe Chalane Ki Guide

Ye ek AI-powered business dashboard hai (chhotay dukaandaron kay liye) — Python se bana hai, apni laptop pe free mein chalta hai.

## Zaroorat kya hai

- **Python** (version 3.9 ya usse naya) — https://python.org se download karein
  - Install karte waqt **"Add Python to PATH"** ka checkbox zaroor tick karein
- Koi bhi terminal — Windows pe **Git Bash** ya **Command Prompt**, Mac/Linux pe normal Terminal

## Step 1 — Folder extract karein

Zip file kahin bhi extract kar lein (Desktop pe rakhna aasan rehta hai). Terminal khol kar us folder kay andar jayen:

```
cd path/to/karobar360-app
```

⚠️ **Zaroori:** terminal wahi folder khula ho jahan `app.py` aur `requirements.txt` dikh rahe hon. Check karne kay liye:
```
ls
```
(Windows Command Prompt mein `dir` likhein)

## Step 2 — Virtual environment banayen

```
python -m venv venv
```

Phir activate karein:

- **Windows (Git Bash):** `source venv/Scripts/activate`
- **Windows (Command Prompt):** `venv\Scripts\activate`
- **Mac/Linux:** `source venv/bin/activate`

Kaamyabi ki nishani: prompt kay shuru mein `(venv)` likha dikhega.

## Step 3 — Dependencies install karein

```
pip install -r requirements.txt
```

(Ye sab kuch sirf `venv` folder kay andar install hota hai — laptop ki asal memory nahi bharti, aur delete karna ho to bas `venv` folder mita dein.)

## Step 4 — `.env` file set karein

`.env.example` ko `.env` naam se copy karein. Usay kholein (Notepad ya kisi bhi editor se) aur `SECRET_KEY` ko ek private random value (kam az kam 32 characters) se replace karein:

```
SECRET_KEY=replace-with-a-random-secret-of-at-least-32-characters
```

Asal key banane ke liye terminal mein `python -c "import secrets; print(secrets.token_hex(32))"` chalayein. `.env` ko GitHub par kabhi upload na karein.

**Agar AI chat features bhi chahiye** (Ask AI / اردو اسسٹنٹ):
1. https://console.groq.com pe jaa kar free sign up karein (card ki zaroorat nahi)
2. "API Keys" se ek key generate karein
3. `.env` mein `GROQ_API_KEY` kay aagay wo key paste kar dein

Agar Groq key na bhi dalein, poora app (Dashboard, Inventory, Finance, Profile) phir bhi chalega — sirf AI chat kaam nahi karega.

## Step 5 — App chalayen

```
python app.py
```

Browser mein kholein: **http://localhost:3000**

Pehli dafa khud `/signup` page pe le jayega — naam, email (fake bhi chal jayega, jaise `test@test.com`), aur password (6+ characters) se account bana lein. Har naya account **apni khaali shop** kay saath shuru hota hai.

## Agli dafa chalane kay liye (setup dobara nahi karna)

Bas ye do commands:
```
source venv/Scripts/activate     (ya jo bhi apka OS ka activate command tha)
python app.py
```

## Common masle

| Masla | Fix |
|---|---|
| `venv/bin/activate: No such file` | Windows ho to `venv/Scripts/activate` try karein, Git Bash mein hamesha forward slash `/` use karein |
| `Could not open requirements file` | Aap sahi folder mein nahi hain — `cd karobar360-app` kar kay dobara try karein |
| `No module named flask_login` | `pip install -r requirements.txt` dobara chalayen (venv activate hona chahiye) |
| Login kay baad bhi login page pe wapas aa raha hai | `.env` mein `SECRET_KEY` khali na chhoren, koi bhi text daal dein |
| AI chat "Not logged in" ya error de raha hai | Pehle account bana kar login karein, phir try karein |
