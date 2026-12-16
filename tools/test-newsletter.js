// Browser tests for the newsletter signup (newsletter.html): closed state, Brevo address check, validation,
// what is sent to Brevo, the confirmation notice, Amharic text, accessibility and phone width.
// Brevo is never contacted: requests to sibforms.com are intercepted.
const fs=require('fs'),http=require('http'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),mime={'.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml'};
const BREVO='https://abc123.sibforms.com/serve/TESTFORM';
(async()=>{
 const server=http.createServer((req,res)=>{const f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(!f.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(f,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(f)]||'text/html'});res.end(e?'Not found':b);});}).listen(0,'127.0.0.1');
 await new Promise(r=>server.on('listening',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();let count=0;const ok=(c,m)=>{assert.ok(c,m);count++;console.log('PASS '+m);};
 try{
  async function open(config,query=''){
   const context=await browser.newContext();await context.addInitScript({path:require.resolve('axe-core/axe.min.js')});
   const posts=[];const errors=[];
   if(config!==null)await context.route('**/newsletter-config.js*',r=>r.fulfill({contentType:'text/javascript',body:'window.HH_NEWSLETTER={brevoFormAction:'+JSON.stringify(config)+'};'}));
   await context.route('https://**.sibforms.com/**',r=>{posts.push({url:r.request().url(),method:r.request().method(),body:r.request().postData()||''});r.fulfill({contentType:'text/html',body:'<!doctype html><title>Brevo stub</title><p>stub</p>'});});
   const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(url+'/newsletter.html'+query);return {p,posts,errors,context};
  }
  async function axe(p,label){const r=await p.evaluate(async()=>{const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});ok(!r.length,'WCAG automated scan: '+label+' '+JSON.stringify(r));}

  // 1. With no Brevo address the form is closed: nothing can be collected.
  {const {p,posts,errors,context}=await open('');
   ok(await p.isVisible('#newsletterClosed'),'Empty config shows "Signup opens soon"');
   ok(await p.isDisabled('#newsletterEmail')&&await p.isDisabled('#newsletterSubmit'),'Empty config disables the form');
   ok(!(await p.getAttribute('#newsletterForm','action')),'Empty config sets no form action');
   ok(await p.locator('#newsletterClosed a[href^="mailto:info@habeshahubusa.com"]').count()===1,'Closed notice offers the email fallback');
   ok((await p.getAttribute('meta[http-equiv="Content-Security-Policy"]','content')).includes("form-action 'self' https://*.sibforms.com https://habeshahubusa.com https://www.habeshahubusa.com;"),'Page CSP allows posting to Brevo and Brevo\'s redirect back to this site only');
   await axe(p,'closed state');ok(posts.length===0&&errors.length===0,'Closed state: no Brevo request, no JavaScript errors');await context.close();}

  // 2. A non-Brevo or non-HTTPS address is refused.
  for(const bad of ['https://evil.example.com/serve/x','http://abc123.sibforms.com/serve/x','https://sibforms.com.evil.example/serve/x','javascript:alert(1)']){
   const {p,context}=await open(bad);ok(await p.isVisible('#newsletterClosed')&&await p.isDisabled('#newsletterSubmit'),'Refuses form address '+bad);await context.close();}

  // 3. Configured: validation, then a correct post to Brevo.
  {const {p,posts,errors,context}=await open(BREVO);
   ok(await p.isHidden('#newsletterClosed'),'Configured form is open');
   ok((await p.getAttribute('#newsletterForm','action'))===BREVO,'Form posts to the configured Brevo address');
   ok(await p.isHidden('.hp input')||await p.locator('.hp').evaluate(e=>e.getBoundingClientRect().left<0),'Spam trap field is off screen');
   await axe(p,'open state');
   await p.click('#newsletterSubmit');
   ok(await p.isVisible('#newsletterEmailError'),'Empty email shows an error');ok(await p.evaluate(()=>document.activeElement.id)==='newsletterEmail','Focus moves to the email field');
   ok((await p.getAttribute('#newsletterEmail','aria-invalid'))==='true','Email field marked invalid');
   await axe(p,'validation errors shown');
   await p.fill('#newsletterEmail','not-an-email');await p.click('#newsletterSubmit');ok(await p.isVisible('#newsletterEmailError'),'Malformed email shows an error');
   await p.fill('#newsletterEmail','  member@example.com ');ok(await p.isHidden('#newsletterEmailError'),'Error clears once the email is valid');
   await p.click('#newsletterSubmit');ok(await p.isVisible('#newsletterConsentError'),'Missing consent shows an error');ok(await p.evaluate(()=>document.activeElement.id)==='newsletterConsent','Focus moves to the consent box');
   ok(posts.length===0,'Nothing is sent while the form is invalid');
   await p.check('#newsletterConsent');ok(await p.isHidden('#newsletterConsentError'),'Consent error clears when ticked');
   await Promise.all([p.waitForURL(/sibforms\.com/),p.click('#newsletterSubmit')]);
   ok(posts.length===1&&posts[0].method==='POST'&&posts[0].url===BREVO,'One POST goes to Brevo');
   const body=new URLSearchParams(posts[0].body);
   ok(body.get('EMAIL')==='member@example.com','Brevo receives the trimmed email');ok(body.get('OPT_IN')==='1','Brevo receives the consent');
   ok(body.get('email_address_check')===''&&body.get('locale')==='en','Brevo receives the empty spam trap and locale');
   ok([...body.keys()].sort().join()==='EMAIL,OPT_IN,email_address_check,locale','Nothing else is sent: '+[...body.keys()].join());
   ok(errors.length===0,'Configured state: no JavaScript errors '+errors.join(';'));await context.close();}

  // 3b. Brevo answers a signup with a redirect back to the site. The page's form-action rule must allow it,
  // or the browser blocks the whole submission (this happened on the live site on 2026-12-16).
  {const context=await browser.newContext();const errors=[];
   await context.route('**/newsletter-config.js*',r=>r.fulfill({contentType:'text/javascript',body:'window.HH_NEWSLETTER={brevoFormAction:'+JSON.stringify(BREVO)+'};'}));
   await context.route('https://**.sibforms.com/**',r=>r.fulfill({status:302,headers:{location:url+'/newsletter.html?subscribed=1'}}));
   const p=await context.newPage();const csp=[];p.on('console',m=>{if(/Content Security Policy/i.test(m.text()))csp.push(m.text());});p.on('pageerror',e=>errors.push(e.message));
   await p.goto(url+'/newsletter.html');await p.fill('#newsletterEmail','member@example.com');await p.check('#newsletterConsent');
   await Promise.all([p.waitForURL(/subscribed=1/,{timeout:10000}).catch(()=>{}),p.click('#newsletterSubmit')]);
   ok(/subscribed=1/.test(p.url())&&await p.isVisible('#newsletterDone'),'Redirect from Brevo back to the page is allowed and shows "check your inbox" '+csp.join(';'));
   ok(csp.length===0&&errors.length===0,'No CSP violations during a full signup round trip');await context.close();}

  // 4. Brevo sends people back with ?subscribed=1.
  {const {p,context}=await open(BREVO,'?subscribed=1');ok(await p.isVisible('#newsletterDone'),'Return from Brevo shows "check your inbox"');await axe(p,'confirmation notice');await context.close();}

  // 5. Amharic and phone width.
  {const {p,errors,context}=await open(BREVO,'?subscribed=1');
   await p.locator('[data-language-toggle]').click();await p.waitForFunction(()=>document.documentElement.lang==='am');
   ok((await p.textContent('h1')).includes('ማህበረሰብ'),'Heading switches to Amharic: '+await p.textContent('h1'));
   ok((await p.textContent('#newsletterSubmit')).includes('ይመዝገቡ'),'Button switches to Amharic');
   await axe(p,'Amharic');
   for(const width of [320,390,768,1280]){await p.setViewportSize({width,height:900});ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Amharic page fits '+width+'px');}
   await p.locator('[data-language-toggle]').click();await p.waitForFunction(()=>document.documentElement.lang==='en');ok((await p.textContent('h1')).startsWith('Stay connected'),'English restored');
   ok(errors.length===0,'Language switch: no JavaScript errors');await context.close();}

  // 6. Entry points link to the page.
  for(const [file,label] of [['join.html','Get the newsletter'],['community.html','Subscribe'],['events.html','Get events by email']]){
   const s=fs.readFileSync(path.join(root,file),'utf8');ok(s.includes('href="newsletter.html"')&&s.includes('>'+label+'<'),file+' links to the newsletter');}
  ok(fs.readFileSync(path.join(root,'privacy.html'),'utf8').includes('id="newsletter"'),'Privacy policy has a newsletter section');
  {global.window={};eval(fs.readFileSync(path.join(root,'newsletter-config.js'),'utf8'));const a=global.window.HH_NEWSLETTER.brevoFormAction;delete global.window;
   ok(a===''||(/^https:\/\/[a-z0-9]+\.sibforms\.com\/serve\/[A-Za-z0-9_\-=]+$/.test(a)),'Shipped config is empty or a Brevo form address: '+(a||'(empty)').slice(0,40));}
  // The shipped config, as it is, opens the form.
  {const context=await browser.newContext();const p=await context.newPage();await p.goto(url+'/newsletter.html');const shipped=fs.readFileSync(path.join(root,'newsletter-config.js'),'utf8');
   if(/brevoFormAction:\s*'https/.test(shipped)){ok(await p.isHidden('#newsletterClosed')&&await p.isEnabled('#newsletterSubmit'),'Shipped config opens the signup form');ok((await p.getAttribute('#newsletterForm','action')).startsWith('https://')&&(await p.getAttribute('#newsletterForm','action')).includes('.sibforms.com/serve/'),'Shipped form posts to Brevo');}
   await context.close();}
  console.log(count+' newsletter checks passed');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
