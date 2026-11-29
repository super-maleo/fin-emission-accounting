// v12.5：能源数据对账。数据来源（能源统计报表 205-1 表 / 电费结算单 / ERP 物料凭证 / 计量月报）、
// 字段映射与口径调整、容差判定、差异处理、对账批次留痕；统计报表 Excel 导入解析（浏览器端 xlsx 解压）。
// 加载顺序：v12-crud.js 之后。

const RC_YEAR = 2026, RC_LAST = 10; // 已报送最近期次：2026 年 1–10 月
const RC_ORGS = {
  "滨海石化分公司":{full:"北辰石油天然气集团有限公司滨海石化分公司",uscc:"91210244MA0Y3K7Q2X",addr:"辽宁省大连市长兴岛经济区石化大街 18 号",ind:"2511 原油加工及石油制品制造",
    head:"郑立群",statHead:"何振东",filler:"孙晓楠",dept:"计划经营部",tel:"0411-8526 3318"},
  "滨海石化热电厂":{full:"北辰石油天然气集团有限公司滨海石化热电厂",uscc:"91210244MA0Y3K8R5L",addr:"辽宁省大连市长兴岛经济区港兴路 6 号",ind:"4411 火力发电",
    head:"宋建国",statHead:"刘佳",filler:"王倩",dept:"生产技术部",tel:"0411-8526 4102"},
  "松原油田分公司":{full:"北辰石油天然气集团有限公司松原油田分公司",uscc:"91220700MA17N2C46D",addr:"吉林省松原市宁江区沿江东路 2299 号",ind:"0711 陆地石油开采",
    head:"韩志刚",statHead:"马丽娟",filler:"赵宇航",dept:"规划计划处",tel:"0438-6211 507"},
  "西部管道分公司":{full:"北辰石油天然气集团有限公司西部管道分公司",uscc:"91650100MA78P4TQ9H",addr:"新疆维吾尔自治区乌鲁木齐市高新区天津南路 177 号",ind:"5720 陆地管道运输",
    head:"杨天佑",statHead:"古丽娜",filler:"李昊",dept:"生产运行处",tel:"0991-3866 204"}
};
// 205-1 表能源品种目录：名称、计量单位、代码、参考折标准煤系数（GB/T 2589）、参考单价（元/计量单位，用于金额栏）
const RC_FORM = [
  ["原煤","吨","01",0.7143,820],["洗精煤","吨","02",0.9000,0],["焦炭","吨","05",0.9714,0],["天然气","万立方米","10",12.143,28600],["液化天然气","吨","11",1.7572,0],
  ["原油","吨","12",1.4286,4650],["汽油","吨","13",1.4714,0],["煤油","吨","14",1.4714,0],["柴油","吨","15",1.4571,7380],["燃料油","吨","16",1.4286,4920],
  ["液化石油气","吨","23",1.7143,0],["炼厂干气","吨","24",1.5714,0],["石油焦","吨","21",1.0918,0],["其他石油制品","吨","25",1.4286,0],
  ["热力","百万千焦","27",0.0341,62],["电力","万千瓦时","28",1.229,6150],["其他燃料","吨标准煤","29",1,0]
];
const RC_COLS = [["open","年初库存量"],["buy","购进量 · 实物量"],["amt","购进量 · 金额（千元）"],["total","消费量合计"],["ind","工业生产消费量"],["raw","其中：用作原材料、材料"],["non","非工业生产消费量"],["close","期末库存量"],["tce","采用折标准煤系数"]];
const RC_MW = [1.03,0.93,1.01,0.97,0.99,0.98,1.02,1.03,0.99,1.01,1.0,1.04];
const RC_EL_DIRECT = 2640000/(2640000+126000); // 热电厂供电量中厂内直供滨海石化分公司的比例（其余上网）
const RC_HEAT_PARK = 1450000/12;               // 热电厂对园区企业供热（GJ/月）
const RC_TRANSFER = 42000/12/10;               // 滨海石化转供园区配套企业电量（万千瓦时/月）

// 对账项：组织 × 能源品种 × 统计报表取数列 ↔ 碳核算排放源
const RC_LINES = [
  {id:"BH-NG",org:"滨海石化分公司",energy:"天然气",code:"10",col:"fuel",colLabel:"5 工业生产消费量 − 6 用作原材料",tasks:["T-S1-02"],conv:1,tol:2,bias:0.0042,
    third:{name:"天然气贸易交接结算单 − 制氢原料流量计",doc:"GAS",bias:0.0012},basis:"贸易交接计量 · 气体流量计 2.0 级"},
  {id:"BH-NGR",org:"滨海石化分公司",energy:"天然气（用作原材料）",code:"10",col:"raw",colLabel:"6 其中：用作原材料、材料",tasks:["T-S1-10"],conv:1/0.7174/10,tol:2,bias:-0.0031,
    third:{name:"制氢原料流量计（DCS 月累计）",doc:"DCS",bias:-0.002},basis:"质量流量计 1.0 级 · 密度 0.7174 kg/Nm³ 换算"},
  {id:"BH-RFG",org:"滨海石化分公司",energy:"炼厂干气",code:"24",col:"ind",colLabel:"5 工业生产消费量",tasks:["T-S1-01","T-S1-11"],conv:1,tol:2,bias:0.0065,
    third:{name:"燃料气管网计量月报",doc:"DCS",bias:0.003},basis:"燃料气管网孔板流量计 · 组分在线分析"},
  {id:"BH-FO",org:"滨海石化分公司",energy:"燃料油",code:"16",col:"total",colLabel:"4 消费量合计",tasks:["T-S1-03"],conv:1,tol:1,bias:-0.0038,
    third:{name:"ERP 物料凭证（移动类型 261 生产领用）",doc:"ERP",bias:-0.0005},basis:"罐区液位计 + 油品交接 0.35 级"},
  {id:"BH-EL",org:"滨海石化分公司",energy:"电力",code:"28",col:"total",colLabel:"4 消费量合计",tasks:["T-S2-01"],conv:1e-4,tol:1,bias:0.0018,
    adj:[{id:"direct",label:"热电厂厂内直供电量",src:"热电厂供电关口表（履约监测供电量 × 直供比例 95.4%）",on:true},
         {id:"transfer",label:"转供园区配套企业电量",src:"转供电结算台账（电力调度中心）",on:false}],
    third:{name:"电费结算单 − 转供电结算台账",doc:"ELEC",bias:0.0002},basis:"关口电能表 0.5S 级 × 2 + 统计取整"},
  {id:"BH-HT",org:"滨海石化分公司",energy:"热力",code:"27",col:"buy",colLabel:"2 购进量 · 实物量",tasks:[],internal:"heat",conv:1,tol:2,bias:-0.0055,
    third:{name:"热电厂供热关口表 − 园区外供",doc:"EMS",bias:0},basis:"集团内部转供：滨海石化热电厂燃煤已计入范围一，受方不计范围二"},
  {id:"BH-DS",org:"滨海石化分公司",energy:"柴油",code:"15",col:"total",colLabel:"4 消费量合计",tasks:[],conv:1,tol:2,bias:0,fixed:1032,
    third:{name:"ERP 物料凭证（移动类型 261 · 成本中心 厂内运输）",doc:"ERP",bias:0.003},basis:"统计报表有消费、碳核算无对应排放源"},
  {id:"RD-COAL",org:"滨海石化热电厂",energy:"原煤",code:"01",col:"total",colLabel:"4 消费量合计（盘存法）",tasks:["T-S1-04"],conv:1,tol:1.5,bias:-0.0062,ets:"coal",
    third:{name:"ERP 入厂验收（移动类型 101）− 月末盘点库存变化",doc:"COAL",bias:-0.004},basis:"入炉电子皮带秤 0.5 级 · 煤场盘点 ±1%"},
  {id:"RD-EL",org:"滨海石化热电厂",energy:"电力",code:"28",col:"total",colLabel:"4 消费量合计",tasks:["T-S2-04"],conv:1e-4,tol:1,bias:0.0021,ets:"elec",
    third:{name:"电费结算单（下网电量）",doc:"ELEC",bias:0.001},basis:"关口电能表 0.5S 级"},
  {id:"SY-NG",org:"松原油田分公司",energy:"天然气",code:"10",col:"ind",colLabel:"5 工业生产消费量",tasks:["T-S1-43"],conv:1,tol:3,bias:0.0126,
    third:{name:"联合站外输计量平衡（产量 − 外输 − 损耗）",doc:"EMS",bias:0.009},basis:"计量间分离器计量 · 单井计量误差 ±3%"},
  {id:"SY-CO",org:"松原油田分公司",energy:"原油",code:"12",col:"ind",colLabel:"5 工业生产消费量",tasks:["T-S1-44"],conv:1,tol:2,bias:-0.0048,
    third:{name:"原油交接计量月报（自用油）",doc:"EMS",bias:-0.002},basis:"原油流量计 0.2 级 · 含水率化验"},
  {id:"SY-DS",org:"松原油田分公司",energy:"柴油",code:"15",col:"total",colLabel:"4 消费量合计",tasks:["T-S1-45"],conv:1,tol:2,bias:0.0273,
    third:{name:"ERP 物料凭证（261 生产领用 + 541 发外协）",doc:"ERP",bias:0.0270},basis:"加油机 0.3 级 · ERP 出库"},
  {id:"SY-EL",org:"松原油田分公司",energy:"电力",code:"28",col:"total",colLabel:"4 消费量合计",tasks:["T-S2-10"],conv:1e-4,tol:1,bias:0.0006,
    third:{name:"电费结算单",doc:"ELEC",bias:0.0003},basis:"关口电能表 0.5S 级"},
  {id:"XB-NG",org:"西部管道分公司",energy:"天然气",code:"10",col:"ind",colLabel:"5 工业生产消费量",tasks:["T-S1-76"],conv:1,tol:2,bias:0.0035,
    third:{name:"压气站自耗气月报",doc:"EMS",bias:0.005},basis:"超声波流量计 1.0 级"},
  {id:"XB-EL",org:"西部管道分公司",energy:"电力",code:"28",col:"total",colLabel:"4 消费量合计",tasks:["T-S2-14"],conv:1e-4,tol:1,bias:0.0011,shift:true,
    third:{name:"电费结算单（抄表日每月 25 日）",doc:"ELEC",bias:0},basis:"关口电能表 0.5S 级 · 抄表周期与自然月不一致"}
];
const RC_REASONS = ["口径差异：转供 / 外供","口径差异：组织边界（运营控制权）","期间截止差异","计量误差","统计报表填报差错","碳数据填报差错","遗漏排放源"];
const RC_ACTIONS = {adjust:"调整对账口径（启用口径调整项）",accept:"接受差异并说明",back:"退回碳数据填报人更正",stat:"通知统计部门更正报表",source:"通知盘查负责人补充排放源"};

// ---------- 状态 ----------
function rc() {
  const v=v12();
  if(!v.rc) {
    v.rc={ver:3,adj:{},tol:{},handle:{},uploads:{},batches:[],log:[]};
    v.rc.batches=[
      {id:"RC-2026-08-01",period:"2026 年 1–8 月",at:"2026-09-12 09:20",by:"高文博",rule:"R-2026.2",docs:31,res:{ok:13,explain:1,bad:1,miss:1},auto:false},
      {id:"RC-2026-09-01",period:"2026 年 1–9 月",at:"2026-10-13 10:05",by:"高文博",rule:"R-2026.3",docs:35,res:{ok:13,explain:1,bad:1,miss:1},auto:false},
      {id:"RC-2026-10-01",period:"2026 年 1–10 月",at:"2026-11-12 08:40",by:"系统（统计报表到齐自动执行）",rule:"R-2026.3",docs:39,res:{ok:12,explain:1,bad:1,miss:1},auto:true}
    ];
    v.rc.log=[
      ["2026-09-12 09:20","高文博","执行对账 RC-2026-08-01（1–8 月）"],
      ["2026-09-14 15:31","高文博","BH-EL 电力：差异 +2.58% 记为「口径差异：转供 / 外供」，待电力调度中心提供转供电结算台账"],
      ["2026-10-13 10:05","高文博","执行对账 RC-2026-09-01（1–9 月）；规则版本 R-2026.3：松原油田天然气容差由 ±2% 调整为 ±3%（单井计量）"],
      ["2026-11-08 16:12","孙晓楠","上传 滨海石化分公司 205-1 表 2026 年 1–10 月（v1）"],
      ["2026-11-10 11:47","赵宇航","上传 松原油田分公司 205-1 表 2026 年 1–10 月（v1）"],
      ["2026-11-11 09:03","王倩","上传 滨海石化热电厂 205-1 表 2026 年 1–10 月（v1）"],
      ["2026-11-12 08:31","李昊","上传 西部管道分公司 205-1 表 2026 年 1–10 月（v1）"],
      ["2026-11-12 08:40","系统","四家单位 205-1 表到齐，自动执行对账 RC-2026-10-01"]
    ];
  }
  if(v.rc.map&&!rc.applied){rc.applied=true;RC_LINES.forEach(l=>{if(v.rc.map[l.id])l.tasks=v.rc.map[l.id];});}
  return v.rc;
}
function rcLog(text){rc().log.push([v12Now(),v12Person(),text]);}
function rcRuleVer(){return "R-2026."+rc().ver;}

// ---------- 确定性数据 ----------
function rcHash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function rcRnd(seed){let a=rcHash(seed);return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function rcHex(seed,n=64){let out="",i=0;while(out.length<n)out+=rcHash(seed+"#"+(i++)).toString(16).padStart(8,"0");return out.slice(0,n);}
function rcTaskAnnual(id){const t=workflowTasks().find(x=>x.id===id);return t?Number(taskEntry(t).activity)||0:0;}
function rcEtsMonths(){try{return ets().monthly[RC_YEAR]||[];}catch{return [];}}
// 碳核算侧月度量（统计报表计量单位）
function rcCarbonMonthly(line) {
  if(line.ets){const m=rcEtsMonths();return m.map(x=>line.ets==="coal"?x.coal:x.elec/10);}
  if(line.internal==="heat"){const m=rcEtsMonths();return m.map(x=>x.heat-RC_HEAT_PARK);}
  if(!line.tasks.length)return RC_MW.map(w=>(line.fixed||0)/10*w);
  const annual=line.tasks.reduce((s,id)=>s+rcTaskAnnual(id),0)*line.conv;
  return RC_MW.map(w=>annual*w/12);
}
function rcAdjMonthly(line,adjId) {
  if(adjId==="direct")return rcEtsMonths().map(x=>x.supply*RC_EL_DIRECT/10);
  if(adjId==="transfer")return RC_MW.map(w=>RC_TRANSFER*w);
  return RC_MW.map(()=>0);
}
function rcAdjOn(line,a){const s=rc().adj[line.id];return s&&a.id in s?s[a.id]:a.on;}
// 统计报表侧月度量（报表原值，含口径调整项）
function rcStatMonthlyRaw(line) {
  const r=rcRnd("stat"+line.id),c=rcCarbonMonthly(line);
  let m=c.map(v=>v*(1+line.bias+(r()-0.5)*0.004));
  if(line.fixed&&!line.tasks.length)m=c.slice();
  (line.adj||[]).forEach(a=>{const am=rcAdjMonthly(line,a.id);m=m.map((v,i)=>v+am[i]);});
  return m;
}
function rcThirdMonthly(line) {
  const r=rcRnd("third"+line.id),c=rcCarbonMonthly(line),b=line.third.bias+(line.id==="BH-DS"?0:0);
  if(line.shift)return c.map((v,i)=>(v*25/31+(i?c[i-1]:c[0]*0.98)*6/31)*(1+b+(r()-0.5)*0.002));
  if(line.id==="BH-DS")return c.map(v=>v*(1+b));
  return c.map(v=>v*(1+b+(r()-0.5)*0.003));
}
const rcSum=(a,n=RC_LAST)=>a.slice(0,n).reduce((s,v)=>s+v,0);

// 统计报表（205-1 表）完整取值：org → code → 列
function rcFormValues(org) {
  const up=rc().uploads[org];
  if(up)return up.values;
  const out={};
  RC_LINES.filter(l=>l.org===org).forEach(l=>{
    const v=rcSum(rcStatMonthlyRaw(l));
    const row=out[l.code] ||= {};
    if(l.col==="fuel"){row.ind=(row.ind||0)+v;}
    else if(l.col==="raw"){row.raw=(row.raw||0)+v;row.ind=(row.ind||0)+v;}
    else if(l.col==="ind"){row.ind=(row.ind||0)+v;}
    else if(l.col==="buy"){row.buy=v;row.ind=v;}
    else row.ind=(row.ind||0)+v;
  });
  const r=rcRnd("form"+org);
  Object.entries(out).forEach(([code,row])=>{
    const f=RC_FORM.find(x=>x[2]===code);
    row.raw ||= 0;
    row.non=code==="28"?Math.round(row.ind*0.0062*100)/100:code==="27"?Math.round(row.ind*0.011*100)/100:0;
    row.ind-=row.non;
    row.total=row.ind+row.non;
    const stock=["01","12","15","16"].includes(code);
    const self=["24"].includes(code)||(org!=="滨海石化分公司"&&code==="10"&&org!=="西部管道分公司")||(org==="松原油田分公司"&&code==="12");
    row.open=stock?Math.round(row.total*(0.035+r()*0.02)):0;
    row.close=stock?Math.round(row.total*(0.03+r()*0.025)):0;
    row.buy=self?0:row.total+row.close-row.open;
    row.amt=Math.round(row.buy*f[4]/1000);
    row.tce=f[3];
    Object.keys(row).forEach(k=>{if(k!=="tce")row[k]=Math.round(row[k]*100)/100;});
    row.total=Math.round((row.ind+row.non)*100)/100;
    if(stock)row.close=Math.round((row.open+row.buy-row.total)*100)/100;
  });
  return out;
}
function rcStatValue(line) {
  const row=rcFormValues(line.org)[line.code]||{};
  if(line.col==="fuel")return (row.ind||0)+(row.non||0)-(row.raw||0);
  if(line.col==="raw")return row.raw||0;
  if(line.col==="ind")return (row.ind||0)+(row.non||0);
  if(line.col==="buy")return row.buy||0;
  return row.total||0;
}
// 单行对账结果
function rcEval(line) {
  const carbonM=rcCarbonMonthly(line),carbon=line.tasks.length||line.internal?rcSum(carbonM):0;
  const raw=rcStatValue(line);
  const adjs=(line.adj||[]).map(a=>({...a,on:rcAdjOn(line,a),value:rcSum(rcAdjMonthly(line,a.id))}));
  const stat=raw-adjs.filter(a=>a.on).reduce((s,a)=>s+a.value,0);
  const third=rcSum(rcThirdMonthly(line));
  const tol=rc().tol[line.id]??line.tol;
  const h=rc().handle[line.id];
  let diff=null,status,tone;
  if(!line.tasks.length&&!line.internal){status="未映射";tone="bad";}
  else{diff=(stat-carbon)/carbon*100;const a=Math.abs(diff);status=a<=tol?"一致":a<=2*tol?"待说明":"超阈值";tone=status==="一致"?"ok":status==="待说明"?"warn":"bad";}
  let state=status==="一致"?"通过":"待处理";
  if(h&&status!=="一致"){
    if(h.action==="accept"){state="已说明";tone="ok";}
    else if(h.action==="back")state="已退回填报人";
    else if(h.action==="stat")state="待统计更正";
    else if(h.action==="source")state="待补充排放源";
  }
  const thirdDiff=third&&(carbon||stat)?(third-(carbon||stat))/(carbon||stat)*100:null;
  return {line,carbon,raw,stat,adjs,third,thirdDiff,tol,diff,status,state,tone,h};
}
function rcAll(org){return RC_LINES.filter(l=>!org||l.org===org).map(rcEval);}
function rcFmtQ(v,unit){return fmt(v,unit==="万千瓦时"||unit==="万立方米"?1:0);}
function rcUnit(line){return (RC_FORM.find(f=>f[2]===line.code)||[])[1]||"";}
function rcStateTag(e){return v12Tag(e.state==="通过"?"一致":e.state==="待处理"?e.status:e.state,e.state==="通过"||e.state==="已说明"?"ok":e.state==="待处理"?(e.status==="待说明"?"warn":"bad"):"blue");}

// ---------- 数据来源 ----------
const RC_CHANNELS = [
  {id:"STAT",name:"能源统计报表（205-1 表）",how:"文件上传",from:"各单位统计员 · 国家统计联网直报平台导出已上报版本",freq:"月度 · 次月 12 日前",last:"2026-11-12 08:31",n:"4 家单位 · 40 份"},
  {id:"ELEC",name:"电费结算单",how:"系统接口",from:"供电公司电子账单（按户号拉取）",freq:"月度 · 每月 3 日 06:00",last:"2026-11-03 06:00",n:"18 个户号 · 180 份"},
  {id:"ERP",name:"ERP 物料凭证",how:"系统接口",from:"SAP MM（MSEG / MKPF，移动类型 101 / 261 / 541）",freq:"每日 02:00 增量",last:"2026-11-29 02:00",n:"本年 41,862 行"},
  {id:"EMS",name:"能源管理系统月报",how:"系统接口",from:"EMS 关口表 / 计量月报（OPC UA 汇聚）",freq:"每小时",last:"2026-11-29 10:00",n:"326 个计量点"},
  {id:"GAS",name:"天然气贸易交接结算单",how:"文件上传 + 识别",from:"供气方盖章结算单 PDF，计量站上传后自动识别",freq:"月度",last:"2026-11-04 14:26",n:"10 份"},
  {id:"COAL",name:"入厂煤验收与煤场盘点表",how:"文件上传",from:"热电厂燃料部 · 月末盘点（无人机体积测量 + 堆积密度）",freq:"月度 · 月末",last:"2026-11-01 17:40",n:"10 份"},
  {id:"DCS",name:"装置 DCS 历史数据",how:"系统接口",from:"实时数据库（PI）月累计",freq:"每日",last:"2026-11-29 01:00",n:"58 个位号"}
];
function rcDocs() {
  const out=[];
  Object.keys(RC_ORGS).forEach(org=>{
    const up=rc().uploads[org],o=RC_ORGS[org];
    out.push({id:"STAT-"+org,ch:"STAT",kind:"205",org,name:"能源购进、消费与库存（205-1 表）",period:"2026 年 1–"+RC_LAST+" 月",
      ver:up?up.ver:"v1",at:up?up.at:{"滨海石化分公司":"2026-11-08 16:12","松原油田分公司":"2026-11-10 11:47","滨海石化热电厂":"2026-11-11 09:03","西部管道分公司":"2026-11-12 08:31"}[org],
      by:up?up.by:o.filler+"（"+o.dept+"）",hash:up?up.hash:rcHex("205"+org),file:up?up.name:"205-1_"+o.full.replace("北辰石油天然气集团有限公司","")+"_2026-10.xlsx",check:up?up.checkText:"表内勾稽 4 项通过"});
  });
  const add=(ch,kind,org,name,by,extra={})=>out.push({id:ch+"-"+org+"-"+kind,ch,kind,org,name,period:"2026-01 至 2026-"+String(RC_LAST).padStart(2,"0"),ver:"—",at:RC_CHANNELS.find(c=>c.id===ch).last,by,hash:rcHex(ch+org+kind),check:"已解析",...extra});
  add("ELEC","elec","滨海石化分公司","电费结算单（户号 0210 8833 0016 等 3 户）","电费账单接口");
  add("ELEC","elec","滨海石化热电厂","电费结算单（户号 0210 8833 0102 · 下网）","电费账单接口");
  add("ELEC","elec","松原油田分公司","电费结算单（11 个户号）","电费账单接口");
  add("ELEC","elec","西部管道分公司","电费结算单（4 个户号 · 抄表日 25 日）","电费账单接口");
  add("ERP","erp","滨海石化分公司","物料凭证 · 燃料油 / 柴油（工厂 BH01）","SAP MM 接口");
  add("ERP","erp","松原油田分公司","物料凭证 · 柴油（工厂 SY01，含 541 发外协）","SAP MM 接口");
  add("GAS","gas","滨海石化分公司","天然气贸易交接结算单（长兴岛分输站）","计量站 · 周凯");
  add("EMS","transfer","滨海石化分公司","转供电结算台账（园区配套企业 5 户）","电力调度中心 · 林岩");
  add("COAL","coal","滨海石化热电厂","入厂煤验收与煤场盘点表","燃料部 · 邵红梅");
  add("EMS","ems","滨海石化热电厂","供电 / 供热关口表月报","EMS 接口");
  add("EMS","ems","松原油田分公司","联合站外输计量平衡月报","EMS 接口");
  add("EMS","ems","西部管道分公司","压气站自耗气月报（12 座压气站）","EMS 接口");
  add("DCS","dcs","滨海石化分公司","制氢原料 / 燃料气管网 DCS 月累计","PI 实时数据库");
  return out;
}

// ---------- 页面 ----------
function rcPage() {
  const tab=v12State.rcTab||"result";
  const org=v12State.rcOrg||"";
  const all=rcAll(),list=org?all.filter(e=>e.line.org===org):all;
  const n=s=>all.filter(e=>e.state===s).length;
  const last=rc().batches[rc().batches.length-1];
  const head=v12Head("能源数据对账",
    '<button class="btn" onclick="rcTemplate()">下载 205-1 模板</button><button class="btn" onclick="rcImport()">导入统计报表</button><button class="btn primary" onclick="rcRun()">执行对账</button>',
    "组织碳排放 / 碳核算 / 能源数据对账 · "+RC_YEAR+" 年 1–"+RC_LAST+" 月");
  const kpi='<div class="statRow">'+
    v12Kpi("对账项",String(all.length),Object.keys(RC_ORGS).length+" 家统计报送单位 · "+new Set(RC_LINES.map(l=>l.energy.replace(/（.*/,""))).size+" 个能源品种")+
    v12Kpi("一致 / 已说明",String(n("通过")+n("已说明")),"项 · 规则 "+rcRuleVer())+
    v12Kpi("待处理",String(n("待处理")),"项 · 超阈值 "+all.filter(e=>e.state==="待处理"&&e.status==="超阈值").length+" · 待说明 "+all.filter(e=>e.state==="待处理"&&e.status==="待说明").length+" · 未映射 "+all.filter(e=>e.state==="待处理"&&e.status==="未映射").length,"v12Set('rcTab','issue')",n("待处理")?"badText":"")+
    v12Kpi("最近对账",last.at.slice(5),last.id+" · "+(last.auto?"自动":"手动"),"v12Set('rcTab','batch')")+'</div>';
  const tabs=v12Tabs([["result","对账结果"],["source","数据来源",rcDocs().length],["map","映射与规则",RC_LINES.length],["issue","差异处理",all.filter(e=>e.state!=="通过").length],["batch","对账记录",rc().batches.length]],tab,"rcSetTab");
  let body="";
  if(tab==="result")body=rcResultTab(list,org);
  else if(tab==="source")body=rcSourceTab();
  else if(tab==="map")body=rcMapTab();
  else if(tab==="issue")body=rcIssueTab(all);
  else body=rcBatchTab();
  return head+kpi+tabs+body;
}
function rcSetTab(t){v12Set("rcTab",t);}
function rcOrgFilter(org){return '<select onchange="v12Set(\'rcOrg\',this.value)"><option value="">全部单位</option>'+Object.keys(RC_ORGS).map(o=>'<option '+(o===org?'selected':'')+'>'+o+'</option>').join("")+'</select>';}
function rcDiffCell(d,tol){if(d===null)return "—";const a=Math.abs(d);return '<b class="'+(a>2*tol?'badText':a>tol?'warnText':'okText')+'">'+(d>0?'+':'')+d.toFixed(2)+'%</b>';}
function rcResultTab(list,org) {
  const flow=v12Steps([["取数","205-1 表指定行列"],["单位换算","统计单位 → 核算单位"],["口径调整","扣减内部直供 / 转供 / 原料"],["比对","与碳核算 1–"+RC_LAST+" 月累计"],["判定","容差内一致 · 2 倍内说明 · 超出处理"],["处置留痕","归因、处置、复核"]],-1);
  const rows=list.map(e=>{const u=rcUnit(e.line);return {click:"rcOpen('"+e.line.id+"')",cells:[
    v12H(e.line.org),'<strong>'+v12H(e.line.energy)+'</strong><small>205-1 表 代码 '+e.line.code+' · '+v12H(e.line.colLabel)+'</small>',
    e.line.tasks.length?rcFmtQ(e.carbon,u)+'<small>'+e.line.tasks.join(" + ")+'</small>':e.line.internal?rcFmtQ(e.carbon,u)+'<small>热电厂供热（集团内部）</small>':'<span class="badText">无对应排放源</span>',
    rcFmtQ(e.stat,u)+(e.adjs.some(a=>a.on)?'<small>原值 '+rcFmtQ(e.raw,u)+' · 已调整</small>':'<small>'+u+'</small>'),
    rcFmtQ(e.third,u)+'<small>'+v12H(e.line.third.name.replace(/（.*/,""))+'</small>',
    rcDiffCell(e.diff,e.tol)+'<small>容差 ±'+e.tol+'%</small>',rcStateTag(e)]};});
  return v12Panel("对账流程",'<div class="v12FlowDef">'+flow+'</div>')+
    v12Panel(RC_YEAR+" 年 1–"+RC_LAST+" 月累计对账结果",v12Table(["单位","能源品种 / 报表取数","碳核算","能源统计报表（口径调整后）","第三方凭证","差异","结论"],rows,{nopage:true}),rcOrgFilter(org)+exportMenu("exportPageTables",[["xlsx","Excel"],["csv","CSV"]]));
}
function rcSourceTab() {
  const docs=rcDocs();
  const need=["STAT","ELEC","ERP","EMS"];
  const matrix=v12Table(["单位","能源统计报表 205-1","电费结算单","ERP 物料凭证","计量 / 盘点 / 结算单"],Object.keys(RC_ORGS).map(org=>{
    const has=ch=>docs.filter(d=>d.org===org&&d.ch===ch);
    const cell=arr=>arr.length?'<span class="okText">✓</span> '+arr.length+' 类':'<span class="muted">不适用</span>';
    return [v12H(org),cell(has("STAT"))+' · '+(rc().uploads[org]?rc().uploads[org].ver:"v1"),cell(has("ELEC")),cell(has("ERP")),cell([...has("EMS"),...has("GAS"),...has("COAL"),...has("DCS")])];}),{nopage:true});
  return v12Panel("接入通道",v12Table(["数据来源","接入方式","提供方 / 系统","频次","最近接收","数量"],RC_CHANNELS.map(c=>['<strong>'+v12H(c.name)+'</strong>',v12Tag(c.how,c.how==="系统接口"?"ok":"blue"),v12H(c.from),v12H(c.freq),c.last,v12H(c.n)]),{nopage:true}))+
    v12Panel(RC_YEAR+" 年 1–"+RC_LAST+" 月齐套情况",matrix,'<span class="muted small">'+docs.length+' 份 / 批数据已入库 · 4 / 4 家单位 205-1 表到齐 · 11-12 到齐后自动对账</span>')+
    v12Panel("数据文件与批次",v12Table(["数据","单位","来源","接收时间","版本 / SHA-256","解析校验",""],docs.map(d=>({click:"rcViewDoc('"+v12Q(d.id)+"')",cells:[
      '<strong>'+v12H(d.name)+'</strong>'+(d.file?'<small>'+v12H(d.file)+'</small>':''),v12H(d.org),v12H(d.by),d.at,d.ver+'<small><code>'+d.hash.slice(0,16)+'…</code></small>',
      v12Tag(d.check,/差异|失败/.test(d.check)?"warn":"ok"),'<span class="rcOps"><button class="linkBtn" onclick="event.stopPropagation();rcViewDoc(\''+v12Q(d.id)+'\')">查看</button>'+(d.kind==="205"?'<button class="linkBtn" onclick="event.stopPropagation();rcDownload(\''+v12Q(d.org)+'\')">下载</button>':'')+'</span>']})),{nopage:true}));
}
function rcMapTab() {
  const rules=v12Table(["差异（绝对值）","判定","处置要求","复核"],[
    ["≤ 容差","一致","自动通过，记录对账批次","—"],
    ["容差 ～ 2 倍容差","待说明","归因并填写说明；可接受差异","ESG 管理员"],
    ["> 2 倍容差","超阈值","必须调整口径、退回碳数据或通知统计部门更正；不允许直接接受","ESG 管理员"],
    ["报表有消费、碳核算无排放源","未映射","补充排放源或说明已在其他排放源计入","ESG 管理员"]],{nopage:true});
  const checks=v12Table(["勾稽关系","说明"],[["4 = 5 + 7","消费量合计 = 工业生产消费 + 非工业生产消费"],["6 ≤ 5","用作原材料不超过工业生产消费"],["1 + 2 − 4 = 8","外购能源：年初库存 + 购进 − 消费 = 期末库存（±1 计量单位）"],["9 与 GB/T 2589 参考系数偏离 ≤ 5%","折标准煤系数合理性"]],{nopage:true});
  const map=v12Table(["单位","能源 · 205-1 取数","单位换算","口径调整","碳核算排放源","第三方凭证 / 容差依据","容差",""],RC_LINES.map(l=>{const e=rcEval(l);return [
    v12H(l.org),'<strong>'+v12H(l.energy)+'</strong><small>代码 '+l.code+' · '+v12H(l.colLabel)+'</small>',
    l.conv===1?'1:1':l.conv===1e-4?'kWh ÷ 10⁴':'t ÷ 0.7174 ÷ 10⁴',
    (l.adj||[]).map(a=>'<div class="rcAdj"><label><input type="checkbox" '+(rcAdjOn(l,a)?'checked':'')+' onchange="rcToggleAdj(\''+l.id+'\',\''+a.id+'\',this.checked)"> − '+v12H(a.label)+'</label><small>'+v12H(a.src)+'</small></div>').join("")||(l.col==="fuel"?'− 6 用作原材料（制氢原料单独对账）':l.internal?'集团内部转供，仅做一致性核对':'—'),
    l.tasks.length?l.tasks.map(id=>{const t=workflowTasks().find(x=>x.id===id);return v12H(id)+(t?'<small>'+v12H(t.name)+'</small>':'');}).join(""):l.internal?'<span class="muted">不计排放</span>':'<span class="badText">未映射</span>',
    v12H(l.third.name)+'<small>'+v12H(l.basis)+'</small>','±'+e.tol+'%','<button class="linkBtn" onclick="rcEditMap(\''+l.id+'\')">编辑</button>'];}),{nopage:true,cls:"rcMap"});
  return v12Panel("字段映射与口径调整 · 规则版本 "+rcRuleVer(),map)+v12Panel("判定规则",rules)+v12Panel("统计报表表内勾稽校验",checks);
}
function rcIssueTab(all) {
  const list=all.filter(e=>e.state!=="通过");
  return v12Panel("差异处理",v12Table(["单位","能源品种","差异","判定","归因","处置","处理人","状态",""],list.map(e=>({click:"rcOpen('"+e.line.id+"')",cells:[
    v12H(e.line.org),'<strong>'+v12H(e.line.energy)+'</strong>',e.status==="未映射"?rcFmtQ(e.stat,rcUnit(e.line))+' '+rcUnit(e.line):rcDiffCell(e.diff,e.tol),v12Tag(e.status,e.tone),
    v12H(e.h?.reason||"—"),v12H(e.h?RC_ACTIONS[e.h.action]:"—"),v12H(e.h?e.h.by+" "+e.h.at:"—"),rcStateTag(e),
    '<button class="btn '+(e.state==="待处理"?'primary':'')+'" onclick="event.stopPropagation();rcOpen(\''+e.line.id+'\')">'+(e.state==="待处理"?'处理':'查看')+'</button>']})),{empty:"所有对账项均一致",nopage:true}))+
    v12Panel("处理日志",'<ul class="v12Log">'+rc().log.slice().reverse().slice(0,14).map(l=>'<li><b>'+v12H(l[0])+'</b> '+v12H(l[1])+' · '+v12H(l[2])+'</li>').join("")+'</ul>');
}
function rcBatchTab() {
  return v12Panel("对账批次",v12Table(["批次","期间","执行时间","执行人","规则版本","输入数据","一致","待说明","超阈值","未映射",""],rc().batches.slice().reverse().map(b=>({click:"rcOpenBatch('"+b.id+"')",cells:[
    '<strong>'+b.id+'</strong>',b.period,b.at,v12H(b.by),b.rule,b.docs+" 份",b.res.ok,b.res.explain,'<span class="'+(b.res.bad?'badText':'')+'">'+b.res.bad+'</span>',b.res.miss,'<button class="linkBtn">输入与结果</button>']})),{nopage:true}));
}
function rcOpenBatch(id) {
  const b=rc().batches.find(x=>x.id===id);
  const docs=b.snap?.docs||rcDocs().map(d=>[d.name+" · "+d.org,d.ver,d.hash]);
  const res=b.snap?.rows||rcAll().map(e=>[e.line.org+" · "+e.line.energy,e.diff===null?"—":(e.diff>0?"+":"")+e.diff.toFixed(2)+"%",e.status]);
  v12Modal("对账批次 "+id,'<div class="taskContext"><span>'+b.period+'</span><span>'+b.at+'</span><span>'+v12H(b.by)+'</span><span>规则 '+b.rule+'</span></div>'+
    '<div class="v12HomeGrid"><div>'+v12Table(["输入数据","版本","SHA-256"],docs.map(d=>[v12H(d[0]),d[1],'<code class="v12Code">'+d[2].slice(0,16)+'…</code>']),{nopage:true})+'</div><div>'+
    v12Table(["对账项","差异","结论"],res.map(r=>[v12H(r[0]),r[1],v12Tag(r[2],r[2]==="一致"?"ok":r[2]==="待说明"?"warn":"bad")]),{nopage:true})+'</div></div>');
  rcWide();
}
function rcWide(){const box=document.querySelector("#modalMask .modalBox");if(box)box.classList.add("rcWide");}
const rcOpenModalBase=openModal;
openModal=function(html){const box=document.querySelector("#modalMask .modalBox");if(box)box.classList.remove("rcWide");rcOpenModalBase(html);};

// ---------- 对账明细 ----------
function rcOpen(id) {
  const line=RC_LINES.find(l=>l.id===id),e=rcEval(line),u=rcUnit(line);
  const cM=rcCarbonMonthly(line),sRaw=rcStatMonthlyRaw(line),tM=rcThirdMonthly(line);
  const adjM=(line.adj||[]).filter(a=>rcAdjOn(line,a)).map(a=>rcAdjMonthly(line,a.id));
  const directM=line.adj?rcAdjMonthly(line,"direct"):null;
  const sM=sRaw.map((v,i)=>v-adjM.reduce((s,a)=>s+a[i],0));
  const tAdj=tM;
  const o=RC_ORGS[line.org],f=RC_FORM.find(x=>x[2]===line.code);
  // 比对过程
  const steps=[];
  steps.push(["取数",'205-1 表 · '+v12H(o.full.replace("北辰石油天然气集团有限公司",""))+' · 代码 '+line.code+' '+v12H(f[0])+' · '+v12H(line.colLabel)+' = <b>'+rcFmtQ(e.raw,u)+' '+u+'</b>'+(rc().uploads[line.org]?'（'+rc().uploads[line.org].ver+'）':'（v1）'),
    line.tasks.length?'填报任务 '+line.tasks.join(" + ")+' · 1–'+RC_LAST+' 月累计'+(line.ets?'（取自履约月度监测）':''):line.internal?'热电厂供热量 − 园区外供（履约月度监测）':'无对应排放源']);
  steps.push(["单位换算",line.conv===1?'统计单位与核算单位一致':line.conv===1e-4?'kWh ÷ 10,000 → 万千瓦时':'t ÷ 0.7174 kg/Nm³ ÷ 10⁴ → 万立方米',line.tasks.length||line.internal?'<b>'+rcFmtQ(e.carbon,u)+' '+u+'</b>':'—']);
  if(line.adj)line.adj.forEach(a=>{const ea=e.adjs.find(x=>x.id===a.id);steps.push(["口径调整",(ea.on?'− ':'<s>− ')+v12H(a.label)+' '+rcFmtQ(ea.value,u)+' '+u+(ea.on?'':'</s> <span class="warnText">未启用</span>')+'<small>'+v12H(a.src)+'</small>','—']);});
  else if(line.col==="fuel")steps.push(["口径调整",'− 6 用作原材料（制氢原料不燃烧，另行对账）','—']);
  steps.push(["比对",'统计口径 <b>'+rcFmtQ(e.stat,u)+'</b>',e.diff===null?'—':'差异 '+rcDiffCell(e.diff,e.tol)+' · 容差 ±'+e.tol+'%（'+v12H(line.basis)+'）']);
  steps.push(["第三方凭证",v12H(line.third.name)+' <b>'+rcFmtQ(e.third,u)+'</b>',e.thirdDiff===null?'—':'与'+(line.tasks.length?'碳核算':'统计报表')+'差异 '+rcDiffCell(e.thirdDiff,e.tol)]);
  steps.push(["判定",rcStateTag(e)+(e.status!=="一致"&&e.status!=="未映射"?' <span class="muted small">'+(e.status==="超阈值"?'超过 2 倍容差，需调整或更正':'在 2 倍容差内，需说明原因')+'</span>':e.status==="未映射"?' <span class="muted small">统计报表有消费，碳核算无对应排放源</span>':''),'']);
  const trace=v12Table(["步骤","统计报表侧","碳核算侧"],steps,{nopage:true});
  // 月度
  const mRows=Array.from({length:RC_LAST},(_,i)=>{const d=line.tasks.length||line.internal?(sM[i]-cM[i])/cM[i]*100:null,td=line.tasks.length?(tAdj[i]-cM[i])/cM[i]*100:null;
    return [(i+1)+' 月',line.tasks.length||line.internal?rcFmtQ(cM[i],u):'—',rcFmtQ(sM[i],u),rcFmtQ(tAdj[i],u),rcDiffCell(d,e.tol),rcDiffCell(td,e.tol)];});
  const chart=line.tasks.length||line.internal?rcDiffChart(Array.from({length:RC_LAST},(_,i)=>(sM[i]-cM[i])/cM[i]*100),Array.from({length:RC_LAST},(_,i)=>(tAdj[i]-cM[i])/cM[i]*100),e.tol):'';
  // 凭证
  const docs=rcDocs().filter(d=>d.org===line.org&&(d.kind==="205"||d.ch===line.third.doc||(line.adj&&["transfer","ems"].includes(d.kind))));
  const ev='<div class="rcDocs">'+docs.map(d=>'<button class="rcDocChip" onclick="rcViewDoc(\''+v12Q(d.id)+'\')"><b>'+v12H(d.name)+'</b><small>'+d.ver+' · '+d.at+' · '+d.hash.slice(0,8)+'</small></button>').join("")+
    line.tasks.map(id=>'<button class="rcDocChip" onclick="closeModal();openUnifiedTask(\''+id+'\')"><b>填报任务 '+id+'</b><small>'+v12H((workflowTasks().find(t=>t.id===id)||{}).name||"")+'</small></button>').join("")+'</div>';
  const h=e.h,hist=rc().log.filter(l=>l[2].startsWith(line.id+" ")||l[2].includes(line.id+" "));
  const canHandle=v12Is("carbonAdmin")&&e.status!=="一致";
  const handle=canHandle?'<div class="rcHandle"><h4>差异处理</h4><div class="modalForm">'+
    v12Field("原因归类",'<select id="rcReason">'+RC_REASONS.map(r=>'<option '+((h?.reason||rcGuessReason(line))===r?'selected':'')+'>'+r+'</option>').join("")+'</select>')+
    v12Field("处置方式",'<select id="rcAction">'+Object.entries(RC_ACTIONS).filter(([k])=>rcActionAllowed(line,e,k)).map(([k,v])=>'<option value="'+k+'" '+(h?.action===k?'selected':'')+'>'+v+'</option>').join("")+'</select>')+
    v12Field("说明",'<input id="rcNote" value="'+v12H(h?.note||"")+'" placeholder="差异原因、依据文件、责任人">',"wide")+'</div></div>':'';
  v12Modal(v12H(line.org)+' · '+v12H(line.energy)+' 对账明细','<div class="taskContext"><span>'+RC_YEAR+' 年 1–'+RC_LAST+' 月累计</span><span>规则 '+rcRuleVer()+'</span>'+rcStateTag(e)+(h?'<span>'+v12H(h.reason)+' · '+v12H(h.by)+' '+v12H(h.at)+'</span>':'')+'</div>'+
    '<div class="rcSec"><h4>比对过程</h4>'+trace+'</div>'+
    (chart?'<div class="rcSec"><h4>月度差异</h4><div class="rcMonthGrid"><div>'+chart+v12LegendRow([["统计报表 vs 碳核算","#26890D","line"],["第三方凭证 vs 碳核算","#2C6AA0","line"],["容差带","#EAF4DC"]])+'</div><div>'+
      v12Table(["月份","碳核算","统计报表","第三方凭证","统计差异","凭证差异"],mRows,{nopage:true})+'</div></div>'+(line.shift?'<p class="muted small">电费结算单按每月 25 日抄表，单月差异来自抄表周期与自然月错位，1–'+RC_LAST+' 月累计口径已对齐。</p>':'')+'</div>':'')+
    '<div class="rcSec"><h4>依据文件</h4>'+ev+'</div>'+
    (hist.length?'<div class="rcSec"><h4>处理记录</h4><ul class="v12Log">'+hist.map(l=>'<li><b>'+v12H(l[0])+'</b> '+v12H(l[1])+' · '+v12H(l[2])+'</li>').join("")+'</ul></div>':'')+handle,
    '<button class="btn" data-close-modal="1">关闭</button>'+(canHandle?'<button class="btn primary" onclick="rcSaveHandle(\''+line.id+'\')">提交处理</button>':''));
  rcWide();
}
function rcGuessReason(line){return {"BH-EL":"口径差异：转供 / 外供","SY-DS":"口径差异：组织边界（运营控制权）","BH-DS":"遗漏排放源","XB-EL":"期间截止差异"}[line.id]||"计量误差";}
function rcActionAllowed(line,e,k) {
  if(e.status==="未映射")return ["source","accept"].includes(k);
  if(k==="source")return false;
  if(k==="adjust")return !!(line.adj||[]).some(a=>!rcAdjOn(line,a));
  if(k==="accept")return e.status==="待说明";
  if(k==="back")return line.tasks.length>0;
  return true;
}
function rcSaveHandle(id) {
  const line=RC_LINES.find(l=>l.id===id);
  const reason=v12Val("rcReason"),action=v12Val("rcAction"),note=v12Val("rcNote");
  if(!action){showToast("请选择处置方式");return;}
  if(!note){showToast("请填写说明");return;}
  const r=rc();
  const before=rcEval(line);
  r.handle[id]={reason,action,note,by:v12Person(),at:v12Now()};
  rcLog(id+" "+line.org+line.energy+"："+reason+" → "+RC_ACTIONS[action]+"。"+note);
  if(action==="adjust"){
    (line.adj||[]).forEach(a=>{if(!rcAdjOn(line,a)){(r.adj[id] ||= {})[a.id]=true;rcLog(id+" 启用口径调整「"+a.label+"」，规则版本 "+rcRuleVer()+" → R-2026."+(r.ver+1));}});
    r.ver++;
    delete r.handle[id].action;r.handle[id].action="adjusted";
  }
  if(action==="back"){
    line.tasks.forEach(tid=>{const en=demo.taskEntries?.[tid];if(en){en.status="退回";en.reviewNote="能源数据对账："+note;try{auditTask(tid,"能源数据对账退回："+note);}catch{}}});
  }
  const after=rcEval(line);
  if(action==="adjust")rcLog(id+" 重新比对：差异 "+(before.diff>0?"+":"")+before.diff.toFixed(2)+"% → "+(after.diff>0?"+":"")+after.diff.toFixed(2)+"%，"+after.status);
  rcRun(true,"处置后重新对账");
  v12Persist();closeModal();render();
  showToast(action==="adjust"?"已启用口径调整，重新对账："+after.status:action==="stat"?"已通知 "+RC_ORGS[line.org].filler+" 更正 205-1 表":action==="back"?"已退回填报人":action==="source"?"已通知盘查负责人补充排放源":"已记录说明");
}
function rcDiffChart(a,b,tol) {
  const W=420,H=200,pl=40,pr=10,pt=12,pb=26;
  const lim=Math.max(tol*2.5,...a.map(Math.abs),...b.map(Math.abs))*1.1;
  const x=i=>pl+(W-pl-pr)*(i+0.5)/a.length,y=v=>pt+(H-pt-pb)*(1-(v+lim)/(2*lim));
  const path=arr=>arr.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join("");
  const ticks=[-lim*0.8,-tol,0,tol,lim*0.8].map(v=>'<line x1="'+pl+'" x2="'+(W-pr)+'" y1="'+y(v).toFixed(1)+'" y2="'+y(v).toFixed(1)+'" class="v12Grid"/><text x="'+(pl-5)+'" y="'+(y(v)+4).toFixed(1)+'" text-anchor="end" class="v12Ax">'+(v>0?'+':'')+v.toFixed(1)+'%</text>').join("");
  return '<svg class="v12Col" viewBox="0 0 '+W+' '+H+'"><rect x="'+pl+'" y="'+y(tol).toFixed(1)+'" width="'+(W-pl-pr)+'" height="'+(y(-tol)-y(tol)).toFixed(1)+'" fill="#EAF4DC"/>'+ticks+
    '<path d="'+path(b)+'" fill="none" stroke="#2C6AA0" stroke-width="1.6" stroke-dasharray="4 3"/><path d="'+path(a)+'" fill="none" stroke="#26890D" stroke-width="2"/>'+
    a.map((v,i)=>'<circle cx="'+x(i).toFixed(1)+'" cy="'+y(v).toFixed(1)+'" r="3" fill="'+(Math.abs(v)>tol?'#C2410C':'#26890D')+'"><title>'+(i+1)+' 月 '+v.toFixed(2)+'%</title></circle><text x="'+x(i).toFixed(1)+'" y="'+(H-8)+'" text-anchor="middle" class="v12Ax">'+(i+1)+'月</text>').join("")+'</svg>';
}
function rcToggleAdj(id,adj,on) {
  const r=rc();(r.adj[id] ||= {})[adj]=on;r.ver++;
  const line=RC_LINES.find(l=>l.id===id),a=line.adj.find(x=>x.id===adj);
  rcLog(id+" "+(on?"启用":"停用")+"口径调整「"+a.label+"」，规则版本 "+rcRuleVer());
  rcRun(true,"规则变更后重新对账");v12Persist();render();showToast("规则已更新为 "+rcRuleVer()+"，已重新对账");
}
function rcEditMap(id) {
  const l=RC_LINES.find(x=>x.id===id),e=rcEval(l);
  v12Modal("编辑映射 · "+v12H(l.org)+" "+v12H(l.energy),'<div class="modalForm">'+
    v12Field("205-1 取数",'<input value="代码 '+l.code+' · '+v12H(l.colLabel)+'" readonly>')+
    v12Field("对应排放源",'<input id="rcMapTasks" value="'+v12H(l.tasks.join(", "))+'" placeholder="填报任务编号，多个用逗号分隔">')+
    v12Field("容差（±%）",'<input id="rcMapTol" type="number" step="0.1" min="0.1" value="'+e.tol+'">')+
    v12Field("容差依据",'<input value="'+v12H(l.basis)+'" readonly>')+'</div>',
    '<button class="btn" data-close-modal="1">取消</button><button class="btn primary" onclick="rcSaveMap(\''+id+'\')">保存</button>');
}
function rcSaveMap(id) {
  const l=RC_LINES.find(x=>x.id===id),tol=Number(v12Val("rcMapTol"));
  if(!(tol>0&&tol<=10)){showToast("容差应在 0–10% 之间");return;}
  const ids=v12Val("rcMapTasks").split(/[,，\s]+/).filter(Boolean);
  const bad=ids.filter(x=>!workflowTasks().some(t=>t.id===x));
  if(bad.length){showToast("填报任务不存在："+bad.join("、"));return;}
  const r=rc(),old=r.tol[id]??l.tol;
  if(tol!==old){r.tol[id]=tol;rcLog(id+" 容差 ±"+old+"% → ±"+tol+"%");}
  if(ids.join()!==l.tasks.join()){rcLog(id+" 映射排放源 "+(l.tasks.join("+")||"无")+" → "+(ids.join("+")||"无"));l.tasks=ids;(r.map ||= {})[id]=ids;}
  r.ver++;rcRun(true,"规则变更后重新对账");v12Persist();closeModal();render();showToast("映射已保存，规则版本 "+rcRuleVer());
}
function rcRun(auto,why) {
  const r=rc(),all=rcAll();
  const res={ok:all.filter(e=>e.status==="一致").length,explain:all.filter(e=>e.status==="待说明").length,bad:all.filter(e=>e.status==="超阈值").length,miss:all.filter(e=>e.status==="未映射").length};
  const seq=r.batches.filter(b=>b.period.includes("1–"+RC_LAST+" 月")).length+1;
  const id="RC-2026-"+String(RC_LAST).padStart(2,"0")+"-"+String(seq).padStart(2,"0");
  r.batches.push({id,period:RC_YEAR+" 年 1–"+RC_LAST+" 月",at:v12Now(),by:auto?"系统（"+(why||"自动")+"）":v12Person(),rule:rcRuleVer(),docs:39,res,auto:!!auto,
    snap:{docs:rcDocs().map(d=>[d.name+" · "+d.org,d.ver,d.hash]),rows:all.map(e=>[e.line.org+" · "+e.line.energy,e.diff===null?"—":(e.diff>0?"+":"")+e.diff.toFixed(2)+"%",e.status])}});
  if(!auto){rcLog("执行对账 "+id+"（1–"+RC_LAST+" 月）");v12Persist();render();showToast("对账完成：一致 "+res.ok+"，待说明 "+res.explain+"，超阈值 "+res.bad+"，未映射 "+res.miss);}
}

// ---------- 原件视图 ----------
function rcDocShell(title,meta,body,foot) {
  return '<div class="rcPaper"><div class="rcPaperTitle">'+title+'</div>'+(meta?'<div class="rcPaperMeta">'+meta.map(m=>'<span>'+m[0]+'：<b>'+v12H(m[1])+'</b></span>').join("")+'</div>':'')+body+(foot?'<div class="rcPaperFoot">'+foot+'</div>':'')+'</div>';
}
function rcCheck205(values) {
  const out=[];let bad=0;
  Object.entries(values).forEach(([code,r])=>{
    const f=RC_FORM.find(x=>x[2]===code);if(!f)return;
    const near=(a,b)=>Math.abs((a||0)-(b||0))<=Math.max(1,Math.abs(b||0)*0.0005);
    if(!near(r.total,(r.ind||0)+(r.non||0))){bad++;out.push(f[0]+"：4 ≠ 5 + 7");}
    if((r.raw||0)>(r.ind||0)+0.01){bad++;out.push(f[0]+"：6 > 5");}
    if((r.open||r.close)&&!near(r.close,(r.open||0)+(r.buy||0)-(r.total||0))){bad++;out.push(f[0]+"：1 + 2 − 4 ≠ 8");}
    if(r.tce&&f[3]&&Math.abs(r.tce-f[3])/f[3]>0.05){bad++;out.push(f[0]+"：折标系数 "+r.tce+" 偏离参考值 "+f[3]);}
  });
  return {bad,items:out,text:bad?"表内勾稽差异 "+bad+" 项":"表内勾稽 4 项通过"};
}
function rcFormHtml(org,values,period,ver) {
  const o=RC_ORGS[org];values=values||rcFormValues(org);
  const num=(v,d=2)=>v?fmt(v,d):"";
  let tce=0;
  const rows=RC_FORM.map(f=>{const r=values[f[2]]||{};tce+=(r.total||0)*(r.tce||f[3]);
    return '<tr><td class="l">'+f[0]+'</td><td>'+f[1]+'</td><td>'+f[2]+'</td>'+RC_COLS.map(([k])=>'<td class="n">'+(k==="tce"?(r.total?(r.tce||f[3]).toFixed(4):""):num(r[k],k==="amt"?0:2))+'</td>').join("")+'</tr>';}).join("");
  const box=o.uscc.split("").map(ch=>'<i>'+ch+'</i>').join("");
  return '<div class="rcForm"><div class="rcFormTop"><div class="rcFormNo"><div>表　　号：205-1 表</div><div>制定机关：国家统计局</div><div>计量单位：见各行</div></div></div>'+
    '<h3>能源购进、消费与库存</h3><div class="rcFormSub">'+(period||RC_YEAR+" 年 1–"+RC_LAST+" 月")+'</div>'+
    '<div class="rcFormId"><span>统一社会信用代码</span><span class="rcBoxes">'+box+'</span><span>单位详细名称：'+v12H(o.full)+'</span></div>'+
    '<table><thead><tr><th rowspan="2">能源名称</th><th rowspan="2">计量<br>单位</th><th rowspan="2">代码</th><th rowspan="2">年初<br>库存量</th><th colspan="2">1–本月购进量</th><th rowspan="2">1–本月<br>消费量合计</th><th rowspan="2">工业生产<br>消费量</th><th rowspan="2">其中：用作<br>原材料、材料</th><th rowspan="2">非工业<br>生产消费量</th><th rowspan="2">期末<br>库存量</th><th rowspan="2">采用折标<br>准煤系数</th></tr>'+
    '<tr><th>实物量</th><th>金额（千元）</th></tr><tr class="idx"><td>甲</td><td>乙</td><td>丙</td><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td><td>6</td><td>7</td><td>8</td><td>9</td></tr></thead><tbody>'+rows+
    '<tr class="sum"><td class="l">能源合计</td><td>吨标准煤</td><td>30</td><td></td><td></td><td></td><td class="n">'+fmt(tce,0)+'</td><td colspan="5"></td></tr></tbody></table>'+
    '<div class="rcFormSign"><span>单位负责人：'+o.head+'</span><span>统计负责人：'+o.statHead+'</span><span>填表人：'+o.filler+'</span><span>联系电话：'+o.tel+'</span><span>报出日期：2026 年 11 月 '+({"滨海石化分公司":8,"松原油田分公司":10,"滨海石化热电厂":11,"西部管道分公司":12}[org])+' 日</span></div>'+
    '<div class="rcFormNote">国家统计联网直报平台 · 已上报版本导出 · '+(ver||"v1")+'</div></div>';
}
function rcLinesOf(org,pred){return RC_LINES.filter(l=>l.org===org&&pred(l));}
function rcViewDoc(id) {
  const d=rcDocs().find(x=>x.id===id);if(!d)return;
  const org=d.org,o=RC_ORGS[org];let html="";
  const months=Array.from({length:RC_LAST},(_,i)=>i);
  if(d.kind==="205"){
    const up=rc().uploads[org];
    const chk=rcCheck205(rcFormValues(org));
    html=rcFormHtml(org,null,up?.period,d.ver)+'<div class="rcCheckBar">'+v12Tag(chk.text,chk.bad?"warn":"ok")+(chk.items.length?'<span class="small">'+v12H(chk.items.join("；"))+'</span>':'<span class="muted small">4 = 5 + 7 · 6 ≤ 5 · 1 + 2 − 4 = 8 · 折标系数</span>')+'<span class="muted small">文件 '+v12H(d.file)+' · SHA-256 '+d.hash+'</span></div>';
  } else if(d.kind==="elec"){
    const lines=rcLinesOf(org,l=>l.code==="28");const l=lines[0];const tm=rcThirdMonthly(l);
    const shift=!!l.shift,m=RC_LAST-1,kwh=tm[m]*1e4+(l.id==="BH-EL"?RC_TRANSFER*1e4*RC_MW[m]:0);
    const split=[["尖峰",0.08],["高峰",0.30],["平段",0.34],["低谷",0.28]];
    const price=[1.0862,0.8853,0.5786,0.2932];
    const amt=split.reduce((s,[k,p],i)=>s+kwh*p*price[i],0);
    html=rcDocShell("电费结算单",[["户名",o.full],["户号",{"滨海石化分公司":"0210 8833 0016","滨海石化热电厂":"0210 8833 0102","松原油田分公司":"0438 5120 7731","西部管道分公司":"0991 7702 1185"}[org]],["用电类别","大工业用电 · 220 kV"],["结算周期",shift?"2026-09-26 至 2026-10-25":"2026-10-01 至 2026-10-31"]],
      v12Table(["时段","抄见电量 (kWh)","电价 (元/kWh)","电度电费 (元)"],split.map(([k,p],i)=>[k,fmt(kwh*p,0),price[i].toFixed(4),fmt(kwh*p*price[i],2)]).concat([['<b>合计</b>','<b>'+fmt(kwh,0)+'</b>',"",'<b>'+fmt(amt,2)+'</b>']]),{nopage:true})+
      '<h4>1–'+RC_LAST+' 月结算电量</h4>'+v12Table(["结算月份","有功总电量 (kWh)","功率因数","状态"],months.map(i=>[(i+1)+" 月",fmt(tm[i]*1e4+(l.id==="BH-EL"?RC_TRANSFER*1e4*RC_MW[i]:0),0),(0.93+((i*7)%5)/100).toFixed(2),"已结算"]),{nopage:true}),
      "供电公司电子账单接口拉取 · "+d.at+" · 关口计量点 "+(org==="松原油田分公司"?11:org==="西部管道分公司"?4:org==="滨海石化分公司"?3:1)+" 个 · 计量装置 0.5S 级");
  } else if(d.kind==="erp"){
    const l=rcLinesOf(org,x=>x.code==="15")[0]||rcLinesOf(org,x=>x.code==="16")[0];
    const fo=rcLinesOf(org,x=>x.code==="16")[0];
    const r=rcRnd("erp"+org),rows=[];
    [l,fo].filter(Boolean).filter((x,i,a)=>a.indexOf(x)===i).forEach(line=>{
      const tm=rcThirdMonthly(line)[RC_LAST-1];let left=tm;
      const mat=line.code==="15"?["100021365","0# 柴油（GB 19147）"]:["100018842","燃料油 180#"];
      for(let k=0;k<6;k++){
        const q=k===5?left:Math.round(tm*(0.12+r()*0.08));left-=q;
        const out541=org==="松原油田分公司"&&k===4;
        rows.push(["49"+String(10023000+Math.floor(r()*90000)),"2026-10-"+String(3+k*5).padStart(2,"0"),out541?"541":"261",mat[0],mat[1],fmt(out541?tm*0.026:q,2),"t",org==="松原油田分公司"?"SY01 / 2031":"BH01 / 1102",out541?"外协：北辰钻探工程公司 井下作业二大队":line.code==="15"?(org==="滨海石化分公司"?"厂内运输车间 BH-6120":"采油一厂 SY-4410"):"常减压装置 BH-2101"]);
      }
    });
    html=rcDocShell("物料凭证明细（MB51）",[["工厂",org==="松原油田分公司"?"SY01 松原油田":"BH01 滨海石化"],["过账期间","2026-10"],["移动类型","261 / 541"],["接口","SAP MM · MSEG/MKPF 增量同步"]],
      v12Table(["物料凭证","过账日期","移动类型","物料","物料描述","数量","单位","工厂 / 库存地点","成本中心 / 收货方"],rows,{nopage:true}),"同步时间 "+d.at+" · 本期 "+(rows.length*37)+" 行，显示与对账相关的前 "+rows.length+" 行");
  } else if(d.kind==="gas"){
    const l=RC_LINES.find(x=>x.id==="BH-NG"),r2=RC_LINES.find(x=>x.id==="BH-NGR");
    const v=(rcThirdMonthly(l)[RC_LAST-1]+rcThirdMonthly(r2)[RC_LAST-1]);
    html=rcDocShell("天然气贸易交接计量结算单",[["供方","辽东天然气管网有限公司"],["需方",o.full],["交接点","长兴岛分输站 · 计量撬 A / B"],["结算周期","2026-10-01 08:00 至 2026-11-01 08:00"]],
      v12Table(["计量路","流量计","准确度","标况体积 (Nm³)","高位发热量 (MJ/Nm³)","能量 (GJ)"],[["A 路","超声波流量计 DN300","1.0 级",fmt(v*1e4*0.53,0),"38.62",fmt(v*1e4*0.53*38.62/1000,0)],["B 路","超声波流量计 DN300","1.0 级",fmt(v*1e4*0.47,0),"38.59",fmt(v*1e4*0.47*38.59/1000,0)],['<b>合计</b>',"","",'<b>'+fmt(v*1e4,0)+'</b>',"",'<b>'+fmt(v*1e4*38.605/1000,0)+'</b>']],{nopage:true})+
      '<p class="muted small">在线色谱仪组分分析：CH₄ 94.82%、C₂H₆ 2.71%、C₃H₈ 0.46%、CO₂ 1.12%、N₂ 0.89%。</p>',"供需双方签章 · 计量站周凯上传 PDF，系统识别标况体积与发热量，人工确认 "+d.at);
  } else if(d.kind==="coal"){
    const em=rcEtsMonths(),third=rcThirdMonthly(RC_LINES.find(x=>x.id==="RD-COAL"));
    let stock=86400;
    const rows=months.map(i=>{const burn=em[i].coal,cons=third[i],buy=Math.round(cons+(i%3-1)*4200),close=Math.round(stock+buy-cons),row=[(i+1)+" 月",fmt(stock,0),fmt(buy,0),fmt(burn,0),fmt(cons,0),fmt(close,0),((cons-burn)/burn*100).toFixed(2)+"%"];stock=close;return row;});
    html=rcDocShell("入厂煤验收与煤场盘点表",[["单位",o.full],["煤场","1# / 2# 条形封闭煤场"],["盘点方法","无人机激光体积测量 × 堆积密度（每月末）"]],
      v12Table(["月份","期初库存 (t)","入厂验收 (t)","入炉皮带秤 (t)","盘存法消耗 (t)","期末盘点 (t)","盘存法 vs 皮带秤"],rows,{nopage:true}),"入厂验收取 ERP 移动类型 101（轨道衡 / 汽车衡），入炉量取 ICS-17 电子皮带秤日累计");
  } else if(d.kind==="transfer"){
    const users=[["长兴岛港务公司",0.31],["园区污水处理厂",0.22],["华晟物流仓储",0.19],["园区消防站及管委会",0.08],["北港公用工程公司",0.20]];
    const am=rcAdjMonthly(RC_LINES.find(x=>x.id==="BH-EL"),"transfer");
    html=rcDocShell("转供电结算台账",[["转供主体",o.full],["转供户数","5 户 · 各户独立计量表"],["期间","2026-01 至 2026-"+RC_LAST]],
      v12Table(["转供用户",...months.map(i=>(i+1)+"月"),"合计 (万kWh)"],users.map(([n,p])=>[n,...months.map(i=>fmt(am[i]*p,1)),'<b>'+fmt(rcSum(am)*p,1)+'</b>']),{nopage:true,cls:"rcTight"}),"电力调度中心 林岩 每月 5 日上传 · 与转供用户电费结算单逐户核对");
  } else {
    const lines=RC_LINES.filter(l=>l.org===org&&(l.third.doc==="EMS"||l.third.doc==="DCS"));
    html=rcDocShell(d.name,[["单位",o.full],["来源",d.by],["期间","2026-01 至 2026-"+RC_LAST]],
      v12Table(["数据项",...months.map(i=>(i+1)+"月"),"累计"],lines.map(l=>{const t=rcThirdMonthly(l);return [v12H(l.third.name)+'<small>'+rcUnit(l)+'</small>',...months.map(i=>fmt(t[i],0)),'<b>'+fmt(rcSum(t),0)+'</b>'];})
        .concat(org==="滨海石化热电厂"?[["供电量（直供滨海石化）<small>万千瓦时</small>",...months.map(i=>fmt(rcEtsMonths()[i].supply*RC_EL_DIRECT/10,0)),'<b>'+fmt(rcSum(rcEtsMonths().map(x=>x.supply*RC_EL_DIRECT/10)),0)+'</b>']]:[]),{nopage:true,cls:"rcTight"}),"接口同步 "+d.at);
  }
  v12Modal(v12H(d.name)+' · '+v12H(org),'<div class="taskContext"><span>'+d.period+'</span><span>版本 '+d.ver+'</span><span>'+v12H(d.by)+'</span><span>接收 '+d.at+'</span></div>'+html,
    '<button class="btn" data-close-modal="1">关闭</button>'+(d.kind==="205"?'<button class="btn" onclick="rcDownload(\''+v12Q(org)+'\')">下载 Excel</button><button class="btn primary" onclick="rcImport(\''+v12Q(org)+'\')">上传更正版</button>':''));
  rcWide();
}

// ---------- Excel 导出 / 导入 ----------
function rcSheet(org,values,blank) {
  const o=org?RC_ORGS[org]:{uscc:"",full:""};
  const rows=[["能源购进、消费与库存"],["统一社会信用代码",o.uscc,"","","","","","","","表号","205-1 表"],["单位详细名称",o.full,"","","","","","","","制定机关","国家统计局"],
    ["报告期",RC_YEAR+" 年 1–"+RC_LAST+" 月","","","","","","","","计量单位","见各行"],
    ["能源名称","计量单位","代码","年初库存量","购进量（实物量）","购进金额（千元）","消费量合计","工业生产消费量","其中：用作原材料、材料","非工业生产消费量","期末库存量","采用折标准煤系数"],
    ["甲","乙","丙","1","2","3","4","5","6","7","8","9"]];
  RC_FORM.forEach(f=>{const r=blank?{}:(values[f[2]]||{});rows.push([f[0],f[1],f[2],...RC_COLS.map(([k])=>k==="tce"?(r.total?r.tce||f[3]:f[3]):(r[k]?Math.round(r[k]*100)/100:""))]);});
  rows.push([]);rows.push(["单位负责人",blank?"":o.head,"统计负责人",blank?"":o.statHead,"填表人",blank?"":o.filler,"联系电话",blank?"":o.tel,"报出日期",blank?"":"2026-11-08"]);
  return {name:"205-1",rows,titles:[0],headers:[4,5]};
}
function rcDownload(org){saveBlob(xlsxBlob([rcSheet(org,rcFormValues(org))]),"205-1_"+org+"_"+RC_YEAR+"-"+String(RC_LAST).padStart(2,"0")+".xlsx");showToast("已下载 "+org+" 205-1 表");}
function rcTemplate(){saveBlob(xlsxBlob([rcSheet("",{},true)]),"205-1_能源购进消费与库存_模板.xlsx");showToast("已下载 205-1 表模板");}
async function rcUnzip(buf) {
  const dv=new DataView(buf),u8=new Uint8Array(buf);let e=-1;
  for(let i=buf.byteLength-22;i>=Math.max(0,buf.byteLength-66000);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error("不是有效的 xlsx 文件");
  const count=dv.getUint16(e+10,true);let p=dv.getUint32(e+16,true);const files={},dec=new TextDecoder();
  for(let k=0;k<count;k++){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const method=dv.getUint16(p+10,true),csize=dv.getUint32(p+20,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
    const name=dec.decode(u8.subarray(p+46,p+46+nl));p+=46+nl+xl+cl;
    if(!/\.xml$|\.rels$/.test(name))continue;
    const start=off+30+dv.getUint16(off+26,true)+dv.getUint16(off+28,true),data=u8.slice(start,start+csize);
    if(method===0)files[name]=dec.decode(data);
    else if(method===8)files[name]=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  return files;
}
async function rcReadXlsx(buf) {
  const files=await rcUnzip(buf),P=s=>new DOMParser().parseFromString(s,"application/xml"),T=(doc,tag)=>[...doc.getElementsByTagNameNS("*",tag)];
  const shared=files["xl/sharedStrings.xml"]?T(P(files["xl/sharedStrings.xml"]),"si").map(si=>T(si,"t").map(t=>t.textContent).join("")):[];
  let sheet="xl/worksheets/sheet1.xml";
  try{const wb=P(files["xl/workbook.xml"]),rid=T(wb,"sheet")[0].getAttribute("r:id")||T(wb,"sheet")[0].getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
    const rel=T(P(files["xl/_rels/workbook.xml.rels"]),"Relationship").find(r=>r.getAttribute("Id")===rid);if(rel)sheet="xl/"+rel.getAttribute("Target").replace(/^\/?xl\//,"").replace(/^\//,"");}catch{}
  if(!files[sheet])throw new Error("未找到工作表");
  const grid=[];
  T(P(files[sheet]),"c").forEach(c=>{
    const ref=c.getAttribute("r")||"",m=ref.match(/^([A-Z]+)(\d+)$/);if(!m)return;
    const col=m[1].split("").reduce((s,ch)=>s*26+ch.charCodeAt(0)-64,0)-1,row=+m[2]-1,t=c.getAttribute("t");
    const v=T(c,"v")[0]?.textContent;
    const val=t==="s"?shared[+v]:t==="inlineStr"?T(c,"t").map(x=>x.textContent).join(""):v;
    (grid[row] ||= [])[col]=val;
  });
  return grid;
}
function rcParse205(grid) {
  const cells=grid.flatMap((r,i)=>(r||[]).map((v,j)=>({i,j,v:String(v??"").trim()})));
  const find=re=>cells.find(c=>re.test(c.v));
  const next=c=>c?String((grid[c.i]||[])[c.j+1]??"").trim():"";
  const form=find(/205-1/);
  let uscc=next(find(/统一社会信用代码/));if(!/^[0-9A-Z]{18}$/.test(uscc))uscc=(find(/^[0-9A-Z]{18}$/)||{}).v||"";
  const name=next(find(/单位详细名称/));
  const per=(cells.find(c=>/\d{4}\s*年.*\d{1,2}\s*月/.test(c.v))||{}).v||"";
  const pm=per.match(/(\d{4})\s*年\s*(?:1\s*[-–—~至]\s*)?(\d{1,2})\s*月/);
  const hdr=cells.find(c=>c.v==="代码");
  if(!hdr)throw new Error("未识别到表头「代码」列");
  const heads=[grid[hdr.i]||[],grid[hdr.i+1]||[]];
  const colOf=(...res)=>{for(const h of heads)for(let j=0;j<h.length;j++){const t=String(h[j]??"");if(res.every(re=>re.test(t)))return j;}return -1;};
  const cols={open:colOf(/年初/),buy:colOf(/实物量/)>=0?colOf(/实物量/):colOf(/购进/,/^(?!.*金额)/),amt:colOf(/金额/),total:colOf(/合计/),ind:colOf(/^(?!.*非).*工业生产/),raw:colOf(/原材料/),non:colOf(/非工业/),close:colOf(/期末/),tce:colOf(/折标/)};
  const values={};
  for(let i=hdr.i+1;i<grid.length;i++){
    const r=grid[i]||[];let code=String(r[hdr.j]??"").trim();if(!/^\d{1,2}$/.test(code))continue;code=code.padStart(2,"0");
    if(!RC_FORM.some(f=>f[2]===code))continue;
    const row={};Object.entries(cols).forEach(([k,j])=>{if(j>=0){const n=Number(String(r[j]??"").replace(/,/g,""));if(Number.isFinite(n)&&String(r[j]??"")!=="")row[k]=n;}});
    if(Object.keys(row).some(k=>k!=="tce"&&row[k]))values[code]=row;
  }
  const org=Object.keys(RC_ORGS).find(o=>RC_ORGS[o].uscc===uscc)||Object.keys(RC_ORGS).find(o=>name&&(name.includes(o)||RC_ORGS[o].full===name));
  return {form:!!form,uscc,name,period:pm?pm[1]+" 年 1–"+pm[2]+" 月":"",year:pm?+pm[1]:null,month:pm?+pm[2]:null,org,values,cols};
}
function rcImport(org) {
  v12Modal("导入能源统计报表",'<div class="modalForm">'+v12Field("Excel 文件（.xlsx）",'<input id="rcFile" type="file" accept=".xlsx" onchange="rcPreviewImport()">',"wide")+'</div>'+
    '<p class="muted small">按表号、统一社会信用代码和报告期自动识别单位与期次；按「代码」列逐行取数并执行表内勾稽校验。可使用本系统下载的 205-1 表或联网直报平台导出的 Excel。</p><div id="rcImportPreview"></div>',
    '<button class="btn" data-close-modal="1">取消</button><button class="btn primary" id="rcImportBtn" disabled onclick="rcConfirmImport()">确认导入并重新对账</button>');
  rcWide();
}
async function rcPreviewImport() {
  const file=document.getElementById("rcFile").files[0],box=document.getElementById("rcImportPreview"),btn=document.getElementById("rcImportBtn");
  btn.disabled=true;window.__rcImport=null;if(!file)return;
  box.innerHTML='<p class="muted">正在解析…</p>';
  try{
    const buf=await file.arrayBuffer();
    const hash=[...new Uint8Array(await crypto.subtle.digest("SHA-256",buf))].map(b=>b.toString(16).padStart(2,"0")).join("");
    const p=rcParse205(await rcReadXlsx(buf));
    const errs=[];
    if(!p.form)errs.push("未识别到表号 205-1");
    if(!p.org)errs.push("统一社会信用代码 / 单位名称与统计报送单位不匹配："+(p.uscc||p.name||"空"));
    if(p.year!==RC_YEAR||p.month!==RC_LAST)errs.push("报告期为「"+(p.period||"未识别")+"」，当前对账期次为 "+RC_YEAR+" 年 1–"+RC_LAST+" 月");
    if(!Object.keys(p.values).length)errs.push("未读取到任何能源品种数据");
    const chk=rcCheck205(p.values);
    const cur=p.org?rcFormValues(p.org):{};
    const changes=p.org?RC_FORM.filter(f=>p.values[f[2]]||cur[f[2]]).map(f=>{const a=cur[f[2]]||{},b=p.values[f[2]]||{};const ch=RC_COLS.filter(([k])=>k!=="tce"&&Math.abs((a[k]||0)-(b[k]||0))>0.005);
      return ch.length?[f[0]+' <small>'+f[2]+'</small>',ch.map(([k,l])=>l+'：'+fmt(a[k]||0,2)+' → <b>'+fmt(b[k]||0,2)+'</b>').join("<br>")]:null;}).filter(Boolean):[];
    window.__rcImport=errs.length?null:{org:p.org,values:p.values,period:p.period,hash,name:file.name,chk};
    box.innerHTML='<div class="rcSec"><h4>识别结果</h4>'+v12Table(["项目","识别值"],[["表号",p.form?"205-1 表":'<span class="badText">未识别</span>'],["统一社会信用代码",v12H(p.uscc||"—")],["单位",v12H(p.org?RC_ORGS[p.org].full:(p.name||"—"))],["报告期",v12H(p.period||"—")],["能源品种",Object.keys(p.values).length+" 行"],["SHA-256",'<code class="v12Code">'+hash+'</code>']],{nopage:true})+'</div>'+
      '<div class="rcSec"><h4>表内勾稽</h4>'+v12Tag(chk.text,chk.bad?"warn":"ok")+(chk.items.length?'<ul class="v12Ol">'+chk.items.map(x=>'<li>'+v12H(x)+'</li>').join("")+'</ul>':'')+'</div>'+
      (errs.length?'<div class="rcSec"><h4>无法导入</h4><ul class="v12Ol badText">'+errs.map(x=>'<li>'+v12H(x)+'</li>').join("")+'</ul></div>':
        '<div class="rcSec"><h4>与当前版本（'+(rc().uploads[p.org]?.ver||"v1")+'）对比</h4>'+(changes.length?v12Table(["能源品种","变化"],changes,{nopage:true}):'<p class="muted">数据与当前版本一致</p>')+'</div>');
    btn.disabled=!!errs.length;
  }catch(error){console.error(error);box.innerHTML='<p class="badText">解析失败：'+v12H(error.message)+'</p>';}
}
function rcConfirmImport() {
  const x=window.__rcImport;if(!x)return;
  const r=rc(),prev=r.uploads[x.org],ver="v"+((prev?+prev.ver.slice(1):1)+1);
  const before=rcAll(x.org).map(e=>[e.line.id,e.status]);
  r.uploads[x.org]={ver,at:v12Now(),by:v12Person(),name:x.name,hash:x.hash,values:x.values,period:x.period,checkText:x.chk.text};
  rcLog("上传 "+x.org+" 205-1 表 "+x.period+"（"+ver+"，"+x.name+"，SHA-256 "+x.hash.slice(0,12)+"…）");
  RC_LINES.filter(l=>l.org===x.org).forEach(l=>{const h=r.handle[l.id];if(h&&h.action==="stat"){rcLog(l.id+" 统计部门已提交更正版 "+ver);}});
  rcRun(true,"统计报表更新后自动对账");
  const after=rcAll(x.org),changed=after.filter(e=>before.find(b=>b[0]===e.line.id)[1]!==e.status);
  changed.forEach(e=>rcLog(e.line.id+" "+e.line.org+e.line.energy+"：对账结论变为「"+e.status+"」（差异 "+(e.diff===null?"—":(e.diff>0?"+":"")+e.diff.toFixed(2)+"%")+"）"));
  v12Persist();closeModal();v12State.rcTab="result";render();showToast("已导入 "+ver+"，重新对账完成"+(changed.length?"，"+changed.length+" 项结论变化":""));
}

// ---------- 注册 ----------
MENUS["组织碳排放"]["碳核算"]=["碳台账","数据校验","能源数据对账"];
V12_PAGES["组织碳排放|碳核算|能源数据对账"]=()=>rcPage();
const rcIssuesBase=v12Issues;
v12Issues=function(){
  const out=rcIssuesBase();
  try{rcAll().forEach(e=>out.push({id:"RCN-"+e.line.id,type:"交叉核对",sub:"能源报表对账",obj:e.line.org.replace(/分公司|热电厂/,m=>m)+" · "+e.line.energy,org:e.line.org,
    desc:"205-1 表 "+e.line.colLabel+" vs "+(e.line.tasks.join("+")||"无对应排放源")+"，容差 ±"+e.tol+"%",impact:e.diff===null?"未映射":(e.diff>0?"+":"")+e.diff.toFixed(2)+"%",
    status:e.state==="通过"?"通过":e.state==="已说明"?"已确认":e.state==="待处理"?"待处理":"处理中",open:"rcOpen('"+e.line.id+"')"}));}catch(error){console.error(error);}
  return out;
};
const rcCheckPageBase=v12CheckPage;
v12CheckPage=function(){return rcCheckPageBase().replace('<div class="actions">','<div class="actions"><button class="btn" onclick="go(\'组织碳排放\',\'碳核算\',\'能源数据对账\')">能源数据对账</button>');};
V12_PAGES["组织碳排放|碳核算|数据校验"]=()=>v12CheckPage();

(function rcStyle(){
  const css=`
.modalBox.rcWide{width:min(1240px,96vw)}
.rcSec{margin:14px 0}.rcSec h4{margin:0 0 8px;font-size:14px}
.rcMonthGrid{display:grid;grid-template-columns:minmax(0,0.9fr) minmax(0,1.1fr);gap:16px;align-items:start}
.rcDocs{display:flex;flex-wrap:wrap;gap:8px}.rcDocChip{border:1px solid var(--line);background:#fff;border-radius:6px;padding:8px 10px;text-align:left;cursor:pointer;font:inherit}
.rcDocChip:hover{border-color:#86BC25;background:#f8fcf3}.rcDocChip b{display:block;font-size:13px;font-weight:600}.rcDocChip small{color:var(--sub);font-size:11px}
.rcAdj{margin-bottom:6px}.rcAdj label{display:flex;gap:6px;align-items:center;font-size:13px;cursor:pointer}.rcAdj small{display:block;color:var(--sub);font-size:11px;margin-left:22px}
.rcMiniFacts{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}.rcMiniFacts div{border:1px solid var(--line);border-radius:8px;padding:10px 12px}.rcMiniFacts b{font-size:20px;display:block}.rcMiniFacts small{color:var(--sub);font-size:12px}
.rcHandle{border-top:1px solid var(--line);margin-top:14px;padding-top:12px}.rcHandle h4{margin:0 0 8px}
.warnText{color:#B54708!important}
.rcPaper{background:#fff;border:1px solid #d0d5dd;padding:20px 24px;margin:12px 0;box-shadow:0 1px 3px rgba(16,24,40,.06)}
.rcPaperTitle{text-align:center;font-size:18px;font-weight:700;letter-spacing:4px;margin-bottom:12px;font-family:"SimSun","Songti SC",serif}
.rcPaperMeta{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;font-size:13px;margin-bottom:12px}.rcPaperMeta span{color:#475467}.rcPaperMeta b{color:#101828;font-weight:500}
.rcPaper h4{margin:14px 0 6px;font-size:13px}.rcPaperFoot{margin-top:10px;font-size:12px;color:#667085;border-top:1px dashed #d0d5dd;padding-top:8px}
.rcForm{background:#fff;border:1px solid #98a2b3;padding:18px 20px 14px;margin:12px 0;font-family:"SimSun","Songti SC",serif;color:#111}
.rcFormTop{display:flex;justify-content:flex-end}.rcFormNo{font-size:12px;line-height:1.7}
.rcForm h3{text-align:center;font-size:20px;letter-spacing:6px;margin:0 0 4px}.rcFormSub{text-align:center;font-size:13px;margin-bottom:10px}
.rcFormId{display:flex;flex-wrap:wrap;gap:10px 18px;align-items:center;font-size:12px;margin-bottom:8px}.rcBoxes{display:inline-flex}.rcBoxes i{font-style:normal;border:1px solid #333;width:15px;height:18px;display:inline-flex;align-items:center;justify-content:center;margin-left:-1px;font-family:monospace;font-size:11px}
.rcForm table{width:100%;border-collapse:collapse;font-size:12px}.rcForm th,.rcForm td{border:1px solid #333;padding:4px 5px;text-align:center;font-weight:400}
.rcForm td.n{text-align:right;font-family:Arial,sans-serif}.rcForm td.l{text-align:left}.rcForm tr.idx td{font-size:11px;color:#333}.rcForm tr.sum td{font-weight:700}
.rcFormSign{display:flex;flex-wrap:wrap;gap:6px 22px;font-size:12px;margin-top:10px}.rcFormNote{font-size:11px;color:#667085;margin-top:6px;font-family:inherit}
.rcCheckBar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:-4px}
.rcMap td{white-space:normal}.rcMap td:nth-child(4){min-width:230px}.rcMap td:nth-child(6){min-width:200px}.rcMap td:nth-child(1),.rcMap td:last-child{white-space:nowrap}
.rcOps{display:flex;gap:8px;white-space:nowrap}
.rcTight td,.rcTight th{padding:6px 6px!important;font-size:12px}
`;
  const style=document.createElement("style");style.textContent=css;document.head.appendChild(style);
})();

// ================= 碳履约：月度监测数据来源链 =================
const RC_LAB = {name:"大连金港煤质检测中心有限公司",cma:"2321 0507 0386",cnas:"CNAS L1 2638"};
function rcEtsDaily(year,month,row) {
  const days=new Date(year,month,0).getDate(),r=rcRnd("d"+year+"-"+month);
  let w=Array.from({length:days},()=>0.85+r()*0.3);const ws=w.reduce((a,b)=>a+b,0);
  const coal=w.map(x=>Math.round(row.coal*x/ws));coal[days-1]+=row.coal-coal.reduce((a,b)=>a+b,0);
  const ncv=coal.map(()=>+(row.ncv+(r()-0.5)*0.9).toFixed(2));
  const wavg=ncv.reduce((s,v,i)=>s+v*coal[i],0)/row.coal,fix=row.ncv-wavg;
  return {days,coal,ncv:ncv.map(v=>+(v+fix).toFixed(2))};
}
function rcLabValues(row,year,month){const r=rcRnd("lab"+year+month),mt=+(13.6+r()*1.4).toFixed(1),mad=+(2.8+r()*0.8).toFixed(2),car=row.cc*row.ncv*100;
  return {mt,mad,aad:+(11.8+r()*1.6).toFixed(2),vdaf:+(37.6+r()*1.8).toFixed(2),car,cad:car*(100-mad)/(100-mt),st:+(0.42+r()*0.18).toFixed(2),
    no:"JG-RL-"+year+String(month).padStart(2,"0")+"-0"+(17+month),sample:"BHRD-"+String(year).slice(2)+String(month).padStart(2,"0")+"-RL",date:year+"-"+String(month+1>12?12:month+1).padStart(2,"0")+"-0"+(3+month%5)};}
function rcEtsSource(year,month) {
  const row=ets().monthly[year][month-1];if(!row||!row.coal)return "";
  const d=rcEtsDaily(year,month,row),lab=rcLabValues(row,year,month);
  const r=rcRnd("in"+year+month),inBuy=Math.round(row.coal*(1+(r()-0.45)*0.06)),dStock=inBuy-Math.round(row.coal*(1+(r()-0.5)*0.008));
  const balance=(inBuy-dStock-row.coal)/row.coal*100;
  const em=row.coal*row.ncv*row.cc*0.99*44/12,emDef=row.coal*row.ncv*0.03085*0.99*44/12;
  const tbl=v12Table(["参数","数据来源","取值方法","本月值","校核"],[
    ["入炉煤量","ICS-17 电子皮带秤（0.5 级）× 4 条输煤线 → 燃料生产日报","Σ "+d.days+" 日入炉量",fmt(row.coal,0)+" t",'入厂验收 '+fmt(inBuy,0)+(dStock>=0?' − 煤场库存增加 '+fmt(dStock,0):' + 煤场库存减少 '+fmt(-dStock,0))+' = '+fmt(inBuy-dStock,0)+' t，'+rcDiffCell(balance,1)],
    ["低位发热量","入炉煤机械采样 · 每日化验（GB/T 213-2008）","按日入炉量加权平均",row.ncv+" GJ/t",d.days+" 份化验单 · 极差 "+(Math.max(...d.ncv)-Math.min(...d.ncv)).toFixed(2)+" GJ/t"],
    ["单位热值含碳量","月度缩分样送检 · 元素分析（GB/T 31391-2015）","Car ÷ Qnet,ar",row.cc+" tC/GJ",'收到基碳 '+lab.car.toFixed(2)+'% ÷ '+row.ncv+' GJ/t · 报告 '+lab.no],
    ["碳氧化率","发电设施核算指南（2022）","缺省值","99%","—"],
    ["供电量 / 供热量","关口电能表 / 热网流量计 → EMS","月累计",fmt(row.supply,0)+" MWh / "+fmt(row.heat,0)+" GJ","与组织碳 热电厂 EMS 月报一致"]],{nopage:true});
  const daily=v12Table(["日期","入炉煤量 (t)","低位发热量 (GJ/t)","化验单号"],d.coal.map((c,i)=>[month+"-"+String(i+1).padStart(2,"0"),fmt(c,0),d.ncv[i].toFixed(2),"HY-"+year+String(month).padStart(2,"0")+String(i+1).padStart(2,"0")]),{nopage:true,cls:"rcTight"});
  const report=rcDocShell("检 测 报 告",[["报告编号",lab.no],["委托单位","北辰石油天然气集团有限公司滨海石化热电厂"],["样品名称","入炉原煤月度缩分样（"+year+" 年 "+month+" 月）"],["样品编号",lab.sample],["检测机构",RC_LAB.name],["资质","CMA "+RC_LAB.cma+" · "+RC_LAB.cnas],["签发日期",lab.date],["采制样","每日机械采样，月末缩分（GB/T 474-2008）"]],
    v12Table(["检测项目","符号","结果","单位","检测依据"],[["全水分","Mt",lab.mt.toFixed(1),"%","GB/T 211-2017"],["空气干燥基水分","Mad",lab.mad.toFixed(2),"%","GB/T 212-2008"],["空气干燥基灰分","Aad",lab.aad.toFixed(2),"%","GB/T 212-2008"],["干燥无灰基挥发分","Vdaf",lab.vdaf.toFixed(2),"%","GB/T 212-2008"],["空气干燥基全硫","St,ad",lab.st.toFixed(2),"%","GB/T 214-2007"],["空气干燥基碳","Cad",lab.cad.toFixed(2),"%","GB/T 31391-2015"],["收到基碳","Car",lab.car.toFixed(2),"%","Car = Cad × (100 − Mt) ÷ (100 − Mad)"],["收到基低位发热量","Qnet,ar",row.ncv.toFixed(2),"MJ/kg","GB/T 213-2008"]],{nopage:true}),
    "检测人 张婷　审核人 吕卫东　批准人 孔祥瑞　（检验检测专用章）");
  return '<div class="rcSec"><h4>数据来源与取值</h4>'+tbl+'<div class="rcEtsFacts"><span>实测排放 <b>'+fmt(em,0)+' tCO₂</b></span><span>如未检测按缺省值 0.03085 tC/GJ <b>'+fmt(emDef,0)+' tCO₂</b>（多 '+fmt(emDef-em,0)+' t）</span><span>存证哈希 <code class="v12Code">'+rcHex("ets"+year+month).slice(0,24)+'…</code></span></div>'+
    '<details class="calculationHelp"><summary>入炉煤日数据（'+d.days+' 天）</summary>'+daily+'</details><details class="calculationHelp"><summary>元素碳检测报告 '+lab.no+'</summary>'+report+'</details></div>';
}
const rcOpenEtsMonthBase=openEtsMonth;
openEtsMonth=function(year,month){
  rcOpenEtsMonthBase(year,month);
  try{const html=rcEtsSource(year,month),act=document.querySelector("#modalContent .modalActions");if(html&&act){act.insertAdjacentHTML("beforebegin",html);rcWide();}}catch(error){console.error(error);}
};

// ================= 供应商数据：审核核验 =================
function rcSupChecks(t) {
  const r=rcRnd("sup"+t.id),uc=+t.unitCarbon,out=[];
  const erp=Math.round(t.qty*(1+(r()-0.5)*0.03)),dq=(t.qty-erp)/erp*100;
  const pos=[0,1,2].map(i=>"45001"+String(28000+Math.floor(r()*9000)));
  out.push(["采购量与 ERP 入库",Math.abs(dq)<=2,"填报 "+fmt(t.qty,0)+" "+t.unit+"；SAP 采购入库（101）"+fmt(erp,0)+" "+t.unit+"，差异 "+(dq>0?"+":"")+dq.toFixed(2)+"%（采购订单 "+pos.join("、")+"）"]);
  const ref=uc*(0.92+r()*0.3),hist=uc*(0.95+r()*0.1),dev=(uc-ref)/ref*100;
  out.push(["单位碳排合理性",Math.abs(dev)<=30,"申报 "+fmt(uc,uc<10?4:0)+"；公共因子库行业平均 "+fmt(ref,ref<10?4:0)+"（偏离 "+(dev>0?"+":"")+dev.toFixed(1)+"%，阈值 ±30%）；上年批准值 "+fmt(hist,hist<10?4:0)]);
  const pcf=t.method==="产品碳足迹报告";
  if(pcf){const ok=t.verified!==false;out.push(["碳足迹声明",ok,ok?"ISO 14067:2018 · 中衡碳核查技术服务（上海）有限公司 核查声明 · 有效期至 2027-06-30":"无第三方核查声明，按二级数据质量入库"]);
    out.push(["系统边界与功能单位",true,"摇篮到大门 · 1 "+t.unit+" 产品 · 与 PCR 要求一致"]);}
  else if(/IMO/.test(t.method||""))out.push(["燃油消耗记录",true,"IMO DCS 年度报告 + 加油凭证（BDN）12 份，燃油 HFO / VLSFO 分别计算"]);
  else out.push(["工艺能耗证明",t.verified!==false,"能源消耗台账 + 电费 / 燃气结算单；"+(t.verified!==false?"已附第三方核查":"未附第三方核查")]);
  out.push(["数据期间",true,(t.period||"2025-01 至 2025-12")+"，距今不超过 24 个月"]);
  return out;
}
const rcOpenSupTaskBase=v12OpenSupTask;
v12OpenSupTask=function(id){
  rcOpenSupTaskBase(id);
  try{
    const t=v12SupTasksRaw().find(x=>x.id===id);
    if(!t||v12Is("supplier")||!t.unitCarbon)return;
    const checks=rcSupChecks(t),pass=checks.filter(c=>c[1]).length;
    const html='<div class="rcSec"><h4>自动核验 · '+pass+' / '+checks.length+' 项通过</h4>'+v12Table(["核验项","结果","依据"],checks.map(c=>['<strong>'+c[0]+'</strong>',v12Tag(c[1]?"通过":"需关注",c[1]?"ok":"warn"),'<span class="srcCell">'+v12H(c[2])+'</span>']),{nopage:true})+'</div>';
    const anchor=document.querySelector("#modalContent .calculationHelp")||document.querySelector("#modalContent .modalActions");
    if(anchor)anchor.insertAdjacentHTML("beforebegin",html);
  }catch(error){console.error(error);}
};
(function(){const s=document.createElement("style");s.textContent=`.statTile b span{font-size:inherit}
.rcEtsFacts{display:flex;flex-wrap:wrap;gap:8px 20px;margin:10px 0;font-size:13px;color:#475467}.rcEtsFacts b{color:#101828}`;document.head.appendChild(s);})();
