require("dotenv").config();
const path = require("path");
const express = require("express");
const session = require("express-session");

const app = express();
const isProd = process.env.NODE_ENV === "production" || !!process.env.VERCEL;

app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));

app.use(
  session({
    name: "etaverve.sid",
    secret: process.env.SESSION_SECRET || "dev-secret-etaverve",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);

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

if (!isProd) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Jalan di http://localhost:${port}`));
}

module.exports = app;
