// Generates assets/git-log.svg — a dark-blue `git log --graph` card built
// from the latest commit in each of the user's most recently active repos.
// Run by .github/workflows/update-git-log.yml; no dependencies, Node 22+.
//
// Env: GH_USERNAME (default divyanshsood22), GITHUB_TOKEN (optional locally,
// provided by Actions). Pass --fixture <file.json> to render from local data
// instead of the GitHub API (used for previews).

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const USERNAME = process.env.GH_USERNAME || "divyanshsood22";
const OUT = process.env.GIT_LOG_OUT || "assets/git-log.svg";
const MAX_ROWS = 6;

// Repos that must never appear: the profile repo itself (the Action's own
// update commits would feed back into the card) and automated noise.
const EXCLUDE_REPOS = new Set([
  `${USERNAME}/${USERNAME}`.toLowerCase(),
  `${USERNAME}/automated-leetcode-worker`.toLowerCase(),
]);

const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// "Merge pull request #4 from x/y\n\nfeat: real title" -> "feat: real title"
function subjectOf(message) {
  const lines = message.split("\n").map((l) => l.trim()).filter(Boolean);
  if (/^Merge (pull request|branch)/.test(lines[0] || "") && lines[1]) return lines[1];
  return lines[0] || "";
}

function relativeLabel(date, now = new Date()) {
  const day = 86_400_000;
  const startOf = (d) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const diff = Math.round((startOf(now) - startOf(date)) / day);
  if (diff <= 0) return "today";
  if (diff === 1) return "yesterday";
  if (diff < 7) return "this week";
  if (diff < 14) return "last week";
  const month = date.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return diff < 365 ? `${month} ${date.getUTCFullYear()}` : `${date.getUTCFullYear()}`;
}

async function fetchEntries() {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": `${USERNAME}-git-log`,
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const q = encodeURIComponent(`author:${USERNAME}`);
  const res = await fetch(
    `https://api.github.com/search/commits?q=${q}&sort=author-date&order=desc&per_page=100`,
    { headers },
  );
  if (!res.ok) throw new Error(`GitHub search failed: ${res.status} ${await res.text()}`);
  const { items } = await res.json();

  const seenRepos = new Set();
  const entries = [];
  for (const item of items) {
    const repo = item.repository.full_name;
    const key = repo.toLowerCase();
    if (EXCLUDE_REPOS.has(key) || seenRepos.has(key)) continue;
    if (item.author?.type === "Bot") continue;
    const subject = subjectOf(item.commit.message);
    if (!subject || /^chore: update git log/.test(subject)) continue;
    seenRepos.add(key);
    entries.push({
      sha: item.sha.slice(0, 7),
      subject,
      repo: item.repository.name === `${USERNAME}.github.io`
        ? "portfolio"
        : item.repository.name,
      date: new Date(item.commit.author.date),
    });
    if (entries.length === MAX_ROWS) break;
  }
  if (!entries.length) throw new Error("No commits found; keeping the existing card.");
  return entries;
}

function truncate(text, max) {
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
}

function renderSvg(entries, now = new Date()) {
  const W = 880, rowH = 37, top = 96;
  const H = top + entries.length * rowH + 14;
  const rows = entries.map((e, i) => {
    const y = top + i * rowH;
    const head = i === 0;
    const budget = head ? 46 : 58; // chars that fit before the date column
    const subject = truncate(e.subject, Math.max(18, budget - e.repo.length - 3));
    return `
    <g class="row" style="animation-delay:${(i * 0.35).toFixed(2)}s">
      <rect x="28" y="${y - 6}" width="12" height="12" rx="3"
        fill="${head ? "#071228" : "#2f7bff"}" stroke="#2f7bff" stroke-width="2"/>
      <text x="58" y="${y + 5}" class="hash">${esc(e.sha)}</text>${head
        ? `\n      <text x="122" y="${y + 5}" class="head">(HEAD → main)</text>` : ""}
      <text x="${head ? 252 : 122}" y="${y + 5}" class="msg">${esc(subject)}<tspan class="repo"> · ${esc(e.repo)}</tspan></text>
      <text x="${W - 34}" y="${y + 5}" class="date" text-anchor="end">${esc(relativeLabel(e.date, now))}</text>
    </g>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Recent GitHub activity as a git log">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#081631"/>
      <stop offset="1" stop-color="#040b1d"/>
    </linearGradient>
  </defs>
  <style>
    text { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 14.5px; }
    .title { fill: #dbeafe; font-weight: 700; }
    .cmd { fill: #7aa2d6; }
    .hash { fill: #60a5fa; }
    .head { fill: #38bdf8; }
    .msg { fill: #e2efff; }
    .repo { fill: #5b84c4; }
    .date { fill: #7aa2d6; font-size: 13px; }
    .row { opacity: 0; animation: rowIn 16s ease infinite; }
    .rail { transform-origin: 34px 44px; animation: railIn 16s ease infinite; }
    @keyframes rowIn {
      0% { opacity: 0; transform: translateX(-8px); }
      5%, 90% { opacity: 1; transform: translateX(0); }
      97%, 100% { opacity: 0; transform: translateX(0); }
    }
    @keyframes railIn {
      0% { transform: scaleY(0); }
      14%, 90% { transform: scaleY(1); }
      97%, 100% { transform: scaleY(1); }
    }
    @media (prefers-reduced-motion: reduce) {
      .row, .rail { animation: none; opacity: 1; }
    }
  </style>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="18" fill="url(#bg)" stroke="#14315e" stroke-width="1.5"/>
  <rect x="28" y="34" width="12" height="12" rx="3" fill="#2f7bff"/>
  <text x="52" y="46" class="title">activity</text>
  <text x="140" y="46" class="cmd">git log --graph</text>
  <line class="rail" x1="34" y1="52" x2="34" y2="${top + (entries.length - 1) * rowH}" stroke="#1d4ed8" stroke-width="2.5"/>${rows}
</svg>
`;
}

const fixtureIdx = process.argv.indexOf("--fixture");
let entries;
if (fixtureIdx !== -1) {
  const raw = JSON.parse(await readFile(process.argv[fixtureIdx + 1], "utf8"));
  entries = raw.map((e) => ({ ...e, date: new Date(e.date) }));
} else {
  entries = await fetchEntries();
}

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, renderSvg(entries));
console.log(`Wrote ${OUT} with ${entries.length} entries:`);
for (const e of entries) console.log(`  ${e.sha} ${e.subject} · ${e.repo}`);
