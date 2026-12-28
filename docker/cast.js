const cast = ['Knight','Paladin','Sorcerer','Druid'].flatMap((vocation,i) =>
    ['male','female'].map((sex,j) => ({
        character: vocation + (j ? ' F' : ''), vocation, sex,
        look: 410 + 2*i + j, sheet: vocation.toLowerCase() + '-' + sex[0]
    })));
module.exports = cast.concat([
    {character:'God', vocation:'Sorcerer', sex:'male', look:418, sheet:'god', divine:true},
    {character:'Goddess', vocation:'Druid', sex:'female', look:419, sheet:'goddess', divine:true}
]);
