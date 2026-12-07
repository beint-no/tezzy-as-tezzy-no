#!/usr/bin/env node
/**
 * Checksum-verified GitHub Release installer/upgrader for @reai/site-sdk.
 * Downloads `reai-site-sdk-v<version>.tar.gz` and `.sha256` from beint-no/reai-site-examples,
 * verifies SHA-256 before extraction, and extracts cleanly into the target site directory.
 *
 * Usage:
 *   node tools/sync-sdk.mjs [--version X.Y.Z] [--dir /path/to/site] [--repo owner/name]
 *
 * When `--version` is omitted, automatically resolves the latest `sdk-v*` GitHub Release.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const args = process.argv.slice(2);
let version = "";
let targetDir = process.cwd();
let repo = "beint-no/reai-site-examples";

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--version" && args[i + 1]) version = /** @type {string} */ (args[++i]).replace(/^sdk-v|^v/, "");
  else if (a === "--dir" && args[i + 1]) targetDir = path.resolve(/** @type {string} */ (args[++i]));
  else if (a === "--repo" && args[i + 1]) repo = /** @type {string} */ (args[++i]);
  else if (a === "-h" || a === "--help") {
    process.stdout.write("Usage: node tools/sync-sdk.mjs [--version X.Y.Z] [--dir path] [--repo owner/name]\n");
    process.exit(0);
  }
}

/** @param {string} targetRepo */
async function resolveLatestSdkVersion(targetRepo) {
  /** @type {Record<string, string>} */
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "reai-sync-sdk",
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`https://api.github.com/repos/${targetRepo}/releases?per_page=30`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    throw new Error(`Failed to query latest sdk-v* release for ${targetRepo}: HTTP ${res.status} (pass --version X.Y.Z explicitly)`);
  }
  const releases = /** @type {Array<{ tag_name?: string, draft?: boolean, prerelease?: boolean }>} */ (await res.json());
  const match = releases.find(
    (r) => !r.draft && !r.prerelease && typeof r.tag_name === "string" && /^sdk-v\d+\.\d+\.\d+$/.test(r.tag_name),
  );
  if (!match?.tag_name) {
    throw new Error(`No published sdk-v* release found in ${targetRepo} (pass --version X.Y.Z explicitly)`);
  }
  return match.tag_name.slice("sdk-v".length);
}

if (!version) {
  version = await resolveLatestSdkVersion(repo);
}

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  process.stderr.write("Usage: node tools/sync-sdk.mjs [--version X.Y.Z] [--dir path] [--repo owner/name]\n");
  process.exit(2);
}

const tag = `sdk-v${version}`;
const archiveName = `reai-site-sdk-v${version}.tar.gz`;
const base = `https://github.com/${repo}/releases/download/${tag}`;

const [archiveRes, shaRes] = await Promise.all([
  fetch(`${base}/${archiveName}`, { signal: AbortSignal.timeout(30_000) }),
  fetch(`${base}/${archiveName}.sha256`, { signal: AbortSignal.timeout(15_000) }),
]);

if (!archiveRes.ok) {
  throw new Error(`Failed to download ${archiveName}: HTTP ${archiveRes.status}`);
}
if (!shaRes.ok) {
  throw new Error(`Failed to download ${archiveName}.sha256: HTTP ${shaRes.status}`);
}

const archiveBytes = new Uint8Array(await archiveRes.arrayBuffer());
const expectedSha = (await shaRes.text()).trim().split(/\s+/)[0]?.toLowerCase() || "";
const actualSha = createHash("sha256").update(archiveBytes).digest("hex");

if (!/^[0-9a-f]{64}$/.test(expectedSha) || actualSha !== expectedSha) {
  throw new Error(`SHA-256 mismatch for ${archiveName}: expected ${expectedSha}, got ${actualSha}`);
}

const tmpDir = mkdtempSync(path.join(os.tmpdir(), "reai-sdk-sync-"));
try {
  const archivePath = path.join(tmpDir, archiveName);
  writeFileSync(archivePath, archiveBytes);
  execFileSync("tar", ["-xzf", archivePath, "-C", targetDir]);
  process.stdout.write(`Installed @reai/site-sdk v${version} into ${targetDir} (sha256=${actualSha})\n`);
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
