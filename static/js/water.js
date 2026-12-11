// Effetti d'acqua (idea del round 2):
//  - luce che si muove come sotto l'acqua sui blocchi arancioni (canvas[data-caustic])
//  - foto d'apertura che cambiano con una leggera ondulazione (#hero.car)
// Senza WebGL o con "riduci movimento": luce ferma e dissolvenza semplice.
(function(){
  var still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var VS='attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  var CAU='precision mediump float;varying vec2 v;uniform float t;uniform vec2 res;'
   +'void main(){vec2 uv=v*vec2(res.x/res.y,1.)*.75;float tm=t*.18+23.;vec2 p=mod(uv*6.28318,6.28318)-250.;vec2 i=p;float c=1.;'
   +'for(int n=0;n<4;n++){float tt=tm*(1.-(3.5/float(n+1)));i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));'
   +'c+=1./length(vec2(p.x/(sin(i.x+tt)/.005),p.y/(cos(i.y+tt)/.005)));}'
   +'c/=4.;c=1.17-pow(c,1.4);float l=clamp(pow(abs(c),8.),0.,1.);gl_FragColor=vec4(1.,.96,.86,l*.38);}';
  var REV='precision mediump float;varying vec2 v;uniform sampler2D a,b;uniform vec2 ra,rb;uniform float t,k;'
   +'vec2 cv(vec2 u,vec2 s){return (u-.5)*s+.5;}'
   +'void main(){float s=sin(k*3.14159);vec2 o=vec2(sin(v.y*9.+t*1.3),cos(v.x*8.+t*1.1))*.006*s;'
   +'float m=smoothstep(0.,1.,k);vec3 c=mix(texture2D(a,cv(v+o,ra)).rgb,texture2D(b,cv(v-o,rb)).rgb,m);gl_FragColor=vec4(c,1.);}';
  function prog(gl,fs){function sh(ty,s){var o=gl.createShader(ty);gl.shaderSource(o,s);gl.compileShader(o);return o}
    var pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(pr);
    if(!gl.getProgramParameter(pr,gl.LINK_STATUS))return null;gl.useProgram(pr);
    var b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    var l=gl.getAttribLocation(pr,'p');gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);return pr}
  function fit(c,max){var d=Math.min(max||1.5,devicePixelRatio||1),w=Math.round(c.clientWidth*d),h=Math.round(c.clientHeight*d);if(c.width!==w||c.height!==h){c.width=w;c.height=h}}

  // --- luce sott'acqua: un canvas in fondo a ogni blocco arancione
  [].forEach.call(document.querySelectorAll('.sec.orange'),function(sec){
    var c=document.createElement('canvas');c.className='wtr';c.setAttribute('aria-hidden','true');sec.insertBefore(c,sec.firstChild);
    var gl=c.getContext('webgl',{premultipliedAlpha:false,alpha:true});if(!gl){c.remove();return}
    var pr=prog(gl,CAU);if(!pr){c.remove();return}
    gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
    var ut=gl.getUniformLocation(pr,'t'),ur=gl.getUniformLocation(pr,'res'),raf=0,vis=false;
    // orologio della luce: avanza solo mentre si vede, così quando torna sullo schermo riparte da dove era (niente salti)
    var clock=9,last=0;
    function frame(t){fit(c,1);gl.viewport(0,0,c.width,c.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform1f(ut,t);gl.uniform2f(ur,c.width,c.height);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
    function loop(now){if(!vis||document.hidden){last=0;return}if(last)clock+=Math.min(.1,(now-last)/1000);last=now;frame(clock);raf=requestAnimationFrame(loop)}
    function go(){cancelAnimationFrame(raf);last=0;if(vis&&!document.hidden)raf=requestAnimationFrame(loop)}
    frame(clock);c.style.opacity='1';
    if(still)return;
    new IntersectionObserver(function(e){vis=e[0].isIntersecting;go()}).observe(c);
    document.addEventListener('visibilitychange',go);
  });

  // --- carosello d'apertura
  var box=document.querySelector('#hero.car');if(!box)return;
  var s=[].slice.call(box.querySelectorAll('.hero-slide')),n=s.length,cur=0,every=6000;
  var im0=s[0].querySelector('img');im0.loading='eager';im0.fetchPriority='high';
  function fade(){setInterval(function(){if(document.hidden)return;var nx=(cur+1)%n,m=s[nx].querySelector('img');if(!m.complete)return;s[cur].classList.remove('on');s[nx].classList.add('on');cur=nx},every)}
  function start(){
    s.forEach(function(x){x.hidden=false;x.querySelector('img').loading='eager'});
    if(still)return;
    var imgs=s.map(function(x){return x.querySelector('img')});
    Promise.all(imgs.map(function(m){return m.complete&&m.naturalWidth?Promise.resolve():new Promise(function(r){m.addEventListener('load',r);m.addEventListener('error',r)})})).then(function(){
      var c=document.createElement('canvas');c.className='wtr';c.setAttribute('aria-hidden','true');box.appendChild(c);
      var gl=c.getContext('webgl',{antialias:false});var pr=gl&&prog(gl,REV);
      if(!pr){c.remove();return fade()}
      var U=function(k){return gl.getUniformLocation(pr,k)},u={a:U('a'),b:U('b'),ra:U('ra'),rb:U('rb'),t:U('t'),k:U('k')};
      gl.uniform1i(u.a,0);gl.uniform1i(u.b,1);
      var tex=[];
      try{imgs.forEach(function(x){if(!x.naturalWidth)throw 0;var t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
        [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T].forEach(function(w){gl.texParameteri(gl.TEXTURE_2D,w,gl.CLAMP_TO_EDGE)});
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,x);tex.push({t:t,r:x.naturalWidth/x.naturalHeight})})}catch(e){c.remove();return fade()}
      function draw(k,tm){fit(c,2);gl.viewport(0,0,c.width,c.height);var R=c.width/c.height,A=tex[cur],B=tex[(cur+1)%n];
        var cov=function(r){return R>r?[1,r/R]:[R/r,1]};
        gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,A.t);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,B.t);
        gl.uniform2fv(u.ra,cov(A.r));gl.uniform2fv(u.rb,cov(B.r));gl.uniform1f(u.k,k);gl.uniform1f(u.t,tm);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
      draw(0,0);c.style.opacity='1';
      addEventListener('resize',function(){draw(0,0)});
      function go(){if(document.hidden){return setTimeout(go,every)}var t0=performance.now();
        (function step(now){var k=Math.min(1,(now-t0)/1600),e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;draw(e,now/1000);
          if(k<1)requestAnimationFrame(step);else{s[cur].classList.remove('on');cur=(cur+1)%n;s[cur].classList.add('on');draw(0,0);setTimeout(go,every)}})(t0)}
      setTimeout(go,every);
    });
  }
  if(im0.complete)setTimeout(start,800);else im0.addEventListener('load',function(){setTimeout(start,800)});
})();
