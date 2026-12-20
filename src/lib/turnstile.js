import { turnstileSiteKey } from './supabase.js';

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise = null;

function loadTurnstileScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (window.turnstile) resolve(window.turnstile);
      else {
        scriptPromise = null;
        reject(new Error('Verification unavailable.'));
      }
    };
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error('Could not load verification.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function createTurnstileWidget(container) {
  const required = Boolean(turnstileSiteKey);
  let widgetId = null;
  let token = '';
  let initPromise = null;
  let failed = false;
  let onTokenChange = null;

  const notify = () => onTokenChange?.(token);

  return {
    get required() {
      return required;
    },
    get token() {
      return token;
    },
    get failed() {
      return failed;
    },
    onTokenChange(callback) {
      onTokenChange = callback;
    },
    async init() {
      if (!container) return false;
      if (!required) {
        container.hidden = true;
        return true;
      }
      container.hidden = false;
      if (widgetId !== null) return true;
      if (!initPromise) {
        const compact = window.matchMedia('(max-width: 480px)').matches;
        initPromise = loadTurnstileScript()
          .then((turnstile) => {
            widgetId = turnstile.render(container, {
              sitekey: turnstileSiteKey,
              theme: 'dark',
              size: compact ? 'compact' : 'flexible',
              callback: (value) => {
                token = value || '';
                notify();
              },
              'expired-callback': () => {
                token = '';
                notify();
              },
              'error-callback': () => {
                token = '';
                notify();
              },
              'timeout-callback': () => {
                token = '';
                notify();
              },
            });
            failed = false;
            return true;
          })
          .catch(() => {
            failed = true;
            initPromise = null;
            return false;
          });
      }
      return initPromise;
    },
    reset() {
      token = '';
      notify();
      if (window.turnstile && widgetId !== null) {
        try {
          window.turnstile.reset(widgetId);
        } catch {
          // The widget may already be removed.
        }
      }
    },
  };
}
