'use strict';
// Proofline Research 1.3. Dated studies are independent of the period comparison.
window.mountPathways = function(firms,{table,fmt,million,dollars}) {
  const $=id=>document.getElementById(id), pct=n=>fmt(n,2)+'%';
  const url=new URL(location.href);
  const amount=n=>n>=1e9?'$'+fmt(n/1e9,3).replace(/0$/,'')+'B':million(n);
  function choose(container,key,label,choices) {
    const field=document.createElement('label'), select=document.createElement('select');
    field.textContent=label;
    select.id='path-'+key;
    for(const [value,name] of choices) select.add(new Option(name,value));
    const saved=url.searchParams.get(select.id);
    if([...select.options].some(o=>o.value===saved)) select.value=saved;
    field.append(select);
    $(container).append(field);
    return select;
  }
  function listen(id,render){
    $(id).onchange=e=>{
      const next=new URL(location.href);
      next.searchParams.set(e.target.id,e.target.value);
      next.hash=id==='debt-controls'?'dilution':'staking';
      if(location.protocol!=='file:') history.replaceState(null,'',next);
      render();
    };
    render();
  }
  function download(id,file,rows) {
    $(id).disabled=false;
    $(id).onclick=()=>{
      const data=rows(), keys=Object.keys(data[0]);
      const csv=[keys.join(','),...data.map(r=>keys.map(k=>r[k]).join(','))].join('\r\n')+'\r\n';
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
      a.download=file;
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
  }
  const percentages=xs=>xs.map(x=>[x,x+'%']);
  try {
    const s=Pathways.snapshot(firms);
    const fields={
      until:choose('debt-controls','until','Through',Pathways.dates.map((d,i)=>[d,['Jun 1, 2028','Jun 15, 2029','Jun 30, 2033'][i]])),
      exercise:choose('debt-controls','exercise','First puts exercised',percentages([100,50,0])),
      roll:choose('debt-controls','roll','Refinanced at 8%',percentages([0,50,100])),
      rate:choose('debt-controls','rate','STRC annual rate',percentages([12,14,10])),
      price:choose('debt-controls','price','Net per MSTR',[[s.issue,dollars(s.issue)+' filed'],[s.w.s,dollars(s.w.s)+' close'],[40,'$40'],[80,'$80']]),
      move:choose('debt-controls','move','BTC change',percentages([0,-30,-50,50])),
      limit:choose('debt-controls','limit','Common funding limit',[[Pathways.shelf,'Filed ATM'],[0,'No issuance'],[1e9,'$1 billion'],[3e9,'$3 billion']])
    };
    const config=v=>({until:v.until,exercise:v.exercise/100,roll:v.roll/100,rate:v.rate/100,
      price:+v.price,move:v.move/100,limit:+v.limit});
    listen('debt-controls',()=>{
      const c=config(Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value])));
      const rows=Pathways.run(s,c), b=rows[0];
      $('debt-result').innerHTML='<div class="reading"><div>Common raise required<strong>'+amount(b.raise)+
        '</strong>'+fmt(b.added/1e6,2)+'M shares at '+dollars(c.price)+'</div><div>'+
        (b.short?'Unfunded amount<strong>'+amount(b.short)+'</strong>Above the selected limit':
        'Ownership dilution<strong>'+pct(b.loss)+'</strong>'+fmt(b.net)+' net sats per share')+'</div></div>'+
        '<p>The first policy pays '+million(b.principal)+' in principal and '+million(b.carry)+
        ' in dividends and interest. At '+dollars(b.btc)+' per BTC, opening net backing is '+fmt(b.start)+' sats per share.</p>'+
        '<p class="caveat">Pooling both accounts would leave a '+million(b.ledger.at(-1).pooled)+
        ' gap. Keeping the reserve designated leaves a '+million(b.raise)+' gap before equity issuance.</p>';
      $('policy-table').innerHTML=table('Funding strategies',['Policy','Raise needed','Dilution needed','Net sats/share','Gross sats/share'],
        rows.map(r=>[r.label,million(r.raise),pct(r.loss),r.short?'Gap '+million(r.short):fmt(r.net),r.short?'—':fmt(r.gross)]));
      $('cash-calendar').innerHTML=table('Cumulative shortfalls before equity issuance',
        ['Through','Principal paid','Dividends','Interest','Reserve left','Reserve minimum','Restricted gap','Pooled gap'],
        b.ledger.map(e=>[e.date,...[e.paid,e.dividends,e.interest,e.designated,e.floor,e.gap,e.pooled].map(million)]));
      $('policy-detail').innerHTML=table('Financing and carry',['Policy','New shares needed','Debt left','Annual dividends','BTC sold'],
        rows.map(r=>[r.label,fmt(r.added),million(r.debt),million(r.dividends),r.short?'—':fmt(r.sold)]));
    });
    download('debt-export','strategy-financing-2026-12-27.csv',()=>{
      let grid=[{limit:Pathways.shelf}];
      for(const [key,el] of Object.entries(fields)){
        if(key!=='limit') grid=grid.flatMap(v=>[...el.options].map(o=>({...v,[key]:o.value})));
      }
      return grid.flatMap(v=>Pathways.run(s,config(v)).map(r=>({
        balance_date:s.w.week_end,through:v.until,put_pct:v.exercise,roll_pct:v.roll,refi_rate_pct:8,
        strc_pct:v.rate,net_issue_usd:v.price,btc_change_pct:v.move,btc_usd:r.btc,policy:r.policy,
        raise_usd:r.raise,new_shares:r.added,ownership_loss_pct:r.loss,limit_usd:v.limit,shortfall_usd:r.short,
        principal_usd:r.principal,debt_usd:r.debt,annual_dividends_usd:r.dividends,charges_usd:r.carry,
        gap_usd:r.gap,reserve_usd:r.designated,cash_usd:r.cash,preferred_usd:r.preferred,
        sale_proceeds_usd:r.sale,purchase_usd:r.purchase,end_btc:r.coins,btc_sold:r.sold,opening_sats:r.start,gross_sats:r.gross,net_sats:r.net
      })));
    });
  } catch (error) {
    $('debt-result').textContent='December funding inputs need review. Calculations are unavailable.';
    $('debt-controls').hidden=true;
    console.error(error);
  }
  try {
    const shocks=[0,-30,-50], yields=[2.57,0];
    const shock=choose('eth-controls','shock','ETH change',percentages(shocks));
    const rate=choose('eth-controls','yield','Annual reward rate',percentages(yields));
    listen('eth-controls',()=>{
      const rows=Pathways.staking(firms,+shock.value,+rate.value);
      $('eth-result').textContent='BitMine needs a '+fmt(rows[0].needed,3)+'% annual reward rate to cover '+
        million(rows[0].annual)+' of preferred dividends at '+dollars(rows[0].spot)+' per ETH.';
      $('eth-table').innerHTML=table('One year of ETH rewards',['Company','Balance date','Cash used','ETH sold','Opening net ETH/share','Ending net ETH/share'],
        rows.map(r=>[r.ticker,r.date,million(r.draw),fmt(r.sold),fmt(r.opening,6),fmt(r.end,6)]));
    });
    download('eth-export','eth-staking-scenarios.csv',()=>shocks.flatMap(move=>yields.flatMap(y=>
      Pathways.staking(firms,move,y).map(r=>({shock_pct:move,yield_pct:y,...r})))));
  } catch(error) {
    $('eth-result').textContent='ETH holdings need review. Calculations are unavailable.';
    $('eth-controls').hidden=true;
    console.error(error);
  }
};
