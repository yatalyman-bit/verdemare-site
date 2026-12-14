// Pulsante "Sea in Peniche" in apertura: onde e vento di adesso nel pulsante, previsioni di 3 giorni nel riquadro.
(function(){
  var b=document.getElementById('sea-btn'),d=document.getElementById('sea-d');if(!b||!d)return;
  var v=document.getElementById('sea-v'),body=document.getElementById('sea-body'),data=null,failed=false;
  var esc=function(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
  var sky=function(c){return c==null?'':c===0?'☀️':c<=2?'🌤️':c===3?'☁️':c<=48?'🌫️':c<=67?'🌧️':c<=77?'🌨️':c<=82?'🌦️':'⛈️'};
  var day=function(s,i){if(i===0)return 'Today';if(i===1)return 'Tomorrow';return new Date(s+'T12:00:00').toLocaleDateString('en-GB',{weekday:'long'})};
  function render(){
    if(failed){body.innerHTML='<p class="muted">The forecast isn\'t available right now. Try again in a bit.</p>';return}
    if(!data)return;var n=data.now;
    body.innerHTML='<div class="sea-now"><div><b>'+esc(n.wave)+' m</b><span>waves · '+esc(n.period)+' s · from '+esc(n.wdir)+'</span></div><div><b>'+esc(n.wind)+' km/h</b><span>wind from '+esc(n.windDir)+(n.gust?' · gusts '+esc(n.gust):'')+'</span></div><div><b>'+esc(n.water)+'°C</b><span>water'+(n.temp!=null?' · air '+esc(n.temp)+'°C':'')+'</span></div></div>'
     +data.days.map(function(x,i){return '<div class="sea-day"><h3>'+day(x.date,i)+' <span>☀ '+esc(x.sunrise)+' – '+esc(x.sunset)+'</span></h3>'
       +x.slots.map(function(s){return '<div class="sea-s"><span class="sea-k">'+esc(s.label)+'</span><span>'+sky(s.code)+'</span><span><b>'+esc(s.wave)+' m</b> · '+esc(s.period)+' s</span><span>'+esc(s.wind)+' km/h '+esc(s.windDir)+'</span></div>'}).join('')+'</div>'}).join('');
  }
  fetch('/api/sea').then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){data=j;v.textContent=j.now.wave+' m · '+j.now.period+' s';b.classList.add('ok');render()}).catch(function(){failed=true;render()});
  b.addEventListener('click',function(){render();if(d.showModal)d.showModal();else d.setAttribute('open','')});
  document.getElementById('sea-x').addEventListener('click',function(){d.close?d.close():d.removeAttribute('open')});
  d.addEventListener('click',function(e){if(e.target===d)d.close()});
})();
