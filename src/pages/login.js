import { supabase, supabaseConfigured } from '../lib/supabase.js';
import {
  friendlyAuthError,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validateEmail,
} from '../lib/validation.js';

const form = document.querySelector('[data-login-form]');
const statusEl = form?.querySelector('.form-status');

if (form) {
  if (!supabaseConfigured || !supabase) {
    setFormStatus(statusEl, 'Accounts are not connected yet. Add the Supabase keys and rebuild the site.', 'error');
  } else {
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (data?.session) window.location.replace('account.html');
      })
      .catch(() => {});
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabaseConfigured || !supabase) {
      setFormStatus(statusEl, 'Accounts are not connected yet. Add the Supabase keys and rebuild the site.', 'error');
      return;
    }

    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const errors = {};
    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    if (!password) errors.password = 'Password is required.';

    if (Object.keys(errors).length) {
      showFieldErrors(form, errors);
      setFormStatus(statusEl, 'Check the highlighted fields.', 'error');
      return;
    }

    showFieldErrors(form, {});
    setFormBusy(form, true, 'Signing in…');
    setFormStatus(statusEl, '');
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        setFormStatus(statusEl, friendlyAuthError(error, 'Could not sign in.'), 'error');
        return;
      }
      window.location.assign('account.html');
    } catch (error) {
      setFormStatus(statusEl, friendlyAuthError(error, 'Could not sign in.'), 'error');
    } finally {
      setFormBusy(form, false);
    }
  });
}
