const assert = require('node:assert/strict');
const { createEngine } = require('./engine/core/engine');
const { LocalParty } = require('./engine/net/local-party');
const { CLIENT, SERVER } = require('./engine/net/protocol');
const engine = createEngine({rootDir: process.cwd(), configFile: 'local.js', logLevel:'error'});
const out = [];
const first = engine.createSession(m => out.push(m));
const party = new LocalParty(engine, first, out);
const cmd = (action, name) => party.handle([CLIENT.LOCAL_PARTY, action, name]);
try {
    party.handle([CLIENT.SELECT_PLAYER, 'Knight']);
    cmd('start');
    out.length = 0;
    cmd('add', 'Sorcerer');
    cmd('add', 'Druid');
    cmd('add', 'Sorcerer');
    cmd('add', 'Paladin');
    assert.equal(party.members.length, 4);
    function checkBroadcast() {
        out.length = 0;
        const at = party.active.player.position;
        engine.sessions.broadcastAnimatedText(at, 'damage', '17');
        engine.sessions.broadcastAnimatedText(at, 'heal', '17');
        engine.sessions.broadcastMagicEffect(at, 102);
        assert.equal(out.filter(m => m[0] === SERVER.ANIMATED_TEXT).length, 2);
        assert.equal(out.filter(m => m[0] === SERVER.MAGIC_EFFECT).length, 1);
    }
    checkBroadcast();
    const [k,s,d] = party.members;
    assert.equal(s.player.followTargetId, k.playerId);
    assert.ok(s.player.intuition);
    s.showIncantation('utani hur');
    assert.deepEqual(out.filter(m=>m[4]==='incantation'),
        [[SERVER.CREATURE_SAY,s.playerId,s.player.name,'utani hur','incantation']]);
    for (let i=0;i<5;i++) engine.sessions.updateAll();
    assert.equal(s.view.states.size, 1);
    assert.equal(out.filter(m=>m[0]===SERVER.LOGIN_OK).length, 0);
    const origin = k.player.position.copy();
    const distance = () => Math.max(Math.abs(s.player.position.x - origin.x),
        Math.abs(s.player.position.y - origin.y));
    assert.ok(engine.world.teleportCreatureNear(s.player, {x:origin.x+8,y:origin.y,z:origin.z}, 2));
    const far = distance();
    assert.ok(far > 5);
    s.player.nextStepAt = 0;
    s.update();
    assert.ok(distance() < far, 'headless follower takes a step');
    cmd('regroup');
    assert.ok(distance() <= 2);
    assert.ok(s.player.returnPoint);
    s.player.nextStepAt = 0;
    s.update();
    assert.equal(distance(), 2, 'room around leader');
    s.player.nextStepAt = 0;
    s.update();
    assert.equal(distance(), 2, 'no idle oscillation');
    cmd('view', 'Sorcerer');
    assert.equal(party.active, s);
    assert.equal(party.leader, k);
    assert.equal(out.find(m=>m[0]===SERVER.LOGIN_OK)[2], 'Sorcerer');
    assert.ok(out.some(m=>m[0]===SERVER.TILE_ADD));
    assert.equal(s.view.states.size, 1);
    checkBroadcast();
    cmd('lead', 'Druid');
    assert.equal(party.active, d);
    assert.equal(engine.world.partyOf(k.player).leader, d.player);
    assert.equal(k.player.followTargetId, d.playerId);
    assert.ok(k.player.intuition);
    assert.equal(d.player.followTargetId, null);
    cmd('regroup');
    // Find a clear stretch outside the temple and test real melee pursuit.
    const w = engine.world;
    const z = origin.z;
    let lane;
    for (let y=1; y<w.map.height && !lane; y++) {
        for (let x=1; x<w.map.width-10; x++) {
            const tiles = Array.from({length:10}, (_,i) => ({x:x+i,y,z}));
            if (tiles.every(t => w.map.isWalkable(t.x,y,z) &&
                !w.map.getTile(t.x,y,z)?.isProtectionZone() && !w.getCreaturesAt(t.x,y,z).length)) {
                lane = tiles;
                break;
            }
        }
    }
    assert.ok(lane);
    w.teleportCreature(d.player, lane[0]);
    w.teleportCreature(k.player, lane[2]);
    k.player.chaseMode = false;
    k.player.nextStepAt = 0;
    const rat = w.createMonster('Rat', lane[5]);
    assert.ok(rat);
    k.update();
    assert.equal(k.player.target?.id, rat.id, 'companion acquires nearby hostile');
    assert.ok(k.player.position.x > lane[2].x, 'melee companion closes distance');
    for (let i=0; i<4 && !k.player.lastAttackAt; i++) {
        k.player.nextStepAt = 0;
        k.update();
    }
    assert.ok(k.player.lastAttackAt, 'companion attacks');
    const distant = w.createMonster('Rat', lane[9]);
    k.player.target = distant;
    k._ataqueAutomatico();
    assert.equal(k.player.target, null, 'does not chase beyond party radius');
    k.player.inFightUntil = 0;
    cmd('dismiss', 'Knight');
    assert.equal(engine.sessions.size, 3);
    party.handle([CLIENT.LOGOUT]);
    assert.equal(engine.sessions.size, 0);
    assert.equal(s.view.states.size, 0);
    console.log('Party lifecycle passed');
} finally {
    party.close();
    engine.shutdown();
}
