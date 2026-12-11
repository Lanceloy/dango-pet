/**
 * 原创旗舰角色：绯夜魅魔 · 莉莉丝 (Lilith)
 * ---------------------------------------------------------
 * 8 套独立像素动作（32 帧 4x8 高清精灵图）：
 *   Row 0: idle (优雅站立待机)      Row 4: drag (被拎起娇嗔扑腾)
 *   Row 1: walk (自信猫步巡逻)      Row 5: petted (摸头害羞脸红)
 *   Row 2: kiss (眨眼飞吻冒心)      Row 6: wine (品尝魔界红酒)
 *   Row 3: nap  (魔翼裹身小憩)      Row 7: charm (暗夜魅惑魔法)
 *
 * 顶级交互系统：
 *   - 三段式「心动契约」好感度（0~100，持久化保存在 pet-data.json）
 *   - 连点 3 次彩蛋：触发暗夜魅惑施法 + 红紫爱心与像素小蝙蝠粒子爆发
 *   - 深夜时段彩蛋（22:00-04:00）：自动举杯微醺提醒早点休息
 *   - 5 项右键专属魅魔动作 + Pro 专属解锁开关（改 proOnly: false 可免费开放）
 */
window.PetApp = window.PetApp || {};

(function () {
  const CHAR_ID = 'lilith-succubus';
  const AFFECTION_KEY = 'lilith_affection_v1';

  const STAGES = [
    { level: 1, min: 0,  max: 34,  title: 'Lv.1 初见试探', next: 35 },
    { level: 2, min: 35, max: 74,  title: 'Lv.2 暧昧粘人', next: 75 },
    { level: 3, min: 75, max: 100, title: 'Lv.3 专属偏爱', next: 100 }
  ];

  const DIALOGS = {
    stage1: [
      '盯着我看这么久，是打算签下今晚的契约吗？💋',
      '工作累了的话，分我一点注意力当作报酬吧～',
      '呼呼，人类的桌面还挺宽敞的嘛。',
      '别光顾着敲键盘，偶尔也赏我一杯红酒嘛🍷'
    ],
    stage2: [
      '哼哼，你一移动鼠标，我的尾巴就不自觉翘起来了～',
      '再凑近一点嘛，魔力可是会传染的哦✨',
      '如果乖乖完成待办，我可以破例多送你一个飞吻💋',
      '摸头的时候轻一点……角和耳朵都很敏感的呀！'
    ],
    stage3: [
      '契约已经满级了——你的桌面和时间，今天也归我独占💞',
      '不管你忙到多晚，我的魔翼都会在这里陪着你🌙',
      '只准看我一个，敢切去摸别的小家伙我就施放魅惑魔法哦✨',
      '来，张手，今天的专属飞吻和红酒都留给你了🍷💋'
    ],
    night: [
      '已经很晚啦，陪我抿完这口红酒就去休息好不好？🍷🌙',
      '深夜还在努力的契约者最迷人了……但熬夜可是要收惩罚的哦💋',
      '夜风凉了，要不要躲进我的蝠翼下面小憩一会儿？🦇'
    ],
    drag: [
      '喂！别拎着我的后背乱晃呀，高跟鞋要踢到你了！💢',
      '呀——快放我下来，裙摆都被风吹乱了啦！',
      '抓住魅魔可是要付出代价的哦，轻一点嘛～'
    ],
    petted: [
      '呜……再这样揉我的头，魔力都要散掉了啦💞',
      '嗯哼～手法意外地很温柔嘛，准你多摸三秒…',
      '尾巴已经忍不住在摇了，别笑了啦！///'
    ],
    kiss: [
      '接好咯，这可是带魔力的专属飞吻～💋',
      'Mua～ 心跳是不是漏了一拍？✨',
      '今日份魔力补给送达，不许躲开哦💞'
    ],
    wine: [
      '敬今夜的契约者，愿你的灵感像绯红酒液一样醇厚🍷',
      '微醺的时刻最适合偷懒五分钟啦～要尝一口吗？',
      '魔界百年陈酿，只分给最合眼缘的人🍷✨'
    ],
    charm: [
      '暗夜绽放——你的视线，现在完全属于我了✨💜',
      '魅惑领域展开！这下可逃不出我的掌心咯💋',
      '感受到了吗？这是只为你一个人施放的魔法阵✨'
    ],
    tripleClick: [
      '连戳三下……你是故意想看我施法才这么坏的吧？暗夜魅惑！✨🦇',
      '好呀，成功把我的耐心戳破防了——接招，魅魔的专属印记！💋💜'
    ],
    eat: [
      '呼呼，配上一口魔界红酒刚刚好～谢谢投喂🍷',
      '人类世界的小零食意外地很甜嘛，奖励你一点心动值💋'
    ],
    nap: [
      '把蝠翼当成小披风裹起来……晚安，不许偷袭哦🦇💤',
      '小憩片刻，醒来要看到你在好好喝水哦…💤'
    ],
    wake: [
      '嗯～睡醒啦，刚才梦到你给我倒红酒了呢🍷',
      '呼呼，休息够了，继续履行我们的桌面契约吧✨'
    ]
  };

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function isLateNight() {
    const h = new Date().getHours();
    return h >= 22 || h < 4;
  }

  function getAffectionInfo(storage) {
    let raw = 15;
    try {
      if (storage && typeof storage.get === 'function') {
        raw = storage.get(AFFECTION_KEY, 15);
      }
    } catch (_) {}
    const value = Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
    const stage = STAGES.find((s) => value >= s.min && value <= s.max) || STAGES[0];
    return {
      value,
      max: 100,
      level: stage.level,
      title: stage.title,
      next: stage.next
    };
  }

  function addAffection(api, delta) {
    const prev = getAffectionInfo(api.storage);
    const nextVal = Math.max(0, Math.min(100, prev.value + delta));
    if (api.storage && typeof api.storage.set === 'function') {
      api.storage.set(AFFECTION_KEY, nextVal);
    }
    const next = getAffectionInfo(api.storage);
    if (typeof api.notifyAffectionChanged === 'function') {
      api.notifyAffectionChanged(next);
    }
    const leveledUp = next.level > prev.level;
    return { prev, next, leveledUp };
  }

  function getStageChatLine(storage) {
    if (isLateNight() && Math.random() < 0.45) return pick(DIALOGS.night);
    const info = getAffectionInfo(storage);
    if (info.level === 3) return pick(DIALOGS.stage3);
    if (info.level === 2) return pick(DIALOGS.stage2);
    return pick(DIALOGS.stage1);
  }

  // Rapid 3-click Easter Egg tracker
  let clickBurst = 0;
  let clickTimer = null;
  let nightSipCooldownUntil = 0;

  window.PetApp.characters.register({
    id: CHAR_ID,
    name: '绯夜魅魔 · 莉莉丝',
    shortTitle: '💋 莉莉丝的暗夜契约',
    badge: 'Pro 旗舰',
    // 设为 true 仅 Pro 激活用户可用；如需免费开放体验，改为 false 即可
    proOnly: true,
    proTeaser: '💋「绯夜魅魔 · 莉莉丝」为 Pro 旗舰角色（8 套动作 + 心动契约），输入激活码即可永久解锁！',
    type: 'spritesheet',
    sheetUrl: 'characters/lilith/sheet.png',
    frameWidth: 256,
    frameHeight: 256,
    baseScale: 0.68,
    groundOffset: 6,
    facing: 'right',

    animations: {
      idle:   { row: 0, frames: 4, fps: 3.6 },
      walk:   { row: 1, frames: 4, fps: 6.5 },
      salute: { row: 2, frames: 4, fps: 5.5 },
      kiss:   { row: 2, frames: 4, fps: 5.2 },
      nap:    { row: 3, frames: 4, fps: 2.8 },
      drag:   { row: 4, frames: 4, fps: 7.5 },
      petted: { row: 5, frames: 4, fps: 5.5 },
      eat:    { row: 6, frames: 4, fps: 4.5 },
      wine:   { row: 6, frames: 4, fps: 4.2 },
      charm:  { row: 7, frames: 4, fps: 6.0 }
    },

    accessoryAnchors: {
      eyes: { x: 0.538, y: 0.342, width: 0.215 },
      headTop: { x: 0.515, y: 0.125 },
      hideShadesInStates: ['nap']
    },

    accessories: [
      { id: 'crown',  label: '👑 小皇冠', default: false },
      { id: 'halo',   label: '😇 天使环', default: false },
      { id: 'shades', label: '🕶️ 像素墨镜', default: false },
      { id: 'sprout', label: '🌱 小嫩芽', default: false }
    ],

    getAffection: getAffectionInfo,

    // Single click & rapid triple-click charm Easter Egg
    onClick(api) {
      clickBurst += 1;
      clearTimeout(clickTimer);
      clickTimer = setTimeout(() => { clickBurst = 0; }, 1400);

      if (clickBurst >= 3) {
        clickBurst = 0;
        const { next, leveledUp } = addAffection(api, 3);
        api.triggerAction('charm', 2.4, 'arcane', null, 'happy');
        api.spawnParticles('crimsonHeart', 6);
        api.spawnParticles('bat', 3);
        const suffix = leveledUp
          ? `\n✨ 契约升级！【${next.title}】`
          : `（心动 +3 · ${next.value}/100）`;
        api.say(`${pick(DIALOGS.tripleClick)}${suffix}`, 3600, true);
        return true;
      }

      const { next, leveledUp } = addAffection(api, 1);
      api.triggerAction('kiss', 1.6, 'crimsonHeart', null, 'pop');
      api.spawnParticles('arcane', 2);
      const line = Math.random() < 0.55 ? pick(DIALOGS.kiss) : getStageChatLine(api.storage);
      const suffix = leveledUp ? `\n✨ 契约升级！【${next.title}】` : '';
      api.say(`${line}${suffix}`, 3200, true);
      return true;
    },

    // Head petting interaction
    onPet(api) {
      const { next, leveledUp } = addAffection(api, 4);
      api.triggerAction('petted', 2.2, 'crimsonHeart', null, 'happy');
      api.spawnParticles('arcane', 3);
      const suffix = leveledUp
        ? `\n✨ 契约升级！【${next.title}】`
        : `（心动 +4 · ${next.value}/100）`;
      api.say(`${pick(DIALOGS.petted)}${suffix}`, 3000);
      return true;
    },

    // Drag start reaction
    onDragStart(api) {
      api.spawnParticles('bat', 2);
      api.say(pick(DIALOGS.drag), 2200);
    },

    // Food eaten bonus
    onEatComplete(api) {
      const { next, leveledUp } = addAffection(api, 3);
      api.triggerAction('wine', 2.2, 'crimsonHeart', null, 'happy');
      const suffix = leveledUp
        ? `\n✨ 契约升级！【${next.title}】`
        : `（心动 +3 · ${next.value}/100）`;
      api.say(`${pick(DIALOGS.eat)}${suffix}`, 3000);
      return true;
    },

    // Late-night autonomous wine-sipping Easter Egg
    onIdleCheck(api) {
      if (!isLateNight()) return false;
      const now = Date.now();
      if (now < nightSipCooldownUntil) return false;
      if (Math.random() < 0.25) {
        nightSipCooldownUntil = now + 90000; // 至少间隔 90 秒
        api.triggerAction('wine', 3.0, 'arcane', pick(DIALOGS.night), 'pop');
        return true;
      }
      return false;
    },

    // 5 Exclusive Right-Click Actions
    customActions: [
      {
        id: 'lilith-kiss',
        label: '💋 索要一个飞吻',
        run(api) {
          const { next, leveledUp } = addAffection(api, 2);
          api.triggerAction('kiss', 2.1, 'crimsonHeart', null, 'happy');
          api.spawnParticles('arcane', 3);
          const suffix = leveledUp ? `\n✨ 契约升级！【${next.title}】` : `（心动 ${next.value}/100）`;
          api.say(`${pick(DIALOGS.kiss)}${suffix}`, 3200, true);
        }
      },
      {
        id: 'lilith-wine',
        label: '🍷 品尝魔界红酒',
        run(api) {
          const { next } = addAffection(api, 2);
          api.triggerAction('wine', 3.0, 'arcane', null, 'pop');
          api.spawnParticles('crimsonHeart', 3);
          api.say(`${pick(DIALOGS.wine)}（心动 ${next.value}/100）`, 3400, true);
        }
      },
      {
        id: 'lilith-charm',
        label: '✨ 施放暗夜魅惑',
        run(api) {
          const { next, leveledUp } = addAffection(api, 3);
          api.triggerAction('charm', 2.8, 'arcane', null, 'happy');
          api.spawnParticles('crimsonHeart', 6);
          api.spawnParticles('bat', 4);
          const suffix = leveledUp ? `\n✨ 契约升级！【${next.title}】` : `（心动 ${next.value}/100）`;
          api.say(`${pick(DIALOGS.charm)}${suffix}`, 3600, true);
        }
      },
      {
        id: 'lilith-nap',
        label: '🦇 魔翼裹身小憩',
        run(api) {
          api.setState('nap');
          api.spawnParticles('bat', 2);
          api.say(pick(DIALOGS.nap), 2800, true);
        }
      },
      {
        id: 'lilith-bond',
        label: '💞 查看心动契约',
        run(api) {
          const info = getAffectionInfo(api.storage);
          api.triggerAction(info.level >= 3 ? 'charm' : 'kiss', 2.0, 'crimsonHeart', null, 'happy');
          if (info.level >= 3) api.spawnParticles('bat', 3);
          api.say(`💞 暗夜契约：${info.title}（${info.value}/100）\n${getStageChatLine(api.storage)}`, 3800, true);
        }
      }
    ],

    lines: {
      greeting: '夜晚降临了哦，契约者——绯夜魅魔莉莉丝前来报到💋',
      chat: DIALOGS.stage1,
      focus: [
        '嘘——契约监督中，专注结束后奖励你一个专属飞吻💋',
        '乖乖完成这轮专注，红酒和表扬都会留给你的🍷'
      ],
      petted: DIALOGS.petted[0],
      eat: DIALOGS.eat[0],
      nap: DIALOGS.nap[0],
      wake: DIALOGS.wake[0]
    }
  });
})();
