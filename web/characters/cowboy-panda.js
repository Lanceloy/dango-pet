window.PetApp = window.PetApp || {};

(function () {
  const BASE_COLORS = {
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
    glass: '#374c63',
    glassLens: '#c6f0ff',
    santaRed: '#d9383a',
    santaHi: '#f56262',
    water: '#53b7ff',
    waterHi: '#a6e1ff'
  };
  const PAL_RED_SCARF = Object.assign({ scarf: '#d9383a', scarfHi: '#f25e56', scarfDk: '#981f24' }, BASE_COLORS);
  const PAL_BLUE_SCARF = Object.assign({ scarf: '#3973b5', scarfHi: '#639ee0', scarfDk: '#224a7a' }, BASE_COLORS);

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
      const reducedMotion = Boolean(options.reducedMotion);
      const C = acc.blueScarf ? PAL_BLUE_SCARF : PAL_RED_SCARF;
      let lastColor = '';
      const rect = (x, y, color, w = 1, h = 1) => {
        if (lastColor !== color) {
          pctx.fillStyle = color;
          lastColor = color;
        }
        pctx.fillRect(Math.round(x), Math.round(y), w, h);
      };
      const px = rect;

      const t = pet.animTime;
      const pose = (pet && pet.pose && typeof pet.pose === 'object') ? pet.pose : null;
      const dir = (pet && pet.dir) ? pet.dir : 1;
      const isWalk = pet.state === 'walk' || (pet.state === 'eat' && pet.targetFood && Math.abs(pet.x - pet.targetFood.x) > 36);
      const rawNap = pet.state === 'nap';
      const napPhase = (pose && typeof pose.napPhase === 'string') ? pose.napPhase : (rawNap ? 'sleeping' : 'awake');
      const napProgress = (pose && typeof pose.napProgress === 'number') ? Math.max(0, Math.min(1, pose.napProgress)) : (rawNap ? 1 : 0);
      const isNapSleeping = napPhase === 'sleeping' || (rawNap && napPhase !== 'entering' && napPhase !== 'waking');
      const isNapEntering = napPhase === 'entering';
      const isNapWaking = napPhase === 'waking';
      const isNap = isNapSleeping || isNapEntering;
      const isDrag = pet.state === 'drag';
      const isPetted = pet.state === 'petted';
      const isSalute = pet.state === 'salute';
      const isDance = pet.state === 'dance';
      const isMunch = pet.state === 'eat' && (!pet.targetFood || Math.abs(pet.x - pet.targetFood.x) <= 36);

      // Batch 1 pose fields (defensive)
      const lifted = pose ? Math.max(0, Math.min(1, Number(pose.lifted) || 0)) : 0;
      const isLifted = lifted > 0;
      const pawTap = (!isLifted && pose) ? Math.max(0, Math.min(1, Number(pose.pawTap) || 0)) : 0;
      const pawSide = pose ? (Number(pose.pawSide) || 1) : 1;
      const annoyed = (!isLifted && pose) ? Math.max(0, Math.min(1, Number(pose.annoyed) || 0)) : 0;
      const hatDrop = (isLifted && pose) ? Math.max(0, Math.min(5, Math.round(Number(pose.hatDrop) || 0))) : 0;
      const rawHeadTilt = (!isLifted && !isNap && !isDrag && pose) ? (Number(pose.headTilt) || 0) : 0;
      const hx = Math.max(-2, Math.min(2, Math.round(rawHeadTilt * dir)));
      const snapGaze = (v) => (v >= 0.3 ? 1 : (v <= -0.3 ? -1 : 0));
      const gazeLocalX = (!isLifted && !isNap && !isDrag && pose) ? snapGaze((Number(pose.gazeX) || 0) * dir) : 0;
      const gazeLocalY = (!isLifted && !isNap && !isDrag && pose) ? snapGaze(Number(pose.gazeY) || 0) : 0;

      // Batch 2 pose fields (defensive)
      const reaction = (!isLifted && !isDrag && pose && typeof pose.reaction === 'string') ? pose.reaction : '';
      const reactionPhase = (pose && typeof pose.reactionPhase === 'string') ? pose.reactionPhase : 'idle';
      const reactionBeat = pose ? Math.max(0, Math.min(1, Number(pose.reactionBeat) || 0)) : 0;
      const idleVariant = (!isLifted && !isDrag && !isNap && !reaction && pose && typeof pose.idleVariant === 'string') ? pose.idleVariant : '';
      const idlePhase = (pose && typeof pose.idlePhase === 'string') ? pose.idlePhase : 'idle';
      const idleBeat = pose ? Math.max(0, Math.min(1, Number(pose.idleBeat) || 0)) : 0;
      const hatPopY = (!isLifted && pose) ? Math.max(-4, Math.min(2, Math.round(Number(pose.hatPopY) || 0))) : 0;
      const hatOffsetX = (!isLifted && pose) ? Math.max(-2, Math.min(2, Math.round(Number(pose.hatOffsetX) || 0))) : 0;
      const hatAsPillow = Boolean(!isLifted && !isSalute && pose && pose.hatMode === 'pillow' && isNap);
      const hasTailChain = Boolean(pose && typeof pose.tailSeg0Y === 'number' && typeof pose.tailSeg1Y === 'number' && typeof pose.tailSeg2Y === 'number');

      // Batch 3 pose fields (defensive: missing fields fall back cleanly to original draw)
      const earPerk = (!isLifted && !isNap && !isDrag && pose) ? (Number(pose.earPerk) > 0 ? 1 : 0) : 0;
      const mouthOpen = (!isLifted && !isNap && !isDrag && pose) ? (Number(pose.mouthOpen) > 0 ? 1 : 0) : 0;
      const dodgeArc = (!isLifted && !isDrag && pose) ? Math.max(0, Math.min(1, Number(pose.dodgeArc) || 0)) : 0;
      const starePhase = (!isLifted && !isNap && !isDrag && pose && typeof pose.starePhase === 'string') ? pose.starePhase : 'none';

      // ANIM TUNING 2026-12-26 (motion-design: continuous phase, no binary frame jumps)
      const ANIM = { walkHz: 9.5, walkBobPx: 2, breathHz: 2.4, breathPx: 1, tailAmp: 2.0, headLagSec: 0.09 };
      const walkPhase = t * ANIM.walkHz;
      const walkFrame = isWalk ? Math.floor(walkPhase) % 4 : 0;
      const danceBeat = isDance ? Math.floor(t * 7) % 2 : 0;
      const breathWave = Math.sin(t * (isNap ? 1.6 : ANIM.breathHz));
      const breathY = (!isWalk && !isDrag && !isDance && !isLifted && !reaction) ? Math.round((breathWave + 1) * 0.5 * ANIM.breathPx) : 0;
      const walkBobY = isWalk ? -Math.round(Math.abs(Math.sin(walkPhase * Math.PI * 0.5)) * ANIM.walkBobPx) : 0;
      const legSwing = isWalk ? Math.round(Math.sin(walkPhase * Math.PI * 0.5) * 2) : 0;

      // Reaction vertical hop / nod offsets (quantized integer pixels, reduced under reducedMotion)
      let reactionHopY = 0;
      let nodY = 0;
      if (reaction === 'dodge') {
        reactionHopY = dodgeArc >= 1 ? (reducedMotion ? -2 : -4) : (dodgeArc >= 0.5 ? (reducedMotion ? -1 : -2) : 0);
      } else if (reaction === 'todo-done') {
        if (reactionPhase === 'start') reactionHopY = 1;
        else if (reactionPhase === 'loop') reactionHopY = reactionBeat >= 0.5 ? (reducedMotion ? -1 : -3) : (reducedMotion ? 0 : -1);
      } else if (reaction === 'pomodoro-done' && reactionPhase === 'loop') {
        reactionHopY = reactionBeat >= 0.5 ? (reducedMotion ? -1 : -2) : 0;
      } else if (reaction === 'hourly-chime' && reactionPhase === 'loop') {
        reactionHopY = reactionBeat >= 0.5 ? -1 : 0;
      } else if (reaction === 'volume-change' && reactionPhase === 'start') {
        reactionHopY = reducedMotion ? 0 : -1;
      } else if (reaction === 'water-done' && reactionPhase === 'loop') {
        nodY = reactionBeat >= 0.5 ? 1 : 0;
      }

      const napSink = isNapSleeping ? 2 : (isNapEntering ? Math.round(napProgress * 2) : 0);
      const bodyBob = (isWalk ? walkBobY : (isDance ? (danceBeat ? -2 : 0) : breathY)) + reactionHopY;
      const tailWag = Math.round(Math.sin(t * (isPetted || isDance ? 14 : 5.0) - 0.6) * (isNap ? 0.4 : ANIM.tailAmp)); // follow-through lag
      const headLagBob = isWalk ? -Math.round(Math.abs(Math.sin((t - ANIM.headLagSec) * ANIM.walkHz * Math.PI * 0.5)) * ANIM.walkBobPx) : breathY;
      const headBob = (isWalk ? headLagBob : bodyBob) + reactionHopY + (isMunch ? (Math.floor(t * 10) % 2) : 0) + nodY;

      function drawHat(hatX, hatY) {
        if (acc.santaHat) {
          px(hatX + 14, hatY + 5, C.out, 14, 4);
          px(hatX + 15, hatY + 6, C.white, 12, 2);
          px(hatX + 16, hatY + 2, C.out, 10, 4);
          px(hatX + 17, hatY + 3, C.santaRed, 8, 3);
          px(hatX + 18, hatY + 1, C.out, 7, 3);
          px(hatX + 19, hatY + 2, C.santaHi, 5, 2);
          px(hatX + 25, hatY + 2, C.out, 4, 3);
          px(hatX + 25, hatY + 3, C.santaRed, 3, 1);
          px(hatX + 28, hatY + 3, C.out, 4, 4);
          px(hatX + 29, hatY + 4, C.white, 2, 2);
        } else {
          px(hatX + 15, hatY + 1, C.out, 5, 5);
          px(hatX + 22, hatY + 1, C.out, 5, 5);
          px(hatX + 19, hatY + 2, C.out, 4, 4);
          px(hatX + 16, hatY + 2, C.hat, 10, 4);
          px(hatX + 16, hatY + 2, C.hatHi, 3, 2);
          px(hatX + 23, hatY + 2, C.hatHi, 3, 2);
          px(hatX + 19, hatY + 3, C.hatDk, 4, 1);
          px(hatX + 15, hatY + 5, C.band, 12, 2);
          px(hatX + 21, hatY + 5, C.gold, 2, 2);
          px(hatX + 10, hatY + 6, C.out, 22, 3);
          px(hatX + 9, hatY + 5, C.out, 3, 3);
          px(hatX + 30, hatY + 5, C.out, 3, 3);
          px(hatX + 11, hatY + 7, C.hat, 20, 1);
          px(hatX + 10, hatY + 6, C.hatHi, 2, 1);
          px(hatX + 30, hatY + 6, C.hatHi, 2, 1);
          px(hatX + 14, hatY + 7, C.hatDk, 14, 1);
        }
      }

      // 1. Fluffy Ringed Tail (3-segment chain lag when pose provides tailSeg*Y; exact original fallback otherwise)
      if (!hasTailChain) {
        const ty = 24 + tailWag + (isNap ? 3 : 0) + reactionHopY;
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
      } else {
        const tuck = Math.max(0, Math.min(3, Math.round(Number(pose.tailTuck) || 0)));
        const tipHook = Math.max(-2, Math.min(2, Math.round(Number(pose.tailTipHook) || 0)));
        const baseY = 24 + napSink + reactionHopY;
        const y0 = Math.max(20, Math.min(30, baseY + Math.round(pose.tailSeg0Y)));
        const y1 = Math.max(19, Math.min(31, baseY + Math.round(pose.tailSeg1Y)));
        const y2 = Math.max(18, Math.min(31, baseY + Math.round(pose.tailSeg2Y)));

        // Root segment (nearest body, x = 11..14 + tuck)
        const rx = 11 + Math.min(1, tuck);
        px(rx, y0, C.out, 4, 8);
        px(rx, y0 + 1, C.furHi, 4, 2);
        px(rx, y0 + 2, C.fur, 4, 3);
        px(rx, y0 + 5, C.furDk, 4, 2);
        px(rx - 1, y0 + 1, C.tailStripe, 2, 5);

        // Mid segment (x = 7..10 + tuck)
        const mx = 7 + tuck;
        px(mx, y1, C.out, 5, 8);
        px(mx, y1 + 1, C.furHi, 4, 2);
        px(mx, y1 + 2, C.fur, 5, 3);
        px(mx, y1 + 5, C.furDk, 4, 2);
        px(mx + 2, y1 + 1, C.tailStripe, 2, 5);

        // Tip segment (x = 3..6 + tuck, hooks upward when curious)
        const tx = 3 + tuck;
        const tipY = Math.max(17, Math.min(31, y2 + (tipHook < 0 ? Math.max(-1, tipHook) : 0)));
        px(tx + 1, tipY + 1, C.out, 4, 6);
        px(tx, tipY + 2, C.out, 2, 4);
        px(tx + 1, tipY + 2, C.fur, 4, 3);
        px(tx + 3, tipY + 1, C.tailStripe, 2, 5);
        px(tx + 1, tipY + 2, C.dark, 2, 4);
        // Curious hooked tail-tip pixel accent
        if (tipHook <= -1) {
          px(tx, tipY, C.out, 3, 2);
          px(tx + 1, tipY + 1, C.dark, 2, 1);
        }
      }

      // 2. Body & Legs
      const by = 22 + bodyBob + napSink;
      let legL = 0, legR = 0;
      let legSplay = 0;
      if (isLifted) {
        legSplay = lifted >= 1 ? 2 : 1;
        const dangle = Math.floor(t * 8) % 2;
        legL = 1 + (dangle ? 0 : 1);
        legR = 1 + (dangle ? 1 : 0);
      } else if (isWalk) {
        legL = -legSwing;
        legR = legSwing;
      } else if (isDrag || isDance) {
        const flail = Math.floor(t * (isDrag ? 14 : 7)) % 2;
        legL = flail ? -2 : 1;
        legR = flail ? 1 : -2;
      }

      if (!isNapSleeping) {
        const ly = 33 + reactionHopY + (isNapEntering ? Math.round(napProgress * 2) : 0);
        px(16 - legSplay, ly + legL, C.out, 5, 5);
        px(17 - legSplay, ly + legL, C.dark, 3, 4);
        px(23 + legSplay, ly + legR, C.out, 5, 5);
        px(24 + legSplay, ly + legR, C.dark, 3, 4);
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

      // Sleeping hat-as-pillow drawn tucked under chin/cheek before head
      if (hatAsPillow) {
        drawHat(hx + hatOffsetX, 29);
      }

      // Arms / Paws
      const armY = by + 4;
      if (isLifted) {
        const armSplay = lifted >= 1 ? 3 : 2;
        px(13 - armSplay, armY, C.out, 5, 4);
        px(14 - armSplay, armY + 1, C.dark, 3, 2);
        px(25 + armSplay, armY, C.out, 5, 4);
        px(26 + armSplay, armY + 1, C.dark, 3, 2);
      } else if (isNapWaking) {
        // Wake-up stretch: both paws reach upward!
        px(12, armY - 5, C.out, 4, 6);
        px(13, armY - 4, C.dark, 2, 4);
        px(27, armY - 5, C.out, 4, 6);
        px(28, armY - 4, C.dark, 2, 4);
      } else if (reaction === 'pomodoro-done') {
        // Stretch up in start, alternating high cheer in loop
        const waveL = reactionPhase === 'loop' ? (reactionBeat >= 0.5 ? -6 : -4) : -5;
        const waveR = reactionPhase === 'loop' ? (reactionBeat >= 0.5 ? -4 : -6) : -5;
        px(12, armY + waveL, C.out, 4, 6);
        px(13, armY + waveL + 1, C.dark, 2, 4);
        px(27, armY + waveR, C.out, 4, 6);
        px(28, armY + waveR + 1, C.dark, 2, 4);
      } else if (reaction === 'todo-done') {
        // One triumphant raised paw during hop
        const liftR = reactionPhase === 'stop' ? -2 : -6;
        px(13, armY + 1, C.out, 4, 5);
        px(14, armY + 2, C.dark, 2, 3);
        px(27, armY + liftR, C.out, 4, 6);
        px(28, armY + liftR + 1, C.dark, 2, 4);
      } else if (reaction === 'dodge') {
        // Quick alert side-hop: paws tucked up
        px(12, armY - 1, C.out, 4, 4);
        px(13, armY, C.dark, 2, 2);
        px(27, armY - 1, C.out, 4, 4);
        px(28, armY, C.dark, 2, 2);
      } else if (reaction === 'hourly-chime') {
        // Right paw raised ringing golden pixel bell
        const bellLift = (reactionPhase === 'loop' && reactionBeat >= 0.5) ? -5 : -4;
        px(13, armY + 1, C.out, 4, 5);
        px(14, armY + 2, C.dark, 2, 3);
        px(27, armY + bellLift, C.out, 4, 6);
        px(28, armY + bellLift + 1, C.dark, 2, 4);
      } else if (reaction === 'paw-pat') {
        // Playful forward paw pat toward cursor direction
        const patExt = (reactionPhase === 'loop' && reactionBeat >= 0.5) ? 2 : 0;
        const patDrop = (reactionPhase === 'loop' && reactionBeat >= 0.5) ? 1 : -1;
        px(13, armY + 1, C.out, 4, 5);
        px(14, armY + 2, C.dark, 2, 3);
        px(27 + patExt, armY + patDrop, C.out, 5, 4);
        px(28 + patExt, armY + patDrop + 1, C.dark, 3, 2);
      } else if (reaction === 'water-remind') {
        // Left paw resting, right paw holding pixel water cup (cup drawn after head so it sits cleanly in front)
        const cupLift = (reactionPhase === 'loop' && reactionBeat >= 0.5) ? -3 : -2;
        px(13, armY + 1, C.out, 4, 5);
        px(14, armY + 2, C.dark, 2, 3);
        px(27, armY + cupLift, C.out, 4, 5);
        px(28, armY + cupLift + 1, C.dark, 2, 3);
      } else if (isSalute) {
        px(27, armY - 5, C.out, 3, 6);
        px(28, armY - 4, C.dark, 1, 4);
        px(13, armY + 1, C.out, 4, 5);
        px(14, armY + 2, C.dark, 2, 3);
      } else if (isDrag || isDance) {
        const f = Math.floor(t * (isDrag ? 14 : 7)) % 2;
        px(11, armY - 2 + f * 2, C.out, 4, 4);
        px(12, armY - 1 + f * 2, C.dark, 2, 2);
        px(28, armY - f * 2, C.out, 4, 4);
        px(29, armY + 1 - f * 2, C.dark, 2, 2);
      } else if (pawTap > 0) {
        const liftPx = pawTap >= 1 ? 4 : 2;
        if (pawSide >= 0) {
          px(13, armY + 1, C.out, 4, 5);
          px(14, armY + 2, C.dark, 2, 3);
          px(27, armY - liftPx, C.out, 4, 5);
          px(28, armY - liftPx + 1, C.dark, 2, 3);
        } else {
          px(12, armY - liftPx, C.out, 4, 5);
          px(13, armY - liftPx + 1, C.dark, 2, 3);
          px(26, armY + 1, C.out, 4, 5);
          px(27, armY + 2, C.dark, 2, 3);
        }
      } else if (idleVariant === 'scratch') {
        const scrOsc = (idlePhase === 'loop' && idleBeat >= 0.5) ? 1 : 0;
        px(12, armY - 4 + scrOsc, C.out, 4, 5);
        px(13, armY - 3 + scrOsc, C.dark, 2, 3);
        px(26, armY + 1, C.out, 4, 5);
        px(27, armY + 2, C.dark, 2, 3);
      } else if (idleVariant === 'tailPlay') {
        const reach = idlePhase === 'loop' && idleBeat >= 0.5 ? 2 : 1;
        px(12 - reach, armY + 1, C.out, 4, 4);
        px(13 - reach, armY + 2, C.dark, 2, 2);
        px(26, armY + 1, C.out, 4, 5);
        px(27, armY + 2, C.dark, 2, 3);
      } else if (idleVariant === 'countStars') {
        const ptY = idlePhase === 'loop' ? -5 : -3;
        px(13, armY + 1, C.out, 4, 5);
        px(14, armY + 2, C.dark, 2, 3);
        px(27, armY + ptY, C.out, 4, 6);
        px(28, armY + ptY + 1, C.dark, 2, 4);
      } else {
        const armSwing = isWalk ? Math.round(Math.sin(walkPhase * Math.PI * 0.5) * 1.5) : 0;
        px(13, armY + 1 + armSwing, C.out, 4, 5);
        px(14, armY + 2 + armSwing, C.dark, 2, 3);
        px(26, armY + 1 - armSwing, C.out, 4, 5);
        px(27, armY + 2 - armSwing, C.dark, 2, 3);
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

      // 4. Head & Ears (1px pixel-aligned horizontal headTilt via hx; never rotates sprite)
      const headShakeX = (isNapWaking && !reducedMotion) ? hatOffsetX : 0;
      const headX = hx + headShakeX;
      const hy = 11 + headBob + napSink;
      let earLiftL = 0;
      let earLiftR = 0;
      if (starePhase === 'tilt' || starePhase === 'approach') {
        earLiftL = hx >= 0 ? -1 : 0;
        earLiftR = hx >= 0 ? 0 : -1;
      } else if (earPerk > 0) {
        earLiftL = -1;
        earLiftR = -1;
      }
      const earYL = Math.max(0, hy - 1 + earLiftL);
      const earYR = Math.max(0, hy - 1 + earLiftR);
      px(headX + 13, earYL, C.out, 5, 5);
      px(headX + 14, earYL + 1, C.white, 3, 3);
      px(headX + 15, earYL + 2, C.furDk, 2, 2);
      px(headX + 25, earYR, C.out, 5, 5);
      px(headX + 26, earYR + 1, C.white, 3, 3);
      px(headX + 26, earYR + 2, C.furDk, 2, 2);

      px(headX + 14, hy + 1, C.out, 15, 11);
      px(headX + 13, hy + 3, C.out, 17, 7);
      px(headX + 15, hy + 2, C.fur, 13, 9);
      px(headX + 14, hy + 3, C.fur, 15, 7);
      px(headX + 16, hy + 2, C.furHi, 11, 3);

      px(headX + 13, hy + 6, C.white, 4, 3);
      px(headX + 14, hy + 9, C.white, 3, 1);
      px(headX + 26, hy + 6, C.white, 4, 3);
      px(headX + 26, hy + 9, C.white, 3, 1);

      const isHappyReaction = reaction === 'pomodoro-done' || reaction === 'water-done' || reaction === 'todo-done' || reaction === 'hourly-chime';
      const isAlertReaction = reaction === 'volume-change' || reaction === 'dodge';
      const isYawnOpen = idleVariant === 'yawn' && idlePhase === 'loop';
      const isGulping = reaction === 'water-remind' && reactionPhase === 'loop' && reactionBeat >= 0.5;
      const canGazePupil = !isNap && !isLifted && !isPetted && !isSalute && !isDance && !isDrag && !isHappyReaction && !isAlertReaction && !isYawnOpen && annoyed < 0.5 && !pet.isBlinking && !acc.sunglasses && !isFocus;
      const browY = hy + 4 + (canGazePupil && gazeLocalY < 0 ? -1 : 0);
      px(headX + 17, browY, C.white, 2, 1);
      px(headX + 24, browY, C.white, 2, 1);
      px(headX + 17, hy + 8, C.furDk, 2, 2);
      px(headX + 25, hy + 8, C.furDk, 2, 2);

      px(headX + 19, hy + 7, C.white, 6, 4);
      px(headX + 20, hy + 6, C.white, 4, 1);
      px(headX + 21, hy + 7, C.eye, 2, 1);
      if (isLifted || isYawnOpen || mouthOpen > 0) {
        px(headX + 21, hy + 9, C.out, 2, 2);
        px(headX + 21, hy + 9, '#d9383a', 1, 1);
      } else if (isGulping) {
        // Cheek puff & throat gulp rhythm
        px(headX + 16, hy + 8, C.blush, 2, 1);
        px(headX + 25, hy + 8, C.blush, 2, 1);
        px(headX + 21, hy + 9, C.water, 2, 1);
        px(headX + 21, hy + 11, C.furHi, 2, 1);
      } else if (isMunch && Math.floor(t * 10) % 2 === 0) {
        px(headX + 21, hy + 9, '#d9383a', 2, 1);
      } else {
        px(headX + 21, hy + 9, C.out, 2, 1);
      }

      // 5. Eyes
      if (isNapSleeping || (isNapEntering && napProgress >= 0.5) || isYawnOpen) {
        px(headX + 17, hy + 6, C.eye, 2, 1);
        px(headX + 24, hy + 6, C.eye, 2, 1);
        if (isYawnOpen) {
          px(headX + 16, hy + 7, C.waterHi, 1, 1);
        }
      } else if (isNapEntering) {
        // Half-closed drowsy eyes entering sleep
        px(headX + 17, hy + 5, C.furDk, 2, 1);
        px(headX + 24, hy + 5, C.furDk, 2, 1);
        px(headX + 17, hy + 6, C.eye, 2, 1);
        px(headX + 24, hy + 6, C.eye, 2, 1);
      } else if (isLifted) {
        px(headX + 17, hy + 5, C.eye, 2, 3);
        px(headX + 17, hy + 5, C.white, 1, 1);
        px(headX + 24, hy + 5, C.eye, 2, 3);
        px(headX + 24, hy + 5, C.white, 1, 1);
        px(headX + 15, hy + 7, C.blush, 2, 1);
        px(headX + 26, hy + 7, C.blush, 2, 1);
      } else if (isPetted || isSalute || isDance || isHappyReaction || idleVariant === 'scratch') {
        px(headX + 17, hy + 6, C.eye, 1, 1);
        px(headX + 18, hy + 5, C.eye, 1, 1);
        px(headX + 19, hy + 6, C.eye, 1, 1);
        px(headX + 24, hy + 6, C.eye, 1, 1);
        px(headX + 25, hy + 5, C.eye, 1, 1);
        px(headX + 26, hy + 6, C.eye, 1, 1);
        px(headX + 15, hy + 7, C.blush, 2, 1);
        px(headX + 26, hy + 7, C.blush, 2, 1);
      } else if (isDrag || isAlertReaction) {
        px(headX + 17, hy + 5, C.eye, 2, 3);
        px(headX + 17, hy + 5, C.white, 1, 1);
        px(headX + 24, hy + 5, C.eye, 2, 3);
        px(headX + 24, hy + 5, C.white, 1, 1);
        px(headX + 15, hy + 7, C.blush, 2, 1);
        px(headX + 26, hy + 7, C.blush, 2, 1);
      } else if (annoyed >= 0.5) {
        px(headX + 16, hy + 4, C.out, 2, 1);
        px(headX + 18, hy + 5, C.out, 1, 1);
        px(headX + 25, hy + 4, C.out, 2, 1);
        px(headX + 24, hy + 5, C.out, 1, 1);
        px(headX + 17, hy + 5, C.furDk, 2, 1);
        px(headX + 24, hy + 5, C.furDk, 2, 1);
        px(headX + 17, hy + 6, C.eye, 2, 1);
        px(headX + 24, hy + 6, C.eye, 2, 1);
        if (annoyed >= 1) {
          px(headX + 28, hy + 3, '#53b7ff', 1, 2);
          px(headX + 28, hy + 3, '#e8f8ff', 1, 1);
        }
      } else if (pet.isBlinking) {
        px(headX + 17, hy + 6, C.eye, 2, 1);
        px(headX + 24, hy + 6, C.eye, 2, 1);
      } else {
        const exL = headX + 17 + (canGazePupil ? gazeLocalX : 0);
        const exR = headX + 24 + (canGazePupil ? gazeLocalX : 0);
        const ey = hy + 5 + (canGazePupil ? gazeLocalY : 0);
        const cx = (canGazePupil && gazeLocalX > 0) ? 1 : 0;
        const cy = (canGazePupil && gazeLocalY > 0) ? 1 : 0;
        px(exL, ey, C.eye, 2, 2);
        px(exL + cx, ey + cy, C.white, 1, 1);
        px(exR, ey, C.eye, 2, 2);
        px(exR + cx, ey + cy, C.white, 1, 1);
      }

      // Accessory: Cool Pixel Sunglasses OR Focus Glasses
      if (acc.sunglasses && !isNap) {
        px(headX + 15, hy + 5, '#19191f', 5, 3);
        px(headX + 20, hy + 5, '#19191f', 3, 1);
        px(headX + 23, hy + 5, '#19191f', 5, 3);
        px(headX + 16, hy + 5, '#ffffff', 1, 1);
        px(headX + 17, hy + 6, '#90a4ae', 1, 1);
        px(headX + 24, hy + 5, '#ffffff', 1, 1);
        px(headX + 25, hy + 6, '#90a4ae', 1, 1);
      } else if (isFocus && !isNap) {
        px(headX + 16, hy + 4, C.glass, 4, 1);
        px(headX + 16, hy + 7, C.glass, 4, 1);
        px(headX + 16, hy + 5, C.glass, 1, 2);
        px(headX + 19, hy + 5, C.glass, 1, 2);
        px(headX + 20, hy + 5, C.glass, 3, 1);
        px(headX + 23, hy + 4, C.glass, 4, 1);
        px(headX + 23, hy + 7, C.glass, 4, 1);
        px(headX + 23, hy + 5, C.glass, 1, 2);
        px(headX + 26, hy + 5, C.glass, 1, 2);
        px(headX + 18, hy + 5, C.glassLens, 1, 1);
        px(headX + 25, hy + 5, C.glassLens, 1, 1);
      }

      // 6. Hat (Classic Cowboy Hat OR Festive Santa Hat; skips top draw when tucked as pillow)
      if (!hatAsPillow) {
        let hatOffsetY = Math.round(pet.hatLagY || 0) + hatDrop + hatPopY;
        if (isSalute && !isLifted) hatOffsetY -= 2;
        if (isNap) hatOffsetY += 2;
        const hatY = Math.max(0, hy - 7 + hatOffsetY);
        drawHat(hx + hatOffsetX, hatY);
      }

      // 7. Reaction Pixel Props (Water Cup / Loading Forehead Spinner / Hourly Chime Bell / Volume Sound Mark)
      if (reaction === 'water-remind') {
        const cupY = armY - 4 + (isGulping ? -1 : 0);
        const cupX = 28;
        px(cupX, cupY, C.out, 6, 6);
        px(cupX + 1, cupY + 1, C.white, 4, 4);
        px(cupX + 1, cupY + 2, C.water, 4, 3);
        px(cupX + 1, cupY + 2, C.waterHi, 2, 1);
        // Little handle on right edge of cup
        px(cupX + 6, cupY + 1, C.out, 1, 3);
      } else if (reaction === 'hourly-chime') {
        // Crisp golden pixel bell held in raised right paw (stays cleanly within 0..39 grid)
        const swing = (reactionPhase === 'loop' && reactionBeat >= 0.5 && !reducedMotion) ? 1 : 0;
        const bx = Math.min(31, 28 + swing);
        const byBell = Math.max(2, armY - 9);
        px(bx + 1, byBell, C.out, 4, 1);
        px(bx, byBell + 1, C.out, 6, 4);
        px(bx + 1, byBell + 1, C.gold, 4, 3);
        px(bx + 1, byBell + 1, C.white, 1, 1);
        px(bx + 2, byBell + 5, C.out, 2, 1);
        if (reactionPhase === 'loop' && reactionBeat >= 0.5 && bx + 7 <= 38) {
          px(bx + 7, byBell + 1, C.gold, 1, 2);
        }
      } else if (reaction === 'volume-change' && mouthOpen > 0) {
        // Crisp mini pixel sound waves beside cheek (stays inside 0..39 grid)
        const sx = Math.min(35, headX + 31);
        const sy = Math.max(4, hy + 5);
        px(sx, sy + 1, C.gold, 1, 2);
        if (!reducedMotion && sx + 2 <= 38) {
          px(sx + 2, sy, C.gold, 1, 4);
        }
      } else if (reaction === 'loading') {
        // 4-step pixel loading ring / thinking mark beside temple (never clips 0..39 or clashes with hats)
        const sx = Math.min(34, headX + 32);
        const sy = Math.max(2, hy + 1);
        if (reducedMotion) {
          // Static crisp pixel '?' under reduced-motion
          px(sx + 1, sy, C.out, 3, 1);
          px(sx + 3, sy + 1, C.out, 1, 1);
          px(sx + 2, sy + 2, C.out, 1, 1);
          px(sx + 2, sy + 4, C.gold, 1, 1);
        } else {
          const step = Math.floor(t * 6) % 4;
          px(sx + 1, sy, step === 0 ? C.gold : C.white, 2, 1);
          px(sx + 3, sy + 1, step === 1 ? C.gold : C.white, 1, 2);
          px(sx + 1, sy + 3, step === 2 ? C.gold : C.white, 2, 1);
          px(sx, sy + 1, step === 3 ? C.gold : C.white, 1, 2);
        }
      }
    }
  });
})();
