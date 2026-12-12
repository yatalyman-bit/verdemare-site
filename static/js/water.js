// Effetti d'acqua (idea del round 2):
//  - luce che si muove come sotto l'acqua sui blocchi arancioni (canvas[data-caustic])
//  - foto d'apertura che cambiano con una leggera ondulazione (#hero.car)
// Senza WebGL o con "riduci movimento": luce ferma e dissolvenza semplice.
(function(){
  var still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var VS='attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  function prog2(gl,vs,fs){function sh(ty,src){var o=gl.createShader(ty);gl.shaderSource(o,src);gl.compileShader(o);return o}var pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,vs));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(pr);return gl.getProgramParameter(pr,gl.LINK_STATUS)?pr:null}
  // luce sul fondale, calcolata come quella vera: una griglia di raggi passa da onde reali, si piega e si concentra
  var CV=`attribute vec2 g;uniform float t;uniform vec2 res;uniform float K;uniform float off;varying float I;
void main(){vec2 x=g+vec2(0.,off);float hx=0.,hy=0.,hxx=0.,hyy=0.,hxy=0.;
 for(int i=0;i<16;i++){float fi=float(i);
  float r1=fract(sin(fi*12.9898)*43758.5453),r2=fract(sin(fi*78.233)*12543.31);
  float ang=.6+(r1-.5)*2.2+(fi>11.?r2*6.28:0.);
  float L=mix(520.,70.,pow(r2,.8));
  vec2 kv=vec2(cos(ang),sin(ang))*6.2831/L;
  float w=sqrt(9.81*length(kv)*500.)*.05*(.8+.4*r1);
  float a=L*.0045*mix(1.,.45,fi/15.);
  float ph=dot(kv,x)-w*t+r1*6.28,s=sin(ph),c=cos(ph);
  hx+=a*kv.x*c;hy+=a*kv.y*c;hxx-=a*kv.x*kv.x*s;hyy-=a*kv.y*kv.y*s;hxy-=a*kv.x*kv.y*s;}
 vec2 P=x+K*vec2(hx,hy);
 float d=(1.+K*hxx)*(1.+K*hyy)-K*K*hxy*hxy;
 I=1./max(abs(d),.03);
 vec2 Q=P-vec2(0.,off);gl_Position=vec4(Q.x/res.x*2.-1.,1.-Q.y/res.y*2.,0.,1.);}`;
  var CF='precision highp float;varying float I;uniform float S,secH,offd,ch;void main(){float y=(offd+ch-gl_FragCoord.y)/secH;float e=max(I-1.,0.)*S*smoothstep(0.,.55,y);e=e<.006?0.:e;gl_FragColor=vec4(e,e,e,e);}';
  // raggi che scendono dalla superficie
  var RF='precision highp float;uniform float t,R,secH,offd,ch;uniform vec2 res;void main(){float y=(offd+ch-gl_FragCoord.y)/secH;float ar=res.x/secH;float a=((gl_FragCoord.x/res.x-.5)*ar)/(y+.6);'
   +'float r=pow(.5+.5*sin(a*7.+t*.35),3.)*.55+pow(.5+.5*sin(a*13.-t*.5+1.3),4.)*.45+pow(.5+.5*sin(a*29.+t*.8),6.)*.25;r*=pow(max(1.-y,0.),1.4)*.8+.05*step(y,1.4);'
   +'float l=clamp(r*.5*R,0.,1.);l=l<.006?0.:l;gl_FragColor=vec4(l,l,l,l);}';
  var LUCE={K:300,S:.045,R:.12};   // più leggera (Flavio: "molto più subtle"): partiti da nitidezza 350, intensità 15, raggi 10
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

  // --- luce sott'acqua sui blocchi arancioni.
  // La tela copre solo la parte che si vede (più un margine): leggera anche sul telefono, niente scatti scorrendo.
  // Il disegno è agganciato al blocco, non allo schermo; l'orologio avanza solo mentre si vede.
  [].forEach.call(document.querySelectorAll('.sec.orange'),function(sec){
    var c=document.createElement('canvas');c.className='wtr';c.setAttribute('aria-hidden','true');sec.insertBefore(c,sec.firstChild);
    var gl=c.getContext('webgl',{premultipliedAlpha:true,alpha:true,antialias:true});if(!gl){c.remove();return}
    var M=prog2(gl,CV,CF),RP=prog2(gl,VS,RF);if(!M||!RP){c.remove();return}
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
    var quad=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    var mesh=gl.createBuffer(),n=0,mw=0,mh=0,STEP=innerWidth<700?6:5;
    function grid(w,h){var m=70,nx=Math.ceil((w+2*m)/STEP),ny=Math.ceil((h+2*m)/STEP),v=new Float32Array(nx*ny*12),o=0;
      for(var j=0;j<ny;j++)for(var i=0;i<nx;i++){var x0=i*STEP-m,y0=j*STEP-m,x1=x0+STEP,y1=y0+STEP;v.set([x0,y0,x1,y0,x0,y1,x1,y0,x1,y1,x0,y1],o);o+=12}
      n=o/2;gl.bindBuffer(gl.ARRAY_BUFFER,mesh);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STATIC_DRAW);mw=w;mh=h}
    function U(p,k){return gl.getUniformLocation(p,k)}
    var uM={t:U(M,'t'),res:U(M,'res'),K:U(M,'K'),S:U(M,'S'),off:U(M,'off'),offd:U(M,'offd'),secH:U(M,'secH'),ch:U(M,'ch')},uR={t:U(RP,'t'),R:U(RP,'R'),res:U(RP,'res'),secH:U(RP,'secH'),offd:U(RP,'offd'),ch:U(RP,'ch')};
    var off=-1,cw=0,chh=0,raf=0,vis=false,clock=9,last=0;
    // sposta la tela sulla parte visibile solo quando serve (non a ogni movimento)
    function place(){var r=sec.getBoundingClientRect(),H=sec.offsetHeight,W=sec.clientWidth,vh=innerHeight,ch=Math.min(H,Math.ceil(vh*1.6));
      var top=Math.max(0,Math.min(H-ch,-r.top-(ch-vh)/2));
      if(off<0||W!==cw||ch!==chh||-r.top<off||-r.top+vh>off+ch){off=Math.round(top);cw=W;chh=ch;c.style.top=off+'px';c.style.height=ch+'px';c.style.bottom='auto';return true}return false}
    function frame(t){place();var d=Math.min(devicePixelRatio||1,innerWidth<700?1.25:1.5),w=Math.round(cw*d),h=Math.round(chh*d);
      if(c.width!==w||c.height!==h){c.width=w;c.height=h}if(mw!==cw||mh!==chh)grid(cw,chh);
      var H=sec.offsetHeight;gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(RP);gl.bindBuffer(gl.ARRAY_BUFFER,quad);var l=gl.getAttribLocation(RP,'p');gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);
      gl.uniform1f(uR.t,t);gl.uniform1f(uR.R,LUCE.R);gl.uniform2f(uR.res,w,h);gl.uniform1f(uR.secH,Math.min(H,1100)*d);gl.uniform1f(uR.offd,off*d);gl.uniform1f(uR.ch,h);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      gl.useProgram(M);gl.bindBuffer(gl.ARRAY_BUFFER,mesh);l=gl.getAttribLocation(M,'g');gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,2,gl.FLOAT,false,0,0);
      gl.uniform1f(uM.t,t);gl.uniform2f(uM.res,cw,chh);gl.uniform1f(uM.K,LUCE.K);gl.uniform1f(uM.S,LUCE.S);gl.uniform1f(uM.off,off);gl.uniform1f(uM.offd,off*d);gl.uniform1f(uM.secH,Math.min(H,1100)*d);gl.uniform1f(uM.ch,h);
      gl.drawArrays(gl.TRIANGLES,0,n)}
    function loop(now){if(!vis||document.hidden){last=0;return}if(document.documentElement.classList.contains('menu-open')){last=0;raf=setTimeout(function(){requestAnimationFrame(loop)},300);return}if(last)clock+=Math.min(.1,(now-last)/1000);last=now;frame(clock);raf=requestAnimationFrame(loop)}
    function go(){cancelAnimationFrame(raf);clearTimeout(raf);last=0;if(vis&&!document.hidden)raf=requestAnimationFrame(loop)}
    frame(clock);c.style.opacity='1';
    addEventListener('resize',function(){off=-1;if(!vis)frame(clock)});
    if(still)return;
    new IntersectionObserver(function(e){vis=e[0].isIntersecting;go()}).observe(sec);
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
