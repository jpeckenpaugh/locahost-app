const assert = require('node:assert/strict');
const { createEngine } = require('./engine/core/engine');
const { experienceForLevel } = require('./engine/world/experience');

const engine = createEngine({ rootDir: __dirname, configFile: 'local.js' });
const repo = engine.repository;
const LEGACY_NAMES = [
    ['Knight', 'Nick'], ['Knight F', 'Kaia'],
    ['Paladin', 'Polo'], ['Paladin F', 'Pala'],
    ['Sorcerer', 'Soro'], ['Sorcerer F', 'Sara'],
    ['Druid', 'Dru'], ['Druid F', 'Ruki'],
    ['God', 'Dev'], ['Goddess', 'Devi']
];
function migrateLegacyNames() {
    const db = repo.database.db;
    const accountName = name => name.toLowerCase().replace(' ', '_');
    for (const [oldName, newName] of LEGACY_NAMES) {
        const oldPlayer = db.prepare('SELECT id, account_id FROM players WHERE name = ? COLLATE NOCASE').get(oldName);
        const newPlayer = db.prepare('SELECT id FROM players WHERE name = ? COLLATE NOCASE').get(newName);
        if (!oldPlayer || newPlayer) continue;
        const oldAccount = db.prepare('SELECT id, name FROM accounts WHERE id = ?').get(oldPlayer.account_id);
        if (oldAccount && oldAccount.name.toLowerCase() === accountName(oldName) &&
            !db.prepare('SELECT id FROM accounts WHERE name = ? COLLATE NOCASE').get(accountName(newName))) {
            db.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(accountName(newName), oldAccount.id);
        }
        db.prepare('UPDATE players SET name = ? WHERE id = ?').run(newName, oldPlayer.id);
        console.log('Renamed cast character ' + oldName + ' -> ' + newName);
    }
}
try {
    migrateLegacyNames();
    for (const {character, vocation, sex, look, divine} of require('./cast')) {
        if (repo.database.db.prepare('SELECT id FROM players WHERE name = ? COLLATE NOCASE').get(character)) continue;
        const credentials = {
            account: character.toLowerCase().replace(' ', '_'), password: 'demo1234',
            character, vocation, sex
        };
        const { player, error } = repo.login({ ...credentials, crear: true });
        assert.ok(player, error);
        if (divine) {
            player.storages.set('outfit:' + look, 1);

            player.outfit.lookType = look;
            player.level = 50;
            player.experience = experienceForLevel(50);
            player.magicLevel = 40;
            for (const skill of Object.values(player.skills)) skill.level = 85;
            const actor = engine.registry.entities.player(player.id);
            for (const id of [2478, 2479, 2480, vocation === 'Sorcerer' ? 12628 : 2481]) {
                assert.ok(actor.addItem(id, 1).ok);
                const entry = actor.getInventory().find(i=>i.typeId === id);
                assert.ok(actor.equipItem(entry.index).ok);
                player.storages.set('luz.regalo.' + id, 1);
            }
            engine.world.applyLevel(player, { curar: true });
        }
        repo.logout(player);
        engine.world.removePlayer(player.id);
        if (divine) assert.ok(repo.database.setCharacterGroup(character, 6));
        const saved = repo.login(credentials).player;
        assert.equal(saved.level, divine ? 50 : 1);
        assert.equal(saved.groupId, divine ? 6 : 1);
        assert.equal(saved.vocation, vocation);
        assert.equal(saved.sex, sex);
        assert.equal(saved.outfit.lookType, look);
        assert(engine.world.outfitTypes.has(look));
        if (divine) {
            assert.equal(saved.magicLevel, 40);
            assert.equal(saved.skills.distance.level, 85);
        }
        repo.logout(saved);
        engine.world.removePlayer(saved.id);
    }
} finally {
    engine.shutdown();
}
