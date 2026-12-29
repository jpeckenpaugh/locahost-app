const config = require('./config');
module.exports = {
    ...config,
    localPlayerMode: true,
    starterLooks: Object.fromEntries(require('./cast').filter(c => !c.divine)
        .map(c => [c.vocation + '/' + c.sex, c.look])),
    unrestrictedSpellGroup: 6,
    benefitShareRange: 10,
    divineBenefitShareRange: 20,
    // Stream enough terrain for either orientation, including two guard tiles per edge.
    viewWidth: 23,
    viewHeight: 25,
    localWebPort: Number(process.env.WEB_PORT || 8000),
    databaseFile: 'saves/jetyum.db',
    // Live SQLite runs on RAM (tmpfs) and writes a consistent snapshot to
    // saves/jetyum.db once a minute (or DB_SNAPSHOT_MS; set DB_TMPFS=0 for disk).
    databaseTmpfs: process.env.DB_TMPFS !== '0',
    databaseTmpfsDir: process.env.DB_TMPFS_DIR || '/dev/shm/lokarta',
    databaseSnapshotIntervalMs: Number(process.env.DB_SNAPSHOT_MS ?? 60000),
    enginePort: Number(process.env.GAME_PORT || config.enginePort),
    // These are evaluation knobs for the in-browser build: defer the per-session
    // automation checks and view rebuilds from every 50 ms tick to 2 Hz, while
    // the world scheduler keeps its 20 Hz cadence. Set to 0 to restore 20 Hz.
    tickIntervalMs: Number(process.env.TICK_MS || config.tickIntervalMs),
    sessionAutomationIntervalMs: Number(process.env.SESSION_AUTO_MS ?? 500),
    viewUpdateIntervalMs: Number(process.env.VIEW_UPDATE_MS ?? 500),
    // Split the automation passes in halves every 250 ms (4 Hz) so each session
    // still runs every 500 ms, but only half the party is processed per slice.
    sessionAutomationSplit: Number(process.env.SESSION_AUTO_SPLIT ?? 2)
};
