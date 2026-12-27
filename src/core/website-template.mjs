// Deterministic original static layout. Every owner value appears only as escaped text.
export const THEMES=Object.freeze({
  'sea-glass':Object.freeze({background:'#eaf4f2',surface:'#ffffff',ink:'#183b3a',muted:'#395452',accent:'#215c58'}),
  'warm-concrete':Object.freeze({background:'#f1ede6',surface:'#ffffff',ink:'#302c27',muted:'#514a40',accent:'#654b35'})
});
const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function renderSite(fields){
  const t=THEMES[fields.theme];
  if(!Object.hasOwn(THEMES,fields.theme))throw Error('Choose an available website theme.');
  const name=escape(fields.businessName),headline=escape(fields.headline),description=escape(fields.description),cta=escape(fields.cta);
  const services=fields.services.map(s=>'<li>'+escape(s)+'</li>').join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'">
<title>${name}</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:${t.background};color:${t.ink};font:1rem/1.65 system-ui,sans-serif;overflow-wrap:anywhere}
header,main,footer{width:min(100% - 2rem,64rem);margin-inline:auto}
header{padding-block:1.4rem;font-weight:700;color:${t.accent};font-size:1.25rem}
main{display:grid;gap:1.5rem;padding-block:1rem 3rem}
section{background:${t.surface};padding:clamp(1rem,5vw,3.5rem);border-radius:1rem}
h1{font-size:clamp(2rem,6vw,3.5rem);line-height:1.13;margin-top:0}
h2{font-size:1.5rem;margin-top:0}
p{color:${t.muted};max-width:68ch}
ul{padding-left:1.4rem;margin-bottom:0;display:grid;gap:.5rem}
.next{background:${t.accent};color:#fff}
.next p{color:#fff}
footer{padding-bottom:2rem;color:${t.muted}}
</style>
</head>
<body>
<header>${name}</header>
<main>
<section aria-labelledby="welcome">
<h1 id="welcome">${headline}</h1>
<p>${description}</p>
</section>
<section aria-labelledby="services">
<h2 id="services">Services</h2>
<ul>
${services}
</ul>
</section>
<section class="next" aria-labelledby="next">
<h2 id="next">Next steps</h2>
<p>${cta}</p>
</section>
</main>
<footer>${name}</footer>
</body>
</html>
`;
}
