const
words = {},
shuffle = arr => arr.map(i => [, i]).sort().map(i => i[1]),
sample = (file, count) => shuffle(words[file]).slice(0, count).map(v => `${file}<${v}>`),
samples = arr => arr.flatMap(i => sample(...i.match(/(\D+)(\d+)/).slice(1))),
pick = file => shuffle(words[file])[0],
id = document.getElementById.bind(document),

randName = () => shuffle(
  [...Array(1 + Math.random() * 4 | 0)].flatMap(() => [pick('consonant'), pick('vowel')])
).join(''),

load = file => words[file] || fetch(`../../words/${file}.yaml`).then(res => res.text()).then(text => 
  words[file] = [...text.matchAll(/^([^\s#][^:]*):(\s|$)/gm)].map(match => match[1])
)

id('generate').onclick = () => {
  let characters = Object.fromEntries([...Array(+id('count').value)].map(_ => [
    [randName(), randName(), randName()].join(' ') + pick('surname'), 
    {
      tags: samples(['gender1', 'species1', 'role3']), 
      relations: samples(['relation2']),
      appearance: words['appearance-words'].flatMap(file => sample(file, 1)),
      items: samples(['weapon1', 'item4']), characteristics: samples(['characteristic3']),
      inspo: shuffle(words['inspo-words'].flatMap(file => sample(file, file == 'evocative' ? 20 : 3))).slice(0, 15) 
    }
  ]));
  
  id('output').textContent = Object.entries(characters).map(([name, fields]) => 
    name + ':' + Object.entries(fields).map(
      ([field, values]) => `\n  ${field}: ${values.join(' ')}`
    ).join('')
  ).join('\n') 
}
id('copy').onclick = () => navigator.clipboard.writeText(id('output').textContent)

Promise.all(['consonant', 'vowel', 'surname', 'gender', 'species', 'role', 'relation', 'weapon', 'item', 'characteristic', 'appearance-words', 'inspo-words'].map(load))
.then(() => Promise.all([...words['appearance-words'], ...words['inspo-words']].map(load)));
