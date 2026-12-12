const /* character generator */
docId = id => document.getElementById(id),
shuffle = list => list.map(value => [Math.random(), value]).sort().map(pair => pair[1]),
sample = (file, count) => shuffle(words[file]).slice(0, count).map(value => `${file}<${value}>`),
samples = spec => spec.split(' ').flatMap(item => sample(...item.match(/(\D+)(\d+)/).slice(1))),
words = {},
pick = file => shuffle(words[file])[0],

randName = () => shuffle(
  [...Array(1 + Math.random() * 4 | 0)].flatMap(() => [pick('consonant'), pick('vowel')])
).join(''),

load = file => words[file] || fetch(`../../words/${file}.yaml`).then(res => res.text()).then(text => 
  words[file] = [...text.matchAll(/^([^\s#][^:]*):(\s|$)/gm)].map(match => match[1])
),

generate = () => {
  let characters = {}; 
  for (let remaining = +docId('count').value; remaining--;) characters[[randName(), randName(), randName()].join(' ') + pick('surname')] = {
  tags: samples('gender1 species1 role3'), 
  relations: samples('relation2'),
  appearance: words['appearance-words'].flatMap(file => sample(file, 1)),
  items: samples('weapon1 item4'), characteristics: samples('characteristic3'),
  inspo: shuffle(words['inspo-words'].flatMap(file => sample(file, file == 'evocative' ? 20 : 3))).slice(0, 15) 
};

  docId('output').textContent = Object.entries(characters).map(([name, fields]) => 
    name + ':' + Object.entries(fields).map(
      ([field, values]) => `\n  ${field}: ${values.join(' ')}`
    ).join('')
  ).join('\n') 
};

docId('generate').onclick = generate; 
// docId('count').onkeydown = event => event.key == 'Enter' && generate(); 
docId('copy').onclick = () => navigator.clipboard.writeText(docId('output').textContent);

Promise.all('consonant vowel surname gender species role relation weapon item characteristic appearance-words inspo-words'.split(' ').map(load))
.then(() => Promise.all([...words['appearance-words'], ...words['inspo-words']].map(load))).then(generate);
