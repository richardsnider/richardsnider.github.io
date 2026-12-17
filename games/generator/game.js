const
id = document.getElementById.bind(document),
words = {},

load = names => Promise.all(names.map(async name =>
  words[`/words/${name}.yaml`] = await (await fetch(`../../words/${name}.yaml`)).text()
)),

sample = (file, n) => String.raw`($data.${file} | shuffle[0:${n}] | map("${file}" + "<\(.)>"))`,
RAND_NAME = String.raw`[1,2,3,4] | .[0:shuffle[0]] | map([$data.consonant | shuffle[0]] + [$data.vowel | shuffle[0]]) | flatten | shuffle | join("")`,
expression = count => String.raw`[[filename, keys]] | with_entries(.key = (.value[0] | capture("(?P<n>[^/]+)\.yaml$").n) | .value |= .[1]) as $data |
[ ${Array.from({ length: count }, (_, i) => i + 1)} ] | with_entries(
  .key = ([1,2,3] | map( ${RAND_NAME} ) | join(" ") + ($data.surname | shuffle[0])) |
  .value = ({
    "tags": ["gender" + ($data.gender | shuffle[0] | "<\(.)>")] + ${sample('species', 1)} + ${sample('role', 3)},
    "relations": ${sample('relation', 2)},
    "appearance": $data["appearance-words"] | map(. + ($data[.] | shuffle[0] | "<\(.)>")),
    "items": ${sample('weapon', 1)} + ${sample('item', 4)},
    "characteristics": ${sample('characteristic', 3)},
    "inspo": $data["inspo-words"] | map(. as $k | $data[$k] | shuffle[0:(20 | select($k == "evocative") // 3)] | map($k + "<\(.)>")) | flatten | shuffle[0:15]
  } | with_entries(.value |= join(" ")))
)`;

id('generate').onclick = async () => {
  try {
    id('output').textContent = await yq(['ea', '-M', expression(+id('count').value), ...Object.keys(words)], words);
  } catch (e) {
    id('output').textContent = e.message;
  }
}

// no directory listing on a static site: load the fixed files, then let yq list the ones they reference
await load(['consonant', 'vowel', 'surname', 'gender', 'species', 'role', 'relation', 'weapon', 'item', 'characteristic', 'appearance-words', 'inspo-words']);
await load((await yq(['keys | .[]', '/words/appearance-words.yaml', '/words/inspo-words.yaml'], words)).trim().split('\n'));
id('generate').disabled = false;
