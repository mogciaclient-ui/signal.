/** All calendars use Monday-first dates in Japan. */
export function monthCalendar(month:string){
 const [year,m]=month.split('-').map(Number);
 const days=new Date(Date.UTC(year,m,0)).getUTCDate();
 const offset=(new Date(Date.UTC(year,m-1,1)).getUTCDay()+6)%7;
 return {days,offset,cells:Math.ceil((days+offset)/7)*7};
}
export function slotOverdue(slot:{date:string;time?:string},now=Date.now()){
 const at=Date.parse(`${slot.date}T${slot.time||'20:00'}:00+09:00`);
 return Number.isFinite(at)&&at<=now;
}
export function nextAvailableTime(preferred:string,occupied:string[],now=Date.now(),weekdays:number[]=[]){
 const time=/T(\d{2}:\d{2})/.exec(preferred)?.[1]||'20:00';
 const taken=new Set(occupied.map(v=>Date.parse(v)));
 for(let i=0;i<366;i++){
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tokyo'}).format(new Date(now+i*86400000));
  if(weekdays.length&&!weekdays.includes(new Date(date+'T00:00:00Z').getUTCDay()))continue;
  const local=`${date}T${time}`,at=Date.parse(local+':00+09:00');
  if(at>now&&!taken.has(at))return local;
 }
 return new Date(now+86400000+9*3600000).toISOString().slice(0,16);
}
