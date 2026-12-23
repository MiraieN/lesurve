const TAU = Math.PI * 2;
export const ARENA = { x: 1650, y: 950 };
export const GODS = ['Zeus', 'Artemis', 'Poseidon', 'Heracles'];
export const GOD_COLORS = { Zeus: '#ffd45c', Artemis: '#75ed9e', Poseidon: '#51caff', Heracles: '#f0a354' };
export const GOD_LEVELS = { Zeus: 5, Artemis: 2, Poseidon: 3, Heracles: 2 };
export const DASH_COOLDOWN = 3;
export function xpRequired(level) {
  const n = Math.max(0, level - 1);
  return 5 + 3 * n + n * n;
}
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (x, y) => {
  const length = Math.hypot(x, y);
  return length > 0.0001 ? { x: x / length, y: y / length } : { x: 0, y: 0 };
};
const approach = (x, y, tx, ty, amount) => {
  const d = Math.hypot(tx - x, ty - y);
  const k = d > amount ? amount / d : 1;
  return { x: x + (tx - x) * k, y: y + (ty - y) * k };
};
export function insideArena(p, margin = 0) {
  return (p.x / (ARENA.x - margin)) ** 2 + (p.y / (ARENA.y - margin)) ** 2 <= 1;
}
function constrain(p, margin = 12) {
  const r = Math.sqrt((p.x / (ARENA.x - margin)) ** 2 + (p.y / (ARENA.y - margin)) ** 2);
  if (r > 1) { p.x /= r; p.y /= r; }
}
function segmentHit(a, b, p, radius) {
  const x = b.x - a.x, y = b.y - a.y;
  const t = clamp(((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1), 0, 1);
  return Math.hypot(a.x + x * t - p.x, a.y + y * t - p.y) <= radius;
}

export class Game {
  constructor(random = Math.random) { this.random = random; this.reset(); }
  reset() {
    this.mode = 'intro';
    this.intro = 0;
    this.time = 0;
    this.spawnTimer = 0;
    this.rareTimer = 0;
    this.nextHorde = 60;
    this.nextBoss = 150;
    this.bossCount = 0;
    this.bossHasteNextAt = 600;
    this.bossHasteUntil = 0;
    this.postBossGiftSpawned = false;
    this.postBossGiftUsed = false;
    this.smallWaves = 0;
    this.rareOnly = false;
    this.enemySpeedScale = 1;
    this.nextId = 0;
    this.enemies = [];
    this.shots = [];
    this.hostileShots = [];
    this.events = [];
    this.nextChainId = 0;
    this.gems = [];
    this.items = [];
    this.effects = [];
    this.notice = '';
    this.noticeTime = 0;
    this.soundEvents = [];
    this.choice = null;
    this.pendingLevels = [];
    this.view = { left: -500, right: 500, top: -300, bottom: 300 };
    this.aim = { x: 0, y: -100 };
    this.player = {
      x: 0, y: 0, vx: 0, vy: 0, facing: -Math.PI / 2,
      health: 120, maxHealth: 120, speed: 150, damage: 18, interval: 0.5,
      cooldown: 0, god: '', boon: 0, level: 1, xp: 0, nextXp: 5,
      duet: '', pickupRadius: 70, captureRate: 1, upgradeBoost: 1, refusedBlessing: false, cursedBlessings: [],
      regen: 0,
      upgradeHistory: {},
      slip: 0, invulnerable: 0, autoRank: 0, autoCooldown: 0,
      dashCooldown: 0, dashCooldownBase: DASH_COOLDOWN, dashTime: 0, dashX: 0, dashY: 0, sidePush: 45,
      zeusBounces: 1, zeusBolts: false, artemisSpeed: 520 / 3, artemisBounce: false, artemisVolley: false, charge: 0,
      divineDamageMultiplier: 1,
      poseidonSize: 3, poseidonSpeed: 340, poseidonDuration: 1.2, poseidonTransfers: 2,
      item: null, jump: null, jumpHeight: 0, sniperCharge: null,
      vampirism: 0, heraclesDash: false
    };
    this.zone = { x: 0, y: -145, god: GODS[Math.floor(this.random() * GODS.length)], progress: 0, captured: false };
    this.zone.kind = 'blessing';
    this.zones = [this.zone];
  }
  setView(view) { this.view = view; }
  aimAt(x, y) {
    this.aim = { x, y };
    if (Math.hypot(x - this.player.x, y - this.player.y) > 2)
      this.player.facing = Math.atan2(y - this.player.y, x - this.player.x);
  }
  notify(message) { this.notice = message; this.noticeTime = 3.5; }
  sound(name) { this.soundEvents.push(name); }
  rollUpgrade(option) {
    const variants = {
      damage: [[2, 'чутка'], [3, 'норм так'], [4, 'немало']],
      rate: [[10, 'чутка'], [15, 'норм так'], [20, 'немало']],
      speed: [[7, 'чутка'], [10, 'норм так'], [13, 'немало']],
      health: [[10, 'чутка'], [20, 'норм так'], [30, 'немало']],
      pickup: [[15, 'чутка'], [25, 'норм так'], [35, 'немало']],
      captureRate: [[15, 'чутка'], [25, 'норм так'], [35, 'немало']],
      regen: [[0.17, 'чутка'], [0.25, 'норм так'], [0.33, 'немало']],
      sidePush: [[15, 'чутка'], [30, 'норм так'], [45, 'немало']],
      dashCooldown: [[0.2, 'чутка'], [0.3, 'норм так'], [0.4, 'немало']],
      heraclesVampirism: [[0.3, 'чутка'], [0.6, 'норм так'], [1, 'немало']]
    }[option.id];
    if (!variants) return option;
    const history = this.player.upgradeHistory[option.id] || [0, 0, 0];
    const total = history.reduce((sum, count) => sum + count, 0);
    const weights = [4 + total * 0.3 + Math.max(...history) * 0.55, 3, 1.5];
    const roll = this.random() * weights.reduce((sum, weight) => sum + weight, 0);
    let index = roll < weights[0] ? 0 : roll < weights[0] + weights[1] ? 1 : 2;
    const [amount, quality] = variants[index];
    return { ...option, amount, qualityIndex: index, quality,
      detail: option.baseDetail + ' · ' + quality };
  }
  effect(x, y, color, radius = 22) {
    this.effects.push({ x, y, color, radius, age: 0, duration: 0.4 });
  }
  spawn(rare = false, angle = this.random() * TAU, initial = false) {
    const p = this.player, id = this.nextId++;
    let x, y;
    if (initial) {
      x = Math.cos(angle) * ARENA.x * 0.55;
      y = Math.sin(angle) * ARENA.y * 0.55;
    } else {
      const v = this.view;
      const radius = Math.max(v.right - v.left, v.bottom - v.top) * 0.53 + 45 + this.random() * 100;
      x = p.x + Math.cos(angle) * radius;
      y = p.y + Math.sin(angle) * radius;
      const edge = Math.sqrt((x / (ARENA.x - 22)) ** 2 + (y / (ARENA.y - 22)) ** 2);
      if (edge > 1) { x /= edge; y /= edge; }
    }
    const enemy = {
      id, x, y, vx: 0, vy: 0, pushX: 0, pushY: 0, rare, boss: false, minion: false,
      elite: false, health: rare ? 60 : 36, maxHealth: rare ? 60 : 36, xpValue: rare ? 5 : 2, radius: rare ? 14 : 11,
      speed: rare ? 104 : 88 + this.random() * 15,
      sector: id * 2.3999632297, attack: 0, shotTimer: rare ? 2.5 + this.random() : Infinity
    };
    this.enemies.push(enemy);
    return enemy;
  }
  spawnHorde(large) {
    const count = large ? 18 : 30;
    this.enemySpeedScale *= large ? 1.10 : 1.05;
    this.rareOnly = large;
    if (!large) this.smallWaves++;
    this.makeRoom(count);
    const angle = this.random() * TAU;
    for (let i = 0; i < count; i++) {
      const rare = large || this.random() < this.rareChance();
      const e = this.spawn(rare, angle + i * TAU / count);
      if (large && i === 0) this.makeElite(e);
    }
    this.notify(large ? 'Велика орда наближається!' : 'Мала орда наближається!');
  }
  rareChance() { return this.rareOnly ? 1 : Math.min(0.75, this.smallWaves * 0.12); }
  makeElite(e) {
    Object.assign(e, { rare: true, elite: true, health: 130, maxHealth: 130, xpValue: 12, radius: 22, speed: 108 });
    return e;
  }
  makeRoom(count) {
    const limit = Math.min(160, 70 + Math.floor(this.time / 30) * 10);
    while (this.enemies.length + count > limit) {
      let farthest = -1, farDistance = -1;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (e.boss) continue;
        const v = this.view;
        if (!e.dead && e.x >= v.left - 40 && e.x <= v.right + 40 && e.y >= v.top - 40 && e.y <= v.bottom + 40) continue;
        const d = e.dead ? Infinity : distance(e, this.player);
        if (d > farDistance) { farDistance = d; farthest = i; }
      }
      if (farthest < 0) break;
      this.enemies.splice(farthest, 1);
    }
  }
  spawnBoss() {
    const p = this.player, v = this.view, angle = this.random() * TAU;
    const boss = this.spawn(false, angle);
    boss.x = p.x + Math.cos(angle) * (v.right - v.left) * 0.38;
    boss.y = p.y + Math.sin(angle) * (v.bottom - v.top) * 0.38;
    constrain(boss, 30);
    this.bossCount++;
    const tier = this.bossCount - 1;
    const health = Math.round(850 * Math.pow(1.45, tier));
    Object.assign(boss, { boss: true, radius: 29 * Math.pow(1.12, tier), health,
      maxHealth: health, xpValue: 50 + tier * 10, speed: 78 * Math.pow(1.06, tier),
      summonTimer: 2.5, shotTimer: 2, orbit: this.bossCount % 2 ? 1 : -1 });
    this.summonMinions(boss, 6 + Math.min(8, tier));
    if (this.time >= 600 && this.bossHasteNextAt < this.time) this.bossHasteNextAt = this.time + 10;
    this.sound('boss');
    this.notify('Бос на арені!');
    return boss;
  }
  spawnBlessingHazard(god) {
    const angle = this.random() * TAU;
    const origin = { x: Math.cos(angle) * ARENA.x * 0.97, y: Math.sin(angle) * ARENA.y * 0.97 };
    const aim = unit(this.player.x - origin.x, this.player.y - origin.y);
    this.hostileShots.push({ type: 'divine', god, x: origin.x, y: origin.y, dx: aim.x, dy: aim.y,
      age: 0, speed: 380, damage: 36, radius: 25 });
  }
  spawnMinuteItem(minute) {
    const chance = [0.3, 0.5, 0.7, 1][Math.min(3, minute - 1)] || 0;
    if (minute < 1 || this.random() >= chance) return false;
    const types = ['jump', 'sniper', 'food', 'magnet'];
    const type = types[Math.floor(this.random() * types.length)];
    const angle = this.random() * TAU, radius = 300 + this.random() * 280;
    const item = { type, x: this.player.x + Math.cos(angle) * radius,
      y: this.player.y + Math.sin(angle) * radius, progress: 0, notifyCooldown: 0, phase: this.random() * TAU };
    constrain(item, 40);
    this.items.push(item);
    this.notify('З’явився предмет: ' + this.itemName(type));
    this.sound('gift');
    return true;
  }
  itemName(type) {
    return ({ jump: 'Стрибок у натовп', sniper: 'Снайперський постріл', food: 'Їжа', magnet: 'Магніт досвіду' })[type] || 'Предмет';
  }
  useItem() {
    const p = this.player, item = p.item;
    if (this.mode !== 'playing' || !item || p.jump || p.sniperCharge) return false;
    if (item.type === 'jump') {
      const target = { x: p.x + Math.cos(p.facing) * 380, y: p.y + Math.sin(p.facing) * 380 };
      constrain(target, 40);
      p.jump = { startX: p.x, startY: p.y, targetX: target.x, targetY: target.y, elapsed: 0, duration: 1.25, height: 260 };
      p.item = null;
      p.vx = p.vy = 0;
      this.notify('Стрибок! Напрямок приземлення зафіксовано.');
      this.sound('dash');
      return true;
    }
    if (item.type === 'sniper') {
      p.sniperCharge = { elapsed: 0, duration: 3 };
      p.vx = p.vy = 0;
      this.notify('Заряд пострілу: бар’єр тримає ворогів і снаряди 3 секунди.');
      this.sound('divine');
      return true;
    }
    if (item.type === 'magnet') {
      p.item = null;
      const total = this.gems.reduce((sum, gem) => sum + gem.value, 0);
      this.gems = [];
      if (total > 0) {
        this.gainXp(total);
        this.sound('pickup');
        this.notify('Магніт зібрав увесь досвід: +' + total + ' XP.');
        if (this.pendingLevels.length) this.openChoice('level', this.pendingLevels.shift());
      } else this.notify('Магніт не знайшов досвіду на арені.');
      return true;
    }
    if (item.type === 'food') {
      const healed = Math.min(p.maxHealth - p.health, p.maxHealth * item.healPercent);
      p.health += healed; p.item = null;
      this.notify('Їжа відновила ' + Math.round(healed) + ' здоров’я.');
      this.sound('pickup');
      return true;
    }
    return false;
  }
  healFromDamage(amount) {
    if (this.player.vampirism > 0 && amount > 0)
      this.player.health = Math.min(this.player.maxHealth, this.player.health + amount * this.player.vampirism / 100);
  }
  impactSlam(x, y, radius, damage, source = 'item') {
    const p = this.player, targets = this.enemies.filter(e => !e.dead && distance(e, { x, y }) <= radius)
      .sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }));
    const color = GOD_COLORS[p.god] || '#ffbd6b';
    this.effects.push({ x, y, color, radius, age: 0, duration: 0.55 });
    this.sound('impact');
    const chain = { id: this.nextChainId++, strength: source === 'dash' ? 210 : 420,
      remaining: p.poseidonTransfers, damage: p.damage, electric: p.duet === 'Zeus', visited: new Set() };
    for (const enemy of targets) {
      const finalDamage = damage * ((p.god === 'Zeus' || p.god === 'Poseidon') ? p.divineDamageMultiplier : 1);
      const dealt = Math.min(enemy.health, finalDamage);
      this.damageEnemy(enemy, finalDamage);
      this.healFromDamage(dealt);
      const away = unit(enemy.x - x, enemy.y - y);
      if (p.god === 'Poseidon') this.pushEnemy(enemy, away, chain.strength, chain, 0);
      if (p.god === 'Zeus') {
        this.effects.push({ x, y, endX: enemy.x, endY: enemy.y, color: '#ffe27a', age: 0, duration: 0.25 });
        if (p.zeusBolts) this.events.push({ type: 'bolt', due: this.time + 0.3, x: enemy.x, y: enemy.y,
          damage: Math.max(1, Math.round(p.damage * 0.7)) });
      }
    }
    return targets.length;
  }
  updateItems(dt) {
    const p = this.player;
    this.items = this.items.filter(item => {
      item.notifyCooldown = Math.max(0, item.notifyCooldown - dt);
      const d = distance(item, p);
      if (p.item) {
        if (d < 48 && item.notifyCooldown <= 0) {
          this.notify('У тебе вже є предмет: ' + this.itemName(p.item.type));
          item.notifyCooldown = 2.5;
        }
        return true;
      }
      if (item.type === 'jump') {
        if (d < 66 && Math.hypot(p.vx, p.vy) < 12 && !p.jump && !p.sniperCharge)
          item.progress = Math.min(1.5, item.progress + dt);
        else item.progress = Math.max(0, item.progress - dt * 1.5);
        if (item.progress >= 1.5) {
          p.item = { type: item.type };
          this.notify('Предмет отримано: ' + this.itemName(item.type) + ' · Space');
          this.sound('capture');
          return false;
        }
        return true;
      }
      if (d < 36 && !p.jump && !p.sniperCharge) {
        p.item = item.type === 'food' ? { type: 'food', healPercent: 0.2 + this.random() * 0.3 } : { type: item.type };
        this.notify('Предмет отримано: ' + this.itemName(item.type) + ' · Space');
        this.sound('pickup');
        return false;
      }
      return true;
    });
  }
  summonMinions(boss, count) {
    this.makeRoom(count);
    const angle = this.random() * TAU;
    for (let i = 0; i < count; i++) {
      const a = angle + i * TAU / count;
      const e = this.spawn(false, a);
      e.x = boss.x + Math.cos(a) * 65; e.y = boss.y + Math.sin(a) * 65;
      e.minion = true; e.health = e.maxHealth = 20; e.radius = 8; e.speed = 125; e.xpValue = 1;
      constrain(e, e.radius);
    }
  }
  hurtPlayer(amount, source, knockback = 150) {
    const p = this.player;
    if (p.invulnerable > 0 || p.dashTime > 0 || p.jump || p.sniperCharge || p.health <= 0) return false;
    p.health = Math.max(0, p.health - amount);
    this.sound('hurt');
    p.invulnerable = 0.6;
    const push = unit(p.x - source.x, p.y - source.y);
    p.vx += push.x * knockback; p.vy += push.y * knockback;
    return true;
  }
  dash() {
    const p = this.player;
    if (this.mode !== 'playing' || p.dashCooldown > 0 || p.jump || p.sniperCharge) return false;
    p.dashX = Math.cos(p.facing); p.dashY = Math.sin(p.facing);
    p.dashTime = 0.18; p.dashCooldown = p.dashCooldownBase;
    p.dashSlam = p.heraclesDash;
    p.vx = p.vy = 0;
    this.sound('dash');
    this.effect(p.x, p.y, '#82eaff', 35);
    return true;
  }
  updateBoss(boss, dt) {
    const p = this.player, d = distance(boss, p);
    const toward = unit(p.x - boss.x, p.y - boss.y);
    const radial = d > 320 ? 1 : d < 180 ? -1 : 0;
    const haste = this.time < this.bossHasteUntil ? 1.5 : 1;
    const v = approach(boss.vx, boss.vy,
      toward.x * radial * boss.speed * haste - toward.y * boss.orbit * 48 * haste,
      toward.y * radial * boss.speed * haste + toward.x * boss.orbit * 48 * haste, 240 * haste * dt);
    boss.vx = v.x; boss.vy = v.y;
    boss.x += (boss.vx + boss.pushX) * dt; boss.y += (boss.vy + boss.pushY) * dt;
    boss.pushX *= Math.exp(-7 * dt); boss.pushY *= Math.exp(-7 * dt);
    constrain(boss, boss.radius);
    boss.summonTimer -= dt; boss.shotTimer -= dt;
    if (boss.summonTimer <= 0) { this.summonMinions(boss, 4); boss.summonTimer = 2.5; }
    if (boss.shotTimer <= 0) {
      const aim = unit(p.x - boss.x, p.y - boss.y);
      if (aim.x || aim.y) this.hostileShots.push({ type: 'rocket', x: boss.x, y: boss.y,
        dx: aim.x, dy: aim.y, age: 0, speed: 165, damage: 32, turnRate: 0.7, trail: [] });
      boss.shotTimer = 1.9;
    }
    if (distance(boss, p) < boss.radius + 13) this.hurtPlayer(12, boss);
  }
  fire() {
    const p = this.player;
    if (this.mode !== 'playing' || p.cooldown > 0) return false;
    if (p.god === 'Artemis' && p.artemisVolley) {
      for (const spread of [-0.12, 0, 0.12]) {
        const angle = p.facing + spread;
        this.makeShot({ x: Math.cos(angle), y: Math.sin(angle) });
      }
    } else this.makeShot({ x: Math.cos(p.facing), y: Math.sin(p.facing) });
    this.sound('shoot');
    p.cooldown = p.interval * (p.god === 'Artemis' && !p.artemisVolley ? 3 : p.god === 'Heracles' ? 0.5 : 1);
    p.charge = 0;
    return true;
  }
  makeShot(direction, auto = false, x = this.player.x, y = this.player.y, damage = this.player.damage, canSplit = true, targetId = null, special = {}) {
    const p = this.player;
    const kind = auto ? 'side' : p.god;
    if (kind === 'Zeus') { this.castLightning(direction, x, y, Math.max(1, Math.round(damage / 2))); return; }
    if (kind === 'Artemis') damage *= (p.artemisVolley ? 1 : 3) * p.divineDamageMultiplier;
    else if (kind === 'Poseidon') damage *= p.divineDamageMultiplier;
    else if (kind === 'Heracles') damage *= 2 * p.divineDamageMultiplier;
    this.shots.push({
      x, y, dx: direction.x, dy: direction.y, kind, damage, auto, canSplit,
      speed: kind === 'side' ? 600 : kind === 'Poseidon' ? p.poseidonSpeed : kind === 'Artemis' ? p.artemisSpeed : 520,
      radius: special.radius ?? (kind === 'Poseidon' ? 17 * p.poseidonSize : kind === 'Artemis' ? 10 : kind === 'Heracles' ? 12 : 5),
      range: special.range ?? (kind === 'Heracles' ? 115 : Infinity), travel: 0,
      routeDuration: kind === 'Poseidon' ? p.poseidonDuration : 0, initialSpeed: kind === 'Poseidon' ? p.poseidonSpeed : 0,
      pierce: special.pierce || false, age: 0, hit: new Set(), bounced: false, targetId
    });
  }
  castLightning(direction, x, y, damage) {
    damage = Math.round(damage * this.player.divineDamageMultiplier);
    const range = 450;
    let target = null, nearest = range;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const dx = e.x - x, dy = e.y - y, along = dx * direction.x + dy * direction.y;
      const across = Math.abs(dx * direction.y - dy * direction.x);
      if (along >= 0 && along < nearest && across <= e.radius + 12) { target = e; nearest = along; }
    }
    const end = target || { x: x + direction.x * range, y: y + direction.y * range };
    this.effects.push({ x, y, endX: end.x, endY: end.y, color: '#ffe27a', age: 0, duration: 0.18 });
    if (target) this.lightningTouch(target, damage,
      this.player.zeusBounces + (this.player.duet === 'Artemis' ? 1 : 0), new Set());
  }
  lightningTouch(target, damage, remaining, hit) {
    hit.add(target.id);
    const x = target.x, y = target.y;
    this.damageEnemy(target, damage);
    this.effect(x, y, '#ffe27a', 20);
    if (this.player.zeusBolts) {
      this.effects.push({ x, y, color: '#ffd45c', radius: 55, age: 0, duration: 0.3, telegraph: true });
      this.events.push({ type: 'bolt', due: this.time + 0.3, x, y, damage: Math.max(1, Math.round(damage * 0.7)) });
    }
    if (this.player.duet === 'Poseidon') {
      const direction = unit(target.x - this.player.x, target.y - this.player.y);
      const chain = { id: this.nextChainId++, strength: 120, remaining: 1, damage: this.player.damage,
        electric: true, visited: new Set([target.id]) };
      this.pushEnemy(target, direction, chain.strength, chain, 0);
    }
    if (remaining > 0) this.events.push({ type: 'bounce', due: this.time + 0.3, x, y, damage, remaining, hit });
  }
  updateEvents() {
    const due = this.events.filter(e => e.due <= this.time);
    this.events = this.events.filter(e => e.due > this.time);
    for (const event of due) {
      if (event.type === 'bolt') {
        this.effect(event.x, event.y, '#ffe27a', 55);
        for (const e of this.enemies) if (!e.dead && distance(e, event) <= 55 + e.radius) this.damageEnemy(e, event.damage);
      } else {
        const target = this.enemies.filter(e => !e.dead && !event.hit.has(e.id) && distance(e, event) <= 260)
          .sort((a, b) => distance(a, event) - distance(b, event))[0];
        if (!target) continue;
        this.effects.push({ x: event.x, y: event.y, endX: target.x, endY: target.y, color: '#ffe27a', age: 0, duration: 0.18 });
        this.lightningTouch(target, event.damage, event.remaining - 1, event.hit);
      }
    }
  }
  damageEnemy(enemy, amount) {
    if (enemy.dead) return false;
    const overkill = amount > enemy.health;
    enemy.health -= amount;
    if (enemy.health <= 0) {
      enemy.dead = true;
      this.gems.push({ x: enemy.x, y: enemy.y, value: enemy.xpValue, boss: enemy.boss, phase: this.random() * TAU });
      this.effect(enemy.x, enemy.y, enemy.rare ? '#c887ff' : '#f77972');
      this.sound(enemy.rare || enemy.boss ? 'rare' : 'enemy');
      if (enemy.boss) this.spawnPostBossGifts();
    }
    return overkill;
  }
  hitShot(s, e) {
    s.hit.add(e.id);
    this.sound('hit');
    const dealt = Math.min(e.health, s.damage);
    this.damageEnemy(e, s.damage);
    this.healFromDamage(dealt);
    const color = GOD_COLORS[s.kind] || '#b8fff0';
    this.effect(e.x, e.y, color, 15);
    if (s.kind === 'Artemis') {
      if (this.player.duet === 'Poseidon') {
        const chain = { id: this.nextChainId++, strength: 120, remaining: 1, visited: new Set([e.id]) };
        this.pushEnemy(e, unit(s.dx, s.dy), chain.strength, chain, 0);
      }
      if (this.player.duet === 'Zeus') this.duetLightning(e, Math.max(1, Math.round(s.damage / 6)));
      return false;
    }
    if (s.kind === 'Heracles') {
      if (this.player.duet === 'Zeus') this.duetLightning(e, Math.max(1, Math.round(s.damage / 6)));
      if (this.player.duet === 'Poseidon') {
        const chain = { id: this.nextChainId++, strength: 120, remaining: 1, visited: new Set([e.id]) };
        this.pushEnemy(e, unit(s.dx, s.dy), chain.strength, chain, 0);
      }
    }
    if (s.kind === 'side') {
      const d = unit(s.dx, s.dy);
      e.pushX += d.x * this.player.sidePush; e.pushY += d.y * this.player.sidePush;
    }
    if (s.kind === 'Poseidon') {
      const chain = { id: this.nextChainId++, strength: 240, remaining: this.player.poseidonTransfers,
        damage: this.player.damage, electric: this.player.duet === 'Zeus', visited: new Set([e.id]) };
      this.pushEnemy(e, unit(s.dx, s.dy), chain.strength, chain, 0);
      return false;
    }
    return true;
  }
  pushEnemy(e, d, strength, chain, depth) {
    e.pushX += d.x * strength; e.pushY += d.y * strength;
    e.pushChain = { chain, depth, strength, direction: d };
  }
  spreadPushes() {
    for (const e of this.enemies) {
      const state = e.pushChain;
      if (!state || e.dead || state.depth >= 2 || state.chain.remaining <= 0 || Math.hypot(e.pushX, e.pushY) < 25) continue;
      for (const n of this.enemies) {
        if (n.dead || state.chain.visited.has(n.id) || distance(e, n) > e.radius + n.radius + 5) continue;
        const d = unit(n.x - e.x, n.y - e.y);
        const direction = d.x || d.y ? d : state.direction;
        if (direction.x * state.direction.x + direction.y * state.direction.y < 0) continue;
        const strength = state.chain.strength * (state.depth === 0 ? 0.5 : 0.25);
        state.chain.visited.add(n.id); state.chain.remaining--;
        if (state.chain.electric) this.arcDamage(e, n, Math.max(1, Math.round(state.chain.damage / 6)));
        this.pushEnemy(n, direction, strength, state.chain, state.depth + 1);
        if (state.chain.remaining <= 0) break;
      }
    }
  }
  gainXp(amount) {
    const p = this.player;
    p.xp += amount;
    while (p.xp >= p.nextXp) {
      p.xp -= p.nextXp;
      p.level++;
      this.sound('level');
      this.pendingLevels.push(p.level);
      p.nextXp = xpRequired(p.level);
    }
  }
  openChoice(type, level = 0, zone = null) {
    const pool = [
      { id: 'damage', title: 'Сила', baseDetail: 'Збільшити шкоду' },
      { id: 'rate', title: 'Темп', baseDetail: 'Частіші постріли' },
      { id: 'speed', title: 'Спритність', baseDetail: 'Швидше пересування' },
      { id: 'health', title: 'Життєва сила', baseDetail: 'Здоров’я та зцілення' },
      { id: 'pickup', title: 'Магніт досвіду', baseDetail: 'Дальший підбір XP' },
      { id: 'captureRate', title: 'Провідник дару', baseDetail: 'Швидше захоплення кіл' },
      { id: 'dashCooldown', title: 'Перезарядка ривка', baseDetail: 'Швидше відновлення ривка' },
      { id: 'regen', title: 'Відновлення', baseDetail: 'Регенерація здоров’я' }
    ];
    if (!this.player.autoRank) pool.push({ id: 'auto', title: 'Бічний вартовий', detail: 'Автоатака вдвічі частіша за основну, ¼ її шкоди' });
    else pool.push({ id: 'sidePush', title: 'Сила вартового', baseDetail: 'Посилити відкидання бічного пострілу' });
    const p = this.player;
    let divine = null;
    if (type === 'capture' && zone && !p.refusedBlessing) {
      divine = { id: 'god', title: zone.god, detail: 'Відкрити божественний постріл', divine: true };
    } else if (type === 'duet' && zone && !p.refusedBlessing) {
      divine = p.god
        ? { id: 'duet:' + zone.god, title: p.god + ' + ' + zone.god, detail: this.duetDescription(p.god, zone.god), divine: true }
        : { id: 'unlock:' + zone.god, title: zone.god, detail: 'Відкрити божественну силу', divine: true };
    } else if (type === 'level' && !p.refusedBlessing) {
      if (!p.god) {
        const unlocked = GODS.filter(god => level % GOD_LEVELS[god] === 0);
        if (unlocked.length) {
          const god = unlocked[Math.floor(this.random() * unlocked.length)];
          divine = { id: 'unlock:' + god, title: god, detail: 'Відкрити божественну силу', divine: true };
        }
      } else if (level % GOD_LEVELS[p.god] === 0) {
        if (p.god === 'Zeus') {
          const rare = !p.zeusBolts && this.random() < 0.1;
          divine = rare
            ? { id: 'zeusBolts', title: 'Болт Зевса', detail: 'Блискавка викликає удар по площі · рідкісне', divine: true, rare: true }
            : { id: 'zeusBounce', title: 'Ланцюг Зевса', detail: '+1 відскок блискавки', divine: true };
        } else if (p.god === 'Artemis') {
          const rare = !p.artemisBounce && this.random() < 0.1;
          divine = rare
            ? { id: 'artemisBounce', title: 'Відлуння Артеміди', detail: 'Один рикошет від межі арени · рідкісне', divine: true, rare: true }
            : { id: 'artemisSpeed', title: 'Тройний залп Артеміди', detail: 'Миттєво випускає 3 стріли без множника шкоди · +20% швидкість', divine: true };
        } else if (p.god === 'Poseidon') {
          const upgrades = [
            { id: 'poseidonSize', title: 'Приплив', detail: '+25% до розміру хвилі', divine: true },
            { id: 'poseidonSlow', title: 'Глибина', detail: 'На 15% повільніша хвиля, летить на 4% довше', divine: true },
            { id: 'poseidonPush', title: 'Течія', detail: '+1 до кількості переданих відкидань', divine: true }
          ];
          divine = upgrades[Math.floor(this.random() * upgrades.length)];
        } else {
          const rare = !p.heraclesDash && this.random() < 0.1;
          divine = rare
            ? { id: 'heraclesDash', title: 'Лють Геракла', detail: 'Ривок завершується ударом по площі · рідкісне', divine: true, rare: true }
            : this.rollUpgrade({ id: 'heraclesVampirism', title: 'Вампіризм Геракла', baseDetail: 'Зцілення від завданої шкоди' });
        }
      }
    }
    const options = divine ? [divine] : [];
    const choices = pool.filter(option => !divine || option.id !== divine.id);
    while (options.length < 3 && choices.length) {
      const index = Math.floor(this.random() * choices.length);
      options.push(this.rollUpgrade(choices.splice(index, 1)[0]));
    }
    if (type === 'capture' && zone && !p.refusedBlessing)
      options.push({ id: 'refuseBlessing:' + zone.god, title: 'Відмовитись від благословення',
        detail: '+30% до всіх наступних покращень · небезпечні снаряди бога' });
    this.choice = { type, level, zone, options };
    this.mode = 'choice';
  }
  choose(id) {
    if (this.mode !== 'choice') return;
    const selected = this.choice.options.find(option => option.id === id);
    if (!selected) return;
    const p = this.player;
    const amount = selected.amount === undefined ? 0 : selected.amount * p.upgradeBoost;
    if (selected.qualityIndex !== undefined) {
      const history = p.upgradeHistory[id] || [0, 0, 0];
      history[selected.qualityIndex]++;
      p.upgradeHistory[id] = history;
    }
    if (id === 'damage') p.damage += Math.round(amount || 3);
    if (id === 'rate') p.interval = Math.max(0.2, p.interval * (1 - (amount || 15) / 100));
    if (id === 'speed') p.speed *= 1 + (amount || 10) / 100;
    if (id === 'health') { p.maxHealth += Math.round(amount || 20); p.health = Math.min(p.maxHealth, p.health + Math.round(amount || 20)); }
    if (id === 'pickup') { p.pickupRadius *= 1 + (amount || 25) / 100; p.captureRate *= 1 + (amount || 25) / 100; }
    if (id === 'captureRate') p.captureRate *= 1 + (amount || 25) / 100;
    if (id === 'regen') p.regen += amount || 0.75;
    if (id === 'dashCooldown') p.dashCooldownBase = Math.max(1.2, p.dashCooldownBase - (amount || 0.3));
    if (id === 'heraclesVampirism') p.vampirism += amount || 0.6;
    if (id.startsWith('refuseBlessing:')) {
      const god = id.slice('refuseBlessing:'.length);
      p.upgradeBoost = 1.3;
      p.refusedBlessing = true;
      p.cursedBlessings.push({ god, nextAt: this.time + 12 });
      this.notify('Відмова від ' + god + ': підсилення зросли, але снаряди бога наближаються!');
    }
    if (id === 'auto') { p.autoRank = 1; p.autoCooldown = 0; }
    if (id === 'sidePush') p.sidePush += amount || 30;
    if (id === 'god' || id.startsWith('unlock:')) this.setGod(id === 'god' ? this.choice.zone.god : id.slice(7));
    if (id.startsWith('duet:')) this.setDuet(id.slice(5));
    if (selected.divine && !id.startsWith('refuseBlessing:')) p.divineDamageMultiplier *= p.upgradeBoost;
    if (id === 'zeusBounce') { p.zeusBounces++; p.boon++; }
    if (id === 'zeusBolts') { p.zeusBolts = true; p.boon++; }
    if (id === 'artemisSpeed') { p.artemisSpeed *= 1 + 0.2 * p.upgradeBoost; p.artemisVolley = true; p.boon++; }
    if (id === 'artemisBounce') { p.artemisBounce = true; p.boon++; }
    if (id === 'poseidonSize') { p.poseidonSize *= 1 + 0.25 * p.upgradeBoost; p.boon++; }
    if (id === 'poseidonSlow') { p.poseidonSpeed = Math.max(80, p.poseidonSpeed * (1 - 0.15 * p.upgradeBoost)); p.poseidonDuration *= 1.04; p.boon++; }
    if (id === 'poseidonPush') { p.poseidonTransfers++; p.boon++; }
    if (id === 'heraclesDash') { p.heraclesDash = true; p.boon++; }
    if (this.choice.type === 'duet') {
      this.postBossGiftUsed = true;
      for (const gift of this.zones) if (gift.kind === 'duet') gift.inactive = true;
    }
    this.sound(selected.rare ? 'rare' : selected.divine ? 'divine' : 'choose');
    this.choice = null;
    this.mode = 'playing';
    if (this.pendingLevels.length) this.openChoice('level', this.pendingLevels.shift());
  }
  setGod(god) {
    const p = this.player;
    if (p.god === god) return;
    Object.assign(p, { god, boon: 1, zeusBounces: 1, zeusBolts: false, artemisSpeed: 520 / 3,
      artemisBounce: false, artemisVolley: false, poseidonSize: 3, poseidonSpeed: 340, poseidonDuration: 1.2, poseidonTransfers: 2,
      vampirism: 0, heraclesDash: false });
  }
  setDuet(god) {
    if (!god || god === this.player.god || this.player.duet) return;
    this.player.duet = god;
    this.player.boon++;
    this.notify('Дует: ' + this.player.god + ' + ' + god);
  }
  duetDescription(primary, secondary) {
    const pair = [primary, secondary].sort().join('+');
    if (primary === 'Heracles') return secondary === 'Zeus'
      ? 'Удари Геракла розряджають блискавку на ⅙ шкоди'
      : secondary === 'Poseidon' ? 'Удари Геракла відкидають ворогів хвилею' : 'Удари Геракла підсилені божественною силою';
    if (pair === 'Poseidon+Zeus') return primary === 'Poseidon'
      ? 'Дотики відкинутих ворогів вражає блискавка на ⅙ шкоди' : 'Блискавки Зевса відкидають цілі хвилею';
    if (pair === 'Artemis+Zeus') return primary === 'Artemis'
      ? 'Влучання випускає блискавку на ⅙ шкоди' : '+1 відскок блискавки; малі розряди по ворогах';
    if (primary === 'Poseidon' && secondary === 'Artemis')
      return 'Хвиля рикошетить від кінця маршруту й летить назад половину часу';
    return primary === 'Artemis'
      ? 'Стріли відкидають ворогів і передають хвилю далі' : 'Хвиля один раз рикошетить від кінця маршруту';
  }
  spawnPostBossGifts() {
    if (this.postBossGiftSpawned || this.postBossGiftUsed) return;
    this.postBossGiftSpawned = true;
    const available = GODS.filter(god => god !== this.player.god && god !== this.player.duet);
    const positions = [
      { x: -ARENA.x * 0.48, y: ARENA.y * 0.38 },
      { x: ARENA.x * 0.48, y: -ARENA.y * 0.38 }
    ];
    for (const position of positions) {
      if (!available.length) break;
      const god = available.splice(Math.floor(this.random() * available.length), 1)[0];
      this.zones.push({ ...position, god, progress: 0, captured: false, inactive: false, kind: 'duet' });
    }
    this.notify('Два божественні дари з’явились на арені!');
    this.sound('gift');
  }
  arcDamage(from, target, damage) {
    if (!target || target.dead) return;
    this.effects.push({ x: from.x, y: from.y, endX: target.x, endY: target.y,
      color: '#ffe27a', age: 0, duration: 0.16 });
    this.damageEnemy(target, damage);
  }
  duetLightning(origin, damage) {
    const target = this.enemies.filter(enemy => enemy !== origin && !enemy.dead && distance(enemy, origin) < 180)
      .sort((a, b) => distance(a, origin) - distance(b, origin))[0];
    if (target) this.arcDamage(origin, target, damage);
  }
  update(dt, input = { x: 0, y: 0 }, fireHeld = false) {
    if (this.mode === 'intro') {
      this.intro += dt;
      if (this.intro >= 1.15) {
        this.mode = 'playing';
        for (let i = 0; i < 8; i++) this.spawn(false, i * TAU / 8, true);
        this.effect(0, 0, '#9be8ff', 175);
      }
      return;
    }
    if (this.mode !== 'playing') return;
    const p = this.player;
    this.time += dt;
    while (this.time >= this.bossHasteNextAt) {
      this.bossHasteUntil = this.bossHasteNextAt + 1;
      this.bossHasteNextAt += 10;
    }
    this.noticeTime = Math.max(0, this.noticeTime - dt);
    p.cooldown = Math.max(0, p.cooldown - dt);
    p.charge = p.god === 'Artemis' && !p.artemisVolley ? Math.max(0, 1 - p.cooldown / (p.interval * 3)) : 0;
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (fireHeld && !p.jump && !p.sniperCharge) this.fire();
    p.slip = Math.max(0, p.slip - dt);
    p.invulnerable = Math.max(0, p.invulnerable - dt);
    if (p.regen > 0 && p.health > 0) p.health = Math.min(p.maxHealth, p.health + p.regen * dt);
    for (const curse of p.cursedBlessings) {
      if (this.time >= curse.nextAt) {
        this.spawnBlessingHazard(curse.god);
        curse.nextAt = this.time + 18 + this.random() * 10;
      }
    }
    const dir = unit(input.x, input.y);
    const moving = dir.x !== 0 || dir.y !== 0;
    if (p.jump) {
      const jump = p.jump;
      jump.elapsed = Math.min(jump.duration, jump.elapsed + dt);
      const t = jump.elapsed / jump.duration;
      p.x = jump.startX + (jump.targetX - jump.startX) * t;
      p.y = jump.startY + (jump.targetY - jump.startY) * t;
      p.jumpHeight = Math.sin(Math.PI * t) * jump.height;
      p.vx = p.vy = 0;
      if (t >= 1) {
        p.jump = null; p.jumpHeight = 0; p.invulnerable = Math.max(p.invulnerable, 0.12);
        this.impactSlam(p.x, p.y, 170, p.damage * 5 * (p.god === 'Artemis' ? 3 : p.god === 'Heracles' ? 2 : 1));
      }
    } else if (p.sniperCharge) {
      p.vx = p.vy = 0;
      p.sniperCharge.elapsed += dt;
      if (p.sniperCharge.elapsed + 1e-9 >= p.sniperCharge.duration) {
        const radius = p.god === 'Artemis' ? 30 : p.god === 'Poseidon' ? p.poseidonSize * 51 : p.god === 'Heracles' ? 36 : 15;
        this.makeShot({ x: Math.cos(p.facing), y: Math.sin(p.facing) }, false, p.x, p.y,
          p.damage * 10, true, null, { radius, pierce: true, range: Infinity });
        p.item = null; p.sniperCharge = null;
        p.cooldown = p.interval * (p.god === 'Artemis' && !p.artemisVolley ? 3 : p.god === 'Heracles' ? 0.5 : 1);
        p.charge = 0;
        this.sound('shoot');
        this.notify('Снайперський постріл!');
      }
    } else if (p.dashTime > 0) {
      const step = Math.min(dt, p.dashTime);
      p.x += p.dashX * 900 * step; p.y += p.dashY * 900 * step;
      this.effect(p.x, p.y, '#82eaff', 9);
    } else {
      const vel = approach(p.vx, p.vy, dir.x * p.speed, dir.y * p.speed, (moving ? 1400 : p.slip > 0 ? 220 : 850) * dt);
      p.vx = vel.x; p.vy = vel.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    constrain(p);
    this.aimAt(this.aim.x, this.aim.y);
    this.spawnTimer += dt;
    this.rareTimer += dt;
    while (this.time >= this.nextHorde) {
      this.spawnHorde(this.nextHorde % 120 === 0);
      this.spawnMinuteItem(Math.floor(this.nextHorde / 60));
      this.nextHorde += 60;
    }
    while (this.time >= this.nextBoss) {
      this.spawnBoss();
      if (this.time >= 600) this.spawnBoss();
      this.nextBoss += 150;
    }
    if (this.spawnTimer >= 1.9) {
      this.spawnTimer -= 1.9;
      const count = Math.min(12, 2 + Math.floor(this.time / 30));
      const angle = this.random() * TAU;
      for (let i = 0; i < count && this.enemies.length < Math.min(160, 70 + Math.floor(this.time / 30) * 10); i++) {
        const rare = this.random() < this.rareChance();
        const e = this.spawn(rare, angle + i * TAU / count);
        if (this.rareOnly && this.random() < 0.06) this.makeElite(e);
      }
    }
    const rareInterval = this.rareOnly ? 18 : Math.max(6, 30 / (1 + this.smallWaves * 0.35));
    if (this.rareTimer >= rareInterval) {
      this.rareTimer -= rareInterval;
      if (this.enemies.length < Math.min(160, 70 + Math.floor(this.time / 30) * 10)) {
        const e = this.spawn(true);
        if (this.rareOnly) this.makeElite(e);
        this.notify(this.rareOnly ? 'Елітний ворог на арені!' : 'Рідкісний ворог на арені!');
      }
    }
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.boss) { this.updateBoss(e, dt); continue; }
      const angle = e.sector + Math.sin(this.time * 0.16 + e.id) * 0.18;
      const d = distance(e, p);
      const ring = d > 240 ? 105 : d > 85 ? 60 : 22;
      const goal = { x: p.x + Math.cos(angle) * ring, y: p.y + Math.sin(angle) * ring };
      constrain(goal, e.radius);
      const heading = unit(goal.x - e.x, goal.y - e.y);
      let sx = 0, sy = 0;
      for (const n of this.enemies) {
        if (n === e || n.dead) continue;
        const dx = e.x - n.x, dy = e.y - n.y, desired = e.radius + n.radius + 5;
        if (Math.abs(dx) >= desired || Math.abs(dy) >= desired) continue;
        const len = Math.hypot(dx, dy);
        if (len > 0 && len < desired) { sx += dx / len * (1 - len / desired); sy += dy / len * (1 - len / desired); }
      }
      const haste = this.time < this.bossHasteUntil ? 1.5 : 1;
      const speed = e.speed * this.enemySpeedScale * haste;
      const v = approach(e.vx, e.vy, heading.x * speed + sx * 180 * haste, heading.y * speed + sy * 180 * haste, 420 * this.enemySpeedScale * haste * dt);
      e.vx = v.x; e.vy = v.y;
      e.x += (e.vx + e.pushX) * dt; e.y += (e.vy + e.pushY) * dt;
      const drag = e.pushChain ? 3.5 : 7;
      e.pushX *= Math.exp(-drag * dt); e.pushY *= Math.exp(-drag * dt);
      if (e.pushChain && Math.hypot(e.pushX, e.pushY) < 25) e.pushChain = null;
      constrain(e, e.radius);
      if (p.sniperCharge) {
        const barrierDistance = e.radius + 48, fromPlayer = distance(e, p);
        if (fromPlayer < barrierDistance) {
          const away = unit(e.x - p.x, e.y - p.y);
          e.x = p.x + (away.x || 1) * barrierDistance; e.y = p.y + away.y * barrierDistance;
          constrain(e, e.radius);
        }
      }
      e.attack -= dt;
      if (distance(e, p) < e.radius + 13 && e.attack <= 0 && p.invulnerable <= 0) {
        if (this.hurtPlayer(e.rare ? 5 : e.minion ? 5 : 8, e) && e.rare) p.slip = 7;
        e.attack = 0.8;
      }
      if (e.rare) {
        e.shotTimer -= dt;
        if (e.shotTimer <= 0 && distance(e, p) < 900) {
          const aim = unit(p.x - e.x, p.y - e.y);
          this.hostileShots.push({ type: 'shot', x: e.x, y: e.y, dx: aim.x, dy: aim.y,
            age: 0, speed: 240, damage: 10 });
          e.shotTimer = 3.2;
        } else if (e.shotTimer <= 0) e.shotTimer = 0.4;
      }
    }
    this.spreadPushes();
    this.hostileShots = this.hostileShots.filter(s => {
      const old = { x: s.x, y: s.y };
      if (s.type === 'rocket') {
        const desired = Math.atan2(p.y - s.y, p.x - s.x), current = Math.atan2(s.dy, s.dx);
        const turn = Math.atan2(Math.sin(desired - current), Math.cos(desired - current));
        const angle = current + clamp(turn, -s.turnRate * dt, s.turnRate * dt);
        s.dx = Math.cos(angle); s.dy = Math.sin(angle);
        s.trail.push(old);
        if (s.trail.length > 14) s.trail.shift();
      }
      s.x += s.dx * (s.speed || 240) * dt; s.y += s.dy * (s.speed || 240) * dt; s.age += dt;
      if (p.sniperCharge && segmentHit(old, s, p, 52)) {
        this.effects.push({ x: p.x, y: p.y, color: '#91dfff', radius: 52, age: 0, duration: 0.12 });
        return false;
      }
      if (segmentHit(old, s, p, s.radius || (s.type === 'rocket' ? 14 : 12))) {
        this.hurtPlayer(s.damage || 12, old, s.type === 'divine' ? 180 : s.type === 'rocket' ? 125 : 90); return false;
      }
      return s.age < (s.type === 'rocket' ? 12 : 6) && (s.type === 'rocket' || insideArena(s));
    });
    if (p.health <= 0) { this.mode = 'dead'; return; }
    p.dashTime = Math.max(0, p.dashTime - dt);
    if (p.dashTime === 0 && p.dashSlam) {
      p.dashSlam = false;
      p.invulnerable = Math.max(p.invulnerable, 0.12);
      this.impactSlam(p.x, p.y, 95, p.damage * 5 * (p.god === 'Heracles' ? 2 : 1), 'dash');
    }
    if (p.autoRank) {
      p.autoCooldown -= dt;
      if (p.autoCooldown <= 0) {
        const targets = this.enemies.filter(e => !e.dead && distance(e, p) <= 500)
          .sort((a, b) => distance(b, p) - distance(a, p));
        if (targets.length) {
          const e = targets[0];
          this.makeShot(unit(e.x - p.x, e.y - p.y), true, p.x, p.y, Math.max(1, Math.round(p.damage / 4)), true, e.id);
          this.sound('shoot');
          p.autoCooldown = p.interval / 2;
        }
      }
    }
    this.updateEvents();
    const v = this.view;
    for (const s of [...this.shots]) {
      if (s.auto && s.targetId !== null) {
        const target = this.enemies.find(e => e.id === s.targetId && !e.dead);
        if (target) {
          const d = unit(target.x - s.x, target.y - s.y);
          s.dx = d.x; s.dy = d.y;
        }
      }
      const old = { x: s.x, y: s.y };
      s.x += s.dx * s.speed * dt; s.y += s.dy * s.speed * dt; s.age += dt; s.travel += s.speed * dt;
      if (s.travel >= s.range) s.dead = true;
      if (s.kind === 'Poseidon') {
        s.speed *= Math.exp(-1.8 * dt);
        if (s.age >= s.routeDuration) {
          if (p.duet === 'Artemis' && !s.bounced) {
            s.bounced = true; s.age = 0; s.dx *= -1; s.dy *= -1;
            s.routeDuration = p.poseidonDuration * 0.5;
            s.speed = s.initialSpeed * 0.65;
          } else s.dead = true;
        }
      }
      if (s.kind === 'Artemis' && !insideArena(s, 2)) {
        if (p.artemisBounce && !s.bounced) {
          constrain(s, 2);
          const n = unit(s.x / (ARENA.x * ARENA.x), s.y / (ARENA.y * ARENA.y));
          const dot = s.dx * n.x + s.dy * n.y;
          s.dx -= 2 * dot * n.x; s.dy -= 2 * dot * n.y; s.bounced = true;
        } else s.dead = true;
      }
      for (const e of this.enemies) {
        const inFrontOfHero = s.kind !== 'Poseidon' || (e.x - p.x) * s.dx + (e.y - p.y) * s.dy > 36;
        if (!e.dead && inFrontOfHero && !s.hit.has(e.id) && segmentHit(old, s, e, e.radius + s.radius)) {
          if (this.hitShot(s, e) && !s.pierce) { s.dead = true; break; }
        }
      }
      if (s.x < v.left - 12 || s.x > v.right + 12 || s.y < v.top - 12 || s.y > v.bottom + 12 || s.age > 8) s.dead = true;
    }
    this.shots = this.shots.filter(s => !s.dead);
    this.enemies = this.enemies.filter(e => !e.dead);
    this.updateItems(dt);
    this.gems = this.gems.filter(g => {
      const d = distance(g, p);
      if (d < 23) { this.gainXp(g.value); this.effect(g.x, g.y, '#8df5e7', 12); this.sound('pickup'); return false; }
      if (d < p.pickupRadius) g.attracted = true;
      if (g.attracted) {
        const toward = unit(p.x - g.x, p.y - g.y);
        g.pullSpeed = Math.min(600, (g.pullSpeed || 0) + 2400 * dt);
        const step = Math.min(d, g.pullSpeed * dt);
        g.x += toward.x * step; g.y += toward.y * step;
        if (distance(g, p) < 23) {
          this.gainXp(g.value); this.effect(g.x, g.y, '#8df5e7', 12); this.sound('pickup'); return false;
        }
      }
      return true;
    });
    this.effects = this.effects.filter(e => (e.age += dt) < e.duration);
    for (const zone of this.zones) {
      if (zone.captured || zone.inactive) continue;
      if (distance(zone, p) < 56 && Math.hypot(p.vx, p.vy) < 12)
        zone.progress = Math.min(3, zone.progress + dt * p.captureRate);
      else zone.progress = Math.max(0, zone.progress - dt * 1.5);
      if (zone.progress >= 3) {
        zone.captured = true;
        this.sound('capture');
        this.openChoice(zone.kind === 'duet' ? 'duet' : 'capture', 0, zone);
        return;
      }
    }
    if (this.pendingLevels.length) this.openChoice('level', this.pendingLevels.shift());
  }
}
