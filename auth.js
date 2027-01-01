// MAP PROJECT CRM — local screen lock configuration.
// For offline / HTTPS use. This is NOT server-side access control.
// Anyone who can inspect or change browser code can bypass a client-side lock.
// The PIN is stored as its SHA-256 digest rather than plain text.
// Use a trusted environment to generate a replacement SHA-256 digest.
(() => {
  'use strict';
  const config = Object.freeze({
    username: 'Shamal',
    passwordSHA256: '1ea2f89d934cb4a2af0b486736609cf9cb4bdafdc6e946e79aecb02b9d9dceb4'
  });
  const form = document.getElementById('loginForm');
  const username = document.getElementById('loginUsername');
  const password = document.getElementById('loginPassword');
  const submit = document.getElementById('loginSubmit');
  const message = document.getElementById('loginMessage');
  const toggle = document.getElementById('togglePassword');
  let busy = false;
  const hash = async text => {
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256', new TextEncoder().encode(text)
    );
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  };

  if (!globalThis.crypto?.subtle) {
    message.textContent = 'Sign-in requires a supported browser using a secure connection or local file.';
    return;
  }

  function openWorkspace() {
    password.value = '';
    document.body.classList.add('crm-unlocked');
    document.getElementById('sidebar').inert = false;
    document.querySelector('main').inert = false;
    document.getElementById('addTop').focus();
  }

  toggle.addEventListener('click', () => {
    const visible = password.type === 'password';
    password.type = visible ? 'text' : 'password';
    toggle.textContent = visible ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
    toggle.setAttribute('aria-pressed', String(visible));
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    submit.disabled = true;
    message.textContent = '';
    try {
      const correct = username.value.trim() === config.username &&
        await hash(password.value) === config.passwordSHA256;
      if (correct) {
        openWorkspace();
      } else {
        message.textContent = 'Incorrect username or password.';
        password.value = '';
        password.focus();
      }
    } catch {
      message.textContent = 'Unable to check the password. Please try again.';
    } finally {
      busy = false;
      submit.disabled = false;
    }
  });

  // A reload returns to the locked screen. No login token or password is stored.
  document.getElementById('logoutBtn').addEventListener('click', () => {
    window.location.reload();
  });
  message.textContent = '';
  submit.disabled = false;
  username.focus();
})();
