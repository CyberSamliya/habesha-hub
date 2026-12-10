// Add a listing, phase 1 of the simplification plan: four choices, nothing typed twice, plain words and a
// "what happens next" note. Runs against the repository files on a local server with synthetic values only.
// Google Forms is never contacted: requests to it are answered locally, so the test reads the prefilled
// address the browser would open instead of sending anything.
const fs=require('fs'),http=require('http'),path=require('path'),assert=require('assert/strict');const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.json':'application/json'};
const FORM='https://docs.google.com/forms/d/e/1FAIpQLSfk9KdeowBKfEt_6edfqKAgMBkuQ9NnJ3jJ4-2lBHf8joMosA/viewform';
const ENTRY={type:'entry.2143705137',name:'entry.1710451381',city:'entry.860530315',state:'entry.447872666',id:'entry.1798896994'};
const PAYMENT=/\$|sponsor|featured|price|payment|\bpaid\b|\bpay\b/i;
const ETHIOPIC=/[ሀ-፿]/;
(async()=>{
 const server=http.createServer((req,res)=>{let f=path.join(root,decodeURIComponent(req.url.split('?')[0]));if(req.url.split('?')[0].endsWith('/'))f=path.join(f,'index.html');if(!f.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(f,(e,b)=>{res.writeHead(e?404:200,{'Content-Type':mime[path.extname(f)]||'text/html'});res.end(e?'Not found':b);});}).listen(0,'127.0.0.1');
 await new Promise(r=>server.on('listening',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch();let count=0;const ok=(c,m)=>{assert.ok(c,m);count++;console.log('PASS '+m);};
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900}});
  await context.addInitScript({path:require.resolve('axe-core/axe.min.js')});
  const opened=[];
  await context.route('https://docs.google.com/**',r=>{opened.push(r.request().url());r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html lang="en"><title>Form stand-in</title><p>Form stand-in</p></html>'});});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  async function axe(label){await p.waitForLoadState('domcontentloaded');const r=await p.evaluate(async()=>{const a=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}});return a.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}));});ok(!r.length,'WCAG automated scan: '+label+' '+JSON.stringify(r));}
  async function fits(label){for(const width of [320,390]){await p.setViewportSize({width,height:900});ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' fits '+width+'px');}await p.setViewportSize({width:1280,height:900});}
  async function language(code,toggle){if(await p.evaluate(()=>document.documentElement.lang)!==code)await p.click(toggle);await p.waitForFunction(c=>document.documentElement.lang===c,code);}
  // Press Continue and read the Google Form address the browser opened.
  async function continueToForm(){const before=opened.length;await Promise.all([p.waitForURL(/docs\.google\.com/),p.click('#submitIntake')]);assert.equal(opened.length,before+1);const u=new URL(p.url());return {u,get:k=>u.searchParams.get(ENTRY[k])};}
  async function stays(label){const before=opened.length;await p.click('#submitIntake');await p.waitForTimeout(300);ok(opened.length===before&&p.url().startsWith(url),label);}

  // ---------- Homepage: one entry point with four choices ----------
  await p.goto(url+'/index.html');
  const tiles=p.locator('#contribute a.contrib');
  ok(await tiles.count()===4,'Add a listing shows 4 choices instead of 9 cards');
  const titles=await tiles.locator('strong').allTextContents();
  assert.deepEqual(titles,['Business or service','Church or organization','Room or rental','Event']);ok(true,'The choices are Business or service, Church or organization, Room or rental and Event');
  assert.deepEqual(await tiles.evaluateAll(as=>as.map(a=>a.getAttribute('href'))),['submission.html?type=add','submission.html?type=church','submission.html?type=housing','submission.html?type=event']);ok(true,'Each choice opens its own form');
  ok((await tiles.locator('span').allTextContents()).every(s=>s.trim().length>20),'Each choice says what belongs in it');
  ok(await p.locator('#contribute a[href*="github.com"]').count()===0,'No GitHub card in the add section');
  ok(await p.locator('#contribute a[href*="type=correction"],#contribute a[href*="type=claim"],#contribute a[href*="type=closed"],#contribute a[href*="type=remove"]').count()===0,'No correction or claim card in the add section');
  const section=await p.innerText('#contribute');
  ok(!PAYMENT.test(section),'The add section never mentions payment');
  ok(/What happens next/.test(section)&&/within 7 days/.test(section)&&section.includes('Needs verification'),'What happens next: reviewed within 7 days, shown first as Needs verification');
  ok(!/Community listed/.test(section),'The note gives one first status, as the plan says');
  ok(await p.getAttribute('.nav-add','href')==='#contribute','Header Add a listing goes to the 4 choices');
  const problem=p.locator('footer a',{hasText:'Report a problem'});
  ok(await problem.count()===1&&await problem.getAttribute('href')==='submission.html?type=correction','The footer has one Report a problem link');
  ok(await p.locator('footer a[href^="https://github.com/CyberSamliya/habesha-hub"]').count()===1,'GitHub moved to the footer');
  await axe('homepage add section, English');
  await p.goto(url+'/events.html');
  const otherProblem=p.locator('footer a',{hasText:'Report a problem'});
  ok(await otherProblem.count()===1&&await otherProblem.getAttribute('href')==='submission.html?type=correction','Other pages have the same Report a problem footer link');
  await p.goto(url+'/index.html');
  await language('am','#langBtn');
  const amTitles=await tiles.locator('strong').allTextContents();
  ok(amTitles.length===4&&amTitles.every((s,i)=>ETHIOPIC.test(s)&&s!==titles[i]),'The 4 choices are in Amharic: '+amTitles.join(' | '));
  ok((await tiles.locator('span').allTextContents()).every(s=>ETHIOPIC.test(s)),'Choice descriptions are in Amharic');
  const amSection=await p.textContent('#contribute');
  ok(/7/.test(amSection)&&amSection.includes('ማረጋገጫ ያስፈልገዋል')&&ETHIOPIC.test(await p.textContent('#contribute .next-steps h3')),'What happens next is in Amharic, with the site\'s Needs verification label');
  ok(ETHIOPIC.test(await p.textContent('footer a[href="submission.html?type=correction"]')),'Report a problem is in Amharic');
  await axe('homepage add section, Amharic');
  await fits('Homepage in Amharic');
  await language('en','#langBtn');

  // ---------- Submission page, add mode ----------
  await p.goto(url+'/submission.html');
  ok(await p.textContent('h1')==='Add a listing','The page opens on Add a listing, the same words as the header button');
  const choices=p.locator('#addChoices input[type=radio]');
  ok(await choices.count()===4&&await p.locator('#addChoices').isVisible(),'The form shows the same 4 choices');
  assert.deepEqual(await choices.evaluateAll(xs=>xs.map(x=>x.value)),['add','church','housing','event']);
  ok(await p.locator('#addChoices input:checked').count()===0,'Nothing is chosen for the visitor');
  ok(await p.locator('#typeField').isHidden(),'No long request-type list when adding');
  ok(await p.locator('#detailsField').isHidden()&&await p.locator('#intakeReview').isHidden()&&await p.locator('#copyIntake').isHidden(),'No details box and no copy and paste step');
  ok(await p.textContent('#submitIntake')==='Continue to Google Form','One button continues to the Google Form');
  ok(!PAYMENT.test(await p.innerText('main')),'The add form never mentions payment');
  ok(!/not saved or sent|Private intake|private intake|Listing ID/.test(await p.textContent('main')),'The confusing lines are gone');
  ok(/within 7 days/.test(await p.innerText('#nextSteps'))&&(await p.innerText('#nextSteps')).includes('Needs verification'),'The form says what happens next');
  await stays('Continue waits until a choice is made');
  ok(await p.evaluate(()=>document.querySelector('#addChoices input').validity.valueMissing),'The browser asks for a choice first');
  await axe('submission add mode, nothing chosen');
  await p.getByRole('radio',{name:/^Business or service/}).check();
  ok(await p.textContent('#nameLabel')==='Business name','The name question fits the choice');
  ok(await p.locator('#proField').isVisible()&&!await p.isChecked('#isProfessional'),'Business offers the licensed professional checkbox');
  ok(await p.locator('#orgKind').isHidden(),'Business does not ask church or organization');
  await stays('Continue waits for name, state and city');
  ok(await p.evaluate(()=>document.getElementById('intakeName').validity.valueMissing),'The name is required for a new listing');
  await p.fill('#intakeName','Test Coffee & Bakery');await p.selectOption('#intakeState','Ohio');await p.fill('#intakeCity','Columbus');
  let r=await continueToForm();
  ok(r.u.origin+r.u.pathname===FORM&&r.u.searchParams.get('usp')==='pp_url','Continue opens the Google Form as a prefilled link');
  ok(r.get('type')==='Add a business or organization'&&r.get('name')==='Test Coffee & Bakery'&&r.get('city')==='Columbus'&&r.get('state')==='Ohio','Business: type, name, city and state carry over, so nothing is typed twice');
  ok(!r.u.searchParams.has(ENTRY.id),'A new listing sends no listing ID');

  await p.goto(url+'/submission.html?type=add&state=Ohio');
  ok(await p.isChecked('#addChoices input[value=add]')&&await p.inputValue('#intakeState')==='Ohio','A state page link opens Business with the state filled in');
  await p.check('#isProfessional');await p.fill('#intakeName','Test Law Office');await p.fill('#intakeCity','Dayton');
  r=await continueToForm();
  ok(r.get('type')==='Add a professional'&&r.get('name')==='Test Law Office'&&r.get('city')==='Dayton'&&r.get('state')==='Ohio','The licensed professional box sends the professional request type');
  await p.goto(url+'/submission.html?type=professional&name=Test%20Clinic');
  ok(await p.isChecked('#addChoices input[value=add]')&&await p.isChecked('#isProfessional')&&await p.inputValue('#intakeName')==='Test Clinic','Old professional links open Business with the box ticked');

  await p.goto(url+'/submission.html?type=church');
  ok(await p.isChecked('#addChoices input[value=church]')&&await p.locator('#orgKind').isVisible()&&await p.locator('#proField').isHidden(),'Church or organization asks which one');
  ok(await p.isChecked('#orgKind input[value=church]'),'A church link starts on Church');
  ok(await p.textContent('#nameLabel')==='Church or organization name','The name question fits a church or organization');
  ok(await p.locator('#nextStatus').isVisible(),'Churches and organizations see the Needs verification step');
  await p.fill('#intakeName','Test Church');await p.selectOption('#intakeState','Georgia');await p.fill('#intakeCity','Atlanta');
  r=await continueToForm();
  ok(r.get('type')==='Add a church'&&r.get('name')==='Test Church'&&r.get('state')==='Georgia','Church sends the church request type');
  await p.goto(url+'/submission.html?type=church');
  await p.getByRole('radio',{name:'Other community organization'}).check();
  await p.fill('#intakeName','Test Youth Soccer Club');await p.selectOption('#intakeState','Texas');await p.fill('#intakeCity','Dallas');
  r=await continueToForm();
  ok(r.get('type')==='Add a business or organization'&&r.get('name')==='Test Youth Soccer Club','An organization uses the business or organization request type');

  await p.goto(url+'/submission.html?type=housing');
  ok(await p.isChecked('#addChoices input[value=housing]')&&await p.textContent('#nameLabel')==='Short title for your post','Room or rental asks for a short post title');
  ok(/home address/i.test(await p.textContent('#nameHint')),'Room or rental warns against a home address');
  ok(await p.locator('#nextStatus').isHidden()&&await p.locator('#nextReview').isVisible(),'Room posts skip the listing status step, which does not apply to them');
  await p.fill('#intakeName','Test room near downtown');await p.selectOption('#intakeState','Minnesota');await p.fill('#intakeCity','Minneapolis');
  r=await continueToForm();
  ok(r.get('type')==='Add housing'&&r.get('name')==='Test room near downtown'&&r.get('city')==='Minneapolis','Room or rental sends the housing request type');

  await p.goto(url+'/submission.html?type=event');
  ok(await p.isChecked('#addChoices input[value=event]')&&await p.textContent('#nameLabel')==='Event name','Event asks for the event name');
  ok(await p.locator('#nextStatus').isHidden(),'Events skip the listing status step');
  await p.fill('#intakeName','Test Community Picnic');await p.selectOption('#intakeState','Virginia');await p.fill('#intakeCity','Alexandria');
  r=await continueToForm();
  ok(r.get('type')==='Submit an event'&&r.get('name')==='Test Community Picnic','Event sends the event request type');

  // Switching choices updates the form without leaving the page.
  await p.goto(url+'/submission.html?type=event');
  await p.getByRole('radio',{name:/^Room or rental/}).check();
  ok(await p.textContent('#nameLabel')==='Short title for your post'&&await p.locator('#proField').isHidden(),'Changing the choice changes the questions');
  await axe('submission add mode, Room or rental');

  // ---------- Report mode: corrections, claims and other reports stay reachable ----------
  await p.goto(url+'/submission.html?type=correction&id=test-id&name=Test%20Business&city=Columbus&state=Ohio');
  ok(await p.textContent('h1')==='Fix a listing or report a problem','A correction link opens the report form');
  ok(await p.locator('#addChoices').isHidden()&&await p.locator('#typeField').isVisible(),'The report form uses its own short list');
  assert.deepEqual(await p.locator('#intakeType option').evaluateAll(os=>os.map(o=>o.value)),['correction','closed','claim','remove','scam','contact']);ok(true,'The report list has 6 options and no paid services');
  ok(await p.inputValue('#intakeType')==='correction'&&await p.inputValue('#intakeName')==='Test Business'&&await p.inputValue('#intakeCity')==='Columbus'&&await p.inputValue('#intakeState')==='Ohio','The listing details are already filled in');
  ok(!PAYMENT.test(await p.innerText('main')),'The report form never mentions payment');
  ok(!/within 7 days/.test(await p.innerText('#nextSteps')),'Reports make no review-time promise the owner did not set');
  await axe('submission report mode');
  r=await continueToForm();
  ok(r.get('type')==='Correct a listing'&&r.get('name')==='Test Business'&&r.get('city')==='Columbus'&&r.get('state')==='Ohio'&&r.get('id')==='test-id','A correction carries the listing ID, name, city and state');
  await p.goto(url+'/submission.html?type=claim&id=test-id&name=Test%20Business&city=Columbus&state=Ohio');
  r=await continueToForm();
  ok(r.get('type')==='Claim a listing'&&r.get('id')==='test-id','A claim from a listing page carries the listing ID');
  await p.goto(url+'/submission.html?type=contact');
  r=await continueToForm();
  ok(r.get('type')==='General question or contact'&&!r.u.searchParams.has(ENTRY.name),'A general question needs no listing details');
  await p.goto(url+'/submission.html?type=scam&name=Test%20room&city=Columbus&state=Ohio');
  ok(await p.inputValue('#intakeType')==='scam','A housing scam link opens the report form');
  await p.goto(url+'/submission.html?type=correction');
  const addLink=p.locator('#switchMode a');
  ok(await addLink.getAttribute('href')==='submission.html','The report form links to Add a listing');
  await p.goto(url+'/submission.html?type=add');
  ok(await p.locator('#switchMode a').getAttribute('href')==='submission.html?type=correction','The add form links to Report a problem');

  // ---------- Business services keep their own email flow ----------
  await p.goto(url+'/submission.html?type=sponsorship');
  ok(await p.inputValue('#intakeType')==='sponsorship'&&await p.locator('#addChoices').isHidden()&&await p.locator('#detailsField').isVisible(),'Sponsorship keeps its inquiry form');
  assert.deepEqual(await p.locator('#intakeType option').evaluateAll(os=>os.map(o=>o.value)),['sponsorship','digital']);ok(true,'Business services list only business services');
  ok(await p.textContent('#submitIntake')==='Review request'&&await p.locator('#nextSteps').isHidden()&&await p.locator('#googleNotice').isHidden(),'Business services do not send people to the Google Form');

  // ---------- Amharic ----------
  await p.goto(url+'/submission.html?type=add');
  await language('am','[data-language-toggle]');
  ok(ETHIOPIC.test(await p.textContent('h1'))&&ETHIOPIC.test(await p.textContent('#addChoices legend'))&&ETHIOPIC.test(await p.textContent('#submitIntake')),'The add form is in Amharic: '+await p.textContent('h1'));
  ok((await p.locator('#addChoices label').allTextContents()).every(s=>ETHIOPIC.test(s)),'The 4 choices are in Amharic on the form');
  for(const id of ['nameLabel','proField','nextSteps','privacyNotice','googleNotice','cityHelp','switchMode'])ok(ETHIOPIC.test(await p.textContent('#'+id)),'Amharic: #'+id);
  await p.selectOption('#intakeState','Ohio');ok(ETHIOPIC.test(await p.textContent('#cityHelp')),'City help stays in Amharic after choosing a state');
  await axe('submission add mode, Amharic');
  await fits('Submission add mode in Amharic');
  await p.fill('#intakeName','Test Coffee');await p.fill('#intakeCity','Columbus');
  r=await continueToForm();
  ok(r.get('type')==='Add a business or organization','In Amharic the Google Form still gets its own English request type');
  await p.goto(url+'/submission.html?type=correction');
  ok(ETHIOPIC.test(await p.textContent('h1'))&&(await p.locator('#intakeType option').allTextContents()).every(s=>ETHIOPIC.test(s)),'The report form is in Amharic');
  await axe('submission report mode, Amharic');
  await language('en','[data-language-toggle]');

  ok(errors.length===0,'No browser JavaScript errors: '+errors.join(';'));
  console.log(count+' add-a-listing checks passed');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
