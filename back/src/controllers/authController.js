const argon2 = require("argon2");
const jwt = require("jsonwebtoken");
const { pool } = require("../config/db");
const { IS_PRODUCTION } = require("../config/app");

const ACCESS_EXPIRES = () => process.env.JWT_EXPIRES_IN || "15m";
const REFRESH_EXPIRES = () => process.env.JWT_REFRESH_EXPIRES_IN || "7d";

const signAccessToken = (admin) =>
  jwt.sign({ id: admin.id, email: admin.email, role: admin.role }, process.env.JWT_SECRET, {
    expiresIn: ACCESS_EXPIRES(),
  });

const refreshCookieOptions = {
  httpOnly: true,
  secure: IS_PRODUCTION,
  sameSite: IS_PRODUCTION ? "strict" : "lax",
  path: "/api/auth",
};

// Hash factice pour garder un temps de réponse constant quand l'email n'existe pas
let dummyHashPromise;
const getDummyHash = () => (dummyHashPromise ||= argon2.hash("dummy-password-for-timing"));

/* ----------------------------------
   Login
---------------------------------- */
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Find admin
    const { rows } = await pool.query(
      "SELECT id, email, password_hash, role, is_active FROM admins WHERE email = $1",
      [email]
    );

    const admin = rows[0];

    // Vérifie toujours un hash (même factice) pour ne pas révéler l'existence du compte
    let passwordMatch = false;
    try {
      passwordMatch = await argon2.verify(admin?.password_hash || (await getDummyHash()), password);
    } catch {
      passwordMatch = false; // hash invalide (ex. compte invité sans mot de passe)
    }

    if (!admin || !passwordMatch || !admin.is_active) {
      return res.status(401).json({ error: "Identifiants invalides" });
    }

    const token = signAccessToken(admin);
    const refreshToken = jwt.sign({ id: admin.id }, process.env.JWT_REFRESH_SECRET, {
      expiresIn: REFRESH_EXPIRES(),
    });

    // Refresh token en cookie HttpOnly, limité aux routes /api/auth
    res.cookie("refreshToken", refreshToken, {
      ...refreshCookieOptions,
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 jours
    });

    res.json({
      token,
      admin: {
        id: admin.id,
        email: admin.email,
        role: admin.role,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
};

/* ----------------------------------
   Refresh Token
---------------------------------- */
const refreshTokenHandler = async (req, res) => {
  try {
    const refreshToken = req.cookies.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({ error: "Refresh token required" });
    }

    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);

    // Relit le compte : un admin supprimé ou désactivé ne peut plus se reconnecter,
    // et le rôle vient toujours de la base
    const { rows } = await pool.query(
      "SELECT id, email, role, is_active FROM admins WHERE id = $1",
      [decoded.id]
    );
    if (!rows.length || !rows[0].is_active) {
      res.clearCookie("refreshToken", refreshCookieOptions);
      return res.status(401).json({ error: "Invalid refresh token" });
    }

    res.json({ token: signAccessToken(rows[0]) });
  } catch (err) {
    res.status(401).json({ error: "Invalid refresh token" });
  }
};

/* ----------------------------------
   Logout
---------------------------------- */
const logout = (req, res) => {
  res.clearCookie("refreshToken", refreshCookieOptions);
  // Anciens cookies posés sans path précis
  res.clearCookie("refreshToken");
  res.json({ message: "Logged out" });
};

module.exports = {
  login,
  refreshTokenHandler,
  logout,
};
