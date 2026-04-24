import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreSite, tierFor, tierLabel } from "../lib/scoring";

const baseInput = {
  substationMiles: null as number | null,
  transmissionMiles: null as number | null,
  highestVoltageKv: null as number | null,
  acres: null as number | null,
  pricePerAcre: null as number | null,
  zoning: null as string | null,
  nearestPeeringMiles: null as number | null,
  queueDensityMw: 0,
  queueStatus: undefined,
  knowFlood: false,
  knowZoning: false,
  knowFiber: false,
  hasBrokerContact: false
} as const;

test("empty input scores 0 power and 0 queue", () => {
  const b = scoreSite({ ...baseInput });
  assert.equal(b.power.points, 0);
  assert.equal(b.power.substationProximity.points, 0);
  assert.equal(b.power.transmissionProximity.points, 0);
  assert.equal(b.power.voltage.points, 0);
});

test("ideal power inputs max out the 40-pt power section", () => {
  const b = scoreSite({
    ...baseInput,
    substationMiles: 0.5,
    transmissionMiles: 0.5,
    highestVoltageKv: 500
  });
  assert.equal(b.power.substationProximity.points, 15);
  assert.equal(b.power.transmissionProximity.points, 10);
  assert.equal(b.power.voltage.points, 15);
  assert.equal(b.power.points, 40);
});

test("voltage ladder steps correctly", () => {
  const cases: [number, number][] = [
    [69, 3],
    [138, 6],
    [230, 9],
    [345, 12],
    [500, 15],
    [765, 15] // anything over 500 still saturates at 15
  ];
  for (const [kv, pts] of cases) {
    const b = scoreSite({ ...baseInput, highestVoltageKv: kv });
    assert.equal(b.power.voltage.points, pts, `kv=${kv}`);
  }
});

test("acres ladder", () => {
  assert.equal(scoreSite({ ...baseInput, acres: 24 }).land.acres.points, 0);
  assert.equal(scoreSite({ ...baseInput, acres: 25 }).land.acres.points, 2);
  assert.equal(scoreSite({ ...baseInput, acres: 75 }).land.acres.points, 5);
  assert.equal(scoreSite({ ...baseInput, acres: 150 }).land.acres.points, 8);
  assert.equal(scoreSite({ ...baseInput, acres: 300 }).land.acres.points, 10);
});

test("zoning recognizes industrial / agricultural / commercial", () => {
  assert.equal(scoreSite({ ...baseInput, zoning: "M2 Heavy Industrial" }).land.zoningFit.points, 5);
  assert.equal(scoreSite({ ...baseInput, zoning: "Agricultural" }).land.zoningFit.points, 3);
  assert.equal(scoreSite({ ...baseInput, zoning: "Commercial" }).land.zoningFit.points, 2);
  assert.equal(scoreSite({ ...baseInput, zoning: null }).land.zoningFit.points, 0);
});

test("risk deducts when knowledge flags are missing", () => {
  const noKnowledge = scoreSite({ ...baseInput, acres: 200 });
  // -5 unknown flood, -3 unknown zoning, -3 unknown fiber, -2 no broker
  assert.equal(noKnowledge.risk.points, 15 - 5 - 3 - 3 - 2);
  assert.equal(noKnowledge.risk.deductions.length, 4);

  const allKnown = scoreSite({
    ...baseInput,
    acres: 200,
    zoning: "M1",
    knowFlood: true,
    knowZoning: true,
    knowFiber: true,
    hasBrokerContact: true
  });
  assert.equal(allKnown.risk.points, 15);
  assert.equal(allKnown.risk.deductions.length, 0);
});

test("queue: cleared > active-moving > congested > frozen", () => {
  const cleared = scoreSite({ ...baseInput, queueDensityMw: 100, queueStatus: "cleared" });
  const moving = scoreSite({ ...baseInput, queueDensityMw: 100, queueStatus: "active-moving" });
  const congested = scoreSite({ ...baseInput, queueDensityMw: 100, queueStatus: "congested" });
  const frozen = scoreSite({ ...baseInput, queueDensityMw: 100, queueStatus: "frozen" });
  assert.equal(cleared.queue.points, 10);
  assert.equal(moving.queue.points, 5);
  assert.equal(congested.queue.points, 0);
  assert.equal(frozen.queue.points, -5);
});

test("tier ladder + labels", () => {
  assert.equal(tierFor(20), 0);
  assert.equal(tierFor(40), 1);
  assert.equal(tierFor(55), 2);
  assert.equal(tierFor(70), 3);
  assert.equal(tierFor(80), 4);
  assert.equal(tierFor(95), 5);
  assert.equal(tierLabel(0), "Not suitable");
  assert.equal(tierLabel(5), "300 MW+ candidate");
});

test("a fully-loaded site approaches 100", () => {
  const b = scoreSite({
    substationMiles: 0.5,
    transmissionMiles: 0.5,
    highestVoltageKv: 500,
    acres: 350,
    pricePerAcre: 20_000,
    zoning: "M2 Heavy Industrial",
    nearestPeeringMiles: 5,
    queueDensityMw: 50,
    queueStatus: "cleared",
    knowFlood: true,
    knowZoning: true,
    knowFiber: true,
    hasBrokerContact: true
  });
  // Power 40 + Network 15 + Land 20 + Risk 15 + Queue 10 = 100
  assert.equal(b.total, 100);
  assert.equal(b.tier, 5);
  assert.equal(b.confidence, "high");
});

test("total never exceeds 100 or drops below 0", () => {
  const b = scoreSite({ ...baseInput, queueStatus: "frozen" });
  assert.ok(b.total >= 0 && b.total <= 100);
});
