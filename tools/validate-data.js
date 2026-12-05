#!/usr/bin/env node
// Validates directory-data.js. Exit code 1 on errors (used by GitHub Actions).
// Usage: node tools/validate-data.js [--strict] [--recheck] [--today=YYYY-MM-DD]
//   --strict   also fails on warnings
//   --recheck  lists every listing due for a recheck (last checked 6 or more months ago), oldest first
//   --today    checks the dates as if it were that day (used by the tests; the default is today's UTC date)
const { loadData } = require("./lib");
const R = require("../recheck.js");
const { listings, housing, labels } = loadData();
const STATES = ["Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","District of Columbia","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming"];
const CATS = ["Restaurant","Grocery","Shopping","Church","Beauty","Auto","Home","Professional","Healthcare","Childcare","Community"];
const STATUSES = Object.keys(labels);
const DENOMS = ["Orthodox","Protestant","Catholic"];
const errors = [], warnings = [];
const E = (r, m) => errors.push(`${r.id || r.name}: ${m}`), W = (r, m) => warnings.push(`${r.id || r.name}: ${m}`);
const ids = new Set(), byKey = {}, byAddr = {}, byPhone = {};
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\b(the|ethiopian|orthodox|tewahedo|church|restaurant|market|grocery|and|of|eotc|st|saint|kidus|kidist|kedus|debre)\b/g, "").replace(/[^a-z0-9]/g, "");
const todayArg = process.argv.find(a => a.startsWith("--today="));
const today = todayArg ? todayArg.slice("--today=".length) : new Date().toISOString().slice(0, 10);
if (!R.isValid(today)) { console.error("--today must be a real date written YYYY-MM-DD, for example --today=2027-03-28"); process.exit(2); }
const due = [];   // listings to re-check: the older "Last checked" date the site shows is 6 or more months old

listings.forEach(r => {
  if (!r.id || !/^[a-z0-9-]+$/.test(r.id)) E(r, "missing or malformed id");
  if (ids.has(r.id)) E(r, "duplicate id"); ids.add(r.id);
  ["name","category","city","state","status"].forEach(f => { if (!r[f]) E(r, `missing ${f}`); });
  if (!STATES.includes(r.state)) E(r, `unknown state "${r.state}"`);
  if (!CATS.includes(r.category)) E(r, `unknown category "${r.category}"`);
  if (!STATUSES.includes(r.status)) E(r, `unknown status "${r.status}"`);
  if (r.denomination && !DENOMS.includes(r.denomination)) E(r, `unknown denomination "${r.denomination}"`);
  if (r.denomination && r.category !== "Church") E(r, "denomination set on a non-church listing");
  if (r.category === "Church" && !r.denomination) W(r, "church tradition not confirmed (shown as 'not yet confirmed')");
  ["website","social","mapsUrl","source","secondSource"].forEach(f => { if (r[f] && !/^https:\/\/|^http:\/\//.test(r[f])) E(r, `${f} is not an http(s) URL`); });
  if (r.zip && !/^\d{5}$/.test(r.zip)) E(r, "zip must be 5 digits");
  if (r.phone && r.phone.replace(/\D/g, "").length !== 10) E(r, "phone should be a 10-digit US number");
  if (r.verifiedDate && !/^\d{4}-\d{2}-\d{2}$/.test(r.verifiedDate)) E(r, "verifiedDate must be YYYY-MM-DD");
  if (r.verifiedDate && r.verifiedDate > today) E(r, "verifiedDate is in the future");
  if (r.detailsChecked && !R.isValid(r.detailsChecked)) E(r, "detailsChecked must be YYYY-MM-DD");
  if (r.status === "verified") {
    if (!r.source) E(r, "verified listing has no source URL");
    if (!r.verifiedDate) E(r, "verified listing has no verifiedDate");
    if (!r.address && r.privacy !== "limited" && r.category !== "Community") W(r, "verified listing has no street address");
  }
  if (!["closed","duplicate"].includes(r.status)) {
    if (!r.source) W(r, "no source recorded");
    // Cards show verifiedDate; a place page shows detailsChecked when there is one. Whichever is older comes due first.
    const shown = [r.verifiedDate, r.detailsChecked].filter(R.isValid).sort()[0];
    if (shown && R.isDue(shown, today, R.WARN_MONTHS)) due.push({ r, date: shown });
    const k = r.state + "|" + (r.metro || r.city) + "|" + norm(r.name); (byKey[k] = byKey[k] || []).push(r.id);
    if (r.address) { const a = r.state + "|" + r.city.toLowerCase() + "|" + r.address.toLowerCase().replace(/[^a-z0-9]/g, ""); (byAddr[a] = byAddr[a] || []).push(r.id); }
    if (r.phone) { const p = r.phone.replace(/\D/g, ""); (byPhone[p] = byPhone[p] || []).push(r.id); }
  }
  if (Object.hasOwn(r, "notes")) E(r, "private notes must not be published");
  if (r.status === "verified" && r.connectionEvidence === "language-only") E(r, "language alone does not verify a community connection");
  if (r.featuredFrom || r.featuredUntil || r.featuredDetails) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.featuredFrom || "") || !/^\d{4}-\d{2}-\d{2}$/.test(r.featuredUntil || "")) E(r, "Featured needs featuredFrom and featuredUntil as YYYY-MM-DD");
    else if (r.featuredUntil < r.featuredFrom) E(r, "featuredUntil is before featuredFrom");
    else if ((Date.parse(r.featuredUntil) - Date.parse(r.featuredFrom)) / 864e5 > 30) W(r, "Featured period is longer than the 30 days sold");
    if (r.featuredDetails && r.featuredDetails.length > 280) E(r, "featuredDetails is longer than 280 characters");
    if (["closed","duplicate"].includes(r.status)) E(r, "Featured set on a hidden (closed or duplicate) listing");
  }
});
Object.values(byKey).filter(v => v.length > 1).forEach(v => warnings.push(`possible duplicate (similar name): ${v.join(", ")}`));
Object.values(byAddr).filter(v => v.length > 1).forEach(v => warnings.push(`possible duplicate (same address): ${v.join(", ")}`));
Object.values(byPhone).filter(v => v.length > 1).forEach(v => warnings.push(`possible duplicate (same phone): ${v.join(", ")}`));
// One summary line rather than one warning per listing: hundreds of listings checked in the same weeks come due together.
due.sort((a, b) => a.date.localeCompare(b.date) || a.r.id.localeCompare(b.r.id));
const over12 = due.filter(d => R.isDue(d.date, today, R.MONTHS)).length;
if (due.length) warnings.push(`recheck due: ${due.length} listing(s) last checked 6 or more months ago` + (over12 ? `, including ${over12} checked 12 or more months ago` : "") +
  `. List them all: node tools/validate-data.js --recheck. Oldest: ${due.slice(0, 3).map(d => d.r.id + " (" + d.date + ")").join(", ")}`);

housing.forEach(h => {
  ["id","type","city","state","datePosted","dateLastChecked","source"].forEach(f => { if (!h[f]) E(h, `housing missing ${f}`); });
  if (/\d+\s+\w+\s+(st|street|ave|avenue|rd|road|dr|drive|ln|lane|ct|court|blvd)\b/i.test(h.area || "")) E(h, "housing area looks like a street address (privacy)");
});

const count = s => listings.filter(r => r.status === s).length;
console.log(`Listings: ${listings.length} (verified ${count("verified")}, community ${count("community")}, needs-review ${count("needs-review")}, temporarily-closed ${count("temporarily-closed")}, closed ${count("closed")}, duplicate ${count("duplicate")}); housing: ${housing.length}`);
warnings.forEach(w => console.log("WARN  " + w));
if (process.argv.includes("--recheck")) due.forEach(d => console.log(`RECHECK ${d.date}  ${d.r.id}  ${d.r.name}, ${d.r.city}, ${d.r.state}` + (R.isDue(d.date, today, R.MONTHS) ? "  (12+ months: shows Needs recheck)" : "")));
errors.forEach(e => console.log("ERROR " + e));
console.log(`${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length || (process.argv.includes("--strict") && warnings.length) ? 1 : 0);
