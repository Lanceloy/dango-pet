/**
 * dialogue-en.js — R26 English dialogue subset pool (pure data).
 *
 * Same pack shape as dialogue-pools.js so the behavior engine can swap
 * packs wholesale when the UI locale is English. Coverage: all 19 core
 * scenes x tuanzi 4 + juzi 4 + neutral 2 = 190 lines. This is a
 * SUBSET by design (the Chinese pool is ~630 lines with expansion +
 * seasonal); seasonal/holiday/duo/mischief scripts stay Chinese and
 * the help center says so. Neutral never borrows named-character
 * lines (same iron rule as the Chinese pool). dailyCap 2, no
 * punishment language, short lines that fit the bubble.
 */
(function (root) {
  'use strict';
  function pack(petId, scenes) {
    var out = {};
    Object.keys(scenes).forEach(function (scene) {
      out[scene] = scenes[scene].map(function (text, i) {
        return {
          id: 'en_' + petId + '_' + scene + '_' + (i + 1),
          text: text,
          dailyCap: 2
        };
      });
    });
    return { schemaVersion: '1.0', petId: petId, scenes: out };
  }
  var data = {
    schemaVersion: '1.0',
    locale: 'en',
    packs: {
      tuanzi: pack('tuanzi', {
        idle_chatter: [
          'Three tumbleweeds rolled past the town gate.',
          'Dust on the hat brim. Two flicks, fixed.',
          'Badge polished bright enough to see my nose.',
          'Juzi dropped biscuit crumbs in my boot again.'
        ],
        stare: [
          'Staring that long? Checking my papers?',
          'I see you. The sheriff sees everything.',
          'Blink contest? I never lose those.',
          'Eyes on me, partner. Flattering.'
        ],
        morning_early: [
          'Morning. Town gate just opened, dew still wet.',
          'Sun climbed over the cactus. My shift starts.',
          'Coffee first, heroics second. House rules.',
          'Early patrol, quiet streets. Best kind.'
        ],
        afternoon: [
          'Afternoon sun makes the badge extra shiny.',
          'Half the day patrolled. Holding steady.',
          'A siesta sounds fine, but duty first.',
          'Wind is warm. Tumbleweeds are restless.'
        ],
        dusk: [
          'Dusk. Lanterns on, boots off soon.',
          'Sky turned the color of weak tea and honey.',
          'One more patrol lap before the stars clock in.',
          'Evening breeze carries the town home.'
        ],
        late_night: [
          'Late. Even the moon is yawning, partner.',
          'Night watch is mine. You should rest.',
          'Stars are out. So is your bedtime, probably.',
          'Quiet town, loud thoughts. I will keep watch.'
        ],
        monday: [
          'Monday. Saddle up, no whining allowed.',
          'New week, same trusty hat. Let us ride.',
          'Monday patrol starts slow, ends proud.',
          'Fresh wanted posters for a fresh week.'
        ],
        friday: [
          'Friday. The town smells like weekend already.',
          'One more lap, then the tavern piano plays.',
          'Friday stars spend easier. Science.',
          'Almost there, partner. Hat stays on.'
        ],
        focus_companion: [
          'I will guard the perimeter. You focus.',
          'Quiet boots, sharp eyes. Working beside you.',
          'No tumbleweed gets past me. Carry on.',
          'Focus patrol: I watch, you conquer.'
        ],
        focus_end: [
          'Patrol complete. Stamp it, partner.',
          'Fine work. The town owes you a star.',
          'Done and dusted. Shake the trail off.',
          'That is how it is done in this town.'
        ],
        water_remind: [
          'Water break. Sheriff orders.',
          'Dry throat, slow draw. Drink up.',
          'The tavern tap misses you, partner.',
          'Hydrate now, thank me at sunset.'
        ],
        water_done: [
          'Good. Canteen duty done.',
          'Water logged. Badge approves.',
          'Refilled and ready. Ride on.',
          'That is the spirit. Stay hydrated.'
        ],
        todo_done: [
          'Poster torn down. Case closed.',
          'Another bounty collected. Fine work.',
          'Board gets lighter, town gets safer.',
          'Stamped, sealed, celebrated quietly.'
        ],
        react_pet: [
          'Heh. Hat stays on, heart melts anyway.',
          'Pat accepted. Morale plus ten.',
          'Careful, partner. I might get used to this.',
          'That is the spot. Sheriff approved.'
        ],
        react_poke: [
          'Poke noted. Retaliation: none. This time.',
          'Hey. The badge is not a button.',
          'One poke, one raised eyebrow. Fair trade.',
          'You rang, partner?'
        ],
        react_pickup: [
          'Whoa. Air patrol was not on the schedule.',
          'Put the sheriff down gently, partner.',
          'I can see the whole town from here.',
          'Flying without a horse. Bold move.'
        ],
        weather_rain: [
          'Rain. Hat brim becomes a tiny roof.',
          'Puddles on main street. Boots beware.',
          'Rainy patrols build character. Allegedly.',
          'Listen to that. Town roof drumming.'
        ],
        reunion_away: [
          'Back at last. Town kept your seat warm.',
          'Missed you, partner. Patrol felt longer.',
          'There you are. Badge missed shining for you.',
          'Welcome back. Tumbleweeds behaved. Mostly.'
        ],
        sedentary: [
          'Been sitting a while. Stretch those legs.',
          'Even sheriffs stand up between patrols.',
          'Walk a lap. I will guard the chair.',
          'Spine check, partner. Move a little.'
        ]
      }),
      juzi: pack('juzi', {
        idle_chatter: [
          'Sunbeam found. Claimed. Mine now.',
          'I chased a dust speck. It surrendered.',
          'Tail says hello. Tail always says hello.',
          'Snack radar: faint signal from the kitchen.'
        ],
        stare: [
          'You stare, I stare. I win, obviously.',
          'Looking at me? I am very lookable.',
          'Blink first and owe me a fish snack.',
          'Yes, I am cute. No, I will not stop.'
        ],
        morning_early: [
          'Morning! Breakfast thoughts already happening.',
          'Sun is up, I am up, snacks should be up.',
          'Stretch one, stretch two, world domination later.',
          'Early bird gets the worm. I get the sunbeam.'
        ],
        afternoon: [
          'Afternoon nap window is approaching fast.',
          'Warm desk, warm cat, perfect equation.',
          'I supervised your work. You did great.',
          'Halfway to dinner. Stay strong, partner.'
        ],
        dusk: [
          'Dusk zoomies loading. Brace yourself.',
          'Sky is orange. I match the sky now.',
          'Evening patrol, but make it adorable.',
          'Dinner o clock is my favorite o clock.'
        ],
        late_night: [
          'Night is for cats. And also for your sleep.',
          'I will guard the dark. You dream big.',
          'Moon is a giant nightlight. Approved.',
          'Sleepy humans make excellent pillows.'
        ],
        monday: [
          'Monday? I napped through the announcement.',
          'New week, same excellent cat. Let us go.',
          'Monday needs extra pats. House rules.',
          'I believe in you. Also in second breakfast.'
        ],
        friday: [
          'Friday! Weekend sunbeams incoming.',
          'Almost cuddle o clock all weekend long.',
          'Friday fish snacks taste like victory.',
          'We made it. I helped by being cute.'
        ],
        focus_companion: [
          'I will sit here and be quietly gorgeous.',
          'Focus mode: cat on duty, purrs muted.',
          'Working hard? I am watching proudly.',
          'No distractions get past this cat.'
        ],
        focus_end: [
          'Done! Now the reward pats, please.',
          'You finished! I supervised flawlessly.',
          'Victory stretch together. One, two!',
          'Star earned. Cat approved. Snack time?'
        ],
        water_remind: [
          'Water break! Even cats approve hydration.',
          'Sip sip. I will watch the glass.',
          'Your cup looks lonely. Fill it up.',
          'Drink water, get a complimentary meow.'
        ],
        water_done: [
          'Hydrated human, happy cat.',
          'Good sip. Purrs incoming.',
          'Water done. Back to being brilliant.',
          'That is my partner. Well watered.'
        ],
        todo_done: [
          'Task down! I would high-five if I could.',
          'Another one bites the dust. Meow.',
          'Checklist shrinking, pride growing.',
          'Done and dusted, just like my paws.'
        ],
        react_pet: [
          'Purr purr purr. Do not stop.',
          'Yes. That spot. Exactly that spot.',
          'Head pats: the official love language.',
          'I melt. Officially a puddle of cat.'
        ],
        react_poke: [
          'Poke received. Dignity slightly dented.',
          'Hey! The belly is a trap, not a button.',
          'One poke equals one dramatic flop.',
          'You have my attention. Use it wisely.'
        ],
        react_pickup: [
          'Airborne cat! This is my final form.',
          'Up we go. Mind the tail, please.',
          'I can see snacks from up here.',
          'Flying cat service, now boarding.'
        ],
        weather_rain: [
          'Rain outside, cozy inside. Perfect.',
          'Wet paws are cancelled today.',
          'Window watching weather. My specialty.',
          'Rain sounds like tiny applause.'
        ],
        reunion_away: [
          'You are back! I kept the sunbeam warm.',
          'Missed you. The desk felt too big.',
          'Welcome home, favorite human.',
          'Absence made the purrs grow louder.'
        ],
        sedentary: [
          'Stand up and stretch with me. Like this.',
          'Sitting statue mode: deactivated, please.',
          'Walk break! I will supervise from here.',
          'Wiggle break. Doctor cat orders.'
        ]
      }),
      neutral: pack('neutral', {
        idle_chatter: ['Keeping you company, quietly.', 'Nice spot on this desktop.'],
        stare: ['Hello there. I see you too.', 'Staring contest accepted.'],
        morning_early: ['Good morning. Ready when you are.', 'A fresh start today.'],
        afternoon: ['Afternoon already. Time flies.', 'Steady as we go.'],
        dusk: ['Evening is settling in.', 'Winding down together.'],
        late_night: ['It is late. Rest soon, okay?', 'Night watch, quietly.'],
        monday: ['New week. One step at a time.', 'Monday, handled together.'],
        friday: ['Friday at last. Well done.', 'Weekend is close now.'],
        focus_companion: ['Focusing beside you, quietly.', 'I will keep watch while you work.'],
        focus_end: ['Focus session complete. Nice work.', 'Done. Take a breath.'],
        water_remind: ['Time for some water.', 'A quick drink break?'],
        water_done: ['Hydrated. Good.', 'Water break done.'],
        todo_done: ['Task complete. Well done.', 'One more checked off.'],
        react_pet: ['That feels nice. Thank you.', 'Pats appreciated.'],
        react_poke: ['Hello! You have my attention.', 'Poke received.'],
        react_pickup: ['Whoa, up we go.', 'Careful, please.'],
        weather_rain: ['Rainy day. Cozy here.', 'Listening to the rain.'],
        reunion_away: ['Welcome back. Missed you.', 'Good to see you again.'],
        sedentary: ['Time to stretch a little.', 'A short walk would help.']
      })
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.dialogueEn = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
