window.PetApp = window.PetApp || {};

(function () {
  // =======================================================
  // 轻量化授权配置（上线前只需改这 3 项）
  // =======================================================
  const CONFIG = {
    // 部署 license-worker 后，把 Worker 地址填在这里（留空则仅支持演示测试码）
    // 例如: 'https://dango-license.你的账号.workers.dev'
    apiBaseUrl: 'https://dango-pet-license.hongtaoyu94.workers.dev',

    // 免费版允许导入的自定义角色数量（设为 1 让免费用户先体验，第 2 个起提示升级 Pro）
    freeCustomCharLimit: 1,

    // 是否启用本地测试激活码（正式商业发布前改成 false）
    enableDemoKey: false,
    demoKey: 'DANGO-PRO-DEMO'
  };

  let storageRef = null;
  let state = {
    deviceId: '',
    isPro: false,
    keyMask: '',
    activatedAt: null,
    token: null,
    provider: ''
  };
  const listeners = [];

  function generateDeviceId() {
    const seg = () => Math.random().toString(16).slice(2, 6).toUpperCase();
    return `DP-${seg()}-${seg()}-${seg()}`;
  }

  function emitChange() {
    listeners.forEach((fn) => {
      try { fn(getPublicState()); } catch (_) {}
    });
  }

  function getPublicState() {
    return {
      isPro: Boolean(state.isPro),
      keyMask: state.keyMask || '',
      deviceId: state.deviceId,
      activatedAt: state.activatedAt,
      provider: state.provider || '',
      freeCustomCharLimit: CONFIG.freeCustomCharLimit,
      apiConfigured: Boolean(CONFIG.apiBaseUrl)
    };
  }

  function saveState() {
    if (storageRef) {
      storageRef.set('license', state);
      if (typeof storageRef.flush === 'function') storageRef.flush();
    }
  }

  function maskKey(key) {
    const clean = String(key || '').trim();
    if (clean.length <= 8) return clean;
    return clean.slice(0, 5) + '****' + clean.slice(-4);
  }

  // 联网时后台静默复检（不影响离线使用；仅当服务端明确返回 revoked 时才取消授权）
  async function silentVerifyOnline() {
    if (!state.isPro || !state.token || !CONFIG.apiBaseUrl) return;
    try {
      const res = await fetch(`${CONFIG.apiBaseUrl.replace(/\/$/, '')}/api/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: state.token, deviceId: state.deviceId })
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.valid === false && data.revoked === true) {
        state.isPro = false;
        state.token = null;
        saveState();
        emitChange();
      }
    } catch (_) {
      // 断网或超时一律放行本地已激活凭证，保证离线体验
    }
  }

  window.PetApp.license = {
    init(storage) {
      storageRef = storage;
      const saved = storage.get('license', null);
      if (saved && typeof saved === 'object') {
        state = Object.assign({}, state, saved);
      }
      if (!state.deviceId) {
        state.deviceId = generateDeviceId();
        saveState();
      }
      silentVerifyOnline();
      return getPublicState();
    },

    getState: getPublicState,

    isPro() {
      return Boolean(state.isPro);
    },

    canAddCustomCharacter(currentCustomCount) {
      if (state.isPro) return { allowed: true };
      if (currentCustomCount < CONFIG.freeCustomCharLimit) return { allowed: true };
      return {
        allowed: false,
        reason: `免费版最多导入 ${CONFIG.freeCustomCharLimit} 个自定义角色，升级 Pro 即可解锁无限导入与角色包导出！`
      };
    },

    async activate(rawKey) {
      const key = String(rawKey || '').trim().toUpperCase();
      if (!key) return { ok: false, message: '请输入激活码' };

      // 1. 本地演示测试码（开发调试用，正式版把 enableDemoKey 设为 false）
      if (CONFIG.enableDemoKey && key === CONFIG.demoKey) {
        state.isPro = true;
        state.keyMask = maskKey(key);
        state.activatedAt = new Date().toISOString();
        state.provider = 'demo';
        state.token = null;
        saveState();
        emitChange();
        return { ok: true, message: '演示 Pro 授权已激活！（上线前请关闭 enableDemoKey）' };
      }

      // 2. 走 Cloudflare Worker 在线校验
      if (!CONFIG.apiBaseUrl) {
        return {
          ok: false,
          message: `尚未配置云端校验地址（测试可先输入 ${CONFIG.demoKey} 体验）`
        };
      }

      try {
        const res = await fetch(`${CONFIG.apiBaseUrl.replace(/\/$/, '')}/api/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key, deviceId: state.deviceId })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.message || '激活码无效或已达到绑定设备上限' };
        }

        state.isPro = true;
        state.keyMask = data.keyMask || maskKey(key);
        state.activatedAt = new Date().toISOString();
        state.token = data.token || null;
        state.provider = data.provider || 'cloud';
        saveState();
        emitChange();
        return { ok: true, message: data.message || 'Pro 授权激活成功！感谢支持~' };
      } catch (err) {
        return { ok: false, message: '网络连接失败，请稍后重试' };
      }
    },

    deactivate() {
      state.isPro = false;
      state.keyMask = '';
      state.activatedAt = null;
      state.token = null;
      state.provider = '';
      saveState();
      emitChange();
    },

    onChange(fn) {
      listeners.push(fn);
    }
  };
})();
