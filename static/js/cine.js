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
