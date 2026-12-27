/**
 * Safe declarative condition DSL evaluator for PetApp.
 *
 * Design:
 * - Evaluates a JSON-serializable AST ({all}, {any}, {not}, or leaf {field, op, value})
 *   against a flat host-built snapshot via an allowlisted static switch(field).
 * - null / undefined root condition means "no condition" (evaluates true, validates []).
 * - Type mismatches always evaluate false, including for `neq` (requires same primitive
 *   type and inequality) and `not_in` (requires all list items to match actual's type).
 *
 * Safety:
 * - Zero dynamic evaluation (no eval, new Function, regex, or dynamic property paths).
 * - Both validateCondition and evaluate enforce MAX_DEPTH (4, root = depth 1),
 *   MAX_LEAVES (16), MAX_IN_ITEMS (12), strict node keys, and reject forbidden own keys
 *   (__proto__, constructor, prototype) anywhere in the condition tree.
 * - evaluate validates the entire tree before evaluation (no short-circuit bypass) and
 *   never throws on malformed input or hostile getters.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root && typeof root === "object") {
    root.PetApp = root.PetApp || {};
    root.PetApp.conditionDsl = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var MAX_DEPTH = 4;
  var MAX_LEAVES = 16;
  var MAX_IN_ITEMS = 12;

  var ALLOWED_FIELDS = Object.freeze([
    "time.hour",
    "time.minute",
    "time.weekday",
    "time.period",
    "mode.focus",
    "mode.quiet",
    "pet.id",
    "pet.energy",
    "pet.mood",
    "pet.state",
    "pet.edge",
    "interaction.idleMs",
    "interaction.awayHours",
    "interaction.combo",
    "env.weather",
    "env.season",
    "env.holiday",
    "event.durationMin",
    "event.waterCount",
    "event.todoDoneToday",
    "event.focusElapsedMin"
  ]);

  var ALLOWED_OPS = Object.freeze([
    "eq",
    "neq",
    "gt",
    "gte",
    "lt",
    "lte",
    "in",
    "not_in",
    "between"
  ]);

  var hasOwn = Object.prototype.hasOwnProperty;

  function makeLookup(items) {
    var map = Object.create(null);
    for (var i = 0; i < items.length; i++) map[items[i]] = true;
    return map;
  }

  var FIELD_SET = makeLookup(ALLOWED_FIELDS);
  var OP_SET = makeLookup(ALLOWED_OPS);
  var FORBIDDEN_SET = makeLookup(["__proto__", "constructor", "prototype"]);
  var LEAF_KEY_SET = makeLookup(["field", "op", "value"]);

  function isFiniteNumber(v) {
    return typeof v === "number" && isFinite(v);
  }

  function isScalar(v) {
    return isFiniteNumber(v) || typeof v === "string" || typeof v === "boolean";
  }

  function isObjectNode(v) {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }

  function numOr(v, fallback) {
    return isFiniteNumber(v) ? v : fallback;
  }

  function periodForHour(hour) {
    if (!isFiniteNumber(hour)) return "late_night";
    var h = ((Math.floor(hour) % 24) + 24) % 24;
    if (h >= 6 && h <= 8) return "dawn";
    if (h >= 9 && h <= 12) return "morning";
    if (h >= 13 && h <= 16) return "afternoon";
    if (h >= 17 && h <= 19) return "dusk";
    if (h >= 20 && h <= 22) return "night";
    return "late_night";
  }

  function readField(field, snapshot) {
    var s = snapshot && typeof snapshot === "object" ? snapshot : {};
    var ev = s.event && typeof s.event === "object" ? s.event : {};
    switch (field) {
      case "time.hour":
        return numOr(s.hour, 0);
      case "time.minute":
        return numOr(s.minute, 0);
      case "time.weekday":
        return numOr(s.weekday, 0);
      case "time.period":
        return typeof s.period === "string" && s.period.length > 0
          ? s.period
          : periodForHour(numOr(s.hour, 0));
      case "mode.focus":
        return Boolean(s.focus);
      case "mode.quiet":
        return Boolean(s.quiet);
      case "pet.id":
        return typeof s.petId === "string" ? s.petId : "";
      case "pet.energy":
        return numOr(s.energy, 60);
      case "pet.mood":
        return numOr(s.mood, 60);
      case "pet.state":
        return typeof s.petState === "string" ? s.petState : "";
      case "pet.edge":
        return typeof s.edge === "string" || typeof s.edge === "boolean" ? s.edge : "";
      case "interaction.idleMs":
        return numOr(s.idleMs, 0);
      case "interaction.awayHours":
        return numOr(s.awayHours, 0);
      case "interaction.combo":
        return numOr(s.combo, 0);
      case "env.weather":
        return typeof s.weather === "string" && s.weather.length > 0 ? s.weather : "unknown";
      case "env.season":
        return typeof s.season === "string" ? s.season : "";
      case "env.holiday":
        return typeof s.holiday === "string" ? s.holiday : "";
      case "event.durationMin":
        return numOr(ev.durationMin, 0);
      case "event.waterCount":
        return numOr(ev.waterCount, 0);
      case "event.todoDoneToday":
        return numOr(ev.todoDoneToday, 0);
      case "event.focusElapsedMin":
        return numOr(ev.focusElapsedMin, 0);
      default:
        return undefined;
    }
  }

  function hasForbiddenKeyDeep(val, seen, depth) {
    if (!val || typeof val !== "object" || depth > 8) return false;
    if (seen.indexOf(val) !== -1) return false;
    seen.push(val);

    var keys = Object.getOwnPropertyNames(val);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (FORBIDDEN_SET[k]) return true;
      if (Array.isArray(val) && k === "length") continue;
      if (hasForbiddenKeyDeep(val[k], seen, depth + 1)) return true;
    }
    return false;
  }

  function validateLeafValue(op, node, errors) {
    if (!hasOwn.call(node, "value")) {
      errors.push({ code: "BAD_VALUE", message: 'Leaf is missing required "value"' });
      return;
    }
    var val = node.value;
    if (hasForbiddenKeyDeep(val, [], 0)) {
      errors.push({ code: "FORBIDDEN_KEY", message: "Forbidden key inside leaf value" });
    }
    if (typeof op !== "string" || !OP_SET[op]) return;

    if (op === "eq" || op === "neq") {
      if (!isScalar(val)) {
        errors.push({ code: "BAD_VALUE", message: 'Operator "' + op + '" requires a finite number, string, or boolean' });
      }
      return;
    }

    if (op === "gt" || op === "gte" || op === "lt" || op === "lte") {
      if (!isFiniteNumber(val)) {
        errors.push({ code: "BAD_VALUE", message: 'Operator "' + op + '" requires a finite number' });
      }
      return;
    }

    if (op === "between") {
      if (
        !Array.isArray(val) ||
        val.length !== 2 ||
        !isFiniteNumber(val[0]) ||
        !isFiniteNumber(val[1]) ||
        val[0] > val[1]
      ) {
        errors.push({ code: "BAD_BETWEEN", message: 'Operator "between" requires [min, max] finite numbers with min <= max' });
      }
      return;
    }

    if (op === "in" || op === "not_in") {
      if (!Array.isArray(val)) {
        errors.push({ code: "BAD_VALUE", message: 'Operator "' + op + '" requires an array value' });
        return;
      }
      if (val.length > MAX_IN_ITEMS) {
        errors.push({ code: "IN_TOO_LONG", message: 'Operator "' + op + '" exceeds max ' + MAX_IN_ITEMS + " items" });
      }
      for (var i = 0; i < val.length; i++) {
        if (!isScalar(val[i])) {
          errors.push({ code: "BAD_VALUE", message: 'Operator "' + op + '" items must be finite numbers, strings, or booleans' });
          break;
        }
      }
    }
  }

  function validateNode(node, depth, state, errors) {
    if (!isObjectNode(node)) {
      errors.push({ code: "BAD_NODE", message: "Condition node must be a plain object" });
      return;
    }

    var ownKeys = Object.getOwnPropertyNames(node);
    for (var i = 0; i < ownKeys.length; i++) {
      if (FORBIDDEN_SET[ownKeys[i]]) {
        errors.push({ code: "FORBIDDEN_KEY", message: 'Forbidden key "' + ownKeys[i] + '"' });
      }
    }

    if (depth > MAX_DEPTH) {
      errors.push({ code: "DEPTH", message: "Condition exceeds max depth of " + MAX_DEPTH });
      return;
    }

    var hasAll = hasOwn.call(node, "all");
    var hasAny = hasOwn.call(node, "any");
    var hasNot = hasOwn.call(node, "not");
    var hasLeaf = hasOwn.call(node, "field") || hasOwn.call(node, "op") || hasOwn.call(node, "value");
    var kinds = (hasAll ? 1 : 0) + (hasAny ? 1 : 0) + (hasNot ? 1 : 0) + (hasLeaf ? 1 : 0);

    if (kinds !== 1) {
      errors.push({ code: "BAD_NODE", message: "Node must be exactly one of all, any, not, or leaf" });
      return;
    }

    if (hasAll || hasAny) {
      var groupKey = hasAll ? "all" : "any";
      for (var g = 0; g < ownKeys.length; g++) {
        if (ownKeys[g] !== groupKey && !FORBIDDEN_SET[ownKeys[g]]) {
          errors.push({ code: "EXTRA_KEY", message: 'Unexpected key "' + ownKeys[g] + '" on "' + groupKey + '" group' });
        }
      }
      var list = node[groupKey];
      if (!Array.isArray(list) || list.length === 0) {
        errors.push({ code: "EMPTY_GROUP", message: '"' + groupKey + '" must be a non-empty array' });
        return;
      }
      if (list.length > MAX_LEAVES) {
        errors.push({ code: "LEAVES", message: "Condition exceeds max " + MAX_LEAVES + " leaves" });
        return;
      }
      for (var c = 0; c < list.length; c++) {
        if (state.leaves > MAX_LEAVES) return; // early exit, no full walk
        validateNode(list[c], depth + 1, state, errors);
      }
      return;
    }

    if (hasNot) {
      for (var n = 0; n < ownKeys.length; n++) {
        if (ownKeys[n] !== "not" && !FORBIDDEN_SET[ownKeys[n]]) {
          errors.push({ code: "EXTRA_KEY", message: 'Unexpected key "' + ownKeys[n] + '" on "not" node' });
        }
      }
      validateNode(node.not, depth + 1, state, errors);
      return;
    }

    state.leaves += 1;
    for (var k = 0; k < ownKeys.length; k++) {
      if (!LEAF_KEY_SET[ownKeys[k]] && !FORBIDDEN_SET[ownKeys[k]]) {
        errors.push({ code: "EXTRA_KEY", message: 'Unexpected key "' + ownKeys[k] + '" on leaf node' });
      }
    }

    if (typeof node.field !== "string" || !FIELD_SET[node.field]) {
      var fieldLabel = typeof node.field === "string" ? node.field : typeof node.field;
      errors.push({ code: "UNKNOWN_FIELD", message: 'Unknown field "' + fieldLabel + '"' });
    }
    if (typeof node.op !== "string" || !OP_SET[node.op]) {
      var opLabel = typeof node.op === "string" ? node.op : typeof node.op;
      errors.push({ code: "UNKNOWN_OP", message: 'Unknown op "' + opLabel + '"' });
    }
    validateLeafValue(node.op, node, errors);
  }

  function validateCondition(node) {
    if (node === null || node === undefined) return [];
    var errors = [];
    var state = { leaves: 0 };
    try {
      validateNode(node, 1, state, errors);
      if (state.leaves > MAX_LEAVES) {
        errors.push({ code: "LEAVES", message: "Condition exceeds max " + MAX_LEAVES + " leaves" });
      }
    } catch (_) {
      errors.push({ code: "BAD_NODE", message: "Malformed condition threw during inspection" });
    }
    return errors;
  }

  function countLeavesWalk(node, ancestors, depth) {
    if (!isObjectNode(node) || depth > 64) return 0;
    if (ancestors.indexOf(node) !== -1) return 0;
    ancestors.push(node);

    var total = 0;
    var hasAll = hasOwn.call(node, "all");
    var hasAny = hasOwn.call(node, "any");
    var hasNot = hasOwn.call(node, "not");
    var hasLeaf = hasOwn.call(node, "field") || hasOwn.call(node, "op") || hasOwn.call(node, "value");
    var kinds = (hasAll ? 1 : 0) + (hasAny ? 1 : 0) + (hasNot ? 1 : 0) + (hasLeaf ? 1 : 0);

    if (kinds === 1) {
      if (hasAll && Array.isArray(node.all)) {
        for (var i = 0; i < node.all.length; i++) {
          total += countLeavesWalk(node.all[i], ancestors, depth + 1);
        }
      } else if (hasAny && Array.isArray(node.any)) {
        for (var j = 0; j < node.any.length; j++) {
          total += countLeavesWalk(node.any[j], ancestors, depth + 1);
        }
      } else if (hasNot) {
        total = countLeavesWalk(node.not, ancestors, depth + 1);
      } else if (hasLeaf) {
        total = 1;
      }
    }

    ancestors.pop();
    return total;
  }

  function countLeaves(node) {
    if (node === null || node === undefined) return 0;
    try {
      return countLeavesWalk(node, [], 1);
    } catch (_) {
      return 0;
    }
  }

  function evalOp(op, actual, value) {
    switch (op) {
      case "eq":
        return isScalar(actual) && isScalar(value) && typeof actual === typeof value && actual === value;
      case "neq":
        return isScalar(actual) && isScalar(value) && typeof actual === typeof value && actual !== value;
      case "gt":
        return isFiniteNumber(actual) && isFiniteNumber(value) && actual > value;
      case "gte":
        return isFiniteNumber(actual) && isFiniteNumber(value) && actual >= value;
      case "lt":
        return isFiniteNumber(actual) && isFiniteNumber(value) && actual < value;
      case "lte":
        return isFiniteNumber(actual) && isFiniteNumber(value) && actual <= value;
      case "in": {
        if (!isScalar(actual) || !Array.isArray(value) || value.length > MAX_IN_ITEMS) return false;
        var t = typeof actual;
        for (var i = 0; i < value.length; i++) {
          if (typeof value[i] === t && value[i] === actual) return true;
        }
        return false;
      }
      case "not_in": {
        if (!isScalar(actual) || !Array.isArray(value) || value.length > MAX_IN_ITEMS) return false;
        var nt = typeof actual;
        for (var j = 0; j < value.length; j++) {
          if (typeof value[j] !== nt) return false;
          if (value[j] === actual) return false;
        }
        return true;
      }
      case "between":
        return (
          isFiniteNumber(actual) &&
          Array.isArray(value) &&
          value.length === 2 &&
          isFiniteNumber(value[0]) &&
          isFiniteNumber(value[1]) &&
          value[0] <= value[1] &&
          actual >= value[0] &&
          actual <= value[1]
        );
      default:
        return false;
    }
  }

  function evalNode(node, snapshot) {
    if (hasOwn.call(node, "all")) {
      for (var i = 0; i < node.all.length; i++) {
        if (!evalNode(node.all[i], snapshot)) return false;
      }
      return true;
    }
    if (hasOwn.call(node, "any")) {
      for (var j = 0; j < node.any.length; j++) {
        if (evalNode(node.any[j], snapshot)) return true;
      }
      return false;
    }
    if (hasOwn.call(node, "not")) {
      return !evalNode(node.not, snapshot);
    }
    return evalOp(node.op, readField(node.field, snapshot), node.value);
  }

  function evaluate(node, snapshot) {
    if (node === null || node === undefined) return true;
    try {
      if (validateCondition(node).length > 0) return false;
      return evalNode(node, snapshot);
    } catch (_) {
      return false;
    }
  }

  return {
    ALLOWED_FIELDS: ALLOWED_FIELDS,
    ALLOWED_OPS: ALLOWED_OPS,
    MAX_DEPTH: MAX_DEPTH,
    MAX_LEAVES: MAX_LEAVES,
    MAX_IN_ITEMS: MAX_IN_ITEMS,
    periodForHour: periodForHour,
    evaluate: evaluate,
    validateCondition: validateCondition,
    countLeaves: countLeaves
  };
});
