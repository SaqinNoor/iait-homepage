import { supabase } from './supabase.js';
import { escapeHtml, initialsFrom } from './validation.js';
import {
  AVATAR_BUCKET,
  AVATAR_MAX_INPUT_BYTES,
  AVATAR_MAX_OUTPUT_BYTES,
  AVATAR_SIZE,
  SIGNED_AVATAR_TTL_SECONDS,
} from './constants.js';

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const URL_CACHE_KEY = 'iait-avatar-url:';
const memoryCache = new Map();

function keyFor(path, updatedAt) {
  return `${path}|${updatedAt || ''}`;
}

function appendVersion(url, updatedAt) {
  if (!updatedAt) return url;
  const stamp = encodeURIComponent(String(new Date(updatedAt).getTime() || updatedAt));
  return `${url}${url.includes('?') ? '&' : '?'}v=${stamp}`;
}

function readCache(key, now) {
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > now) return mem.url;
  try {
    const raw = sessionStorage.getItem(URL_CACHE_KEY + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.url && parsed.expiresAt > now) {
      memoryCache.set(key, parsed);
      return parsed.url;
    }
  } catch {
    // sessionStorage can be unavailable in private mode.
  }
  return null;
}

function writeCache(key, url, now) {
  const entry = { url, expiresAt: now + (SIGNED_AVATAR_TTL_SECONDS - 600) * 1000 };
  memoryCache.set(key, entry);
  try {
    sessionStorage.setItem(URL_CACHE_KEY + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota/privacy errors.
  }
}

export function invalidateAvatarCache(path) {
  if (!path) return;
  for (const key of [...memoryCache.keys()]) {
    if (key.startsWith(`${path}|`)) memoryCache.delete(key);
  }
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(URL_CACHE_KEY + `${path}|`)) sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors.
  }
}

export async function getSignedAvatarUrls(items = []) {
  const result = new Map();
  if (!supabase || !items.length) return result;
  const now = Date.now();
  const missing = [];
  const seen = new Set();

  for (const item of items) {
    if (!item || !item.path) continue;
    const key = keyFor(item.path, item.updatedAt);
    if (seen.has(key)) continue;
    seen.add(key);
    const cached = readCache(key, now);
    if (cached) result.set(key, cached);
    else missing.push({ ...item, key });
  }

  if (missing.length) {
    const paths = [...new Set(missing.map((item) => item.path))];
    const { data, error } = await supabase.storage
      .from(AVATAR_BUCKET)
      .createSignedUrls(paths, SIGNED_AVATAR_TTL_SECONDS);
    if (!error && Array.isArray(data)) {
      const byPath = new Map(data.map((entry) => [entry.path, entry]));
      for (const item of missing) {
        const entry = byPath.get(item.path);
        if (entry?.signedUrl) {
          const url = appendVersion(entry.signedUrl, item.updatedAt);
          writeCache(item.key, url, now);
          result.set(item.key, url);
        }
      }
    }
  }

  return result;
}

export async function getSignedAvatarUrl(path, updatedAt = null) {
  if (!path) return null;
  const map = await getSignedAvatarUrls([{ path, updatedAt }]);
  return map.get(keyFor(path, updatedAt)) || null;
}

export function getCachedAvatarUrl(path, updatedAt = null) {
  if (!path) return null;
  return readCache(keyFor(path, updatedAt), Date.now());
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image. Try another file.'));
    };
    img.src = url;
  });
}

async function loadImage(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to the Image element loader.
    }
  }
  return loadImageElement(file);
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

export async function processAvatarFile(file) {
  if (!file) throw new Error('Choose an image file.');
  if (!ALLOWED_MIME.includes(file.type)) {
    throw new Error('Use a JPEG, PNG, or WebP image.');
  }
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    throw new Error('Choose an image under 10 MB.');
  }

  const image = await loadImage(file);
  try {
    if (!image.width || !image.height) throw new Error('Could not read that image.');
    const side = Math.min(image.width, image.height);
    const sx = (image.width - side) / 2;
    const sy = (image.height - side) / 2;

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not prepare the image.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.source, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    let quality = 0.9;
    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') {
      throw new Error('Your browser cannot create WebP images. Try another browser.');
    }
    while (blob.size > AVATAR_MAX_OUTPUT_BYTES && quality > 0.1) {
      quality = Math.max(0.1, quality - 0.08);
      blob = await canvasToBlob(canvas, 'image/webp', quality);
      if (!blob) throw new Error('Could not prepare the image.');
    }
    if (blob.size > AVATAR_MAX_OUTPUT_BYTES) {
      throw new Error('Could not make the image smaller than 100 KB. Try another photo.');
    }
    return blob;
  } finally {
    image.close();
  }
}

export function avatarPathFor(userId) {
  return `${userId}/avatar.webp`;
}

export async function uploadAvatarBlob(userId, blob) {
  if (!supabase) throw new Error('Accounts are not configured yet.');
  if (!userId || !blob) throw new Error('Could not prepare the avatar.');
  const path = avatarPathFor(userId);
  const { error: uploadError } = await supabase.storage.from(AVATAR_BUCKET).upload(path, blob, {
    upsert: true,
    contentType: 'image/webp',
    cacheControl: '60',
  });
  if (uploadError) {
    throw new Error(
      uploadError.message?.toLowerCase().includes('row-level security')
        ? 'You do not have permission to change this avatar.'
        : `Could not upload the avatar: ${uploadError.message}`,
    );
  }

  const now = new Date().toISOString();
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .update({ avatar_path: path, avatar_updated_at: now })
    .eq('id', userId)
    .select()
    .single();
  if (profileError) throw new Error(`Could not save the avatar details: ${profileError.message}`);

  invalidateAvatarCache(path);
  return profile;
}

export async function uploadAvatarFile(userId, file) {
  const blob = await processAvatarFile(file);
  return uploadAvatarBlob(userId, blob);
}

export async function removeAvatarFor(userId, currentPath = null) {
  if (!supabase) throw new Error('Accounts are not configured yet.');
  const path = currentPath || avatarPathFor(userId);
  // Clear the profile reference first. If that fails, the stored image stays
  // intact. An orphan file after a storage error is harmless.
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .update({ avatar_path: null, avatar_updated_at: null })
    .eq('id', userId)
    .select()
    .single();
  if (profileError) throw new Error(`Could not update the avatar details: ${profileError.message}`);
  invalidateAvatarCache(path);
  const { error: storageError } = await supabase.storage.from(AVATAR_BUCKET).remove([path]);
  if (storageError && !storageError.message?.toLowerCase().includes('not found')) {
    console.warn('Could not remove the avatar image:', storageError.message);
  }
  return profile;
}

export function avatarMarkup(profile, { size = 'md', url = null, nav = false } = {}) {
  const initials = initialsFrom(profile?.full_name, profile?.email);
  const attr = nav ? ' data-nav-avatar' : '';
  if (url) {
    return `<span class="avatar avatar--${size}"${attr}><img src="${escapeHtml(url)}" alt="" /></span>`;
  }
  return `<span class="avatar avatar--${size}"${attr} aria-hidden="true">${escapeHtml(initials)}</span>`;
}
