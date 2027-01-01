// The moderators' page. Comment text goes in with textContent only, never as HTML.
export const ADMIN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Blog comments | KCBS</title>
<style nonce="NONCE">
*{box-sizing:border-box}body{margin:0;background:#f1f3f7;color:#1a1a1a;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:820px;margin:0 auto;padding:24px 16px 60px}h1{margin:0 0 4px;color:#00338d;font-size:28px}
.muted{color:#5e6470;font-size:14px;margin:0}.tabs{display:flex;gap:8px;margin:20px 0;flex-wrap:wrap}
button{font:inherit;font-weight:700;padding:10px 16px;min-height:44px;border-radius:10px;border:2px solid #e3e6ec;background:#fff;color:#00338d;cursor:pointer}
button[aria-pressed=true],.approve{background:#00338d;color:#fff;border-color:#00338d}.delete{color:#b3200f}
button:focus-visible{outline:3px solid #7aa2e8;outline-offset:2px}button:disabled{opacity:.5}
article{background:#fff;border:1px solid #e3e6ec;border-radius:12px;padding:16px;margin:0 0 14px}
.body{white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0 14px}.row{display:flex;gap:8px;flex-wrap:wrap}.muted a{color:#00338d}
</style></head><body><main>
<h1>Blog comments</h1><p class="muted" id="who"></p>
<div class="tabs" id="tabs"><button data-s="pending" aria-pressed="true">Waiting</button><button data-s="approved" aria-pressed="false">Approved</button><button data-s="rejected" aria-pressed="false">Rejected</button></div>
<p id="msg" role="status"></p><div id="list"></div>
</main><script nonce="NONCE">
const $=(i)=>document.getElementById(i);let status='pending';
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e};
async function load(){
  $('msg').textContent='Loading…';$('list').replaceChildren();const mine=status;
  try{
    const r=await fetch('/api/comments/admin/list?status='+mine);const d=await r.json();if(!r.ok)throw new Error(d.error);
    if(mine!==status)return;
    $('who').textContent='Signed in as '+d.moderator;
    $('msg').textContent=d.comments.length?'':(mine==='pending'?'Nothing is waiting.':'None yet.');
    $('list').replaceChildren(...d.comments.map(card));
  }catch(e){$('msg').textContent=e.message||'Could not load the comments.'}
}
function card(c){
  const a=el('article'),top=el('p','muted');top.append(el('strong','',c.name),' · '+c.email+' · '+new Date(c.created_at).toLocaleString()+' · ');
  const l=el('a','',c.page);l.href=c.page;l.target='_blank';l.rel='noopener';top.append(l);
  const row=el('div','row');
  const add=(label,action,cls)=>{const b=el('button',cls,label);b.onclick=()=>decide(c,action,a,b);row.append(b)};
  if(c.status!=='approved')add('Approve','approve','approve');
  if(c.status!=='rejected')add('Reject','reject');
  add('Delete for good','delete','delete');
  a.append(top,el('p','body',c.body),row);return a;
}
async function decide(c,action,a,b){
  if(action==='delete'&&b.dataset.sure!=='1'){b.dataset.sure='1';b.textContent='Press again to delete';return}
  a.querySelectorAll('button').forEach((x)=>x.disabled=true);
  try{
    const r=await fetch('/api/comments/admin/decide',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:c.id,action})});
    if(!r.ok)throw new Error((await r.json()).error);
    a.remove();$('msg').textContent={approve:'Approved. It is on the page now.',reject:'Rejected.',delete:'Deleted.'}[action]+($('list').children.length?'':' Nothing else here.');
  }catch(e){$('msg').textContent=e.message;a.querySelectorAll('button').forEach((x)=>x.disabled=false)}
}
$('tabs').onclick=(e)=>{const b=e.target.closest('button');if(!b)return;status=b.dataset.s;for(const x of $('tabs').children)x.setAttribute('aria-pressed',x===b);load()};
load();
</script></body></html>`;
