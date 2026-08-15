const express = require("express");
const crypto = require("crypto");
const { readData, writeData, saveImage, getImage, signToken, verifyToken, getBearer } = require("../lib/utils");

const router = express.Router();

// Body parsers: JSON everywhere, with a bumped limit on /upload for the
// base64-encoded image payload (mirrors the old 3.5 Mo cap).
router.use(express.json({ limit: "6mb" }));

// ---------------------------------------------------------------
// GET/POST /api/data
// ---------------------------------------------------------------
router.get("/data", async (req, res) => {
  const data = await readData();
  res.json(data);
});

router.post("/data", async (req, res) => {
  const session = verifyToken(getBearer(req));
  if (!session || session.role !== "owner") {
    return res.status(401).json({ error: "Non autorisé." });
  }

  const allowed = ["hero", "store", "projects", "announcements", "reviews", "vip"];
  if (!allowed.includes(req.body.section)) {
    return res.status(400).json({ error: "Section inconnue." });
  }

  const data = await readData();
  data[req.body.section] = req.body.value;
  await writeData(data);
  res.json({ ok: true, data });
});

// ---------------------------------------------------------------
// GET/POST/DELETE /api/reviews
// ---------------------------------------------------------------
router.get("/reviews", async (req, res) => {
  const data = await readData();
  res.json(data.reviews);
});

router.post("/reviews", async (req, res) => {
  try {
    const body = req.body || {};
    const name = (body.name || "").toString().trim().slice(0, 60);
    const role = (body.role || "").toString().trim().slice(0, 60);
    const text = (body.text || "").toString().trim().slice(0, 400);
    const rating = Math.min(5, Math.max(1, parseInt(body.rating, 10) || 5));

    if (!name || !text) return res.status(400).json({ error: "Nom et avis requis." });

    const review = {
      id: crypto.randomUUID(),
      name,
      role: role || "Client",
      text,
      rating,
      date: new Date().toISOString(),
    };

    const data = await readData();
    data.reviews.unshift(review);
    data.reviews = data.reviews.slice(0, 100);
    await writeData(data);
    res.status(201).json(review);
  } catch (err) {
    console.error("POST /api/reviews error:", err);
    res.status(500).json({ error: `Erreur serveur avis: ${err.message || "inconnue"}` });
  }
});

router.delete("/reviews", async (req, res) => {
  const session = verifyToken(getBearer(req));
  if (!session || session.role !== "owner") return res.status(401).json({ error: "Non autorisé." });

  const id = req.query.id;
  const data = await readData();
  data.reviews = data.reviews.filter((r) => r.id !== id);
  await writeData(data);
  res.json({ ok: true });
});

// ---------------------------------------------------------------
// POST /api/upload
// ---------------------------------------------------------------
const MAX_BYTES = 3.5 * 1024 * 1024;

router.post("/upload", async (req, res) => {
  try {
    const session = verifyToken(getBearer(req));
    if (!session || session.role !== "owner") return res.status(401).json({ error: "Non autorisé." });

    const { dataBase64, contentType } = req.body || {};
    if (!dataBase64 || !contentType) return res.status(400).json({ error: "Fichier manquant." });
    if (!contentType.startsWith("image/")) return res.status(400).json({ error: "Seules les images sont acceptées." });

    const buffer = Buffer.from(dataBase64, "base64");
    if (buffer.length > MAX_BYTES) {
      return res.status(413).json({ error: "Image trop lourde (3,5 Mo max). Compressez-la ou utilisez une URL externe." });
    }

    const id = await saveImage(buffer, contentType);
    res.status(201).json({ url: `/api/image?id=${id}` });
  } catch (err) {
    console.error("POST /api/upload error:", err);
    res.status(500).json({ error: `Erreur serveur upload: ${err.message || "inconnue"}` });
  }
});

// ---------------------------------------------------------------
// GET /api/image
// ---------------------------------------------------------------
router.get("/image", async (req, res) => {
  try {
    const id = req.query.id;
    if (!id) return res.status(400).send("id manquant.");

    const image = await getImage(id);
    if (!image) return res.status(404).send("Image introuvable.");

    res.set("Content-Type", image.contentType);
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.send(image.buffer);
  } catch (err) {
    console.error("GET /api/image error:", err);
    res.status(500).send(`Erreur serveur image: ${err.message || "inconnue"}`);
  }
});

// ---------------------------------------------------------------
// POST /api/owner-login
// ---------------------------------------------------------------
router.post("/owner-login", (req, res) => {
  const expected = process.env.OWNER_PASSWORD;
  if (!expected) return res.status(500).json({ error: "OWNER_PASSWORD non configuré sur Render." });

  if ((req.body || {}).password !== expected) {
    return res.status(401).json({ error: "Mot de passe incorrect." });
  }

  const token = signToken({ role: "owner" }, 60 * 60 * 12); // 12h session
  res.json({ token });
});

// ---------------------------------------------------------------
// GET /api/discord-callback  (OAuth2 redirect target — hit by the browser,
// not by app.js's fetch helper)
// ---------------------------------------------------------------
const GUILD_ID = process.env.DISCORD_GUILD_ID || "1537533696595464282";
const ROLE_ID = process.env.DISCORD_ROLE_ID || "1537539633452163122";

router.get("/discord-callback", async (req, res) => {
  const siteUrl = process.env.SITE_URL || `${req.protocol}://${req.get("host")}`;
  const code = req.query.code;

  if (!code) return res.redirect(`${siteUrl}/?vip=error&reason=no_code`);

  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  const botToken = process.env.DISCORD_BOT_TOKEN;
  const redirectUri = process.env.DISCORD_REDIRECT_URI || `${siteUrl}/api/discord-callback`;

  if (!clientId || !clientSecret || !botToken) {
    return res.redirect(`${siteUrl}/?vip=error&reason=config`);
  }

  try {
    const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenRes.ok) return res.redirect(`${siteUrl}/?vip=error&reason=token_exchange`);
    const tokenData = await tokenRes.json();

    const userRes = await fetch("https://discord.com/api/users/@me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) return res.redirect(`${siteUrl}/?vip=error&reason=identify`);
    const user = await userRes.json();

    const memberRes = await fetch(`https://discord.com/api/guilds/${GUILD_ID}/members/${user.id}`, {
      headers: { Authorization: `Bot ${botToken}` },
    });

    let hasRole = false;
    if (memberRes.ok) {
      const member = await memberRes.json();
      hasRole = Array.isArray(member.roles) && member.roles.includes(ROLE_ID);
    }

    const session = signToken(
      {
        role: "vip",
        hasRole,
        userId: user.id,
        username: `${user.username}${user.discriminator && user.discriminator !== "0" ? "#" + user.discriminator : ""}`,
        avatar: user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png` : null,
      },
      60 * 60 * 6 // 6h session
    );

    res.redirect(`${siteUrl}/?vip=${hasRole ? "ok" : "denied"}&session=${session}`);
  } catch (err) {
    console.error("GET /api/discord-callback error:", err);
    res.redirect(`${siteUrl}/?vip=error&reason=exception`);
  }
});

module.exports = router;
