// December 2026 study. Use the dashboard's public dated balances and note terms only.
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const research = node ? require('./research-model.js') : root.ResearchModel;
  const dates = ['2028-06-01','2029-06-15','2033-06-30'];
  const policies = {hold:'Fund shortfalls',retire:'Retire STRC',common:'Buy BTC with MSTR',
    preferred:'Buy BTC with STRC',sell:'Sell BTC for carry'};
  const reserve = 3640e6, general = 1140e6, shelf = 16277e6, trade = 242.6e6;
  const dated = (firm, date) => firm.weeks.find(w => w.week_end === date);

  function snapshot(firms) {
    const w = dated(firms.MSTR,'2026-12-27');
    if (!w || w.R !== reserve + general || w.C !== 855000 || w.S !== 459447578 ||
        w.price_date !== '2026-12-24' || w.sales.length !== 1 || !(w.q > 0 && w.p > 0))
      throw Error('December balances need review.');
    const issue = w.sales[0].usd / w.sales[0].units;
    const credit = research.credit({...firms.MSTR,weeks:[w]}, {stock:w.s,reset:.12,coinMove:0,
      haircut:0,cashShare:1,extra:0,cost:0,refi:0,refiRate:.08,puts:true});
    if (credit.notes.length !== 6 || credit.net.D !== 6713659000 || credit.net.F !== 11054314100 ||
        credit.dividends !== 1198928412 || credit.coupons !== 34594516.25 || !(issue > 0))
      throw Error('Review the December debt and preferred terms.');
    return {w,issue,credit};
  }

  // One event per day, with the unexercised fraction held to maturity.
  function events(notes, exercise, until) {
    const byDay = new Map();
    for (const date of dates) if (date <= until) byDay.set(date,{date,due:0,interest:0});
    for (const n of notes) {
      for (const [date,fraction] of [[n.put,exercise],[n.maturity,1-exercise]]) {
        if (!fraction || date > until) continue;
        const row = byDay.get(date) || {date,due:0,interest:0};
        row.due += n.face*fraction;
        row.interest += n.face*fraction*n.coupon;
        byDay.set(date,row);
      }
    }
    return [...byDay.values()].sort((a,b)=>a.date.localeCompare(b.date));
  }

  function run({w,credit}, config) {
    const {until,exercise,roll,rate,price,move,limit} = config;
    if (!dates.includes(until) || ![exercise,roll,rate,price,move,limit].every(Number.isFinite) ||
        exercise<0 || exercise>1 || roll<0 || roll>1 || rate<0 || rate>.14 || price<=0 ||
        move<-.5 || limit<0) throw RangeError('Invalid financing assumptions.');
    const calendar = events(credit.notes,exercise,until);
    const btc = w.p*(1+move);
    const start = (w.C+(w.R-credit.net.D-credit.net.F)/btc)*1e8/w.S;
    return Object.entries(policies).map(([policy,label]) => {
      const face = policy==='preferred' ? trade/w.q : policy==='retire' ? -trade/w.q : 0;
      const dividends = credit.dividends - w.prefs.STRC*.12 + (w.prefs.STRC+face)*rate;
      let interest=credit.coupons, cash=general, designated=reserve, previous=w.week_end;
      let principal=0, carry=0, sold=0;
      const ledger=[];
      for (const e of calendar) {
        const years = (Date.parse(e.date)-Date.parse(previous))/86400000/365;
        const annual = dividends+interest, charge = annual*years;
        carry += charge;
        // BTC receipts cover current charges only. Declining floors never release cash.
        if (policy==='sell') sold += charge/(btc*.995);
        else {
          const draw = Math.min(charge,Math.max(0,designated-annual));
          designated -= draw;
          cash -= charge-draw;
        }
        const paid = e.due*(1-roll);
        principal += paid;
        cash -= paid;
        interest += e.due*roll*.08-e.interest;
        const floor = dividends+interest;
        const transfer = Math.max(0,floor-designated);
        designated += transfer;
        cash -= transfer;
        ledger.push({date:e.date,dividends:dividends*years,interest:charge-dividends*years,
          paid,designated,floor,gap:Math.max(0,-cash),pooled:Math.max(0,-cash-designated)});
        previous=e.date;
      }
      const gap=Math.max(0,-cash);
      const raise=gap+(['common','retire'].includes(policy)?trade:0);
      const added=Math.ceil(raise/price), total=w.S+added;
      const short=Math.max(0,raise-Math.floor(limit/price)*price);
      const coins=w.C-sold+(['common','preferred'].includes(policy)?trade/btc:0);
      const debt=credit.net.D-principal;
      const endingCash=designated+Math.max(0,cash)+(added*price-raise);
      const net=(coins+(endingCash-debt-credit.net.F-face)/btc)*1e8/total;
      return {policy,label,btc,start,raise,added,loss:100*added/total,short,debt,principal,carry,
        dividends,ledger,gap,designated,preferred:credit.net.F+face,
        cash:short?null:endingCash,coins:short?null:coins,
        sale:policy==='sell'?carry:0,purchase:['common','preferred'].includes(policy)?trade:0,
        sold:short?null:sold,gross:short?null:coins*1e8/total,net:short?null:net};
    });
  }

  function staking(firms,shock,yieldPct) {
    if (![0,-30,-50].includes(shock) || ![0,2.57].includes(yieldPct)) throw RangeError('Invalid ETH assumptions.');
    return ['BMNR','SBET'].map(ticker=>{
      const bitmine=ticker==='BMNR', w=dated(firms[ticker],bitmine?'2026-12-27':'2026-11-02');
      if (!w || w.C !== (bitmine?6117059:895117) || (w.prefs.BMNP||0)!==(bitmine?348745800:0))
        throw Error('Review the ETH balances.');
      const face=w.prefs.BMNP||0, annual=face*.095, stake=bitmine?5227037:w.C;
      const spot=w.p*(1+shock/100), earned=stake*yieldPct/100;
      const sold=Math.min(earned,annual/(spot*.995)), draw=Math.max(0,annual-sold*spot*.995);
      return {ticker,date:w.week_end,spot,annual,stake,earned,sold,draw,needed:100*annual/(stake*spot*.995),
        opening:(w.C+(w.R-face)/spot)/w.S,end:(w.C+earned-sold+(w.R-draw-face)/spot)/w.S};
    });
  }
  const api={snapshot,dates,shelf,run,staking};
  if(node) module.exports=api; else root.Pathways=api;
})(globalThis);
