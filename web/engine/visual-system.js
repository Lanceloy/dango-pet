/**
 * visual-system.js — R70 unified visual language for the two companions.
 *
 * Lance 2026-12-28: one desktop world, two different characters. The
 * pixel red panda （团子） and the sticker bone cat （橘子） keep their own
 * medium and signature symbols; what they share is the rule set below:
 * outline law, ground shadow, expression grammar, motion rhythm and
 * on-desktop size. 团子 gets NO sticker outer edge (explicit decision);
 * 橘子 keeps its white die-cut border as its signature.
 *
 * This module is the single source of truth for those shared numbers.
 * Renderers read tokens from here instead of hard-coding their own, so
 * the pair can never drift into two unrelated products again.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.visualSystem = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // ---- shared palette (warm, clear, sticker-boundary brand) --------
  var PALETTE = Object.freeze({
    ink: 'rgba(74, 44, 26, 0.88)',        // warm-brown outline ink
    inkSolid: '#4a2c1a',
    sticker: 'rgba(255, 250, 238, 0.97)', // cream-white die-cut border
    stickerSolid: '#fffaf0',
    shadowCore: 'rgba(20, 15, 12, 0.22)',
    shadowMid: 'rgba(20, 15, 12, 0.09)',
    blush: 'rgba(244, 130, 110, 0.55)',
    eyeHighlight: '#fffaf0'
  });

  // ---- outline law --------------------------------------------------
  // Cat: white sticker border, width in bone-cat design units (200 =
  // full sprite). Panda: NO outer edge at all — its silhouette reads
  // through pixel-block contrast plus (in storybook mode) the ink line
  // hugging the silhouette, never a halo outside it.
  var OUTLINE = Object.freeze({
    // R78 §3.3 border law: the die-cut border is specified in SCREEN
    // px, sub-linear in totalScale (= userScale x depthScale), so it
    // neither vanishes far away nor turns into a fat slab up close.
    // The old fixed 6.5 design units read 1.35px at the smallest
    // state (totalScale 0.26, broken grey) and 12.1px at the largest
    // (2.32, negative space bridged); sticker mode hit 17.6px.
    catBorderBasePx: 4.4,       // border px at totalScale 1
    catBorderExponent: 0.65,    // sub-linear: far keeps, near sheds
    catBorderMinPx: 2.0,        // far floor: below this it greys out
    catBorderMaxPx: 6.0,        // near cap: above this it reads笨重
    catBorderStickerFactor: 1.15, // sticker mode widens (§3.4)
    catBorderStickerMaxPx: 6.5,
    catBorderStickerMinPx: 2.3, // 2.0 x 1.15: mode gap survives far
    catBorderMaxDesign: 14,     // tiny-thumbnail design-width cap
    catBaseScale: 0.80,         // design unit -> px at totalScale 1
    catStickerWidth: 5.5,       // design units at totalScale 1 (4.4/0.8)
    catStickerColor: '#ffffff',
    pandaStickerWidth: 0,       // Lance: 团子可不加贴纸外沿
    inkRadiusRatio: 0.016,      // of sprite long side (storybook ink)
    stickerRadiusRatio: 0.045   // legacy finish ratio, cat only
  });

  // ---- fine-line screen-width floor (R78) ---------------------------
  // Vector detail lines are authored in design units, so at far depth
  // they shrink below one screen px and dissolve into grey mush
  // (whisker 1.6u = 0.33px at the smallest state). Lines that carry
  // the face get a screen-px floor; quiet alpha lines get a lower
  // one so they stay quiet. The boost is capped at 2.2x the authored
  // width so a tiny thumbnail never blobs. At home scale every line
  // already clears its floor, so the shipped look is unchanged.
  var LINE = Object.freeze({
    inkFloorPx: 1.0,            // closed eye / bandana edge / yarn
    // Face micro-lines (mouth / brow / spiral eye) floor lower and
    // boost less: at 1.0px they would collapse into the structural
    // lines' weight and the omega mouth / spiral negative space
    // would fill in (Gemini neon-high review R78).
    faceFloorPx: 0.8,
    faceMaxBoost: 1.6,
    quietFloorPx: 0.75,         // whiskers / paw outline (alpha<=0.4)
    maxBoost: 2.2
  });

  function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // Border width in screen px for a totalScale (userScale x
  // depthScale). Non-finite / non-positive scale = totalScale 1
  // (the nominal look), never NaN into the renderer.
  function catBorderPx(totalScale, mode) {
    var total = Number(totalScale);
    if (!Number.isFinite(total) || total <= 0) total = 1;
    var wide = mode === 'sticker';
    var px = OUTLINE.catBorderBasePx *
      Math.pow(total, OUTLINE.catBorderExponent) *
      (wide ? OUTLINE.catBorderStickerFactor : 1);
    return clampNum(px,
      wide ? OUTLINE.catBorderStickerMinPx : OUTLINE.catBorderMinPx,
      wide ? OUTLINE.catBorderStickerMaxPx : OUTLINE.catBorderMaxPx);
  }

  // Design-unit line width that honours a screen-px floor at the
  // given draw scale (screen px per design unit). bone-cat carries
  // a standalone copy of this + catBorderPx (no visual-system
  // dependency); r78 tests lock the two copies numerically equal,
  // same pattern as the R77 envelopes.
  function lineWidthAt(designWidth, drawScale, floorPx, maxBoost) {
    var design = Number(designWidth);
    if (!Number.isFinite(design) || design <= 0) return 0;
    var s = Number(drawScale);
    var floor = Number(floorPx);
    if (!Number.isFinite(s) || s <= 0 ||
        !Number.isFinite(floor) || floor <= 0) return design;
    var boost = Number(maxBoost);
    if (!Number.isFinite(boost) || boost < 1) boost = LINE.maxBoost;
    return Math.min(design * boost, Math.max(design, floor / s));
  }

  // ---- ground shadow (one law, ground25 owns geometry) -------------
  var SHADOW = Object.freeze({
    rxRatio: 0.27,              // half-width / sprite size
    ryRatio: 0.20,              // ry = rx * ryRatio
    liftFloor: 0.26,            // alpha/size floor at max jump height
    coreAlpha: 0.22,
    midAlpha: 0.09
  });

  // ---- on-desktop size ---------------------------------------------
  // Both companions occupy the same visual footprint at userScale 1,
  // depth home. Panda grid 40 x baseScale 4 = 160px box; cat design
  // 200 x 0.80 = 160px box (R70). Tolerance is the spec:
  // perceived body height ratio must stay inside [0.92, 1.08].
  var SIZE = Object.freeze({
    pandaBoxPx: 160,
    catBoxPx: 160,
    perceivedRatioMin: 0.92,
    perceivedRatioMax: 1.08
  });

  // ---- expression grammar ------------------------------------------
  // Same emotional vocabulary, character-flavoured execution. Every
  // expression id must exist for BOTH characters; `eyes`/`mouth` name
  // the shared grammar, renderers map them to pixel blocks / curves.
  var EXPRESSIONS = Object.freeze({
    neutral:  { eyes: 'open-highlight', mouth: 'small-smile', blush: false },
    happy:    { eyes: 'arc-closed',     mouth: 'open-smile',  blush: false },
    shy:      { eyes: 'half-lidded',    mouth: 'small-smile', blush: true },
    surprised:{ eyes: 'wide-highlight', mouth: 'o',           blush: false },
    sleepy:   { eyes: 'closed-curve',   mouth: 'flat',        blush: false },
    focused:  { eyes: 'open-highlight', mouth: 'flat',        blush: false }
  });

  // ---- motion rhythm (VISUAL-SYSTEM §6.2, R77 envelope alignment) --
  // Same weight language, different mass: the panda prepares longer,
  // squashes shallower and settles in one small overshoot; the cat
  // coils fast, squashes deeper and rebounds longer. Every active
  // envelope is anticipation -> peak -> rebound -> settle, and the
  // peak is REACHED over landAttackSec, never snapped to in one
  // frame (both characters used to jump to full squash at t=0).
  // Durations in seconds. Legacy shared fields kept for old readers.
  var RHYTHM = Object.freeze({
    anticipationSec: 0.14,      // legacy shared compress-before-turn
    landSettleSec: 0.22,        // legacy shared squash + recover
    stopEaseSec: 0.30,          // skid / settle to idle
    blinkSec: 0.12,
    breathePeriodSec: 3.2,
    stretchCap: 1.18,           // max body stretch either character
    turnSec: 0.14,              // turn compression, both characters
    turnPeakSec: 0.045,         // compression peak inside the turn
    panda: Object.freeze({
      anticipationSec: 0.11,    // crouch before departure, sy -> 0.92
      anticipationSquashY: 0.92,
      landAttackSec: 0.09,      // touchdown -> squash peak
      landSquashY: 0.90,        // routine-jump peak (impact-scaled)
      reboundSec: 0.22,         // one overshoot <= 1.03, then still
      reboundOvershootMax: 1.03,
      landDampingBoost: 1.8,    // spring C multiplier after landing
      landDampingSec: 0.25,     // ...for this long (§6.3 ruling)
      airStretchMax: 0.07       // squashY peak 1.07 in flight
    }),
    cat: Object.freeze({
      anticipationSec: 0.08,    // crouch coil, sy -> 0.88 / sx -> 1.10
      anticipationSquashY: 0.88,
      landAttackSec: 0.07,      // touchdown -> squash peak
      landSquash: 0.22,         // bone-cat squash units (sy = 1-0.55*sq)
      reboundSec: 0.28,         // overshoot <= 1.06, second small bounce ok
      reboundOvershootMax: 1.06,
      stretchRoutineMax: 0.15,  // ground/run stretch cap
      stretchPounceMax: 0.20    // full stretch only in the air
    }),
    // R80 typing tiers: same-class totals within 20% per tier, not
    // just for the base tap. Panda totals are the director defs
    // (start+loop+stop), peak = start end (paw envelope full).
    // Cat totals hold a fixed ~0.85x ratio to the panda tiers
    // (constant weight contrast; +60ms steps would stretch the
    // cat's single release tail 36% on frantic). Cat peak =
    // tap-envelope target peak (bone chase adds
    // lag on top, so the target sits near the cat anticipation
    // scale, earlier per tier as urgency rises).
    typing: Object.freeze({
      panda: Object.freeze({
        tapSec: 0.52, fastSec: 0.58, franticSec: 0.64,
        tapPeakSec: 0.06, fastPeakSec: 0.06, franticPeakSec: 0.05
      }),
      cat: Object.freeze({
        tapSec: 0.44, fastSec: 0.49, franticSec: 0.54,
        tapPeakSec: 0.08, fastPeakSec: 0.075, franticPeakSec: 0.07
      })
    })
  });

  // Envelope attack: easeOutQuad 0 -> 1 over attackSec. Fast first
  // contact (impact reads instantly) but the peak arrives at
  // attackSec with zero derivative, so the rebound can leave from
  // rest — no one-frame snap, no velocity kink at the peak. Quad,
  // not cubic: cubic reaches 90% at 54% of the attack and then
  // crawls, leaving a flat sticky valley bottom (Gemini neon-high
  // review R77); quad reaches 90% at 68% and keeps the peak crisp.
  function attackEase(t, attackSec) {
    var a = Number(attackSec);
    if (!(a > 0)) return t >= 0 ? 1 : 0;
    var p = Number(t) / a;
    if (!(p > 0)) return 0;
    if (p >= 1) return 1;
    var q = 1 - p;
    return 1 - q * q;
  }

  // Landing squash envelope, unit peak: attack to 1 at attackSec,
  // then a damped-spring release from displacement (zero derivative
  // at the peak by construction) that overshoots negative once and
  // decays. decay/omega are the cat's material (8.5 / 21); the
  // panda releases through its squash spring instead and only uses
  // attackEase. bone-cat duplicates this formula (standalone module,
  // no visual-system dependency) — r77 tests lock the two together.
  function landEnvelope(t, attackSec, decay, omega) {
    var tt = Number(t);
    if (!(tt > 0)) return 0;
    var a = Number(attackSec) > 0 ? Number(attackSec) : 0;
    if (tt < a) return attackEase(tt, a);
    var tau = tt - a;
    var lam = Number(decay) > 0 ? Number(decay) : 8.5;
    var om = Number(omega) > 0 ? Number(omega) : 21;
    var v = Math.exp(-lam * tau) *
      (Math.cos(om * tau) + (lam / om) * Math.sin(om * tau));
    // End window: at tau=reboundSec the raw release still holds
    // ~7% residual squash; cutting to zero there would flash.
    // Smoothstep the last 50ms to exact rest (R77 review).
    var rebound = RHYTHM.cat.reboundSec;
    if (tau >= rebound - 1e-9) return 0;
    if (tau > rebound - 0.05) {
      var w = Math.max(0, (rebound - tau) / 0.05);
      v *= w * w * (3 - 2 * w);
    }
    return v;
  }

  // Turn compression envelope, unit peak: compress to 1 at
  // turnPeakSec (easeInQuad — accelerate into the flip point, the
  // visual facing swaps at the narrowest frame), release to 0 at
  // turnSec with an easeOutBack tail capped by the caller.
  // Returns 0..1 during compression, small negative during the
  // back-overshoot, exactly 0 outside [0, turnSec].
  function turnEnvelope(t) {
    var tt = Number(t);
    if (!(tt > 0) || tt >= RHYTHM.turnSec) return 0;
    if (tt < RHYTHM.turnPeakSec) {
      var u = tt / RHYTHM.turnPeakSec;
      return u * u;
    }
    var p = (tt - RHYTHM.turnPeakSec) / (RHYTHM.turnSec - RHYTHM.turnPeakSec);
    var q = p - 1;
    // easeOutBack (s=1.2, overshoot ~3% of the compression depth)
    var e = 1 + 2.2 * q * q * q + 1.2 * q * q;
    return 1 - e;
  }

  // ---- finish modes: ONE switch, both characters --------------------
  // storybook: panda ink+wash; cat signature white border (the shipped
  //            default look, preserved).
  // sticker:   cat wider die-cut border; panda ink+wash ONLY — the
  //            white edge is the cat's signature, panda never gets it.
  // off:       both plain, byte-for-byte the raw character draw.
  var FINISH = Object.freeze({
    storybook: Object.freeze({
      panda: Object.freeze({ ink: true, wash: true, stickerEdge: false }),
      cat: Object.freeze({ edge: 'sticker', edgeWidth: OUTLINE.catStickerWidth, edgeColor: OUTLINE.catStickerColor })
    }),
    sticker: Object.freeze({
      panda: Object.freeze({ ink: true, wash: true, stickerEdge: false }),
      // edgeWidth = nominal design units at totalScale 1; the live
      // width comes from catBorderPx (R78), not this token.
      cat: Object.freeze({ edge: 'sticker-wide', edgeWidth: 6.325, edgeColor: OUTLINE.catStickerColor })
    }),
    off: Object.freeze({
      panda: Object.freeze({ ink: false, wash: false, stickerEdge: false }),
      cat: Object.freeze({ edge: 'none', edgeWidth: 0, edgeColor: OUTLINE.catStickerColor })
    })
  });

  function finishFor(mode) {
    return FINISH[mode] || FINISH.storybook;
  }
  // Cat edge params for bone-cat setSticker-style application.
  // totalScale = userScale x depthScale at draw time (R78 border
  // law); omitted/invalid = 1, the nominal look. width is design
  // units, borderPx the screen width it will actually read as.
  function catEdgeFor(mode, totalScale) {
    var f = finishFor(mode).cat;
    var total = Number(totalScale);
    if (!Number.isFinite(total) || total <= 0) total = 1;
    var enabled = f.edge !== 'none';
    var borderPx = enabled ? catBorderPx(total, mode) : 0;
    var width = enabled
      ? Math.min(OUTLINE.catBorderMaxDesign,
          borderPx / (OUTLINE.catBaseScale * total))
      : 0;
    return {
      enabled: enabled,
      width: width,
      // Actual screen width after the design cap (tiny thumbnails
      // trade the floor for not swallowing the cat).
      borderPx: width * OUTLINE.catBaseScale * total,
      color: f.edgeColor,
      kind: f.edge
    };
  }
  // Panda must never receive a sticker outer edge, in any mode.
  function pandaStickerEdge(mode) {
    return Boolean(finishFor(mode).panda.stickerEdge);
  }

  return Object.freeze({
    PALETTE: PALETTE,
    OUTLINE: OUTLINE,
    LINE: LINE,
    catBorderPx: catBorderPx,
    lineWidthAt: lineWidthAt,
    SHADOW: SHADOW,
    SIZE: SIZE,
    EXPRESSIONS: EXPRESSIONS,
    RHYTHM: RHYTHM,
    FINISH: FINISH,
    finishFor: finishFor,
    catEdgeFor: catEdgeFor,
    pandaStickerEdge: pandaStickerEdge,
    attackEase: attackEase,
    landEnvelope: landEnvelope,
    turnEnvelope: turnEnvelope
  });
});
