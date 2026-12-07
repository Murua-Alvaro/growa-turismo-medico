const PartnerOps=(function(){
 const day=(v)=>String(v||'').slice(0,10);
 const add=(v,n)=>{const d=new Date(v+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 const month=(v,n)=>{const d=new Date(v.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,7)};
 function range(quotes,today,days){return quotes.filter(q=>day(q.created)<=today&&(!days||day(q.created)>=add(today,1-days)))}
 function stats(qs){const n=qs.length,responded=qs.filter(q=>q.state!=='pending').length,quoted=qs.filter(q=>q.state==='quoted');return {n,pending:n-responded,responded,quoted:quoted.length,rate:n?Math.round(responded/n*100):null,total:quoted.reduce((sum,q)=>sum+(q.amount_cents||0),0),people:qs.reduce((sum,q)=>sum+q.guests,0)}}
 function filter(qs,f){const term=String(f.query||'').toLowerCase().trim();return qs.filter(q=>(!f.state||q.state===f.state)&&(!f.day||q.visit_date===f.day)&&(!term||[q.service,q.id,q.visit_date,q.reply].join(' ').toLowerCase().includes(term))).sort((a,b)=>f.sort==='visit'?a.visit_date.localeCompare(b.visit_date):String(b.created).localeCompare(String(a.created)))}
 function events(dash,day){return [...dash.requests.filter(q=>q.visit_date===day&&q.state!=='declined').map(q=>({kind:'quote',id:q.id,label:q.service,state:q.state})),...dash.offers.filter(o=>o.starts<=day&&o.ends>=day&&o.status!=='paused').map(o=>({kind:'offer',id:o.id,label:o.title,state:o.status}))]}
 function grid(m){const first=m+'-01',offset=(new Date(first+'T12:00:00Z').getUTCDay()+6)%7,start=add(first,-offset);return Array.from({length:42},(_,i)=>add(start,i))}
 function monthly(qs,today){return Object.fromEntries(Array.from({length:6},(_,i)=>month(today,i)).map(m=>[m,qs.filter(q=>q.state!=='declined'&&q.visit_date.startsWith(m)).length]))}
 function csv(rows){const cell=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')}
 return {day,add,month,range,stats,filter,events,grid,monthly,csv}
})();