// dialogue-pools.js — R3 data-driven dialogue pools (pure data, no logic).
//
// Voices: tuanzi = sheriff red panda (cowboy-panda), juzi = deputy orange
// cat (pixel-cat), neutral = imported-PNG fallback voice (never borrows a
// named character's lines, so a custom pet does not break character).
// Core pool: 16 scenes x 2 voices x 6 lines = 192 lines, plus merged
// town copy-pack lines (weight 160, they win ties) and split scenes
// (stare / water_remind / water_done / sedentary) so a line can never
// fire in the wrong sub-situation. Line conditions are declarative DSL
// (engine/condition-dsl.js); dailyCap is per line per local day.
// Character lines:{greeting,chat,focus,petted,eat,nap,wake} remain the
// final fallback in the host when a pool is missing or exhausted.
(function (root) {
  'use strict';
  var data = {
 "schemaVersion": "1.0",
 "packs": {
  "tuanzi": {
   "schemaVersion": "1.0",
   "petId": "tuanzi",
   "scenes": {
    "idle_chatter": [
     {
      "id": "tz_idle_01",
      "text": "镇口风滚草又滚过三团。",
      "dailyCap": 2
     },
     {
      "id": "tz_idle_02",
      "text": "帽檐沾灰了，掸两下。",
      "dailyCap": 2
     },
     {
      "id": "tz_idle_03",
      "text": "警徽擦得够亮，能照出鼻尖。",
      "dailyCap": 2,
      "conditions": {
       "field": "pet.mood",
       "op": "gte",
       "value": 50
      }
     },
     {
      "id": "tz_idle_04",
      "text": "屏幕边角视野不错，适合放哨。",
      "dailyCap": 2,
      "conditions": {
       "field": "pet.edge",
       "op": "neq",
       "value": "none"
      }
     },
     {
      "id": "tz_idle_06",
      "text": "橘子又把饼干渣掉我靴子里了。",
      "dailyCap": 1
     }
    ],
    "stare": [
     {
      "id": "tz_idle_05",
      "text": "盯我这么久，查户口呢？",
      "dailyCap": 2
     }
    ],
    "morning_early": [
     {
      "id": "tz_am_01",
      "text": "早，镇门刚开，露水还湿着。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     },
     {
      "id": "tz_am_02",
      "text": "太阳刚爬过仙人掌，轮到我值班。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        6,
        7
       ]
      }
     },
     {
      "id": "tz_am_03",
      "text": "马靴系紧了，今天慢慢来。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     },
     {
      "id": "tz_am_04",
      "text": "咖啡壶刚冒烟，早安，伙计。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        7,
        8
       ]
      }
     },
     {
      "id": "tz_am_05",
      "text": "清晨风凉，警局屋顶挺安静。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     },
     {
      "id": "tz_am_06",
      "text": "今天头一班巡逻，镇上平安。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     }
    ],
    "afternoon": [
     {
      "id": "tz_pm_01",
      "text": "午后日头晒得木廊吱呀响。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "afternoon"
      }
     },
     {
      "id": "tz_pm_02",
      "text": "这会儿风都懒得刮，适合眯两眼。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        13,
        14
       ]
      }
     },
     {
      "id": "tz_pm_03",
      "text": "仙人掌影儿斜了一半，下午了。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        15,
        16
       ]
      }
     },
     {
      "id": "tz_pm_04",
      "text": "帽檐压低两寸，挡挡午后的光。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "afternoon"
      }
     },
     {
      "id": "tz_pm_05",
      "text": "下午茶时间，水壶还温着。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        15,
        16
       ]
      }
     },
     {
      "id": "tz_pm_06",
      "text": "困了就眨眨眼，我替你看着镇口。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "afternoon"
      }
     }
    ],
    "dusk": [
     {
      "id": "tz_dk_01",
      "text": "天边烧成落日橙了，该收缰绳咯。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     },
     {
      "id": "tz_dk_02",
      "text": "酒馆招牌亮灯，今天辛苦，伙计。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        18,
        19
       ]
      }
     },
     {
      "id": "tz_dk_03",
      "text": "夕阳拉得影子老长，像个大个子警长。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     },
     {
      "id": "tz_dk_04",
      "text": "晚风起来了，把热气吹散不少。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     },
     {
      "id": "tz_dk_05",
      "text": "镇上铁匠铺收工了，你也别太赶。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        17,
        18
       ]
      }
     },
     {
      "id": "tz_dk_06",
      "text": "口琴拿出来了，等会吹半首收工曲。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        18,
        19
       ]
      }
     }
    ],
    "late_night": [
     {
      "id": "tz_ln_01",
      "text": "夜巡开始，灯还亮着，我就在这。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "tz_ln_02",
      "text": "篝火压低了，风声挺轻。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "tz_ln_03",
      "text": "星星今晚比昨晚亮两颗。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "in",
       "value": [
        23,
        0,
        1
       ]
      }
     },
     {
      "id": "tz_ln_04",
      "text": "小镇全睡了，咱俩守着这一格亮光。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "in",
       "value": [
        0,
        1,
        2,
        3
       ]
      }
     },
     {
      "id": "tz_ln_05",
      "text": "门闩插好了，你忙你的，我打会儿盹。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "tz_ln_06",
      "text": "凌晨的风最清，热茶还剩半杯。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "in",
       "value": [
        2,
        3,
        4,
        5
       ]
      }
     },
     {
      "id": "tz_morty_late_night_1",
      "text": "马灯点上了。夜深了，小镇陪你，但别太久。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "tz_morty_late_night_2",
      "text": "星星都出来了。最后一趟巡逻，慢慢来。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "tz_morty_late_night_3",
      "text": "夜里的小镇很安静。你的键盘声，我听得见。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     }
    ],
    "monday": [
     {
      "id": "tz_mon_01",
      "text": "周一，靴子先迈左脚，稳着走。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "tz_mon_02",
      "text": "镇上周一都慢半拍，不急。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 1
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          8,
          12
         ]
        }
       ]
      }
     },
     {
      "id": "tz_mon_03",
      "text": "新一周通缉令空白，好兆头。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "tz_mon_04",
      "text": "周一第一杯水先喝上，别的慢说。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 1
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          8,
          11
         ]
        }
       ]
      }
     },
     {
      "id": "tz_mon_05",
      "text": "马鞍刚热身，今天先干顺手的活。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "tz_mon_06",
      "text": "周一傍晚最难熬，快扛过去了。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 1
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          16,
          19
         ]
        }
       ]
      }
     },
     {
      "id": "tz_morty_monday_1",
      "text": "周一开市。帽子戴正，新的一周，咱们慢慢来。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "tz_morty_monday_2",
      "text": "小镇醒了。先巡逻一小圈，热热身。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "tz_morty_monday_3",
      "text": "新的一周，通缉令上见。别怕，一张一张撕。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     }
    ],
    "friday": [
     {
      "id": "tz_fri_01",
      "text": "周五了，酒馆里肯定已经调好琴。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 5
      }
     },
     {
      "id": "tz_fri_02",
      "text": "马儿都知道今天是周五，步子轻快。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 5
      }
     },
     {
      "id": "tz_fri_03",
      "text": "收尾活清一清，周末就能放心撒欢。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          14,
          18
         ]
        }
       ]
      }
     },
     {
      "id": "tz_fri_04",
      "text": "周五下午，连仙人掌都显得顺眼。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          13,
          17
         ]
        }
       ]
      }
     },
     {
      "id": "tz_fri_05",
      "text": "本周巡逻快收官，干得漂亮，伙计。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          16,
          20
         ]
        }
       ]
      }
     },
     {
      "id": "tz_fri_06",
      "text": "周五晚风带甜味，今晚早点歇。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "gte",
         "value": 18
        }
       ]
      }
     }
    ],
    "focus_companion": [
     {
      "id": "tz_fc_01",
      "text": "专心干你的，镇口交给我守着。",
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "tz_fc_02",
      "text": "沙漏翻好了，我不出声，就在边上。",
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "tz_fc_03",
      "text": "压低帽檐，进入静默巡逻。",
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "tz_fc_04",
      "text": "过半了，节奏挺稳。",
      "dailyCap": 2,
      "conditions": {
       "all": [
        {
         "field": "mode.focus",
         "op": "eq",
         "value": true
        },
        {
         "field": "event.focusElapsedMin",
         "op": "gte",
         "value": 15
        }
       ]
      }
     },
     {
      "id": "tz_fc_05",
      "text": "杂念赶出门外了，接着写。",
      "dailyCap": 2,
      "conditions": {
       "all": [
        {
         "field": "mode.focus",
         "op": "eq",
         "value": true
        },
        {
         "field": "event.focusElapsedMin",
         "op": "gte",
         "value": 15
        }
       ]
      }
     },
     {
      "id": "tz_fc_06",
      "text": "我在擦警徽，不吵你。",
      "dailyCap": 2,
      "conditions": {
       "field": "mode.focus",
       "op": "eq",
       "value": true
      }
     },
     {
      "id": "tz_morty_focus_companion_1",
      "text": "帽子戴好，出发巡逻。这段时间，小镇交给我。",
      "weight": 160,
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "tz_morty_focus_companion_2",
      "text": "计时开始。谁也别想在我的眼皮底下溜号。",
      "weight": 160,
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "tz_morty_focus_companion_3",
      "text": "走，橘子，巡逻去。你负责可爱，我负责盯梢。",
      "weight": 160,
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "tz_morty_focus_companion_4",
      "text": "这一趟巡逻，咱们慢慢走，稳稳到。",
      "weight": 160,
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     }
    ],
    "focus_end": [
     {
      "id": "tz_fe_01",
      "text": "沙漏见底了，松松肩膀，伙计。",
      "dailyCap": 2
     },
     {
      "id": "tz_fe_02",
      "text": "这一班跑得利落，歇五分钟。",
      "dailyCap": 2
     },
     {
      "id": "tz_fe_03",
      "text": "叮，收枪入套，看看远处。",
      "dailyCap": 2
     },
     {
      "id": "tz_fe_04",
      "text": "稳扎稳打拿下一段，喝口水。",
      "dailyCap": 2
     },
     {
      "id": "tz_fe_05",
      "text": "警徽记你一功，先喘口气。",
      "dailyCap": 2
     },
     {
      "id": "tz_fe_06",
      "text": "长段专注收工，这局漂亮。",
      "dailyCap": 2,
      "conditions": {
       "field": "event.durationMin",
       "op": "gte",
       "value": 25
      }
     },
     {
      "id": "tz_morty_focus_end_1",
      "text": "巡逻结束，小镇平安。盖章。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_focus_end_2",
      "text": "干得漂亮，搭档。赏金入账。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_focus_end_3",
      "text": "这一趟走得稳。歇会儿，马也得喝水。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_focus_end_4",
      "text": "收工。帽子摘下来透透气，你也一样。",
      "weight": 160,
      "dailyCap": 2
     }
    ],
    "water_remind": [
     {
      "id": "tz_wt_01",
      "text": "荒漠风干，抬手抿一口水。",
      "dailyCap": 2
     },
     {
      "id": "tz_wt_02",
      "text": "水壶递你手边了，润润嗓子。",
      "dailyCap": 2
     },
     {
      "id": "tz_wt_03",
      "text": "仙人掌都存着水，咱也续一口。",
      "dailyCap": 2
     },
     {
      "id": "tz_morty_water_remind_1",
      "text": "酒馆时间。干杯——这一杯是水，算我的。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_water_remind_2",
      "text": "喉咙冒烟了吧？小镇的水井可不等人。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_water_remind_3",
      "text": "补给一下。牛仔的命，一半是水给的。",
      "weight": 160,
      "dailyCap": 2
     }
    ],
    "water_done": [
     {
      "id": "tz_wt_04",
      "text": "干脆，补水完成。",
      "dailyCap": 2
     },
     {
      "id": "tz_wt_05",
      "text": "咕咚一声，精气神回来了。",
      "dailyCap": 2
     },
     {
      "id": "tz_wt_06",
      "text": "记账本画一笔，水壶满电。",
      "dailyCap": 2,
      "conditions": {
       "field": "event.waterCount",
       "op": "gte",
       "value": 3
      }
     }
    ],
    "todo_done": [
     {
      "id": "tz_td_01",
      "text": "划掉一条，手脚麻利。",
      "dailyCap": 2
     },
     {
      "id": "tz_td_02",
      "text": "赏金榜又清了一张。",
      "dailyCap": 2
     },
     {
      "id": "tz_td_03",
      "text": "火漆章盖上，这件落袋为安。",
      "dailyCap": 2
     },
     {
      "id": "tz_td_04",
      "text": "少一桩心事，担子轻二两。",
      "dailyCap": 2
     },
     {
      "id": "tz_td_05",
      "text": "今天第三件拿下，稳得很。",
      "dailyCap": 2,
      "conditions": {
       "field": "event.todoDoneToday",
       "op": "gte",
       "value": 3
      }
     },
     {
      "id": "tz_td_06",
      "text": "干脆利落，像西部快枪手。",
      "dailyCap": 2
     },
     {
      "id": "tz_morty_todo_done_1",
      "text": "通缉令撕了。又一个麻烦被你解决了。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_todo_done_2",
      "text": "悬赏到手。榜上又干净了一点。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_todo_done_3",
      "text": "干脆利落。这手法，西部第一。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_todo_done_4",
      "text": "这一张，归档。小镇今晚能睡个好觉了。",
      "weight": 160,
      "dailyCap": 2
     }
    ],
    "react_pet": [
     {
      "id": "tz_pt_01",
      "text": "嗯……帽子稍微歪了点，别停。",
      "dailyCap": 2
     },
     {
      "id": "tz_pt_02",
      "text": "警长偶尔也吃这一套。",
      "dailyCap": 2
     },
     {
      "id": "tz_pt_03",
      "text": "手挺暖，耳朵都热了。",
      "dailyCap": 2
     },
     {
      "id": "tz_pt_04",
      "text": "轻点揉，毛炸了没威严。",
      "dailyCap": 2
     },
     {
      "id": "tz_pt_05",
      "text": "行吧，准你再摸三秒。",
      "dailyCap": 2
     },
     {
      "id": "tz_pt_06",
      "text": "呼……这比晒太阳还舒坦。",
      "dailyCap": 2,
      "conditions": {
       "field": "pet.mood",
       "op": "gte",
       "value": 60
      }
     }
    ],
    "react_poke": [
     {
      "id": "tz_pk_01",
      "text": "干嘛，巡逻呢。",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        1,
        2
       ]
      }
     },
     {
      "id": "tz_pk_02",
      "text": "别戳警徽，刚擦的。",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        1,
        2
       ]
      }
     },
     {
      "id": "tz_pk_03",
      "text": "痒，说正事。",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        1,
        2
       ]
      }
     },
     {
      "id": "tz_pk_04",
      "text": "喂，连戳三下要开罚单了啊。",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        3,
        5
       ]
      }
     },
     {
      "id": "tz_pk_05",
      "text": "当我软柿子呢？往边上闪了啊。",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "gte",
       "value": 4
      }
     },
     {
      "id": "tz_pk_06",
      "text": "停手，再戳我把你鼠标叼走。",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "gte",
       "value": 6
      }
     }
    ],
    "react_pickup": [
     {
      "id": "tz_pu_01",
      "text": "喂，抓领口可以，别碰帽子。",
      "dailyCap": 2
     },
     {
      "id": "tz_pu_02",
      "text": "悬空了，要挪我去哪放哨？",
      "dailyCap": 2
     },
     {
      "id": "tz_pu_03",
      "text": "稳着点拎，靴子在半空晃呢。",
      "dailyCap": 2
     },
     {
      "id": "tz_pu_04",
      "text": "高处风大，视野倒是挺广。",
      "dailyCap": 2
     },
     {
      "id": "tz_pu_05",
      "text": "警长不要面子的吗……快放我落地。",
      "dailyCap": 2
     },
     {
      "id": "tz_pu_06",
      "text": "换个视野宽的地儿也行。",
      "dailyCap": 2
     }
    ],
    "weather_rain": [
     {
      "id": "tz_rn_01",
      "text": "荒漠难得落雨，泥土味挺好闻。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "tz_rn_02",
      "text": "雨敲木檐嗒嗒响，适合屋里待着。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "tz_rn_03",
      "text": "外头湿滑，今天取消长途巡逻。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "tz_rn_04",
      "text": "仙人掌喝饱了，我也烤烤火。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "tz_rn_05",
      "text": "斗篷挂门后了，雨天做事挺静。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "tz_rn_06",
      "text": "下雨天不用赶马，慢半拍正好。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     }
    ],
    "reunion_away": [
     {
      "id": "tz_re_01",
      "text": "回来啦，帽子还给你留着位置。",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 18
      }
     },
     {
      "id": "tz_re_02",
      "text": "镇上一切照旧，坐下歇会。",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 18
      }
     },
     {
      "id": "tz_re_03",
      "text": "前阵子挺忙吧，热茶重新煮上了。",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 24
      }
     },
     {
      "id": "tz_re_04",
      "text": "好些天没见，马鞍我都给你擦净了。",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 72
      }
     },
     {
      "id": "tz_re_05",
      "text": "什么时候回来，镇门都开着。",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 48
      }
     },
     {
      "id": "tz_re_06",
      "text": "哟，老伙计归队，今天怎么安排？",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 24
      }
     }
    ],
    "sedentary": [
     {
      "id": "tz_morty_sedentary_1",
      "text": "坐太久了，搭档。起来走两步，马都比你活动得多。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_sedentary_2",
      "text": "巡逻暂停。活动活动筋骨，小镇不会跑。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "tz_morty_sedentary_3",
      "text": "站起来看看窗外。西部的大太阳，值得看一眼。",
      "weight": 160,
      "dailyCap": 2
     }
    ]
   }
  },
  "juzi": {
   "schemaVersion": "1.0",
   "petId": "juzi",
   "scenes": {
    "idle_chatter": [
     {
      "id": "jz_idle_01",
      "text": "闻到烤饼干味没？肯定是我做梦。",
      "dailyCap": 2
     },
     {
      "id": "jz_idle_02",
      "text": "警长背影真稳，我趁机偷块酥饼。",
      "dailyCap": 2
     },
     {
      "id": "jz_idle_03",
      "text": "这根风滚草跑得比我尾巴还快。",
      "dailyCap": 2
     },
     {
      "id": "jz_idle_04",
      "text": "窗边风大，帮我按住警帽别飞了！",
      "dailyCap": 2,
      "conditions": {
       "field": "pet.edge",
       "op": "neq",
       "value": "none"
      }
     },
     {
      "id": "jz_idle_06",
      "text": "巡逻真累猫，歇三分钟不过分吧。",
      "dailyCap": 2,
      "conditions": {
       "field": "pet.energy",
       "op": "lte",
       "value": 60
      }
     }
    ],
    "stare": [
     {
      "id": "jz_idle_05",
      "text": "一直看我干嘛，我脸上有饼干渣？",
      "dailyCap": 2
     }
    ],
    "morning_early": [
     {
      "id": "jz_am_01",
      "text": "早安早安！早餐烤吐司分我边角！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     },
     {
      "id": "jz_am_02",
      "text": "团子还没戴好帽子，我先替他打招呼。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        6,
        7
       ]
      }
     },
     {
      "id": "jz_am_03",
      "text": "太阳晒到胡须了，好暖和呀。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     },
     {
      "id": "jz_am_04",
      "text": "刚醒脑子还糊着？我肉垫给你按按。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        6,
        8
       ]
      }
     },
     {
      "id": "jz_am_05",
      "text": "早起的小猫有黄油曲奇吃！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dawn"
      }
     },
     {
      "id": "jz_am_06",
      "text": "警铃没响，今天准是个好天。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        7,
        8
       ]
      }
     }
    ],
    "afternoon": [
     {
      "id": "jz_pm_01",
      "text": "午后太阳一晒，我整只猫都快化啦。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "afternoon"
      }
     },
     {
      "id": "jz_pm_02",
      "text": "三点啦！按镇规该拆一包小饼干！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "eq",
       "value": 15
      }
     },
     {
      "id": "jz_pm_03",
      "text": "眼皮打架中……别告诉团子我在偷懒。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        13,
        14
       ]
      }
     },
     {
      "id": "jz_pm_04",
      "text": "下午的光斑滚到屏幕角，我想扑！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "afternoon"
      }
     },
     {
      "id": "jz_pm_05",
      "text": "伸个大懒腰，尾巴尖都拉直咯。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "afternoon"
      }
     },
     {
      "id": "jz_pm_06",
      "text": "听说下午发呆五分钟，灵感会自己跑来。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        14,
        16
       ]
      }
     }
    ],
    "dusk": [
     {
      "id": "jz_dk_01",
      "text": "晚霞跟我毛色一模一样！超帅吧！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     },
     {
      "id": "jz_dk_02",
      "text": "闻到晚饭香味了，今晚吃什么好呀？",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "between",
       "value": [
        17,
        19
       ]
      }
     },
     {
      "id": "jz_dk_03",
      "text": "叮咚，下班小火车快进站啦！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "eq",
       "value": 18
      }
     },
     {
      "id": "jz_dk_04",
      "text": "太阳掉山后头了，我陪你收尾。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     },
     {
      "id": "jz_dk_05",
      "text": "团子在看夕阳装深沉，我在数晚归的鸟。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     },
     {
      "id": "jz_dk_06",
      "text": "黄昏风软乎乎的，适合去买热红薯。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "dusk"
      }
     }
    ],
    "late_night": [
     {
      "id": "jz_ln_01",
      "text": "嘘……夜猫子副警长上线陪你啦。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "jz_ln_02",
      "text": "这么晚还不睡，是不是在偷偷变厉害？",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "in",
       "value": [
        23,
        0,
        1
       ]
      }
     },
     {
      "id": "jz_ln_03",
      "text": "我把声音调最小，就在角落团成球。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "jz_ln_04",
      "text": "深夜加餐的话，小鱼干可以分你一半。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "in",
       "value": [
        23,
        0,
        1,
        2
       ]
      }
     },
     {
      "id": "jz_ln_05",
      "text": "外头黑漆漆的，有我这团橘光照着呢。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "jz_ln_06",
      "text": "哈欠……等你关灯我再收尾巴。",
      "dailyCap": 1,
      "conditions": {
       "field": "time.hour",
       "op": "in",
       "value": [
        1,
        2,
        3,
        4
       ]
      }
     },
     {
      "id": "jz_morty_late_night_1",
      "text": "哈欠……我先眯一会儿，你好了叫我。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     },
     {
      "id": "jz_morty_late_night_2",
      "text": "警长说熬夜要扣赏金。我替你求情了，扣我的。",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.period",
       "op": "eq",
       "value": "late_night"
      }
     }
    ],
    "monday": [
     {
      "id": "jz_mon_01",
      "text": "又是周一！谁把周末藏床底下了？",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "jz_mon_02",
      "text": "周一特供：双倍蹭蹭，不收饼干费！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "jz_mon_03",
      "text": "周一上午算开机预热，慢一点很正常！",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 1
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          8,
          12
         ]
        }
       ]
      }
     },
     {
      "id": "jz_mon_04",
      "text": "我帮你在键盘旁放哨，赶走周一困虫！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "jz_mon_05",
      "text": "才周一我就开始想周五的炸鱼了。",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 1
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          13,
          18
         ]
        }
       ]
      }
     },
     {
      "id": "jz_mon_06",
      "text": "熬过周一，这周就少掉最硬那块骨头！",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 1
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          16,
          20
         ]
        }
       ]
      }
     },
     {
      "id": "jz_morty_monday_1",
      "text": "早呀早呀！我把太阳叫起来了，不信你看！",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     },
     {
      "id": "jz_morty_monday_2",
      "text": "周一不可怕，可怕的是没吃早饭。你吃了吗？",
      "weight": 160,
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 1
      }
     }
    ],
    "friday": [
     {
      "id": "jz_fri_01",
      "text": "周五万岁！尾巴自动摇成螺旋桨！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 5
      }
     },
     {
      "id": "jz_fri_02",
      "text": "今天空气里都是放假的味道！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 5
      }
     },
     {
      "id": "jz_fri_03",
      "text": "周五下午的时间走得特别慢，我帮你催！",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          14,
          17
         ]
        }
       ]
      }
     },
     {
      "id": "jz_fri_04",
      "text": "周末打算干嘛？先给我留一块晒太阳的地！",
      "dailyCap": 1,
      "conditions": {
       "field": "time.weekday",
       "op": "eq",
       "value": 5
      }
     },
     {
      "id": "jz_fri_05",
      "text": "警长，周五晚上能破例多吃两块饼干吗？",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "gte",
         "value": 17
        }
       ]
      }
     },
     {
      "id": "jz_fri_06",
      "text": "冲完最后一段，周末大草原在招手！",
      "dailyCap": 1,
      "conditions": {
       "all": [
        {
         "field": "time.weekday",
         "op": "eq",
         "value": 5
        },
        {
         "field": "time.hour",
         "op": "between",
         "value": [
          15,
          19
         ]
        }
       ]
      }
     }
    ],
    "focus_companion": [
     {
      "id": "jz_fc_01",
      "text": "嘴巴拉上拉链！专注模式启动！",
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "jz_fc_02",
      "text": "沙漏转起来啦，我抱着饼干静静看你！",
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "jz_fc_03",
      "text": "放心，这局我连呼噜声都关静音！",
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     },
     {
      "id": "jz_fc_04",
      "text": "偷偷给你竖个肉垫大拇指，继续！",
      "dailyCap": 2,
      "conditions": {
       "all": [
        {
         "field": "mode.focus",
         "op": "eq",
         "value": true
        },
        {
         "field": "event.focusElapsedMin",
         "op": "gte",
         "value": 15
        }
       ]
      }
     },
     {
      "id": "jz_fc_05",
      "text": "已经稳稳跑过一半啦，悄悄鼓掌！",
      "dailyCap": 2,
      "conditions": {
       "all": [
        {
         "field": "mode.focus",
         "op": "eq",
         "value": true
        },
        {
         "field": "event.focusElapsedMin",
         "op": "gte",
         "value": 15
        }
       ]
      }
     },
     {
      "id": "jz_fc_06",
      "text": "乖乖蹲好当镇纸，绝不捣乱。",
      "dailyCap": 2,
      "conditions": {
       "field": "mode.focus",
       "op": "eq",
       "value": true
      }
     },
     {
      "id": "jz_morty_focus_companion_1",
      "text": "警长出发啦！我、我先去酒馆占个座……",
      "weight": 160,
      "dailyCap": 2,
      "conditions": {
       "field": "event.focusElapsedMin",
       "op": "lt",
       "value": 1
      }
     }
    ],
    "focus_end": [
     {
      "id": "jz_fe_01",
      "text": "叮铃铃！解禁啦，快伸个大懒腰！",
      "dailyCap": 2
     },
     {
      "id": "jz_fe_02",
      "text": "我憋住没插话！咱俩都超厉害！",
      "dailyCap": 2
     },
     {
      "id": "jz_fe_03",
      "text": "专注通关！奖励自己站起来晃两圈！",
      "dailyCap": 2
     },
     {
      "id": "jz_fe_04",
      "text": "刚那阵子你超帅，像西部神枪手！",
      "dailyCap": 2
     },
     {
      "id": "jz_fe_05",
      "text": "沙漏空咯，要不要来块曲奇庆祝？",
      "dailyCap": 2
     },
     {
      "id": "jz_fe_06",
      "text": "满局拿下！我给你盖个猫爪小红章！",
      "dailyCap": 2,
      "conditions": {
       "field": "event.durationMin",
       "op": "gte",
       "value": 25
      }
     },
     {
      "id": "jz_morty_focus_end_1",
      "text": "回来啦回来啦！我数了，你一分钟都没偷懒！",
      "weight": 160,
      "dailyCap": 2
     }
    ],
    "water_remind": [
     {
      "id": "jz_wt_01",
      "text": "吨吨吨时间到！水杯在叫你呢！",
      "dailyCap": 2
     },
     {
      "id": "jz_wt_02",
      "text": "吃干饼干会噎着，先喝两口水吧！",
      "dailyCap": 2
     },
     {
      "id": "jz_wt_03",
      "text": "叮咚，西部补给站开水龙头啦！",
      "dailyCap": 2
     },
     {
      "id": "jz_morty_water_remind_1",
      "text": "喝水啦喝水啦！我先干为敬，喵。",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "jz_morty_water_remind_2",
      "text": "你喝一口，我喝一口，公平交易！",
      "weight": 160,
      "dailyCap": 2
     }
    ],
    "water_done": [
     {
      "id": "jz_wt_04",
      "text": "喝完啦！我听见咕咚一声超清脆！",
      "dailyCap": 2
     },
     {
      "id": "jz_wt_05",
      "text": "补水达成，给你发一枚水滴徽章！",
      "dailyCap": 2
     },
     {
      "id": "jz_wt_06",
      "text": "今天水喝得真乖，胡须都亮晶晶的！",
      "dailyCap": 2,
      "conditions": {
       "field": "event.waterCount",
       "op": "gte",
       "value": 3
      }
     }
    ],
    "todo_done": [
     {
      "id": "jz_td_01",
      "text": "咻！又打掉一个大勾勾！",
      "dailyCap": 2
     },
     {
      "id": "jz_td_02",
      "text": "清掉一条，桌面都轻飘飘的！",
      "dailyCap": 2
     },
     {
      "id": "jz_td_03",
      "text": "这条搞定！离吃小饼干更近一步！",
      "dailyCap": 2
     },
     {
      "id": "jz_td_04",
      "text": "哇，连清好几件，你今天手速飞起！",
      "dailyCap": 2,
      "conditions": {
       "field": "event.todoDoneToday",
       "op": "gte",
       "value": 3
      }
     },
     {
      "id": "jz_td_05",
      "text": "啪，盖上我的橘猫认证火漆印！",
      "dailyCap": 2
     },
     {
      "id": "jz_td_06",
      "text": "任务清零小能手，敬你半块酥饼！",
      "dailyCap": 2
     },
     {
      "id": "jz_morty_todo_done_1",
      "text": "抓到了抓到了！赏金分我一块饼干就行！",
      "weight": 160,
      "dailyCap": 2
     }
    ],
    "react_pet": [
     {
      "id": "jz_pt_01",
      "text": "呼噜呼噜……就是耳后这块！",
      "dailyCap": 2
     },
     {
      "id": "jz_pt_02",
      "text": "哎呀，摸得我尾巴都卷成问号啦。",
      "dailyCap": 2
     },
     {
      "id": "jz_pt_03",
      "text": "再顺两下，我就把私房鱼干位置告诉你！",
      "dailyCap": 2
     },
     {
      "id": "jz_pt_04",
      "text": "舒服得想翻肚皮，嘿嘿。",
      "dailyCap": 2
     },
     {
      "id": "jz_pt_05",
      "text": "你的手怎么自带小太阳温度呀？",
      "dailyCap": 2
     },
     {
      "id": "jz_pt_06",
      "text": "蹭蹭手心，今天好运全分你！",
      "dailyCap": 2,
      "conditions": {
       "field": "pet.mood",
       "op": "gte",
       "value": 60
      }
     }
    ],
    "react_poke": [
     {
      "id": "jz_pk_01",
      "text": "喵呜！痒痒痒！",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        1,
        2
       ]
      }
     },
     {
      "id": "jz_pk_02",
      "text": "戳我干嘛，我又不是肚皮按钮！",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        1,
        2
       ]
      }
     },
     {
      "id": "jz_pk_03",
      "text": "嘿，小心我回你一套猫猫拳！",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        1,
        2
       ]
      }
     },
     {
      "id": "jz_pk_04",
      "text": "停停停，再戳毛球要炸开啦！",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "between",
       "value": [
        3,
        5
       ]
      }
     },
     {
      "id": "jz_pk_05",
      "text": "报告警长，有人连续欺负副手！",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "gte",
       "value": 4
      }
     },
     {
      "id": "jz_pk_06",
      "text": "躲开咯，连击手速不错嘛你！",
      "dailyCap": 2,
      "conditions": {
       "field": "interaction.combo",
       "op": "gte",
       "value": 6
      }
     }
    ],
    "react_pickup": [
     {
      "id": "jz_pu_01",
      "text": "哇哇哇！起飞啦起飞啦！",
      "dailyCap": 2
     },
     {
      "id": "jz_pu_02",
      "text": "脚不沾地啦，尾巴当降落伞！",
      "dailyCap": 2
     },
     {
      "id": "jz_pu_03",
      "text": "轻点轻点，兜里饼干要撒啦！",
      "dailyCap": 2
     },
     {
      "id": "jz_pu_04",
      "text": "哇，从这儿看桌面好大一块！",
      "dailyCap": 2
     },
     {
      "id": "jz_pu_05",
      "text": "猫猫专车出发，请靠边停稳哦！",
      "dailyCap": 2
     },
     {
      "id": "jz_pu_06",
      "text": "拎后颈自动变乖模式，动弹不得啦。",
      "dailyCap": 2
     }
    ],
    "weather_rain": [
     {
      "id": "jz_rn_01",
      "text": "外面滴答滴答，猫猫坚决不湿爪！",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "jz_rn_02",
      "text": "雨天配热可可和酥饼，绝配！",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "jz_rn_03",
      "text": "窗户起雾了，想用爪子画个太阳。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "jz_rn_04",
      "text": "下雨风滚草跑不动，被泥粘住啦。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "jz_rn_05",
      "text": "听雨声超催眠，我团成一坨陪你。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     },
     {
      "id": "jz_rn_06",
      "text": "伞记得放门口，别让耳朵淋塌了。",
      "dailyCap": 1,
      "conditions": {
       "field": "env.weather",
       "op": "eq",
       "value": "rain"
      }
     }
    ],
    "reunion_away": [
     {
      "id": "jz_re_01",
      "text": "哒哒哒！你回来啦，饼干我都留着呢！",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 18
      }
     },
     {
      "id": "jz_re_02",
      "text": "昨天没见着你，我多晒了双份太阳存着！",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 24
      }
     },
     {
      "id": "jz_re_03",
      "text": "欢迎回镇！尾巴摇得差点起飞！",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 18
      }
     },
     {
      "id": "jz_re_04",
      "text": "好久没见啦！快给我摸摸确认不是梦！",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 72
      }
     },
     {
      "id": "jz_re_05",
      "text": "忙完一阵子了吧，今天我全程蹭桌角！",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 48
      }
     },
     {
      "id": "jz_re_06",
      "text": "警长假装淡定，其实早就在门口望啦！",
      "dailyCap": 1,
      "conditions": {
       "field": "interaction.awayHours",
       "op": "gte",
       "value": 24
      }
     }
    ],
    "sedentary": [
     {
      "id": "jz_morty_sedentary_1",
      "text": "伸个懒腰！跟我学——这样，再这样！",
      "weight": 160,
      "dailyCap": 2
     },
     {
      "id": "jz_morty_sedentary_2",
      "text": "你的椅子都快长出年轮了，快起来！",
      "weight": 160,
      "dailyCap": 2
     }
    ]
   }
  },
  "neutral": {
   "schemaVersion": "1.0",
   "petId": "neutral",
   "scenes": {
    "idle_chatter": [
     {
      "id": "nt_idle_chatter_01",
      "text": "在边上陪你待一会儿。",
      "dailyCap": 2
     }
    ],
    "morning_early": [
     {
      "id": "nt_morning_early_01",
      "text": "早上好，今天也慢慢来。",
      "dailyCap": 2
     }
    ],
    "afternoon": [
     {
      "id": "nt_afternoon_01",
      "text": "下午了，歇一小会儿吧。",
      "dailyCap": 2
     }
    ],
    "dusk": [
     {
      "id": "nt_dusk_01",
      "text": "天快黑了，今天辛苦啦。",
      "dailyCap": 2
     }
    ],
    "late_night": [
     {
      "id": "nt_late_night_01",
      "text": "夜深了，我安静陪着你。",
      "dailyCap": 2
     }
    ],
    "monday": [
     {
      "id": "nt_monday_01",
      "text": "新的一周，一起慢慢来。",
      "dailyCap": 2
     }
    ],
    "friday": [
     {
      "id": "nt_friday_01",
      "text": "周五啦，快到休息时间了。",
      "dailyCap": 2
     }
    ],
    "focus_companion": [
     {
      "id": "nt_focus_companion_01",
      "text": "专注开始，我在旁边守着。",
      "dailyCap": 2
     }
    ],
    "focus_end": [
     {
      "id": "nt_focus_end_01",
      "text": "专注结束，松口气吧。",
      "dailyCap": 2
     }
    ],
    "water_remind": [
     {
      "id": "nt_water_remind_01",
      "text": "记得喝口水哦。",
      "dailyCap": 2
     }
    ],
    "water_done": [
     {
      "id": "nt_water_done_01",
      "text": "补水完成，做得好。",
      "dailyCap": 2
     }
    ],
    "todo_done": [
     {
      "id": "nt_todo_done_01",
      "text": "又完成一件，厉害。",
      "dailyCap": 2
     }
    ],
    "react_pet": [
     {
      "id": "nt_react_pet_01",
      "text": "嘿嘿，被摸头很舒服。",
      "dailyCap": 2
     }
    ],
    "react_poke": [
     {
      "id": "nt_react_poke_01",
      "text": "哎呀，被你戳到啦。",
      "dailyCap": 2
     }
    ],
    "react_pickup": [
     {
      "id": "nt_react_pickup_01",
      "text": "被拎起来啦，轻一点哦。",
      "dailyCap": 2
     }
    ],
    "weather_rain": [
     {
      "id": "nt_weather_rain_01",
      "text": "下雨天，屋里待着正好。",
      "dailyCap": 2
     }
    ],
    "reunion_away": [
     {
      "id": "nt_reunion_away_01",
      "text": "好久不见，我在这儿呢。",
      "dailyCap": 2
     }
    ],
    "stare": [
     {
      "id": "nt_stare_01",
      "text": "一直看着我呀？",
      "dailyCap": 2
     }
    ],
    "sedentary": [
     {
      "id": "nt_sedentary_01",
      "text": "坐久了，起来活动一下吧。",
      "dailyCap": 2
     }
    ]
   }
  }
 }
};
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.dialoguePools = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
