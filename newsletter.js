// Newsletter signup (newsletter.html). The form posts straight to Brevo, which sends the confirmation
// email (double opt-in) and stores the address. Nothing is stored on this site.
(function () {
  'use strict';
  const form = document.getElementById('newsletterForm');
  if (!form) return;
  const email = document.getElementById('newsletterEmail');
  const consent = document.getElementById('newsletterConsent');
  const emailError = document.getElementById('newsletterEmailError');
  const consentError = document.getElementById('newsletterConsentError');
  const submit = document.getElementById('newsletterSubmit');

  // Only a Brevo form address over HTTPS is accepted, so a typo cannot send addresses anywhere else.
  function brevoAction() {
    const raw = String((window.HH_NEWSLETTER || {}).brevoFormAction || '').trim();
    if (!raw) return '';
    try {
      const u = new URL(raw);
      return u.protocol === 'https:' && /(^|\.)sibforms\.com$/.test(u.hostname) ? u.href : '';
    } catch { return ''; }
  }

  const action = brevoAction();
  if (new URLSearchParams(location.search).get('subscribed') === '1') {
    document.getElementById('newsletterDone').hidden = false;
  }
  if (!action) {
    document.getElementById('newsletterClosed').hidden = false;
    form.querySelectorAll('input,button').forEach(el => { el.disabled = true; });
    return;
  }
  form.action = action;
  // Coming back with the Back button can restore the page with the button still disabled.
  addEventListener('pageshow', () => { submit.disabled = false; });

  const valid = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
  function show(input, error, bad) {
    error.hidden = !bad;
    if (bad) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  }
  email.addEventListener('input', () => { if (!emailError.hidden) show(email, emailError, !valid(email.value.trim())); });
  consent.addEventListener('change', () => { if (!consentError.hidden) show(consent, consentError, !consent.checked); });

  form.addEventListener('submit', e => {
    email.value = email.value.trim();
    const badEmail = !valid(email.value), badConsent = !consent.checked;
    show(email, emailError, badEmail);
    show(consent, consentError, badConsent);
    if (badEmail || badConsent) {
      e.preventDefault();
      (badEmail ? email : consent).focus();
      return;
    }
    submit.disabled = true; // prevent double submits; the browser is leaving for Brevo
    // If the browser stays on this page (blocked or very slow), let the person try again.
    setTimeout(() => { submit.disabled = false; }, 8000);
  });
})();
