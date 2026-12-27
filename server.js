require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");
const mongoose = require("mongoose");

const app = express();
app.use(express.json({ limit: "2mb" }));

app.use(
  session({
    name: "etaverve.sid",
    secret: process.env.SESSION_SECRET || "dev-secret",
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: "lax", maxAge: 1000 * 60 * 60 * 24 * 7 },
  })
);

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => console.log("MongoDB Atlas terhubung"))
  .catch((err) => console.error("Gagal konek MongoDB:", err));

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
const Report = mongoose.model("Report", ReportSchema);

function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();
  if (req.path.startsWith("/api/")) return res.status(401).json({ error: "Unauthorized" });
  return res.redirect("/login.html");
}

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

app.get("/", (req, res) => {
  if (req.session?.user) return res.redirect("/dashboard.html");
  return res.redirect("/login.html");
});
app.use("/images", express.static(path.join(__dirname, "public/images")));
app.get("/login.html", (req, res) => res.sendFile(path.join(__dirname, "public/login.html")));

app.get("/dashboard.html", requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, "public/dashboard.html"));
});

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

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Jalan di http://localhost:${port}`));