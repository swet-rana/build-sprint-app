import test from 'node:test';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';
import {navigationClearance,placeGuestNotice,reserveBottomNavigation} from '../src/navigation-clearance.js';
test('menu reserve follows the measured top at all three reported viewport sizes',()=>{
 for(const [height,top] of [[844,770],[664,590],[780,682]])assert.equal(navigationClearance(height,top).menu,height-top+16);
});
test('phone home-bar height and a floating selection bar are included in content clearance',()=>{
 assert.deepEqual(navigationClearance(844,736),{menu:124,content:124});assert.deepEqual(navigationClearance(844,736,660),{menu:124,content:200});
});
test('guest note moves after the Home button without replacing its link or state',()=>{
 const dom=new JSDOM('<main><div id="guest-recovery-banner-root"><a href="https://zealous-kiwi-423.convex.site/#profile">Guest reports</a></div><div class="home-resting"><button id="home-begin">Begin now</button></div></main>');const doc=dom.window.document,slot=doc.querySelector('#guest-recovery-banner-root'),link=slot.firstChild;let clicked=0;link.addEventListener('click',e=>{e.preventDefault();clicked++;});
 placeGuestNotice(doc,'home');assert.equal(doc.querySelector('#home-begin').nextElementSibling,slot);assert.equal(slot.firstChild,link);link.click();assert.equal(clicked,1);
 for(const view of ['reports','summary','profile']){placeGuestNotice(doc,view);assert.equal(doc.querySelector('main').firstChild,slot);assert.equal(slot.firstChild,link);placeGuestNotice(doc,'home');}
 assert.equal(link.href,'https://zealous-kiwi-423.convex.site/#profile');dom.window.close();
});
test('menu observer updates the real reserve after a viewport resize and can be cleaned up',()=>{
 const dom=new JSDOM('<main><nav class="view-tabs"></nav></main>'),doc=dom.window.document;let top=770;doc.querySelector('nav').getBoundingClientRect=()=>({top});let callback,removed=0;
 const target={document:doc,innerHeight:844,requestAnimationFrame:f=>f(),ResizeObserver:class{observe(){}disconnect(){removed++;}},MutationObserver:class{observe(){}disconnect(){removed++;}},addEventListener:(_name,f)=>{callback=f;},removeEventListener:()=>{removed++;}};
 const cleanup=reserveBottomNavigation(target);assert.equal(doc.documentElement.style.getPropertyValue('--bottom-menu-clearance'),'90px');target.innerHeight=664;top=556;callback();assert.equal(doc.documentElement.style.getPropertyValue('--bottom-menu-clearance'),'124px');cleanup();assert.equal(removed,3);dom.window.close();
});
