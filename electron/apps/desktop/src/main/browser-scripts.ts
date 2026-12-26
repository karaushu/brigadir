/** Serialized functions contain no app bindings and return bounded page data. */
export const readPage = `(selector) => {
  const root=selector?document.querySelector(selector):document.body;
  if(!root)return {error:'Element not found'};
  return {url:location.href,title:document.title,text:(root.innerText||root.textContent||'').slice(0,32000),html:root.outerHTML.slice(0,16000)};
}`;
export const describeNode = `function(){
  const node=this,box=node.getBoundingClientRect();
  let selector=node.dataset.testid?'[data-testid='+JSON.stringify(node.dataset.testid)+']':node.id?'#'+CSS.escape(node.id):'';
  if(!selector){const parts=[];let item=node;for(let n=0;item&&item.nodeType===1&&n<5;n++,item=item.parentElement){let part=item.tagName.toLowerCase();if(item.parentElement){const peers=[...item.parentElement.children].filter(peer=>peer.tagName===item.tagName);if(peers.length>1)part+=':nth-of-type('+(peers.indexOf(item)+1)+')';}parts.unshift(part);}selector=parts.join(' > ');}
  const words=value=>(value||'').split('\\n').map(line=>line.trim()).find(Boolean)||'';
  const name=(words(node.getAttribute('aria-label'))||words(node.innerText)||words(node.getAttribute('alt'))||words(node.getAttribute('placeholder'))||words(node.getAttribute('title'))||'<'+node.tagName.toLowerCase()+'>').slice(0,80);
  return {url:location.href,name,selector,html:node.outerHTML.slice(0,400),width:Math.round(box.width),height:Math.round(box.height)};
}`;
/**
 * spec/browser-and-simulator#page-notes: the numbered frame of a noted element, called on the element. It follows the element every
 * frame and finds it again by `selector` when the page renders it anew. No `innerHTML` and no `<style>`: a page's CSP would block them.
 * The returned object is known only to main.
 */
export const pinNode = `function(number,active,selector,colors){
  let node=this,frame=0,last='';
  const make=(tag,css)=>{const item=document.createElement(tag);item.style.cssText=css;return item;};
  const host=make('brigadir-page-note','all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483646;pointer-events:none');
  host.setAttribute('aria-hidden','true');
  const root=host.attachShadow({mode:'closed'});
  const box=make('div','position:fixed;box-sizing:border-box;border:2px solid '+colors.accent+';border-radius:6px;pointer-events:none');
  const label=make('div','position:fixed;box-sizing:border-box;width:24px;height:24px;border-radius:12px 12px 12px 3px;display:flex;align-items:center;justify-content:center;font:700 12px system-ui,sans-serif;background:'+colors.fill+';color:'+colors.fg+';pointer-events:none');
  root.append(box,label);
  const draw=()=>{
    frame=requestAnimationFrame(draw);
    if(!node.isConnected){let again=null;try{again=document.querySelector(selector)}catch{}if(again)node=again;}
    const rect=node.isConnected?node.getBoundingClientRect():null,shown=!!rect&&(rect.width>0||rect.height>0);
    const now=shown?[rect.x,rect.y,rect.width,rect.height].map(Math.round).join():'';
    if(now===last)return;last=now;
    host.style.display=shown?'block':'none';if(!shown)return;
    box.style.left=rect.x-4+'px';box.style.top=rect.y-4+'px';box.style.width=rect.width+8+'px';box.style.height=rect.height+8+'px';
    label.style.left=Math.max(rect.x-16,Math.min(2,rect.right))+'px';label.style.top=Math.max(rect.y-18,Math.min(2,rect.bottom))+'px';
  };
  const set=(value,on)=>{label.textContent=String(value);box.style.background=on?colors.soft:'transparent';};
  set(number,active);
  document.documentElement.appendChild(host);draw();
  return {set,remove(){cancelAnimationFrame(frame);host.remove();}};
}`;
