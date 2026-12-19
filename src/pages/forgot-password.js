import { supabase, supabaseConfigured } from '../lib/supabase.js';
import {
  friendlyAuthError,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validateEmail,
} from '../lib/validation.js';

const form = document.querySelector('[data-forgot-form]');
const statusEl = form?.querySelector('.form-status');

if (form) {
  if (!supabaseConfigured || !supabase) {
    setFormStatus(statusEl, 'Accounts are not connected yet. Add the Supabase keys and rebuild the site.', 'error');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabaseConfigured || !supabase) {
      setFormStatus(statusEl, 'Accounts are not connected yet. Add the Supabase keys and rebuild the site.', 'error');
      return;
    }

    const email = form.elements.email.value.trim();
    const emailError = validateEmail(email);
    if (emailError) {
      showFieldErrors(form, { email: emailError });
      setFormStatus(statusEl, emailError, 'error');
      return;
    }

    showFieldErrors(form, {});
    setFormBusy(form, true, 'Sending…');
    setFormStatus(statusEl, '');
    try {
      const redirectTo = new URL('./reset-password.html', document.baseURI).href;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) {
        setFormStatus(statusEl, friendlyAuthError(error, 'Could not send the reset email.'), 'error');
        return;
      }
      setFormStatus(
        statusEl,
        'If an account exists for that email, a reset link is on the way. Check your inbox and spam folder.',
        'success',
      );
      form.reset();
    } catch (error) {
      setFormStatus(statusEl, friendlyAuthError(error, 'Could not send the reset email.'), 'error');
    } finally {
      setFormBusy(form, false);
    }
  });
}
