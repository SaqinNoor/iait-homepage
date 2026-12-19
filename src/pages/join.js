import { supabase, supabaseConfigured, turnstileSiteKey } from '../lib/supabase.js';
import { BRANCHES, CLASS_LEVELS } from '../lib/constants.js';
import {
  collectInterests,
  friendlyAuthError,
  populateSelect,
  renderInterestCheckboxes,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validateEmail,
  validatePassword,
  validateProfileInput,
} from '../lib/validation.js';
import { processAvatarFile, uploadAvatarBlob } from '../lib/avatar.js';

const form = document.querySelector('[data-signup-form]');
const statusEl = form?.querySelector('.form-status');
const successEl = document.querySelector('[data-signup-success]');
const turnstileWrap = document.querySelector('[data-turnstile]');

if (form) {
  populateSelect(form.querySelector('[name="branch"]'), BRANCHES, { placeholder: 'Choose branch' });
  populateSelect(
    form.querySelector('[name="class_level"]'),
    CLASS_LEVELS.map((level) => ({ value: String(level), label: `Class ${level}` })),
    { placeholder: 'Choose class' },
  );
  renderInterestCheckboxes(form.querySelector('[data-interests]'));

  const avatarInput = form.querySelector('[name="avatar"]');
  const avatarStatus = document.querySelector('[data-avatar-status]');
  const avatarPreview = document.querySelector('[data-signup-avatar-preview]');
  const avatarPreviewImg = document.querySelector('[data-signup-avatar-img]');
  let avatarBlob = null;
  let avatarError = '';
  let avatarPending = null;
  let avatarJob = 0;
  let avatarPreviewUrl = '';

  function setAvatarPreview(blob) {
    if (!avatarPreview || !avatarPreviewImg) return;
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    avatarPreviewUrl = '';
    if (!blob) {
      avatarPreviewImg.hidden = true;
      avatarPreviewImg.removeAttribute('src');
      avatarPreview.classList.remove('has-image');
      return;
    }
    avatarPreviewUrl = URL.createObjectURL(blob);
    avatarPreviewImg.src = avatarPreviewUrl;
    avatarPreviewImg.hidden = false;
    avatarPreview.classList.add('has-image');
  }

  if (avatarInput) {
    avatarInput.addEventListener('change', () => {
      const file = avatarInput.files?.[0];
      const job = ++avatarJob;
      avatarBlob = null;
      avatarError = '';
      setAvatarPreview(null);
      if (!file) {
        setFormStatus(avatarStatus, '');
        avatarPending = null;
        return;
      }
      setFormStatus(avatarStatus, 'Preparing avatar…');
      avatarPending = processAvatarFile(file)
        .then((blob) => {
          if (job !== avatarJob) return;
          avatarBlob = blob;
          setAvatarPreview(blob);
          setFormStatus(avatarStatus, `Avatar ready (${Math.round(blob.size / 1024)} KB WebP).`, 'success');
        })
        .catch((error) => {
          if (job !== avatarJob) return;
          avatarError = error.message || 'Could not prepare the avatar.';
          setAvatarPreview(null);
          setFormStatus(avatarStatus, avatarError, 'error');
        })
        .finally(() => {
          if (job === avatarJob) avatarPending = null;
        });
    });
  }

  let turnstileToken = '';
  let turnstileWidgetId = null;
  let turnstileRequired = Boolean(turnstileSiteKey);

  function resetTurnstile() {
    turnstileToken = '';
    if (window.turnstile && turnstileWidgetId !== null) {
      try {
        window.turnstile.reset(turnstileWidgetId);
      } catch {
        // The widget may already be removed.
      }
    }
  }

  function loadTurnstileScript() {
    return new Promise((resolve, reject) => {
      if (window.turnstile) {
        resolve(window.turnstile);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve(window.turnstile);
      script.onerror = () => reject(new Error('Could not load verification.'));
      document.head.appendChild(script);
    });
  }

  async function initTurnstile() {
    if (!turnstileWrap) return;
    if (!turnstileRequired) {
      turnstileWrap.hidden = true;
      return;
    }
    turnstileWrap.hidden = false;
    try {
      await loadTurnstileScript();
      if (!window.turnstile) throw new Error('Verification unavailable.');
      turnstileWidgetId = window.turnstile.render(turnstileWrap, {
        sitekey: turnstileSiteKey,
        theme: 'dark',
        callback: (token) => {
          turnstileToken = token;
        },
        'expired-callback': () => {
          turnstileToken = '';
        },
        'error-callback': () => {
          turnstileToken = '';
        },
      });
    } catch {
      setFormStatus(statusEl, 'Could not load the verification check. Refresh the page and try again.', 'error');
    }
  }

  void initTurnstile();

  if (!supabaseConfigured) {
    setFormStatus(statusEl, 'Accounts are not connected yet. Add the Supabase keys and rebuild the site.', 'error');
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!supabaseConfigured || !supabase) {
      setFormStatus(statusEl, 'Accounts are not connected yet. Add the Supabase keys and rebuild the site.', 'error');
      return;
    }

    if (avatarPending) await avatarPending;

    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const confirmPassword = form.elements.confirm_password.value;

    const profileResult = validateProfileInput({
      full_name: form.elements.full_name.value,
      branch: form.elements.branch.value,
      class_level: form.elements.class_level.value,
      section: form.elements.section.value,
      roll: form.elements.roll.value,
      interests: collectInterests(form),
      phone: form.elements.phone.value,
      bio: form.elements.bio.value,
    });
    const errors = { ...profileResult.errors };

    const emailError = validateEmail(email);
    if (emailError) errors.email = emailError;
    const passwordError = validatePassword(password);
    if (passwordError) errors.password = passwordError;
    if (!confirmPassword) errors.confirm_password = 'Confirm your password.';
    else if (password !== confirmPassword) errors.confirm_password = 'Passwords do not match.';
    if (avatarError) errors.avatar = avatarError;

    if (!profileResult.ok || Object.keys(errors).length) {
      showFieldErrors(form, errors);
      setFormStatus(statusEl, 'Check the highlighted fields.', 'error');
      return;
    }

    if (turnstileRequired && !turnstileToken) {
      setFormStatus(statusEl, 'Complete the verification check first.', 'error');
      return;
    }

    showFieldErrors(form, {});
    setFormBusy(form, true, 'Creating account…');
    setFormStatus(statusEl, '');

    try {
      const redirectTo = new URL('./account.html', document.baseURI).href;
      const options = {
        data: { ...profileResult.value },
        emailRedirectTo: redirectTo,
      };
      if (turnstileToken) options.captchaToken = turnstileToken;

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options,
      });

      if (error) {
        setFormStatus(statusEl, friendlyAuthError(error, 'Could not create the account.'), 'error');
        resetTurnstile();
        return;
      }

      if (data?.session) {
        if (avatarBlob && data.user?.id) {
          try {
            await uploadAvatarBlob(data.user.id, avatarBlob);
          } catch (avatarUploadError) {
            sessionStorage.setItem(
              'iait-flash',
              `Your account was created, but the avatar upload failed: ${avatarUploadError.message}`,
            );
          }
        }
        setFormStatus(statusEl, 'Account created. Opening your account…', 'success');
        window.location.assign('account.html');
        return;
      }

      // Email confirmation is on (or the address is already registered).
      form.hidden = true;
      if (successEl) {
        successEl.hidden = false;
        const emailTarget = successEl.querySelector('[data-signup-email]');
        if (emailTarget) emailTarget.textContent = email;
        const avatarNote = successEl.querySelector('[data-avatar-confirm-note]');
        if (avatarNote) avatarNote.hidden = !avatarBlob;
        const loginEmail = successEl.querySelector('[data-signup-login]');
        if (loginEmail) loginEmail.setAttribute('href', 'login.html');
      }
      setFormStatus(statusEl, '');
    } catch (error) {
      setFormStatus(statusEl, friendlyAuthError(error, 'Could not create the account.'), 'error');
      resetTurnstile();
    } finally {
      setFormBusy(form, false);
    }
  });
}
