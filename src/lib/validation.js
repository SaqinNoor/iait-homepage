import {
  BRANCHES,
  CLASS_LEVELS,
  INTERESTS,
  LIMITS,
  PHONE_PATTERN,
  ROLES,
  ROLL_PATTERN,
  STATUSES,
} from './constants.js';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function initialsFrom(fullName, email = '') {
  const words = String(fullName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const firstGlyph = (word) => Array.from(word)[0] || '';
  if (words.length >= 2) {
    return (firstGlyph(words[0]) + firstGlyph(words[1])).toUpperCase();
  }
  if (words.length === 1) {
    return Array.from(words[0]).slice(0, 2).join('').toUpperCase();
  }
  const local = String(email || '').split('@')[0];
  return (Array.from(local).slice(0, 2).join('') || 'IA').toUpperCase();
}

export function validateEmail(email) {
  const value = String(email || '').trim();
  if (!value) return 'Email is required.';
  if (value.length > LIMITS.email) return 'Email is too long.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return 'Enter a valid email address.';
  return '';
}

export function validatePassword(password) {
  const value = String(password || '');
  if (!value) return 'Password is required.';
  if (value.length < LIMITS.passwordMin) {
    return `Use at least ${LIMITS.passwordMin} characters.`;
  }
  const byteLength = new TextEncoder().encode(value).length;
  if (byteLength > LIMITS.passwordMax) {
    return `Use a shorter password. Accented letters and emoji count as more than one character (limit ${LIMITS.passwordMax}).`;
  }
  return '';
}

export function validateProfileInput(raw = {}, { strictContact = true } = {}) {
  const errors = {};

  const fullName = String(raw.full_name ?? '').trim();
  if (!fullName) errors.full_name = 'Full name is required.';
  else if (fullName.length > LIMITS.fullName) {
    errors.full_name = `Full name must be ${LIMITS.fullName} characters or fewer.`;
  }

  const branch = String(raw.branch ?? '').trim();
  if (!BRANCHES.includes(branch)) errors.branch = 'Choose a branch.';

  const classLevel = Number(raw.class_level);
  if (!Number.isInteger(classLevel) || !CLASS_LEVELS.includes(classLevel)) {
    errors.class_level = `Choose a class from ${CLASS_LEVELS[0]} to ${CLASS_LEVELS[CLASS_LEVELS.length - 1]}.`;
  }

  const section = String(raw.section ?? '').trim();
  if (!section) errors.section = 'Section is required.';
  else if (section.length > LIMITS.section) {
    errors.section = `Section must be ${LIMITS.section} characters or fewer.`;
  }

  const roll = String(raw.roll ?? '').trim();
  if (!roll) errors.roll = 'Roll is required.';
  else if (strictContact && !ROLL_PATTERN.test(roll)) {
    errors.roll = 'Roll must be exactly 2 digits (e.g. 07).';
  } else if (roll.length > LIMITS.roll) {
    errors.roll = `Roll must be ${LIMITS.roll} characters or fewer.`;
  }

  const interests = Array.isArray(raw.interests)
    ? [...new Set(raw.interests.map((value) => String(value).trim()).filter(Boolean))]
    : [];
  if (interests.length < 1) errors.interests = 'Pick at least one discipline.';
  else if (interests.some((value) => !INTERESTS.includes(value))) {
    errors.interests = 'Pick only disciplines from the list.';
  }

  const phone = String(raw.phone ?? '').trim();
  if (strictContact && phone && !PHONE_PATTERN.test(phone)) {
    errors.phone = 'Enter an 11-digit BD number starting with 01 (e.g. 01712345678).';
  } else if (phone.length > LIMITS.phone) {
    errors.phone = `Phone must be ${LIMITS.phone} characters or fewer.`;
  }

  const bio = String(raw.bio ?? '').trim();
  if (bio.length > LIMITS.bio) {
    errors.bio = `Bio must be ${LIMITS.bio} characters or fewer.`;
  }

  const value = {
    full_name: fullName,
    branch,
    class_level: classLevel,
    section,
    roll,
    interests,
    phone: phone || null,
    bio: bio || null,
  };

  return { ok: Object.keys(errors).length === 0, errors, value };
}

export function validateRoleStatus(role, status) {
  const errors = {};
  if (!ROLES.includes(role)) errors.role = 'Choose a valid role.';
  if (!STATUSES.includes(status)) errors.status = 'Choose a valid status.';
  return { ok: Object.keys(errors).length === 0, errors };
}

export function renderInterestCheckboxes(container, selected = []) {
  if (!container) return;
  const chosen = new Set(selected || []);
  container.innerHTML = INTERESTS.map(
    (interest) =>
      `<label class="checkbox"><input type="checkbox" name="interests" value="${escapeHtml(interest)}"${
        chosen.has(interest) ? ' checked' : ''
      } /> ${escapeHtml(interest)}</label>`,
  ).join('');
}

export function collectInterests(form) {
  return Array.from(form.querySelectorAll('input[name="interests"]:checked')).map((input) => input.value);
}

export function showFieldErrors(form, errors) {
  clearFieldErrors(form);
  for (const [name, message] of Object.entries(errors || {})) {
    const inputs = form.querySelectorAll(`[name="${name}"]`);
    inputs.forEach((input) => input.setAttribute('aria-invalid', 'true'));
    const error = document.createElement('p');
    error.className = 'field-error';
    error.dataset.field = name;
    error.setAttribute('role', 'alert');
    error.textContent = message;

    const group = form.querySelector(`[data-group="${name}"]`);
    if (group) {
      group.insertAdjacentElement('afterend', error);
      continue;
    }
    const first = inputs[0];
    if (!first) continue;
    const field = first.closest('.field') || first.parentElement;
    field.appendChild(error);
  }

  const firstInput = form.querySelector('[aria-invalid="true"]');
  if (firstInput && typeof firstInput.focus === 'function') {
    firstInput.focus({ preventScroll: false });
  }
}

export function clearFieldErrors(form) {
  if (!form) return;
  form.querySelectorAll('.field-error').forEach((el) => el.remove());
  form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.removeAttribute('aria-invalid'));
}

export function clearFieldError(form, name) {
  if (!form || !name) return;
  form.querySelectorAll('.field-error').forEach((el) => {
    if (el.dataset.field === name) el.remove();
  });
  form.querySelectorAll(`[name="${name}"]`).forEach((input) => input.removeAttribute('aria-invalid'));
}

export function setFormStatus(element, message = '', state = '') {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('is-error', state === 'error');
  element.classList.toggle('is-success', state === 'success');
  element.dataset.state = state;
}

export function setFormBusy(form, busy, busyLabel = 'Working…') {
  if (!form) return;
  const submit = form.querySelector('button[type="submit"]');
  form.setAttribute('aria-busy', String(Boolean(busy)));
  if (!submit) return;
  if (busy) {
    if (!submit.dataset.label) submit.dataset.label = submit.textContent;
    submit.textContent = busyLabel;
    submit.disabled = true;
  } else {
    if (submit.dataset.label) {
      submit.textContent = submit.dataset.label;
      delete submit.dataset.label;
    }
    submit.disabled = false;
  }
}

export function populateSelect(select, options, { placeholder = null, selected = '' } = {}) {
  if (!select) return;
  const items = placeholder !== null ? [{ value: '', label: placeholder }, ...options] : options;
  select.innerHTML = items
    .map((item) => {
      const option = typeof item === 'object' ? item : { value: String(item), label: String(item) };
      const isSelected = String(option.value) === String(selected);
      return `<option value="${escapeHtml(option.value)}"${isSelected ? ' selected' : ''}>${escapeHtml(option.label)}</option>`;
    })
    .join('');
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function friendlyAuthError(error, fallback = 'Something went wrong. Try again.') {
  const message = String(error?.message || error || '').toLowerCase();
  if (!message) return fallback;
  if (message.includes('invalid login credentials')) return 'Email or password is not correct.';
  if (message.includes('email not confirmed')) {
    return 'Confirm your email first. Check your inbox for the confirmation link.';
  }
  if (message.includes('user already registered')) {
    return 'An account with this email already exists. Try signing in.';
  }
  if (message.includes('longer than 72')) {
    return 'Use a shorter password. Accented letters and emoji count as more than one character (limit 72).';
  }
  if (message.includes('roll must be exactly 2 digits')) {
    return 'Roll must be exactly 2 digits (e.g. 07).';
  }
  if (message.includes('11-digit bd phone')) {
    return 'Enter an 11-digit BD number starting with 01 (e.g. 01712345678).';
  }
  if (message.includes('choose a class from 3 to 10')) {
    return 'Choose a class from 3 to 10.';
  }
  if (message.includes('password should be at least')) {
    return `Use at least ${LIMITS.passwordMin} characters for your password.`;
  }
  if (message.includes('different from the old password') || message.includes('different from the previous password')) {
    return 'Choose a password that is different from your current one.';
  }
  if (message.includes('reauth') || message.includes('reauthenticat')) {
    return 'Sign out, sign in again, then try this change.';
  }
  if (message.includes('weak password') || message.includes('password is too weak')) {
    return 'Choose a stronger password with at least 8 characters.';
  }
  if (message.includes('signup is disabled') || message.includes('signups are disabled')) {
    return 'New signups are turned off right now.';
  }
  if (message.includes('rate limit') || message.includes('too many requests')) {
    return 'Too many attempts. Wait a minute and try again.';
  }
  if (message.includes('captcha')) return 'Verification failed. Complete the check and try again.';
  if (message.includes('failed to fetch') || message.includes('network')) {
    return 'Could not reach the server. Check your connection and try again.';
  }
  if (message.includes('database error saving new user')) {
    return 'Could not create the account. Check that the signup database trigger is installed.';
  }
  if (message.includes('invalid email') || message.includes('unable to validate email') || (message.includes('email address') && message.includes('invalid'))) {
    return 'Enter a valid email address.';
  }
  return fallback;
}
