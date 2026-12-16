(function () {
  const useLocal = new URLSearchParams(location.search).get('local') === '1';
  const API_BASE = useLocal
    ? 'http://127.0.0.1:8787'
    : (window.ENDLESS_LICENSE_API || 'https://endless-license-api.shiny8437.workers.dev');

  const DB_NAME = 'tv_endless_license_v1';
  const STORE_NAME = 'kv';
  const KEY_DEVICE = 'device_id';
  const KEY_TOKEN = 'license_token';

  function idbOpen() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  async function idbGet(key) {
    const db = await idbOpen();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
  }

  async function idbSet(key, val) {
    const db = await idbOpen();
    if (!db) return;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch { resolve(); }
    });
  }

  async function idbDel(key) {
    const db = await idbOpen();
    if (!db) return;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch { resolve(); }
    });
  }

  async function getOrCreateDeviceId() {
    let fromLs = null;
    try { fromLs = localStorage.getItem(KEY_DEVICE); } catch {}
    const fromIdb = await idbGet(KEY_DEVICE);
    let id = fromIdb || fromLs;
    if (!id) {
      id = (crypto.randomUUID ? crypto.randomUUID() : ('dev_' + Math.random().toString(36).slice(2) + Date.now().toString(36)));
    }
    try { localStorage.setItem(KEY_DEVICE, id); } catch {}
    if (fromIdb !== id) await idbSet(KEY_DEVICE, id);
    return id;
  }

  async function getSavedToken() {
    let fromLs = null;
    try { fromLs = localStorage.getItem(KEY_TOKEN); } catch {}
    const fromIdb = await idbGet(KEY_TOKEN);
    const tok = fromIdb || fromLs || '';
    if (tok && fromLs !== tok) { try { localStorage.setItem(KEY_TOKEN, tok); } catch {} }
    if (tok && fromIdb !== tok) await idbSet(KEY_TOKEN, tok);
    return tok;
  }

  async function saveToken(tok) {
    try { localStorage.setItem(KEY_TOKEN, tok); } catch {}
    await idbSet(KEY_TOKEN, tok);
  }

  async function clearToken() {
    try { localStorage.removeItem(KEY_TOKEN); } catch {}
    await idbDel(KEY_TOKEN);
  }

  async function computeHwHash() {
    let gpu = '';
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (gl) {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          gpu = `${gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL)}|${gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)}`;
        }
      }
    } catch {}
    const raw = [
      gpu,
      navigator.hardwareConcurrency || 0,
      navigator.deviceMemory || 0,
      navigator.platform || '',
      `${screen.width}x${screen.height}x${screen.colorDepth}`,
    ].join('::');

    if (crypto.subtle && window.TextEncoder) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      return Array.from(new Uint8Array(digest)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'f_' + (h >>> 0).toString(16);
  }

  function createGateDom(logoSrc) {
    const style = document.createElement('style');
    style.textContent = `
      #tv-gate{position:fixed;inset:0;z-index:20000;display:flex;align-items:center;justify-content:center;padding:18px;
        background:radial-gradient(circle at center,#16233b 0%,#080d16 78%);font-family:Vazirmatn,Tahoma,-apple-system,sans-serif;direction:rtl;color:#f8fafc}
      #tv-gate-card{width:min(94vw,430px);background:#0f182a;border:1px solid rgba(255,255,255,.12);border-radius:20px;
        padding:24px 22px;box-shadow:0 24px 60px rgba(0,0,0,.6);text-align:center}
      #tv-gate-logo{background:#fff;border-radius:14px;padding:10px 22px;display:inline-flex;margin-bottom:16px;max-width:210px}
      #tv-gate-logo img{width:100%;height:auto;display:block}
      #tv-gate h2{margin:0 0 8px;font-size:19px}
      #tv-gate p{margin:0 0 16px;color:#94a3b8;font-size:13px;line-height:1.7}
      #tv-gate input{width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.16);background:#09101d;
        color:#fff;font-size:16px;text-align:center;letter-spacing:1.5px;font-family:ui-monospace,Consolas,monospace;direction:ltr;outline:none}
      #tv-gate input:focus{border-color:#34d399}
      #tv-gate button{width:100%;margin-top:12px;padding:12px;border:none;border-radius:12px;background:#34d399;color:#052e1d;
        font-family:inherit;font-size:15px;font-weight:800;cursor:pointer}
      #tv-gate button:disabled{opacity:.55;cursor:wait}
      #tv-gate-msg{margin-top:12px;min-height:20px;font-size:13px;line-height:1.6;color:#fca5a5}
      #tv-gate-pill{position:fixed;top:12px;right:12px;z-index:15000;background:rgba(10,18,36,.84);color:#34d399;
        border:1px solid rgba(52,211,153,.35);padding:6px 12px;border-radius:999px;font:700 12px/1.4 Vazirmatn,Tahoma,sans-serif;
        direction:rtl;pointer-events:none;box-shadow:0 4px 16px rgba(0,0,0,.35)}
    `;
    document.head.appendChild(style);
    const el = document.createElement('div');
    el.id = 'tv-gate';
    el.innerHTML = `
      <div id="tv-gate-card">
        <div id="tv-gate-logo"><img src="${logoSrc}" alt="TopVision.ir"></div>
        <h2>فعالسازی اشتراک بازی شاهد</h2>
        <p id="tv-gate-sub">کد اشتراک ۳۰ روزه یا دائمی خود را وارد کنید.<br>هر کد پس از فعالسازی فقط روی همین دستگاه کار می‌کند.</p>
        <form id="tv-gate-form">
          <input id="tv-gate-input" type="text" placeholder="TV-XXXX-XXXX" autocomplete="off" spellcheck="false">
          <button id="tv-gate-btn" type="submit">فعالسازی و ورود به بازی</button>
        </form>
        <div id="tv-gate-msg"></div>
      </div>
    `;
    document.body.appendChild(el);
    return el;
  }

  function formatRemainingBadge(info) {
    if (info.plan === 'lifetime' || info.remainingMs === null) return 'اشتراک بی‌نهایت فعال ✓';
    const d = Math.max(0, Math.floor(info.remainingMs / 86400000));
    const h = Math.max(0, Math.floor((info.remainingMs % 86400000) / 3600000));
    return d > 0 ? `اشتراک فعال: ${d} روز و ${h} ساعت` : `اشتراک فعال: ${h} ساعت باقی‌مانده`;
  }

  function showPill(text) {
    let pill = document.getElementById('tv-gate-pill');
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'tv-gate-pill';
      document.body.appendChild(pill);
    }
    pill.textContent = text;
  }

  async function postJson(path, body) {
    const res = await fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }

  window.requireEndlessLicense = async function ({ logoSrc = '../topvision_logo.png' } = {}) {
    if (!API_BASE) {
      const gate = createGateDom(logoSrc);
      gate.querySelector('#tv-gate-form').style.display = 'none';
      gate.querySelector('#tv-gate-msg').textContent = 'آدرس سرور لایسنس (ENDLESS_LICENSE_API) تنظیم نشده است.';
      throw new Error('LICENSE_API_UNSET');
    }

    const deviceId = await getOrCreateDeviceId();
    const hwHash = await computeHwHash();
    const deviceLabel = `${navigator.platform || 'Web'} / ${(navigator.userAgent.match(/(Chrome|Edge|Firefox|Safari)\/[\d.]+/) || ['Browser'])[0]}`;

    const gate = createGateDom(logoSrc);
    const form = gate.querySelector('#tv-gate-form');
    const input = gate.querySelector('#tv-gate-input');
    const btn = gate.querySelector('#tv-gate-btn');
    const msg = gate.querySelector('#tv-gate-msg');

    const saved = await getSavedToken();
    if (saved) {
      btn.disabled = true;
      msg.style.color = '#38bdf8';
      msg.textContent = 'در حال بررسی اعتبار اشتراک ذخیره‌شده...';
      try {
        const v = await postJson('/api/verify', { token: saved, deviceId, hwHash });
        if (v.status === 200 && v.data.valid) {
          gate.remove();
          showPill(formatRemainingBadge(v.data));
          startHeartbeat(deviceId, hwHash, logoSrc);
          return v.data;
        }
        await clearToken();
        msg.style.color = '#fca5a5';
        msg.textContent = v.data.message || 'اشتراک دیگر معتبر نیست؛ لطفاً کد جدید وارد کنید.';
      } catch {
        msg.style.color = '#fca5a5';
        msg.textContent = 'عدم دسترسی به سرور لایسنس؛ اتصال اینترنت یا سرور را بررسی کنید.';
      } finally {
        btn.disabled = false;
      }
    }

    return new Promise(resolve => {
      let submitting = false;
      async function handleSubmit(e) {
        if (e) e.preventDefault();
        if (submitting || btn.disabled) return;
        const code = input.value.trim().toUpperCase();
        if (code.length < 6) {
          msg.style.color = '#fca5a5';
          msg.textContent = 'کد فعال‌سازی معتبر وارد کنید.';
          return;
        }
        submitting = true;
        btn.disabled = true;
        msg.style.color = '#38bdf8';
        msg.textContent = 'در حال بررسی و قفل روی دستگاه...';
        try {
          const r = await postJson('/api/activate', { code, deviceId, hwHash, deviceLabel });
          if (r.status === 200 && r.data.ok) {
            await saveToken(r.data.token);
            gate.remove();
            showPill(formatRemainingBadge(r.data));
            startHeartbeat(deviceId, hwHash, logoSrc);
            resolve(r.data);
          } else {
            msg.style.color = '#fca5a5';
            msg.textContent = r.data.message || 'خطا در فعال‌سازی کد.';
            submitting = false;
            btn.disabled = false;
          }
        } catch {
          msg.style.color = '#fca5a5';
          msg.textContent = 'خطا در برقراری ارتباط با سرور لایسنس.';
          submitting = false;
          btn.disabled = false;
        }
      }
      form.addEventListener('submit', handleSubmit);
      btn.addEventListener('click', handleSubmit);
    });
  };

  function startHeartbeat(deviceId, hwHash, logoSrc) {
    async function tick() {
      const token = await getSavedToken();
      if (!token) return;
      try {
        const v = await postJson('/api/verify', { token, deviceId, hwHash });
        if (v.status === 200 && v.data.valid) {
          showPill(formatRemainingBadge(v.data));
          return;
        }
        if (v.status === 401 || v.status === 403 || v.status === 404) {
          await clearToken();
          if (window.DroneVisionUnity) window.DroneVisionUnity.setPaused(true);
          const gate = createGateDom(logoSrc);
          gate.querySelector('#tv-gate-msg').textContent = v.data.message || 'اشتراک شما منقضی یا غیرفعال شده است.';
          gate.querySelector('#tv-gate-form').addEventListener('submit', () => location.reload());
        }
      } catch { /* ignore transient network blips mid-flight */ }
    }
    setInterval(tick, 5 * 60 * 1000);
  }
})();
