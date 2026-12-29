import {illuminate,paintBackground,startStandbySky} from './demo-effects.mjs';

// Measure the outgoing light before changing the layout. Motion never drives the study clock.
export function createScene(main,reduced){
  const paint=document.querySelector('#demoPaint'),sky=document.querySelector('#standbyBackdrop');
  const sea=document.querySelector('#waterField');
  const blue=page=>['water','seat','two','ready','med'].includes(page);
  const skyPages=['home','wake','setup','focus'];
  let page='',orb,stopOrb,stopSky;
  let animations=[];
  const cleanups=new Set();
  function animate(el,frames,duration,delay=0,easing='cubic-bezier(.22,.7,.21,1)'){
    const animation=el.animate(frames,{duration,delay,fill:'backwards',easing});
    animations.push(animation);
    return animation;
  }
  function retire(animation,cleanup){
    // A frame can be painted between the final keyframe and the finish callback.
    animation.effect.updateTiming({fill:'both'});
    cleanups.add(cleanup);
    animation.onfinish=()=>{if(cleanups.delete(cleanup))cleanup();};
  }
  function clear(){
    for(const animation of animations)animation.cancel();
    for(const cleanup of cleanups)cleanup();
    animations=[];cleanups.clear();
  }
  reduced.addEventListener('change',clear);
  function showSky(visible){
    sky.hidden=!visible;
    if(visible&&!stopSky)stopSky=startStandbySky(sky.querySelector('canvas'),reduced);
    if(!visible&&stopSky){stopSky();stopSky=null;}
  }
  function fit(from,to){
    const dx=from.x+from.width/2-to.x-to.width/2;
    const dy=from.y+from.height/2-to.y-to.height/2;
    return 'translate('+dx+'px,'+dy+'px) scale('+from.width/to.width+')';
  }
  function releaseOrb(){
    stopOrb?.();stopOrb=null;orb=null;
  }
  function mount(){
    const slot=main.querySelector('.demo-light-slot');
    if(!slot){releaseOrb();return;}
    if(!orb){
      orb=document.createElement('canvas');
      orb.width=640;orb.height=640;orb.setAttribute('aria-hidden','true');
      stopOrb=illuminate(orb,reduced);
    }
    orb.className='demo-light '+slot.className.replace('demo-light-slot','').trim();
    slot.replaceWith(orb);
  }
  function detachOrb(rect){
    const ball=orb;
    releaseOrb();
    ball.className='light-burst';
    Object.assign(ball.style,{left:rect.x+'px',top:rect.y+'px',width:rect.width+'px',height:rect.height+'px'});
    sea.after(ball);
    return ball;
  }
  function burst(rect){
    // Keep the actual last pulse in place while it fills the viewport.
    const ball=detachOrb(rect);
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    const scale=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))*4.5/rect.width;
    const expand=animate(ball,[
      {transform:'scale(1)',opacity:1,easing:'cubic-bezier(.42,0,.65,1)'},
      {transform:'scale('+scale+')',opacity:1,offset:.61},
      {transform:'scale('+(scale*1.06)+')',opacity:0}
    ],740,0,'linear');
    animate(sea,[{opacity:0},{opacity:1}],190,320);
    retire(expand,()=>{ball.remove();paintBackground(paint,'','water',reduced);});
  }
  function collapse(point){
    const rect=point.getBoundingClientRect();
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2,r=rect.width/2;
    const at=' at '+x+'px '+y+'px)';
    const ease='cubic-bezier(.47,.04,.15,1)';
    const radius=Math.min(innerWidth,innerHeight)*.18;
    const cover=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y))+4;
    const start=cover*.4+radius*.6;
    const shrink=animate(sea,[
      {clipPath:'circle('+cover+'px'+at,opacity:1},
      {clipPath:'circle('+start+'px'+at,opacity:1,offset:.396},
      {clipPath:'circle('+radius+'px'+at,offset:.66,opacity:0},
      {clipPath:'circle('+r+'px'+at,opacity:0}
    ],850,0,ease);
    // The original orb's visible radius is 165 of its 640 canvas pixels.
    const light=document.createElement('canvas');
    light.width=light.height=640;
    light.setAttribute('aria-hidden','true');light.className='light-burst';
    const size=radius*640/165;
    Object.assign(light.style,{width:size+'px',height:size+'px',left:(x-size/2)+'px',top:(y-size/2)+'px'});
    sea.after(light);
    const stop=illuminate(light,reduced);
    const converge=animate(light,[
      {transform:'scale('+cover/radius+')',opacity:0},
      {transform:'scale('+start/radius+')',opacity:0,offset:.396},
      {transform:'scale(1)',opacity:1,offset:.66},
      {transform:'scale('+r/radius+')',opacity:1}
    ],850,0,ease);
    retire(converge,()=>{stop();light.remove();});
    retire(shrink,()=>{sea.hidden=true;});
    animate(point,[{opacity:0},{opacity:1}],200,640);
  }
  function shrinkFocusOrb(markup){
    const from=orb.getBoundingClientRect();
    const readoutBefore=main.querySelector('.focus-readout').getBoundingClientRect();
    clear();
    const ball=detachOrb(from);
    main.innerHTML=markup;
    const point=main.querySelector('.focus-point');
    const target=point.getBoundingClientRect();
    const canvasWidth=target.width*640/330;
    const atPoint={x:target.x+(target.width-canvasWidth)/2,y:target.y+(target.height-canvasWidth)/2,
      width:canvasWidth,height:canvasWidth};
    const shrink=animate(ball,[
      {transform:'none',opacity:1},
      {transform:fit(atPoint,from),opacity:.8,offset:.94},
      {transform:fit(atPoint,from),opacity:0}
    ],720,0,'cubic-bezier(.46,.05,.18,1)');
    retire(shrink,()=>ball.remove());
    const readout=main.querySelector('.focus-readout');
    const offset=readoutBefore.y-readout.getBoundingClientRect().y;
    animate(readout,[{transform:'translateY('+offset+'px)'},{transform:'none'}],720,0,'cubic-bezier(.46,.05,.18,1)');
    animate(point,[{opacity:0},{opacity:1}],230,500);
    animate(main.querySelector('.focus-controls'),[
      {opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'none'}
    ],420,220);
  }
  function update(next,markup,immersive){
    if(page===next){
      if(page==='focus'&&orb?.classList.contains('focus-orb')&&!immersive&&
        !reduced.matches&&!document.hidden)shrinkFocusOrb(markup);
      else {main.innerHTML=markup;mount();}
      return;
    }
    const old=page;
    const motion=!!old&&!reduced.matches&&!document.hidden;
    const rect=motion&&(orb||main.querySelector('.focus-point'))?.getBoundingClientRect();
    const burstNow=rect&&old==='move'&&next==='water';
    const shrink=motion&&blue(old)&&next==='setup';
    const intro=motion&&[old,next].every(p=>p==='home'||p==='wake');
    clear();
    if(orb)for(const a of orb.getAnimations())a.cancel();
    let ghost;
    if(intro||motion&&old==='home'&&next==='setup'){
      ghost=main.querySelector('section').cloneNode(true);
      ghost.className='intro-ghost';ghost.inert=true;
      ghost.setAttribute('aria-hidden','true');
      ghost.querySelectorAll('[data-action]').forEach(b=>b.removeAttribute('data-action'));
      if(!intro){
        const box=main.querySelector('section').getBoundingClientRect();
        Object.assign(ghost.style,{position:'fixed',left:box.x+'px',top:box.y+'px',width:box.width+'px'});
      }
    }
    page=next;
    document.body.dataset.page=page;
    document.body.dataset.theme=page==='move'?'warm':page==='med'?'meditation':blue(page)?'water':'neutral';
    showSky(skyPages.includes(page)||motion&&old==='wake'&&page==='move');
    sea.hidden=!(blue(page)||shrink);
    if(burstNow)burst(rect);
    else paintBackground(paint,old,page,reduced);
    if(page==='move'&&stopSky){
      const fade=animate(sky,[{opacity:1},{opacity:0}],270,520);
      retire(fade,()=>showSky(false));
    }
    const shortcut=rect&&old==='home'&&page==='setup'?detachOrb(rect):null;
    main.innerHTML=markup;mount();
    if(!motion)return;
    const point=main.querySelector('.focus-point');
    if(shrink)collapse(point);
    else if(shortcut){
      // The direct study shortcut takes the shorter route to the same point.
      const a=animate(shortcut,[{transform:'none'},{transform:fit(point.getBoundingClientRect(),rect)}],580);
      retire(a,()=>shortcut.remove());
      animate(point,[{opacity:0},{opacity:1}],200,380);
    }else if(rect&&(orb||point)&&page!=='med'){
      const el=orb||point;
      animate(el,[{transform:fit(rect,el.getBoundingClientRect())},{transform:'none'}],intro||page==='focus'?680:460);
    }else if(page==='focus'&&orb){
      animate(orb,[{transform:'scale(.1)',opacity:0},{transform:'none',opacity:1}],680);
    }
    if(ghost){
      main.append(ghost);
      const fade=animate(ghost,[{opacity:1},{opacity:0}],165,0,'ease-in-out');
      retire(fade,()=>ghost.remove());
    }
    if(page==='setup')animate(document.querySelector('#focusMusic'),[{opacity:0},{opacity:1}],300,shrink?390:120);
    if(intro||burstNow||shrink||blue(page)||page==='setup'||page==='move'){
      const delay=burstNow?560:shrink?510:intro?155:shortcut?205:page==='move'?165:80;
      for(const child of main.firstElementChild.children){
        if(child.matches('canvas,.light-space,.stats,.focus-point'))continue;
        animate(child,[{opacity:0},{opacity:1}],intro?270:370,delay);
      }
    }
  }
  return {update,get light(){return orb;}};
}
