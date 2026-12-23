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
  g.random = () => 0.99;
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
    } else {
      const regular = g.choice.options.find(option => !option.divine) || g.choice.options[0];
      g.choose(regular.id);
    }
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
test('each level offers three random choices and highlights divine upgrades', () => {
  const g = playing();
  g.setGod('Artemis');
  g.random = () => 0.5;
  g.openChoice('level', 2);
  assert.equal(g.choice.options.length, 3);
  const divine = g.choice.options.find(option => option.divine);
  assert.equal(divine.id, 'artemisSpeed');
  assert.equal(divine.divine, true);
  g.openChoice('level', 3);
  assert.equal(g.choice.options.length, 3);
  assert.equal(g.choice.options.filter(option => option.divine).length, 0);
});
test('regular upgrade values use three named sizes and repeat history raises the small size odds', () => {
  const g = playing();
  g.random = () => 0.55;
  const first = g.rollUpgrade({ id: 'damage', title: 'Сила', baseDetail: 'Збільшити шкоду' });
  assert.equal(first.amount, 3);
  assert.equal(first.quality, 'норм так');
  g.player.upgradeHistory.damage = [10, 0, 0];
  const repeated = g.rollUpgrade({ id: 'damage', title: 'Сила', baseDetail: 'Збільшити шкоду' });
  assert.equal(repeated.amount, 2);
  assert.equal(repeated.quality, 'чутка');
});
test('XP magnet pulls gems into pickup range and capture speed shortens circle time', () => {
  const g = playing();
  g.enemies = [];
  g.gems = [{ x: 60, y: 0, value: 2, phase: 0 }];
  advance(g, 0.6);
  assert.equal(g.gems.length, 0);
  assert.equal(g.player.xp, 2);
  g.mode = 'choice';
  g.choice = { type: 'level', level: 2, options: [{ id: 'pickup', amount: 25, qualityIndex: 1 }] };
  g.choose('pickup');
  assert.equal(g.player.captureRate, 1.25);
  g.player.x = g.zone.x; g.player.y = g.zone.y; g.player.vx = g.player.vy = 0;
  advance(g, 2.4);
  assert.equal(g.mode, 'choice');
  assert.equal(g.choice.type, 'capture');
});
test('a magnetized gem quickly accelerates and catches a moving player', () => {
  const g = playing();
  g.enemies = [];
  g.gems = [{ x: -60, y: 0, value: 2, phase: 0 }];
  advance(g, 0.1, { x: 1, y: 0 });
  assert.ok(g.gems[0].pullSpeed > 200 && g.gems[0].pullSpeed < 600);
  advance(g, 0.7, { x: 1, y: 0 });
  assert.equal(g.gems.length, 0);
  assert.equal(g.player.xp, 2);
});
test('damage upgrades apply the rolled value and record the selected quality', () => {
  const g = playing();
  g.mode = 'choice';
  g.choice = { type: 'level', level: 2, options: [{ id: 'damage', amount: 4, qualityIndex: 2 }] };
  g.choose('damage');
  assert.equal(g.player.damage, 22);
  assert.deepEqual(g.player.upgradeHistory.damage, [0, 0, 1]);
  assert.ok(g.soundEvents.includes('choose'));
});
test('regeneration upgrade heals continuously at one third the former rate', () => {
  const g = playing();
  g.player.health = 100;
  g.mode = 'choice';
  g.choice = { type: 'level', level: 2, options: [{ id: 'regen', amount: 0.25, qualityIndex: 1 }] };
  g.choose('regen');
  advance(g, 1);
  assert.equal(g.player.regen, 0.25);
  assert.ok(g.player.health >= 100.24 && g.player.health <= 100.26);
});
test('dash cooldown upgrades reduce the base recharge by the rolled seconds', () => {
  const g = playing();
  g.mode = 'choice';
  g.choice = { type: 'level', level: 2, options: [{ id: 'dashCooldown', amount: 0.4, qualityIndex: 2 }] };
  g.choose('dashCooldown');
  assert.equal(g.player.dashCooldownBase, 2.6);
  assert.ok(g.dash());
  assert.equal(g.player.dashCooldown, 2.6);
});
test('Artemis shots charge three times longer and deal triple damage with a wider bolt', () => {
  const g = playing();
  g.enemies = [];
  g.setGod('Artemis'); g.aimAt(100, 0);
  assert.ok(g.fire());
  assert.equal(g.shots[0].damage, 54);
  assert.equal(g.shots[0].radius, 10);
  assert.ok(Math.abs(g.shots[0].speed - 520 / 3) < 0.001);
  assert.equal(g.player.cooldown, 1.5);
  advance(g, 0.7);
  assert.ok(g.player.charge > 0.4 && g.player.charge < 0.6);
});
test('refusing a blessing boosts later upgrades and schedules that god’s arena hazards', () => {
  const g = playing();
  g.enemies = [];
  g.zone.god = 'Zeus';
  g.openChoice('capture', 0, g.zone);
  assert.equal(g.choice.options.length, 4);
  g.choose('refuseBlessing:Zeus');
  assert.equal(g.player.upgradeBoost, 1.3);
  assert.equal(g.player.cursedBlessings[0].god, 'Zeus');
  g.mode = 'choice';
  g.choice = { type: 'level', level: 2, options: [{ id: 'damage', amount: 3, qualityIndex: 1 }] };
  g.choose('damage');
  assert.equal(g.player.damage, 22);
  g.player.cursedBlessings[0].nextAt = g.time;
  g.update(0.02);
  assert.equal(g.hostileShots.at(-1).type, 'divine');
  assert.equal(g.hostileShots.at(-1).god, 'Zeus');
  assert.equal(g.hostileShots.at(-1).damage, 36);
  g.openChoice('capture', 0, { god: 'Artemis' });
  assert.equal(g.choice.options.length, 3);
  assert.ok(g.choice.options.every(option => !option.divine && !option.id.startsWith('refuseBlessing:')));
  g.openChoice('level', 5);
  assert.ok(g.choice.options.every(option => !option.divine && !/^(unlock:|zeus|artemis|poseidon)/.test(option.id)));
  g.openChoice('duet', 0, { god: 'Poseidon' });
  assert.ok(g.choice.options.every(option => !option.divine && !option.id.startsWith('duet:')));
});
test('small and large hordes arrive at one and two minutes', () => {
  const g = playing();
  g.enemies = [];
  g.time = 59.99;
  g.update(0.02);
  assert.equal(g.enemies.length, 30);
  g.time = 119.99;
  g.update(0.02);
  assert.equal(g.enemies.length, 48);
  assert.equal(g.nextHorde, 180);
});
test('regular enemy groups gain one spawn every 30 seconds, including rare-only time', () => {
  const atStart = playing(); atStart.enemies = []; atStart.time = 29.99; atStart.spawnTimer = 1.9;
  atStart.update(0.02);
  assert.equal(atStart.enemies.length, 3);
  const later = playing(); later.enemies = []; later.time = 89.99; later.nextHorde = 120;
  later.spawnTimer = 1.9; later.rareOnly = true;
  later.update(0.02);
  assert.equal(later.enemies.length, 5);
  assert.ok(later.enemies.every(enemy => enemy.rare));
});
test('each god offers upgrades only at its own level interval', () => {
  for (const [god, interval] of Object.entries(GOD_LEVELS)) {
    const g = playing();
    g.setGod(god);
    for (let level = 2; level <= 15; level++) {
      g.openChoice('level', level);
      const powers = g.choice.options.filter(o => /^(zeus|artemis|poseidon|heracles)/.test(o.id));
      assert.equal(powers.length > 0, level % interval === 0, god + ' level ' + level);
    }
  }
});
test('minute items use rising spawn odds before the boss and only one can be carried', () => {
  const g = playing();
  g.random = () => 0.4;
  assert.equal(g.spawnMinuteItem(1), false);
  assert.equal(g.spawnMinuteItem(2), true);
  assert.equal(g.items.length, 1);
  const item = g.items[0];
  Object.assign(item, { x: g.player.x, y: g.player.y, type: 'food' });
  g.updateItems(0.02);
  assert.equal(g.player.item.type, 'food');
  assert.equal(g.spawnMinuteItem(3), true);
  Object.assign(g.items[0], { x: g.player.x, y: g.player.y });
  g.updateItems(0.02);
  assert.equal(g.items.length, 1);
  assert.match(g.notice, /вже є предмет/);
  g.player.item = null;
  assert.equal(g.spawnMinuteItem(5), true);
  assert.equal(g.items.length, 2);
});
test('jump item captures while standing, then grants a slow invulnerable AoE leap', () => {
  const g = playing(); g.enemies = [];
  g.items = [{ type: 'jump', x: g.player.x, y: g.player.y, progress: 0, notifyCooldown: 0 }];
  g.updateItems(1.5);
  assert.equal(g.player.item.type, 'jump');
  g.aimAt(100, 0);
  assert.equal(g.useItem(), true);
  assert.equal(g.hurtPlayer(20, { x: g.player.x + 1, y: g.player.y }), false);
  const x = g.player.x;
  advance(g, 0.6);
  assert.ok(g.player.x > x + 100);
  assert.ok(g.player.jumpHeight > 200);
  advance(g, 0.7);
  assert.equal(g.player.jump, null);
  assert.equal(g.player.item, null);
});
test('sniper charge locks movement for three seconds and fires a piercing empowered shot', () => {
  const g = playing(); g.enemies = [];
  g.player.item = { type: 'sniper' };
  g.setGod('Artemis'); g.aimAt(100, 0);
  assert.equal(g.useItem(), true);
  const x = g.player.x;
  advance(g, 2.9, { x: 1, y: 0 });
  assert.equal(g.player.x, x);
  assert.ok(g.player.sniperCharge);
  advance(g, 0.2, { x: 1, y: 0 });
  assert.equal(g.player.item, null);
  assert.equal(g.shots.length, 1);
  assert.equal(g.shots[0].damage, g.player.damage * 30);
  assert.equal(g.shots[0].radius, 30);
  assert.equal(g.shots[0].pierce, true);
});
test('sniper barrier repels enemies, blocks hits, and destroys incoming shots', () => {
  const g = playing(); g.enemies = [];
  g.player.item = { type: 'sniper' }; g.useItem();
  const enemy = g.spawn(false, 0, true); Object.assign(enemy, { x: 30, y: 0, speed: 0 });
  g.hostileShots = [{ type: 'shot', x: -80, y: 0, dx: 1, dy: 0, age: 0, speed: 500, damage: 10 }];
  g.update(0.1);
  assert.ok(Math.hypot(enemy.x - g.player.x, enemy.y - g.player.y) >= enemy.radius + 47);
  assert.equal(g.hostileShots.length, 0);
  assert.equal(g.hurtPlayer(20, { x: 10, y: 0 }), false);
});
test('magnet collects every gem and queues every level choice without resuming', () => {
  const g = playing();
  g.player.item = { type: 'magnet' };
  g.gems = Array.from({ length: 20 }, (_, i) => ({ x: i, y: 0, value: 20 }));
  assert.equal(g.useItem(), true);
  assert.equal(g.gems.length, 0);
  assert.equal(g.mode, 'choice');
  assert.equal(g.choice.level, 2);
  const queued = g.pendingLevels.length;
  assert.ok(queued > 1);
  let offers = 1;
  while (g.mode === 'choice') {
    g.choose(g.choice.options[0].id);
    if (g.mode === 'choice') offers++;
  }
  assert.equal(offers, queued + 1);
  assert.equal(g.player.item, null);
});
test('first Artemis upgrade fires three immediate normal-damage arrows', () => {
  const g = playing(); g.enemies = []; g.setGod('Artemis');
  g.mode = 'choice'; g.choice = { type: 'level', options: [{ id: 'artemisSpeed', divine: true }] };
  g.choose('artemisSpeed');
  assert.equal(g.player.artemisVolley, true);
  assert.equal(g.fire(), true);
  assert.equal(g.shots.length, 3);
  assert.ok(g.shots.every(shot => shot.damage === g.player.damage));
  assert.equal(g.player.cooldown, g.player.interval);
});
test('Poseidon waves last longer after depth upgrades and duet ricochets at route end', () => {
  const g = playing(); g.enemies = []; g.setGod('Poseidon'); g.setDuet('Artemis');
  g.player.poseidonDuration = 0.4;
  g.mode = 'choice'; g.choice = { type: 'level', options: [{ id: 'poseidonSlow', divine: true }] };
  g.choose('poseidonSlow');
  assert.equal(g.player.poseidonDuration, 0.41600000000000004);
  g.makeShot({ x: 1, y: 0 });
  const wave = g.shots[0];
  advance(g, 0.42);
  assert.equal(wave.bounced, true);
  assert.ok(wave.dx < 0);
  assert.equal(wave.routeDuration, g.player.poseidonDuration * 0.5);
  advance(g, wave.routeDuration + 0.05);
  assert.ok(!g.shots.includes(wave));
});
test('Poseidon waves do not pull enemies from behind the hero into the wave', () => {
  const g = playing(); g.enemies = []; g.setGod('Poseidon');
  const behind = g.spawn(false, 0, true), ahead = g.spawn(false, 0, true);
  Object.assign(behind, { x: -22, y: 0, speed: 0 });
  Object.assign(ahead, { x: 50, y: 0, speed: 0 });
  g.makeShot({ x: 1, y: 0 });
  g.update(0.05);
  assert.equal(behind.health, behind.maxHealth);
  assert.ok(ahead.health < ahead.maxHealth);
});
test('food heals a randomized 20 to 50 percent and Heracles punches quickly with vampirism', () => {
  const g = playing();
  g.player.health = 50; g.player.item = { type: 'food', healPercent: 0.35 };
  g.useItem();
  assert.equal(g.player.health, 92);
  g.enemies = []; g.setGod('Heracles'); g.player.health = 60;
  const target = g.spawn(false, 0, true); Object.assign(target, { x: 80, y: 0 });
  g.player.vampirism = 1;
  g.fire();
  assert.equal(g.shots[0].damage, g.player.damage * 2);
  assert.equal(g.shots[0].radius, 12);
  assert.equal(g.shots[0].range, 115);
  g.hitShot(g.shots[0], target);
  assert.equal(g.player.health, 60.36);
  assert.ok(g.player.cooldown <= g.player.interval * 0.5);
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
test('three god duets add electric, push, and bounce effects while keeping the main god', () => {
  const g = playing(); g.enemies = [];
  const a = g.spawn(false, 0, true), b = g.spawn(false, 1, true);
  Object.assign(a, { x: 0, y: 0 }); Object.assign(b, { x: 25, y: 0 });
  g.setGod('Poseidon'); g.setDuet('Zeus');
  g.hitShot({ kind: 'Poseidon', damage: 18, dx: 1, dy: 0, hit: new Set() }, a);
  g.spreadPushes();
  assert.equal(g.player.god, 'Poseidon'); assert.equal(g.player.duet, 'Zeus');
  assert.equal(b.health, 33);

  const h = playing(); h.enemies = [];
  const first = h.spawn(false, 0, true), second = h.spawn(false, 1, true);
  Object.assign(first, { x: 0, y: 0 }); Object.assign(second, { x: 100, y: 0 });
  h.setGod('Artemis'); h.setDuet('Zeus');
  h.hitShot({ kind: 'Artemis', damage: 18, dx: 1, dy: 0, hit: new Set() }, first);
  assert.equal(second.health, 33);

  const k = playing(); k.enemies = [];
  const target = k.spawn(false, 0, true); Object.assign(target, { x: 0, y: 0 });
  k.setGod('Artemis'); k.setDuet('Poseidon');
  k.hitShot({ kind: 'Artemis', damage: 18, dx: 1, dy: 0, hit: new Set() }, target);
  assert.ok(target.pushX > 0);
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
  assert.ok(g.soundEvents.includes('hurt'));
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
test('scheduled boss summons minions and fires at the player', () => {
  const g = playing();
  g.enemies = [];
  g.time = 299.99; g.nextHorde = 360; g.nextBoss = 300;
  g.update(0.02);
  const boss = g.enemies.find(e => e.boss);
  assert.ok(boss);
  assert.equal(g.enemies.filter(e => e.minion).length, 6);
  boss.summonTimer = 0.01; boss.shotTimer = 0.01;
  g.update(0.02);
  assert.equal(g.enemies.filter(e => e.minion).length, 10);
  assert.equal(g.hostileShots.length, 1);
  assert.equal(g.hostileShots[0].type, 'rocket');
  assert.equal(g.hostileShots[0].speed, 165);
  assert.equal(g.hostileShots[0].damage, 32);
  assert.equal(g.hostileShots[0].trail.length, 1);
  const hp = g.player.health;
  g.hostileShots = [{ x: g.player.x - 10, y: g.player.y, dx: 1, dy: 0, age: 0 }];
  g.update(0.02);
  assert.ok(g.player.health < hp);
  g.damageEnemy(boss, 10000);
  assert.equal(g.gems.at(-1).value, 50);
});
test('bosses arrive every 150 seconds, double after ten minutes, and trigger a one-second haste', () => {
  const g = playing(); g.enemies = [];
  g.time = 599.99; g.nextBoss = 600; g.nextHorde = 1000; g.bossHasteNextAt = 600;
  g.update(0.02);
  const bosses = g.enemies.filter(enemy => enemy.boss);
  assert.equal(bosses.length, 2);
  assert.ok(bosses[1].maxHealth > bosses[0].maxHealth);
  assert.ok(bosses[1].radius > bosses[0].radius);
  assert.equal(g.bossHasteUntil, 601);
  assert.equal(g.nextBoss, 750);
});
test('the first rare enemy fires aimed regular shots', () => {
  const g = playing();
  g.enemies = [];
  const rare = g.spawn(true, 0);
  rare.x = -200; rare.y = 0; rare.shotTimer = 0.01;
  g.update(0.02);
  assert.equal(g.hostileShots.length, 1);
  assert.equal(g.hostileShots[0].type, 'shot');
  assert.equal(g.hostileShots[0].speed, 240);
  assert.ok(g.hostileShots[0].dx > 0.99);
});
test('boss rockets turn gently toward the player and leave an exhaust trail', () => {
  const g = playing();
  g.enemies = [];
  g.player.x = 0; g.player.y = 100;
  const rocket = { type: 'rocket', x: -100, y: 0, dx: 1, dy: 0, age: 0,
    speed: 150, damage: 16, turnRate: 0.7, trail: [] };
  g.hostileShots = [rocket];
  g.update(0.1);
  assert.ok(rocket.dy > 0 && rocket.dy < 0.1);
  assert.equal(rocket.trail.length, 1);
  assert.ok(rocket.x < -80);
});
test('the first defeated boss opens two distant gifts from other gods, only one can be claimed', () => {
  const g = playing(); g.setGod('Poseidon');
  const boss = g.spawnBoss(); g.damageEnemy(boss, 9999);
  const gifts = g.zones.filter(zone => zone.kind === 'duet');
  assert.equal(gifts.length, 2);
  assert.ok(gifts.every(zone => zone.god !== 'Poseidon'));
  assert.ok(Math.hypot(gifts[0].x - gifts[1].x, gifts[0].y - gifts[1].y) > 1000);
  const gift = gifts[0];
  g.enemies = [];
  g.player.x = gift.x; g.player.y = gift.y; g.player.vx = g.player.vy = 0;
  advance(g, 3.1);
  assert.equal(g.choice.type, 'duet');
  assert.equal(g.choice.options.length, 3);
  assert.ok(g.choice.options.some(option => option.id === 'duet:' + gift.god && option.divine));
  g.choose('duet:' + gift.god);
  assert.equal(g.player.god, 'Poseidon'); assert.equal(g.player.duet, gift.god);
  assert.ok(gifts.every(zone => zone.inactive));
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
