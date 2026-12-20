import { supabase } from './supabase.js';
import { escapeHtml, initialsFrom } from './validation.js';
import { getSignedAvatarUrl } from './avatar.js';

let navUser = null;
let navProfile = null;
let navToken = 0;
let navEventsBound = false;

export async function getSession() {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      console.warn('Could not read the session:', error.message);
      return null;
    }
    return data.session || null;
  } catch (error) {
    console.warn('Could not read the session:', error);
    return null;
  }
}

export async function getMyProfile(userId) {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) {
    console.warn('Could not load profile:', error.message);
    return null;
  }
  return data || null;
}

export async function signOutAndRedirect(redirect = 'index.html') {
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.warn('Sign out request failed, clearing the local session:', error);
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch (localError) {
        console.warn('Local sign out failed:', localError);
      }
    }
  }
  window.location.assign(redirect);
}

export function initAuthNav() {
  const nav = document.querySelector('.nav');
  const mobileList = document.querySelector('.mobile-nav-links');
  const heroActions = document.querySelector('.hero-actions');

  if (nav && !nav.querySelector('[data-auth-nav]')) {
    const auth = document.createElement('div');
    auth.className = 'nav-auth';
    auth.setAttribute('data-auth-nav', '');
    auth.innerHTML = '<a href="login.html" class="nav-auth__link">Sign in</a>';
    const cta = nav.querySelector('.nav-cta');
    const toggle = nav.querySelector('.menu-toggle');
    if (cta) nav.insertBefore(auth, cta);
    else if (toggle) nav.insertBefore(auth, toggle);
    else nav.appendChild(auth);
  }

  if (mobileList && !mobileList.querySelector('[data-auth-mobile]')) {
    const item = document.createElement('li');
    item.className = 'mobile-auth-item';
    item.setAttribute('data-auth-mobile', '');
    item.innerHTML = '<a href="login.html" class="mobile-auth__btn">Sign in</a>';
    const joinItem = mobileList.querySelector('.mobile-join')?.closest('li');
    if (joinItem) mobileList.insertBefore(item, joinItem);
    else mobileList.appendChild(item);
  }

  if (heroActions && !document.querySelector('[data-auth-hero]')) {
    const heroAuth = document.createElement('div');
    heroAuth.className = 'hero-auth-mobile';
    heroAuth.setAttribute('data-auth-hero', '');
    heroAuth.innerHTML = heroAuthMarkup(null);
    heroActions.insertAdjacentElement('afterend', heroAuth);
  }

  bindNavEvents();

  if (!supabase) {
    renderLoggedOut();
    return;
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    // Do not await Supabase calls inside this callback. Defer to the next tick.
    const user = session?.user ?? null;
    window.setTimeout(() => {
      void updateAuthNav(user);
    }, 0);
  });

  supabase.auth
    .getSession()
    .then(({ data }) => updateAuthNav(data?.session?.user ?? null))
    .catch(() => renderLoggedOut());
}

function bindNavEvents() {
  if (navEventsBound) return;
  navEventsBound = true;

  document.addEventListener('click', (event) => {
    const signout = event.target.closest('[data-signout]');
    if (signout) {
      event.preventDefault();
      closeUserMenus();
      void signOutAndRedirect(signout.dataset.signoutRedirect || 'index.html');
      return;
    }

    const trigger = event.target.closest('.nav-user__trigger');
    if (trigger) {
      event.preventDefault();
      const wrapper = trigger.closest('.nav-user');
      if (wrapper) toggleUserMenu(wrapper);
      return;
    }

    if (event.target.closest('.nav-user__menu a, .nav-user__menu button')) {
      closeUserMenus();
      return;
    }

    if (!event.target.closest('.nav-user')) closeUserMenus();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeUserMenus();
  });
}

function toggleUserMenu(wrapper) {
  const trigger = wrapper.querySelector('.nav-user__trigger');
  const menu = wrapper.querySelector('.nav-user__menu');
  if (!trigger || !menu) return;
  const willOpen = menu.hidden;
  closeUserMenus();
  menu.hidden = !willOpen;
  trigger.setAttribute('aria-expanded', String(willOpen));
}

function closeUserMenus() {
  document.querySelectorAll('.nav-user__menu').forEach((menu) => {
    menu.hidden = true;
  });
  document.querySelectorAll('.nav-user__trigger').forEach((trigger) => {
    trigger.setAttribute('aria-expanded', 'false');
  });
}

function navAvatar(profile, size = 'sm') {
  const initials = escapeHtml(initialsFrom(profile.full_name, profile.email));
  return `<span class="avatar avatar--${size}" data-nav-avatar aria-hidden="true">${initials}</span>`;
}

function heroAuthMarkup(profile) {
  if (!profile) {
    return '<a href="login.html" class="btn btn--secondary">My Account</a>';
  }
  const isAdmin = profile.role === 'admin' && profile.status === 'active';
  return `<a href="account.html" class="btn btn--secondary">My Account</a>${
    isAdmin ? '<a href="admin.html" class="btn btn--primary">Admin panel</a>' : ''
  }`;
}

function renderHeroAuth(profile = null) {
  const heroAuth = document.querySelector('[data-auth-hero]');
  if (heroAuth) heroAuth.innerHTML = heroAuthMarkup(profile);
}

function renderLoggedOut() {
  closeUserMenus();
  navUser = null;
  navProfile = null;

  renderHeroAuth(null);
  const desktop = document.querySelector('[data-auth-nav]');
  if (desktop) desktop.innerHTML = '<a href="login.html" class="nav-auth__link">Sign in</a>';

  const mobile = document.querySelector('[data-auth-mobile]');
  if (mobile) {
    mobile.innerHTML = '<a href="login.html" class="mobile-auth__btn">Sign in</a>';
    revealMobileAuthIfOpen(mobile);
  }

  document.querySelectorAll('.nav-cta').forEach((cta) => {
    cta.hidden = false;
  });
  document.querySelectorAll('.mobile-join').forEach((link) => {
    const item = link.closest('li');
    if (item) item.hidden = false;
  });
}

function revealMobileAuthIfOpen(container) {
  const menu = document.querySelector('.mobile-menu');
  if (!menu?.classList.contains('active')) return;
  container.querySelectorAll('a, button, .mobile-auth__profile').forEach((el) => {
    el.style.transform = 'translateY(0)';
  });
}

function renderLoggedIn(profile) {
  const isAdmin = profile.role === 'admin' && profile.status === 'active';
  const displayName = String(profile.full_name || profile.email || 'Member').trim();
  const firstName = displayName.split(/\s+/)[0] || 'Member';
  const avatar = navAvatar(profile);

  renderHeroAuth(profile);
  const desktop = document.querySelector('[data-auth-nav]');
  if (desktop) {
    desktop.innerHTML = `
      <div class="nav-user">
        <button type="button" class="nav-user__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Account menu">
          ${avatar}
          <span class="nav-user__name">${escapeHtml(firstName)}</span>
          <svg class="dropdown-chevron" width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true"><path d="M1 1L5 5L9 1" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div class="nav-user__menu" role="menu" hidden>
          <div class="nav-user__meta">
            <strong>${escapeHtml(displayName)}</strong>
            <span>${escapeHtml(profile.email || '')}</span>
          </div>
          <a href="account.html" role="menuitem"><em>01</em> Account <span>↗</span></a>
          ${isAdmin ? '<a href="admin.html" role="menuitem"><em>02</em> Admin <span>↗</span></a>' : ''}
          <button type="button" role="menuitem" data-signout><em>${isAdmin ? '03' : '02'}</em> Sign out</button>
        </div>
      </div>`;
  }

  const mobile = document.querySelector('[data-auth-mobile]');
  if (mobile) {
    mobile.innerHTML = `
      <div class="mobile-auth__profile">
        ${avatar}
        <span>${escapeHtml(displayName)}</span>
      </div>
      <a href="account.html">Account</a>
      ${isAdmin ? '<a href="admin.html">Admin</a>' : ''}
      <button type="button" class="mobile-auth__signout" data-signout>Sign out</button>`;
    revealMobileAuthIfOpen(mobile);
  }

  document.querySelectorAll('.nav-cta').forEach((cta) => {
    cta.hidden = true;
  });
  document.querySelectorAll('.mobile-join').forEach((link) => {
    const item = link.closest('li');
    if (item) item.hidden = true;
  });

}

async function updateAuthNav(user) {
  const token = ++navToken;
  // Never reuse a cached profile from a different account after a switch.
  if (user?.id !== navUser?.id) navProfile = null;
  navUser = user;

  if (!user) {
    renderLoggedOut();
    return;
  }

  const metaName = user.user_metadata?.full_name || '';
  const quick = {
    id: user.id,
    full_name: metaName || (user.email || '').split('@')[0] || 'Member',
    email: user.email || '',
    role: 'member',
    status: 'active',
    avatar_path: null,
    avatar_updated_at: null,
  };
  renderLoggedIn(quick);

  const profile = await getMyProfile(user.id);
  if (token !== navToken) return;

  if (profile) navProfile = profile;
  const shown = profile || navProfile || quick;
  renderLoggedIn(shown);

  if (shown.avatar_path) {
    try {
      const url = await getSignedAvatarUrl(shown.avatar_path, shown.avatar_updated_at);
      if (token !== navToken || !url) return;
      document.querySelectorAll('[data-nav-avatar]').forEach((el) => {
        el.innerHTML = `<img src="${escapeHtml(url)}" alt="" />`;
      });
    } catch {
      // Keep the initials fallback when the signed URL cannot be loaded.
    }
  }
}

export function notifyProfileChanged(profile) {
  if (!profile || !navUser || profile.id !== navUser.id) return;
  navProfile = profile;
  const token = ++navToken;
  renderLoggedIn(profile);
  if (!profile.avatar_path) return;

  void getSignedAvatarUrl(profile.avatar_path, profile.avatar_updated_at)
    .then((url) => {
      if (!url || token !== navToken) return;
      document.querySelectorAll('[data-nav-avatar]').forEach((el) => {
        el.innerHTML = `<img src="${escapeHtml(url)}" alt="" />`;
      });
    })
    .catch(() => {
      // Keep the initials fallback when the signed URL cannot be loaded.
    });
}
