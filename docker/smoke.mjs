import assert from 'node:assert/strict';
import cast from './cast.js';
import WebSocket from 'ws';
import { CLIENT, SERVER, unwrapFrame } from './shared/js/protocol.mjs';

const base = 'http://127.0.0.1:8000';
const origin = 'http://127.0.0.1:' + (process.env.WEB_PORT || 8000);
for (const path of ['/jetyum/', '/jetyum/js/local-picker.js', '/jetyum/local-picker.css', '/jetyum/assets/things.json']) {
    assert.ok((await fetch(base + path)).ok, path);
}
const { puerto, localPlayerMode } = await (await fetch(base + '/jetyum/motor.json')).json();
assert.equal(localPlayerMode, true);
const url = 'ws://127.0.0.1:' + puerto;
const sockets = [];
function request(data, expected) {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(url, { origin });
        sockets.push(socket);
        socket.onopen = () => socket.send(JSON.stringify(data));
        socket.onerror = reject;
        socket.onmessage = ({ data }) => {
            for (const msg of unwrapFrame(JSON.parse(data))) {
                if (msg[0] === expected) {
                    socket.onmessage = null;
                    return resolve(msg);
                }
                if (msg[0] === SERVER.LOGIN_ERROR) reject(new Error(msg[1]));
            }
        };
    });
}
const timeout = setTimeout(() => { throw Error('Login timed out'); }, 15000);
try {
    await new Promise((resolve, reject) => {
        const wrong = new WebSocket(url, { origin: 'https://example.org' });
        wrong.onopen = () => reject(Error('Unexpected origin accepted'));
        wrong.onerror = e => { assert.match(e.message, /401/); resolve(); };
    });
    const roster = async () => (await request([CLIENT.LIST_PLAYERS], SERVER.CHARACTER_LIST))[1];
    const players = await roster();
    for (const {character:name, look, divine, vocation} of cast) {
        const row = players.find(p => p[0] === name);
        assert.equal(row[5], !!divine);
        assert.equal(row[4].lookType, look);
        assert.equal(row[2], vocation);
        assert.equal(row[3], false);
        const stats = await request([CLIENT.SELECT_PLAYER, name], SERVER.PLAYER_STATS);
        assert.equal(stats[3], divine ? 50 : 1);
        console.log(name, stats[3]);
    }
    assert.equal((await roster()).filter(p => p[3]).length, 10);
    await request([CLIENT.SELECT_PLAYER, 'Dev'], SERVER.LOGIN_ERROR);
    await request([CLIENT.CREATE_PLAYER, 'Dev', 'Knight', 'male'], SERVER.LOGIN_ERROR);
    const existing = players.some(p => p[0] === 'Tester');
    await request(existing ? [CLIENT.SELECT_PLAYER, 'Tester'] :
        [CLIENT.CREATE_PLAYER, 'Tester', 'Druid', 'female'], SERVER.PLAYER_STATS);
    const tester = (await roster()).find(p => p[0] === 'Tester');
    assert.equal(tester[2], 'Druid');
    assert.equal(tester[5], false);
    console.log(existing ? 'Restored Tester' : 'Created Tester');
} finally {
    clearTimeout(timeout);
    sockets.forEach(socket => socket.close());
}
