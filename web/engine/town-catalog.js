/**
 * town-catalog.js — R10 split from town-engine.js: pure catalog data for the
 * R4 light-nurturing + star-bounty economy (UMD, zero dependencies).
 *
 * Verbatim move: same frozen objects, same lookup indices. town-engine.js
 * re-exports these exact references, so identity checks and pricing tables
 * are unchanged. Edit prices/copy here; economy logic stays in town-engine.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.townCatalog = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var BOND_LEVELS = Object.freeze([
    Object.freeze({ level: 0, threshold: 0, minBond: 0, title: '初来旅人', decorSlots: 1 }),
    Object.freeze({ level: 1, threshold: 60, minBond: 60, title: '驿站熟客', decorSlots: 1 }),
    Object.freeze({ level: 2, threshold: 260, minBond: 260, title: '巡逻副手', decorSlots: 2 }),
    Object.freeze({ level: 3, threshold: 700, minBond: 700, title: '并肩搭档', decorSlots: 2 }),
    Object.freeze({ level: 4, threshold: 1500, minBond: 1500, title: '落日之友', decorSlots: 3 }),
    Object.freeze({ level: 5, threshold: 3000, minBond: 3000, title: '小镇守护者', decorSlots: 3 })
  ]);

  var BOUNTY_TIERS = Object.freeze({
    bronze: Object.freeze({ id: 'bronze', label: '小麻烦', stars: 10, mood: 4, energy: -1, bond: 3 }),
    silver: Object.freeze({ id: 'silver', label: '中等', stars: 30, mood: 7, energy: -2, bond: 6 }),
    gold: Object.freeze({ id: 'gold', label: '大麻烦', stars: 100, mood: 12, energy: -4, bond: 12 })
  });

  var FOOD_CATALOG = Object.freeze([
    Object.freeze({
      id: 'food_saloon_biscuit',
      name: '酒馆黄油饼干',
      price: 12,
      mood: 6,
      energy: 5,
      prefCowboy: 'neutral',
      prefCat: 'love',
      lineCowboy: '还行，配茶正好。',
      lineCat: '黄油味飘半条街啦！再来一块好不好？'
    }),
    Object.freeze({
      id: 'food_bamboo_jerky',
      name: '熏烤竹笋干',
      price: 14,
      mood: 7,
      energy: 6,
      prefCowboy: 'love',
      prefCat: 'neutral',
      lineCowboy: '烟熏火候刚好，干巡逻的口粮。',
      lineCat: '嚼起来嘎吱嘎吱的，借我当磨牙棒！'
    }),
    Object.freeze({
      id: 'food_cactus_jam_toast',
      name: '仙人掌果酱吐司',
      price: 16,
      mood: 8,
      energy: 7,
      prefCowboy: 'like',
      prefCat: 'neutral',
      lineCowboy: '酸甜解乏，这片吐司烤得不错。',
      lineCat: '果酱亮晶晶的，小心沾到胡须上哦。'
    }),
    Object.freeze({
      id: 'food_fish_cracker',
      name: '河湾咸鱼脆饼',
      price: 18,
      mood: 8,
      energy: 8,
      prefCowboy: 'neutral',
      prefCat: 'love',
      lineCowboy: '挺脆，咸淡合适。',
      lineCat: '河湾小鱼干味！今天的巡逻奖章归它了！'
    }),
    Object.freeze({
      id: 'food_trail_berries',
      name: '驿道野莓干',
      price: 20,
      mood: 9,
      energy: 8,
      prefCowboy: 'like',
      prefCat: 'like',
      lineCowboy: '驿道边的野莓，揣兜里赶路方便。',
      lineCat: '一颗甜一颗酸，顺着驿道捡来的小惊喜！'
    }),
    Object.freeze({
      id: 'food_honey_milk',
      name: '温热蜂蜜牛奶',
      price: 22,
      mood: 9,
      energy: 12,
      prefCowboy: 'neutral',
      prefCat: 'love',
      lineCowboy: '温的，喝完稳当。',
      lineCat: '呼噜呼噜……甜牛奶一喝，胡子都翘起来了。'
    }),
    Object.freeze({
      id: 'food_campfire_yam',
      name: '篝火烤红薯',
      price: 26,
      mood: 11,
      energy: 13,
      prefCowboy: 'love',
      prefCat: 'like',
      lineCowboy: '烤焦了点边，正好是我喜欢的味道。',
      lineCat: '烫爪子烫爪子！吹两口气就香到犯规啦。'
    }),
    Object.freeze({
      id: 'food_cinnamon_roll',
      name: '驿站肉桂卷',
      price: 30,
      mood: 12,
      energy: 14,
      prefCowboy: 'like',
      prefCat: 'like',
      lineCowboy: '肉桂香够足，早班前吃挺提神。',
      lineCat: '一圈一圈拆着吃，最里头那口最甜！'
    }),
    Object.freeze({
      id: 'food_apple_handpie',
      name: '落日苹果派',
      price: 36,
      mood: 14,
      energy: 16,
      prefCowboy: 'love',
      prefCat: 'like',
      lineCowboy: '酥皮掉渣，和落日一样顺眼。',
      lineCat: '刚出炉的苹果派，橘子宣布全镇放假十分钟！'
    }),
    Object.freeze({
      id: 'food_cheddar_puffs',
      name: '黄金芝士脆球',
      price: 38,
      mood: 14,
      energy: 15,
      prefCowboy: 'neutral',
      prefCat: 'love',
      lineCowboy: '脆生，就是容易沾手。',
      lineCat: '芝士球在嘴里啪地化开啦，警长别跟我抢！'
    }),
    Object.freeze({
      id: 'food_cocoa_mug',
      name: '黑糖热可可',
      price: 45,
      mood: 16,
      energy: 20,
      prefCowboy: 'love',
      prefCat: 'like',
      lineCowboy: '黑糖热可可，值夜班最好的老伙计。',
      lineCat: '捧着热杯子暖爪爪，今晚风再大也不怕！'
    }),
    Object.freeze({
      id: 'food_sheriff_feast',
      name: '镇长烤盘拼盘',
      price: 60,
      mood: 18,
      energy: 25,
      prefCowboy: 'love',
      prefCat: 'love',
      lineCowboy: '这盘够分量。坐下，一起吃。',
      lineCat: '哇——镇长烤盘！今天把通缉令先放一边好不好！'
    })
  ]);

  var ACCESSORY_CATALOG = Object.freeze([
    // Common (6 items, subtotal 1970)
    Object.freeze({
      id: 'acc_straw_hat',
      name: '麦秆巡逻草帽',
      slot: 'hat',
      rarity: 'common',
      price: 150,
      color: '#E8D9B0',
      desc: '轻巧透气的编织麦秆草帽，烈日下巡逻正合用。'
    }),
    Object.freeze({
      id: 'acc_red_bandana',
      name: '酒馆红方巾',
      slot: 'scarf',
      rarity: 'common',
      price: 230,
      color: '#B5543F',
      desc: '染成夕阳红的棉布方巾，挡风沙也显精神。'
    }),
    Object.freeze({
      id: 'acc_tin_star',
      name: '锡制实习警星',
      slot: 'badge',
      rarity: 'common',
      price: 300,
      color: '#B8BCC2',
      desc: '擦得发亮的锡制五角星，新晋搭档的第一枚见证。'
    }),
    Object.freeze({
      id: 'acc_cactus_pot',
      name: '窗台迷你仙人掌',
      slot: 'desk_decor',
      rarity: 'common',
      price: 370,
      color: '#7A9B6D',
      desc: '陶盆里圆滚滚的小仙人掌，好养活，偶尔还会开一朵粉花。'
    }),
    Object.freeze({
      id: 'acc_biscuit_tin',
      name: '铁皮饼干罐',
      slot: 'prop',
      rarity: 'common',
      price: 420,
      color: '#E08A4C',
      desc: '印着小麦花纹的橘色铁皮罐，摇一摇总有清脆回响。'
    }),
    Object.freeze({
      id: 'acc_wood_sign',
      name: '小镇木制里程牌',
      slot: 'desk_decor',
      rarity: 'common',
      price: 500,
      color: '#8A6642',
      desc: '刻着驿站方向的小木牌，摆在案头就能听见镇口风声。'
    }),

    // Fine (6 items, subtotal 4710)
    Object.freeze({
      id: 'acc_felt_cowboy',
      name: '落日毡呢牛仔帽',
      slot: 'hat',
      rarity: 'fine',
      price: 560,
      color: '#E08A4C',
      desc: '厚实挺括的焦糖色毡呢帽，帽檐压低就是西部老手。'
    }),
    Object.freeze({
      id: 'acc_plaid_scarf',
      name: '落日橙格纹披肩',
      slot: 'scarf',
      rarity: 'fine',
      price: 650,
      color: '#D97B4F',
      desc: '织得细密的暖橙格纹披肩，傍晚起风时最妥帖。'
    }),
    Object.freeze({
      id: 'acc_brass_compass',
      name: '黄铜指南针挂坠',
      slot: 'badge',
      rarity: 'fine',
      price: 740,
      color: '#C9A227',
      desc: '指针稳当的旧黄铜罗盘，走再远也不会迷失回镇的路。'
    }),
    Object.freeze({
      id: 'acc_oil_lantern',
      name: '铜框防风煤油灯',
      slot: 'prop',
      rarity: 'fine',
      price: 830,
      color: '#E8A33D',
      desc: '玻璃罩严实的防风提灯，夜班巡逻时照亮一整条木廊。'
    }),
    Object.freeze({
      id: 'acc_mail_post',
      name: '红漆小镇邮筒',
      slot: 'desk_decor',
      rarity: 'fine',
      price: 920,
      color: '#B5543F',
      desc: '刷着亮红漆的迷你邮筒摆件，每天都在等一封平安来信。'
    }),
    Object.freeze({
      id: 'acc_night_beret',
      name: '夜巡蓝毛线帽',
      slot: 'hat',
      rarity: 'fine',
      price: 1010,
      color: '#3E4A6B',
      desc: '深蓝细毛线织成的软帽，戴上后连夜风都变得轻手轻脚。'
    }),

    // Heirloom (4 items, subtotal 5850; grand total 12530)
    Object.freeze({
      id: 'acc_sheriff_gold',
      name: '铸铜双星警长徽章',
      slot: 'badge',
      rarity: 'heirloom',
      price: 1150,
      color: '#D4AF37',
      desc: '老镇铁匠亲手浇铸的双星徽章，沉甸甸地记着一路并肩。'
    }),
    Object.freeze({
      id: 'acc_starlight_cape',
      name: '夜巡蓝星夜斗篷',
      slot: 'scarf',
      rarity: 'heirloom',
      price: 1350,
      color: '#3E4A6B',
      desc: '内衬点缀细星暗纹的深蓝斗篷，风一吹就像披着整片夜空。'
    }),
    Object.freeze({
      id: 'acc_wind_vane',
      name: '公鸡铜风向标',
      slot: 'desk_decor',
      rarity: 'heirloom',
      price: 1550,
      color: '#B08D57',
      desc: '照着钟楼屋顶缩制的黄铜风向标，轻碰一下就会慢悠悠转起来。'
    }),
    Object.freeze({
      id: 'acc_clock_tower',
      name: '迷你水塔钟楼摆件',
      slot: 'desk_decor',
      rarity: 'heirloom',
      price: 1800,
      color: '#8A6642',
      desc: '精细拼装的小镇水塔与钟楼模型，整座小镇的温暖都收在方寸之间。'
    })
  ]);

  var BADGES = Object.freeze([
    Object.freeze({ id: 'first_patrol', name: '初入小镇', desc: '完成第一次巡逻' }),
    Object.freeze({ id: 'first_tear', name: '撕榜新手', desc: '撕掉第一张通缉令' }),
    Object.freeze({ id: 'well_regular', name: '水井常客', desc: '累计喝水20次' }),
    Object.freeze({ id: 'night_patrol', name: '夜巡人', desc: '深夜完成一次巡逻' }),
    Object.freeze({ id: 'hundred_bounty', name: '百金猎手', desc: '累计赏金100' }),
    Object.freeze({ id: 'cat_friend', name: '橘子挚友', desc: '摸头累计50次' }),
    Object.freeze({ id: 'town_guardian', name: '小镇守护者', desc: '累计7天巡逻（可补签）' }),
    Object.freeze({ id: 'gold_sheriff', name: '金徽章警长', desc: '通缉令全清一次' })
  ]);

  var DAILY_LETTERS = Object.freeze([
    '今天巡逻到镇口，风滚草滚过街道，橘子追了它半条街，没追上，回来假装是自己放它走的。小镇平安，你也早点休息。',
    '水塔上的鸽子今天换了个位置站，视野更好了。我把今天的通缉令又看了一遍，不急，一张一张来。',
    '酒馆老板娘说最近来喝水的人多了，她很高兴。你今天喝的那杯，算我请的。',
    '橘子把我的帽子藏进了干草堆，我找了一下午。她说这是「藏宝游戏」。行吧，宝藏找到了，帽子也找到了。',
    '今天的夕阳把整条街染成金色，像赏金撒了一地。我坐在警长办公室门口看完了全程，没催任何人。',
    '镇外来了个旅人，问这里治安怎么样。我说，有位搭档每天巡逻，稳得很。说的就是你。',
    '下雨了，街道泥泞，橘子的爪印一路从酒馆延伸到办公室。她说这是她的巡逻路线图。',
    '今天没什么大事。马厩的马打了个响鼻，钟楼准时敲了十二下。平平安安，就是好日子。',
    '我数了数徽章，又多了一枚。不是我的功劳，是你每天撕通缉令攒的。',
    '橘子今天学会了转枪花——用的是我的枪，差点把水杯打翻。进步很大，危险也很大。',
    '夜里巡逻时看见你房间的灯还亮着。我没敲门，就在楼下守了一会儿。忙完早点睡，搭档。',
    '仙人掌开花了，就一朵，粉色的。橘子说这是小镇给努力的人准备的惊喜。我觉得她说得对。',
    '今天风大，通缉令被吹跑一张，橘子叼回来了，还邀功要两块饼干。给了，毕竟是功臣。',
    '一周巡逻结束。小镇没出什么乱子，你也没落下什么大事。下周见，搭档，帽子我先挂墙上了。',
    '今天把警长办公室的窗户擦了，阳光照进来，灰尘都像星星。橘子蹲在窗台上监工，尾巴扫了我一脸。',
    '镇口新立了块木牌，写着「慢行」。是我钉的。日子不用赶，巡逻也是，一步一步走稳就好。',
    '酒馆的旧钢琴今天有人弹了两句，跑调，但大家都跟着哼。你不在，我替你多听了一会儿。',
    '橘子学会了把饼干藏进我的靴筒，还学会了装无辜。她这套本事，迟早要写进巡逻守则里防着。',
    '半夜听见屋顶有动静，上去看是只夜猫在看月亮。虚惊一场，倒陪它坐了十分钟，月亮很圆。',
    '今天修好了驿站门口那盏总闪的灯。灯亮起来的那一下，整条街都显得安稳了。小事也算大事。',
    '有人往邮筒里塞了一束野花，没写名字。我把花插在办公室桌上，算小镇送你的，借花献佛。',
    '下了一场短雨，彩虹挂在水塔边上。橘子追着彩虹的脚跑，跑了半条街，回来宣布彩虹投降了。',
    '我把旧巡逻本翻出来看了看，第一页写着你的名字。原来我们搭档这么久了，账本都记着呢。',
    '镇外山坡上的野草黄了，风一吹像金色的海。等你有空，我们去坡上坐坐，什么都不用干。',
    '今天帮老邮差搬了三箱信，他非要请我喝茶。茶很烫，话很多，都是镇上的好消息，听着踏实。',
    '橘子今天难得安静，趴在通缉榜下晒太阳，影子盖住了三张通缉令。我说她这是用身体结案。',
    '钟楼的钟慢了两分钟，我没去调。慢两分钟也好，日子本来就不用掐着秒过，你说是不是。',
    '夜里马灯的光圈里飞进来一只蛾子，绕了三圈又飞走了。来去自由，挺好，像我们巡逻的样子。',
    '仓库盘点完毕，饼干还剩两罐，星星账目清楚。橘子对饼干数目有异议，已驳回，理由是她数错了。',
    '写这封信的时候，窗外正好有晚霞。没什么要紧事，就是想告诉你：小镇平安，搭档也在。'
  ]);

  var POSTCARDS = Object.freeze([
    Object.freeze({
      id: 'card_watertower_sunset',
      title: '水塔上的夕阳',
      body: '木水塔的影子拉过半条主街，风铃在檐下慢慢晃。警长把帽檐压低，说今天的巡逻账已经结清。'
    }),
    Object.freeze({
      id: 'card_juzi_third_biscuit',
      title: '橘子与第三块饼干',
      body: '铁皮罐里明明只剩两块黄油饼干，橘子却坚持说还有第三块藏在午后的太阳里。她甩着尾巴打了个哈欠，顺手盖上了罐盖。'
    }),
    Object.freeze({
      id: 'card_tumbleweed_crossroad',
      title: '镇口十字路的风滚草',
      body: '风从红岩那边吹过来，一团风滚草骨碌碌滚过木牌。镇子不大，好消息总比马车跑得快。'
    }),
    Object.freeze({
      id: 'card_saloon_lantern',
      title: '酒馆檐下的煤油灯',
      body: '天刚擦黑，老板娘就把铜框煤油灯挂到门廊外。暖黄的光洒在木台阶上，给晚归的搭档留着路。'
    }),
    Object.freeze({
      id: 'card_well_morning',
      title: '清晨水井边的木桶',
      body: '第一桶凉水打上来时，井绳还带着露水味。喝完这一杯，白天的活儿就有底气了。'
    }),
    Object.freeze({
      id: 'card_cactus_bloom',
      title: '窗台那朵粉色仙人掌花',
      body: '守了大半个月的小盆栽忽然开出一朵淡粉的花。橘子蹲在旁边看了半天，难得没伸爪子碰它。'
    }),
    Object.freeze({
      id: 'card_belltower_noon',
      title: '正午十二响的钟楼',
      body: '木钟楼敲完第十二下，鸽子扑棱棱绕过屋顶。街上静了一瞬，像是小镇在替大家喘口气。'
    }),
    Object.freeze({
      id: 'card_rainy_porch',
      title: '阵雨后的警长门廊',
      body: '雨点敲在铁皮屋檐上噼啪作响，泥土混着松木香飘进屋里。门廊下留着两把椅子，不赶时间。'
    }),
    Object.freeze({
      id: 'card_starlight_patrol',
      title: '星夜值班表',
      body: '月亮升过水塔时，整条街只剩风向标在轻轻转。灯还亮着的那扇窗下，总有人帮你看着夜。'
    }),
    Object.freeze({
      id: 'card_postbox_corner',
      title: '红漆邮筒边的来信',
      body: '邮差刚把红漆邮筒里的信取走，又塞进一叠带着干草香的明信片。每一张都写着：小镇平安。'
    }),
    Object.freeze({
      id: 'card_campfire_yam',
      title: '驿站篝火与烤红薯',
      body: '柴火噼啪爆出几点火星，锡纸里的红薯渗出甜香。巡逻完坐到火边暖暖手，什么急事都可以明天再说。'
    }),
    Object.freeze({
      id: 'card_double_star_dawn',
      title: '晨光里的双星徽章',
      body: '天刚蒙蒙亮，墙上的铸铜徽章接住第一缕金光。新的一天从四点钟悄悄翻页，搭档，慢慢来。'
    })
  ]);

  var THANKS_POSTCARD = Object.freeze({
    id: 'card_thanks',
    title: '小镇回信 · 致老搭档',
    body: '十二张明信片都寄齐了，风铃还在檐下响着。谢谢你又陪小镇走完一段巡逻路。'
  });

  var STAMP_LINES = Object.freeze([
    '已抓获 · 赏金入账',
    '结案。警长盖章。',
    '通缉令作废，麻烦解除。',
    '抓到了！小镇平安 +1',
    '归档完成，今晚睡个好觉。'
  ]);

  var EMPTY_BOARD_LINES = Object.freeze([
    '悬赏榜空了。小镇今天天下太平，警长请你喝杯水。',
    '一个通缉犯都没有啦！我可以去酒馆吃饼干了吗？'
  ]);

  var OFFLINE_REPORT_BODIES = Object.freeze({
    short: Object.freeze([
      '你离开这会儿，镇上一切平静。我顺着主街转了两圈，攒下几枚巡逻赏星，先替你收在抽屉里。',
      '短班巡逻结束，风不大，橘子在窗台打了个盹。这几枚星星是你不在时挣的，回来了就拿去。'
    ]),
    medium: Object.freeze([
      '半天没见，镇口到水塔我都替你盯牢了。酒馆和驿站都没出岔子，顺手把巡逻赏星理好放在桌上。',
      '你忙的这几个钟头，我和橘子轮流守着警长办公室。通缉令一张没飞，赏星按例记在你账上。'
    ]),
    long: Object.freeze([
      '睡饱了还是忙完了？你不在的这段时间，小镇稳稳当当过了好几轮钟点。满额的离线巡逻赏星都在这儿，欢迎回镇，搭档。',
      '风吹过屋檐一整夜，灯我一直留着。镇子安然无恙，离线巡逻攒下的赏星全封在信里了，不急，歇口气再看。'
    ])
  });

  var WEEKLY_PARCEL_BODY = '镇上凑了点补给寄到警长办公室，说是给坚持巡逻一周的老搭档。拆开收好，别客气。';

  // Lookup indices (null-prototype maps to prevent prototype lookups)
  var FOOD_BY_ID = Object.create(null);
  for (var fi = 0; fi < FOOD_CATALOG.length; fi++) {
    FOOD_BY_ID[FOOD_CATALOG[fi].id] = FOOD_CATALOG[fi];
  }

  var ACCESSORY_BY_ID = Object.create(null);
  for (var ai = 0; ai < ACCESSORY_CATALOG.length; ai++) {
    ACCESSORY_BY_ID[ACCESSORY_CATALOG[ai].id] = ACCESSORY_CATALOG[ai];
  }

  var BADGE_BY_ID = Object.create(null);
  for (var bi = 0; bi < BADGES.length; bi++) {
    BADGE_BY_ID[BADGES[bi].id] = BADGES[bi];
  }

  var POSTCARD_BY_ID = Object.create(null);
  for (var pi = 0; pi < POSTCARDS.length; pi++) {
    POSTCARD_BY_ID[POSTCARDS[pi].id] = POSTCARDS[pi];
  }

  var WEARABLE_SLOTS = ['hat', 'scarf', 'badge', 'prop'];
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  var VALID_MAIL_TYPES = Object.freeze({ daily_letter: true, parcel: true, offline_report: true });

  return {
    BOND_LEVELS: BOND_LEVELS,
    BOUNTY_TIERS: BOUNTY_TIERS,
    FOOD_CATALOG: FOOD_CATALOG,
    ACCESSORY_CATALOG: ACCESSORY_CATALOG,
    BADGES: BADGES,
    DAILY_LETTERS: DAILY_LETTERS,
    POSTCARDS: POSTCARDS,
    THANKS_POSTCARD: THANKS_POSTCARD,
    STAMP_LINES: STAMP_LINES,
    EMPTY_BOARD_LINES: EMPTY_BOARD_LINES,
    OFFLINE_REPORT_BODIES: OFFLINE_REPORT_BODIES,
    WEEKLY_PARCEL_BODY: WEEKLY_PARCEL_BODY,
    FOOD_BY_ID: FOOD_BY_ID,
    ACCESSORY_BY_ID: ACCESSORY_BY_ID,
    BADGE_BY_ID: BADGE_BY_ID,
    POSTCARD_BY_ID: POSTCARD_BY_ID,
    WEARABLE_SLOTS: WEARABLE_SLOTS,
    DATE_RE: DATE_RE,
    VALID_MAIL_TYPES: VALID_MAIL_TYPES
  };
});
