"use strict";
var test = require("node:test");
var assert = require("node:assert");
var S = require("../src/core.js");

test("units convert to millimetres", function () {
  assert.strictEqual(S.toMm(3, "m"), 3000);
  assert.strictEqual(S.toMm(30, "cm"), 300);
  assert.ok(Math.abs(S.toMm(12, "in") - 304.8) < 1e-6);
  assert.strictEqual(Math.round(S.toMm(2, "ft")), 610);
  assert.ok(Number.isNaN(S.toMm("abc", "m")));
});

test("a plain floor count adds the straight-lay margin and rounds up", function () {
  var r = S.estimate({
    room: { w: 3, l: 4, unit: "m" },
    tile: { w: 300, h: 300, unit: "mm" },
    gapMm: 3, pattern: "straight"
  });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.areaM2, 12);
  assert.strictEqual(r.wastePct, 10);
  // 12 m2 / (0.303 m)^2 = 130.7 tiles, x1.10 = 143.8 -> 144.
  assert.strictEqual(r.tilesNeeded, 144);
});

test("a box size turns the count into boxes with the spares named", function () {
  var r = S.estimate({
    room: { w: 3, l: 4, unit: "m" },
    tile: { w: 300, h: 300, unit: "mm" },
    gapMm: 3, pattern: "straight", perBox: 10
  });
  assert.strictEqual(r.boxes, 15);           // 144 / 10 -> 15 boxes
  assert.strictEqual(r.spareTiles, 6);       // 150 - 144
});

test("diagonal wastes more than straight, and the extra margin adds on top", function () {
  var base = { room: { w: 3, l: 3, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 2 };
  var straight = S.estimate(Object.assign({ pattern: "straight" }, base));
  var diagonal = S.estimate(Object.assign({ pattern: "diagonal" }, base));
  assert.strictEqual(straight.wastePct, 10);
  assert.strictEqual(diagonal.wastePct, 15);
  assert.ok(diagonal.tilesNeeded > straight.tilesNeeded);
  var busy = S.estimate(Object.assign({ pattern: "diagonal", extraWastePct: 5 }, base));
  assert.strictEqual(busy.wastePct, 20);
});

test("herringbone carries the largest baseline margin", function () {
  assert.strictEqual(S.PATTERN.herringbone.waste, 20);
  assert.ok(S.PATTERN.herringbone.waste > S.PATTERN.straight.waste);
});

test("bad room or tile sizes are refused, not guessed", function () {
  assert.strictEqual(S.estimate({ room: { w: 0, l: 4, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" } }).reason, "bad-room");
  assert.strictEqual(S.estimate({ room: { w: 3, l: 4, unit: "m" }, tile: { w: "x", h: 300, unit: "mm" } }).reason, "bad-tile");
});

test("set-out: a thin far-wall cut is flagged as a sliver and centring is advised", function () {
  // 3400 mm wall, 300 mm tile, 3 mm joint -> 70 mm leftover, under half a tile.
  var a = S.axisSetOut(3400, 300, 3);
  assert.strictEqual(a.fullTiles, 11);
  assert.strictEqual(a.flushCutMm, 70);
  assert.strictEqual(a.sliver, true);
  assert.strictEqual(a.recommend, "centred");
  // Centred cut is larger, and lands at half a tile or more.
  assert.ok(a.centredCutMm > a.flushCutMm);
  assert.ok(a.centredCutFrac >= 0.5);
});

test("set-out: a cut already over half a tile keeps the simpler flush start", function () {
  var a = S.axisSetOut(3200, 300, 0); // 200 mm leftover, over half of 300
  assert.strictEqual(a.sliver, false);
  assert.strictEqual(a.flushCutMm, 200);
  assert.strictEqual(a.recommend, "flush");
});

test("set-out: a wall that fits whole tiles reports no cut", function () {
  var a = S.axisSetOut(3000, 300, 0);
  assert.strictEqual(a.exact, true);
  assert.strictEqual(a.flushCutMm, 0);
  assert.strictEqual(a.recommend, "exact");
  assert.strictEqual(a.fullTiles, 10);
});

test("the estimate carries a set-out for both axes", function () {
  var r = S.estimate({
    room: { w: 3.4, l: 2.1, unit: "m" },
    tile: { w: 300, h: 300, unit: "mm" },
    gapMm: 3, pattern: "straight"
  });
  assert.ok(r.across && r.along);
  assert.strictEqual(r.across.fullTiles, 11);
  assert.ok(["flush", "centred", "exact"].indexOf(r.along.recommend) >= 0);
});

test("a shared link round-trips the whole input", function () {
  var state = { rw: "3.4", rl: "2.1", ru: "m", tw: "300", th: "300", tu: "mm", gap: 3, pat: "straight", box: 10 };
  var back = S.unpack(S.pack(state));
  assert.deepStrictEqual(back, state);
  assert.strictEqual(S.unpack("@@not valid@@"), null);
});

test("a window opening comes off the area but adds the ring of cut tiles", function () {
  var base = { room: { w: 3, l: 2.4, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3, pattern: "straight" };
  var plain = S.estimate(base);
  var withWin = S.estimate(Object.assign({ openings: [{ w: 1.2, h: 1.2, unit: "m" }] }, base));
  // gross 7.2 m2, window 1.44 m2 -> net 5.76 m2 tiled
  assert.strictEqual(withWin.grossAreaM2, 7.2);
  assert.strictEqual(withWin.openingsAreaM2, 1.44);
  assert.strictEqual(withWin.areaM2, 5.76);
  // the opening still forces cut tiles around its edge
  assert.ok(withWin.openingCutTiles > 0);
  // and the net count is lower than tiling the whole wall
  assert.ok(withWin.tilesNeeded < plain.tilesNeeded);
});

test("no openings leaves the count unchanged", function () {
  var base = { room: { w: 3, l: 2.4, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3, pattern: "straight" };
  var a = S.estimate(base);
  var b = S.estimate(Object.assign({ openings: [] }, base));
  assert.strictEqual(a.tilesNeeded, b.tilesNeeded);
  assert.strictEqual(b.openingsAreaM2, 0);
  assert.strictEqual(b.openingCutTiles, 0);
  assert.strictEqual(b.grossAreaM2, b.areaM2);
});

test("a zero or malformed opening is ignored", function () {
  var base = { room: { w: 3, l: 2.4, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3 };
  var r = S.estimate(Object.assign({ openings: [{ w: 0, h: 1, unit: "m" }, { w: "x", h: "y", unit: "m" }] }, base));
  assert.strictEqual(r.openingsAreaM2, 0);
  assert.strictEqual(r.openingCutTiles, 0);
});

// Grout: the tiler's standard sum, kg/m2 = ((L+W)/(L*W)) * joint * depth * density.
test("grout uses the standard coverage formula", function () {
  var r = S.estimate({
    room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, thickness: 8, unit: "mm" },
    gapMm: 3, pattern: "straight"
  });
  assert.ok(r.grout, "grout block present once a thickness is given");
  assert.strictEqual(r.grout.kgPerM2, 0.27); // (600/90000)*3*8*1.7 = 0.272
  assert.strictEqual(r.grout.totalKg, 1.09); // over 4 m2
  assert.strictEqual(r.grout.density, 1.7);
});

test("a grout tub size turns the total into tubs", function () {
  var r = S.estimate({
    room: { w: 3, l: 3, unit: "m" }, tile: { w: 300, h: 300, thickness: 8, unit: "mm" },
    gapMm: 3, tubKg: 5
  });
  // 0.272 kg/m2 * 9 m2 = 2.448 kg -> one 5 kg tub
  assert.strictEqual(r.grout.tubs, 1);
});

test("a typed grout density overrides the default", function () {
  var r = S.estimate({
    room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, thickness: 8, unit: "mm" },
    gapMm: 3, groutDensity: 1.5
  });
  assert.strictEqual(r.grout.density, 1.5);
  assert.strictEqual(r.grout.kgPerM2, 0.24); // 0.16 litres/m2 * 1.5
});

test("no grout figure without a tile thickness or a joint", function () {
  var noThick = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3 });
  assert.strictEqual(noThick.grout, null);
  var noGap = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, thickness: 8, unit: "mm" }, gapMm: 0 });
  assert.strictEqual(noGap.grout, null);
});

// Adhesive: the trowel notch steps up with the tile size (BS 5385), and wet
// areas, external work and large-format tiles need 95% coverage, not 65%.
test("trowel notch and usage step up with tile size", function () {
  var small = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 150, h: 150, unit: "mm" }, gapMm: 2 });
  var med = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3 });
  var big = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 600, h: 600, unit: "mm" }, gapMm: 3 });
  var huge = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 1200, h: 600, unit: "mm" }, gapMm: 3 });
  assert.strictEqual(small.adhesive.notchMm, 3);
  assert.strictEqual(med.adhesive.notchMm, 6);
  assert.strictEqual(big.adhesive.notchMm, 10);
  assert.strictEqual(huge.adhesive.notchMm, 12);
  assert.ok(huge.adhesive.kgPerM2 > big.adhesive.kgPerM2);
  assert.ok(big.adhesive.kgPerM2 > med.adhesive.kgPerM2);
});

test("large-format forces a solid bed, back-buttering and 95% coverage", function () {
  var huge = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 900, h: 900, unit: "mm" }, gapMm: 3 });
  assert.strictEqual(huge.adhesive.largeFormat, true);
  assert.strictEqual(huge.adhesive.solidBed, true);
  assert.strictEqual(huge.adhesive.backButter, true);
  assert.strictEqual(huge.adhesive.coverPct, 95);
});

test("a dry internal floor is 65% coverage, a wet one 95%", function () {
  var dry = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3 });
  var wet = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3, wet: true });
  assert.strictEqual(dry.adhesive.coverPct, 65);
  assert.strictEqual(wet.adhesive.coverPct, 95);
});

test("adhesive total and bags follow the tiled area and bag size", function () {
  var r = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3, adhesiveBagKg: 20 });
  // 4 m2 x 3.8 kg/m2 = 15.2 kg -> ceil(15.2/20) = 1 bag
  assert.strictEqual(r.adhesive.totalKg, 15.2);
  assert.strictEqual(r.adhesive.bags, 1);
});

test("trim: exposed edge rounds up to whole trim lengths with a spare", () => {
  const r = S.estimate({
    room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3,
    trimEdgeM: 5
  });
  assert.ok(r.ok && r.trim);
  // 5 m + 10% = 5.5 m; 2.5 m pieces -> 3 pieces
  assert.strictEqual(r.trim.pieces, 3);
  assert.strictEqual(r.trim.pieceM, 2.5);
});

test("trim: a custom trim length is respected", () => {
  const r = S.estimate({
    room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3,
    trimEdgeM: 6, trimLengthM: 3
  });
  // 6 + 10% = 6.6 m; 3 m pieces -> 3 pieces
  assert.strictEqual(r.trim.pieces, 3);
  assert.strictEqual(r.trim.pieceM, 3);
});

test("trim: no exposed edge means no trim block", () => {
  const r = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3 });
  assert.strictEqual(r.trim, null);
});

// --- movement joints (BS 5385) ---

test("a small room needs no intermediate joints, just the perimeter", function () {
  var m = S.movementJoints(4000, 3000, "normal");
  assert.strictEqual(m.perimeter, true);
  assert.strictEqual(m.across, 0);
  assert.strictEqual(m.along, 0);
  assert.strictEqual(m.intermediate, 0);
  assert.strictEqual(m.bays, 1);
});

test("a long internal run gets an intermediate joint past ~10 m", function () {
  var m = S.movementJoints(4000, 12000, "normal");
  assert.strictEqual(m.along, 1); // 12 m / 10 m spacing -> one joint
  assert.strictEqual(m.across, 0);
  assert.strictEqual(m.bays, 2);
});

test("underfloor heating tightens the spacing and the bay area cap", function () {
  var normal = S.movementJoints(6000, 6000, "normal");
  var heated = S.movementJoints(6000, 6000, "heated");
  assert.strictEqual(normal.intermediate, 0); // 36 m2, under the 100 cap, <=10 m
  assert.ok(heated.intermediate > 0, "heated floor needs intermediate joints");
  assert.ok(heated.bayAreaM2 <= 25 + 1e-6, "every heated bay within 25 m2");
  assert.strictEqual(heated.spacingM, 5);
});

test("the bay-area cap splits the longer side to keep bays roughly square", function () {
  var m = S.movementJoints(5000, 10000, "heated"); // 50 m2
  assert.ok(m.bayAreaM2 <= 25 + 1e-6);
  assert.ok(m.along >= m.across, "the longer side takes the joints");
});

test("estimate carries the movement-joint plan", function () {
  var r = S.estimate({
    room: { w: 4, l: 12, unit: "m" },
    tile: { w: 300, h: 300, unit: "mm" },
    gapMm: 3, movementKind: "normal"
  });
  assert.strictEqual(r.ok, true);
  assert.ok(r.movement);
  assert.strictEqual(r.movement.along, 1);
});

test("tile weight per m2 is thickness times density", function () {
  // an 8 mm tile at 2.3 kg/dm3 weighs ~18.4 kg/m2
  assert.strictEqual(S.tileKgPerM2(8, 2.3), 18.4);
  // stone is denser
  assert.ok(S.tileKgPerM2(10, 2.7) > S.tileKgPerM2(10, 2.3));
  assert.strictEqual(S.tileKgPerM2(0, 2.3), 0);
});

test("wall weight check flags a background that can't take the tile", function () {
  // thick heavy tiles on skimmed gypsum (20 kg/m2 limit) should fail
  var r = S.estimate({
    room: { w: 2, l: 2, unit: "m" },
    tile: { w: 300, h: 600, thickness: 12, unit: "mm" },
    gapMm: 3, background: "gypsum"
  });
  assert.ok(r.ok);
  assert.ok(r.weight, "weight block present");
  assert.strictEqual(r.weight.limitKgM2, 20);
  assert.ok(r.weight.totalKgM2 > 20);
  assert.strictEqual(r.weight.ok, false);
});

test("same tiles pass on a stronger background", function () {
  var r = S.estimate({
    room: { w: 2, l: 2, unit: "m" },
    tile: { w: 300, h: 600, thickness: 12, unit: "mm" },
    gapMm: 3, background: "render"
  });
  assert.strictEqual(r.weight.limitKgM2, 50);
  assert.strictEqual(r.weight.ok, true);
  assert.ok(r.weight.headroomKgM2 > 0);
});

test("no wall weight check for a floor or when the background is not set", function () {
  var floor = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, thickness: 8, unit: "mm" }, gapMm: 3, background: "none" });
  assert.strictEqual(floor.weight, null);
  var unset = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, thickness: 8, unit: "mm" }, gapMm: 3 });
  assert.strictEqual(unset.weight, null);
});

test("wall weight needs a tile thickness to work out", function () {
  var r = S.estimate({ room: { w: 2, l: 2, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3, background: "plasterboard" });
  assert.strictEqual(r.weight, null);
});

test("levelling compound comes from the average fill depth", function () {
  var r = S.estimate({
    room: { w: 3, l: 4, unit: "m" },
    tile: { w: 300, h: 300, unit: "mm" },
    gapMm: 3, levelDepthMm: 5
  });
  // 1.6 kg/m2 per mm x 5 mm = 8 kg/m2 over 12 m2 = 96 kg, over 20 kg bags = 5.
  assert.strictEqual(r.levelling.kgPerM2, 8);
  assert.strictEqual(r.levelling.totalKg, 96);
  assert.strictEqual(r.levelling.bags, 5);
});

test("levelling is skipped when no fill depth is given", function () {
  var r = S.estimate({
    room: { w: 3, l: 4, unit: "m" },
    tile: { w: 300, h: 300, unit: "mm" },
    gapMm: 3
  });
  assert.strictEqual(r.levelling, null);
});

test("a deeper pour and a bigger bag change the bag count the right way", function () {
  var base = { room: { w: 3, l: 4, unit: "m" }, tile: { w: 300, h: 300, unit: "mm" }, gapMm: 3 };
  var deep = S.estimate(Object.assign({ levelDepthMm: 10 }, base));
  var shallow = S.estimate(Object.assign({ levelDepthMm: 5 }, base));
  assert.ok(deep.levelling.bags > shallow.levelling.bags, "a deeper pour needs more");
  var bigBag = S.estimate(Object.assign({ levelDepthMm: 10, levelBagKg: 25 }, base));
  assert.ok(bigBag.levelling.bags <= deep.levelling.bags, "a bigger bag needs no more bags");
});
