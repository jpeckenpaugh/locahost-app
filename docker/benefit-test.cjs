const assert = require('node:assert/strict');
const { createEngine } = require('./engine/core/engine');
const engine = createEngine({rootDir:process.cwd(),configFile:'local.js',logLevel:'error'});
const words = [];
const session = engine.createSession(m=>{if(m[4]==='incantation') words.push(m);});
try {
    session.login({local:true,character:'God'});
    const p=session.player, w=engine.world;
    const origin=p.position;
    const z = origin.z;
    let lane;
    for (let y=1; y<w.map.height && !lane; y++) {
        for (let x=1; x<w.map.width-22; x++) {
            const tiles = Array.from({length:22}, (_,i) => ({x:x+i,y,z}));
            if (tiles.every(t => w.map.isWalkable(t.x,y,z) &&
                !w.map.getTile(t.x,y,z)?.isProtectionZone() && !w.getCreaturesAt(t.x,y,z).length)) {
                lane = tiles;
                break;
            }
        }
    }
    assert.ok(lane);
    w.teleportCreature(p,lane[0]);
    const helper=engine.createSession(()=>{});
    helper.login({local:true,character:'Druid'});
    const d=helper.player;
    assert.ok(w.partyInvite(p,d).ok && w.partyJoin(d,p).ok);
    let now=w.now();
    w.now=()=>now;
    for(const [caster,ally,radius] of [[session,d,20],[helper,p,10]]) {
        const c=caster.player;
        c.health=c.maxHealth;
        c.mana=300;
        w.teleportCreature(c,lane[0]);
        ally.health=1;
        for(const distance of [radius+1,radius]) {
            w.teleportCreature(ally,lane[distance]);
            assert.equal(c.position.distanceTo(ally.position),distance);
            now+=5000;
            caster._intuicion();
            assert.equal(ally.health>1,distance===radius,c.name+' at '+distance);
        }
    }
    console.log('Healing boundaries passed');
    helper.close();
    session.close();
} finally {engine.shutdown();}
