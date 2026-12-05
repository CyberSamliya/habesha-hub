// "Needs recheck" for directory listings: one date rule, shared by the pages and tools/validate-data.js.
// A listing needs a recheck from the day its "Last checked" date turns 12 calendar months old (a check made on the
// 31st, or on February 29, is due on the last day of a shorter month). The pages work this out in the visitor's own
// calendar date when they are viewed, so the static state and place pages never go stale and the build never
// depends on the day it runs. The data check warns from 6 months, so there is time to re-check a listing first.
// "Needs verification" (needs-review) listings never get the label: their status already says so.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  root.HHRecheck = api;
  // Static pages mark the element to label with data-checked="YYYY-MM-DD" (the date shown beside it).
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { api.decorate(document); });
  else api.decorate(document);
})(this, function () {
  'use strict';
  var MONTHS = 12, WARN_MONTHS = 6, LABEL = 'Needs recheck';
  var NOTE = 'This listing was last checked 12 or more months ago. Details may have changed, so confirm them with the business before you go.';
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function addMonths(iso, n) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10), t = y * 12 + m - 1 + n, Y = Math.floor(t / 12), M = t % 12 + 1;
    return Y + '-' + pad(M) + '-' + pad(Math.min(d, new Date(Date.UTC(Y, M, 0)).getUTCDate()));
  }
  // A real calendar date written YYYY-MM-DD (adding no months leaves it unchanged only if the month and day exist).
  function isValid(iso) { return typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) && +iso.slice(8, 10) >= 1 && addMonths(iso, 0) === iso; }
  function isDue(checked, today, months) { return isValid(checked) && isValid(today) && today >= addMonths(checked, months == null ? MONTHS : months); }
  function appliesTo(status) { return status === 'verified' || status === 'community' || status === 'temporarily-closed'; }
  function localToday(date) { var d = date || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  // Adds the label after each due status badge, or the note after a "Last checked" line marked data-recheck-note.
  function decorate(scope) {
    var today = localToday();
    Array.prototype.forEach.call(scope.querySelectorAll('[data-checked]'), function (el) {
      if (el.hasAttribute('data-recheck-done') || !isDue(el.getAttribute('data-checked'), today)) return;
      el.setAttribute('data-recheck-done', '');
      var add, note = el.hasAttribute('data-recheck-note');
      if (note) { add = document.createElement('p'); add.className = 'recheck-note'; add.lang = 'en'; add.textContent = NOTE; }
      else { add = document.createElement(el.tagName === 'P' ? 'p' : 'span'); add.className = 'badge s-recheck'; add.textContent = LABEL; }
      el.parentNode.insertBefore(add, el.nextSibling);
      if (!note && el.tagName !== 'P') el.parentNode.insertBefore(document.createTextNode(' '), add);
    });
  }
  return { MONTHS: MONTHS, WARN_MONTHS: WARN_MONTHS, LABEL: LABEL, NOTE: NOTE, addMonths: addMonths, isValid: isValid, isDue: isDue, appliesTo: appliesTo, localToday: localToday, decorate: decorate };
});
