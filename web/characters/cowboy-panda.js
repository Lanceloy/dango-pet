window.PetApp = window.PetApp || {};

window.PetApp.characters.register({
  id: 'cowboy-panda',
  name: '牛仔小熊猫 · 团子',
  shortTitle: '🤠 团子随身工具箱',
  badge: '代码像素',
  type: 'procedural',
  gridSize: 40,
  baseScale: 4,
  groundOffset: 8,

  accessories: [
    { id: 'sunglasses', label: '🕶️ 西部墨镜', default: false },
    { id: 'blueScarf', label: '🧣 丹宁蓝围巾', default: false },
    { id: 'santaHat', label: '🎅 节日红白帽', default: false }
  ],

  customActions: [
    {
      id: 'salute',
      label: '🤠 掀帽打招呼',
      duration: 1.2,
      particle: 'star',
      sfx: 'happy',
      line: 'Howdy！西部牛仔团子向你致敬！'
    },
    {
      id: 'dance',
      label: '🎸 西部摇摆舞',
      duration: 2.6,
      particle: 'heart',
      sfx: 'happy',
      line: '♪ 嗒啦嗒啦~ 扭扭尾巴跳一曲！'
    }
  ],

  lines: {
    greeting: 'Howdy 搭档！牛仔团子来报到啦 🤠',
    chat: [
      'Howdy 搭档！今天也要精神满满！',
      '西部小熊猫正在巡逻任务栏~',
      '要不要喝口水休息一下眼睛？',
      '摸摸头就会充满干劲！(≧▽≦)',
      '右键可以给我投喂红苹果或小竹笋哦！',
      '遇到难题别慌，团子戴好帽子陪你搞定！',
      '右上角「换装」里可以给我戴墨镜或换新伙伴~'
    ],
    focus: [
      '戴上小眼镜，进入西部专注模式！',
      '嘘——现在是认真工作时间~'
    ],
    petted: '呼噜呼噜~ 摸头最舒服啦！',
    eat: '啊呜~ 真香！谢谢搭档！',
    nap: '压低帽檐打个盹… Zzz',
    wake: '伸个懒腰~ 醒来继续陪你！'
  },

  draw(pctx, pet, options) {
    const acc = options.accessories || {};
    const isFocus = Boolean(options.isFocus);

    const C = {
      out: '#2b1810',
      fur: '#d85a26',
      furHi: '#f07d3c',
      furDk: '#a43b15',
      tailStripe: '#f2b872',
      dark: '#352018',
      white: '#fff7eb',
      eye: '#1c100b',
      blush: '#ff8da1',
      hat: '#8e5329',
      hatHi: '#b97440',
      hatDk: '#5f3416',
      band: '#3d2111',
      gold: '#f6c945',
      scarf: acc.blueScarf ? '#3973b5' : '#d9383a',
      scarfHi: acc.blueScarf ? '#639ee0' : '#f25e56',
      scarfDk: acc.blueScarf ? '#224a7a' : '#981f24',
      glass: '#374c63',
      glassLens: '#c6f0ff',
      santaRed: '#d9383a',
      santaHi: '#f56262'
    };

    const px = (x, y, color, w = 1, h = 1) => {
      pctx.fillStyle = color;
      pctx.fillRect(Math.round(x), Math.round(y), w, h);
    };

    const t = pet.animTime;
    const isWalk = pet.state === 'walk' || (pet.state === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36);
    const isNap = pet.state === 'nap';
    const isDrag = pet.state === 'drag';
    const isPetted = pet.state === 'petted';
    const isSalute = pet.state === 'salute';
    const isDance = pet.state === 'dance';
    const isMunch = pet.state === 'eat' && (!pet.targetFood || Math.abs(pet.x - pet.targetFood.x) <= 36);

    const walkFrame = isWalk ? Math.floor(t * 8) % 4 : 0;
    const danceBeat = isDance ? Math.floor(t * 7) % 2 : 0;
    const breathY = (!isWalk && !isDrag && !isDance) ? (Math.sin(t * (isNap ? 2.2 : 3.6)) > 0.35 ? 1 : 0) : 0;
    const bodyBob = isWalk ? (walkFrame % 2 === 1 ? -1 : 0) : (isDance ? (danceBeat ? -2 : 0) : breathY);
    const tailWag = Math.round(Math.sin(t * (isPetted || isDance ? 14 : 4.2)) * (isNap ? 0.4 : 1.4));
    const headBob = bodyBob + (isMunch ? (Math.floor(t * 10) % 2) : 0);

    // 1. Fluffy Ringed Tail
    const ty = 24 + tailWag + (isNap ? 3 : 0);
    px(4, ty + 1, C.out, 11, 6);
    px(3, ty + 2, C.out, 2, 4);
    px(6, ty, C.out, 8, 1);
    px(5, ty + 7, C.out, 9, 1);
    px(4, ty + 2, C.fur, 11, 4);
    px(6, ty + 1, C.furHi, 8, 2);
    px(5, ty + 5, C.furDk, 9, 2);
    px(6, ty + 1, C.tailStripe, 2, 5);
    px(10, ty + 1, C.tailStripe, 2, 5);
    px(4, ty + 2, C.dark, 2, 4);

    // 2. Body & Legs
    const by = 22 + bodyBob + (isNap ? 2 : 0);
    let legL = 0, legR = 0;
    if (isWalk) {
      legL = walkFrame === 1 ? -2 : walkFrame === 3 ? 1 : 0;
      legR = walkFrame === 3 ? -2 : walkFrame === 1 ? 1 : 0;
    } else if (isDrag || isDance) {
      const flail = Math.floor(t * (isDrag ? 14 : 7)) % 2;
      legL = flail ? -2 : 1;
      legR = flail ? 1 : -2;
    }

    if (!isNap) {
      px(16, 33 + legL, C.out, 5, 5);
      px(17, 33 + legL, C.dark, 3, 4);
      px(23, 33 + legR, C.out, 5, 5);
      px(24, 33 + legR, C.dark, 3, 4);
    } else {
      px(15, 35, C.out, 14, 3);
      px(16, 36, C.dark, 4, 1);
      px(24, 36, C.dark, 4, 1);
    }

    px(14, by + 1, C.out, 15, 12);
    px(15, by, C.out, 13, 14);
    px(15, by + 1, C.fur, 13, 11);
    px(16, by + 2, C.furHi, 10, 4);
    px(17, by + 7, C.dark, 10, 6);
    px(18, by + 6, C.dark, 8, 2);

    // Arms / Paws
    const armY = by + 4;
    if (isSalute) {
      px(27, armY - 6, C.out, 4, 7);
      px(28, armY - 5, C.dark, 2, 5);
      px(13, armY + 1, C.out, 4, 5);
      px(14, armY + 2, C.dark, 2, 3);
    } else if (isDrag || isDance) {
      const f = Math.floor(t * (isDrag ? 14 : 7)) % 2;
      px(11, armY - 2 + f * 2, C.out, 4, 4);
      px(12, armY - 1 + f * 2, C.dark, 2, 2);
      px(28, armY - f * 2, C.out, 4, 4);
      px(29, armY + 1 - f * 2, C.dark, 2, 2);
    } else {
      px(13, armY + 1 + (walkFrame === 1 ? -1 : 0), C.out, 4, 5);
      px(14, armY + 2 + (walkFrame === 1 ? -1 : 0), C.dark, 2, 3);
      px(26, armY + 1 + (walkFrame === 3 ? -1 : 0), C.out, 4, 5);
      px(27, armY + 2 + (walkFrame === 3 ? -1 : 0), C.dark, 2, 3);
    }

    // 3. Bandana / Scarf
    const sy = by;
    px(14, sy, C.out, 15, 4);
    px(15, sy + 1, C.scarf, 13, 2);
    px(16, sy + 1, C.scarfHi, 9, 1);
    px(20, sy + 3, C.out, 6, 3);
    px(21, sy + 3, C.scarf, 4, 2);
    px(22, sy + 5, C.out, 2, 1);
    px(21, sy + 4, C.scarfDk, 3, 1);

    // 4. Head & Ears
    const hy = 11 + headBob + (isNap ? 2 : 0);
    px(13, hy - 1, C.out, 5, 5);
    px(14, hy, C.white, 3, 3);
    px(15, hy + 1, C.furDk, 2, 2);
    px(25, hy - 1, C.out, 5, 5);
    px(26, hy, C.white, 3, 3);
    px(26, hy + 1, C.furDk, 2, 2);

    px(14, hy + 1, C.out, 15, 11);
    px(13, hy + 3, C.out, 17, 7);
    px(15, hy + 2, C.fur, 13, 9);
    px(14, hy + 3, C.fur, 15, 7);
    px(16, hy + 2, C.furHi, 11, 3);

    px(13, hy + 6, C.white, 4, 3);
    px(14, hy + 9, C.white, 3, 1);
    px(26, hy + 6, C.white, 4, 3);
    px(26, hy + 9, C.white, 3, 1);

    px(17, hy + 4, C.white, 2, 1);
    px(24, hy + 4, C.white, 2, 1);
    px(17, hy + 8, C.furDk, 2, 2);
    px(25, hy + 8, C.furDk, 2, 2);

    px(19, hy + 7, C.white, 6, 4);
    px(20, hy + 6, C.white, 4, 1);
    px(21, hy + 7, C.eye, 2, 1);
    if (isMunch && Math.floor(t * 10) % 2 === 0) {
      px(21, hy + 9, '#d9383a', 2, 1);
    } else {
      px(21, hy + 9, C.out, 2, 1);
    }

    // 5. Eyes
    if (isNap) {
      px(17, hy + 6, C.eye, 2, 1);
      px(24, hy + 6, C.eye, 2, 1);
    } else if (isPetted || isSalute || isDance) {
      px(17, hy + 6, C.eye, 1, 1);
      px(18, hy + 5, C.eye, 1, 1);
      px(19, hy + 6, C.eye, 1, 1);
      px(24, hy + 6, C.eye, 1, 1);
      px(25, hy + 5, C.eye, 1, 1);
      px(26, hy + 6, C.eye, 1, 1);
      px(15, hy + 7, C.blush, 2, 1);
      px(26, hy + 7, C.blush, 2, 1);
    } else if (isDrag) {
      px(17, hy + 5, C.eye, 2, 3);
      px(17, hy + 5, C.white, 1, 1);
      px(24, hy + 5, C.eye, 2, 3);
      px(24, hy + 5, C.white, 1, 1);
      px(15, hy + 7, C.blush, 2, 1);
      px(26, hy + 7, C.blush, 2, 1);
    } else if (pet.isBlinking) {
      px(17, hy + 6, C.eye, 2, 1);
      px(24, hy + 6, C.eye, 2, 1);
    } else {
      px(17, hy + 5, C.eye, 2, 2);
      px(17, hy + 5, C.white, 1, 1);
      px(24, hy + 5, C.eye, 2, 2);
      px(24, hy + 5, C.white, 1, 1);
    }

    // Accessory: Cool Pixel Sunglasses OR Focus Glasses
    if (acc.sunglasses && !isNap) {
      px(15, hy + 5, '#19191f', 5, 3);
      px(20, hy + 5, '#19191f', 3, 1);
      px(23, hy + 5, '#19191f', 5, 3);
      px(16, hy + 5, '#ffffff', 1, 1);
      px(17, hy + 6, '#90a4ae', 1, 1);
      px(24, hy + 5, '#ffffff', 1, 1);
      px(25, hy + 6, '#90a4ae', 1, 1);
    } else if (isFocus && !isNap) {
      px(16, hy + 4, C.glass, 4, 1);
      px(16, hy + 7, C.glass, 4, 1);
      px(16, hy + 5, C.glass, 1, 2);
      px(19, hy + 5, C.glass, 1, 2);
      px(20, hy + 5, C.glass, 3, 1);
      px(23, hy + 4, C.glass, 4, 1);
      px(23, hy + 7, C.glass, 4, 1);
      px(23, hy + 5, C.glass, 1, 2);
      px(26, hy + 5, C.glass, 1, 2);
      px(18, hy + 5, C.glassLens, 1, 1);
      px(25, hy + 5, C.glassLens, 1, 1);
    }

    // 6. Hat (Classic Cowboy Hat OR Festive Santa Hat)
    let hatOffsetY = Math.round(pet.hatLagY);
    if (isSalute) hatOffsetY -= 2;
    if (isNap) hatOffsetY += 2;
    const hatY = hy - 7 + hatOffsetY;

    if (acc.santaHat) {
      // Cute festive red & white pixel hat
      px(14, hatY + 5, C.out, 14, 4);
      px(15, hatY + 6, C.white, 12, 2);
      px(16, hatY + 2, C.out, 10, 4);
      px(17, hatY + 3, C.santaRed, 8, 3);
      px(18, hatY + 1, C.out, 7, 3);
      px(19, hatY + 2, C.santaHi, 5, 2);
      // Drooping tip + white pom-pom
      px(25, hatY + 2, C.out, 4, 3);
      px(25, hatY + 3, C.santaRed, 3, 1);
      px(28, hatY + 3, C.out, 4, 4);
      px(29, hatY + 4, C.white, 2, 2);
    } else {
      // Western Cowboy Hat
      px(15, hatY + 1, C.out, 5, 5);
      px(22, hatY + 1, C.out, 5, 5);
      px(19, hatY + 2, C.out, 4, 4);
      px(16, hatY + 2, C.hat, 10, 4);
      px(16, hatY + 2, C.hatHi, 3, 2);
      px(23, hatY + 2, C.hatHi, 3, 2);
      px(19, hatY + 3, C.hatDk, 4, 1);
      px(15, hatY + 5, C.band, 12, 2);
      px(21, hatY + 5, C.gold, 2, 2);
      px(10, hatY + 6, C.out, 22, 3);
      px(9, hatY + 5, C.out, 3, 3);
      px(30, hatY + 5, C.out, 3, 3);
      px(11, hatY + 7, C.hat, 20, 1);
      px(10, hatY + 6, C.hatHi, 2, 1);
      px(30, hatY + 6, C.hatHi, 2, 1);
      px(14, hatY + 7, C.hatDk, 14, 1);
    }
  }
});
