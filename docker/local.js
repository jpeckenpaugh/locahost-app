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
    enginePort: Number(process.env.GAME_PORT || config.enginePort)
};
