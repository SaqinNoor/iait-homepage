import { supabase, supabaseConfigured } from '../lib/supabase.js';
import { BRANCHES, CLASS_LEVELS, INTERESTS, ROLES, STATUSES } from '../lib/constants.js';
import {
  collectInterests,
  escapeHtml,
  formatDate,
  populateSelect,
  renderInterestCheckboxes,
  setFormBusy,
  setFormStatus,
  showFieldErrors,
  validateProfileInput,
  validateRoleStatus,
} from '../lib/validation.js';
import {
  avatarMarkup,
  getSignedAvatarUrls,
  invalidateAvatarCache,
  removeAvatarFor,
  uploadAvatarFile,
} from '../lib/avatar.js';
import { getMyProfile, getSession, notifyProfileChanged } from '../lib/auth.js';

const loadingEl = document.querySelector('[data-admin-loading]');
const errorEl = document.querySelector('[data-admin-error]');
const noAccessEl = document.querySelector('[data-admin-noaccess]');
const dashboardEl = document.querySelector('[data-admin-dashboard]');
const statusEl = document.querySelector('[data-admin-status]');
const branchSummary = document.querySelector('[data-summary-branches]');
const classSummary = document.querySelector('[data-summary-classes]');
const rosterCount = document.querySelector('[data-roster-count]');
const rosterEl = document.querySelector('[data-roster]');
const emptyEl = document.querySelector('[data-roster-empty]');

const searchInput = document.querySelector('[data-filter-search]');
const branchFilter = document.querySelector('[data-filter-branch]');
const classFilter = document.querySelector('[data-filter-class]');
const sectionFilter = document.querySelector('[data-filter-section]');
const interestFilter = document.querySelector('[data-filter-interest]');
const statusFilter = document.querySelector('[data-filter-status]');
const roleFilter = document.querySelector('[data-filter-role]');
const resetFiltersButton = document.querySelector('[data-filter-reset]');
const exportButton = document.querySelector('[data-export-csv]');

const editModal = document.querySelector('[data-edit-modal]');
const editForm = document.querySelector('[data-edit-form]');
const editStatus = editForm?.querySelector('.form-status');
const editInterests = document.querySelector('[data-edit-interests]');

const confirmModal = document.querySelector('[data-confirm-modal]');
const confirmName = document.querySelector('[data-confirm-name]');
const confirmStatus = document.querySelector('[data-confirm-status]');
const confirmDeleteButton = document.querySelector('[data-confirm-delete]');

let currentUser = null;
let members = [];
let avatarUrls = new Map();
let editingMemberId = null;
let pendingDeleteId = null;
let confirmBusy = false;

function showAdminError(message) {
  if (loadingEl) loadingEl.hidden = true;
  if (dashboardEl) dashboardEl.hidden = true;
  if (noAccessEl) noAccessEl.hidden = true;
  if (errorEl) {
    errorEl.hidden = false;
    const target = errorEl.querySelector('[data-admin-error-message]');
    if (target) target.textContent = message;
  }
}

function showNoAccess() {
  if (loadingEl) loadingEl.hidden = true;
  if (dashboardEl) dashboardEl.hidden = true;
  if (errorEl) errorEl.hidden = true;
  if (noAccessEl) noAccessEl.hidden = false;
}

function showDashboard() {
  if (loadingEl) loadingEl.hidden = true;
  if (errorEl) errorEl.hidden = true;
  if (noAccessEl) noAccessEl.hidden = true;
  if (dashboardEl) dashboardEl.hidden = false;
}

function avatarKey(member) {
  return `${member.avatar_path}|${member.avatar_updated_at || ''}`;
}

function avatarUrlFor(member) {
  if (!member.avatar_path) return null;
  return avatarUrls.get(avatarKey(member)) || null;
}

async function ensureAvatarUrls(list) {
  const items = list
    .filter((member) => member.avatar_path)
    .map((member) => ({ path: member.avatar_path, updatedAt: member.avatar_updated_at }));
  if (!items.length) return;
  const found = await getSignedAvatarUrls(items);
  for (const [key, url] of found.entries()) avatarUrls.set(key, url);
}

function populateStaticSelects() {
  populateSelect(branchFilter, BRANCHES, { placeholder: 'All branches' });
  populateSelect(
    classFilter,
    CLASS_LEVELS.map((level) => ({ value: String(level), label: `Class ${level}` })),
    { placeholder: 'All classes' },
  );
  populateSelect(interestFilter, INTERESTS, { placeholder: 'All interests' });
  populateSelect(
    statusFilter,
    STATUSES.map((status) => ({ value: status, label: status.replace(/^./, (c) => c.toUpperCase()) })),
    { placeholder: 'All statuses' },
  );
  populateSelect(roleFilter, ROLES, { placeholder: 'All roles' });
  populateSelect(sectionFilter, [], { placeholder: 'All sections' });

  const editBranch = editForm.querySelector('[name="branch"]');
  const editClass = editForm.querySelector('[name="class_level"]');
  const editStatusSelect = editForm.querySelector('[name="status"]');
  const editRoleSelect = editForm.querySelector('[name="role"]');
  populateSelect(editBranch, BRANCHES, { placeholder: 'Choose branch' });
  populateSelect(
    editClass,
    CLASS_LEVELS.map((level) => ({ value: String(level), label: `Class ${level}` })),
    { placeholder: 'Choose class' },
  );
  populateSelect(editStatusSelect, STATUSES.map((status) => ({ value: status, label: status.replace(/^./, (c) => c.toUpperCase()) })));
  populateSelect(editRoleSelect, ROLES.map((role) => ({ value: role, label: role.replace(/^./, (c) => c.toUpperCase()) })));
}

function refreshSectionOptions() {
  const current = sectionFilter.value;
  const sections = [...new Set(members.map((member) => member.section).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  populateSelect(sectionFilter, sections, {
    placeholder: 'All sections',
    selected: sections.includes(current) ? current : '',
  });
}

function getFilteredMembers() {
  const query = searchInput.value.trim().toLowerCase();
  const branch = branchFilter.value;
  const classLevel = classFilter.value;
  const section = sectionFilter.value;
  const interest = interestFilter.value;
  const status = statusFilter.value;
  const role = roleFilter.value;

  return members.filter((member) => {
    if (branch && member.branch !== branch) return false;
    if (classLevel && String(member.class_level) !== classLevel) return false;
    if (section && member.section !== section) return false;
    if (interest && !(member.interests || []).includes(interest)) return false;
    if (status && member.status !== status) return false;
    if (role && member.role !== role) return false;
    if (query) {
      const haystack = [
        member.full_name,
        member.email,
        member.roll,
        member.section,
        member.phone,
        member.bio,
        (member.interests || []).join(' '),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
}

function renderSummary(list) {
  const branchCounts = Object.fromEntries(BRANCHES.map((branch) => [branch, 0]));
  const classCounts = Object.fromEntries(CLASS_LEVELS.map((level) => [level, 0]));
  for (const member of list) {
    if (branchCounts[member.branch] !== undefined) branchCounts[member.branch] += 1;
    if (classCounts[member.class_level] !== undefined) classCounts[member.class_level] += 1;
  }
  branchSummary.innerHTML = BRANCHES.map(
    (branch) =>
      `<div class="summary-stat"><span>${escapeHtml(branch)}</span><strong>${branchCounts[branch]}</strong></div>`,
  ).join('');
  classSummary.innerHTML = CLASS_LEVELS.map(
    (level) =>
      `<div class="summary-stat"><span>Class ${level}</span><strong>${classCounts[level]}</strong></div>`,
  ).join('');
  if (rosterCount) rosterCount.textContent = `${list.length} of ${members.length} member${members.length === 1 ? '' : 's'}`;
}

function memberCard(member) {
  const id = escapeHtml(member.id);
  const avatar = avatarMarkup(member, { size: 'md', url: avatarUrlFor(member) });
  const interests = (member.interests || [])
    .map((interest) => `<span class="chip">${escapeHtml(interest)}</span>`)
    .join('');
  const roleLabel = member.role === 'admin' ? 'Admin' : 'Member';
  const statusLabel = String(member.status || 'active').replace(/^./, (char) => char.toUpperCase());
  const isSelf = member.id === currentUser.id;

  return `
    <article class="member-card" data-member-id="${id}">
      <div class="member-card__head">
        ${avatar}
        <div class="member-card__identity">
          <h3>${escapeHtml(member.full_name)}${isSelf ? ' <span class="badge badge--self">You</span>' : ''}</h3>
          <p>${escapeHtml(member.email || '')}</p>
        </div>
        <div class="member-card__badges">
          <span class="badge badge--role-${escapeHtml(member.role)}">${escapeHtml(roleLabel)}</span>
          <span class="badge badge--status-${escapeHtml(member.status)}">${escapeHtml(statusLabel)}</span>
        </div>
      </div>

      <dl class="member-details">
        <div><dt>Branch</dt><dd>${escapeHtml(member.branch)}</dd></div>
        <div><dt>Class</dt><dd>${escapeHtml(member.class_level)}</dd></div>
        <div><dt>Section</dt><dd>${escapeHtml(member.section)}</dd></div>
        <div><dt>Roll</dt><dd>${escapeHtml(member.roll)}</dd></div>
        <div><dt>Phone</dt><dd>${escapeHtml(member.phone || '—')}</dd></div>
        <div><dt>Joined</dt><dd>${escapeHtml(formatDate(member.created_at))}</dd></div>
      </dl>

      <div class="member-interests"><span>Interests</span>${interests || '<span class="chip">None</span>'}</div>
      ${member.bio ? `<p class="member-bio">${escapeHtml(member.bio)}</p>` : ''}

      <div class="member-actions">
        <button type="button" class="btn btn--small btn--ghost" data-action="edit" data-id="${id}">Edit profile</button>
        <label class="btn btn--small btn--ghost member-avatar-upload">Upload avatar
          <input type="file" accept="image/jpeg,image/png,image/webp" data-action="avatar-file" data-id="${id}" hidden />
        </label>
        <button type="button" class="btn btn--small btn--ghost" data-action="remove-avatar" data-id="${id}"${member.avatar_path ? '' : ' disabled'}>Remove avatar</button>
        ${
          member.role === 'admin'
            ? `<button type="button" class="btn btn--small btn--ghost" data-action="demote" data-id="${id}">Demote to member</button>`
            : `<button type="button" class="btn btn--small btn--ghost" data-action="promote" data-id="${id}">Make admin</button>`
        }
        ${
          member.status === 'active'
            ? `<button type="button" class="btn btn--small btn--ghost" data-action="alumni" data-id="${id}">Mark alumni</button>
               <button type="button" class="btn btn--small btn--ghost" data-action="suspend" data-id="${id}">Suspend</button>`
            : `<button type="button" class="btn btn--small btn--ghost" data-action="reactivate" data-id="${id}">Reactivate</button>`
        }
        <button type="button" class="btn btn--small btn--danger" data-action="delete" data-id="${id}">Delete</button>
      </div>
    </article>`;
}

function applyFilters() {
  const list = getFilteredMembers();
  renderSummary(list);
  if (!list.length) {
    rosterEl.innerHTML = '';
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;
  rosterEl.innerHTML = list.map(memberCard).join('');
}

function replaceMember(updated) {
  const index = members.findIndex((member) => member.id === updated.id);
  if (index >= 0) members[index] = updated;
  else members.unshift(updated);
  refreshSectionOptions();
  applyFilters();
}

function guardRoleStatus(member, nextRole, nextStatus) {
  if (member.id === currentUser.id && (nextRole !== 'admin' || nextStatus !== 'active')) {
    return 'You cannot demote or suspend your own admin account.';
  }
  const wasActiveAdmin = member.role === 'admin' && member.status === 'active';
  const willBeActiveAdmin = nextRole === 'admin' && nextStatus === 'active';
  if (wasActiveAdmin && !willBeActiveAdmin) {
    const activeAdmins = members.filter((m) => m.role === 'admin' && m.status === 'active').length;
    if (activeAdmins <= 1) return 'You cannot remove the last active admin.';
  }
  return '';
}

async function updateMember(id, patch, successMessage) {
  const member = members.find((item) => item.id === id);
  if (!member) return;
  if (patch.role !== undefined || patch.status !== undefined) {
    const guard = guardRoleStatus(member, patch.role ?? member.role, patch.status ?? member.status);
    if (guard) {
      setFormStatus(statusEl, guard, 'error');
      return;
    }
  }

  setFormStatus(statusEl, 'Saving…');
  try {
    const { data, error } = await supabase.from('profiles').update(patch).eq('id', id).select().single();
    if (error) {
      setFormStatus(statusEl, `Could not update member: ${error.message}`, 'error');
      return;
    }
    replaceMember(data);
    if (data.id === currentUser.id) notifyProfileChanged(data);
    setFormStatus(statusEl, successMessage || 'Member updated.', 'success');
  } catch (error) {
    setFormStatus(statusEl, `Could not update member: ${error.message || 'Unknown error'}`, 'error');
  }
}

function openEditModal(member) {
  editingMemberId = member.id;
  showFieldErrors(editForm, {});
  setFormStatus(editStatus, '');
  editForm.elements.full_name.value = member.full_name || '';
  editForm.elements.email.value = member.email || '';
  editForm.elements.branch.value = member.branch || '';
  editForm.elements.class_level.value = String(member.class_level ?? '');
  editForm.elements.section.value = member.section || '';
  editForm.elements.roll.value = member.roll || '';
  editForm.elements.phone.value = member.phone || '';
  editForm.elements.bio.value = member.bio || '';
  editForm.elements.status.value = member.status || 'active';
  editForm.elements.role.value = member.role || 'member';
  renderInterestCheckboxes(editInterests, member.interests || []);
  editModal.hidden = false;
  document.documentElement.classList.add('modal-open');
  window.setTimeout(() => editForm.elements.full_name.focus(), 30);
}

function closeEditModal() {
  if (editForm?.getAttribute('aria-busy') === 'true') return;
  editModal.hidden = true;
  editingMemberId = null;
  if (!confirmModal || confirmModal.hidden) document.documentElement.classList.remove('modal-open');
}

function openConfirmModal(member) {
  pendingDeleteId = member.id;
  confirmBusy = false;
  if (confirmName) confirmName.textContent = `${member.full_name} (${member.email || 'no email'})`;
  if (confirmStatus) setFormStatus(confirmStatus, '', '');
  if (confirmDeleteButton) confirmDeleteButton.disabled = false;
  confirmModal.hidden = false;
  document.documentElement.classList.add('modal-open');
  if (confirmDeleteButton) window.setTimeout(() => confirmDeleteButton.focus(), 30);
}

function closeConfirmModal() {
  if (confirmBusy) return;
  confirmModal.hidden = true;
  pendingDeleteId = null;
  if (!editModal || editModal.hidden) document.documentElement.classList.remove('modal-open');
}

async function handleAvatarUpload(id, file) {
  const member = members.find((item) => item.id === id);
  if (!member) return;
  setFormStatus(statusEl, `Uploading avatar for ${member.full_name}…`);
  try {
    const updated = await uploadAvatarFile(member.id, file);
    await ensureAvatarUrls([updated]);
    replaceMember(updated);
    if (updated.id === currentUser.id) notifyProfileChanged(updated);
    setFormStatus(statusEl, `Avatar updated for ${updated.full_name}.`, 'success');
  } catch (error) {
    setFormStatus(statusEl, error.message || 'Could not upload the avatar.', 'error');
  }
}

async function handleAvatarRemove(member) {
  if (!member.avatar_path) return;
  setFormStatus(statusEl, `Removing avatar for ${member.full_name}…`);
  try {
    const updated = await removeAvatarFor(member.id, member.avatar_path);
    replaceMember(updated);
    if (updated.id === currentUser.id) notifyProfileChanged(updated);
    setFormStatus(statusEl, `Avatar removed for ${updated.full_name}.`, 'success');
  } catch (error) {
    setFormStatus(statusEl, error.message || 'Could not remove the avatar.', 'error');
  }
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  // Prevent spreadsheet apps from treating member text as a formula, even
  // when whitespace or a BOM comes before the formula character.
  const trimmed = text.replace(/^[\s\uFEFF]+/, '');
  if (/^[=+\-@]/.test(trimmed) || /^[\t\r\n]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function exportCsv() {
  const list = getFilteredMembers();
  if (!list.length) {
    setFormStatus(statusEl, 'No members match the current filters.', 'error');
    return;
  }
  const headers = [
    'full_name',
    'email',
    'branch',
    'class_level',
    'section',
    'roll',
    'interests',
    'phone',
    'bio',
    'status',
    'role',
    'created_at',
    'updated_at',
  ];
  const lines = [headers.join(',')];
  for (const member of list) {
    lines.push(
      headers
        .map((header) => {
          if (header === 'interests') return csvCell((member.interests || []).join('; '));
          return csvCell(member[header]);
        })
        .join(','),
    );
  }
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `iait-roster-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setFormStatus(statusEl, `Exported ${list.length} member${list.length === 1 ? '' : 's'}.`, 'success');
}

function bindEvents() {
  const filterChange = () => applyFilters();
  searchInput.addEventListener('input', filterChange);
  [branchFilter, classFilter, sectionFilter, interestFilter, statusFilter, roleFilter].forEach((select) => {
    select.addEventListener('change', filterChange);
  });

  resetFiltersButton.addEventListener('click', () => {
    searchInput.value = '';
    branchFilter.value = '';
    classFilter.value = '';
    sectionFilter.value = '';
    interestFilter.value = '';
    statusFilter.value = '';
    roleFilter.value = '';
    applyFilters();
  });

  exportButton.addEventListener('click', exportCsv);

  rosterEl.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    const member = members.find((item) => item.id === button.dataset.id);
    if (!member) return;

    if (action === 'edit') openEditModal(member);
    else if (action === 'remove-avatar') void handleAvatarRemove(member);
    else if (action === 'promote') void updateMember(member.id, { role: 'admin' }, `${member.full_name} is now an admin.`);
    else if (action === 'demote') void updateMember(member.id, { role: 'member' }, `${member.full_name} is now a member.`);
    else if (action === 'alumni') void updateMember(member.id, { status: 'alumni' }, `${member.full_name} is marked as alumni.`);
    else if (action === 'suspend') void updateMember(member.id, { status: 'suspended' }, `${member.full_name} is suspended.`);
    else if (action === 'reactivate') void updateMember(member.id, { status: 'active' }, `${member.full_name} is active again.`);
    else if (action === 'delete') {
      if (member.id === currentUser.id) {
        setFormStatus(statusEl, 'You cannot delete your own account.', 'error');
        return;
      }
      if (member.role === 'admin' && member.status === 'active') {
        const activeAdmins = members.filter((m) => m.role === 'admin' && m.status === 'active').length;
        if (activeAdmins <= 1) {
          setFormStatus(statusEl, 'You cannot delete the last active admin.', 'error');
          return;
        }
      }
      openConfirmModal(member);
    }
  });

  rosterEl.addEventListener('change', (event) => {
    const input = event.target.closest('input[data-action="avatar-file"]');
    if (!input) return;
    const file = input.files?.[0];
    const id = input.dataset.id;
    input.value = '';
    if (file) void handleAvatarUpload(id, file);
  });

  editForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const member = members.find((item) => item.id === editingMemberId);
    if (!member) {
      closeEditModal();
      return;
    }
    const profileResult = validateProfileInput(
      {
        full_name: editForm.elements.full_name.value,
        branch: editForm.elements.branch.value,
        class_level: editForm.elements.class_level.value,
        section: editForm.elements.section.value,
        roll: editForm.elements.roll.value,
        interests: collectInterests(editForm),
        phone: editForm.elements.phone.value,
        bio: editForm.elements.bio.value,
      },
      { strictContact: false },
    );
    const role = editForm.elements.role.value;
    const status = editForm.elements.status.value;
    const roleStatusResult = validateRoleStatus(role, status);
    const errors = { ...profileResult.errors, ...roleStatusResult.errors };

    if (!Object.keys(errors).length) {
      const guard = guardRoleStatus(member, role, status);
      if (guard) errors.role = guard;
    }

    if (Object.keys(errors).length) {
      showFieldErrors(editForm, errors);
      setFormStatus(editStatus, 'Check the highlighted fields.', 'error');
      return;
    }

    showFieldErrors(editForm, {});
    setFormBusy(editForm, true, 'Saving…');
    setFormStatus(editStatus, '');
    let saved = false;
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ ...profileResult.value, role, status })
        .eq('id', member.id)
        .select()
        .single();
      if (error) {
        setFormStatus(editStatus, `Could not save the member: ${error.message}`, 'error');
        return;
      }
      replaceMember(data);
      if (data.id === currentUser.id) notifyProfileChanged(data);
      saved = true;
      setFormStatus(statusEl, `Saved ${data.full_name}.`, 'success');
    } catch (error) {
      setFormStatus(editStatus, `Could not save the member: ${error.message || 'Unknown error'}`, 'error');
    } finally {
      setFormBusy(editForm, false);
      if (saved) closeEditModal();
    }
  });

  editModal.querySelectorAll('[data-close-edit]').forEach((button) => {
    button.addEventListener('click', closeEditModal);
  });
  editModal.addEventListener('click', (event) => {
    if (event.target === editModal) closeEditModal();
  });

  confirmDeleteButton.addEventListener('click', async () => {
    if (!pendingDeleteId || confirmBusy) return;
    const member = members.find((item) => item.id === pendingDeleteId);
    if (!member) {
      closeConfirmModal();
      return;
    }
    confirmBusy = true;
    confirmDeleteButton.disabled = true;
    setFormStatus(confirmStatus, 'Deleting member…');
    try {
      const { error } = await supabase.rpc('admin_delete_member', { target: member.id });
      if (error) {
        confirmBusy = false;
        setFormStatus(confirmStatus, `Could not delete the member: ${error.message}`, 'error');
        confirmDeleteButton.disabled = false;
        return;
      }
      if (member.avatar_path) {
        invalidateAvatarCache(member.avatar_path);
        try {
          await supabase.storage.from('avatars').remove([member.avatar_path]);
        } catch {
          // The member is already deleted. An orphan file is harmless.
        }
      }
      members = members.filter((item) => item.id !== member.id);
      confirmBusy = false;
      closeConfirmModal();
      refreshSectionOptions();
      applyFilters();
      setFormStatus(statusEl, `Deleted ${member.full_name}.`, 'success');
    } catch (error) {
      confirmBusy = false;
      setFormStatus(confirmStatus, `Could not delete the member: ${error.message || 'Unknown error'}`, 'error');
      confirmDeleteButton.disabled = false;
    }
  });

  confirmModal.querySelectorAll('[data-close-confirm]').forEach((button) => {
    button.addEventListener('click', closeConfirmModal);
  });
  confirmModal.addEventListener('click', (event) => {
    if (event.target === confirmModal) closeConfirmModal();
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (editModal && !editModal.hidden) closeEditModal();
    if (confirmModal && !confirmModal.hidden) closeConfirmModal();
  });
}

async function loadRoster() {
  if (rosterEl) rosterEl.innerHTML = '<p class="admin-loading-inline">Loading roster…</p>';
  const pageSize = 1000;
  const all = [];
  try {
    // PostgREST returns at most 1,000 rows per request by default, so page
    // through the roster instead of silently truncating large batches.
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, from + pageSize - 1);
      if (error) {
        setFormStatus(statusEl, `Could not load the roster: ${error.message}`, 'error');
        if (rosterEl) rosterEl.innerHTML = '';
        return;
      }
      const rows = data || [];
      all.push(...rows);
      if (rows.length < pageSize) break;
    }
  } catch (error) {
    setFormStatus(statusEl, `Could not load the roster: ${error.message || 'Unknown error'}`, 'error');
    if (rosterEl) rosterEl.innerHTML = '';
    return;
  }
  members = all;
  await ensureAvatarUrls(members);
  refreshSectionOptions();
  applyFilters();
}

async function init() {
  if (!supabaseConfigured || !supabase) {
    showAdminError('Accounts are not connected yet. Add the Supabase keys and rebuild the site.');
    return;
  }

  const session = await getSession();
  if (!session) {
    window.location.replace('login.html');
    return;
  }
  currentUser = session.user;

  const ownProfile = await getMyProfile(currentUser.id);
  if (!ownProfile || ownProfile.role !== 'admin' || ownProfile.status !== 'active') {
    showNoAccess();
    return;
  }

  populateStaticSelects();
  renderInterestCheckboxes(editInterests, []);
  bindEvents();
  showDashboard();
  await loadRoster();
}

void init();
