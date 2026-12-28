// Run with node --import tsx --test scripts/*.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Patrol } from '../src/game/chase.ts';
import { InputController } from '../src/game/input.ts';
import { makeControls } from '../src/game/pcg/solver.ts';
import { generateLevel } from '../src/game/pcg/generate.ts';
import { SimWorld } from '../src/game/sim/world.ts';
import { createRunnerConfig, createRunnerState, stepRunner } from '../src/game/sim/runner.ts';

for (const [move, change] of Object.entries({
  stay: {}, switch: { x: 2.4 }, jump: { y: 1.8 }, slide: { slideT: 0.3 }, burst: { dashT: 0.2 }
})) {
  test('drone intercept — ' + move, () => {
    const patrol = new Patrol();
    const runner = createRunnerState(createRunnerConfig(12));
    for (let i = 0; i < 359; i++) assert.equal(patrol.step(runner), null);
    assert.equal(patrol.step(runner), 'warning');
    Object.assign(runner, change);
    for (let i = 0; i < 89; i++) assert.equal(patrol.step(runner), null);
    assert.equal(patrol.target, 0);
    assert.equal(patrol.step(runner), move === 'stay' ? 'tag' : 'evade');
    for (let i = 0; i < 32; i++) assert.equal(patrol.step(runner), null);
    assert.equal(patrol.attacker, 1);
    assert.equal(patrol.dive, 0);
  });
}

function controller(t) {
  globalThis.window = new EventTarget();
  const surface = new EventTarget();
  const input = new InputController(surface, { playing: () => true, sideView: () => false, lookBack() {} });
  t.after(() => {
    input.dispose();
    delete globalThis.window;
  });
  return { input, surface };
}

test('two taps between frames spend two jumps and landing recharges both', (t) => {
  const { input } = controller(t);
  const world = new SimWorld(generateLevel(1).chunks);
  const config = createRunnerConfig(12);
  const runner = createRunnerState(config);
  const events = [];
  input.jump();
  input.jump();
  for (let i = 0; i < 90; i++) {
    stepRunner(runner, input.sample(makeControls()), world, config, events);
    if (i === 0) assert.equal(runner.jumpsLeft, 1);
    if (i === 10) assert.equal(runner.jumpsLeft, 0);
  }
  assert.deepEqual(events.map(e => e.type), ['jump', 'doubleJump', 'land']);
  assert.equal(runner.jumpsLeft, 2);
});

test('clearing input discards queued jumps and touch hold', (t) => {
  const { input } = controller(t);
  input.jump();
  input.jump();
  input.clear();
  for (let i = 0; i < 12; i++) assert.deepEqual(input.sample(makeControls()), makeControls());
});

test('a fast lane flick survives one sample and cancelled touches do nothing', (t) => {
  const { input, surface } = controller(t);
  function pointer(type, clientX) {
    const target = type === 'pointerdown' ? surface : window;
    target.dispatchEvent(Object.assign(new Event(type), { button: 0, pointerType: 'touch', pointerId: 1, clientX, clientY: 100 }));
  }
  pointer('pointerdown', 10);
  pointer('pointermove', 80);
  pointer('pointerup', 80);
  assert.equal(input.sample(makeControls()).steer, 1);
  assert.deepEqual(input.sample(makeControls()), makeControls());
  pointer('pointerdown', 10);
  pointer('pointercancel', 10);
  assert.deepEqual(input.sample(makeControls()), makeControls());
});
