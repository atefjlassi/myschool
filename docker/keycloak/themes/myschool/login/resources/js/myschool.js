/*
 * F-007 MySchool login theme: progressive enhancement only (spec 1.7). Every page works without it (AC-40).
 * Loaded with `defer` from template.ftl; no inline script, no dependency, no network request.
 *  1. show/hide password buttons (hidden until this script reveals them, AC-39)
 *  2. submitting state: disable the button, show its busy label, ignore a second submit (AC-8)
 *  3. focus on load: error summary, else single alert, else the <h1> of info/error/expired pages (AC-38)
 *  4. live tick of the length rule on the new-password field (AC-23; the server stays the judge)
 */
(function () {
  'use strict';

  function each(selector, fn) {
    Array.prototype.forEach.call(document.querySelectorAll(selector), fn);
  }

  // 1. Show/hide password
  each('[data-ms-toggle]', function (button) {
    var input = document.getElementById(button.getAttribute('aria-controls'));
    if (!input) return;
    button.hidden = false;
    button.addEventListener('click', function () {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(show));
      button.setAttribute('aria-label', button.getAttribute(show ? 'data-label-hide' : 'data-label-show'));
    });
  });

  // 2. Submitting state (a double click sends one request)
  each('form', function (form) {
    form.addEventListener('submit', function (event) {
      if (form.getAttribute('data-ms-submitted') === 'true') {
        event.preventDefault();
        return;
      }
      form.setAttribute('data-ms-submitted', 'true');
      var button = form.querySelector('button[type="submit"]');
      if (!button) return;
      // Disable after the browser has captured the submitter (its name/value is still sent).
      window.setTimeout(function () {
        button.disabled = true;
        button.classList.add('is-busy');
        var busy = button.getAttribute('data-busy-label');
        var label = button.querySelector('.ms-btn-label');
        if (busy && label) label.textContent = busy;
      }, 0);
    });
  });
  // Back/forward cache: a restored page must not stay in the submitting state.
  window.addEventListener('pageshow', function (event) {
    if (!event.persisted) return;
    each('form[data-ms-submitted]', function (form) {
      form.removeAttribute('data-ms-submitted');
    });
    each('button.is-busy', function (button) {
      button.disabled = false;
      button.classList.remove('is-busy');
    });
  });

  // 3. Focus on load
  var target =
    document.getElementById('ms-error-summary') ||
    document.getElementById('ms-alert') ||
    document.querySelector('[data-autofocus-title]');
  if (target) target.focus();

  // 4. Live length tick
  var newPassword = document.getElementById('password-new');
  var rules = document.getElementById('ms-pw-rules');
  var min = rules ? parseInt(rules.getAttribute('data-min-length'), 10) : NaN;
  var lengthRule = rules ? rules.querySelector('[data-rule="length"]') : null;
  if (newPassword && lengthRule && min > 0) {
    var done = lengthRule.querySelector('.ms-rule-done');
    var update = function () {
      var ok = newPassword.value.length >= min;
      if (ok) lengthRule.classList.remove('ms-bad');
      lengthRule.classList.toggle('ms-ok', ok);
      if (done) done.hidden = !ok;
    };
    newPassword.addEventListener('input', update);
  }
})();
