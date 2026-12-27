// behaviors-base.js — R3 built-in behavior table (pure data).
//
// Boundary: continuous tracking (gaze), reflex dodge, gesture detection
// (rub distance / long-press 0.45s / combo window) and spatial physics
// stay hard-coded in the director/host. Discrete triggers, weights,
// cooldowns, conditions, tail mood and dialogue pools live here and are
// decided by engine/behavior-engine.js. Event names match the existing
// tool bus (tool.pomodoro.done / tool.todo.done / tool.water.*); R3 adds
// tool.pomodoro.start / .pause. tailMood uses the existing 6-value enum.
// R9 adds env.season/env.holiday/env.weather talk (season, night patrol,
// snow/cloud, 11 holidays; pools in data/season-dialogue.js).
// Missing emote art degrades to bubble + particles in the host; every
// actionRef below exists in the validator KNOWN_ACTION_REFS list.
(function (root) {
  'use strict';
  var data = {
 "schemaVersion": "1.0",
 "packId": "core",
 "behaviors": [
  {
   "id": "idle.sky",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_motion",
   "priority": "P3",
   "weight": 110,
   "cooldownMs": 30000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "block",
   "tailMood": "neutral",
   "dialoguePool": "idle_chatter",
   "speechChance": 0.15
  },
  {
   "id": "idle.scratch",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_motion",
   "priority": "P3",
   "weight": 90,
   "cooldownMs": 30000,
   "actionRef": "idle:scratch",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "block",
   "tailMood": "neutral",
   "dialoguePool": null,
   "speechChance": 0
  },
  {
   "id": "idle.yawn",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_motion",
   "priority": "P3",
   "weight": 70,
   "cooldownMs": 30000,
   "actionRef": "idle:yawn",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "block",
   "tailMood": "sleepy",
   "dialoguePool": "afternoon",
   "speechChance": 0.2
  },
  {
   "id": "idle.tail_play",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_motion",
   "priority": "P3",
   "weight": 100,
   "cooldownMs": 30000,
   "actionRef": "idle:tailPlay",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": false,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.hour",
    "op": "between",
    "value": [
     8,
     22
    ]
   },
   "tailMood": "playful",
   "dialoguePool": "idle_chatter",
   "speechChance": 0.15
  },
  {
   "id": "idle.count_stars",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_motion",
   "priority": "P3",
   "weight": 175,
   "cooldownMs": 60000,
   "actionRef": "idle:countStars",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.hour",
    "op": "in",
    "value": [
     21,
     22,
     23,
     0,
     1,
     2,
     3,
     4
    ]
   },
   "tailMood": "curious",
   "dialoguePool": "late_night",
   "speechChance": 0.35
  },
  {
   "id": "idle.sit_edge",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_motion",
   "priority": "P3",
   "weight": 85,
   "cooldownMs": 45000,
   "actionRef": "idle:sitEdge",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": false,
   "focusPolicy": "block",
   "tailMood": "neutral",
   "dialoguePool": "idle_chatter",
   "speechChance": 0.2
  },
  {
   "id": "talk.morning",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 45,
   "cooldownMs": 3600000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.period",
    "op": "eq",
    "value": "dawn"
   },
   "tailMood": "happy",
   "dialoguePool": "morning_early",
   "speechChance": 1
  },
  {
   "id": "talk.afternoon",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 40,
   "cooldownMs": 3600000,
   "actionRef": "idle:yawn",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.period",
    "op": "eq",
    "value": "afternoon"
   },
   "tailMood": "sleepy",
   "dialoguePool": "afternoon",
   "speechChance": 1
  },
  {
   "id": "talk.dusk",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 45,
   "cooldownMs": 3600000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.period",
    "op": "eq",
    "value": "dusk"
   },
   "tailMood": "neutral",
   "dialoguePool": "dusk",
   "speechChance": 1
  },
  {
   "id": "talk.late_night",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 40,
   "cooldownMs": 3600000,
   "actionRef": "idle:countStars",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.period",
    "op": "eq",
    "value": "late_night"
   },
   "tailMood": "sleepy",
   "dialoguePool": "late_night",
   "speechChance": 1
  },
  {
   "id": "talk.monday",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 50,
   "cooldownMs": 7200000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 1,
   "focusPolicy": "block",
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
       19
      ]
     }
    ]
   },
   "tailMood": "curious",
   "dialoguePool": "monday",
   "speechChance": 1
  },
  {
   "id": "talk.friday",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 50,
   "cooldownMs": 7200000,
   "actionRef": "idle:tailPlay",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 1,
   "focusPolicy": "block",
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
       8,
       20
      ]
     }
    ]
   },
   "tailMood": "playful",
   "dialoguePool": "friday",
   "speechChance": 1
  },
  {
   "id": "talk.sedentary",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 60,
   "cooldownMs": 3600000,
   "actionRef": "idle:yawn",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "interaction.idleMs",
    "op": "gte",
    "value": 900000
   },
   "tailMood": "curious",
   "dialoguePool": "sedentary",
   "speechChance": 1
  },
  {
   "id": "talk.weather_rain",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 140,
   "cooldownMs": 1800000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 4,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.weather",
    "op": "eq",
    "value": "rain"
   },
   "tailMood": "neutral",
   "dialoguePool": "weather_rain",
   "speechChance": 1
  },
  {
   "id": "idle.focus_companion",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 100,
   "cooldownMs": 900000,
   "actionRef": "none",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 8,
   "focusPolicy": "allow",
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
   },
   "tailMood": "neutral",
   "dialoguePool": "focus_companion",
   "speechChance": 0.5
  },
  {
   "id": "evt.pomodoro.start",
   "trigger": {
    "type": "event",
    "eventName": "tool.pomodoro.start"
   },
   "category": "tool_reaction",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 2500,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "focusPolicy": "allow",
   "tailMood": "curious",
   "dialoguePool": "focus_companion",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "evt.pomodoro.pause",
   "trigger": {
    "type": "event",
    "eventName": "tool.pomodoro.pause"
   },
   "category": "tool_reaction",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 2500,
   "actionRef": "none",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "focusPolicy": "allow",
   "tailMood": "neutral",
   "dialoguePool": null,
   "speechChance": 0,
   "speechPolicy": "silent"
  },
  {
   "id": "evt.pomodoro.done",
   "trigger": {
    "type": "event",
    "eventName": "tool.pomodoro.done"
   },
   "category": "tool_reaction",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 2500,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "defer_once"
   },
   "focusPolicy": "allow",
   "tailMood": "happy",
   "dialoguePool": "focus_end",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "evt.water.remind",
   "trigger": {
    "type": "event",
    "eventName": "tool.water.remind"
   },
   "category": "tool_reaction",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 3000,
   "actionRef": "emote:nod",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "defer_once"
   },
   "focusPolicy": "allow",
   "tailMood": "curious",
   "dialoguePool": "water_remind",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "evt.water.done",
   "trigger": {
    "type": "event",
    "eventName": "tool.water.done"
   },
   "category": "tool_reaction",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 1500,
   "actionRef": "emote:nod",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "allow",
   "tailMood": "happy",
   "dialoguePool": "water_done",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "evt.todo.done",
   "trigger": {
    "type": "event",
    "eventName": "tool.todo.done"
   },
   "category": "tool_reaction",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 1200,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "allow",
   "tailMood": "happy",
   "dialoguePool": "todo_done",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "evt.chime",
   "trigger": {
    "type": "event",
    "eventName": "sys.chime.hour"
   },
   "category": "time_chime",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 3300000,
   "actionRef": "emote:nod",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "focusPolicy": "block",
   "tailMood": "curious",
   "dialoguePool": null,
   "speechChance": 0,
   "speechPolicy": "silent"
  },
  {
   "id": "evt.reunion",
   "trigger": {
    "type": "event",
    "eventName": "app.user_returned"
   },
   "category": "reunion",
   "priority": "P2",
   "weight": 100,
   "cooldownMs": 43200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 1,
   "focusPolicy": "block",
   "conditions": {
    "field": "interaction.awayHours",
    "op": "gte",
    "value": 18
   },
   "tailMood": "happy",
   "dialoguePool": "reunion_away",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "int.pet",
   "trigger": {
    "type": "interaction",
    "action": "pet"
   },
   "category": "direct_interact",
   "priority": "P1",
   "weight": 100,
   "cooldownMs": 2000,
   "actionRef": "action:petted",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "silent_only",
   "tailMood": "happy",
   "dialoguePool": "react_pet",
   "speechChance": 0.85,
   "speechPolicy": "force_reply"
  },
  {
   "id": "int.poke_light",
   "trigger": {
    "type": "interaction",
    "action": "poke"
   },
   "category": "direct_interact",
   "priority": "P1",
   "weight": 100,
   "cooldownMs": 1000,
   "actionRef": "action:poke",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "silent_only",
   "conditions": {
    "field": "interaction.combo",
    "op": "between",
    "value": [
     1,
     2
    ]
   },
   "tailMood": "curious",
   "dialoguePool": "react_poke",
   "speechChance": 0.5,
   "speechPolicy": "force_reply"
  },
  {
   "id": "int.poke_combo",
   "trigger": {
    "type": "interaction",
    "action": "poke"
   },
   "category": "direct_interact",
   "priority": "P1",
   "weight": 100,
   "cooldownMs": 2500,
   "actionRef": "action:poke",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "silent_only",
   "conditions": {
    "field": "interaction.combo",
    "op": "gte",
    "value": 3
   },
   "tailMood": "tucked",
   "dialoguePool": "react_poke",
   "speechChance": 1,
   "speechPolicy": "force_reply"
  },
  {
   "id": "int.pickup",
   "trigger": {
    "type": "interaction",
    "action": "pickup"
   },
   "category": "direct_interact",
   "priority": "P1",
   "weight": 100,
   "cooldownMs": 1500,
   "actionRef": "action:pickup",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": true,
   "focusPolicy": "silent_only",
   "tailMood": "curious",
   "dialoguePool": "react_pickup",
   "speechChance": 0.85,
   "speechPolicy": "force_reply"
  },
  {
   "id": "int.stare_long",
   "trigger": {
    "type": "interaction",
    "action": "stare_long"
   },
   "category": "direct_interact",
   "priority": "P1",
   "weight": 100,
   "cooldownMs": 30000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "quietSafe": false,
   "focusPolicy": "block",
   "tailMood": "curious",
   "dialoguePool": "stare",
   "speechChance": 0.85,
   "speechPolicy": "force_reply"
  },
  {
   "id": "talk.season_spring",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 35,
   "cooldownMs": 14400000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.season",
    "op": "eq",
    "value": "spring"
   },
   "tailMood": "curious",
   "dialoguePool": "season_spring",
   "speechChance": 1
  },
  {
   "id": "talk.season_summer",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 35,
   "cooldownMs": 14400000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.season",
    "op": "eq",
    "value": "summer"
   },
   "tailMood": "curious",
   "dialoguePool": "season_summer",
   "speechChance": 1
  },
  {
   "id": "talk.season_autumn",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 35,
   "cooldownMs": 14400000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.season",
    "op": "eq",
    "value": "autumn"
   },
   "tailMood": "curious",
   "dialoguePool": "season_autumn",
   "speechChance": 1
  },
  {
   "id": "talk.season_winter",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 35,
   "cooldownMs": 14400000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.season",
    "op": "eq",
    "value": "winter"
   },
   "tailMood": "curious",
   "dialoguePool": "season_winter",
   "speechChance": 1
  },
  {
   "id": "talk.night_patrol",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 45,
   "cooldownMs": 7200000,
   "actionRef": "idle:countStars",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "time.period",
    "op": "in",
    "value": [
     "night",
     "late_night"
    ]
   },
   "tailMood": "neutral",
   "dialoguePool": "night_patrol",
   "speechChance": 1
  },
  {
   "id": "talk.weather_snow",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 130,
   "cooldownMs": 1800000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 4,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.weather",
    "op": "eq",
    "value": "snow"
   },
   "tailMood": "playful",
   "dialoguePool": "weather_snow",
   "speechChance": 1
  },
  {
   "id": "talk.weather_cloud",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 30,
   "cooldownMs": 14400000,
   "actionRef": "idle:sky",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 2,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.weather",
    "op": "eq",
    "value": "cloud"
   },
   "tailMood": "curious",
   "dialoguePool": "weather_cloud",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_new_year",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "new_year"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_new_year",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_spring_festival_eve",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "spring_festival_eve"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_spring_festival_eve",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_spring_festival",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "spring_festival"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_spring_festival",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_valentine",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "valentine"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_valentine",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_labor_day",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "labor_day"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_labor_day",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_children_day",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "children_day"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_children_day",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_mid_autumn",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "mid_autumn"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_mid_autumn",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_halloween",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "halloween"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_halloween",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_christmas_eve",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "christmas_eve"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_christmas_eve",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_christmas",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "christmas"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_christmas",
   "speechChance": 1
  },
  {
   "id": "talk.holiday_new_year_eve",
   "trigger": {
    "type": "idle"
   },
   "category": "idle_talk",
   "priority": "P3",
   "weight": 160,
   "cooldownMs": 7200000,
   "actionRef": "emote:salute",
   "interrupt": {
    "interruptibleBy": "higher_only",
    "onInterrupt": "abort"
   },
   "dailyCap": 3,
   "focusPolicy": "block",
   "conditions": {
    "field": "env.holiday",
    "op": "eq",
    "value": "new_year_eve"
   },
   "tailMood": "playful",
   "dialoguePool": "holiday_new_year_eve",
   "speechChance": 1
  }
 ]
};
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.behaviorsBase = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
