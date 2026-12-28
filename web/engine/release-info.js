/**
 * release-info.js — version, user-facing changelog and the feedback
 * report builder (UMD, pure logic, no DOM). Split out of the deleted
 * commerce.js when paid features were cut (2026-12-28): pricing,
 * trial and Pro catalogs are gone; what remains is what the settings
 * "what's new + feedback" box and the docs must agree on.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.releaseInfo = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  function isPlainObject(v) {
    return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  }
  function cleanText(v, max) {
    if (typeof v !== 'string') return '';
    return v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max || 200);
  }

  var APP_VERSION = '1.2.0';
  var CHANGELOG = Object.freeze([
    Object.freeze({
      version: '1.2.0',
      date: '2026-12-27',
      titleZh: '小镇开张：双宠、四季与邮局',
      titleEn: 'The town opens: duo, seasons and the post office',
      items: Object.freeze([
        Object.freeze({ zh: '屏幕变成地面：团子与橘子现在会在整个屏幕平面上走动——走远变小、走近变大，追光标带纵深，跳跃时影子贴地分离，食物与爪印按远近排层；拖拽上下屏就是远近', en: 'The screen becomes the floor: Dango and Juzi now roam the whole screen plane — smaller when far, bigger when near, cursor-chasing gains depth, jump shadows stay glued to the ground, and food and paw prints layer by distance; dragging up or down the screen moves them far or near' }),
        Object.freeze({ zh: '再砍一刀：付费功能、自留形象与自定义导入管线连代码删除——只剩小熊猫团子与小橘猫橘子两位伙伴，全部功能免费、无激活无试用；旧存档（含旧付费/导入记录）读入不崩，未知记录原样保留', en: 'Another cut: paid features, self-use characters and the custom-import pipeline are deleted with their code — only Dango the red panda and Juzi the orange cat remain, everything free with no activation or trial; old saves (including legacy paid/import records) still load and unknown records are kept as-is' }),
        Object.freeze({ zh: '入镇仪式：起名、选搭档、三件小事，新手三分钟摸清玩法；帮助中心可搜可重走', en: 'Town-arrival ceremony (name, partner, three starter tasks) and a searchable help center' }),
        Object.freeze({ zh: '双宠同屏：追逐、贴贴、抢食、偷帽子等 13 出双人戏，全部免费', en: 'Duo mode with 13 scenes — chase, cuddle, food-stealing, hat-stealing — all free' }),
        Object.freeze({ zh: '西部小镇养成：专注/待办/喝水攒星星，买食物饰品、读来信、集徽章', en: 'Town progression: earn stars from focus, todos and water; shop, letters, badges' }),
        Object.freeze({ zh: '四季环境、节日小道具、夜间马灯；通缉恶作剧默认关，绝不抢真光标', en: 'Seasons, holiday props, night lantern; mischief mode off by default, never grabs your cursor' }),
        Object.freeze({ zh: '电报站：本地脚本/AI 助手可让它举牌报「构建完成/等你审批」（默认关，只绑 127.0.0.1）', en: 'Telegraph station: local scripts/AI agents can make it hold up status signs (off by default, 127.0.0.1 only)' }),
        Object.freeze({ zh: '小镇周报与成就图鉴：本周专注/撕榜/陪伴绘成绘本风分享图；徽章、双人戏、通缉剧目、来信、明信片收集进度一页看全（全部本地记账，零上传）', en: 'Weekly town gazette share card plus an achievement atlas (badges, duo scenes, mischief acts, letters, postcards) — all recorded locally, zero upload' }),
        Object.freeze({ zh: '表情活了：眼形/眉毛/嘴形随心情与动作连续变化，每个动作都有预备与收势；像素音效默认关，开启后音量键可同步调音量', en: 'Living face: eyes, brows and mouth move continuously with mood and action, every action winds up and settles; pixel SFX are off by default and follow the volume keys once enabled' }),
        Object.freeze({ zh: '存档守成：换装页顶部可搜设置；一键导出全存档备份（带校验、恢复前预览，凭证不进文件），快捷键可自定义改绑', en: 'Save care: search settings at the top of the wardrobe tab; one-click full-save backup with checksum and restore preview (credentials never enter the file); customizable shortcuts' }),
        Object.freeze({ zh: '终局打磨：帮助中心补齐小镇周报/成就图鉴/像素音效/绘本描边，README 与应用内说明对齐；热更新缺失脚本自动重试覆盖全部十页签与内置角色', en: 'Final polish: help center now covers the weekly gazette, achievement atlas, pixel SFX and storybook finish; README aligned with the in-app manual; hot-update script retry covers all ten tabs and builtin characters' }),
        Object.freeze({ zh: '多显示器与缩放：托盘「显示器」可选屏、也可开「跟随光标所在屏」（默认关，光标停留约1秒后它才跟过去，安静时不跳；需新版外壳）；切屏时主宠与搭档按相对位置一起过去、工具箱面板保持相对位置，250%/300% 系统缩放不再发糊', en: 'Multi-monitor and scaling: pick a display from the tray or enable follow-the-cursor display (off by default; it follows only after the cursor rests about a second, never in quiet mode; needs the new shell); both pets and the toolbox keep their relative spots across switches, and 250%/300% system scaling no longer renders blurry' }),
        Object.freeze({ zh: '内容扩充：双声线新增 245 句场景台词防复读，小镇来信扩至 30 封；新增春节挂灯笼/中秋分月饼/圣诞拆礼物 3 出节日双人戏，节日当天自动上演、搭档驿站可随时点播预览', en: 'More content: 245 new scene lines across both voices, town letters expanded to 30, and 3 holiday duo scenes (Spring Festival lanterns, Mid-Autumn mooncake, Christmas gift) that play automatically on the festival day and can be previewed anytime from the duo station' }),
        Object.freeze({ zh: '守夜人：单帧异常不再冻住宠物（连续失败才停并弹重试），渲染进程崩溃/长时间无响应会自动重载恢复（10 分钟最多 3 次防死循环，需新版外壳）；本地诊断日志脱敏限量（托盘可打开日志文件夹），反馈文本自动带启动/帧耗时与最近异常摘要', en: 'Night watch: a single bad frame no longer freezes the pet (only repeated failures stop it, with a retry banner); renderer crashes and sustained hangs auto-reload with a 3-per-10-minutes guard (needs the new shell); a scrubbed, size-capped local diagnostics log lives behind the tray menu, and feedback reports now carry startup/frame timings plus recent errors' }),
        Object.freeze({ zh: '走出小镇：工具箱右上角 EN 一键切换英文界面（十页签/菜单/帮助中心/设置搜索全覆盖，台词同步切换 190 句英文子集池；小镇来信与商店物品名仍为中文）；屏幕阅读器播报可选开启（换装偏好，默认关），心情/精力/亲密度/休息与任务等待/出错通过 aria-live 播报，安静勿扰时只播重要提醒', en: 'Beyond the town: one-tap English interface from the EN button in the toolbox header (all ten tabs, menus, help center and settings search; dialogue switches to a 190-line English subset pool; town letters and shop item names stay Chinese); optional screen-reader announcements (Wardrobe pref, off by default) speak mood/energy/bond/rest changes and task waiting/error alerts via aria-live, with quiet mode keeping only urgent alerts' }),
        Object.freeze({ zh: '小镇说外语：英文从界面补全到内容——双人戏 13 出、恶作剧 7 出、季节/节日台词、喂食反应、30 封来信、12 张明信片与商店目录全部英文，语言按钮循环切换中文 / English / Deutsch；德语为核心界面子集（页签/菜单/日常工具/偏好标签 248 条，台词与内容仍中文，边用边学），屏幕阅读器播报同步三语', en: 'The town speaks up: English now covers content, not just interface — all 13 duo scenes, 7 mischief acts, seasonal/holiday lines, feeding reactions, 30 town letters, 12 postcards and the shop catalog; the language button cycles 中文 / English / Deutsch, with German as a core-interface subset (248 entries: tabs, menus, daily tools, preference labels; dialogue and content stay Chinese, learn as you go), and screen-reader announcements now speak all three languages' }),
        Object.freeze({ zh: '德语开口说话：团子与橘子新增 190 句德语核心台词（19 场景双声线，德语模式整包切换），明信片/通缉令/小镇周报的画布绘字同步中英德三语——预设配文、通缉理由、印章、周报标题与数据标签都随界面语言走；双人戏、来信与商店仍为中文，明示子集', en: 'German spoken here: Dango and Juzi gain a 190-line German core dialogue pool (19 scenes, both voices, swapped wholesale in German mode), and postcard / wanted-poster / weekly-gazette canvas text now follows all three languages — preset captions, wanted reasons, stamps, gazette headline and stat labels included; duo scenes, letters and the shop stay Chinese, subset stated plainly' }),
        Object.freeze({ zh: '德语内容补全：双人戏 13 出、恶作剧 7 出与通缉纸条、季节/节日台词、喂食反应全部德语（与英文包同构整包切换），30 封小镇来信同步德语；邮局预设配文/通缉理由/印章下拉切语言时实时刷新（自填文字保留）；德语界面仍为核心子集、商店与帮助长文仍为中文，明示不装全译', en: 'German content completion: all 13 duo scenes, 7 mischief acts with wanted notes, seasonal/holiday lines and feeding reactions now speak German (mirroring the English pack, swapped wholesale), and all 30 town letters are German too; post-office preset caption/reason/stamp dropdowns refresh live on language switch (your own typed text is kept); the German interface stays a core subset and the shop plus help long text stay Chinese, stated plainly' }),
        Object.freeze({ zh: '商店与明信片说德语：商店目录（12 种食物、16 件饰品摆件名与描述）、12 张明信片收藏与回信、8 枚徽章、亲密度称号、盖章语与离线报告全部德语，小镇与邮局页签界面同步德语（词典 278→601 条、动态模式 9→46 条）；帮助中心核心章（入镇三分钟/和它玩/小镇养成/隐私与排障 18 条+七章标题）德语长文，工具箱/分享与进阶/Pro 三章仍为中文，明示不装全译', en: 'The shop and postcards speak German: the shop catalog (12 foods, 16 accessories/ornaments with descriptions), the 12-postcard collection plus reply, 8 badges, bond titles, stamp lines and offline reports are all German, and the Town and Post Office tab UI follows (dictionary 278→601 entries, dynamic patterns 9→46); the help-center core chapters (arrival, playing, town progression, privacy — 18 entries plus all seven chapter titles) are German long text, while the Toolbox / Sharing / Pro chapters stay Chinese, stated plainly' }),
        Object.freeze({ zh: '德语帮助补全：帮助中心工具箱/分享与进阶/Pro 三章 17 条长文与快捷玩法指南 18 行全部德语（词典 601→668 条），帮助中心七章 35 条至此中英德全覆盖；德语界面其余长尾字符串仍可能回退中文，明示不装全译', en: 'German help completion: the Toolbox / Sharing / Pro help chapters (17 entries) and the 18-line quick play guide are now German (dictionary 601→668 entries), so all 35 help entries across seven chapters cover Chinese, English and German; other long-tail German UI strings may still fall back to Chinese, stated plainly' }),
        Object.freeze({ zh: '热更新完整性修复：远程清单文件上限 64→256（清单已 73 文件，旧上限会让远程包被误拒、静默回退本地包），新增 Ed25519 签名脚本（私钥只从发布环境 secret 或仓库外文件读取、拒绝仓库内私钥），签名载荷扩至版本/最低壳版本/首页哈希/逐文件哈希全覆盖，重新生成清单时自动删除失效的旧签名并警告；强制验签仍待发布侧配钥后开启', en: 'Hot-update integrity fix: the remote-manifest file cap rises 64→256 (the manifest already lists 73 files, so the old cap silently rejected remote bundles to the local fallback), a new Ed25519 signing script reads the private key only from a release-environment secret or an outside-the-repo file and refuses in-repo keys, the signed payload now covers version / minimum shell / index hash / every file hash, and regenerating the manifest drops the stale signature with a warning; enforced verification still waits for the release-side key to be pinned' }),
        Object.freeze({ zh: '紧急修复：工具箱/面板/右键菜单点击无反应（穿透状态卡死）已修复，穿透同步改由光标轮询驱动并加状态自愈；绘本描边每帧绘制成本大降，idle 占用明显回落', en: 'Emergency fix: toolbox / panel / right-click clicks no longer fall through the window (click-through state was stuck); sync is now driven by cursor polling with self-healing state, and the storybook finish costs far less per frame so idle CPU drops noticeably' }),
        Object.freeze({ zh: '极简工具箱与入镇修复：入镇仪式卡片按钮恢复点击（浮层命中清单补全并加完整性测试防漏网）；工具箱默认只露专注/喝水/待办/换装/小镇五核心页签，搭档/通缉/导入/电报站/邮局收进「更多」一键展开，搜索与置顶直达折叠页签——桌宠是陪伴不是游戏，默认零打扰', en: 'Simpler toolbox and ceremony fix: arrival-ceremony card buttons respond again (floating-surface hit list completed, with a completeness test against future misses); the toolbox now shows only the five core tabs (Focus / Water / Todos / Wardrobe / Town) by default, with Partner / Wanted / Import / Telegraph / Post Office behind one More toggle, while search and pins still reach folded tabs directly — a desktop pet is companionship, not a game, so it stays out of your way by default' }),
        Object.freeze({ zh: '全局快捷键真修复：桌面版 Alt+T 工具箱 / Alt+Q 安静 / Alt+M 音效默认开启且在其他软件里也生效，其余五个默认关、换装页逐个打开；每行显示注册状态，被占用明示冲突，隐藏桌宠或退出自动注销。需新版桌面外壳，网页版与旧外壳仅聚焦时可用并明示', en: 'Global shortcuts fixed for real: on desktop, Alt+T toolbox / Alt+Q quiet / Alt+M sound are on by default and work inside other apps; the other five stay off until enabled per row in Wardrobe. Every row shows its registration state, conflicts are called out, and hiding or quitting the pet unregisters them. Needs the new desktop shell; web and old shells stay focus-only and say so' }),
        Object.freeze({ zh: '安静守成与极简再砍：修复窗外松手点击穿透卡死、退出存档顺序、待办归档复活与授权竞态；光标远处移动不再钉满帧率、环境粒子与慢动作降档、英文/德语界面只译变化处；右键只剩投喂/安静/设置/退出，入镇仪式不再自动弹出（帮助里可重走），页签搜索/置顶/常用/更多折叠移除，换装第一屏只留角色/配件/大小/安静/音效/语言、其余进高级，日常气泡最多十分钟一句', en: 'Quiet hardening and a deeper minimal cut: fixes click-through sticking after releasing outside the window, quit-time save ordering, archived todos resurrecting and a license race; far cursor movement no longer pins the frame rate, ambient/slow motion drop a tier, and English/German UI translates only what changed; right-click is now feed / quiet / settings / quit, the arrival ceremony no longer auto-pops (replay it from help), tab search/pins/frequent/more-fold are gone, Wardrobe first screen keeps character/accessories/size/quiet/sound/language with the rest under Advanced, and ambient speech is capped at one bubble per ten minutes' }),
        Object.freeze({ zh: '输入反应补全与首次一分钟：官网隐私页新增全局钩子专节（只计数不读键位、本地处理、默认开可一键关，文案与代码逐条锁定），落地页与动作墙改真演示——在本页打字/点击/滚轮，团子当场拍爪歪头，零读键；输入词表补全中键拍爪、晃鼠标两档、停打抬头、闲置三段与防刷预算；默认档位定型（钩子反应/音量反应/视线/躲闪默认开，音量键只观察不拦截系统音量，音效/跟随/安静一键开，小镇/电报站/邮局/恶作剧深藏默认关）；首次启动先见宠物、第一次输入反应后一句明示、起名搭档邀请延后不打扰、开机自启默认关隔日只问一次，钩子启动失败明示降级照常陪伴', en: 'Input reactions completed and a calmer first minute: the privacy page gains a dedicated global-hook section (counts only, never reads keys, local, on by default and one switch to stop it, wording locked to the code), and the landing page / action wall now demo for real — type, click or scroll on the page and the pet taps and tilts on the spot, zero key reading; the input vocabulary adds middle-click paw taps, two mouse-shake tiers, look-up when typing stops, a three-stage idle timeline and an anti-spam budget; default tiers are set (hook reactions / volume reaction / gaze / dodge on, volume keys observed only and never blocking system volume, sound / follow / quiet one toggle away, town / telegraph / post office / mischief deep and off); first launch shows the pet first, discloses in one sentence after your first input reaction, defers the naming/partner invite, keeps launch-at-startup off and asks once on a later day, and states plainly if the hook failed to start while keeping you company as usual' }),
        Object.freeze({ zh: '极简再砍一刀：小镇养成、双宠戏、通缉恶作剧、邮局、电报站、入镇仪式、季节环境连代码一起删除——桌宠是被动陪伴不是游戏；工具箱只剩设置一屏（角色/大小/安静/音效/跟随/语言）加高级单列（专注/喝水/待办/配件/偏好/搜索/存档），旧存档读入不崩、未知记录原样保留', en: 'A deeper minimal cut: town progression, duo scenes, wanted mischief, post office, telegraph station, arrival ceremony and seasonal ambience are deleted with their code — a desktop pet is passive companionship, not a game. The toolbox is now one settings screen (character/size/quiet/sound/follow/language) plus a single Advanced list (focus/water/todos/accessories/preferences/search/save); old saves still load and unknown records are kept as-is' }),
        Object.freeze({ zh: '橘子革新：像素精灵图删除，骨骼矢量橘猫以原存档顶替——贴纸白边（设置高级里可关）、流线身形与完整尾巴；开「跟随光标」它会加速倾斜、翻滚、扑跳追你的光标，光标停住就坐下久了趴卧，安静/打盹/拖拽时不追；右键橘子可扔毛线球逗它拍球。团子干净化：大形优先、细节收敛，像素更利落。电报站壳层本地服务连代码删除', en: 'Juzi reinvented: the pixel sprite sheet is deleted and a skeletal vector orange cat takes over under the same save — sticker outline (switchable in Settings > Advanced), streamlined body and a complete tail. With Follow Cursor on it leans into speed, rolls and pounces after your cursor, sits when it parks and lies down if it stays; quiet, nap and dragging suppress the chase. Right-click Juzi to throw a yarn ball for it to bat. Dango is cleaned up too: big shapes first, crisper pixels. The telegraph local server is deleted with its code' })
      ])
    })
  ]);


  // Feedback is copy-and-send-it-yourself: the app never transmits it.
  // The report builder whitelists fields, so a token or device id can
  // never ride along even if a caller passes them in.
  var FEEDBACK_CONTACT = Object.freeze({
    status: 'pending',
    zh: '反馈联系方式待公布 [需核实]；先复制下面的反馈文本，公布后发过来即可',
    en: 'Feedback contact TBD; copy the report below and send it once the channel is posted'
  });

  function buildFeedbackReport(input) {
    var o = isPlainObject(input) ? input : {};
    var version = cleanText(o.version, 32) || APP_VERSION;
    var build = cleanText(o.build, 32);
    var shell = cleanText(o.shell, 64);
    var message = typeof o.message === 'string'
      ? o.message.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 2000)
      : '';
    var lines = [
      '【团子桌宠反馈】',
      '版本：v' + version + (build ? '（构建 ' + build + '）' : ''),
      '运行环境：' + (shell || '浏览器预览 / 未知'),
      '反馈内容：',
      message || '（请在这里写：发生了什么、你期望什么、怎么复现）'
    ];
    return lines.join('\n');
  }

  return {
    APP_VERSION: APP_VERSION,
    CHANGELOG: CHANGELOG,
    FEEDBACK_CONTACT: FEEDBACK_CONTACT,
    buildFeedbackReport: buildFeedbackReport
  };
});
