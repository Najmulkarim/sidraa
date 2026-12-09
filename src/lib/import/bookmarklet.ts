/**
 * The "Send to my shop" bookmark. Runs on the product page in the person's own
 * browser and sends it to the Import page, for sites that refuse our server:
 *  - source: the page's source, read again (a loaded page no longer holds all its
 *    data blocks); left out when too big to send;
 *  - shown: the page as the browser drew it, for sites that draw the product only
 *    after the page loads (e.g. some StoreX shops). Scripts and styles are left
 *    out, and pictures written into the page are made smaller (1000 px) so it
 *    fits in one request.
 * The Import page must open during the click, or the browser blocks it as a popup.
 */
export function bookmarkletHref(origin: string): string {
  const target = JSON.stringify(`${origin}/admin/products/import`);
  const from = JSON.stringify(origin);
  const code = `(function(){
var w=window.open(${target});if(!w){alert('Allow popups for this site, then try again.');return}
var u=location.href,LIMIT=3500000;
function send(s,d){var n=0;var t=setInterval(function(){if(++n>60){clearInterval(t);return}w.postMessage({shopImport:1,url:u,source:s,shown:d},${from})},500);window.addEventListener('message',function(e){if(e.origin===${from}&&e.data==='shop-import-received')clearInterval(t)})}
function small(src){return new Promise(function(ok){var i=new Image();i.onload=function(){try{var k=Math.min(1,1000/Math.max(i.naturalWidth,1));var c=document.createElement('canvas');c.width=Math.max(1,Math.round(i.naturalWidth*k));c.height=Math.max(1,Math.round(i.naturalHeight*k));c.getContext('2d').drawImage(i,0,0,c.width,c.height);var o=c.toDataURL('image/webp',0.75);ok(o.indexOf('data:image/webp')===0?o:c.toDataURL('image/jpeg',0.75))}catch(e){ok('')}};i.onerror=function(){ok('')};i.src=src})}
async function shown(room){
var d=document.documentElement.cloneNode(true);
d.querySelectorAll('script,style,noscript,svg,template,iframe,link,video,canvas').forEach(function(e){e.remove()});
d.querySelectorAll('[style]').forEach(function(e){e.removeAttribute('style')});
d.querySelectorAll('*').forEach(function(e){[].slice.call(e.attributes).forEach(function(a){if(a.value.length>100000&&!(e.tagName==='IMG'&&a.name==='src'))e.removeAttribute(a.name)})});
var inline=[];
d.querySelectorAll('img').forEach(function(x){var s=x.getAttribute('src')||'';var m=/\\/_next\\/image\\?url=([^&]+)/.exec(s);if(m){try{s=decodeURIComponent(m[1])}catch(e){}x.setAttribute('src',s)}
['srcset','sizes','loading','decoding'].forEach(function(a){x.removeAttribute(a)});
if(s.indexOf('data:image/')===0){inline.push([x,s]);x.setAttribute('src','')}});
room-=d.outerHTML.length;
for(var i=0;i<inline.length;i++){var p=await small(inline[i][1]);if(p&&p.length<room){inline[i][0].setAttribute('src',p);room-=p.length}else inline[i][0].remove()}
return room>0?d.outerHTML:''}
fetch(u,{credentials:'include'}).then(function(r){return r.text()}).catch(function(){return ''}).then(async function(s){
if(s.length>900000)s='';
var d='';try{d=await shown(LIMIT-s.length)}catch(e){}
send(s,d)})})()`;
  return `javascript:${encodeURIComponent(code.replace(/\n/g, ''))}`;
}
