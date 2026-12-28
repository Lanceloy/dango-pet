/**
 * i18n.js — R26/R27 internationalization (UMD).
 *
 * Three locales: zh (source language, default), en (full interface +
 * content, completed in R27) and de (core-interface subset, R27, plus
 * a 190-line core dialogue pool and trilingual share-card canvas text
 * since R28, and full content dialogue + all 30 town letters since
 * R29; shop/help long text stay Chinese, documented in help). The
 * interface copy
 * lives inline in the tool/engine modules as Chinese literals (that is
 * how the app grew); rather than rewriting ~900 call sites, English is
 * applied by a DOM translation layer:
 *
 *   - an exact-match dictionary (web/data/i18n-en.js) keyed by the
 *     Chinese UI string, covering the chrome, all ten tabs, menus,
 *     help center and settings search;
 *   - pattern rules for interpolated strings ("音效音量: 70%",
 *     "还剩 3 天", counts, names in quotes);
 *   - a MutationObserver host that translates text nodes and
 *     title/aria-label/placeholder attributes inside the known chrome
 *     roots only, remembers every original in a WeakMap, and restores
 *     Chinese verbatim when switching back. User content (todo text,
 *     pack names, agent messages) is never a dictionary key by design:
 *     roots exclude the speech bubbles, and elements can opt out with
 *     data-i18n-skip.
 *
 * Unknown strings stay Chinese (honest fallback, never garbled partial
 * substitution). Dialogue/content swap wholesale per locale in the host
 * (dialogue-en.js + content-en.js for English; dialogue-de.js +
 * content-de.js for German).
 *
 * Locale persists under ui.locale.v1. Default is zh even on English
 * systems: flipping a returning user's UI unasked is worse than one
 * discoverable EN button in the panel header + wardrobe prefs.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.i18n = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var LOCALES = Object.freeze(['zh', 'en', 'de']);
  var STORAGE_KEY = 'ui.locale.v1';
  var HTML_LANG = Object.freeze({ zh: 'zh-CN', en: 'en', de: 'de' });
  var DOC_TITLE = Object.freeze({
    zh: '像素桌宠 · 团子',
    en: 'DangoPet · Pixel Desktop Pet',
    de: 'DangoPet · Pixel-Desktophaustier'
  });

  function normalizeLocale(raw) {
    if (typeof raw !== 'string') return 'zh';
    var v = raw.trim().toLowerCase();
    if (v === 'en' || v.indexOf('en-') === 0 || v === 'english') return 'en';
    if (v === 'de' || v.indexOf('de-') === 0 || v === 'german' ||
        v === 'deutsch') return 'de';
    return 'zh';
  }
  var currentLocale = 'zh';
  function getCurrentLocale() { return currentLocale; }
  function setCurrentLocale(next) {
    currentLocale = normalizeLocale(next);
    return currentLocale;
  }
  // Language button cycle: zh -> en -> de -> zh.
  function nextLocale(current) {
    var c = normalizeLocale(current);
    return c === 'zh' ? 'en' : (c === 'en' ? 'de' : 'zh');
  }
  function hasCjk(s) {
    return /[\u3400-\u9fff]/.test(s);
  }

  // Translate one rendered string. Exact dictionary first (trimmed,
  // surrounding whitespace preserved), then pattern rules in order.
  // Returns the original when nothing matches.
  function translateText(text, dict, patterns) {
    if (typeof text !== 'string' || !hasCjk(text)) return text;
    var lead = text.match(/^\s*/)[0];
    var trail = text.match(/\s*$/)[0];
    var core = text.slice(lead.length, text.length - trail.length);
    if (!core) return text;
    if (dict && Object.prototype.hasOwnProperty.call(dict, core)) {
      return lead + dict[core] + trail;
    }
    if (patterns) {
      for (var i = 0; i < patterns.length; i++) {
        var p = patterns[i];
        var m = core.match(p.re);
        if (m) {
          // `to` may be a replacement string or a function(core, match)
          // for composite strings whose parts need dictionary mapping
          // (e.g. "74 · 平静值守" -> "74 · Calm on duty").
          var out = typeof p.to === 'function'
            ? p.to(core, m) : core.replace(p.re, p.to);
          if (typeof out === 'string' && out) return lead + out + trail;
        }
      }
    }
    return text;
  }

  function coverage(strings, dict, patterns) {
    var hit = 0;
    var missed = [];
    (strings || []).forEach(function (s) {
      if (typeof s !== 'string' || !hasCjk(s)) return;
      var out = translateText(s, dict, patterns);
      if (out !== s && !hasCjk(out.replace(/「[^」]*」/g, ''))) hit += 1;
      else missed.push(s);
    });
    var total = hit + missed.length;
    return {
      total: total, hit: hit, missed: missed,
      ratio: total ? hit / total : 1
    };
  }

  // ------------------------------------------------------------ DOM host
  // Browser-only. Roots are the chrome surfaces; bubbles are excluded
  // on purpose (dialogue/agent text is content, not interface).
  var CHROME_ROOTS = [
    '#toolbox-panel', '#context-menu', '#toolbox-pill',
    '#ceremony-overlay', '#browser-taskbar'
  ];
  var ATTRS = ['title', 'aria-label', 'placeholder'];

  // packs: { en: {dict, patterns}, de: {dict, patterns} }. The legacy
  // (doc, dict, patterns) call shape is still accepted as the en pack.
  function createDomTranslator(doc, packs, legacyPatterns) {
    var packMap = {};
    if (packs && (packs.en || packs.de)) {
      packMap = packs;
    } else if (packs) {
      packMap = { en: { dict: packs, patterns: legacyPatterns || [] } };
    }
    var dict = {};
    var patterns = [];
    var originals = new WeakMap(); // node/element -> {text?, attrs?}
    var observer = null;
    var applying = false;
    var locale = 'zh';
    var pending = false;

    function rememberText(node) {
      var rec = originals.get(node);
      if (!rec) { rec = {}; originals.set(node, rec); }
      if (rec.text === undefined) rec.text = node.nodeValue;
      return rec;
    }
    function rememberAttr(el, attr, value) {
      var rec = originals.get(el);
      if (!rec) { rec = { attrs: {} }; originals.set(el, rec); }
      if (!rec.attrs) rec.attrs = {};
      if (rec.attrs[attr] === undefined) rec.attrs[attr] = value;
      return rec;
    }
    function skipped(node) {
      var el = node.nodeType === 1 ? node : node.parentElement;
      while (el && el !== doc.body) {
        if (el.hasAttribute && el.hasAttribute('data-i18n-skip')) return true;
        var tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE') return true;
        // R27 audit: TEXTAREA/CANVAS text is user content, but their
        // placeholder/title/aria-label are interface copy and must
        // translate; only their child text nodes are skipped.
        if ((tag === 'TEXTAREA' || tag === 'CANVAS') &&
            node.nodeType !== 1) return true;
        el = el.parentElement;
      }
      return false;
    }
    function translateNode(node) {
      if (node.nodeType === 3) {
        var v = node.nodeValue;
        if (!v || skipped(node)) return;
        var rec = originals.get(node);
        // R27: a node already translated to en/de has no CJK left, but a
        // direct en<->de switch must still re-translate from the Chinese
        // source — let remembered nodes through the CJK guard.
        if (!hasCjk(v) && !(rec && rec.applied === v)) return;
        // If the app rewrote the node since we translated it, the new
        // value is the source of truth, not our stale original.
        var source = (rec && rec.applied === v) ? rec.text : v;
        var out = translateText(source, dict, patterns);
        if (out !== v) {
          var r = rememberText(node);
          r.text = source;
          r.applied = out;
          node.nodeValue = out;
        } else if (rec && rec.applied === v && out === source && source !== v) {
          // Dictionary entry vanished: restore source. (R27 audit: the
          // old condition fired on every stable translation too, making
          // each sweep flip nodes zh<->en forever — visible as label
          // flicker under rAF scheduling, a hard loop under microtasks.)
          node.nodeValue = source;
          rec.applied = source;
        }
        return;
      }
      if (node.nodeType !== 1 || skipped(node)) return;
      ATTRS.forEach(function (attr) {
        var v = node.getAttribute && node.getAttribute(attr);
        if (!v) return;
        var rec = originals.get(node);
        if (!hasCjk(v) && !(rec && rec.appliedAttrs &&
            rec.appliedAttrs[attr] === v)) return;
        var prev = rec && rec.attrs ? rec.attrs[attr] : undefined;
        var source = (prev !== undefined && rec.appliedAttrs &&
          rec.appliedAttrs[attr] === v) ? prev : v;
        var out = translateText(source, dict, patterns);
        if (out !== v) {
          var r = rememberAttr(node, attr, source);
          r.attrs[attr] = source;
          if (!r.appliedAttrs) r.appliedAttrs = {};
          r.appliedAttrs[attr] = out;
          node.setAttribute(attr, out);
        }
      });
      var kids = node.childNodes;
      for (var i = 0; i < kids.length; i++) translateNode(kids[i]);
    }
    function restoreNode(node) {
      if (node.nodeType === 3) {
        var rec = originals.get(node);
        if (rec && rec.text !== undefined && rec.applied === node.nodeValue) {
          node.nodeValue = rec.text;
          rec.applied = rec.text;
        }
        return;
      }
      if (node.nodeType !== 1) return;
      var r = originals.get(node);
      if (r && r.attrs) {
        ATTRS.forEach(function (attr) {
          if (r.attrs[attr] !== undefined && r.appliedAttrs &&
              r.appliedAttrs[attr] === node.getAttribute(attr)) {
            node.setAttribute(attr, r.attrs[attr]);
            r.appliedAttrs[attr] = r.attrs[attr];
          }
        });
      }
      var kids = node.childNodes;
      for (var i = 0; i < kids.length; i++) restoreNode(kids[i]);
    }
    function roots() {
      var out = [];
      CHROME_ROOTS.forEach(function (sel) {
        var el = doc.querySelector(sel);
        if (el) out.push(el);
      });
      return out;
    }
    function sweep() {
      if (applying) return;
      applying = true;
      try {
        roots().forEach(function (el) {
          if (locale !== 'zh') translateNode(el);
          else restoreNode(el);
        });
        var canvas = doc.getElementById('stage');
        if (canvas) {
          if (locale !== 'zh') translateNode(canvas);
          else restoreNode(canvas);
        }
      } finally {
        applying = false;
      }
    }
    var pendingNodes = [];
    function sweepNodes(nodes) {
      // R56 H5: translate only the mutated subtrees. Ancestor
      // dedupe keeps a re-rendered section from being walked twice.
      if (applying || locale === 'zh' || !nodes || !nodes.length) return;
      applying = true;
      try {
        var list = nodes.filter(function (n) {
          return n && !nodes.some(function (m) {
            return m !== n && m && typeof m.contains === 'function' && m.contains(n);
          });
        });
        list.forEach(function (n) { translateNode(n); });
      } finally {
        applying = false;
      }
    }
    function schedule(nodes) {
      if (nodes && nodes.length) {
        for (var i = 0; i < nodes.length; i++) {
          if (pendingNodes.indexOf(nodes[i]) < 0) pendingNodes.push(nodes[i]);
        }
      }
      if (pending || applying) return;
      pending = true;
      var done = false;
      var run = function () {
        if (done) return;
        done = true;
        pending = false;
        var batch = pendingNodes;
        pendingNodes = [];
        if (batch.length) sweepNodes(batch);
        else sweep();
      };
      // R27 audit: the app re-renders chrome (tab bar) periodically, so
      // translation must land in the same frame or labels flicker back
      // to Chinese; rAF alone also starves in hidden/throttled windows.
      // Microtask first, timer as backstop. Our own sweep mutations
      // re-trigger the observer once, then find nothing to change.
      if (typeof queueMicrotask === 'function') queueMicrotask(run);
      else if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(run);
      }
      setTimeout(run, 50);
    }
    function setLocale(next) {
      locale = normalizeLocale(next);
      var pack = packMap[locale] || {};
      dict = pack.dict || {};
      patterns = pack.patterns || [];
      if (doc.documentElement) {
        doc.documentElement.lang = HTML_LANG[locale];
      }
      doc.title = DOC_TITLE[locale];
      sweep();
      return locale;
    }
    function start() {
      if (observer || typeof MutationObserver !== 'function') return;
      observer = new MutationObserver(function (records) {
        if (applying || locale === 'zh') return;
        // R56 H5: incremental — only mutated nodes, not all 2550.
        // Our own writes re-trigger once with already-translated
        // values, which translateNode then no-ops.
        var nodes = [];
        (records || []).forEach(function (rec) {
          if (rec.type === 'childList') {
            if (rec.addedNodes) {
              for (var i = 0; i < rec.addedNodes.length; i++) nodes.push(rec.addedNodes[i]);
            }
          } else if (rec.target) {
            nodes.push(rec.target);
          }
        });
        if (nodes.length) schedule(nodes);
      });
      roots().forEach(function (el) {
        observer.observe(el, {
          childList: true, subtree: true, characterData: true,
          attributes: true, attributeFilter: ATTRS
        });
      });
    }
    function stop() {
      if (observer) observer.disconnect();
      observer = null;
    }
    return {
      setLocale: setLocale,
      getLocale: function () { return locale; },
      sweep: sweep,
      sweepNodes: sweepNodes,
      start: start,
      stop: stop
    };
  }

  return {
    LOCALES: LOCALES,
    STORAGE_KEY: STORAGE_KEY,
    HTML_LANG: HTML_LANG,
    DOC_TITLE: DOC_TITLE,
    CHROME_ROOTS: CHROME_ROOTS,
    normalizeLocale: normalizeLocale,
    getCurrentLocale: getCurrentLocale,
    setCurrentLocale: setCurrentLocale,
    nextLocale: nextLocale,
    hasCjk: hasCjk,
    translateText: translateText,
    coverage: coverage,
    createDomTranslator: createDomTranslator
  };
});
