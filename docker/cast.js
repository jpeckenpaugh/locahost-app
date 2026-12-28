const names = [
    ['Nick', 'Kaia'],
    ['Polo', 'Pala'],
    ['Soro', 'Sara'],
    ['Dru', 'Ruki']
];
const cast = ['Knight','Paladin','Sorcerer','Druid'].flatMap((vocation,i) =>
    ['male','female'].map((sex,j) => ({
        character: names[i][j], vocation, sex,
        look: 410 + 2*i + j, sheet: vocation.toLowerCase() + '-' + sex[0]
    })));
module.exports = cast.concat([
    {character:'Dev', vocation:'Sorcerer', sex:'male', look:418, sheet:'god', divine:true},
    {character:'Devi', vocation:'Druid', sex:'female', look:419, sheet:'goddess', divine:true}
]);
