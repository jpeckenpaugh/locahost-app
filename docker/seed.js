const assert = require('node:assert/strict');
const { createEngine } = require('./engine/core/engine');
const { experienceForLevel } = require('./engine/world/experience');

const engine = createEngine({ rootDir: __dirname, configFile: 'local.js' });
const repo = engine.repository;
try {
    for (const {character, vocation, sex, look, divine} of require('./cast')) {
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
