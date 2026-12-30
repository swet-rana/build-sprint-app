// Measure the real fixed menu, including any phone home-bar padding.
export function navigationClearance(viewportHeight, menuTop, actionTop = menuTop) {
 const menu = Math.max(0, Math.ceil(viewportHeight - menuTop)) + 16;
 return {menu, content: Math.max(menu, Math.max(0, Math.ceil(viewportHeight - actionTop)) + 16)};
}
export function reserveBottomNavigation(target = window) {
 const doc=target.document,nav=doc.querySelector('.view-tabs');if(!nav)return;
 let queued=false;
 const observed=new WeakSet();
 const resize=new target.ResizeObserver(schedule);
 function update(){
  queued=false;const top=nav.getBoundingClientRect().top;
  const bar=doc.querySelector('.reports-selection-bar');
  let actionTop=top;
  if(bar&&bar.getClientRects().length&&target.getComputedStyle(bar).position==='fixed'){
   actionTop=Math.min(top,bar.getBoundingClientRect().top);
   if(!observed.has(bar)){resize.observe(bar);observed.add(bar);}
  }
  const gap=navigationClearance(target.innerHeight,top,actionTop);
  doc.documentElement.style.setProperty('--bottom-menu-clearance',`${gap.menu}px`);
  doc.documentElement.style.setProperty('--bottom-actions-clearance',`${gap.content}px`);
 }
 function schedule(){if(!queued){queued=true;target.requestAnimationFrame(update);}}
 resize.observe(nav);
 const changes=new target.MutationObserver(schedule);
 changes.observe(doc.querySelector('main'),{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','class']});
 target.addEventListener('resize',schedule);target.visualViewport?.addEventListener('resize',schedule);
 update();
 return ()=>{resize.disconnect();changes.disconnect();target.removeEventListener('resize',schedule);target.visualViewport?.removeEventListener('resize',schedule);};
}

export function placeGuestNotice(doc,view){
 const slot=doc.querySelector('#guest-recovery-banner-root');if(!slot)return;
 if(view==='home')doc.querySelector('.home-resting').append(slot);
 else doc.querySelector('main').prepend(slot);
}
