window.PetApp = window.PetApp || {};

// 精灵图（PNG Sprite Sheet）角色接入示例：
// 以后想换任意手绘或 AI 生成的像素图，复制本目录改图和动画行号即可！
window.PetApp.characters.register({
  id: 'pixel-cat',
  name: '小橘猫 · 橘子',
  shortTitle: '橘子随身工具箱',
  badge: 'PNG精灵图',
  type: 'spritesheet',
  sheetUrl: 'characters/pixel-cat/sheet.png',
  // R45: redrawn at 64x64 native (2x density: tabby stripes, cream
  // mittens/toes, ringed tail + cream tip); baseScale halved so the
  // on-desktop size is unchanged (64 * 2.25 = 144px, as 32 * 4.5).
  frameWidth: 64,
  frameHeight: 64,
  baseScale: 2.25,
  groundOffset: 4,

  animations: {
    idle:   { row: 0, frames: 2, fps: 1.8 },
    walk:   { row: 1, frames: 4, fps: 9 },
    petted: { row: 2, frames: 2, fps: 5 },
    salute: { row: 2, frames: 2, fps: 5 },
    meow:   { row: 2, frames: 2, fps: 6 },
    eat:    { row: 2, frames: 2, fps: 6 },
    drag:   { row: 3, frames: 2, fps: 8 },
    nap:    { row: 4, frames: 2, fps: 1.4 }
  },

  // R47: universal pixel accessories. Authored anchors: the alpha
  // eye estimate lands on the nose for this sheet (verified by
  // screenshot), so pin head/eyes to the drawn face.
  accessoryAnchors: {
    headTop: { x: 0.5, y: 0.17 },
    eyes: { x: 0.5, y: 0.42, width: 0.42 }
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
      '我是用 PNG 精灵图驱动的示例角色哦~',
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
      'I am the example character driven by a PNG sprite sheet~',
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
      'Ich bin die Beispiel-Figur mit PNG-Sprite-Sheet~',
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
