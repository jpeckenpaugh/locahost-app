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
    w.teleportCreature(p,lane[0]);
    let now=w.now();
    w.now=()=>now;
    p.level=1;
    session._intuicion();
    assert.ok(!session.rotationHistory?.size);
    p.level=50;
    p.mana=10;
    now+=2000;
    session._intuicion();
    assert.ok(!session.rotationHistory?.size);
    const ammo=()=>w.equippedIn(p,'ammo');
    assert.ok(!ammo());
    assert.equal(words.pop()[3],'om');
    assert.equal(p.mana,p.maxMana);
    now+=2000;
    session._intuicion();
    assert.equal(ammo().typeId,21001);
    assert.equal(words.pop()[3],'adori vita vis');
    const equipped=ammo();
    const mana=p.mana;
    now+=6000;
    session._intuicion();
    assert.equal(ammo(),equipped);
    assert.equal(p.mana,mana);
    const rat=w.createMonster('Rat',lane[3]);
    rat.health=rat.maxHealth=50000;
    p.target=rat;
    equipped.attributes.charges=1;
    assert.ok(session._runasAutomaticas());
    assert.ok(!ammo());
    p.level=5;
    const maxMana=p.maxMana;
    p.maxMana=200;
    p.mana=60;
    session._intuicion();
    assert.equal(ammo().typeId,21005);
    assert.equal(p.mana,0);
    assert.equal(words.pop()[3],'adori');
    p.level=50;
    p.maxMana=maxMana;
    p.mana=p.maxMana;
    for(let i=0;i<10;i++){
        now+=9000;
        session._intuicion();
        assert.ok(session.nextRotationAt-now>=5000 && session.nextRotationAt-now<=8000);
        const before=p.mana;
        session._intuicion();
        assert.equal(p.mana,before);
    }
    assert.equal(words.length,10);
    for(const word of words) {
        assert.equal(word[1],p.id);
        assert.ok(session.rotationHistory.has(word[3]));
    }
    console.log([...session.rotationHistory.keys()]);
    for(const spell of ['utani hur','exori vis']) assert.ok(session.rotationHistory.has(spell),spell);
    assert.ok(rat.health<rat.maxHealth);
    assert.equal(ammo().typeId,21005);
    assert.equal(p.inventory.filter(i=>i.slot==='ammo').length,1);
    w.teleportCreature(p,lane[2]);
    now+=10000;
    session._intuicion();
    assert.equal(session.rotationHistory.get('exori'),now);
    p.health=Math.ceil(p.maxHealth/4);
    const hp=p.health;
    now+=10000;
    session._intuicion();
    assert.ok(p.health>hp);
    assert.equal(words.at(-1)[3],'exura vita');
    session.close();
    for (const [name,id] of [['Druid',21004],['Knight',undefined],['Paladin',undefined]]) {
        const other=engine.createSession(()=>{});
        other.login({local:true,character:name});
        const mage=other.player;
        mage.level=50;
        mage.magicLevel=20;
        mage.mana=500;
        mage.intuition=false;
        other._intuicion();
        assert.ok(!w.equippedIn(mage,'ammo'));
        mage.intuition=true;
        other._intuicion();
        assert.equal(w.equippedIn(mage,'ammo')?.typeId,id,name);
        other.close();
    }
} finally {engine.shutdown();}
