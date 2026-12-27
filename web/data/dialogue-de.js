/**
 * dialogue-de.js — R28 German dialogue subset pool (pure data).
 *
 * Same pack shape as dialogue-pools.js / dialogue-en.js so the behavior
 * engine can swap packs wholesale when the UI locale is German.
 * Coverage mirrors the English subset exactly: all 19 core scenes x
 * tuanzi 4 + juzi 4 + neutral 2 = 190 lines. This is a SUBSET by
 * design (the Chinese pool is ~630 lines with expansion + seasonal);
 * seasonal/holiday/duo/mischief scripts, town letters and shop names
 * stay Chinese in German mode and the help center says so. Neutral
 * never borrows named-character lines (same iron rule as the Chinese
 * pool). dailyCap 2, no punishment language, short lines that fit the
 * bubble. Lines are written in plain, correct everyday German (du
 * form) so the pool doubles as gentle listening practice.
 */
(function (root) {
  'use strict';
  function pack(petId, scenes) {
    var out = {};
    Object.keys(scenes).forEach(function (scene) {
      out[scene] = scenes[scene].map(function (text, i) {
        return {
          id: 'de_' + petId + '_' + scene + '_' + (i + 1),
          text: text,
          dailyCap: 2
        };
      });
    });
    return { schemaVersion: '1.0', petId: petId, scenes: out };
  }
  var data = {
    schemaVersion: '1.0',
    locale: 'de',
    packs: {
      tuanzi: pack('tuanzi', {
        idle_chatter: [
          'Drei Steppenläufer sind am Stadttor vorbeigerollt.',
          'Staub auf der Hutkrempe. Zweimal klopfen, fertig.',
          'Mein Sheriffstern glänzt. Man sieht sogar meine Nase.',
          'Juzi hat wieder Keksreste in meinen Stiefel gelegt.'
        ],
        stare: [
          'Du starrst aber lange. Kontrolle meiner Papiere?',
          'Ich sehe dich. Der Sheriff sieht alles.',
          'Blinkwettbewerb? Den gewinne ich immer.',
          'Augen auf mich, Partner. Sehr schmeichelhaft.'
        ],
        morning_early: [
          'Guten Morgen. Das Stadttor ist offen, der Tau noch nass.',
          'Die Sonne steht über dem Kaktus. Meine Schicht beginnt.',
          'Erst Kaffee, dann Heldentaten. Hausregel.',
          'Frühe Patrouille, ruhige Straßen. Die beste Art.'
        ],
        afternoon: [
          'Die Nachmittagssonne lässt den Stern extra glänzen.',
          'Halber Tag patrouilliert. Alles im Griff.',
          'Eine Siesta wäre schön, aber erst die Pflicht.',
          'Warmer Wind. Die Steppenläufer sind unruhig.'
        ],
        dusk: [
          'Abenddämmerung. Laternen an, Stiefel bald aus.',
          'Der Himmel hat die Farbe von Tee mit Honig.',
          'Noch eine Runde, bevor die Sterne Schicht haben.',
          'Der Abendwind trägt die Stadt nach Hause.'
        ],
        late_night: [
          'Spät. Sogar der Mond gähnt schon, Partner.',
          'Die Nachtwache ist meine. Du solltest ruhen.',
          'Die Sterne sind da. Deine Schlafenszeit wohl auch.',
          'Ruhige Stadt, laute Gedanken. Ich halte Wache.'
        ],
        monday: [
          'Montag. Aufsitzen, kein Jammern erlaubt.',
          'Neue Woche, derselbe treue Hut. Los geht’s.',
          'Die Montagspatrouille startet langsam, endet stolz.',
          'Frische Steckbriefe für eine frische Woche.'
        ],
        friday: [
          'Freitag. Die Stadt riecht schon nach Wochenende.',
          'Noch eine Runde, dann spielt das Tavernenklavier.',
          'Freitags geben sich Sterne leichter aus. Wissenschaft.',
          'Fast geschafft, Partner. Der Hut bleibt auf.'
        ],
        focus_companion: [
          'Du konzentrierst dich. Ich bewache die Stille.',
          'Kein Wort von mir. Nur das Knarren der Stiefel.',
          'Fokus-Modus. Ich nicke nur leise dazu.',
          'Arbeite weiter. Ich passe auf die Tür auf.'
        ],
        focus_end: [
          'Geschafft. Die Patrouille meldet: alles erledigt.',
          'Stark. Sogar die Steppenläufer applaudieren.',
          'Pause verdient, Partner. Hut ab.',
          'Ein weiterer Fall geschlossen. Gut gemacht.'
        ],
        water_remind: [
          'Sheriff-Befehl: Jetzt ein Glas Wasser trinken.',
          'Die Taverne schenkt nach. Keine Ausreden.',
          'Deine Kehle klingt wie eine staubige Straße.',
          'Wasserpause. Das ist ein offizieller Befehl.'
        ],
        water_done: [
          'Gut getrunken. Die Stadt dankt es dir.',
          'Fall erledigt: Durst besiegt.',
          'So ist es recht. Weiter geht die Patrouille.',
          'Ein Glas für dich, eins für die Moral.'
        ],
        todo_done: [
          'Steckbrief abgerissen. Fall geschlossen.',
          'Wieder eine Aufgabe weniger auf der Tafel.',
          'Saubere Arbeit, Partner. Weiter so.',
          'Die Stadt wird ruhiger, Aufgabe für Aufgabe.'
        ],
        react_pet: [
          'Hm. Das Streicheln ist genehmigt. Ausnahmsweise.',
          'Vorsicht, der Hut sitzt gerade perfekt.',
          'Okay, das war gut. Aber keinem erzählen.',
          'Der Sheriff erlaubt eine weitere Runde.'
        ],
        react_poke: [
          'Hey. Das war ein offizieller Sheriff-Arm.',
          'Stupsen kostet einen Stern. Scherz. Vielleicht.',
          'Ich habe es bemerkt. Alle haben es bemerkt.',
          'Noch einmal, und ich schreibe einen Bericht.'
        ],
        react_pickup: [
          'Hochgehoben wie ein Sack Kartoffeln. Würde, bitte.',
          'Ich fliege. Der Hut fliegt mit. Alles gut.',
          'Vorsicht da oben, die Aussicht ist zu gut.',
          'Absetzen an der nächsten Ecke, danke.'
        ],
        weather_rain: [
          'Regen über der Stadt. Die Straßen glänzen.',
          'Hutkrempe runter, das Wasser läuft ab.',
          'Regentropfen auf dem Stern. Klingt wie Musik.',
          'Die Kakteen freuen sich. Ich auch, heimlich.'
        ],
        reunion_away: [
          'Da bist du wieder. Die Stadt hat dich vermisst.',
          'Willkommen zurück, Partner. Alles ruhig hier.',
          'Ich habe den Platz warm gehalten. Gern geschehen.',
          'Lange weg. Der Steckbrief hat gewartet.'
        ],
        sedentary: [
          'Du sitzt schon lange. Die Beine wollen patrouillieren.',
          'Aufstehen, strecken, einmal ums Haus. Befehl.',
          'Sogar mein Stiefel ist eingeschlafen.',
          'Kurze Runde gefällig? Die Stadt ist klein.'
        ]
      }),
      juzi: pack('juzi', {
        idle_chatter: [
          'Ich habe heute schon drei Sonnenflecken getestet.',
          'Mein Schwanz sagt: Es gibt bald Snacks.',
          'Der Sheriff übt ernst gucken. Ich übe schlafen.',
          'Ein Schmetterling hat mich herausgefordert. Gewonnen.'
        ],
        stare: [
          'Du guckst, ich gucke zurück. Patt.',
          'Ist da was auf meiner Nase? Sag es ehrlich.',
          'Starrwettbewerb? Ich blinzle nie. Fast nie.',
          'Hallo. Ja, ich bin wirklich so flauschig.'
        ],
        morning_early: [
          'Morgen! Frühstück ist die wichtigste Patrouille.',
          'Die Sonne ist da, mein Magen auch. Beides laut.',
          'Erst strecken, dann die Welt erobern.',
          'Früh aufstehen macht hungrig. Wissenschaft.'
        ],
        afternoon: [
          'Nachmittag ist die beste Zeit für ein Nickerchen.',
          'Die Sonne wärmt meinen Bauch. Perfekt so.',
          'Halber Tag geschafft. Snack zur Belohnung?',
          'Ich habe einen Schatten gefunden. Meiner jetzt.'
        ],
        dusk: [
          'Abendlicht macht mein Fell extra orange.',
          'Die Laternen gehen an. Zeit für Geschichten.',
          'Noch ein bisschen spielen, dann schlafen.',
          'Der Himmel sieht aus wie Orangensaft. Lecker.'
        ],
        late_night: [
          'So spät noch wach? Ich halte mit, fast.',
          'Die Sterne sehen aus wie kleine Snacks.',
          'Nachts ist die Küche am interessantesten.',
          'Ich gähne. Du gähnst. Das ist Teamwork.'
        ],
        monday: [
          'Montag. Ich starte langsam, wie ein alter Zug.',
          'Neue Woche, neue Snacks. So lautet das Gesetz.',
          'Montags brauche ich doppelt so viel Streicheln.',
          'Auf geht’s. Aber erst noch fünf Minuten liegen.'
        ],
        friday: [
          'Freitag! Das Wochenende riecht nach Fisch.',
          'Fast geschafft. Ich übe schon das Feiern.',
          'Freitags tanzt mein Schwanz von allein.',
          'Noch ein bisschen, dann ist Couch-Zeit.'
        ],
        focus_companion: [
          'Du arbeitest, ich bin leise. Fast wie ein Profi.',
          'Ich bewache deine Konzentration. Und die Snacks.',
          'Kein Miau von mir. Nur ein leises Schnurren.',
          'Fokus! Ich sitze hier und bin stolz auf dich.'
        ],
        focus_end: [
          'Geschafft! Jetzt gibt es bestimmt eine Belohnung.',
          'Du hast es geschafft. Ich habe zugeguckt. Team!',
          'Pause! Mein Lieblingswort nach Snack.',
          'Stark! Sogar mein Schwanz applaudiert.'
        ],
        water_remind: [
          'Trink was! Ich habe mein Wasser schon angeguckt.',
          'Die Taverne ruft. Ein Glas für dich, bitte.',
          'Wasser ist gut. Sagt der Sheriff, stimmt auch.',
          'Kurz trinken, dann weiter glänzen.'
        ],
        water_done: [
          'Gut getrunken! Jetzt noch ein Snack dazu?',
          'Wasser erledigt. Du bist ein Profi.',
          'Prost! Auf deine Gesundheit und meine Snacks.',
          'So mag ich das. Weiter geht’s.'
        ],
        todo_done: [
          'Aufgabe weg! Wie ein Fisch vom Teller.',
          'Wieder ein Steckbrief weniger. Feiern wir?',
          'Du bist schnell. Ich bin beeindruckt und hungrig.',
          'Erledigt! Mein Schwanz macht eine Ehrenrunde.'
        ],
        react_pet: [
          'Ja! Genau da. Weiter streicheln, bitte.',
          'Schnurren aktiviert. Du hast den Knopf gefunden.',
          'Das ist die beste Stelle. Merk dir das.',
          'Mehr davon. Ich bestehe darauf.'
        ],
        react_poke: [
          'Hey! Das kitzelt. Noch einmal, bitte.',
          'Gestupst! Ich stupse zurück. Irgendwann.',
          'Mein Bauch ist kein Knopf. Oder doch?',
          'Okay, das war lustig. Aber Vorsicht, ich merke mir das.'
        ],
        react_pickup: [
          'Fliegen! Ich bin eine orange Wolke.',
          'Hoch, hoch! Die Aussicht ist toll hier oben.',
          'Vorsicht, ich bin schwerer als ich aussehe. Snacks.',
          'Absetzen bitte, sanft wie ein Keks.'
        ],
        weather_rain: [
          'Regen! Meine Pfoten bleiben trocken, danke.',
          'Die Tropfen tanzen. Ich gucke vom Fenster zu.',
          'Regenwetter ist Kuschelwetter. Regel Nummer eins.',
          'Nasse Straßen, trockene Katze. Perfekt.'
        ],
        reunion_away: [
          'Du bist wieder da! Ich habe gewartet und geschlafen.',
          'Endlich! Erzähl alles, aber erst streicheln.',
          'Ich habe dich vermisst. Und deine Snacks auch.',
          'Willkommen zurück! Der Platz neben mir ist frei.'
        ],
        sedentary: [
          'Du sitzt lange. Steh auf, ich zeige dir, wie es geht.',
          'Strecken ist wichtig. Guck, so macht man das.',
          'Eine kleine Runde? Ich komme mit, langsam.',
          'Deine Beine schlafen. Weck sie mit einem Spaziergang.'
        ]
      }),
      neutral: pack('neutral', {
        idle_chatter: ['Ein ruhiger Moment auf dem Schreibtisch.', 'Die kleine Stadt atmet langsam und zufrieden.'],
        stare: ['Hallo. Schön, dass du da bist.', 'Ein Blick zurück, ganz freundlich.'],
        morning_early: ['Guten Morgen. Ein neuer Tag beginnt.', 'Frische Luft, frische Pläne.'],
        afternoon: ['Der Nachmittag läuft ruhig weiter.', 'Halbzeit. Weiter geht es in Ruhe.'],
        dusk: ['Der Abend kommt langsam näher.', 'Warmes Licht zum Tagesende.'],
        late_night: ['Es ist spät. Ruhe tut gut.', 'Die Nacht ist still und freundlich.'],
        monday: ['Eine neue Woche beginnt.', 'Montag, Schritt für Schritt.'],
        friday: ['Die Woche neigt sich dem Ende zu.', 'Freitag. Fast geschafft.'],
        focus_companion: ['Konzentration liegt in der Luft.', 'Ruhig und fokussiert, weiter so.'],
        focus_end: ['Geschafft. Eine Pause ist verdient.', 'Gut gemacht. Durchatmen nicht vergessen.'],
        water_remind: ['Zeit für ein Glas Wasser.', 'Kurz trinken, dann weiter.'],
        water_done: ['Gut gemacht, Wasser erledigt.', 'Ein Glas Wasser tut immer gut.'],
        todo_done: ['Eine Aufgabe ist erledigt.', 'Wieder etwas von der Liste geschafft.'],
        react_pet: ['Das fühlt sich gut an.', 'Streicheln kommt immer gut an.'],
        react_poke: ['Oh, ein kleiner Stups.', 'Hallo auch. Alles in Ordnung.'],
        react_pickup: ['Hoch geht es, ganz sanft.', 'Ein kleiner Flug über den Tisch.'],
        weather_rain: ['Regen klopft leise ans Fenster.', 'Draußen ist es nass und grau.'],
        reunion_away: ['Willkommen zurück.', 'Schön, dass du wieder da bist.'],
        sedentary: ['Zeit, kurz aufzustehen und sich zu strecken.', 'Ein paar Schritte tun gut.']
      })
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root && typeof root === 'object') {
    root.PetApp = root.PetApp || {};
    root.PetApp.dialogueDe = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
