/* node .github/scripts/check-site.js : checks every page before it can merge.
   Run from the repository root. It checks that each page:
   - has the Content-Security-Policy meta tag;
   - runs no inline script the policy does not allow (each inline script's SHA-256 must be one
     of the hashes in that page's own script-src; JSON-LD data blocks are parsed instead);
   - asks for assets with the same ?v= cache key as every other page;
   - links only to files and #anchors that exist (same-site links; outside links are skipped).
   It also checks that every page in sitemap.xml exists. Exits non-zero on the first page with
   a problem, after listing every problem it found. */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = process.cwd();
const pages = [
  ...fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")),
  ...["projects", "tools"].flatMap((d) =>
    fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith(".html")).map((f) => d + "/" + f)),
];

const problems = [];
const versions = new Map(); // ?v= value -> pages using it
const idsCache = new Map();

function idsOf(file) {
  if (!idsCache.has(file)) {
    const html = fs.readFileSync(path.join(ROOT, file), "utf8");
    idsCache.set(file, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  }
  return idsCache.get(file);
}

for (const file of pages) {
  const html = fs.readFileSync(path.join(ROOT, file), "utf8");
  const where = (msg) => problems.push(file + ": " + msg);

  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/);
  if (!csp) where("no Content-Security-Policy meta tag");
  const scriptSrc = csp ? (csp[1].match(/script-src ([^;]*)/) || [, ""])[1] : "";
  const allowed = new Set([...scriptSrc.matchAll(/'sha256-([^']+)'/g)].map((m) => m[1]));

  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const [, attrs, body] = m;
    if (/\bsrc\s*=/.test(attrs)) continue;
    if (/type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) {
      try { JSON.parse(body); } catch (e) { where("JSON-LD does not parse: " + e.message); }
      continue;
    }
    const hash = crypto.createHash("sha256").update(body, "utf8").digest("base64");
    if (!allowed.has(hash)) where("inline script sha256-" + hash + " is not allowed by the page's script-src");
  }
  if (/\son[a-z]+\s*=\s*"/i.test(html.replace(/<script\b[\s\S]*?<\/script>/gi, ""))) where("inline event handler attribute (onclick= etc.)");

  for (const m of html.matchAll(/\?v=(\d+)/g)) {
    if (!versions.has(m[1])) versions.set(m[1], new Set());
    versions.get(m[1]).add(file);
  }

  for (const m of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
    const ref = m[1];
    if (ref === "" ) { where('empty href or src'); continue; }
    if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref)) continue; // https:, mailto:, sms:, data: ...
    const [target, frag] = ref.split("#");
    const clean = target.split("?")[0];
    let resolved;
    if (clean === "") resolved = file;
    else if (clean.startsWith("/")) resolved = clean.slice(1) || "index.html";
    else resolved = path.posix.normalize(path.posix.join(path.posix.dirname(file), clean));
    if (resolved.endsWith("/")) resolved += "index.html";
    if (!fs.existsSync(path.join(ROOT, resolved))) { where('broken link "' + ref + '"'); continue; }
    if (frag && resolved.endsWith(".html") && !idsOf(resolved).has(frag)) where('no id "' + frag + '" in ' + resolved + ' (link "' + ref + '")');
  }
}

if (versions.size > 1) {
  problems.push("mixed ?v= cache keys: " + [...versions].map(([v, f]) => "?v=" + v + " in " + [...f].join(", ")).join("; "));
}

const sitemap = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
for (const m of sitemap.matchAll(/<loc>https:\/\/richardelliot\.dev\/([^<]*)<\/loc>/g)) {
  const page = m[1] === "" ? "index.html" : m[1];
  if (!fs.existsSync(path.join(ROOT, page))) problems.push("sitemap.xml lists " + page + ", which does not exist");
}

if (problems.length) {
  for (const p of problems) console.log("::error::" + p);
  process.exit(1);
}
console.log("Checked " + pages.length + " pages: policy, scripts, links and ?v=" + [...versions.keys()][0] + " all fine.");
