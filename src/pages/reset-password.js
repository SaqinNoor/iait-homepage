import { supabase, supabaseConfigured } from '../lib/supabase.js';
import {
  friendlyAuthError,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validatePassword,
} from '../lib/validation.js';

const form = document.querySelector('[data-reset-form]');
const statusEl = form?.querySelector('.form-status');
const loadingEl = document.querySelector('[data-reset-loading]');
const expiredEl = document.querySelector('[data-reset-expired]');
const cardEl = document.querySelector('[data-reset-card]');

function showExpired(message = '') {
  if (loadingEl) loadingEl.hidden = true;
  if (cardEl) cardEl.hidden = true;
  if (expiredEl) {
    expiredEl.hidden = false;
    const detail = expiredEl.querySelector('[data-reset-expired-message]');
    if (detail && message) detail.textContent = message;
  }
}

function showForm() {
  if (loadingEl) loadingEl.hidden = true;
  if (expiredEl) expiredEl.hidden = true;
  if (cardEl) cardEl.hidden = false;
}

if (form) {
  if (!supabaseConfigured || !supabase) {
    showExpired('Accounts are not connected yet. Add the Supabase keys and rebuild the site.');
  } else {
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const queryParams = new URLSearchParams(window.location.search);
    const urlError =
      hashParams.get('error_description') || queryParams.get('error_description') || '';
    if (urlError) showExpired(urlError.replace(/\+/g, ' '));

    let ready = false;
    function readyWithSession(session) {
      if (ready) return;
      ready = true;
      if (session) showForm();
      else showExpired('This reset link is invalid or has expired. Request a new one.');
    }

    if (urlError) {
      // Do not override the expired-link state with an existing session.
      ready = true;
    }

    supabase.auth.onAuthStateChange((event, session) => {
      if (urlError) return;
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        const current = session;
        window.setTimeout(() => {
          if (current) readyWithSession(current);
        }, 0);
      }
    });

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (urlError) return;
        if (data?.session) readyWithSession(data.session);
        else {
          window.setTimeout(() => {
            if (!ready && !urlError) readyWithSession(null);
          }, 1500);
        }
      })
      .catch(() => showExpired('Could not check your reset link. Request a new one.'));

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const password = form.elements.password.value;
      const confirmPassword = form.elements.confirm_password.value;
      const errors = {};
      const passwordError = validatePassword(password);
      if (passwordError) errors.password = passwordError;
      if (!confirmPassword) errors.confirm_password = 'Confirm your password.';
      else if (password !== confirmPassword) errors.confirm_password = 'Passwords do not match.';
      if (Object.keys(errors).length) {
        showFieldErrors(form, errors);
        setFormStatus(statusEl, 'Check the highlighted fields.', 'error');
        return;
      }

      showFieldErrors(form, {});
      setFormBusy(form, true, 'Updating password…');
      setFormStatus(statusEl, '');
      let updated = false;
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setFormStatus(statusEl, friendlyAuthError(error, 'Could not update the password.'), 'error');
          return;
        }
        updated = true;
        form.reset();
        setFormStatus(statusEl, 'Password updated. Opening your account…', 'success');
        window.setTimeout(() => window.location.assign('account.html'), 900);
      } catch (error) {
        setFormStatus(statusEl, friendlyAuthError(error, 'Could not update the password.'), 'error');
      } finally {
        if (!updated) setFormBusy(form, false);
      }
    });
  }
}
