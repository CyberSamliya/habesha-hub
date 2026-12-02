"use strict";window.HH_EXTRA_TRANSLATIONS = { ...(window.HH_EXTRA_TRANSLATIONS || {}), "Ethiopian Embassy": "የኢትዮጵያ ኤምባሲ" };

const search = document.querySelector(".embassy-search");
const query = document.getElementById("embassy-query");
const category = document.getElementById("embassy-category");
const results = document.getElementById("embassy-results");
const services = Array.from(document.querySelectorAll(".embassy-grid article"), card => ({
  card,
  terms: (card.textContent + " " + card.dataset.search).normalize("NFKC").toLowerCase()
}));

function showMatches() {
  const words = query.value.normalize("NFKC").trim().toLowerCase().split(/\s+/);
  let count = 0;
  for (const { card, terms } of services) {
    const matchesCategory = !category.value || category.value === card.dataset.category;
    card.hidden = !(matchesCategory && words.every(word => terms.includes(word)));
    if (!card.hidden) count++;
  }
  results.textContent = count
    ? count + (count === 1 ? " service found" : " services found")
    : "No matching services. Try a shorter search or select All services.";
}

query.addEventListener("input", showMatches);
category.addEventListener("change", showMatches);
showMatches();
search.hidden = false;
