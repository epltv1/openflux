import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT || 8080);
const MTX = process.env.MEDIAMTX_API || "http://mediamtx:9997";
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin";
const SECRET = process.env.SECRET || crypto.randomBytes(32).toString("hex");
const DATA = process.env.DATA_FILE || "./streams.json";

type Stream = { name: string; source: string; record: boolean };
let streams: Stream[] = fs.existsSync(DATA) ? JSON.parse(fs.readFileSync(DATA, "utf8")) : [];
const save = () => { fs.mkdirSync(path.dirname(DATA), { recursive: true }); fs.writeFileSync(DATA, JSON.stringify(streams, null, 2)); };

// ---- MediaMTX engine client ----
async function mtx(method: string, p: string, body?: unknown) {
  const r = await fetch(MTX + p, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`engine ${r.status}: ${await r.text()}`);
  return method === "GET" ? r.json() : null;
}
const pathConf = (s: Stream) => ({ source: s.source || "publisher", record: s.record, sourceOnDemand: false });
async function upsert(s: Stream) {
  try { await mtx("POST", `/v3/config/paths/add/${s.name}`, pathConf(s)); }
  catch { await mtx("PATCH", `/v3/config/paths/patch/${s.name}`, pathConf(s)); }
}
async function syncAll() {
  for (let i = 0; i < 20; i++) {
    try { for (const s of streams) await upsert(s); console.log(`synced ${streams.length} streams`); return; }
    catch { await new Promise((r) => setTimeout(r, 1500)); }
  }
  console.error("engine not reachable");
}

// ---- auth (signed token, 12h) ----
const sign = (exp: number) => `${exp}.${crypto.createHmac("sha256", SECRET).update(String(exp)).digest("hex")}`;
const valid = (t = "") => {
  const [exp, sig] = t.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = sign(Number(exp)).split(".")[1];
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
};
const auth: express.RequestHandler = (req, res, next) =>
  valid((req.headers.authorization || "").replace("Bearer ", "")) ? next() : void res.status(401).json({ error: "Sign in required" });

const app = express();
app.use(express.json());

app.post("/api/login", (req, res) => {
  const { user, password } = req.body || {};
  const ok = (a: string, b: string) => typeof a === "string" && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (ok(user, ADMIN_USER) && ok(password, ADMIN_PASSWORD)) return void res.json({ token: sign(Date.now() + 12 * 3600e3) });
  res.status(401).json({ error: "Wrong username or password" });
});

// bitrate = delta of bytesReceived between polls
const last = new Map<string, { b: number; t: number }>();
app.get("/api/streams", auth, async (_req, res) => {
  let live: any[] = [];
  try { live = (await mtx("GET", "/v3/paths/list"))?.items ?? []; } catch {}
  const now = Date.now();
  res.json(streams.map((s) => {
    const l = live.find((x) => x.name === s.name);
    const prev = last.get(s.name);
    const bytes = l?.inboundBytes ?? l?.bytesReceived ?? 0;
    const kbps = prev && now > prev.t && bytes >= prev.b ? Math.round(((bytes - prev.b) * 8) / (now - prev.t)) : 0;
    last.set(s.name, { b: bytes, t: now });
    return { ...s, live: !!l?.ready, viewers: l?.readers?.length ?? 0, kbps, tracks: l?.tracks ?? [] };
  }));
});

app.post("/api/streams", auth, async (req, res) => {
  const { name, source = "", record = false } = req.body || {};
  if (!/^[a-z0-9_-]{1,64}$/.test(name || "")) return void res.status(400).json({ error: "Name: lowercase letters, numbers, - and _ only" });
  if (source && !/^(rtsp|rtsps|rtmp|rtmps|srt|http|https|udp):\/\//.test(source)) return void res.status(400).json({ error: "Source must start with rtsp://, rtmp://, srt://, http://, https:// or udp://" });
  const s: Stream = { name, source, record: !!record };
  try { await upsert(s); } catch (e: any) { return void res.status(502).json({ error: e.message }); }
  streams = [...streams.filter((x) => x.name !== name), s];
  save();
  res.status(201).json(s);
});

app.delete("/api/streams/:name", auth, async (req, res) => {
  try { await mtx("DELETE", `/v3/config/paths/delete/${req.params.name}`); } catch {}
  streams = streams.filter((x) => x.name !== req.params.name);
  save();
  res.status(204).end();
});

app.use(express.static(path.resolve("web")));
app.listen(PORT, () => { console.log(`openflux on :${PORT}`); syncAll(); });
