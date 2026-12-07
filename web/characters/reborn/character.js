window.PetApp = window.PetApp || {};

window.PetApp.characters.register({
  id: 'reborn',
  name: '里包恩 · Reborn',
  shortTitle: '🔫 里包恩的修罗场工具箱',
  badge: 'PNG精灵图',
  type: 'spritesheet',
  sheetUrl: 'characters/reborn/sheet.png',
  frameWidth: 160,
  frameHeight: 160,
  baseScale: 1.0,
  groundOffset: 4,

  animations: {
    idle:   { row: 0, frames: 2, fps: 1.2 },                     // 只播前2帧微呼吸，站姿更沉稳
    walk:   { row: 1, frames: 6, fps: 5.5 },                     // 悠闲巡逻步速
    coffee: { row: 2, frames: 3, fps: 1.6 },                     // 慢悠悠品意式浓缩
    eat:    { row: 2, frames: 3, fps: 2.0 },
    petted: { row: 0, frames: 3, sequence: [2, 2, 1], fps: 1.5 },// 摸头降速，主要停在眯眼开心帧
    read:   { row: 3, frames: 2, fps: 1.0 },                     // 淡定翻报
    shoot:  { row: 4, frames: 5, fps: 4.5 },                     // 射击与收枪更有停顿感
    salute: { row: 4, frames: 5, fps: 4.5 },
    drag:   { row: 0, frames: 2, fps: 2.0 },
    nap:    { row: 5, frames: 4, fps: 1.0 }                      // 呼吸起伏更轻缓
  },

  accessories: [],

  customActions: [
    {
      id: 'shoot',
      label: '🔫 死气弹射击',
      duration: 1.35,
      particle: 'star',
      sfx: 'pop',
      line: '拼死去完成今天的任务吧！'
    },
    {
      id: 'coffee',
      label: '☕ 喝意式浓缩',
      duration: 2.2,
      particle: 'heart',
      sfx: 'happy',
      line: '嗯，意式浓缩果然还是现萃的香。'
    },
    {
      id: 'read',
      label: '📰 坐着看报纸',
      duration: 3.0,
      particle: 'star',
      sfx: 'pop',
      line: '别分心，我一边看报一边盯着你呢。'
    }
  ],

  lines: {
    greeting: 'Ciaos~ 家庭教师里包恩前来指导 🔫',
    chat: [
      'Ciaos~ 今天也要拼死努力啊。',
      '要来一杯意式浓缩咖啡提提神吗？',
      '哼，这种程度可还远远不够呢。',
      '喂，别乱戳我的帽子，列恩会不高兴的。',
      '再摸鱼的话，死气弹可就要出膛了哦。',
      '右键可以让我喝杯浓缩或者看会儿报纸。'
    ],
    focus: [
      '嘘——集中注意力，我在旁边监督你。',
      '干得不错，保持这个专注节奏。'
    ],
    petted: '喂喂，居然敢摸世界第一杀手的头？',
    eat: '嗯，味道还不错，配浓缩刚刚好。',
    nap: '戴上眼罩小睡片刻… 别偷懒。Zzz',
    wake: 'Ciaos~ 休息结束，继续修行吧。'
  }
});
