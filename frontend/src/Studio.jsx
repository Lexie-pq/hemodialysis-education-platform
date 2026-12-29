import React, {useState, useEffect} from 'react';
import {api} from './api';
import Nurse from './Nurse';
import './studio.css';

const blank = {question:'',answer:'',boundary:'可回答',refs:[],support:[],basis:'',popular:''};
const fields = row => Object.fromEntries(Object.keys(blank).map(k=>[k,row[k]]));
const toggle=(list,id)=>list.includes(id)?list.filter(k=>k!==id):[...list,id];
const states=['全部','草稿','待审核','待补充','已入库','已归档'];
const groups=['全部分组','A 内瘘日常自查','B 内瘘日常禁忌','其他'];
const group=row=>row.origin==='模板'?(row.code[0]==='A'?1:2):3;

function Passage({id,pack,remove}){
  const [text,set]=useState('');
  useEffect(()=>{let open=true;api('/studio/source/'+id).then(v=>{if(open)set(v.text)}).catch(()=>{if(open)set('原文载入失败，请刷新后重试。')});return()=>{open=false}},[id]);
  const ref=pack.refs[id];
  return <section className="passage">
    <b>{pack.docs[ref.doc].title}</b>
    <div className="sline"><small>{ref.page==='正文'?'科普参考':'PDF 第 '+ref.page+' 页'}</small>
    {remove&&<button onClick={remove}>移除</button>}</div>
    <blockquote>{text}</blockquote>
  </section>
}

function Sources({pack,row,update,readonly}){
  const [doc,choose]=useState(''),[term,search]=useState('');
  const docs=Object.entries(pack.docs);
  const candidates=Object.entries(pack.refs).filter(([id,r])=>r.doc===doc &&
    (r.text.includes(term.trim())||r.page===term.trim()));
  const key=pack.docs[doc]?.kind==='科普参考'?'support':'refs';
  return <aside className="sheet">
    <h2>资料与依据</h2>
    {!readonly&&<>
      <label>选择文献或科普材料<select value={doc} onChange={e=>{choose(e.target.value);search('')}}>
        <option value="">请选择资料</option>
        {['权威依据','科普参考'].map(k=><optgroup key={k} label={k}>{docs.filter(([,d])=>d.kind===k).map(([id,d])=><option key={id} value={id}>{d.title}</option>)}</optgroup>)}
      </select></label>
      {doc&&<><input placeholder="按页码或片段开头筛选" aria-label="筛选片段" value={term} onChange={e=>search(e.target.value)}/>
        <div className="matches">{!candidates.length&&'没有匹配的片段。'}{candidates.map(([id,r])=>
          <label key={id} className="pick"><input type="checkbox" checked={row[key].includes(id)} onChange={()=>update({[key]:toggle(row[key],id)})}/>
            <span>{r.page==='正文'?'科普': '第 '+r.page+' 页'} · {r.text}…</span></label>)}</div></>}
      <small>选 1–3 段权威依据。请逐句核对生成稿，尤其是数字、风险与就医提醒。科普仅供表达参考。</small>
    </>}
    {['refs','support'].map(k=><div key={k}><h3>{k==='refs'?'权威依据':'科普参考'} · {row[k].length}</h3>
      {row[k].map(id=><Passage key={id} id={id} pack={pack} remove={readonly?null:()=>update({[k]:toggle(row[k],id)})}/>)}</div>)}
  </aside>
}

const links={'问答库':'?studio=library','文献提取':'?studio=extract','患者反馈':'?studio=feedback'};
export default function Studio(){
  const initial=Object.keys(links).find(t=>links[t]===window.location.search)||'问答库';
  function navigateTo(e,t){
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
    e.preventDefault();
    go(t);
  }
  const [pack,set]=useState(null),[tab,nav]=useState(initial),[row,edit]=useState(initial==='文献提取'?{...blank}:null);
  const [status,filter]=useState('全部'),[term,search]=useState(''),[section,groupBy]=useState(0),[origin,source]=useState('');
  const [busy,wait]=useState(false),[error,fail]=useState(''),[notice,tell]=useState('');
  const [checks,check]=useState([]),[note,reason]=useState(''),[instruction,prompt]=useState('');
  const [mode,select]=useState('已有问题'),[proposed,compare]=useState(null),[past,history]=useState([]);
  const [dirty,mark]=useState(false);
  async function run(fn){
    if(busy)return;
    wait(true);fail('');tell('');
    try{await fn()}catch(e){fail(e.message)}finally{wait(false)}
  }
  useEffect(()=>{run(async()=>set(await api('/studio')))},[]);
  function reset(){check([]);reason('');prompt('');history([]);compare(null);mark(false);fail('');tell('')}
  function go(t,item=null){
    if((busy&&row) || (dirty&&!window.confirm('还有未保存的修改，确定离开吗？')))return;
    window.history.replaceState(null,'',links[t]);reset();nav(t);edit(t==='文献提取'?{...blank,...item}:item);select('已有问题');window.scrollTo(0,0)
  }
  function update(delta){mark(true);edit({...row,...delta});check([]);compare(null)}
  const creating=tab==='文献提取';
  const readonly=['已入库','已归档'].includes(row?.status);
  function received(item){
    window.history.replaceState(null,'',links['问答库']);reset();set({...pack,items:[item,...pack.items.filter(i=>i.code!==item.code)]});edit(item);nav('问答库');
    filter('全部');groupBy(0);source('');search('');tell(item.action+'成功 · '+item.status);window.scrollTo(0,0)
  }
  function generate(kind){
    run(async()=>{
      const item=await api('/studio/generate','POST',{mode:kind,instruction,row:kind==='新问题'?{...fields(row),question:'自动拟题'}:fields(row)});
      if(kind==='改写')compare(item);else received(item)
    })
  }
  const list=pack?.items.filter(r=>(!section||group(r)===section)&&(!origin||origin===r.origin)&&(r.code+r.question).includes(term.trim()))||[];
  const visible=list.filter(r=>status==='全部'?r.status!=='已归档':r.status===status);
  const confirmations=[...(!row?.locked?['问题']:[]),'答案','依据','边界'];
  const approved=confirmations.every(s=>checks.includes(s));
  return <div className="studio">
    <nav>{Object.entries(links).map(([t,url])=><a key={t} href={url} aria-current={tab===t?'page':undefined} onClick={e=>navigateTo(e,t)}>{t}</a>)}</nav>
    {tab==='患者反馈'?<Nurse onDraft={()=>go('文献提取')}/>:<main>
      {error&&<p className="error" role="alert">{error}</p>}
      {notice&&<p className="alert" role="status">{notice}</p>}
      {!pack?(busy?'读取中…':<button onClick={()=>run(async()=>set(await api('/studio')))}>重新读取资料</button>):!row?
      <>
        <div className="sline"><div><h1>血管通路自我管理</h1><small>内瘘护理　 /　护士专用 · 入库内容不会自动推送给患者</small></div>
        <a className="primary" href={links['文献提取']} onClick={e=>navigateTo(e,'文献提取')}>＋ 从文献提取</a></div>
        <section className="sheet catalog">
          <div className="sline"><input aria-label="搜索问答" value={term} placeholder="搜索编号或问题" onChange={e=>search(e.target.value)}/>
            <select aria-label="分组" value={section} onChange={e=>groupBy(Number(e.target.value))}>{groups.map((g,i)=><option key={g} value={i}>{g}</option>)}</select>
            <select aria-label="来源" value={origin} onChange={e=>source(e.target.value)}><option value="">全部来源</option>{[...new Set(pack.items.map(r=>r.origin))].map(o=><option key={o}>{o}</option>)}</select>
          </div>
          <div className="sline">{states.map(s=><button key={s} onClick={()=>filter(s)} aria-pressed={s===status}>{s} {list.filter(i=>s==='全部'?i.status!=='已归档':i.status===s).length}</button>)}</div>
          <div className="scroll"><table><thead><tr>{['编号','患者会怎么问','通俗答案','权威依据','科普参考','边界等级','处理状态','操作'].map(h=><th key={h}>{h}</th>)}</tr></thead>
          <tbody>{visible.map(i=><tr key={i.code}>
            <td>{i.code}<small>{i.origin}</small></td><td>{i.question}</td><td>{i.answer.slice(0,33)}{i.answer.length>33?'…':''}</td>
            <td><button onClick={()=>go('问答库',i)}>{i.refs.length} 段</button></td><td>{i.support.length} 份</td>
            <td className={i.boundary==='可回答'?'':'risk'}>{i.boundary}</td><td><span className="phase">{i.status}</span></td>
            <td><button onClick={()=>go('问答库',i)}>{i.status==='待审核'?'审阅':'打开'} ›</button></td></tr>)}</tbody></table></div>
          {!visible.length&&<p>暂无匹配的问答。</p>}
        </section>
      </>:<>
        <div className="sline"><h1>{creating?'从文献提取问答':row.code+'　'+row.status}</h1><button onClick={()=>go('问答库')}>返回列表</button></div>
        <fieldset disabled={busy} className="studioFields">
        <div className="pair">
          <section className="sheet">
            {creating&&<>
              <h2>提取方式</h2><div className="sline">{['已有问题','新问题'].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>{select(m);edit({...blank,refs:row.refs,support:row.support})}}>{m==='已有问题'?'完善已有问题':'自动生成新问答'}</button>)}</div>
              {mode==='已有问题'&&<label>选用模板或自行输入<select value={row.code||''} onChange={e=>edit({...blank,...pack.items.find(i=>i.code===e.target.value)})}>
                <option value="">手动输入通用问题</option>{pack.items.filter(i=>i.origin==='模板').map(i=><option key={i.code} value={i.code}>{i.code}　{i.question}</option>)}</select></label>}
            </>}
            {(!creating||mode==='已有问题')&&<>
              <label>患者会怎么问 {row.locked?'· 原题锁定':''}<textarea rows={2} maxLength={300} readOnly={readonly||row.locked} value={row.question} onChange={e=>update({question:e.target.value})}/></label>
              <label>通俗答案<textarea rows={9} maxLength={3200} readOnly={readonly} value={row.answer} onChange={e=>update({answer:e.target.value})}/></label>
              {row.original&&<details><summary>对照原稿</summary><p>{row.original}</p></details>}
              <label>边界等级<select disabled={readonly} value={row.boundary} onChange={e=>update({boundary:e.target.value})}>
                {['可回答','可回答（强禁忌）','必须就医'].map(b=><option key={b}>{b}</option>)}</select></label>
              <details><summary>编辑依据与科普说明</summary>{['basis','popular'].map(k=><label key={k}>{k==='basis'?'权威依据':'科普参考'}<textarea rows={4} value={row[k]} maxLength={2000} readOnly={readonly} onChange={e=>update({[k]:e.target.value})}/></label>)}</details>
            </>}
            {row.reason&&<p className="alert">上次说明　{row.reason}</p>}
            {!readonly&&<>
              <label>给 AI 的要求（可选）<textarea rows={2} value={instruction} maxLength={350} placeholder="例如，先说怎么做，再解释原因，保留就医提醒。" onChange={e=>prompt(e.target.value)}/></label>
              <div className="sline"><button className={creating?'primary':'secondary'} disabled={!row.refs.length||row.refs.length>3||(!row.question.trim()&&mode!=='新问题')} onClick={()=>generate(creating?mode:'改写')}>{busy?'处理中…':creating?'生成问答草稿':'AI 辅助改写'}</button>
              {creating&&mode==='已有问题'&&!row.code&&<button disabled={!row.question.trim()} onClick={()=>run(async()=>received(await api('/studio/manual','POST',fields(row))))}>保存为手动草稿</button>}</div>
              {proposed&&<div className="alert"><b>建议稿 · {proposed.model}</b><p>{proposed.answer}</p><p>建议边界　{proposed.boundary}</p><button onClick={()=>update({answer:proposed.answer})}>只采用答案并继续编辑</button></div>}
            </>}
            {!creating&&<>
              {row.status==='待审核'&&<><h3>审核确认</h3>
                {confirmations.map(c=><label className="pick" key={c}><input type="checkbox" checked={checks.includes(c)} onChange={()=>check(toggle(checks,c))}/>{{问题:'问题符合患者实际需要',答案:'答案清楚准确',依据:'已核对权威原文及适用条件',边界:'风险与就医提示合适'}[c]}</label>)}</>}
              {!readonly&&<label>修改说明（退回时必填）<input value={note} maxLength={500} onChange={e=>reason(e.target.value)}/></label>}
              <button onClick={()=>run(async()=>history(await api('/studio/history/'+row.code)))}>查看版本记录</button>
              {past.map(v=><details key={v.version}><summary>第 {v.version} 版 · {v.action} · {v.actor}</summary><small>{v.at}</small><p>{v.question}</p><p>{v.answer}</p><p>{v.reason}</p></details>)}
            </>}
          </section>
          <Sources {...{row,pack,update,readonly}}/>
        </div>
        {!creating&&<div className="sheet sline actions">{Object.keys(pack.actions[row.status]).map(action=>
          <button key={action} className={['通过并入库','提交审核'].includes(action)?'primary':'secondary'}
            disabled={action==='通过并入库'&&(!approved||dirty)}
            onClick={()=>run(async()=>received(await api('/studio/change/'+row.code,'POST',{...fields(row),action,checks,reason:note,version:row.version})))}>{action}</button>)}
          {dirty&&row.status==='待审核'&&<small>修改后请先保存，再重新提交审核。</small>}</div>}
        </fieldset>
        {error&&<p className="error">{error}</p>}
      </>}
    </main>}
  </div>
}
