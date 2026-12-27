require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const mongoose = require("mongoose");

const app = express();
const isProd = process.env.NODE_ENV === "production" || !!process.env.VERCEL;

app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));

// Koneksi MongoDB Atlas dengan cache (aman untuk Vercel serverless)
let cachedConn = global._mongooseConn || null;
async function connectDB() {
  if (cachedConn && mongoose.connection.readyState === 1) return cachedConn;
  if (!process.env.MONGODB_URI) {
    throw new Error("MONGODB_URI belum diset di Environment Variables");
  }
  cachedConn = await mongoose.connect(process.env.MONGODB_URI, {
    bufferCommands: false,
  });
  global._mongooseConn = cachedConn;
  return cachedConn;
}

// Middleware pastikan DB terkoneksi sebelum route API berjalan
app.use(async (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    try {
      await connectDB();
    } catch (err) {
      console.error("MongoDB Error:", err.message);
      return res.status(500).json({ error: "Koneksi database gagal: " + err.message });
    }
  }
  next();
});

// Session disimpan di MongoDB Atlas (tidak hilang di serverless Vercel)
app.use(
  session({
    name: "etaverve.sid",
    secret: process.env.SESSION_SECRET || "dev-secret-etaverve",
    resave: false,
    saveUninitialized: false,
    store: process.env.MONGODB_URI
      ? MongoStore.create({
          mongoUrl: process.env.MONGODB_URI,
          collectionName: "sessions",
          ttl: 60 * 60 * 24 * 7,
        })
      : undefined,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);

// Skema data laporan aktif
const ReportSchema = new mongoose.Schema(
  {
    key: { type: String, unique: true, default: "active_draft" },
    studentName: { type: String, default: "" },
    monthLabel: { type: String, default: "" },
    rawPaste: { type: String, default: "" },
    rows: [
      {
        no: String,
        tanggal: String,
        pertemuan: String,
        materi: String,
        dokumentasi: String,
      },
    ],
  },
  { timestamps: true }
);
const Report = mongoose.models.Report || mongoose.model("Report", ReportSchema);

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  if (req.path.startsWith("/api/")) return res.status(401).json({ error: "Unauthorized" });
  return res.redirect("/login.html");
}

// Auth routes
app.post("/api/login", (req, res) => {
  const { username, password } = req.body || {};
  if (
    username === (process.env.AUTH_USER || "admin") &&
    password === (process.env.AUTH_PASS || "etaverve123")
  ) {
    req.session.user = username;
    return res.json({ ok: true });
  }
  return res.status(401).json({ error: "Username atau password salah" });
});

app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

// Static & Halaman
app.use("/images", express.static(path.join(__dirname, "public/images")));

app.get("/", (req, res) => {
  if (req.session?.user) return res.redirect("/dashboard.html");
  return res.redirect("/login.html");
});

app.get("/login.html", (req, res) => {
  res.sendFile(path.join(__dirname, "public/login.html"));
});

app.get("/dashboard.html", requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, "public/dashboard.html"));
});

// Report API
app.get("/api/report", requireAuth, async (req, res) => {
  let doc = await Report.findOne({ key: "active_draft" }).lean();
  if (!doc) {
    doc = (await Report.create({ key: "active_draft", rows: [] })).toObject();
  }
  res.json(doc);
});

app.put("/api/report", requireAuth, async (req, res) => {
  const { studentName = "", monthLabel = "", rawPaste = "", rows = [] } = req.body || {};
  const doc = await Report.findOneAndUpdate(
    { key: "active_draft" },
    { $set: { studentName, monthLabel, rawPaste, rows } },
    { upsert: true, new: true }
  ).lean();
  res.json(doc);
});

// Jalan di lokal jika bukan Vercel
if (!isProd) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Jalan di http://localhost:${port}`));
}

module.exports = app;