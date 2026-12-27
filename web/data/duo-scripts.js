// duo-scripts.js — Duo pet skit choreography & trigger specs (pure data, UMD).
//
// A = primary pet, B = companion pet.
// dx is relative to A's starting x (positive = toward the spacious side;
// the engine auto-mirrors when A starts near the right edge).
// Speech text lives exclusively in duo-dialogue.js, referenced by lineKey.
// R23: three holiday skits carry trigger.holidays — autonomous rolls only
// fire on those festival days (manual catalog preview bypasses the gate).
(function (root) {
  'use strict';

  var data = {
    scripts: [
      {
        id: 'skit_feed_snatch',
        title: '喂食抢食',
        durationMs: 11500,
        priority: 2,
        minBondLevel: 0,
        trigger: {
          mode: 'event',
          event: 'tool:feed',
          weight: 100,
          cooldownMs: 45000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'look_up', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'dir' },
            B: { dx: -115, pose: 'shock', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'A' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 1200,
            allowContact: false,
            A: { dx: 0, pose: 'shock', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'B' },
            B: { dx: 68, pose: 'run', say: null, sayMs: 0, durMs: 750, hopH: 44, face: 'dir' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'dust', at: 'B', count: 4 }
          },
          {
            atMs: 2000,
            allowContact: false,
            A: { dx: 4, pose: 'stare', say: null, sayMs: 0, durMs: 400, hopH: 0, face: 'B' },
            B: { dx: 68, pose: 'eat', say: 'B_1', sayMs: 2400, durMs: 800, hopH: 0, face: 'A' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'crumb', at: 'B', count: 3 }
          },
          {
            atMs: 4600,
            allowContact: true,
            A: { dx: 18, pose: 'walk', say: 'A_1', sayMs: 2400, durMs: 700, hopH: 0, face: 'B' },
            B: { dx: 68, pose: 'stare', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'A' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 7200,
            allowContact: false,
            A: { dx: 18, pose: 'idle', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'B' },
            B: { dx: 94, pose: 'walk', say: 'B_2', sayMs: 2200, durMs: 700, hopH: 0, face: 'A' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 9500,
            allowContact: false,
            A: { dx: 18, pose: 'eat', say: 'A_2', sayMs: 1800, durMs: 900, hopH: 0, face: 'B' },
            B: { dx: 76, pose: 'eat', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'crumb', at: 'mid', count: 4 }
          },
          {
            atMs: 10900,
            allowContact: false,
            A: { dx: 18, pose: 'tailWag', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'B' },
            B: { dx: 90, pose: 'tailWag', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'A' },
            prop: { id: 'food_bowl', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'heart', at: 'mid', count: 2 }
          }
        ],
        cleanupProps: ['food_bowl']
      },
      {
        id: 'skit_focus_highfive',
        title: '专注击掌',
        durationMs: 9500,
        priority: 2,
        minBondLevel: 0,
        trigger: {
          mode: 'event',
          event: 'tool:pomodoro_complete',
          weight: 100,
          cooldownMs: 30000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'tip_hat', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'dir' },
            B: { dx: 140, pose: 'stretch', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          },
          {
            atMs: 1400,
            allowContact: false,
            A: { dx: 0, pose: 'idle', say: 'A_1', sayMs: 2100, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 86, pose: 'run', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'dust', at: 'B', count: 3 }
          },
          {
            atMs: 3600,
            allowContact: true,
            A: { dx: 12, pose: 'walk', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'B' },
            B: { dx: 74, pose: 'walk', say: 'B_1', sayMs: 1800, durMs: 500, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          },
          {
            atMs: 4800,
            allowContact: true,
            A: { dx: 12, pose: 'highfive', say: null, sayMs: 0, durMs: 600, hopH: 40, face: 'B' },
            B: { dx: 74, pose: 'highfive', say: null, sayMs: 0, durMs: 600, hopH: 40, face: 'A' },
            prop: null,
            fx: { type: 'spark', at: 'mid', count: 6 }
          },
          {
            atMs: 5800,
            allowContact: false,
            A: { dx: 0, pose: 'salute', say: 'A_2', sayMs: 2000, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 98, pose: 'idle', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 7600,
            allowContact: false,
            A: { dx: 0, pose: 'tailWag', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 98, pose: 'tailWag', say: 'B_2', sayMs: 1800, durMs: 900, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          }
        ],
        cleanupProps: []
      },
      {
        id: 'skit_midnight_nap',
        title: '深夜打盹',
        durationMs: 18000,
        priority: 2.5,
        minBondLevel: 1,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 30,
          cooldownMs: 900000,
          timeWindow: { startMin: 1380, endMin: 299 },
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'yawn', say: 'A_1', sayMs: 2600, durMs: 1000, hopH: 0, face: 'dir' },
            B: { dx: 120, pose: 'idle', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          },
          {
            atMs: 2800,
            allowContact: true,
            A: { dx: 0, pose: 'sit', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 64, pose: 'yawn', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          },
          {
            atMs: 5200,
            allowContact: true,
            A: { dx: 0, pose: 'yawn', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'B' },
            B: { dx: 64, pose: 'nap', say: 'B_1', sayMs: 2600, durMs: 1000, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'zzz', at: 'B', count: 2 }
          },
          {
            atMs: 8000,
            allowContact: true,
            A: { dx: 0, pose: 'nap', say: 'A_2', sayMs: 2600, durMs: 1200, hopH: 0, face: 'B' },
            B: { dx: 64, pose: 'nap', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'zzz', at: 'A', count: 2 }
          },
          {
            atMs: 11000,
            allowContact: true,
            A: { dx: 0, pose: 'nap', say: null, sayMs: 0, durMs: 1500, hopH: 0, face: 'B' },
            B: { dx: 64, pose: 'nap', say: null, sayMs: 0, durMs: 1500, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'zzz', at: 'mid', count: 4 }
          },
          {
            atMs: 13000,
            allowContact: true,
            A: { dx: 0, pose: 'nap', say: null, sayMs: 0, durMs: 1500, hopH: 0, face: 'B' },
            B: { dx: 64, pose: 'nap', say: 'B_2', sayMs: 2800, durMs: 1500, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'zzz', at: 'B', count: 3 }
          },
          {
            atMs: 16000,
            allowContact: true,
            A: { dx: 0, pose: 'nap', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'B' },
            B: { dx: 64, pose: 'nap', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'zzz', at: 'mid', count: 3 }
          }
        ],
        cleanupProps: []
      },
      {
        id: 'skit_hat_heist',
        title: '偷帽子',
        durationMs: 15000,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 20,
          cooldownMs: 480000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: true,
            A: { dx: 0, pose: 'sky', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'dir' },
            B: { dx: -60, pose: 'crouch', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'A', visible: true },
            fx: null
          },
          {
            atMs: 1800,
            allowContact: true,
            A: { dx: 0, pose: 'sky', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'dir' },
            B: { dx: -24, pose: 'steal', say: 'B_1', sayMs: 2200, durMs: 550, hopH: 52, face: 'A' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: { type: 'spark', at: 'mid', count: 4 }
          },
          {
            atMs: 2400,
            allowContact: false,
            A: { dx: 0, pose: 'shock', say: 'A_1', sayMs: 2000, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 260, pose: 'run', say: null, sayMs: 0, durMs: 1500, hopH: 0, face: 'dir' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: { type: 'dust', at: 'B', count: 5 }
          },
          {
            atMs: 4000,
            allowContact: false,
            A: { dx: 200, pose: 'run', say: null, sayMs: 0, durMs: 1400, hopH: 0, face: 'B' },
            B: { dx: 268, pose: 'run', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'dir' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: { type: 'dust', at: 'A', count: 4 }
          },
          {
            atMs: 5800,
            allowContact: false,
            A: { dx: 204, pose: 'walk', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 274, pose: 'blind', say: 'B_2', sayMs: 2000, durMs: 900, hopH: 0, face: '-dir' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: { type: 'star', at: 'B', count: 3 }
          },
          {
            atMs: 7600,
            allowContact: true,
            A: { dx: 238, pose: 'walk', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'B' },
            B: { dx: 274, pose: 'shock', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'A' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'A', visible: true },
            fx: { type: 'spark', at: 'mid', count: 3 }
          },
          {
            atMs: 9400,
            allowContact: false,
            A: { dx: 238, pose: 'tip_hat', say: 'A_2', sayMs: 2400, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 330, pose: 'walk', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'A', visible: true },
            fx: null
          },
          {
            atMs: 12000,
            allowContact: false,
            A: { dx: 238, pose: 'idle', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 330, pose: 'tailWag', say: 'B_3', sayMs: 2500, durMs: 1000, hopH: 0, face: 'A' },
            prop: { id: 'sheriff_hat', dx: 0, dy: 0, attach: 'A', visible: false },
            fx: { type: 'heart', at: 'B', count: 2 }
          }
        ],
        cleanupProps: ['sheriff_hat']
      },
      {
        id: 'skit_head_nuzzle',
        title: '贴贴蹭头',
        durationMs: 10000,
        priority: 2.5,
        minBondLevel: 2,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 16,
          cooldownMs: 600000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: true,
            A: { dx: 0, pose: 'sit', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: -60, pose: 'walk', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          },
          {
            atMs: 1800,
            allowContact: true,
            A: { dx: 0, pose: 'idle', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: -48, pose: 'nuzzle', say: 'B_1', sayMs: 2400, durMs: 1000, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'heart', at: 'mid', count: 4 }
          },
          {
            atMs: 4400,
            allowContact: true,
            A: { dx: 0, pose: 'pat', say: 'A_1', sayMs: 2400, durMs: 1000, hopH: 0, face: 'B' },
            B: { dx: -48, pose: 'petted', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'heart', at: 'B', count: 3 }
          },
          {
            atMs: 7000,
            allowContact: true,
            A: { dx: 0, pose: 'idle', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: -54, pose: 'purr', say: 'B_2', sayMs: 2000, durMs: 1000, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'heart', at: 'mid', count: 3 }
          },
          {
            atMs: 9200,
            allowContact: false,
            A: { dx: 0, pose: 'tailWag', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: -96, pose: 'walk', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          }
        ],
        cleanupProps: []
      },
      {
        id: 'skit_tumbleweed_chase',
        title: '追风滚草',
        durationMs: 14000,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 18,
          cooldownMs: 420000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'look_up', say: null, sayMs: 0, durMs: 600, hopH: 0, face: '-dir' },
            B: { dx: -90, pose: 'crouch', say: 'B_1', sayMs: 1700, durMs: 700, hopH: 0, face: '-dir' },
            prop: { id: 'tumbleweed', dx: -240, dy: 0, attach: null, visible: true },
            fx: { type: 'dust', at: 'B', count: 2 }
          },
          {
            atMs: 1800,
            allowContact: false,
            A: { dx: 12, pose: 'stare', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 40, pose: 'run', say: null, sayMs: 0, durMs: 1100, hopH: 76, face: 'dir' },
            prop: { id: 'tumbleweed', dx: -40, dy: 0, attach: null, visible: true },
            fx: { type: 'dust', at: 'B', count: 4 }
          },
          {
            atMs: 3000,
            allowContact: false,
            A: { dx: 96, pose: 'walk', say: 'A_1', sayMs: 2200, durMs: 1400, hopH: 0, face: 'B' },
            B: { dx: 190, pose: 'run', say: null, sayMs: 0, durMs: 1600, hopH: 0, face: 'dir' },
            prop: { id: 'tumbleweed', dx: 140, dy: 0, attach: null, visible: true },
            fx: { type: 'dust', at: 'B', count: 3 }
          },
          {
            atMs: 5500,
            allowContact: false,
            A: { dx: 136, pose: 'walk', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'B' },
            B: { dx: 230, pose: 'sit_dizzy', say: null, sayMs: 0, durMs: 1100, hopH: 64, face: 'dir' },
            prop: { id: 'tumbleweed', dx: 280, dy: 0, attach: null, visible: true },
            fx: { type: 'dust', at: 'B', count: 6 }
          },
          {
            atMs: 7800,
            allowContact: false,
            A: { dx: 152, pose: 'idle', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'B' },
            B: { dx: 230, pose: 'sit_dizzy', say: 'B_2', sayMs: 1800, durMs: 800, hopH: 0, face: 'A' },
            prop: { id: 'tumbleweed', dx: 280, dy: 0, attach: null, visible: false },
            fx: { type: 'star', at: 'B', count: 3 }
          },
          {
            atMs: 9600,
            allowContact: false,
            A: { dx: 166, pose: 'walk', say: 'A_2', sayMs: 2300, durMs: 900, hopH: 0, face: 'B' },
            B: { dx: 230, pose: 'groom', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          },
          {
            atMs: 12200,
            allowContact: false,
            A: { dx: 20, pose: 'walk', say: null, sayMs: 0, durMs: 1500, hopH: 0, face: '-dir' },
            B: { dx: 108, pose: 'walk', say: null, sayMs: 0, durMs: 1500, hopH: 0, face: 'A' },
            prop: null,
            fx: null
          }
        ],
        cleanupProps: ['tumbleweed']
      },
      {
        id: 'skit_biscuit_tug',
        title: '抢饼干',
        durationMs: 13500,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 20,
          cooldownMs: 480000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: [
            { startMin: 840, endMin: 1020, mult: 1.5 }
          ]
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'stare', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'dir' },
            B: { dx: 96, pose: 'stare', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'A' },
            prop: { id: 'star_biscuit', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'star', at: 'mid', count: 2 }
          },
          {
            atMs: 1600,
            allowContact: true,
            A: { dx: 14, pose: 'tug', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 76, pose: 'tug', say: 'B_1', sayMs: 2000, durMs: 600, hopH: 0, face: 'A' },
            prop: { id: 'star_biscuit', dx: 44, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 3600,
            allowContact: true,
            A: { dx: 7, pose: 'tug', say: null, sayMs: 0, durMs: 550, hopH: 0, face: 'B' },
            B: { dx: 69, pose: 'tug', say: null, sayMs: 0, durMs: 550, hopH: 0, face: 'A' },
            prop: { id: 'star_biscuit', dx: 38, dy: 0, attach: null, visible: true },
            fx: { type: 'crumb', at: 'mid', count: 4 }
          },
          {
            atMs: 4200,
            allowContact: true,
            A: { dx: 21, pose: 'tug', say: 'A_1', sayMs: 2100, durMs: 700, hopH: 0, face: 'B' },
            B: { dx: 83, pose: 'tug', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'A' },
            prop: { id: 'star_biscuit', dx: 51, dy: 0, attach: null, visible: true },
            fx: { type: 'crumb', at: 'mid', count: 4 }
          },
          {
            atMs: 5400,
            allowContact: true,
            A: { dx: 7, pose: 'tug', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'B' },
            B: { dx: 69, pose: 'tug', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'A' },
            prop: { id: 'star_biscuit', dx: 38, dy: 0, attach: null, visible: true },
            fx: { type: 'crumb', at: 'mid', count: 5 }
          },
          {
            atMs: 6500,
            allowContact: false,
            A: { dx: -12, pose: 'shock', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'B' },
            B: { dx: 102, pose: 'shock', say: null, sayMs: 0, durMs: 500, hopH: 0, face: 'A' },
            prop: { id: 'biscuit_half', dx: 44, dy: 0, attach: null, visible: true },
            fx: { type: 'spark', at: 'mid', count: 4 }
          },
          {
            atMs: 7600,
            allowContact: false,
            A: { dx: -12, pose: 'stare', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 102, pose: 'tailWag', say: 'B_2', sayMs: 2100, durMs: 600, hopH: 0, face: 'A' },
            prop: { id: 'biscuit_half', dx: 44, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 9800,
            allowContact: false,
            A: { dx: 8, pose: 'eat', say: 'A_2', sayMs: 2600, durMs: 900, hopH: 0, face: 'B' },
            B: { dx: 84, pose: 'eat', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: { id: 'biscuit_half', dx: 44, dy: 0, attach: null, visible: false },
            fx: { type: 'crumb', at: 'mid', count: 4 }
          }
        ],
        cleanupProps: ['star_biscuit', 'biscuit_half']
      },
      {
        id: 'skit_tie_scarf',
        title: '系围巾',
        durationMs: 14500,
        priority: 2.5,
        minBondLevel: 3,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 14,
          cooldownMs: 720000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: [
            { startMin: 360, endMin: 540, mult: 2 },
            { startMin: 1200, endMin: 1440, mult: 2 }
          ]
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'idle', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 116, pose: 'sneeze', say: 'B_1', sayMs: 2200, durMs: 700, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'dust', at: 'B', count: 2 }
          },
          {
            atMs: 2400,
            allowContact: true,
            A: { dx: 56, pose: 'walk', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 116, pose: 'idle', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'A' },
            prop: { id: 'red_scarf', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: null
          },
          {
            atMs: 4400,
            allowContact: true,
            A: { dx: 64, pose: 'tie', say: 'A_1', sayMs: 2600, durMs: 1200, hopH: 0, face: 'B' },
            B: { dx: 116, pose: 'chin_up', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'A' },
            prop: { id: 'red_scarf', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: { type: 'spark', at: 'mid', count: 2 }
          },
          {
            atMs: 7400,
            allowContact: false,
            A: { dx: 16, pose: 'walk', say: 'A_2', sayMs: 2400, durMs: 900, hopH: 0, face: 'B' },
            B: { dx: 116, pose: 'chin_up', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'A' },
            prop: { id: 'red_scarf', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: null
          },
          {
            atMs: 10000,
            allowContact: false,
            A: { dx: 16, pose: 'tip_hat', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 116, pose: 'spin', say: 'B_2', sayMs: 2600, durMs: 1000, hopH: 0, face: 'A' },
            prop: { id: 'red_scarf', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: { type: 'heart', at: 'B', count: 4 }
          },
          {
            atMs: 13000,
            allowContact: false,
            A: { dx: 16, pose: 'tailWag', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 116, pose: 'tailWag', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'A' },
            prop: { id: 'red_scarf', dx: 0, dy: 0, attach: 'B', visible: true },
            fx: null
          }
        ],
        cleanupProps: ['red_scarf']
      },
      {
        id: 'skit_sunset_watch',
        title: '看日落',
        durationMs: 19000,
        priority: 2.5,
        minBondLevel: 1,
        trigger: {
          mode: 'time_window',
          event: null,
          weight: 50,
          cooldownMs: 3600000,
          timeWindow: { startMin: 1050, endMin: 1155 },
          maxPerDay: 1,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 0, pose: 'sit', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'dir' },
            B: { dx: 92, pose: 'sit', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'dir' },
            prop: { id: 'sunset_glow', dx: 46, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 3500,
            allowContact: false,
            A: { dx: 0, pose: 'sky', say: 'A_1', sayMs: 3000, durMs: 1000, hopH: 0, face: 'dir' },
            B: { dx: 92, pose: 'sit', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'dir' },
            prop: { id: 'sunset_glow', dx: 46, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 7000,
            allowContact: false,
            A: { dx: 0, pose: 'sit', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 92, pose: 'look_up', say: 'B_1', sayMs: 3000, durMs: 1000, hopH: 0, face: 'dir' },
            prop: { id: 'sunset_glow', dx: 46, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 10500,
            allowContact: false,
            A: { dx: 0, pose: 'sit', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'dir' },
            B: { dx: 92, pose: 'sit', say: null, sayMs: 0, durMs: 1200, hopH: 0, face: 'dir' },
            prop: { id: 'sunset_glow', dx: 46, dy: 0, attach: null, visible: true },
            fx: { type: 'star', at: 'mid', count: 2 }
          },
          {
            atMs: 13200,
            allowContact: false,
            A: { dx: 0, pose: 'sit', say: 'A_2', sayMs: 2800, durMs: 900, hopH: 0, face: 'B' },
            B: { dx: 92, pose: 'sit', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: { id: 'sunset_glow', dx: 46, dy: 0, attach: null, visible: true },
            fx: null
          },
          {
            atMs: 16200,
            allowContact: false,
            A: { dx: 0, pose: 'tailWag', say: null, sayMs: 0, durMs: 1000, hopH: 0, face: 'B' },
            B: { dx: 92, pose: 'tailWag', say: 'B_2', sayMs: 2600, durMs: 1000, hopH: 0, face: 'A' },
            prop: { id: 'sunset_glow', dx: 46, dy: 0, attach: null, visible: false },
            fx: { type: 'heart', at: 'mid', count: 2 }
          }
        ],
        cleanupProps: ['sunset_glow']
      },
      {
        id: 'skit_patrol_straggle',
        title: '巡逻掉队',
        durationMs: 16000,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 20,
          cooldownMs: 480000,
          timeWindow: null,
          maxPerDay: null,
          weightWindows: null
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 110, pose: 'march', say: 'A_1', sayMs: 2600, durMs: 3400, hopH: 0, face: 'dir' },
            B: { dx: 18, pose: 'march', say: null, sayMs: 0, durMs: 3400, hopH: 0, face: 'dir' },
            prop: null,
            fx: null
          },
          {
            atMs: 3600,
            allowContact: false,
            A: { dx: 220, pose: 'march', say: null, sayMs: 0, durMs: 2100, hopH: 0, face: 'dir' },
            B: { dx: 24, pose: 'curious_squat', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'dir' },
            prop: null,
            fx: { type: 'star', at: 'B', count: 2 }
          },
          {
            atMs: 5800,
            allowContact: false,
            A: { dx: 320, pose: 'march', say: null, sayMs: 0, durMs: 2000, hopH: 0, face: 'dir' },
            B: { dx: 24, pose: 'curious_squat', say: 'B_1', sayMs: 2100, durMs: 800, hopH: 0, face: 'dir' },
            prop: null,
            fx: null
          },
          {
            atMs: 8000,
            allowContact: false,
            A: { dx: 320, pose: 'turn_back', say: 'A_2', sayMs: 2100, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 24, pose: 'curious_squat', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'dir' },
            prop: null,
            fx: null
          },
          {
            atMs: 10200,
            allowContact: false,
            A: { dx: 320, pose: 'stare', say: null, sayMs: 0, durMs: 600, hopH: 0, face: 'B' },
            B: { dx: 24, pose: 'shock', say: 'B_2', sayMs: 1600, durMs: 600, hopH: 36, face: 'A' },
            prop: null,
            fx: { type: 'spark', at: 'B', count: 3 }
          },
          {
            atMs: 11000,
            allowContact: false,
            A: { dx: 256, pose: 'walk', say: null, sayMs: 0, durMs: 1800, hopH: 0, face: 'B' },
            B: { dx: 168, pose: 'run', say: null, sayMs: 0, durMs: 2000, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'dust', at: 'B', count: 5 }
          },
          {
            atMs: 13200,
            allowContact: false,
            A: { dx: 256, pose: 'idle', say: null, sayMs: 0, durMs: 700, hopH: 0, face: 'B' },
            B: { dx: 168, pose: 'pant', say: null, sayMs: 0, durMs: 900, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'dust', at: 'B', count: 2 }
          },
          {
            atMs: 14200,
            allowContact: false,
            A: { dx: 256, pose: 'tip_hat', say: 'A_3', sayMs: 1700, durMs: 800, hopH: 0, face: 'B' },
            B: { dx: 168, pose: 'salute', say: null, sayMs: 0, durMs: 800, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          }
        ],
        cleanupProps: []
      },
      {
        id: 'skit_holiday_lantern',
        title: '春节挂灯笼',
        durationMs: 11000,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 60,
          cooldownMs: 14400000,
          timeWindow: null,
          maxPerDay: 2,
          weightWindows: null,
          holidays: ["spring_festival_eve", "spring_festival"]
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 10, pose: 'walk', say: 'A_1', sayMs: 2400, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 96, pose: 'look_up', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 1800,
            allowContact: false,
            A: { dx: 16, pose: 'tip_hat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 90, pose: 'shock', say: 'B_1', sayMs: 2400, durMs: 1100, hopH: 30, face: 'A' },
            prop: null,
            fx: { type: 'spark', at: 'mid', count: 3 }
          },
          {
            atMs: 3600,
            allowContact: false,
            A: { dx: 22, pose: 'stare', say: 'A_2', sayMs: 2400, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 84, pose: 'eat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'crumb', at: 'mid', count: 3 }
          },
          {
            atMs: 5400,
            allowContact: false,
            A: { dx: 28, pose: 'salute', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 78, pose: 'spin', say: 'B_2', sayMs: 2400, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 7200,
            allowContact: true,
            A: { dx: 34, pose: 'idle', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 72, pose: 'nuzzle', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'heart', at: 'mid', count: 3 }
          },
          {
            atMs: 9000,
            allowContact: true,
            A: { dx: 40, pose: 'tip_hat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 66, pose: 'salute', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          }
        ],
        cleanupProps: []
      },
      {
        id: 'skit_holiday_mooncake',
        title: '中秋分月饼',
        durationMs: 11000,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 60,
          cooldownMs: 14400000,
          timeWindow: null,
          maxPerDay: 2,
          weightWindows: null,
          holidays: ["mid_autumn"]
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 10, pose: 'walk', say: 'A_1', sayMs: 2400, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 96, pose: 'look_up', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 1800,
            allowContact: false,
            A: { dx: 16, pose: 'tip_hat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 90, pose: 'shock', say: 'B_1', sayMs: 2400, durMs: 1100, hopH: 30, face: 'A' },
            prop: null,
            fx: { type: 'spark', at: 'mid', count: 3 }
          },
          {
            atMs: 3600,
            allowContact: false,
            A: { dx: 22, pose: 'stare', say: 'A_2', sayMs: 2400, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 84, pose: 'eat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'crumb', at: 'mid', count: 3 }
          },
          {
            atMs: 5400,
            allowContact: false,
            A: { dx: 28, pose: 'salute', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 78, pose: 'spin', say: 'B_2', sayMs: 2400, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 7200,
            allowContact: true,
            A: { dx: 34, pose: 'idle', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 72, pose: 'nuzzle', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'heart', at: 'mid', count: 3 }
          },
          {
            atMs: 9000,
            allowContact: true,
            A: { dx: 40, pose: 'tip_hat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 66, pose: 'salute', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          }
        ],
        cleanupProps: []
      },
      {
        id: 'skit_holiday_gift',
        title: '圣诞拆礼物',
        durationMs: 11000,
        priority: 2.5,
        minBondLevel: 0,
        trigger: {
          mode: 'autonomous',
          event: null,
          weight: 60,
          cooldownMs: 14400000,
          timeWindow: null,
          maxPerDay: 2,
          weightWindows: null,
          holidays: ["christmas_eve", "christmas"]
        },
        beats: [
          {
            atMs: 0,
            allowContact: false,
            A: { dx: 10, pose: 'walk', say: 'A_1', sayMs: 2400, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 96, pose: 'look_up', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 1800,
            allowContact: false,
            A: { dx: 16, pose: 'tip_hat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 90, pose: 'shock', say: 'B_1', sayMs: 2400, durMs: 1100, hopH: 30, face: 'A' },
            prop: null,
            fx: { type: 'spark', at: 'mid', count: 3 }
          },
          {
            atMs: 3600,
            allowContact: false,
            A: { dx: 22, pose: 'stare', say: 'A_2', sayMs: 2400, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 84, pose: 'eat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'crumb', at: 'mid', count: 3 }
          },
          {
            atMs: 5400,
            allowContact: false,
            A: { dx: 28, pose: 'salute', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 78, pose: 'spin', say: 'B_2', sayMs: 2400, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          },
          {
            atMs: 7200,
            allowContact: true,
            A: { dx: 34, pose: 'idle', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 72, pose: 'nuzzle', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'heart', at: 'mid', count: 3 }
          },
          {
            atMs: 9000,
            allowContact: true,
            A: { dx: 40, pose: 'tip_hat', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'B' },
            B: { dx: 66, pose: 'salute', say: null, sayMs: 0, durMs: 1100, hopH: 0, face: 'A' },
            prop: null,
            fx: { type: 'star', at: 'mid', count: 3 }
          }
        ],
        cleanupProps: []
      }
    ]
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.duoScripts = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
