// season-dialogue.js — R9 seasonal / holiday / night-patrol dialogue pools
// (pure data). Same three voices as dialogue-pools.js: tuanzi (sheriff red
// panda), juzi (deputy orange cat), neutral (imported-PNG fallback, never
// borrows a named character's lines). The host merges these scenes into the
// R3 dialogue packs at boot; behavior conditions live in behaviors-base.js
// (env.season / env.holiday / env.weather) and the once-a-day holiday
// greeting in the host. Lines stay short (<= 28 chars) and punishment-free.
(function (root) {
  'use strict';

  // scene -> { tuanzi: [...], juzi: [...], neutral: [...] }
  var SCENES = {
    season_spring: {
      tuanzi: ['花瓣落在帽檐上，像盖了个章。', '春风一吹，镇口的旗都精神了。', '这季节适合巡逻，脚步都轻。'],
      juzi: ['花瓣！我能追着它跑一圈吗？', '春天有好闻的味道，喵。', '晒太阳的好日子，尾巴先醒了。'],
      neutral: ['春天到了，风很轻。', '花瓣飘下来了。']
    },
    season_summer: {
      tuanzi: ['日头毒，巡逻改走阴凉道。', '萤火虫是小镇的夜班灯。', '夏天的水壶得灌满，记住了。'],
      juzi: ['热到想摊成一张猫饼。', '萤火虫在跟我眨眼睛！', '冰镇西瓜，警长请客吗？'],
      neutral: ['夏天有点热，记得喝水。', '夜里有萤火虫。']
    },
    season_autumn: {
      tuanzi: ['落叶铺路，踩上去沙沙响。', '秋天适合囤粮，仓库查过了。', '风里有烤红薯的味道。'],
      juzi: ['叶子掉下来，我扑！', '秋天的太阳最适合打盹。', '落叶堆软软的，想滚一圈。'],
      neutral: ['叶子变黄了。', '秋风有点凉。']
    },
    season_winter: {
      tuanzi: ['雪天巡逻，靴子得防滑。', '围巾系紧，夜巡不怕冷。', '雪落在警徽上，亮晶晶的。'],
      juzi: ['爪子踩雪，冰冰凉凉！', '冬天就想窝在暖和地方。', '雪花落在鼻尖，化了。'],
      neutral: ['下雪了，注意保暖。', '冬天到了。']
    },
    night_patrol: {
      tuanzi: ['夜巡开始，马灯我提着。', '星星都上班了，我也值班。', '夜里安静，正好想事情。'],
      juzi: ['夜里眼睛亮亮的，是我。', '马灯的光圈里最暖和。', '星星数到一半，又乱了。'],
      neutral: ['夜深了，星星出来了。', '马灯亮着，不怕黑。']
    },
    weather_snow: {
      tuanzi: ['雪下大了，脚印一串串的。', '这种天，热茶比赏金重要。'],
      juzi: ['雪球！我先攒一个。', '白茫茫的，像奶油蛋糕。'],
      neutral: ['雪下得不小。']
    },
    weather_cloud: {
      tuanzi: ['云压得低，镇子像盖了被子。', '阴天巡逻，不晒，挺好。'],
      juzi: ['太阳躲起来了，我也想躲。', '云朵软软的，想踩一脚。'],
      neutral: ['今天多云。']
    },
    holiday_new_year: {
      tuanzi: ['新年好！今年小镇也平安。', '元旦巡逻第一圈，精神！', '新的一年，赏金榜重新开张。'],
      juzi: ['新年快乐！有好吃的吗？', '今年也要一起晒太阳。', '元旦的太阳，圆圆的。'],
      neutral: ['新年快乐。', '新的一年开始了。']
    },
    holiday_spring_festival_eve: {
      tuanzi: ['除夕夜，灯笼都挂起来了。', '年夜饭的香味飘满镇子。', '今晚守岁，马灯不熄。'],
      juzi: ['除夕有饺子吗？有鱼吗？', '灯笼红红的，好喜庆。', '守岁守岁，我不困……喵。'],
      neutral: ['除夕快乐。', '今晚灯火很暖。']
    },
    holiday_spring_festival: {
      tuanzi: ['春节好！给镇民拜个年。', '红灯笼下巡逻，喜气洋洋。', '新春第一天，万事顺遂。'],
      juzi: ['新年好！红包拿来，喵。', '春节的鞭炮声好热闹。', '今年也要吃好睡好。'],
      neutral: ['春节快乐。', '新春吉祥。']
    },
    holiday_valentine: {
      tuanzi: ['情人节，玫瑰别在帽檐上。', '今天镇子里的风都是甜的。', '心意这东西，藏不住的。'],
      juzi: ['玫瑰香香的，想蹭一下。', '巧克力分我一块嘛。', '今天大家都笑眯眯的。'],
      neutral: ['情人节快乐。', '今天有玫瑰。']
    },
    holiday_labor_day: {
      tuanzi: ['劳动节，巡逻的也光荣。', '干活的人最值得敬礼。', '今天旗子插得格外直。'],
      juzi: ['劳动最光荣，晒太阳也算吗？', '给勤劳的你点个赞，喵。', '休息也是劳动的一部分。'],
      neutral: ['劳动节快乐。', '辛苦啦。']
    },
    holiday_children_day: {
      tuanzi: ['儿童节，风车转起来了。', '今天允许镇上大声笑。', '童心这东西，我也有。'],
      juzi: ['风车！我要追着它转。', '儿童节有糖吃吗？', '今天我也是小朋友。'],
      neutral: ['儿童节快乐。', '风车转得真快。']
    },
    holiday_mid_autumn: {
      tuanzi: ['中秋月圆，巡逻都亮堂。', '月饼分好了，一人一半。', '月亮升起来，镇子安静了。'],
      juzi: ['月饼！蛋黄的归我。', '月亮圆圆的，像大饼。', '今晚一起看月亮吧。'],
      neutral: ['中秋快乐。', '月亮很圆。']
    },
    holiday_halloween: {
      tuanzi: ['万圣节，南瓜灯站岗。', '不给糖就捣蛋？我先巡逻。', '今晚的影子都长了耳朵。'],
      juzi: ['南瓜灯的脸好搞笑。', '糖果！我闻到糖果了。', '喵呜——吓到你了吗？'],
      neutral: ['万圣节快乐。', '南瓜灯亮了。']
    },
    holiday_christmas_eve: {
      tuanzi: ['平安夜，小松树挂满星星。', '今晚的马灯格外暖。', '平安夜，愿你睡个好觉。'],
      juzi: ['平安夜有苹果吗？', '松树上亮晶晶的。', '今晚早点睡，等礼物。'],
      neutral: ['平安夜快乐。', '愿你平安。']
    },
    holiday_christmas: {
      tuanzi: ['圣诞快乐！礼物在松树下。', '红帽子配警徽，还挺搭。', '今天镇子像个雪花球。'],
      juzi: ['圣诞快乐！拆礼物啦。', '铃铛响，驯鹿来了吗？', '袜子挂好了，等糖果。'],
      neutral: ['圣诞快乐。', '礼物在树下。']
    },
    holiday_new_year_eve: {
      tuanzi: ['跨年夜，倒计时我来喊。', '今年最后一圈巡逻。', '烟花升起来的时候许个愿。'],
      juzi: ['跨年啦！烟花好漂亮。', '今年的最后一块小鱼干。', '明年也要在一起，喵。'],
      neutral: ['跨年快乐。', '一起迎接新年。']
    }
  };

  var PREFIX = { tuanzi: 'tz', juzi: 'jz', neutral: 'nt' };
  var packs = {};
  Object.keys(PREFIX).forEach(function (voice) {
    var scenes = {};
    Object.keys(SCENES).forEach(function (scene) {
      var lines = SCENES[scene][voice] || [];
      scenes[scene] = lines.map(function (text, i) {
        return {
          id: PREFIX[voice] + '_' + scene + '_' + (i + 1),
          text: text,
          dailyCap: scene.indexOf('holiday_') === 0 ? 3 : 2
        };
      });
    });
    packs[voice] = { schemaVersion: '1.0', petId: voice, scenes: scenes };
  });

  var data = { schemaVersion: '1.0', packs: packs };
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.seasonDialogue = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
