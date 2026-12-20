import { supabase, supabaseConfigured } from '../lib/supabase.js';
import {
  friendlyAuthError,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validateEmail,
} from '../lib/validation.js';
import { createTurnstileWidget } from '../lib/turnstile.js';

const form = document.querySelector('[data-forgot-form]');
const statusEl = form?.querySelector('.form-status');

if (form) {
  const turnstile = createTurnstileWidget(form.querySelector('[data-turnstile]'));
  void turnstile.init().then((ok) => {
    if (!ok) {
      setFormStatus(statusEl, 'Could not load the verification check. Refresh the page and try again.', 'error');
    }
  });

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
    if (turnstile.required && !turnstile.token) {
      setFormStatus(statusEl, 'Complete the verification check first.', 'error');
      return;
    }

    setFormBusy(form, true, 'Sending…');
    setFormStatus(statusEl, '');
    try {
      const redirectTo = new URL('./reset-password.html', document.baseURI).href;
      const options = { redirectTo };
      if (turnstile.token) options.captchaToken = turnstile.token;
      const { error } = await supabase.auth.resetPasswordForEmail(email, options);
      if (error) {
        turnstile.reset();
        setFormStatus(statusEl, friendlyAuthError(error, 'Could not send the reset email.'), 'error');
        return;
      }
      setFormStatus(
        statusEl,
        'If an account exists for that email, a reset link is on the way. Check your inbox and spam folder.',
        'success',
      );
      form.reset();
      turnstile.reset();
    } catch (error) {
      turnstile.reset();
      setFormStatus(statusEl, friendlyAuthError(error, 'Could not send the reset email.'), 'error');
    } finally {
      setFormBusy(form, false);
    }
  });
}
