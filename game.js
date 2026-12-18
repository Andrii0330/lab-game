const fs = require('fs');
const path = require('path');

// ==========================================
// 1. ОБРОБКА ПОМИЛОК
// ==========================================
class GameError extends Error {
  constructor(message) {
    super(message);
    this.name = "GameError";
  }
}

class InvalidActionError extends GameError {
  constructor(message) {
    super(message);
    this.name = "InvalidActionError";
  }
}

// ==========================================
// 2. ІНТЕРФЕЙСИ (Контракти для Dependency Injection)
// ==========================================
class ILogger {
  log(message) { throw new Error("Метод log() має бути реалізований"); }
  error(message) { throw new Error("Метод error() має бути реалізований"); }
}

class IDice {
  roll(sides) { throw new Error("Метод roll() має бути реалізований"); }
}

class IStorage {
  saveMatchResult(winner, loser, rounds) { throw new Error("Метод saveMatchResult() має бути реалізований"); }
  readHistory() { throw new Error("Метод readHistory() має бути реалізований"); }
}

// ==========================================
// 3. РЕАЛІЗАЦІЇ ІНТЕРФЕЙСІВ (Логування у файл, JSON-сховище, Кубик)
// ==========================================
class FileLogger extends ILogger {
  constructor(logFilePath = path.join(__dirname, 'battle.log')) {
    super();
    this.logFilePath = logFilePath;
    try {
      fs.writeFileSync(this.logFilePath, `=== СЕРВЕР ЗАПУЩЕНО (${new Date().toISOString()}) ===\n`, 'utf8');
    } catch (err) {
      console.error("Помилка ініціалізації лог-файлу:", err.message);
    }
  }

  log(message) {
    const cleanMsg = message.replace(/\n/g, ' ').trim();
    const entry = `[INFO] [${new Date().toLocaleTimeString()}] ${cleanMsg}\n`;
    console.log(entry.trim());
    try {
      fs.appendFileSync(this.logFilePath, entry, 'utf8');
    } catch (err) {
      console.error("Помилка запису в лог:", err.message);
    }
  }

  error(message) {
    const entry = `[ERROR] [${new Date().toLocaleTimeString()}] ${message}\n`;
    console.error(entry.trim());
    try {
      fs.appendFileSync(this.logFilePath, entry, 'utf8');
    } catch (err) {
      console.error("Помилка запису помилки в лог:", err.message);
    }
  }
}

class FileSaveManager extends IStorage {
  constructor(filePath = path.join(__dirname, 'game_history.json'), logger) {
    super();
    this.filePath = filePath;
    this.logger = logger;
  }
//ВИВЕДЕННЯ У ФАЙЛ
  saveMatchResult(winner, loser, rounds) {
    try {
      const history = this.readHistory();
      const record = {
        date: new Date().toLocaleString('uk-UA'),
        winner: { name: winner.name, class: winner.className, remainingHp: winner.hp },
        loser: { name: loser.name, class: loser.className },
        rounds: rounds
      };

      history.unshift(record); // Додаємо найновіший бій на початок списку
      fs.writeFileSync(this.filePath, JSON.stringify(history, null, 2), 'utf8');
      this.logger?.log(`Результат бою збережено у ${path.basename(this.filePath)}`);
    } catch (err) {
      this.logger?.error(`Помилка запису у файл: ${err.message}`);
      throw new GameError(`Не вдалося зберегти історію: ${err.message}`);
    }
  }
//ВВЕДЕННЯ З ФАЙЛУ
  readHistory() {
    try {
      if (!fs.existsSync(this.filePath)) return [];
      const data = fs.readFileSync(this.filePath, 'utf8');
      return data.trim() ? JSON.parse(data) : [];
    } catch (err) {
      this.logger?.error(`Помилка читання файлу історії: ${err.message}`);
      return [];
    }
  }
}

class RandomDice extends IDice {
  roll(sides) {
    if (sides <= 0) throw new GameError("Кількість граней кубика має бути більшою за 0");
    return Math.floor(Math.random() * sides) + 1;
  }
}

// ==========================================
// 4. МОДЕЛІ ПЕРСОНАЖІВ (Вся логіка)
// ==========================================
class Character {
  #hp;

  constructor(name, hp, armorClass, attackBonus, damageDice, dice, logger) {
    if (!name || typeof name !== 'string' || name.trim() === '') {
      throw new GameError("Ім'я персонажа не може бути порожнім!");
    }
    this.name = name.trim();
    this.maxHp = hp;
    this.#hp = hp;
    this.armorClass = armorClass;
    this.attackBonus = attackBonus;
    this.damageDice = damageDice;
    this.isDefending = false;
//Dependency Injection
    this.dice = dice;
    this.logger = logger;
  }

  get hp() {
    return this.#hp;
  }

  isAlive() {
    return this.#hp > 0;
  }

  defend() {
    this.isDefending = true;
    const msg = `🛡️ ${this.name} стає в захисну стійку! Наступний отриманий урон буде зменшено вдвічі.`;
    this.logger.log(msg);
    return msg;
  }

  takeDamage(amount) {
    if (amount < 0) throw new GameError("Урон не може бути від'ємним");

    const logs = [];
    if (this.isDefending) {
      amount = Math.floor(amount / 2);
      const blockMsg = `🛡️ ${this.name} успішно блокує частину удару!`;
      this.logger.log(blockMsg);
      logs.push(blockMsg);
      this.isDefending = false;
    }

    this.#hp = Math.max(0, this.#hp - amount);

    const dmgMsg = `💥 ${this.name} отримує ${amount} урону! (Залишилось HP: ${this.#hp}/${this.maxHp})`;
    this.logger.log(dmgMsg);
    logs.push(dmgMsg);
    return logs.join('\n');
  }

  restoreHealth(amount) {
    if (amount < 0) throw new GameError("Лікування не може бути від'ємним");
    this.#hp = Math.min(this.maxHp, this.#hp + amount);
  }

  attack(target) {
    const logs = [`⚔️ ${this.name} атакує ${target.name}...`];

    const d20 = this.dice.roll(20);
    const attackRoll = d20 + this.attackBonus;

    logs.push(`🎲 Кидок: ${d20} + ${this.attackBonus} = ${attackRoll} (Броня: ${target.armorClass})`);

    if (d20 === 1) {
      logs.push(`❌ Критичний промах! ${this.name} епічно схибив.`);
      const res = logs.join('\n');
      this.logger.log(res);
      return res;
    } else if (d20 === 20 || attackRoll >= target.armorClass) {
      let damage = this.dice.roll(this.damageDice);

      if (d20 === 20) {
        logs.push(`🎯 КРИТИЧНЕ ПОПАДАННЯ! Урон подвоєно.`);
        damage *= 2;
      } else {
        logs.push(`✔️ Успішне попадання!`);
      }
      const attackLog = logs.join('\n');
      this.logger.log(attackLog);
      const dmgLog = target.takeDamage(damage);
      return `${attackLog}\n${dmgLog}`;
    } else {
      logs.push(`🛡️ Не пробив броню! Атака відбита.`);
      const res = logs.join('\n');
      this.logger.log(res);
      return res;
    }
  }

  // Метод серіалізації стану героя для відправки клієнту у JSON
  //Обмін даними у форматі JSON
  toJSON() {
    return {
      name: this.name,
      className: this.className || "Персонаж",
      hp: this.#hp,
      maxHp: this.maxHp,
      armorClass: this.armorClass,
      isDefending: this.isDefending,
      healthPotions: this.healthPotions ?? 0,
      specialUses: this.specialUses ?? 0
    };
  }
}

class Hero extends Character {
  constructor(name, hp, armorClass, attackBonus, damageDice, healthPotions, specialUses, dice, logger) {
    super(name, hp, armorClass, attackBonus, damageDice, dice, logger);
    this.healthPotions = healthPotions;
    this.specialUses = specialUses;
  }

  heal() {
    if (this.healthPotions <= 0) {
      throw new InvalidActionError(`У ${this.name} закінчились зілля! Оберіть іншу дію.`);
    }
    const healAmount = this.dice.roll(8) + 5;
    this.restoreHealth(healAmount);
    this.healthPotions--;
    const msg = `🧪 ${this.name} п'є зілля і відновлює ${healAmount} HP! (HP: ${this.hp}/${this.maxHp}. Залишилось: ${this.healthPotions})`;
    this.logger.log(msg);
    return msg;
  }

  useSpecialAbility(target) {
    throw new GameError("Метод useSpecialAbility має бути перевизначений у підкласі");
  }
}

class Warrior extends Hero {
  constructor(name, dice, logger) {
    super(name, 40, 15, 6, 8, 2, 2, dice, logger);
    this.className = "Воїн";
  }

  useSpecialAbility(target) {
    if (this.specialUses <= 0) {
      throw new InvalidActionError("Не залишилось зарядів здібності! Оберіть іншу дію.");
    }
    this.specialUses--;
    const msg = `✨ ${this.name} використовує [РУЙНІВНИЙ УДАР]!`;
    this.logger.log(msg);
    const damage = this.dice.roll(12) + 4;
    const dmgMsg = target.takeDamage(damage);
    return `${msg}\n${dmgMsg}`;
  }
}

class Mage extends Hero {
  constructor(name, dice, logger) {
    super(name, 25, 11, 4, 6, 3, 3, dice, logger);
    this.className = "Маг";
  }

  useSpecialAbility(target) {
    if (this.specialUses <= 0) {
      throw new InvalidActionError("Не залишилось мани! Оберіть іншу дію.");
    }
    this.specialUses--;
    const msg = `🔥 ${this.name} чаклує [ВОГНЯНУ КУЛЮ]!`;
    this.logger.log(msg);
    const damage = this.dice.roll(10) + this.dice.roll(10);
    const dmgMsg = target.takeDamage(damage);
    return `${msg}\n${dmgMsg}`;
  }
}

class Rogue extends Hero {
  constructor(name, dice, logger) {
    super(name, 30, 13, 7, 6, 2, 2, dice, logger);
    this.className = "Розбійник";
  }

  useSpecialAbility(target) {
    if (this.specialUses <= 0) {
      throw new InvalidActionError("Не залишилось енергії! Оберіть іншу дію.");
    }
    this.specialUses--;
    const msg = `🗡️ ${this.name} виконує [ПІДСТУПНУ АТАКУ]! Урон потроєно.`;
    this.logger.log(msg);
    const damage = this.dice.roll(this.damageDice) * 3;
    const dmgMsg = target.takeDamage(damage);
    return `${msg}\n${dmgMsg}`;
  }
}

class Archer extends Hero {
  constructor(name, dice, logger) {
    super(name, 28, 14, 8, 8, 2, 2, dice, logger);
    this.className = "Лучник";
  }

  useSpecialAbility(target) {
    if (this.specialUses <= 0) {
      throw new InvalidActionError("Не залишилось стріл для спецприйому! Оберіть іншу дію.");
    }
    this.specialUses--;
    const logs = [`🏹 ${this.name} використовує [ШКВАЛ СТРІЛ]! Випускає 3 стріли підряд.`];

    let totalDamage = 0;
    for (let i = 1; i <= 3; i++) {
      const arrowDamage = this.dice.roll(6);
      totalDamage += arrowDamage;
      logs.push(`   🏹 Стріла ${i} влучає і наносить ${arrowDamage} урону.`);
    }

    const abilityLog = logs.join('\n');
    this.logger.log(abilityLog);
    const dmgMsg = target.takeDamage(totalDamage);
    return `${abilityLog}\n${dmgMsg}`;
  }
}

// ==========================================
// 5. АРЕНА (Покрокова обробка запитів від клієнта)
// ==========================================
class Arena {
  constructor(player1, player2, logger, storage) {
    this.player1 = player1;
    this.player2 = player2;
    //Dependency Injection
    this.logger = logger;
    this.storage = storage;
    this.round = 1;
    this.currentTurn = 1; // 1 - хід першого гравця, 2 - хід другого
    this.isFinished = false;
    this.winner = null;

    this.p1HpStartOfRound = player1.hp;
    this.p2HpStartOfRound = player2.hp;

    this.logger.log(`🔥 БІЙ ПОЧИНАЄТЬСЯ: ${player1.name} (${player1.className}) VS ${player2.name} (${player2.className}) 🔥`);
  }

  // Обробка одного HTTP-запиту з дією гравця
  performAction(actionType) {
    if (this.isFinished) {
      throw new InvalidActionError("Бій уже завершено! Почніть нову гру.");
    }

    const attacker = this.currentTurn === 1 ? this.player1 : this.player2;
    const defender = this.currentTurn === 1 ? this.player2 : this.player1;

    // Скидаємо захист на початку власного ходу
    attacker.isDefending = false;

    let actionLog = "";
    if (actionType === "attack") {
      actionLog = attacker.attack(defender);
    } else if (actionType === "heal") {
      actionLog = attacker.heal();
    } else if (actionType === "special") {
      actionLog = attacker.useSpecialAbility(defender);
    } else if (actionType === "defend") {
      actionLog = attacker.defend();
    } else {
      throw new InvalidActionError("Невідома дія! Оберіть attack, heal, special або defend.");
    }

    let roundSummary = null;

    // Перевіряємо, чи не переміг атакуючий
    if (!defender.isAlive()) {
      this.isFinished = true;
      this.winner = attacker;
      const winMsg = `🏆 ПЕРЕМОГА! ${attacker.name} перемагає у битві з ${attacker.hp} HP!`;
      this.logger.log(winMsg);
      actionLog += `\n\n${winMsg}`;
      this.storage.saveMatchResult(attacker, defender, this.round);
    } else {
      // Передаємо хід іншому гравцю або завершуємо раунд
      if (this.currentTurn === 1) {
        this.currentTurn = 2;
      } else {
        const p1Diff = this.player1.hp - this.p1HpStartOfRound;
        const p2Diff = this.player2.hp - this.p2HpStartOfRound;
        const fmt = (d) => d < 0 ? `втратив ${Math.abs(d)} HP 🩸` : d > 0 ? `відновив ${d} HP 💚` : `без змін 🛡️`;

        roundSummary =
          `📊 ПІДСУМОК РАУНДУ ${this.round}: ` +
          `${this.player1.name} ${fmt(p1Diff)} | ${this.player2.name} ${fmt(p2Diff)}`;
        this.logger.log(roundSummary);

        this.round++;
        this.currentTurn = 1;
        this.p1HpStartOfRound = this.player1.hp;
        this.p2HpStartOfRound = this.player2.hp;
      }
    }

    return {
      actionLog,
      roundSummary,
      state: this.getState()
    };
  }

  getState() {
    return {
      round: this.round,
      currentTurn: this.currentTurn,
      isFinished: this.isFinished,
      winner: this.winner ? this.winner.toJSON() : null,
      player1: this.player1.toJSON(),
      player2: this.player2.toJSON()
    };
  }
}

module.exports = {
  GameError,
  InvalidActionError,
  ILogger,
  IDice,
  IStorage,
  FileLogger,
  FileSaveManager,
  RandomDice,
  Character,
  Hero,
  Warrior,
  Mage,
  Rogue,
  Archer,
  Arena
};