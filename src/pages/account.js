import { supabase, supabaseConfigured } from '../lib/supabase.js';
import { BRANCHES, CLASS_LEVELS } from '../lib/constants.js';
import {
  collectInterests,
  escapeHtml,
  friendlyAuthError,
  initialsFrom,
  populateSelect,
  renderInterestCheckboxes,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validatePassword,
  validateProfileInput,
} from '../lib/validation.js';
import { getSignedAvatarUrl, removeAvatarFor, uploadAvatarFile } from '../lib/avatar.js';
import { getMyProfile, getSession, notifyProfileChanged, signOutAndRedirect } from '../lib/auth.js';
import { createTurnstileWidget } from '../lib/turnstile.js';

const loadingEl = document.querySelector('[data-account-loading]');
const errorEl = document.querySelector('[data-account-error]');
const contentEl = document.querySelector('[data-account-content]');
const profileForm = document.querySelector('[data-profile-form]');
const profileStatus = profileForm?.querySelector('.form-status');
const avatarPreview = document.querySelector('[data-avatar-preview]');
const avatarInput = document.querySelector('[data-avatar-input]');
const avatarStatus = document.querySelector('[data-avatar-status]');
const avatarRemove = document.querySelector('[data-avatar-remove]');
const passwordForm = document.querySelector('[data-password-form]');
const passwordStatus = passwordForm?.querySelector('.form-status');
const signOutButton = document.querySelector('[data-account-signout]');
const roleBadge = document.querySelector('[data-account-role]');
const statusBadge = document.querySelector('[data-account-status]');
const accountNameEl = document.querySelector('[data-account-name]');
const accountEmailEl = document.querySelector('[data-account-email]');
const accountAdminLink = document.querySelector('[data-account-admin]');
const accountSuspended = document.querySelector('[data-account-suspended]');
const deleteOpen = document.querySelector('[data-delete-account-open]');
const deleteModal = document.querySelector('[data-delete-account-modal]');
const deleteForm = document.querySelector('[data-delete-account-form]');
const deletePassword = document.querySelector('[data-delete-account-password]');
const deletePhrase = document.querySelector('[data-delete-account-phrase]');
const deleteSubmit = document.querySelector('[data-delete-account-submit]');
const deleteStatus = document.querySelector('[data-delete-account-status]');
const deleteCloseButtons = document.querySelectorAll('[data-delete-account-close]');
const deleteTurnstile = createTurnstileWidget(deleteForm?.querySelector('[data-turnstile]'));

let currentUser = null;
let profile = null;
let avatarRenderToken = 0;

function showError(message) {
  if (loadingEl) loadingEl.hidden = true;
  if (contentEl) contentEl.hidden = true;
  if (errorEl) {
    errorEl.hidden = false;
    const text = errorEl.querySelector('[data-account-error-message]');
    if (text) text.textContent = message;
  }
}

function showContent() {
  if (loadingEl) loadingEl.hidden = true;
  if (errorEl) errorEl.hidden = true;
  if (contentEl) contentEl.hidden = false;
}

function fillForm() {
  if (!profileForm || !profile) return;
  profileForm.elements.full_name.value = profile.full_name || '';
  profileForm.elements.email.value = profile.email || currentUser?.email || '';
  profileForm.elements.branch.value = profile.branch || '';
  profileForm.elements.class_level.value = String(profile.class_level ?? '');
  profileForm.elements.section.value = profile.section || '';
  profileForm.elements.roll.value = profile.roll || '';
  profileForm.elements.phone.value = profile.phone || '';
  profileForm.elements.bio.value = profile.bio || '';
  renderInterestCheckboxes(profileForm.querySelector('[data-interests]'), profile.interests || []);
  if (roleBadge) roleBadge.textContent = profile.role === 'admin' ? 'Admin' : 'Member';
  if (statusBadge) {
    statusBadge.textContent = String(profile.status || 'active').replace(/^./, (char) => char.toUpperCase());
    statusBadge.dataset.status = profile.status || 'active';
  }
  if (accountNameEl) accountNameEl.textContent = profile.full_name || 'Your account';
  if (accountEmailEl) accountEmailEl.textContent = profile.email || currentUser?.email || '';
  if (accountAdminLink) accountAdminLink.hidden = !(profile.role === 'admin' && profile.status === 'active');
  if (accountSuspended) accountSuspended.hidden = profile.status !== 'suspended';
}

async function renderAvatar() {
  if (!avatarPreview || !profile) return;
  const token = ++avatarRenderToken;
  const initials = escapeHtml(initialsFrom(profile.full_name, profile.email));
  avatarPreview.innerHTML = `<span class="avatar avatar--xl" aria-hidden="true">${initials}</span>`;
  if (avatarRemove) avatarRemove.disabled = !profile.avatar_path;

  if (!profile.avatar_path) return;
  const url = await getSignedAvatarUrl(profile.avatar_path, profile.avatar_updated_at);
  if (!url || token !== avatarRenderToken) return;
  avatarPreview.innerHTML = `<span class="avatar avatar--xl"><img src="${escapeHtml(url)}" alt="Your profile picture" /></span>`;
}

function configureForms() {
  populateSelect(profileForm.querySelector('[name="branch"]'), BRANCHES, { placeholder: 'Choose branch' });
  populateSelect(
    profileForm.querySelector('[name="class_level"]'),
    CLASS_LEVELS.map((level) => ({ value: String(level), label: `Class ${level}` })),
    { placeholder: 'Choose class' },
  );
}

async function init() {
  if (!supabaseConfigured || !supabase) {
    showError('Accounts are not connected yet. Add the Supabase keys and rebuild the site.');
    return;
  }

  const session = await getSession();
  if (!session) {
    window.location.replace('login.html');
    return;
  }
  currentUser = session.user;

  const loaded = await getMyProfile(currentUser.id);
  if (!loaded) {
    showError('Could not load your profile. If this keeps happening, sign out and sign in again.');
    return;
  }
  profile = loaded;

  configureForms();
  fillForm();
  showContent();
  void renderAvatar();

  let flash = null;
  try {
    flash = sessionStorage.getItem('iait-flash');
    if (flash) sessionStorage.removeItem('iait-flash');
  } catch {
    // Storage can be blocked in private browsing.
  }
  if (flash) setFormStatus(profileStatus, flash, 'error');

  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const result = validateProfileInput({
      full_name: profileForm.elements.full_name.value,
      branch: profileForm.elements.branch.value,
      class_level: profileForm.elements.class_level.value,
      section: profileForm.elements.section.value,
      roll: profileForm.elements.roll.value,
      interests: collectInterests(profileForm),
      phone: profileForm.elements.phone.value,
      bio: profileForm.elements.bio.value,
    });

    if (!result.ok) {
      showFieldErrors(profileForm, result.errors);
      setFormStatus(profileStatus, 'Check the highlighted fields.', 'error');
      return;
    }

    showFieldErrors(profileForm, {});
    setFormBusy(profileForm, true, 'Saving…');
    setFormStatus(profileStatus, '');
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update(result.value)
        .eq('id', currentUser.id)
        .select()
        .single();
      if (error) {
        setFormStatus(profileStatus, `Could not save your profile: ${error.message}`, 'error');
        return;
      }
      profile = data;
      notifyProfileChanged(profile);
      fillForm();
      void renderAvatar();
      setFormStatus(profileStatus, 'Profile saved.', 'success');
    } catch (error) {
      setFormStatus(profileStatus, `Could not save your profile: ${error.message || 'Unknown error'}`, 'error');
    } finally {
      setFormBusy(profileForm, false);
    }
  });

  if (avatarInput) {
    avatarInput.addEventListener('change', async () => {
      const file = avatarInput.files?.[0];
      if (!file) return;
      if (avatarRemove) avatarRemove.disabled = true;
      avatarInput.disabled = true;
      setFormStatus(avatarStatus, 'Preparing and uploading your avatar…');
      try {
        const updated = await uploadAvatarFile(currentUser.id, file);
        profile = updated;
        notifyProfileChanged(profile);
        await renderAvatar();
        setFormStatus(avatarStatus, 'Avatar updated.', 'success');
      } catch (error) {
        setFormStatus(avatarStatus, error.message || 'Could not upload the avatar.', 'error');
        if (avatarRemove) avatarRemove.disabled = !profile.avatar_path;
      } finally {
        avatarInput.disabled = false;
        avatarInput.value = '';
      }
    });
  }

  if (avatarRemove) {
    avatarRemove.addEventListener('click', async () => {
      if (!profile.avatar_path) return;
      avatarRemove.disabled = true;
      if (avatarInput) avatarInput.disabled = true;
      setFormStatus(avatarStatus, 'Removing your avatar…');
      try {
        const updated = await removeAvatarFor(currentUser.id, profile.avatar_path);
        profile = updated;
        notifyProfileChanged(profile);
        await renderAvatar();
        setFormStatus(avatarStatus, 'Avatar removed.', 'success');
      } catch (error) {
        setFormStatus(avatarStatus, error.message || 'Could not remove the avatar.', 'error');
        avatarRemove.disabled = !profile.avatar_path;
      } finally {
        if (avatarInput) avatarInput.disabled = false;
      }
    });
  }

  if (passwordForm) {
    passwordForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const password = passwordForm.elements.password.value;
      const confirmPassword = passwordForm.elements.confirm_password.value;
      const errors = {};
      const passwordError = validatePassword(password);
      if (passwordError) errors.password = passwordError;
      if (!confirmPassword) errors.confirm_password = 'Confirm your new password.';
      else if (password !== confirmPassword) errors.confirm_password = 'Passwords do not match.';

      if (Object.keys(errors).length) {
        showFieldErrors(passwordForm, errors);
        setFormStatus(passwordStatus, 'Check the highlighted fields.', 'error');
        return;
      }

      showFieldErrors(passwordForm, {});
      setFormBusy(passwordForm, true, 'Updating…');
      setFormStatus(passwordStatus, '');
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) {
          setFormStatus(passwordStatus, friendlyAuthError(error, 'Could not update the password.'), 'error');
          return;
        }
        passwordForm.reset();
        setFormStatus(passwordStatus, 'Password updated.', 'success');
      } catch (error) {
        setFormStatus(passwordStatus, friendlyAuthError(error, 'Could not update the password.'), 'error');
      } finally {
        setFormBusy(passwordForm, false);
      }
    });
  }

  if (signOutButton) {
    signOutButton.addEventListener('click', () => {
      void signOutAndRedirect('login.html');
    });
  }

  if (deleteOpen && deleteModal && deleteForm) {
    const deleteReady = () =>
      Boolean(deletePhrase?.value.trim() === 'DELETE' && deletePassword?.value.length);
    const deleteBusy = () => deleteForm.getAttribute('aria-busy') === 'true';

    const syncDeleteButton = () => {
      if (!deleteSubmit || deleteBusy()) return;
      deleteSubmit.disabled = !deleteReady();
    };

    const setDeleteBusy = (busy) => {
      deleteForm.setAttribute('aria-busy', String(busy));
      if (deletePassword) deletePassword.disabled = busy;
      if (deletePhrase) deletePhrase.disabled = busy;
      if (!deleteSubmit) return;
      deleteSubmit.disabled = busy || !deleteReady();
      deleteSubmit.textContent = busy ? 'Deleting account…' : 'Delete account permanently';
    };

    const closeDeleteModal = () => {
      if (deleteBusy()) return;
      deleteModal.hidden = true;
      document.documentElement.classList.remove('modal-open');
      deleteForm.reset();
      setFormStatus(deleteStatus, '');
      setDeleteBusy(false);
      deleteTurnstile.reset();
    };

    const openDeleteModal = () => {
      deleteForm.reset();
      setFormStatus(deleteStatus, '');
      deleteModal.hidden = false;
      document.documentElement.classList.add('modal-open');
      syncDeleteButton();
      window.setTimeout(() => deletePassword?.focus(), 30);
      void deleteTurnstile.init().then((ok) => {
        if (!ok && !deleteModal.hidden) {
          setFormStatus(deleteStatus, 'Could not load the verification check. Refresh the page and try again.', 'error');
        }
      });
    };

    deleteOpen.addEventListener('click', openDeleteModal);
    deleteCloseButtons.forEach((button) => button.addEventListener('click', closeDeleteModal));
    deleteModal.addEventListener('click', (event) => {
      if (event.target === deleteModal) closeDeleteModal();
    });
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !deleteModal.hidden) closeDeleteModal();
    });
    [deletePassword, deletePhrase].forEach((input) => {
      input?.addEventListener('input', syncDeleteButton);
    });

    deleteForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!deleteReady() || deleteBusy()) {
        setFormStatus(deleteStatus, 'Enter your password and type DELETE to continue.', 'error');
        return;
      }
      if (deleteTurnstile.required && !deleteTurnstile.token) {
        setFormStatus(deleteStatus, 'Complete the verification check first.', 'error');
        return;
      }

      const password = deletePassword.value;
      setDeleteBusy(true);
      setFormStatus(deleteStatus, 'Checking your password…');
      try {
        // Confirm the current password again so an unattended session cannot
        // delete the account by accident.
        const payload = { email: profile?.email || currentUser?.email || '', password };
        if (deleteTurnstile.token) payload.options = { captchaToken: deleteTurnstile.token };
        const { error: authError } = await supabase.auth.signInWithPassword(payload);
        if (authError) {
          deleteTurnstile.reset();
          setFormStatus(deleteStatus, friendlyAuthError(authError, 'Password is not correct.'), 'error');
          setDeleteBusy(false);
          return;
        }

        setFormStatus(deleteStatus, 'Deleting your account…');

        // Delete the account first. Removing the avatar first left a broken
        // profile behind if the database call failed (for example, the last
        // active admin check). An orphaned avatar after success is harmless.
        const { error: rpcError } = await supabase.rpc('delete_my_account');
        if (rpcError) {
          deleteTurnstile.reset();
          setFormStatus(deleteStatus, rpcError.message || 'Could not delete your account.', 'error');
          setDeleteBusy(false);
          return;
        }

        if (profile?.avatar_path) {
          try {
            await supabase.storage.from('avatars').remove([profile.avatar_path]);
          } catch {
            // The account is already deleted; an orphan avatar file is harmless.
          }
        }

        try {
          sessionStorage.removeItem('iait-flash');
        } catch {
          // Storage can be blocked in private browsing.
        }
        await signOutAndRedirect('index.html');
      } catch (error) {
        deleteTurnstile.reset();
        setFormStatus(deleteStatus, error?.message || 'Could not delete your account.', 'error');
        setDeleteBusy(false);
      }
    });
  }
}

void init();
