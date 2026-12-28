import fs from 'node:fs';
import assert from 'node:assert/strict';
import { importar } from './tools/arte-hd.mjs';
import cast from './cast.js';
const read = file => JSON.parse(fs.readFileSync(file));
const things = 'client/jetyum/assets/things.json';
const original = read(things).outfits;
const personajes = cast.map(({look, sheet}) => {
    assert(!original.some(o => o.id === look), 'Outfit ID collision ' + look);
    return { aspecto: look, archivo: sheet + '.png' };
});
fs.writeFileSync('cast/manifiesto.json', JSON.stringify({ hojas: [], personajes }));
const result = importar({dir:'cast'});
assert.equal(result.outfits, cast.length);
const catalog = read(things);
// Local variants reuse the matching wearable and rod art.
const xmlPath = 'data/items/items.xml';
let xml = fs.readFileSync(xmlPath, 'utf8');
for (const [id, base, name, attrs] of [
    [2478, 2476, 'Divine Crown', {armor:12, bonusMagicLevel:5, bonusMana:100, slotType:'head', socketLimit:3}],
    [2479, 2477, 'Divine Armor', {armor:20, bonusHealth:150, bonusPoisonProtection:25, slotType:'body', socketLimit:3}],
    [2480, 2457, 'Divine Shoes', {armor:8, slotType:'feet'}],
    [2481, 2435, 'Divine Elderheart Rod', {weaponType:'rod', minDamage:68, maxDamage:108, range:5, manaCost:10, element:'ice', shootType:113}]
]) {
    const art = catalog.items.find(i=>i.id === base);
    assert(art && !catalog.items.some(i=>i.id === id) && !xml.includes(`id="${id}"`));
    catalog.items.push({...art, id, name});
    const attributes = Object.entries({pickupable:1, weight:1200, ...attrs})
        .map(([key,value])=>`<attribute key="${key}" value="${value}" />`).join('');
    xml = xml.replace('</items>', `<item id="${id}" name="${name}">${attributes}</item>\n</items>`);
}
fs.writeFileSync(xmlPath, xml);
const outfits = catalog.outfits;
for (const c of cast) {
    const o = outfits.find(o=>o.id === c.look);
    // Feet at x 87 instead of 96, and the halo rises 29 logical pixels above the tile.
    o.flags.offset = { x: -4, y: 0 };
    o.flags.nameLift = c.divine ? 29 : 24;
    assert(o.flags.hd && o.patternX === 8 && o.frames === 3 && o.sprites.some(Boolean));
}
fs.writeFileSync(things, JSON.stringify(catalog));
const defs = cast.map(c => ({id:c.look,name:c.character,sex:c.sex,player:true,
    premium:false,unlocked:!c.divine,enabled:true,addons:[]}));
fs.appendFileSync('data/XML/outfits.js','\nmodule.exports.push(...'+JSON.stringify(defs)+');\n');
