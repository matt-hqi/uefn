const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const crypto = require("crypto");

// ---------------------------------------------------------------
// Filesystem storage (replaces @netlify/blobs).
//
// IMPORTANT — Render specifics: a Render *Web Service* on its own has an
// ephemeral filesystem — anything written here is wiped on every deploy
// and every restart. DATA_DIR defaults to ./data, but for data to actually
// survive deploys you need to attach a Render Disk and point DATA_DIR at
// its mount path (see README.md). Until then this still works fine for
// local dev / testing, it just won't persist on Render itself.
// ---------------------------------------------------------------
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const IMAGES_DIR = path.join(DATA_DIR, "images");
const SITE_FILE = path.join(DATA_DIR, "site.json");

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(IMAGES_DIR, { recursive: true });
}
ensureDirs();

const DEFAULT_DATA = {
  hero: { images: [] },
  store: [],
  projects: [],
  announcements: [],
  reviews: [],
  vip: [],
};

// Simple in-process write queue so concurrent requests never interleave
// writes to site.json (a real DB would give you this for free).
let writeChain = Promise.resolve();
function serialize(fn) {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

async function readData() {
  try {
    const raw = await fsp.readFile(SITE_FILE, "utf8");
    const data = JSON.parse(raw);
    return { ...DEFAULT_DATA, ...data };
  } catch (err) {
    if (err.code === "ENOENT") {
      await writeData(DEFAULT_DATA);
      return DEFAULT_DATA;
    }
    throw err;
  }
}

async function writeData(data) {
  return serialize(async () => {
    const tmp = SITE_FILE + ".tmp";
    await fsp.writeFile(tmp, JSON.stringify(data, null, 2));
    await fsp.rename(tmp, SITE_FILE);
    return data;
  });
}

// ---------- Image storage (files on disk + a small metadata index) ----------
const IMAGE_META_FILE = path.join(DATA_DIR, "images-meta.json");

async function readImageMeta() {
  try {
    return JSON.parse(await fsp.readFile(IMAGE_META_FILE, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
}

async function writeImageMeta(meta) {
  return serialize(async () => {
    const tmp = IMAGE_META_FILE + ".tmp";
    await fsp.writeFile(tmp, JSON.stringify(meta, null, 2));
    await fsp.rename(tmp, IMAGE_META_FILE);
  });
}

async function saveImage(buffer, contentType) {
  const id = crypto.randomUUID();
  await fsp.writeFile(path.join(IMAGES_DIR, id), buffer);
  const meta = await readImageMeta();
  meta[id] = { contentType, createdAt: new Date().toISOString() };
  await writeImageMeta(meta);
  return id;
}

async function getImage(id) {
  // guard against path traversal — id must be a plain UUID
  if (!/^[a-f0-9-]{10,40}$/i.test(id || "")) return null;
  const meta = (await readImageMeta())[id];
  if (!meta) return null;
  try {
    const buffer = await fsp.readFile(path.join(IMAGES_DIR, id));
    return { buffer, contentType: meta.contentType || "application/octet-stream" };
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  }
}

// ---------- Simple signed session tokens (HMAC, no external deps) ----------
function secret() {
  const s = process.env.OWNER_SECRET;
  if (!s) throw new Error("OWNER_SECRET env var is not set");
  return s;
}

function signToken(payload, ttlSeconds) {
  const body = { ...payload, exp: Date.now() + ttlSeconds * 1000 };
  const json = Buffer.from(JSON.stringify(body)).toString("base64url");
  const sig = crypto.createHmac("sha256", secret()).update(json).digest("base64url");
  return `${json}.${sig}`;
}

function verifyToken(token) {
  if (!token || !token.includes(".")) return null;
  const [json, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", secret()).update(json).digest("base64url");
  if (sig !== expected) return null;
  try {
    const body = JSON.parse(Buffer.from(json, "base64url").toString());
    if (body.exp < Date.now()) return null;
    return body;
  } catch {
    return null;
  }
}

function getBearer(req) {
  const h = req.headers.authorization || "";
  return h.startsWith("Bearer ") ? h.slice(7) : null;
}

module.exports = {
  readData,
  writeData,
  saveImage,
  getImage,
  signToken,
  verifyToken,
  getBearer,
};
