const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  IDice,
  ILogger,
  IStorage,
  Warrior,
  Mage,
  Rogue,
  Archer,
  Arena,
  InvalidActionError,
  GameError
} = require('./game');

class FakeDice extends IDice {
  constructor(fixedValues) {
    super();
    this.values = Array.isArray(fixedValues) ? fixedValues : [fixedValues];
    this.index = 0;
  }
  roll() {
    const val = this.values[this.index % this.values.length];
    this.index++;
    return val;
  }
}

class SilentLogger extends ILogger {
  log() {}
  error() {}
}

class FakeStorage extends IStorage {
  constructor() { super(); this.saved = []; }
  saveMatchResult(winner, loser, rounds) { this.saved.push({ winner: winner.name, rounds }); }
  readHistory() { return this.saved; }
}

describe('Юніт-тести гри (3-4 лабораторні)', () => {
  it('Захисна стійка зменшує урон вдвічі', () => {
    const warrior = new Warrior('Артур', new FakeDice(10), new SilentLogger());
    warrior.defend();
    warrior.takeDamage(20);
    assert.equal(warrior.hp, 30);
  });

  it('Критичне попадання (d20 = 20) подвоює урон', () => {
    const dice = new FakeDice([20, 6]);
    const p1 = new Warrior('Артур', dice, new SilentLogger());
    const p2 = new Mage('Мерлін', dice, new SilentLogger());
    p1.attack(p2);
    assert.equal(p2.hp, 13);
  });

  it('Викидає InvalidActionError, коли закінчились зілля', () => {
    const warrior = new Warrior('Артур', new FakeDice(5), new SilentLogger());
    warrior.heal();
    warrior.heal();
    assert.throws(() => warrior.heal(), InvalidActionError);
  });

  it('Викидає GameError при порожньому імені', () => {
    assert.throws(() => new Rogue('', new FakeDice(5), new SilentLogger()), GameError);
  });

  it('Арена обробляє дії та зберігає переможця через DI', () => {
    const dice = new FakeDice([20, 20]);
    const storage = new FakeStorage();
    const p1 = new Archer('Робін', dice, new SilentLogger());
    const p2 = new Mage('Мерлін', dice, new SilentLogger());

    const arena = new Arena(p1, p2, new SilentLogger(), storage);
    arena.performAction('attack');

    assert.equal(p2.isAlive(), false);
    assert.equal(storage.saved[0].winner, 'Робін');
  });
});