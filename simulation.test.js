import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, insideArena, xpRequired, GOD_LEVELS } from './simulation.js';

function playing() {
  const game = new Game(() => 0.5);
  for (let i = 0; i < 75; i++) game.update(1 / 60);
  return game;
}
function advance(game, seconds, input) {
  for (let i = 0; i < Math.round(seconds * 60); i++) game.update(1 / 60, input);
}

test('manual fire requires a click and respects cooldown', () => {
  const g = playing();
  advance(g, 1);
  assert.equal(g.shots.length, 0);
  g.aimAt(100, 0);
  assert.equal(g.fire(), true);
  assert.equal(g.fire(), false);
  assert.equal(g.shots.length, 1);
  assert.ok(g.shots[0].dx > 0.99);
});
test('holding the left button repeats shots until released', () => {
  const g = playing();
  g.enemies = [];
  g.setView({ left: -5000, right: 5000, top: -5000, bottom: 5000 });
  for (let i = 0; i < 70; i++) g.update(1 / 60, { x: 0, y: 0 }, true);
  assert.equal(g.shots.length, 3);
  const count = g.shots.length;
  advance(g, 0.1);
  assert.equal(g.shots.length, count);
});
test('rare and elite enemies drop more XP than ordinary enemies', () => {
  const g = playing();
  g.enemies = [];
  g.spawn(false, 0, true);
  g.spawn(true, 1, true);
  g.makeElite(g.spawn(true, 2, true));
  g.damageEnemy(g.enemies[0], 100);
  g.damageEnemy(g.enemies[1], 100);
  g.damageEnemy(g.enemies[2], 200);
  assert.deepEqual(g.gems.map(gem => gem.value), [2, 5, 12]);
});
test('shots disappear beyond the visible area', () => {
  const g = playing();
  g.enemies = [];
  g.setView({ left: -50, right: 50, top: -50, bottom: 50 });
  g.aimAt(100, 0); g.fire();
  advance(g, 0.2);
  assert.equal(g.shots.length, 0);
});
test('movement stays inside the oval arena', () => {
  const g = playing();
  g.enemies = [];
  g.player.x = 1640;
  advance(g, 0.5, { x: 1, y: 0 });
  assert.ok(insideArena(g.player));
});
test('player starts faster and sturdier with a readable opening spawn pace', () => {
  const g = playing();
  g.enemies = [];
  assert.equal(g.player.speed, 150);
  assert.equal(g.player.health, 120);
  g.update(1.91);
  assert.equal(g.enemies.length, 2);
});
test('capture pauses and unlocks an optional automatic attack', () => {
  const g = playing();
  g.enemies = [];
  g.player.x = g.zone.x; g.player.y = g.zone.y;
  advance(g, 3.1);
  assert.equal(g.mode, 'choice');
  assert.equal(g.shots.length, 0);
  g.choose('auto');
  assert.equal(g.player.autoRank, 1);
  g.spawn(false, 0, true);
  g.enemies[0].x = g.player.x + 200;
  g.enemies[0].y = g.player.y;
  advance(g, 0.1);
  assert.ok(g.shots.some(s => s.auto));
});
test('XP queues choices and unlocks a divine power at its milestone', () => {
  const g = playing();
  g.gainXp(60);
  advance(g, 0.02);
  assert.equal(g.mode, 'choice');
  let fifth = false;
  while (g.mode === 'choice') {
    if (g.choice.level === 5) {
      fifth = true;
      assert.ok(g.choice.options.some(o => o.id === 'unlock:Zeus'));
      g.choose('unlock:Zeus');
    } else g.choose('damage');
  }
  assert.ok(fifth);
  assert.ok(g.player.god);
});

test('XP requirements grow every level', () => {
  assert.equal(xpRequired(1), 5);
  for (let level = 2; level < 50; level++) assert.ok(xpRequired(level) > xpRequired(level - 1));
  const g = playing();
  g.gainXp(5);
  assert.equal(g.player.level, 2);
  assert.equal(g.player.nextXp, xpRequired(2));
});
test('small and large hordes arrive at one and two minutes', () => {
  const g = playing();
  g.enemies = [];
  g.time = 59.99;
  g.update(0.02);
  assert.equal(g.enemies.length, 10);
  g.time = 119.99;
  g.update(0.02);
  assert.equal(g.enemies.length, 28);
  assert.equal(g.nextHorde, 180);
});
test('each god offers upgrades only at its own level interval', () => {
  for (const [god, interval] of Object.entries(GOD_LEVELS)) {
    const g = playing();
    g.setGod(god);
    for (let level = 2; level <= 15; level++) {
      g.openChoice('level', level);
      const powers = g.choice.options.filter(o => /^(zeus|artemis|poseidon)/.test(o.id));
      assert.equal(powers.length > 0, level % interval === 0, god + ' level ' + level);
    }
  }
});
test('Zeus lightning deals half damage and bounces after 0.3 seconds', () => {
  const g = playing();
  g.enemies = []; g.setGod('Zeus');
  const a = g.spawn(false, 0, true), b = g.spawn(false, 1, true);
  Object.assign(a, { x: 100, y: 0 }); Object.assign(b, { x: 160, y: 0 });
  g.aimAt(200, 0); g.fire();
  assert.equal(a.health, 27); assert.equal(b.health, 36);
  g.update(0.29);
  assert.equal(b.health, 36);
  g.update(0.02);
  assert.equal(b.health, 27);
});
test('rare Zeus and Artemis upgrades replace their regular offer', () => {
  const g = playing();
  g.random = () => 0.05;
  g.setGod('Zeus'); g.openChoice('level', 5);
  assert.ok(g.choice.options.some(o => o.id === 'zeusBolts'));
  g.choose('zeusBolts'); g.openChoice('level', 10);
  assert.ok(g.choice.options.some(o => o.id === 'zeusBounce'));
  g.setGod('Artemis'); g.openChoice('level', 2);
  assert.ok(g.choice.options.some(o => o.id === 'artemisBounce'));
});
test('Artemis pierces once per enemy and Poseidon pushes without disappearing', () => {
  const g = playing();
  g.enemies = []; g.setGod('Artemis');
  const a = g.spawn(false, 0, true);
  const s = { kind: 'Artemis', damage: 18, hit: new Set(), dx: 1, dy: 0 };
  assert.equal(g.hitShot(s, a), false);
  assert.ok(s.hit.has(a.id));
  g.setGod('Poseidon');
  const b = g.spawn(false, 1, true);
  assert.equal(g.hitShot({ kind: 'Poseidon', damage: 18, hit: new Set(), dx: 1, dy: 0 }, b), false);
  assert.ok(b.pushX > 0);
});
test('dash has a three-second cooldown and ignores damage during movement', () => {
  const g = playing(); g.enemies = [];
  const x = g.player.x;
  g.aimAt(100, 0);
  assert.equal(g.dash(), true); assert.equal(g.dash(), false);
  assert.equal(g.hurtPlayer(20, { x: 10, y: 0 }), false);
  advance(g, 0.2);
  assert.ok(g.player.x > x + 120);
  assert.equal(g.hurtPlayer(20, { x: 10, y: 0 }), true);
  assert.equal(g.dash(), false);
  advance(g, 2.9);
  assert.equal(g.dash(), true);
});
test('dash is a longer burst for escaping a surrounding pack', () => {
  const g = playing();
  g.enemies = [];
  g.player.facing = 0;
  assert.equal(g.dash(), true);
  g.update(0.18);
  assert.ok(g.player.x >= 160);
});
test('waves accelerate enemies and switch to rare-only spawning', () => {
  const g = playing();
  g.spawnHorde(false);
  assert.equal(g.enemySpeedScale, 1.05);
  assert.ok(g.rareChance() > 0 && g.rareChance() < 1);
  g.spawnHorde(true);
  assert.ok(Math.abs(g.enemySpeedScale - 1.155) < 1e-9);
  assert.equal(g.rareChance(), 1);
  assert.ok(g.enemies.some(e => e.elite));
});
test('five-minute boss summons minions and fires at the player', () => {
  const g = playing();
  g.enemies = [];
  g.time = 299.99; g.nextHorde = 360;
  g.update(0.02);
  const boss = g.enemies.find(e => e.boss);
  assert.ok(boss);
  assert.equal(g.enemies.filter(e => e.minion).length, 6);
  boss.summonTimer = 0.01; boss.shotTimer = 0.01;
  g.update(0.02);
  assert.equal(g.enemies.filter(e => e.minion).length, 10);
  assert.equal(g.hostileShots.length, 1);
  const hp = g.player.health;
  g.hostileShots = [{ x: g.player.x - 10, y: g.player.y, dx: 1, dy: 0, age: 0 }];
  g.update(0.02);
  assert.ok(g.player.health < hp);
  g.damageEnemy(boss, 10000);
  assert.equal(g.gems.at(-1).value, 50);
});
test('enemy death drops XP and rare enemies appear on schedule', () => {
  const g = playing();
  g.enemies = [];
  g.spawn(false, 0, true);
  g.damageEnemy(g.enemies[0], 100);
  assert.equal(g.gems.length, 1);
  g.player.x = g.gems[0].x; g.player.y = g.gems[0].y;
  g.rareTimer = 29.99;
  advance(g, 0.05);
  assert.equal(g.player.xp, 2);
  assert.ok(g.enemies.some(e => e.rare));
});
test('enemies approach from multiple sides and death can be reset', () => {
  const g = playing();
  advance(g, 3);
  const sides = new Set(g.enemies.map(e => Math.floor((Math.atan2(e.y - g.player.y, e.x - g.player.x) + Math.PI) / (Math.PI / 2))));
  assert.ok(sides.size >= 3);
  g.enemies = [];
  g.spawn(false, 0, true);
  Object.assign(g.enemies[0], { x: 0, y: 0 });
  g.player.health = 1;
  advance(g, 0.02);
  assert.equal(g.mode, 'dead');
  g.reset();
  assert.equal(g.mode, 'intro');
  assert.equal(g.player.health, 120);
});
