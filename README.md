# DataPulse Analytics — Full Stack Project

## Tech Stack
- **Frontend:** HTML + CSS + Vanilla JS
- **Backend:** Node.js + Express
- **Database:** SQLite (file-based, zero setup)
- **Auth:** JWT tokens + bcrypt password hashing

## Features
- ✅ Login / Logout (JWT Auth)
- ✅ CSV Upload & Data Explorer
- ✅ Search & Filter (live)
- ✅ Chart Builder (Bar, Line, Pie, Scatter)
- ✅ Save & manage charts
- ✅ Annotations / Comments on data rows
- ✅ Export to CSV & PDF
- ✅ User Management (Admin adds/removes analysts)
- ✅ Role-based access (admin vs analyst)

---

## 🚀 Run Locally (First Time Setup)

### Step 1 — Install Node.js
Download from: https://nodejs.org (choose LTS version)

### Step 2 — Install dependencies
```bash
cd datapulse
npm install
```

### Step 3 — Start the server
```bash
npm start
```

### Step 4 — Open in browser
Go to: http://localhost:3000

### Default Login
- Email: admin@datapulse.com
- Password: admin123

---

## 🌐 Deploy to Render.com (FREE — Recommended)

Render.com is the easiest free hosting for Node.js apps.

### Step 1 — Push to GitHub
1. Create account at https://github.com
2. Create new repository (name: datapulse)
3. Upload all project files

Or use Git:
```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR_USERNAME/datapulse.git
git push -u origin main
```

### Step 2 — Deploy on Render
1. Go to https://render.com → Sign up (free)
2. Click "New +" → "Web Service"
3. Connect your GitHub repo
4. Fill in:
   - **Name:** datapulse-analytics
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment:** Node
5. Add Environment Variable:
   - Key: `JWT_SECRET`
   - Value: (any long random string, e.g. `mySecretKey2025XYZ`)
6. Click "Create Web Service"

Your app goes live at: `https://datapulse-analytics.onrender.com`

---

## 🌐 Deploy to Railway.app (Alternative Free)

1. Go to https://railway.app → Sign up with GitHub
2. "New Project" → "Deploy from GitHub repo"
3. Select your repo → Railway auto-detects Node.js
4. Add env var: `JWT_SECRET = yourSecretHere`
5. Done! Live URL provided automatically

---

## ⚠️ Production Notes

1. Change `JWT_SECRET` to a strong random string before deploying
2. SQLite works fine for small teams (up to ~50 analysts, millions of rows)
3. For larger scale → migrate to PostgreSQL (Render offers free PostgreSQL too)
4. Uploaded CSV files are stored on server — on Render free tier, files reset on restart. For permanent storage → use AWS S3 or Cloudinary

---

## Folder Structure
```
datapulse/
├── server.js          ← Backend API (Node + Express)
├── package.json       ← Dependencies
├── .env               ← Secrets (don't commit this!)
├── .gitignore
├── public/
│   ├── index.html     ← Frontend (Single Page App)
│   ├── style.css      ← All styling
│   └── app.js         ← Frontend logic
└── uploads/           ← Auto-created, stores uploaded CSV data
```
