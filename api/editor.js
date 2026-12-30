import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EDIT_COOKIE, tokenFor, isEditAllowed, cleanAndEnsureTracking } from "./_tracking.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "8mb"
    }
  }
};

function readBaseHtml(v) {
  const file = v === "b" ? "base_b.html" : "base_a.html";
  return fs.readFileSync(path.join(__dirname, "..", file), "utf8");
}

async function getLatestVariantRecord(v) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return null;
  try {
    const { list } = await import("@vercel/blob");
    const { blobs } = await list({ prefix: `v3ab-live-${v}-` });
    if (!blobs || !blobs.length) return null;
    blobs.sort((x, y) => new Date(y.uploadedAt).getTime() - new Date(x.uploadedAt).getTime());
    const r = await fetch(blobs[0].url, { cache: "no-store" });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");

  const hasPasswordEnv = Boolean(process.env.EDIT_PASSWORD);
  const hasBlobEnv = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
  const authed = await isEditAllowed(req);

  if (req.method === "GET") {
    const v = String(req.query?.v || "").toLowerCase();
    if (v === "a" || v === "b") {
      if (!authed) return res.status(401).json({ ok: false, error: "팀 비밀번호 로그인이 필요합니다." });
      const rec = await getLatestVariantRecord(v);
      const html = rec?.html || readBaseHtml(v);
      return res.status(200).json({
        ok: true,
        variant: v,
        isCustom: Boolean(rec?.html),
        updatedAt: rec?.updatedAt || "",
        lastActor: rec?.lastActor || "초기 원본",
        html
      });
    }

    let metaA = { isCustom: false, updatedAt: "", lastActor: "초기 원본" };
    let metaB = { isCustom: false, updatedAt: "", lastActor: "초기 원본" };
    if (authed && hasBlobEnv) {
      const [recA, recB] = await Promise.all([getLatestVariantRecord("a"), getLatestVariantRecord("b")]);
      if (recA) metaA = { isCustom: true, updatedAt: recA.updatedAt || "", lastActor: recA.lastActor || "1팀" };
      if (recB) metaB = { isCustom: true, updatedAt: recB.updatedAt || "", lastActor: recB.lastActor || "1팀" };
    }

    return res.status(200).json({
      ok: true,
      hasPasswordEnv,
      hasBlobEnv,
      authenticated: authed,
      meta: { a: metaA, b: metaB }
    });
  }

  if (req.method === "POST") {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});

      if (body.action === "login") {
        if (!hasPasswordEnv) {
          return res.status(503).json({ ok: false, error: "아직 Vercel 환경변수 EDIT_PASSWORD가 설정되지 않았습니다." });
        }
        const pw = process.env.EDIT_PASSWORD || "";
        const ok = (await tokenFor(String(body.password || ""))) === (await tokenFor(pw));
        if (!ok) {
          await new Promise(r => setTimeout(r, 600));
          return res.status(401).json({ ok: false, error: "팀 비밀번호가 일치하지 않습니다." });
        }
        const tok = await tokenFor(pw);
        res.setHeader("Set-Cookie", `${EDIT_COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
        return res.status(200).json({ ok: true });
      }

      if (body.action === "logout") {
        res.setHeader("Set-Cookie", `${EDIT_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
        return res.status(200).json({ ok: true });
      }

      if (!authed) {
        return res.status(401).json({ ok: false, error: "팀 비밀번호 로그인이 필요합니다." });
      }
      if (!hasBlobEnv) {
        return res.status(503).json({ ok: false, error: "Vercel Blob 저장소(BLOB_READ_WRITE_TOKEN)가 아직 연결되지 않았습니다." });
      }

      if (body.action === "save_html") {
        const v = String(body.variant || "a").toLowerCase() === "b" ? "b" : "a";
        const rawHtml = String(body.html || "").trim();
        if (!rawHtml || rawHtml.length < 50) {
          return res.status(400).json({ ok: false, error: "저장할 HTML 내용이 너무 짧거나 비어 있습니다." });
        }
        const finalHtml = cleanAndEnsureTracking(rawHtml, v);
        const payload = {
          variant: v,
          updatedAt: new Date().toISOString(),
          lastActor: String(body.actor || "1팀"),
          note: String(body.note || ""),
          html: finalHtml
        };

        const { put, list, del } = await import("@vercel/blob");
        const prefix = `v3ab-live-${v}-`;
        const { blobs: oldBlobs } = await list({ prefix });
        const created = await put(`${prefix}${Date.now()}.json`, JSON.stringify(payload), {
          access: "public",
          addRandomSuffix: true,
          contentType: "application/json"
        });
        if (oldBlobs && oldBlobs.length > 1) {
          oldBlobs.sort((x, y) => new Date(y.uploadedAt).getTime() - new Date(x.uploadedAt).getTime());
          const toDelete = oldBlobs.slice(1).map(b => b.url).filter(u => u !== created.url);
          if (toDelete.length) await del(toDelete).catch(() => {});
        }

        return res.status(200).json({
          ok: true,
          variant: v,
          updatedAt: payload.updatedAt,
          lastActor: payload.lastActor
        });
      }

      if (body.action === "upload_image") {
        const dataUrl = String(body.dataUrl || "");
        const m = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
        if (!m) {
          return res.status(400).json({ ok: false, error: "올바른 이미지 파일 형식이 아닙니다." });
        }
        const contentType = m[1];
        const buf = Buffer.from(m[2], "base64");
        const ext = (contentType.split("/")[1] || "png").replace(/[^a-z0-9]/gi, "").slice(0, 5) || "png";
        const safeBase = String(body.filename || "image")
          .replace(/\.[^.]+$/, "")
          .replace(/[^a-zA-Z0-9_-]/g, "_")
          .slice(0, 32) || "img";
        const { put } = await import("@vercel/blob");
        const created = await put(`v3ab-img-${Date.now()}-${safeBase}.${ext}`, buf, {
          access: "public",
          addRandomSuffix: true,
          contentType
        });
        return res.status(200).json({ ok: true, url: created.url });
      }

      if (body.action === "reset") {
        const v = String(body.variant || "a").toLowerCase() === "b" ? "b" : "a";
        const { list, del } = await import("@vercel/blob");
        const { blobs } = await list({ prefix: `v3ab-live-${v}-` });
        if (blobs && blobs.length) {
          await del(blobs.map(b => b.url));
        }
        return res.status(200).json({ ok: true, variant: v });
      }

      return res.status(400).json({ ok: false, error: "지원하지 않는 요청입니다." });
    } catch (err) {
      return res.status(500).json({ ok: false, error: String(err.message || err) });
    }
  }

  return res.status(405).json({ ok: false, error: "Method Not Allowed" });
}
