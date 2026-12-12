const $=id=>document.getElementById(id),d={},
sh=a=>a.map(v=>[Math.random(),v]).sort().map(x=>x[1]),
s=(k,n)=>sh(d[k]).slice(0,n).map(v=>`${k}<${v}>`),
q=t=>t.split(' ').flatMap(x=>s(...x.match(/(\D+)(\d+)/).slice(1))),
p=k=>sh(d[k])[0],
nm=()=>sh([...Array(1+Math.random()*4|0)].flatMap(()=>[p('consonant'),p('vowel')])).join(''),
ld=k=>d[k]||fetch(`../../words/${k}.yaml`).then(r=>r.text()).then(t=>d[k]=[...t.matchAll(/^([^\s#][^:]*):(\s|$)/gm)].map(m=>m[1])),
gen=()=>{let o={};for(let i=+$('n').value||2;i--;)o[[nm(),nm(),nm()].join(' ')+p('surname')]={
tags:q('gender1 species1 role3'),relations:q('relation2'),
appearance:d['appearance-words'].flatMap(k=>s(k,1)),
items:q('weapon1 item4'),characteristics:q('characteristic3'),
inspo:sh(d['inspo-words'].flatMap(k=>s(k,k=='evocative'?20:3))).slice(0,15)};
$('o').textContent=Object.entries(o).map(([k,v])=>k+':'+Object.entries(v).map(([f,x])=>`\n  ${f}: ${x.join(' ')}`).join('')).join('\n')};
$('g').onclick=gen;$('n').onkeydown=e=>e.key=='Enter'&&gen();$('c').onclick=()=>navigator.clipboard.writeText($('o').textContent);
Promise.all('consonant vowel surname gender species role relation weapon item characteristic appearance-words inspo-words'.split(' ').map(ld))
.then(()=>Promise.all([...d['appearance-words'],...d['inspo-words']].map(ld))).then(gen);
