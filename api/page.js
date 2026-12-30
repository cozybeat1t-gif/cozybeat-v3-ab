import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function readBaseHtml(v) {
  const file = v === "b" ? "base_b.html" : "base_a.html";
  return fs.readFileSync(path.join(__dirname, "..", file), "utf8");
}

export default async function handler(req, res) {
  const v = String(req.query?.v || "a").toLowerCase() === "b" ? "b" : "a";
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, max-age=0");

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      const { list } = await import("@vercel/blob");
      const { blobs } = await list({ prefix: `v3ab-live-${v}-` });
      if (blobs && blobs.length > 0) {
        blobs.sort((x, y) => new Date(y.uploadedAt).getTime() - new Date(x.uploadedAt).getTime());
        const r = await fetch(blobs[0].url, { cache: "no-store" });
        if (r.ok) {
          const data = await r.json();
          if (data && data.html) {
            return res.status(200).send(data.html);
          }
        }
      }
    } catch {}
  }

  try {
    return res.status(200).send(readBaseHtml(v));
  } catch (err) {
    return res.status(500).send(`<h1>페이지를 불러오지 못했습니다</h1><p>${String(err.message || err)}</p>`);
  }
}
