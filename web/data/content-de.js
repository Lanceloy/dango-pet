/**
 * content-de.js — R29 German content completion (pure data, UMD).
 *
 * R28 gave German mode a 190-line core dialogue pool, but the CONTENT
 * layer (duo scenes, mischief acts, seasonal / holiday lines, feeding
 * reactions) still fell back to Chinese. This file mirrors
 * content-en.js in German with the exact same shapes, so the host can
 * swap them wholesale when the UI locale is German:
 *
 *   duoLines      -> duo-engine setLines()      (13 skits + poke/summon/
 *                                                dismiss + 8 banter pairs)
 *   mischiefLines -> mischief-engine setLines() (7 acts + shoo/stop/notes)
 *   seasonPacks   -> merged into the German dialogue packs like the
 *                    Chinese season-dialogue.js scenes (17 scenes x 3)
 *   foodLines     -> town-engine setFoodLines() (12 foods x 2 voices,
 *                    plus the full-belly and imported-PNG fallbacks)
 *
 * Town letters are rendered DOM text, so their German subset lives in
 * the i18n-de dictionary instead (exact-match entries added in R29);
 * shop names and help-center long text remain a documented subset gap.
 * Voices keep their character: tuanzi = calm dry sheriff, juzi = cheeky
 * orange-cat deputy, neutral = action cues for imported PNGs and never
 * borrows a named character's lines. Plain everyday German (du form),
 * short enough for the speech bubble and punishment-free — usable as
 * listening/reading practice.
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
          ['Vorkosten für den Partner. Perfekt.', 'Patrouille kostet Kraft. Zwei Bissen zuerst.'],
          ['Essen! Ich koste das Knusprige zuerst!', 'Riecht toll — nur ein kleiner Probebissen!'],
          ['*rennt zum Napf, kaut ohne Pause*', '*Ohren hoch, erster großer Bissen*']),
        A_1: P(
          ['Langsam, die Hälfte war meine.', 'Lass mir wenigstens zwei Stücke übrig.'],
          ['Hey! Der Napf stand zuerst bei mir!', 'Schnellmaul! Teil die Hälfte mit mir!'],
          ['*rückt näher, starrt in den Napf*', '*tippt an den Napfrand, bittet ums Teilen*']),
        B_2: P(
          ['Gut, rück rüber. Wir teilen.', 'Ähem. Halb und halb schmeckt besser.'],
          ['Hi, teilen! Deine Seite hat größere Stücke!', 'Rück ein Stück — halb für dich, halb für mich!'],
          ['*rutscht zur Seite, macht Platz*', '*weicht einen Schritt, gibt Napfplatz frei*']),
        A_2: P(
          ['So geht Partnerschaft. Keine Eile.', 'Zusammen essen fühlt sich richtig an.'],
          ['So gut! Nächstes Essen wieder gleicher Tisch!', 'Knusper knusper — zwei Portionen, doppelt froh!'],
          ['*beide Köpfe im Napf, knuspern*', '*Seite an Seite, kauen im Takt*'])
      },
      skit_focus_highfive: {
        A_1: P(
          ['Ruhige Runde. Gut gemacht.', 'Zeit um — saubere Arbeit, Partner.'],
          ['Ding, fertig! Hol dir dein High-Five!', 'Du hast die ganze Runde geschafft! High-Five!'],
          ['*hebt den Kopf, winkt den Partner her*', '*winkt eifrig, will zusammen feiern*']),
        B_1: P(
          ['Gut, Gelenke strecken. High-Five.', 'Solche Teamarbeit verdient den Klatscher.'],
          ['Ich komme! Bereit für Tempo-Fünf!', 'Sprint bereit — drei, zwei, klatsch!'],
          ['*trabt herbei, Pfote hoch erhoben*', '*hüpft in Position, Pfote raus, aufgeregt*']),
        A_2: P(
          ['Fertig. Wasserpause, Schultern ruhen.', 'Wunderbar. Jetzt ein paar Minuten Ruhe.'],
          ['Was für ein Klatscher! Belohnung: Strecken!', 'Perfekte Teamarbeit! Ausruhen und aufladen!'],
          ['*landet fest, nickt stolz*', '*landet leicht, Kinn hoch, zufrieden*']),
        B_2: P(
          ['Nächste Runde, gleicher Posten. Ruf mich.', 'Erst ausruhen. Guter Rhythmus.'],
          ['Nächste Fokusrunde sprinte ich mit!', 'Schwanz wedelt froh. Bald wieder!'],
          ['*Schwanz wedelt, wiegt sich froh*', '*Schwanz schwingt, zwei kleine Hüpfer*'])
      },
      skit_midnight_nap: {
        A_1: P(
          ['Späte Nacht. Sogar der Wind wurde langsamer.', 'Laternen dimmen. Die Lider kämpfen mit mir.'],
          ['Gähn... der Mond ist so hoch gestiegen.', 'Plötzlich so müde...'],
          ['*großes Gähnen, blinzelt müde*', '*langsames Gähnen, rollt sich kleiner*']),
        B_1: P(
          ['Ruh dich hier aus. Ich höre auf den Wind.', 'Leih dir meinen halben Schatten. Zehn Minuten.'],
          ['Ich lehne mich an dich... nur fünf Minuten...', 'Nachtwind ist kühl. Näher ist wärmer.'],
          ['*schleicht nah, rollt sich ein, Augen zu*', '*setzt sich daneben, atmet lang aus*']),
        A_2: P(
          ['Gute Nacht. Morgens am Stadttor.', 'Lampe bleibt an. Erst ein Nickerchen.'],
          ['Mm... morgen wieder Patrouille...', 'Zzz... auf Mondlicht eingeschlafen...'],
          ['*legt sich hin, Atmung wird langsamer*', '*Kopf geneigt, driftet in leichten Schlaf*']),
        B_2: P(
          ['Mmh... Steppenläufer, raus aus meinem Stiefel...', 'Mm... Malzbonbons zum Frühstück...'],
          ['Mmh... drei Sternkekse für mich...', 'Hi... die größte Wolke gefangen...'],
          ['*Schnurrhaare zucken, murmelt im Schlaf*', '*schläfriges Schmatzen, Pfote greift ins Leere*'])
      },
      skit_hat_heist: {
        B_1: P(
          ['Ich leihe deine Krempe als Schatten. Tschüss.', 'Hutband geprüft. Ich halte ihn fest.'],
          ['Hab ihn! Großer Huttag für mich!', 'Drei Sekunden geliehen — fang mich!'],
          ['*springt, schnappt den Hut, rennt los*', '*greift den Hut, dreht sich und rennt*']),
        A_1: P(
          ['Die Krempe begräbt dich. Stopp.', 'Du wagst es, meinen Diensthut zu klauen?'],
          ['Ah! Mein Hut ist weggeflogen! Gib ihn zurück!', 'Hey, stopp! Du trägst ihn verkehrt herum!'],
          ['*erschrickt, eilt hinterher*', '*erstarrt eine halbe Sekunde, dann Jagd*']),
        B_2: P(
          ['Ähem. Krempe zu breit. Straße wurde dunkel.', 'Verschätzt. Dieser Hut ist tief.'],
          ['Warum ist es dunkel? Wo ist die Straße?!', 'Waa, Augen bedeckt, mir ist schwindelig!'],
          ['*Krempe rutscht über die Augen, wackelt*', '*vom Hut geblendet, kleine Panikschritte*']),
        A_2: P(
          ['Zwei Nummern groß. Wachs erst hinein.', 'Zurückgegeben. Schau, wo du gehst.'],
          ['Ha, gefangen! Mir steht er am besten!', 'Zurückbekommen! Ich bewache diesen Hut fest!'],
          ['*nimmt den Hut zurück, setzt ihn gerade*', '*richtet die Krempe, Kopf stolz erhoben*']),
        B_3: P(
          ['Nächstes Mal kleinere Größe. Revanche.', 'Gut. Er sieht an dir wirklich richtig aus.'],
          ['Hmpf! Nächstes Mal auf Zehenspitzen, ich schaffe es!', 'Hi, ich sah aber super mächtig aus, oder?'],
          ['*reibt den Kopf, Schwanz zuckt, tut lässig*', '*grinst, Schwanz wedelt, unerschrocken*'])
      },
      skit_head_nuzzle: {
        B_1: P(
          ['Wind ist kühl. Komm, teil die Wärme.', 'Nicht bewegen. Schulter, zwei Sekunden.'],
          ['Kuschel kuschel! Dein Fell ist heute so weich!', 'Kuschelzeit! Ausweichen verboten!'],
          ['*lehnt sich an, flauschiges Kopfkuscheln*', '*drückt sanft Stirn an Stirn*']),
        A_1: P(
          ['Mm. Fell ist glatt. Gut.', 'Gut, zwei Streicheleinheiten. Goldstern.'],
          ['Hi, Kopfstreicheln! Du warst heute toll!', 'Komm, glattes Fell, weniger müde!'],
          ['*hebt eine Pfote, zwei sanfte Kopfstreichler*', '*streicht über die Stirn, ganz sanft*']),
        B_2: P(
          ['Puh... Ausruhen ist manchmal schön.', 'Mm. Laune wieder voll aufgeladen.'],
          ['Schnurr schnurr... auf hundert geladen!', 'So gemütlich, fast eingeschlafen!'],
          ['*Augen zusammengekniffen, zufriedenes Schnurren*', '*Kopf geneigt vor Glück, leises Schnurren*'])
      },
      skit_tumbleweed_chase: {
        B_1: P(
          ['Nordwestwind schickt einen. Ich stoppe ihn.', 'Ziel in Sicht. Abfangen vorbereiten.'],
          ['Ein rundes Rollding! Schau, ich springe!', 'Steppenläufer, stopp! Verhaftungszeit!'],
          ['*duckt sich tief, Augen auf dem Ball*', '*wackelt, zielt auf den vorbeiziehenden Ball*']),
        A_1: P(
          ['Er dreht schnell. Achte auf deine Füße.', 'Nicht stürmen. Der Wind dreht.'],
          ['Warte auf mich! Pass auf das Kaktusfeld auf!', 'Langsamer, er dreht sich!'],
          ['*trabt hinterher, schaut sich um*', '*folgt ruhig, bereit für einen Fehlgriff*']),
        B_2: P(
          ['Tch. Rückenwind, schneller als ein Pferd.', 'Wind über Limit. Heute lasse ich ihn ziehen.'],
          ['Waa, die Sterne drehen sich...', 'Er hatte Glück. Ich habe nicht verfehlt!'],
          ['*setzt sich hart hin, schüttelt Grasstücke ab*', '*schwindeliges Kopfschütteln, Pfoten stauben ab*']),
        A_2: P(
          ['Genug. Abstauben, zurück in die Stadt.', 'Ball entkommen, niemand verletzt. Gut.'],
          ['Alles gut? Ich staube deinen Rücken ab!', 'Pfft, nächstes Mal flankieren wir ihn!'],
          ['*bürstet Staub vom Partner*', '*zieht den Partner hoch, Richtung Heimat*'])
      },
      skit_biscuit_tug: {
        B_1: P(
          ['Sternkeks. Finder teilt, so ist das Gesetz.', 'Schnelle Pfoten gewinnen. Ich halte auch fest.'],
          ['Ich habe den Sternkeks zuerst gesehen! Loslassen!', 'Dieser ist am knusprigsten gebacken. Meiner!'],
          ['*Pfote auf dem Keks, zieht zurück*', '*Augen leuchten, hält den Keks fest*']),
        A_1: P(
          ['Nicht reißen, er zerkrümelt.', 'Starker Griff. Er bricht gleich.'],
          ['Nicht loslassen! Mein Tee hängt davon ab!', 'Hauruck, komm auf meine Seite!'],
          ['*hält das andere Ende, rührt sich nicht*', '*Zähne zusammengebissen, Krümel regnen*']),
        B_2: P(
          ['Knacks, perfekte Hälften. Messer gespart.', 'Huh. Bemerkenswert gleichmäßig geteilt.'],
          ['Krach, zwei Hälften! Eine für jeden, perfekt!', 'Hi, meine Hälfte hat eine extra spitze Ecke!'],
          ['*wedelt mit halbem Keks, recht zufrieden*', '*schaut den halben Keks an, Schwanz wedelt*']),
        A_2: P(
          ['Teezeit. Keine Krümel in den Stiefeln.', 'Teilen ist am leichtesten. Iss, solange er knusprig ist.'],
          ['Knusper knusper, geteilt schmeckt besser!', 'Keks-Prost! Perfekter Nachmittagstee!'],
          ['*beide knabbern ihre Hälften, knuspernd*', '*langsames frohes Kauen, Krümel fliegen*'])
      },
      skit_tie_scarf: {
        B_1: P(
          ['Hatschi... Morgenwind beißt.', 'Hatschi! Zu lange im Zug gestanden.'],
          ['Hatschi! Wind hat meine Nase eingefroren!', 'Hatschi! Die Sonne trödelt heute!'],
          ['*Hals eingezogen, ein kleines Niesen*', '*Nase kitzelt, hatschi, Ohren schütteln*']),
        A_1: P(
          ['Kinn hoch. Roter Schal, richtig gebunden.', 'Halt still, Schlaufenknoten würgt nicht.'],
          ['Nicht bewegen, schau meinen hübschen Knoten an!', 'Kinn höher — gebunden, kein Wind mehr!'],
          ['*wickelt den Schal, bindet einen sauberen Knoten*', '*auf Zehenspitzen, glättet Schaleecken*']),
        A_2: P(
          ['Fertig. Warm und schick.', 'Bereit. Jetzt lauf in den Wind.'],
          ['Alles fertig! Rot steht dir toll!', 'Meisterwerk! Dreh dich und zeig es mir!'],
          ['*tritt zurück, bewundert, nickt*', '*Pfoten abgestaubt, Augen funkeln zum Partner*']),
        B_2: P(
          ['Mm, feines Handwerk. Danke, Partner.', 'Kuschelig warm. Später heiße Milch auf mich.'],
          ['So warm! Schau, ich drehe mich!', 'Hi, weich und warm. Wind, verschwinde!'],
          ['*dreht sich im roten Schal, Schwanz wedelt*', '*in warmem Schal vergraben, eine frohe Drehung*'])
      },
      skit_sunset_watch: {
        A_1: P(
          ['Wolken orange gebacken. Nicht schlecht.', 'Dieses Licht sieht aus wie ein altes Bilderbuch.'],
          ['Wow, der Himmel ist am Rand marmeladenrot!', 'Schau schau, die Sonne rollt hinter den Hügel!'],
          ['*sitzen Seite an Seite, schauen in den Himmel*', '*blickt in den Sonnenuntergang, Ohren entspannt*']),
        B_1: P(
          ['Langer Tag. Eine Weile leer sitzen ist gut.', 'Wind wurde warm. Tag vollendet.'],
          ['Schatten so lang, wir sehen aus wie Riesen!', 'Täglich hier zu sitzen fühlt sich so gut an.'],
          ['*Zehen schwingen im Abendrot*', '*blinzelt in die Brise, ruhig*']),
        A_2: P(
          ['Sonne ist unten. Auch früh Feierabend.', 'Es wird dunkel. Kleine Lampenzeit.'],
          ['Gleich erster Stern. Zurückgehen?', 'Sonnenuntergang gesehen, Akku voll, frohe Nacht!'],
          ['*schwindendes Licht, Blick zum Partner*', '*schaut das letzte Glühen an, leichtes Nicken*']),
        B_2: P(
          ['Mm. Morgen klar, gleicher Platz.', 'Gehen wir. Abendessen unterwegs auskundschaften.'],
          ['Morgen Abenddämmerung, wieder dieser gute Platz!', 'Ja bitte, Abendbrise hat mich hungrig gemacht!'],
          ['*Schwanz zuckt, wissender Blick zurück*', '*wiegt sich zufrieden in der Dämmerung*'])
      },
      skit_patrol_straggle: {
        A_1: P(
          ['Links, eins zwei. Routinepatrouille, mithalten.', 'Linker Rand bis rechter Rand. Ausrücken.'],
          ['Alle Einheiten raus! Schritt zu meinem Rhythmus!', 'Eins zwei eins, mächtige Patrouille heute!'],
          ['*marschiert stolz, Schritte im Rhythmus*', '*Brust raus, große Schritte, führt die Patrouille*']),
        B_1: P(
          ['Moment, eine Wildblume in den Ziegeln.', 'Dieser kleine Spross sieht munter aus.'],
          ['Wow! Eine winzige gelbe Blume versteckt sich hier!', 'Schh, ein Marienkäfer macht Mittagsschlaf auf einem Blatt!'],
          ['*bremst plötzlich, duckt sich zum Schauen*', '*starrt fest auf einen Schatz am Wegesrand*']),
        A_2: P(
          ['Hm? Schritte hinter mir haben aufgehört.', 'Nachzügler, zurück in die Formation.'],
          ['Hä, wo bist du? Immer noch da hinten geduckt!', 'Hey! Halt mit, die Patrouille ist weit vorne!'],
          ['*stoppt, dreht sich um, verwirrter Blick*', '*dreht sich, winkt den Partner zur Eile*']),
        B_2: P(
          ['Ähem, Inspektion fertig. Ich schließe auf!', 'Verstanden, volle Geschwindigkeit zur Position!'],
          ['Ah! Schon so weit — warte, ich komme!', 'Oh nein oh nein, Sprint zur Truppe!'],
          ['*springt erschrocken auf, Pfoten wirbeln*', '*hüpft auf, rast nach vorne*']),
        A_3: P(
          ['Gut. Gruß ist knackig. Nur einmal.', 'Erst Atem holen. Blume nächstes Mal, zusammen.'],
          ['Ha, keuchst wie ein Blasebalg! Zwei Sekunden Ruhe!', 'Dieser Gruß war so cool, verziehen!'],
          ['*wartet auf den Partner, lächelndes Nicken*', '*erwidert den Gruß, geht zusammen weiter*'])
      },
      skit_holiday_lantern: {
        A_1: P(
          ['Laterne höher, Tor wird heller.', 'Rote Laterne, Abzeichen. Festlich.'],
          ['Laternenzeit! Ich halte, du hängst!', 'Rot rote Laterne, so festlich!'],
          ['*blickt zur Laterne hoch, Augen leuchten*', '*umkreist die Laterne, Schwanz hoch*']),
        B_1: P(
          ['Halt fest, kein Wackeln.', 'Gerade. Glattes Jahr voraus.'],
          ['Gehängt! Frohes neues Jahr, miau!', 'Laterne an, Neujahrsstimmung ist da!'],
          ['*hüpft hoch, tippt an die Laternquaste*', '*wünscht sich etwas an der Laterne*']),
        A_2: P(
          ['Teigtaschen rein. Neujahrswache beginnt.', 'Silvesteressen, eins für jeden.'],
          ['Teigtaschen! Meine ist schief geworden!', 'Wache halten, nicht müde... wirklich nicht.'],
          ['*hält heiße Teigtaschen, wärmt die Pfoten*', '*lehnt am Partner, döst bei der Wache*']),
        B_2: P(
          ['Friedliches neues Jahr, Partner.', 'Dieses Jahr wieder zusammen Patrouille.'],
          ['Frohes neues Jahr! Roten Umschlag bitte, miau!', 'Dieses Jahr auch gut essen, gut schlafen!'],
          ['*Pfoten zusammen, Neujahrsverbeugung*', '*dreht sich froh unter der Laterne*'])
      },
      skit_holiday_mooncake: {
        A_1: P(
          ['Mondkuchen in vier. Fair.', 'Mondfest-Mond. Patrouille pausiert.'],
          ['Mondkuchen! Der mit Eigelb ist meiner!', 'Mond so rund, wie ein großer Mondkuchen!'],
          ['*hält Mondkuchen, blickt zum Mond*', '*Nase nah, schnuppert am Mondkuchen*']),
        B_1: P(
          ['Langsame Bissen. Nicht verschlucken.', 'Tee zum Mondkuchen. Genau richtig.'],
          ['Lecker lecker, so süß!', 'Dieses Stück ist meins, nicht stehlen!'],
          ['*knabbert Mondkuchen in kleinen Bissen*', '*Augen zufrieden zusammengekniffen*']),
        A_2: P(
          ['Mond erreichte die Spitze des Wasserturms.', 'Stadt ist heute Nacht extra ruhig.'],
          ['Schauen wir zusammen den Mond an, miau.', 'Sterne sind auch dazugekommen.'],
          ['*sitzen Seite an Seite, runder Mond darüber*', '*schiebt letztes Mondkuchenstück zum Partner*']),
        B_2: P(
          ['Frohes Mondfest, Partner.', 'Mond rund, Menschen ganz. Frieden.'],
          ['Frohes Mondfest! Nächstes Jahr wieder!', 'Geteilter Mondkuchen schmeckt am besten!'],
          ['*lehnt am Partner, Schwanz schwingt*', '*winkt dem Mond mit einer Pfote*'])
      },
      skit_holiday_gift: {
        A_1: P(
          ['Geschenk unter der Kiefer. Nicht spicken.', 'Heiligabend. Stadt wie eine Schneekugel.'],
          ['Geschenk Geschenk! Darf ich es auspacken?', 'Strumpf gehängt, warte auf Süßes!'],
          ['*umkreist die Kiefer, schnuppert*', '*Ohr an die Geschenkbox gedrückt*']),
        B_1: P(
          ['Pack es aus. Sanft reißen.', 'Glöckchen läuteten. Rentiere zogen vorbei.'],
          ['Geöffnet! Es ist, was ich wollte!', 'Frohe Weihnachten, miau!'],
          ['*Pfoten reißen Papier, Augen leuchten*', '*umarmt Geschenk, hüpft vor Freude*']),
        A_2: P(
          ['Roter Hut mit Abzeichen. Steht dir.', 'Laterne heute Nacht extra warm.'],
          ['Glöckchen! Sind die Rentiere gekommen?', 'Schneeflocke auf meiner Nase. Geschmolzen.'],
          ['*roter Hut auf, Brust aufgebläht*', '*fängt eine Schneeflocke, studiert sie*']),
        B_2: P(
          ['Frohe Weihnachten, Partner.', 'Schlaf gut heute Nacht.'],
          ['Frohe Weihnachten! Nächstes Jahr wieder!', 'Halbes Geschenk ist deins, miau!'],
          ['*schiebt Geschenk zum Partner*', '*sitzen Seite an Seite unter der Kiefer*'])
      }
    },
    poke: P(
      ['Hm? Brauchst du mich, oder nur ein Stups?', 'Im Dienst, bereit für Befehle.', 'Krempe schief? Das geht auf dich.'],
      ['Wa, kitzelig! Noch ein Stups und ich kontere!', 'Ich bin da! Keksverteilung-Zeit?', 'Hi, ausgewählt! Heute voller Schwung!'],
      ['*sanft gestupst, Kopf zurück geneigt*', '*Ohren zucken, kleiner froher Hüpfer*', '*wiegt sich mit, Schwanz wedelt, erfreut*']),
    summon: P(
      ['Stellvertreter auf Posten. Wir leisten dir Gesellschaft.', 'Gehört, am Schreibtisch ist Leben. Hut auf, ich helfe.'],
      ['Ta-da, melde mich! Doppelt flauschig, doppelt froh!', 'Ich bin da! Schreibtischpatrouille, volle Truppe!'],
      ['*trabt herein, winkt fröhlich*', '*landet fest, eilt an den Schreibtischrand*']),
    dismiss: P(
      ['Zurück ans Tor in die Sonne. Ruf jederzeit.', 'Schreibtisch gehört dir. Ein Ruf und ich kehre zurück.'],
      ['Kekse backen in der Hütte. Vermisst du mich, ruf!', 'Erst heimlich ein Nickerchen. Bald wieder spielen!'],
      ['*sanftes Pfotenwinken, schlendert in die Ecke*', '*höfliches Nicken, trabt zurück zur Hütte*']),
    banter: [
      { a: { tuanzi: 'Wer hat wieder Kekskrümel in meinen Stiefel fallen lassen?', juzi: 'Der Gebäckkrümel am Schreibtisch — dein Vorrat?', neutral: '*schüttelt Kekskrümel von den Füßen*' },
        b: { tuanzi: 'Wind hat sie dorthin geweht. Nicht mein Werk.', juzi: 'Das ist Mautgeld für die Ameisen!', neutral: '*bewundert die Aussicht, Füße ziehen sich leise zurück*' } },
      { a: { tuanzi: 'Diesen sonnigen Fensterplatz habe ich zuerst beansprucht.', juzi: 'Dieses warme Sonnenstück ist mein Thron!', neutral: '*lässt sich im hellsten Sonnenstück nieder*' },
        b: { tuanzi: 'Teil den halben Schatten, Wind ist stark.', juzi: 'Rück zusammen! Sonne halbiert wärmt immer noch!', neutral: '*quetscht sich schamlos halb ins Licht*' } },
      { a: { tuanzi: 'Heutige Patrouillenroute: links oder rechts?', juzi: 'Augen links! Heute zuerst die linke Schublade!', neutral: '*schaut beide Wege, unentschlossen bei der Richtung*' },
        b: { tuanzi: 'Was näher an Snacks ist, kommt zuerst.', juzi: 'Links zuerst, gehört, dort versteckt sich Trockenfisch!', neutral: '*Pfote zeigt fest ans lustige Ende*' } },
      { a: { tuanzi: 'Dein Schwanz hat dreimal meine Krempe gestreift.', juzi: 'Hey, hast du gerade meinen Schwanz beäugt?', neutral: '*Wange gestreift, schüttelt hilflos den Kopf*' },
        b: { tuanzi: 'Starker Wind. Er wollte Hallo sagen.', juzi: 'Zu froh zum Stoppen! Ich staube dich ab!', neutral: '*Schwanz schwingt unschuldig noch zweimal*' } },
      { a: { tuanzi: 'Drei Uhr nachmittags. Müdesste Stunde des Tages.', juzi: 'Teezeit sollte eine Stunde früher sein!', neutral: '*Kinn auf Pfote, Lider sinken*' },
        b: { tuanzi: 'Einverstanden. Erst großes Strecken zum Aufwachen.', juzi: 'Fünf Sekunden Augen zu zählt als Nickerchen!', neutral: '*gähnt mit, streckt sich faul aus*' } },
      { a: { tuanzi: 'Torkaktus sieht heute größer aus.', juzi: 'Rate, wann der Kaktus blühen wird?', neutral: '*blickt hoch, neugieriger Ausdruck*' },
        b: { tuanzi: 'Zähle Stacheln nicht aus der Nähe. Nasenrisiko.', juzi: 'Wenn er blüht, Picknick daneben!', neutral: '*nickt, Pfoten formen eine Blütenknospe*' } },
      { a: { tuanzi: 'Deine Schritte sind so leicht, kaum gehört.', juzi: 'Wettbewerb: leiseste Landung. Ich gewinne, sicher!', neutral: '*Ohren hoch, lauscht fast lautlosen Schritten*' },
        b: { tuanzi: 'Stiefelsohlen flach gelaufen. Nächstes Mal weiche Ballen.', juzi: 'Pfotenballen haben eingebaute Schalldämpfer. Beneide mich!', neutral: '*zwei angeberische lautlose Zehenspitzenschritte*' } },
      { a: { tuanzi: 'Partner in der Nähe macht Dienst weniger langweilig.', juzi: 'Zusammen vor sich hin träumen macht auch Spaß!', neutral: '*lehnt sich nah, sitzt ruhig Seite an Seite*' },
        b: { tuanzi: 'Mm. Morgige Sonne, wir bewachen sie zusammen.', juzi: 'Natürlich! Bestes Partnerpaar der Stadt!', neutral: '*Schwänze schwingen synchron, Schultern stoßen an*' } }
    ]
  };

  var mischiefLines = {
    acts: {
      carry_orange: {
        start: P(
          ['Orange beschlagnahmt. Rückgabe nach Patrouille.', 'Orange auf Patrouille. Gibt Autorität.'],
          ['Orange Orange! Ich trage sie eine Runde!', 'Schau mich an! Diese Orange patrouilliert mit mir!'],
          ['*hebt eine Orange auf, kleine Schritte, los geht es*', '*Orange auf dem Kopf, wackelt vorwärts*']),
        end: P(
          ['Patrouille fertig, Orange intakt. Wegtreten.', 'Orange blieb an Ort und Stelle. Würde bewahrt.'],
          ['Hi, Orange immer noch in meinem Mund!', 'Runde fertig! Orange vollständig abgerechnet!'],
          ['*setzt Orange sanft ab, Schwanz zuckt*', '*umarmt die Orange, tief zufrieden*']),
        partner: P(
          ['Langsamer, die Orange ist kein Flüchtling.', 'Fest greifen. Fallen gelassen heißt du holst.'],
          ['Wa! Ein Stück für mich! Nur eins!', 'Langsamer! Der Orange wird reisekrank!'],
          ['*Kopf geneigt, schaut der Orange beim Rollen zu*', '*Pfote streckt sich, zieht sich dann leise zurück*'])
      },
      wanted_note: {
        start: P(
          ['Neuer Steckbrief. Hänge ihn an den Schreibtischrand.', 'Diese Notiz, bitte weitergeben.'],
          ['Steckbrief ist da! Lies ihn, lies ihn!', 'Ich hänge ihn auf! Dieser hat Präsenz!'],
          ['*zieht eine Notiz, marschiert zum Schreibtischrand*', '*Notiz auf dem Kopf, schlurft herüber*']),
        end: P(
          ['Wind nahm den Steckbrief. Fall geschlossen.', 'Gehängt und gesehen. Nicht ernst nehmen.'],
          ['Ups, er ist weggeflogen! Schneller!', 'Notiz ging auf Reisen. Nächstes Mal wieder hängen!'],
          ['*schaut der Notiz nach, winkt mit Pfote*', '*jagt zwei Schritte, stoppt und schaut beim Fliegen zu*']),
        partner: P(
          ['Feine Schrift. Etwas schwebende Buchstaben.', 'Wen gesucht? Erst Wasser, dann reden.'],
          ['Haha, ich liebe diesen Steckbrief!', 'Hänge ihn höher! Die ganze Stadt muss ihn sehen!'],
          ['*lehnt sich hinein, liest die Notiz zweimal*', '*nickt der Notiz zustimmend zu*'])
      },
      hoofprints: {
        start: P(
          ['Hufabdrücke hinterlassen. Beweis der Patrouille.', 'Fußabdruck-Graffiti. Westliche Tradition.'],
          ['Da da da! Schau meine kleinen Hufabdrücke an!', 'Eine Runde! Boden bedeckt mit meiner Unterschrift!'],
          ['*trabt los, Abdrücke ziehen hinterher*', '*da-da-da um den Schreibtischrand*']),
        end: P(
          ['Abdrücke verblassen von selbst. Keine Spur.', 'Patrouille vollendet, Hufabdrücke als Zeugen.'],
          ['Schau! Eine Reihe kleiner Blumenabdrücke!', 'Fertig gelaufen, Abdrücke verblassen langsam!'],
          ['*schaut zurück auf Fußabdrücke, sehr stolz*', '*sitzt bei den Abdrücken, Schwanz schwingt*']),
        partner: P(
          ['Saubere Abdrücke. Übung hat sich gelohnt.', 'Langsamer, der Boden ist nicht deiner zum Wischen.'],
          ['Wa! Ich will auch eine Reihe stempeln!', 'Deine Abdrücke sind eine Größe größer als meine!'],
          ['*folgt den Abdrücken Schritt für Schritt*', '*zählt Abdrücke, verliert auf halbem Weg die Zahl*'])
      },
      tumbleweed_roll: {
        start: P(
          ['Steppenläufer kreuzt. Weg frei.', 'Noch einer. Jagen oder nicht?'],
          ['Steppenläufer! Stopp! Kein Weglaufen!', 'Wow, er rollt schnell, jagen jagen!'],
          ['*Ohren hoch, starrt auf den rollenden Ball*', '*duckt sich tief, bereit zum Sprung*']),
        end: P(
          ['Lass ihn rollen. Das ist der Westen.', 'Gejagt. Anstrengung zählt.'],
          ['So nah dran, ihn zu umarmen! Nächstes Mal!', 'Er ist entkommen, aber ich habe ernsthaft gejagt!'],
          ['*sprang ins Leere, staubt Pfoten ab*', '*umarmte Ball, rollte halbe Drehung, schwindelig*']),
        partner: P(
          ['Vorsicht, roll dich nicht selbst hinein.', 'Zwei Schritte genügen, er brach kein Gesetz.'],
          ['Los los los! Fast da!', 'Haha, dein Fehlsprung sieht so lustig aus!'],
          ['*hüpft daneben, feuert an*', '*dreht sich mit dem Ball, jetzt schwindelig*'])
      },
      saddlebag_rummage: {
        start: P(
          ['Satteltasche... sollte Snacks enthalten.', 'Routinekontrolle. Inventurzeit.'],
          ['Wühlen wühlen! Welcher Schatz versteckt sich darin?', 'Satteltaschen-Expedition beginnt!'],
          ['*Kopf in Satteltasche vergraben, wühlt*', '*Pfote gräbt in der Tasche herum*']),
        end: P(
          ['Alles zurückgestopft. Nichts fehlt.', 'Kontrolle fertig. Lagerbestände... geheim.'],
          ['Zurückstopfen, tun als wäre nichts geschehen!', 'Hi, die Socke ging auch nach Hause!'],
          ['*stopft schuldbewusst Gegenstände einzeln zurück*', '*tätschelt die Tasche, tut unschuldig*']),
        partner: P(
          ['Nach dem Wühlen aufräumen. Kein Chaos lassen.', 'Diese Socke. Meine, glaube ich?'],
          ['Snacks finden, Hälfte mit mir teilen!', 'Haha, eine Socke flog heraus!'],
          ['*späht in die Tasche, voller Neugier*', '*hebt die geflogene Socke auf, gibt sie zurück*'])
      },
      hide_hat: {
        start: P(
          ['Hut einen Moment verstecken. Nur einen Moment.', 'Sheriffhut-Verschwinde-Fall: eröffnet.'],
          ['Hi, ich leihe den Hut weg!', 'Hutversteck-Operation beginnt!'],
          ['*schleicht nah, Pfote greift nach Hut*', '*schnappt Hut im Mund, schleicht schnell weg*']),
        end: P(
          ['Hut zurückgegeben. Fall gelöst.', 'Versteckt und gefunden. Abschluss.'],
          ['Gefunden gefunden! Hut ist zurück!', 'Hi, hinter dem Kaktus ist es am sichersten!'],
          ['*Hut zurück auf Kopf, gerade gerichtet*', '*umkreist Kaktus, Hut taucht wieder auf*']),
        partner: P(
          ['Wo ist mein Hut? Hat ihn jemand gesehen?', 'Hinter dem Kaktus... wusste, du warst es.'],
          ['Hut Hut! Wo hast du ihn versteckt!', 'Hmpf, ich habe die ganze Zeit Kaktus geraten!'],
          ['*berührt Kopfoberseite, erstarrt einen Moment*', '*schaut sich um, Pfote kratzt Kopf*'])
      },
      fake_cursor: {
        start: P(
          ['Dieser Cursor ist falsch. Ziehe ihn zum Spaß.', 'Echter Cursor unberührt. Dieser ist meiner.'],
          ['Ich ziehe den großen Cursor auf Patrouille!', 'Falscher Cursor startet! Echter, fürchte dich nicht!'],
          ['*zieht einen großen Seilpfeil, stolz*', '*Cartoon-Cursor auf Kopf, patrouilliert*']),
        end: P(
          ['Patrouille fertig. Falscher Cursor weggetreten.', 'Echter Cursor unversehrt. Entspann dich.'],
          ['Hi, großer Cursor ist auch müde!', 'Ziehen fertig! Dein Cursor ist in Ordnung!'],
          ['*setzt großen Pfeil ab, staubt Pfoten*', '*umkreist den Pfeil, sehr zufrieden*']),
        partner: P(
          ['Dieser Pfeil ist größer als du. Fahr runter.', 'Falscher, doch mit solchem Schwung gezogen.'],
          ['Wow, riesiger Cursor! Lass mich ihn auch ziehen!', 'Haha, er sticht mehr hervor als du!'],
          ['*starrt auf Pfeil, Augen folgen ihm*', '*Pfote streckt sich, tippt an die Pfeilspitze*'])
      }
    },
    shoo: P(
      ['Gut gut, weggetreten. Kein Unfug mehr.', 'Auf frischer Pfote ertappt. Rückzug, Rückzug.'],
      ['Ups, entdeckt! Ich gehe, ich gehe!', 'Okay okay, kein Spielen mehr!'],
      ['*Ohren sinken, schleicht zurück an seinen Platz*', '*Zunge raus, hüpft weg*']),
    stop: P(
      ['Gesucht-Modus aus. Stadt in Frieden.', 'Weggetreten. Ab jetzt ruhige Gesellschaft.'],
      ['Okay okay, Unfug hat Feierabend!', 'Ausgeschaltet! Jetzt brav!'],
      ['*Requisiten weggeräumt, sitzt aufrecht*', '*gähnt, zurück zum Bravsein*']),
    notes: [
      'GESUCHT: dehydriert — Belohnung: Wasser',
      'GESUCHT: Langzeitsitzer — aufstehen, schlendern',
      'GESUCHT: ungespeichert — speichern!',
      'GESUCHT: Augenreiber — weit weg schauen',
      'GESUCHT: Dehn-Zurückhalter',
      'GESUCHT: Mittagessen-Auslasser',
      'GESUCHT: steife Schultern — abschütteln',
      'GESUCHT: Nachteulen — früher ruhen',
      'GESUCHT: Nichtblinzler — dreimal blinzeln',
      'GESUCHT: Krumm-Sitzer — gerade sitzen',
      'GESUCHT: schwere Herzen — tief atmen',
      'GESUCHT: Selbstlob-Auslasser — gut gemacht'
    ]
  };

  // Seasonal / holiday scenes, same pack shape as dialogue-de.js so the
  // host merges them into the German packs exactly like the Chinese
  // season-dialogue.js scenes merge into the Chinese packs.
  function seasonPack(petId, scenes) {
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

  var seasonPacks = {
    tuanzi: seasonPack('tuanzi', {
      season_spring: ['Blütenblatt auf der Krempe, wie ein Stempel.', 'Frühlingswind, Torfahne steht stolz.', 'Patrouillensaison. Schritte fühlen sich leichter an.'],
      season_summer: ['Sonne ist heftig. Patrouille nimmt den Schatten.', 'Glühwürmchen sind die Nachtlampen der Stadt.', 'Sommerkantine bleibt voll. Merke dir das.'],
      season_autumn: ['Blätter pflastern die Straße, rascheln unter den Füßen.', 'Herbstliche Einlagerungszeit. Lager geprüft.', 'Wind riecht nach gerösteter Süßkartoffel.'],
      season_winter: ['Schneepatrouille. Stiefel brauchen Halt.', 'Schal fest, Nachtpatrouille fürchtet keine Kälte.', 'Schnee auf dem Abzeichen, funkelnd.'],
      night_patrol: ['Nachtpatrouille beginnt. Laterne ist meine.', 'Sterne haben eingestempelt. Ich auch.', 'Ruhige Nacht. Gut zum Nachdenken.'],
      weather_snow: ['Schnee ist schwer, Fußabdrücke in Reihen.', 'An solchen Tagen schlägt heißer Tee die Belohnung.'],
      weather_cloud: ['Wolken hängen tief, Stadt unter einer Decke verstaut.', 'Bewölkte Patrouille. Kein Sonnenbrand. Gut.'],
      holiday_new_year: ['Frohes neues Jahr! Stadt auch dieses Jahr friedlich.', 'Neujahrspatrouille, erste Runde. Schwungvoll!', 'Neues Jahr, Belohnungstafel öffnet wieder.'],
      holiday_spring_festival_eve: ['Silvester des Frühlingsfestes, Laternen alle gehängt.', 'Wiedersehensessen-Duft füllt die Stadt.', 'Wache heute Nacht, Laterne bleibt an.'],
      holiday_spring_festival: ['Frohes Frühlingsfest! Grüße an alle.', 'Patrouille unter roten Laternen, fröhlich.', 'Erster Tag des Frühlingsfestes, alles glatt.'],
      holiday_valentine: ['Valentinstag, Rose an der Krempe verstaut.', 'Stadtwind schmeckt heute süß.', 'Solche Gefühle lassen sich nicht verstecken.'],
      holiday_labor_day: ['Tag der Arbeit. Patrouillenarbeit ist auch ehrenvoll.', 'Arbeiter verdienen den Gruß am meisten.', 'Fahne steht heute extra gerade.'],
      holiday_children_day: ['Kindertag, Windräder drehen sich.', 'Lautes Lachen heute in der Stadt erlaubt.', 'Kindliches Herz — ich habe auch eins.'],
      holiday_mid_autumn: ['Mondfest-Mond, Patrouillenweg hell.', 'Mondkuchen geteilt. Halb für jeden.', 'Mond steigt, Stadt wird ruhig.'],
      holiday_halloween: ['Halloween, Kürbislaterne auf Wache.', 'Süßes oder Saures? Erst Patrouille.', 'Heute Nacht wuchsen jedem Schatten Ohren.'],
      holiday_christmas_eve: ['Heiligabend, Kiefer mit Sternen behängt.', 'Laterne heute Nacht extra warm.', 'Heiligabend. Schlaf gut.'],
      holiday_christmas: ['Frohe Weihnachten! Geschenk unter der Kiefer.', 'Roter Hut mit Abzeichen. Steht gut.', 'Stadt sieht heute aus wie eine Schneekugel.'],
      holiday_new_year_eve: ['Silvester, ich rufe den Countdown.', 'Letzte Patrouillenrunde des Jahres.', 'Wünsch dir etwas, wenn Feuerwerk steigt.']
    }),
    juzi: seasonPack('juzi', {
      season_spring: ['Blütenblatt! Darf ich es eine Runde jagen?', 'Frühling riecht schön, miau.', 'Sonnenbadetag, Schwanz wachte zuerst auf.'],
      season_summer: ['Heiß genug, um zu einem Katzenpfannkuchen zu schmelzen.', 'Glühwürmchen blinken mich an!', 'Eisgekühlte Wassermelone — Sheriff lädt ein?'],
      season_autumn: ['Blatt fällt, ich springe!', 'Herbstsonne ist am besten für Nickerchen.', 'Blätterhaufen so weich, will darin rollen.'],
      season_winter: ['Pfoten im Schnee, eisig kühl!', 'Winter heißt sich irgendwo Warmes einrollen.', 'Schneeflocke auf meiner Nase. Geschmolzen.'],
      night_patrol: ['Augen leuchten nachts? Das bin ich.', 'Im Laternenschein ist es am wärmsten.', 'Sterne halb gezählt, wieder die Zahl verloren.'],
      weather_snow: ['Schneeball! Ich spare erst einen auf.', 'Alles weiß, wie eine Sahnetorte.'],
      weather_cloud: ['Sonne versteckte sich. Ich will mich auch verstecken.', 'Wolken sehen weich aus, will auf eine treten.'],
      holiday_new_year: ['Frohes neues Jahr! Etwas Leckeres?', 'Dieses Jahr auch zusammen sonnenbaden.', 'Neujahrssonne, schön und rund.'],
      holiday_spring_festival_eve: ['Teigtaschen heute Nacht? Auch Fisch?', 'Laternen rot und festlich.', 'Wache Wache, nicht müde... miau.'],
      holiday_spring_festival: ['Frohes neues Jahr! Roten Umschlag bitte, miau.', 'Knallkörper klingen so lebhaft.', 'Dieses Jahr auch gut essen, gut schlafen.'],
      holiday_valentine: ['Rose riecht süß, will mich daran reiben.', 'Teil eine Schokolade mit mir.', 'Heute lächeln alle.'],
      holiday_labor_day: ['Arbeit ist ruhmreich. Zählt Sonnenbaden?', 'Daumen hoch für dich, fleißig, miau.', 'Ruhe ist auch Teil der Arbeit.'],
      holiday_children_day: ['Windrad! Ich jage es im Kreis.', 'Kindertag-Süßigkeiten, irgendwelche?', 'Heute bin ich auch ein Kind.'],
      holiday_mid_autumn: ['Mondkuchen! Der mit Eigelb ist meiner.', 'Mond rund wie ein großer Pfannkuchen.', 'Schauen wir heute Nacht zusammen den Mond an.'],
      holiday_halloween: ['Kürbislaternen-Gesicht ist urkomisch.', 'Süßigkeiten! Ich rieche Süßigkeiten.', 'Miauuu — habe ich dich erschreckt?'],
      holiday_christmas_eve: ['Heiligabend-Äpfel, irgendwelche?', 'Kiefer funkelt überall.', 'Heute Nacht früh schlafen, auf Geschenke warten.'],
      holiday_christmas: ['Frohe Weihnachten! Geschenke auspacken!', 'Glöckchen! Sind die Rentiere gekommen?', 'Strumpf gehängt, warte auf Süßes.'],
      holiday_new_year_eve: ['Silvester! Feuerwerk so hübsch.', 'Letzter Trockenfisch des Jahres.', 'Nächstes Jahr auch zusammen, miau.']
    }),
    neutral: seasonPack('neutral', {
      season_spring: ['Frühling ist da, Wind ist sanft.', 'Blütenblätter treiben herab.'],
      season_summer: ['Sommer ist heiß, denke an Wasser.', 'Glühwürmchen nachts.'],
      season_autumn: ['Blätter wurden gelb.', 'Herbstwind ist etwas kühl.'],
      season_winter: ['Es schneit. Bleib warm.', 'Winter ist da.'],
      night_patrol: ['Späte Nacht, Sterne sind draußen.', 'Laterne an, keine Angst vor Dunkelheit.'],
      weather_snow: ['Schnee fällt ziemlich stark.'],
      weather_cloud: ['Heute bewölkt.'],
      holiday_new_year: ['Frohes neues Jahr.', 'Ein neues Jahr beginnt.'],
      holiday_spring_festival_eve: ['Frohen Frühlingsfest-Silvester.', 'Lichter fühlen sich heute Nacht warm an.'],
      holiday_spring_festival: ['Frohes Frühlingsfest.', 'Frühlingsglück für dich.'],
      holiday_valentine: ['Frohen Valentinstag.', 'Heute Rosen.'],
      holiday_labor_day: ['Frohen Tag der Arbeit.', 'Danke für deine harte Arbeit.'],
      holiday_children_day: ['Frohen Kindertag.', 'Windräder drehen schnell.'],
      holiday_mid_autumn: ['Frohes Mondfest.', 'Mond ist sehr rund.'],
      holiday_halloween: ['Frohes Halloween.', 'Kürbislaterne ist an.'],
      holiday_christmas_eve: ['Frohen Heiligabend.', 'Ich wünsche dir Frieden.'],
      holiday_christmas: ['Frohe Weihnachten.', 'Geschenk unter dem Baum.'],
      holiday_new_year_eve: ['Frohes Silvester.', 'Begrüßen wir zusammen das neue Jahr.']
    })
  };

  // Feeding reactions by food id (town-catalog lineCowboy / lineCat).
  var foodLines = {
    full: 'Bauch schon rund — zurück in die Satteltasche~',
    generic: 'Isst mit großer Zufriedenheit!',
    byId: {
      food_saloon_biscuit: { cowboy: 'Anständig. Passt gut zu Tee.', cat: 'Butterduft die halbe Straße hinab! Noch einen?' },
      food_bamboo_jerky: { cowboy: 'Genau richtig geräuchert. Patrouillenration.', cat: 'Knuspriges Kauen — mein neuer Zahnstock!' },
      food_cactus_jam_toast: { cowboy: 'Süß-saure Erleichterung. Toast gut gemacht.', cat: 'Marmelade funkelt — pass auf deine Schnurrhaare auf.' },
      food_fish_cracker: { cowboy: 'Knusprig, Salzgehalt richtig.', cat: 'Flussfisch-Geschmack! Patrouillenmedaille geht an ihn!' },
      food_trail_berries: { cowboy: 'Wegbeeren, taschenfreundlich für die Straße.', cat: 'Eine süß, eine sauer — Wegüberraschungen!' },
      food_honey_milk: { cowboy: 'Warm. Setzt sich schön.', cat: 'Schnurr schnurr... süße Milch, Schnurrhaare hoch!' },
      food_campfire_yam: { cowboy: 'Ränder etwas verkohlt. Genau wie ich es mag.', cat: 'Heiße Pfoten heiße Pfoten! Zweimal pusten, dann reiner Duft!' },
      food_cinnamon_roll: { cowboy: 'Zimt stark. Gut vor der Morgenschicht.', cat: 'Ring für Ring abwickeln, Mitte ist am süßesten!' },
      food_apple_handpie: { cowboy: 'Blättrige Kruste, so fein wie der Sonnenuntergang.', cat: 'Frischer Apfelkuchen — Stadtfest für zehn Minuten!' },
      food_cheddar_puffs: { cowboy: 'Knusprig, obwohl es an Pfoten klebt.', cat: 'Käsepuffer schmilzt mit einem Plopp! Nicht stehlen!' },
      food_cocoa_mug: { cowboy: 'Braunzucker-Kakao, bester Nachtschicht-Kumpel.', cat: 'Warme Tasse, warme Pfoten. Wind fürchtet mich jetzt!' },
      food_sheriff_feast: { cowboy: 'Herzhafte Platte. Setz dich, iss zusammen.', cat: 'Waa — Bürgermeisterplatte! Steckbriefe heute beiseite?' }
    }
  };

  var data = {
    locale: 'de',
    duoLines: duoLines,
    mischiefLines: mischiefLines,
    seasonPacks: seasonPacks,
    foodLines: foodLines
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.contentDe = data;
  }
})(typeof window !== 'undefined' ? window : globalThis);
