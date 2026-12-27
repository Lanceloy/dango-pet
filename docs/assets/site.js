/* DangoPet site wiring: language toggle, download/copy-link, cutout demo,
   playground action wall. Zero network requests. */
(function () {
  'use strict';
  var lang = 'zh';
  try { lang = localStorage.getItem('dango-lang') || 'zh'; } catch (e) { /* private mode */ }
  if (lang !== 'en' && lang !== 'de') lang = 'zh';

  function applyLang() {
    document.documentElement.lang = lang === 'en' ? 'en' : (lang === 'de' ? 'de' : 'zh-CN');
    document.querySelectorAll('[data-zh]').forEach(function (el) {
      // R40: German landing page; pages without data-de yet fall back to
      // English (closer for a German reader than Chinese), never blank.
      var v = el.getAttribute('data-' + lang);
      if (v == null && lang === 'de') v = el.getAttribute('data-en');
      if (v == null) v = el.getAttribute('data-zh');
      if (v != null) el.textContent = v;
    });
    document.querySelectorAll('[data-lang-btn]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang-btn') === lang));
    });
  }
  document.querySelectorAll('[data-lang-btn]').forEach(function (b) {
    b.addEventListener('click', function () {
      lang = b.getAttribute('data-lang-btn');
      try { localStorage.setItem('dango-lang', lang); } catch (e) { /* ignore */ }
      applyLang();
    });
  });
  applyLang();

  var toastEl = document.querySelector('.toast');
  var toastTimer = 0;
  function toast(zh, en, de) {
    if (!toastEl) return;
    toastEl.textContent = lang === 'de' ? (de || en) : (lang === 'en' ? en : zh);
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3500);
  }

  /* Download CTA: the real installer URL is not locked yet [需核实].
     Until then the button copies this page link instead of faking a file. */
  var DOWNLOAD_URL = ''; /* [需核实] fill with the signed release URL before launch */
  var isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  document.querySelectorAll('[data-download]').forEach(function (btn) {
    if (isMobile && !DOWNLOAD_URL) {
      btn.setAttribute('data-zh', '复制下载链接，回电脑打开');
      btn.setAttribute('data-en', 'Copy link for your PC');
      btn.setAttribute('data-de', 'Link für deinen PC kopieren');
      applyLang();
    }
    btn.addEventListener('click', function (e) {
      if (DOWNLOAD_URL && !isMobile) return; /* normal anchor download */
      e.preventDefault();
      var url = DOWNLOAD_URL || location.href;
      function done() { toast('链接已复制，发给自己回 Windows 打开。', 'Link copied — open it on Windows.', 'Link kopiert – öffne ihn unter Windows.'); }
      function fail() { toast('复制失败，请长按地址栏复制本页链接。', 'Copy failed — long-press the address bar to copy this page link.', 'Kopieren fehlgeschlagen – kopiere den Link aus der Adressleiste.'); }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, fail);
      } else {
        var ta = document.createElement('textarea');
        ta.value = url; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (err) { fail(); }
        ta.remove();
      }
    });
  });

  /* ---- stage mount (hero attract / playground) ---- */
  var stageRoot = document.querySelector('[data-stage]');
  var stage = null;
  var statusEl = document.querySelector('[data-stage-status]');
  if (stageRoot && window.DangoStage) {
    stage = window.DangoStage.mount(stageRoot, {
      mode: stageRoot.getAttribute('data-stage') === 'playground' ? 'playground' : 'attract',
      assetBase: '../web/',
      lang: function () { return lang; },
      onStatus: function (zh, en) { if (statusEl) statusEl.textContent = lang === 'en' ? en : zh; },
      onAction: function (id) {
        document.querySelectorAll('[data-action]').forEach(function (b) {
          b.setAttribute('aria-pressed', String(b.getAttribute('data-action') === id));
        });
      }
    });
  }
  document.querySelectorAll('[data-night-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!stage) return;
      var v = !stage.isNight();
      stage.setNight(v);
      b.setAttribute('aria-checked', String(v));
      b.setAttribute('data-zh', v ? '夜巡桌面' : '日光桌面');
      b.setAttribute('data-en', v ? 'Night desk' : 'Daylight desk');
      applyLang();
    });
  });
  document.querySelectorAll('[data-pause-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!stage) return;
      var v = !stage.isPaused();
      stage.setPaused(v);
      b.setAttribute('aria-pressed', String(v));
      b.setAttribute('data-zh', v ? '播放' : '暂停');
      b.setAttribute('data-en', v ? 'Play' : 'Pause');
      applyLang();
    });
    if (stage && stage.isPaused()) {
      b.setAttribute('aria-pressed', 'true');
      b.setAttribute('data-zh', '播放'); b.setAttribute('data-en', 'Play'); applyLang();
    }
  });

  /* ---- playground action wall (generated from the stage registry) ---- */
  var wall = document.querySelector('[data-action-wall]');
  if (wall && window.DangoStage) {
    window.DangoStage.GROUPS.forEach(function (g) {
      var sec = document.createElement('div');
      sec.className = 'action-group panel';
      var h = document.createElement('h3');
      h.setAttribute('data-zh', g.zh); h.setAttribute('data-en', g.en);
      sec.appendChild(h);
      var grid = document.createElement('div');
      grid.className = 'action-grid';
      window.DangoStage.ACTIONS.filter(function (a) { return a.group === g.id; })
        .forEach(function (a) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = 'action-btn';
          b.setAttribute('data-action', a.id);
          b.setAttribute('aria-pressed', 'false');
          var zh = document.createElement('span'); zh.className = 'zh'; zh.textContent = a.zh;
          var en = document.createElement('span'); en.className = 'en'; en.textContent = a.en;
          b.appendChild(zh); b.appendChild(en);
          b.addEventListener('click', function () { if (stage) stage.trigger(a.id); });
          grid.appendChild(b);
        });
      sec.appendChild(grid);
      wall.appendChild(sec);
    });
    applyLang();
  }
  document.querySelectorAll('[data-speed]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (stage) stage.setSpeed(parseFloat(b.getAttribute('data-speed')));
      document.querySelectorAll('[data-speed]').forEach(function (x) {
        x.setAttribute('aria-pressed', String(x === b));
      });
    });
  });
  document.querySelectorAll('[data-duo-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      var v = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(v));
      if (stage) stage.setDuo(v);
    });
  });
  document.addEventListener('keydown', function (e) {
    if (!stage || e.metaKey || e.ctrlKey || e.altKey) return;
    var tag = (document.activeElement || {}).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var k = e.key.toLowerCase();
    if (k === 'p') stage.trigger('head_pat');
    else if (k === 't') stage.trigger('drag_throw');
    else if (k === 'n') { var nb = document.querySelector('[data-night-toggle]'); if (nb) nb.click(); }
  });

  /* ---- wanted-poster cutout demo: real local flood-fill, no upload ---- */
  var cutCanvas = document.querySelector('[data-cutout-canvas]');
  if (cutCanvas && window.DangoStage) {
    var cctx = cutCanvas.getContext('2d');
    var CW = 720, CH = 360;
    cutCanvas.width = CW; cutCanvas.height = CH;
    var source = document.createElement('canvas'); source.width = CW; source.height = CH;
    var cut = false, userImg = null;

    function drawSample(sc) {
      sc.fillStyle = '#FFFFFF'; sc.fillRect(0, 0, CW, CH);
      /* original sample critter drawn in code — no stock art, no IP assets */
      var x = CW / 2, y = CH / 2 + 26;
      sc.fillStyle = '#E8913A';
      sc.beginPath(); sc.ellipse(x, y, 86, 72, 0, 0, Math.PI * 2); sc.fill();       /* body */
      sc.beginPath(); sc.ellipse(x, y - 84, 62, 54, 0, 0, Math.PI * 2); sc.fill();  /* head */
      sc.beginPath();                                                                /* ears */
      sc.moveTo(x - 52, y - 118); sc.lineTo(x - 38, y - 162); sc.lineTo(x - 12, y - 126); sc.closePath();
      sc.moveTo(x + 52, y - 118); sc.lineTo(x + 38, y - 162); sc.lineTo(x + 12, y - 126); sc.closePath();
      sc.fill();
      sc.fillStyle = '#F7C98B';
      sc.beginPath(); sc.ellipse(x, y + 22, 48, 42, 0, 0, Math.PI * 2); sc.fill();   /* belly */
      sc.fillStyle = '#C96A1E';
      [-34, 0, 34].forEach(function (dx) { sc.fillRect(x + dx - 5, y - 138, 10, 26); }); /* stripes */
      sc.fillStyle = '#34231A';
      sc.beginPath(); sc.arc(x - 22, y - 88, 6, 0, Math.PI * 2); sc.fill();
      sc.beginPath(); sc.arc(x + 22, y - 88, 6, 0, Math.PI * 2); sc.fill();
      sc.fillStyle = '#B5543F';
      sc.beginPath(); sc.ellipse(x, y - 72, 7, 5, 0, 0, Math.PI * 2); sc.fill();     /* nose */
      sc.strokeStyle = '#C96A1E'; sc.lineWidth = 17; sc.lineCap = 'round';
      sc.beginPath(); sc.moveTo(x + 78, y + 44); sc.quadraticCurveTo(x + 140, y + 30, x + 132, y - 34); sc.stroke();
    }
    function render() {
      var sc = source.getContext('2d');
      if (userImg) {
        sc.fillStyle = '#FFFFFF'; sc.fillRect(0, 0, CW, CH);
        var s = Math.min(CW / userImg.width, CH / userImg.height);
        sc.drawImage(userImg, (CW - userImg.width * s) / 2, (CH - userImg.height * s) / 2,
          userImg.width * s, userImg.height * s);
      } else drawSample(sc);
      cctx.clearRect(0, 0, CW, CH);
      if (!cut) { cctx.drawImage(source, 0, 0); return; }
      /* checkerboard = transparency */
      cctx.fillStyle = '#FCF6EA'; cctx.fillRect(0, 0, CW, CH);
      cctx.fillStyle = '#EFE1C6';
      for (var yy = 0; yy < CH / 24; yy++) for (var xx = 0; xx < CW / 24; xx++) {
        if ((xx + yy) % 2) cctx.fillRect(xx * 24, yy * 24, 24, 24);
      }
      var work = document.createElement('canvas'); work.width = CW; work.height = CH;
      var wctx = work.getContext('2d');
      wctx.drawImage(source, 0, 0);
      var img = wctx.getImageData(0, 0, CW, CH);
      var tol = parseInt((document.querySelector('[data-cutout-tol]') || {}).value || '28', 10);
      window.DangoStage.floodFillWhiteRemoval(img, tol);
      wctx.putImageData(img, 0, 0);
      /* die-cut sticker edge: draw silhouette offset in cream, then the pet */
      cctx.save();
      cctx.shadowColor = '#FFFDF8'; cctx.shadowBlur = 0;
      [[-4, 0], [4, 0], [0, -4], [0, 4]].forEach(function (o) {
        cctx.drawImage(work, o[0], o[1]);
      });
      cctx.restore();
      cctx.drawImage(work, 0, 6);
      /* taskbar strip it lands on */
      cctx.fillStyle = '#3E4A6B'; cctx.fillRect(0, CH - 34, CW, 34);
      cctx.fillStyle = '#F4E7CF'; cctx.font = '600 13px Nunito, sans-serif';
      cctx.fillText(lang === 'en' ? 'Your Windows taskbar' : '你的 Windows 任务栏', 14, CH - 13);
    }
    render();
    var cutBtn = document.querySelector('[data-cutout-toggle]');
    if (cutBtn) cutBtn.addEventListener('click', function () {
      cut = !cut;
      cutBtn.setAttribute('aria-pressed', String(cut));
      cutBtn.setAttribute('data-zh', cut ? '查看原白底图' : '一键去白底');
      cutBtn.setAttribute('data-en', cut ? 'Show original' : 'Remove white background');
      applyLang(); render();
      if (cut) toast('白底去掉了——全程在你的浏览器里完成，没有上传。',
        'White removed — done entirely in your browser, nothing uploaded.');
    });
    var tolEl = document.querySelector('[data-cutout-tol]');
    if (tolEl) tolEl.addEventListener('input', function () { if (cut) render(); });
    var fileEl = document.querySelector('[data-cutout-file]');
    if (fileEl) fileEl.addEventListener('change', function () {
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      if (f.size > 5 * 1024 * 1024) {
        toast('图片超过 5MB，换一张小一点的。', 'Image over 5 MB — try a smaller one.');
        return;
      }
      var url = URL.createObjectURL(f);
      var im = new Image();
      im.onload = function () { userImg = im; cut = false; render(); URL.revokeObjectURL(url); };
      im.onerror = function () { toast('这张图读不出来，换一张试试。', 'Could not read that image.'); URL.revokeObjectURL(url); };
      im.src = url;
    });
  }
})();
