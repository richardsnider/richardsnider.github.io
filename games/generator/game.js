import { run, parseYaml, toYaml } from '../../lib/yqd.js';

const
words = {},
load = names => Promise.all(names.map(async name => words[name] = parseYaml(await (await fetch(`../../words/${name}.yaml`)).text())));

// random characters from words/*.yaml (language: lib/yqd.js)
document.getElementById('generate').onclick = () => {
  document.getElementById('output').textContent = toYaml(run(`
$files | with_entries(.value |= keys) as $words |

def tag($k): $k + "<" + . + ">";
def pick($k): $words[$k] | shuffle[0];
def sample($k; $n): $words[$k] | shuffle[0:$n] | map(tag($k));
def name: [range(1 + ([0,1,2,3] | shuffle[0]))] | map([pick("consonant"), pick("vowel")]) | flatten | shuffle | join("");

[range(env(N) // 2)] | map({
  ([name, name, name] | join(" ") + pick("surname")): {
    tags: [pick("gender") | tag("gender")] + sample("species"; 1) + sample("role"; 3),
    relations: sample("relation"; 2),
    appearance: $words["appearance-words"] | map(. as $k | pick($k) | tag($k)),
    items: sample("weapon"; 1) + sample("item"; 4),
    characteristics: sample("characteristic"; 3),
    inspo: $words["inspo-words"] | map(. as $k | $words[$k] | shuffle[0:(if $k == "evocative" then 20 else 3 end)] | map(tag($k))) | flatten | shuffle[0:15]
  } | map_values(join(" "))
}) | add
`, { files: words, env: { N: document.getElementById('count').value } })[0]);
};

// no directory listing on a static site: load the fixed files, then the ones they reference
await load(['consonant', 'vowel', 'surname', 'gender', 'species', 'role', 'relation', 'weapon', 'item', 'characteristic', 'appearance-words', 'inspo-words']);
await load([...Object.keys(words['appearance-words']), ...Object.keys(words['inspo-words'])]);
document.getElementById('generate').disabled = false;
