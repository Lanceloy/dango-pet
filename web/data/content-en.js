/**
 * content-en.js — R27 English content completion (pure data, UMD).
 *
 * R26 shipped an English interface + a 190-line dialogue subset, but the
 * CONTENT layer stayed Chinese: duo scenes, mischief acts, seasonal /
 * holiday lines and feeding reactions. This file mirrors those pools in
 * English with the exact same shapes, so the host can swap them wholesale
 * when the UI locale is English:
 *
 *   duoLines      -> duo-engine setLines()      (13 skits + poke/summon/
 *                                                dismiss + 8 banter pairs)
 *   mischiefLines -> mischief-engine setLines() (7 acts + shoo/stop/notes)
 *   seasonPacks   -> merged into the dialogue packs like the Chinese
 *                    season-dialogue.js scenes (17 scenes x 3 voices)
 *   foodLines     -> town-engine setFoodLines() (12 foods x 2 voices,
 *                    plus the full-belly and imported-PNG fallbacks)
 *
 * Town letters / postcards / shop names are rendered DOM text, so they
 * are translated through the i18n-en dictionary instead (exact-match
 * entries added in R27). Voices keep their character: tuanzi = calm dry
 * sheriff, juzi = cheeky orange-cat deputy, neutral = action cues for
 * imported PNGs and never borrows a named character's lines. Lines stay
 * short enough for the speech bubble and punishment-free.
 */
(function (root) {
  'use strict';

  function P(tuanzi, juzi, neutral) {
    return { tuanzi: tuanzi, juzi: juzi, neutral: neutral };
  }

  var duoLines = {
    skits: {
      skit_feed_snatch: {
        B_1: P(
          ['Taste-testing for my partner. Perfect.', 'Patrol burns energy. Two bites first.'],
          ['Dinner! Let me taste this crunch first!', 'Smells great — just one tiny stolen bite!'],
          ['*dashes to the bowl, chewing non-stop*', '*ears up, takes the first big bite*']),
        A_1: P(
          ['Slow down, half that bowl was mine.', 'Leave me two pieces of jerky, at least.'],
          ['Hey! That bowl landed by my paws first!', 'Fast mouth! Share half with me!'],
          ['*edges closer, staring at the bowl*', '*taps the bowl rim, asking to share*']),
        B_2: P(
          ['Fine, scoot over. We split it.', 'Ahem. Half each tastes better anyway.'],
          ['Hee, sharing! Your side has bigger bits!', 'Scoot a bit — half for you, half for me!'],
          ['*shuffles aside to make room*', '*backs off a step, freeing bowl space*']),
        A_2: P(
          ["That's partner style. No rush.", 'Eating together just feels right.'],
          ['So good! Same table next dinner!', 'Crunch crunch — two shares, double happy!'],
          ['*both heads in the bowl, crunching*', '*side by side, chewing in sync*'])
      },
      skit_focus_highfive: {
        A_1: P(
          ['Steady round. Well done.', "Time's up — clean job, partner."],
          ['Ding, done! Come claim your high-five!', 'You lasted the whole round! High-five!'],
          ['*lifts head, waving a partner over*', '*waves eagerly to celebrate together*']),
        B_1: P(
          ['Good, stretch the joints. High-five.', 'Teamwork like that earns the slap.'],
          ['Coming! Brace for a full-speed five!', 'Sprint ready — three, two, slap!'],
          ['*trots over, paw raised high*', '*hops into place, paw out, excited*']),
        A_2: P(
          ['Done. Water break, rest the shoulders.', 'Beautiful. A few minutes of rest now.'],
          ['What a slap! Reward: one big stretch!', 'Perfect teamwork! Rest and recharge!'],
          ['*lands steady, nodding with pride*', '*lands light, chin up, pleased*']),
        B_2: P(
          ['Next round, same post. Call me.', 'Rest up first. Good rhythm.'],
          ['Next focus round, I sprint with you!', 'Tail is happy-wagging. Again soon!'],
          ['*tail wagging, swaying happily*', '*tail swishing, two little hops*'])
      },
      skit_midnight_nap: {
        A_1: P(
          ['Late night. Even the wind slowed.', 'Lanterns dim. Eyelids are fighting me.'],
          ['Yawn... the moon climbed so high.', 'So sleepy all of a sudden...'],
          ['*big yawn, blinking sleepy eyes*', '*slow yawn, curling in smaller*']),
        B_1: P(
          ['Rest here. I will listen to the wind.', 'Borrow half my shadow. Ten minutes.'],
          ['Leaning on you... just five minutes...', 'Night breeze is chilly. Closer is warmer.'],
          ['*tiptoes close, curls up, eyes shut*', '*settles beside, long slow breath out*']),
        A_2: P(
          ['Good night. Town gate at dawn.', 'Lamp stays on. Nap first.'],
          ['Mm... patrol again tomorrow...', 'Zzz... asleep on moonlight...'],
          ['*lies down, breathing slowing*', '*head tilted, drifting into light sleep*']),
        B_2: P(
          ['Mmh... tumbleweed, out of my boot...', 'Mm... malt candy for breakfast...'],
          ['Mmh... three star biscuits for me...', 'Hee... caught the biggest cloud...'],
          ['*whiskers twitch, mumbling in sleep*', '*sleepy lip-smack, paw grabs at air*'])
      },
      skit_hat_heist: {
        B_1: P(
          ['Borrowing your brim for shade. Bye.', 'Checking the hat string. Holding it.'],
          ['Got it! Big hat day for me!', 'Borrowing for three seconds — catch me!'],
          ['*leaps, grabs the hat, dashes off*', '*snatches the hat, spins and runs*']),
        A_1: P(
          ['That brim will bury you. Stop.', 'You dare swipe my duty hat?'],
          ['Ah! My hat flew off! Give it back!', 'Hey, stop! You are wearing it backwards!'],
          ['*startles, hurries after in pursuit*', '*freezes half a second, then chases*']),
        B_2: P(
          ['Ahem. Brim too wide. Road went dark.', 'Misjudged. This hat is deep.'],
          ['Why is it dark? Where is the road?!', 'Waa, eyes covered, I am dizzy!'],
          ['*brim slides over eyes, wobbling*', '*blinded by hat, tiny panicked steps*']),
        A_2: P(
          ['Two sizes big. Grow into it first.', 'Returned. Watch where you walk.'],
          ['Ha, caught you! It suits me best!', 'Got it back! I guard this hat tight!'],
          ['*takes hat back, sets it straight*', '*re-seats the brim, head held proud*']),
        B_3: P(
          ['Next time, smaller size. Rematch.', 'Fine. It does look right on you.'],
          ['Hmph! Tiptoes next time, I will nail it!', 'Hee, I looked super mighty though, right?'],
          ['*rubs head, tail flick, acting casual*', '*grinning, tail wagging, undaunted*'])
      },
      skit_head_nuzzle: {
        B_1: P(
          ['Wind is chilly. Come share warmth.', "Don't move. Shoulder, two seconds."],
          ['Nuzzle nuzzle! Your fur is so soft today!', 'Cuddle time! No dodging allowed!'],
          ['*leans in, fluffy head nuzzle*', '*softly presses forehead to forehead*']),
        A_1: P(
          ['Mm. Fur is smooth. Good.', 'Fine, two pats. Gold star.'],
          ['Hee, head pats! You did great today!', 'Come, smooth fur, less tired!'],
          ['*raises a paw, two gentle head pats*', '*strokes the forehead, very gently*']),
        B_2: P(
          ['Whew... resting is nice sometimes.', 'Mm. Mood refilled to full.'],
          ['Purr purr... charged to one hundred!', 'So comfy, almost fell asleep!'],
          ['*eyes squinted, contented purring*', '*head tilted in bliss, soft purrs*'])
      },
      skit_tumbleweed_chase: {
        B_1: P(
          ['Northwest wind sent one. I will stop it.', 'Target in sight. Preparing intercept.'],
          ['A round rolly thing! Watch me pounce!', 'Tumbleweed, stop! Arrest time!'],
          ['*crouches low, eyes locked on the weed*', '*wiggles, aiming at the passing weed*']),
        A_1: P(
          ['It turns fast. Watch your feet.', "Don't charge. Wind is shifting."],
          ['Wait for me! Mind the cactus patch!', 'Slow down, it is turning!'],
          ['*trots behind, looking around*', '*follows calmly, ready for a miss*']),
        B_2: P(
          ['Tch. Downwind, faster than a horse.', 'Wind over limit. Letting it pass today.'],
          ['Waa, stars are spinning...', 'It got lucky. I did not miss!'],
          ['*sits down hard, shaking off grass bits*', '*dizzy head shake, paws dusting off*']),
        A_2: P(
          ['Enough. Dust off, back to town.', 'Weed escaped, nobody hurt. Good.'],
          ['You okay? Let me dust your back!', 'Pfft, next time we flank it, both sides!'],
          ['*brushes dust off the partner*', '*pulls partner up, heading home*'])
      },
      skit_biscuit_tug: {
        B_1: P(
          ['Star biscuit. Finder shares, by law.', 'Fast paws win. I have a grip too.'],
          ['I spotted that star biscuit first! Let go!', 'This one baked crispiest. Mine!'],
          ['*paw planted on biscuit, pulling back*', '*eyes shining, gripping the biscuit*']),
        A_1: P(
          ["Don't yank, it will crumble.", 'Strong grip. It will snap soon.'],
          ['No letting go! My tea depends on it!', 'Heave ho, come to my side!'],
          ['*holding the other end, not budging*', '*teeth gritted, crumbs raining down*']),
        B_2: P(
          ['Snap, perfect halves. Saved the knife.', 'Huh. Remarkably even split.'],
          ['Crack, two halves! One each, perfect!', 'Hee, my half has an extra pointy corner!'],
          ['*waves half a biscuit, quite pleased*', '*looks at half biscuit, tail wagging*']),
        A_2: P(
          ['Tea time. No crumbs in boots.', 'Sharing is easiest. Eat while crisp.'],
          ['Crunch crunch, shared tastes better!', 'Biscuit cheers! Perfect afternoon tea!'],
          ['*both nibbling their halves, crunching*', '*slow happy chewing, crumbs flying*'])
      },
      skit_tie_scarf: {
        B_1: P(
          ['Achoo... morning wind bites.', 'Achoo! Stood in the draft too long.'],
          ['Achoo! Wind froze my nose!', 'Achoo! Sun is slacking today!'],
          ['*neck shrunk, one small sneeze*', '*nose tickles, achoo, ears shaking*']),
        A_1: P(
          ['Chin up. Red scarf, tied properly.', "Hold still, slip knot won't choke."],
          ["Don't move, watch my pretty knot!", 'Chin higher — tied, no more wind!'],
          ['*wraps the scarf, ties a neat knot*', '*on tiptoes, smoothing scarf corners*']),
        A_2: P(
          ['Done. Warm and sharp.', 'Set. Run into the wind now.'],
          ['All done! Red looks great on you!', 'Masterpiece! Spin and show me!'],
          ['*steps back, admiring, nodding*', '*paws dusted, eyes sparkling at partner*']),
        B_2: P(
          ['Mm, fine craft. Thanks, partner.', 'Toasty. Hot milk on me later.'],
          ['So warm! Watch me spin!', 'Hee, soft and warm. Wind, begone!'],
          ['*spins in red scarf, tail wagging*', '*buried in warm scarf, one happy spin*'])
      },
      skit_sunset_watch: {
        A_1: P(
          ['Clouds baked orange. Not bad.', 'This light looks like an old picture book.'],
          ['Wow, sky is jam-red at the edge!', 'Look look, sun is rolling behind the hill!'],
          ['*sitting side by side, watching the sky*', '*gazing at sunset, ears relaxed*']),
        B_1: P(
          ['Long day. Sitting blank a while is fine.', 'Wind turned warm. Day complete.'],
          ['Shadows so long, we look like giants!', 'Sitting here daily feels so good.'],
          ['*toes swinging in the sunset glow*', '*squinting into the breeze, quiet*']),
        A_2: P(
          ['Sun is down. Clock out early too.', 'Getting dark. Small lamp time.'],
          ['First star soon. Head back?', 'Sunset viewed, battery full, happy night!'],
          ['*fading light, glancing at partner*', '*watching last glow, slight nod*']),
        B_2: P(
          ['Mm. Clear tomorrow, same spot.', "Let's go. Dinner scouting on the way."],
          ['Tomorrow dusk, this good spot again!', 'Yes please, evening breeze made me hungry!'],
          ['*tail flick, knowing glance back*', '*swaying contentedly in the dusk*'])
      },
      skit_patrol_straggle: {
        A_1: P(
          ['Left, one two. Routine patrol, keep up.', 'Left edge to right edge. Move out.'],
          ['All units out! Step to my rhythm!', 'One two one, mighty patrol today!'],
          ['*marching proudly, steps in rhythm*', '*chest out, big strides, leading patrol*']),
        B_1: P(
          ['Hold on, a wildflower in the bricks.', 'That little sprout looks spirited.'],
          ['Wow! A tiny yellow flower hiding here!', 'Shh, a ladybug napping on a leaf!'],
          ['*brakes suddenly, crouching to look*', '*stuck staring at a roadside treasure*']),
        A_2: P(
          ['Hm? Footsteps behind me stopped.', 'Straggler, back in formation.'],
          ['Huh, where are you? Still crouching back there!', 'Hey! Keep up, patrol is far ahead!'],
          ['*stops, turns back, puzzled look*', '*turns, waving partner to hurry*']),
        B_2: P(
          ['Ahem, inspection done. Rejoining!', 'Copy that, full speed to position!'],
          ['Ah! So far already — wait, coming!', 'Oh no oh no, sprinting to the squad!'],
          ['*leaps up startled, paws scrambling*', '*bounces up, dashing forward*']),
        A_3: P(
          ['Fine. Salute is crisp. Once only.', 'Catch breath first. Flower next time, together.'],
          ['Ha, panting like bellows! Rest two seconds!', 'That salute was so cool, forgiven!'],
          ['*waits for partner, smiling nod*', '*returns the salute, walking on together*'])
      },
      skit_holiday_lantern: {
        A_1: P(
          ['Lantern higher, gate gets brighter.', 'Red lantern, badge. Festive.'],
          ['Lantern time! I hold, you hang!', 'Red red lantern, so festive!'],
          ['*gazing up at lantern, eyes shining*', '*circles the lantern, tail held high*']),
        B_1: P(
          ['Hold steady, no wobbling.', 'Straight. Smooth year ahead.'],
          ['Hung! Happy New Year, meow!', 'Lantern lit, New Year flavor is here!'],
          ['*hops up, taps the lantern tassel*', '*makes a small wish at the lantern*']),
        A_2: P(
          ['Dumplings in. New Year vigil begins.', "New Year's Eve dinner, one each."],
          ['Dumplings! Mine came out crooked!', "Vigil, not sleepy... really not."],
          ['*holding hot dumplings, warming paws*', '*leaning on partner, dozing at vigil*']),
        B_2: P(
          ['Peaceful New Year, partner.', 'Patrol together again this year.'],
          ['Happy New Year! Red envelope please, meow!', 'Eat well, sleep well this year too!'],
          ['*paws together, New Year bow*', '*spinning happily under the lantern*'])
      },
      skit_holiday_mooncake: {
        A_1: P(
          ['Mooncake in four. Fair.', 'Mid-Autumn moon. Patrol paused.'],
          ['Mooncake! Egg yolk one is mine!', 'Moon so round, like a big mooncake!'],
          ['*holding mooncake, gazing at moon*', '*nose close, sniffing the mooncake*']),
        B_1: P(
          ['Slow bites. No choking.', 'Tea with mooncake. Just right.'],
          ['Yummy yummy, so sweet!', 'This piece is mine, no stealing!'],
          ['*nibbling mooncake in small bites*', '*eyes squinted in satisfaction*']),
        A_2: P(
          ['Moon reached the water tower top.', 'Town is extra quiet tonight.'],
          ["Let's watch the moon together, meow.", 'Stars came out to join too.'],
          ['*sitting side by side, round moon above*', '*pushes last mooncake piece to partner*']),
        B_2: P(
          ['Happy Mid-Autumn, partner.', 'Moon round, people whole. Peace.'],
          ['Happy Mid-Autumn! Same next year!', 'Shared mooncake tastes best!'],
          ['*leaning on partner, tail swaying*', '*waves a paw at the moon*'])
      },
      skit_holiday_gift: {
        A_1: P(
          ['Gift under the pine. No peeking.', 'Christmas Eve. Town like a snow globe.'],
          ['Gift gift! Can I unwrap it?', 'Stocking hung, waiting for candy!'],
          ['*circling the pine, sniffing*', '*ear pressed to the gift box*']),
        B_1: P(
          ['Unwrap it. Tear gently.', 'Bells rang. Reindeer passed by.'],
          ["Opened! It's what I wanted!", 'Merry Christmas, meow!'],
          ['*paws tearing paper, eyes shining*', '*hugging gift, bouncing with joy*']),
        A_2: P(
          ['Red hat with badge. Suits you.', 'Lantern extra warm tonight.'],
          ['Bells! Did the reindeer come?', 'Snowflake on my nose. Melted.'],
          ['*red hat on, chest puffed*', '*catches a snowflake, studying it*']),
        B_2: P(
          ['Merry Christmas, partner.', 'Sleep well tonight.'],
          ['Merry Christmas! Same next year!', 'Half the gift is yours, meow!'],
          ['*pushes gift toward partner*', '*sitting side by side under the pine*'])
      }
    },
    poke: P(
      ['Hm? Need me, or just a poke?', 'On duty, ready for orders.', 'Hat brim crooked? That is on you.'],
      ['Wa, ticklish! Poke again and I counter!', "I'm here! Biscuit distribution time?", 'Hee, singled out! Full spirit today!'],
      ['*poked gently, head tilted back*', '*ears twitch, small happy hop*', '*sways with it, tail wagging, pleased*']),
    summon: P(
      ['Deputy on post. We keep you company together.', 'Heard the desk is lively. Hat on, helping out.'],
      ['Ta-da, reporting! Double fluff, double happy!', "I'm here! Desktop patrol, full squad!"],
      ['*trots in, waving cheerfully*', '*lands steady, hurries to the desk edge*']),
    dismiss: P(
      ['Back to the gate for sun. Call anytime.', 'Desk is yours. One shout and I return.'],
      ['Off to bake biscuits in the cabin. Miss me, call!', 'Sneaking a nap first. Play again soon!'],
      ['*gentle paw wave, strolling to the corner*', '*polite nod, trotting back to the cabin*']),
    banter: [
      { a: { tuanzi: 'Who dropped biscuit crumbs in my boot again?', juzi: 'That pastry crumb by the desk — your stash?', neutral: '*shakes biscuit crumbs off its feet*' },
        b: { tuanzi: 'Wind blew them there. Not my doing.', juzi: 'That is toll money for the ants!', neutral: '*admires the view, feet quietly retreating*' } },
      { a: { tuanzi: 'This sunny window spot, I claimed it first.', juzi: 'This warm patch of sun is my throne!', neutral: '*settles into the brightest sun patch*' },
        b: { tuanzi: 'Share half the shade, wind is strong.', juzi: 'Squeeze in! Sun split two ways still warms!', neutral: '*shamelessly squeezes half a spot into the light*' } },
      { a: { tuanzi: "Today's patrol route: left or right?", juzi: 'Eyes left! Left drawer first today!', neutral: '*looking both ways, torn on direction*' },
        b: { tuanzi: 'Whichever is nearer snacks goes first.', juzi: 'Left first, heard dried fish hides there!', neutral: '*paw points firmly at the fun end*' } },
      { a: { tuanzi: 'Your tail swept my brim three times.', juzi: 'Hey, were you just eyeing my tail?', neutral: '*cheek swept, shakes head helplessly*' },
        b: { tuanzi: 'Strong wind. It wanted to say hi.', juzi: "Too happy to stop! Dusting you off!", neutral: '*tail innocently sways twice more*' } },
      { a: { tuanzi: 'Three PM. Sleepiest hour of the day.', juzi: 'Tea time should move one hour earlier!', neutral: '*chin on paw, eyelids drooping*' },
        b: { tuanzi: 'Agreed. Big stretch to wake up first.', juzi: 'Eyes shut five seconds counts as nap!', neutral: '*yawns along, stretching out lazily*' } },
      { a: { tuanzi: 'Gate cactus looks taller today.', juzi: 'Guess when the cactus will bloom?', neutral: '*gazing up, curious expression*' },
        b: { tuanzi: "Don't count spines up close. Nose risk.", juzi: 'When it blooms, picnic beside it!', neutral: '*nodding, paws shaping a flower bud*' } },
      { a: { tuanzi: 'Your steps are so light, barely heard you.', juzi: 'Contest: softest landing. I win, surely!', neutral: '*ears up, listening to near-silent steps*' },
        b: { tuanzi: 'Boot soles worn flat. Soft pads next time.', juzi: 'Paw pads have built-in silencers. Envy away!', neutral: '*tiptoes two show-off silent steps*' } },
      { a: { tuanzi: 'Partner nearby makes duty less dull.', juzi: 'Zoning out together is fun too!', neutral: '*leans close, sitting quietly side by side*' },
        b: { tuanzi: "Mm. Tomorrow's sun, we guard it together.", juzi: "Of course! Town's best partner pair!", neutral: '*tails sway in sync, shoulders bump*' } }
    ]
  };

  var mischiefLines = {
    acts: {
      carry_orange: {
        start: P(
          ['Requisitioning this orange. Returned after patrol.', 'Orange on patrol. Adds authority.'],
          ['Orange orange! Carrying it for a lap!', 'Watch me! This orange patrols with me!'],
          ['*picks up an orange, tiny steps, off we go*', '*orange on head, wobbling forward*']),
        end: P(
          ['Patrol done, orange intact. Dismissed.', 'Orange stayed put. Dignity preserved.'],
          ['Hee, orange still in my mouth!', 'Lap done! Orange fully accounted for!'],
          ['*sets orange down gently, tail flick*', '*hugs the orange, deeply satisfied*']),
        partner: P(
          ["Slow down, the orange isn't a fugitive.", 'Grip tight. Dropped means you fetch.'],
          ['Wa! One segment for me! Just one!', 'Slower! The orange gets carsick!'],
          ['*head tilted, watching orange roll*', '*paw reaches out, then quietly retreats*'])
      },
      wanted_note: {
        start: P(
          ['New wanted poster. Posting at desk edge.', 'This note, please pass it around.'],
          ['Wanted poster is here! Read it, read it!', 'I post it! This one has presence!'],
          ['*dragging a note, marching to desk edge*', '*note on head, shuffling over*']),
        end: P(
          ['Wind took the poster. Case closed.', 'Posted and seen. No need to take it seriously.'],
          ['Oops, it flew away! Fast one!', 'Note went traveling. Post again next time!'],
          ['*watches note drift off, waves a paw*', '*chases two steps, stops to watch it fly*']),
        partner: P(
          ['Fine writing. Slightly floaty letters.', 'Wanted who? Water first, talk later.'],
          ['Haha, I love this wanted poster!', 'Post it higher! Whole town must see!'],
          ['*leans in, reading the note twice*', '*nods at the note in approval*'])
      },
      hoofprints: {
        start: P(
          ['Leaving hoofprints. Proof of patrol.', 'Footprint graffiti. Western tradition.'],
          ['Da da da! Look at my little hoofprints!', 'One lap! Floor covered in my signature!'],
          ['*trots off, prints trailing behind*', '*da-da-da around the desk edge*']),
        end: P(
          ['Prints fade on their own. No trace left.', 'Patrol complete, hoofprints as witness.'],
          ['Look! A string of little flower prints!', 'Done running, prints slowly fading!'],
          ['*looks back at footprints, very proud*', '*sits by the prints, tail swaying*']),
        partner: P(
          ['Neat prints. Practice paid off.', "Slow down, floor isn't yours to mop."],
          ['Wa! I want to stamp a string too!', 'Your prints are a size bigger than mine!'],
          ['*follows the prints step by step*', '*counts prints, loses count halfway*'])
      },
      tumbleweed_roll: {
        start: P(
          ['Tumbleweed crossing. Make way.', 'Another one. Chase or not?'],
          ['Tumbleweed! Stop! No running!', 'Wow it rolls fast, chasing chasing!'],
          ['*ears up, staring at the rolling weed*', '*crouches low, ready to pounce*']),
        end: P(
          ['Let it roll. That is the West.', 'Chased it. Effort counts.'],
          ['So close to hugging it! Next time!', 'It escaped, but I chased seriously!'],
          ['*pounced on air, dusting paws*', '*hugged weed, rolled half a turn, dizzy*']),
        partner: P(
          ["Careful, don't roll yourself in.", "Two steps is enough, it broke no law."],
          ['Go go go! Almost there!', 'Haha, your missed pounce looks so funny!'],
          ['*bouncing alongside, cheering*', '*spins with the weed, dizzy now*'])
      },
      saddlebag_rummage: {
        start: P(
          ['Saddlebag... should hold snacks.', 'Routine check. Inventory time.'],
          ['Rummage rummage! What treasure hides inside?', 'Saddlebag expedition begins!'],
          ['*head buried in saddlebag, rummaging*', '*paw digging around in the bag*']),
        end: P(
          ['All stuffed back. Nothing missing.', 'Check complete. Stock levels... classified.'],
          ['Stuff it back, pretend nothing happened!', 'Hee, the sock went home too!'],
          ['*guiltily stuffing items back one by one*', '*pats the bag, acting innocent*']),
        partner: P(
          ['Tidy up after rummaging. No mess left.', 'That sock. Mine, I believe?'],
          ['Find snacks, share half with me!', 'Haha, a sock flew out!'],
          ['*peeks into the bag, full of curiosity*', '*picks up the flown sock, hands it back*'])
      },
      hide_hat: {
        start: P(
          ['Hiding the hat a moment. Just a moment.', 'Sheriff hat disappearance case: opening.'],
          ['Hee, borrowing the hat away!', 'Hat-hiding operation begins!'],
          ['*tiptoes close, paw reaching for hat*', '*grabs hat in mouth, slips away fast*']),
        end: P(
          ['Hat returned. Case solved.', 'Hidden and found. Wrap up.'],
          ['Found it found it! Hat is back!', 'Hee, behind the cactus is safest!'],
          ['*hat back on head, straightened*', '*circles cactus, hat reappears*']),
        partner: P(
          ['Where is my hat? Anyone seen it?', 'Behind the cactus... knew it was you.'],
          ['Hat hat! Where did you hide it!', 'Hmph, I guessed cactus all along!'],
          ['*touches head top, freezes a beat*', '*looks around, paw scratching head*'])
      },
      fake_cursor: {
        start: P(
          ['This cursor is fake. Dragging for fun.', 'Real cursor untouched. This one is mine.'],
          ['Dragging the big cursor on patrol!', 'Fake cursor departs! Real one, fear not!'],
          ['*dragging a big rope arrow, proudly*', '*cartoon cursor on head, patrolling*']),
        end: P(
          ['Patrol done. Fake cursor dismissed.', 'Real cursor unharmed. Relax.'],
          ['Hee, big cursor is tired too!', 'Drag complete! Your cursor is fine!'],
          ['*sets big arrow down, dusts paws*', '*circles the arrow, very satisfied*']),
        partner: P(
          ['That arrow is bigger than you. Tone it down.', 'Fake one, yet dragged with such spirit.'],
          ['Wow, huge cursor! Let me drag it too!', 'Haha, it stands out more than you!'],
          ['*stares at arrow, eyes following it*', '*paw reaches out, taps the arrow tip*'])
      }
    },
    shoo: P(
      ['Fine fine, dismissed. No more mischief.', 'Caught red-pawed. Retreat, retreat.'],
      ['Oops, spotted! Going, going!', 'Okay okay, no more playing!'],
      ['*ears droop, slinks back into place*', '*tongue out, bounces away*']),
    stop: P(
      ['Wanted mode off. Town at peace.', 'Dismissed. Quiet company from now on.'],
      ['Okay okay, mischief clocked out!', 'Switched off! Behaving now!'],
      ['*props put away, sitting up straight*', '*yawns, back to well-behaved*']),
    notes: [
      'WANTED: dehydrated — reward: water',
      'WANTED: long-sitters — stand, stroll',
      'WANTED: unsaved files — press save!',
      'WANTED: eye-rubbers — look far away',
      'WANTED: stretch-holders-back',
      'WANTED: lunch-skippers',
      'WANTED: stiff shoulders — shrug it off',
      'WANTED: night owls — rest earlier',
      'WANTED: unblinking — blink thrice',
      'WANTED: slouchers — sit up straight',
      'WANTED: heavy hearts — deep breath',
      'WANTED: self-praise skippers — great job'
    ]
  };

  // Seasonal / holiday scenes, same pack shape as dialogue-en.js so the
  // host merges them into the English packs exactly like the Chinese
  // season-dialogue.js scenes merge into the Chinese packs.
  function seasonPack(petId, scenes) {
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

  var seasonPacks = {
    tuanzi: seasonPack('tuanzi', {
      season_spring: ['Petal on the brim, like a stamp.', 'Spring wind, gate flag stands proud.', 'Patrol season. Steps feel lighter.'],
      season_summer: ['Sun is fierce. Patrol takes the shade.', 'Fireflies are the town night lamps.', 'Summer canteen stays full. Remember.'],
      season_autumn: ['Leaves pave the road, rustling underfoot.', 'Autumn stocking season. Warehouse checked.', 'Wind smells of roasted sweet potato.'],
      season_winter: ['Snow patrol. Boots need grip.', 'Scarf tight, night patrol fears no cold.', 'Snow on the badge, sparkling.'],
      night_patrol: ['Night patrol starts. Lantern is mine.', 'Stars clocked in. So did I.', 'Quiet night. Good for thinking.'],
      weather_snow: ['Snow is heavy, footprints in rows.', 'On days like this, hot tea beats bounty.'],
      weather_cloud: ['Clouds hang low, town tucked under a quilt.', 'Overcast patrol. No sunburn. Fine.'],
      holiday_new_year: ['Happy New Year! Town peaceful this year too.', 'New Year patrol, first lap. Spirited!', 'New year, bounty board reopens.'],
      holiday_spring_festival_eve: ['New Year Eve, lanterns all hung.', 'Reunion dinner scent fills the town.', 'Vigil tonight, lantern stays lit.'],
      holiday_spring_festival: ['Happy Spring Festival! Greetings to all.', 'Patrol under red lanterns, joyful.', 'First day of spring festival, all smooth.'],
      holiday_valentine: ['Valentine Day, rose tucked on the brim.', 'Town wind tastes sweet today.', 'Feelings like these cannot hide.'],
      holiday_labor_day: ['Labor Day. Patrol work is honorable too.', 'Workers deserve the salute most.', 'Flag stands extra straight today.'],
      holiday_children_day: ["Children's Day, pinwheels spinning.", 'Loud laughter allowed in town today.', 'Childlike heart — I have one too.'],
      holiday_mid_autumn: ['Mid-Autumn moon, patrol path bright.', 'Mooncake split. Half each.', 'Moon rises, town goes quiet.'],
      holiday_halloween: ['Halloween, pumpkin lantern on guard.', 'Trick or treat? Patrol first.', 'Tonight every shadow grew ears.'],
      holiday_christmas_eve: ['Christmas Eve, pine hung with stars.', 'Lantern extra warm tonight.', 'Christmas Eve. Sleep well.'],
      holiday_christmas: ['Merry Christmas! Gift under the pine.', 'Red hat with badge. Suits well.', 'Town looks like a snow globe today.'],
      holiday_new_year_eve: ["New Year's Eve, I call the countdown.", 'Last patrol lap of the year.', 'Make a wish when fireworks rise.']
    }),
    juzi: seasonPack('juzi', {
      season_spring: ['Petal! Can I chase it one lap?', 'Spring smells nice, meow.', 'Sunbathing day, tail woke first.'],
      season_summer: ['Hot enough to melt into a cat pancake.', 'Fireflies are blinking at me!', 'Iced watermelon — sheriff treats?'],
      season_autumn: ['Leaf falling, I pounce!', 'Autumn sun is best for naps.', 'Leaf pile so soft, want to roll in it.'],
      season_winter: ['Paws in snow, icy cool!', 'Winter means curling somewhere warm.', 'Snowflake on my nose. Melted.'],
      night_patrol: ['Eyes shining at night? That is me.', 'Inside the lantern glow is warmest.', 'Counted stars halfway, lost track again.'],
      weather_snow: ['Snowball! Saving one first.', 'All white, like a cream cake.'],
      weather_cloud: ['Sun hid away. I want to hide too.', 'Clouds look soft, want to step on one.'],
      holiday_new_year: ['Happy New Year! Anything tasty?', 'Sunbathe together this year too.', 'New Year sun, nice and round.'],
      holiday_spring_festival_eve: ['Dumplings tonight? Fish too?', 'Lanterns red and festive.', 'Vigil vigil, not sleepy... meow.'],
      holiday_spring_festival: ['Happy New Year! Red envelope please, meow.', 'Firecrackers sound so lively.', 'Eat well, sleep well this year too.'],
      holiday_valentine: ['Rose smells sweet, want to nuzzle it.', 'Share one chocolate with me.', 'Everyone smiles today.'],
      holiday_labor_day: ['Labor is glorious. Sunbathing counts?', 'Thumbs up for hardworking you, meow.', 'Rest is part of labor too.'],
      holiday_children_day: ['Pinwheel! Chasing it in circles.', "Children's Day candy, any?", 'Today I am a kid too.'],
      holiday_mid_autumn: ['Mooncake! Egg yolk one is mine.', 'Moon round like a big pancake.', "Let's watch the moon together tonight."],
      holiday_halloween: ['Pumpkin lantern face is hilarious.', 'Candy! I smell candy.', 'Meowww — did I scare you?'],
      holiday_christmas_eve: ['Christmas Eve apples, any?', 'Pine tree sparkling all over.', 'Sleep early tonight, wait for gifts.'],
      holiday_christmas: ['Merry Christmas! Unwrapping gifts!', 'Bells! Did the reindeer come?', 'Stocking hung, waiting for candy.'],
      holiday_new_year_eve: ['New Year Eve! Fireworks so pretty.', 'Last dried fish of the year.', 'Together next year too, meow.']
    }),
    neutral: seasonPack('neutral', {
      season_spring: ['Spring is here, wind is gentle.', 'Petals are drifting down.'],
      season_summer: ['Summer is hot, remember water.', 'Fireflies at night.'],
      season_autumn: ['Leaves turned yellow.', 'Autumn wind is a bit chilly.'],
      season_winter: ['Snowing. Stay warm.', 'Winter is here.'],
      night_patrol: ['Late night, stars are out.', 'Lantern lit, no fear of dark.'],
      weather_snow: ['Snow is falling fairly hard.'],
      weather_cloud: ['Cloudy today.'],
      holiday_new_year: ['Happy New Year.', 'A new year begins.'],
      holiday_spring_festival_eve: ['Happy New Year Eve.', 'Lights feel warm tonight.'],
      holiday_spring_festival: ['Happy Spring Festival.', 'Spring luck to you.'],
      holiday_valentine: ['Happy Valentine Day.', 'Roses today.'],
      holiday_labor_day: ['Happy Labor Day.', 'Thanks for your hard work.'],
      holiday_children_day: ["Happy Children's Day.", 'Pinwheels spin fast.'],
      holiday_mid_autumn: ['Happy Mid-Autumn.', 'Moon is very round.'],
      holiday_halloween: ['Happy Halloween.', 'Pumpkin lantern is lit.'],
      holiday_christmas_eve: ['Happy Christmas Eve.', 'Wishing you peace.'],
      holiday_christmas: ['Merry Christmas.', 'Gift under the tree.'],
      holiday_new_year_eve: ['Happy New Year Eve.', "Let's welcome the new year together."]
    })
  };

  // Feeding reactions by food id (town-catalog lineCowboy / lineCat).
  var foodLines = {
    full: 'Belly round already — back into the saddlebag~',
    generic: 'Eating with great satisfaction!',
    byId: {
      food_saloon_biscuit: { cowboy: 'Decent. Goes well with tea.', cat: 'Butter scent down half the street! One more?' },
      food_bamboo_jerky: { cowboy: 'Smoked just right. Patrol rations.', cat: 'Crunchy chewing — my new tooth stick!' },
      food_cactus_jam_toast: { cowboy: 'Sweet-sour relief. Toast done well.', cat: 'Jam sparkling — mind your whiskers.' },
      food_fish_cracker: { cowboy: 'Crisp, salt level right.', cat: 'River fish flavor! Patrol medal goes to it!' },
      food_trail_berries: { cowboy: 'Trail berries, pocket-friendly for the road.', cat: 'One sweet, one sour — trail surprises!' },
      food_honey_milk: { cowboy: 'Warm. Settles nicely.', cat: 'Purr purr... sweet milk, whiskers up!' },
      food_campfire_yam: { cowboy: 'Edges a bit charred. Just how I like it.', cat: 'Hot paws hot paws! Two blows, then pure fragrance!' },
      food_cinnamon_roll: { cowboy: 'Cinnamon strong. Good before morning shift.', cat: 'Unrolling ring by ring, center is sweetest!' },
      food_apple_handpie: { cowboy: 'Flaky crust, as fine as the sunset.', cat: 'Fresh apple pie — town holiday for ten minutes!' },
      food_cheddar_puffs: { cowboy: 'Crisp, though it sticks to paws.', cat: 'Cheese puff melts with a pop! No stealing!' },
      food_cocoa_mug: { cowboy: 'Brown-sugar cocoa, best night-shift buddy.', cat: 'Warm cup, warm paws. Wind fears me now!' },
      food_sheriff_feast: { cowboy: 'Hearty platter. Sit down, eat together.', cat: 'Waa — mayor platter! Wanted posters aside today?' }
    }
  };

  var data = {
    locale: 'en',
    duoLines: duoLines,
    mischiefLines: mischiefLines,
    seasonPacks: seasonPacks,
    foodLines: foodLines
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.contentEn = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
