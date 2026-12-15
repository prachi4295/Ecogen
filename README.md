# ECOGEN — Everyday Sustainable Living Hub + EcoChat AI

**ECOGEN** is a sustainable living web app with an embedded **EcoChat AI** assistant powered by the Google Gemini API. It runs with zero npm dependencies locally via Node.js and deploys seamlessly to Vercel using Node.js Serverless Functions so your `GEMINI_API_KEY` never touches the browser.

**Live Demo:** https://ecogen-plum.vercel.app

---

## Features

- **Daily Habits** — Interactive daily eco-checklist, live completion progress ring, and a **CO₂ Saved by Category** chart (`Chart.js`).
- **Home Bills** — **Monthly Bill & Power Calculator** to estimate electricity usage and costs.
- **Food & Pantry** — **Food & Expiry Tracker** to help reduce household food waste.
- **Sorting & Swaps** — **"Which Bin Does It Go In?"** waste-sorting guide and **Simple Money-Saving Swaps**.
- **EcoChat AI Widget** — Floating chat assistant with model selection, automatic `404` model fallback, and a backend Gemini API proxy.
- **Dark Mode** — Built-in light and dark theme toggle.

---

## Tech Stack

- **Frontend:** HTML5, Tailwind CSS (CDN), Chart.js, Lucide Icons (`public/index.html`)
- **Backend (Local):** Zero-dependency Node.js `http` server (`server.js`)
- **Backend (Vercel):** Node.js Serverless Functions (`api/status.js`, `api/models.js`, `api/chat.js`) sharing `lib/gemini.js`
- **AI:** Google Gemini REST API (`generativelanguage.googleapis.com`)

---

## Project Structure

```text
Ecogen/
├── api/
│   ├── chat.js           # POST /api/chat — Gemini generateContent proxy
│   ├── models.js         # GET /api/models — lists available Gemini models
│   └── status.js         # GET /api/status — reports API configuration status
├── lib/
│   └── gemini.js         # Shared .env / env config & Gemini API helpers
├── public/
│   └── index.html        # ECOGEN single-page frontend & EcoChat UI
├── .env.example          # Sample environment variables
├── server.js             # Local Node.js server (serves public/ + /api/*)
├── start-ecochat.bat     # Windows quick-launch script
├── package.json
└── vercel.json           # Vercel config (outputDirectory: public)
```

---

## Run Locally

### Prerequisites
- [Node.js](https://nodejs.org/) `>= 22`
- A [Google Gemini API key](https://aistudio.google.com/apikey)

### Steps
1. **Clone the repository:**
   ```bash
   git clone https://github.com/prachi4295/Ecogen.git
   cd Ecogen
   ```
2. **Create `.env` from `.env.example`:**
   ```bash
   cp .env.example .env
   ```
   Set your key in `.env`:
   ```env
   GEMINI_API_KEY=AIza...
   GEMINI_MODEL=gemini-3.5-flash-lite
   PORT=3000
   ```
3. **Start the server:**
   ```bash
   npm start
   ```
   *(On Windows, you can also double-click `start-ecochat.bat`.)*
4. **Open in your browser:**
   `http://localhost:3000`

---

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/status` | Returns `{ ok, configured, defaultModel }` without exposing secrets |
| `GET` | `/api/models` | Fetches usable Gemini text-generation models |
| `POST` | `/api/chat` | Proxies chat payloads to Gemini with automatic fallback |

---

## Deploy to Vercel

1. Install and sign in to the Vercel CLI:
   ```bash
   npm i -g vercel
   vercel login
   ```
2. Link the project and add your Gemini API key:
   ```bash
   vercel link
   vercel env add GEMINI_API_KEY --environment production,preview --sensitive
   ```
3. Deploy to production:
   ```bash
   vercel --prod
   ```

> **Note:** Never commit `.env` (it is already listed in `.gitignore` and `.vercelignore`).
