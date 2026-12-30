import assert from 'node:assert/strict';
// Run against the isolated loopback preview with the real guest-note markup.
// A real Chrome standalone window and safe-area overrides exercise app CSS;
// they are not a claim of physical iPhone testing.
export async function checkHomeClearance(page,{origin='http://localhost:5195',mode='browser',artifacts}={}){
 assert(['localhost','127.0.0.1'].includes(new URL(origin).hostname));
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 let scenarios=0,pages=0;
 for(const [width,height] of [[390,844],[390,664],[1440,780]])for(const inset of width<760?[0,34]:[0]){
  await page.setViewportSize({width,height});
  await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:0,right:0,bottom:inset}});
  await page.locator('#home-tab').click();await page.evaluate(()=>window.scrollTo(0,0));await page.evaluate(()=>document.fonts.ready);
  await page.waitForFunction(()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bottom-menu-clearance'))>0);
  // Allow both the resize observer and its animation-frame write to settle.
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const result=await page.evaluate(()=>{
   const b=document.querySelector('#home-begin'),r=b.getBoundingClientRect(),menu=document.querySelector('.view-tabs').getBoundingClientRect(),slot=document.querySelector('#guest-recovery-banner-root');
   return {buttonTop:r.top,buttonBottom:r.bottom,buttonHeight:r.height,menuTop:menu.top,scrollY,hit:document.elementFromPoint(r.left+r.width/2,r.bottom-4)?.closest('#home-begin')===b,noteBelow:slot.getBoundingClientRect().top>=r.bottom,href:slot.querySelector('a')?.href,overflow:document.documentElement.scrollWidth>innerWidth,standalone:matchMedia('(display-mode: standalone)').matches};
  });
  assert.equal(result.standalone,mode==='standalone','Installed display mode must really be active in the browser');
  assert.equal(result.scrollY,0);assert(result.buttonTop>=0);assert(result.buttonHeight>=44);assert(result.buttonBottom<=result.menuTop-12,JSON.stringify({mode,width,height,inset,...result}));assert(result.hit);assert(result.noteBelow);assert.equal(result.href,'https://zealous-kiwi-423.convex.site/#profile');assert(!result.overflow);
  if(artifacts&&mode==='browser'&&inset===0)await page.screenshot({path:`${artifacts}/after-${width}x${height}.png`});
  await page.locator('#home-begin').click();assert.equal(await page.locator('#reports-tab').getAttribute('aria-pressed'),'true');
  for(const view of ['home','reports','summary','profile']){
   await page.locator(`#${view}-tab`).click();
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   await page.evaluate(()=>{window.scrollTo(0,document.documentElement.scrollHeight);const main=document.querySelector('main');main.scrollTop=main.scrollHeight;});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const bottom=await page.evaluate(view=>{const main=document.querySelector('main'),el=view==='home'?document.querySelector('#guest-recovery-banner-root a'):document.querySelector('.page-footer a:last-child'),r=el.getBoundingClientRect(),n=document.querySelector('.view-tabs').getBoundingClientRect(),bar=document.querySelector('.reports-selection-bar'),limit=bar?.getClientRects().length&&getComputedStyle(bar).position==='fixed'?Math.min(n.top,bar.getBoundingClientRect().top):n.top;return {reserve:getComputedStyle(document.documentElement).getPropertyValue('--bottom-actions-clearance'),padding:getComputedStyle(main).paddingBottom,mainBottom:main.getBoundingClientRect().bottom,bodyScroll:document.documentElement.scrollTop,scrollHeight:document.documentElement.scrollHeight,bottom:r.bottom,top:r.top,limit,hit:document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===el,overflow:document.documentElement.scrollWidth>innerWidth};},view);
   assert(bottom.top>=0&&bottom.bottom<=bottom.limit-8,JSON.stringify({mode,view,width,height,inset,...bottom}));assert(bottom.hit);assert(!bottom.overflow);pages++;
  }
  scenarios++;console.log(`PASS ${mode} ${width}x${height}, home bar ${inset}px: CTA bottom ${result.buttonBottom.toFixed(1)} < menu ${result.menuTop.toFixed(1)}; all four page bottoms accessible.`);
 }
 await cdp.detach();return {scenarios,pages};
}
