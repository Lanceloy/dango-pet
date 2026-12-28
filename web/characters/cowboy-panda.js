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
    hatDk: '#5f3416',
    band: '#3d2111',
    gold: '#f6c945',
    glass: '#374c63',
    glassLens: '#c6f0ff',
    santaRed: '#d9383a',
    water: '#53b7ff',
    waterHi: '#a6e1ff',
    pink: '#e88a7d',
    vest: '#4a3428',
    shirt: '#f7e8c8',
    boot: '#6b3d1e',
    bootDk: '#3d2210'
  };
  // R66: the scarf is ONE flat colour. Highlight/dark shade strips
  // stacked on every scarf part read as muddy rectangles at desktop
  // size (owner feedback 2026-12-28), so the palette carries no
  // scarf highlight/dark entries at all — cleanliness over detail density.
  const PAL_RED_SCARF = Object.assign({ scarf: '#d9383a' }, BASE_COLORS);
  const PAL_BLUE_SCARF = Object.assign({ scarf: '#3973b5' }, BASE_COLORS);

  window.PetApp.characters.register({
    id: 'cowboy-panda',
    name: '牛仔小熊猫 · 团子',
    shortTitle: '团子随身工具箱',
    badge: '代码像素',
    type: 'procedural',
    gridSize: 40,
    baseScale: 4,
    groundOffset: 8,

    // R47: universal pixel accessories (halo/sprout/crown/shades) were
    // only defined on the self-use character, so shipped characters
    // could never equip them despite renderer + wardrobe support.
    accessoryAnchors: {
      headTop: { x: 0.5375, y: 0.125 },
      eyes: { x: 0.5375, y: 0.425, width: 0.325 }
    },
    accessories: [
      { id: 'sunglasses', label: '西部墨镜', default: false },
      { id: 'blueScarf', label: '丹宁蓝围巾', default: false },
      { id: 'santaHat', label: '节日红白帽', default: false },
      { id: 'crown', label: '小皇冠', default: false },
      { id: 'halo', label: '天使环', default: false },
      { id: 'shades', label: '像素墨镜', default: false },
      { id: 'sprout', label: '小嫩芽', default: false }
    ],

    customActions: [
      {
        id: 'salute',
        label: '掀帽打招呼',
        duration: 1.2,
        particle: 'star',
        sfx: 'happy',
        line: 'Howdy！西部牛仔团子向你致敬！'
      },
      {
        id: 'dance',
        label: '西部摇摆舞',
        duration: 2.6,
        particle: 'heart',
        sfx: 'happy',
        line: '♪ 嗒啦嗒啦~ 扭扭尾巴跳一曲！'
      }
    ],

    lines: {
      greeting: 'Howdy 搭档！牛仔团子来报到啦',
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
    linesEn: {
      greeting: 'Howdy, partner! Cowboy Dango reporting in',
      chat: [
        'Howdy, partner! Full of beans today!',
        'The western red panda is patrolling your taskbar~',
        'How about some water and a rest for your eyes?',
        'Pat my head and I am full of energy!',
        'Right-click to feed me a red apple or bamboo shoot!',
        'Tough problem? Hat on, we will handle it together!',
        'Wardrobe, top-right: shades for me, or a new partner~'
      ],
      focus: [
        'Glasses on. Western focus mode engaged!',
        'Shh — serious work time now~'
      ],
      petted: 'Purr purr~ Head pats are the best!',
      eat: 'Nom nom~ Delicious! Thanks, partner!',
      nap: 'Hat low, little nap… Zzz',
      wake: 'Big stretch~ Awake and back with you!'
    },
    linesDe: {
      greeting: 'Howdy, Partner! Cowboy Dango meldet sich',
      chat: [
        'Howdy, Partner! Heute voller Energie!',
        'Der Western-Rote-Panda patrouilliert deine Taskleiste~',
        'Wie wäre es mit Wasser und einer Pause für die Augen?',
        'Streichle meinen Kopf, dann habe ich Kraft für alles!',
        'Rechtsklick: Füttere mich mit Apfel oder Bambussprossen!',
        'Schwieriges Problem? Hut auf, wir schaffen das zusammen!',
        'Garderobe oben rechts: Sonnenbrille für mich oder ein neuer Partner~'
      ],
      focus: [
        'Brille auf. Western-Fokusmodus läuft!',
        'Psst — jetzt ist ernsthafte Arbeitszeit~'
      ],
      petted: 'Schnurr schnurr~ Streicheln ist das Beste!',
      eat: 'Haps haps~ Lecker! Danke, Partner!',
      nap: 'Hut tief, kleines Nickerchen… Zzz',
      wake: 'Großes Strecken~ Wach und wieder bei dir!'
    },

    draw(pctx, pet, options) {
      const acc = options.accessories || {};
      const isFocus = Boolean(options.isFocus);
      const reducedMotion = Boolean(options.reducedMotion);
      const C = acc.blueScarf ? PAL_BLUE_SCARF : PAL_RED_SCARF;
      let lastColor = '';
      // R51 pixel-crisp: snap every edge (x/y AND w/h) to the renderer's
      // pixelUnit (display px per grid unit: 3/4/5/6 at 75/100/125/150%).
      // Fractional w/h used to bake AA ramps into the offscreen canvas;
      // now each fillRect lands on integer display pixels, zero blend.
      const PU = Math.max(1, Number(options.pixelUnit) || 4);
      const snap = (v) => Math.round(v * PU) / PU;
      const rect = (x, y, color, w = 1, h = 1) => {
        if (lastColor !== color) {
          pctx.fillStyle = color;
          lastColor = color;
        }
        pctx.fillRect(snap(x), snap(y),
          Math.max(1 / PU, snap(w)), Math.max(1 / PU, snap(h)));
      };
      const px = rect;
      // R65/R66 clean pass (owner feedback 2026-12-28: stacked small
      // rects read as mud at desktop size): shapes stay on the 40-grid
      // and every part is ONE flat colour block inside its outline.
      // No paisley dots, stitch dashes, claw ticks, fur ticks or
      // highlight/shade strips stacked on top of a fill.
      const d = rect;
      // Western arm+paw inside the authored bbox: solid fur upper arm,
      // solid dark paw, nothing stacked on either (R66: paw/fur
      // highlight strips removed).
      // pawAt: 'bottom' (hanging / planted), 'top' (raised / gripping),
      // 'right' (reaching forward).
      const drawArm = (x, y, w, h, pawAt) => {
        px(x, y, C.out, w, h);
        const ix = x + 0.5, iw = Math.max(1, w - 1);
        if (pawAt === 'right') {
          px(ix, y + 0.5, C.fur, iw - 1.5, h - 1);
          px(x + w - 2, y + 0.5, C.dark, 1.5, h - 1);
          return;
        }
        const pawH = Math.min(2.25, h * 0.45);
        const furH = Math.max(0.5, h - 1 - pawH);
        if (pawAt === 'top') {
          px(ix, y + 0.5, C.dark, iw, pawH);
          px(ix, y + 0.5 + pawH, C.fur, iw, furH);
        } else {
          px(ix, y + 0.5, C.fur, iw, furH);
          const py = y + h - 0.5 - pawH;
          px(ix, py, C.dark, iw, pawH);
        }
      };
      // Cowboy boot inside the authored leg bbox (5x5): dark leg, solid
      // shaft, dark sole. No highlight strip (R66).
      const drawBoot = (x, y, outer) => {
        px(x, y, C.out, 5, 5);
        px(x + 0.5, y, C.dark, 4, 2); // dark leg above boot
        px(x + 0.5, y + 2, C.boot, 4, 2.25);
        px(x, y + 4.25, C.bootDk, 5, 0.75); // sole
      };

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
      const hatDrop = (isLifted && pose) ? Math.max(0, Math.min(5, Number(pose.hatDrop) || 0)) : 0;
      const rawHeadTilt = (!isLifted && !isNap && !isDrag && pose) ? (Number(pose.headTilt) || 0) : 0;
      const hx = Math.max(-2, Math.min(2, rawHeadTilt * dir));
      // Pupils track continuously (grid px), no 3-state snap.
      const gazeLocalX = (!isLifted && !isNap && !isDrag && pose)
        ? Math.max(-1, Math.min(1, (Number(pose.gazeX) || 0) * dir)) : 0;
      const gazeLocalY = (!isLifted && !isNap && !isDrag && pose)
        ? Math.max(-0.75, Math.min(0.75, (Number(pose.gazeY) || 0) * 0.75)) : 0;

      // Batch 2 pose fields (defensive)
      const reaction = (!isLifted && !isDrag && pose && typeof pose.reaction === 'string') ? pose.reaction : '';
      const reactionPhase = (pose && typeof pose.reactionPhase === 'string') ? pose.reactionPhase : 'idle';
      const reactionBeat = pose ? Math.max(0, Math.min(1, Number(pose.reactionBeat) || 0)) : 0;
      const idleVariant = (!isLifted && !isDrag && !isNap && !reaction && pose && typeof pose.idleVariant === 'string') ? pose.idleVariant : '';
      const idlePhase = (pose && typeof pose.idlePhase === 'string') ? pose.idlePhase : 'idle';
      const idleBeat = pose ? Math.max(0, Math.min(1, Number(pose.idleBeat) || 0)) : 0;
      const hatPopY = (!isLifted && pose) ? Math.max(-4, Math.min(2, Number(pose.hatPopY) || 0)) : 0;
      const hatOffsetX = (!isLifted && pose) ? Math.max(-2, Math.min(2, Number(pose.hatOffsetX) || 0)) : 0;
      const hatAsPillow = Boolean(!isLifted && !isSalute && pose && pose.hatMode === 'pillow' && isNap);
      const hasTailChain = Boolean(pose && typeof pose.tailSeg0Y === 'number' && typeof pose.tailSeg1Y === 'number' && typeof pose.tailSeg2Y === 'number');

      // Batch 3 pose fields (defensive: missing fields fall back cleanly to original draw)
      const earPerk = (!isLifted && !isNap && !isDrag && pose)
        ? Math.max(0, Math.min(1, Number(pose.earPerk) || 0)) : 0;
      const mouthOpen = (!isLifted && !isNap && !isDrag && pose)
        ? Math.max(0, Math.min(1, Number(pose.mouthOpen) || 0)) : 0;
      // R2 spring-chain offsets (defensive: absent pose = zero lag)
      const earLagYL = pose ? (Number(pose.earLagYL) || 0) : 0;
      const earLagYR = pose ? (Number(pose.earLagYR) || 0) : 0;
      const earLagX = pose ? (Number(pose.earLagX) || 0) : 0;
      const hatLagX = pose ? (Number(pose.hatLagX) || 0) : 0;
      const scarfLag = pose
        ? [[Number(pose.scarf0X) || 0, Number(pose.scarf0Y) || 0],
           [Number(pose.scarf1X) || 0, Number(pose.scarf1Y) || 0],
           [Number(pose.scarf2X) || 0, Number(pose.scarf2Y) || 0]]
        : [[0, 0], [0, 0], [0, 0]];
      const blink01 = Math.max(0, Math.min(1,
        Number(pet.blink01 !== undefined ? pet.blink01 : (pet.isBlinking ? 1 : 0)) || 0));
      const dodgeArc = (!isLifted && !isDrag && pose) ? Math.max(0, Math.min(1, Number(pose.dodgeArc) || 0)) : 0;
      const starePhase = (!isLifted && !isNap && !isDrag && pose && typeof pose.starePhase === 'string') ? pose.starePhase : 'none';

      // R1 spatial play pose (director stream, engine mirror as fallback
      // during a quiet/focus slide-down when the director slot is cleared)
      const spatialKind = (!isLifted && !isDrag && pose && pose.spatialKind)
        ? pose.spatialKind
        : ((!isLifted && !isDrag && pet.spatialKind) ? pet.spatialKind : '');
      const spatialPhase = spatialKind
        ? ((pose && pose.spatialKind) ? pose.spatialPhase : pet.spatialPhase)
        : 'none';
      const spatialBeat = spatialKind
        ? Math.max(-1, Math.min(1, Number((pose && pose.spatialKind) ? pose.spatialBeat : pet.spatialBeat) || 0))
        : 0;
      const spatialLegSwing = spatialKind
        ? Math.max(-1, Math.min(1, Number((pose && pose.spatialKind) ? pose.spatialLegSwing : pet.spatialLegSwing) || 0))
        : 0;
      const spatialHatRisk = spatialKind
        ? Math.max(0, Math.min(1, Number((pose && pose.spatialKind) ? pose.spatialHatRisk : pet.spatialHatRisk) || 0))
        : 0;
      const spatialLazySleep = Boolean(spatialKind &&
        ((pose && pose.spatialKind) ? pose.spatialLazySleep : pet.spatialLazySleep));
      const isClimbing = spatialPhase === 'climbUp' || spatialPhase === 'climbTop';
      const isSliding = spatialPhase === 'slideDown';
      const isHanging = spatialPhase === 'hang' || spatialPhase === 'slip';
      const isPerching = spatialPhase === 'perch';
      const isSitting = spatialPhase === 'sit' || idleVariant === 'sitEdge';
      const sitLegSwing = spatialPhase === 'sit'
        ? spatialLegSwing
        : (idleVariant === 'sitEdge'
          ? Math.sin(t * Math.PI * 2 * (reducedMotion ? 0.45 : 0.95)) *
            (idlePhase === 'loop' ? 1 : idleBeat)
          : 0);

      // ANIM TUNING 2026-12-26 (motion-design: continuous phase, no binary frame jumps)
      const ANIM = { walkHz: 9.5, walkBobPx: 2, breathHz: 2.4, breathPx: 1, tailAmp: 2.0, headLagSec: 0.09 };
      // R14 gait grading: when the director integrates a gait phase,
      // legs/bob/arms/head-lag all read from it (speed-graded, phase-
      // continuous across speed changes); standalone draws (landing
      // stage, thumbnails) fall back to the authored fixed cycle.
      const hasGait = Boolean(pose && Number.isFinite(pose.gaitPhase) &&
        (Number(pose.gaitBlend) || 0) > 0.05);
      const gaitAngle = hasGait ? pose.gaitPhase * Math.PI * 2 : null;
      const gaitAmpF = hasGait
        ? Math.max(0.45, Math.min(1.65, (Number(pose.gaitAmp) || 0.68) / 0.68)) : 1;
      const gaitBobPx = hasGait
        ? Math.max(0, Math.min(3.2, Number(pose.gaitBob) || 0)) : ANIM.walkBobPx;
      const gaitLeanPx = hasGait && isWalk
        ? Math.max(0, Math.min(0.16, Number(pose.gaitLean) || 0)) * 14 : 0;
      const walkPhase = t * ANIM.walkHz;
      const danceBeat = isDance ? (0.5 - 0.5 * Math.cos(t * 7 * Math.PI)) : 0;
      const breathWave = Math.sin(t * (isNap ? 1.6 : ANIM.breathHz));
      const breathY = (!isWalk && !isDrag && !isDance && !isLifted && !reaction)
        ? (breathWave + 1) * 0.5 * ANIM.breathPx : 0;
      const walkBobY = isWalk
        ? (hasGait
          ? -Math.abs(Math.sin(gaitAngle)) * gaitBobPx
          : -Math.abs(Math.sin(walkPhase * Math.PI * 0.5)) * ANIM.walkBobPx)
        : 0;
      const legSwing = isWalk
        ? (hasGait ? Math.sin(gaitAngle) * 2 * gaitAmpF
          : Math.sin(walkPhase * Math.PI * 0.5) * 2)
        : 0;

      // Reaction vertical hop / nod offsets (quantized integer pixels, reduced under reducedMotion)
      let reactionHopY = 0;
      let nodY = 0;
      const hopScale = reducedMotion ? 0.45 : 1;
      if (reaction === 'dodge') {
        reactionHopY = -dodgeArc * 4 * hopScale;
      } else if (reaction === 'todo-done') {
        if (reactionPhase === 'start') reactionHopY = reactionBeat;
        else if (reactionPhase === 'loop') reactionHopY = (0.5 - reactionBeat * 3.5) * hopScale;
        else reactionHopY = -reactionBeat * hopScale;
      } else if (reaction === 'pomodoro-done') {
        reactionHopY = reactionPhase === 'loop' ? -reactionBeat * 2 * hopScale : -reactionBeat * hopScale;
      } else if (reaction === 'hourly-chime' && reactionPhase === 'loop') {
        reactionHopY = -reactionBeat * hopScale;
      } else if (reaction === 'volume-change' && reactionPhase === 'start') {
        reactionHopY = reducedMotion ? 0 : -reactionBeat;
      } else if (reaction === 'water-done' && reactionPhase === 'loop') {
        nodY = reactionBeat;
      }

      const napSink = isNapSleeping ? 2 : (isNapEntering ? napProgress * 2 : (isNapWaking ? napProgress * 2 : 0));
      const sitSink = isSitting ? 2 : 0;
      const bodyBob = (isWalk ? walkBobY : (isDance ? -danceBeat * 2 : breathY)) + reactionHopY + sitSink;
      const tailWag = Math.sin(t * (isPetted || isDance ? 14 : 5.0) - 0.6) * (isNap ? 0.4 : ANIM.tailAmp);
      const headLagBob = isWalk
        ? (hasGait
          // Head bob lags the body by ~6% of a gait cycle (follow-through
          // that scales with stride instead of a fixed time delay).
          ? -Math.abs(Math.sin(gaitAngle - Math.PI * 2 * 0.06)) * gaitBobPx
          : -Math.abs(Math.sin((t - ANIM.headLagSec) * ANIM.walkHz * Math.PI * 0.5)) * ANIM.walkBobPx)
        : breathY;
      const munchBob = isMunch ? (0.5 - 0.5 * Math.cos(t * 10 * Math.PI)) * 0.7 : 0;
      const headBob = (isWalk ? headLagBob : bodyBob) + reactionHopY + munchBob + nodY;

      function drawHat(hatX, hatY) {
        if (acc.santaHat) {
          // R66: one flat red body (all outlines first, then one fill
          // union — no highlight block stacked on the crown), white
          // brim band, white pompom.
          px(hatX + 16, hatY + 2, C.out, 10, 4);
          px(hatX + 18, hatY + 1, C.out, 7, 3);
          px(hatX + 25, hatY + 2, C.out, 4, 3);
          px(hatX + 17, hatY + 3, C.santaRed, 8, 3);
          px(hatX + 19, hatY + 2, C.santaRed, 5, 2);
          px(hatX + 25, hatY + 3, C.santaRed, 3, 1);
          px(hatX + 14, hatY + 5, C.out, 14, 4);
          px(hatX + 15, hatY + 6, C.white, 12, 2);
          px(hatX + 28, hatY + 3, C.out, 4, 4);
          px(hatX + 29, hatY + 4, C.white, 2, 2);
        } else {
          // R66 clean hat: solid crown (no highlight block, no centre
          // crease), solid band with a single solid gold buckle (no
          // punched hole), solid brim + dark underside.
          px(hatX + 15, hatY + 1, C.out, 5, 5);
          px(hatX + 22, hatY + 1, C.out, 5, 5);
          px(hatX + 19, hatY + 2, C.out, 4, 4);
          px(hatX + 16, hatY + 2, C.hat, 10, 4);
          px(hatX + 15, hatY + 5, C.band, 12, 2);
          px(hatX + 20.5, hatY + 5, C.gold, 3, 2); // buckle
          px(hatX + 10, hatY + 6, C.out, 22, 3);
          px(hatX + 9, hatY + 5, C.out, 3, 3);
          px(hatX + 30, hatY + 5, C.out, 3, 3);
          px(hatX + 11, hatY + 7, C.hat, 20, 1);
          px(hatX + 14, hatY + 8, C.hatDk, 14, 1); // brim underside
        }
      }

      // 1. Fluffy Ringed Tail (3-segment chain lag when pose provides tailSeg*Y; exact original fallback otherwise)
      if (!hasTailChain) {
        const ty = 24 + tailWag + (isNap ? 3 : 0) + reactionHopY +
          ((isClimbing || isHanging || isSliding) ? 3 : 0);
        px(4, ty + 1, C.out, 11, 6);
        px(3, ty + 2, C.out, 2, 4);
        px(6, ty, C.out, 8, 1);
        px(5, ty + 7, C.out, 9, 1);
        // R66: solid fur + two wide ring bands + dark tip. The furHi
        // top band and furDk bottom band stacked on the fur are gone.
        px(4, ty + 2, C.fur, 11, 4);
        px(6, ty + 1, C.tailStripe, 2, 5);
        px(10, ty + 1, C.tailStripe, 2, 5);
        px(4, ty + 2, C.dark, 2, 4);
      } else {
        const tuck = Math.max(0, Math.min(3, Number(pose.tailTuck) || 0));
        const tipHook = Math.max(-2, Math.min(2, Number(pose.tailTipHook) || 0));
        const tailDroop = (isClimbing || isHanging || isSliding) ? 3 : 0;
        const baseY = 24 + napSink + reactionHopY + tailDroop;
        const y0 = Math.max(20, Math.min(30, baseY + (Number(pose.tailSeg0Y) || 0)));
        const y1 = Math.max(19, Math.min(31, baseY + (Number(pose.tailSeg1Y) || 0)));
        const y2 = Math.max(18, Math.min(31, baseY + (Number(pose.tailSeg2Y) || 0)));
        const segX = [Number(pose.tailSeg0X) || 0, Number(pose.tailSeg1X) || 0, Number(pose.tailSeg2X) || 0];

        // R66 clean tail: all segment outlines first, then ONE solid
        // fur fill per segment, then the wide ring bands + dark tip.
        // Drawing outline+fill per segment left a visible outline seam
        // where segments overlap, and furHi/furDk bands stacked on
        // every segment banded the tail into mud. Union silhouette +
        // flat fur + rings only.
        const rx = 11 + Math.min(1, tuck) + segX[0] * 0.4; // root, x = 11..14 + tuck
        const mx = 7 + tuck + segX[1] * 0.6; // mid, x = 7..10 + tuck
        const tx = 3 + tuck + segX[2] * 0.8; // tip, x = 3..6 + tuck
        const tipY = Math.max(17, Math.min(31, y2 + (tipHook < 0 ? Math.max(-1, tipHook) : 0)));
        px(rx, y0, C.out, 4, 8);
        px(mx, y1, C.out, 5, 8);
        px(tx + 1, tipY + 1, C.out, 4, 6);
        px(tx, tipY + 2, C.out, 2, 4);
        px(rx, y0 + 1, C.fur, 4, 6);
        px(mx, y1 + 1, C.fur, 5, 6);
        px(tx + 1, tipY + 2, C.fur, 4, 3);
        px(rx - 1, y0 + 1, C.tailStripe, 2, 5);
        px(mx + 2, y1 + 1, C.tailStripe, 2, 5);
        px(tx + 3, tipY + 1, C.tailStripe, 2, 5);
        px(tx + 1, tipY + 2, C.dark, 2, 4);
        // Curious hooked tail-tip accent (fades in with hook amount)
        if (tipHook <= -0.5) {
          px(tx, tipY, C.out, 3, 2);
          px(tx + 1, tipY + 1, C.dark, 2, 1);
        }
      }

      // 2. Body & Legs
      const by = 22 + bodyBob + napSink;
      let legL = 0, legR = 0;
      let legSplay = 0;
      if (isClimbing) {
        legL = spatialBeat * 2;
        legR = -legL;
      } else if (isSliding) {
        legL = -1; legR = 1; // feet braced, friction braking
      } else if (isHanging) {
        // Dangling legs lag the pendulum sway
        legL = spatialLegSwing * 2;
        legR = -spatialLegSwing * 2 + 1;
        legSplay = 1;
      } else if (isSitting) {
        // Legs dangle over the edge, swinging in alternation
        legL = sitLegSwing * 2;
        legR = -sitLegSwing * 2;
      } else if (spatialPhase === 'pounce' || spatialPhase === 'hug') {
        legSplay = 2;
        legL = 1; legR = 2;
      } else if (spatialPhase === 'brake') {
        legL = -2; legR = 1; // skid brace
      } else if (isLifted) {
        legSplay = 1 + lifted;
        const dangle = Math.sin(t * 8 * Math.PI * 0.5);
        legL = 1.5 + dangle * 0.5;
        legR = 1.5 - dangle * 0.5;
      } else if (isWalk) {
        legL = -legSwing;
        legR = legSwing;
      } else if (isDrag || isDance) {
        const flail = Math.sin(t * (isDrag ? 14 : 7) * Math.PI * 0.5);
        legL = -0.5 + flail * 1.5;
        legR = -0.5 - flail * 1.5;
      }

      if (!isNapSleeping) {
        const ly = 33 + reactionHopY + (isNapEntering ? napProgress * 2 : 0) +
          (isSitting ? 2 : 0);
        drawBoot(16 - legSplay, ly + legL, -1);
        drawBoot(23 + legSplay, ly + legR, 1);
        if (spatialKind) {
          // Light shoe soles: leg alternation must read at desktop size
          px(17 - legSplay, ly + legL + 4, C.white, 3, 1);
          px(24 + legSplay, ly + legR + 4, C.white, 3, 1);
        }
      } else {
        px(15, 35, C.out, 14, 3);
        px(16, 36, C.boot, 4, 1);
        px(24, 36, C.boot, 4, 1);
      }

      px(14, by + 1, C.out, 15, 12);
      px(15, by, C.out, 13, 14);
      px(15, by + 1, C.fur, 13, 11);
      px(16, by + 2, C.furHi, 10, 4);
      px(17, by + 7, C.dark, 10, 6);
      px(18, by + 6, C.dark, 8, 2);
      // R66 clean western vest: two solid panels, plain cream shirt
      // column, belt + solid buckle. (Top highlight strips, 0.5-wide
      // lapel lines, belt highlight strip and the punched buckle hole
      // removed — thin stacked lines read as mud at desktop size.)
      px(15, by + 4, C.vest, 4.5, 8);
      px(23.5, by + 4, C.vest, 4.5, 8);
      // cream shirt column between the panels, under the scarf knot
      px(19.5, by + 4, C.shirt, 4, 7);
      // belt + buckle across the belly bottom
      px(15, by + 12, C.bootDk, 13, 1.5);
      px(20.25, by + 11.75, C.gold, 2.5, 2);

      // Sleeping hat-as-pillow drawn tucked under chin/cheek before head
      if (hatAsPillow) {
        drawHat(hx + hatOffsetX, 29);
      }

      // Arms / Paws
      const armY = by + 4;
      if (isClimbing) {
        // Alternating reaches; the wall-side paw (local +x, facing the
        // wall) grips higher with visible claw pixels on the edge.
        const reachL = spatialBeat * 2;
        const reachR = -spatialBeat * 2;
        drawArm(10, armY - 8 + reachL, 4, 9, 'top');
        px(10, armY - 9 + reachL, C.white, 4, 1);
        drawArm(29, armY - 9 + reachR, 4, 10, 'top');
        px(29, armY - 10 + reachR, C.white, 4, 1);
        px(33, armY - 9 + reachR, C.white, 2, 1);
        px(33, armY - 7 + reachR, C.white, 2, 1);
      } else if (isSliding) {
        // Both paws up, claws braking on the wall + friction streaks
        drawArm(10, armY - 8, 4, 9, 'top');
        px(10, armY - 9, C.white, 4, 1);
        drawArm(29, armY - 8, 4, 9, 'top');
        px(29, armY - 9, C.white, 4, 1);
        if (!reducedMotion) {
          px(34, armY - 2, C.white, 1, 4);
          px(8, armY - 1, C.white, 1, 3);
        }
      } else if (isHanging) {
        // Both paws grip the top edge; on slip one paw drops away
        const slipDrop = spatialPhase === 'slip' ? 4 : 0;
        drawArm(11, armY - 11, 4, 12, 'top');
        px(11, armY - 12, C.white, 4, 1);
        drawArm(26, armY - 11 + slipDrop, 4, 12 - slipDrop, 'top');
        if (!slipDrop) px(26, armY - 12, C.white, 4, 1);
      } else if (isPerching || isSitting) {
        // Paws planted beside the body, supporting the sit
        drawArm(10, armY + 2, 4, 7, 'bottom');
        px(10, armY + 8, C.white, 4, 1);
        drawArm(29, armY + 2, 4, 7, 'bottom');
        px(29, armY + 8, C.white, 4, 1);
      } else if (spatialPhase === 'pounce' || spatialPhase === 'hug') {
        // Both paws forward, grabbing the tumbleweed
        drawArm(26, armY - 1, 6, 4, 'right');
        drawArm(13, armY + 1, 4, 5, 'bottom');
      } else if (spatialPhase === 'brake') {
        drawArm(11, armY - 2, 4, 5, 'bottom');
        drawArm(28, armY + 2, 4, 5, 'bottom');
      } else if (isLifted) {
        const armSplay = 2 + lifted;
        drawArm(13 - armSplay, armY, 5, 4, 'bottom');
        drawArm(25 + armSplay, armY, 5, 4, 'bottom');
      } else if (isNapWaking) {
        // Wake-up stretch: both paws reach upward!
        drawArm(12, armY - 5, 4, 6, 'top');
        drawArm(27, armY - 5, 4, 6, 'top');
      } else if (reaction === 'pomodoro-done') {
        // Stretch up in start, alternating high cheer in loop
        const waveL = reactionPhase === 'loop' ? -4 - reactionBeat * 2 : -4 - reactionBeat;
        const waveR = reactionPhase === 'loop' ? -6 + reactionBeat * 2 : -4 - reactionBeat;
        drawArm(12, armY + waveL, 4, 6, 'top');
        drawArm(27, armY + waveR, 4, 6, 'top');
      } else if (reaction === 'todo-done') {
        // One triumphant raised paw during hop
        const liftR = -2 - reactionBeat * 4;
        drawArm(13, armY + 1, 4, 5, 'bottom');
        drawArm(27, armY + liftR, 4, 6, 'top');
      } else if (reaction === 'dodge') {
        // Quick alert side-hop: paws tucked up
        drawArm(12, armY - 1, 4, 4, 'bottom');
        drawArm(27, armY - 1, 4, 4, 'bottom');
      } else if (reaction === 'hourly-chime') {
        // Right paw raised ringing golden pixel bell
        const bellLift = -4 - reactionBeat;
        drawArm(13, armY + 1, 4, 5, 'bottom');
        drawArm(27, armY + bellLift, 4, 6, 'top');
      } else if (reaction === 'paw-pat') {
        // Playful forward paw pat toward cursor direction
        const patExt = reactionBeat * 2;
        const patDrop = -1 + reactionBeat * 2;
        drawArm(13, armY + 1, 4, 5, 'bottom');
        drawArm(27 + patExt, armY + patDrop, 5, 4, 'right');
      } else if (reaction === 'water-remind') {
        // Left paw resting, right paw holding pixel water cup (cup drawn after head so it sits cleanly in front)
        const cupLift = -2 - reactionBeat;
        drawArm(13, armY + 1, 4, 5, 'bottom');
        drawArm(27, armY + cupLift, 4, 5, 'top');
      } else if (isSalute) {
        drawArm(27, armY - 5, 3, 6, 'top');
        drawArm(13, armY + 1, 4, 5, 'bottom');
      } else if (isDrag || isDance) {
        const f = 0.5 - 0.5 * Math.cos(t * (isDrag ? 14 : 7) * Math.PI * 0.5);
        drawArm(11, armY - 2 + f * 2, 4, 4, 'bottom');
        drawArm(28, armY - f * 2, 4, 4, 'bottom');
      } else if (pawTap > 0) {
        const liftPx = pawTap * 4;
        if (pawSide >= 0) {
          drawArm(13, armY + 1, 4, 5, 'bottom');
          drawArm(27, armY - liftPx, 4, 5, 'top');
        } else {
          drawArm(12, armY - liftPx, 4, 5, 'top');
          drawArm(26, armY + 1, 4, 5, 'bottom');
        }
      } else if (idleVariant === 'scratch') {
        const scrOsc = idleBeat;
        drawArm(12, armY - 4 + scrOsc, 4, 5, 'top');
        drawArm(26, armY + 1, 4, 5, 'bottom');
      } else if (idleVariant === 'tailPlay') {
        const reach = 1 + idleBeat;
        drawArm(12 - reach, armY + 1, 4, 4, 'bottom');
        drawArm(26, armY + 1, 4, 5, 'bottom');
      } else if (idleVariant === 'countStars') {
        const ptY = -3 - idleBeat * 2;
        drawArm(13, armY + 1, 4, 5, 'bottom');
        drawArm(27, armY + ptY, 4, 6, 'top');
      } else {
        const armSwing = isWalk
          ? (hasGait ? Math.sin(gaitAngle) * 1.5 * gaitAmpF
            : Math.sin(walkPhase * Math.PI * 0.5) * 1.5)
          : 0;
        drawArm(13, armY + 1 + armSwing, 4, 5, 'bottom');
        drawArm(26, armY + 1 - armSwing, 4, 5, 'bottom');
      }

      // 3. Bandana / Scarf + trailing spring-chain tail (R2 follow-through)
      // R66 clean scarf (owner feedback 2026-12-28: "several rectangles
      // stacked together, very muddy — clean visual first"): the whole
      // scarf is ONE flat colour. Every part's outline is drawn first,
      // then every fill, so overlapping parts merge into a single
      // silhouette with one clean edge — no outline seams between the
      // trailing segments, no highlight/dark strips, no paisley. Only
      // the three fringe teeth break the silhouette. The scarfLag
      // spring interface is unchanged.
      const sy = by;
      // Trailing tail behind the knot: segments lag body accel/velocity,
      // tip arrives last. Drawn first so the wrap overlaps the root.
      const trail = [];
      for (let i = 2; i >= 0; i--) {
        trail.push([
          17 - i * 3 + scarfLag[i][0] * (0.5 + i * 0.35),
          sy + 3 + i * 1.6 + scarfLag[i][1] * (0.5 + i * 0.3)
        ]);
      }
      for (const [segX, segY] of trail) px(segX, segY, C.out, 5, 3.5);
      for (const [segX, segY] of trail) px(segX + 0.5, segY + 0.5, C.scarf, 4, 2.5);
      // Wrap + knot + hanging tail: outlines first, then one fill pass.
      px(14, sy, C.out, 15, 4); // neck wrap
      px(20, sy + 3, C.out, 6, 3); // knot
      px(19.5, sy + 5.5, C.out, 3.5, 4.5); // hanging tail
      px(15, sy + 1, C.scarf, 13, 2);
      px(21, sy + 3, C.scarf, 4, 2);
      px(20, sy + 5.5, C.scarf, 2.5, 4);
      // Fringe: three teeth in the scarf colour itself.
      d(20, sy + 10, C.scarf, 0.5, 1);
      d(21, sy + 10, C.scarf, 0.5, 1);
      d(22, sy + 10, C.scarf, 0.5, 1);

      // 4. Head & Ears (1px pixel-aligned horizontal headTilt via hx; never rotates sprite)
      const headShakeX = (isNapWaking && !reducedMotion) ? hatOffsetX : 0;
      const headX = hx + headShakeX + gaitLeanPx + (isSitting ? sitLegSwing * 0.6 : 0);
      const hy = 11 + headBob + napSink +
        (isClimbing ? -1 : (isHanging ? 1 : 0));
      // Ears: spring lag (perk baked into lag target) + stare asymmetry,
      // all continuous. Fallback when pose has no lag: -earPerk lift.
      const hasEarLag = pose && typeof pose.earLagYL === 'number';
      let earLiftL = hasEarLag ? earLagYL : -earPerk;
      let earLiftR = hasEarLag ? earLagYR : -earPerk;
      if (starePhase === 'tilt' || starePhase === 'approach') {
        const asym = earPerk * 0.45;
        if (hx >= 0) earLiftL -= asym; else earLiftR -= asym;
      }
      const earYL = Math.max(0, hy - 1 + earLiftL);
      const earYR = Math.max(0, hy - 1 + earLiftR);
      px(headX + 13 + earLagX * 0.5, earYL, C.out, 5, 5);
      px(headX + 14 + earLagX * 0.5, earYL + 1, C.white, 3, 3);
      px(headX + 25 + earLagX * 0.5, earYR, C.out, 5, 5);
      px(headX + 26 + earLagX * 0.5, earYR + 1, C.white, 3, 3);
      // R66: one solid pink inner-ear block per ear (the furDk block
      // stacked under it is gone — 4 layers in a 5x5 ear read as mud).
      d(headX + 15 + earLagX * 0.5, earYL + 2, C.pink, 1.5, 1.5);
      d(headX + 26.5 + earLagX * 0.5, earYR + 2, C.pink, 1.5, 1.5);

      px(headX + 14, hy + 1, C.out, 15, 11);
      px(headX + 13, hy + 3, C.out, 17, 7);
      px(headX + 15, hy + 2, C.fur, 13, 9);
      px(headX + 14, hy + 3, C.fur, 15, 7);
      px(headX + 16, hy + 2, C.furHi, 11, 3);

      px(headX + 13, hy + 6, C.white, 4, 3);
      px(headX + 14, hy + 9, C.white, 3, 1);
      px(headX + 26, hy + 6, C.white, 4, 3);
      px(headX + 26, hy + 9, C.white, 3, 1);
      // R65: forehead fur ticks / cheek shade steps removed; the
      // white cheek blocks and furHi forehead carry the face.

      const isHappyReaction = reaction === 'pomodoro-done' || reaction === 'water-done' || reaction === 'todo-done' || reaction === 'hourly-chime';
      const isAlertReaction = reaction === 'volume-change' || reaction === 'dodge';
      const isYawnOpen = idleVariant === 'yawn' && idlePhase === 'loop';
      const isGulping = reaction === 'water-remind' && reactionPhase === 'loop' && reactionBeat > 0.35;
      const canGazePupil = !isNap && !isLifted && !isPetted && !isSalute && !isDance && !isDrag && !isHappyReaction && !isAlertReaction && !isYawnOpen && annoyed < 0.5 && blink01 < 0.5 && !acc.sunglasses && !isFocus;

      // R20 parametric face: eye shape / brow / mouth are continuous
      // parameters (engine/expression.js), blended by action envelope
      // and smoothed per-parameter in the director. Standalone draws
      // without a director pose (landing stage, thumbnails) synthesise
      // the same vector from the old discrete conditions so they keep
      // the authored look instead of going neutral.
      const expr = (pose && pose.expression && typeof pose.expression.eyeOpen === 'number')
        ? pose.expression : null;
      const F = expr || {
        eyeOpen: isNapSleeping || isYawnOpen || spatialLazySleep ? 0.06
          : isNapEntering ? 0.45 : annoyed >= 0.5 ? 0.45 : 1,
        eyeArc: (isPetted || isSalute || isDance || isHappyReaction ||
          idleVariant === 'scratch' || spatialPhase === 'hug') ? 1 : 0,
        eyeWide: (isLifted || isDrag || isAlertReaction || isHanging ||
          spatialPhase === 'brake') ? 1 : 0,
        browRaise: isAlertReaction || isLifted ? 0.8 : 0,
        browAngle: annoyed >= 0.5 ? 1 : 0,
        mouthCurve: isHappyReaction || isPetted || isDance ? 0.85
          : annoyed >= 0.5 ? -0.6 : 0.08,
        mouthOpen: isLifted || isYawnOpen ? 0.9 : mouthOpen,
        mouthWidth: isHappyReaction ? 0.8 : 0.5,
        cheek: (isPetted || isSalute || isDance || isHappyReaction ||
          isLifted || isAlertReaction) ? 0.75 : 0
      };
      const fEyeOpen = Math.max(0, Math.min(1, Number(F.eyeOpen) || 0));
      const fEyeArc = Math.max(0, Math.min(1, Number(F.eyeArc) || 0));
      const fEyeWide = Math.max(0, Math.min(1, Number(F.eyeWide) || 0));
      const fBrowRaise = Math.max(-1, Math.min(1, Number(F.browRaise) || 0));
      const fBrowAngle = Math.max(-1, Math.min(1, Number(F.browAngle) || 0));
      const fMouthCurve = Math.max(-1, Math.min(1, Number(F.mouthCurve) || 0));
      const fMouthOpen = Math.max(0, Math.min(1,
        Math.max(Number(F.mouthOpen) || 0, mouthOpen)));
      const fMouthWidth = Math.max(0, Math.min(1, Number(F.mouthWidth) || 0.5));
      const fCheek = Math.max(0, Math.min(1, Number(F.cheek) || 0));

      // Cheek blush fades in with the emotion, never pops.
      if (fCheek > 0.03 && !isNapSleeping) {
        pctx.globalAlpha = fCheek * 0.85;
        px(headX + 15, hy + 7, C.blush, 2, 1);
        px(headX + 26, hy + 7, C.blush, 2, 1);
        pctx.globalAlpha = 1;
      }
      // Brows: raise shifts the whole brow, angle tilts inner vs outer
      // ends (inner-down = annoyed/determined, inner-up = shy/sleepy).
      // Colour crossfades cream -> ink as the angle hardens.
      const browBaseY = hy + 4 - fBrowRaise * 0.75 +
        (canGazePupil && gazeLocalY < 0 ? -0.5 : 0);
      const browInner = fBrowAngle * 1.0;
      const browOuter = -fBrowAngle * 0.35;
      px(headX + 17, browBaseY + browOuter, C.white, 1, 1);
      px(headX + 18, browBaseY + browInner, C.white, 1, 1);
      px(headX + 24, browBaseY + browInner, C.white, 1, 1);
      px(headX + 25, browBaseY + browOuter, C.white, 1, 1);
      if (fBrowAngle > 0.25) {
        pctx.globalAlpha = Math.min(1, (fBrowAngle - 0.25) / 0.6);
        px(headX + 17, browBaseY + browOuter, C.out, 1, 1);
        px(headX + 18, browBaseY + browInner, C.out, 1, 1);
        px(headX + 24, browBaseY + browInner, C.out, 1, 1);
        px(headX + 25, browBaseY + browOuter, C.out, 1, 1);
        pctx.globalAlpha = 1;
      }
      px(headX + 17, hy + 8, C.furDk, 2, 2);
      px(headX + 25, hy + 8, C.furDk, 2, 2);

      px(headX + 19, hy + 7, C.white, 6, 4);
      px(headX + 20, hy + 6, C.white, 4, 1);
      // R66: muzzle shade strip + 0.5 nose shine removed (stacked
      // sub-grid detail); solid muzzle, solid nose.
      px(headX + 21, hy + 7, C.eye, 2, 1);
      if (isGulping) {
        // Cheek puff & throat gulp rhythm (authored prop beat)
        px(headX + 16, hy + 8, C.blush, 2, 1);
        px(headX + 25, hy + 8, C.blush, 2, 1);
        px(headX + 21, hy + 9, C.water, 2, 1);
        px(headX + 21, hy + 11, C.furHi, 2, 1);
      } else if (isMunch) {
        px(headX + 21, hy + 9, '#d9383a', 2, 0.4 + munchBob);
      } else if (fMouthOpen > 0.06) {
        // Open mouth: height/width continuous, tongue fades in deep.
        const openH = 0.35 + fMouthOpen * 1.85;
        const openW = Math.max(1.4, (1.1 + fMouthWidth * 2.1) * 0.78);
        px(headX + 22 - openW / 2, hy + 9, C.out, openW, openH);
        if (fMouthOpen > 0.35) {
          pctx.globalAlpha = Math.min(1, (fMouthOpen - 0.35) / 0.4);
          px(headX + 21.4, hy + 9 + openH * 0.45, '#d9383a', 1.1,
            Math.max(0.4, openH * 0.5));
          pctx.globalAlpha = 1;
        }
      } else {
        // Closed mouth: three segments, corners ride the curve
        // (smile corners up / frown corners down), width parametric.
        const mw = 1.1 + fMouthWidth * 2.1;
        const seg = mw / 3;
        const cornerY = hy + 9 - fMouthCurve * 0.7;
        const centreY = hy + 9 + fMouthCurve * 0.35;
        px(headX + 22 - mw / 2, cornerY, C.out, seg, 1);
        px(headX + 22 - seg / 2, centreY, C.out, seg, 1);
        px(headX + 22 + mw / 2 - seg, cornerY, C.out, seg, 1);
      }

      // 5. Eyes: oval and happy-arc crossfade by eyeArc; eyeOpen and
      // blink multiply into lid height; eyeWide widens startled eyes.
      // No branch swaps the whole shape in one frame any more.
      const eyeGX = canGazePupil ? gazeLocalX : 0;
      const eyeGY = canGazePupil ? gazeLocalY : 0;
      const ovalAlpha = 1 - fEyeArc * 0.88;
      if (ovalAlpha > 0.03) {
        pctx.globalAlpha = ovalAlpha;
        const eyeW = 2 + fEyeWide * 0.7;
        const eyeH = Math.max(0.22,
          (2.0 + fEyeWide * 1.2) * fEyeOpen * (1 - blink01 * 0.88));
        const ey = hy + 5 + eyeGY + (1 - fEyeOpen) * 0.95 + blink01 * 0.75;
        px(headX + 17 + eyeGX - (eyeW - 2) / 2, ey, C.eye, eyeW, eyeH);
        px(headX + 24 + eyeGX - (eyeW - 2) / 2, ey, C.eye, eyeW, eyeH);
        if (blink01 < 0.6 && fEyeOpen > 0.35) {
          const cx = Math.max(0, eyeGX) * 0.75;
          const cy = Math.max(0, eyeGY) * 0.75;
          // R65: one solid catchlight per eye (iris strip, secondary
          // catchlight and lid line removed).
          px(headX + 17 + eyeGX + cx, ey + cy, C.white, 1, 1);
          px(headX + 24 + eyeGX + cx, ey + cy, C.white, 1, 1);
        }
        pctx.globalAlpha = 1;
      }
      if (fEyeArc > 0.03) {
        pctx.globalAlpha = fEyeArc;
        const arcY = hy + 6 - fEyeOpen * 0.3;
        px(headX + 17, arcY, C.eye, 1, 1.2);
        px(headX + 18, arcY - 1, C.eye, 1, 1.2);
        px(headX + 19, arcY, C.eye, 1, 1.2);
        px(headX + 24, arcY, C.eye, 1, 1.2);
        px(headX + 25, arcY - 1, C.eye, 1, 1.2);
        px(headX + 26, arcY, C.eye, 1, 1.2);
        pctx.globalAlpha = 1;
      }
      if (isYawnOpen) px(headX + 16, hy + 7, C.waterHi, 1, 1);
      if (annoyed > 0.75) {
        // Sweat drop fades in at peak annoyance instead of popping.
        pctx.globalAlpha = Math.min(1, (annoyed - 0.75) / 0.25);
        px(headX + 28, hy + 3, '#53b7ff', 1, 2);
        px(headX + 28, hy + 3, '#e8f8ff', 1, 1);
        pctx.globalAlpha = 1;
      }

      // Accessory: Cool Pixel Sunglasses OR Focus Glasses
      if (acc.sunglasses && !isNap) {
        px(headX + 15, hy + 5, '#19191f', 5, 3);
        px(headX + 20, hy + 5, '#19191f', 3, 1);
        px(headX + 23, hy + 5, '#19191f', 5, 3);
        px(headX + 16, hy + 5, '#ffffff', 1, 1);
        px(headX + 24, hy + 5, '#ffffff', 1, 1);
        // R66: solid lenses + one shine block per lens only (grey
        // second shine + bottom shade strips removed).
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
        // hatPopY already is the spring hat Y; pet.hatLagY is drag/air lag.
        let hatOffsetY = (Number(pet.hatLagY) || 0) + hatDrop + hatPopY;
        if (isSalute && !isLifted) hatOffsetY -= 2;
        if (isNap) hatOffsetY += napSink;
        const hatY = Math.max(0, hy - 7 + hatOffsetY + spatialHatRisk * 2);
        drawHat(hx + hatOffsetX + hatLagX + spatialHatRisk * 2, hatY);
      }

      // R45 salute: the raised paw is redrawn over the cheek touching
      // the lifted brim (the arm-section paw sits under head/hat layers
      // and read as a sliver). Same anchor side as the authored arm.
      if (isSalute && !isLifted) {
        drawArm(headX + 29.5, hy - 1.5, 3.5, 4.5, 'top');
      }

      // 7. Reaction Pixel Props (Water Cup / Loading Forehead Spinner / Hourly Chime Bell / Volume Sound Mark)
      if (reaction === 'water-remind') {
        const cupY = armY - 4 - reactionBeat;
        const cupX = 28;
        px(cupX, cupY, C.out, 6, 6);
        px(cupX + 1, cupY + 1, C.white, 4, 4);
        px(cupX + 1, cupY + 2, C.water, 4, 3);
        px(cupX + 1, cupY + 2, C.waterHi, 2, 1);
        // Little handle on right edge of cup
        px(cupX + 6, cupY + 1, C.out, 1, 3);
      } else if (reaction === 'hourly-chime') {
        // Crisp golden pixel bell held in raised right paw (stays cleanly within 0..39 grid)
        const swing = reducedMotion ? 0 : (reactionBeat - 0.5) * 1.6;
        const bx = Math.min(31, 28 + swing);
        const byBell = Math.max(2, armY - 9);
        px(bx + 1, byBell, C.out, 4, 1);
        px(bx, byBell + 1, C.out, 6, 4);
        px(bx + 1, byBell + 1, C.gold, 4, 3);
        px(bx + 1, byBell + 1, C.white, 1, 1);
        px(bx + 2, byBell + 5, C.out, 2, 1);
        if (reactionPhase === 'loop' && reactionBeat > 0.5 && bx + 7 <= 38) {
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
          // Ring brightness sweeps continuously around the 4 dots.
          const dots = [[sx + 1, sy, 2, 1], [sx + 3, sy + 1, 1, 2],
                        [sx + 1, sy + 3, 2, 1], [sx, sy + 1, 1, 2]];
          for (let i = 0; i < 4; i++) {
            const glow = 0.5 + 0.5 * Math.cos(t * 6 * Math.PI * 0.5 - i * Math.PI * 0.5);
            pctx.globalAlpha = 0.35 + 0.65 * glow;
            px(dots[i][0], dots[i][1], glow > 0.55 ? C.gold : C.white, dots[i][2], dots[i][3]);
          }
          pctx.globalAlpha = 1;
        }
      }
    }
  });
})();
