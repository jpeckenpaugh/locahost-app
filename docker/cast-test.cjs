const assert = require('node:assert/strict');
const { createEngine } = require('./engine/core/engine');
const { canUseOutfit } = require('./engine/world/outfit');
const engine = createEngine({rootDir:process.cwd(),configFile:'local.js',logLevel:'error'});
const {registry,world} = engine;
try {
    for (const {character, divine, look} of require('./cast')) {
        const messages = [];
        const session = engine.createSession(m=>messages.push(m));
        assert.ok(session.login({local:true, character}).handled);
        const p = session.player;
        assert.equal(p.chaseMode, true);
        assert.equal(p.intuition, true);
        assert.equal(p.outfit.lookType, look);
        assert.ok(canUseOutfit(p.outfit,world.outfitTypes,false,p).ok);
        const spells = world.spellsFor(p).map(h=>h.words);
        assert.equal(spells.includes('om'), !!divine);
        const hp=p.health, mana=p.mana;
        p.health=1;
        p.mana=0;
        assert.equal(session._handleSay('om').action,'command');
        assert.equal(p.health,divine?p.maxHealth:1);
        assert.equal(p.mana,divine?p.maxMana:0);
        assert.equal(messages.filter(m=>m[4]==='incantation' && m[1]===p.id && m[3]==='om').length, divine?1:0);
        p.health=hp;
        p.mana=mana;
        if (divine) {
            assert.equal(spells.length,registry.spells.size);
            const gear = registry.entities.player(p.id).getEquipment();
            for (const [slot,id] of Object.entries({head:2478, body:2479, feet:2480, hand:character==='God'?12628:2481})) {
                assert.equal(gear[slot]?.typeId,id,character+' '+slot);
            }
            const before = p.mana;
            registry._lanzarHechizo(registry.spells.get('exori'),registry.entities.player(p.id),'');
            assert.equal(p.mana,before-30);
            console.log(character,spells.length,'spells, Berserk cast, divine gear equipped');
        } else if (p.vocation === 'Druid') {
            assert.ok(!spells.includes('exori'));
            p.level = 50;
            const before = p.mana;
            registry._lanzarHechizo(registry.spells.get('exori'),registry.entities.player(p.id),'');
            assert.equal(p.mana,before);
        }
        session.close();
    }
} finally { engine.shutdown(); }
