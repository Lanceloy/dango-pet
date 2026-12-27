/**
 * menu-bubble.js — R18 split from pet-engine.js: right-click context menu
 * and speech-bubble DOM (UMD).
 *
 * Verbatim move of updateBubblePosition/say, the context-menu builder,
 * focus restore, menu activation, show-positioning and menu keyboard
 * navigation. The only textual change is host free variables becoming
 * host.<name>: pet-engine passes live getters, so every read (quietMode,
 * townSnap, activeChar, ...) sees current host state exactly as the
 * closure did, and aliases keep pet-engine call sites unchanged.
 * Bubble timer / position cache and menu previous-focus state moved here
 * with the code that owns them; clearBubbleTimer/resetBubblePositionCache
 * are the two seams the status-bubble and resize paths use.
 * Node tests drive the factory with a fake DOM + recording host.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.menuBubble = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function createMenuBubble(host) {
    const bubbleEl = host.bubbleEl;
    const ctxMenu = host.ctxMenu;
    const pillBtn = host.pillBtn;
    const panel = host.panel;
    let bubbleTimeout = null;
    let lastBubbleX = null;
    let lastBubbleY = null;

    function clearBubbleTimer() {
      clearTimeout(bubbleTimeout);
      bubbleTimeout = null;
    }

    function resetBubblePositionCache() {
      lastBubbleX = null;
      lastBubbleY = null;
    }

    function updateBubblePosition(force = false) {
      if (!bubbleEl.classList.contains('visible')) return;
      const sz = host.getSpriteSize();
      // R24: narrow-viewport-safe anchor (fixed 125px clamp overflowed <250px).
      const layout = host.window && host.window.PetApp && host.window.PetApp.displayLayout;
      const anchor = layout
        ? layout.bubbleAnchor(host.pet.x, host.pet.y, sz, { width: host.W, height: host.H }, 125)
        : { x: Math.round(Math.min(Math.max(host.pet.x, 125), Math.max(125, host.W - 125))),
            y: Math.round(Math.max(70, host.pet.y - sz + 14)) };
      const bx = anchor.x;
      const by = anchor.y;
      if (!force && bx === lastBubbleX && by === lastBubbleY) return;
      lastBubbleX = bx;
      lastBubbleY = by;
      bubbleEl.style.transform = `translate3d(${bx}px, ${by}px, 0) translate(-50%, -100%)`;
    }

    function say(text, duration = 3200, forceShow = false) {
      if (host.quietMode && !forceShow) return;
      // R5: a status bubble owns the bubble slot briefly; ordinary chatter
      // waits, forceShow (user/system feedback) dismisses it cleanly.
      if (host.statusBubbleEventId && !forceShow) return;
      if (host.statusBubbleEventId && forceShow) host.statusInteraction({ type: 'DISMISS' });
      bubbleEl.className = '';
      bubbleEl.textContent = text;
      bubbleEl.classList.add('visible');
      updateBubblePosition(true);
      clearTimeout(bubbleTimeout);
      bubbleTimeout = setTimeout(() => {
        bubbleEl.classList.remove('visible');
        lastBubbleX = null;
        lastBubbleY = null;
      }, duration);
    }

    let ctxMenuPrevFocus = null;

    function getCtxMenuItems() {
      return Array.from(ctxMenu.querySelectorAll('[role="menuitem"]'));
    }

    function buildContextMenu() {
      ctxMenu.textContent = '';

      const addItem = ({ label, action, customId, danger }) => {
        const div = host.document.createElement('div');
        div.className = danger ? 'ctx-item danger' : 'ctx-item';
        div.setAttribute('role', 'menuitem');
        div.setAttribute('tabindex', '-1');
        if (action) div.dataset.action = action;
        if (customId) div.dataset.custom = String(customId);
        const span = host.document.createElement('span');
        span.textContent = String(label || '');
        div.appendChild(span);
        ctxMenu.appendChild(div);
      };

      const addSep = () => {
        const sep = host.document.createElement('div');
        sep.className = 'ctx-sep';
        sep.setAttribute('role', 'separator');
        sep.setAttribute('aria-hidden', 'true');
        ctxMenu.appendChild(sep);
      };

      addItem({ label: '投喂红苹果', action: 'feed-apple' });
      addItem({ label: '投喂小竹笋', action: 'feed-bamboo' });
      addSep();

      for (const a of (host.activeChar.customActions || [])) {
        if (!a || typeof a !== 'object' || !a.id) continue;
        addItem({ label: a.label, customId: a.id });
      }

      if (host.duoDirector) {
        const duoSt = host.duoDirector.getState();
        host.duoResolveChar();
        addItem({
          label: duoSt.active
            ? `送${host.duoChar ? host.duoChar.name.split('·').pop().trim() : '搭档'}回小镇歇着`
            : `摇铃叫${host.duoChar ? host.duoChar.name.split('·').pop().trim() : '搭档'}来串门`,
          action: 'duo-toggle'
        });
      }
      addItem({ label: '爬墙表演', action: 'spatial-climb' });
      addItem({ label: '坐边晃腿', action: 'spatial-sit' });
      addItem({ label: '召唤风滚草', action: 'spatial-weed' });
      addItem({ label: `${host.pet.state === 'nap' ? '叫醒伙伴' : '打个小盹'}`, action: 'nap' });
      addItem({ label: `安静勿扰：${host.quietMode ? '开' : '关'}`, action: 'quiet' });
      addItem({ label: `跟随光标：${host.followCursorEnabled ? '开' : '关'}`, action: 'follow-cursor' });
      if (host.mischiefDirector) {
        const mSt = host.mischiefDirector.getState();
        if (mSt.intensity !== 'off' || mSt.active) {
          addItem({ label: '停下恶作剧（一键全关）', action: 'mischief-stop' });
        }
      }
      if (host.townSnap) {
        addItem({
          label: `小镇 ★${host.townSnap.wallet.stars} · 心情${Math.round(host.townSnap.state.mood)} 精力${Math.round(host.townSnap.state.energy)} 亲密Lv.${host.townSnap.bondLevel}`,
          action: 'town-status'
        });
      }
      addItem({ label: '工具箱 / 换装', action: 'toolbox' });
      addItem({ label: '生成分享卡', action: 'share-card' });
      addSep();
      addItem({ label: '↺ 回到任务栏中央', action: 'reset' });
      if (host.isElectron) {
        addItem({ label: '× 退出桌宠', action: 'quit', danger: true });
      }
    }

    function restoreFocusOrPill(target) {
      const canRestore = Boolean(
        target &&
        target !== host.document.body &&
        target !== host.document.documentElement &&
        !ctxMenu.contains(target) &&
        host.document.body.contains(target) &&
        !(typeof target.closest === 'function' && target.closest('.hidden')) &&
        typeof target.focus === 'function'
      );
      if (canRestore) {
        target.focus();
      } else if (pillBtn && typeof pillBtn.focus === 'function') {
        pillBtn.focus();
      }
    }

    function hideCtxMenu(opts) {
      const restoreFocus = Boolean(opts && opts.restoreFocus);
      const prev = ctxMenuPrevFocus;
      ctxMenuPrevFocus = null;
      ctxMenu.classList.add('hidden');
      if (!restoreFocus) return;
      restoreFocusOrPill(prev);
    }

    function activateCtxMenuItem(item) {
      if (!item) return;
      const action = item.dataset.action;
      const customId = item.dataset.custom;
      hideCtxMenu();

      if (customId) {
        const def = (host.activeChar.customActions || []).find((a) => a.id === customId);
        if (def) {
          if (typeof def.run === 'function') def.run(host.api);
          else host.triggerAction(def.id, def.duration || 1.4, def.particle || 'star', def.line, def.sfx || 'happy');
        }
        return;
      }

      if (action === 'feed-apple') {
        host.spawnFood('apple', host.pet.x + (host.pet.x > host.W / 2 ? -150 : 150), host.pet.y - 140);
      } else if (action === 'feed-bamboo') {
        host.spawnFood('bamboo', host.pet.x + (host.pet.x > host.W / 2 ? -150 : 150), host.pet.y - 140);
      } else if (action === 'town-status') {
        if (host.townSnap) {
          say(`★${host.townSnap.wallet.stars} · 心情${Math.round(host.townSnap.state.mood)} · 精力${Math.round(host.townSnap.state.energy)} · 亲密度 Lv.${host.townSnap.bondLevel}「${host.townSnap.bondTitle}」。去工具箱「小镇」逛逛杂货铺吧~`, 4200, true);
        }
      } else if (action === 'duo-toggle') {
        const snap = host.getDuoSnapshot();
        if (snap.active) host.duoDismiss();
        else if (!snap.askedMode) {
          // First summon asks resident-vs-visit in the station (no modal).
          say('第一次摇铃：去工具箱「搭档」选常驻还是串门30分钟（都免费）~', 4200, true);
          if (typeof host.window.PetApp.toggleToolbox === 'function' &&
              panel.classList.contains('hidden')) host.window.PetApp.toggleToolbox();
          const tabBtn = host.document.querySelector('[data-tab="duo-station"]');
          if (tabBtn) tabBtn.click();
        } else host.duoSummon();
      } else if (action === 'spatial-climb') {
        host.startSpatial('climb', true);
      } else if (action === 'spatial-sit') {
        host.startSpatial('sit', true);
      } else if (action === 'spatial-weed') {
        host.startSpatial('weed', true);
      } else if (action === 'nap') {
        if (host.pet.state === 'nap') {
          host.wakeFromNap({ playPop: true, line: host.getActiveLines().wake || '伸个懒腰醒啦~', forceShow: true });
        } else {
          host.startNap(180, host.getActiveLines().nap || '晚安一小会儿… Zzz', true);
        }
      } else if (action === 'quiet') {
        host.api.setQuietMode(!host.quietMode);
      } else if (action === 'mischief-stop') {
        host.mischiefStopAll();
        say('通缉模式已全关，小镇恢复太平。', 2400, true);
      } else if (action === 'follow-cursor') {
        host.api.setFollowCursorEnabled(!host.followCursorEnabled);
      } else if (action === 'toolbox') {
        host.completeOnboardingStep('toolbox', 4000);
        if (typeof host.window.PetApp.toggleToolbox === 'function') {
          host.window.PetApp.toggleToolbox();
        } else {
          panel.classList.toggle('hidden');
          if (pillBtn) {
            pillBtn.setAttribute('aria-expanded', String(!panel.classList.contains('hidden')));
          }
        }
      } else if (action === 'share-card') {
        host.generateShareCard();
      } else if (action === 'reset') {
        host.resetPetPosition();
      } else if (action === 'quit' && host.window.desktopPet) {
        host.window.desktopPet.quitApp();
      }
    }

    function showContextMenu(clientX, clientY) {
      if (ctxMenu.classList.contains('hidden') || !ctxMenu.contains(host.document.activeElement)) {
        ctxMenuPrevFocus = host.document.activeElement || null;
      }
      buildContextMenu();
      ctxMenu.classList.remove('hidden');
      // Measure real menu size (item count varies with custom actions) so it never clips off-screen
      const menuW = ctxMenu.offsetWidth || 180;
      const menuH = ctxMenu.offsetHeight || 310;
      // R24: flip across the cursor near edges instead of sliding away.
      const layout = host.window && host.window.PetApp && host.window.PetApp.displayLayout;
      const pos = layout
        ? layout.menuPosition(clientX, clientY, menuW, menuH, { width: host.W, height: host.H })
        : { x: Math.max(0, Math.min(clientX, host.W - menuW - 4)),
            y: Math.max(0, Math.min(clientY, host.H - menuH - 4)) };
      const mx = pos.x;
      const my = pos.y;
      ctxMenu.style.left = `${mx}px`;
      ctxMenu.style.top = `${my}px`;
      const firstItem = getCtxMenuItems()[0];
      if (firstItem && typeof firstItem.focus === 'function') {
        firstItem.focus();
      }
      host.completeOnboardingStep('menu', 4000);
    }

    function handleCtxMenuKeydown(e) {
      if (ctxMenu.classList.contains('hidden') || !ctxMenu.contains(e.target)) return;
      const items = getCtxMenuItems();
      if (items.length === 0) return;

      const currentItem = (e.target && typeof e.target.closest === 'function')
        ? e.target.closest('[role="menuitem"]')
        : null;
      const currentIdx = currentItem ? items.indexOf(currentItem) : -1;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
        items[nextIdx].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = currentIdx < 0 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
        items[prevIdx].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        const targetItem = currentItem || items[0];
        const prevFocus = ctxMenuPrevFocus;
        const action = targetItem && targetItem.dataset ? targetItem.dataset.action : '';
        activateCtxMenuItem(targetItem);
        if (action === 'quit') return;
        if (action === 'toolbox' && panel && !panel.classList.contains('hidden')) {
          const closeBtn = host.document.getElementById('btn-close-panel');
          if (closeBtn && panel.contains(closeBtn) && typeof closeBtn.focus === 'function') {
            closeBtn.focus();
          } else {
            restoreFocusOrPill(prevFocus);
          }
        } else {
          restoreFocusOrPill(prevFocus);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        hideCtxMenu({ restoreFocus: true });
      } else if (e.key === 'Tab') {
        // Move focus to #toolbox-pill before hiding so browser Tab leaves the menu naturally
        if (pillBtn && typeof pillBtn.focus === 'function') {
          pillBtn.focus();
        }
        hideCtxMenu();
      }
    }

    return {
      say,
      updateBubblePosition,
      getCtxMenuItems,
      buildContextMenu,
      restoreFocusOrPill,
      hideCtxMenu,
      activateCtxMenuItem,
      showContextMenu,
      handleCtxMenuKeydown,
      clearBubbleTimer,
      resetBubblePositionCache
    };
  }

  return { createMenuBubble };
});
