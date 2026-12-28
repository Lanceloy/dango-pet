window.PetApp = window.PetApp || {};

// R65: 橘子彻底脱离像素——骨骼矢量版以原 id 'pixel-cat' 顶替下线的
// PNG 精灵图版，存档（characterId / 配件 / 调整）零迁移。绘制与运动
// 系统在 engine/bone-cat.js（type:'bone'，sprite-renderer 分支绘制，
// pet-engine 驱动 update/追逐/毛线球）；本文件只登记角色数据。
window.PetApp.characters.register({
  id: 'pixel-cat',
  name: '小橘猫 · 橘子',
  shortTitle: '橘子随身工具箱',
  badge: '骨骼',
  type: 'bone',
  // Design space 200x200 (ground-centre origin); 200 * 0.72 = 144px,
  // same on-desktop size the pixel cat had.
  gridSize: 200,
  frameWidth: 200,
  frameHeight: 200,
  baseScale: 0.72,
  groundOffset: 4,
  motion: { chase: true, pounce: true, roll: true, yarnBall: true, sticker: true },
  // Dynamic anchors come from cat.anchors() at draw time (posed cat);
  // this list documents the anchor names wardrobe/renderer may use.
  anchorNames: ['headTop', 'earL', 'earR', 'neck', 'chest', 'pawL', 'pawR', 'tailTip'],

  animations: {
    idle: { state: 'idle' },
    walk: { state: 'walk' },
    petted: { state: 'head-tilt' },
    salute: { state: 'head-tilt' },
    meow: { state: 'idle', meow: true },
    eat: { state: 'idle', meow: true },
    drag: { state: 'idle' },
    nap: { state: 'sleep-curl' },
    jump: { motion: 'jump' },
    roll: { motion: 'roll' },
    bat: { motion: 'bat' }
  },

  accessories: [
    { id: 'crown', label: '小皇冠', default: false },
    { id: 'halo', label: '天使环', default: false },
    { id: 'shades', label: '像素墨镜', default: false },
    { id: 'sprout', label: '小嫩芽', default: false }
  ],

  customActions: [
    {
      id: 'meow',
      label: '举爪喵一声',
      duration: 1.4,
      particle: 'heart',
      sfx: 'meow',
      line: '喵呜~ 今天有小鱼干吗？'
    }
  ],

  lines: {
    greeting: '喵~ 小橘猫橘子上线陪你啦',
    chat: [
      '喵呜~ 别一直盯着屏幕，眨眨眼呀！',
      '我正在巡逻你的任务栏，看看有没有小鱼干~',
      '摸摸下巴和头顶，我会开心地咕噜咕噜！',
      '开跟随光标的话，我会跑跳翻滚着追你的光标哦~',
      '累了就陪我一起缩成猫猫面包打个盹吧！'
    ],
    focus: [
      '嘘——本喵陪你安安静静专注！',
      '认真工作完记得奖励我摸头哦~'
    ],
    petted: '咕噜咕噜咕噜~ 好舒服喵！(≧◡≦)',
    eat: '吧唧吧唧~ 虽然不是小鱼干也超好吃喵！',
    nap: '缩成一颗猫猫面包… Zzz',
    wake: '喵~ 伸个大大的懒腰！'
  },
  linesEn: {
    greeting: 'Meow~ Juzi the orange cat is online with you',
    chat: [
      'Meow~ Do not stare at the screen forever, blink!',
      'Patrolling your taskbar for fish snacks~',
      'Scratch my chin and head and I purr happily!',
      'Turn on follow-cursor and I will run, pounce and roll after it~',
      'Tired? Curl up into a cat loaf and nap with me!'
    ],
    focus: [
      'Shh — this cat focuses quietly with you!',
      'Reward me with pats after the hard work, okay~'
    ],
    petted: 'Purr purr purr~ So comfy, meow!',
    eat: 'Nom nom~ Not a fish snack, still delicious, meow!',
    nap: 'Curling into a cat loaf… Zzz',
    wake: 'Meow~ One huge stretch!'
  },
  linesDe: {
    greeting: 'Miau~ Juzi, die orange Katze, ist online bei dir',
    chat: [
      'Miau~ Starr nicht ewig auf den Bildschirm, blinzle mal!',
      'Ich patrouilliere deine Taskleiste nach Fischsnacks~',
      'Kraul mein Kinn und meinen Kopf, dann schnurre ich glücklich!',
      'Schalte Cursor-Folgen ein, dann laufe, springe und rolle ich hinterher~',
      'Müde? Roll dich zum Katzenbrot zusammen und mach ein Nickerchen mit mir!'
    ],
    focus: [
      'Psst — diese Katze fokussiert leise mit dir!',
      'Belohne mich nach der Arbeit mit Streicheln, ja~'
    ],
    petted: 'Schnurr schnurr schnurr~ So gemütlich, miau!',
    eat: 'Haps haps~ Kein Fischsnack, trotzdem lecker, miau!',
    nap: 'Ich rolle mich zum Katzenbrot zusammen… Zzz',
    wake: 'Miau~ Ein riesiges Strecken!'
  }
});
