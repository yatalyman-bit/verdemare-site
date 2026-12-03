// Menu trasparente sopra le foto in apertura, pieno quando scorri; dissolvenza dei blocchi mentre entrano.
(function(){
  var nav=document.querySelector('.nav');
  function f(){nav&&nav.classList.toggle('solid',window.scrollY>40)}
  f();window.addEventListener('scroll',f,{passive:true});
  if(!('IntersectionObserver' in window)||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  var els=document.querySelectorAll('main .sec h2, main .sec .rv, main .strip, main .split > *, main .tiles > *, main .scards > *, main .bigbg .wrap');
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'});
  [].forEach.call(els,function(el){if(el.getBoundingClientRect().top>innerHeight){el.classList.add('rv-o');io.observe(el)}});
})();
// Frecce delle strisce di foto
document.addEventListener('click',function(e){var b=e.target.closest('.strip-nav button');if(!b)return;var s=b.closest('.strip-w').querySelector('.strip');s.scrollBy({left:(+b.dataset.d)*Math.min(s.clientWidth*.8,760),behavior:'smooth'})});
// Pulsante pausa sui video grandi che partono da soli
[].forEach.call(document.querySelectorAll('.cine-bg video, .bigbg video'),function(v){
  var host=v.closest('.cine, .bigbg');var b=document.createElement('button');b.type='button';b.className='vpause';
  var P='<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" fill="currentColor"/><rect x="9.5" y="2" width="3.5" height="12" fill="currentColor"/></svg>',
      G='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2l10 6-10 6z" fill="currentColor"/></svg>';
  function set(){var p=v.paused;b.innerHTML=p?G:P;b.setAttribute('aria-label',p?'Play the video':'Pause the video')}
  b.addEventListener('click',function(e){e.preventDefault();e.stopPropagation();v.paused?v.play():v.pause();set()});
  v.addEventListener('play',set);v.addEventListener('pause',set);set();host.appendChild(b);
});
// Audio on/off sul reel in stile social
[].forEach.call(document.querySelectorAll('.ig-snd'),function(b){var v=b.parentNode.querySelector('video');
  b.addEventListener('click',function(){v.muted=!v.muted;if(!v.muted)v.play();b.classList.toggle('on',!v.muted);b.setAttribute('aria-label',v.muted?'Turn sound on':'Turn sound off')})});
