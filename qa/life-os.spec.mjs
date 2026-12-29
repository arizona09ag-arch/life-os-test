import {test,expect} from '@playwright/test';
const base='http://127.0.0.1:8080';
test.beforeEach(async({page})=>{await page.goto(base+'/work/');});
test('startup and unique DOM ids',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.reload();
 await expect(page.locator('#calendarGrid')).toBeVisible();
 expect(await page.evaluate(()=>{const ids=[...document.querySelectorAll('[id]')].map(e=>e.id);return ids.length===new Set(ids).size})).toBe(true);
 expect(errors).toEqual([]);
});
test('exactly one today in month',async({page})=>{
 await page.evaluate(()=>goToday());await expect(page.locator('.daycell.today')).toHaveCount(1);
});
test('weekly layout and navigation',async({page})=>{
 await page.evaluate(()=>{setView('week');if(!state.compact)switchWeek()});
 await expect(page.locator('#columns .stackDay')).toHaveCount(7);
 await expect(page.locator('#columns .now')).toHaveCount(1);
 await page.evaluate(()=>moveDay(7));await expect(page.locator('#columns .now')).toHaveCount(0);
});
test('recurrence and isolated completion',async({page})=>{
 const result=await page.evaluate(()=>{const t={id:'qa',title:'QA',client:state.clients[0].id,date:'2026-12-01',time:'',minutes:0,deadline:'',done:false,moves:0,repeat:{unit:'day',interval:1,end:'count',count:3,days:[]},exceptions:{'2026-12-02':{done:true}}};return occurrencesBetween([t],'2026-12-01','2026-12-31').map(o=>[o.date,o.done])});
 expect(result).toEqual([['2026-12-01',false],['2026-12-02',true],['2026-12-03',false]]);
});
test('backup roundtrip',async({page})=>{
 expect(await page.evaluate(()=>JSON.stringify(normalizeState(JSON.parse(JSON.stringify(state))))===JSON.stringify(normalizeState(state)))).toBe(true);
});
test('ICS all-day and duplicates',async({page})=>{
 const result=await page.evaluate(()=>{const data=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-unique','DTSTART;VALUE=DATE:20261229','DTEND;VALUE=DATE:20261230','SUMMARY:QA test','END:VEVENT','END:VCALENDAR'].join('\r\n');const p=parseIcs(data);return {count:p.rows.length,date:p.rows[0]?.date,time:p.rows[0]?.time,unique:newIcs([...p.rows,...p.rows],state.clients[0].id).length}});
 expect(result).toEqual({count:1,date:'2026-12-29',time:'',unique:1});
});
test('mobile viewport',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.reload();
 await expect(page.locator('#calendarGrid')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2)).toBe(true);
});
test('personal startup',async({page})=>{const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/');expect(errors).toEqual([]);});

test('distinct ICS events with identical title and date must survive',async({page})=>{
 const n=await page.evaluate(()=>newIcs([{icsId:'qa-a',title:'QA same',date:'2026-12-29',time:''},{icsId:'qa-b',title:'QA same',date:'2026-12-29',time:''}],state.clients[0].id).length);
 expect(n).toBe(2);
});
test('moved recurrence enters target date',async({page})=>{
 const n=await page.evaluate(()=>{const t={id:'qa',title:'QA',client:state.clients[0].id,date:'2026-12-01',time:'',minutes:0,deadline:'',repeat:{unit:'day',interval:1,end:'count',count:2,days:[]},exceptions:{'2026-12-02':{date:'2026-12-10'}}};return occurrencesBetween([t],'2026-12-10','2026-12-10').length});expect(n).toBe(1);
});
test('invalid backup rejected',async({page})=>{expect(await page.evaluate(()=>{try{normalizeState({clients:[],tasks:[]});return false}catch{return true}})).toBe(true)});
test('calendar filtering',async({page})=>{await page.evaluate(()=>toggleAll(false));await expect(page.locator('.cal-event')).toHaveCount(0);await page.evaluate(()=>toggleAll(true));});
test('storage survives reload',async({page})=>{await page.evaluate(()=>{state.displayName='QA synthetic';update()});await page.reload();expect(await page.evaluate(()=>state.displayName)).toBe('QA synthetic')});
test('leap year date validation',async({page})=>{expect(await page.evaluate(()=>[validDate('2028-02-29'),validDate('2027-02-29')])).toEqual([true,false])});
test('ICS cancelled event excluded',async({page})=>{expect(await page.evaluate(()=>parseIcs(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-cancel','DTSTART;VALUE=DATE:20261229','SUMMARY:QA','STATUS:CANCELLED','END:VEVENT','END:VCALENDAR'].join('\r\n')).rows.length)).toBe(0)});
test('task text is escaped',async({page})=>{expect(await page.evaluate(()=>esc('<img src=x onerror=alert(1)>').includes('<img'))).toBe(false)});

test('calendar deletion cancellation protects populated calendars',async({page})=>{
 const result=await page.evaluate(()=>{const c=state.clients[0];state.clients.push({id:'qa-empty',name:'QA',color:'#123456',visible:true});state.tasks.push({id:'qa-protect',client:c.id,title:'QA',date:'2026-12-29',exceptions:{}});clientEditing=c.id;const old=window.confirm;window.confirm=()=>false;try{deleteClient();return state.clients.some(x=>x.id===c.id)&&state.tasks.some(x=>x.id==='qa-protect')}finally{window.confirm=old}});expect(result).toBe(true);
});
test('bulk reset cancellation preserves all data',async({page})=>{
 expect(await page.evaluate(()=>{const before=JSON.stringify(state);const old=window.confirm;window.confirm=()=>false;try{clearDemo();return JSON.stringify(state)===before}finally{window.confirm=old}})).toBe(true);
});
test('bulk reset confirmed leaves valid empty calendar',async({page})=>{
 expect(await page.evaluate(()=>{const old=window.confirm;window.confirm=()=>true;try{clearDemo();return state.clients.length===1&&state.tasks.length===0&&normalizeState(state).tasks.length===0}finally{window.confirm=old}})).toBe(true);
});
test('monthly 31st skips short months',async({page})=>{
 expect(await page.evaluate(()=>originalDates({date:'2027-01-31',repeat:{unit:'month',interval:1,end:'count',count:3}},'2027-06-30'))).toEqual(['2027-01-31','2027-03-31','2027-05-31']);
});
test('weekly multiple weekdays and end date',async({page})=>{
 expect(await page.evaluate(()=>originalDates({date:'2026-12-28',repeat:{unit:'week',interval:2,days:[0,2],end:'until',until:'2027-01-13'}},'2027-02-01'))).toEqual(['2026-12-28','2026-12-30','2027-01-11','2027-01-13']);
});
test('yearly leap day',async({page})=>{
 expect(await page.evaluate(()=>originalDates({date:'2028-02-29',repeat:{unit:'year',interval:1,end:'count',count:2}},'2033-01-01'))).toEqual(['2028-02-29','2032-02-29']);
});
test('backup rejects duplicate calendar identifiers',async({page})=>{
 expect(await page.evaluate(()=>{try{normalizeState({...state,clients:[state.clients[0],state.clients[0]]});return false}catch{return true}})).toBe(true);
});
test('storage quota failure visibly reported',async({page})=>{
 expect(await page.evaluate(()=>{const old=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw new DOMException('QA','QuotaExceededError')};try{save();return !storageOK&&$('storage').textContent.includes('недоступно')}finally{Storage.prototype.setItem=old}})).toBe(true);
});
test('offline reload after service worker activation',async({page,context})=>{
 await page.evaluate(async()=>{await navigator.serviceWorker.ready});await page.reload();
 await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true);
 await page.evaluate(()=>{state.displayName='QA offline';update()});
 await context.setOffline(true);try{await page.reload();await expect(page.locator('#calendarGrid')).toBeVisible();expect(await page.evaluate(()=>state.displayName)).toBe('QA offline')}finally{await context.setOffline(false)}
});
test('1000 tasks occurrence calculation',async({page})=>{
 const result=await page.evaluate(()=>{const tasks=Array.from({length:1000},(_,i)=>({id:'qa-'+i,title:'QA '+i,client:state.clients[0].id,date:'2026-12-01',time:'',minutes:0,deadline:'',done:false,exceptions:{}}));const start=performance.now();const count=occurrencesBetween(tasks,'2026-12-01','2026-12-31').length;return {count,ms:performance.now()-start}});expect(result.count).toBe(1000);expect(result.ms).toBeLessThan(3000);
});

test('working calendar reset requires second confirmation',async({page})=>{
 expect(await page.evaluate(()=>{const before=JSON.stringify(state);let calls=0;const c=window.confirm,b=backup;window.confirm=()=>++calls===1;backup=()=>{};try{resetCalendars();return calls===2&&JSON.stringify(state)===before}finally{window.confirm=c;backup=b}})).toBe(true);
});
test('working calendar reset preserves recovery snapshot',async({page})=>{
 expect(await page.evaluate(()=>{const before=JSON.stringify(state);const c=window.confirm,b=backup;window.confirm=()=>true;backup=()=>{};try{resetCalendars();return localStorage.getItem(KEY+'-before-reset')===before&&state.tasks.length===0&&state.clients.length===1}finally{window.confirm=c;backup=b}})).toBe(true);
});
test('working reset aborts if backup storage fails',async({page})=>{
 expect(await page.evaluate(()=>{const before=JSON.stringify(state);const c=window.confirm,s=Storage.prototype.setItem;window.confirm=()=>true;Storage.prototype.setItem=()=>{throw Error('QA quota')};try{resetCalendars();return JSON.stringify(state)===before}finally{window.confirm=c;Storage.prototype.setItem=s}})).toBe(true);
});
test('regular week today is independent of selected date',async({page})=>{
 await page.evaluate(()=>{goToday();setView('week');if(state.compact)switchWeek()});
 await expect(page.locator('#weekGrid .wkHead.now')).toHaveCount(1);
 await page.evaluate(()=>moveDay(7));await expect(page.locator('#weekGrid .wkHead.now')).toHaveCount(0);
});

test('ICS moved occurrence retains parent series',async({page})=>{
 const result=await page.evaluate(()=>{const p=parseIcs(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-series','DTSTART;VALUE=DATE:20261228','RRULE:FREQ=DAILY;COUNT=3','SUMMARY:QA series','END:VEVENT','BEGIN:VEVENT','UID:qa-series','RECURRENCE-ID;VALUE=DATE:20261229','DTSTART;VALUE=DATE:20270102','SUMMARY:QA moved','END:VEVENT','END:VCALENDAR'].join('\r\n'));return {skipped:p.skipped,rows:p.rows.length,exception:p.rows[0]?.exceptions['2026-12-29']}});expect(result).toEqual({skipped:0,rows:1,exception:{date:'2027-01-02',time:'',minutes:0,title:'QA moved'}});
});
test('ICS cancelled occurrence does not cancel series',async({page})=>{
 const p=await page.evaluate(()=>parseIcs(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-series','DTSTART;VALUE=DATE:20261228','RRULE:FREQ=DAILY;COUNT=3','SUMMARY:QA series','END:VEVENT','BEGIN:VEVENT','UID:qa-series','RECURRENCE-ID;VALUE=DATE:20261229','STATUS:CANCELLED','END:VEVENT','END:VCALENDAR'].join('\r\n')));expect(p.rows.length).toBe(1);expect(p.rows[0].exceptions['2026-12-29']).toEqual({deleted:true});expect(p.skipped).toBe(0);
});
test('ICS monthly 31st supported',async({page})=>{
 const p=await page.evaluate(()=>parseIcs(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-month','DTSTART;VALUE=DATE:20270131','RRULE:FREQ=MONTHLY;COUNT=3','SUMMARY:QA monthly','END:VEVENT','END:VCALENDAR'].join('\r\n')));expect(p.rows.length).toBe(1);expect(p.skipped).toBe(0);
});
test('ICS unsupported recurrence reports reason',async({page})=>{
 const p=await page.evaluate(()=>parseIcs(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-unsupported','DTSTART;VALUE=DATE:20261228','RRULE:FREQ=MONTHLY;BYDAY=MO;BYSETPOS=-1','SUMMARY:QA unsupported','END:VEVENT','END:VCALENDAR'].join('\r\n')));expect(p.skipped).toBe(1);expect(Object.values(p.reasons)).toEqual([1]);
});

test('recover working calendars after reset',async({page})=>{
 expect(await page.evaluate(()=>{const before=JSON.stringify(normalizeState(state));const c=window.confirm,b=backup;window.confirm=()=>true;backup=()=>{};try{resetCalendars();recoverReset();return JSON.stringify(normalizeState(state))===before}finally{window.confirm=c;backup=b}})).toBe(true);
});
test('ICS description and time survive parsing and normalization',async({page})=>{
 const result=await page.evaluate(()=>{const p=parseIcs(['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-time','DTSTART:20261229T103000','DTEND:20261229T113000','SUMMARY:QA','DESCRIPTION:QA description','END:VEVENT','END:VCALENDAR'].join('\r\n'));const t=normalizeState({...state,tasks:[{...p.rows[0],id:'qa-time',client:state.clients[0].id}]}).tasks[0];return [t.time,t.minutes,t.description]});expect(result).toEqual(['10:30',60,'QA description']);
});


test('client calendars retain independent colors and visibility filters',async({page})=>{
 const result=await page.evaluate(()=>{
  const a=state.clients[0],b={id:'qa-client',name:'QA client',color:'#123456',visible:true};
  state.clients.push(b);
  state.tasks=[
   {id:'qa-a',title:'A',client:a.id,date:today,time:'',minutes:0,done:false,exceptions:{}},
   {id:'qa-b',title:'B',client:b.id,date:today,time:'',minutes:0,done:false,exceptions:{}}
  ];
  const before=state.tasks.filter(t=>visible(makeOccurrence(t,t.date))).length;
  toggleClient(a.id);
  const after=state.tasks.filter(t=>visible(makeOccurrence(t,t.date))).length;
  return {before,after,hidden:!getClient(a.id).visible,color:getClient(b.id).color};
 });
 expect(result).toEqual({before:2,after:1,hidden:true,color:'#123456'});
});

test('recurring task completion is isolated to one occurrence',async({page})=>{
 const result=await page.evaluate(()=>{
  const id='qa-complete',client=state.clients[0].id;
  const t={id,title:'Recurring',client,date:'2026-12-28',time:'',minutes:0,done:false,moves:0,repeat:{unit:'day',interval:1,end:'count',count:3,days:[]},exceptions:{}};
  state.tasks.push(t);toggleDone(id,'2026-12-29');
  return ['2026-12-28','2026-12-29','2026-12-30'].map(d=>makeOccurrence(t,d)?.done||false);
 });
 expect(result).toEqual([false,true,false]);
});

test('single-occurrence editing preserves the rest of the series',async({page})=>{
 const result=await page.evaluate(()=>{
  const id='qa-edit-one',client=state.clients[0].id;
  const t={id,title:'Original',client,date:'2026-12-28',time:'',minutes:0,deadline:'',done:false,moves:0,repeat:{unit:'day',interval:1,end:'count',count:3,days:[]},exceptions:{}};
  state.tasks.push(t);editTask(id,'2026-12-29');chooseScope('one');
  $('taskTitle').value='Only this date';$('taskForm').requestSubmit();
  return {changed:makeOccurrence(t,'2026-12-29').title,other:makeOccurrence(t,'2026-12-28').title,rule:!!t.repeat};
 });
 expect(result).toEqual({changed:'Only this date',other:'Original',rule:true});
});

test('series editing updates all occurrences',async({page})=>{
 const result=await page.evaluate(()=>{
  const id='qa-edit-series',client=state.clients[0].id;
  const t={id,title:'Original',client,date:'2026-12-28',time:'',minutes:0,deadline:'',done:false,moves:0,repeat:{unit:'day',interval:1,end:'count',count:3,days:[]},exceptions:{}};
  state.tasks.push(t);editTask(id,'2026-12-29');chooseScope('series');
  $('taskTitle').value='Whole series';$('taskForm').requestSubmit();
  return ['2026-12-28','2026-12-29','2026-12-30'].map(d=>makeOccurrence(t,d)?.title);
 });
 expect(result).toEqual(['Whole series','Whole series','Whole series']);
});

test('monthly report export can be filtered to one client',async({page})=>{
 const result=await page.evaluate(()=>{
  const a=state.clients[0],b={id:'qa-report-client',name:'Report client',color:'#123456',visible:true};state.clients.push(b);
  state.tasks=[
   {id:'qa-report-a',title:'Private A',client:a.id,date:'2026-12-29',time:'',minutes:0,deadline:'',done:false,exceptions:{}},
   {id:'qa-report-b',title:'Selected B',client:b.id,date:'2026-12-29',time:'',minutes:0,deadline:'',done:true,exceptions:{}}
  ];
  $('reportMonth').value='2026-12';$('reportClient').innerHTML='<option value="'+b.id+'">Report client</option>';$('reportClient').value=b.id;
  const old=download;let output;download=(name,data)=>output={name,data};
  try{exportCSV();return output}finally{download=old}
 });
 expect(result.data).toContain('Selected B');
 expect(result.data).not.toContain('Private A');
 expect(result.name).toContain('2026-12');
});

test('ICS preserves explicitly completed events',async({page})=>{
 const result=await page.evaluate(()=>{
  const data=['BEGIN:VCALENDAR','VERSION:2.0','BEGIN:VEVENT','UID:qa-done','DTSTART;VALUE=DATE:20261229','DTEND;VALUE=DATE:20261230','SUMMARY:Completed event','STATUS:COMPLETED','END:VEVENT','END:VCALENDAR'].join('\r\n');
  const p=parseIcs(data);return {count:p.rows.length,done:p.rows[0]?.done};
 });
 expect(result).toEqual({count:1,done:true});
});
test('deleting a calendar also deletes its tasks',async({page})=>{
 const result=await page.evaluate(()=>{
  const c={id:'qa-client',name:'QA client',color:'#123456',visible:true};
  state.clients.push(c);
  state.tasks.push({id:'qa-task',title:'QA task',client:c.id,date:'2026-12-29',time:'',minutes:0,deadline:'',done:false,moves:0,repeat:null,exceptions:{}});
  clientEditing=c.id;window.confirm=()=>true;deleteClient();
  return {client:state.clients.some(x=>x.id===c.id),task:state.tasks.some(x=>x.id==='qa-task')};
 });
 expect(result).toEqual({client:false,task:false});
});

test('future completed task stays visible and gray; custom color returns on reopening; notes and links persist',async({page})=>{
 await page.evaluate(()=>{state.tasks=[];openTask(add(today,2))});
 await page.locator('#taskTitle').fill('QA future');
 await page.locator('#description').fill('QA description');
 await page.locator('#notes').fill('QA notes');
 await page.locator('#links').fill('https://example.com/brief');
 await page.locator('#customColor').check();
 await page.locator('#taskColor').fill('#22aa55');
 await expect(page.locator('#allDay')).toBeChecked();
 await page.locator('#taskForm button[type=submit]').click();
 await page.evaluate(()=>{setView('week');if(!state.compact)switchWeek()});
 const item=page.locator('#columns .wkItem').filter({hasText:'QA future'});
 await expect(item).toHaveCSS('background-color','rgb(34, 170, 85)');
 await item.getByRole('checkbox').check();
 await expect(item).toHaveCSS('background-color','rgb(225, 228, 233)');
 await page.reload();
 await page.evaluate(()=>{selectDay(add(today,2));setView('week');if(!state.compact)switchWeek()});
 await expect(item.getByRole('checkbox')).toBeChecked();
 await expect(item).toHaveCSS('background-color','rgb(225, 228, 233)');
 await item.getByRole('button').click();
 await expect(page.locator('#readTitle')).toHaveText('QA future');
 await expect(page.locator('#readBody')).toContainText('QA description');
 await expect(page.locator('#readBody')).toContainText('QA notes');
 await expect(page.locator('#readBody a')).toHaveAttribute('href','https://example.com/brief');
 await page.locator('#readDone').click();
 await expect(item).toHaveCSS('background-color','rgb(34, 170, 85)');
});
test('calendar deletion preserves occurrences assigned to other calendars and snapshot',async({page})=>{
 const result=await page.evaluate(()=>{
 const a=state.clients[0],b=state.clients[1];
 const t={id:'a',title:'A',client:a.id,date:today,time:'',minutes:0,deadline:'',done:false,moves:0,repeat:{unit:'day',interval:1,end:'count',count:3,days:[]},exceptions:{[add(today,1)]:{client:b.id,done:true}}};
 const u={...t,id:'b',title:'B',client:b.id,exceptions:{[add(today,1)]:{client:a.id}}};
 state.tasks=[t,u];update();const old=backup,c=window.confirm;backup=()=>{};window.confirm=()=>true;
 try{openClient(a.id);deleteClient();return {a:!!getClient(a.id),b:!!getClient(b.id),events:occurrencesBetween(state.tasks,today,add(today,2)).map(o=>[o.title,o.done]),snapshot:!!localStorage.getItem(KEY+'-before-reset')}}finally{backup=old;window.confirm=c}
 });
 expect(result).toEqual({a:false,b:true,events:[['B',false],['A',true],['B',false]],snapshot:true});
});
test('mobile regular week marks only actual today',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{goToday();setView('week');if(state.compact)switchWeek()});
 await expect(page.locator('#weekMobile .wkDay.now')).toHaveCount(1);
 await page.evaluate(()=>moveDay(7));
 await expect(page.locator('#weekMobile .wkDay.now')).toHaveCount(0);
});
test('individual task color can be removed and reverts to calendar color',async({page})=>{
 const result=await page.evaluate(()=>{
 const base={id:'qa-color',title:'QA color',client:state.clients[0].id,color:'#123456',date:today,time:'',minutes:0,deadline:'',done:false,repeat:null,exceptions:{}};
 state.tasks=[base];update();editTask(base.id,base.date);
 $('customColor').checked=false;syncTaskColor();$('taskForm').requestSubmit();
 const after=normalizeState(state).tasks[0];
 return [after.color,taskColor(after),state.clients[0].color];
 });
 expect(result[0]).toBe('');expect(result[1]).toBe(result[2]);
});

test('ICS spans, month filters, empty titles and expired series',async({page})=>{
 const r=await page.evaluate(()=>{
  const event=(id,start,...lines)=>['BEGIN:VEVENT','UID:'+id,'DTSTART:'+start,...lines,'END:VEVENT'];
  const p=parseIcs(['BEGIN:VCALENDAR',...event('a','20261231','DTEND:20270103'),...event('b','20270101','RRULE:FREQ=DAILY;BYMONTHDAY=1,3;UNTIL=20270105','EXDATE:20270101'),...event('c','20270102','RRULE:FREQ=MONTHLY;BYMONTHDAY=2;UNTIL=20270101'),...event('d','20270101T230000','DTEND:20270102T013000'),'END:VCALENDAR'].join('\n'));
  return [p.rows.map(t=>t.date),p.rows.slice(-2).map(t=>t.minutes),p.skipped,new Set(p.rows.map(t=>t.icsId)).size]
 });
 expect(r).toEqual([['2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-01','2027-01-02'],[60,90],1,6])
});
