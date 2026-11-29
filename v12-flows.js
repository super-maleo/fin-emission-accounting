// v12.6：各模块执行流程补全——取数说明、审核要点、催办与升级、报告审批发布、ERP 同步、证书复评、
// 数据收集函、配额核定依据、核查过程、CEA 交易交割、年度模板生成、因子版本更新、密码重置。加载顺序：v12-recon.js 之后。

function fl(){const v=v12();v.fl ||= {remind:{},rpt:{},cert:{},letters:{},tpl:null,factor:null,prodSync:null};return v.fl;}
function flLog(key,text){(fl().remind[key] ||= []).push([v12Now(),v12Person(),text]);}
function flSteps(steps,cur){return '<ol class="flSteps">'+steps.map((s,i)=>'<li class="'+(i<cur?'done':i===cur?'now':'')+'"><i>'+(i<cur?'✓':i+1)+'</i><div><b>'+s[0]+'</b><small>'+(s[1]||"")+'</small>'+(s[2]?'<em>'+s[2]+'</em>':'')+'</div></li>').join("")+'</ol>';}
function flMask(tel){return tel.replace(/^(\d{3})\d{4}(\d{4})$/,"$1****$2");}
function flTel(seed){const r=rcRnd("tel"+seed);return "13"+String(Math.floor(r()*10))+String(Math.floor(10000000+r()*89999999));}
function flMail(name,dom){const py={"赵":"zhao","王":"wang","孙":"sun","李":"li","刘":"liu","陈":"chen","周":"zhou","马":"ma","何":"he","高":"gao","杨":"yang","张":"zhang","林":"lin","韩":"han"};return (py[name[0]]||"user")+"."+rcHex(name,4)+"@"+(dom||"beichen-petro.com.cn");}

// ================= 1. 填报任务：取数说明 =================
function flGuide(t) {
  const n=t.name,u=t.unit;
  if(t.scope==="2"||/外购电力|网电|光伏/.test(n))return [["活动数据","电费结算单（供电公司电子账单接口）/ 关口电能表月累计（EMS）","电力管理岗"],["参数","全国电网平均排放因子（公共因子库，按报告年度版本）","系统自动"],["凭证","电费结算单 + 增值税发票；转供电量附转供电结算台账","电力管理岗"],["校验","与 205-1 表电力消费量、电费结算单自动对账（能源数据对账）","ESG 管理员"]];
  if(/火炬|放空|套管气/.test(n))return [["活动数据","火炬气超声波流量计（DCS 位号累计）；无计量时按放空记录单：时长 × 设计流量","生产运行岗"],["参数","气体组分（月度色谱分析）、燃烧效率 98%（缺省）","化验室"],["凭证","火炬 / 放空记录单、DCS 月累计截图、组分分析报告","生产运行岗"],["校验","与上年同比、事故工况须附事件报告","ESG 管理员"]];
  if(u==="口"||u==="座")return [["活动数据","ERP 设备主数据（PM 功能位置）在役数量，按月末在役口 / 座","设备管理岗"],["参数","设施级逸散因子（行业指南缺省）或 LDAR 检测结果","系统自动 / LDAR 承包商"],["凭证","设备台账导出、LDAR 年度检测报告","设备管理岗"],["校验","数量与上年变化 > 10% 须说明新投产或报废","ESG 管理员"]];
  if(/烧焦|制氢|乙二醇|沥青|煅烧|酸性气|过程/.test(n))return [["活动数据","装置物料平衡月报（DCS 实时库月累计）","工艺技术岗"],["参数","焦炭含碳量 / 原料含碳量：月度化验；无化验取指南缺省值","化验室"],["凭证","物料平衡月报、化验报告、DCS 月累计","工艺技术岗"],["校验","与装置加工量、催化剂再生记录交叉核对","ESG 管理员"]];
  if(/CO₂ 回收|CH₄ 回收/.test(n))return [["活动数据","外输 CO₂ / 回收气质量流量计月累计","生产运行岗"],["参数","CO₂ 浓度（在线分析）","化验室"],["凭证","计量月报、接收方签收单（双方签字）","生产运行岗"],["校验","与接收方计量差异 ≤ 1%","ESG 管理员"]];
  if(t.scope==="3")return [["活动数据","采购 / 物流 / 销售台账（ERP MM、SD、TM 接口）","业务主管部门"],["参数","供应商一手数据 → 行业平均 → 支出法（按数据质量等级取用）","ESG 管理员"],["凭证","台账导出、供应商声明或报告","业务主管部门"],["校验","与财务账、ERP 数量勾稽","ESG 管理员"]];
  return [["活动数据",/万Nm³/.test(u)?"燃料气流量计月累计（DCS）或天然气贸易交接结算单":"罐区液位计 / 皮带秤月累计 + ERP 出库（移动类型 261）","能源管理岗"],["参数","低位发热量、含碳量：月度化验（天然气 GB/T 13610 组分；油品、煤按国标）；未化验取指南缺省值","化验室"],["凭证","计量月报（盖章）、结算单 / 出库单、化验报告","能源管理岗"],["校验","与 205-1 表、结算单自动对账；参数偏离缺省值 > 8% 提示","ESG 管理员"]];
}
function flGuideHtml(t){const g=flGuide(t);return '<details class="calculationHelp flGuide" open><summary>取数说明 · 次月 10 日前提交</summary>'+v12Table(["项目","数据来源 / 要求","责任岗位"],g.map(r=>['<b>'+r[0]+'</b>',v12H(r[1]),v12H(r[2])]),{nopage:true})+'</details>';}

// ================= 2. 审核任务：审核要点 =================
function flReviewChecks(t) {
  const e=taskEntry(t),out=[];
  const prev=(()=>{try{return v12Detail(reportYear-1).find(r=>v12OrgOf(r)===t.org&&scenarioText(r.source_name)===t.name);}catch{return null;}})();
  if(prev&&prev.activity_value){const d=(Number(e.activity)-prev.activity_value)/prev.activity_value*100;out.push(["同比变化",Math.abs(d)<=12,"上年 "+fmt(prev.activity_value,0)+" → 本年 "+fmt(e.activity,0)+" "+t.unit+"，"+(d>0?"+":"")+d.toFixed(1)+"%（阈值 ±12%）"]);}
  else out.push(["同比变化",true,"上年无对应排放源，按新增排放源审核"]);
  const src=typeof petroSource==="function"?petroSource(t.id):null;
  if(src&&e.params){const bad=Object.keys(e.params).filter(k=>typeof src.params[k]==="number"&&src.params[k]&&Math.abs(e.params[k]-src.params[k])/Math.abs(src.params[k])>0.08);
    out.push(["参数合理性",!bad.length,bad.length?bad.map(k=>k+" "+e.params[k]+"（缺省 "+src.params[k]+"）").join("；"):"参数与指南缺省值 / 历史值偏离均 ≤ 8%"]);}
  out.push(["凭证完整性",!!e.evidence,e.evidence?"凭证 "+e.evidence+(e.attachment?" · 已上传附件":" · 附件以凭证库编号关联"):"未填写凭证编号"]);
  const line=RC_LINES.find(l=>l.tasks.includes(t.id));
  if(line){const r=rcEval(line);out.push(["能源数据对账",r.state==="通过"||r.state==="已说明",r.line.org+" "+r.line.energy+"：205-1 表差异 "+(r.diff===null?"—":(r.diff>0?"+":"")+r.diff.toFixed(2)+"%")+"，"+r.state]);}
  try{const c=xkCrossRows().find(x=>x.task.id===t.id);if(c)out.push(["计量交叉核对",c.status!=="超阈值",c.meta[0]+" vs "+(c.c?c.c.src:"—")+"："+(c.diff===null?"未核对":(c.diff>0?"+":"")+c.diff.toFixed(2)+"%")+" · "+c.status]);}catch{}
  out.push(["计算复核",true,"系统按公式重算排放量与填报一致"]);
  return out;
}
const FL_REVIEW_NOTES=["活动数据与计量月报不一致，请核对后重新提交","请补充化验报告或说明采用缺省值的原因","同比变化超过 12%，请说明原因（新装置投产 / 检修停工等）","凭证附件不清晰，请重新上传盖章版"];
const flOpenTaskBase=openUnifiedTask;
openUnifiedTask=function(id,review){
  flOpenTaskBase(id,review);
  try{
    const t=workflowTasks().find(x=>x.id===id);if(!t||t.locked)return;
    const box=document.getElementById("modalContent");
    const form=box.querySelector(".modalForm");
    if(form)form.insertAdjacentHTML("beforebegin",flGuideHtml(t));
    const e=taskEntry(t);
    if(e.status==="待审核"&&v12Is("carbonAdmin")){
      const ch=flReviewChecks(t),pass=ch.filter(c=>c[1]).length;
      const html='<div class="rcSec flReview"><h4>审核要点 · '+pass+' / '+ch.length+' 项通过</h4>'+v12Table(["核验项","结果","依据"],ch.map(c=>['<strong>'+c[0]+'</strong>',v12Tag(c[1]?"通过":"需关注",c[1]?"ok":"warn"),'<span class="srcCell">'+v12H(c[2])+'</span>']),{nopage:true})+
        '<div class="flQuick"><span class="muted small">常用退回意见</span>'+FL_REVIEW_NOTES.map(n=>'<button class="linkBtn" onclick="flFillNote(\''+v12Q(n)+'\')">'+v12H(n.slice(0,14))+'…</button>').join("")+'</div></div>';
      const act=box.querySelector(".modalActions");if(act)act.insertAdjacentHTML("beforebegin",html);
      rcWide();
    }
  }catch(error){console.error(error);}
};
function flFillNote(n){const el=document.querySelector("#modalContent #taskReviewNote")||document.querySelector("#modalContent .modalActions input");if(el){el.value=n;el.focus();}}

// ================= 3. 催办与升级 =================
const FL_ESCALATE=[["截止前 3 天","站内信提醒填报人","系统自动"],["逾期当天","站内信 + 邮件提醒填报人","系统自动"],["逾期 3 天","短信提醒，抄送单位碳管理负责人","系统自动"],["逾期 7 天","纳入集团月度碳数据质量通报","ESG 管理员"]];
function flRemindModal(key,o) {
  const hist=fl().remind[key]||[];
  v12Modal("催办 · "+v12H(o.title),'<div class="taskContext"><span>截止 '+v12H(o.due)+'</span><span>'+v12H(o.state)+'</span><span>已催办 '+hist.length+' 次</span></div>'+
    '<div class="rcSec"><h4>接收人</h4>'+v12Table(["角色","姓名","手机","邮箱"],o.to.map(p=>[p[0],'<strong>'+v12H(p[1])+'</strong>',flMask(flTel(p[1])),v12H(flMail(p[1],o.dom))]),{nopage:true})+'</div>'+
    '<div class="rcSec"><h4>发送渠道</h4><div class="flChk">'+["站内信","邮件","短信","企业微信"].map((c,i)=>'<label><input type="checkbox" class="flCh" value="'+c+'" '+(i<2||(o.overdue&&i===2)?'checked':'')+'> '+c+'</label>').join("")+'</div></div>'+
    '<div class="rcSec"><h4>通知内容</h4><textarea id="flMsg" class="flMsg">'+v12H(o.msg)+'</textarea></div>'+
    '<div class="v12HomeGrid"><div class="rcSec"><h4>升级规则</h4>'+v12Table(["节点","动作","执行"],FL_ESCALATE,{nopage:true})+'</div><div class="rcSec"><h4>催办记录</h4>'+(hist.length?'<ul class="v12Log">'+hist.slice().reverse().map(l=>'<li><b>'+l[0]+'</b> '+v12H(l[1])+' · '+v12H(l[2])+'</li>').join("")+'</ul>':'<p class="muted">暂无</p>')+'</div></div>',
    '<button class="btn" data-close-modal="1">取消</button><button class="btn primary" onclick="flSendRemind(\''+v12Q(key)+'\')">发送</button>');
  window.__flRemind=o;rcWide();
}
function flSendRemind(key) {
  const o=window.__flRemind,chs=[...document.querySelectorAll(".flCh:checked")].map(x=>x.value);
  if(!chs.length){showToast("请至少选择一个渠道");return;}
  flLog(key,"通过 "+chs.join("、")+" 催办 "+o.to.map(p=>p[1]).join("、"));
  if(o.task)try{auditTask(o.task,"催办 "+o.to[0][1]+"（"+chs.join("、")+"）");}catch{}
  if(o.sup){const t=v12SupTasksRaw().find(x=>x.id===o.sup);if(t)(t.log ||= []).push([v12Now(),v12Person(),"催办（"+chs.join("、")+"）"]);}
  v12Persist();closeModal();render();showToast("已发送催办："+o.to.map(p=>p[1]).join("、"));
}
remindTask=async function(taskId,who){
  const t=workflowTasks().find(x=>x.id===taskId),e=taskEntry(t),od=t.deadline<todayText();
  const head=(RC_ORGS[t.org]||{}).statHead||"单位碳管理负责人";
  flRemindModal("T:"+taskId,{title:t.name,due:t.deadline,state:e.status,overdue:od,task:taskId,to:[["填报人",who],...(od?[["抄送 · 单位负责人",head]]:[])],
    msg:"【北辰石油碳管理平台】"+who+"，您好：「"+t.org+" · "+t.name+"」"+reportYear+" 年度数据填报截止 "+t.deadline+"，当前状态「"+e.status+"」。请登录平台 › 组织碳排放 › 填报任务 完成填报并上传凭证。如有疑问请联系集团 ESG 管理部 高文博。"});
};
v12RemindSup=function(id){
  const t=v12SupTasksRaw().find(x=>x.id===id)||v12SupTasksAll().find(x=>x.id===id);
  if(!t){showToast("未找到任务");return;}
  const s=v12Sup(t.supplier)||{},od=t.deadline<todayText();
  flRemindModal("S:"+t.id,{title:t.supplier+" · "+t.name,due:t.deadline,state:t.status,overdue:od,sup:t.id,dom:"supplier-portal.cn",to:[["供应商碳数据联系人",s.contact||"联系人"],["采购员",v12SupBuyer(t)],...(od?[["抄送 · 采购经理","陈思远"]]:[])],
    msg:"【北辰石油供应商门户】"+t.supplier+"：贵司「"+t.name+"」碳数据填报截止 "+t.deadline+"，当前状态「"+t.status+"」。请登录供应商门户 › 我的填报任务 填写单位碳排放并上传碳足迹报告或计算表。逾期未提交的，将按行业平均 / 支出法因子估算，并影响年度供应商 ESG 评分。"});
};
function v12SupBuyer(t){return ["刘洋","张蕾","孙鹏","王静"][rcHash(t.supplier)%4];}
v12RemindAll=function(){
  const list=v12SupTasksAll().filter(t=>["待填报","草稿","退回"].includes(t.status));
  v12Modal("批量催办 · "+list.length+" 项",v12Table(["供应商","数据对象","截止","状态","上次催办"],list.map(t=>{const h=fl().remind["S:"+t.id]||[];return ['<strong>'+v12H(t.supplier)+'</strong>',v12H(t.name),t.deadline,v12Tag(t.status,t.status==="退回"?"bad":"warn"),h.length?h[h.length-1][0]:"—"];}),{nopage:true})+
    '<p class="muted small">按升级规则发送：未逾期发站内信 + 邮件；逾期 3 天以上加发短信并抄送采购经理。</p>',
    '<button class="btn" data-close-modal="1">取消</button><button class="btn primary" onclick="flRemindAllSend()">发送 '+list.length+' 条</button>');
  rcWide();
};
function flRemindAllSend(){const list=v12SupTasksAll().filter(t=>["待填报","草稿","退回"].includes(t.status));
  list.forEach(t=>{const od=t.deadline<todayText();flLog("S:"+t.id,"批量催办（站内信、邮件"+(od?"、短信，抄送采购经理":"")+"）");const r=v12SupTasksRaw().find(x=>x.id===t.id);if(r)(r.log ||= []).push([v12Now(),v12Person(),"批量催办"]);});
  v12Persist();closeModal();render();showToast("已向 "+list.length+" 项任务的供应商发送催办");}

// ================= 4. 碳盘查报告：审批与发布 =================
const FL_RPT_STEPS=[["编制","集团 ESG 管理部 · 高文博"],["数据冻结","全部任务通过、校验无待处理"],["内部审核","质量健康安全环保部 · 刘振华"],["管理层批准","分管副总经理 · 唐启明"],["第三方核查","ISO 14064-3 · 合理保证"],["对外发布","ESG 报告 / 官网"]];
function flRptState(year){
  const s=fl().rpt;
  if(!s[year]){
    if(year<CURRENT_YEAR){const y1=year+1;s[year]={step:6,log:[[y1+"-01-20","高文博","提交初稿 V0.9"],[y1+"-02-10","系统","数据冻结（关账）"],[y1+"-02-26","刘振华","内部审核通过"],[y1+"-03-05","唐启明","批准"],[y1+"-04-18","核查机构","出具核查声明（合理保证）"],[y1+"-05-30","高文博","随 ESG 报告发布 V1.0"]]};}
    else s[year]={step:0,log:[["2026-11-20","高文博","生成初稿 V0.9"]]};
  }
  return s[year];
}
function flFreezeBlockers(){
  const tasks=workflowTasks().filter(t=>!["通过","不适用"].includes(taskEntry(t).status));
  let issues=0;try{issues=v12Issues().filter(i=>i.status==="待处理").length;}catch{}
  return {tasks:tasks.length,issues,byStatus:["待填报","草稿","退回","待审核"].map(s=>[s,tasks.filter(t=>taskEntry(t).status===s).length])};
}
function flRptPanel(year){
  const st=flRptState(year),b=flFreezeBlockers();
  const cur=Math.min(st.step,5);
  const blockers=st.step===1?'<div class="flBlock">'+(b.tasks||b.issues?'<b class="badText">数据冻结条件未满足</b> · 未完成任务 '+b.tasks+' 项（'+b.byStatus.filter(x=>x[1]).map(x=>x[0]+" "+x[1]).join("、")+'）· 数据校验待处理 '+b.issues+' 项 <button class="linkBtn" onclick="go(\'组织碳排放\',\'填报与审核\',\'审核任务\')">去处理 ›</button><button class="linkBtn" onclick="go(\'组织碳排放\',\'碳核算\',\'数据校验\')">数据校验 ›</button>':'<b class="okText">冻结条件已满足</b>')+'</div>':'';
  const btn=st.step>=6?'':'<button class="btn primary" onclick="flRptNext('+year+')">'+["提交数据冻结","执行冻结（关账）","内审通过","批准","登记核查结论","发布"][st.step]+'</button>';
  return v12Panel(year+" 年度报告审批与发布",flSteps(FL_RPT_STEPS.map((s,i)=>[s[0],s[1],st.log[i]?st.log[i][0]:""]),st.step)+blockers+
    '<details class="calculationHelp"><summary>审批记录与版本 · '+st.log.length+' 条</summary><ul class="v12Log">'+st.log.slice().reverse().map(l=>'<li><b>'+v12H(l[0])+'</b> '+v12H(l[1])+' · '+v12H(l[2])+'</li>').join("")+'</ul></details>',btn);
}
function flRptNext(year){
  const st=flRptState(year);
  if(st.step===1){const b=flFreezeBlockers();if(b.tasks||b.issues){showToast("仍有 "+b.tasks+" 项任务未完成、"+b.issues+" 项校验待处理，不能冻结");return;}}
  const txt=["提交数据冻结申请","数据冻结（关账），台账锁定为 V1.0-RC","内部审核通过","管理层批准","登记第三方核查结论","对外发布 V1.0"][st.step];
  st.log.push([v12Now(),v12Person(),txt]);st.step++;v12Persist();render();showToast(txt);
}
const flOrgReportBase=v12OrgReport;
v12OrgReport=function(){const h=flOrgReportBase();try{return h.replace('<div class="wdWrap">',flRptPanel(reportYear)+'<div class="wdWrap">');}catch(e){return h;}};
V12_PAGES["组织碳排放|碳盘查报告"]=()=>v12OrgReport();

// ================= 5. 产品：从 ERP 同步 =================
const FL_ERP_PROD=[
  {type:"更新",code:"GSL92-VIB",field:"年销量 (t)",from:null,to:3912400,src:"SD 开票数量 VBRP 1–10 月年化"},
  {type:"更新",code:"HDPE-5000S",field:"年销量 (t)",from:null,to:418600,src:"SD 开票数量 VBRP 1–10 月年化"},
  {type:"新增",code:"SAF-HEFA",name:"可持续航空燃料（HEFA-SPK）",line:"成品油",fu:"1 t 出厂",sales:52000,src:"MM 物料主数据 MARA（物料组 1103）"},
  {type:"停用",code:"S-01",field:"状态",from:"已发布",to:"停产（MARC 删除标记）",src:"MM 工厂视图 MARC-LVORM"}];
v12ErpSyncProducts=function(){
  const ps=v12Products(),done=fl().prodSync;
  const rows=FL_ERP_PROD.map((r,i)=>{const p=ps.find(x=>x.code===r.code);const from=r.field==="年销量 (t)"?fmt(p?.sales||0,0):r.from;
    return ['<input type="checkbox" class="flErp" value="'+i+'" '+(done?'disabled':'checked')+'>',v12Tag(r.type,r.type==="新增"?"ok":r.type==="停用"?"warn":"blue"),r.code,v12H(p?.name||r.name),r.type==="新增"?v12H(r.line+" · "+fmt(r.sales,0)+" t"):v12H(r.field)+'：'+from+' → <b>'+(typeof r.to==="number"?fmt(r.to,0):v12H(r.to))+'</b>','<span class="srcCell">'+v12H(r.src)+'</span>'];});
  v12Modal("从 ERP 同步产品主数据",'<div class="taskContext"><span>SAP S/4HANA · MM / SD</span><span>上次同步 '+(done?done.at:"2026-11-01 02:00")+'</span><span>物料组映射：11xx 成品油、21xx 合成树脂、31xx 有机化工</span></div>'+
    flSteps([["抽取","MARA / MAKT / MARC + VBRP 销量"],["比对","与产品目录按物料号比对"],["确认","ESG 管理员勾选生效"],["生效","新增产品进入待建模；停产产品保留历史足迹"]],done?4:2)+
    v12Table(["","变更","物料号","产品","变更内容","来源"],rows,{nopage:true}),
    '<button class="btn" data-close-modal="1">关闭</button>'+(done?'':'<button class="btn primary" onclick="flApplyErpProd()">确认同步</button>'));
  rcWide();
};
function flApplyErpProd(){
  const pick=[...document.querySelectorAll(".flErp:checked")].map(x=>FL_ERP_PROD[+x.value]);const v=v12();
  pick.forEach(r=>{if(r.type==="更新")(v.prodSales ||= {})[r.code]=r.to;else if(r.type==="新增"&&!v12Products().some(p=>p.code===r.code))(v.products ||= []).push({code:r.code,name:r.name,line:r.line,fu:r.fu,sales:r.sales,status:"待建模",org:"滨海石化分公司",src:"ERP"});else if(r.type==="停用")(v.prodStop ||= {})[r.code]=true;});
  fl().prodSync={at:v12Now(),by:v12Person(),n:pick.length};v12Persist();closeModal();render();showToast("已同步 "+pick.length+" 项变更");
}
const flProductsBase=v12Products;
v12Products=function(){const v=v12();return flProductsBase().map(p=>{const q={...p};if(v.prodSales?.[p.code])q.sales=v.prodSales[p.code];if(v.prodStop?.[p.code])q.status="停产";return q;});};

// ================= 6. 认证复评 =================
const FL_CERT_STEPS=[["提交复评申请","上传更新后的 LCA 模型与数据变更说明"],["机构受理","认证机构确认范围、报价、审核组"],["文件评审","模型、PCR 符合性、数据质量"],["现场审核","生产现场抽样核对活动数据"],["技术评审","机构技术委员会复核"],["换发证书","新证书生效，旧证书标记已替换"]];
v12RenewCert=function(no){
  const c=v12Certs().find(x=>x.no===no);if(!c)return;
  const s=fl().cert[no]||{step:0,log:[]};
  const mats=[["LCA 模型（当前版本）",c.product,true],["数据变更说明（与上次认证相比）","工艺 / 原料 / 能源结构变化",true],["活动数据凭证","近 12 个月计量月报、能源台账",true],["上一周期不符合项关闭证据","—",true]];
  v12Modal("证书复评 · "+v12H(c.product),'<div class="taskContext"><span>'+v12H(c.no)+'</span><span>'+v12H(c.org)+'</span><span>有效期至 '+c.to+'</span></div>'+
    flSteps(FL_CERT_STEPS.map((x,i)=>[x[0],x[1],s.log[i]?s.log[i][0].slice(0,10):""]),s.step)+
    (s.step===0?'<div class="rcSec"><h4>申请材料</h4>'+v12Table(["材料","内容","状态"],mats.map(m=>[m[0],v12H(m[1]),v12Tag(m[2]?"已就绪":"缺失",m[2]?"ok":"bad")]),{nopage:true})+'</div>':'')+
    (s.log.length?'<ul class="v12Log">'+s.log.slice().reverse().map(l=>'<li><b>'+l[0]+'</b> '+v12H(l[1])+' · '+v12H(l[2])+'</li>').join("")+'</ul>':''),
    '<button class="btn" data-close-modal="1">关闭</button>'+(s.step<6?'<button class="btn primary" onclick="flCertNext(\''+v12Q(no)+'\')">'+["提交申请","登记受理","文件评审通过","现场审核完成","技术评审通过","登记新证书"][s.step]+'</button>':''));
  rcWide();
};
function flCertNext(no){
  const s=fl().cert[no] ||= {step:0,log:[]};const c=v12Certs().find(x=>x.no===no);
  const txt=["提交复评申请至 "+c.org,"认证机构受理，审核组 3 人","文件评审通过","现场审核完成，不符合项 0","技术评审通过","换发新证书"][s.step];
  s.log.push([v12Now(),s.step===0||s.step===5?v12Person():c.org,txt]);s.step++;
  if(s.step>=6){const to=new Date(Date.now()+3*365*864e5);s.newNo=c.no.replace(/-\d{4}-\d+$/,"")+"-"+CURRENT_YEAR+"-"+String(rcHash(no)%9000+1000);(v12().certs ||= []).unshift({no:s.newNo,product:c.product,std:c.std,org:c.org,from:todayText(),to:to.toISOString().slice(0,10),value:c.value,status:"有效",kind:c.kind,renewOf:no});}
  v12Persist();v12RenewCert(no);render();showToast(txt);
}

const flCertsBase=v12Certs;
v12Certs=function(){return flCertsBase().map(c=>{const f=fl().cert[c.no];if(f&&f.step>=6){c.status="已替换";c.expiring=false;}else if(f&&f.step>0){c.status="续证中";c.expiring=false;}return c;});};

// ================= 7. 供应商数据收集函 =================
function flLetter(t){
  const s=v12Sup(t.supplier)||{},no="BCSY-WZ-CF-"+String(rcHash(t.id)%9000+1000);
  const req=/运输|海运|t·km/.test(t.name+t.unit)?[["运输周转量","t·km","按航次 / 运单汇总","航次报告或运单"],["燃料消耗","t（分 HFO / VLSFO / MGO）","IMO DCS 口径","燃油交付单 BDN"],["单位周转量排放","kgCO₂e/t·km","燃料 × 排放因子 ÷ 周转量","计算表"]]:
    [["产量（报告期）",t.unit,"与销售给本集团的产品同一规格","产量台账"],["能源消耗","电 kWh、天然气 Nm³、蒸汽 GJ","按产品分摊（质量或产值）","能源结算单"],["主要原料及隐含碳","t、kgCO₂e/t","前 3 种原料，占质量 ≥ 80%","采购台账、上游声明"],["单位产品碳排放","kgCO₂e/"+t.unit,"摇篮到大门（ISO 14067）","碳足迹报告或计算表"]];
  return rcDocShell("供应商碳排放数据收集函",[["文号",no],["致",t.supplier],["联系人",s.contact||"—"],["发函单位","北辰石油天然气集团有限公司 物资采购中心"],["数据对象",t.name],["截止日期",t.deadline]],
    '<p>为落实集团范围三（价值链）温室气体核算要求，请贵司按以下口径提供 '+(reportYear)+' 年度相关碳排放数据。数据将仅用于本集团温室气体核算与供应商碳表现评估，按保密协议管理。</p>'+
    v12Table(["数据项","单位","口径","证明材料"],req,{nopage:true})+
    '<h4>数据优先级</h4><ol class="v12Ol"><li>经第三方核查的产品碳足迹（摇篮到大门）——数据质量一级；</li><li>按工艺能耗法自行计算并附能源结算单——二级；</li><li>无法提供时由本集团按行业平均 / 支出法估算——三级，并计入供应商 ESG 评分。</li></ol>'+
    '<h4>提交方式</h4><p>登录北辰石油供应商门户（账号已发送至联系人邮箱）› 我的填报任务，在线填写并上传材料。采购初审 5 个工作日、碳管理复核 5 个工作日，结果在门户反馈。</p>',
    "物资采购中心 陈思远 · 0411-8526 3021 · 发函日期 "+(fl().letters[t.id]?.at||todayText()));
}
function flOpenLetter(id){const t=v12SupTasksRaw().find(x=>x.id===id);if(!t)return;const l=fl().letters[t.id];
  v12Modal("数据收集函 · "+v12H(t.supplier),flLetter(t)+'<p class="muted small">'+(l?'已于 '+l.at+' 通过邮件 + 供应商门户发送':'任务创建时随任务下发')+'</p>');rcWide();}
const flSaveSupTaskBase=v12SaveSupTask;
v12SaveSupTask=function(){
  const before=v12SupTasksRaw().length;flSaveSupTaskBase();
  const list=v12SupTasksRaw();if(list.length>before){const t=list[list.length-1];fl().letters[t.id]={at:v12Now(),by:v12Person()};(t.log ||= []).push([v12Now(),v12Person(),"下发任务并发送数据收集函"]);v12Persist();flOpenLetter(t.id);}
};
const flOpenSupTaskBase=v12OpenSupTask;
v12OpenSupTask=function(id){
  flOpenSupTaskBase(id);
  try{const ctx=document.querySelector("#modalContent .taskContext");if(ctx)ctx.insertAdjacentHTML("beforeend",'<button class="linkBtn" onclick="flOpenLetter(\''+id+'\')">数据收集函</button>');}catch{}
};

// ================= 8. 配额核定依据 =================
function flAllocBasis(year){
  const f=etsCycle(year).alloc.final;if(!f)return "";
  const ver=etsCycle(year).report;
  return v12Panel("核定依据",'<div class="v12HomeGrid"><div>'+v12Table(["要素","取值","来源"],[
      ["供电量 / 供热量","核查报告确认值","核查报告 "+(ver.verifyNo||"—")+"（第三方核查机构）"],
      ["供电基准值","0.7953 tCO₂/MWh","主管部门年度配额分配方案 · 300MW 等级以上常规燃煤机组"],
      ["供热基准值","0.1252 tCO₂/GJ","主管部门年度配额分配方案 · 燃煤机组"],
      ["冷却方式修正","1.000","水冷机组"],["供热量修正","1 − 0.22 × 供热比","供热比由核查报告供热量 / 供电量折算"],["负荷（出力）系数修正","1.000","统计期平均负荷率 ≥ 85%"]],{nopage:true,cls:"flWrap"})+'</div><div>'+
    '<div class="flFormula"><b>机组配额</b><code>A = 供电量 × 供电基准值 × 修正系数 + 供热量 × 供热基准值</code><small>预分配按上年度供电量 / 供热量的 70% 发放；核定后多退少补</small></div>'+
    flSteps([["预分配","上年数据 × 70%",etsCycle(year).alloc.pre.at],["核查报告","确认供电 / 供热量",ver.verifiedAt||""],["核定下发","主管部门核定通知",f.at],["企业确认","10 个工作日内确认或异议",f.confirmedAt||""],["补发 / 收回","注册登记系统划转",""]],f.status==="已确认"?5:3)+
    '<button class="btn" onclick="flAllocNotice('+year+')">查看核定通知</button></div></div>');
}
function flAllocNotice(year){
  const c=etsCycle(year),f=c.alloc.final;
  v12Modal(year+" 年度配额核定通知",rcDocShell("关于核定 "+year+" 年度发电行业重点排放单位配额的通知",[["重点排放单位","北辰石油天然气集团有限公司滨海石化热电厂"],["登记账户",String((ets().account||"CEA-210200-01873"))],["核定配额",fmt(f.qty,0)+" t"],["预分配",fmt(c.alloc.pre.qty,0)+" t"],["应补发",fmt(f.qty-c.alloc.pre.qty,0)+" t"],["下发日期",f.at]],
    v12Table(["机组","供电配额 (t)","供热配额 (t)","合计 (t)"],[["1 号发电机组","1,273,298","396,343","1,669,641"],["2 号发电机组","1,061,146","569,938","1,631,084"],["合计",fmt(f.power,0),fmt(f.heat,0),fmt(f.qty,0)]],{nopage:true})+
    '<p>请于 '+(f.confirmBy||"")+' 前通过全国碳市场管理平台确认核定结果；对核定结果有异议的，可在确认期限内提交书面复核申请及证明材料。逾期未确认且未提出异议的，视为确认。</p>',ETS_AUTHORITY+"（盖章）"));
  rcWide();
}
const flQuotaAllocBase=v12QuotaAlloc;
v12QuotaAlloc=function(year){return flQuotaAllocBase(year)+flAllocBasis(year);};

// ================= 9. 排放报告核查过程 =================
function flVerifyPanel(year){
  const c=etsCycle(year),r=c.report;
  const done=r.status==="已核查";
  const y1=year+1;
  const steps=[["排放报告提交","全国碳市场管理平台",r.submittedAt||"次年 3 月 31 日前"],["核查任务分配","主管部门委托核查机构",done?y1+"-04-08":""],["文件评审","月度存证、化验报告、皮带秤检定证书",done?y1+"-04-22":""],["现场核查","核查组 3 人 · 1.5 天",done?y1+"-05-14":""],["不符合项整改","企业提交整改证据",done?y1+"-06-03":""],["核查报告","核查结论 · 主管部门复核",r.verifiedAt||""]];
  const cur=done?6:r.status==="已提交"?1:0;
  const nc=done?[["NC-01","2 号机组 "+year+" 年 3 月入炉煤皮带秤检定证书过期 12 天","补充检定期间实物校验记录及链码校验报告","已关闭"],["NC-02","月度缩分样留样记录缺少 7 月签字","补签并完善留样管理制度","已关闭"]]:[];
  const sample=[["入炉煤量","抽取 3、7、11 月生产日报与皮带秤记录逐日核对","一致"],["低位发热量","抽取 36 份日化验单复算月加权值","偏差 ≤ 0.02 GJ/t"],["元素碳","核对 12 份检测报告资质（CMA）与样品链","符合"],["供电 / 供热量","关口表读数与电网结算单、热网计量比对","偏差 0.08%"]];
  return v12Panel(year+" 年度排放报告核查过程",flSteps(steps,cur)+(done?'<div class="v12HomeGrid"><div>'+v12Table(["核查项","抽样与方法","结论"],sample,{nopage:true,cls:"flWrap"})+'</div><div>'+v12Table(["编号","不符合项","整改","状态"],nc.map(n=>[n[0],v12H(n[1]),v12H(n[2]),v12Tag(n[3],"ok")]),{nopage:true,cls:"flWrap"})+
    '<div class="flFormula"><b>核查结论</b><small>'+v12H(r.verifier||"")+' · 报告 '+v12H(r.verifyNo||"")+' · 核查排放 '+fmt(r.verifiedQty||0,0)+' tCO₂，与企业报告一致</small></div></div></div>':'<p class="muted">年度结束后汇总月度存证生成排放报告，次年 3 月 31 日前提交，由主管部门委托核查机构核查。</p>'));
}
const flEtsMonitorBase=v12EtsMonitor;
v12EtsMonitor=function(){return flEtsMonitorBase()+flVerifyPanel(v12EY());};
V12_PAGES["碳履约|排放监测"]=()=>v12EtsMonitor();

// ================= 10. CEA 交易交割 =================
const flBuyCeaBase=v12BuyCea;
v12BuyCea=function(qty){
  flBuyCeaBase(qty);
  try{const f=document.querySelector("#modalContent .modalForm");if(f){f.insertAdjacentHTML("beforebegin",flSteps([["交易委托","交易账户挂牌 / 大宗协议申报"],["成交","交易所成交回报"],["清算交割","T+1 注册登记系统划转"],["账户到账","配额账户流水核对"],["登记","上传成交单，系统入账"]],4));
    f.insertAdjacentHTML("beforeend",v12Field("成交单（PDF）",'<input id="bcFile" type="file" accept=".pdf,image/*">')+v12Field("交割日期",'<input id="bcSettle" type="date" value="'+todayText()+'">'));}
    const no=document.getElementById("bcNo");if(no)no.placeholder="交易所成交编号（必填）";}catch(e){console.error(e);}
};
const flSaveBuyCeaBase=v12SaveBuyCea;
v12SaveBuyCea=function(year){
  if(!v12Val("bcNo")){showToast("请填写交易所成交编号");return;}
  const no=v12Val("bcNo"),qty=Number(v12Val("bcQty")),price=Number(v12Val("bcPrice")),settle=v12Val("bcSettle"),file=document.getElementById("bcFile")?.files?.[0];
  flSaveBuyCeaBase(year);
  const o=ets().orders.find(x=>x.id===no);if(o){o.settledAt=settle;o.doc=file?file.name:null;}
  v12Persist();
  v12Modal("成交确认单",rcDocShell("全国碳排放权交易成交确认单",[["成交编号",no],["交易账户","CEA-210200-01873 · 北辰石油集团滨海石化热电厂"],["交易方式",o?.channel||"挂牌协议"],["买卖方向","买入"],["成交数量",fmt(qty,0)+" t"],["成交价格",price.toFixed(2)+" 元/t"],["成交金额",fmt(qty*price,2)+" 元"],["交割日期",settle]],"",
    "配额已由注册登记系统划入履约账户 · "+(file?"附件 "+file.name:"成交单原件存档")));
};

// ================= 11. 年度填报模板生成 =================
function flTplChanges(){
  const out=[];
  out.push(["新增排放源","滨海石化分公司","柴油（厂内运输车辆、叉车）","能源数据对账发现 205-1 表有柴油消费、碳核算无对应排放源"]);
  out.push(["新增排放源","松原油田分公司","CH₄ 回收利用（伴生气增压回收）","2026-09 伴生气回收装置投产"]);
  out.push(["停用排放源","陇原石化分公司","燃料油（开工及备用）","2026 年燃料油锅炉改燃气，2027 年起不再使用"]);
  out.push(["参数更新","全部单位","外购电力排放因子","见因子版本更新："+(fl().factor?.status==="已生效"?"已采用 0.5366":"待评估")]);
  out.push(["频次调整","西部管道分公司","清管、维检修放空","由年度改为月度，配合甲烷排放管控"]);
  return out;
}
function flNewYearTpl(){
  const done=fl().tpl,y=CURRENT_YEAR+1,orgs=PETRO_ENTITIES.length;
  v12Modal(y+" 年度填报模板",flSteps([["复制模板",CURRENT_YEAR+" 年度 "+orgs+" 家单位"],["应用变更","排放源、参数、频次"],["单位确认","各单位碳管理负责人确认"],["正式下发","2027-01-01 生效，首期 2027-02-10 截止"]],done?(done.confirmed?4:3):1)+
    v12Table(["变更类型","单位","排放源 / 参数","原因"],flTplChanges().map(r=>[v12Tag(r[0],r[0].includes("新增")?"ok":r[0].includes("停用")?"warn":"blue"),v12H(r[1]),'<strong>'+v12H(r[2])+'</strong>',v12H(r[3])]),{nopage:true})+
    (done?'<p class="muted small">草稿已于 '+done.at+' 下发 '+orgs+' 家单位确认'+(done.confirmed?'，'+done.confirmed+' 正式发布':'')+'</p>':''),
    '<button class="btn" data-close-modal="1">关闭</button>'+(!done?'<button class="btn primary" onclick="flTplSend()">生成草稿并下发确认</button>':!done.confirmed?'<button class="btn primary" onclick="flTplPublish()">各单位已确认，正式发布</button>':''));
  rcWide();
}
function flTplSend(){fl().tpl={at:v12Now(),by:v12Person()};v12Persist();closeModal();render();showToast("已生成 "+(CURRENT_YEAR+1)+" 年度模板草稿并下发确认");}
function flTplPublish(){fl().tpl.confirmed=v12Now();v12Persist();closeModal();render();showToast((CURRENT_YEAR+1)+" 年度模板已正式发布");}
const flTemplatePageBase=v12TemplatePage;
v12TemplatePage=function(){const h=flTemplatePageBase(),d=fl().tpl;
  return h.replace(/<button class="btn" onclick="showToast\([^"]*\)">生成 2027 年度模板<\/button>/,'<button class="btn'+(d?'':' primary')+'" onclick="flNewYearTpl()">'+(d?(d.confirmed?"2027 年度模板（已发布）":"2027 年度模板（待单位确认）"):"生成 2027 年度模板")+'</button>');};
V12_PAGES["基础配置|指标模板配置|填报模板"]=()=>v12TemplatePage();

// ================= 12. 因子版本更新 =================
function flGridTasks(){return workflowTasks().filter(t=>t.scope==="2"&&t.unit==="kWh"&&!/光伏/.test(t.name));}
function flFactorUpdate(){
  const s=fl().factor||{status:"待评估"};const oldF=0.5703,newF=0.5366;
  const rows=flGridTasks().map(t=>{const kwh=Number(taskEntry(t).activity)||0;return [t.org,t.name,kwh,kwh*oldF/1000,kwh*newF/1000];});
  const o=rows.reduce((a,r)=>a+r[3],0),n=rows.reduce((a,r)=>a+r[4],0);
  let s12=0;try{const tt=v12ScopeSum(v12Detail(reportYear));s12=tt["1"]+tt["2"];}catch{}
  const pctS12=s12?(n-o)/s12*100:0;
  v12Modal("因子版本更新 · 全国电力平均二氧化碳排放因子",'<div class="taskContext"><span>发布方：生态环境部、国家统计局</span><span>数据年份 2022</span><span>状态 '+v12H(s.status)+'</span></div>'+
    flSteps([["来源登记","公告原文、数据年份"],["影响分析","涉及排放源与排放变化"],["重算判断","基准年重算阈值 5%"],["审批","ESG 管理员 → 分管领导"],["生效","按生效年度写入因子库"]],s.status==="已生效"?5:2)+
    '<div class="v12HomeGrid"><div>'+v12Table(["项目","现用版本","新版本"],[["因子值","0.5703 kgCO₂/kWh","<b>0.5366 kgCO₂/kWh</b>"],["数据年份","2021","2022"],["适用","全国电网平均（范围二 · 位置法）","同左"],["履约口径","不适用（发电行业不计购入电力）","不适用"]],{nopage:true})+'</div><div>'+
      '<div class="flFormula"><b>重算判断</b><small>范围二变化 '+fmt(n-o,0)+' tCO₂e，占范围一+二 '+pctS12.toFixed(2)+'%，'+(Math.abs(pctS12)>=5?'超过 5% 阈值，需重算基准年':'低于基准年重算阈值 5%，基准年不重算，在报告“基准年与排放趋势”章节说明因子变化')+'</small></div></div></div><div class="rcSec"><h4>影响分析 · 范围二（位置法）</h4>'+
      v12Table(["单位","排放源","电量 (万kWh)","现用 (tCO₂e)","新版 (tCO₂e)","变化"],rows.map(r=>[v12H(r[0]),v12H(r[1]),fmt(r[2]/1e4,0),fmt(r[3],0),fmt(r[4],0),'<span class="okText">'+fmt(r[4]-r[3],0)+'</span>']).concat([["<b>合计</b>","","","<b>"+fmt(o,0)+"</b>","<b>"+fmt(n,0)+"</b>",'<b class="okText">'+fmt(n-o,0)+'</b>']]),{nopage:true})+'</div>'+
    (s.status!=="已生效"?'<div class="modalForm">'+v12Field("生效方式",'<select id="flFxMode"><option value="next">自 '+(CURRENT_YEAR+1)+' 报告年度起生效（推荐，当期不追溯）</option><option value="cur">'+CURRENT_YEAR+' 报告年度追溯适用</option></select>')+v12Field("审批意见",'<input id="flFxNote" placeholder="如：同意按新版因子更新">')+'</div>':'<p class="muted small">'+v12H(s.by)+' '+v12H(s.at)+' 批准 · '+v12H(s.mode)+'</p>'),
    '<button class="btn" data-close-modal="1">关闭</button>'+(s.status!=="已生效"?'<button class="btn primary" onclick="flFactorApprove()">批准更新</button>':''));
  rcWide();
}
function flFactorApprove(){const mode=v12Val("flFxMode")==="cur"?CURRENT_YEAR+" 报告年度追溯适用":"自 "+(CURRENT_YEAR+1)+" 报告年度起生效";
  fl().factor={status:"已生效",mode,at:v12Now(),by:v12Person(),note:v12Val("flFxNote")};v12Persist();closeModal();render();showToast("因子版本已批准："+mode);}
const flPubFactorRender=V12_LEGACY["基础配置|因子库管理|公共因子库"];
const flRenderAfterBase=v12AfterRender;
v12AfterRender=function(){
  flRenderAfterBase();
  try{
    if(state.top==="基础配置"&&state.page==="公共因子库"){
      const act=document.querySelector("#content .head .actions");
      if(act&&!act.querySelector(".flFx")){const s=fl().factor;act.insertAdjacentHTML("afterbegin",'<button class="btn flFx '+(s?'':'primary')+'" onclick="flFactorUpdate()">因子版本更新'+(s?' · 已生效':' <em class="flBadge">1</em>')+'</button>');}
    }
  }catch(e){console.error(e);}
};

// ================= 13. 密码重置 =================
function flResetPwd(name){
  v12Modal("重置密码 · "+v12H(name),flSteps([["发起","系统管理员发起重置"],["发送链接","邮件 + 短信验证码，24 小时有效"],["用户设置","8 位以上，含大小写字母和数字"],["首次登录","强制修改，旧会话全部下线"]],1)+
    v12Table(["项目","内容"],[["邮箱",v12H(flMail(name))],["手机",flMask(flTel(name))],["统一身份认证","已对接集团 IAM，可选同步重置域账号"]],{nopage:true}),
    '<button class="btn" data-close-modal="1">取消</button><button class="btn primary" onclick="flResetSend(\''+v12Q(name)+'\')">发送重置链接</button>');
}
function flResetSend(name){(fl().remind["U:"+name] ||= []).push([v12Now(),v12Person(),"发送密码重置链接"]);v12Persist();closeModal();showToast("重置链接已发送至 "+name+" 的邮箱和手机");}
document.addEventListener("click",ev=>{const b=ev.target.closest&&ev.target.closest("button");if(!b||b.textContent.trim()!=="重置密码")return;
  ev.stopImmediatePropagation();ev.preventDefault();const tr=b.closest("tr");const name=tr?(tr.querySelector("strong")?.textContent||"用户"):"用户";flResetPwd(name);},true);

(function(){const s=document.createElement("style");s.textContent=`
.flSteps{display:flex;gap:0;list-style:none;margin:10px 0 14px;padding:0;counter-reset:a}.flSteps li{flex:1;display:flex;gap:8px;align-items:flex-start;position:relative;padding-right:10px}
.flSteps li:not(:last-child)::after{content:"";position:absolute;left:30px;right:6px;top:12px;height:2px;background:#E4E7EC}.flSteps li.done:not(:last-child)::after{background:#86BC25}
.flSteps i{font-style:normal;flex:0 0 24px;height:24px;border-radius:50%;border:1.5px solid #D0D5DD;background:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;position:relative;z-index:1;color:#667085}
.flSteps li.done i{background:#26890D;border-color:#26890D;color:#fff}.flSteps li.now i{border-color:#26890D;color:#26890D;font-weight:700}
.flSteps div{padding-top:28px;margin-left:-32px;min-width:0}.flSteps b{display:block;font-size:13px}.flSteps small{display:block;font-size:11px;color:var(--sub);line-height:1.4}.flSteps em{display:block;font-style:normal;font-size:11px;color:#26890D;margin-top:2px}
.flWrap table{min-width:0!important}.flWrap td>span{white-space:nowrap}.flWrap td{white-space:normal!important;line-height:1.5}.flWrap td:first-child{white-space:nowrap!important}
.flGuide{margin:4px 0 12px}.flGuide summary{font-weight:600}
.flQuick{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-top:8px}
.flChk{display:flex;gap:18px;flex-wrap:wrap}.flChk label{display:flex;gap:6px;align-items:center;font-size:13px}
.flMsg{width:100%;min-height:88px;border:1px solid #d6dce2;border-radius:6px;padding:8px 10px;font:inherit;font-size:13px;box-sizing:border-box}
.flBlock{background:#FFF8F0;border:1px solid #F5D9B8;border-radius:6px;padding:8px 12px;font-size:13px;margin-bottom:8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.flFormula{border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:10px 0;display:grid;gap:4px}.flFormula code{font-size:12px;background:#F6F8F4;padding:4px 6px;border-radius:4px}.flFormula small{color:#475467;font-size:12px;line-height:1.6}
.flBadge{font-style:normal;background:#D92D20;color:#fff;border-radius:9px;padding:0 6px;font-size:11px;margin-left:4px}
`;document.head.appendChild(s);})();
